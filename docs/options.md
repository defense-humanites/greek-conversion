# Conversion options

Every conversion function takes the same `ConversionOptions`; those of the
`core` and `document` entry points take `StyleOptions`, the same options
without `characters`. This document lists each option with its values, its
default, an example of what each value writes, and the presets that select
it.

Options come in five groups, named after what they describe: `transliteration`
is the Latin writing system, `greek` the Greek one, `betaCode` the Beta Code
conventions, `text` the transformations of the whole text, and `diacritics`
which classes of marks are kept. Three more keys stand beside the groups:

- `preset` names a [preset](presets.md), a set of these same options. The
  defaults apply first, then the preset, then the options given with it.
  Named here, a preset is these options alone; with
  `characters: { scope: "preset" }`, it is also a scope, the characters of
  its standard (see [Preset scope](character-extensions.md#preset-scope)).
- `source` gives the options the input is written with, when they are not
  those of the output (see [Reading](stability.md#reading)).
- `characters` adds spellings and characters, restricts the characters
  converted, or holds them to the scope of the preset, for the conversion
  functions of the main entry point (see
  [Character extensions and repertoires](character-extensions.md)).

An option acts where what it describes is written or read: the options of
`transliteration` when transliteration is written or read, those of `greek`
when Greek is written (a few of them reach Beta Code and transliteration, and
`stigma` how every format is read), and those of `text` and
`diacritics` in every format. A key or a value that is not listed here throws
an `OptionError`; `CONVERSION_OPTION_VALUES` and `DEFAULT_CONVERSION_OPTIONS`
give the same lists at run time:

```ts
import {
  CONVERSION_OPTION_VALUES,
  DEFAULT_CONVERSION_OPTIONS,
} from "@humanities/greek-conversion";

CONVERSION_OPTION_VALUES.transliteration.beta; // → ["b","v"]
DEFAULT_CONVERSION_OPTIONS.transliteration.beta; // → b
```

The reference below is generated from the library: the texts are those of its
API documentation, and each example is the first word of a probe text that the
value writes otherwise than the default does, with the words around it where
they decide its effect (`greek.kaiAccent`). The head of each table names the
conversion its examples go through; the default writes the words that the other
values change, and two writings that look alike are told apart by the scalars
that differ. A preset is listed under the value it selects, not under a default
it leaves as it is, which may concern what its standard does not cover;
[Presets](presets.md) gives the options of each. Run `npm run docs:options`
after changing an option, its documentation, or a preset. A value with no
example writes the probe text as the default does, or changes only its spacing.

<!-- BEGIN GENERATED OPTION REFERENCE -->
<!-- This section is generated. Do not edit it directly. -->

## `transliteration`

How the Latin writing system spells Greek: the spelling of each letter and mark, and what a Latin spelling is read back as. These options act when transliteration is written and when it is read.

### `transliteration.beta`

Beta transliteration. Defaults to `"b"`.

Selects `b` or modern `v` for beta in transliteration.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"b"` (default) | <span class="conversion"><span lang="el">βαρβάρων</span> <span class="to">→</span> barbárōn</span> |  |
| `"v"` | <span class="conversion"><span lang="el">βαρβάρων</span> <span class="to">→</span> varvárōn</span> | `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic`, `iso-843-type-1`, `iso-843-type-2` |

### `transliteration.eta`

Latin letter for eta, which carries the `longVowels` mark: `"e"` (`ē`) or `"i"` (`ī`). Defaults to `"e"`.

Selects the Latin letter for eta in transliteration: `e` or `i`. The letter carries the length mark selected by `transliteration.longVowels`: `ē` or `ī` by default, `ê` or `î` under `longVowels: "circumflex"`, `è` or `ì` under `longVowels: "grave-circumflex"`.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"e"` (default) | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> Héllēsin</span> |  |
| `"i"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> Héllīsin</span> | `iso-843-type-1`, `iso-843-type-2` |

### `transliteration.xi`

Xi transliteration. Defaults to `"x"`.

Selects `x` or `ks` for xi in transliteration.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"x"` (default) | <span class="conversion"><span lang="el">σφίγξ</span> <span class="to">→</span> sphínx</span> |  |
| `"ks"` | <span class="conversion"><span lang="el">σφίγξ</span> <span class="to">→</span> sphínks</span> |  |

### `transliteration.phi`

Phi transliteration. Defaults to `"ph"`.

Selects `ph` or `f` for phi in transliteration.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"ph"` (default) | <span class="conversion"><span lang="el">σφίγξ</span> <span class="to">→</span> sphínx</span> |  |
| `"f"` | <span class="conversion"><span lang="el">σφίγξ</span> <span class="to">→</span> sfínx</span> | `iso-843-type-1`, `iso-843-type-2` |

### `transliteration.chi`

Chi transliteration. Defaults to `"ch"`.

Selects `ch` or `kh` for chi in transliteration.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"ch"` (default) | <span class="conversion"><span lang="el">ἔλεγχος</span> <span class="to">→</span> élenchos</span> |  |
| `"kh"` | <span class="conversion"><span lang="el">ἔλεγχος</span> <span class="to">→</span> élenkhos</span> |  |

### `transliteration.upsilon`

Upsilon transliteration. Defaults to `"y-with-diphthong-u"`: `u` in the diphthongs of the SBL Handbook (`αυ`, `ευ`, `ηυ`, `ου`, `υι`) and in `ωυ`, which ALA-LC adds; `"y-with-diphthong-u-except-omega"` writes `u` in the five of the Handbook only, and `ωυ` as `ōy`; `"y-with-au-eu-ou"` uses `u` only in `αυ`, `ευ`, and `ου`.

Selects the transliterated spelling of upsilon.

`"y-with-diphthong-u"` writes `y`, but `u` in a diphthong: `αυ`, `ευ`, `ηυ`, `ου`, `υι`, and `ωυ`, the six of the ALA-LC table. `"y-with-diphthong-u-except-omega"` leaves `ωυ` out, as the SBL Handbook does, whose note lists the five others only (*au*, *eu*, *ēu*, *ou*, *ui*): `Μωυσῆς` is `Mōysē̃s`, where the first writes `Mōusē̃s`. Its `ōy` reads back as `ωυ`; a diaeresis that the Greek writes there (`Μωϋσῆς`) is written on the `y` where diaereses are kept (`Mōÿsē̃s`). The upsilon that follows an omega is `y` before an iota too (`ωυι` is `ōyi`), where the `υι` that follows another vowel is `ui`. Where omega is written `o` (`longVowels: "omit"`), `ωυ` is written as `ου` is, under both values.

`"y-with-ou-v-f"` follows ISO 843 Type 2: `y`, but `u` in the diphthong `ου`, and in the diphthongs `αυ`, `ευ`, `ηυ` a `v` before a voiced consonant (β, γ, δ, ζ, λ, μ, ν, ρ) or a vowel and an `f` before a voiceless consonant (θ, κ, ξ, π, σ, τ, φ, χ, ψ) or at the end of a word; an accent on that upsilon moves to the preceding vowel (`Εύβοια` is `Évvoia` under `iso-843-type-2`, whose beta is `v`), and a macron or breve on it is left out, which the conversion reports. The `v` and `f` are read back as beta and phi under `beta: "v"` and `phi: "f"`, as in the `iso-843-type-2` preset, where the spelling is not reversible, but after an `e` with a circumflex under `longVowels: "omit"`, which gives that circumflex back to the upsilon (`êf` → `εῦ`). Otherwise they read back as that upsilon, with its accent and its quantity.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"u"` | <span class="conversion"><span lang="el">ὑπὲρ</span> <span class="to">→</span> hupèr</span> |  |
| `"y"` | <span class="conversion"><span lang="el">εὐθύς</span> <span class="to">→</span> eythýs</span> |  |
| `"y-with-diphthong-u"` (default) | <span class="conversion"><span lang="el">ὑπὲρ</span> <span class="to">→</span> hypèr</span><br><span class="conversion"><span lang="el">εὐθύς</span> <span class="to">→</span> euthýs</span><br><span class="conversion"><span lang="el">ἑωυτοῦ</span> <span class="to">→</span> heōutoũ</span><br><span class="conversion"><span lang="el">ηὑρέθη</span> <span class="to">→</span> hēuréthē</span> | `ala-lc-ancient`, `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic` |
| `"y-with-diphthong-u-except-omega"` | <span class="conversion"><span lang="el">ἑωυτοῦ</span> <span class="to">→</span> heōytoũ</span> | `sbl-general` |
| `"y-with-au-eu-ou"` | <span class="conversion"><span lang="el">ηὑρέθη</span> <span class="to">→</span> hēyréthē</span> | `bnf-ancient`, `iso-843-type-1` |
| `"y-with-ou-v-f"` | <span class="conversion"><span lang="el">εὐθύς</span> <span class="to">→</span> efthýs</span> | `iso-843-type-2` |

### `transliteration.muPi`

Transliteration of `μπ`. Defaults to `"mp"`.

Selects the transliteration of `μπ`: `mp` letter by letter, or `b` at the beginning of a word (`"b-initial"`, ALA-LC) or at either end of it (`"b-initial-final"`, ISO 843 Type 2), `mp` elsewhere. `b` is read back as `μπ` only under `beta: "v"`; otherwise it is also the spelling of beta.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"mp"` (default) | <span class="conversion"><span lang="el">μπαμπάς</span> <span class="to">→</span> mpampás</span> |  |
| `"b-initial"` | <span class="conversion"><span lang="el">μπαμπάς</span> <span class="to">→</span> bampás</span> | `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic` |
| `"b-initial-final"` | <span class="conversion"><span lang="el">μπαμπάς</span> <span class="to">→</span> bampás</span> | `iso-843-type-2` |

### `transliteration.nuTau`

Transliteration of `ντ`. Defaults to `"nt"`.

Selects the transliteration of `ντ`: `nt` letter by letter, or, at the beginning of a word, `d` (`"d-initial"`) or `d̲` (`"d-underline-initial"`, ALA-LC). Only `d̲` is read back as `ντ`, since `d` is also delta.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"nt"` (default) | <span class="conversion"><span lang="el">ντομάτα</span> <span class="to">→</span> ntomáta</span> |  |
| `"d-initial"` | <span class="conversion"><span lang="el">ντομάτα</span> <span class="to">→</span> domáta</span> |  |
| `"d-underline-initial"` | <span class="conversion"><span lang="el">ντομάτα</span> <span class="to">→</span> d̲omáta</span> | `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic` |

### `transliteration.rho`

Rho transliteration. Defaults to `"contextual"`.

Selects how rho is written. `"contextual"` writes the `h` of a rough breathing, and that of a rho which Greek orthography always aspirates, as the SBL Handbook (§5.3.2, note 3) and the ALA-LC tables do: the second rho of a pair, whether Greek marks it or not (`Πύρρος` → `Pýrrhos`), and a capital rho that starts a word, which capitals leave unmarked (`ΡΟΔΟΣ` → `RHODOS`), unless a smooth breathing written in the output (`R̓`, under `smoothBreathing: "greek"`) says otherwise, it is a numeral whose keraia or overline the output writes, or it continues a word cut by a hyphen and a line break or a space, or by a soft hyphen; the second rho of a pair keeps its `h` across such a cut, unless a smooth breathing written in the output says otherwise. A smooth breathing of the source that the output leaves out does not keep the `h` away (`Ρ̓όδος` → `Rhódos`), since an `R` alone would read back as a rho that takes it: `convertDetailed()` reports both breathings. The case is that of the output (`text.letterCase`). A lowercase rho without a breathing keeps `r` (`ρόδον` → `ródon`): in a text that writes the breathings it is part of a word (a syllable, an ending), and in a monotonic one it has none. `"marked"` writes it only where Greek writes a rough breathing, as ISO 843 and the BnF do (`Πύρρος` → `Pýrros`, `ῥήτωρ` → `rhḗtōr`), and reads every `rh` as a rho with a rough breathing; `"systematic"` writes one final `h` per contiguous rho group.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"contextual"` (default) | <span class="conversion"><span lang="el">ἄρρητος</span> <span class="to">→</span> árrhētos</span><br><span class="conversion"><span lang="el">μέρει</span> <span class="to">→</span> mérei</span> |  |
| `"marked"` | <span class="conversion"><span lang="el">ἄρρητος</span> <span class="to">→</span> árrētos</span> | `ala-lc-modern-monotonic`, `bnf-ancient`, `iso-843-type-1`, `iso-843-type-2` |
| `"systematic"` | <span class="conversion"><span lang="el">μέρει</span> <span class="to">→</span> mérhei</span> |  |

### `transliteration.nasalGamma`

Nasal gamma spelling. Defaults to `"nasal"`.

Selects contextual nasal gamma (`n`) or literal gamma (`g`).

`"nasal"` writes `n` for gamma before gamma, kappa, xi, and chi (`γγ` → `ng`, `γκ` → `nk`); `"nasal-except-kappa"` does so except before kappa (`γκ` → `gk`), as ISO 843 Type 2 does; `"nasal-medial-kappa"` writes `γκ` as `nk` inside a word and `gk` at its beginning or end, as ALA-LC does for Modern Greek, so that `nk` there reads back as `νκ` (`Φρανκ` → `Phrank`); `"literal"` always writes `g`.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"nasal"` (default) | <span class="conversion"><span lang="el">ἀνάγκη</span> <span class="to">→</span> anánkē</span><br><span class="conversion"><span lang="el">γκρι</span> <span class="to">→</span> nkri</span><br><span class="conversion"><span lang="el">ἄγγελος</span> <span class="to">→</span> ángelos</span> |  |
| `"nasal-except-kappa"` | <span class="conversion"><span lang="el">ἀνάγκη</span> <span class="to">→</span> anágkē</span> | `iso-843-type-2` |
| `"nasal-medial-kappa"` | <span class="conversion"><span lang="el">γκρι</span> <span class="to">→</span> gkri</span> | `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic` |
| `"literal"` | <span class="conversion"><span lang="el">ἄγγελος</span> <span class="to">→</span> ággelos</span> | `bnf-ancient`, `iso-843-type-1` |

### `transliteration.longVowels`

Length mark of eta and omega in transliteration: `"macron"`, `"circumflex"`, `"grave-circumflex"` (`è`, `ô`), or `"omit"`. Defaults to `"macron"`; `"circumflex"` cannot be combined with `circumflexAccent: "circumflex"`, and `"grave-circumflex"` requires `diacritics.accents: "remove"`.

Selects the mark that shows the length of eta and omega in transliteration: a macron (`ē`, `ō`), a circumflex (`ê`, `ô`), a grave on eta and a circumflex on omega (`ἠώς` → `èôs`, a style found in some French-language scholarship: `psychè`, `hylè`, `chôra`), or none (`e`, `o`, as in ISO 843 Type 2). The letter that carries it on eta is chosen by `transliteration.eta`. The same mark distinguishes stigma and sampi from `c` and `s` (`c̄`, `ĉ`); under `"grave-circumflex"`, they take the circumflex, and under `"omit"`, the macron. Explicit philological macrons remain independent semantic marks.

`"omit"` writes eta and omega like epsilon (or iota) and omicron, so they are read back as those letters. `"circumflex"` cannot be combined with `circumflexAccent: "circumflex"`, which would write the length mark and the accent alike. `"grave-circumflex"` requires `diacritics.accents: "remove"`, as the style writes no Greek accent: the grave of eta would be written as the grave accent of epsilon. Read under it, `è` and `ê` are eta, and `ô` is omega.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"macron"` (default) | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> Héllēsin</span> |  |
| `"circumflex"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> Héllêsin</span> |  |
| `"grave-circumflex"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> Hellèsin</span> |  |
| `"omit"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> Héllesin</span> | `iso-843-type-2` |

### `transliteration.circumflexAccent`

Circumflex accent in transliteration. Defaults to `"tilde"` (U+0303); `"circumflex"` cannot be combined with `longVowels: "circumflex"`.

Selects the combining mark used for a transliterated circumflex accent.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"tilde"` (default) | <span class="conversion"><span lang="el">τῶν</span> <span class="to">→</span> tō̃n</span> |  |
| `"circumflex"` | <span class="conversion"><span lang="el">τῶν</span> <span class="to">→</span> tō̂n</span> | `bnf-ancient`, `iso-843-type-1`, `iso-843-type-2` |

### `transliteration.quantity`

Explicit macron/breve in transliteration. Defaults to `"preserve"`.

Selects whether explicit source quantity marks appear in Latin output.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">ᾱ̓́</span> <span class="to">→</span> ā́</span> |  |
| `"omit"` | <span class="conversion"><span lang="el">ᾱ̓́</span> <span class="to">→</span> á</span> | `bnf-ancient`, `iso-843-type-1`, `iso-843-type-2` |

### `transliteration.smoothBreathing`

Smooth breathing in transliteration; `"apostrophe"` prefixes the vowel group of a word, and reads back before it. Defaults to `"omit"`.

Selects whether a known smooth breathing is rendered on a Latin letter.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"omit"` (default) | <span class="conversion"><span lang="el">ἐγένετο</span> <span class="to">→</span> egéneto</span> |  |
| `"greek"` | <span class="conversion"><span lang="el">ἐγένετο</span> <span class="to">→</span> e̓géneto</span> | `bnf-ancient` |
| `"apostrophe"` | <span class="conversion"><span lang="el">ἐγένετο</span> <span class="to">→</span> ’egéneto</span> | `iso-843-type-1`, `iso-843-type-2` |

### `transliteration.coronis`

Coronis representation in transliteration. Defaults to `"omit"`.

Selects how a semantic coronis is represented in transliteration.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"omit"` (default) | <span class="conversion"><span lang="el">κἀγώ</span> <span class="to">→</span> kagṓ</span> |  |
| `"apostrophe"` | <span class="conversion"><span lang="el">κἀγώ</span> <span class="to">→</span> ka’gṓ</span> | `iso-843-type-1`, `iso-843-type-2` |
| `"greek"` | <span class="conversion"><span lang="el">κἀγώ</span> <span class="to">→</span> ka᾽gṓ</span> | `bnf-ancient` |

### `transliteration.hyphen`

Transliteration hyphen. Defaults to `"ascii"`.

Selects ASCII or typographic hyphen in transliteration output.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"ascii"` (default) | <span class="conversion"><span lang="el">πολυ-λογία</span> <span class="to">→</span> poly-logía</span> |  |
| `"typographic"` | <span class="conversion"><span lang="el">πολυ-λογία</span> <span class="to">→</span> poly‐logía</span> | `bnf-ancient` |

### `transliteration.keraia`

Keraia marks in transliteration. Defaults to `"greek"`; `"acute-comma"` is not always reversible.

Selects Greek keraia marks, or the combining acute and the comma that the BnF writes for them, in Latin output. Under `"acute-comma"`, an acute after a consonant reads back as the right keraia, which a consonant cannot bear as an accent, and a comma before `c̄` or `s̄`, the stigma and sampi of numerals, as the left keraia; after a vowel, the acute reads back as an accent (`αʹ` and `ά` are both `á`). When the acute accents are removed, the right keraia is written `ʹ`, which an acute would not survive, and so it is under monotonic accentuation after the vowel of a numeral of one syllable, whose accent would go (`καʹ` → `kaʹ`).

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"greek"` (default) | <span class="conversion"><span lang="el">ϛʹ</span> <span class="to">→</span> c̄ʹ</span> |  |
| `"acute-comma"` | <span class="conversion"><span lang="el">ϛʹ</span> <span class="to">→</span> c̄́</span> | `bnf-ancient` |

### `transliteration.enotikon`

Transliteration of Greek enotikon (U+203F). Defaults to `"preserve"`.

Preserves the enotikon or renders it as an ambiguous Latin hyphen.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">πολυ‿λογία</span> <span class="to">→</span> poly‿logía</span> |  |
| `"hyphen"` | <span class="conversion"><span lang="el">πολυ‿λογία</span> <span class="to">→</span> poly-logía</span> | `iso-843-type-1`, `iso-843-type-2` |

### `transliteration.anoTeleia`

Transliteration of the Greek ano teleia. Defaults to `"semicolon"`; `"middle-dot"` writes `·`, which reads back as the ano teleia.

Selects the Latin sign of the ano teleia: the semicolon, which the romanization tables give, or the middle dot (`·`, U+00B7), which Greek writes. The reader reads the semicolon as the ano teleia either way, and the middle dot under `"middle-dot"` only: elsewhere, a middle dot in Latin text is kept as it is.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"semicolon"` (default) | <span class="conversion"><span lang="el">βαρβάρων·</span> <span class="to">→</span> barbárōn;</span> |  |
| `"middle-dot"` | <span class="conversion"><span lang="el">βαρβάρων·</span> <span class="to">→</span> barbárōn·</span> |  |

### `transliteration.lunateSigma`

Provenanced lunate sigma transliteration. Defaults to `"s"`.

Selects `s` or `c` for a provenanced lunate sigma in transliteration.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"s"` (default) | <span class="conversion"><span lang="el">ϲοφία</span> <span class="to">→</span> sophía</span> |  |
| `"c"` | <span class="conversion"><span lang="el">ϲοφία</span> <span class="to">→</span> cophía</span> | `bnf-ancient` |

### `transliteration.archaicKoppa`

Archaic-koppa transliteration. Defaults to `"k-dot-below"`; BnF uses `"q"`.

Selects the transliteration emitted for archaic koppa.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"k-dot-below"` (default) | <span class="conversion"><span lang="el">ϙ</span> <span class="to">→</span> ḳ</span> |  |
| `"q"` | <span class="conversion"><span lang="el">ϙ</span> <span class="to">→</span> q</span> | `bnf-ancient` |

## `greek`

How Greek is written: letter shapes, accentuation, assimilation, and the Unicode form of the output. `sigma`, `finalSigma`, `doubleRho`, and `ligatures` also shape Beta Code, which writes Greek in ASCII, and `kaiAccent` the `καί` that transliteration writes for `ϗ`; `stigma` decides how every format is read. `accentuation` shapes every format, since Beta Code and transliteration spell the accents of Greek: monotonic accentuation writes the monotonic text in each, and reading transliteration then infers no smooth breathing, which monotonic Greek has not.

### `greek.sigma`

Sigma glyph policy. Defaults to `"preserve"`, which keeps a lunate sigma the source notes.

Selects the sigma glyph of Greek and Beta Code output. `"preserve"` writes a lunate sigma where the source notes one (`ϲ`, Beta Code `s3`), numerals included, and a standard sigma elsewhere; `"standard"` writes every sigma as `σ` or `ς`; `"lunate"` writes every sigma as `ϲ`, except in numerals.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">ϲοφία</span> <span class="to">→</span> <span lang="el">ϲοφία</span></span><br><span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <span lang="el">Ἕλλησιν</span></span> |  |
| `"standard"` | <span class="conversion"><span lang="el">ϲοφία</span> <span class="to">→</span> <span lang="el">σοφία</span></span> |  |
| `"lunate"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <span lang="el">Ἕλληϲιν</span></span> |  |

### `greek.finalSigma`

Lowercase final sigma policy in Greek output. Defaults to `"preserve"`, which retains the sigma shapes the source notes (Greek `σ` and `ς`, Beta Code `s1` and `s2`) and places any other sigma by its position, such as a sigma read from Beta Code `s` or a lunate sigma written as a standard sigma; `"contextual"` places every sigma by its position, correcting a shape the source notes. A sigma before an elision apostrophe is not at the end of its word.

Selects the shape of a standard sigma in lowercase Greek output. `"preserve"` writes the shape the source notes, and places by its position a sigma whose shape the source does not note; `"contextual"` places every sigma by its position (`ς` at the end of a word, `σ` elsewhere); `"medial"` writes `σ` everywhere. Under `"preserve"`, Beta Code writes a noted shape that contradicts the place as `s1` (`σ`) or `s2` (`ς`), as the TLG defines them; otherwise it writes `s`, whose shape the place decides.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">λόγοσ</span> <span class="to">→</span> <span lang="el">λόγοσ</span></span><br><span class="conversion"><span lang="el">λέγεις</span> <span class="to">→</span> <span lang="el">λέγεις</span></span> |  |
| `"contextual"` | <span class="conversion"><span lang="el">λόγοσ</span> <span class="to">→</span> <span lang="el">λόγος</span></span> |  |
| `"medial"` | <span class="conversion"><span lang="el">λέγεις</span> <span class="to">→</span> <span lang="el">λέγεισ</span></span> |  |

### `greek.medialBeta`

Beta glyph. Defaults to `"preserve"`, which keeps a `ϐ` the source notes.

Selects the beta of Greek output. `"preserve"` writes `ϐ` where the source notes it and `β` elsewhere; `"symbol"` writes `ϐ` inside a word and `β` at its start, as French typography does, whatever the source; `"standard"` writes `β` everywhere.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">ϐίος</span> <span class="to">→</span> <span lang="el">ϐίος</span></span><br><span class="conversion"><span lang="el">βαρβάρων</span> <span class="to">→</span> <span lang="el">βαρβάρων</span></span> |  |
| `"standard"` | <span class="conversion"><span lang="el">ϐίος</span> <span class="to">→</span> <span lang="el">βίος</span></span> |  |
| `"symbol"` | <span class="conversion"><span lang="el">βαρβάρων</span> <span class="to">→</span> <span lang="el">βαρϐάρων</span></span> |  |

### `greek.symbolForms`

Symbol forms of letters, such as `ϑ`. Defaults to `"preserve"`.

Selects the symbol forms of letters in Greek output: `ϑ`, `ϴ`, `ϕ`, `ϖ`, `ϰ`, `ϱ`, `ϵ`, and `ϒ` with its accented forms `ϓ` and `ϔ`, and the final sigma `ς` written for a stigma as the units of a numeral (`ιςʹ`, 16). `"preserve"` writes those the source notes, and `"standard"` the ordinary letters (`ιϛʹ`). No value writes a symbol form where the source has an ordinary letter, which Unicode reserves them for mathematics. The beta symbol `ϐ` follows `medialBeta`, and the lunate sigma `ϲ` follows `sigma`.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">ϑεός</span> <span class="to">→</span> <span lang="el">ϑεός</span></span> |  |
| `"standard"` | <span class="conversion"><span lang="el">ϑεός</span> <span class="to">→</span> <span lang="el">θεός</span></span> |  |

### `greek.ligatures`

Signs that stand for several letters, such as `ϗ` for `και`. Defaults to `"preserve"`.

Selects how Greek output writes the signs that stand for several letters, which reading the source gives as those letters: the καί symbol `ϗ` (`και`), the ου ligature `ȣ` (`ου`), and the στ ligature `ϛ` that `stigma: "ligature"` reads. `"preserve"` writes the signs the source has, and `"standard"` the letters. No value writes a sign where the source has the letters. Beta Code writes the TLG codes of `ϗ` and `Ϗ` (`#1532`, `#1531`) and of the capital `Ȣ` (`#1521`) under `"preserve"`, and transliteration always writes the letters.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">ϗ</span> <span class="to">→</span> <span lang="el">ϗ</span></span> |  |
| `"standard"` | <span class="conversion"><span lang="el">ϗ</span> <span class="to">→</span> <span lang="el">και</span></span> |  |

### `greek.stigma`

How a stigma between two letters is read, in every format. Defaults to `"letter"`; `"ligature"` reads `σ` and `τ`.

Selects how a stigma between two letters is read, in every format (`ϛ`, Beta Code `#2`, transliteration `c̄`). `"letter"` reads it as the letter stigma, the numeral six (`ἐϛὶ` gives `ec̄ì`); `"ligature"` as `σ` and `τ`, which older printing joined in that sign (`ἐϛὶ` gives `estì`). A stigma after a letter but before none (`ιϛ`), or before a keraia, is read as the letter either way. This option bears on reading only: Greek output writes `ϛ` for `στ` only where the source has it, under `ligatures: "preserve"`.

| Value | Greek → Beta Code | Presets |
| --- | --- | --- |
| `"letter"` (default) | <span class="conversion"><span lang="el">ἐϛὶ</span> <span class="to">→</span> <code>e)#2i\</code></span> |  |
| `"ligature"` | <span class="conversion"><span lang="el">ἐϛὶ</span> <span class="to">→</span> <code>e)sti\</code></span> |  |

### `greek.kaiAccent`

The accent of `καί` written for `ϗ` as letters. Defaults to `"none"`; `"grave"` writes the grave, `"contextual"` follows modern editions.

Selects the accent written on `καί` where the καί symbol `ϗ`, which marks none, is written as letters: in transliteration, and in Greek and Beta Code under `ligatures: "standard"`. `"none"` writes no accent (`και`, `kai`). `"grave"` writes the grave, as Byzantine manuscripts do even before punctuation (`καὶ`). `"contextual"` follows modern editions: the acute before punctuation, at the end of the text, and before an enclitic (`καί τινες`, `καί μ’`), and the grave elsewhere (`καὶ ὁ`, `καὶ ἔστι`, `καὶ τίς`). Where the form alone does not decide, it writes the grave before `οἱ` and before an accented enclitic, and the acute before a comma and `σ’`. No accent is written on a sign that has one, in capitals, or in a text with no polytonic mark (a breathing, a grave, a circumflex, an iota subscript, a coronis, or a quantity mark), which may be monotonic or unaccented. Each accent written is reported as an added diacritic.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"none"` (default) | <span class="conversion"><span lang="el">ὁ ϗ τινες</span> <span class="to">→</span> ho kai tines</span> |  |
| `"grave"` | <span class="conversion"><span lang="el">ὁ ϗ τινες</span> <span class="to">→</span> ho kaì tines</span> |  |
| `"contextual"` | <span class="conversion"><span lang="el">ὁ ϗ τινες</span> <span class="to">→</span> ho kaí tines</span> |  |

### `greek.iotaSubscript`

Where a kept iota subscript is written. Defaults to `"subscript"`; whether it is kept is `diacritics.iotaSubscript`.

Selects where Greek output writes a kept iota subscript.

`"subscript"` writes it below the line, and after a capital as the prosgegrammeni (`ᾳ`, `ᾼ`). `"capital-adscript"` writes it on the line after a capital, as Smyth (§ 5) describes and as Unicode's uppercase mapping does (`ᾨδῇ` → `Ὠιδῇ`, `ΤΗΙ ΩΙΔΗΙ`), and below the line elsewhere; `"adscript"` writes it on the line after every vowel (`τῶι`), as some editions and papyrological transcriptions do. An iota written on the line reads back as the letter iota, so a conversion that writes one reports the loss of the subscript.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"subscript"` (default) | <span class="conversion"><span lang="el">ᾨδῇ</span> <span class="to">→</span> <span lang="el">ᾨδῇ</span></span><br><span class="conversion"><span lang="el">ᾠδῇ</span> <span class="to">→</span> <span lang="el">ᾠδῇ</span></span> |  |
| `"capital-adscript"` | <span class="conversion"><span lang="el">ᾨδῇ</span> <span class="to">→</span> <span lang="el">Ὠιδῇ</span></span> |  |
| `"adscript"` | <span class="conversion"><span lang="el">ᾠδῇ</span> <span class="to">→</span> <span lang="el">ὠιδῆι</span></span> |  |

### `greek.capitalMarks`

The marks of a word in capitals in Greek output. Defaults to `"omit"`, which writes words in capitals without accents or breathings, as Greek usage does; `"preserve"` writes them.

Selects the marks of a word in capitals in Greek output. `"omit"`, the default, follows Greek usage, which writes words in capitals without accents: a word in capitals takes no accent, breathing, coronis, or quantity mark, keeps its diaeresis, and takes one on the second of two vowels where a mark on the first showed their hiatus (`Μάιος` → `ΜΑΪΟΣ`, `ἀίδηλος` → `ΑΪΔΗΛΟΣ`), or an iota adscript, which it cannot tell from a hiatus (`Ἅιδης` → `ΑΪΔΗΣ`); the disjunctive `ή` keeps its accent, which tells it from the article (`Ή`, from `ή`, `ἤ`, or `ἢ`). A word is in capitals when all its letters are, and a word of one letter when the nearest word on either side is in capitals and neither is in small letters (`Ο ΛΟΓΟΣ`, `Η Δ’ ΟΣ`), or the text is set in capitals (`text.letterCase: "uppercase"`); a capital that begins a word in small letters keeps its marks (`Έλληνας`). The search for the nearest word passes the words of one letter, and stops at a number or a numeral, past which it finds none (`ΘΕΟΣ ιβʹ Ὁ` keeps its marks). The iota subscript follows `iotaSubscript`, whose `"capital-adscript"` writes it as a letter after a capital (`ΤΗΙ ΩΙΔΗΙ`). Each mark removed and each diaeresis written is reported. `"preserve"` writes every mark the document has (`ΜΆΙΟΣ`, `ἈΘΗ͂ΝΑΙ`), as an edition that prints them does. Beta Code and transliteration keep the marks, which they write on capitals.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"omit"` (default) | <span class="conversion"><span lang="el">ΜΆΙΟΣ</span> <span class="to">→</span> <span lang="el">ΜΑΪΟΣ</span></span> |  |
| `"preserve"` | <span class="conversion"><span lang="el">ΜΆΙΟΣ</span> <span class="to">→</span> <span lang="el">ΜΆΙΟΣ</span></span> |  |

### `greek.doubleRho`

Double-rho marks in Greek output. Defaults to `"unmarked"`.

Controls marks added to a pair of consecutive rho in Greek output.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"unmarked"` (default) | <span class="conversion"><span lang="el">ἄρρητος</span> <span class="to">→</span> <span lang="el">ἄρρητος</span></span> |  |
| `"smooth-rough"` | <span class="conversion"><span lang="el">ἄρρητος</span> <span class="to">→</span> <span lang="el">ἄῤῥητος</span></span> |  |

### `greek.dentalSigma`

Dental assimilation before sigma. Defaults to `"preserve"`.

Preserves a dental before sigma or applies the lossy assimilation.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">ἐλπίδσι</span> <span class="to">→</span> <span lang="el">ἐλπίδσι</span></span> |  |
| `"assimilate"` | <span class="conversion"><span lang="el">ἐλπίδσι</span> <span class="to">→</span> <span lang="el">ἐλπίσι</span></span> |  |

### `greek.elidedStop`

An elided `π`, `τ`, or `κ` before a rough breathing. Defaults to `"preserve"`, which keeps the consonant the source writes; `"aspirate"` writes `φ`, `θ`, or `χ`.

Selects how Greek output writes a final `π`, `τ`, or `κ` whose vowel is elided before a word with a rough breathing. `"preserve"` keeps the consonant the source writes: `ἀπ’ οὗ`, as Ionic prose and many editions have it, stays, and so does `ἀφ’ οὗ`. `"aspirate"` writes the aspirated consonant that Attic spelling requires (`ἀπ’ οὗ` → `ἀφ’ οὗ`, `κατ’ ἡμέραν` → `καθ’ ἡμέραν`); the conversion then reports the consonant it replaced as lost. Beta Code and transliteration write the consonant of the source in either case.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">ἀπ’</span> <span class="to">→</span> <span lang="el">ἀπ’</span></span> |  |
| `"aspirate"` | <span class="conversion"><span lang="el">ἀπ’</span> <span class="to">→</span> <span lang="el">ἀφ’</span></span> |  |

### `greek.accentuation`

Greek accentuation system, in every format. Defaults to `"polytonic"`; `"monotonic"` follows the monotonic rules, monosyllables included, as far as the written text allows, and Beta Code and transliteration spell the result as Greek output writes it.

Selects polytonic output or a mechanical, lossy monotonic transformation, in every format.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"polytonic"` (default) | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <span lang="el">Ἕλλησιν</span></span> |  |
| `"monotonic"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <span lang="el">Έλλησιν</span></span> |  |

### `greek.composition`

Composed or decomposed output. Defaults to `"composed"`.

Selects composed or canonically decomposed Greek Unicode output.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"composed"` (default) | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <span lang="el">Ἕλλησιν</span></span> (U+1F1D) |  |
| `"decomposed"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <span lang="el">Ἕλλησιν</span></span> (U+0395 U+0314 U+0301) |  |

### `greek.acute`

Tonos/oxia preference for eligible acute vowels. Defaults to `"tonos"`, the form NFC gives.

Selects the composed Unicode form of an acute where Unicode has two: the tonos (`ά`, U+03AC), which is what NFC gives, or the oxia (`ά`, U+1F71), which some fonts draw otherwise and which NFC turns back into the tonos. The two are one sign, and `"oxia"` writes it in every word alike.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"tonos"` (default) | <span class="conversion"><span lang="el">ἐγένετο</span> <span class="to">→</span> <span lang="el">ἐγένετο</span></span> (U+03AD) |  |
| `"oxia"` | <span class="conversion"><span lang="el">ἐγένετο</span> <span class="to">→</span> <span lang="el">ἐγένετο</span></span> (U+1F73) |  |

### `greek.questionMark`

Greek question-mark scalar. Defaults to `"semicolon"`.

Selects the Unicode scalar used for Greek question marks: the semicolon (U+003B), to which normalization maps the Greek question mark, or the Greek question mark itself (U+037E).

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"semicolon"` (default) | <span class="conversion"><span lang="el">λέγεις;</span> <span class="to">→</span> <span lang="el">λέγεις;</span></span> (U+003B) |  |
| `"greek"` | <span class="conversion"><span lang="el">λέγεις;</span> <span class="to">→</span> <span lang="el">λέγεις;</span></span> (U+037E) | `bnf-ancient` |

### `greek.anoTeleia`

Greek ano-teleia scalar. Defaults to `"middle-dot"`.

Selects the Unicode scalar used for Greek ano teleia: the middle dot (U+00B7), to which normalization maps the ano teleia, or the Greek ano teleia itself (U+0387).

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"middle-dot"` (default) | <span class="conversion"><span lang="el">βαρβάρων·</span> <span class="to">→</span> <span lang="el">βαρβάρων·</span></span> (U+00B7) |  |
| `"greek"` | <span class="conversion"><span lang="el">βαρβάρων·</span> <span class="to">→</span> <span lang="el">βαρβάρων·</span></span> (U+0387) |  |

## `betaCode`

How Beta Code is written.

### `betaCode.case`

Insignificant ASCII letter case of Beta Code output. Defaults to `"lowercase"`.

Selects the insignificant ASCII letter case used in Beta Code output.

| Value | Greek → Beta Code | Presets |
| --- | --- | --- |
| `"lowercase"` (default) | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <code>*(/ellhsin</code></span> | `perseus` |
| `"uppercase"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <code>*(/ELLHSIN</code></span> | `tlg-core` |

## `text`

Transformations of the text as a whole, in every output format.

### `text.letterCase`

Semantic letter case applied to recognized graphemes. Defaults to `"preserve"`.

Selects the mechanical case transformation applied during rendering.

`"preserve"` keeps the case of the source. In transliteration, a capital spelled with several Latin letters (`TH`, `CH`, `PS`, and the `H` of a rough breathing or of rho) is written in full capitals among capitals, and with its first letter only before lowercase text, which ISO 843 allows (note 11): `ΘΑΛΑΣΣΑ` → `THALASSA`, `Θάλασσα` → `Thálassa`. A diphthong of two capitals with a rough breathing keeps both before lowercase text, its second letter being a capital of its own (`ΕἹα` → `HEIa`). A capital on its own, such as a letter name, takes the case of the nearest words on either side, Latin words included, as a word of one letter does in Greek: in full capitals where they are in capitals and none is in small letters (`ΘΕΟΣ Θ` → `THEOS TH`, `ABC Θ` → `ABC TH`), and with its first letter only elsewhere, before a period, as an initial, included (`Θ, θ` → `Th, th`, `Θ.` → `Th.`). A number or a numeral ends the search on its side (`ΘΕΟΣ ιβʹ Θ` → `THEOS ibʹ Th`). So does a vowel with a rough breathing on its own, such as the article (`ΚΑΙ Ὁ ΛΟΓΟΣ` → `KAI HO LOGOS`, `Ὁ δὲ` → `Ho dè`).

`"title"` capitalizes the first letter of each word; an apostrophe between two letters, as a coronis written so (`Ka’gṓ`), does not start a word.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> Héllēsin</span><br><span class="conversion"><span lang="el">ἐγένετο</span> <span class="to">→</span> egéneto</span> |  |
| `"lowercase"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> héllēsin</span> |  |
| `"uppercase"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> HÉLLĒSIN</span> |  |
| `"title"` | <span class="conversion"><span lang="el">ἐγένετο</span> <span class="to">→</span> Egéneto</span> |  |

### `text.whitespace`

Whitespace rendering. Defaults to `"preserve"`.

Preserves whitespace, or collapses it: `"collapse"` trims the text and reduces each run of Unicode whitespace to one space.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"preserve"` (default) |  |  |
| `"collapse"` |  |  |

### `text.numerals`

Alphabetic or decimal numeral output. Defaults to `"alphabetic"`.

Preserves marked alphabetic numerals or renders valid groups as decimals.

| Value | Greek → transliteration | Presets |
| --- | --- | --- |
| `"alphabetic"` (default) | <span class="conversion"><span lang="el">ϛʹ</span> <span class="to">→</span> c̄ʹ</span> |  |
| `"decimal"` | <span class="conversion"><span lang="el">ϛʹ</span> <span class="to">→</span> 6</span> | `ala-lc-ancient`, `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic` |

## `diacritics`

Which semantic diacritics are kept. `all` sets every class at once; a class named alongside it is the exception: `{ all: "remove", roughBreathing: "preserve" }`. The shorthand is expanded where it is written, so `all` in the caller's options overrides every class a preset set.

Removing a class removes its marks from the output in every format. In transliteration the rough breathing is a letter, `h`: it goes with its class (`{ all: "remove", roughBreathing: "preserve" }` keeps it), but for the `h` that `transliteration.rho` writes on a rho without a written breathing (under `"contextual"`, a capital that starts a word or one that follows another rho, even across a cut word; under `"systematic"`, every one), which stays when the class is removed (`ΡΥΘΜΟΣ` → `RHYTHMOS`, but `ῥυθμός` → `rythmos`). The letters stay as they are spelled: in transliteration, eta and omega keep the length mark that `longVowels` selects (`η` → `ē`, `ω` → `ō` by default), which spells the letter and is not a diacritic.

### `diacritics.all`

Disposition of every class not named alongside.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` |  |  |
| `"remove"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <span lang="el">Ελλησιν</span></span> |  |

### `diacritics.accents`

Accent marks: acute, grave, and circumflex. Defaults to `"preserve"`.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <span lang="el">Ἕλλησιν</span></span> |  |
| `"remove"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <span lang="el">Ἑλλησιν</span></span> | `ala-lc-ancient`, `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic`, `sbl-general` |

### `diacritics.smoothBreathing`

Smooth breathing marks. Defaults to `"preserve"`.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">ἐγένετο</span> <span class="to">→</span> <span lang="el">ἐγένετο</span></span> |  |
| `"remove"` | <span class="conversion"><span lang="el">ἐγένετο</span> <span class="to">→</span> <span lang="el">εγένετο</span></span> | `ala-lc-ancient`, `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic`, `sbl-general` |

### `diacritics.roughBreathing`

Rough breathing marks. Defaults to `"preserve"`.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <span lang="el">Ἕλλησιν</span></span> | `ala-lc-ancient`, `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic`, `sbl-general` |
| `"remove"` | <span class="conversion"><span lang="el">Ἕλλησιν</span> <span class="to">→</span> <span lang="el">Έλλησιν</span></span> |  |

### `diacritics.coronis`

Internal coronides marking crasis. Defaults to `"preserve"`.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">κἀγώ</span> <span class="to">→</span> <span lang="el">κἀγώ</span></span> |  |
| `"remove"` | <span class="conversion"><span lang="el">κἀγώ</span> <span class="to">→</span> <span lang="el">καγώ</span></span> | `ala-lc-ancient`, `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic`, `sbl-general` |

### `diacritics.diaeresis`

Diaeresis marks. Defaults to `"preserve"`.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">ὑϊός</span> <span class="to">→</span> <span lang="el">ὑϊός</span></span> |  |
| `"remove"` | <span class="conversion"><span lang="el">ὑϊός</span> <span class="to">→</span> <span lang="el">ὑιός</span></span> | `ala-lc-ancient`, `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic`, `sbl-general` |

### `diacritics.iotaSubscript`

Iota subscripts. Defaults to `"preserve"`.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">ᾠδῇ</span> <span class="to">→</span> <span lang="el">ᾠδῇ</span></span> |  |
| `"remove"` | <span class="conversion"><span lang="el">ᾠδῇ</span> <span class="to">→</span> <span lang="el">ὠδῆ</span></span> | `ala-lc-ancient`, `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic`, `sbl-general` |

### `diacritics.quantity`

Explicit macron and breve quantity marks. Defaults to `"preserve"`.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">ᾱ̓́</span> <span class="to">→</span> <span lang="el">ᾱ̓́</span></span> |  |
| `"remove"` | <span class="conversion"><span lang="el">ᾱ̓́</span> <span class="to">→</span> <span lang="el">ἄ</span></span> | `ala-lc-ancient`, `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic`, `sbl-general` |

### `diacritics.overline`

The overline of abbreviations and numerals, such as the nomina sacra (`θ̅ς̅`). Defaults to `"preserve"`.

| Value | Greek → Greek | Presets |
| --- | --- | --- |
| `"preserve"` (default) | <span class="conversion"><span lang="el">θ̅ς̅</span> <span class="to">→</span> <span lang="el">θ̅ς̅</span></span> |  |
| `"remove"` | <span class="conversion"><span lang="el">θ̅ς̅</span> <span class="to">→</span> <span lang="el">θς</span></span> | `ala-lc-ancient`, `ala-lc-modern-monotonic`, `ala-lc-modern-polytonic`, `sbl-general` |

<!-- END GENERATED OPTION REFERENCE -->
