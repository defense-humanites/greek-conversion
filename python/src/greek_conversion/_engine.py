"""The embedded JavaScript engines that run the library's bundle.

Two engines evaluate the same bundle, and give the same results:

- ``"quickjs"``, through ``quickjs-ng``, a dependency of the package: an
  interpreter, small and quick to start, with a low cost per call, but
  several times slower than Node on a long text;
- ``"v8"``, through ``mini-racer`` (``pip install greek-conversion[v8]``):
  V8 with its JIT, as fast as Node inside the engine, but each call costs
  some hundreds of microseconds, and the wheel weighs 20 MB.

With both installed, the package runs in the ``"auto"`` mode: each
conversion goes to the engine that it should take the least time in, by its
operation, its formats, and the length of its text (:func:`_choose`).
QuickJS starts at its first use, and V8 once the time it would have saved
pays for its start; V8 runs in a thread of its own (:class:`_V8Backend`). :func:`set_engine`, or the environment
variable ``GREEK_CONVERSION_ENGINE``, chooses one engine, or the mode;
without V8, QuickJS serves alone. Calls are serialized by a lock, since
neither binding allows concurrent calls into one context.
"""

from __future__ import annotations

import atexit
import collections
import importlib.util
import json
import os
import queue
import re
import threading
import warnings
import weakref
from collections.abc import Callable, Sequence
from importlib import resources
from typing import Any, ClassVar, Protocol, cast

ENGINES = ("v8", "quickjs")
# What set_engine() takes: an engine, or the mode that chooses between them.
MODES = ("auto", *ENGINES)


class _Backend(Protocol):
    name: str

    def call(self, operation: str, args_json: str) -> str: ...

    def close(self) -> None: ...


def _read(name: str) -> str:
    return resources.files("greek_conversion").joinpath("_bundle", name).read_text(
        encoding="utf-8"
    )


# The event that each thread waits for V8 with.
_waiting = threading.local()
# The process that loaded mini-racer, if any: a process forked from it
# inherits a library that makes contexts in the calling thread only.
_v8_loaded_in: int | None = None


class _V8Backend:
    """V8 in a thread of its own, which makes, calls, and closes it: mini-racer
    crashes at exit when its context is closed after the thread that made it
    has ended, and binds the context to the event loop running where it is
    made, which may close before it. Calls come from any thread, and wait for
    this one.

    In a process forked from one that had loaded mini-racer, which makes a
    context in the calling thread only, V8 runs in the calling thread, as it
    did in the parent before its own thread."""

    name = "v8"

    def __init__(self) -> None:
        global _v8_loaded_in
        self._jobs: queue.SimpleQueue[
            tuple[Callable[[], Any], list[Any], threading.Event] | None
        ] = queue.SimpleQueue()
        self._context: Any = None
        self._thread: threading.Thread | None = None
        if _v8_loaded_in not in (None, os.getpid()):
            self._open()
            return
        _v8_loaded_in = os.getpid()
        # The library initialized in the calling thread, as without a thread
        # of V8's own: a process forked later makes its contexts then.
        try:
            from py_mini_racer._dll import init_mini_racer
        except ImportError:  # pragma: no cover - another version of mini-racer
            pass
        else:
            init_mini_racer(ignore_duplicate_init=True)
        self._thread = threading.Thread(
            target=self._serve, name="greek-conversion-v8", daemon=True
        )
        self._thread.start()
        try:
            self._run(self._open)
        except BaseException:
            self._jobs.put(None)
            raise

    def _open(self) -> None:
        from py_mini_racer import MiniRacer

        context = MiniRacer()
        try:
            context.eval(_read("greek_conversion.js"))
            self._call = cast(
                "Callable[[str, str], str]", context.eval("__greekConversion.call")
            )
        except BaseException:
            # Left open, its thread would keep the interpreter from exiting.
            context.close()
            raise
        self._context = context

    def _serve(self) -> None:
        while True:
            job = self._jobs.get()
            if job is None:
                return
            run, outcome, done = job
            try:
                outcome.append((True, run()))
            except BaseException as error:  # noqa: BLE001 - raised in the caller.
                outcome.append((False, error))
            done.set()

    def _run(self, run: Callable[[], Any]) -> Any:
        if self._thread is None or threading.current_thread() is self._thread:
            return run()
        outcome: list[Any] = []
        # One event for each calling thread, reused: calls are serialized.
        done = getattr(_waiting, "done", None)
        if done is None:
            done = _waiting.done = threading.Event()
        done.clear()
        self._jobs.put((run, outcome, done))
        # A job left behind by an interrupted wait may set the event too.
        while not outcome:
            done.wait()
            done.clear()
        succeeded, value = outcome[0]
        if not succeeded:
            raise value
        return value

    def call(self, operation: str, args_json: str) -> str:
        return cast("str", self._run(lambda: self._call(operation, args_json)))

    def close(self) -> None:
        if self._thread is None:
            if self._context is not None:
                self._context.close()
                self._context = None
            return
        if not self._thread.is_alive():
            return
        if self._context is not None:
            # Without it, mini-racer's thread keeps the interpreter from
            # exiting.
            self._run(self._context.close)
            self._context = None
        self._jobs.put(None)
        self._thread.join(timeout=5)


class _QuickJSBackend:
    name = "quickjs"

    def __init__(self) -> None:
        import quickjs  # type: ignore[import-untyped]

        self._context = quickjs.Context()
        self._context.eval(_read("polyfills.js"))
        self._context.eval(_read("greek_conversion.js"))
        self._call: Callable[[str, str], str] = self._context.eval(
            "__greekConversion.call"
        )

    def call(self, operation: str, args_json: str) -> str:
        return self._call(operation, args_json)

    def close(self) -> None:
        pass


_FACTORIES: dict[str, Callable[[], _Backend]] = {
    "v8": _V8Backend,
    "quickjs": _QuickJSBackend,
}
# The module that each engine needs, to tell whether it is installed.
_MODULES = {"v8": "py_mini_racer", "quickjs": "quickjs"}

_lock = threading.RLock()
# The engines started in this process and generation, by name.
_backends: dict[str, _Backend] = {}
_requested: str | None = None
# The mode in force, "auto" or an engine, once resolved; None before.
_mode: str | None = None
# The engine of the last call, for the tests.
_last: str | None = None
# In the auto mode, before V8 starts: the time, in microseconds, that it
# would have saved on the conversions given to QuickJS; and whether it has
# failed to start, which leaves QuickJS alone.
_savings = 0.0
_v8_failed = False
# Incremented each time the engines are closed or left behind by a fork:
# the prepared options made in an engine belong to one process and one
# generation, and are made again in any other.
generation = 0
# Engines left behind in a forked child, kept from being collected: closing
# one would wait for a thread that only exists in the parent.
_abandoned: list[_Backend] = []
# Objects collected, whose engine side is released at the next call into
# that engine. A finalizer only appends here: it may run in any thread,
# including mini-racer's own, which must never wait for the lock.
_pending: collections.deque[tuple[str, tuple[int, int], int]] = collections.deque()


def _owner() -> tuple[int, int]:
    return (os.getpid(), generation)


def _installed(engine: str) -> bool:
    return importlib.util.find_spec(_MODULES[engine]) is not None


def _close_all() -> None:
    """Closes the engines started. Called with the lock held."""
    global generation, _savings, _v8_failed
    _savings = 0.0
    _v8_failed = False
    if _backends:
        for backend in _backends.values():
            backend.close()
        _backends.clear()
        generation += 1


def set_engine(name: str | None) -> None:
    """Chooses the engine, ``"v8"`` or ``"quickjs"``, or ``"auto"``, which
    gives each conversion to the engine it takes the least time in, or
    ``None`` for the default: ``"auto"`` when V8 is installed, QuickJS
    otherwise. The engines started are closed; prepared options are made
    again in the next ones when they are next used.

    >>> set_engine("quickjs")
    >>> engine_name()
    'quickjs'
    >>> set_engine(None)
    """
    global _requested, _mode
    if name is not None and name not in MODES:
        raise ValueError(f"Unknown engine: {name!r}; expected one of {MODES}.")
    with _lock:
        _close_all()
        _requested = name
        _mode = None


def engine_name() -> str:
    """The engine in use, ``"v8"`` or ``"quickjs"``, started if needed, or
    ``"auto"``, whose engines start at their first use.

    >>> engine_name() in ("auto", "v8", "quickjs")
    True
    """
    with _lock:
        mode = _resolve_mode()
        if mode != "auto":
            _get(mode)
        return mode


def _resolve_mode() -> str:
    """The mode in force, resolved once. Called with the lock held."""
    global _mode
    if _mode is None:
        requested = _requested or os.environ.get("GREEK_CONVERSION_ENGINE") or None
        if requested is None:
            _mode = "auto" if _installed("v8") and _installed("quickjs") else (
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
            _mode = requested
    return _mode


def _create(name: str) -> _Backend:
    try:
        return _FACTORIES[name]()
    except ImportError as error:
        remedy = (
            "pip install greek-conversion[v8]" if name == "v8" else "pip install quickjs-ng"
        )
        raise ImportError(f"The {name} engine is not installed: {remedy} ({error}).") from error


def _get(name: str) -> _Backend:
    """The engine ``name``, started if needed; in the auto mode, QuickJS if
    V8 fails to start, for the rest of the process. Called with the lock
    held."""
    global _v8_failed
    backend = _backends.get(name)
    if backend is None:
        try:
            backend = _create(name)
        except Exception as error:
            if name != "v8" or _mode != "auto":
                raise
            # Installed, but broken: QuickJS converts the same, more slowly.
            _v8_failed = True
            warnings.warn(
                f"V8 failed to start, and QuickJS converts alone: {error}",
                RuntimeWarning,
                stacklevel=4,
            )
            return _get("quickjs")
        _backends[name] = backend
    return backend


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


def _after_fork_in_child() -> None:
    # The lock may have been held by another thread of the parent, and V8's
    # thread does not exist in the child: start afresh.
    global _lock, generation, _savings, _v8_failed
    _lock = threading.RLock()
    _savings = 0.0
    _v8_failed = False
    if _backends:
        _abandoned.extend(_backends.values())
        _backends.clear()
    generation += 1
    _pending.clear()


if hasattr(os, "register_at_fork"):
    os.register_at_fork(after_in_child=_after_fork_in_child)


@atexit.register
def _close() -> None:
    # Not forever: a thread that dies holding the lock must not hang the exit.
    if not _lock.acquire(timeout=5):
        return
    try:
        _close_all()
    finally:
        _lock.release()


class JavaScriptError(RuntimeError):
    """An error of the library that has no Python counterpart: a bug, which
    should be reported."""


class _HandleState:
    """Where an object lives in each engine: the process and generation it
    was made in, and its number there."""

    __slots__ = ("places",)

    def __init__(self) -> None:
        self.places: dict[str, tuple[tuple[int, int], int]] = {}


def _forget(state: _HandleState) -> None:
    try:
        owner = _owner()
        for engine, (made_by, id_) in list(state.places.items()):
            if made_by == owner:
                _pending.append((engine, made_by, id_))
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
    owner = _owner()
    place = handle._state.places.get(name)
    if place is None or place[0] != owner:
        place = (owner, _raw(backend, handle._operation, handle._arguments()))
        handle._state.places[name] = place
    return place[1]


def _drain() -> None:
    """Releases, in each engine started, the objects collected that it
    holds. Called with the lock held."""
    owner = _owner()
    ids: dict[str, list[int]] = {}
    while _pending:
        engine, made_by, id_ = _pending.popleft()
        if made_by == owner and engine in _backends:
            ids.setdefault(engine, []).append(id_)
    for engine, collected in ids.items():
        _raw(_backends[engine], "release", (collected,))


_SURROGATE = re.compile("[\ud800-\udfff]")


def _raw(backend: _Backend, operation: str, args: tuple[Any, ...]) -> Any:
    # NaN and infinities are refused here, as ValueError: JSON has none.
    args_json = json.dumps(
        args, ensure_ascii=False, allow_nan=False, separators=(",", ":")
    )
    if _SURROGATE.search(args_json):
        # A lone surrogate cannot be encoded as UTF-8 for the engine: escaped.
        args_json = json.dumps(args, allow_nan=False, separators=(",", ":"))
    result = json.loads(backend.call(operation, args_json))
    if "error" in result:
        from ._errors import from_javascript

        raise from_javascript(result["error"])
    return result["ok"]


def make(handle: Handle) -> None:
    """Makes a handle in an engine now, so that its errors are raised at
    once rather than at its first use."""
    with _lock:
        if _pending:
            _drain()
        name = _choose("make", ())
        backend = _get(name)
        _resolve(handle, name, backend)


def call(
    operation: str, *args: Any, handles: Sequence[Handle | None] | None = None
) -> Any:
    """Runs one operation of the bridge and returns its value, or raises the
    Python counterpart of the JavaScript error. The numbers of ``handles``
    (``None`` for none) follow the arguments."""
    global _last
    with _lock:
        if _pending:
            _drain()
        name = _choose(operation, args)
        backend = _get(name)
        name = backend.name
        _last = name
        if handles is not None:
            args = args + tuple(
                None if handle is None else _resolve(handle, name, backend)
                for handle in handles
            )
        return _raw(backend, operation, args)
