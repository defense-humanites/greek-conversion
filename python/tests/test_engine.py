"""The auto mode: each conversion goes to the engine it should take the
least time in, and gives what either engine gives. V8 starts once the time
it would have saved pays for its start: most tests start it at once."""

import gc as collector
import os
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

    def failing(backend, operation, args):
        if operation == "release" and not failed:
            failed.append(backend.name)
            raise RuntimeError("release failed")
        return raw(backend, operation, args)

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
print(status, time.perf_counter() - start < 0.5, _engine._stack_size_lock.locked())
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
        with pytest.raises(gc.OptionError):
            gc.convert(LONG, "greek", "transliteration", preset="nope")
        # Asked for again after a second, then after twice as long each
        # time, up to a minute.
        assert backend._refused_for == 2.0
        backend._refused_until = 0.0

        def in_place(operation: str, args_json: str) -> str:
            raise ValueError("in place")

        patch.setattr(backend, "_call", in_place)
        with pytest.raises(ValueError, match="in place") as caught:
            gc.convert(LONG, "greek", "transliteration")
        assert len(asked) == 2
        assert backend._refused_for == 4.0
        # Raised where the call runs, not while the refusal is handled: a
        # traceback, or a Ctrl+C, does not show the refusal.
        assert caught.value.__context__ is None
    # Allowed again, the thread starts at the next long call once the
    # second has passed.
    backend._refused_until = 0.0
    assert gc.convert_detailed(LONG, "greek", "transliteration") == expected
    assert backend._thread is not None and backend._thread.is_alive()
    assert _engine._backends["quickjs"] is backend
    assert backend._refused_for == 1.0


@pytest.mark.parametrize("first", ["long", '"λόγος"'])
def test_quickjs_converts_in_place_while_python_ends(first):
    # A long call made while the interpreter ends (from a finalizer, after
    # a handler of `atexit` has started QuickJS again, and its thread with a
    # long call) runs where it is called: the engine's thread, which the
    # interpreter no longer runs, would never answer it, and the process
    # hung. Without that thread, Python 3.11 waited for ever for a new one
    # to start.
    output = run(
        """
import atexit

long = "Θουκυδίδης Ἀθηναῖος ξυνέγραψε τὸν πόλεμον. " * 60


def after_the_package():
    # Run after the package has closed its engines.
    print(gc.convert(FIRST, "greek", "beta-code")[:5], flush=True)


atexit.register(after_the_package)
import greek_conversion as gc

gc.set_engine("quickjs")
gc.convert("λόγος", "greek", "beta-code")


class Late:
    def __del__(self):
        print(gc.convert(long, "greek", "beta-code")[:5], flush=True)


late = Late()
""".replace("FIRST", first)
    )
    assert output == ("*qouk" if first == "long" else "lo/go") + "\n*qouk"


def test_no_call_from_quickjs_thread():
    # A finalizer that the garbage collector runs in the thread of
    # QuickJS's long calls, and that converts, waited for ever for the lock
    # that the caller holds, while the caller waited for that thread: it
    # raises a `RuntimeError` instead. Called from there as a finalizer
    # would be, deterministically.
    output = run(
        PRELUDE.format(mode="quickjs")
        + """
backend = _engine._get("quickjs")
call = backend._call
raised = []


def finalizer_then_call(operation, args_json):
    for attempt in (
        lambda: gc.convert("λόγος", "greek", "beta-code"),
        lambda: gc.prepare_options(preset="sbl-general"),
        lambda: gc.set_engine("quickjs"),
        gc.engine_name,
    ):
        try:
            attempt()
        except RuntimeError as error:
            raised.append("cannot be called" in str(error))
    return call(operation, args_json)


backend._call = finalizer_then_call
print(gc.convert(long, "greek", "beta-code")[:5], raised)
backend._call = call
print(gc.convert(long, "greek", "beta-code")[:5])
"""
    )
    assert output == "*qouk [True, True, True, True]\n*qouk"


def test_no_call_from_quickjs_thread_as_it_starts():
    # A finalizer run in the new thread before its loop, or in the caller
    # while the thread starts, the first time: the one raises rather than
    # wait for the lock that the caller holds; the other takes the engine
    # for one interrupted, and closes it, which no longer ends the new
    # thread before it serves the call under way. Both hung for ever.
    output = run(
        PRELUDE.format(mode="quickjs")
        + """
gc.convert("λόγος", "greek", "beta-code")
backend = _engine._get("quickjs")
run_loop = backend._run
raised = []


def finalizer_then_loop(jobs):
    try:
        gc.convert("λόγος", "greek", "beta-code")
    except RuntimeError as error:
        raised.append("cannot be called" in str(error))
    run_loop(jobs)


backend._run = finalizer_then_loop
start = threading.Thread.start


def start_then_finalizer(self):
    start(self)
    if self.name == "greek-conversion-quickjs":
        raised.append(gc.convert("λόγος", "greek", "beta-code"))


threading.Thread.start = start_then_finalizer
print(gc.convert(long, "greek", "beta-code")[:5], raised)
threading.Thread.start = start
print(gc.convert(long, "greek", "beta-code")[:5], _engine._get("quickjs") is backend)
"""
    )
    assert output == "*qouk [True, 'lo/gos']\n*qouk False"


def test_quickjs_thread_under_gevent_patched_late():
    # Monkey-patched by gevent after the package is imported, the thread of
    # the long calls is a greenlet of the main thread: the calls that follow
    # are not taken for calls from it.
    pytest.importorskip("gevent")
    output = run(
        PRELUDE.format(mode="quickjs")
        + """
from gevent import monkey

monkey.patch_all()
print([gc.convert(long, "greek", "beta-code")[:5] for _ in range(3)])
print(gc.convert("λόγος", "greek", "beta-code"))
"""
    )
    assert output == "['*qouk', '*qouk', '*qouk']\nlo/gos"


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
