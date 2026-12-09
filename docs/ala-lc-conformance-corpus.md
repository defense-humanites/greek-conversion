# ALA-LC conformance corpus

The executable examples in
[`tests/ala_lc_conformance_test.ts`](../tests/ala_lc_conformance_test.ts) are
checked against the Library of Congress's published
[Ancient and Medieval Greek](https://www.loc.gov/catdir/cpso/romanization/greeka.pdf)
and [Modern Greek](https://www.loc.gov/catdir/cpso/romanization/greekm.pdf)
tables, which the `ala-lc-ancient`, `ala-lc-modern-monotonic`, and
`ala-lc-modern-polytonic` presets implement. The
ancient text examples are quoted from the former table; the short modern
examples combine explicit alphabet and notes rows from the latter. The cases
check Latin output, whether `convertDetailed()` detects information loss, and
the stability of re-encoding that Latin output. They do not assert that the
original Greek can be reconstructed from a romanization that omits marks or
replaces alphabetic numerals with decimal numbers.

| Reference | Covered rules | Inverse assessment |
| --- | --- | --- |
| Ancient table, alphabet and examples | `β → b`, `η → ē`, `φ → ph`, `γγ/γκ/γξ/γχ → ng/nk/nx/nch`, archaic koppa `ϙ → ḳ`, digamma `ϝ → w`, lunate sigma `ϲ → s`, rough breathing on vowels and rho, the `h` of a rho that follows another, or of a capital rho that starts a word, supplied where the text does not write it (`ΡΩΜΑΙΚΑ → RHŌMAIKA`, `ΠΥΡΡΟΣ → PYRRHOS`), and contextual `y/u` with omitted diaeresis | Unmarked letters and the selected consonant pairs re-encode stably. Source accents, smooth breathing, coronis, diaeresis, and iota subscript can disappear; those examples report loss. |
| Modern table, alphabet and notes | `β → v`, initial `μπ → b`, initial `ντ → d̲`, positional `γκ → gk/nk/gk`, nasal gamma, `Ῥ/ῥ → Rh/rh`, and omitted polytonic and monotonic marks; in monotonic text, no breathing and no `h` supplied (`Ερρίκος → Errikos`, `ΡΟΔΟΣ → RODOS`, `ala-lc-modern-monotonic`); in polytonic text, the `h` of a rho that follows another, or of a capital rho that starts a word, supplied where the text does not write it (`ΡΟΔΟΣ → RHODOS`, `Πύρρος → Pyrrhos`, `ala-lc-modern-polytonic`) | The selected consonant combinations re-encode stably. Omitted source marks report loss, and so does the rough breathing of a rho that the polytonic preset supplies. |
| Both tables, numeral lists | `ϝʹ/ϛʹ/στʹ → 6`, with `στ` also the units of a longer numeral (`ιστʹ → 16`), `ϙʹ/ϟʹ → 90`, `ϡʹ → 900`, and `͵α/͵αα/͵αβ → 1000/1001/1002` | Decimal output re-encodes stably as decimal text but does not retain the Greek numeral spelling; `convertDetailed()` reports loss. A prefixed sequence that violates the descending numeral order is left untouched. |

## Boundaries still open

| Source rule or example | Why the preset cannot determine it from the input alone |
| --- | --- |
| Ancient table, all-capitals examples such as `ΗΣΙΟΔΟΥ …` → `Hēsiodou …` | Greek capitals do not mark the missing rough breathing of a vowel, which only a dictionary knows, and title-style Latin case requires editorial choices. A mechanical `letterCase` override does not infer either from the text. That of a rho is supplied (`ΑΙΤΙΑ ΡΩΜΑΙΚΑ` → `AITIA RHŌMAIKA`). |
| Ancient example `κεῖται παρ’ Ἅιδῃ` → `keitai par’ Hadē` | The table omits the iota adscript of `Ἅιδῃ`. The engine recognizes the marks on the capital as excluding a diphthong and keeps the iota as a letter; the preset produces `Haidē`. |
| Ancient example `ΑΓΝΩΣΤΩΙ ΘΕΩΙ` (`= Ἀγνώστῳ θεῷ`) → `Agnōstō theō` | The table omits an iota adscript written on the line, in capitals or in lowercase (`τῶι`). Nothing in the letters tells it from an iota of its own (`ΠΡΩΙ`): the preset keeps it as a letter and produces `AGNŌSTŌI THEŌI`; the lowercase form with the iota subscript gives `Agnōstō theō`. |
| Modern table, rough breathing missing from a polytonic text, as in all-capitals text | The polytonic preset supplies that of a rho; that of a vowel needs a dictionary. The current table states the rule among the notes on polytonic text, and says nothing of monotonic text, which has only the acute and the diaeresis: the monotonic preset supplies none (`Ελληνική` gives `Ellēnikē`, `Ερρίκος` gives `Errikos`). The 2010 table supplied it in monotonic text too (`Η υιοθεσία ενηλίκων`, `Hē huiothesia enēlikōn`). |
| Modern table, polytonic versus monotonic identification | The source asks cataloguers to inspect the item or use a publication-date fallback when orthography is unclear. A source string alone cannot supply that bibliographic context, notably in capitals (`ΡΟΔΟΣ`): the choice of preset, `ala-lc-modern-monotonic` or `ala-lc-modern-polytonic`, gives it. |

The selected corpus establishes specific, traceable behavior, not exhaustive
conformance. See the [preset reference](presets.md) for the current options
and [behavior audit](preset-behavior-audit.md) for scope enforcement.
