/**
 * The descriptive metadata of the bundled presets: name, authority, domains,
 * coverage, references, and limitations. It is kept apart from their
 * options, so that a conversion, which needs only the options, does not
 * bundle it.
 *
 * @module
 */
import type { Preset } from "./options.ts";
import { registeredOptions } from "./presets.ts";

/**
 * Implementation status of a preset relative to its cited references.
 * `"complete"` applies every rule of the reference that the text alone
 * determines; `"partial"` leaves out at least one, and the limitations say
 * which. See the preset reference for the full definition. A minor release
 * may add a value: a `switch` over it needs a default case.
 */
export type PresetCoverage = "complete" | "partial";

/** One normative or explanatory source associated with a preset. */
export interface PresetReference {
  /** Human-readable title of what the link leads to. */
  title: string;
  /** Public location of the source. */
  url: string;
}

/** Descriptive information about one bundled conversion preset. */
export interface PresetMetadata {
  /** Stable identifier accepted by {@link ConversionOptions.preset}. */
  id: Preset;
  /** Human-readable preset name. */
  name: string;
  /** Institution or organization responsible for the cited convention. */
  authority: string;
  /** Concise account of the preset's purpose. */
  description: string;
  /** The fields to which the reference applies: periods of Greek, disciplines, or uses. */
  domains: readonly string[];
  /** Relationship between this implementation and the cited reference. */
  coverage: PresetCoverage;
  /** Normative or explanatory sources used to define the preset. */
  references: readonly PresetReference[];
  /** Known deviations, unsupported rules, and interpretation cautions. */
  limitations: readonly string[];
}

const PRESET_METADATA = {
  "ala-lc-ancient": {
    id: "ala-lc-ancient",
    name: "ALA-LC — Ancient and Medieval Greek",
    authority: "American Library Association and Library of Congress",
    description:
      "Romanization profile for Ancient and Medieval Greek before 1454.",
    domains: ["Ancient Greek", "Medieval Greek before 1454"],
    coverage: "complete",
    references: [{
      title: "ALA-LC Romanization Tables: Greek (Ancient and Medieval)",
      url: "https://www.loc.gov/catdir/cpso/romanization/greeka.pdf",
    }],
    limitations: [
      "The table supplies a missing rough breathing. The preset supplies that of a rho that follows another, and of a capital rho that starts a word, which capitals leave out (ΑΙΤΙΑ ΡΩΜΑΙΚΑ, AITIA RHŌMAIKA; ΠΥΡΡΟΣ, PYRRHOS), as the text alone determines them. A lowercase rho written without a breathing takes none: it may be a part of a word (a syllable, an ending) as well as its start. The breathing of a vowel needs a dictionary, that of an initial upsilon included, for its few exceptions (ὔμμες).",
      "An iota adscript, written on the line after its vowel (Ἅιδῃ, τῶι, ΘΕΩΙ), is kept as a letter rather than omitted as the table prescribes (ΑΓΝΩΣΤΩΙ ΘΕΩΙ, Agnōstō theō): it cannot be told mechanically from an iota of its own (ΠΡΩΙ).",
      "Omitted diaeresis is recoverable only in the deterministic contextual y/u cases implemented by the parser.",
      "Stigma, modern koppa, and sampi are documented only as marked numerals: outside a numeral, in the scope of the preset (characters.scope: preset), they are kept in Greek, while the preset named alone writes the engine's spellings.",
      "Yot is not part of the cited ALA-LC inventory: in the scope of the preset (characters.scope: preset), it is kept in Greek, while the preset named alone writes the engine's spelling.",
    ],
  },
  "ala-lc-modern-monotonic": {
    id: "ala-lc-modern-monotonic",
    name: "ALA-LC — Modern Greek, monotonic",
    authority: "American Library Association and Library of Congress",
    description:
      "Romanization profile for Modern Greek after 1453, in monotonic orthography.",
    domains: ["Modern Greek after 1453", "Monotonic orthography"],
    coverage: "complete",
    references: [{
      title: "ALA-LC Romanization Tables: Greek (Modern)",
      url: "https://www.loc.gov/catdir/cpso/romanization/greekm.pdf",
    }],
    limitations: [
      "The table writes the h of a rough breathing, which monotonic text has none of; the preset writes the h of the breathings that a text writes, and supplies none (Ερρίκος, Errikos; ΡΟΔΟΣ, RODOS). For polytonic text, use ala-lc-modern-polytonic.",
      "The contextual mu-pi, nu-tau, and gamma-kappa rules are those the table documents; no other contextual rule is applied.",
      "Digamma, stigma, both koppa forms, and sampi are documented only as marked numerals: outside a numeral, in the scope of the preset (characters.scope: preset), they are kept in Greek, while the preset named alone writes the engine's spellings.",
      "Yot is not part of the cited ALA-LC inventory: in the scope of the preset (characters.scope: preset), it is kept in Greek, while the preset named alone writes the engine's spelling.",
    ],
  },
  "ala-lc-modern-polytonic": {
    id: "ala-lc-modern-polytonic",
    name: "ALA-LC — Modern Greek, polytonic",
    authority: "American Library Association and Library of Congress",
    description:
      "Romanization profile for Modern Greek after 1453, in polytonic orthography.",
    domains: ["Modern Greek after 1453", "Polytonic orthography"],
    coverage: "complete",
    references: [{
      title: "ALA-LC Romanization Tables: Greek (Modern)",
      url: "https://www.loc.gov/catdir/cpso/romanization/greekm.pdf",
    }],
    limitations: [
      "The table supplies a rough breathing missing from polytonic text. The preset supplies that of a rho that follows another, and of a capital rho that starts a word, which capitals leave out (ΡΟΔΟΣ, RHODOS; Πύρρος, Pyrrhos), as the text alone determines them. A lowercase rho written without a breathing takes none: it may be a part of a word as well as its start. The breathing of a vowel needs a dictionary.",
      "An iota adscript, written on the line after its vowel (Ἅιδῃ, τῶι, ΘΕΩΙ), is kept as a letter rather than omitted as the table prescribes (ΑΓΝΩΣΤΩΙ ΘΕΩΙ, Agnōstō theō): it cannot be told mechanically from an iota of its own (ΠΡΩΙ).",
      "The contextual mu-pi, nu-tau, and gamma-kappa rules are those the table documents; no other contextual rule is applied.",
      "Digamma, stigma, both koppa forms, and sampi are documented only as marked numerals: outside a numeral, in the scope of the preset (characters.scope: preset), they are kept in Greek, while the preset named alone writes the engine's spellings.",
      "Yot is not part of the cited ALA-LC inventory: in the scope of the preset (characters.scope: preset), it is kept in Greek, while the preset named alone writes the engine's spelling.",
    ],
  },
  "bnf-ancient": {
    id: "bnf-ancient",
    name: "BnF — Ancient Greek",
    authority: "Bibliothèque nationale de France",
    description:
      "BnF adaptation of ISO 843 for Ancient Greek, with its variant letters.",
    domains: ["Ancient Greek", "French library cataloguing"],
    coverage: "complete",
    references: [{
      title: "Translittération du grec — Kitcat BnF",
      url:
        "https://kitcat.bnf.fr/consignes-catalogage/translitteration-du-grec",
    }],
    limitations: [
      "Context-dependent access-point variants such as kappa → c and chi → kh are not selected automatically.",
      "BnF keraiai are rendered as a comma and acute in transliteration. The acute reads back as the keraia after a consonant, and the comma before c̄ or s̄, but after a vowel the acute reads back as an accent; with the accents removed, the right keraia is written ʹ.",
      "Upper Cypriot syndyazomeno shares U+0306 with the ordinary breve and cannot be distinguished mechanically; lower syndyazomeno is not interpreted as a semantic mark.",
      "The Iliad/Odyssey numeral exception is not selected without the relevant cataloguing context.",
      "An iota adscript, written on the line after its vowel (Ἅιδῃ, τῶι), is kept as a letter rather than written as the cedilla that the table gives the iota subscript and the adscript alike (τῷ and τῶι, tō̧̂).",
      "Where the BnF gives a numeral as a number (a volume, Tómos Βʹ → Tómos 2, example 16), the preset, without that cataloguing context, transliterates it as in a title.",
      "The BnF circumflex and smooth breathing marks and omission of explicit quantity marks apply only to transliteration; missing breathings are never inferred from Greek source text.",
      "Both documented koppa forms collapse to q in BnF transliteration and therefore cannot be distinguished on reverse conversion.",
    ],
  },
  "iso-843-type-1": {
    id: "iso-843-type-1",
    name: "ISO 843:1997 — Type 1 (transliteration)",
    authority: "International Organization for Standardization",
    description:
      "Type 1 transliteration of Greek characters into Latin characters, also that of ELOT 743, the Greek national standard, since its 2001 edition.",
    domains: ["Ancient Greek", "Modern Greek"],
    coverage: "partial",
    references: [{
      title: "ISO 843:1997 (sample pages)",
      url:
        "https://cdn.standards.iteh.ai/samples/5215/ebfdc4425f834833a5fe07c44f2dca79/ISO-843-1997.pdf",
    }],
    limitations: [
      "The apostrophe of the smooth breathing reads back as one before the vowel group of a word, and that of the coronis between its vowel and a letter, in a crasis; elsewhere an apostrophe is punctuation, so that a coronis at the end of a word is reported lost. As the h of a rough breathing, the apostrophe precedes the whole vowel group: a breathing on the first vowel of a pair that could form a diphthong (Ἀίδης) reads back on the second, and the detailed conversion reports it displaced.",
      "Note 2 reads a Latin s followed by a hyphen as medial sigma, for a word divided at the end of a line; the parser treats a hyphen as a word boundary and reads final sigma there.",
      "Table 5 gives the decimal value of the Greek numerals, which note 13 asks for where they number laws, decrees, and other documents. The text does not say which numerals do: the preset keeps a numeral as its letters. text.numerals: decimal writes every marked numeral as a number, up to 9,999, where the table goes to 900,000.",
      "An iota adscript, written on the line after its vowel (τῶι), is kept as a letter rather than written as the cedilla that Table 3 gives the iota subscript and the adscript alike (τῷ, tō̧̂): it cannot be told mechanically from an iota of its own (ΠΡΩΙ).",
      "Table 1 also allows the macron of eta and omega after the letter (I¯, O¯), for where it cannot be set above it (note 12): the preset writes it above, and does not read the other form.",
      "ISO 843 names stigma, koppa, and sampi in its Greek repertoire but does not assign them Type 1 conversions; in the scope of the preset (characters.scope: preset), a conversion to or from transliteration preserves or rejects them, while the preset named alone retains engine defaults.",
      "The standard's single named koppa cannot be identified unambiguously with the engine's separate archaic-koppa entry; transliteration in the scope of the preset reports this unresolved mapping.",
    ],
  },
  "iso-843-type-2": {
    id: "iso-843-type-2",
    name: "ISO 843:1997 — Type 2 (transcription)",
    authority: "International Organization for Standardization",
    description:
      "Type 2 transcription of Greek characters into Latin characters, favouring pronunciation over reversibility: the transcription of ELOT 743, the Greek national standard, for identity documents, road signs, and maps, which the United Nations and BGN/PCGN adopted for geographical names.",
    domains: ["Modern Greek", "Ancient Greek"],
    coverage: "partial",
    references: [
      {
        title: "ISO 843:1997 (sample pages)",
        url:
          "https://cdn.standards.iteh.ai/samples/5215/ebfdc4425f834833a5fe07c44f2dca79/ISO-843-1997.pdf",
      },
      {
        title:
          "BGN/PCGN, Romanization of Greek: ELOT 743 System, 1996 Agreement",
        url:
          "https://assets.publishing.service.gov.uk/media/5ab4df04e5274a1aa2d41460/ROMANIZATION_OF_GREEK.pdf",
      },
      {
        title:
          "UNGEGN, Report on the Current Status of United Nations Romanization Systems for Geographical Names: Greek",
        url:
          "https://unstats.un.org/unsd/ungegn/working_groups/wg5/documents/wgrr4greek.pdf",
      },
    ],
    limitations: [
      "A transcription is not reversible by design: the v and f of αυ, ευ, ηυ read back as beta and phi, i and o as iota and omicron, and b at the edge of a word as μπ; the detailed conversion reports these losses. An o without marks before a y without diaeresis reads back as omega: Table 2 does not list ωυ, which the preset writes letter by letter, as note 8 has the combinations that the table gives in parentheses converted, while ου is written ou, or oy with an accent or a diaeresis (note 9).",
      "Reading back is designed for the preset's own output: an e with a circumflex is read as εῦ before v or f, where Type 2 writes it, and otherwise as epsilon with a circumflex, which document validation rejects.",
      "Under monotonic accentuation, í, pós, zoí (ή, πώς, ζωή) read back as monosyllables, which lose their accent: reencode() to monotonic Greek first.",
      "Notes 3 and 4 list the letters of the modern alphabet; before an archaic letter, the upsilon of αυ, ευ, ηυ follows that letter's sound (f before stigma, koppa, sampi; v before digamma and yot), and any non-letter after it counts as the end of the word.",
      "The apostrophe of the smooth breathing reads back as one before the vowel group of a word, and that of the coronis between its vowel and a letter, in a crasis; elsewhere an apostrophe is punctuation, so that a coronis at the end of a word is reported lost. As the h of a rough breathing, the apostrophe precedes the whole vowel group: a breathing on the first vowel of a pair that could form a diphthong (Ἀίδης) reads back on the second, and the detailed conversion reports it displaced.",
      "Note 2 reads a Latin s followed by a hyphen as medial sigma, for a word divided at the end of a line; the parser treats a hyphen as a word boundary and reads final sigma there.",
      "Table 5 gives the decimal value of the Greek numerals, which note 13 asks for where they number laws, decrees, and other documents. The text does not say which numerals do: the preset keeps a numeral as its letters. text.numerals: decimal writes every marked numeral as a number, up to 9,999, where the table goes to 900,000.",
      "An iota adscript, written on the line after its vowel (τῶι), is kept as a letter rather than written as the cedilla that Table 3 gives the iota subscript and the adscript alike (τῷ, tô̧): it cannot be told mechanically from an iota of its own (ΠΡΩΙ).",
      "ISO 843 names stigma, koppa, and sampi in its Greek repertoire but does not assign them Type 2 conversions; in the scope of the preset (characters.scope: preset), a conversion to or from transliteration preserves or rejects them, while the preset named alone retains engine defaults.",
      "The standard's single named koppa cannot be identified unambiguously with the engine's separate archaic-koppa entry; transliteration in the scope of the preset reports this unresolved mapping.",
      "The preset follows ISO 843 where BGN/PCGN departs from it. BGN/PCGN marks the stress of every word of more than one syllable, in capitals too (ΑΘΗΝΑ, Athína), and no accent in an abbreviation (note 1); the preset writes the accents that the source writes. BGN/PCGN writes the grave and the circumflex as an acute and ignores the other marks (note 3), which Table 3 of ISO 843 keeps (καὶ, kaì; ἡ, hi).",
      "The transliteration of the UN system, a reversible version of this transcription that adds a macron below to some letters (ISO 843, Annex B), is not implemented: it would make a preset of its own, for the UN system.",
    ],
  },
  "perseus": {
    id: "perseus",
    name: "Perseus Beta Code — Letters and diacritics",
    authority: "Perseus Digital Library",
    description:
      "Lowercase-ASCII subset of TLG Beta Code used by the Perseus Digital Library project.",
    domains: ["Polytonic Greek", "Perseus and Morpheus interchange"],
    coverage: "complete",
    references: [
      {
        title: "The Care and Feeding of Morpheus",
        url:
          "https://github.com/PerseusDL/morpheus/blob/master/doc/morpheus.html",
      },
      {
        title: "Perseids Tools Beta Code JSON mappings",
        url: "https://github.com/perseids-tools/beta-code-json",
      },
      {
        title: "TLG Beta Code Quick Reference Guide",
        url: "https://stephanus.tlg.uci.edu/encoding/quickbeta.pdf",
      },
    ],
    limitations: [
      "The Perseus subset covers letters, accents, breathings, diaeresis, and iota subscript; TLG markup escapes are outside its scope.",
      "The cited Perseids mapping contains the standard alphabet and lunate sigma, but none of the engine's six additional letter entries (digamma, yot, stigma, either koppa, or sampi): in the scope of the preset (characters.scope: preset), they are kept in Greek, while the preset named alone writes the engine's Beta Code.",
      "The dot below is read and written ?, as the TLG codes it; the cited Perseids mapping has no code for it.",
    ],
  },
  "sbl-general": {
    id: "sbl-general",
    name: "SBL — General-purpose style",
    authority: "Society of Biblical Literature",
    description:
      "The Greek transliteration of the SBL Handbook: η and ω with a macron, h for the rough breathing, and no accent, iota subscript, or diaeresis.",
    domains: ["Ancient Greek", "Biblical studies", "General readers"],
    coverage: "complete",
    references: [{
      title: "The SBL Handbook of Style, second edition, §5.3 (Greek)",
      url: "https://archive.org/details/sblhandbookofsty0000unse_g7i4/",
    }],
    limitations: [
      "The Handbook gives one style for Greek, the general-purpose one: for academic readers, it asks for Greek characters.",
      "The Handbook writes u in five diphthongs (au, eu, ēu, ou, ui) and y elsewhere: ωυ, which its note does not list, is written ōy (Μωυσῆς, Mōysēs; ἑωυτοῦ, heōytou), where the ALA-LC table and the defaults write ōu. A diaeresis that the Greek writes there (Μωϋσῆς) is left out as the others are, and the two spellings are written alike.",
      "The Handbook makes no provision for the digamma or the other archaic letters, and asks for Greek characters where they matter: in the scope of the preset (characters.scope: preset), they are kept in Greek, while the preset named alone writes the engine's spellings.",
    ],
  },
  "tlg-core": {
    id: "tlg-core",
    name: "TLG Beta Code — Core subset",
    authority: "Thesaurus Linguae Graecae",
    description:
      "Canonical Beta Code together with the TLG characters implemented by the engine.",
    domains: ["Polytonic Greek", "Beta Code interchange"],
    coverage: "partial",
    references: [{
      title: "TLG Beta Code Quick Reference Guide",
      url: "https://stephanus.tlg.uci.edu/encoding/quickbeta.pdf",
    }],
    limitations: [
      "The TLG character inventory contains more than one thousand assignments; only the Greek alphabet and the documented additional characters and punctuation are implemented.",
      "The en dash (%19) is not read, nor #4, which the Beta Code Manual deprecates for #1, #2, or #3 and which names no single letter. Punctuation outside the implemented set, such as the en dash, is written as it is, outside ASCII.",
    ],
  },
} as const satisfies Record<Preset, PresetMetadata>;

/** Returns detached metadata for every bundled preset. */
export function listPresetMetadata(): readonly PresetMetadata[] {
  return Object.values(PRESET_METADATA).map((metadata) =>
    cloneMetadata(metadata)
  );
}

/**
 * Returns detached descriptive metadata for one bundled preset.
 *
 * @throws {RangeError} If the identifier is not registered at runtime.
 */
export function getPresetMetadata(preset: Preset): PresetMetadata {
  registeredOptions(preset);
  return cloneMetadata(PRESET_METADATA[preset]);
}

function cloneMetadata(metadata: PresetMetadata): PresetMetadata {
  return {
    ...metadata,
    domains: [...metadata.domains],
    references: metadata.references.map((reference) => ({ ...reference })),
    limitations: [...metadata.limitations],
  };
}
