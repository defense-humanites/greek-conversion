"""The embedded JavaScript engines that run the library's bundle.

Two engines evaluate the same bundle, and give the same results:

- ``"quickjs"``, through ``quickjs-ng``, a dependency of the package: an
  interpreter, small and quick to start, with a low cost per call, but
  several times slower than Node on a long text;
- ``"v8"``, through ``mini-racer`` (``pip install greek-conversion[v8]``):
  V8 with its JIT, as fast as Node inside the engine, but each call costs
  some hundreds of microseconds, and the wheel weighs 22 MB.

With both installed, the package runs in the ``"auto"`` mode: each
conversion goes to the engine that it should take the least time in, by its
operation, its formats, and the length of its text (:func:`_choose`).
QuickJS starts at its first use, and V8 once the time it would have saved
pays for its start; V8 runs in a thread of its own (:class:`_V8Backend`),
closed before a fork that would crash it (:func:`_before_fork`); QuickJS
runs its short calls where they are made, and the others in a thread of
its own, where they can be interrupted (:class:`_QuickJSBackend`), but in
a process forked from a thread that is not the main one, where every call
runs where it is made.
:func:`set_engine`, or the environment variable ``GREEK_CONVERSION_ENGINE``,
chooses one engine, or the mode; without V8, QuickJS serves alone. Calls
are serialized by a lock, since neither binding allows concurrent calls
into one context. A call made from within another, by a finalizer that the
garbage collector runs, cannot wait for it: it has an engine of its own
(:func:`_within_a_call`).
"""

from __future__ import annotations

import _thread
import atexit
import collections
import concurrent.futures
import contextlib
import importlib.util
import itertools
import json
import logging
import os
import re
import sys
import threading
import time
import warnings
import weakref
from collections.abc import Callable, Sequence
from importlib import resources
from typing import Any, ClassVar, Literal, Protocol, TypeVar, cast, get_args

# The queue of C, which gevent and eventlet do not replace: their
# `queue.SimpleQueue`, patched without `threading`, would end the engine's
# thread, a real one, at its first wait. PyPy has none: its queue of
# Python, which they do not replace either.
try:
    from _queue import SimpleQueue as _SimpleQueue
except ImportError:  # pragma: no cover - PyPy.
    from queue import _PySimpleQueue as _SimpleQueue  # type: ignore[attr-defined,no-redef]

# Loaded with the package, as is the folder of the bundle (`_BUNDLE`), and not
# at the first call: a finalizer that converts in the middle of it would
# find the modules half loaded.
try:
    import quickjs as _quickjs  # type: ignore[import-untyped]

    _quickjs_error = None
except ImportError as error:  # Said when QuickJS is to start (`_create()`).
    _quickjs = None
    _quickjs_error = str(error)

# What the engines do, for a program that looks into it: each engine started,
# started again, or closed, at the DEBUG level. Events that happen once or
# twice in a process, which the choice of each call does not log.
_log = logging.getLogger("greek_conversion")

ENGINES = ("v8", "quickjs")
# What set_engine() takes and engine_name() gives: an engine, or the mode
# that chooses between them.
Engine = Literal["auto", "v8", "quickjs"]
MODES: tuple[Engine, ...] = get_args(Engine)
# The longest repr that a message shows, as the library bounds the JSON of
# a value: a longer one may hold what an application would not log.
_LONGEST = 200


def shown(value: object) -> str:
    """A value given for a name, as its message shows it: its repr, after its
    type unless it is None, a bool, an int, or a float (``UserString
    'greek'``, whose repr reads as a string's), or its type alone when the
    repr is longer than a message should be (``os.environ``) or cannot be
    made."""
    kind = type(value).__name__
    try:
        text = repr(value)
    except Exception:  # noqa: BLE001 - an integer of too many digits, a repr that fails.
        return kind
    if len(text) > _LONGEST:
        return kind
    if value is None or isinstance(value, (bool, int, float)):
        return text
    return f"{kind} {text}"


# The number of the thread that asks, as the system knows it: taken here,
# before gevent or eventlet may replace it with that of a greenlet.
_thread_number = threading.get_ident
# The threads of the engines that run, by number.
_serving: set[int] = set()


class _EngineThread(threading.Thread):
    """A thread that serves an engine: the calls wait for it, so that a
    finalizer that the garbage collector runs there must not wait for them
    (:func:`_within_a_call`)."""

    # Until it forks: in the child, it is the main thread, and serves none.
    serves = True

    def run(self) -> None:
        number = _thread_number()
        if not _green():
            # gevent's or eventlet's is a greenlet of the thread that asks.
            _serving.add(number)
        try:
            super().run()
        finally:
            _serving.discard(number)


class _Backend(Protocol):
    name: str
    # Set when started: what the objects made in it belong to.
    serial: int

    def call(self, operation: str, args_json: str) -> str: ...

    def close(self) -> None: ...


_BUNDLE = resources.files("greek_conversion").joinpath("_bundle")


def _read(name: str) -> str:
    return _BUNDLE.joinpath(name).read_text(encoding="utf-8")


# Whether mini-racer was initialized in a main thread, in this process or
# the one it was forked from; None if not yet. Initialized in another thread,
# the library crashes in a process forked while one of its contexts is open.
_v8_initialized_in_main: bool | None = None
# Whether this process was forked so, and must not start V8.
_v8_forked_unsafely = False
# The V8 engines that did not close in time: their contexts may be open.
_v8_unclosed: list[_V8Backend] = []
# Whether the interpreter is exiting.
_exiting = False


class _Outcome:
    """What came of a call made in another thread, which sets ``done`` once
    it has set the rest. The waiting thread waits on a lock of its own, which
    no interruption can leave held for another: ``threading.Event`` and the
    futures of ``concurrent.futures`` wait in a ``Condition``, whose lock
    Ctrl+C may leave held, after which the thread that answers waits for
    ever, and every call with it (#417)."""

    __slots__ = ("_lock", "cancelled", "done", "error", "result")

    def __init__(self) -> None:
        self._lock = _thread.allocate_lock()
        self._lock.acquire()
        self.done = False
        self.cancelled = False
        self.result: Any = None
        self.error: BaseException | None = None

    def set(self) -> None:
        """Says that the call has ended, from the thread that ran it."""
        self.done = True
        self._lock.release()

    def wait(self, timeout: float) -> bool:
        """Whether the call has ended, waited for ``timeout`` seconds at
        most."""
        if self._lock.acquire(timeout=timeout):
            self._lock.release()
        return self.done


class _V8Backend:
    """V8, in a thread of its own that runs the event loop of its context:
    mini-racer crashes at exit when a context is closed after the thread
    that made it has ended, and binds a context to the event loop running
    where it is made, which may close before it. Calls are made from any
    thread, and a call interrupted, by Ctrl+C for instance, is cancelled in
    V8, which then starts again at the next call given to it."""

    name = "v8"
    serial: int

    def __init__(self) -> None:
        global _v8_initialized_in_main
        if _v8_forked_unsafely:
            raise RuntimeError(
                "V8 cannot start in this process, where it would crash: it was "
                "forked while V8 could not be closed (another thread converted, "
                "or V8 did not close in time) in a process that had loaded "
                "mini-racer outside its main thread. Fork while no other thread "
                "converts, start V8 in the main thread, or use the spawn or "
                "forkserver start method."
            )
        import asyncio

        from py_mini_racer import LibAlreadyInitializedError, init_mini_racer

        try:
            init_mini_racer()
            _v8_initialized_in_main = (
                threading.current_thread() is threading.main_thread()
            )
        except LibAlreadyInitializedError:
            if _v8_initialized_in_main is None:
                # By other code, in a thread unknown: the worst assumed.
                _v8_initialized_in_main = False
        self._interrupted = False
        self._maker: Any = None
        self._loop = asyncio.new_event_loop()
        self._thread = _EngineThread(
            target=self._serve, name="greek-conversion-v8", daemon=True
        )
        self._thread.start()
        try:
            self._on_loop(self._open)
        except BaseException:
            # Interrupted, the opening may still end: closed after it.
            self._loop.call_soon_threadsafe(self._discard)
            raise

    def _serve(self) -> None:
        try:
            self._loop.run_forever()
        finally:
            self._loop.close()

    def _on_loop(self, run: Callable[[], Any]) -> Any:
        """Runs ``run`` in V8's thread, and returns its value or raises its
        error."""
        if threading.current_thread() is self._thread:
            return run()
        outcome = _Outcome()

        def job() -> None:
            try:
                outcome.result = run()
            except BaseException as error:  # noqa: BLE001 - raised in the caller.
                outcome.error = error
            outcome.set()

        self._loop.call_soon_threadsafe(job)
        # Waited for a while at a time: a wait without end cannot be
        # interrupted on Windows before Python 3.14.
        while not outcome.wait(0.1):
            pass
        if outcome.error is not None:
            raise outcome.error
        return outcome.result

    def _open(self) -> None:
        from py_mini_racer import JSFunction, mini_racer

        maker = mini_racer(self._loop)
        context = maker.__enter__()
        try:
            context.eval(_read("greek_conversion.js"))
            function = cast("JSFunction", context.eval("__greekConversion.call"))
            self._call = function.cancelable()
        except BaseException:
            maker.__exit__(None, None, None)
            raise
        self._context = context
        self._maker = maker

    def _discard(self) -> None:
        """Closes the context, and stops the loop. In V8's thread."""
        try:
            if self._maker is not None:
                maker, self._maker = self._maker, None
                # A thread of mini-racer's own runs the calls, and mini-racer
                # (0.14.1) frees the context without waiting for one that was
                # cancelled: the process crashes if that call is only then
                # starting. The statistics are asked of the same thread,
                # which gives them once the call has ended, or fails to, if
                # no JavaScript was left for the cancellation to stop: the
                # wait alone matters.
                with contextlib.suppress(Exception):
                    self._context.heap_stats()
                maker.__exit__(None, None, None)
        finally:
            self._loop.stop()

    @property
    def interrupted(self) -> bool:
        """Whether V8 must start again: a call was interrupted, and V8's
        state is perhaps half-changed, or its thread has ended."""
        return self._interrupted or not self._thread.is_alive()

    def call(self, operation: str, args_json: str) -> str:
        import asyncio

        # Until the call ends: interrupted even before its task is known, V8
        # starts again at the next call, whose closing cancels the task.
        self._interrupted = True
        outcome = _Outcome()
        # Its task, once started, in V8's thread.
        tasks: list[asyncio.Task[Any]] = []

        def end(task: asyncio.Task[Any]) -> None:
            if task.cancelled():
                outcome.cancelled = True
            elif task.exception() is not None:
                outcome.error = task.exception()
            else:
                outcome.result = task.result()
            outcome.set()

        def start() -> None:
            task = self._loop.create_task(self._call(operation, args_json))
            tasks.append(task)
            task.add_done_callback(end)

        def cancel() -> None:
            # After start(), which the loop runs first.
            for task in tasks:
                task.cancel()

        self._loop.call_soon_threadsafe(start)
        try:
            # Waited for a while at a time: a wait without end cannot be
            # interrupted on Windows before Python 3.14.
            while not outcome.wait(0.1):
                pass
            if outcome.cancelled:
                # By cancel_calls(), at exit.
                raise concurrent.futures.CancelledError
        except BaseException:
            # Interrupted: V8 stops converting, rather than hold the calls
            # that follow.
            if outcome.done and not outcome.cancelled:
                # Ended on its own: V8 is as it was.
                self._interrupted = False
            else:
                with contextlib.suppress(RuntimeError):  # The loop has closed.
                    self._loop.call_soon_threadsafe(cancel)
            if (
                _exiting
                and not (outcome.done and not outcome.cancelled)
                and threading.current_thread() is not threading.main_thread()
            ):
                # Cancelled at exit, in a daemon thread: ended quietly.
                raise SystemExit from None
            raise
        self._interrupted = False
        if outcome.error is not None:
            raise outcome.error
        return cast("str", outcome.result)

    def cancel_calls(self) -> None:
        """Cancels the calls under way, from any thread."""
        import asyncio

        def cancel() -> None:
            for task in asyncio.all_tasks(self._loop):
                task.cancel()

        try:
            self._loop.call_soon_threadsafe(cancel)
        except RuntimeError:
            pass  # The loop has closed.

    def close(self) -> None:
        if not self._thread.is_alive():
            return

        async def close() -> None:
            import asyncio

            # The calls cancelled end first: their tasks would be destroyed
            # pending.
            tasks = asyncio.all_tasks() - {asyncio.current_task()}
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            self._discard()

        try:
            self._loop.call_soon_threadsafe(
                lambda: self._loop.create_task(close())
            )
        except RuntimeError:
            return  # The loop has closed.
        # Not forever: V8 stuck in a call must not hang the exit.
        self._thread.join(timeout=5)
        if self._thread.is_alive():
            _v8_unclosed.append(self)


# A call of QuickJS whose arguments are at least this long, in characters of
# JSON, runs in a thread of the engine's own, where the caller waits for it
# and can be interrupted. A shorter one runs where it is called: it takes
# QuickJS a fraction of a second at most, even on the slowest input, and the
# thread would cost it more than it takes.
_QUICKJS_APART_FROM = 300
# The stack of that thread: QuickJS's own limit is below it everywhere,
# where the default of a thread is not (128 kB under musl).
_QUICKJS_STACK = 8 * 1024 * 1024
# After the system has refused that thread, the long calls run where they
# are called for so long before it is asked for again: under Python 3.11
# and 3.12, each refused thread leaks some hundreds of bytes.
_QUICKJS_REFUSED_FOR = 1.0
_stack_size_lock = threading.RLock()
# In a process forked from a thread that is not the main one, every call of
# QuickJS runs where it is called, as a short one does: when that thread
# ends, Python does not end the process as it does after a main thread, and
# the thread of the engine, waiting for a call, would keep it for ever.
# Asked of the process too, where the package is imported: forked before,
# the child has no word of the fork, but its main thread is the thread that
# forked, which threading keeps as it was made, where the main thread of a
# process that was not forked so is of a class of its own. A name that
# threading does not publish: without it, the fork alone tells. The process
# does not tell of a thread that threading did not start (one of C code, or
# of ``_thread.start_new_thread``): threading takes it for a main thread
# once it has forked. A child forked from one before the package is
# imported runs its long calls in the engine's thread: after the first of
# them, it ends by ``os._exit()`` alone.
_quickjs_in_place = not isinstance(
    threading.main_thread(), getattr(threading, "_MainThread", object)
)


def _green() -> bool:
    """Whether gevent or eventlet has patched :mod:`threading`."""
    monkey = sys.modules.get("gevent.monkey")
    if monkey is not None and monkey.is_module_patched("threading"):
        return True
    patcher = sys.modules.get("eventlet.patcher")
    return patcher is not None and bool(patcher.is_monkey_patched("thread"))


class _Job:
    """A call given to QuickJS's thread, and what came of it."""

    __slots__ = ("args_json", "done", "error", "operation", "result")

    def __init__(self, operation: str, args_json: str) -> None:
        self.operation = operation
        self.args_json = args_json
        self.done = _Outcome()
        self.result: str | None = None
        self.error: BaseException | None = None


class _QuickJSBackend:
    name = "quickjs"
    serial: int
    # Whether the long calls run in the engine's thread.
    apart = True

    def __init__(self) -> None:
        if _quickjs is None:
            raise ImportError(_quickjs_error)
        self._context = _quickjs.Context()
        self._context.eval(_read("polyfills.js"))
        self._context.eval(_read("greek_conversion.js"))
        self._call: Callable[[str, str], str] = self._context.eval(
            "__greekConversion.call"
        )
        # The thread of the long calls, started with the first of them.
        self._jobs: _SimpleQueue[_Job | None] = _SimpleQueue()
        self._thread: threading.Thread | None = None
        self._interrupted = False
        # When the thread can be asked for again, after a refusal.
        self._refused_until = 0.0

    @property
    def interrupted(self) -> bool:
        """Whether QuickJS must start again: a call was interrupted, and its
        conversion stopped, in a context that no call can use again, or its
        thread was half started."""
        return self._interrupted

    def call(self, operation: str, args_json: str) -> str:
        if (
            len(args_json) < _QUICKJS_APART_FROM
            or not self.apart
            or _quickjs_in_place
            # The interpreter ends, and with it the threads: the engine's
            # would never answer.
            or sys.is_finalizing()
            # gevent's or eventlet's threads are greenlets of one thread:
            # the caller, waiting, would let another in, under a lock made
            # before the patch, while QuickJS converts.
            or _green()
        ):
            return self._call(operation, args_json)
        # QuickJS runs a call to its end, and Python handles no signal
        # meanwhile: Ctrl+C would wait for the conversion, of minutes for
        # the slowest inputs. Run in a thread apart, it leaves the caller
        # waiting in Python, where it can be interrupted.
        job = _Job(operation, args_json)
        # Until the call ends: an interruption leaves QuickJS stopped in
        # its conversion, or its thread half started.
        self._interrupted = True
        thread = self._thread
        if thread is None or not thread.is_alive():
            # None yet, or ended before a fork.
            refused = time.monotonic() < self._refused_until
            if not refused:
                try:
                    thread = self._thread = self._start()
                except RuntimeError:
                    refused = True
                    self._refused_until = time.monotonic() + _QUICKJS_REFUSED_FOR
            if refused:
                # The system refuses a thread (a limit on the processes or
                # threads of a user, or of a container): the call runs
                # where it is called, as a short one does, and as every
                # call did before the thread; only its interruption is
                # lost. A long call asks for the thread again a second
                # later.
                self._interrupted = False
                return self._call(operation, args_json)
        try:
            self._jobs.put(job)
            # Waited for a while at a time: a wait without end cannot be
            # interrupted on Windows before Python 3.14.
            while not job.done.wait(0.1):
                pass
        except BaseException:
            # Interrupted: the calls that follow take a new engine rather
            # than wait for this one.
            if job.done.done:
                # Ended meanwhile: QuickJS is as it was.
                self._interrupted = False
            else:
                # QuickJS has no call that stops a conversion from another
                # thread: its time limit is read when a call starts. The
                # limit of its stack is read wherever it checks its stack:
                # with one byte, the next check fails, and the conversion
                # ends in a fraction of a second with the error of a stack
                # that overflows, which nothing waits for, rather than run
                # to its end with a core and the memory of its text. Not
                # the limit of its memory, which stops it too: an
                # allocation that fails where quickjs-ng holds that none
                # can (the properties of a new array) crashes the process.
                # The limit is written here while the other thread reads
                # it, which the binding does not provide for: two words, in
                # an engine that no call uses again. Written while a call
                # starts, it is lost, and the conversion runs to its end.
                self._context.set_max_stack_size(1)
                # Its thread ends with the conversion.
                self._jobs.put(None)
            raise
        self._interrupted = False
        error, result = job.error, job.result
        del job
        if error is not None:
            try:
                raise error
            finally:
                del error
        return cast("str", result)

    def _start(self) -> threading.Thread:
        self._jobs = _SimpleQueue()
        thread = _EngineThread(
            target=self._run,
            args=(self._jobs,),
            name="greek-conversion-quickjs",
            daemon=True,
        )
        # The size of a thread's stack is set for the threads started after
        # it, by any thread: set for this one alone, as far as can be.
        def start() -> None:
            try:
                former = threading.stack_size(_QUICKJS_STACK)
            except (ValueError, RuntimeError):
                # Not a size that the platform takes: its default.
                thread.start()
                return
            try:
                thread.start()
            finally:
                threading.stack_size(former)

        _holding(_stack_size_lock, start)
        return thread

    def _run(self, jobs: _SimpleQueue[_Job | None]) -> None:
        while True:
            job = jobs.get()
            if job is None:
                return
            try:
                job.result = self._call(job.operation, job.args_json)
            except BaseException as error:  # noqa: BLE001 - raised in the caller.
                job.error = error
            job.done.set()
            # Not kept until the next call: its text and its result.
            del job

    def close(self) -> None:
        # Its thread ends after the call under way, if any.
        self._jobs.put(None)

    def rest(self) -> None:
        """Ends the thread, idle, before a fork: started again at the next
        long call. Called with the lock held."""
        thread = self._thread
        if thread is not None and not self._interrupted:
            self._thread = None
            self._jobs.put(None)
            thread.join(timeout=1)


_FACTORIES: dict[str, Callable[[], _Backend]] = {
    "v8": _V8Backend,
    "quickjs": _QuickJSBackend,
}
# The module that each engine needs, to tell whether it is installed.
_MODULES = {"v8": "py_mini_racer", "quickjs": "quickjs"}

_lock = threading.RLock()
# The engines started in this process, by name.
_backends: dict[str, _Backend] = {}
_requested: Engine | None = None
# The mode in force, "auto" or an engine, once resolved; None before.
_mode: Engine | None = None
# The engine of the last call, for the tests.
_last: str | None = None
# In the auto mode, before V8 starts: the time, in microseconds, that it
# would have saved on the conversions given to QuickJS; and whether it has
# failed to start, which leaves QuickJS alone.
_savings = 0.0
_v8_failed = False
# The serial number of the next engine started: an object made in an engine
# belongs to one process and one engine started, and is made again in any
# other.
_serials = itertools.count()
# Engines left behind in a forked child, kept from being collected: closing
# one would wait for a thread that only exists in the parent.
_abandoned: list[_Backend] = []
# Objects collected, whose engine side is released at the next call into
# that engine. A finalizer only appends here: it may run in any thread,
# including mini-racer's own, which must never wait for the lock.
_pending: collections.deque[tuple[str, tuple[int, int], int]] = collections.deque()


# The thread whose call is under way, or that starts or closes an engine, by
# number, or None. Set with the lock held.
_caller: int | None = None
# Whether the engines are to be closed at the next call: set_engine() was
# called from within one.
_close_next = False

_SPARE = "spare"
# The engine of the calls made from within another: QuickJS, run where they
# are made. Its lock is taken last, and nothing is waited for while it is
# held. The objects made in it belong to the engine "spare", and wait in a
# queue of their own to be released there.
_spare: _QuickJSBackend | None = None
_spare_lock = threading.RLock()
_spare_pending: collections.deque[tuple[str, tuple[int, int], int]] = (
    collections.deque()
)


_T = TypeVar("_T")


def _holding(
    lock: Any, work: Callable[[], _T], acquire: Callable[[], bool] | None = None
) -> _T | None:
    """Runs ``work`` with ``lock``, a reentrant lock, held, and returns what
    it returns, or None if ``acquire`` does not take the lock. ``with lock``
    may leave it held: under Python 3.14, an exception that a signal handler
    raises (Ctrl+C) may come between the lock taken and the block entered,
    and the other threads would then wait for ever (#417). So the lock is
    taken within the ``try``, and given back down to the depth that this
    thread held it at, again if an interruption breaks that off, which is
    raised after."""
    count = getattr(lock, "_recursion_count", None)
    if count is None:  # pragma: no cover - PyPy, should it have none.
        if not (lock.acquire() if acquire is None else acquire()):
            return None
        try:
            return work()
        finally:
            lock.release()
    held = count()
    # Known before the lock is taken: in the `finally`, a call is a place
    # where an interruption may come.
    once = not held and type(lock) is _thread.RLock
    try:
        if not (lock.acquire() if acquire is None else acquire()):
            return None
        return work()
    finally:
        if once:
            # Taken once at most: given back by one call of C, which checks
            # whose it is, and before which nothing is interrupted; the loop
            # of _release_to() may be, on its way back.
            try:
                lock.release()
            except RuntimeError:
                pass  # Not taken by this thread.
        else:
            late = _release_to(lock, count, held)
            if late is not None:
                raise late


def _release_to(
    lock: Any, count: Callable[[], int], held: int
) -> BaseException | None:
    """Gives ``lock`` back down to the depth ``held``, again if an
    interruption breaks that off, and returns the last interruption."""
    late: BaseException | None = None
    while True:
        try:
            while count() > held:
                lock.release()
            return late
        except BaseException as error:  # noqa: BLE001 - returned.
            late = error


def _depth(lock: Any) -> int:
    """How deep this thread holds ``lock``, a reentrant lock."""
    count = getattr(lock, "_recursion_count", None)
    if count is None:  # pragma: no cover - PyPy, should it have none.
        return 1 if lock._is_owned() else 0
    return cast("int", count())


def _as_caller(work: Callable[[], _T]) -> _T:
    """Runs ``work`` with the lock held, as the call under way
    (``_caller``)."""

    def own() -> _T:
        global _caller
        try:
            _caller = _thread_number()
            return work()
        finally:
            _caller = None

    return cast("_T", _holding(_lock, own))


def _within_a_call() -> bool:
    """Whether the thread that asks is within a call, its own or one that
    waits for it, which a finalizer (``__del__``) that converts is, when the
    garbage collector runs it there:

    - in the thread whose call is under way, where the lock, which that
      thread holds, would let it in: it would find the engine half-way
      through a call, and take it for one that was interrupted. A signal
      handler that converts is there too;
    - in the thread of an engine, or one that V8 calls Python from: the
      call under way waits for that thread, which would wait for the lock.

    Such a call is given the spare engine, and takes nothing of the one
    under way."""
    number = _thread_number()
    if number in _serving:
        return True
    if _caller == number:
        # The lock tells, if an interruption kept the call from saying that
        # it had ended.
        return _lock._is_owned()  # type: ignore[attr-defined,no-any-return]
    thread = threading._active.get(number)  # type: ignore[attr-defined]
    if thread is not None and not isinstance(thread, threading._DummyThread):
        return isinstance(thread, _EngineThread) and thread.serves
    # A thread that `threading` does not know: one that has not finished
    # starting, or one of C code, as V8's are, which the frame that they
    # start with tells.
    frame = sys._getframe()
    while frame.f_back is not None:
        frame = frame.f_back
    if str(frame.f_globals.get("__name__")).startswith("py_mini_racer"):
        return True
    if _green():
        return False
    if sys.version_info < (3, 12) and _v8_initialized_in_main is not None:
        # The collector runs wherever C code allocates, before the first
        # frame of mini-racer too: nothing tells V8's threads from those of
        # other C code, which are all served apart.
        return True
    return any(
        isinstance(thread, _EngineThread)
        for thread in list(threading._limbo)  # type: ignore[attr-defined]
    )


def _spare_engine() -> _QuickJSBackend:
    """The spare engine, started if needed, with the objects collected that
    it holds released. Called with its lock held."""
    global _spare
    backend = _spare
    if backend is None:
        backend = cast("_QuickJSBackend", _create("quickjs"))
        backend.serial = next(_serials)
        # In place, whatever the length: a call must wait for no thread.
        backend.apart = False
        _spare = backend
    ids = []
    while _spare_pending:
        _, made_by, id_ = _spare_pending.popleft()
        if made_by == _owner(backend):
            ids.append(id_)
    if ids:
        _raw(backend, "release", (ids,))
    return backend


def _owner(backend: _Backend) -> tuple[int, int]:
    return (os.getpid(), backend.serial)


def _installed(engine: str) -> bool:
    return importlib.util.find_spec(_MODULES[engine]) is not None


def _close_all() -> None:
    """Closes the engines started. Called with the lock held."""
    global _savings, _spare, _v8_failed
    _savings = 0.0
    _v8_failed = False
    # A call that has it keeps it to its end.
    _spare = None
    backends = list(_backends.values())
    # Forgotten first: interrupted, a closing leaves no engine closed in use.
    _backends.clear()
    for backend in backends:
        backend.close()


def set_engine(name: Engine | None) -> None:
    """Chooses the engine, ``"v8"`` or ``"quickjs"``, or ``"auto"``, which
    gives each conversion to the engine it takes the least time in, or
    ``None`` for the default: ``"auto"`` when V8 is installed, QuickJS
    otherwise. The engines started are closed; prepared options are made
    again in the next ones when they are next used. The name is typed
    :data:`Engine`; one read from a configuration is checked here all the
    same, or can be set in ``GREEK_CONVERSION_ENGINE``.

    >>> set_engine("quickjs")
    >>> engine_name()
    'quickjs'
    >>> set_engine(None)

    :raises ValueError: if the name is not ``"auto"``, ``"v8"``,
        ``"quickjs"``, or ``None``.
    """
    global _close_next, _requested, _mode
    if isinstance(name, str):
        # The text of a string, as a plain one, checked as
        # such: its `__str__` and its `__eq__` are its own (a `(str, Enum)`
        # member's `str()` is `"Choice.QUICKJS"`). A proxy whose `__class__`
        # says `str` (Django's `SimpleLazyObject`, `wrapt.ObjectProxy`) is
        # not one, and gives its text by `str()`.
        text = name if issubclass(type(name), str) else str(name)
        name = cast("Engine", str.__str__(text))
    # A string, of which a mode is one: a value that only compares equal to
    # one (a `UserString`) would key the engines, which name them as strings.
    if name is not None and (not isinstance(name, str) or name not in MODES):
        given = repr(name) if isinstance(name, str) else shown(name)
        raise ValueError(f"Unknown engine: {given}; expected one of {MODES}.")
    if _within_a_call():
        # The engine of the call under way serves it to its end.
        _requested = name
        _mode = None
        _close_next = True
        return

    def close() -> None:
        global _close_next, _requested, _mode
        if _backends:
            _log.debug("Closed by set_engine(): %s.", ", ".join(sorted(_backends)))
        # First: a finalizer that calls set_engine() meanwhile is heard.
        _requested = name
        _mode = None
        _close_next = False
        _close_all()

    _as_caller(close)


def engine_name() -> Engine:
    """The engine in use, ``"v8"`` or ``"quickjs"``, started if needed, or
    ``"auto"``, whose engines start at their first use.

    >>> engine_name() in ("auto", "v8", "quickjs")
    True
    """
    if _within_a_call():
        return _resolve_mode()

    def start() -> Engine:
        mode = _resolve_mode()
        if mode != "auto":
            _get(mode)
        return mode

    return _as_caller(start)


def _resolve_mode() -> Engine:
    """The mode in force, resolved once. Called with the lock held."""
    global _mode
    if _mode is not None:
        return _mode
    mode: Engine
    requested = _requested or os.environ.get("GREEK_CONVERSION_ENGINE") or None
    if requested is None:
        mode = "auto" if _installed("v8") and _installed("quickjs") else (
            "v8" if _installed("v8") else "quickjs"
        )
    elif requested not in MODES:
        raise ValueError(f"Unknown engine: {requested!r}; expected one of {MODES}.")
    elif requested == "auto" and not _installed("v8"):
        raise ImportError(
            "The auto mode chooses between QuickJS and V8, which is not "
            "installed: pip install greek-conversion[v8]."
        )
    else:
        mode = cast(Engine, requested)
    _mode = mode
    return mode


def _create(name: str) -> _Backend:
    try:
        return _FACTORIES[name]()
    except ImportError as error:
        remedy = (
            "pip install greek-conversion[v8]" if name == "v8" else "pip install quickjs-ng"
        )
        raise ImportError(f"The {name} engine is not installed: {remedy} ({error}).") from error


def _outside() -> int:
    """The ``stacklevel`` of a warning given by the function that calls this
    one: the first frame outside the package, however deep the call."""
    frame = sys._getframe(1)
    level = 1
    package = __name__.rpartition(".")[0]
    while frame.f_back is not None:
        # Not a module of the user that a name only starts like it.
        name = str(frame.f_globals.get("__name__", ""))
        if name != package and not name.startswith(package + "."):
            break
        frame = frame.f_back
        level += 1
    return level


def _get(name: str) -> _Backend:
    """The engine ``name``, started if needed; in the auto mode, QuickJS if
    V8 fails to start, for the rest of the process. Called with the lock
    held."""
    global _v8_failed
    if name == "v8" and sys.is_finalizing():
        # The interpreter ends, and with it the threads: V8's would never
        # start, nor answer. QuickJS converts where it is called, if it can
        # still start, and raises otherwise.
        name = "quickjs"
    backend = _backends.get(name)
    restarted = False
    if backend is not None and getattr(backend, "interrupted", False):
        # Interrupted, or its thread ended: started again.
        del _backends[name]
        backend.close()
        backend = None
        restarted = True
    if backend is None:
        start = time.perf_counter()
        try:
            backend = _create(name)
        except Exception as error:
            if name != "v8" or _mode != "auto":
                raise
            # Installed, but broken: QuickJS converts the same, more slowly.
            _v8_failed = True
            warnings.warn(
                f"V8 cannot start, and QuickJS converts alone: {error}",
                RuntimeWarning,
                stacklevel=_outside(),
            )
            return _get("quickjs")
        backend.serial = next(_serials)
        _backends[name] = backend
        if _log.isEnabledFor(logging.DEBUG):
            _log_start(name, (time.perf_counter() - start) * 1000, restarted)
    return backend


def _log_start(name: str, milliseconds: float, restarted: bool) -> None:
    if restarted:
        why = ", after an interrupted call or the end of its thread"
    elif name == "v8" and _mode == "auto":
        # The time that the calls given to QuickJS took more than V8 would
        # have: what started it (`_should_start_v8()`).
        why = f", after {_savings / 1000:.0f} ms lost to QuickJS"
    else:
        why = ""
    _log.debug(
        "%s %s in %.0f ms (%s mode)%s.",
        "V8" if name == "v8" else "QuickJS",
        "started again" if restarted else "started",
        milliseconds,
        _mode,
        why,
    )


# What a call costs each engine, in microseconds: a fixed cost, a cost for
# each string, and a cost for each character, by the formats read and
# written, and by the kind of operation. Measured on Thucydides 1.1-10
# (python/scripts/engine_costs.py): the ratios between the engines hold
# from one machine to another better than the times, and where the two
# engines cross, a choice a little off costs little, both costing the same.
_CALL = {"quickjs": 20.0, "v8": 400.0}
_STRING = {"quickjs": 15.0, "v8": 3.0}
# Each engine, per character, by (format read, format written), for a
# conversion; V8's once its compiler has warmed, as it soon does.
_CHARACTER = {
    "quickjs": {
        ("greek", "greek"): 1.96,
        ("greek", "beta-code"): 1.36,
        ("greek", "transliteration"): 2.63,
        ("beta-code", "greek"): 2.15,
        ("beta-code", "beta-code"): 1.58,
        ("beta-code", "transliteration"): 2.70,
        ("transliteration", "greek"): 3.69,
        ("transliteration", "beta-code"): 2.93,
        ("transliteration", "transliteration"): 4.23,
    },
    "v8": {
        ("greek", "greek"): 0.17,
        ("greek", "beta-code"): 0.16,
        ("greek", "transliteration"): 0.28,
        ("beta-code", "greek"): 0.15,
        ("beta-code", "beta-code"): 0.16,
        ("beta-code", "transliteration"): 0.22,
        ("transliteration", "greek"): 0.25,
        ("transliteration", "beta-code"): 0.23,
        ("transliteration", "transliteration"): 0.30,
    },
}
# Each kind of operation, as a multiple of each engine's cost per character
# of a conversion.
_KIND = {
    "convert": {"quickjs": 1.0, "v8": 1.0},
    "detailed": {"quickjs": 3.5, "v8": 6.0},
    "passages": {"quickjs": 1.5, "v8": 1.7},
    "passages detailed": {"quickjs": 5.5, "v8": 8.0},
}
# What starting V8 costs, in microseconds: the auto mode starts it once the
# time it would have saved reaches this cost, which bounds what a program
# loses either way, starting it for one long text or not starting it for
# many.
_V8_START = 70_000.0
# The conversions of the bridge: whether they take many strings, the
# positions of the format read (None for the Greek passages of a text) and
# written, and their kind.
_CONVERSIONS: dict[str, tuple[bool, int | None, int, str]] = {
    "convert": (False, 1, 2, "convert"),
    "reencode": (False, 1, 1, "convert"),
    "convertDetailed": (False, 1, 2, "detailed"),
    "convertGreekPassages": (False, None, 1, "passages"),
    "convertGreekPassagesDetailed": (False, None, 1, "passages detailed"),
    "convertMany": (True, 1, 2, "convert"),
    "reencodeMany": (True, 1, 1, "convert"),
    "convertDetailedMany": (True, 1, 2, "detailed"),
}


def _choose(operation: str, args: tuple[Any, ...]) -> str:
    """The engine of a call. In the auto mode, the one that a conversion
    should take the least time in, V8 once started; any other operation
    goes to an engine started already, QuickJS first. Called with the lock
    held."""
    mode = _resolve_mode()
    if mode != "auto":
        return mode
    conversion = _CONVERSIONS.get(operation)
    if conversion is None:
        # Prepared options, made where the last conversion ran, as those that
        # follow are likely to; the rest anywhere, QuickJS first.
        if operation == "make" and _last in _backends:
            return cast("str", _last)
        return "v8" if "v8" in _backends and "quickjs" not in _backends else "quickjs"
    many, read, written, kind = conversion
    try:
        texts = args[0] if many else (args[0],)
        strings = len(texts)
        characters = sum(map(len, texts))
        formats = ("greek" if read is None else args[read], args[written])
        costs = {
            engine: _CALL[engine]
            + _STRING[engine] * strings
            + _CHARACTER[engine][formats] * _KIND[kind][engine] * characters
            for engine in ENGINES
        }
    except (IndexError, KeyError, TypeError):
        # A call that the library will refuse, with the same error in
        # either engine.
        return "quickjs"
    if costs["v8"] >= costs["quickjs"]:
        return "quickjs"
    if "v8" in _backends:
        return "v8"
    return "v8" if _should_start_v8(costs["quickjs"] - costs["v8"]) else "quickjs"


def _should_start_v8(saving: float) -> bool:
    """Whether the auto mode starts V8 now, for a call that it would convert
    ``saving`` microseconds faster. V8 starts once the time it would have
    saved reaches the cost of its start, and never again once it has failed
    to start. Called with the lock held."""
    global _savings
    if _v8_failed:
        return False
    _savings += saving
    return _savings >= _V8_START


# Whether the thread forking took the lock, and whether it is a main thread.
_fork_state = threading.local()


def _before_fork() -> None:
    """Closes V8 before a fork, if mini-racer was loaded outside a main
    thread: the child would crash making a context. The lock is held until
    the fork ends, so that no thread starts V8 meanwhile; not long, if
    another holds it. QuickJS's thread, idle, is ended first: Python warns
    against a fork in a process of several threads, and the child would not
    have it."""
    global _caller
    _fork_state.locked = False
    # Set below if the lock is taken across the fork: none of an earlier one.
    with contextlib.suppress(AttributeError):
        del _fork_state.depth
    # This thread's own, or None, once it has the lock.
    caller: int | None
    # Asked here: in the child, the thread that forked is the main one.
    _fork_state.off_main = (
        threading.current_thread() is not threading.main_thread()
    )
    # Only where it leaves one thread: with others, Python warns all the
    # same, and the thread would wait for them to end.
    if threading.active_count() == 2:

        def rest() -> None:
            global _caller
            caller = _caller
            try:
                _caller = _thread_number()
                quickjs = _backends.get("quickjs")
                if isinstance(quickjs, _QuickJSBackend):
                    quickjs.rest()
            finally:
                _caller = caller

        _holding(_lock, rest, lambda: _lock.acquire(blocking=False))
    if _v8_initialized_in_main is False:
        # Loaded outside a main thread: the child would crash.
        _fork_state.depth = _depth(_lock)
        _fork_state.locked = _lock.acquire(timeout=1)
        if _fork_state.locked and "v8" in _backends:
            backend = cast("_V8Backend", _backends.pop("v8"))
            caller = _caller
            try:
                _caller = _thread_number()
                backend.close()
            finally:
                _caller = caller
            _log.debug(
                "V8 closed before a fork: mini-racer was loaded outside a main "
                "thread, and the child would crash; it starts again at the next "
                "call that it converts."
            )
        _v8_unclosed[:] = [
            backend for backend in _v8_unclosed if backend._thread.is_alive()
        ]
    # Held across the fork: a thread that starts QuickJS's meanwhile would
    # leave the child the lock held and the size of its stacks changed. Not
    # waited for without end: another thread that forks holds it too. Taken
    # last, as a call takes it: after the lock.
    _fork_state.stack_depth = _depth(_stack_size_lock)
    _stack_size_lock.acquire(timeout=1)


def _after_fork_in_parent() -> None:
    # Down to the depths held before: an interruption may have come after a
    # lock taken, before its flag was set.
    if hasattr(_fork_state, "stack_depth"):
        _release_to(
            _stack_size_lock,
            lambda: _depth(_stack_size_lock),
            _fork_state.stack_depth,
        )
        del _fork_state.stack_depth
    if hasattr(_fork_state, "depth"):
        _release_to(_lock, lambda: _depth(_lock), _fork_state.depth)
        del _fork_state.depth


def _after_fork_in_child() -> None:
    # The lock may have been held by another thread of the parent, and V8's
    # thread does not exist in the child: start afresh.
    global _caller, _lock, _quickjs_in_place, _savings, _spare, _spare_lock
    global _stack_size_lock, _v8_failed, _v8_forked_unsafely
    # Held by this thread since before the fork, whether or not its flag was
    # set.
    locked = hasattr(_fork_state, "depth") and _depth(_lock) > _fork_state.depth
    with contextlib.suppress(AttributeError):
        del _fork_state.depth
    _lock = threading.RLock()
    _caller = None
    # The threads of the engines do not exist here, but for one that forked,
    # which is now the main one.
    _serving.clear()
    thread = threading._active.get(_thread_number())  # type: ignore[attr-defined]
    if isinstance(thread, _EngineThread):
        thread.serves = False
    # Another thread of the parent was perhaps in it.
    _spare_lock = threading.RLock()
    if _spare is not None:
        _abandoned.append(_spare)
        _spare = None
    _spare_pending.clear()
    if getattr(_fork_state, "off_main", False):
        # And in the processes forked from this one.
        _quickjs_in_place = True
    stack_depth = getattr(_fork_state, "stack_depth", None)
    with contextlib.suppress(AttributeError):
        del _fork_state.stack_depth
    if stack_depth is not None and _depth(_stack_size_lock) > stack_depth:
        # Held by this thread since before the fork.
        _release_to(_stack_size_lock, lambda: _depth(_stack_size_lock), stack_depth)
    else:
        # Held, perhaps, by a thread of the parent that does not exist here.
        _stack_size_lock = threading.RLock()
    _savings = 0.0
    _v8_failed = False
    if _v8_initialized_in_main is False and (
        "v8" in _backends
        or _v8_unclosed
        or not locked
    ):
        _v8_forked_unsafely = True
    if _backends:
        _abandoned.extend(_backends.values())
        _backends.clear()
    _pending.clear()


# Once: a module loaded again (importlib.reload) keeps its globals, and the
# hooks registered the first time, which act on them. Registered twice, the
# second would wait for the lock of the stack sizes that the first holds,
# and leave it held after the fork.
if hasattr(os, "register_at_fork") and "_fork_hooks" not in globals():
    _fork_hooks = True
    os.register_at_fork(
        before=_before_fork,
        after_in_parent=_after_fork_in_parent,
        after_in_child=_after_fork_in_child,
    )


@atexit.register
def _close() -> None:
    global _exiting
    _exiting = True
    # Not forever: a thread that dies holding the lock must not hang the exit.
    deadline = time.monotonic() + 5

    def acquire() -> bool:
        while not _lock.acquire(timeout=0.1):
            # Daemon threads converting: their calls are cancelled, rather
            # than waited for, again for the next.
            backend = _backends.get("v8")
            if isinstance(backend, _V8Backend):
                backend.cancel_calls()
            if time.monotonic() > deadline:
                return False
        return True

    def close() -> None:
        global _caller
        try:
            _caller = _thread_number()
            _close_all()
        finally:
            _caller = None

    _holding(_lock, close, acquire)


class JavaScriptError(RuntimeError):
    """An error of the library that has no Python counterpart: a bug, which
    should be reported."""


class _HandleState:
    """Where an object lives in each engine: the process and the engine
    started that it was made in, and its number there. Once it is made,
    ``paired`` and ``markers`` say whether its arguments hold surrogates in a
    row, or the characters that keep them apart (``_raw()``)."""

    __slots__ = ("markers", "paired", "places")

    def __init__(self) -> None:
        self.places: dict[str, tuple[tuple[int, int], int]] = {}
        self.paired = False
        self.markers = False


def _forget(state: _HandleState) -> None:
    try:
        pid = os.getpid()
        for engine, (made_by, id_) in list(state.places.items()):
            if made_by[0] == pid:
                (_spare_pending if engine == _SPARE else _pending).append(
                    (engine, made_by, id_)
                )
    except Exception:  # noqa: BLE001, S110 - at shutdown, modules may be gone.
        pass


class Handle:
    """An object of the library made in the engine from a mapping, which
    stays on the Python side: made again in another engine or process,
    released when collected, picklable."""

    __slots__ = ("__weakref__", "_payload", "_state")

    _operation: ClassVar[str]

    def __init__(self, payload: Any) -> None:
        self._payload = payload
        self._state = _HandleState()
        weakref.finalize(self, _forget, self._state)

    def _arguments(self) -> tuple[Any, ...]:
        return (self._payload,)

    @classmethod
    def _restore(cls, payload: Any) -> Handle:
        return cls(payload)

    def __reduce__(self) -> tuple[Any, ...]:
        return (type(self)._restore, (self._payload,))

    # Immutable: a copy is the object itself.
    def __copy__(self) -> Handle:
        return self

    def __deepcopy__(self, memo: dict[int, Any]) -> Handle:
        return self


def _resolve(handle: Handle, name: str, backend: _Backend) -> int:
    """The number of a handle in the engine ``name``, made if needed. Called
    with the lock held."""
    owner = _owner(backend)
    place = handle._state.places.get(name)
    if place is None or place[0] != owner:
        arguments = handle._arguments()
        written = _json(arguments)
        handle._state.paired = _PAIRED.search(written) is not None
        handle._state.markers = _MARKERS.search(written) is not None
        place = (owner, _raw(backend, handle._operation, arguments))
        handle._state.places[name] = place
    return place[1]


def _drain() -> None:
    """Releases, in each engine started, the objects collected that it
    holds. Called with the lock held. An engine interrupted is left alone:
    it starts again at its next call, without its objects, and a release
    that succeeded would mark it as sound."""
    ids: dict[str, list[int]] = {}
    owners: dict[str, tuple[int, int]] = {}
    while _pending:
        engine, made_by, id_ = _pending.popleft()
        backend = _backends.get(engine)
        if (
            backend is not None
            and made_by == _owner(backend)
            and not getattr(backend, "interrupted", False)
        ):
            ids.setdefault(engine, []).append(id_)
            owners[engine] = made_by
    released: list[str] = []
    try:
        for engine, collected in ids.items():
            try:
                _raw(_backends[engine], "release", (collected,))
            except Exception:
                # A release that fails is not tried again at every call.
                released.append(engine)
                raise
            released.append(engine)
    finally:
        # Interrupted (Ctrl+C), or after a failure, the objects of the
        # engines not released yet wait for the next call, rather than stay
        # in a QuickJS that keeps them until the process ends. An engine
        # interrupted in its release starts again without its own; a number
        # released twice is harmless, as numbers are never given again.
        for engine, collected in ids.items():
            if engine not in released:
                _pending.extend((engine, owners[engine], id_) for id_ in collected)


_SURROGATE = re.compile("[\ud800-\udfff]")
# A high surrogate followed by a low one: two code points in Python, which
# JavaScript would read as one character. The high one crosses the bridge
# as a code point of the end of the private use plane 16, which the result
# gives back; the library keeps those of plane 15 for custom characters.
_PAIRED = re.compile("[\ud800-\udbff](?=[\udc00-\udfff])")
_MARKER = 0x10FC00
_MARKERS = re.compile("[\U0010fc00-\U0010ffff]")
_UNMARK = {_MARKER + offset: 0xD800 + offset for offset in range(0x400)}


def _json(args: tuple[Any, ...]) -> str:
    # NaN and infinities are refused here, as ValueError: JSON has none.
    return json.dumps(args, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def _raw(
    backend: _Backend,
    operation: str,
    args: tuple[Any, ...],
    handles: Sequence[Handle] = (),
) -> Any:
    """Runs one operation in an engine. The objects that ``args`` number,
    ``handles``, were sent before: what they hold may come back in the
    result, and is part of the call as far as surrogates go."""
    args_json = _json(args)
    marked = any(handle._state.paired for handle in handles)
    if marked or _SURROGATE.search(args_json):
        marked = marked or _PAIRED.search(args_json) is not None
        if marked and (
            _MARKERS.search(args_json)
            or any(handle._state.markers for handle in handles)
        ):
            raise ValueError(
                "The call holds a high surrogate followed by a low one, two "
                "code points that JavaScript would read as one character, and "
                "a character of U+10FC00 to U+10FFFF, which the package uses to "
                "keep them apart."
            )
        args_json = _PAIRED.sub(
            lambda match: chr(_MARKER + ord(match.group()) - 0xD800), args_json
        )
        # A surrogate cannot be encoded as UTF-8 for the engine: escaped, in
        # the strings of the JSON, where alone it can be.
        args_json = _SURROGATE.sub(
            lambda match: f"\\u{ord(match.group()):04x}", args_json
        )
    raw = backend.call(operation, args_json)
    result = json.loads(raw.translate(_UNMARK) if marked else raw)
    if "error" in result:
        from ._errors import from_javascript

        raise from_javascript(result["error"])
    return result["ok"]


def make(handle: Handle) -> None:
    """Makes a handle in an engine now, so that its errors are raised at
    once rather than at its first use."""
    if _within_a_call():
        _holding(_spare_lock, lambda: _resolve(handle, _SPARE, _spare_engine()))
        return

    def resolve() -> None:
        _settle()
        backend = _get(_choose("make", ()))
        _resolve(handle, backend.name, backend)

    _as_caller(resolve)


def call(
    operation: str, *args: Any, handles: Sequence[Handle | None] | None = None
) -> Any:
    """Runs one operation of the bridge and returns its value, or raises the
    Python counterpart of the JavaScript error. The numbers of ``handles``
    (``None`` for none) follow the arguments."""
    if _within_a_call():
        return _holding(
            _spare_lock,
            lambda: _run(_spare_engine(), _SPARE, operation, args, handles),
        )

    def run() -> Any:
        global _last
        _settle()
        backend = _get(_choose(operation, args))
        _last = backend.name
        return _run(backend, backend.name, operation, args, handles)

    return _as_caller(run)


def _settle() -> None:
    """What a call does before its own work: the engines closed, if
    set_engine() was called from within another call, and the objects
    collected released. Called with the lock held."""
    global _close_next
    if _close_next:
        _close_next = False
        _close_all()
    if _pending:
        _drain()


def _run(
    backend: _Backend,
    name: str,
    operation: str,
    args: tuple[Any, ...],
    handles: Sequence[Handle | None] | None,
) -> Any:
    if handles is not None:
        args = args + tuple(
            None if handle is None else _resolve(handle, name, backend)
            for handle in handles
        )
    given = [handle for handle in handles or () if handle is not None]
    return _raw(backend, operation, args, given)
