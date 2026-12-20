---
title: "Transliteration and Beta Code"
description: "Choose transliteration spellings, restyle a transliteration, and write Beta Code the TLG way."
sidebar:
  order: 2
---

Transliteration and Beta Code write Greek with Latin letters, by conventions
that differ from one tradition to the next. The `transliteration` options
spell each letter and mark; `source` rewrites a transliteration from one
convention into another; and Beta Code follows the TLG, which the `betaCode`
options refine.

## Choose transliteration spellings

Each key of `transliteration` chooses the Latin spelling of a letter or a
mark:

```ts
import { convert } from "@humanities/greek-conversion";

convert("βηξφχυ", "greek", "transliteration", {
  transliteration: {
    beta: "v",
    eta: "i",
    xi: "ks",
    phi: "f",
    chi: "kh",
    upsilon: "y",
  },
});
// → vīksfkhy

convert("τέχνη", "greek", "transliteration", {
  transliteration: { longVowels: "circumflex", chi: "kh" },
});
// → tékhnê
```

`eta` chooses the letter (`e` or `i`) and `longVowels` the mark it shares with
omega (`ē`, `ī`, `ō` or `ê`, `î`, `ô`). The circumflex cannot mark both length
and accent: `longVowels: "circumflex"` with `circumflexAccent: "circumflex"`
throws an `OptionError`, since the length mark and the accent would be
written alike.

Some French-language scholarship, without a standard to follow, marks eta
with a grave and omega with a circumflex, and writes no Greek accent:
`longVowels: "grave-circumflex"`, which requires `diacritics.accents:
"remove"`, since the grave of eta would otherwise be the accent of `ὲ`. Read
under it, `è` and `ê` are eta, and `ô` omega; the accents that the style
leaves out are not restored.

```ts
import { convert } from "@humanities/greek-conversion";

const french = {
  transliteration: { longVowels: "grave-circumflex" },
  diacritics: { accents: "remove" },
} as const;

convert("ψυχή, ὕλη, χώρα", "greek", "transliteration", french);
// → psychè, hylè, chôra
convert("hylè, technê", "transliteration", "greek", french);
// → ὑλη, τεχνη
```

Works in this style differ on chi and upsilon: `psychè`, `hylè` and `chôra`,
as by default, or `khôra` (the title of Derrida's essay) with `chi: "kh"`
and `psuchè` with `upsilon: "u"`.

Further options cover nasal gamma, Modern Greek digraphs, systematic `rh`,
double rho, the coronis, numerals, and more; every key and its accepted values
are listed in the [option reference](/reference/options/#transliteration).
Supply the same options when reading transliteration back, and the chosen
spellings are recognized.

Punctuation follows the romanization tables: the Greek question mark is
written `?`, and the ano teleia `;`. `anoTeleia: "middle-dot"` writes the ano
teleia as Greek does, and reads it back:

```ts
import { convert } from "@humanities/greek-conversion";

convert("ναί· ἀλλ’ οὖν;", "greek", "transliteration", {
  transliteration: { anoTeleia: "middle-dot" },
});
// → naí· all’ oũn?
```

A reader follows the convention of its options and does not guess another one:
under `phi: "f"`, `ph` is pi followed by a rough breathing, which is how `πἡ` is
written (`phē`), so that the output reads back as itself. The
[stability policy](/reference/stability/#reading) states which spellings each
reader accepts.

## Restyle a transliteration

In a conversion that keeps the format, the options describe the input as well
as the output: `reencode()` normalizes a text in its own style. Reading
transliteration depends on its options, so to change the style of a
transliteration, say how it is written with `source`:

```ts
import { reencode } from "@humanities/greek-conversion";

reencode("tōn barbarōn", "transliteration", {
  preset: "ala-lc-modern-monotonic",
  source: { preset: "sbl-general" },
});
// → tōn varvarōn

reencode("phílos", "transliteration", {
  transliteration: { phi: "f" },
  source: {},
});
// → fílos
```

`source: {}` is the default style. Without `source`, the first call reads `b`
as μπ, as ALA-LC Modern does, and gives `tōn barmparōn`, and the second reads
`ph` as pi and a rough breathing, and changes nothing. `source` takes the
options of a conversion and replaces them all for reading: the other options,
`greek.accentuation` and `diacritics` included, only write the output. It works
with every function that reads text: `convertDetailed()` reports what the new
style loses, and between two formats, `source` describes the input apart from
the output. A restyle cannot restore what the source style does not note: the
default style writes no coronis.

## Write Beta Code the TLG way

ASCII letter case carries no meaning in Beta Code input: only `*` marks a
capital. Output follows the
[TLG placement rules](https://stephanus.tlg.uci.edu/encoding.php): breathing,
accent, then iota subscript, with the asterisk and marks before an uppercase
letter. Vowel quantity takes the TLG percent codes, `%26` for the macron and
`%27` for the breve, after the accent. As in the TLG, `'` is the apostrophe,
`[1` and `]1` are the parentheses (`(` and `)` being the breathings), `_` is
the dash, and `&`, a shift to the Latin font, is kept as text. Other signs
take their TLG codes as well: those that Beta Code would read as something
else (`/` is `%3`, `*` `%2`, `:` `%10`), and editorial and Byzantine signs
(`†` is `%`, `⟨` `[2`, `⸒` `#532`); the
[reference](/reference/punctuation-and-numerals/#signs-with-a-tlg-code) lists
them. A `#` or `%` code runs to its last digit, so `#12` is not koppa
followed by `2`; a code the library does not read, such as `#1522`, is kept
as text.

```ts
import { convert } from "@humanities/greek-conversion";

convert("A)/NQRWPOS", "beta-code", "greek"); // → ἄνθρωπος
convert("*)/ANQRWPOS", "beta-code", "greek"); // → Ἄνθρωπος
convert("ᾯ", "greek", "beta-code"); // → *(=w|
convert("ᾱ ᾰ", "greek", "beta-code"); // → a%26 a%27
convert("δῆσε(ν)", "greek", "beta-code"); // → dh=se[1n]1
convert("†λόγος/ψυχή⸒", "greek", "beta-code"); // → %lo/gos%3yuxh/#532
convert("ἄνθρωπος", "greek", "beta-code", { preset: "tlg-core" });
// → A)/NQRWPOS
```

After a letter, `?` is the dot that editions put under an uncertain one, its
code in the TLG, and not a question mark, which is `;` or `%1`:

```ts
import { convert } from "@humanities/greek-conversion";

convert("lo/g?os", "beta-code", "greek"); // → λόγ̣ος
convert("ti/s;", "beta-code", "greek"); // → τίς;
convert("ti/s?", "beta-code", "greek"); // → τίς̣
```

`betaCode.case` selects lowercase or uppercase ASCII. Yot is written `#401`,
its TLG code. `j` is read as a final sigma, as the Perseids mapping reads
it.
