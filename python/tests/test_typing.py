"""The option types: a type checker accepts what the library accepts, and
reports keys and values it does not know."""

import pytest

api = pytest.importorskip("mypy.api")

ACCEPTED = """
from greek_conversion import CharacterOptions, ConversionOptions, StyleOptions, convert
from greek_conversion import resolve_conversion_options

convert("λόγος", "greek", "transliteration", preset="sbl-general")
convert("λόγος", "greek", "transliteration", transliteration={"long_vowels": "omit"})
options: ConversionOptions = {"diacritics": {"all": "remove"}}
convert("λόγος", "greek", "beta-code", options)
convert("λόγος", "greek", "beta-code", resolve_conversion_options(preset="tlg-core"))
style: StyleOptions = {"preset": "tlg-core"}
convert("λόγος", "greek", "beta-code", style)
characters: CharacterOptions = {"out_of_scope": "reject", "exclude": ["digamma"]}
convert("λόγος", "greek", "beta-code", characters=characters)
convert("λόγος", "greek", "beta-code", preset="tlg-core", characters={"scope": "preset"})
"""

REFUSED = [
    'convert("λόγος", "greek", "klingon")',
    'convert("λόγος", "greek", "transliteration", preset="nope")',
    'convert("λόγος", "greek", "transliteration", transliteration={"long_vowels": "x"})',
    'convert("λόγος", "greek", "transliteration", transliteration={"longVowels": "omit"})',
    'convert("λόγος", "greek", "greek", characters={"out_of_scope": "ignore"})',
    "resolve_conversion_options(characters={})",
]


def check(source, tmp_path):
    path = tmp_path / "user.py"
    path.write_text(source, encoding="utf-8")
    stdout, _, status = api.run(
        [str(path), "--no-incremental", "--cache-dir", str(tmp_path / "cache")]
    )
    return status, stdout


def test_accepted(tmp_path):
    status, stdout = check(ACCEPTED, tmp_path)
    assert status == 0, stdout


def test_refused(tmp_path):
    source = "from greek_conversion import convert, resolve_conversion_options\n" + "\n".join(REFUSED)
    status, stdout = check(source, tmp_path)
    assert status == 1
    assert stdout.count("error:") == len(REFUSED), stdout
