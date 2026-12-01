"""The auto mode: each conversion goes to the engine it should take the
least time in, and gives what either engine gives. V8 starts once the time
it would have saved pays for its start: most tests start it at once."""

import gc as collector
import subprocess
import sys
import textwrap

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


def test_v8_starts_in_the_main_thread_only():
    import threading

    engines = []
    worker = threading.Thread(
        target=lambda: engines.append(
            engine_of(lambda: gc.convert(LONG, "greek", "beta-code"))
        )
    )
    worker.start()
    worker.join()
    # Started in another thread, mini-racer can crash at exit.
    assert engines == ["quickjs"]
    assert "v8" not in _engine._backends
    # Once the main thread has started it, every thread uses it.
    assert engine_of(lambda: gc.convert(LONG, "greek", "beta-code")) == "v8"
    worker = threading.Thread(
        target=lambda: engines.append(
            engine_of(lambda: gc.convert(LONG, "greek", "beta-code"))
        )
    )
    worker.start()
    worker.join()
    assert engines == ["quickjs", "v8"]


def test_a_broken_v8_leaves_quickjs(monkeypatch):
    def broken():
        raise ImportError("libmini_racer.so: cannot open shared object file")

    monkeypatch.setitem(_engine._FACTORIES, "v8", broken)
    assert gc.convert(LONG, "greek", "beta-code") == gc.convert(
        LONG, "greek", "beta-code"
    )
    assert _engine._last == "quickjs"
    assert _engine._v8_failed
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


def test_set_engine_closes_both():
    gc.convert(WORD, "greek", "beta-code")
    gc.convert(LONG, "greek", "beta-code")
    assert sorted(_engine._backends) == ["quickjs", "v8"]
    gc.set_engine("auto")
    assert not _engine._backends


def test_v8_started_by_a_thread_after_the_main_one():
    # The main thread converts a word, which starts QuickJS alone, and then
    # a worker converts long texts, which V8 would convert faster: V8 must
    # not start in the worker, nor the process crash at exit.
    script = textwrap.dedent(
        """
        import threading
        import greek_conversion as gc
        from greek_conversion import _engine
        gc.set_engine("auto")
        _engine._V8_START = 0.0
        long = "Θουκυδίδης Ἀθηναῖος ξυνέγραψε τὸν πόλεμον. " * 60
        gc.convert("λόγος", "greek", "beta-code")
        worker = threading.Thread(
            target=lambda: [gc.convert(long, "greek", "beta-code") for _ in range(3)]
        )
        worker.start()
        worker.join()
        print(sorted(_engine._backends))
        """
    )
    for _ in range(3):
        completed = subprocess.run(
            [sys.executable, "-c", script],
            check=False,
            capture_output=True,
            text=True,
            timeout=60,
        )
        assert completed.returncode == 0, completed.stderr
        assert completed.stdout.strip() == "['quickjs']"
