"""The spelling of option keys: snake_case in Python, camelCase in the
library.

The library's keys are converted mechanically, both ways: ``long_vowels`` ↔
``longVowels``, ``beta_code`` ↔ ``betaCode``. The bridge lists them: the keys
of options, of their character options, and of preset metadata
(``python/js/entry.ts``). Anything else is left as it is: values
(``"grave-circumflex"``, ``"myPreset"``), the formats that key a custom
character's forms (``"beta-code"``), and unknown keys, which the library then
refuses as they were written. A test checks that every key converts both
ways (``tests/test_keys.py``).

A key of the library written in camelCase is refused, so that one option has
one spelling.
"""

from __future__ import annotations

import functools
import math
import re
import reprlib
from collections import UserString
from collections.abc import Mapping, Sequence
from typing import Any

from . import _engine
from ._errors import OptionError

# An identifier in a message or a path, which may be a key of the library.
_IDENTIFIER = re.compile(r"\b[a-z][a-z0-9]*(?:[A-Z][a-z0-9]*)+\b")
# A JSON string in a message: a value received or accepted, left as it is.
# A quote that no other ends (in a key, which the message shows as given)
# is taken to the end of its escapes in one step: no JSON string starts
# within it, and searching again from each of its quotes would take a time
# that grows as the square of its length.
_QUOTED = re.compile(r'"(?:[^"\\]|\\.)*(")?')
# The message of an unknown preset or format, which shows the name given
# without quotes: that name is left as it was written, a word of JSON
# (`"null"`) or a key of the library (`"betaCode"`) as any other. The name
# is found by what it is, not by searching for what follows it, which a
# name may hold (`"; did you mean "`, a newline): the string received for a
# preset; for a format, which Python gives as a string, what comes before
# the exact end of the message, which names the formats. A preset that is not a string is shown
# as JSON, followed by "which is not a string", and read as the other values.
_NAMED = re.compile(r"Unknown (?:conversion preset(?: for [\w.]*preset)?|format): ")


def _format_name(message: str) -> int | None:
    """The end of the name in the message of an unknown format, if it ends
    as the library ends it."""
    formats = constants()["formats"]
    endings = [
        "; expected one of " + ", ".join(f'"{name}"' for name in formats) + ".",
        *(f'; did you mean "{name}"?' for name in formats),
    ]
    for ending in endings:
        if message.endswith(ending):
            return len(message) - len(ending)
    return None


# The JavaScript words of a message outside its JSON strings, and their
# Python counterparts: the types that it expects or received, and the JSON
# values that it quotes.
_PYTHON_WORDS = (
    (re.compile(r"\bto be an object\b"), "to be a mapping"),
    (re.compile(r"\bto be an array\b"), "to be a list or a tuple"),
    (
        re.compile(r"\breceived (string|boolean|number|array|object)\b"),
        lambda match: "received "
        + {
            "string": "str",
            "boolean": "bool",
            "number": "a number",
            "array": "list",
            "object": "dict",
        }[match.group(1)],
    ),
    # A JSON value that the message gives: the value received, or the one an
    # option is set to. Elsewhere the word may be a key, which stays as is.
    (
        re.compile(
            r"(?<=received )(null|true|false)\b"
            r"|(?<=: )(null|true|false)(?=;|, which is not a string|\.(?: |$))"
            r"|(?<=\bto )(true|false)\b"
        ),
        lambda match: {"null": "None", "true": "True", "false": "False"}[
            match.group()
        ],
    ),
    # A key of a character option that is not given: JSON has no undefined,
    # and a value that Python gives is never one.
    (re.compile(r", received undefined\b"), "; the key is missing"),
    (
        re.compile(r"\bUnknown (\w+) in (\S+): undefined\b"),
        r"Expected \2 to be a \1; the key is missing",
    ),
)
# The largest integer that a JavaScript number holds exactly.
_SAFE_INTEGER = 2**53 - 1


def snake(key: str) -> str:
    """``longVowels`` → ``long_vowels``."""
    return re.sub(r"[A-Z]", lambda match: "_" + match.group().lower(), key)


@functools.cache
def constants() -> dict[str, Any]:
    """The library's constants and keys, as the bridge gives them."""
    return _engine.call("constants")


@functools.cache
def _tables() -> tuple[dict[str, str], frozenset[str]]:
    """The camelCase spelling of each snake_case key, and the camelCase keys
    that have another spelling in Python."""
    camel_keys = frozenset(key for key in constants()["keys"] if snake(key) != key)
    return {snake(key): key for key in camel_keys}, camel_keys


def _accepted(path: str) -> tuple[str, ...]:
    """The keys, in snake_case, of the options at ``path``, as the library
    lists them for an unknown key there: the top level, ``source``, an
    option group, or a place in the character options."""
    values = constants()["conversionOptionValues"]
    groups = tuple(snake(group) for group in values)
    if path == "":
        return ("preset", *groups, "source", "characters")
    if path == "source":
        return ("preset", *groups)
    to_camel, _ = _tables()
    group = re.fullmatch(r"(?:source\.)?(\w+)", path)
    if group is not None and to_camel.get(group[1], group[1]) in values:
        return tuple(snake(key) for key in values[to_camel.get(group[1], group[1])])
    for pattern, keys in _CHARACTER_KEYS:
        if re.fullmatch(pattern, path):
            return keys
    return ()


# The keys of the places of the character options, as the library lists them.
_CHARACTER_KEYS: tuple[tuple[str, tuple[str, ...]], ...] = (
    (r"characters",
     ("scope", "out_of_scope", "repertoire", "exclude", "aliases", "custom")),
    (r"characters\.aliases\[\d+\]",
     ("letter", "format", "spellings", "uppercase", "override")),
    (r"characters\.custom\[\d+\]", ("id", "forms", "override")),
    (r"characters\.custom\[\d+\]\.forms",
     ("greek", "beta-code", "transliteration")),
    (r"characters\.custom\[\d+\]\.forms\.(?:greek|beta-code|transliteration)",
     ("lowercase", "uppercase")),
)


# A preset, or a value within one: not options, whose keys are neither
# converted nor checked as options, for the library to refuse it as it was
# given; a key that JSON would not carry as it is is refused here.
_PRESET = re.compile(r"(?:source\.)?preset(?=[.\[]|$)")


def _expected(path: str) -> str:
    """What a value at ``path`` is expected to be, as its message says."""
    if _PRESET.fullmatch(path):
        return "a string"
    return "a string, a boolean, a list, or a mapping"


def to_js(value: Any, path: str = "", within: set[int] | None = None) -> Any:
    """Options as the library reads them: its keys in camelCase.

    ``within`` holds the ids of the containers converted on the path to
    ``value``: each is added on the way down and removed on the way back,
    so that a container given twice is not one within itself, and the cost
    does not grow with the depth. An error leaves ids in it, but ends the
    conversion that made it.

    :raises OptionError: for a key of the library written in camelCase.
    """
    if isinstance(value, str):
        # Most values: a string, which JSON carries as it is.
        return value
    if within is None:
        within = set()
    if isinstance(value, _engine.Handle):
        # Prepared options stand for all the options of a call, and cannot
        # be sent within others.
        raise TypeError(
            f"Received prepared options as {path}: they stand for all the "
            "options of a call; give them alone, or the options they were "
            "prepared from."
        )
    if isinstance(value, (Mapping, Sequence)) and not isinstance(
        value, (str, UserString, bytes, bytearray, memoryview)
    ):
        # A container within itself, which JSON could not write either.
        if id(value) in within:
            raise TypeError(
                f"Expected {path or 'the options'} to be {_expected(path)}, "
                f"received a {type(value).__name__} that holds itself."
            )
        within.add(id(value))
    if isinstance(value, Mapping):
        # Keys are names, as JSON writes them: another key, which JSON would
        # refuse (a tuple) or turn into one (a number), is not an option.
        for key in value:
            if isinstance(key, str):
                continue
            preset = _PRESET.match(path)
            if preset is not None:
                # A preset is a name: a mapping is not one, whatever its keys.
                raise TypeError(
                    f"Expected {preset.group()} to be a string, received "
                    f"{_described(value)}."
                )
            raise TypeError(
                f"Expected the keys of {path or 'the options'} to be strings, "
                f"received {_described(key)}."
            )
    if isinstance(value, Mapping) and _PRESET.match(path):
        given = {
            key: to_js(item, f"{path}.{key}", within) for key, item in value.items()
        }
        within.discard(id(value))
        return given
    if isinstance(value, Mapping):
        to_camel, camel_keys = _tables()
        converted = {}
        for key, item in value.items():
            where = f"{path}.{key}" if path else str(key)
            if key in ("beta_code", "betaCode") and path.endswith(".forms"):
                # The forms of a custom character are keyed by format.
                raise OptionError(
                    f'Unknown option: {where}; the forms of a custom character '
                    f'are keyed by format: "beta-code"',
                    path=where,
                    received=None,
                    accepted=tuple(constants()["formats"]),
                    replacement=f"{path}.beta-code",
                )
            # At the top level, a character option is misplaced before it is
            # misspelled: the library gives its path in `characters`.
            # The groups of rc.5 are the library's to name with their
            # successors (`orthography.longVowels` is now
            # `transliteration.long_vowels`).
            if isinstance(key, str) and key in camel_keys and not (
                path == "" and key == "outOfScope"
            ) and path.split(".")[0] not in ("orthography", "unicode"):
                written = f"{path}.{snake(key)}" if path else snake(key)
                raise OptionError(
                    f"Unknown option: {where}; options are written in "
                    f"snake_case: {written}",
                    path=where,
                    received=None,
                    accepted=_accepted(path),
                    replacement=written,
                )
            name = to_camel.get(key, key) if isinstance(key, str) else key
            converted[name] = to_js(item, where, within)
        within.discard(id(value))
        return converted
    # Any sequence, as the types of the options say (a list, a tuple, a
    # `UserList`), but text and bytes, which are sequences of their own
    # (a `UserString`'s items are `UserString`s: a list of it never ends).
    if isinstance(value, Sequence) and not isinstance(
        value, (str, UserString, bytes, bytearray, memoryview)
    ):
        items = [
            to_js(item, f"{path}[{index}]", within) for index, item in enumerate(value)
        ]
        within.discard(id(value))
        return items
    # JSON carries the others faithfully, for the library to check them: a
    # number that it would turn into another, or a value it cannot write,
    # is refused here, in Python's terms.
    if (
        value is None
        or isinstance(value, (str, bool))
        or isinstance(value, int)
        and abs(value) <= _SAFE_INTEGER
        or isinstance(value, float)
        and math.isfinite(value)
    ):
        return value
    raise TypeError(
        f"Expected {path or 'the options'} to be {_expected(path)}, received "
        f"{_described(value)}."
    )


def _described(value: object) -> str:
    """A value received, as a message shows it: its type, and a short repr
    of it, unless no repr can be made (an int of too many digits)."""
    try:
        return f"{type(value).__name__} {reprlib.repr(value)}"
    except Exception:  # noqa: BLE001 - a repr that fails.
        return type(value).__name__


def from_js(value: Any) -> Any:
    """Options or metadata as the package gives them: the library's keys in
    snake_case."""
    if isinstance(value, dict):
        _, camel_keys = _tables()
        return {
            (snake(key) if key in camel_keys else key): from_js(item)
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [from_js(item) for item in value]
    return value


def _rewrite(part: str, words: bool) -> str:
    _, camel_keys = _tables()
    part = _IDENTIFIER.sub(
        lambda m: snake(m.group()) if m.group() in camel_keys else m.group(), part
    )
    if words:
        for pattern, replacement in _PYTHON_WORDS:
            part = pattern.sub(replacement, part)
    return part


def text(message: str, words: bool = True, name: str | None = None) -> str:
    """The library's keys in a message or a path, in snake_case, and its
    JavaScript words in Python's (``None``, ``a mapping``), unless ``words`` is
    false, as for a path, outside the JSON strings that quote values and the
    name of an unknown preset (``name``, the string received) or format, as
    it was written."""
    named = _NAMED.match(message)
    if named is not None:
        start = named.end()
        if name is not None and message.startswith(name, start):
            end: int | None = start + len(name)
        elif name is None and message.startswith("Unknown format: "):
            end = _format_name(message)
        else:
            end = None
        if end is not None and end >= start:
            return (
                _outside_quotes(message[:start], words)
                + message[start:end]
                + _outside_quotes(message[end:], words)
            )
    return _outside_quotes(message, words)


def _outside_quotes(part: str, words: bool) -> str:
    parts = []
    last = 0
    for quoted in _QUOTED.finditer(part):
        if quoted.group(1) is None:
            continue
        parts.append(_rewrite(part[last : quoted.start()], words))
        parts.append(quoted.group())
        last = quoted.end()
    parts.append(_rewrite(part[last:], words))
    return "".join(parts)
