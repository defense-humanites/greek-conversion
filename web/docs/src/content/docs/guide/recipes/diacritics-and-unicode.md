---
title: "Diacritics and Unicode output"
description: "Remove all or some diacritics, produce monotonic Greek, and choose how Greek is encoded."
sidebar:
  order: 1
---

Two groups of options shape the marks of a text. `diacritics` keeps or
removes each class of mark, in every format. In `greek`,
`greek.accentuation` turns polytonic Greek into monotonic, and four options
choose how Greek output is encoded in Unicode, without changing what it
says: `composition`, `acute`, `questionMark`, and `anoTeleia`. The other
options of `greek` choose spellings, some of which
[lose information](/guide/format-and-option-losses/). Every option of
both groups, with its values, is in the option reference:
[`diacritics`](/reference/options/#diacritics) and
[`greek`](/reference/options/#greek).

## Remove all or some diacritics

`diacritics` takes a value for each class of mark (`accents`,
`smoothBreathing`, `roughBreathing`, `coronis`, `diaeresis`, `iotaSubscript`,
`quantity`, `overline`) and `all` for every class at once:

```ts
import { convert } from "@humanities/greek-conversion";

convert("ἄνθρωπος ᾆ ῑ", "greek", "transliteration", {
  diacritics: { all: "remove" },
});
// → anthrōpos a i

convert("ἄνθρωπος ἅγιος κἀγώ", "greek", "transliteration", {
  diacritics: { all: "remove", roughBreathing: "preserve" },
});
// → anthrōpos hagios kagō

convert("ἄνθρωπος ἅγιος κἀγώ", "greek", "transliteration", {
  diacritics: {
    accents: "remove",
    smoothBreathing: "remove",
    coronis: "remove",
  },
});
// → anthrōpos hagios kagō
```

`all` sets every class; a class named with it is the exception. Structural
letters stay distinct (`η → ē`, `ω → ō`). The rough breathing goes with its
class in every format: removed, it disappears from Greek and Beta Code and its
`h` from transliteration, but for the `h` of a rho that follows another or of
a capital rho that starts a word, which the default writes whether Greek
marks the breathing or not, unless it marks a smooth one; kept, it stays
everywhere.

In Greek, removing the marks changes nothing else: by default, Greek output
keeps the letter forms the source writes. To also place every sigma by its
position and write the lunate sigma as a standard one:

```ts
import { reencode } from "@humanities/greek-conversion";

reencode("λόγος ϲῶμα ςόσ", "greek", { diacritics: { all: "remove" } });
// → λογος ϲωμα ςοσ
reencode("λόγος ϲῶμα ςόσ", "greek", {
  diacritics: { all: "remove" },
  greek: { sigma: "standard", finalSigma: "contextual" },
});
// → λογος σωμα σος
```

## Produce monotonic Greek

`greek.accentuation: "monotonic"` writes Greek output in the monotonic
system:

```ts
import { convert } from "@humanities/greek-conversion";

convert("Ποῦ εἶσαι; Ἢ ἐδῶ ἢ ἐκεῖ, καὶ ὄχι ἀλλοῦ.", "greek", "greek", {
  greek: { accentuation: "monotonic" },
});
// → Πού είσαι; Ή εδώ ή εκεί, και όχι αλλού.
```

Every accent becomes a tonos, breathings and other polytonic marks are removed,
and the diaeresis is kept. Monosyllables lose their accent, except disjunctive
`ή` and interrogative `πού` and `πώς`, which the polytonic marks identify (`ἢ`,
`ποῦ`, `πῶς`), a weak pronoun written with an acute (`μού`), a word that
elision made a monosyllable (`δείξ’ το`), and the words that abbreviate a
longer one (`ό,τι`, `κ.ά.`, `20ός`). A word accented on its last two
syllables keeps the first accent (`σῶμά μου` gives `σώμα μου`), a
proparoxytone both (`άνθρωπός μου`). The rules are applied mechanically from
the written text: a monosyllable by synizesis such as `γιὰ` keeps its accent.
See [Greek output](/reference/greek-unicode/#accentuation-systems).

The option applies to every format: Beta Code and transliteration spell the
monotonic text, so that a polytonic transliteration re-encodes as a
monotonic one:

```ts
import { reencode } from "@humanities/greek-conversion";

reencode("Poũ eĩsai? Ḕ edō̃ ḕ ekeĩ, kaì óchi alloũ.", "transliteration", {
  greek: { accentuation: "monotonic" },
});
// → Poú eísai? Ḗ edṓ ḗ ekeí, kai óchi alloú.
```

## Control Greek Unicode output

The same Greek text can be encoded in more than one way. `greek.composition`
writes precomposed letters or letters followed by combining marks; `acute`
writes an acute as a tonos or as an oxia, where Unicode has both (by default,
the tonos, which NFC gives); and
`questionMark` and `anoTeleia` write the forms Unicode normalization gives
(`;` and `·`, the default) or the Greek punctuation scalars:

```ts
import { reencode } from "@humanities/greek-conversion";

const styled = reencode("ά;", "greek", {
  greek: { acute: "oxia", questionMark: "greek" },
});
[...styled].map((c) => c.codePointAt(0)!.toString(16)); // → ["1f71","37e"]
```

These are representation choices: they never change the text's meaning, and
they are not reported as loss. See
[Greek output](/reference/greek-unicode/).
