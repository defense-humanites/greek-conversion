---
title: "Choosing a preset"
description: "The presets that implement published conventions, what each one loses, and how to refine them."
---

A preset bundles the options that implement one published convention, so that a
single name selects a romanization standard or a Beta Code dialect. This page
lists the nine presets, compares how each one writes Greek and what it loses,
and shows how your own options refine one; each preset states its references and
what it leaves out.

## The presets

Nine presets cover the common library, scholarly, and interchange conventions:

| Preset                    | Target          | Greek           | Coverage | For                                                                      |
| ------------------------- | --------------- | --------------- | -------- | ------------------------------------------------------------------------ |
| `ala-lc-ancient`          | transliteration | Ancient         | complete | Library romanization, Medieval Greek included (before 1454)              |
| `ala-lc-modern-monotonic` | transliteration | Modern          | complete | Library romanization after 1453, monotonic text: no breathing, no h      |
| `ala-lc-modern-polytonic` | transliteration | Modern          | complete | Library romanization after 1453, polytonic text: h of rho supplied       |
| `bnf-ancient`             | transliteration | Ancient         | complete | BnF/ISO-based romanization for cataloguing                               |
| `iso-843-type-1`          | transliteration | Ancient, Modern | partial  | Strict, reversible transliteration; also ELOT 743                        |
| `iso-843-type-2`          | transliteration | Ancient, Modern | partial  | Transcription by the sound of Modern Greek, as ELOT 743: passports, maps |
| `sbl-general`             | transliteration | Ancient         | complete | Biblical studies, as the SBL Handbook writes Greek: no accent            |
| `tlg-core`                | Beta Code       | Ancient         | partial  | Uppercase-ASCII TLG Beta Code for polytonic interchange                  |
| `perseus`                 | Beta Code       | Ancient         | complete | Lowercase-ASCII Beta Code for Perseus and Morpheus                       |

The coverage says how a preset stands to its reference. A `complete` preset
applies every rule of the reference that the text alone determines; what
takes a dictionary or the cataloguing context is among its limitations. A
`partial` preset leaves out at least one such rule, which its limitations
name. Neither is a certification: the
[preset reference](/reference/presets/) gives the references and the
limitations of each.

Without a preset, the transliteration is the library's own: the letters of the
SBL Handbook, with the accents, iota subscript, diaeresis, and quantity marks
that the Handbook leaves out, and one pair of letters written otherwise:
`ωυ` is `ōu`, as in the ALA-LC table, where `sbl-general` writes `ōy`. The
Handbook gives Greek a single style, for
general readers, which `sbl-general` writes; for academic readers, it asks for
Greek characters.

Select one with `preset`:

```ts
import { convert } from "@humanities/greek-conversion";

convert("Φίληβος ἢ Περὶ ἡδονῆς", "greek", "transliteration", {
  preset: "ala-lc-ancient",
});
// → Philēbos ē Peri hēdonēs

convert("Βίος Μπάλα", "greek", "transliteration", {
  preset: "ala-lc-modern-monotonic",
});
// → Vios Bala

convert("Εύβοια, Ευρώπη, αυτός", "greek", "transliteration", {
  preset: "iso-843-type-2",
});
// → Évvoia, Evrópi, aftós
```

Type 2 follows pronunciation and is not reversible: `convertDetailed()` reports
what it loses, such as eta written `i` or the upsilon of `ευ` written `v`.
[What each preset loses](#what-each-preset-loses) compares the nine on a
monotonic and a polytonic text, and the pages on
[Ancient](/guide/ancient-greek/),
[Byzantine and Medieval](/guide/byzantine-greek/), and
[Modern Greek](/guide/modern-greek/) say which ones apply to each.

## How each preset writes Greek

The conventions differ on a few letters, on the vowel pairs with upsilon, on
the digraphs of Modern Greek, and on the marks they keep. These tables give
what each transliteration preset returns; the two Beta Code presets write the
same codes, `tlg-core` in capitals and `perseus` in lowercase.

<!-- BEGIN GENERATED PRESET COMPARISON -->
<!-- This section is generated. Do not edit it directly. -->

**Letters**

| Preset | <span class="form" lang="el">β</span> | <span class="form" lang="el">η</span> | <span class="form" lang="el">υ</span> | <span class="form" lang="el">φ</span> | <span class="form" lang="el">χ</span> | <span class="form" lang="el">ω</span> |
| --- | --- | --- | --- | --- | --- | --- |
| No preset (the default) | <span class="form">b</span> | <span class="form">ē</span> | <span class="form">y</span> | <span class="form">ph</span> | <span class="form">ch</span> | <span class="form">ō</span> |
| `ala-lc-ancient` | <span class="form">b</span> | <span class="form">ē</span> | <span class="form">y</span> | <span class="form">ph</span> | <span class="form">ch</span> | <span class="form">ō</span> |
| `ala-lc-modern-monotonic` | <span class="form">v</span> | <span class="form">ē</span> | <span class="form">y</span> | <span class="form">ph</span> | <span class="form">ch</span> | <span class="form">ō</span> |
| `ala-lc-modern-polytonic` | <span class="form">v</span> | <span class="form">ē</span> | <span class="form">y</span> | <span class="form">ph</span> | <span class="form">ch</span> | <span class="form">ō</span> |
| `bnf-ancient` | <span class="form">b</span> | <span class="form">ē</span> | <span class="form">y</span> | <span class="form">ph</span> | <span class="form">ch</span> | <span class="form">ō</span> |
| `iso-843-type-1` | <span class="form">v</span> | <span class="form">ī</span> | <span class="form">y</span> | <span class="form">f</span> | <span class="form">ch</span> | <span class="form">ō</span> |
| `iso-843-type-2` | <span class="form">v</span> | <span class="form">i</span> | <span class="form">y</span> | <span class="form">f</span> | <span class="form">ch</span> | <span class="form">o</span> |
| `sbl-general` | <span class="form">b</span> | <span class="form">ē</span> | <span class="form">y</span> | <span class="form">ph</span> | <span class="form">ch</span> | <span class="form">ō</span> |

**Vowel pairs with upsilon**

| Preset | <span class="form" lang="el">αυτός</span> | <span class="form" lang="el">ευχή</span> | <span class="form" lang="el">ούτε</span> |
| --- | --- | --- | --- |
| No preset (the default) | <span class="form">autós</span> | <span class="form">euchḗ</span> | <span class="form">oúte</span> |
| `ala-lc-ancient` | <span class="form">autos</span> | <span class="form">euchē</span> | <span class="form">oute</span> |
| `ala-lc-modern-monotonic` | <span class="form">autos</span> | <span class="form">euchē</span> | <span class="form">oute</span> |
| `ala-lc-modern-polytonic` | <span class="form">autos</span> | <span class="form">euchē</span> | <span class="form">oute</span> |
| `bnf-ancient` | <span class="form">autós</span> | <span class="form">euchḗ</span> | <span class="form">oúte</span> |
| `iso-843-type-1` | <span class="form">autós</span> | <span class="form">euchī́</span> | <span class="form">oúte</span> |
| `iso-843-type-2` | <span class="form">aftós</span> | <span class="form">efchí</span> | <span class="form">oúte</span> |
| `sbl-general` | <span class="form">autos</span> | <span class="form">euchē</span> | <span class="form">oute</span> |

**Gamma before a velar, and the digraphs of Modern Greek**

| Preset | <span class="form" lang="el">άγγελος</span> | <span class="form" lang="el">αγκαλιά</span> | <span class="form" lang="el">μπαμπάς</span> | <span class="form" lang="el">ντομάτα</span> |
| --- | --- | --- | --- | --- |
| No preset (the default) | <span class="form">ángelos</span> | <span class="form">ankaliá</span> | <span class="form">mpampás</span> | <span class="form">ntomáta</span> |
| `ala-lc-ancient` | <span class="form">angelos</span> | <span class="form">ankalia</span> | <span class="form">mpampas</span> | <span class="form">ntomata</span> |
| `ala-lc-modern-monotonic` | <span class="form">angelos</span> | <span class="form">ankalia</span> | <span class="form">bampas</span> | <span class="form">d̲omata</span> |
| `ala-lc-modern-polytonic` | <span class="form">angelos</span> | <span class="form">ankalia</span> | <span class="form">bampas</span> | <span class="form">d̲omata</span> |
| `bnf-ancient` | <span class="form">ággelos</span> | <span class="form">agkaliá</span> | <span class="form">mpampás</span> | <span class="form">ntomáta</span> |
| `iso-843-type-1` | <span class="form">ággelos</span> | <span class="form">agkaliá</span> | <span class="form">mpampás</span> | <span class="form">ntomáta</span> |
| `iso-843-type-2` | <span class="form">ángelos</span> | <span class="form">agkaliá</span> | <span class="form">bampás</span> | <span class="form">ntomáta</span> |
| `sbl-general` | <span class="form">angelos</span> | <span class="form">ankalia</span> | <span class="form">mpampas</span> | <span class="form">ntomata</span> |

**Breathings, iota subscript, and accents**

| Preset | <span class="form" lang="el">ἁ</span> | <span class="form" lang="el">ἀ</span> | <span class="form" lang="el">ᾳ</span> | <span class="form" lang="el">ά</span> | <span class="form" lang="el">ῶ</span> |
| --- | --- | --- | --- | --- | --- |
| No preset (the default) | <span class="form">ha</span> | <span class="form">a</span> | <span class="form">a̧</span> | <span class="form">á</span> | <span class="form">ō̃</span> |
| `ala-lc-ancient` | <span class="form">ha</span> | <span class="form">a</span> | <span class="form">a</span> | <span class="form">a</span> | <span class="form">ō</span> |
| `ala-lc-modern-monotonic` | <span class="form">ha</span> | <span class="form">a</span> | <span class="form">a</span> | <span class="form">a</span> | <span class="form">ō</span> |
| `ala-lc-modern-polytonic` | <span class="form">ha</span> | <span class="form">a</span> | <span class="form">a</span> | <span class="form">a</span> | <span class="form">ō</span> |
| `bnf-ancient` | <span class="form">ha</span> | <span class="form">a̓</span> | <span class="form">a̧</span> | <span class="form">á</span> | <span class="form">ō̂</span> |
| `iso-843-type-1` | <span class="form">ha</span> | <span class="form">’a</span> | <span class="form">a̧</span> | <span class="form">á</span> | <span class="form">ō̂</span> |
| `iso-843-type-2` | <span class="form">ha</span> | <span class="form">’a</span> | <span class="form">a̧</span> | <span class="form">á</span> | <span class="form">ô</span> |
| `sbl-general` | <span class="form">ha</span> | <span class="form">a</span> | <span class="form">a</span> | <span class="form">a</span> | <span class="form">ō</span> |

<!-- END GENERATED PRESET COMPARISON -->

Every key behind these spellings, with its values and the presets that select
each, is in the [option reference](/reference/options/).

## What each preset loses

A convention that drops marks or merges letters does not convert back to the
Greek it was given. The table says what `convertDetailed()` reports as lost
when each preset writes two reference texts, one monotonic and one polytonic.
It is computed from the library, and covers these two texts only: a letter
form such as `ϐ`, or a hiatus marked by a breathing alone, adds losses of its
own (see [Knowing what a conversion loses](/guide/losses/)).

<!-- BEGIN GENERATED LOSS PROFILE -->
<!-- This section is generated. Do not edit it directly. -->

- Monotonic: Η Αθήνα είναι η πρωτεύουσα της Ελλάδας· ο Ταΰγετος, το προϊόν, ευχαριστώ, αυτός, άγγελος, μπαμπάς.
- Polytonic: Ἐν ἀρχῇ ἦν ὁ λόγος, καὶ ὁ λόγος ἦν πρὸς τὸν θεόν· Ῥόδος, ᾠδή, εὖ, ἄϋλος, κἀγώ.

| Preset | Lost from the monotonic text | Lost from the polytonic text |
| --- | --- | --- |
| No preset (the default) | The absence of a breathing | Coronis |
| `ala-lc-ancient` | Accents; diaeresis | Accents; smooth breathing; iota subscript; coronis |
| `ala-lc-modern-monotonic` | Accents; diaeresis | Accents; smooth breathing; iota subscript; coronis |
| `ala-lc-modern-polytonic` | Accents; diaeresis | Accents; smooth breathing; iota subscript; coronis |
| `bnf-ancient` | Nothing | Nothing |
| `iso-843-type-1` | Nothing | Nothing |
| `iso-843-type-2` | The letters eta, omega, upsilon | The letters eta, omega |
| `perseus` | Nothing | Nothing |
| `sbl-general` | Accents; diaeresis | Accents; smooth breathing; iota subscript; coronis |
| `tlg-core` | Nothing | Nothing |

<!-- END GENERATED LOSS PROFILE -->

"Nothing" means that the output converts back to the same text under the same
preset. Among the transliterations, `bnf-ancient` and `iso-843-type-1` convert
both texts back.

## Refine a preset

Your own options override only the fields they name; the rest of the preset
stays in force. Defaults apply first, then the preset, then your options:

```ts
import { convert } from "@humanities/greek-conversion";

convert("Βίος Μπάλα", "greek", "transliteration", {
  preset: "ala-lc-modern-monotonic",
  transliteration: { beta: "b" },
});
// → Bios Bala
```

## A preset's style, and its scope

A preset named alone is a style: it says how letters and marks are written,
and converts every letter that the library knows, those that its reference
does not provide for included. The SBL Handbook gives the digamma no
spelling, and `sbl-general` writes it as the library does:

```ts
import { convert } from "@humanities/greek-conversion";

convert("ὁ ϝάναξ", "greek", "transliteration", { preset: "sbl-general" });
// → ho wanax
```

To hold a text to what the reference covers, convert in the scope of the
preset: a letter that the reference leaves out is kept as it is written, and
reported, or the text is rejected.

```ts
import { convert } from "@humanities/greek-conversion";

convert("ὁ ϝάναξ", "greek", "transliteration", {
  preset: "sbl-general",
  characters: { scope: "preset" },
});
// → ho ϝanax
```

The playground converts in the scope of the preset chosen, which is why its
output can differ from that of the preset named alone.
[A preset's style, and its scope](/guide/options/#a-presets-style-and-its-scope)
explains how to reject them, and the
[preset repertoire audit](/reference/preset-repertoire-audit/) which letters
each preset keeps.

## References and limits

Each preset documents its references, its coverage, and what it does not
implement, both in the
[preset reference](/reference/presets/)
and at run time:

```ts
import {
  DEFAULT_CONVERSION_OPTIONS,
  getPresetMetadata,
  resolveConversionOptions,
} from "@humanities/greek-conversion";

getPresetMetadata("bnf-ancient").coverage; // → complete
DEFAULT_CONVERSION_OPTIONS.transliteration.longVowels; // → macron
resolveConversionOptions({ preset: "sbl-general" }).diacritics.accents;
// → remove
```

A preset implements what can be done mechanically from the text. It does not
supply the rough breathing of a vowel missing from the source, or anything else
that needs a dictionary. Under `transliteration.rho: "contextual"`, the one `h`
it writes without a breathing is that of a capital rho that starts a word, or
of a rho that follows another. The
[preset behavior audit](/reference/preset-behavior-audit/)
lists those limits for each standard.
