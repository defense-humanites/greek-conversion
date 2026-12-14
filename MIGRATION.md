# Migrating to 1.0

The `1.0.0` release is a rewrite. It does not provide compatibility aliases for
the `0.14.x` API. Coming from `0.14.x`, read [Installation](#installation) and
[From 0.14.x](#from-014x); the later sections only concern code written against
a 1.0 prerelease.

## Installation

Version `1.0.0` is published on JSR and npm, and the Python package on PyPI:

```sh
npm install @humanities/greek-conversion
npx jsr add @humanities/greek-conversion
pip install greek-conversion
```

The package is ESM-only. CommonJS code loads it with `require()`, as Node.js
loads ES modules; TypeScript resolves its types there from version 5.8, under
`module: "nodenext"`.

## From 0.14.x

The npm package is now `@humanities/greek-conversion`. The `greek-conversion`
package stays on `0.14.5`, its last release, and is deprecated; its source is on
the
[`legacy`](https://github.com/defense-humanites/greek-conversion/tree/legacy)
branch. Unlike `0.14.x`, the 1.0 package has no CommonJS build: CommonJS code
loads its ES modules with `require()` (see [Installation](#installation)). It
requires Node.js 22.13 or later.

### Formats and conversion functions

Replace the `KeyType` runtime enum with literal format names:

```ts
// 0.14.x
toTransliteration(input, KeyType.GREEK);

// 1.0
convert(input, "greek", "transliteration");
```

| 0.14.x                    | 1.0                                     |
| ------------------------- | --------------------------------------- |
| `KeyType.GREEK`           | `"greek"`                               |
| `KeyType.BETA_CODE`       | `"beta-code"`                           |
| `KeyType.TLG_BETA_CODE`   | `"beta-code"` with `preset: "tlg-core"` |
| `KeyType.TRANSLITERATION` | `"transliteration"`                     |
| `toGreek()`               | `convert(..., ..., "greek")`            |
| `toBetaCode()`            | `convert(..., ..., "beta-code")`        |
| `toTransliteration()`     | `convert(..., ..., "transliteration")`  |

### Helper functions

The three helpers of `0.14.x` worked on the string as written, and 1.0 has no
direct counterpart. To remove diacritics while converting, set
`diacritics: { all: "remove" }`
([Remove all or some diacritics](https://greek-conversion.humanites.fr/guide/recipes/diacritics-and-unicode/#remove-all-or-some-diacritics)).
These forms give the same results as the helpers:

```ts
// removeDiacritics(input, KeyType.GREEK) or (input, KeyType.TRANSLITERATION)
input.normalize("NFD").replace(/[\u{300}-\u{36f}]/gu, "").normalize("NFC");

// removeDiacritics(input, KeyType.BETA_CODE)
input.replace(/[()\\/+=|?]|%26|%27/g, "");
```

`removeGreekVariants()` and `applyGreekVariants()` correspond to `reencode()`
with options on the shape of the letters:

```ts
// removeGreekVariants(input, { preserveAccents: true, preserveLunateSigma })
reencode(input, "greek", {
  greek: {
    medialBeta: "standard",
    sigma: preserveLunateSigma ? "preserve" : "standard",
    finalSigma: "medial",
    capitalMarks: "preserve",
  },
});

// removeGreekVariants(input) also turned grave accents into acute ones,
// which no option does: the same call, then
output.normalize("NFD").replaceAll("\u{300}", "\u{301}").normalize("NFC");

// applyGreekVariants(input, { useBetaVariant, useLunateSigma })
reencode(input, "greek", {
  greek: {
    medialBeta: useBetaVariant ? "symbol" : "standard",
    sigma: useLunateSigma ? "lunate" : "preserve",
    finalSigma: "contextual",
    capitalMarks: "preserve",
  },
});
```

`reencode()` reads the text, where the helpers replaced characters, so its
output differs from theirs in a few cases:

- The letters of a numeral marked with a keraia (`στʹ`, `αβʹ`) keep their
  shape.
- A koronis written as an elision apostrophe is written as one (`παρ᾽` →
  `παρ’`), and a sigma before the apostrophe stays medial (`ἀγγέλλουσ’`, which
  `applyGreekVariants()` made `ἀγγέλλους’`).
- A breathing or an accent written as a spacing character before a capital is
  set on it (`῾Ρωμαῖοι` → `Ῥωμαῖοι`, `΄Ελληνας` → `Έλληνας`).
- `applyGreekVariants()` also replaced `πσ` with `ψ`, which 1.0 does not do.

### Presets and custom options

Preset identifiers are string literals. A preset and custom overrides now share
one options object instead of an array:

```ts
// 0.14.x
toTransliteration(input, KeyType.GREEK, [
  Preset.ALA_LC,
  { removeDiacritics: false },
]);

// 1.0
convert(input, "greek", "transliteration", {
  preset: "ala-lc-ancient",
  diacritics: { all: "preserve" },
});
```

Custom fields override corresponding preset fields while unrelated preset fields
remain active: here `diacritics.all` keeps every class the preset removes, while
its other options (upsilon, decimal numerals) still apply. See
[docs/presets.md](docs/presets.md) for the exact configuration table.

### Reusable parsed documents

`GreekString` has no stateful replacement. Use the functional API for ordinary
conversions. When several representations must share one analysis, parse once
through the advanced entry point and encode the resulting document:

```ts
import { encode, parse } from "@humanities/greek-conversion/document";

const document = parse(input, "greek", options);
const betaCode = encode(document, "beta-code", options);
const transliteration = encode(document, "transliteration", options);
```

### Canonical-document API

Advanced parsing, validation, transformation, and encoding are isolated in the
supported `./document` entry point:

```ts
import {
  encode,
  parse,
  validateDocument,
} from "@humanities/greek-conversion/document";
```

Its ownership, validation, and option boundaries are documented in
[docs/document-api.md](docs/document-api.md).

### Behavioral differences

- Unknown characters are preserved instead of being removed by sanitization.
- Beta Code letter case no longer represents Greek letter case: only a preceding
  `*` marks an uppercase letter, in input and output. `A)/i+da` gave `Ἄϊδα` with
  `KeyType.BETA_CODE`; it now gives `ἄϊδα`, and `*)/ai+da` gives `Ἄϊδα`.
  `KeyType.TLG_BETA_CODE` input already used this convention.
- Without a preset, transliteration writes the letters of the SBL Handbook of
  Style, with the marks that the Handbook leaves out. It differs from the
  `0.14.x` default in two frequent cases: upsilon is `y` outside a diphthong
  (`ψυχή` → `psychḗ`, was `psuchḗ`), and gamma before a velar is `n`
  (`ἄγγελος` → `ángelos`, was `ággelos`).
  `transliteration: { upsilon: "u", nasalGamma: "literal" }` restores both.
- Output is canonical and idempotent for fixed formats and options.
- `convertDetailed()` reports losses from the actual input.
- Monotonic conversion is explicit and mechanical.
- Missing rough breathings and transformations requiring lexical or
  morphological knowledge are not inferred.
- TLG and BnF presets cover only the rules and characters implemented by the
  current engine.

## From a 1.0 prerelease

### Updating from `1.0.0-rc.21`

Nothing changes: `1.0.0` is `1.0.0-rc.21` under its stable version.

### Updating from `1.0.0-rc.20`

`sbl-general` writes `ωυ` as `ōy`, where it wrote `ōu`: the SBL Handbook
lists five diphthongs whose upsilon is `u` (*au*, *eu*, *ēu*, *ou*, *ui*),
and `ωυ` is not one. `Μωυσῆς` gives `Mōysēs` (was `Mōusēs`), and `ἑωυτοῦ`
gives `heōytou` (was `heōutou`). The preset takes a new value of
`transliteration.upsilon`, `"y-with-diphthong-u-except-omega"`; the
defaults and the ALA-LC presets keep `"y-with-diphthong-u"`, which writes
the `u` of `ωυ` too, as the ALA-LC table does. The preset reads as it
writes: in a transliteration read with it, converted back to Greek or
given as `source`, `ōy` is the diphthong `ωυ`, where the `y` was read as an
upsilon apart (`hōytos` is read `ωὑτος`, was `ὡυτος`). To keep the former
spelling:

```ts
convert("Μωυσῆς", "greek", "transliteration", {
  preset: "sbl-general",
  transliteration: { upsilon: "y-with-diphthong-u" },
});
// → Mōusēs
```

A preset is named by a string. A value that gives a preset's name when it
is made a string converted under that preset: an array of one name
(`{ preset: ["iso-843-type-2"] }`, in Python `preset=["iso-843-type-2"]`),
a `String` object, an object with a `toString()`. It now throws the
`OptionError` of an unknown preset: give the name itself.

No other conversion changes. The metadata of seven presets do: the
limitations of the three ALA-LC presets, of `iso-843-type-1` and
`iso-843-type-2`, of `perseus`, and of `sbl-general`
(`getPresetMetadata()`, in Python `get_preset_metadata()`) say more of what
the presets leave out, or say it otherwise. Code that shows them needs no
change; a test that holds their text word for word is to be updated.

In Python, a type checker now checks the names of
`characters.repertoire` and `characters.exclude`, which are letters
(`Letter`) or custom characters (`CharacterId`). It reports an
identifier of a custom character written as a plain string (write
`CharacterId("san")`), and a list built apart whose type is `list[str]`,
as a list of letters left without an annotation is
(`names = ["digamma"]`): annotate it (`names: list[Letter] = [...]`), or
`cast` it (`cast(list[Letter | CharacterId], names)`). It also reports a
string given for a list, there or for the spellings of an alias. The
character of a diagnostic (`CharacterScopeDiagnostic.character`) has the
type of these names: a diagnostic built by hand, in a test for example,
names it as `exclude` does (`CharacterId("san")`).

In Python, `convert_many()`, `reencode_many()`, and `convert_detailed_many()`
check their formats and options when the list is empty too: a call with an
unknown format, option, or preset, which returned an empty list, now raises
the error that it raises for a list that holds a string. An option that
takes a list takes any sequence, text and bytes excepted: a `deque` or a
`UserList`, which raised a `TypeError`, is read as a list.

In Python, under QuickJS, the engine of a default installation, the
conversion of a text of some 260 characters or more runs in a thread of
the engine's own, so that Ctrl+C interrupts it at once, where it waited
for the conversion to end. Nothing is to be changed, but in one case: a
process forked from a thread that `threading` did not start (a thread of C
code, or of `_thread.start_new_thread()`), before the package is imported,
ends by `os._exit()` after such a conversion, and no longer by the end of
its thread.
Where the system refuses a thread, or gevent or eventlet has patched
`threading`, such a conversion runs in place, as before. A finalizer
(`__del__`) that converts may hang while that thread runs, a known limit of
this release: leave such a conversion to a thread of the program's own.

Some values that are not what they should be raise another error, as the
guarantees say; code that caught the former one catches the new one:

- A value of an option that JSON does not write (a `bigint`, an object that
  holds itself) throws an `OptionError`, where it threw the engine's
  `TypeError`; a format without a prototype (`Object.create(null)`) throws
  a `RangeError`. A symbol given for a preset throws the `OptionError` of an
  unknown preset, where it threw the engine's `TypeError`.
  `validateDocument()` reports a letter or a glyph variant that is not a
  string, which it took for the name that it gives, or, without a
  prototype, threw a `TypeError` for.
- In Python, a key of the options that is not a string (`1`, `None`, a
  tuple) raises a `TypeError`, where `1` and `None` raised an
  `OptionError`; `set_engine()` refuses a value that is not a string, a
  `UserString` included, with a `ValueError`; options that hold themselves
  raise a `TypeError`, where they raised `RecursionError`; and
  `get_preset_metadata()` and `get_preset_options()` refuse a value that
  JSON does not carry with a `TypeError` in Python's terms.

### Updating from `1.0.0-rc.19`

`ala-lc-modern` is split in two, by the orthography of the text:
`preset: "ala-lc-modern"` throws an `OptionError` that names both presets,
and the prepared preset `alaLcModern` is gone. `ala-lc-modern-monotonic`
(`alaLcModernMonotonic`) writes what `ala-lc-modern` wrote in rc.19, and
reads what it wrote. `ala-lc-modern-polytonic` (`alaLcModernPolytonic`)
writes the `h` of a rho that follows another, and of a capital rho that
starts a word, where the text does not write the breathing (`ΡΟΔΟΣ` →
`RHODOS`, `Πύρρος` → `Pyrrhos`), as the table does for polytonic text.

Under `transliteration.rho: "contextual"`, the default, which `sbl-general`
and `ala-lc-ancient` keep, transliteration writes the `h` of a capital rho
that starts a word, which capitals leave unmarked (`ΡΩΜΗ` → `RHŌMĒ`, where
it wrote `RŌMĒ`), and that of the second rho of a pair that a word cut
at the end of a line separates (`Πύρ-` and `ρος` give `Pýr-` and `rhos`),
which `convertDetailed()` reports as an inferred rough breathing.
Other lowercase text gives what it gave, unless `text.letterCase`
writes it in capitals. No option writes the
former spelling of an unmarked initial capital rho with the `rrh` of a
double rho; `rho: "marked"` writes neither `h` without a written breathing.

Beta Code writes yot `#401`, its TLG code, where it wrote `j` by default:
`betaCode.yot` is removed, and with it the type `BetaCodeYot`. Remove the
option; no option writes `j` any more.

The reader now reads `j` as a final sigma, as the Perseids mapping does, and
`*j` as a capital sigma: a Beta Code text that an earlier release wrote
with yot `j`, under its default options, reads as sigma, and no loss is
reported. Before reading such a text with this release, replace `j` and `J`
with `#401` (`*j` becomes `*#401`). TLG Beta Code gives `j` no other Greek
letter; check only the Latin passages that follow `&`. A `j` right before a
digit has no such spelling, since `#4019` reads as another code: convert
that text to Greek with the earlier release instead. Releases 0.x wrote
yot `J` too, when the additional letters were enabled.

Three presets change their output to follow their tables (see the
[changelog](CHANGELOG.md)). `bnf-ancient` writes gamma `g` before a velar
(`ἄγγελος` → `a̓́ggelos`); `transliteration: { nasalGamma: "nasal" }` gives
back the former output. `iso-843-type-1` and `iso-843-type-2` leave out the
macron and the breve of the source; `transliteration: { quantity:
"preserve" }` keeps them.

Each preset reads its new spelling. To read a transliteration written by
rc.19 under `bnf-ancient` as it was read then (`ángelos` as `άγγελος`), give
the former option in `source`:
`source: { preset: "bnf-ancient", transliteration: { nasalGamma: "nasal" } }`.

`inferred-breathing` now also reports the rough breathing that
transliteration infers on a rho (`diacritic: "rough"`): code that expected
only `"smooth"` there should read the field. Fixes change some outputs
(see the [changelog](CHANGELOG.md)): in the scope of ISO 843, the spellings
of stigma, koppa, and sampi read from a transliteration are kept and
reported (`c̄ʹ` stays `c̄ʹ`, where it gave `ϛʹ`); a spacing sign before a
kept consonant is written without a zero-width non-joiner.

An unusable character definition (a duplicate identifier, an empty or
ambiguous spelling, a spelling that already has a meaning without
`override`) throws an `OptionError` with its `path`, where it threw a
`TypeError`: catch `OptionError` (in Python, `ValueError`) for it. The
validation codes `invalid-case` and `invalid-diacritics` are now
`invalid-uppercase` and `invalid-diacritic-set`. `PresetCoverage` has the
values `"complete"` and `"partial"` only. In Python, `PreparedOptions(...)`
throws a `TypeError`: prepare options with `prepare_options()`.

In Python, a value of an option that JSON cannot carry (a float that is
not finite, an integer beyond 2⁵³ − 1, a set, bytes) raises a `TypeError`,
where it raised a `ValueError` or an `OptionError`: catch `TypeError` too.
The resolved options (`resolve_conversion_options()`,
`DEFAULT_CONVERSION_OPTIONS`) are a `ResolvedConversionOptions`, and
`set_engine()` takes an `Engine`: given as `source`, or a group alone, the
resolved options take a `cast`, and so does a `str` given to
`set_engine()`; a type checker reports them.

### Updating from `1.0.0-rc.18`

Option values are renamed or removed, and nothing changes in the output:
`transliteration.keraia: "bnf"` is now `"acute-comma"`, which the
`bnf-ancient` preset selects; `greek.kaiAccent: "byzantine"` and `"modern"`
are now `"grave"` and `"contextual"`; `greek.questionMark: "canonical"` and
`greek.anoTeleia: "canonical"`, which wrote the same as `"semicolon"` and
`"middle-dot"`, are removed, and those are now the defaults. An old value
throws an `OptionError` that names the new one (`replacement`). The
validation code `incompatible-diaeresis-breathing` is now
`conflicting-diaeresis-breathing`.

Greek output writes the acute with tonos (`ά`, U+03AC), the form NFC
gives, where it wrote the oxia (`ά`, U+1F71) in output that carried a
polytonic mark: `greek.acute: "system"`, the former default, is removed,
and throws an `OptionError` with no `replacement`, since no value writes
what it wrote. Text that is normalized to NFC before it is compared or
stored does not change. Set `greek: { acute: "oxia" }` to write the oxia,
now in every word alike.

In preset metadata, `scope` is now `domains`, and `outOfScope`, always
`"engine-default"`, is removed with its type `PresetOutOfScopeBehavior`.
The types `DiacriticOptions`, `CharacterAliasDefinition`, and
`CustomCharacterDefinition` are now `DiacriticsOptions`, `CharacterAlias`,
and `CustomCharacter`, as in Python.

`applyGreekOrthography()` is removed from
`@humanities/greek-conversion/document`: `encode(document, "greek",
options)` writes the Greek orthography, to its own copy of the document.

Fixes change outputs that a second conversion did not keep (see the
[changelog](CHANGELOG.md)): under `text.numerals: "decimal"`, numerals
beside letters out of scope or kept letters, or parted from a numeral or a
digit by a character that does not show, stay letters, and those that a
transliteration would read back otherwise are written as numbers; a final
sigma before a keraia is written as the marks of the output read it, so
that `ἰςʹ` with the breathings removed gives `i#2#` in Beta Code; under
`transliteration.upsilon: "y-with-ou-v-f"`, the overline and the breathing
after a `v` or `f` belong to its upsilon (`ef̅`, `af̓tós`). In Python, a
text that is not a `str` raises a `TypeError` that names its Python type,
and a format that is not a string the `ValueError` of an unknown format.

### Updating from `1.0.0-rc.17`

Nothing changes in the API. Three fixes change outputs (see the
[changelog](CHANGELOG.md)): under `text.numerals: "decimal"`, two numerals
side by side (`αʹβʹ`, `Α΄Β΄`) and a numeral with two letters of one order
(`βαʹ`) stay letters; under `transliteration.upsilon: "y-with-ou-v-f"`, an
upsilon written `v` or `f` loses its macron or breve (`εῡ` → `ef`), and the
reader takes one after `v` or `f` for that upsilon's (`ef̄` → `εῡ`). In
Python, with the `v8` extra installed, the engine is chosen for each call
(`engine_name()` returns `"auto"`): `set_engine("v8")` or
`GREEK_CONVERSION_ENGINE=v8` gives every call to V8, as before.

### Updating from `1.0.0-rc.16`

Nothing changes in the output. `createConverter()` is removed: its
configuration is now the `characters` group of the options, which every
conversion function of the main entry point takes, and `prepareOptions()`
prepares with the others.

```ts
// 1.0.0-rc.16
const sbl = createConverter({
  preset: "sbl-general",
  outOfScopeBehavior: "reject",
  exclude: ["koppa"],
});
sbl.convert(text, "greek", "transliteration", { text: { letterCase: "title" } });

// 1.0.0-rc.17
const sbl = prepareOptions({
  preset: "sbl-general",
  text: { letterCase: "title" },
  characters: { scope: "preset", outOfScope: "reject", exclude: ["koppa"] },
});
convert(text, "greek", "transliteration", sbl);
```

| 1.0.0-rc.16                                | 1.0.0-rc.17                                                     |
| ------------------------------------------ | --------------------------------------------------------------- |
| `createConverter({ preset })`              | `{ preset, characters: { scope: "preset" } }`                   |
| `outOfScopeBehavior`                       | `characters.outOfScope`                                         |
| `aliases`, `repertoire`, `exclude`         | `characters.aliases`, `characters.repertoire`, `characters.exclude` |
| `characters` (custom characters)           | `characters.custom`                                             |
| `converter.convert(text, from, to, opts)`  | `convert(text, from, to, { ...opts, characters })`              |
| `converter.convertDetailed()` and the others | the function of the same name, with `characters`              |
| `ConverterConversionResult`                | `ConversionResult`, whose `diagnostics` is empty without them   |
| `ConverterConfiguration`                   | `CharacterOptions`, and `preset` in the options                 |
| `CharacterRepertoireDefinition`            | `CharacterOptions`, whose `repertoire` and `exclude` it held    |
| `ConverterOutOfScopeBehavior`              | `OutOfScopeBehavior`                                            |
| `outOfScopeBehavior` of the preset metadata | `outOfScope` (removed in rc.19)                               |

`OutOfScopeBehavior` named the type of the preset metadata's value up to
`1.0.0-rc.5`, after which it became `PresetOutOfScopeBehavior`; it now names
the values of `characters.outOfScope`, `"preserve"` and `"reject"`. The
metadata's `outOfScope` kept its own values (`"engine-default"`, and the two
others), and its type `PresetOutOfScopeBehavior`, until rc.19 removed both.

A converter's preset was both its style and its scope. In the options, the
preset is the style, and `scope: "preset"` adds its scope; without
`scope`, the character options convert in the library's scope, as a
converter without a preset did. For many conversions, prepare the options
once, as a converter was made once: given as an object, the character
options are checked, and what they look for in the text made, at each call.

The main entry point holds what converts character options, whether or not
a bundle uses them: a web page that needs neither characters nor the
validation of options can import from `core` instead (see
[smaller bundles](https://greek-conversion.humanites.fr/guide/smaller-bundles/)).
The types say which functions take character options: `core` and
`document` export `StyleOptions`, the options without `characters`, in
place of `ConversionOptions`, which the main entry point exports for its
conversion functions.

The errors name the options by their path: `characters.exclude[0]`, not
`exclude[0]`. The diagnostics of a character out of scope say "outside the
scope of the character options", not "outside this converter's repertoire".
`source.characters` is refused: character options apply to reading and
writing alike. The functions of `core` and `document`, and
`resolveConversionOptions()`, refuse character options, and options
prepared with them.

In Python, `create_converter()`, `Converter`, and
`ConverterConversionResult` are removed in the same way: give
`characters={...}`, with `out_of_scope` for `out_of_scope_behavior` and
`custom` for `characters`, to the functions or to `prepare_options()`.

### Updating from `1.0.0-rc.15`

Nothing changes in the output or in the API. The npm package asks for Node.js
22.13 or later, instead of 24, and CommonJS code can load it with `require()`
(see [Installation](#installation)).

### Updating from `1.0.0-rc.14`

The preset `bnf-core` is renamed `bnf-ancient`: write `preset: "bnf-ancient"`,
in `source` too, and import `bnfAncient` from `./presets` where you imported
`bnfCore`. The old name throws an `OptionError` whose `replacement` gives the
new one.

`iso-843-type-1`, `iso-843-type-2`, `ala-lc-modern`, and `bnf-ancient` write a
double rho `rr` unless Greek writes a rough breathing on it, as their tables
do: `Ερρίκος` gives `Erríkos` under `iso-843-type-2` (rc.14: `Errhíkos`), and
`Πύρρος` gives `Pýrros` under `bnf-ancient` (rc.14: `Pýrrhos`). Add
`transliteration: { rho: "contextual" }` to keep the previous spelling. They
read every `rh` as a rho with a rough breathing, so that a text written by
rc.14 reads back otherwise: `Errhíkos` gives `Ερῥίκος` under
`iso-843-type-2` (rc.14: `Ερρίκος`). Read such a text with
`rho: "contextual"` too, in `source` for a restyle.

Monotonic accentuation writes a diaeresis where a breathing or an iota
subscript that it removes showed a hiatus, in every format: `ἀυτμή` gives
`αϋτμή` (rc.14: `αυτμή`), and `ἐὺ` gives `εΰ` (rc.14: `ευ`).

Under `text.numerals: "decimal"`, which the ALA-LC presets select, a numeral
next to a digit stays as written: `1αʹ` gives `1aʹ` under `ala-lc-ancient`
(rc.14: `11`). Transliteration writes as a number a numeral whose marks it
leaves out: `ἀʹ` gives `1` (rc.14: `aʹ`). Under `ala-lc-modern`, `nk` at the
beginning or end of a word reads back as `νκ`: `Phrank` gives `Φρανκ`
(rc.14: `Φραγκ`).

Beta Code writes a letter that it keeps as text, with the marks that compose
with it, as the character they make: `Valéry`, from Greek, gives `valéry`
with `é` (U+00E9), where rc.14 wrote `e` and a combining acute. The
`convertDetailed()` of a converter reports a letter kept out of its scope
whose output does not convert back (`unrepresented-literal`): with alpha out
of scope, `a)` from Beta Code into Greek is lossy (rc.14: lossless).

The other changes correct outputs that did not convert again to themselves;
the changelog lists them.

### Updating from `1.0.0-rc.13`

In transliteration, a capital on its own, such as a letter name, takes the
case of the nearest words on either side: in full capitals among words in
capitals, and with its first letter only elsewhere. `Θ, ϑ, θ` gives
`Th, th, th` (rc.13: `TH, th, th`), and `ΛΟΓΟΣ Χ λόγος` gives
`LOGOS Ch lógos` (rc.13: `LOGOS CH lógos`); `ΘΕΟΣ Θ` still gives `THEOS TH`.
A vowel with a rough breathing on its own follows the same rule:
`ΚΑΙ Ὁ ΛΟΓΟΣ` gives `KAI HO LOGOS` (rc.13: `KAI Ho LOGOS`). Under
`text.letterCase: "uppercase"`, every capital is written in full, as before.

A letter that a reader keeps as text, such as a Latin letter in Greek, is a
letter of its word, for the rules that look at the letters around a letter:
a digitized text that types a Latin `K` for a Greek one keeps its word whole.
Title case gives `Kαζάρμα` (rc.13: `KΑζάρμα`); a sigma before such a letter is
medial (`sc` gives `σc`; rc.13: `ςc`); monotonic accentuation keeps the accent
of `Kαί` (rc.13: `Kαι`); Greek letters glued to such a letter are no numeral
(`mτ΄` under decimal numerals; rc.13: `m300`); and a word of one Greek
capital takes its case from the Latin words around it (`ABC Ἡ` gives
`ABC Η`; rc.13: `ABC Ἡ`). The transliteration reader infers no smooth
breathing on a vowel after a letter that it does not read: `co` gives `cο`
(rc.13: `cὀ`). Where Latin letters stand for Greek ones, replace them before
converting.

In transliteration, a diphthong of two capitals keeps them before lowercase
text: `ΕἹα` gives `HEIa` (rc.13: `Heia`). The combining marks typed on a
Greek koronis (U+1FBD) in transliteration are the vowel's, and a vowel with a
koronis takes no smooth breathing besides: `a᾽to` gives `ἀτο` (rc.13:
`ἀ̓το`).

An application that converted the Greek of a text in another language word
by word, to keep the punctuation of that language, can call
`convertGreekPassages()`, which converts the Greek passages of the whole
text and copies the rest: the rules then see the text around each passage.

### Updating from `1.0.0-rc.12`

`greek.accentuation: "monotonic"` applies to every format: Beta Code and
transliteration output are monotonic too, where they kept the polytonic marks:
`ὁ ἄνθρωπος` gives `o a/nqrwpos` and `o ánthrōpos` (rc.12: `o( a)/nqrwpos`
and `ho ánthrōpos`). To keep the polytonic marks in these formats, leave the
option out of their conversions. It keeps the accent of a weak pronoun
written with an acute and of a word that elision made a monosyllable
(`ο πατέρας μού είπε`, `δείξ’ το`; rc.12: `μου`, `δειξ’`), and removes the
second accent of a word accented on its last two syllables (`τὸ σῶμά μου`
gives `το σώμα μου`; rc.12: `σώμά`).

Greek output writes words in capitals without accents or breathings, as
Greek usage sets them: `Μάιος` in capitals gives `ΜΑΪΟΣ` (rc.12: `ΜΆΙΟΣ`).
To keep every mark, as rc.12 did, set
`greek: { capitalMarks: "preserve" }`.

A spacing tonos `΄` (U+0384) after the letters of a numeral is read as its
keraia: `Β΄` gives `*b#` in Beta Code and `2` under the ALA-LC presets
(rc.12: `*b΄`, `V΄`). Before a capital vowel, it is the capital's tonos:
`΄Ελληνας` gives `Έλληνας` (rc.12: `΄Ελληνας`).

Under the ISO 843 presets, an apostrophe before the vowel group of a word, or
between a vowel and a letter after a consonant, reads back as a smooth
breathing or a coronis. A text written by rc.12 kept an apostrophe of the
source there as U+2019 (`’Αθήνα` gave `’Athī́na`), which now reads back as
`Ἀθήνα`: convert such a text from its source again, which writes the
apostrophe U+02BC (`ʼAthī́na`), or replace it with U+02BC before reading it.

### Updating from `1.0.0-rc.11`

Nothing changes for code that uses rc.11: the API and the output stay the
same, losses and positions included. The new entry points, `/core`, the
reader and the writer of each format (`/greek`, `/beta-code`,
`/transliteration`), and the presets as prepared options (`/presets`), are
for a web page that bundles a few formats and presets; the guide's page on
smaller bundles says when they are worth it.

### Updating from `1.0.0-rc.10`

The `sbl-academic` preset is removed: the SBL Handbook of Style defines no
academic transliteration of Greek. The defaults write what it wrote, so
remove `preset: "sbl-academic"`, and write `source: {}` for
`source: { preset: "sbl-academic" }`; the old name throws an `OptionError`,
and is no longer a `Preset`.

`sbl-general` writes no diaeresis, as the Handbook provides for none:
`ἀΐδιος` gives `aidios` (rc.10: `aïdios`). Add
`diacritics: { diaeresis: "preserve" }` to keep it.

Beta Code writes many signs with the TLG's codes, which it reads back:
`/` is `%3`, `*` `%2`, `:` `%10`, `†` `%`, `⟨` `[2` (see the reference on
punctuation for the others). Text that rc.10 wrote reads as it did, except
where it has `%` or `_`, which are now the dagger and the dash, or one of
the inputs below that read differently: a `#` code followed by a digit,
`<` and `>` around letters, a TLG bracket code such as `[2`, or a spacing
breathing.

Six kinds of input read differently:

- In Beta Code, every digit after `#` is the number of one TLG code, as
  after `%`: `#12` is kept as text (rc.10: koppa followed by `2`). The codes
  `#`, `#1`, `#2`, `#3`, `#5`, `#22`, and `#401` read as before; the codes
  of signs give the signs (`#532` gives `⸒`, `%` `†`, `_` `—`).
- In Beta Code, `*` before anything but a letter is an asterisk, and what
  follows it is read without it: `*(` is an asterisk and a parenthesis
  (rc.10: one piece of text).
- `ϗ` and `ȣ`, which rc.10 copied, are read as `και` and `ου`, and Beta Code
  `#1532`, `#1531`, and `#1521` as `ϗ`, `Ϗ`, and `Ȣ`. Greek output writes the
  signs again; `greek.ligatures: "standard"` writes the letters. Code that
  reads `glyphVariant` gets their values, `kai-symbol` and `ou-ligature`, and
  `stigma-ligature` under `greek.stigma: "ligature"`: a `switch` over
  `GlyphVariant` needs a case for them, or a default.
- The overline U+0305 is a mark, `overline`: Beta Code reads `<` and `>`
  around letters as one (`<qs>`), and writes `<` and `>` signs `#18` and
  `#15`. A `switch` over `Diacritic` needs a case for it, or a default, and
  `diacritics.overline: "remove"` removes it. The presets that remove every
  mark remove it too: `getPresetOptions()` gives `overline: "remove"` for
  `ala-lc-ancient`, `ala-lc-modern`, and `sbl-general`.
- In every format, a spacing breathing at the start of a word, before a
  capital vowel or rho, is the capital's (`῾Ρωμαῖοι` gives `Ῥωμαῖοι`), as far
  as the capital can carry it (`῾Ἀ` keeps its sign, and output writes a
  zero-width non-joiner after the sign), and a psili after a letter is an
  apostrophe (`τ᾿` gives `τ’`); rc.10 kept both as signs of their own.
- Every reader takes `〈` and `〉` (U+2329 and U+232A, U+3008 and U+3009) for
  `⟨` and `⟩`: Greek output writes `⟨α⟩` for `〈α〉`.

`createConverter()` throws a `TypeError` for an alias or a custom character
spelled as something that now has a meaning, unless it sets
`override: true`: in Greek, `ϗ`, `Ϗ`, `ȣ`, `Ȣ`, `〈`, or `〉`; in Beta Code, a
code or a sign that is now read, such as `%`, `_`, `%3`, `[2`, or `#532`.

### Updating from `1.0.0-rc.9`

Six kinds of input convert differently. The first two concern every
conversion to Greek:

- Greek output that carries no polytonic mark writes its acutes with tonos:
  `λόγος` converted alone gives `ό` as U+03CC (rc.9: U+1F79, oxia), so that
  monotonic Greek converts back to itself. Output with a breathing, a grave,
  a circumflex, an iota subscript, a coronis, or a quantity mark is
  unchanged. The two forms are canonically equivalent; if you compare
  strings scalar for scalar, or convert polytonic text one word at a time,
  set `greek: { acute: "oxia" }` to keep the output of rc.9.
- Greek output keeps an elided `π`, `τ`, or `κ` before a rough breathing as
  the source writes it: `ἀπ’ οὗ` stays (rc.9: `ἀφ’ οὗ`, with a loss
  reported), and the transliteration `ap’ hēmō̃n` reads as `ἀπ’ ἡμῶν` (rc.9:
  `ἀφ’ ἡμῶν`). The new `greek: { elidedStop: "aspirate" }` gives the output
  of rc.9.
- A final sigma before the keraia, as the units of a numeral, is a stigma:
  `ιςʹ` is 16, and converts to `i#2#` and `ic̄ʹ` (rc.9: `is#` and `isʹ`, as
  `ισʹ`). Code that reads `glyphVariant` gets a new value,
  `final-sigma-stigma`. To write 200, write `σʹ`.
- Under ISO 843 Type 2, `ωυ` is written letter by letter, as the standard
  requires: `ἑωυτοῦ` gives `heoytoû` (rc.9: `heoutoû`), and `oy` without
  marks reads back as `ωυ`.
- Under `greek: { accentuation: "monotonic" }`, `ό,τι`, an abbreviation such
  as `κ.ά.`, and the ending of an ordinal such as `20ός` keep their accent
  (rc.9: `ο,τι`, `κ.α.`, `20ος`).
- Under `text: { numerals: "decimal" }`, and so under the ALA-LC presets, a
  numeral whose letters carry only marks that the output removes is written
  as a number: `ἰβʹ` gives `12` under `ala-lc-modern` (rc.9: `ιβʹ`).

`createConverter()` rejects an unknown key of its configuration with an
`OptionError`, as conversion options do; rc.9 ignored it, so that a
misspelled `exclude` excluded nothing. An invalid `outOfScopeBehavior`, or an
identifier of `repertoire` or `exclude` that names no character, now throws
an `OptionError` too, a `RangeError`, where rc.9 threw a `TypeError`: code
that tells a misconfigured converter by `instanceof TypeError` should test
`instanceof OptionError`.

### Updating from `1.0.0-rc.8`

Greek output keeps the letter forms the source writes, by default: the lunate
sigma `ϲ`, a sigma whose shape contradicts its place (`λόγοσ`), `ϐ`, and the
symbol forms such as `ϑ`. The defaults of `greek.sigma`, `greek.finalSigma`,
and `greek.medialBeta` become `"preserve"`, and the new `greek.symbolForms`
decides the symbol forms. These options give the output of rc.8:

```ts
const rc8 = {
  greek: {
    sigma: "standard",
    finalSigma: "contextual",
    medialBeta: "standard",
    symbolForms: "standard",
  },
} as const;
```

Without them:

- `ϲῶμα`, `λόγοσ`, `ϐίος`, and `ϑεός` stay as written in Greek output (rc.8:
  `σῶμα`, `λόγος`, `βίος`, `θεός`). The Beta Code `s3` and the `c` of
  `bnf-core` give `ϲ`, and Beta Code output writes `ϲ` as `s3` (rc.8: `σ` or
  `ς`, and `s`). Beta Code reads and writes the TLG's `s1` and `s2` for a
  sigma whose shape contradicts its place: `λόγοσ` gives `lo/gos1`, and
  `lo/gos1` gives `λόγοσ` (rc.8: `lo/gos`, and `λόγος1`). To compare texts
  regardless of these forms, fold them (see
  [Keep or fold letter forms](https://greek-conversion.humanites.fr/guide/recipes/letters-and-text/#keep-or-fold-letter-forms)).
- `convertDetailed()` reports a form the target cannot write, so that a
  conversion without loss still converts back to the same text: `ϐίος` gives
  `bíos` in transliteration, which reads back as `βίος`, with a
  `removed-glyph-variant` loss whose new `glyphVariant` field is
  `"beta-symbol"` (rc.8: no loss). Under `medialBeta: "symbol"`, which writes
  `ϐ` inside a word as French typography does, a text written that way gives
  no loss. A form the options fold is no longer reported: `ϲῶμα` under
  `sigma: "standard"` gives `σῶμα`, as the same options write the source
  (rc.8: `removed-glyph-variant`).
- `GlyphVariant` has nine more values, one per symbol form, and
  `ConversionLossCode` two more, `added-glyph-variant` and `added-diacritic`,
  which code that switches over them must handle. A symbol form belongs to
  one case: `validateDocument()` reports it on a grapheme of the other case,
  and a case policy writes the ordinary letter (`ϑ` in capitals is `Θ`).

The API also gains two options, which change nothing by default:
`greek.iotaSubscript`, which writes the iota subscript on the line (see
[Write the iota on the line](https://greek-conversion.humanites.fr/guide/recipes/letters-and-text/#write-the-iota-on-the-line)), and
`source`, which describes how the input is written when it is not written as
the output, to restyle a transliteration
([Restyle a transliteration](https://greek-conversion.humanites.fr/guide/recipes/transliteration-and-beta-code/#restyle-a-transliteration)). A restyle that went through
Greek in two calls can take one,
`reencode(text, "transliteration", { ...target, source })`, which also keeps
what the Greek step dropped, such as a lunate sigma that the source writes
`c`. Seven kinds of input convert differently:

- Where the position decides the shape of a sigma in Greek output, a sigma
  before an elision apostrophe is medial: the Beta Code `a)gge/llous'` gives
  `ἀγγέλλουσ’`, and under `finalSigma: "contextual"`, `ἔχουσ’ ἐγώ` and
  `σ’ αγαπώ` keep their `σ` (rc.8: `ἀγγέλλους’`, `ἔχους’`, `ς’ αγαπώ`).
  Before an apostrophe that closes a quotation opened by `‘`, the sigma stays
  final (‘λόγος’). Under `"contextual"`, a Greek word in straight quotation
  marks, `'λόγος'`, now gives `’λόγοσ’`: use `‘` and `’` to quote, or keep
  the source shapes with the default `finalSigma: "preserve"`.
- Under `greek.finalSigma: "preserve"`, a lunate sigma written as a standard
  sigma takes `ς` at the end of a word, as any sigma whose shape the source
  does not note already did: with `sigma: "standard"`, `ϲῶμαϲ` gives `σῶμας`
  and the Beta Code `lo/gos3` gives `λόγος` (rc.8: `σῶμασ`, `λόγοσ`).
- Under `text.numerals: "decimal"`, as in the ALA-LC presets, `στʹ` is the
  units of a longer numeral too: `ΙΣΤʹ` gives `16` (rc.8: `ISTʹ`).
- A converter (`createConverter()`) writes a letter it keeps out of its scope
  as the source writes it in its word, without the options of the converted
  text: with sigma excluded, `λόγος σῶμα` gives `λόγος σῶμα` in Greek (rc.8:
  `λόγος ςῶμα`), and with omega excluded, `τῷ` gives `tῷ` in transliteration
  with `diacritics: { all: "remove" }` (rc.8: `tω`). A Beta Code letter is
  written in canonical Beta Code, whatever the `betaCode` options, and a
  transliterated letter is copied from the source. The transformations of
  the whole text (`text`) still apply, in context: under title case,
  `σῶμα λόγος` gives `Σῶμα Λόγος` (rc.8: `ΣΩ͂μα ΛόγοΣ`), and under
  `numerals: "decimal"`, `ιϛʹ` with stigma excluded gives `16` (rc.8: `iϛʹ`).
  The letters around a kept letter stay in its word: `σο`, with omicron
  excluded, keeps its `σ` (rc.8: `ςο`), and monotonic accentuation keeps the
  accent of such a word, whose syllables it cannot count. In
  `convertDetailed()`, a kept letter is one literal, so the `spans` of a
  converter that keeps letters can be fewer (`a#2b`, stigma excluded, had 4
  and has 3).
- Two transliteration options read back what they write. Under
  `upsilon: "y-with-ou-v-f"` without `beta: "v"` or `phi: "f"`, `aftós` gives
  `αὐτός` (rc.8: `ἀfτός`). Under `keraia: "bnf"`, as in `bnf-core`, an acute
  after a consonant is the right keraia (`c̄́` gives `ϛʹ`; rc.8: `ϛ́`), and a
  comma before `c̄` or `s̄` the left one (`,c̄` gives `͵ϛ`; rc.8: `,ϛ`); with
  the accents removed, the right keraia is written `ʹ` (`αʹ` gives `aʹ`;
  rc.8: `á`).
- Under `text.letterCase: "title"`, an apostrophe between two letters, with
  no space, does not start a word: `δ’ἐγώ` gives `Δ’ἐγώ` (rc.8: `Δ’Ἐγώ`), as a
  coronis written as an apostrophe does (`Ka’gṓ`). With a space, `δ’ ἐγώ`
  still gives `Δ’ Ἐγώ`.
- A few rare spellings are written so that they read back as written. In
  Beta Code, a keraia before a digit is written `ʹ`, since `#` and a digit
  are a TLG character code: `αʹ1` gives `aʹ1` (rc.8: `a#1`, read back as
  `αϟ`), and a small sigma before a digit from 1 to 3 takes its code
  (`λόγος2` gives `lo/gos22`). In transliteration, the contextual `y` of a
  numeral takes a diaeresis (`ὀυʹ` gives `oÿʹ`; rc.8: `oyʹ`), and under
  `upsilon: "y-with-ou-v-f"`, a circumflex moved to an epsilon is written as
  a tilde where `ê` is eta (`εὖ` gives `’ẽf` under ISO 843 Type 1; rc.8:
  `’êf`).

### Updating from `1.0.0-rc.7`

The API does not change. Two kinds of input convert differently, and the
document of a capital sigma changes:

- A capital consonant that stands alone is written in full capitals in
  transliteration, as a letter name, a numeral, or a siglum: `Θ` gives `TH`
  and `ΘΕΟΣ Θ` gives `THEOS TH` (rc.7: `Th`, `THEOS Th`). Followed by a
  period, it is an initial and keeps its first letter only (`Θ.` gives
  `Th.`, as before); so does a vowel with a rough breathing (`Ὁ δὲ` gives
  `Ho dè`), and every lone letter under `letterCase: "title"`. Both spellings
  read back as the same capital.
- The symbol forms `ϑ`, `ϕ`, `ϖ`, `ϰ`, `ϱ`, `ϵ`, and the capital `ϒ`, with its
  accented forms `ϓ` and `ϔ`, are read as their letters, as `ϐ` already was.
  rc.7 kept them as text: `ϑεός` gave `ϑeós` in transliteration and kept its
  `ϑ` in Greek; it now gives `theós`, and `θεός` in Greek.
- In the document that `parse()` returns, a capital `Σ` no longer has
  `glyphVariant: "medial-sigma"`: a capital has no final or medial shape. The
  capital lunate `Ϲ` keeps `"lunate-sigma"`. Under
  `greek.finalSigma: "preserve"`, a word in capitals lowercased by
  `text.letterCase` now ends with `ς`.

### Updating from `1.0.0-rc.6`

The API does not change. Some output and some readings do: text that rc.6
wrote and stored may convert differently, and a few conversions that were
reported lossless now report a loss, or the reverse. The
[changelog](CHANGELOG.md) gives every case with its before and after.

#### Transliteration output

- The `h` of a rough breathing on the second vowel of a diphthong goes before
  the whole diphthong inside a word too: `χοἱ` gives `chhoi` (rc.6: `chohi`).
  After `t`, `p`, or `r`, it now forms `th`, `ph`, or `rh`, a reported loss:
  `τοὑ` gives `thou`, which reads back as `θου` (rc.6: `tohu`, lossless).
- Under `iso-843-type-2`, Ionic `ωυ` is written like `ου`: `ἑωυτοῦ` gives
  `heoutoû` (rc.6: `heoytoû`).
- Where a hiatus is marked by an accent that the options remove, the diaeresis
  that `y` already implies is written: `Θύιλλος` gives `Thyïllos` under
  `sbl-general` (rc.6: `Thyillos`). Such a diaeresis now precedes the accent
  (`ÿ́`, rc.6: `ý̈`).

Transliteration that rc.6 wrote still reads back as it did, except as below.

#### Reading transliteration

- An `h` inside a word before two vowels that can form a diphthong gives the
  breathing to the diphthong, as at the start of a word: `chhoi` reads as
  `χοἱ` (rc.6: `χὁι`), and `mhaidēs` as `μαἱδης` (rc.6: `μἁιδης`).
- A reader no longer accepts a spelling of another convention that its own
  output uses with another meaning. Under `phi: "f"`, as in both ISO 843
  presets, `ph` is pi followed by a rough breathing: `philosophía` reads as
  `πἱλοσοπἵα` (rc.6: `φιλοσοφία`). Under `chi: "kh"` with `lunateSigma: "c"`,
  `ch` is a lunate sigma and a rough breathing; under `chi: "kh"` with a
  `nasalGamma` value ending in `-kappa`, `gkh` before a vowel is gamma, kappa,
  and a rough breathing. Text that mixes conventions should be rewritten in the
  convention of its options before it is read.

#### Losses

`convertDetailed()` locates each loss at the token that lost something, and
some codes are more precise: under the ISO 843 presets, `ἄλφα` reports a
removed smooth breathing (`removed-diacritic`) where rc.6 reported an
unrepresented `ἄ`. Code that reads `losses` by position or by code may see
different values for the same input.

#### Beta Code parentheses

Beta Code writes and reads parentheses with the TLG codes `[1` and `]1`:
`δῆσε(ν)` gives `dh=se[1n]1`, where it gave `dh=se(n)`. Earlier releases wrote
`(` and `)`, which Beta Code reads as breathings after a letter, so such text
does not read back as it was written. In Beta Code that these releases wrote, a
`(` or `)` that stands for a parenthesis cannot be told apart from a breathing
by the text alone; convert the Greek again where it is available. As in the
TLG, the number after a bracket is read whole, so a parenthesis or square
bracket followed by a digit does not read back (`(1)` is written `[11]1`,
which reads as `[11)`); the loss is reported.

### Updating from `1.0.0-rc.5`

`1.0.0-rc.6` settles the public API for `1.0.0`. It removes the convenience
functions, regroups the options by what they describe, replaces the
`removeDiacritics` flag, aligns the default transliteration on the SBL academic
style, and types option errors. Every old key, value, and flag throws an
`OptionError` whose message and `replacement` name the new form. It also writes
Beta Code quantity marks with the TLG codes.

#### Convenience functions

Ten functions are removed; each was one call to `convert()` or `reencode()` with
fixed arguments. `convert`, `convertDetailed`, `reencode`, and `createConverter`
remain.

| Before                                                         | After                                                                                                                                            |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `greekToBetaCode(input, options)`                              | `convert(input, "greek", "beta-code", options)`                                                                                                  |
| `greekToTransliteration(input, options)`                       | `convert(input, "greek", "transliteration", options)`                                                                                            |
| `betaCodeToGreek(input, options)`                              | `convert(input, "beta-code", "greek", options)`                                                                                                  |
| `betaCodeToTransliteration(input, options)`                    | `convert(input, "beta-code", "transliteration", options)`                                                                                        |
| `transliterationToGreek(input, options)`                       | `convert(input, "transliteration", "greek", options)`                                                                                            |
| `transliterationToBetaCode(input, options)`                    | `convert(input, "transliteration", "beta-code", options)`                                                                                        |
| `removeDiacritics(input, "transliteration", options)`          | `reencode(input, "transliteration", { ...options, diacritics: { all: "remove", roughBreathing: "preserve" } })` (exact form below)               |
| `removeDiacritics(input, format, options)`, Greek or Beta Code | `reencode(input, format, { ...options, diacritics: { all: "remove" }, greek: { sigma: "preserve", finalSigma: "preserve", ...options.greek } })` |
| `foldGreekVariants(input, options)`                            | `reencode(input, "greek", { ...options, greek: { ...options.greek, medialBeta: "standard", sigma: "standard", finalSigma: "medial" } })`         |
| `formatGreekUnicode(input, unicode)`                           | `reencode(input, "greek", { greek: unicode })`                                                                                                   |
| `toUnicodeCodePoints(input)`                                   | `Array.from(input, (c) => "U+" + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0"))`                                                 |

#### Option groups

The `orthography` and `unicode` groups are replaced by four groups named after
what they describe; `diacritics` is unchanged. Each key keeps its name and
values, except the two Beta Code keys, which lose their prefix.

| Before                                                                                                                                                                                                                                    | After                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `orthography.beta`, `eta`, `xi`, `phi`, `chi`, `upsilon`, `muPi`, `nuTau`, `rho`, `nasalGamma`, `longVowels`, `circumflexAccent`, `quantity`, `smoothBreathing`, `coronis`, `hyphen`, `keraia`, `enotikon`, `lunateSigma`, `archaicKoppa` | `transliteration.<same key>` |
| `orthography.sigma`, `finalSigma`, `medialBeta`, `doubleRho`, `dentalSigma`, `accentuation`                                                                                                                                               | `greek.<same key>`           |
| `unicode.composition`, `acute`, `questionMark`, `anoTeleia`                                                                                                                                                                               | `greek.<same key>`           |
| `orthography.betaCodeCase`                                                                                                                                                                                                                | `betaCode.case`              |
| `orthography.betaCodeYot`                                                                                                                                                                                                                 | `betaCode.yot`               |
| `orthography.letterCase`, `whitespace`, `numerals`                                                                                                                                                                                        | `text.<same key>`            |

`ResolvedConversionOptions`, `DEFAULT_CONVERSION_OPTIONS`, and
`CONVERSION_OPTION_VALUES` have the same five groups (`transliteration`,
`greek`, `betaCode`, `text`, `diacritics`). The types `OrthographyOptions` and
`GreekUnicodeOptions` are replaced by `TransliterationOptions`, `GreekOptions`,
`BetaCodeOptions`, and `TextOptions`. Output is unchanged for every regrouped
option.

#### `removeDiacritics`

The flag is replaced by `diacritics.all`, which sets every class and yields to a
class named alongside it. The flag did three things at once; the new form does
one, and the other two are options you set when you want them:

| What the flag did                                                  | After                                                                                                                                     |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Removed every class                                                | `diacritics: { all: "remove" }`                                                                                                           |
| Kept the rough breathing's `h` in transliteration                  | `diacritics: { all: "remove", roughBreathing: "preserve" }` — the class is now kept in every format, as a mark in Greek and Beta Code too |
| Forced `sigma: "preserve"` and `finalSigma: "preserve"` unless set | `greek: { sigma: "preserve", finalSigma: "preserve" }`, to change nothing but the marks in Greek                                          |

The helper `removeDiacritics(input, format, options)` read the input with
`options` and wrote it with the flag. It kept the `h` only in transliteration,
so its recipe depends on the format, and it removed every class whatever
`options.diacritics` said, the `h` too when `roughBreathing` was `"remove"`; the
sigma policies it forced yield to the ones in `options.greek`, hence the spread
after them. In transliteration, the equivalent reads and writes in two steps,
as the helper did; it differs only by the `h` of a capital rho that starts a
word, which `rho: "contextual"` now writes (`Ródon` → `Rhodon`, see
[Updating from `1.0.0-rc.19`](#updating-from-100-rc19)):

```ts
import { encode, parse } from "@humanities/greek-conversion/document";

const roughBreathing =
  options.diacritics?.roughBreathing === "remove" ? "remove" : "preserve";
encode(parse(input, "transliteration", options), "transliteration", {
  ...options,
  diacritics: { all: "remove", roughBreathing },
});
```

The one-call recipe in the table reads with `all: "remove"` as well: it keeps
the `h` even when `options` removed the rough breathing, and infers no smooth
breathing while reading, which in rare texts changes how a `y` after a vowel is
read.

`diacritics.all` is expanded where it is written: in the caller's options it
overrides every class a preset set, and a class named with it is the exception.
So `removeDiacritics: false` is migrated by dropping the key, not by writing
`all: "preserve"`, which would also cancel the classes a preset removes. The
`removeDiacritics` field of `ResolvedConversionOptions` is gone.

#### Default transliteration

Without a preset, transliteration now follows the SBL academic style: the
default of `transliteration.upsilon` is `"y-with-diphthong-u"` (`y`, but `u` in
a diphthong) instead of `"u"`, so `ψυχή` is written `psychḗ` rather than
`psuchḗ`, `ὑΐδιον` `hyḯdion`, and `ῠ` `y̆`. The `sbl-academic` preset writes
exactly what the defaults write; `perseus` and `tlg-core`, which set no
transliteration option, follow the new default. Reading follows: `u` and `y` are
both read as upsilon, and a text written with the old default reads back as
before, but a `y` after a vowel is now read as a hiatus, as under `sbl-academic`
(`ay` → `ἀυ` rather than `αὐ`). To keep the old spelling and reading, set
`transliteration: { upsilon: "u" }`.

#### Errors

Option errors are instances of `OptionError`, a `RangeError` with `path`,
`received`, `accepted`, and, for a key or value of an earlier release candidate,
`replacement`. Code that caught `RangeError` keeps working; an unknown format
still throws a plain `RangeError`, and an option group of the wrong type a
`TypeError`.

#### Types and classes

| Before                                                   | After                                                                                                                 |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `Converter` (class)                                      | `Converter` is exported as a type; create one with `createConverter()`. `instanceof Converter` is no longer available |
| `OutOfScopeBehavior` (preset metadata)                   | `PresetOutOfScopeBehavior`                                                                                            |
| `CharacterScopeDiagnostic.index` in the document as read | in the document as the conversion prepared it, like `losses.index` and `spans` (below)                                |

`CharacterScopeDiagnostic.index`, in a converter's `convertDetailed()` result
and in `CharacterScopeError`, now indexes the source document as the conversion
prepared it (the document that `losses.index` and the new `spans` index), where
an out-of-scope character preserved literally may occupy several tokens; it
indexed the document as read, where every character was one token. The two
differ only after a preserved character whose spelling has several characters
(`a)` in Beta Code, `th` in transliteration, a custom form): such a character is
reported at its first literal, and the indices of the diagnostics that follow it
grow by the number of extra literals. Use the new `offset` and `length` to
locate a diagnostic in the input.

#### Beta Code quantity marks

Beta Code writes and reads the macron and breve with the TLG percent codes:

| Before                                       | After            |
| -------------------------------------------- | ---------------- |
| `&` (macron): `a&`, `a)/&`                   | `a%26`, `a)/%26` |
| `'` after `a`, `i`, `u` (breve): `a'`, `*'a` | `a%27`, `*%27a`  |

In TLG Beta Code, `&` shifts to the Latin font and `'` is the apostrophe, and
they are now read that way: `a&` gives `α&`, the `&` kept as text, and `a'`
gives `α’`. Beta Code that a 1.0 prerelease wrote with quantity marks therefore
reads differently. In such text, every `&` is a macron, and a `'` after `a`,
`i`, or `u` and their marks, or between `*` and one of these capitals, is a
breve; replace them with `%26` and `%27`, or convert the Greek again.

### Updating from `1.0.0-rc.4`

The sections from here to
[Formats and conversion functions](#formats-and-conversion-functions) name
options as they were at the time: `1.0.0-rc.6` moved the `orthography` and
`unicode` keys to the groups listed under [Option groups](#option-groups), so
`orthography.eta` below is `transliteration.eta` today.

`orthography.eta` now names only the Latin letter of eta; the mark comes from
`orthography.longVowels`, as it does for omega:

| Before                        | After                  |
| ----------------------------- | ---------------------- |
| `orthography.eta: "e-macron"` | `orthography.eta: "e"` |
| `orthography.eta: "i-macron"` | `orthography.eta: "i"` |

Output is unchanged, with one exception: `eta: "i"` with
`longVowels: "circumflex"` writes `î`, where `"i-macron"` kept `ī`. The old
values throw a `RangeError` that names the new one.

`longVowels: "circumflex"` can no longer be combined with
`circumflexAccent: "circumflex"`, whether set directly or by a preset
(`bnf-core`, `iso-843-type-1`): `ῆ` was written `ê̂` and read back as `η` without
its accent. The combination throws a `RangeError`; keep one of the two
circumflexes, for instance `circumflexAccent: "tilde"`.

`orthography.modernDigraphs`, whose values each bundled several rules, is
replaced by one option per letter pair: `muPi`, `nuTau`, and a new value of
`nasalGamma`. The `ala-lc-modern` preset is unchanged in output. Without a
preset:

| Before                       | After                                                                                   |
| ---------------------------- | --------------------------------------------------------------------------------------- |
| `modernDigraphs: "preserve"` | (default: `muPi: "mp"`, `nuTau: "nt"`)                                                  |
| `modernDigraphs: "phonetic"` | `muPi: "b-initial"`, `nuTau: "d-initial"`                                               |
| `modernDigraphs: "ala-lc"`   | `muPi: "b-initial"`, `nuTau: "d-underline-initial"`, `nasalGamma: "nasal-medial-kappa"` |

The old key throws a `RangeError` that names its replacements. One behavior
changes: `γκ` under `ala-lc-modern` follows `nasalGamma`, so overriding
`nasalGamma` with `"literal"` now writes `γκ` as `gk` everywhere, where
`modernDigraphs: "ala-lc"` kept its own rule.

### Updating from `1.0.0-rc.1`

`Grapheme.diacritics` in the `./document` entry point is now a
`ReadonlySet<Diacritic>`, shared between graphemes and read-only at run time.
Code that modified it in place now fails to type-check and throws a `TypeError`;
assign a new set instead:

```ts
// Before
grapheme.diacritics.delete("acute");

// After
grapheme.diacritics = new Set(
  [...grapheme.diacritics].filter((mark) => mark !== "acute"),
);
```

Copying the sets when deriving two versions of one document is no longer
necessary. Code that only reads the sets, or that only uses the string
conversion functions, is unaffected.

### Updating from `1.0.0-beta.9`

Three option identifiers and seven exported type names change in `1.0.0-rc.1`,
and therefore in `1.0.0`; the behavior behind them does not:

| Before                                | After                                        |
| ------------------------------------- | -------------------------------------------- |
| `orthography.quantityTransliteration` | `orthography.quantity`                       |
| `orthography.yotBetaCode`             | `orthography.betaCodeYot`                    |
| `orthography.eta: "ē"` / `"ī"`        | `orthography.eta: "e-macron"` / `"i-macron"` |
| `TransliterationHyphen`               | `HyphenTransliteration`                      |
| `CoronisOrthography`                  | `CoronisTransliteration`                     |
| `UpsilonOrthography`                  | `UpsilonTransliteration`                     |
| `LongVowelOrthography`                | `LongVowelTransliteration`                   |
| `NasalGammaOrthography`               | `NasalGammaTransliteration`                  |
| `ModernDigraphOrthography`            | `ModernDigraphTransliteration`               |
| `YotBetaCode`                         | `BetaCodeYot`                                |

Options are now validated strictly, so an old identifier throws a `RangeError`
naming it instead of being ignored.

Apart from the renames above, update the dependency version. The release
candidate uses the npm `next` distribution tag; the stable release will use
`latest`. Conversion output changes are listed in the changelog under _Fixed_
and _Changed_. The published preset scopes and the documented limits of the
advanced `./document` API still apply.

### Updating from `1.0.0-beta.8`

No API rename is required. The `./document` entry point now has a documented
supported contract for ownership, validation, and option reuse. Keep the
original parsed document when deriving a lossy orthographic view, and copy
nested diacritic sets when making independent edits.

`applyGreekOrthography()` now honors preset options and returns detached tokens.
`validateDocument()` reports malformed manually modified tokens rather than
throwing during contextual checks. An incomplete uppercase Beta Code prefix is
preserved as literal input instead of disappearing. If an application depended
on any of those earlier behaviors, review its output.

The separate [playground](https://greek-conversion.humanites.fr/playground/)
can be used to inspect presets, conversion losses, scope diagnostics, and
canonical documents in a browser. Its site files are not part of either
published package.

### Updating from `1.0.0-beta.7`

Both ALA-LC presets now render the documented `στʹ` as decimal `6` and
prefix-marked thousands such as `͵α` and `͵αα` as `1000` and `1001`. This
extends the existing decimal numeral policy, which also applies to Greek and
Beta Code output when either preset is selected. To keep alphabetic numeral
marks, override `orthography.numerals` with `"alphabetic"`.

`bnf-core` now uses lowercase Latin `c̄` and `s̄` for marked uppercase stigma and
sampi numerals, preserves its U+2010 hyphen in transliteration, and parses `ch`
as chi ahead of standalone `c` as Byzantine sigma. The ISO 843 Type 1 preset
transliterates the enotikon `‿` as `-`; the new
`orthography.enotikon: "preserve"` override retains the Greek sign in Latin
output. That `-` cannot unambiguously recover the enotikon, and
`convertDetailed()` reports the loss.

The [ALA-LC corpus](docs/ala-lc-conformance-corpus.md) and
[BnF/ISO corpus](docs/preset-conformance-corpus.md) describe the covered
examples and remaining limits.

### Updating from `1.0.0-beta.6`

The `1.0.0-beta.7` package uses the MIT License. Earlier published releases
retain their original AGPL-3.0-or-later license.

`bnf-core` now preserves known smooth breathings on Latin letters, uses a
combining circumflex instead of a tilde, and omits explicit macrons and breves
in transliteration. `iso-843-type-1` now prefixes an initial smooth breathing
with an apostrophe. ISO 843 retains distinct Latin punctuation: Greek question
mark becomes `?`, and ano teleia becomes `;`.

The new orthography fields `smoothBreathing`, `circumflexAccent`, and
`quantityTransliteration` (now `quantity`) can override these behaviors. Strict
bound converters still reject only recognized out-of-scope characters and known
undefined or unresolved preset mappings; inspect `convertDetailed().losses` for
in-scope distinctions lost during conversion. See the
[behavior audit](docs/preset-behavior-audit.md).

### Updating from `1.0.0-beta.4`

The optional `GreekText` facade has been removed. Use `convert()` or
`convertDetailed()` for ordinary calls. To reuse one analysis across several
representations, use `parse()` and `encode()` from the advanced
`@humanities/greek-conversion/document` entry point, as shown under
[reusable parsed documents](#reusable-parsed-documents).

### Updating from `1.0.0-beta.3`

This release is additive: the ordinary conversion functions retain their
`beta.3` behavior. Use `createConverter()` only when an application needs to
extend or restrict the recognized character inventory.

Aliases of built-in letters inherit the complete conversion behavior of the
selected letter. Truly new characters are opaque and guarantee only the direct
forms declared for Greek, Beta Code, and transliteration; they do not acquire
vowel, diacritic, contextual, or numeral rules automatically.

`repertoire` defines an exact character allow-list and `exclude` removes
characters from it. Out-of-scope characters become source-format literals
instead of being discarded. `converter.convertDetailed()` reports them through
the separate `diagnostics` array without setting `lossy` solely because of
literal preservation.

### Updating from `1.0.0-beta.2`

Beta Code ASCII letter case no longer represents Greek letter case. Only a
preceding `*` marks an uppercase Greek grapheme, so uppercase ASCII input such
as `A)/NQRWPOS` now converts to lowercase `ἄνθρωπος`. Canonical output uses
lowercase ASCII by default and places uppercase diacritics between `*` and the
letter, following TLG ordering.

Use `orthography.betaCodeCase: "uppercase"` when an integration requires
uppercase ASCII without changing the represented Greek case. The `tlg-core` and
`perseus` presets select uppercase and lowercase ASCII respectively.
