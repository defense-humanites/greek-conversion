# Guarantees and limits

This document states what every conversion guarantees, what the library
deliberately leaves to the caller, and where each behavior is specified in
detail. The [stability policy](stability.md) states how the version number
protects these behaviors.

## What every conversion guarantees

- **Every format pair converts in both directions.** Greek (`"greek"`), Beta
  Code (`"beta-code"`), and transliteration (`"transliteration"`) are read into
  the same canonical document, letters, case, and diacritics independent of
  any spelling, and written from it. The same rules therefore apply to every
  pair, in either direction.
- **Output is canonical and idempotent.** For fixed formats and options,
  converting the output again with the same options, without `source`,
  changes nothing. This holds for Greek as it is written and printed,
  unless a loss that the first conversion reports has made two spellings
  alike: the tests check it on a corpus of words and passages, for every
  preset, a set of options, and every format pair. It can fail after such
  a loss (under `iso-843-type-2` with `greek.accentuation: "monotonic"`,
  `ή` gives `í`, then `i`), for a form that no such text holds, such as a
  capital inside a word or two breathings on one vowel group, and for a
  text that holds the signs of another format. The
  [exceptions to idempotence](#exceptions-to-idempotence) describe those
  that are known, by their kinds; the list is not closed.
- **A lossless conversion is reversible.** When `convertDetailed()` reports
  `lossy: false`, converting the output back with the same options gives the
  same canonical text, a letter that character options keep out of their
  scope included (see
  [Character extensions](character-extensions.md#restricting-the-repertoire)),
  but for text that one format keeps as a literal and another reads
  ([below](#characters-of-another-format)).
  After a restyle, swap `source` and the other options.
  The [information-loss contract](information-loss.md) lists what each format
  pair and option loses, and the
  [conversion-analysis contract](conversion-analysis.md) describes the report.
- **Unknown characters are preserved.** A character the library does not
  recognize, an unrecognized combining mark included, is copied through as a
  literal, never dropped.
- **The default transliteration is the library's own.** It uses the letters
  of the SBL Handbook of Style (§5.3), which the `sbl-general` preset writes,
  and keeps the accents, iota subscript, diaeresis, and quantity marks that
  the Handbook leaves out. It differs from the preset by one pair of
  letters: `ωυ`, which it writes `ōu`, as the ALA-LC table does, where the
  Handbook's rule gives `ōy`. No preset names it, since no published
  convention defines it.
- **Options are checked.** A misspelled option never falls back to a default.
  An unknown option key, value, or preset, or two values that cannot be
  combined, throws an `OptionError`. It is a `RangeError` that names the option
  (`path`), what it received (`received`), what it accepts (`accepted`), and,
  for a key or value that a release candidate knew, its current spelling
  (`replacement`), an aid that a minor release after `1.0.0` may stop giving
  (see the [stability policy](stability.md#diagnostics-and-errors)). An
  unknown format throws a plain `RangeError`, an option
  group of the wrong type or an input that is not a string a `TypeError`. The
  functions of the `core` entry point take readers, writers, and prepared
  options, which the presets entry point exports and `prepareOptions()`
  returns: given anything else, the name of a format or an object of options
  included, they throw a `TypeError`. The functions of the main and document
  entry points take prepared options in place of options. A copy made by
  spreading them, or prepared options given as `source`, as a group, or as
  character options, throw a `TypeError`, which names the preset to write
  instead.
  `FORMATS` and `CONVERSION_OPTION_VALUES` list everything that is accepted.
  Every option value is plain ASCII. Character options (`characters`) are
  checked the same way: an unknown key, of the group, of an alias, or of a
  custom character, throws an `OptionError`, as does a value outside a known
  set (a scope, an out-of-scope behavior, the letter of an alias, a
  character identifier) or a definition that cannot be used (a duplicate
  identifier, an empty or ambiguous spelling). The functions of the `core`
  and `document` entry points and `resolveConversionOptions()` refuse them:
  character options with an `OptionError`, and options prepared with them
  with a `TypeError`.

The first three properties are checked for every preset and every format pair
on each change, over a corpus of difficult forms
(`tests/invariants_corpus_test.ts`).

## Text that mixes Greek with another language

By default, the library converts the whole string it is given. In a text
that mixes Greek with another language, the punctuation shared by both is
converted as Greek (`;` becomes `?` in transliteration). The letters of the
other language are kept as they are, but reported as `unrepresented-literal`
losses when the target format would read them as Greek, and Beta Code, whose
letters are Latin, writes them in the case of its own letters, as they read
back. A letter with marks that compose with it is written in Beta Code as
the character they make, which reads back as itself (`Valéry` gives `valéry`,
whose `é` stays a letter of French, where `e` and an acute would read back as
an epsilon and a mark):

```ts
import { convertDetailed } from "@humanities/greek-conversion";

const mixed = convertDetailed(
  "Voir λόγος ; cf. ψυχή.",
  "greek",
  "transliteration",
);

mixed.output; // → Voir lógos ? cf. psychḗ.
mixed.lossy; // → true
[...new Set(mixed.losses.map((loss) => loss.code))];
// → ["unrepresented-literal"]
```

Filter the losses by `code` to keep those about the Greek, or convert the
Greek passages only ([below](#the-greek-passages-of-a-text)). The same code reports the few literals of the Greek
itself that a target cannot keep, such as a parenthesis before a digit in
Beta Code (see
[Information loss](information-loss.md#canonical-spelling-and-unicode)).

A letter that a reader keeps as text next to Greek letters is a letter of
their word, as is a letter that the transliteration reader does not read: a
digitized text that writes a Latin `K` for a Greek one keeps its word whole.
A sigma before such a letter is medial, and title case capitalizes the
first letter of the word only (`Kαζάρμα`): an apostrophe after such a letter
starts no word (`l’ἀνήρ`). Monotonic accentuation keeps the accent of a word
whose syllables it cannot count, a monosyllable included (`Kαί`), and a
breathing on a vowel after such a letter is a coronis (`Oἰκία`, with a Latin
`O`). A letter of another script, such as a Chinese character, is
no letter of the Greek word that it touches.

### The Greek passages of a text

`convertGreekPassages()` converts the Greek passages of a text, and copies
the rest as it is, code unit by code unit. The source is Greek: in Beta Code
and transliteration, Latin letters are the Greek text. The rules of the
conversion see the whole text, as they would in a conversion of the whole
text: before the period of `Θ.`, the capital is an initial.
`convertGreekPassagesDetailed()` adds the losses and the spans of
`convertDetailed()`.

```ts
import { convertGreekPassagesDetailed } from "@humanities/greek-conversion";

const passages = convertGreekPassagesDetailed(
  "Voir ϐίϐλος ; cf. ψυχή.",
  "transliteration",
);

passages.output; // → Voir bíblos ; cf. psychḗ.
passages.losses.map((loss) => loss.code);
// → ["removed-glyph-variant","removed-glyph-variant"]
```

The library does not guess what belongs to the Greek, and converts only what
does without doubt:

- **Greek letters and their marks**, and the signs that only Greek uses, by
  their code points: the Greek question mark (U+037E), the ano teleia
  (U+0387), the koronis (U+1FBD), the spacing breathings and accents, and the
  keraiai (U+0374 and U+0375), with U+02B9, which normalization makes of the
  right keraia, after Greek letters.
- **The punctuation that Greek shares** with other scripts is copied, glued
  to a Greek word or not: `;`, `?`, the middle dot `·` (U+00B7), `:`, `'`, `’`,
  and `-`. In `see λόγος; also`, `;` is English; in `λογο·τέχνης`, the
  middle dot separates the elements of a word, as the Bailly writes them. A
  Greek passage typed with the shared signs is converted as a whole, with
  `convert()`, by the application that knows it is Greek. Normalization
  turns the Greek question mark and ano teleia into the shared signs: in a
  text normalized before the conversion, they are copied, which leaves the
  output incomplete, not wrong.
- **The options apply to the passages only**: letter case, the Unicode form
  of Greek output, its Greek punctuation scalars. Whitespace is never Greek,
  and is copied: `text.whitespace: "collapse"` has nothing to collapse.

The passages are converted as their letters are, wherever they are: a Greek
letter in another language (`β-carotène`, `π`, a siglum) is converted too.
`convertGreekPassagesDetailed()` reads back the Greek passages of the
output, and reports no loss for the text copied, whose spans in the output
are those in the input, moved. Into Greek, the passages are normalized in
the style of the options. With character options, the passages are
converted with their characters and scope, and their Greek spellings belong
to them, whatever characters they are made of.

### Characters of another format

Each reader reads its own format, and keeps the rest as literals: Greek
characters in Beta Code or transliteration, Latin letters in Greek, the
Latin letters that transliteration does not read (an `h` on its own, or `c`
by default), and in Beta Code the Unicode combining marks, which are not
Beta Code. A writer copies those literals, and a reader of the target format
may then read them: `ϗ` in a Beta Code source is a literal, which Greek
output copies, and which Greek reads as `και`, as it reads a middle dot as
the ano teleia (see
[Punctuation and numerals](punctuation-and-numerals.md#consequences)), and
Beta Code reads a Latin letter as a Greek one: under ALA-LC, whose numerals
are decimal, `hʹ` in transliteration gives `h#` in Beta Code, which reads
back as the numeral 8. Converting such output again may change it, and `convertDetailed()`
reports the loss of the literal (`unrepresented-literal`), but not in every
case: under decimal numerals (`numerals: "decimal"`), a TLG code that Beta
Code does not know, a `#` and digits, right after a keraia (`a##21`) is
copied into Greek or transliteration as text without a reported loss, and
the letter of the keraia reads back there as a number (`αʹ#21` gives
`1#21`). Type `#1532` in
Beta Code, and `kai` in transliteration, or the accent's own code (`a/`)
rather than U+0301. A combining mark typed on a sign that a reader reads as
a mark goes with it: in transliteration, the acute after the koronis of
`YO᾽́A` is the omicron's, as the koronis is. The breathings and accents that older editions print
before a capital, as signs of their own (U+1FBF, U+1FFE, and their compounds
with an accent), and the tonos that typewriters and ISO 8859-7 put before
one (U+0384), are the exception: every reader reads them, as the capital's
at the start of a word (`῾Ρωμαῖοι` is `Ῥωμαῖοι`, `΄Ελληνας` `Έλληνας`).

## Exceptions to idempotence

Converting the output again changes it in the cases below. They are the
exceptions that are known, given as examples of their kinds: other forms of
the same kinds may behave alike. Most are forms that ordinary Greek text
does not hold; those that it holds follow a loss that `convertDetailed()`
reports at the first conversion (`ή` and `πραΰς` below). Output that is not
idempotent for text as it is written, after a conversion that reports no
loss, is a defect, which a patch release corrects (see the
[stability policy](stability.md#corrections-patch)).

Their kinds:

- **the signs of another format** in the source, which the output keeps and
  the next conversion reads;
- **a spelling that another letter also has**, once a loss has made the two
  alike: the second conversion reads the other letter;
- **a form that `validateDocument()` rejects**, or that Greek does not
  write, such as two breathings on one vowel group or a capital inside a
  word;
- **a rule that acts once on a run** that it could act on again;
- **letters that character options keep** out of their scope.

The cases:

- the text of another format that a source may hold
  ([above](#characters-of-another-format));
- a letter written as a TLG code before a digit in Beta Code (see
  [Information loss](information-loss.md#canonical-spelling-and-unicode));
- the case of a capital spelled with several Latin letters, which follows
  the letters and words around it, when one of them reads back otherwise
  after a loss (under `bnf-ancient`, an acute on a consonant reads back as
  a keraia: `Λ́Θ` gives `ĹTH`, then `ĹTh`);
- a smooth breathing that ends a word on a consonant, read from Beta Code or
  transliteration and written in Greek, where it reads back as an
  apostrophe, a loss that the conversion reports (`(qeos)` gives `(θεος̓`,
  then `(θεος’`; a parenthesis is `[1` or `]1` in Beta Code);
- letters that character options keep out of their scope, in the cases that
  [Character extensions](character-extensions.md#restricting-the-repertoire)
  lists, frequent between Beta Code and transliteration;
- a capital rho that starts a word, or the second rho of a pair that a cut
  word separates, with a smooth breathing, which transliteration leaves out
  by default: read back without a breathing, it takes the `h` that Greek orthography gives it (`Ρ̓ᾶρος` gives `Rãros`, then
  `Rhãros`);
- a vowel with both a coronis and a breathing or an upsilon with an iota
  subscript, which `validateDocument()` rejects (under `iso-843-type-2`,
  `KA᾽̔to` gives `KHa’to`, then `KHA’to`);
- monotonic accentuation with a transliteration that writes eta and omega
  without a length mark (`longVowels: "omit"`, as `iso-843-type-2` does),
  where a word read back with an iota or an omicron may be a monosyllable,
  whose accent goes (`ή` gives `í`, then `i`);
- monotonic accentuation with the diaeresis removed, on a hiatus: without
  its diaeresis, the word reads back as a diphthong, perhaps of one
  syllable, whose accent goes (with `greek.accentuation: "monotonic"` and
  `diacritics.diaeresis: "remove"`, `πραΰς` gives `πραύς`, then `πραυς`);
- dental assimilation (`greek.dentalSigma: "assimilate"`) on a run of
  dentals before a sigma, which a conversion assimilates one at a time
  (`ττσ` gives `τσ`, then `σ`);
- the right keraia written as an acute (`keraia: "acute-comma"`, as
  `bnf-ancient` does) after a word with an accent, under monotonic
  accentuation: its acute reads back as a second accent, which monotonic
  accentuation removes (under `bnf-ancient` with
  `accentuation: "monotonic"`, `λόγοιʹ` gives `lógoí`, then `lógoi`);
- a coronis written as an apostrophe in a numeral, under decimal
  numerals: it reads back as punctuation, after which the letters before
  it are a number (under `iso-843-type-2` with `numerals: "decimal"`,
  `͵αἀʹ` gives `͵aa’ʹ`, then `1001’ʹ`);
- letters that make no numeral, but that a transliteration makes one of,
  writing eta or omega like another letter, or nu before a velar like
  gamma, under decimal numerals: they stay letters, which read back as a
  number (under `iso-843-type-2` with `numerals: "decimal"`, `ηαʹ` gives
  `iaʹ`, then `11`, and `͵νγ` gives `͵ng`, then `3003`);
- a combining mark that no reader knows, on a vowel whose coronis
  transliteration writes as an apostrophe: the mark follows the
  apostrophe, and an elision after it then reads back as the start of a
  word, which title case capitalizes (under `iso-843-type-1` with
  `letterCase: "title"`, `κἀ̇’ψ` gives `Ka’̇’ps`, then `Ka’̇’Ps`);
- under `transliteration.upsilon: "y-with-ou-v-f"`, an accented upsilon
  written `y` in a numeral with a rough breathing that does not read back
  as a numeral: the output reads back as a diphthong (under
  `iso-843-type-2`, `εὕὦʹ` gives `ehýô’ʹ`, then `hévô’ʹ`), and, under
  `bnf-ancient` with decimal numerals, the keraia after the `f` of such an
  upsilon, whose acute reads back on it (`afʹa` gives `af́a`, which reads
  back otherwise);
- under that upsilon option and `sbl-general`, a diaeresis on the vowel
  before `f`, which makes no diphthong, with a quantity after the `f`
  (`äf̄` gives `af̄`, then `af`), and a literal `v` in Beta Code after a
  numeral (`͵afv`, from that transliteration with `numerals: "decimal"`,
  gives `#22auv`, then `1406`);
- under that upsilon option, an accent typed after its `v` or `f`, which
  the writer writes on the vowel before and the reader leaves as a
  literal (`ef́̄`, from transliteration, gives `εὔ̄` in Greek, then `εῡ̓́`),
  and such an upsilon with two breathings, which `validateDocument()`
  rejects (`αὐ̔τ` gives `haf̓t`);
- under `transliteration.keraia: "acute-comma"`, as `bnf-ancient` writes
  it, a combining mark typed on a keraia, which the acute of the keraia
  takes onto its letter, where it reads back as the letter's, or an
  overline on a vowel before a keraia, after which the acute of the keraia
  reads back as the vowel's accent (under `bnf-ancient`, `αʹ́ 1` gives
  `á́ 1`, then `á 1`, `γʹ̔` gives `ǵ̔`, then `hǵ`, and `α̅ʹ` gives `a̅́`,
  then `á̅`; with `numerals: "decimal"`, `αʹ̔βʹ` gives `á̔2`, then
  `há2`);
- under that keraia option and monotonic accentuation, a thousands sign
  before accented letters that make no numeral: written as a comma, it
  reads back as punctuation, and a monosyllable after it loses its accent
  (under `bnf-ancient` with `accentuation: "monotonic"`, `͵ά` gives `,á`,
  then `,a`);
- a nu between a gamma and a letter before which transliteration writes
  gamma `n` (by default gamma, kappa, xi, and chi): the nu, written `n`,
  reads back as a nasal gamma, before which the first gamma is written `n`
  too (`γνγ` gives `gng`, then `nng`, and `γνκ` gives `gnk`, then `nnk`);
- a Latin `h` after a rho in transliteration, with a mark between them that
  the options remove (the quantity under `bnf-ancient` and ISO 843, the
  marks that ALA-LC leaves out): without the mark, the `h` reads back as
  the rough breathing of the rho, which the options may write otherwise
  (under `bnf-ancient`, `ar̄h̄` gives `arh̄`, then `arh`; under
  `ala-lc-ancient`, `ar̄hr` gives `arhr`, then `arhrh`);
- under `transliteration.quantity: "omit"` (`bnf-ancient`, ISO 843), a
  sampi after a pi: its spelling `s̄` reads back with the `p` as a psi
  with a macron, which the options leave out (`πϡ` gives `ps̄`, then
  `ps`);
- under `transliteration.upsilon: "y-with-ou-v-f"` and
  `longVowels: "omit"`, a rho that writes its `h` before an omega and an
  upsilon that each carry a rough breathing, which Greek does not write:
  the omega reads back as an omicron, and the upsilon after it is written
  with a diaeresis (`ῥὡὑ` gives `rhhohy`, then `rhhoÿ`);
- under `greek.iotaSubscript: "adscript"`, or `"capital-adscript"` after a
  capital, and decimal numerals, letters that make a numeral once the iota
  is written beside its vowel (`ῳαʹ` gives `ωιαʹ`, then `811`), as a
  transliteration may make one (above);
- under `greek.finalSigma: "contextual"`, a sigma before the tonos typed
  for a keraia (`΄`, U+0384), which reads as a keraia after `ς` and as a
  tonos after `σ`: the sigma is written `σ` before the keraia and `ς`
  before the tonos, so that each conversion turns one into the other
  (`ἰς΄` gives `ἰσ΄`, then `ἰς΄`; with
  `diacritics.smoothBreathing: "remove"`, `ἰς΄` gives `ισ΄`, then `ις΄`,
  a stigma);
- two vowels at the start of a word that each carry a smooth breathing,
  under `diacritics.smoothBreathing: "remove"`: the breathing of the first
  goes, and the second, which then belongs to a diphthong, goes at the
  next conversion (`ἀἰ` gives `αἰ`, then `αι`);
- a vowel after a left keraia, then an upsilon with a rough breathing,
  then an iota, a form that no numeral has: the `h` is written before the
  upsilon, as in a numeral, and read on the iota, before which it is
  then written (under `iso-843-type-1`, `͵ηὑι` gives `͵īhyi`, then
  `͵īyhi`; under `sbl-general`, `͵ωὑι` gives `͵ōhyi`, then `͵ōyhi`);
- a pi or a kappa before a sigma, whose two letters transliteration writes
  as it writes psi or, under `xi: "ks"`, xi, a loss that it reports: the
  pair reads back as that letter, which a capital, a mark, or a numeral
  then shows (`λάμπΣα` gives `lámpSa`, then `lámpsa`; under
  `ala-lc-ancient`, `͵ηπσ` gives `͵ēps`, then `8700`).

## What the library does not do

- **It does not infer what the text does not write.** The missing rough
  breathing of a vowel, an iota adscript, or anything else that requires a
  dictionary or knowledge of the language is not supplied. The one breathing
  that transliteration supplies is that of a rho which Greek orthography
  always aspirates: the second of a pair, and a capital that starts a word,
  which capitals leave unmarked (`rho: "contextual"`); a smooth breathing
  written on such a capital is followed (`Ρ̓ᾶρος` → `Rãros`). A lowercase rho
  without a breathing keeps `r`: in a text that writes the breathings it is
  part of a word (a syllable, an ending, a word cut at the end of a line),
  and in a monotonic one it has none. The
  [preset behavior audit](preset-behavior-audit.md) lists, for each standard,
  the rules that depend on such knowledge.
- **It does not claim complete conformance to a standard.** Each preset states
  its references, its coverage (`complete` or `partial`), and what it does
  not implement, in the
  [preset reference](presets.md) and at run time (`getPresetMetadata()`).
- **It does not separate languages**, as described above.
- **It does not lay out text.** Letter shapes, uncial ones included, are a
  matter of font, and removing the spaces between words is left to the
  caller.
- **It does not bound the time of a letter with thousands of marks.** The
  time of a conversion grows with the length of its text, but with the
  square of the number of combining marks on one letter, which no text has
  by the thousand. `convertDetailed()` pairs each mark of the source with
  the output, and takes seconds for 3,000 marks when it writes Greek from
  Beta Code or transliteration, or transliteration from Beta Code (1 to
  4 s, by the marks, on one core of a cloud server), where `convert()`
  takes milliseconds. The normalization that every
  conversion applies (`String.prototype.normalize()`) grows in the same
  way, and takes `convert()` seconds too from some tens of thousands of
  marks (about a second for 30,000). Limit the length of untrusted input
  accordingly, or the number of marks on one letter.

## What the engine covers

Polytonic and monotonic accentuation, diphthongs, hiatus, breathings in
context, crasis and coronis, elision, letter forms (sigma, beta, and the symbol
forms), archaic letters, Greek punctuation, and marked alphabetic numerals.

## Where each behavior is specified

| Topic                                              | Document                                                                                              |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Options, functions, and types                      | The API documentation (TSDoc of the exported declarations)                                            |
| Options, their values, defaults, and presets       | [Options](options.md)                                                                                 |
| Presets and their exact options                    | [Presets](presets.md)                                                                                 |
| Loss by format pair and option                     | [Information loss](information-loss.md)                                                               |
| Detailed results, positions, and spans             | [Conversion analysis](conversion-analysis.md)                                                         |
| Accentuation, letter forms, and Unicode output     | [Greek output](greek-unicode.md)                                                                      |
| Punctuation and alphabetic numerals                | [Punctuation and numerals](punctuation-and-numerals.md)                                               |
| Custom characters and repertoires                  | [Character extensions](character-extensions.md)                                                       |
| The canonical document and its validation          | [Document API](document-api.md) and [Validation](validation.md)                                       |
| What the version number protects, and reading rules | [Stability policy](stability.md)                                                                      |
