"""The library's errors, as Python exceptions.

JavaScript's ``RangeError`` becomes ``ValueError``, and ``TypeError`` stays
``TypeError``. ``OptionError`` and ``CharacterScopeError`` keep their names
and details, as subclasses of ``ValueError``.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from ._engine import JavaScriptError

try:
    # At run time too, for the tools that read the annotations
    # (typing.get_type_hints, pydantic, cattrs).
    from ._options import CharacterId, CharacterScopeDiagnosticCode, Letter
except ImportError:  # pragma: no cover - not built: __init__ says so
    pass


@dataclass(frozen=True, slots=True)
class CharacterScopeDiagnostic:
    """One recognized character outside the scope of the character options:
    excluded, out of their repertoire, or lacking a mapping in the preset
    whose scope they hold the text to. ``offset`` and ``length`` are in code
    points of the input, as Python indexes strings. ``character`` names it as
    ``repertoire`` and ``exclude`` do: a letter, or a custom character."""

    code: CharacterScopeDiagnosticCode
    index: int
    offset: int
    length: int
    character: Letter | CharacterId
    message: str

    @classmethod
    def _from(cls, value: dict[str, Any]) -> CharacterScopeDiagnostic:
        return cls(
            code=value["code"],
            index=value["index"],
            offset=value["offset"],
            length=value["length"],
            character=value["character"],
            message=value["message"],
        )


class OptionError(ValueError):
    """An option that cannot be resolved: an unknown key or preset, a value
    outside the accepted ones, two values that cannot be combined, or a
    definition of ``characters`` that cannot be used (a duplicate identifier,
    an empty or ambiguous spelling).

    ``path`` names the option (``"transliteration.long_vowels"``,
    ``"preset"``, ``"characters.custom[1].id"``),
    ``received`` is the value given (``None`` for an unknown key),
    ``accepted`` the accepted values or keys (empty for a definition that
    cannot be used), and ``replacement``, if there is one, the spelling to
    write instead: the current name of a key or value that a release
    candidate knew, the path in ``characters`` of a character option given
    outside it, or the snake_case path of a key written in camelCase.
    """

    def __init__(
        self,
        message: str,
        path: str,
        received: Any,
        accepted: tuple[str, ...],
        replacement: str | None = None,
    ) -> None:
        super().__init__(message)
        self.path = path
        self.received = received
        self.accepted = accepted
        self.replacement = replacement


class CharacterScopeError(ValueError):
    """Raised when character options with ``out_of_scope="reject"`` meet
    recognized characters outside their scope. ``diagnostics`` locates
    them in the string rejected; ``index`` is that string's rank in the list
    that a ``_many`` method was given, and ``None`` for a single string."""

    def __init__(
        self,
        message: str,
        diagnostics: tuple[CharacterScopeDiagnostic, ...],
        index: int | None = None,
    ) -> None:
        super().__init__(message)
        self.diagnostics = diagnostics
        self.index = index


def from_javascript(error: dict[str, Any]) -> Exception:
    """The Python counterpart of a JavaScript error, with its option keys
    in snake_case."""
    from ._keys import text

    name = error.get("name")
    received = error.get("received")
    # The name of an unknown preset, which its message shows as it is.
    given = (
        received
        if name == "OptionError"
        and isinstance(received, str)
        and str(error.get("path", "")).endswith("preset")
        else None
    )
    message = text(error.get("message", ""), name=given)
    if name == "OptionError":
        replacement = error.get("replacement")
        return OptionError(
            message,
            path=text(error.get("path", ""), words=False),
            received=received,
            # Keys or values: the values have no camelCase to convert.
            accepted=tuple(
                text(item, words=False) for item in error.get("accepted") or ()
            ),
            replacement=None if replacement is None else text(replacement, words=False),
        )
    if name == "CharacterScopeError":
        return CharacterScopeError(
            message,
            tuple(
                CharacterScopeDiagnostic._from(value)
                for value in error.get("diagnostics") or ()
            ),
            error.get("index"),
        )
    kind = error.get("kind")
    if kind == "TypeError":
        return TypeError(message)
    if kind == "RangeError":
        return ValueError(message)
    return JavaScriptError(f"{name}: {message}")
