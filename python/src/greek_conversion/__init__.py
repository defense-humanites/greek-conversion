"""Convert Ancient, Byzantine, and Modern Greek between Greek script, Beta
Code, and Latin script, with atomic options composed into standards-based
presets, and information-loss diagnostics.

The Python distribution of the TypeScript library
``@humanities/greek-conversion``, whose bundle it runs in an embedded
JavaScript engine: its results are the library's.

>>> from greek_conversion import convert
>>> convert("ἄνδρα μοι ἔννεπε, μοῦσα", "greek", "beta-code")
'a)/ndra moi e)/nnepe, mou=sa'
>>> convert("Νίκος Καζαντζάκης", "greek", "transliteration", preset="ala-lc-modern-monotonic")
'Nikos Kazantzakēs'

Options are those of the JavaScript library, given as a mapping, as keyword
arguments, or both. Their keys are written in snake_case (``long_vowels``,
``beta_code``) where the library writes them in camelCase (``longVowels``,
``betaCode``), and so are the keys of the options and metadata returned, and
the option names of errors. Their values are unchanged
(``"iso-843-type-2"``).

Positions (``offset``, ``length``, spans) are in code points, as Python
indexes strings, and not in the UTF-16 code units of JavaScript.
"""

from __future__ import annotations

import copy
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Never

from . import _engine
from ._engine import Engine, Handle, JavaScriptError, engine_name, set_engine
from ._errors import CharacterScopeDiagnostic, CharacterScopeError, OptionError
from ._keys import constants, from_js, to_js

try:
    from ._options import (
        BetaCodeOptions,
        CharacterAlias,
        CharacterId,
        CharacterOptions,
        CharacterScopeDiagnosticCode,
        ConversionLossCode,
        ConversionOptions,
        CustomCharacter,
        CustomCharacterForms,
        Diacritic,
        DiacriticsOptions,
        Format,
        GlyphVariant,
        GreekOptions,
        Letter,
        Preset,
        PresetCoverage,
        PresetMetadata,
        PresetReference,
        ResolvedBetaCodeOptions,
        ResolvedConversionOptions,
        ResolvedDiacriticsOptions,
        ResolvedGreekOptions,
        ResolvedTextOptions,
        ResolvedTransliterationOptions,
        SourceOptions,
        StyleOptions,
        TextOptions,
        TransliterationOptions,
    )
    from ._version import __js_version__ as __js_version__
    from ._version import __version__ as __version__
except ImportError as error:  # pragma: no cover
    raise ImportError(
        "greek_conversion is not built: run `node python/scripts/build_bundle.mjs` "
        "at the root of the repository, after `npm ci`, or install the package "
        "from PyPI."
    ) from error

if TYPE_CHECKING:
    from typing import NoReturn, TypeAlias, overload

    from typing_extensions import Unpack, deprecated

    # The options of a call, as a mapping or prepared.
    _Options: TypeAlias = (
        "ConversionOptions | StyleOptions | ResolvedConversionOptions"
        " | PreparedOptions | None"
    )

__all__ = [
    "CONVERSION_OPTION_VALUES",
    "DEFAULT_CONVERSION_OPTIONS",
    "FORMATS",
    "BetaCodeOptions",
    "CharacterAlias",
    "CharacterId",
    "CharacterOptions",
    "CharacterScopeDiagnostic",
    "CharacterScopeDiagnosticCode",
    "CharacterScopeError",
    "ConversionLoss",
    "ConversionLossCode",
    "ConversionOptions",
    "ConversionResult",
    "ConversionSpan",
    "CustomCharacter",
    "CustomCharacterForms",
    "Diacritic",
    "DiacriticsOptions",
    "Engine",
    "Format",
    "GlyphVariant",
    "GreekOptions",
    "JavaScriptError",
    "Letter",
    "OptionError",
    "PreparedOptions",
    "Preset",
    "PresetCoverage",
    "PresetMetadata",
    "PresetReference",
    "ResolvedBetaCodeOptions",
    "ResolvedConversionOptions",
    "ResolvedDiacriticsOptions",
    "ResolvedGreekOptions",
    "ResolvedTextOptions",
    "ResolvedTransliterationOptions",
    "SourceOptions",
    "StyleOptions",
    "TextOptions",
    "TransliterationOptions",
    "convert",
    "convert_detailed",
    "convert_detailed_many",
    "convert_greek_passages",
    "convert_greek_passages_detailed",
    "convert_many",
    "engine_name",
    "get_preset_metadata",
    "get_preset_options",
    "list_preset_metadata",
    "prepare_options",
    "reencode",
    "reencode_many",
    "resolve_conversion_options",
    "set_engine",
]

# --- Options -----------------------------------------------------------------


class PreparedOptions(Handle):
    """Options checked and resolved once, for many conversions: see
    :func:`prepare_options`. They can be pickled, copied, and used in
    another process or after :func:`set_engine`."""

    __slots__ = ()
    _operation = "prepareOptions"

    # Never: a type checker reports a call, which only prepare_options() makes.
    def __init__(self, _: Never, /, *args: Never, **kwargs: Never) -> None:
        raise TypeError(
            "Prepared options are made by prepare_options(), which checks them."
        )

    @classmethod
    def _make(cls, payload: Any) -> PreparedOptions:
        """Prepared options of ``payload``, which prepare_options() checked."""
        created = object.__new__(cls)
        Handle.__init__(created, payload)
        return created

    @classmethod
    def _restore(cls, payload: Any) -> PreparedOptions:
        return cls._make(payload)



def _options(
    options: Mapping[str, Any] | PreparedOptions | None, keywords: Mapping[str, Any]
) -> tuple[dict[str, Any] | None, PreparedOptions | None]:
    """The options of a call, as the library reads them, and the prepared
    options given instead, if any."""
    if isinstance(options, PreparedOptions):
        if keywords:
            raise TypeError("Prepared options cannot be combined with keywords.")
        return None, options
    if options is not None and not isinstance(options, Mapping):
        raise TypeError(
            f"Expected options to be a mapping, received {type(options).__name__}."
        )
    if options is None and not keywords:
        return None, None
    merged: dict[str, Any] = dict(options) if options is not None else {}
    merged.update(keywords)
    return to_js(merged), None


def _call(operation: str, *args: Any, options: Any, keywords: Mapping[str, Any]) -> Any:
    mapping, prepared = _options(options, keywords)
    return _engine.call(operation, *args, mapping, handles=(prepared,))


_FORMATS = ("greek", "beta-code", "transliteration")


def _received(value: object) -> str:
    """The type of a value given where a string was expected, in Python's
    terms, with what to do for bytes."""
    if isinstance(value, (bytes, bytearray)):
        return f"{type(value).__name__}; decode them first, as with .decode('utf-8')"
    return type(value).__name__


def _text(value: object) -> str:
    """A text to convert, checked here so that the error speaks Python, not
    the engine's JavaScript (``null``, ``number``) or JSON."""
    if not isinstance(value, str):
        raise TypeError(f"Expected a string to convert, received {_received(value)}.")
    return value


def _format(value: object) -> str:
    """A format, checked here when it is not a string; the engine checks the
    names, and suggests one for a near miss. A ValueError, as for an unknown
    name, which the docstrings promise."""
    if not isinstance(value, str):
        expected = ", ".join(f'"{name}"' for name in _FORMATS)
        raise ValueError(  # noqa: TRY004
            f"Unknown format: {value!r}; expected one of {expected}."
        )
    return value


# --- Results -----------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class ConversionSpan:
    """Where one source token was read in the input and written in the
    output, in code points."""

    input_start: int
    input_end: int
    output_start: int
    output_end: int


@dataclass(frozen=True, slots=True)
class ConversionLoss:
    """One distinction of a source token that the target does not retain.

    ``offset`` and ``length`` locate the token in the input, in code points.
    ``diacritic`` is set for the codes about a mark, and ``glyph_variant``
    for those about a letter form.
    """

    code: ConversionLossCode
    index: int
    offset: int
    length: int
    message: str
    diacritic: Diacritic | None = None
    glyph_variant: GlyphVariant | None = None


@dataclass(frozen=True, slots=True)
class ConversionResult:
    """The output of a conversion, whether it lost information, what it lost,
    and where each source token went. ``diagnostics`` locates the characters
    kept outside the scope of the character options (``characters``), apart
    from the losses: it is empty without them."""

    output: str
    lossy: bool
    losses: tuple[ConversionLoss, ...]
    spans: tuple[ConversionSpan, ...]
    diagnostics: tuple[CharacterScopeDiagnostic, ...] = ()


def _loss(value: dict[str, Any]) -> ConversionLoss:
    return ConversionLoss(
        code=value["code"],
        index=value["index"],
        offset=value["offset"],
        length=value["length"],
        message=value["message"],
        diacritic=value.get("diacritic"),
        glyph_variant=value.get("glyphVariant"),
    )


def _spans(flat: list[int]) -> tuple[ConversionSpan, ...]:
    # The bridge sends four numbers a span, flat.
    return tuple(map(ConversionSpan, flat[0::4], flat[1::4], flat[2::4], flat[3::4]))


def _result(value: dict[str, Any]) -> ConversionResult:
    return ConversionResult(
        output=value["output"],
        lossy=value["lossy"],
        losses=tuple(_loss(loss) for loss in value["losses"]),
        spans=_spans(value["spans"]),
        diagnostics=tuple(
            CharacterScopeDiagnostic._from(item) for item in value["diagnostics"]
        ),
    )


# --- Conversion --------------------------------------------------------------


def convert(
    text: str,
    source: Format,
    target: Format,
    options: ConversionOptions
    | StyleOptions
    | ResolvedConversionOptions
    | PreparedOptions
    | None = None,
    /,
    **keywords: Unpack[ConversionOptions],
) -> str:
    """Converts text between Greek, Beta Code, and transliteration.

    Unknown characters are kept. The output is canonical; a reverse
    conversion is not necessarily lossless: use :func:`convert_detailed` when
    that matters.

    >>> convert("ἄνδρα μοι ἔννεπε", "greek", "beta-code")
    'a)/ndra moi e)/nnepe'
    >>> convert("a)/ndra", "beta-code", "greek")
    'ἄνδρα'
    >>> convert("Θεσσαλονίκη", "greek", "transliteration",
    ...         preset="iso-843-type-2")
    'Thessaloníki'
    >>> convert("ψυχή", "greek", "transliteration",
    ...         transliteration={"chi": "kh", "upsilon": "u"})
    'psukhḗ'

    Character options (``characters``) change the characters read and
    written: another spelling of a letter, a character of one's own, or the
    scope of a preset or of a list, out of which characters are kept, or the
    text rejected.

    >>> thorn = {"letter": "theta", "format": "transliteration",
    ...          "spellings": ["þ"]}
    >>> convert("þeos", "transliteration", "greek",
    ...         characters={"aliases": [thorn]})
    'θεος'
    >>> convert("ὁ ϝάναξ", "greek", "transliteration", preset="sbl-general",
    ...         characters={"scope": "preset"})
    'ho ϝanax'

    :raises TypeError: if ``text`` is not a string.
    :raises ValueError: if a format is unknown; :class:`OptionError` if a
        preset, an option key, or an option value is.
    :raises CharacterScopeError: if the character options reject a
        character outside their scope (``out_of_scope="reject"``).
    """
    return _call(
        "convert",
        _text(text),
        _format(source),
        _format(target),
        options=options,
        keywords=keywords,
    )


def reencode(
    text: str,
    format: Format,
    options: ConversionOptions
    | StyleOptions
    | ResolvedConversionOptions
    | PreparedOptions
    | None = None,
    /,
    **keywords: Unpack[ConversionOptions],
) -> str:
    """Parses and writes text again in the same format: normalizes it, or
    restyles it after other options.

    >>> reencode("ϲοφίαϲ", "greek", greek={"sigma": "standard"})
    'σοφίας'
    """
    return _call(
        "reencode", _text(text), _format(format), options=options, keywords=keywords
    )


def convert_detailed(
    text: str,
    source: Format,
    target: Format,
    options: ConversionOptions
    | StyleOptions
    | ResolvedConversionOptions
    | PreparedOptions
    | None = None,
    /,
    **keywords: Unpack[ConversionOptions],
) -> ConversionResult:
    """Converts text and reports what the target cannot retain, and where each
    source token was read and written.

    >>> result = convert_detailed("Θεσσαλονίκη", "greek",
    ...                           "transliteration", preset="iso-843-type-2")
    >>> result.output, result.lossy, result.losses[0].offset
    ('Thessaloníki', True, 10)
    """
    return _result(
        _call(
            "convertDetailed",
            _text(text),
            _format(source),
            _format(target),
            options=options,
            keywords=keywords,
        )
    )


def convert_greek_passages(
    text: str,
    target: Format,
    options: ConversionOptions
    | StyleOptions
    | ResolvedConversionOptions
    | PreparedOptions
    | None = None,
    /,
    **keywords: Unpack[ConversionOptions],
) -> str:
    """Converts the Greek passages of a text in another language, and copies
    the rest as it is.

    >>> convert_greek_passages("see λόγος; also ‘ἀπ᾽ αὐτοῦ’", "transliteration")
    'see lógos; also ‘ap’ autoũ’'
    """
    return _call(
        "convertGreekPassages",
        _text(text),
        _format(target),
        options=options,
        keywords=keywords,
    )


def convert_greek_passages_detailed(
    text: str,
    target: Format,
    options: ConversionOptions
    | StyleOptions
    | ResolvedConversionOptions
    | PreparedOptions
    | None = None,
    /,
    **keywords: Unpack[ConversionOptions],
) -> ConversionResult:
    """:func:`convert_greek_passages`, with the losses and spans of
    :func:`convert_detailed`.

    >>> result = convert_greek_passages_detailed("voir ϐίος", "beta-code")
    >>> result.output, [loss.code for loss in result.losses]
    ('voir bi/os', ['removed-glyph-variant'])
    """
    return _result(
        _call(
            "convertGreekPassagesDetailed",
            _text(text),
            _format(target),
            options=options,
            keywords=keywords,
        )
    )


if TYPE_CHECKING:
    # A string alone is an iterable of strings, which the call refuses: a type
    # checker cannot refuse it, so it is marked deprecated, which editors
    # strike through with the message, and the code after it unreachable.

    @overload
    @deprecated("Give the texts as a list of strings: a string alone is refused.")
    def convert_many(
        texts: str,
        source: Format,
        target: Format,
        options: _Options = None,
        /,
        **keywords: Unpack[ConversionOptions],
    ) -> NoReturn: ...

    @overload
    def convert_many(
        texts: Iterable[str],
        source: Format,
        target: Format,
        options: _Options = None,
        /,
        **keywords: Unpack[ConversionOptions],
    ) -> list[str]: ...


def convert_many(
    texts: Iterable[str],
    source: Format,
    target: Format,
    options: ConversionOptions
    | StyleOptions
    | ResolvedConversionOptions
    | PreparedOptions
    | None = None,
    /,
    **keywords: Unpack[ConversionOptions],
) -> list[str]:
    """Converts many strings in one call into the engine, as :func:`convert`
    converts each: the fixed cost of a call is paid once. The fastest way to
    convert the lines of a corpus or the cells of a column.

    >>> convert_many(["λόγος", "ψυχή"], "greek", "beta-code", preset="tlg-core")
    ['LO/GOS', 'YUXH/']

    :raises TypeError: if ``texts`` is a string rather than strings.
    :raises CharacterScopeError: for the first string rejected, whose rank
        in ``texts`` is its ``index``.
    """
    return _call(
        "convertMany",
        _texts(texts),
        _format(source),
        _format(target),
        options=options,
        keywords=keywords,
    )


if TYPE_CHECKING:

    @overload
    @deprecated("Give the texts as a list of strings: a string alone is refused.")
    def reencode_many(
        texts: str,
        format: Format,
        options: _Options = None,
        /,
        **keywords: Unpack[ConversionOptions],
    ) -> NoReturn: ...

    @overload
    def reencode_many(
        texts: Iterable[str],
        format: Format,
        options: _Options = None,
        /,
        **keywords: Unpack[ConversionOptions],
    ) -> list[str]: ...


def reencode_many(
    texts: Iterable[str],
    format: Format,
    options: ConversionOptions
    | StyleOptions
    | ResolvedConversionOptions
    | PreparedOptions
    | None = None,
    /,
    **keywords: Unpack[ConversionOptions],
) -> list[str]:
    """Parses and writes many strings again, in one call into the engine, as
    :func:`reencode` does each.

    >>> reencode_many(["ϲοφίαϲ", "λόγοϲ"], "greek", greek={"sigma": "standard"})
    ['σοφίας', 'λόγος']

    :raises TypeError: if ``texts`` is a string rather than strings.
    """
    return _call(
        "reencodeMany", _texts(texts), _format(format), options=options, keywords=keywords
    )


if TYPE_CHECKING:

    @overload
    @deprecated("Give the texts as a list of strings: a string alone is refused.")
    def convert_detailed_many(
        texts: str,
        source: Format,
        target: Format,
        options: _Options = None,
        /,
        **keywords: Unpack[ConversionOptions],
    ) -> NoReturn: ...

    @overload
    def convert_detailed_many(
        texts: Iterable[str],
        source: Format,
        target: Format,
        options: _Options = None,
        /,
        **keywords: Unpack[ConversionOptions],
    ) -> list[ConversionResult]: ...


def convert_detailed_many(
    texts: Iterable[str],
    source: Format,
    target: Format,
    options: ConversionOptions
    | StyleOptions
    | ResolvedConversionOptions
    | PreparedOptions
    | None = None,
    /,
    **keywords: Unpack[ConversionOptions],
) -> list[ConversionResult]:
    """Converts many strings in one call into the engine, and reports for each
    what :func:`convert_detailed` reports: the losses, and where each token
    went. The positions of each result are in its own string.

    >>> results = convert_detailed_many(["Θεσσαλονίκη", "Αθήνα"],
    ...     "greek", "transliteration", preset="iso-843-type-2")
    >>> [(result.output, result.lossy) for result in results]
    [('Thessaloníki', True), ('Athína', True)]

    :raises TypeError: if ``texts`` is a string rather than strings.
    :raises CharacterScopeError: for the first string rejected, whose rank
        in ``texts`` is its ``index``.
    """
    values = _call(
        "convertDetailedMany",
        _texts(texts),
        _format(source),
        _format(target),
        options=options,
        keywords=keywords,
    )
    return [_result(value) for value in values]


def _texts(texts: Iterable[str]) -> list[str]:
    if isinstance(texts, str):
        raise TypeError("Expected strings to convert, received one string.")
    if isinstance(texts, (bytes, bytearray)):
        raise TypeError(f"Expected strings to convert, received {_received(texts)}.")
    listed = list(texts)
    for index, text in enumerate(listed):
        if not isinstance(text, str):
            raise TypeError(
                f"Expected strings to convert, received {_received(text)} at index {index}."
            )
    return listed


def prepare_options(
    options: ConversionOptions
    | StyleOptions
    | ResolvedConversionOptions
    | PreparedOptions
    | None = None,
    /,
    **keywords: Unpack[ConversionOptions],
) -> PreparedOptions:
    """Checks and resolves options once, for many conversions. The defaults
    and the presets alone are already resolved once; this serves custom
    options in a loop. Prepared options are returned as they are.

    >>> scheme = prepare_options(transliteration={"phi": "f", "chi": "kh"})
    >>> [convert(word, "greek", "transliteration", scheme)
    ...  for word in ["φύσις", "χάος"]]
    ['fýsis', 'kháos']

    Character options are checked once too, and what they look for in a text
    made once.

    >>> sbl = prepare_options(preset="sbl-general",
    ...                       characters={"scope": "preset"})
    >>> convert("ὁ ϝάναξ", "greek", "transliteration", sbl)
    'ho ϝanax'

    :raises OptionError: as :func:`convert` would, at once; or
        :class:`TypeError`, for a definition of ``characters`` of the wrong
        type.
    """
    mapping, prepared = _options(options, keywords)
    if prepared is not None:
        return prepared
    created = PreparedOptions._make(mapping or {})
    _engine.make(created)  # Checked now, rather than at the first conversion.
    return created


# --- Presets and options -----------------------------------------------------


def resolve_conversion_options(
    options: StyleOptions | ResolvedConversionOptions | PreparedOptions | None = None,
    /,
    **keywords: Unpack[StyleOptions],
) -> ResolvedConversionOptions:
    """The complete options that the given ones resolve to, as a fresh
    mapping, which can be given back as options. They take no character
    options (``characters``): :class:`StyleOptions` types them.

    >>> options = resolve_conversion_options(preset="sbl-general")
    >>> options["transliteration"]["long_vowels"]
    'macron'

    :raises OptionError: as :func:`convert` would; for character options
        (``characters``) too, which the result does not hold.
    :raises TypeError: for options prepared with character options.
    """
    mapping, prepared = _options(options, keywords)
    if prepared is not None and "characters" in prepared._payload:
        raise TypeError(_CHARACTERS_REFUSED)
    try:
        value = _engine.call("resolveConversionOptions", mapping, handles=(prepared,))
    except OptionError as error:
        if error.path != "characters":
            raise
        # The library's message names its TypeScript entry points.
        raise OptionError(
            _CHARACTERS_REFUSED,
            path=error.path,
            received=error.received,
            accepted=error.accepted,
        ) from None
    return from_js(value)


_CHARACTERS_REFUSED = (
    "Character options are taken by the conversion functions and "
    "prepare_options(), not by resolve_conversion_options(), whose result "
    "holds none."
)


def get_preset_options(preset: Preset) -> ConversionOptions:
    """The options a preset sets.

    >>> get_preset_options("tlg-core")
    {'beta_code': {'case': 'uppercase'}}
    """
    return from_js(_engine.call("getPresetOptions", preset))


def get_preset_metadata(preset: Preset) -> PresetMetadata:
    """What a preset follows, its references, and its coverage.

    >>> get_preset_metadata("iso-843-type-2")["name"]
    'ISO 843:1997 — Type 2 (transcription)'
    """
    return from_js(_engine.call("getPresetMetadata", preset))


def list_preset_metadata() -> list[PresetMetadata]:
    """The metadata of every preset.

    >>> [metadata["id"] for metadata in list_preset_metadata()][:3]
    ['ala-lc-ancient', 'ala-lc-modern-monotonic', 'ala-lc-modern-polytonic']
    """
    return from_js(_engine.call("listPresetMetadata"))


_CONSTANTS = {
    "FORMATS": "formats",
    "DEFAULT_CONVERSION_OPTIONS": "defaultConversionOptions",
    "CONVERSION_OPTION_VALUES": "conversionOptionValues",
}

if TYPE_CHECKING:
    FORMATS: tuple[Format, ...]
    DEFAULT_CONVERSION_OPTIONS: ResolvedConversionOptions
    CONVERSION_OPTION_VALUES: dict[str, dict[str, list[str]]]


def __getattr__(name: str) -> Any:
    # Read from the engine on first use, so that importing starts nothing.
    if name in _CONSTANTS:
        value = constants()[_CONSTANTS[name]]
        if name == "FORMATS":
            return tuple(value)
        return copy.deepcopy(from_js(value))
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


def __dir__() -> list[str]:
    # The public names: those of __all__, the constants included.
    return sorted(__all__)
