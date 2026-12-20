import collections
import enum
import threading
import time
import typing

import pytest

import greek_conversion as gc


@pytest.fixture(autouse=True, params=gc._engine.MODES)
def engine(request):
    gc.set_engine(request.param)
    yield request.param
    gc.set_engine(None)


def test_engine(engine):
    assert gc.engine_name() == engine


def test_engine_type():
    assert typing.get_args(gc.Engine) == gc._engine.MODES == ("auto", "v8", "quickjs")
    # A name typed as a string, from a configuration, is checked all the same.
    with pytest.raises(ValueError, match="Unknown engine"):
        gc.set_engine(typing.cast(gc.Engine, "v9"))
    # A value that is not a string is shown as a format is (#378).
    with pytest.raises(ValueError, match=r"^Unknown engine: dict; expected one of"):
        gc.set_engine(typing.cast(gc.Engine, {"secret": "s" * 300}))
    # A value that only compares equal to a mode is not one: it keyed the
    # engines, and every later call to set_engine() raised a TypeError.
    with pytest.raises(ValueError, match=r"^Unknown engine: UserString 'quickjs';"):
        gc.set_engine(typing.cast(gc.Engine, collections.UserString("quickjs")))
    try:
        gc.set_engine("quickjs")
        assert gc.convert("α", "greek", "transliteration") == "a"
        # A subclass of str is a string, kept as a plain one.
        gc.set_engine(typing.cast(gc.Engine, type("Name", (str,), {})("quickjs")))
        assert type(gc._engine._requested) is str
        assert gc.convert("α", "greek", "transliteration") == "a"
        # By its text, whatever its str() says: a `(str, Enum)` member of a
        # configuration, whose str() is "Choice.QUICKJS".
        choice = enum.Enum("Choice", {"QUICKJS": "quickjs"}, type=str)
        gc.set_engine(typing.cast(gc.Engine, choice.QUICKJS))
        assert gc._engine._requested == "quickjs"
        assert type(gc._engine._requested) is str
        assert gc.convert("α", "greek", "transliteration") == "a"
        # Nor whatever its __eq__ says.
        lying = type("Lying", (str,), {"__eq__": lambda self, other: True,
                                       "__hash__": str.__hash__})
        with pytest.raises(ValueError, match=r"^Unknown engine: 'zzz';"):
            gc.set_engine(typing.cast(gc.Engine, lying("zzz")))
        # A proxy, whose __class__ is that of the string it stands for.
        class Proxy:
            def __init__(self, wrapped):
                self.wrapped = wrapped
            __class__ = property(lambda self: type(self.wrapped))  # type: ignore[assignment]
            def __str__(self):
                return str(self.wrapped)
        gc.set_engine(typing.cast(gc.Engine, Proxy("quickjs")))
        assert type(gc._engine._requested) is str
        assert gc.convert("α", "greek", "transliteration") == "a"
        with pytest.raises(ValueError, match=r"^Unknown engine: 'zzz';"):
            gc.set_engine(typing.cast(gc.Engine, Proxy("zzz")))
    finally:
        gc.set_engine(None)


def test_resolved_options_have_their_types_keys():
    # Every group of the resolved options, and every key of each, is a key of
    # ResolvedConversionOptions, with a value that its Literal accepts; the
    # defaults have them too.
    hints = typing.get_type_hints(gc.ResolvedConversionOptions)
    for resolved in (
        gc.resolve_conversion_options(preset="sbl-general"),
        gc.DEFAULT_CONVERSION_OPTIONS,
    ):
        assert set(resolved) == set(hints)
        for group, values in resolved.items():
            fields = typing.get_type_hints(hints[group])
            assert set(values) == set(fields), group
            for key, value in values.items():
                assert value in typing.get_args(fields[key]), (group, key, value)


def test_annotations_resolve_at_run_time():
    # For the tools that read them, as pydantic and cattrs do: every name an
    # exported class is annotated with is defined when the code runs.
    for name in gc.__all__:
        value = getattr(gc, name)
        if isinstance(value, type):
            typing.get_type_hints(value)


def test_result_codes_are_typed():
    # The codes and names of the results are those that their Literal types
    # list: a loss of every kind that the examples meet, and a diagnostic.
    codes = set(typing.get_args(gc.ConversionLossCode))
    diacritics = set(typing.get_args(gc.Diacritic))
    variants = set(typing.get_args(gc.GlyphVariant))
    examples = [
        ("Ἄϐϑϲ ἀνήρ", "greek", "transliteration", {"preset": "iso-843-type-2"}),
        ("ἀνὴρ", "greek", "greek", {"diacritics": {"all": "remove"}}),
    ]
    seen = set()
    for text, source, target, options in examples:
        for loss in gc.convert_detailed(text, source, target, options).losses:
            seen.add(loss.code)
            assert loss.code in codes
            assert loss.diacritic is None or loss.diacritic in diacritics
            assert loss.glyph_variant is None or loss.glyph_variant in variants
    assert seen == {
        "removed-glyph-variant",
        "unrepresented-grapheme",
        "removed-diacritic",
    }
    result = gc.convert_detailed(
        "ϝάναξ", "greek", "beta-code", characters={"exclude": ["digamma"]}
    )
    assert [diagnostic.code for diagnostic in result.diagnostics] == [
        "out-of-scope-character"
    ]
    assert result.diagnostics[0].code in typing.get_args(gc.CharacterScopeDiagnosticCode)


def test_readme_examples():
    assert gc.convert("ἄνδρα μοι ἔννεπε, μοῦσα", "greek", "beta-code") == (
        "a)/ndra moi e)/nnepe, mou=sa"
    )
    assert gc.convert("τȣ̃ θεȣ̃", "greek", "transliteration") == "toũ theoũ"
    assert (
        gc.convert("Νίκος Καζαντζάκης", "greek", "transliteration", preset="ala-lc-modern-monotonic")
        == "Nikos Kazantzakēs"
    )
    assert gc.reencode("ἔτει ͵αωκαʹ", "greek", text={"numerals": "decimal"}) == "ἔτει 1821"
    assert (
        gc.reencode("a)/ndra moi e)/nnepe, mou=sa", "beta-code", preset="tlg-core")
        == "A)/NDRA MOI E)/NNEPE, MOU=SA"
    )


def test_options_mapping_and_keywords():
    expected = "aristoteles"
    options = {
        "diacritics": {"all": "remove"},
        "transliteration": {"long_vowels": "omit"},
        "text": {"letter_case": "lowercase"},
    }
    assert gc.convert("Ἀριστοτέλης", "greek", "transliteration", options) == expected
    assert (
        gc.convert("Ἀριστοτέλης", "greek", "transliteration", **options) == expected
    )
    # Keywords override the mapping's keys.
    assert (
        gc.convert("φ", "greek", "transliteration", {"transliteration": {"phi": "ph"}},
                   transliteration={"phi": "f"})
        == "f"
    )
    assert gc.reencode("a)/ndra", "beta-code", beta_code={"case": "uppercase"}) == "A)/NDRA"


def test_convert_detailed():
    result = gc.convert_detailed(
        "Θεσσαλονίκη", "greek", "transliteration", preset="iso-843-type-2"
    )
    assert result.output == "Thessaloníki"
    assert result.lossy
    assert result.losses[0].offset == 10
    assert result.losses[0].message == "The target representation does not retain eta."
    assert len(result.spans) == len("Θεσσαλονίκη")

    verse = gc.convert_detailed("ἐν ἀρχῇ ἦν", "greek", "transliteration", preset="sbl-general")
    assert verse.output == "en archē ēn"
    assert len(verse.losses) == 6
    assert verse.losses[0].diacritic == "smooth"


def test_positions_are_code_points():
    # U+10140, a Greek acrophonic numeral, is outside the BMP: two UTF-16
    # code units, one Python character.
    text = "\U00010140 ἄνδρα"
    result = gc.convert_detailed(text, "greek", "beta-code")
    for span in result.spans:
        assert 0 <= span.input_start <= span.input_end <= len(text)
        assert 0 <= span.output_start <= span.output_end <= len(result.output)
    letters = [text[s.input_start : s.input_end] for s in result.spans]
    assert letters[0] == "\U00010140"
    assert "".join(letters).replace(" ", "") == text.replace(" ", "")
    written = [result.output[s.output_start : s.output_end] for s in result.spans]
    assert written[0] == "\U00010140"
    assert written[2] == "a)/"


def test_loss_offsets_after_astral_character():
    text = "\U0001F600 ϐίος"
    result = gc.convert_detailed(text, "greek", "beta-code")
    loss = next(l for l in result.losses if l.code == "removed-glyph-variant")
    assert text[loss.offset : loss.offset + loss.length] == "ϐ"
    assert loss.glyph_variant == "beta-symbol"


def test_greek_passages():
    assert (
        gc.convert_greek_passages("see λόγος; also ‘ἀπ᾽ αὐτοῦ’", "transliteration")
        == "see lógos; also ‘ap’ autoũ’"
    )
    result = gc.convert_greek_passages_detailed("voir ϐίος ;", "beta-code")
    assert result.output == "voir bi/os ;"
    assert [loss.code for loss in result.losses] == ["removed-glyph-variant"]


def test_convert_many():
    words = ["λόγος", "ψυχή", "ἄνθρωπος", ""]
    assert gc.convert_many(words, "greek", "beta-code") == [
        gc.convert(word, "greek", "beta-code") for word in words
    ]
    assert gc.convert_many(iter(words), "greek", "transliteration", preset="sbl-general") == [
        gc.convert(word, "greek", "transliteration", preset="sbl-general") for word in words
    ]


SAMPLE = [
    "ἄνδρα μοι ἔννεπε, μοῦσα",
    "Θεσσαλονίκη",
    "τȣ̃ θεȣ̃",
    "\U00010140 ϐίος",
    "",
    "ἐν ἀρχῇ ἦν ὁ λόγος",
]


def test_an_empty_list_is_checked_as_any_other():
    # No string to convert, but the formats and the options are those of a
    # call: a wrong one fails before the first list that holds a string.
    calls = (
        (ValueError, lambda: gc.convert_many([], "nope", "greek")),
        (ValueError, lambda: gc.convert_detailed_many([], "greek", "nope")),
        (ValueError, lambda: gc.reencode_many([], "nope")),
        (
            ValueError,
            lambda: gc.convert_many(
                [], "greek", "nope", gc.prepare_options(preset="tlg-core")
            ),
        ),
        (gc.OptionError, lambda: gc.convert_many([], "greek", "beta-code", preset="nope")),
        (
            gc.OptionError,
            lambda: gc.reencode_many([], "greek", {"greek": {"sigma": "x"}}),
        ),
        (
            gc.OptionError,
            lambda: gc.convert_detailed_many(
                [], "greek", "beta-code", characters={"exclude": ["nope"]}
            ),
        ),
        (
            gc.OptionError,
            lambda: gc.convert_many(
                [], "greek", "beta-code", source={"preset": "nope"}
            ),
        ),
    )
    for error, call in calls:
        with pytest.raises(error):
            call()
    with pytest.raises(gc.OptionError, match="Unknown conversion option: foo"):
        gc.convert_many([], "greek", "beta-code", {"foo": 1})  # type: ignore[typeddict-unknown-key]
    # A call that is right gives the empty list.
    assert gc.convert_many([], "greek", "beta-code", preset="tlg-core") == []
    assert gc.reencode_many([], "greek") == []
    assert (
        gc.convert_detailed_many(
            [], "greek", "transliteration", characters={"exclude": ["yot"]}
        )
        == []
    )
    assert (
        gc.convert_many([], "greek", "beta-code", gc.prepare_options(preset="tlg-core"))
        == []
    )


def test_many_variants_match_single_calls():
    for options in ({}, {"preset": "iso-843-type-2"}, {"preset": "tlg-core"}):
        assert gc.convert_many(SAMPLE, "greek", "beta-code", **options) == [
            gc.convert(text, "greek", "beta-code", **options) for text in SAMPLE
        ]
        assert gc.reencode_many(SAMPLE, "greek", **options) == [
            gc.reencode(text, "greek", **options) for text in SAMPLE
        ]
        assert gc.convert_detailed_many(
            SAMPLE, "greek", "transliteration", **options
        ) == [
            gc.convert_detailed(text, "greek", "transliteration", **options)
            for text in SAMPLE
        ]
    prepared = gc.prepare_options(transliteration={"phi": "f"})
    assert gc.convert_detailed_many(["φως"], "greek", "transliteration", prepared)[
        0
    ].output == "fōs"
    for many in (gc.reencode_many, gc.convert_detailed_many):
        with pytest.raises(TypeError):
            many("λόγος", "greek", "greek")


def test_argument_errors_in_python_terms():
    # Checked before the engine, whose messages would speak JavaScript
    # (`null`, `number`) or JSON.
    for text, received in ((None, "NoneType"), (1, "int"), (b"abc", "bytes")):
        with pytest.raises(TypeError, match=f"received {received}"):
            gc.convert(text, "greek", "transliteration")
    with pytest.raises(TypeError, match=r"decode them first"):
        gc.reencode(b"abc", "greek")
    for run in (
        lambda: gc.convert_detailed(None, "greek", "transliteration"),
        lambda: gc.convert_greek_passages(None, "transliteration"),
        lambda: gc.convert_greek_passages_detailed(None, "transliteration"),
    ):
        with pytest.raises(TypeError, match="received NoneType"):
            run()
    with pytest.raises(TypeError, match="received NoneType at index 1"):
        gc.convert_many(["λόγος", None], "greek", "greek")
    with pytest.raises(TypeError, match="received bytes; decode"):
        gc.reencode_many(b"abc", "greek")
    with pytest.raises(
        ValueError, match="Unknown format: None, which is not a string; expected one of"
    ):
        gc.convert("λόγος", None, "greek")
    with pytest.raises(ValueError, match="Unknown format: 3, which is not a string;"):
        gc.convert_many(["λόγος"], "greek", 3)
    # A name is shown as it was written: a word of JSON or a key of the
    # library as any other, where the value that is not a string is Python's.
    for name in (
        "null", "true", "false", "betaCode", "longVowels",
        # A name that holds what ends one, or a newline.
        "null, which is not a string", "x; did you mean longVowels", "betaCode\nnull",
    ):
        with pytest.raises(ValueError) as caught:
            gc.convert("λόγος", "greek", name)
        assert str(caught.value).startswith(f"Unknown format: {name};"), caught.value
    # Found in a time that grows as the name does, not as its square.
    started = time.perf_counter()
    with pytest.raises(ValueError):
        gc.convert("λόγος", "greek", " (" * 50_000)
    assert time.perf_counter() - started < 2
    # And a key that the message copies, whose quotes are not JSON strings.
    started = time.perf_counter()
    with pytest.raises(gc.OptionError):
        gc.convert("λόγος", "greek", "transliteration", transliteration={'"\\' * 50_000: 1})
    assert time.perf_counter() - started < 2
    # A quote of a key that no other closes leaves the key after it to be
    # written in snake_case.
    with pytest.raises(gc.OptionError) as caught:
        gc.convert("λόγος", "greek", "transliteration", transliteration={'a"longVowels': 1})
    assert str(caught.value).startswith('Unknown conversion option: transliteration.a"long_vowels')
    # A value that is not a string is shown after its type, unless it is
    # None, a bool, an int, or a float, and by its type alone when its repr is long,
    # which may hold what an application would not log.
    for value, shown in (
        (collections.UserString("greek"), "UserString 'greek'"),
        (b"greek", "bytes b'greek'"),
        ({"k": "v"}, "dict {'k': 'v'}"),
        ({"secret": "s" * 300}, "dict"),
        (10**5000, "int"),
        (3.5, "3.5"),
        (False, "False"),
    ):
        with pytest.raises(ValueError) as caught:
            gc.convert("λόγος", "greek", value)
        assert str(caught.value).startswith(
            f"Unknown format: {shown}, which is not a string; expected one of"
        ), caught.value
    # A near miss of a name is the engine's, which suggests one.
    with pytest.raises(ValueError, match='did you mean "beta-code"'):
        gc.convert("λόγος", "greek", "betacode")


def test_prepared_options():
    prepared = gc.prepare_options(transliteration={"phi": "f"})
    assert gc.convert("φίλος", "greek", "transliteration", prepared) == "fílos"
    assert gc.convert_many(["φως"], "greek", "transliteration", prepared) == ["fōs"]
    assert gc.prepare_options(prepared) is prepared
    assert gc.resolve_conversion_options(prepared)["transliteration"]["phi"] == "f"
    with pytest.raises(TypeError):
        gc.convert("φ", "greek", "transliteration", prepared, preset="sbl-general")
    # Checked at once.
    with pytest.raises(gc.OptionError):
        gc.prepare_options(transliteration={"phi": "x"})


def test_handles_follow_the_engine(engine):
    prepared = gc.prepare_options(preset="iso-843-type-2")
    scoped = gc.prepare_options(preset="iso-843-type-2", characters={"scope": "preset"})
    gc.set_engine("quickjs" if engine == "v8" else "v8")
    assert gc.convert("Θεσσαλονίκη", "greek", "transliteration", prepared) == "Thessaloníki"
    assert gc.convert("Θεσσαλονίκη", "greek", "transliteration", scoped) == "Thessaloníki"


def test_handles_copy_and_pickle():
    import copy
    import pickle

    prepared = gc.prepare_options(preset="iso-843-type-2")
    scoped = gc.prepare_options(preset="iso-843-type-2", characters={"scope": "preset"})
    assert copy.copy(prepared) is prepared
    assert copy.deepcopy(scoped) is scoped
    word = "Θεσσαλονίκη"
    restored = pickle.loads(pickle.dumps(prepared))
    assert gc.convert(word, "greek", "transliteration", restored) == "Thessaloníki"
    restored = pickle.loads(pickle.dumps(scoped))
    assert gc.convert(word, "greek", "transliteration", restored) == "Thessaloníki"


def test_prepared_options_with_characters():
    options = {"preset": "sbl-general", "characters": {"scope": "preset"}}
    prepared = gc.prepare_options(options)
    for text in ("χάος", "ὁ ϝάναξ"):
        assert gc.convert(text, "greek", "transliteration", prepared) == gc.convert(
            text, "greek", "transliteration", options
        )
    # Checked at once.
    with pytest.raises(gc.OptionError) as caught:
        gc.prepare_options(characters={"out_of_scope": "ignore"})
    assert caught.value.path == "characters.out_of_scope"
    with pytest.raises(gc.OptionError):
        gc.prepare_options(characters={"scope": "preset"})
    # Prepared options are not character options.
    with pytest.raises(TypeError):
        gc.prepare_options(characters=gc.prepare_options())
    # Nor are character options given to resolve_conversion_options(), whose
    # message names the Python functions.
    with pytest.raises(TypeError, match="resolve_conversion_options"):
        gc.resolve_conversion_options(prepared)
    with pytest.raises(gc.OptionError, match="prepare_options") as caught:
        gc.resolve_conversion_options(options)
    assert caught.value.path == "characters"
    # Prepared options within options, and the forms of a custom character
    # keyed in snake_case.
    with pytest.raises(TypeError, match="as source"):
        gc.convert("λ", "greek", "greek", source=gc.prepare_options())
    with pytest.raises(gc.OptionError) as caught:
        gc.convert("λ", "greek", "greek", characters={"custom": [
            {"id": "x", "forms": {"beta_code": {"lowercase": "#7"}}}
        ]})
    assert caught.value.replacement == "characters.custom[0].forms.beta-code"
    with pytest.raises(gc.OptionError) as caught:
        gc.convert("λ", "greek", "greek", characters={"custom": [
            {"id": "x", "forms": {"betaCode": {"lowercase": "#7"}}}
        ]})
    assert caught.value.replacement == "characters.custom[0].forms.beta-code"


def test_a_mapping_is_never_a_handle():
    with pytest.raises(gc.OptionError) as caught:
        gc.convert("λόγος", "greek", "transliteration", {"__handle": 1})
    assert caught.value.path == "__handle"


def test_preset_functions_check_their_preset_as_convert_does():
    # Rather than the error of JSON (`Object of type bytes is not JSON
    # serializable`).
    for function in (gc.get_preset_metadata, gc.get_preset_options):
        for value, message in (
            (b"x", r"^Expected preset to be a string, received bytes b'x'\.$"),
            (
                collections.UserString("sbl-general"),
                r"received UserString 'sbl-general'\.$",
            ),
            (
                gc.prepare_options(preset="sbl-general"),
                (
                    r"^Expected the name of a preset, received prepared options: "
                    rf'name the preset, as in {function.__name__}\("sbl-general"\)\.$'
                ),
            ),
        ):
            with pytest.raises(TypeError, match=message):
                function(value)  # type: ignore[arg-type]
        with pytest.raises(gc.OptionError, match="which is not a string"):
            function(["sbl-general"])  # type: ignore[arg-type]
        # Nor the error of recursion, for a container that holds itself.
        cycle: dict[str, object] = {}
        cycle["x"] = cycle
        with pytest.raises(TypeError, match=r"^Expected preset\.x .* a dict that holds itself\.$"):
            function(cycle)  # type: ignore[arg-type]
        # A mapping is not options: its keys are shown as they were given.
        for mapping in ({"longVowels": 1}, {"long_vowels": 1}):
            with pytest.raises(gc.OptionError) as caught:
                function(mapping)  # type: ignore[arg-type]
            assert caught.value.path == "preset"
            assert caught.value.received == mapping
    assert gc.get_preset_options("tlg-core") == {"beta_code": {"case": "uppercase"}}


def test_errors():
    with pytest.raises(TypeError):
        gc.convert(42, "greek", "beta-code")
    with pytest.raises(TypeError):
        gc.convert("λόγος", "greek", "beta-code", [("preset", "tlg-core")])
    with pytest.raises(TypeError):
        gc.convert_many("λόγος", "greek", "beta-code")
    with pytest.raises(TypeError, match="received float nan"):
        gc.convert("λόγος", "greek", "beta-code", text={"numerals": float("nan")})
    with pytest.raises(ValueError, match="Unknown format"):
        gc.convert("λόγος", "greek", "klingon")
    with pytest.raises(gc.OptionError) as caught:
        gc.convert("λόγος", "greek", "transliteration", preset="nope")
    assert isinstance(caught.value, ValueError)
    assert caught.value.path == "preset"
    assert caught.value.received == "nope"
    assert "sbl-general" in caught.value.accepted
    # A preset is named by a string: a list or a tuple of one name, which
    # JavaScript would make that name, is not it.
    calls = (
        lambda preset: gc.convert("βῆτα", "greek", "transliteration", preset=preset),
        lambda preset: gc.convert_many(["βῆτα"], "greek", "beta-code", {"preset": preset}),
        lambda preset: gc.convert("vita", "transliteration", "greek", source={"preset": preset}),
        lambda preset: gc.prepare_options(preset=preset),
        lambda preset: gc.resolve_conversion_options(preset=preset),
        lambda preset: gc.get_preset_options(preset),
        lambda preset: gc.get_preset_metadata(preset),
    )
    for preset in (["iso-843-type-2"], ("iso-843-type-2",), 3, True):
        for call in calls:
            with pytest.raises(gc.OptionError, match="which is not a string") as caught:
                call(preset)
            assert caught.value.path in ("preset", "source.preset")
            assert caught.value.received == (list(preset) if isinstance(preset, tuple) else preset)
    # The value is shown in Python's terms.
    for preset, shown in ((None, "None"), (True, "True"), (False, "False"), (3, "3")):
        with pytest.raises(gc.OptionError) as caught:
            gc.get_preset_options(preset)  # type: ignore[arg-type]
        assert str(caught.value).startswith(
            f"Unknown conversion preset: {shown}, which is not a string; expected one of"
        )
    for preset in (
        "null", "true", "false", "longVowels", "beta_code",
        "null, which is not a string", "x (removed: longVowels", "kaiAccent\ntrue",
    ):
        for call, before in (
            (calls[0], "Unknown conversion preset: "),
            (calls[2], "Unknown conversion preset for source.preset: "),
            (calls[5], "Unknown conversion preset: "),
        ):
            with pytest.raises(gc.OptionError) as caught:
                call(preset)
            assert str(caught.value).startswith(f"{before}{preset}; "), caught.value
            assert caught.value.received == preset
    assert gc.convert("βῆτα", "greek", "transliteration", preset="iso-843-type-2") == "vîta"
    with pytest.raises(gc.OptionError) as caught:
        gc.convert("λόγος", "greek", "transliteration", transliteration={"eta": "x"})
    assert caught.value.path == "transliteration.eta"
    with pytest.raises(gc.OptionError) as caught:
        gc.convert("λόγος", "greek", "transliteration", transliteration={"long_vowels": "x"})
    assert caught.value.path == "transliteration.long_vowels"
    assert str(caught.value).startswith("Invalid value for transliteration.long_vowels:")
    assert "grave-circumflex" in caught.value.accepted
    with pytest.raises(gc.OptionError) as caught:
        gc.convert("λόγος", "greek", "transliteration", nonsense=True)
    assert caught.value.received is None


THORN = {"letter": "theta", "format": "transliteration", "spellings": ["þ"]}
SAN = {
    "id": "san",
    "forms": {
        "greek": {"lowercase": "ϻ", "uppercase": "Ϻ"},
        "beta-code": {"lowercase": "#9", "uppercase": "*#9"},
        "transliteration": {"lowercase": "š", "uppercase": "Š"},
    },
    "override": True,
}
STRICT = {"exclude": ["digamma"], "out_of_scope": "reject"}


def test_character_options():
    result = gc.convert_detailed(
        "ἐν ἀρχῇ", "greek", "transliteration", preset="sbl-general",
        characters={"scope": "preset"},
    )
    assert result.output == "en archē"
    assert result.diagnostics == ()
    # Without character options, the diagnostics are empty too.
    assert gc.convert_detailed("ϝ", "greek", "beta-code").diagnostics == ()
    assert gc.reencode("þeós", "transliteration", characters={"aliases": [THORN]}) == "theós"
    assert gc.reencode("ϲοφίαϲ", "greek", greek={"sigma": "standard"}, characters={}) == (
        gc.reencode("ϲοφίαϲ", "greek", greek={"sigma": "standard"})
    )
    with pytest.raises(gc.CharacterScopeError):
        gc.reencode("ϝάναξ", "greek", characters=STRICT)


def test_character_options_in_greek_passages():
    text = "\U0001F600 the letter ϻ; Ϻαν"
    san = {"custom": [SAN]}
    assert (
        gc.convert_greek_passages(text, "transliteration", characters=san)
        == "\U0001F600 the letter š; Šan"
    )
    result = gc.convert_greek_passages_detailed(text, "beta-code", characters=san)
    assert result.output == "\U0001F600 the letter #9; *#9an"
    # The span of the custom form, in code points.
    span = result.spans[13]
    assert text[span.input_start : span.input_end] == "ϻ"
    assert result.output[span.output_start : span.output_end] == "#9"
    # Empty character options convert as none.
    assert gc.convert_greek_passages(
        text, "transliteration", characters={}
    ) == gc.convert_greek_passages(text, "transliteration")

    result = gc.convert_greek_passages_detailed(
        text + " ϝάναξ", "transliteration", characters={"exclude": ["digamma"]}
    )
    (diagnostic,) = result.diagnostics
    assert diagnostic.character == "digamma"
    assert (text + " ϝάναξ")[diagnostic.offset] == "ϝ"
    with pytest.raises(gc.CharacterScopeError):
        gc.convert_greek_passages("voir ϝάναξ", "beta-code", characters=STRICT)


def test_many_variants_with_character_options():
    for options in (
        {"characters": {}},
        {"preset": "iso-843-type-2", "characters": {"scope": "preset"}},
        {"characters": {"exclude": ["digamma"]}},
    ):
        texts = [*SAMPLE, "ϝάναξ"]
        assert gc.convert_many(texts, "greek", "beta-code", options) == [
            gc.convert(text, "greek", "beta-code", options) for text in texts
        ]
        assert gc.reencode_many(texts, "greek", options) == [
            gc.reencode(text, "greek", options) for text in texts
        ]
        assert gc.convert_detailed_many(texts, "greek", "transliteration", options) == [
            gc.convert_detailed(text, "greek", "transliteration", options) for text in texts
        ]
    # The formats are checked before the character options, as in one call.
    with pytest.raises(ValueError, match="Unknown format"):
        gc.convert_many(["a"], "klingon", "greek", characters={"exclude": ["nope"]})
    # A rejection gives the rank of the string rejected, and positions in it,
    # with options and with options prepared.
    texts = ["\U0001F600 λόγος", "ϝ", "\U0001F600\U0001F600 ϝάναξ"]
    for options in ({"characters": STRICT}, gc.prepare_options(characters=STRICT)):
        for many in (gc.convert_many, gc.convert_detailed_many):
            with pytest.raises(gc.CharacterScopeError) as caught:
                many([texts[0], texts[2]], "greek", "beta-code", options)
            assert caught.value.index == 1
            assert caught.value.diagnostics[0].offset == 3
        with pytest.raises(gc.CharacterScopeError) as caught:
            gc.reencode_many(texts, "greek", options)
        assert caught.value.index == 1
        assert caught.value.diagnostics[0].offset == 0
        # A single string has no rank.
        with pytest.raises(gc.CharacterScopeError) as caught:
            gc.convert(texts[2], "greek", "beta-code", options)
        assert caught.value.index is None
        assert caught.value.diagnostics[0].offset == 3


def test_character_scope_error_positions():
    text = "\U0001F600 ϝάναξ"
    with pytest.raises(gc.CharacterScopeError) as caught:
        gc.convert(text, "greek", "transliteration", characters=STRICT)
    (diagnostic,) = caught.value.diagnostics
    assert diagnostic.character == "digamma"
    assert text[diagnostic.offset : diagnostic.offset + diagnostic.length] == "ϝ"

    result = gc.convert_detailed(
        text, "greek", "transliteration", characters={"exclude": ["digamma"]}
    )
    (diagnostic,) = result.diagnostics
    assert text[diagnostic.offset : diagnostic.offset + diagnostic.length] == "ϝ"


def test_presets_and_constants():
    assert gc.FORMATS == ("greek", "beta-code", "transliteration")
    assert gc.__js_version__.startswith("1.0.0")
    names = [meta["id"] for meta in gc.list_preset_metadata()]
    assert "iso-843-type-2" in names
    assert gc.get_preset_metadata("sbl-general")["id"] == "sbl-general"
    assert "transliteration" in gc.get_preset_options("sbl-general")
    resolved = gc.resolve_conversion_options(preset="sbl-general")
    assert set(resolved) >= {"greek", "transliteration", "diacritics", "beta_code"}
    assert "long_vowels" in resolved["transliteration"]
    assert gc.get_preset_metadata("iso-843-type-2")["domains"]
    # Every metadata has the keys of PresetMetadata, and its coverage and
    # references their types.
    keys = set(typing.get_type_hints(gc.PresetMetadata))
    for meta in gc.list_preset_metadata():
        assert set(meta) == keys
        assert meta["coverage"] in typing.get_args(gc.PresetCoverage)
        for reference in meta["references"]:
            assert set(reference) == set(typing.get_type_hints(gc.PresetReference))
    defaults = gc.DEFAULT_CONVERSION_OPTIONS
    defaults["greek"] = None  # a copy: the module's value is unchanged
    assert gc.DEFAULT_CONVERSION_OPTIONS["greek"] is not None
    assert "transliteration" in gc.CONVERSION_OPTION_VALUES


def test_lone_surrogates_are_kept():
    text = "λ\ud800ος \udc00ἄ"
    assert gc.convert(text, "greek", "beta-code") == "l\ud800os \udc00a)/"
    result = gc.convert_detailed(text, "greek", "beta-code")
    assert result.output == "l\ud800os \udc00a)/"
    assert [text[s.input_start : s.input_end] for s in result.spans][:2] == ["λ", "\ud800"]


def test_surrogates_in_a_row_stay_two_code_points():
    # A high surrogate followed by a low one, as `surrogatepass` gives them:
    # JavaScript would read them as one character, and the positions after
    # them would shift by one.
    text = "λ\ud800\udc00ϐος \udbff\udfff"
    assert gc.convert(text, "greek", "greek") == text
    result = gc.convert_detailed(text, "greek", "beta-code")
    assert result.output == "l\ud800\udc00bos \udbff\udfff"
    assert [text[s.input_start : s.input_end] for s in result.spans] == list(text)
    assert [(loss.code, loss.offset) for loss in result.losses] == [
        ("removed-glyph-variant", 3)
    ]
    assert gc.convert_many([text, "λ"], "greek", "greek") == [text, "λ"]
    # A real character outside the BMP is one code point, as before.
    assert gc.convert("\U00010000λ", "greek", "beta-code") == "\U00010000l"
    # The code points that keep them apart cannot be in the same text.
    with pytest.raises(ValueError, match="U\\+10FC00"):
        gc.convert("\ud800\udc00\U0010fc00", "greek", "greek")
    assert gc.convert("\U0010fc00", "greek", "greek") == "\U0010fc00"
    # With custom characters, whose sentinels the library takes in plane 15.
    ja = {
        "id": "ja",
        "forms": {
            "greek": {"lowercase": "ꙗ"},
            "beta-code": {"lowercase": "~9"},
            "transliteration": {"lowercase": "ꙗ"},
        },
    }
    assert gc.convert(text + "ꙗ", "greek", "greek", characters={"custom": [ja]}) == (
        text + "ꙗ"
    )


def test_surrogates_in_a_row_stay_two_code_points_in_errors():
    # In the options as in a text: the value received, the path, and the name
    # of a preset or a format in the message are what was given.
    pair = "\ud800\udc00"
    for call, path, received in (
        (lambda: gc.convert("α", "greek", "greek", preset=pair), "preset", pair),
        (
            lambda: gc.convert("α", "greek", "greek", source={"preset": f"a{pair}b"}),
            "source.preset",
            f"a{pair}b",
        ),
        (lambda: gc.get_preset_metadata(pair), "preset", pair),  # type: ignore[arg-type]
        (
            lambda: gc.convert("α", "greek", "greek", transliteration={"eta": [pair]}),
            "transliteration.eta",
            [pair],
        ),
        (lambda: gc.convert("α", "greek", "greek", {pair: 1}), pair, None),  # type: ignore[misc]
    ):
        with pytest.raises(gc.OptionError) as caught:
            call()
        assert caught.value.path == path
        assert caught.value.received == received
        if path.endswith("preset"):
            assert f": {received}; expected one of" in str(caught.value)
    with pytest.raises(ValueError, match=f"^Unknown format: {pair}; "):
        gc.convert("α", "greek", pair)  # type: ignore[arg-type]
    # A character outside the BMP, one code point, stays one.
    with pytest.raises(gc.OptionError) as caught:
        gc.convert("α", "greek", "greek", preset="\U00010000")
    assert caught.value.received == "\U00010000"


@pytest.mark.parametrize("prepared", [False, True])
def test_surrogates_in_a_row_stay_two_code_points_in_custom_characters(prepared):
    # Prepared options are sent once, and what they hold comes back from
    # calls that hold no surrogate of their own.
    pair = "\ud800\udc00"

    def options(form: str, **more: object) -> object:
        custom = {
            "id": f"x{form}",
            "forms": {
                "greek": {"lowercase": "ꙗ"},
                "beta-code": {"lowercase": "~9"},
                "transliteration": {"lowercase": form},
            },
        }
        characters = {"custom": [custom], **more}
        given = {"characters": characters}
        return gc.prepare_options(given) if prepared else given  # type: ignore[arg-type]

    def to_latin(text: str, given: object) -> str:
        return gc.convert(text, "greek", "transliteration", given)  # type: ignore[arg-type]

    kept = options(pair)
    assert to_latin("ꙗβ", kept) == f"{pair}b"
    assert gc.convert_many(["ꙗ", "β"], "greek", "transliteration", kept) == [pair, "b"]  # type: ignore[arg-type]
    assert gc.convert(f"{pair}b", "transliteration", "greek", kept) == "ꙗβ"  # type: ignore[arg-type]
    spans = gc.convert_detailed("ꙗβ", "greek", "transliteration", kept).spans  # type: ignore[arg-type]
    assert [(s.output_start, s.output_end) for s in spans] == [(0, 2), (2, 3)]
    with pytest.raises(gc.CharacterScopeError) as caught:
        to_latin("ꙗ", options(pair, exclude=[f"x{pair}"], out_of_scope="reject"))
    assert caught.value.diagnostics[0].character == f"x{pair}"
    # The characters that keep a pair apart cannot be in the same call,
    # whichever holds them.
    with pytest.raises(ValueError, match="U\\+10FC00"):
        to_latin("ꙗ\U0010fc00", kept)
    marker = options("\U0010fc00")
    assert to_latin("ꙗ", marker) == "\U0010fc00"
    with pytest.raises(ValueError, match="U\\+10FC00"):
        to_latin(f"ꙗ{pair}", marker)


def test_a_container_that_holds_itself_is_refused_in_python_terms():
    looped: list[object] = []
    looped.append(looped)
    with pytest.raises(
        TypeError,
        match=r"^Expected characters\.exclude\[0\] .* a list that holds itself\.$",
    ):
        gc.convert("α", "greek", "greek", characters={"exclude": looped})
    # A value given twice is not one within itself: a list, a mapping, or a
    # preset, each of which leaves the path on its own way back.
    shared = ["beta"]
    assert gc.convert("α", "greek", "greek", characters={"exclude": shared, "repertoire": shared}) == "α"
    group = {"long_vowels": "macron"}
    assert gc.convert("η", "greek", "transliteration", transliteration=group, source={"transliteration": group}) == "ē"
    with pytest.raises(gc.OptionError, match=r"^Unknown conversion preset: \[\{"):
        gc.get_preset_metadata([{"x": 1}] * 2)


def test_keys_that_are_not_strings_are_refused_in_python_terms():
    # Rather than the error of JSON (a tuple), or a key that JSON makes of a
    # number, a boolean, or None, which the library then knew as no option.
    for options, path, shown in (
        ({("a", "b"): 1}, "the options", "tuple ('a', 'b')"),
        ({"transliteration": {1: "x"}}, "transliteration", "int 1"),
        ({"characters": {None: 1}}, "characters", "NoneType None"),
        ({"transliteration": {10**5000: "x"}}, "transliteration", "int"),
    ):
        with pytest.raises(TypeError) as caught:
            gc.convert("α", "greek", "transliteration", options)  # type: ignore[arg-type]
        # An int of too many digits has no repr under Python 3.11 and 3.12,
        # and a short one, of its size, under later ones.
        assert str(caught.value).startswith(
            f"Expected the keys of {path} to be strings, received {shown}"
        ), caught.value
    # A preset is a name, which a mapping is not, whatever its keys.
    for call in (
        lambda: gc.convert("α", "greek", "transliteration", preset={("a",): 1}),
        lambda: gc.convert("a", "transliteration", "greek", source={"preset": {("a",): 1}}),
        lambda: gc.get_preset_metadata({("a",): 1}),  # type: ignore[arg-type]
    ):
        with pytest.raises(TypeError, match=r"^Expected (source\.)?preset to be a string, received dict"):
            call()


def test_values_json_does_not_carry_are_refused_in_python_terms():
    for value, name in [
        (float("nan"), "float nan"),
        (float("inf"), "float inf"),
        (10**20, "int 100000"),
        ({"f"}, "set {'f'}"),
        (b"f", "bytes b'f'"),
    ]:
        with pytest.raises(TypeError) as caught:
            gc.convert("φ", "greek", "transliteration", transliteration={"phi": value})
        assert str(caught.value).startswith(
            "Expected transliteration.phi to be a string, a boolean, a list, or a "
            f"mapping, received {name}"
        ), caught.value
    with pytest.raises(TypeError, match=r"to be a mapping, received None\.$"):
        gc.convert("φ", "greek", "transliteration", transliteration=None)
    # A key that is not given: missing, where JavaScript reads it undefined.
    forms = {"greek": {"lowercase": "ϻ"}, "beta-code": {"lowercase": "#9"}}
    for characters, message in (
        (
            {"custom": [{"id": "san", "forms": forms}]},
            (
                "Expected characters.custom[0].forms.transliteration to be a "
                "mapping; the key is missing."
            ),
        ),
        (
            {"custom": [{"forms": {**forms, "transliteration": {"lowercase": "s"}}}]},
            "Expected characters.custom[0].id to be a string; the key is missing.",
        ),
        (
            {"aliases": [{"letter": "alpha", "format": "greek"}]},
            (
                "Expected characters.aliases[0].spellings to be a list or a "
                "tuple; the key is missing."
            ),
        ),
        (
            {"aliases": [{"format": "greek", "spellings": ["a"]}]},
            "Expected characters.aliases[0].letter to be a letter; the key is missing.",
        ),
        (
            {"aliases": [{"letter": "alpha", "spellings": ["a"]}]},
            "Expected characters.aliases[0].format to be a format; the key is missing.",
        ),
    ):
        with pytest.raises((TypeError, gc.OptionError)) as caught:
            gc.convert("α", "greek", "greek", characters=characters)
        assert str(caught.value) == message
        assert "undefined" not in str(caught.value)
    with pytest.raises(gc.OptionError, match=r"format: None\.$"):
        gc.convert(
            "α", "greek", "greek",
            characters={"aliases": [{"letter": "alpha", "format": None, "spellings": ["a"]}]},
        )
    with pytest.raises(TypeError, match=r"to be a list or a tuple, received str\.$"):
        gc.convert("φ", "greek", "greek", characters={"exclude": "digamma"})
    with pytest.raises(gc.OptionError, match=r"phi: True; expected"):
        gc.convert("φ", "greek", "transliteration", transliteration={"phi": True})


def test_sequences_of_options():
    """Any sequence is a list for the library, as the types say, not only a
    list or a tuple; text and bytes, which are sequences of their own, are
    not."""
    from collections import UserList, UserString, deque
    from collections.abc import Sequence

    class Names(Sequence):
        def __getitem__(self, index):
            return ["digamma"][index]

        def __len__(self):
            return 1

    for names in (["digamma"], ("digamma",), UserList(["digamma"]), deque(["digamma"]), Names()):
        assert gc.convert("ϝα", "greek", "transliteration", characters={"exclude": names}) == "ϝa"
    alias = {"letter": "beta", "format": "greek", "spellings": UserList(["ꞵ"])}
    assert gc.convert("ꞵα", "greek", "beta-code", characters={"aliases": [alias]}) == "ba"
    with pytest.raises(TypeError, match=r"received bytes"):
        gc.convert("ϝα", "greek", "greek", characters={"exclude": b"digamma"})
    with pytest.raises(TypeError, match=r"received UserString"):
        gc.convert("ϝα", "greek", "greek", characters={"exclude": UserString("digamma")})


def test_threads():
    words = ["λόγος", "ψυχή", "ἄνθρωπος", "θεός"] * 50
    expected = [gc.convert(word, "greek", "beta-code") for word in words]
    results = [None] * 8

    def work(slot):
        results[slot] = [gc.convert(word, "greek", "beta-code") for word in words]

    threads = [threading.Thread(target=work, args=(slot,)) for slot in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert all(result == expected for result in results)


def test_prepared_options_come_from_prepare_options():
    # The constructor would skip the checks of prepare_options().
    with pytest.raises(TypeError, match="prepare_options"):
        gc.PreparedOptions({"preset": "tlg-core"})  # type: ignore
    import pickle

    prepared = gc.prepare_options(preset="sbl-general")
    restored = pickle.loads(pickle.dumps(prepared))
    assert gc.convert("ὁ", "greek", "transliteration", restored) == "ho"


def test_the_public_names_are_those_of_all():
    assert dir(gc) == sorted(gc.__all__)
    assert "to_js" not in dir(gc)


def test_an_unusable_character_definition_is_an_option_error():
    definition = {
        "id": "ja",
        "forms": {
            "greek": {"lowercase": "ꙗ"},
            "beta-code": {"lowercase": "~9"},
            "transliteration": {"lowercase": "ꙗ"},
        },
    }
    with pytest.raises(gc.OptionError) as caught:
        gc.prepare_options(characters={"custom": [definition, definition]})
    assert isinstance(caught.value, ValueError)
    assert caught.value.path == "characters.custom[1].id"
