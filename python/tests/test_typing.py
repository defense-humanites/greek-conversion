"""The option types: a type checker accepts what the library accepts, and
reports keys and values it does not know. mypy checks them, and Pyright, the
checker of most editors, in its standard mode, when it is installed."""

import json
import re
import shutil
import subprocess
import sys

import pytest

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
from collections.abc import Sequence

from greek_conversion import CharacterAlias, CharacterId, Letter


def alias(letter: Letter, spellings: Sequence[str]) -> CharacterAlias:
    return {"letter": letter, "format": "greek", "spellings": spellings}


heta = CharacterId("heta")
convert("λόγος", "greek", "greek", characters={"repertoire": ("alpha", heta), "exclude": []})
names: list[Letter | CharacterId] = ["digamma", heta]
convert("λόγος", "greek", "greek", characters={"exclude": names})
convert(
    "λόγος",
    "greek",
    "transliteration",
    characters={"aliases": [{"letter": "beta", "format": "transliteration", "spellings": ["β"]}]},
)

from greek_conversion import DEFAULT_CONVERSION_OPTIONS, ResolvedConversionOptions

resolved = resolve_conversion_options(preset="sbl-general")
long_vowels: str = resolved["transliteration"]["long_vowels"]
defaults: ResolvedConversionOptions = DEFAULT_CONVERSION_OPTIONS
convert("λόγος", "greek", "transliteration", defaults)
sigma: str = DEFAULT_CONVERSION_OPTIONS["greek"]["sigma"]

from greek_conversion import ConversionLossCode, Engine, PresetCoverage
from greek_conversion import convert_detailed, engine_name, get_preset_metadata, set_engine

set_engine("quickjs")
set_engine(None)
engine: Engine = engine_name()
coverage: PresetCoverage = get_preset_metadata("tlg-core")["coverage"]
domains: list[str] = get_preset_metadata("tlg-core")["domains"]
code: ConversionLossCode = convert_detailed("ϐ", "greek", "beta-code").losses[0].code
scoped = convert_detailed("ϝ", "greek", "beta-code", preset="perseus", characters={"scope": "preset"})
convert("ϝ", "greek", "beta-code", characters={"exclude": [item.character for item in scoped.diagnostics]})
"""

REFUSED = [
    'convert("λόγος", "greek", "klingon")',
    'convert("λόγος", "greek", "transliteration", preset="nope")',
    'convert("λόγος", "greek", "transliteration", transliteration={"long_vowels": "x"})',
    'convert("λόγος", "greek", "transliteration", transliteration={"longVowels": "omit"})',
    'convert("λόγος", "greek", "greek", characters={"out_of_scope": "ignore"})',
    'convert("λόγος", "greek", "greek", characters={"exclude": "yot"})',
    'convert("λόγος", "greek", "greek", characters={"repertoire": "alpha"})',
    'convert("λόγος", "greek", "greek", characters={"exclude": ["digama"]})',
    'convert("λόγος", "greek", "greek", characters={"exclude": ["heta"]})',
    'convert("λόγος", "greek", "greek", characters={"aliases": [{"letter": "beta", "format": "greek", "spellings": "ϐ"}]})',
    "resolve_conversion_options(characters={})",
    'set_engine("v9")',
    'get_preset_metadata("tlg-core")["coverge"]',
    'resolve_conversion_options()["transliteration"]["longVowels"]',
    "PreparedOptions()",
    'PreparedOptions({"preset": "tlg-core"})',
]

REFUSED_HEADER = (
    "from greek_conversion import PreparedOptions\n"
    "from greek_conversion import convert, get_preset_metadata\n"
    "from greek_conversion import resolve_conversion_options, set_engine\n"
)


def mypy(source, tmp_path, *flags):
    """The status of mypy on `source`, and the lines it reports errors on."""
    api = pytest.importorskip("mypy.api")
    path = tmp_path / "user.py"
    path.write_text(source, encoding="utf-8")
    stdout, _, status = api.run(
        [str(path), "--no-incremental", "--cache-dir", str(tmp_path / "cache"), *flags]
    )
    # The file's name, not its path, which holds a colon on Windows (C:).
    lines = {int(line) for line in re.findall(r"user\.py:(\d+): error:", stdout)}
    return status, lines, stdout


def pyright(source, tmp_path, **settings):
    """The lines that Pyright, in its standard mode, reports errors on."""
    command = shutil.which("pyright")
    if command is None:
        pytest.skip("Pyright is not installed")
    path = tmp_path / "user.py"
    path.write_text(source, encoding="utf-8")
    (tmp_path / "pyrightconfig.json").write_text(
        json.dumps(
            {"typeCheckingMode": "standard", "pythonVersion": "3.11", **settings}
        ),
        encoding="utf-8",
    )
    result = subprocess.run(
        [command, "--outputjson", "--pythonpath", sys.executable, str(path)],
        cwd=tmp_path,
        capture_output=True,
        # Pyright writes UTF-8, which a Windows locale (cp1252) cannot decode:
        # its messages quote the Greek of the source.
        encoding="utf-8",
        check=False,
    )
    report = json.loads(result.stdout)
    errors = [d for d in report["generalDiagnostics"] if d["severity"] == "error"]
    return {d["range"]["start"]["line"] + 1 for d in errors}, errors


def refused_lines():
    """The line of each refused case in the source that holds them all."""
    first = REFUSED_HEADER.count("\n") + 1
    return set(range(first, first + len(REFUSED)))


def test_accepted(tmp_path):
    status, _, stdout = mypy(ACCEPTED, tmp_path)
    assert status == 0, stdout


def test_refused(tmp_path):
    # Each case is refused on its own line: a line with two errors does not
    # hide one with none.
    status, lines, stdout = mypy(REFUSED_HEADER + "\n".join(REFUSED), tmp_path)
    assert status == 1
    assert lines == refused_lines(), stdout


def test_accepted_by_pyright(tmp_path):
    lines, errors = pyright(ACCEPTED, tmp_path)
    assert lines == set(), errors


def test_refused_by_pyright(tmp_path):
    lines, errors = pyright(REFUSED_HEADER + "\n".join(REFUSED), tmp_path)
    assert lines == refused_lines(), errors


# A string alone given for the texts of a batch call: an iterable of strings,
# which the call refuses. Its overload is deprecated, which editors strike
# through, and which the checkers report where deprecations are errors. The
# code after it is unreachable: each call is checked last.
LONE_STRING = """
from greek_conversion import convert_detailed_many, convert_many, reencode_many

convert_many(["λόγος"], "greek", "beta-code")
convert_many(("λόγος",), "greek", "beta-code", preset="tlg-core")
convert_many((text for text in ["λόγος"]), "greek", "beta-code")
reencode_many(["λόγος"], "greek")
convert_detailed_many(["λόγος"], "greek", "beta-code")
"""

LONE_CALLS = [
    'convert_many("λόγος", "greek", "beta-code")',
    'reencode_many("λόγος", "greek")',
    'convert_detailed_many("λόγος", "greek", "beta-code")',
]

# The line of the last call.
LONE_LINE = LONE_STRING.count("\n") + 1


@pytest.mark.parametrize("call", LONE_CALLS)
def test_lone_string_deprecated(tmp_path, call):
    _, lines, stdout = mypy(
        LONE_STRING + call + "\n", tmp_path, "--enable-error-code", "deprecated"
    )
    assert lines == {LONE_LINE}, stdout


@pytest.mark.parametrize("call", LONE_CALLS)
def test_lone_string_deprecated_by_pyright(tmp_path, call):
    lines, errors = pyright(LONE_STRING + call + "\n", tmp_path, reportDeprecated="error")
    assert lines == {LONE_LINE}, errors
