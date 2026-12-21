"""The auto mode: each conversion goes to the engine it should take the
least time in, and gives what either engine gives. V8 starts once the time
it would have saved pays for its start: most tests start it at once."""

import gc as collector
import json
import os
import signal
import subprocess
import sys
import textwrap
import threading
import time

import pytest

import greek_conversion as gc
from greek_conversion import _engine

WORD = "Ἕλλησιν"
# Thucydides 1.1.1, some 400 characters.
PASSAGE = (
    "Θουκυδίδης Ἀθηναῖος ξυνέγραψε τὸν πόλεμον τῶν Πελοποννησίων καὶ "
    "Ἀθηναίων, ὡς ἐπολέμησαν πρὸς ἀλλήλους, ἀρξάμενος εὐθὺς καθισταμένου "
    "καὶ ἐλπίσας μέγαν τε ἔσεσθαι καὶ ἀξιολογώτατον τῶν προγεγενημένων, "
    "τεκμαιρόμενος ὅτι ἀκμάζοντές τε ᾖσαν ἐς αὐτὸν ἀμφότεροι παρασκευῇ τῇ "
    "πάσῃ καὶ τὸ ἄλλο Ἑλληνικὸν ὁρῶν ξυνιστάμενον πρὸς ἑκατέρους, τὸ μὲν "
    "εὐθύς, τὸ δὲ καὶ διανοούμενον."
)
LONG = PASSAGE * 5


@pytest.fixture(autouse=True)
def auto(monkeypatch):
    monkeypatch.delenv("GREEK_CONVERSION_ENGINE", raising=False)
    # V8 starts at the first call it would convert faster.
    monkeypatch.setattr(_engine, "_V8_START", 0.0)
    gc.set_engine("auto")
    yield
    gc.set_engine(None)


def engine_of(run):
    run()
    return _engine._last


def test_default_mode():
    gc.set_engine(None)
    # V8 is installed for the tests: the default is the auto mode.
    assert gc.engine_name() == "auto"
    # Nothing has started yet.
    assert not _engine._backends


def test_auto_needs_v8(monkeypatch):
    gc.set_engine("auto")
    monkeypatch.setattr(_engine, "_installed", lambda engine: engine != "v8")
    with pytest.raises(ImportError, match="greek-conversion\\[v8\\]"):
        gc.engine_name()
    # Without V8, the default is QuickJS.
    gc.set_engine(None)
    assert gc.engine_name() == "quickjs"


def test_unknown_mode():
    with pytest.raises(ValueError, match="'auto', 'v8', 'quickjs'"):
        gc.set_engine("node")


def test_short_calls_go_to_quickjs():
    assert engine_of(lambda: gc.convert(WORD, "greek", "transliteration")) == "quickjs"
    assert engine_of(lambda: gc.reencode(WORD, "greek")) == "quickjs"
    assert (
        engine_of(lambda: gc.convert_many([WORD] * 3, "greek", "beta-code"))
        == "quickjs"
    )
    # V8 has not started.
    assert "v8" not in _engine._backends
    # Nor does it for what is not a conversion.
    gc.get_preset_metadata("sbl-general")
    gc.prepare_options(preset="sbl-general")
    assert sorted(_engine._backends) == ["quickjs"]


def test_long_calls_go_to_v8():
    assert engine_of(lambda: gc.convert(LONG, "greek", "beta-code")) == "v8"
    assert (
        engine_of(lambda: gc.convert_many([WORD] * 100, "greek", "beta-code")) == "v8"
    )
    # Where the losses and the positions are wanted, V8 is the quicker
    # sooner.
    sentence = PASSAGE[:100]
    assert (
        engine_of(lambda: gc.convert(sentence, "greek", "transliteration")) == "quickjs"
    )
    assert (
        engine_of(lambda: gc.convert_detailed(sentence, "greek", "transliteration"))
        == "v8"
    )
    # Calls that the library refuses go to QuickJS, whatever their length.
    with pytest.raises(ValueError):
        gc.convert(LONG, "greek", "latin")
    assert _engine._last == "quickjs"


def test_v8_starts_once_it_pays(monkeypatch):
    monkeypatch.setattr(_engine, "_V8_START", 10_000.0)
    # One long text would not pay for V8's start: QuickJS converts it.
    assert engine_of(lambda: gc.convert(LONG, "greek", "transliteration")) == "quickjs"
    assert "v8" not in _engine._backends
    # Some more do: V8 starts, and converts the long texts from then on.
    engines = [
        engine_of(lambda: gc.convert(LONG, "greek", "transliteration"))
        for _ in range(5)
    ]
    assert engines[-1] == "v8"
    assert engines.count("quickjs") >= 1
    # The words still go to QuickJS.
    assert engine_of(lambda: gc.convert(WORD, "greek", "transliteration")) == "quickjs"


def test_v8_starts_in_any_thread():
    import threading

    engines = []
    worker = threading.Thread(
        target=lambda: engines.append(
            engine_of(lambda: gc.convert(LONG, "greek", "beta-code"))
        )
    )
    worker.start()
    worker.join()
    # V8 runs in a thread of its own, which outlives the one that started it.
    assert engines == ["v8"]
    assert engine_of(lambda: gc.convert(LONG, "greek", "beta-code")) == "v8"


def test_prepared_options_made_where_conversions_run():
    gc.convert(LONG, "greek", "beta-code")
    assert _engine._last == "v8"
    prepared = gc.prepare_options(preset="tlg-core")
    assert sorted(prepared._state.places) == ["v8"]


def test_a_broken_v8_leaves_quickjs(monkeypatch):
    def broken():
        raise ImportError("libmini_racer.so: cannot open shared object file")

    gc.set_engine("quickjs")
    expected = gc.convert(LONG, "greek", "beta-code")
    gc.set_engine("auto")
    monkeypatch.setitem(_engine._FACTORIES, "v8", broken)
    with pytest.warns(RuntimeWarning, match="QuickJS converts alone"):
        assert gc.convert(LONG, "greek", "beta-code") == expected
    assert _engine._last == "quickjs"
    assert _engine._v8_failed
    # Warned once.
    assert gc.convert(LONG, "greek", "beta-code") == expected
    # A V8 asked for by name still says what is wrong.
    gc.set_engine("v8")
    with pytest.raises(ImportError, match="greek-conversion\\[v8\\]"):
        gc.convert(WORD, "greek", "beta-code")


@pytest.mark.parametrize(
    ("source", "target"),
    [
        ("greek", "transliteration"),
        ("greek", "beta-code"),
        ("beta-code", "greek"),
        ("transliteration", "greek"),
    ],
)
def test_both_sides_of_the_threshold(source, target):
    gc.set_engine("v8")
    text = gc.convert(LONG, "greek", source)
    lengths = range(0, len(text), 37)
    expected = [gc.convert_detailed(text[:n], source, target) for n in lengths]
    gc.set_engine("auto")
    engines = set()
    for n, result in zip(lengths, expected, strict=True):
        assert gc.convert_detailed(text[:n], source, target) == result
        engines.add(_engine._last)
        assert gc.convert(text[:n], source, target) == result.output
        engines.add(_engine._last)
    assert engines == {"quickjs", "v8"}


def test_prepared_options_in_both_engines():
    prepared = gc.prepare_options(
        preset="sbl-general", characters={"scope": "preset", "exclude": ["koppa"]}
    )
    short = "ὁ ϝάναξ"
    assert gc.convert(short, "greek", "transliteration", prepared) == "ho ϝanax"
    assert _engine._last == "quickjs"
    assert gc.convert(
        short + " " + LONG, "greek", "transliteration", prepared
    ).startswith("ho ϝanax")
    assert _engine._last == "v8"
    assert sorted(prepared._state.places) == ["quickjs", "v8"]
    # Collected, the options are released from both engines at the next
    # call, whichever engine converts it.
    del prepared
    collector.collect()
    assert len(_engine._pending) == 2
    gc.convert(LONG, "greek", "beta-code")
    assert not _engine._pending


def _two_pending():
    prepared = gc.prepare_options(preset="sbl-general")
    gc.convert(WORD, "greek", "transliteration", prepared)
    gc.convert(LONG, "greek", "transliteration", prepared)
    assert sorted(prepared._state.places) == ["quickjs", "v8"]
    del prepared
    collector.collect()
    assert len(_engine._pending) == 2


def test_an_interrupted_release_keeps_the_objects(monkeypatch):
    # Interrupted in the release of the first engine, the objects of both
    # wait for the next call, rather than stay in an engine until the end.
    _two_pending()
    raw = _engine._raw

    def interrupted(backend, operation, args):
        if operation == "release":
            raise KeyboardInterrupt
        return raw(backend, operation, args)

    monkeypatch.setattr(_engine, "_raw", interrupted)
    with pytest.raises(KeyboardInterrupt):
        gc.convert(WORD, "greek", "beta-code")
    assert len(_engine._pending) == 2
    monkeypatch.setattr(_engine, "_raw", raw)
    gc.convert(WORD, "greek", "beta-code")
    assert not _engine._pending


def test_a_failed_release_is_not_tried_again(monkeypatch):
    # The engine whose release fails is not tried again at every call; the
    # other's objects wait for the next.
    _two_pending()
    raw = _engine._raw
    failed = []

    def failing(backend, operation, args, *handles):
        if operation == "release" and not failed:
            failed.append(backend.name)
            raise RuntimeError("release failed")
        return raw(backend, operation, args, *handles)

    monkeypatch.setattr(_engine, "_raw", failing)
    with pytest.raises(RuntimeError, match="release failed"):
        gc.convert(WORD, "greek", "beta-code")
    assert [engine for engine, _, _ in _engine._pending] == [
        name for name in ("quickjs", "v8") if name != failed[0]
    ]
    gc.convert(WORD, "greek", "beta-code")
    assert not _engine._pending


def test_set_engine_closes_both():
    gc.convert(WORD, "greek", "beta-code")
    gc.convert(LONG, "greek", "beta-code")
    assert sorted(_engine._backends) == ["quickjs", "v8"]
    gc.set_engine("auto")
    assert not _engine._backends


def run(script, runs=3):
    """Runs ``script`` in new processes, which must exit at once, and well:
    mini-racer crashed, or hung, at exit in some of these cases."""
    outputs = set()
    for _ in range(runs):
        completed = subprocess.run(
            [sys.executable, "-c", textwrap.dedent(script)],
            check=False,
            capture_output=True,
            text=True,
            timeout=60,
        )
        assert completed.returncode == 0, completed.stderr
        outputs.add(completed.stdout.strip())
    (output,) = outputs
    return output


PRELUDE = """
import threading
import greek_conversion as gc
from greek_conversion import _engine
gc.set_engine({mode!r})
_engine._V8_START = 0.0
long = "Θουκυδίδης Ἀθηναῖος ξυνέγραψε τὸν πόλεμον. " * 60
"""


@pytest.mark.parametrize("mode", ["auto", "v8"])
@pytest.mark.parametrize("main_first", [True, False])
def test_v8_started_in_a_worker_thread(mode, main_first):
    # A worker converts long texts, which starts V8, after the main thread
    # has converted a word, which starts QuickJS alone in the auto mode, or
    # without it: closed at exit after the worker has ended, V8 no longer
    # crashes.
    first = 'gc.convert("λόγος", "greek", "beta-code")\n' if main_first else ""
    output = run(
        PRELUDE.format(mode=mode)
        + first
        + """
worker = threading.Thread(
    target=lambda: [gc.convert(long, "greek", "beta-code") for _ in range(3)]
)
worker.start()
worker.join()
print("v8" in _engine._backends)
"""
    )
    assert output == "True"


@pytest.mark.parametrize("mode", ["auto", "v8"])
def test_v8_started_in_an_event_loop(mode):
    # V8 started while an event loop runs, which then closes, still
    # converts.
    output = run(
        PRELUDE.format(mode=mode)
        + """
import asyncio

async def convert():
    return gc.convert(long, "greek", "beta-code")

first = asyncio.run(convert())
print(gc.convert(long, "greek", "beta-code") == first, _engine._last)
"""
    )
    assert output == "True v8"


def test_v8_that_fails_after_starting():
    # Its context made, V8 fails to read the bundle: the auto mode converts
    # with QuickJS, and the process exits, rather than wait for V8's thread.
    output = run(
        PRELUDE.format(mode="auto")
        + """
import warnings
read = _engine._read

def broken(name):
    if threading.current_thread().name == "greek-conversion-v8":
        return "throw new Error('broken')"
    return read(name)

_engine._read = broken
with warnings.catch_warnings():
    warnings.simplefilter("ignore")
    gc.convert(long, "greek", "beta-code")
print(_engine._last, sorted(_engine._backends))
""",
        runs=1,
    )
    assert output == "quickjs ['quickjs']"



FORK = """
import os
import sys
import warnings

def child(convert, exit=os._exit):
    pid = os.fork()
    if pid == 0:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                print(convert(), flush=True)
        except Exception as error:
            print(type(error).__name__, flush=True)
        exit(0)
    _, status = os.waitpid(pid, 0)
    assert os.waitstatus_to_exitcode(status) == 0, status

def convert():
    gc.convert(long, "greek", "beta-code")
    return _engine._last
"""

fork = pytest.mark.skipif(not hasattr(__import__("os"), "fork"), reason="no fork")


@fork
@pytest.mark.parametrize("mode", ["auto", "v8"])
@pytest.mark.parametrize("started_in", ["main", "worker"])
@pytest.mark.parametrize("exit", ["os._exit", "sys.exit"])
def test_fork_after_v8_started(mode, started_in, exit):
    # mini-racer crashes in a process forked while V8 runs, if it was
    # loaded outside the main thread: V8 is closed before the fork, and
    # starts again in the parent and in the child, which exits well, through
    # its atexit handlers too.
    start = (
        "convert()"
        if started_in == "main"
        else "worker = threading.Thread(target=convert)\n"
        "worker.start()\nworker.join()"
    )
    output = run(
        PRELUDE.format(mode=mode)
        + FORK
        + start
        + f"\nchild(convert, {exit})\nprint(convert())\n"
    )
    # The child, then the parent.
    assert output.split() == ["v8", "v8"]


@fork
@pytest.mark.parametrize("mode", ["auto", "v8"])
@pytest.mark.parametrize("open_", [True, False])
def test_fork_while_another_thread_converts(mode, open_):
    # V8 loaded in a worker, and another thread converting at the fork: V8,
    # which may be starting, cannot be closed, and the child does without
    # it.
    close = "" if open_ else f"gc.set_engine({mode!r})\n"
    output = run(
        PRELUDE.format(mode=mode)
        + FORK
        + """
worker = threading.Thread(target=convert)
worker.start()
worker.join()
"""
        + close
        + """held, forked = threading.Event(), threading.Event()

def hold():
    # Until the fork has ended.
    with _engine._lock:
        held.set()
        forked.wait(10)

threading.Thread(target=hold).start()
held.wait()
child(convert)
forked.set()
print(convert())
"""
    )
    assert output.split() == [
        "quickjs" if mode == "auto" else "RuntimeError",
        "v8",
    ]


@fork
@pytest.mark.parametrize("mode", ["quickjs", "auto", "v8"])
def test_fork_while_another_thread_converts_safely(mode):
    # V8 loaded in the main thread, or not at all: the fork does not wait
    # for the thread converting, and the child converts as its parent.
    output = run(
        PRELUDE.format(mode=mode)
        + FORK
        + """
import time

convert()
held, forked = threading.Event(), threading.Event()

def hold():
    # Until the fork has ended.
    with _engine._lock:
        held.set()
        forked.wait(10)

threading.Thread(target=hold).start()
held.wait()
start = time.perf_counter()
child(lambda: time.perf_counter() - start < 0.5 and convert())
forked.set()
"""
    )
    assert output == ("quickjs" if mode == "quickjs" else "v8")


def test_forks_at_once_release_the_lock(monkeypatch):
    # Two threads fork at once, V8 loaded outside the main thread: the first
    # takes the lock, and the second, after a second, does without it; the
    # first releases it all the same.
    import threading

    monkeypatch.setattr(_engine, "_v8_initialized_in_main", False)
    monkeypatch.setattr(_engine, "_lock", threading.RLock())
    first_in, second_done = threading.Event(), threading.Event()

    def first():
        _engine._before_fork()
        first_in.set()
        second_done.wait()
        _engine._after_fork_in_parent()

    def second():
        first_in.wait()
        _engine._before_fork()
        second_done.set()
        _engine._after_fork_in_parent()

    threads = [threading.Thread(target=run) for run in (first, second)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    free = _engine._lock.acquire(timeout=0.5)
    if free:
        _engine._lock.release()
    else:
        # Lest the teardown wait for it.
        _engine._lock = threading.RLock()
    assert free


@fork
@pytest.mark.parametrize("mode", ["auto", "v8"])
def test_v8_in_an_event_loop_of_a_forked_process(mode):
    output = run(
        PRELUDE.format(mode=mode)
        + FORK
        + """
import asyncio

async def converted():
    return convert()

convert()
child(lambda: asyncio.run(converted()) + " " + convert())
"""
    )
    assert output == "v8 v8"


@pytest.mark.parametrize("mode", ["auto", "v8"])
def test_an_interrupted_call_stops_v8(mode):
    # Ctrl+C during a long conversion, of seconds, stops V8, which converts
    # the next call at once, rather than after the conversion interrupted,
    # and leaves nothing to report at exit.
    script = textwrap.dedent(
        PRELUDE.format(mode=mode)
        + """
import _thread
import time

huge = long * 6000
gc.convert(long, "greek", "transliteration")
threading.Timer(0.3, _thread.interrupt_main).start()
try:
    gc.convert(huge, "greek", "transliteration")
    print("not interrupted")
except KeyboardInterrupt:
    start = time.perf_counter()
    gc.convert(long, "greek", "transliteration")
    print(time.perf_counter() - start, _engine._last)
"""
    )
    completed = subprocess.run(
        [sys.executable, "-c", script],
        check=False,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert (completed.returncode, completed.stderr) == (0, "")
    elapsed, engine = completed.stdout.split()
    # Some 0.05 s, rather than the seconds left of the conversion.
    assert (float(elapsed) < 0.75, engine) == (True, "v8"), elapsed


def test_v8_closes_once_a_cancelled_call_has_ended(monkeypatch):
    # mini-racer frees its context without waiting for a call cancelled, which
    # crashes the process when that call is only then starting.
    import asyncio

    from py_mini_racer._context import Context

    events = []
    received = Context.handle_callback_from_v8

    def receive(self, callback_id, handle):
        received(self, callback_id, handle)
        if callback_id:  # A call that can be cancelled.
            events.append("ended")

    monkeypatch.setattr(Context, "handle_callback_from_v8", receive)
    arguments = json.dumps([LONG * 20, "greek", "transliteration"])
    for _ in range(20):
        events.clear()
        backend = _engine._V8Backend()
        maker = backend._maker

        class Maker:
            def __exit__(self, *error, maker=maker):
                events.append("closed")
                maker.__exit__(*error)

        backend._maker = Maker()
        started = threading.Event()

        async def call(backend=backend, started=started):
            task = asyncio.ensure_future(backend._call("convert", arguments))
            await asyncio.sleep(0)
            started.set()
            await task

        asyncio.run_coroutine_threadsafe(call(), backend._loop)
        started.wait()
        backend.close()
        assert events == ["ended", "closed"]


def test_an_interrupted_call_leaves_quickjs():
    # Ctrl+C during a long conversion, of a minute: QuickJS runs a call to
    # its end, but in a thread of its own, so that the caller is interrupted
    # at once. The conversion left behind is stopped, the next call converts
    # at once in a new engine, with options prepared before, and the process
    # ends without waiting.
    script = textwrap.dedent(
        PRELUDE.format(mode="quickjs")
        + """
import _thread
import time

huge = long * 6000
prepared = gc.prepare_options(preset="iso-843-type-2")
gc.convert(long, "greek", "transliteration")
first = _engine._backends["quickjs"]
worker = first._thread

def interrupt():
    # Once the engine has the call: the time before it, which serializes
    # the text, depends on the machine.
    while not first.interrupted:
        time.sleep(0.01)
    time.sleep(0.1)
    _thread.interrupt_main()

threading.Thread(target=interrupt, daemon=True).start()
start = time.perf_counter()
try:
    gc.convert(huge, "greek", "transliteration")
    print("not interrupted")
except KeyboardInterrupt:
    waited = time.perf_counter() - start
    # The conversion left behind ends, and its thread with it, before any
    # other call: the next one closes the engine, which ends it too.
    worker.join(timeout=20)
    ended = not worker.is_alive()
    start = time.perf_counter()
    word = gc.convert("Θεσσαλονίκη", "greek", "transliteration", prepared)
    text = gc.convert(long, "greek", "transliteration")
    elapsed = time.perf_counter() - start
    print(
        waited,
        elapsed,
        _engine._last,
        _engine._backends["quickjs"] is first,
        first.interrupted,
        word,
        len(text),
        not ended,
    )
"""
    )
    start = time.perf_counter()
    completed = subprocess.run(
        [sys.executable, "-c", script],
        check=False,
        capture_output=True,
        text=True,
        timeout=180,
    )
    assert (completed.returncode, completed.stderr) == (0, "")
    waited, elapsed, engine, same, interrupted, word, length, alive = (
        completed.stdout.split()
    )
    # Interrupted once the huge text is given to the engine, rather than
    # after its conversion, of a minute; then some 0.1 s for a new engine.
    assert float(waited) < 30, waited
    assert (float(elapsed) < 5, engine) == (True, "quickjs"), elapsed
    assert (same, interrupted, word) == ("False", "True", "Thessaloníki")
    assert int(length) > 2000
    # Stopped, rather than left to convert for a minute.
    assert alive == "False"
    assert time.perf_counter() - start < 60


def test_quickjs_converts_long_calls_in_its_thread(monkeypatch):
    # A call under the threshold runs where it is called; a longer one, in
    # the thread of the engine, with the same results and the same errors.
    gc.set_engine("quickjs")
    gc.convert(WORD, "greek", "transliteration")
    backend = _engine._backends["quickjs"]
    assert backend._thread is None
    with monkeypatch.context() as patch:
        patch.setattr(_engine, "_QUICKJS_APART_FROM", 10**9)
        where_called = gc.convert_detailed(LONG, "greek", "transliteration")
        assert backend._thread is None
    assert gc.convert_detailed(LONG, "greek", "transliteration") == where_called
    thread = backend._thread
    assert thread is not None and thread.is_alive() and thread.daemon
    with pytest.raises(gc.OptionError) as caught:
        gc.convert(LONG, "greek", "transliteration", preset="nope")
    assert caught.value.path == "preset"
    with pytest.raises(gc.CharacterScopeError):
        gc.convert(
            LONG,
            "greek",
            "transliteration",
            characters={"exclude": ["theta"], "out_of_scope": "reject"},
        )
    # The same thread serves the calls of every thread, one at a time.
    results: list[str] = []
    threads = [
        threading.Thread(
            target=lambda: results.append(gc.convert(LONG, "greek", "beta-code"))
        )
        for _ in range(8)
    ]
    for worker in threads:
        worker.start()
    for worker in threads:
        worker.join()
    assert results == [gc.convert(LONG, "greek", "beta-code")] * 8
    assert backend._thread is thread
    assert not backend.interrupted
    # Closed, the engine ends its thread.
    gc.set_engine("quickjs")
    thread.join(timeout=5)
    assert not thread.is_alive()


@pytest.mark.skipif(not hasattr(os, "fork"), reason="needs fork")
def test_quickjs_thread_after_a_fork():
    # The thread of the long calls, idle, is ended before a fork, which
    # Python warns against in a process of several threads, and started
    # again by the next long call, in the parent as in the child, which
    # converts in an engine of its own; the size of the stacks of new
    # threads is as it was.
    script = textwrap.dedent(
        PRELUDE.format(mode="quickjs")
        + """
import os
import warnings

expected = gc.convert(long, "greek", "transliteration")
worker = _engine._backends["quickjs"]._thread
assert worker.is_alive()
read, write = os.pipe()
# Recorded: turned into an error, the warning of a fork is dropped.
with warnings.catch_warnings(record=True) as caught:
    warnings.simplefilter("always")
    pid = os.fork()
if pid == 0:
    os.close(read)
    same = gc.convert(long, "greek", "transliteration") == expected
    os.write(write, f"{same} {threading.stack_size()}".encode())
    os._exit(0)
os.close(write)
os.waitpid(pid, 0)
ended = not worker.is_alive()
print(
    os.read(read, 32).decode(),
    [str(warning.message) for warning in caught],
    ended,
    gc.convert(long, "greek", "transliteration") == expected,
    _engine._backends["quickjs"]._thread.is_alive(),
    threading.stack_size(),
)
"""
    )
    completed = subprocess.run(
        [sys.executable, "-c", script],
        check=False,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert (completed.returncode, completed.stderr) == (0, "")
    # The message of a warning holds spaces: the words around it are counted
    # from each end.
    same, child_stack, *warned, ended, converted, alive, stack = (
        completed.stdout.split()
    )
    assert (same, child_stack) == ("True", "0")
    assert (ended, converted, alive, stack) == ("True", "True", "True", "0")
    if sys.version_info[:2] != (3, 12):
        # Python 3.12 counts the threads of the system, where one that
        # Python has seen end may linger for an instant.
        assert warned == ["[]"]


@pytest.mark.skipif(not hasattr(os, "fork"), reason="needs fork")
def test_a_fork_while_quickjs_thread_starts():
    # Another thread holds the lock that guards the size of the stacks, as
    # it does while the engine's thread starts: the fork does not wait for
    # it without end, and the child, where that thread does not exist,
    # converts all the same.
    output = run(
        PRELUDE.format(mode="quickjs")
        + """
import os
import signal
import time

expected = gc.convert(long, "greek", "transliteration")
held, forked = threading.Event(), threading.Event()

def hold():
    with _engine._stack_size_lock:
        held.set()
        forked.wait(30)

threading.Thread(target=hold).start()
held.wait()
start = time.perf_counter()
pid = os.fork()
if pid == 0:
    signal.alarm(10)
    os._exit(0 if gc.convert(long, "greek", "transliteration") == expected else 1)
waited = time.perf_counter() - start
forked.set()
_, status = os.waitpid(pid, 0)
print(waited < 5, status)
"""
    )
    assert output == "True 0"


@pytest.mark.skipif(not hasattr(os, "fork"), reason="needs fork")
def test_a_fork_waits_for_quickjs_thread_to_start():
    # Another thread has changed the size of the stacks under its lock, as
    # the start of the engine's thread does, for a moment: the fork waits
    # for the lock, and the child is born with the size as it was.
    output = run(
        PRELUDE.format(mode="quickjs")
        + """
import os
import time

held = threading.Event()

def start():
    with _engine._stack_size_lock:
        former = threading.stack_size(_engine._QUICKJS_STACK)
        held.set()
        time.sleep(0.3)
        threading.stack_size(former)

thread = threading.Thread(target=start)
thread.start()
held.wait()
pid = os.fork()
if pid == 0:
    os._exit(0 if threading.stack_size() == 0 else 1)
_, status = os.waitpid(pid, 0)
thread.join()
print(status, threading.stack_size())
"""
    )
    assert output == "0 0"


@pytest.mark.skipif(not hasattr(os, "fork"), reason="needs fork")
def test_fork_hooks_are_registered_once():
    # The module loaded again registers no second set of hooks, which
    # would wait for the lock that the first holds, and leave it held.
    output = run(
        PRELUDE.format(mode="quickjs")
        + """
import importlib
import os
import time

importlib.reload(_engine)
start = time.perf_counter()
pid = os.fork()
if pid == 0:
    os._exit(0)
_, status = os.waitpid(pid, 0)
print(status, time.perf_counter() - start < 0.5, _engine._stack_size_lock._is_owned())
"""
    )
    assert output == "0 True False"


@pytest.mark.skipif(not hasattr(os, "fork"), reason="needs fork")
def test_a_child_that_imports_the_package_exits():
    # A child forked from a thread that is not the main one, before the
    # package is imported: nothing told the package of the fork, and its
    # long calls run where they are called all the same, so that the child
    # ends by sys.exit().
    script = """
import os
import signal
import sys
import threading

statuses = []

def fork():
    pid = os.fork()
    if pid == 0:
        signal.alarm(20)
        import greek_conversion as gc
        from greek_conversion import _engine

        gc.set_engine("quickjs")
        text = "Θουκυδίδης Ἀθηναῖος ξυνέγραψε τὸν πόλεμον. " * 60
        converted = gc.convert(text, "greek", "transliteration")
        apart = _engine._backends["quickjs"]._thread is not None
        sys.exit(0 if converted and not apart else 1)
    statuses.append(os.waitpid(pid, 0)[1])

thread = threading.Thread(target=fork)
thread.start()
thread.join()
import greek_conversion as gc
from greek_conversion import _engine

# Imported in the parent, which was not forked so, the package runs its
# long calls in the engine's thread.
print(statuses, _engine._quickjs_in_place)
"""
    assert run(script) == "[0] False"


@pytest.mark.skipif(not hasattr(os, "fork"), reason="needs fork")
def test_a_child_forked_from_another_thread_exits():
    # A child forked from a thread that is not the main one, and that ends
    # by sys.exit(), as a child forked from it does: Python does not end
    # such a process when its thread ends, and a thread of the engine's own
    # would keep it for ever. Their long calls run where they are called.
    output = run(
        PRELUDE.format(mode="quickjs")
        + """
import os
import signal
import sys

expected = gc.convert(long, "greek", "transliteration")
statuses = []

def well():
    same = gc.convert(long, "greek", "transliteration") == expected
    return same and _engine._backends["quickjs"]._thread is None

def fork():
    pid = os.fork()
    if pid == 0:
        signal.alarm(20)
        child = well()
        pid = os.fork()
        if pid == 0:
            sys.exit(0 if well() else 1)
        grandchild = os.waitpid(pid, 0)[1] == 0
        sys.exit(0 if child and grandchild else 1)
    statuses.append(os.waitpid(pid, 0)[1])

thread = threading.Thread(target=fork)
thread.start()
thread.join()
# In the parent, and in a child forked from its main thread, they run in
# the engine's thread.
pid = os.fork()
if pid == 0:
    gc.convert(long, "greek", "transliteration")
    os._exit(0 if _engine._backends["quickjs"]._thread is not None else 1)
statuses.append(os.waitpid(pid, 0)[1])
gc.convert(long, "greek", "transliteration")
print(statuses, _engine._backends["quickjs"]._thread is not None)
"""
    )
    assert output == "[0, 0] True"


def test_a_thread_converts_after_the_main_thread_ended():
    # The main thread has ended, and a thread that is not a daemon goes on
    # converting long texts: the engine's thread waits for them, however
    # long, until the process ends.
    output = run(
        PRELUDE.format(mode="quickjs")
        + """
import time

expected = gc.convert(long, "greek", "transliteration")
worker = _engine._backends["quickjs"]._thread
main = threading.main_thread()

def work():
    main.join()
    time.sleep(1.5)
    alive = worker.is_alive()
    same = gc.convert(long, "greek", "transliteration") == expected
    print(alive, same, _engine._backends["quickjs"]._thread is worker)

threading.Thread(target=work).start()
""",
        runs=1,
    )
    assert output == "True True True"


def test_an_interruption_while_quickjs_thread_starts(monkeypatch):
    # Interrupted while the thread of the long calls starts: the engine is
    # left for a new one, rather than kept with a thread half started.
    gc.set_engine("quickjs")
    gc.convert(WORD, "greek", "transliteration")
    backend = _engine._backends["quickjs"]

    def interrupted() -> threading.Thread:
        raise KeyboardInterrupt

    monkeypatch.setattr(backend, "_start", interrupted)
    with pytest.raises(KeyboardInterrupt):
        gc.convert(LONG, "greek", "transliteration")
    assert backend.interrupted
    assert gc.convert(LONG, "greek", "transliteration")
    assert _engine._backends["quickjs"] is not backend


def test_quickjs_converts_in_place_when_no_thread_starts(monkeypatch):
    # A system that refuses a thread (`ulimit -u`, the `pids.max` of a
    # container) leaves a long call to run where it is called, as every
    # call did before the engine's thread, rather than fail with
    # `RuntimeError: can't start new thread`; the engine is kept.
    gc.set_engine("quickjs")
    expected = gc.convert_detailed(LONG, "greek", "transliteration")
    gc.set_engine("quickjs")
    gc.convert(WORD, "greek", "transliteration")
    backend = _engine._backends["quickjs"]

    asked: list[threading.Thread] = []

    def refused(self: threading.Thread) -> None:
        asked.append(self)
        raise RuntimeError("can't start new thread")

    stack_size = threading.stack_size()
    with monkeypatch.context() as patch:
        patch.setattr(threading.Thread, "start", refused)
        for _ in range(2):
            assert gc.convert_detailed(LONG, "greek", "transliteration") == expected
            assert backend._thread is None
            assert not backend.interrupted
            assert _engine._backends["quickjs"] is backend
        # Asked for once, then not before a second has passed: under
        # Python 3.11 and 3.12, each refused thread leaks memory.
        assert len(asked) == 1
        assert threading.stack_size() == stack_size
        backend._refused_until = 0.0
        with pytest.raises(gc.OptionError) as caught:
            gc.convert(LONG, "greek", "transliteration", preset="nope")
        assert len(asked) == 2
        # Raised where the call runs, not while the refusal is handled: a
        # traceback does not show the refusal.
        context = caught.value.__context__
        while context is not None:
            assert not isinstance(context, RuntimeError), context
            context = context.__context__
    # Allowed again, the thread starts at the next long call once the
    # second has passed.
    backend._refused_until = 0.0
    assert gc.convert_detailed(LONG, "greek", "transliteration") == expected
    assert backend._thread is not None and backend._thread.is_alive()
    assert _engine._backends["quickjs"] is backend


@pytest.mark.parametrize("mode", ["quickjs", "v8"])
def test_converts_in_place_while_python_ends(mode):
    # A long call made while the interpreter ends (from a finalizer, after
    # a handler of `atexit` has started QuickJS and its thread again) runs
    # where it is called: the engine's thread, which the interpreter no
    # longer runs, would never answer it, and the process hung. Where V8 is
    # the engine, QuickJS takes its place, or cannot start, by the version of
    # Python: the finalizer then fails, as Python reports. The process ends
    # in either case.
    output = run(
        """
import atexit

long = "Θουκυδίδης Ἀθηναῖος ξυνέγραψε τὸν πόλεμον. " * 60


def after_the_package():
    # Run after the package has closed its engines.
    print(gc.convert(long, "greek", "beta-code")[:5], flush=True)


atexit.register(after_the_package)
import greek_conversion as gc

gc.set_engine(MODE)
gc.convert("λόγος", "greek", "beta-code")


class Late:
    def __del__(self):
        print(gc.convert(long, "greek", "beta-code")[:5], flush=True)


late = Late()
""".replace("MODE", repr(mode))
    )
    both = "*qouk\n*qouk"
    assert output == both or mode == "v8" and output == "*qouk"


@pytest.mark.parametrize("patched", ["before", "after", "without threading"])
def test_quickjs_long_calls_in_place_under_gevent(patched):
    # Under gevent, the long calls run where they are called, as before
    # the engine's thread: the caller that waited for that thread let
    # another greenlet in, under a lock made before a patch that came
    # after the import, and the process hung. Patched without `threading`,
    # the thread serves them, a real one, which gevent's queue ended at its
    # first wait.
    pytest.importorskip("gevent")
    patch = "from gevent import monkey\n\nmonkey.patch_all({})\n".format(
        "thread=False" if patched == "without threading" else ""
    )
    output = run(
        (patch if patched != "after" else "")
        + PRELUDE.format(mode="quickjs")
        + (patch if patched == "after" else "")
        + """
import gevent

texts = [long + "λόγος " * i for i in range(6)]
expected = [gc.convert(text, "greek", "beta-code") for text in texts]
jobs = [
    gevent.spawn(lambda text=text: [gc.convert(text, "greek", "beta-code") for _ in range(10)])
    for text in texts
]
gevent.joinall(jobs, raise_error=True)
print(all(job.value == [expected[i]] * 10 for i, job in enumerate(jobs)))
print(_engine._backends["quickjs"]._thread is None)
"""
    )
    assert output == "True\n" + str(patched != "without threading")


def test_v8_interrupted_starts_again_after_a_release():
    # Options prepared in V8 and collected after an interrupted call are
    # released at the next call: that release no longer marks V8 as sound,
    # which starts again rather than convert with its state perhaps
    # half-changed.
    script = textwrap.dedent(
        PRELUDE.format(mode="v8")
        + """
import _thread
import gc as collector

import time

prepared = gc.prepare_options(preset="sbl-general")
gc.convert(long, "greek", "transliteration", prepared)
backend = _engine._backends["v8"]
huge = long * 6000


def interrupt():
    # Once V8 converts: interrupted while the text is being serialized, the
    # call would not reach V8, which would rightly not start again.
    while not backend._interrupted:
        time.sleep(0.005)
    time.sleep(0.2)
    _thread.interrupt_main()


threading.Thread(target=interrupt, daemon=True).start()
try:
    gc.convert(huge, "greek", "transliteration")
    print("not interrupted")
except KeyboardInterrupt:
    print(backend.interrupted)
    del prepared
    collector.collect()
    print(len(_engine._pending))
    gc.convert(long, "greek", "transliteration")
    print(_engine._backends["v8"] is not backend)
"""
    )
    completed = subprocess.run(
        [sys.executable, "-c", script],
        check=False,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert (completed.returncode, completed.stderr) == (0, "")
    # V8 interrupted, one object to release, V8 started again.
    assert completed.stdout.split() == ["True", "1", "True"]


def test_a_daemon_thread_converting_at_exit():
    # Its call is cancelled, rather than waited for, and it ends quietly:
    # the conversion, of seconds, never ends.
    script = textwrap.dedent(
        PRELUDE.format(mode="v8")
        + """
import time

huge = long * 6000
started = threading.Event()

def convert():
    gc.convert(long, "greek", "transliteration")
    started.set()
    while True:
        gc.convert(huge, "greek", "transliteration")
        print("converted", flush=True)

threading.Thread(target=convert, daemon=True).start()
started.wait()
time.sleep(0.3)
print("exit")
"""
    )
    start = time.perf_counter()
    completed = subprocess.run(
        [sys.executable, "-c", script],
        check=False,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert (completed.returncode, completed.stderr, completed.stdout) == (
        0,
        "",
        "exit\n",
    )
    # Nor the 5 s that the exit waits for at most.
    assert time.perf_counter() - start < 4.5


def test_engines_logged(caplog):
    # Each engine started, and the engines closed, at the DEBUG level of
    # the `greek_conversion` logger: why V8 started, in the auto mode.
    import logging

    with caplog.at_level(logging.DEBUG, logger="greek_conversion"):
        gc.convert(WORD, "greek", "beta-code")
        gc.convert(LONG, "greek", "beta-code")
        gc.set_engine("auto")
    messages = [record.getMessage() for record in caplog.records]
    assert len(messages) == 3, messages
    assert messages[0].startswith("QuickJS started in ")
    assert messages[0].endswith(" (auto mode).")
    assert messages[1].startswith("V8 started in ")
    assert messages[1].endswith(" ms lost to QuickJS.")
    assert messages[2] == "Closed by set_engine(): quickjs, v8."


def test_engines_not_logged_by_default(caplog):
    # Nothing below WARNING reaches a program that does not ask for it.
    gc.convert(LONG, "greek", "beta-code")
    assert not [r for r in caplog.records if r.name == "greek_conversion"]


@pytest.mark.parametrize("mode", ["quickjs", "v8"])
def test_a_finalizer_in_the_thread_of_an_engine_converts(mode):
    # Objects in a cycle, which the garbage collector alone frees, run where
    # it does: in the thread of the engine, before and after the call that
    # it serves. The finalizer waited for the lock that the caller holds,
    # while the caller waited for that thread, and the process hung.
    output = run(
        PRELUDE.format(mode=mode)
        + """
import gc as collector

expected = gc.convert(long, "greek", "beta-code")
threads = set()
made = []


class Late:
    def __init__(self):
        self.itself = self

    def __del__(self):
        threads.add(threading.current_thread().name)
        made.append(gc.convert("λόγος", "greek", "beta-code"))
        made.append(gc.convert(long, "greek", "beta-code") == expected)


def collect():
    Late()
    collector.collect()


backend = _engine._backends[_engine._last]
call = backend._call
if backend.name == "quickjs":

    def collecting(*args):
        collect()
        result = call(*args)
        collect()
        return result

else:

    async def collecting(*args):
        collect()
        result = await call(*args)
        collect()
        return result


backend._call = collecting
print(all(gc.convert(long, "greek", "beta-code") == expected for _ in range(20)))
print(len(made), set(made) == {"lo/gos", True}, threads)
print(_engine._backends[backend.name] is backend, _engine._caller)
"""
    )
    assert output == (
        f"True\n80 True {{'greek-conversion-{mode}'}}\nTrue None"
    )


@pytest.mark.parametrize("mode", ["quickjs", "v8"])
def test_a_finalizer_anywhere_converts(mode):
    # As a program meets it: the collector, run often, picks the thread.
    output = run(
        PRELUDE.format(mode=mode)
        + """
import gc as collector

expected = gc.convert(long, "greek", "beta-code")
wrong = []


class Late:
    def __init__(self):
        self.itself = self

    def __del__(self):
        for text, beta in (("λόγος", "lo/gos"), (long, expected)):
            if gc.convert(text, "greek", "beta-code") != beta:
                wrong.append(text)


collector.set_threshold(20)
for _ in range(200):
    Late()
    if gc.convert(long, "greek", "beta-code") != expected:
        wrong.append("call")
print(wrong)
""",
        runs=1,
    )
    assert output == "[]"


@pytest.mark.parametrize("mode", ["quickjs", "v8"])
def test_a_call_while_the_thread_of_an_engine_starts(mode):
    # A finalizer may run in the new thread before it serves, or in the
    # caller, before and after the thread has started: it waited for the
    # lock, or took the call under way for an interrupted one, and closed
    # the engine that was to serve it.
    output = run(
        PRELUDE.format(mode=mode)
        + """
made = []


def convert(place):
    made.append((place, gc.convert(long, "greek", "beta-code")[:5]))


class Thread(_engine._EngineThread):
    def _set_ident(self):
        convert("new")
        super()._set_ident()

    def start(self):
        convert("caller")
        super().start()
        convert("caller")


_engine._EngineThread = Thread
print(gc.convert(long, "greek", "beta-code")[:5])
print(sorted(made))
backend = _engine._backends[_engine._last]
print(gc.convert(long, "greek", "beta-code")[:5], len(made))
print(_engine._backends[_engine._last] is backend)
"""
    )
    assert output == (
        "*qouk\n[('caller', '*qouk'), ('caller', '*qouk'), ('new', '*qouk')]\n"
        "*qouk 3\nTrue"
    )


def test_a_call_from_a_thread_of_v8():
    # V8 calls Python from a thread of its own, unknown to `threading`.
    output = run(
        PRELUDE.format(mode="v8")
        + """
from py_mini_racer import _mini_racer

gc.convert("λόγος", "greek", "beta-code")
context = _engine._backends["v8"]
made = []
handle = _mini_racer.Context.handle_callback_from_v8


def convert(self, *args):
    made.append(gc.convert(long, "greek", "beta-code")[:5])
    return handle(self, *args)


_mini_racer.Context.handle_callback_from_v8 = convert
print(gc.convert(long, "greek", "beta-code")[:5], set(made))
"""
    )
    assert output == "*qouk {'*qouk'}"


def test_a_call_after_v8_has_answered():
    # V8's thread gives its answer, then ends what it was doing: the caller
    # may be gone by then, and no call be under way, while a conversion by V8
    # would still wait for that thread.
    output = run(
        PRELUDE.format(mode="v8")
        + """
import time
from py_mini_racer import _mini_racer

gc.convert("λόγος", "greek", "beta-code")
made = []
handle = _mini_racer.Context.handle_callback_from_v8


def convert(self, callback_id, *args):
    handle(self, callback_id, *args)
    if callback_id and not made:  # The answer of the call itself.
        while _engine._caller is not None:
            time.sleep(0.001)
        made.append(gc.convert("λόγος", "greek", "beta-code"))


_mini_racer.Context.handle_callback_from_v8 = convert
print(gc.convert(long, "greek", "beta-code")[:5])
while not made:
    time.sleep(0.001)
print(made, gc.convert(long, "greek", "beta-code")[:5])
"""
    )
    assert output == "*qouk\n['lo/gos'] *qouk"


def test_a_finalizer_that_the_c_code_of_ctypes_sets_off():
    # Under Python 3.11, the collector runs where C code allocates: ctypes
    # does before it enters mini-racer's callback, and the finalizer is then
    # the first Python of its thread.
    output = run(
        PRELUDE.format(mode="v8")
        + """
import gc as collector

gc.convert("λόγος", "greek", "beta-code")
made = []


class Late:
    def __init__(self):
        self.itself = self

    def __del__(self):
        made.append(gc.convert("λόγος", "greek", "beta-code"))


for threshold in range(37, 45):
    collector.set_threshold(threshold)
    for _ in range(50):
        Late()
        gc.convert(long, "greek", "beta-code")
print(set(made))
""",
        runs=1,
    )
    assert output == "{'lo/gos'}"


def test_a_finalizer_while_engine_name_starts_v8():
    # And while set_engine() closes it: neither is a call, and the calls made
    # within them, in the caller or in the thread that starts, hung.
    output = run(
        PRELUDE.format(mode="v8")
        + """
made = []


def convert():
    made.append(gc.convert("λόγος", "greek", "beta-code"))


class Thread(_engine._EngineThread):
    def _set_ident(self):
        convert()
        super()._set_ident()


class Backend(_engine._V8Backend):
    def _on_loop(self, run):
        convert()
        return super()._on_loop(run)

    def close(self):
        convert()
        super().close()
        convert()


_engine._EngineThread = Thread
_engine._FACTORIES["v8"] = Backend
print(gc.engine_name(), list(_engine._backends), made)
gc.set_engine("quickjs")
print(list(_engine._backends), made, _engine._caller)
"""
    )
    assert output == (
        "v8 ['v8'] ['lo/gos', 'lo/gos']\n"
        "[] ['lo/gos', 'lo/gos', 'lo/gos', 'lo/gos'] None"
    )


def test_gevent_patched_after_the_import():
    # The thread of an engine is then a greenlet of the main one, which is
    # not taken for that of an engine ever after. V8 is not started: it does
    # not work there, and may crash the process.
    pytest.importorskip("gevent")
    output = run(
        PRELUDE.format(mode="quickjs")
        + """
from gevent import monkey, sleep

monkey.patch_all()
asked = []


def serve():
    while True:
        asked.append(_engine._within_a_call())
        sleep(0.001)


_engine._EngineThread(target=serve, daemon=True).start()
sleep(0.05)
print(set(asked), _engine._within_a_call())
print(gc.convert("λόγος", "greek", "beta-code"), _engine._spare)
"""
    )
    assert output == "{False} False\nlo/gos None"


@pytest.mark.skipif(
    sys.version_info < (3, 12), reason="V8's threads are not told from others"
)
def test_a_thread_of_c_code_converts_in_v8():
    # `threading` does not know it, no more than V8's, whose calls are
    # served apart.
    output = run(
        PRELUDE.format(mode="v8")
        + """
import _thread

gc.convert("λόγος", "greek", "beta-code")
done = threading.Event()


def work():
    print(_engine._within_a_call(), gc.convert(long, "greek", "beta-code")[:5])
    done.set()


_thread.start_new_thread(work, ())
done.wait()
print(_engine._spare)
"""
    )
    assert output == "False *qouk\nNone"


@pytest.mark.skipif(not hasattr(os, "fork"), reason="No fork on this platform")
@pytest.mark.parametrize("mode", ["quickjs", "v8"])
def test_a_child_forked_from_the_thread_of_an_engine(mode):
    # By a finalizer, there: the thread is the main one of the child, and
    # serves no engine.
    output = run(
        PRELUDE.format(mode=mode)
        + """
import os
import warnings

warnings.simplefilter("ignore")
gc.convert(long, "greek", "beta-code")
backend = _engine._backends[_engine._last]
call = backend._call
forked = []


def fork():
    if forked:
        return
    forked.append(os.fork())
    if forked[0] == 0:
        gc.set_engine("quickjs")
        beta = gc.convert("λόγος", "greek", "beta-code")
        print(beta, _engine._within_a_call(), list(_engine._backends), flush=True)
        os._exit(0)
    os.waitpid(forked[0], 0)


if backend.name == "quickjs":

    def forking(*args):
        fork()
        return call(*args)

else:

    async def forking(*args):
        fork()
        return await call(*args)


backend._call = forking
print(gc.convert(long, "greek", "beta-code")[:5])
"""
    )
    assert output == "lo/gos False ['quickjs']\n*qouk"


@pytest.mark.parametrize("mode", ["quickjs", "v8"])
def test_prepared_options_with_surrogates_in_the_spare_engine(mode):
    # Made in the spare engine, or in the other one first: the surrogates in
    # a row that they hold stay two code points (#407).
    output = run(
        PRELUDE.format(mode=mode)
        + """
pair = "\\ud800\\udc00"


def options(form):
    forms = {
        "greek": {"lowercase": "ꙗ"},
        "beta-code": {"lowercase": "~9"},
        "transliteration": {"lowercase": form},
    }
    return gc.prepare_options({"characters": {"custom": [{"id": "x", "forms": forms}]}})


used = options(pair)
gc.convert("ꙗ", "greek", "transliteration", used)
fresh = options(pair)
# As in a call within another, as a finalizer's.
_engine._serving.add(_engine._thread_number())
for given in (used, fresh):
    print(gc.convert("ꙗβ", "greek", "transliteration", given) == pair + "b")
try:
    gc.convert("ꙗ\\U0010fc00", "greek", "transliteration", fresh)
except ValueError:
    print("refused")
print(_engine._spare is not None)
"""
    )
    assert output == "True\nTrue\nrefused\nTrue"


def test_a_quickjs_that_does_not_load_says_why():
    script = """
import sys


class Finder:
    @staticmethod
    def find_spec(name, path=None, target=None):
        if name == "_quickjs":
            raise ImportError("a library is missing")


sys.meta_path.insert(0, Finder)
import greek_conversion as gc

gc.set_engine("quickjs")
try:
    gc.convert("λόγος", "greek", "beta-code")
except ImportError as error:
    print(error)
"""
    assert run(script).endswith("pip install quickjs-ng (a library is missing).")


@pytest.mark.parametrize("mode", ["quickjs", "v8"])
def test_what_a_call_within_another_may_do(mode):
    # Options prepared in the spare engine, errors, the engine's name, and
    # set_engine(), which takes effect at the next call.
    output = run(
        PRELUDE.format(mode=mode)
        + """
sbl = gc.prepare_options(preset="sbl-general")
gc.convert("λόγος", "greek", "transliteration", sbl)
done = []


def within():
    done.append(gc.convert("Ἀθήνη", "greek", "transliteration", sbl))
    made = gc.prepare_options(preset="iso-843-type-2")
    done.append(gc.convert("Ἀθήνη", "greek", "transliteration", made))
    kept.append(made)
    del made
    try:
        gc.convert("α", "greek", "greek", preset="none")
    except gc.OptionError as error:
        done.append(error.path)
    done.append(gc.engine_name())


kept = []
call = _engine._raw


def raw(backend, *args):
    if backend is not _engine._spare and len(done) < 4:
        within()
    return call(backend, *args)


_engine._raw = raw
# In ASCII: the output of Windows has not these letters.
print(gc.convert("λόγος", "greek", "beta-code"), ascii(done))
# Made there, used here, and the reverse.
print(ascii(gc.convert("Ἀθήνη", "greek", "transliteration", kept[0])))
# Collected, its number in the spare engine is released at the next use.
del kept[:]
print(len(_engine._spare_pending))
done.clear()
print(gc.convert("λόγος", "greek", "beta-code"), len(_engine._spare_pending))

former = _engine._backends[_engine._last]


def raw(backend, *args):
    if backend is former:
        gc.set_engine("quickjs")
    return call(backend, *args)


_engine._raw = raw
print(gc.convert(long, "greek", "beta-code")[:5], _engine._backends[former.name] is former)
print(gc.convert(long, "greek", "beta-code")[:5], gc.engine_name())
print(former in _engine._backends.values())
"""
    )
    within = ascii(["Athēnē", "’Athíni", "preset", mode])
    assert output == (
        f"lo/gos {within}\n{'’Athíni'!a}\n1\nlo/gos 0\n*qouk True\n*qouk quickjs\nFalse"
    )


@pytest.mark.skipif(os.name == "nt", reason="no SIGALRM")
def test_a_signal_handler_converts_during_a_long_call():
    # The call under way goes on, in the same engine, where it was taken
    # for an interrupted one.
    output = run(
        PRELUDE.format(mode="quickjs")
        + """
import signal

made = []
signal.signal(
    signal.SIGALRM,
    lambda *_: made.append(gc.convert(long, "greek", "beta-code")[:5]),
)
text = long * 60
gc.convert("λόγος", "greek", "beta-code")
while not made:
    signal.setitimer(signal.ITIMER_REAL, 0.02)
    result = gc.convert(text, "greek", "beta-code")
signal.setitimer(signal.ITIMER_REAL, 0)
print(len(result) > len(text), set(made), _engine._backends["quickjs"].serial)
"""
    )
    assert output == "True {'*qouk'} 0"


def test_a_call_that_could_not_say_that_it_had_ended():
    # An interruption at the wrong place: the next call is not taken for one
    # within it, as the thread no longer has the lock.
    gc.convert(WORD, "greek", "beta-code")
    _engine._caller = threading.get_ident()
    try:
        assert not _engine._within_a_call()
        gc.convert(WORD, "greek", "beta-code")
        assert _engine._caller is None
    finally:
        _engine._caller = None


@pytest.mark.skipif(not hasattr(os, "fork"), reason="no fork")
def test_a_process_forked_within_a_call_converts():
    output = run(
        PRELUDE.format(mode="quickjs")
        + """
import os

call = _engine._raw
statuses = []


def raw(backend, *args):
    _engine._raw = call
    gc.convert("λόγος", "greek", "beta-code")
    pid = os.fork()
    if pid == 0:
        good = gc.convert(long, "greek", "beta-code").startswith("*qouk")
        os._exit(0 if good else 1)
    statuses.append(os.waitpid(pid, 0)[1])
    return call(backend, *args)


_engine._raw = raw
print(gc.convert(long, "greek", "beta-code")[:5], statuses)
"""
    )
    assert output == "*qouk [0]"


class _Interrupted:
    """A reentrant lock interrupted once, as by Ctrl+C: right after it is
    taken, or before its release."""

    def __init__(self, at):
        self.lock = threading.RLock()
        self.at = at

    def _recursion_count(self):
        return self.lock._recursion_count()

    def acquire(self, *args):
        taken = self.lock.acquire(*args)
        if self.at == "acquire":
            self.at = None
            raise KeyboardInterrupt
        return taken

    def release(self):
        if self.at == "release":
            self.at = None
            raise KeyboardInterrupt
        self.lock.release()


@pytest.mark.parametrize("at", ["acquire", "release"])
@pytest.mark.parametrize("depth", [0, 1])
def test_a_lock_interrupted_is_not_kept(at, depth):
    # Under Python 3.14, Ctrl+C may come between the lock taken and the
    # block entered, which `with` would never leave (#417).
    lock = _Interrupted(at)
    for _ in range(depth):
        lock.lock.acquire()
    with pytest.raises(KeyboardInterrupt):
        _engine._holding(lock, lambda: None)
    assert lock.lock._recursion_count() == depth
    for _ in range(depth):
        lock.lock.release()


@pytest.mark.skipif(not hasattr(signal, "setitimer"), reason="No timer signals")
@pytest.mark.parametrize("mode", ["quickjs", "v8"])
def test_calls_interrupted_again_and_again_keep_no_lock(mode):
    # Interrupted every 2 ms while another thread converts: under Python
    # 3.14, the lock stayed with the main thread within a few hundred
    # interruptions, and the other thread waited for ever. So could the
    # thread of an engine, under any version, when the interruption left
    # held the lock of the future or the event that it answered through.
    # Texts long enough for QuickJS's thread, and short ones.
    output = run(
        PRELUDE.format(mode=mode)
        + """
import signal
import sys
import time

texts = ["λόγος", "λόγος " * 60]
gc.convert(texts[1], "greek", "beta-code")
done = [0]


class Stop(BaseException):
    pass


def stop(_, frame):
    # Anywhere but in this script, which must go on counting.
    if frame is not None and frame.f_globals.get("__name__") != "__main__":
        raise Stop


def interrupted(error):
    while error is not None:
        if isinstance(error, Stop):
            return True
        error = error.__context__
    return False


def other():
    while True:
        gc.convert(texts[1], "greek", "beta-code")
        done[0] += 1


worker = threading.Thread(target=other, daemon=True)
worker.start()
perseus = gc.prepare_options({"preset": "perseus"})
cut = kept = 0
signal.signal(signal.SIGALRM, stop)
signal.setitimer(signal.ITIMER_REAL, 0.002, 0.002)
end = time.monotonic() + 2
while time.monotonic() < end and not kept:
    try:
        given = perseus if cut % 3 == 1 else None
        gc.convert(texts[cut % 2], "greek", "beta-code", given)
    except BaseException as error:
        # Python's own threading may raise another error in its stead.
        if not interrupted(error):
            raise
        cut += 1
    kept = _engine._lock._is_owned() or _engine._spare_lock._is_owned()
signal.setitimer(signal.ITIMER_REAL, 0)
before = done[0]
time.sleep(0.5)
# Python 3.14's own `with` may leave a lock of `threading` held too, in
# Thread.start(), which starts the threads of the engines again.
frame = sys._current_frames().get(worker.ident)
starting = frame is not None and frame.f_code is threading.Thread.start.__code__
print(kept, cut > 10, done[0] > before or starting)
""",
        runs=1,
    )
    assert output == "False True True"


@pytest.mark.skipif(not hasattr(os, "fork"), reason="No fork on this platform")
def test_a_fork_interrupted_after_its_lock_gives_it_back():
    # In the hook before the fork, an interruption may come after a lock
    # taken and before its flag set: given back all the same.
    output = run(
        PRELUDE.format(mode="quickjs")
        + """
import os
import warnings

warnings.simplefilter("ignore")
real = _engine._stack_size_lock


class Interrupted:
    armed = True

    def __getattr__(self, name):
        return getattr(real, name)

    def acquire(self, *args, **kwargs):
        taken = real.acquire(*args, **kwargs)
        if self.armed and "timeout" in kwargs:
            self.armed = False
            raise KeyboardInterrupt
        return taken

    def release(self):
        real.release()


_engine._stack_size_lock = Interrupted()
pid = os.fork()
if pid == 0:
    os._exit(0)
os.waitpid(pid, 0)
done = []
thread = threading.Thread(
    target=lambda: done.append(gc.convert(long, "greek", "beta-code")[:5]),
    daemon=True,
)
thread.start()
thread.join(10)
print(real._is_owned(), done)
"""
    )
    assert output == "False ['*qouk']"


def test_the_warning_of_v8_that_does_not_start_points_to_the_caller():
    # A function whose module only starts like the package's name is the
    # caller.
    output = run(
        PRELUDE.format(mode="auto")
        + """
import sys
import types
import warnings

helpers = types.ModuleType("greek_conversion_helpers")
exec(
    "import greek_conversion as gc\\n"
    "def convert(text):\\n"
    "    return gc.convert(text, 'greek', 'beta-code')\\n",
    helpers.__dict__,
)


def broken():
    raise RuntimeError("broken")


_engine._FACTORIES["v8"] = broken
with warnings.catch_warnings(record=True) as caught:
    warnings.simplefilter("always")
    helpers.convert(long * 20)
print([(w.filename, w.lineno) for w in caught] == [("<string>", 3)])
"""
    )
    assert output == "True"
