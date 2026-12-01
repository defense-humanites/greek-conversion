"""The auto mode: each conversion goes to the engine it should take the
least time in, and gives what either engine gives."""

import gc as collector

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
def auto():
    gc.set_engine("auto")
    yield
    gc.set_engine(None)


def engine_of(run):
    run()
    return _engine.last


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
    assert _engine.last == "quickjs"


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
        engines.add(_engine.last)
        assert gc.convert(text[:n], source, target) == result.output
        engines.add(_engine.last)
    assert engines == {"quickjs", "v8"}


def test_prepared_options_in_both_engines():
    prepared = gc.prepare_options(
        preset="sbl-general", characters={"scope": "preset", "exclude": ["koppa"]}
    )
    short = "ὁ ϝάναξ"
    assert gc.convert(short, "greek", "transliteration", prepared) == "ho ϝanax"
    assert _engine.last == "quickjs"
    assert gc.convert(
        short + " " + LONG, "greek", "transliteration", prepared
    ).startswith("ho ϝanax")
    assert _engine.last == "v8"
    assert sorted(prepared._state.places) == ["quickjs", "v8"]
    # Collected, the options are released from each engine at its next call.
    del prepared
    collector.collect()
    assert len(_engine._pending) == 2
    gc.convert(WORD, "greek", "beta-code")
    assert [engine for engine, *_ in _engine._pending] == ["v8"]
    gc.convert(LONG, "greek", "beta-code")
    assert not _engine._pending


def test_set_engine_closes_both():
    gc.convert(WORD, "greek", "beta-code")
    gc.convert(LONG, "greek", "beta-code")
    assert sorted(_engine._backends) == ["quickjs", "v8"]
    gc.set_engine("auto")
    assert not _engine._backends
