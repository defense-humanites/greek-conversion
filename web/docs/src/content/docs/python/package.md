---
title: "The Python package"
description: "The Python package runs the TypeScript library in an embedded engine: the same results and versions, Python's names and positions, the engines and their speed, processes, threads, and types."
---

`greek-conversion` is first a TypeScript library, published on npm and JSR.
The Python package runs that library, the reference implementation, in a
JavaScript engine embedded in Python. It needs neither Node.js nor any other
installation, and its conversions are the library's: this page says what
follows from that, and what is proper to Python.

## The same library

- **The same results.** Outputs, losses, and positions are those of the
  library of the same version. On every change to either, they are compared
  over more than a hundred thousand conversions, under every preset and
  more than twenty sets of options.
- **The same versions.** The package's version is the library's, in Python's
  spelling (`1.0.0rc15` for `1.0.0-rc.15`), followed by `.postN` for a fix of
  the Python package alone, published between two releases of the library.
  The [stability policy](/python/reference/stability/#the-python-package)
  applies to it as to the library.
- **The same documentation.** These pages are the library's documentation,
  in Python. Only what the package does not expose (the canonical document
  that a conversion reads into, and the bundles of a web page) is left to
  the TypeScript documentation.

## Writing it in Python

The library's names are written as Python writes names: functions, option
keys, and the fields of results in snake_case (`convert_detailed()`,
`long_vowels`, `beta_code`, `glyph_variant`). Option values do not change
(`"grave-circumflex"`, `"iso-843-type-2"`). Options and metadata are
dictionaries, both those you give and those you get back, which can be given
back as options; results are frozen dataclasses:

```python
from greek_conversion import (
    convert,
    convert_detailed,
    resolve_conversion_options,
)

options = resolve_conversion_options(preset="sbl-general")
options["transliteration"]["long_vowels"]  # → macron
convert("ψυχή", "greek", "transliteration", options)  # → psychē

result = convert_detailed("ϐίος", "greek", "beta-code")
result.output  # → bi/os
result.losses[0].glyph_variant  # → beta-symbol
```

A key written in camelCase, as the TypeScript library spells it, is
refused, with its snake_case spelling, so that an option has one spelling;
the option names of every error are written in snake_case too.

Options can be given as a mapping, as keyword arguments, or both. A keyword
replaces the key of the same name in the mapping, as `dict(mapping,
**keywords)` does, a whole group included: the groups are not merged.

```python
from greek_conversion import convert

text = "φιλοσοφία χάος"
convert(text, "greek", "transliteration", {"transliteration": {"phi": "f"}})
# → filosofía cháos
convert(
    text, "greek", "transliteration",
    {"transliteration": {"phi": "f"}}, transliteration={"chi": "kh"},
)
# → philosophía kháos
convert(
    text, "greek", "transliteration",
    transliteration={"phi": "f", "chi": "kh"},
)
# → filosofía kháos
```

**Positions count characters as Python does.** The offsets of losses and
diagnostics and the bounds of spans index the strings you gave and got, so
that `text[loss.offset : loss.offset + loss.length]` is the token. JavaScript
counts a character outside the Basic Multilingual Plane, such as an emoji or
the acrophonic numerals, as two; the package converts its positions:

```python
from greek_conversion import convert_detailed

text = "𐅀 ϐίος"
loss = convert_detailed(text, "greek", "beta-code").losses[0]
text[loss.offset : loss.offset + loss.length]  # → ϐ
```

**Errors are Python's.** An unknown preset, option key, or value raises an
`OptionError`, and characters that character options reject a
`CharacterScopeError`;
both are `ValueError`s, and keep their details (`path`, `received`,
`accepted`, `replacement`; `diagnostics`). An unknown format raises a plain
`ValueError`; an option group that is not a mapping, a key that is not a
string, or a value that JSON does not carry (`bytes`, a `set`) a `TypeError`.
The [API reference](/python/reference/api/) gives every function and class.

## Engines and speed

The package runs the library in two engines:

| Engine  | Installed with                                            | Start     | One word  | A long text     | Many strings at once |
| ------- | --------------------------------------------------------- | --------- | --------- | --------------- | -------------------- |
| QuickJS | the package: `quickjs-ng`, a 2.5 MB wheel                 | **70 ms** | **50 µs** | 10–25× Node     | 40 µs a word         |
| V8      | `pip install "greek-conversion[v8]"`: `mini-racer`, 22 MB | 130 ms    | 400 µs    | **1.4–3× Node** | **4 µs a word**      |

[quickjs-ng](https://github.com/quickjs-ng/quickjs), the maintained fork of
QuickJS, starts quickly and calls quickly: for a word or a sentence at a
time, it is the quicker. V8, the engine of Chrome and Node, converts almost
as fast as Node, but each call waits for it: for long texts, and for lists
of strings given at once to `convert_many()`, `reencode_many()`, or
`convert_detailed_many()`, it is the quicker. When `mini-racer` is
installed, the package uses both: each conversion goes to the engine it
should take the least time in, and V8 starts once it pays for its start.
`set_engine()` or the environment variable `GREEK_CONVERSION_ENGINE` gives
every call to one.
[Performance](/python/guide/performance/) gives the measures, and how to
keep conversions fast.

## Processes and threads

Prepared options keep, on the Python side, what they were made from, and are
made in the engine of each process when first used there. They can be pickled
and copied, and so given to the processes of `multiprocessing` or
`concurrent.futures`, with every start method, `fork` included (see
[Performance](/python/guide/performance/#what-costs-what) for V8 started
outside the main thread). Calls from
several threads are safe, and run one at a time: the engine runs one call at
once, so that threads bring no speed, where processes do.

## Types

The package is typed. Options are `TypedDict`s and their values `Literal`s,
generated from the library's own list of options and values, so that an
editor completes them and a type checker, such as mypy or Pyright, reports a
key or a value that does not exist before the code runs: `Preset`, `Format`,
`ConversionOptions`, `TransliterationOptions`, and the other groups can be
imported to annotate your own code.

The options that `resolve_conversion_options()` returns, and
`DEFAULT_CONVERSION_OPTIONS`, have every group and every key:
`ResolvedConversionOptions` types them, with `ResolvedTransliterationOptions`
and the other resolved groups, so that a key can be read without a check.
They can be given back as options whole. Given as `source`, or one of their
groups given alone, whose keys are required, they are refused by a type
checker where options whose keys are optional are expected: `cast` them to
that type (`SourceOptions`, `GreekOptions`).

The results are typed as the library types them: the codes of losses and
diagnostics, and the marks and letter forms they name, are `Literal`s
(`ConversionLossCode`, `Diacritic`, `GlyphVariant`,
`CharacterScopeDiagnosticCode`), and a preset's metadata a `TypedDict`
(`PresetMetadata`). `set_engine()` takes an `Engine`: a name read from a
configuration, typed `str`, needs a `cast` to `Engine`, and is checked when
the call runs; or it can be given in the `GREEK_CONVERSION_ENGINE`
environment variable instead.
