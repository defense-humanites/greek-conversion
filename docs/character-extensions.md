# Character extensions and repertoires

The conversion functions use a closed, standards-oriented Greek alphabet.
Their character options, the `characters` group of the options, add input
spellings and characters with direct mappings, or restrict the characters
converted: to a list, or to the scope of a preset.

| Option       | Value                                                                                                                                           |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `aliases`    | Other spellings of built-in letters ([aliases](#aliases-of-built-in-letters))                                                                   |
| `custom`     | Characters of one's own, with their form in each format ([custom characters](#opaque-custom-characters))                                        |
| `repertoire` | The characters converted, as an allow-list ([restricting the repertoire](#restricting-the-repertoire))                                          |
| `exclude`    | Characters left out of the repertoire                                                                                                           |
| `scope`      | `"library"` (default): every character of the library; `"preset"`: the characters of the preset of the options ([preset scope](#preset-scope)) |
| `outOfScope` | `"preserve"` (default): a character out of scope is kept as it was written; `"reject"`: the text is rejected                                    |

The group is taken by `convert()`, `reencode()`, `convertDetailed()`,
`convertGreekPassages()`, `convertGreekPassagesDetailed()`, and
`prepareOptions()` of the main entry point, and applies to reading and
writing alike: `source.characters` is refused. The functions of the `./core`
and `./document` entry points, and `resolveConversionOptions()`, refuse it,
and options prepared with it: they do not bring what converts it into a
bundle.

Character options are checked as the other options are. An unknown key
throws an `OptionError`, whose `path` names it (`characters.exclude`,
`characters.aliases[0].spellings`,
`characters.custom[0].forms.greek.lowercase`) and whose `accepted` lists the
keys allowed there. So does a value outside a known set: a scope, an
out-of-scope behavior, the letter of an alias
(`characters.aliases[0].letter`), or an identifier of `repertoire` or
`exclude` that names no character (`characters.exclude[1]`), whose
`accepted` lists the identifiers known, built in and custom. So does a
definition of the right type that cannot be used, whose `path` names the
value and whose `accepted` is empty: an alias without spellings
(`characters.aliases[0].spellings`), an empty, duplicate, or built-in
identifier (`characters.custom[0].id`), an empty or ambiguous spelling, or a
spelling that already has a meaning without `override`
(`characters.custom[0].forms.greek.uppercase`). A list, a definition, or a
field of the wrong type throws a `TypeError`.

A conversion with character options first makes what it looks for in the
text, from the definitions: a few microseconds, more with many of them. To
convert many texts with the same character options, prepare them once with
`prepareOptions()`, which checks them and makes it once.

## Aliases of built-in letters

An alias supplies another source spelling for an existing semantic letter:

```ts
import { convert, reencode } from "@humanities/greek-conversion";

const thorn = {
  characters: {
    aliases: [{
      letter: "theta",
      format: "transliteration",
      spellings: ["þ"],
    }],
  },
} as const;

convert("þeós", "transliteration", "greek", thorn); // → θεός
reencode("þeós", "transliteration", thorn); // → theós
```

`reencode()` writes the text again in its format: here it replaces the alias
with the canonical spelling.

The alias is replaced by the canonical source-format spelling before parsing.
It therefore receives the ordinary case, diacritic, context, validation, and
information-loss behavior of the selected built-in letter.

Aliases are matched longest first. Empty and ambiguous spellings are
refused. A spelling already understood by the parser requires
`override: true`, making the change of meaning explicit.

## Opaque custom characters

A custom character declares a stable identifier and one lowercase plus an
optional uppercase spelling in every format:

```ts
import { convert, prepareOptions } from "@humanities/greek-conversion";

const san = prepareOptions({
  characters: {
    custom: [{
      id: "san",
      forms: {
        greek: { lowercase: "ϻ", uppercase: "Ϻ" },
        "beta-code": { lowercase: "#9", uppercase: "*#9" },
        transliteration: { lowercase: "š", uppercase: "Š" },
      },
      override: true,
    }],
  },
});

convert("ϻαν Ϻ", "greek", "transliteration", san); // → šan Š
convert("ϻαν Ϻ", "greek", "beta-code", san); // → #9an *#9
```

Custom characters are opaque inside the Greek engine. The library guarantees
direct mapping, declared case, and stable round trips when the supplied forms
are unambiguous. The definitions are copied when the options are prepared, or
at each conversion: changing them afterwards changes nothing. It does not infer that a custom
character:

- is a vowel or consonant;
- accepts Greek diacritics;
- participates in a diphthong, dental assimilation, aspiration, or digraph;
- has an alphabetic-numeral value;
- belongs to any bundled preset.

The lowercase or uppercase form is selected from the semantic case recognized in
the source. General output options such as `text.letterCase` and `betaCode.case`
do not rewrite opaque forms; declare the exact forms required by the custom
profile. Beta Code input remains ASCII-case-insensitive, and `*` remains the
only semantic uppercase marker.

### Word context

A custom character stands for one letter of its word. The current
implementation still treats it as a word boundary for the built-in letters
around it: a sigma before it takes its final form, a vowel after it can
receive an inferred smooth breathing, and a capital spelled with several Latin
letters next to it is written with its first letter only in capitals (`ΘϷΑ` →
`ThShA` for a custom `Ϸ` → `Sh`). These are limitations, not guarantees. A
`1.x` release may let custom characters take part in their word, and such
output would then change as a correction.

The same applies to the case of a custom form. Among capitals, a multi-letter
uppercase form may then be written in full capitals, as built-in letters are
(`THSHA`): the `toUpperCase()` of the declared uppercase form, with the Greek
locale for Greek forms, and that spelling will be read back. Declare forms
that each represent one letter: for a form made of several words, or
containing spaces or punctuation, no case or word behavior is guaranteed.

Use an alias when a new spelling is semantically a known Greek letter. Use a
custom character only when it represents a genuinely distinct inventory item.

The implementation reserves private-use Unicode scalars internally while a
conversion is running. Supplying one of those scalars as input is rejected
instead of risking silent corruption.

## Greek passages

With character options, `convertGreekPassages()` and
`convertGreekPassagesDetailed()` convert the Greek passages of a text in
another language with their characters and scope, and copy the rest. The
Greek spellings of the options, those of their aliases and custom
characters, belong to the passages, whatever characters they are made of:

```ts
import { convertGreekPassages } from "@humanities/greek-conversion";

convertGreekPassages("voir 𝟋άναξ ;", "transliteration", {
  characters: {
    aliases: [{ letter: "digamma", format: "greek", spellings: ["𝟋"] }],
  },
});
// → voir wánax ;
```

The mathematical digamma `𝟋` (U+1D7CB) is outside the Greek blocks: without
the alias, it would be copied with the French around it.

## Restricting the repertoire

`repertoire` is an exact allow-list. Omitting it enables all built-in and
custom characters. `exclude` is applied afterwards and always wins:

```ts
import { convert } from "@humanities/greek-conversion";

const san = {
  id: "san",
  forms: {
    greek: { lowercase: "ϻ" },
    "beta-code": { lowercase: "#9" },
    transliteration: { lowercase: "š" },
  },
  override: true,
};

// Gamma is outside the allow-list, and san is excluded from it.
convert("αβγϻ", "greek", "transliteration", {
  characters: {
    custom: [san],
    repertoire: ["alpha", "beta", "san"],
    exclude: ["san"],
  },
});
// → abγϻ
```

The policy is semantic rather than graphical. Excluding `stigma` applies to
its Greek, Beta Code, and transliterated spellings. An out-of-scope letter is
kept as the source writes it in its word:

- from Greek or Beta Code, in that format's canonical spelling, which notes
  every mark and shape the source can note: a final sigma stays final, a
  lunate sigma stays lunate, and Beta Code is written in lowercase, with `*`
  for a capital, whatever the conversion's `betaCode` options, which only
  shape the converted text. A letter of a sign for
  several letters is written alone (`ϗ`, with iota out of scope, gives
  `kaι`), and a letter overlined in Beta Code in an overline of its own
  (`<i#2>`, with stigma out of scope, gives `i̅<#2>`). A mark that the
  reader does not know stays after it as a literal, once, though Unicode
  writes it in one cluster with the letter's own marks (`ἅ̇`, with alpha
  out of scope);
- from transliteration, copied from the source as it was read (with
  `source`, when the options give one), since a transliteration's spelling
  depends on options that can leave marks out: the `n` of `ng` stays `n`, and
  a macron or a coronis stays. After a restyle, the output's style may read
  that spelling otherwise, and `convertDetailed()` reports it: with phi out
  of scope, `phílos` restyled under `phi: "f"` keeps `ph`, which that style
  reads as pi and a rough breathing.

The options that shape the converted text, `diacritics`, `greek`, `betaCode`,
and `transliteration`, do not reach it, except the Unicode form of Greek
output (`greek.composition` and `greek.acute`), which applies to the whole
output. The transformations of the whole text (`text`) do: its case follows
`text.letterCase`, and under `numerals: "decimal"` a numeral it belongs to is
written as one number. A matched custom form retains its registered spelling.
The target may consequently contain a deliberate source-format fragment:

```ts
import { convert } from "@humanities/greek-conversion";

convert("λόγος σῶμα", "greek", "transliteration", {
  text: { letterCase: "title" },
  characters: { exclude: ["sigma"] },
});
// → Lógoς Σō̃ma
```

A kept letter is a letter of its word, so the letters around it keep their
place in it: `σο`, with omicron out of scope, keeps its medial sigma, title
case capitalizes the first letter of the word only, and a capital next to a
kept capital is among capitals (`ΘΕΟΣ`, with epsilon out of scope, gives
`THΕOS`). No rule reads which letter it is, though:

- A letter whose spelling depends on its neighbour is written as if the kept
  letter were not a Greek letter. With alpha out of scope, the upsilon of
  `αὐτόν` is transliterated `y` (`αytón`). With kappa out of scope, the gamma
  of `ἀνάγκη` is `g` (`anágκē`).
- Monotonic accentuation leaves the accent of a word that contains a kept
  letter, whose syllables it cannot count.
- A kept letter is not aspirated before a rough breathing: `ἀπ’ οὗ`, with pi
  out of scope, keeps its `π`, which Greek output writes `φ` under
  `elidedStop: "aspirate"`.
- Transliteration writes the `h` of a diphthong with a rough breathing
  before both vowels. The `h` goes with the vowel that has the breathing:
  `hoi`, with iota out of scope, gives `οhi` in Greek.
- A letter whose spelling the reader shares with a neighbour, as the two
  letters of a modern digraph do (`b` for μπ), is written alone, as it was
  read.
- A spacing breathing or tonos (`΄`) before a kept capital that could carry
  it, a vowel or a rho, at the start of a word, is written with a zero-width
  non-joiner (U+200C) after it, as before a capital that cannot carry it,
  since the writer cannot tell whether the kept spelling would take it: the
  sign stays apart when the output is read again (`῾ά` or `΄ά`, with alpha
  out of scope, in capitals). Before a kept capital that could not carry it,
  a consonant other than rho or a vowel or rho that the sign does not suit,
  which no reader joins it to, the sign is written as it is (`΄Ϡ` in the
  scope of `iso-843-type-1`).

Read again, a kept letter is a letter that the reader of the target keeps as
text, which is also a letter of its word (see
[Guarantees](guarantees.md#text-that-mixes-greek-with-another-language)):
the rules around it decide again what they decided. With alpha out of scope,
`σα` gives `sα` in Beta Code, which reads back as `σα`, and `έα`, in
monotonic Beta Code, keeps its accent: `e/α`. A second conversion still
reads otherwise:

- the spelling of a kept letter in its source format, its case, marks, and
  codes included, which the target reads as its own characters: `a+`, from
  Beta Code with alpha out of scope, gives `a+` in Greek, whose `+` reads
  back as a plus sign (`a%7` in Beta Code), a letter that Beta Code writes as
  a TLG code keeps the code, which no other format reads as that letter
  (`#2a`, with stigma out of scope, gives `#2α` in Greek, whose `#2` reads
  back as text, `%1012a` in Beta Code; so does a yot, `#401`), and `1’a`,
  under ISO 843, gives `1’a`, whose apostrophe transliteration writes again
  as a modifier letter (`1ʼa`), lest it read back as a smooth breathing;
- a kept letter in the target's own format, which reads back as that letter:
  with sigma out of scope, a `Σ` kept in Greek output is a sigma, which can
  begin a numeral under decimal numerals (`ΣΤ΄`);
- a kept letter of transliteration in Beta Code output, or the reverse,
  which the target reads as one of its own letters: Beta Code reads no case,
  and with iota out of scope, transliteration `Ia` gives `Ia` in Beta Code,
  and `ia` when converted again. Between these two formats, whose letters
  are both Latin, this is frequent. So is a sign of the kept spelling that
  the target writes otherwise: with eta out of scope, transliteration `᾿Ē`
  gives `᾿Ē` in Beta Code, whose spacing breathing Beta Code writes `%30`
  when converted again;
- under decimal numerals, a numeral after a kept letter whose combining mark
  the target reads apart: `μὰςʹ`, with alpha out of scope, gives `mὰsʹ` in
  transliteration, whose `sʹ` reads back as the numeral 200; and a chain of
  numerals after a letter kept as its Beta Code, which ends with a digit,
  and a combining mark: with stigma out of scope, `#2̅a#b#` gives `#2̅αʹβʹ`
  in Greek, whose code the target reads as text that ends with a digit,
  before the numerals, so that they convert again as `#2̅αʹ2`; and a numeral
  after a kept letter and a vowel whose smooth breathing the output writes
  as an apostrophe, which the target reads as punctuation after a kept
  letter: in the scope of `iso-843-type-2`, `ϟἀσʹ` gives `ϟa’sʹ`, whose `sʹ`
  reads back as the numeral 200.

`convertDetailed()` reports a kept letter whose output does not convert back
to its spelling in the source as a literal that the target does not
represent (`unrepresented-literal`). It reports so the kept letters with
marks of a conversion that would otherwise be lossless, when the output does
not convert back as a whole. A conversion that it reports as lossless
therefore converts back to its source, as the [guarantees](guarantees.md)
say, but for a restyled transliteration under decimal numerals, when a kept
letter that the output reads back alone as itself reads otherwise beside
the letter before it, in a chain of numerals that stays letters: from
`iso-843-type-1` to `ala-lc-modern-monotonic`, with iota out of scope,
`aʹ͵wui` gives `aʹ͵wyi`, whose `yi` `ala-lc-modern-monotonic` reads back as
upsilon and iota with a diaeresis, which is no numeral for
`iso-843-type-1`: restyled back, the output gives `1͵wyi`.

`convertDetailed()` keeps scope diagnostics separate from conversion losses:

```ts
import { convertDetailed } from "@humanities/greek-conversion";

const result = convertDetailed("ἀϛβ", "greek", "transliteration", {
  characters: { exclude: ["stigma"] },
});

result.output; // → aϛb
result.lossy; // → false
result.diagnostics[0].code; // → out-of-scope-character
// In UTF-16 code units of the input.
result.diagnostics[0].offset; // → 1
```

Each diagnostic carries the `index` of its token in the source document as
the conversion prepared it, the document that `losses` and `spans` index as
well (a custom form preserved as several literals is reported at the first
of them), and the `offset` and `length` of the character's spelling in the input
as supplied, whether the spelling is built in, an alias, or a custom form.
The result's `losses` and `spans` follow the
[conversion-analysis contract](conversion-analysis.md#positions). Without
character options, `diagnostics` is empty.

Keeping a letter is not information loss, so it does not set `lossy`.
For strict processing, select rejection (`outOfScope: "reject"`):

```ts
import {
  CharacterScopeError,
  convert,
  prepareOptions,
} from "@humanities/greek-conversion";

const strict = prepareOptions({
  preset: "perseus",
  characters: { scope: "preset", outOfScope: "reject" },
});

try {
  convert("αϝ", "greek", "beta-code", strict);
} catch (error) {
  if (!(error instanceof CharacterScopeError)) throw error;
  error.message; // → Conversion rejected: 1 out-of-scope character.
  error.diagnostics.map(({ code, index }) => [code, index]);
  // → [["out-of-scope-character",1]]
}
```

Every conversion function rejects the entire input when a
recognized character falls outside the effective repertoire or has a known
undefined or unresolved mapping in the target preset. The error contains
every such occurrence, with the same source token indices as
`convertDetailed().diagnostics` in preservation mode. Unknown literals remain
literal: strict mode checks recognized characters, not arbitrary text.

Rejection needs a scope narrower than the library's: `scope: "preset"`, a
`repertoire`, or an `exclude`. Without one, every recognized character is
in scope, and nothing is rejected: a preset named with
`outOfScope: "reject"`, but without `scope: "preset"`, is a style alone, and
holds the text to none of its characters.

Rejection checks a recognized character against the effective repertoire
and the known missing mappings of the preset whose scope the options hold
the text to, for the target. It does not guarantee a reversible or fully
standards-conformant conversion. For example, strict options in the scope of
a BnF preset accept `αʹ` and emit `á`, whose numeral mark
cannot be recovered reliably. This can have `lossy: true` without scope
diagnostics. Check `convertDetailed().losses` independently when these
distinctions matter. See the [preset behavior audit](preset-behavior-audit.md)
for other rules that require contextual information.

## Preset scope

A preset named in the options is its options alone: it holds the text to no
scope. `scope: "preset"` also holds it to the characters of that preset, as
the audit establishes them:

```ts
import { convert } from "@humanities/greek-conversion";

convert("Ἄνθρωπος ϝ", "greek", "beta-code", {
  preset: "perseus",
  characters: { scope: "preset" },
});
// → *)/anqrwpos ϝ
```

Here digamma is recognized but preserved because it is outside the Perseus
subset. `convertDetailed()` reports it as `out-of-scope-character`. Set
`outOfScope: "reject"` to reject it instead. The other options refine the
preset as usual, and the scope stays that of the preset named. The input is
the exception: `source` describes how it is written, may name another
preset, and is resolved on its own, so that `source: {}` reads the default
style, not the preset's. `scope: "preset"` without a preset in the options
throws an `OptionError`.

ALA-LC boundaries are context-sensitive. For example, in the scope of modern
ALA-LC, unmarked stigma is preserved, but `ϛʹ` is accepted as the alphabetic
numeral 6. ISO 843 includes stigma, koppa, and sampi in its Greek source
inventory but does not define their Type 1 transliterations. In the scope of
ISO 843, `undefined-preset-mapping` is reported when transliterating them, or
reading the library's spellings of them (`c̄`, `q`, `s̄`) from a
transliteration; for archaic koppa it
reports `unresolved-preset-mapping` because the single koppa named in the
standard cannot be assigned unambiguously to the engine's two forms. In
preservation mode, written in a transliteration they remain Greek text, and
read from one their spellings are kept as written, so that the text converts
back to them; in Beta Code output, a kept Latin spelling is reported as a
loss (`unrepresented-literal`). Strict mode rejects them either way. Under
`text.numerals: "decimal"`, a numeral written as a number still converts
(`ϡʹ` → `900`, `͵ϛϛ` → `6006`); one that decimal numerals leave as letters
(`͵ϡ`) is reported and kept as under alphabetic numerals. Conversions between Greek and
Beta Code, and conversions that name the preset in their options without its
scope, retain the engine's behavior.

Adding an alias or custom character never expands the documented scope of a
preset. A custom character added in the scope of a preset is allowed as an
explicit application extension, but no preset guarantees apply to its
mapping. `repertoire` and `exclude` can restrict built-in and custom characters
further; they never override a preset exclusion.
