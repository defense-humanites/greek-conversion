import { test } from "node:test";
import { assertEquals, assertNfcEquals } from "./assertions.ts";
import {
  convert,
  convertDetailed,
  DEFAULT_CONVERSION_OPTIONS,
  getPresetMetadata,
  getPresetOptions,
  listPresetMetadata,
  resolveConversionOptions,
} from "../src/mod.ts";
import { parse } from "../src/document.ts";

test("exposes descriptive metadata for every preset", () => {
  assertEquals(listPresetMetadata().map(({ id }) => id), [
    "ala-lc-ancient",
    "ala-lc-modern-monotonic",
    "ala-lc-modern-polytonic",
    "bnf-ancient",
    "iso-843-type-1",
    "iso-843-type-2",
    "perseus",
    "sbl-general",
    "tlg-core",
  ]);

  assertEquals(getPresetMetadata("ala-lc-ancient"), {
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
  });

  assertEquals(getPresetMetadata("perseus"), {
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
  });
});

test("returns detached preset metadata", () => {
  const first = getPresetMetadata("tlg-core");
  const second = getPresetMetadata("tlg-core");

  (first.domains as string[]).push("Changed domain");
  first.references[0].title = "Changed title";
  (first.limitations as string[]).length = 0;

  assertEquals(second.domains.includes("Changed domain"), false);
  assertEquals(
    second.references[0].title,
    "TLG Beta Code Quick Reference Guide",
  );
  assertEquals(second.limitations.length, 2);
});

test("resolves custom options after nested preset options", () => {
  const resolved = resolveConversionOptions({
    preset: "ala-lc-modern-monotonic",
    diacritics: { accents: "preserve" },
    transliteration: { beta: "b" },
    text: { letterCase: "uppercase" },
  });

  assertEquals(resolved, {
    ...DEFAULT_CONVERSION_OPTIONS,
    diacritics: {
      ...DEFAULT_CONVERSION_OPTIONS.diacritics,
      smoothBreathing: "remove",
      roughBreathing: "preserve",
      coronis: "remove",
      diaeresis: "remove",
      iotaSubscript: "remove",
      quantity: "remove",
      overline: "remove",
    },
    transliteration: {
      ...DEFAULT_CONVERSION_OPTIONS.transliteration,
      beta: "b",
      muPi: "b-initial",
      nasalGamma: "nasal-medial-kappa",
      nuTau: "d-underline-initial",
      rho: "marked",
      upsilon: "y-with-diphthong-u",
    },
    text: {
      ...DEFAULT_CONVERSION_OPTIONS.text,
      numerals: "decimal",
      letterCase: "uppercase",
    },
  });
});

test("publishes immutable effective defaults", () => {
  const longVowels: "macron" =
    DEFAULT_CONVERSION_OPTIONS.transliteration.longVowels;

  assertEquals(resolveConversionOptions(), DEFAULT_CONVERSION_OPTIONS);
  assertEquals(longVowels, "macron");
  assertEquals(Object.isFrozen(DEFAULT_CONVERSION_OPTIONS), true);
  for (
    const group of [
      "transliteration",
      "greek",
      "betaCode",
      "text",
      "diacritics",
    ] as const
  ) {
    assertEquals(Object.isFrozen(DEFAULT_CONVERSION_OPTIONS[group]), true);
  }
});

test("returns detached preset option objects", () => {
  const first = getPresetOptions("ala-lc-modern-monotonic");
  const second = getPresetOptions("ala-lc-modern-monotonic");

  first.transliteration!.beta = "b";
  assertEquals(second.transliteration!.beta, "v");
});

test("rejects unknown preset names at runtime", () => {
  let error: unknown;
  try {
    resolveConversionOptions({ preset: "unknown" as never });
  } catch (caught) {
    error = caught;
  }

  assertEquals(error instanceof RangeError, true);
  assertEquals(
    (error as Error).message,
    'Unknown conversion preset: unknown; expected one of "ala-lc-ancient", "ala-lc-modern-monotonic", "ala-lc-modern-polytonic", "bnf-ancient", "iso-843-type-1", "iso-843-type-2", "perseus", "sbl-general", "tlg-core".',
  );

  error = undefined;
  try {
    getPresetMetadata("unknown" as never);
  } catch (caught) {
    error = caught;
  }
  assertEquals(error instanceof RangeError, true);
});

test("applies ISO 843 Type 1 spellings", () => {
  assertNfcEquals(
    convert("βήτα ἄγγελος φύσις κἀγώ", "greek", "transliteration", {
      preset: "iso-843-type-1",
    }),
    "vī́ta ’ággelos fýsis ka’gṓ",
  );
});

test("ISO and BnF restrict upsilon-u to au, eu, and ou", () => {
  const greek = "υ αυ ευ ου ηυ υι ωυ αϋ άυ";
  assertNfcEquals(
    convert(greek, "greek", "transliteration", {
      preset: "iso-843-type-1",
    }),
    "y au eu ou īy yi ōy aÿ áy",
  );
  assertNfcEquals(
    convert(greek, "greek", "transliteration", { preset: "bnf-ancient" }),
    "y au eu ou ēy yi ōy aÿ áy",
  );
  for (const preset of ["iso-843-type-1", "bnf-ancient"] as const) {
    assertNfcEquals(
      convert("au eu ou", "transliteration", "transliteration", { preset }),
      "au eu ou",
    );
    assertEquals(
      convert("a", "transliteration", "transliteration", { preset }),
      "a",
    );
  }
});

test("BnF renders keraiai only in transliteration and reports their loss", () => {
  const greek = "βʹ ͵αʹ, βʹ";
  const options = { preset: "bnf-ancient" } as const;
  const result = convertDetailed(greek, "greek", "transliteration", options);

  assertNfcEquals(result.output, "b́ ,á, b́");
  assertEquals(result.lossy, true);
  assertEquals(result.losses.length > 0, true);
  const markedVowel = convertDetailed(
    "αʹ",
    "greek",
    "transliteration",
    options,
  );
  assertEquals(markedVowel.output, "á");
  assertEquals(markedVowel.losses.some(({ index }) => index === 1), true);
  assertEquals(
    convert("αʹ", "greek", "transliteration", options),
    convert("ά", "greek", "transliteration", options),
  );
  assertEquals(
    convert("αʹ", "greek", "transliteration", {
      preset: "bnf-ancient",
      text: { numerals: "decimal" },
    }),
    "1",
  );
  assertNfcEquals(
    convert(greek, "greek", "transliteration", {
      preset: "iso-843-type-1",
    }),
    "vʹ ͵aʹ, vʹ",
  );
  assertNfcEquals(convert(greek, "greek", "greek", options), greek);
  assertNfcEquals(
    convert(greek, "greek", "beta-code", options),
    "b# #22a#, b#",
  );
  assertNfcEquals(
    convert(greek, "greek", "transliteration", {
      preset: "bnf-ancient",
      transliteration: { keraia: "greek" },
    }),
    "bʹ ͵aʹ, bʹ",
  );
});

test("BnF distinguishes structural length from explicit quantity marks", () => {
  const options = { preset: "bnf-ancient" } as const;

  assertNfcEquals(
    convert("ἄ ὦ ῆ ᾱ ᾰ ποιῇ", "greek", "transliteration", options),
    "a̓́ ō̓̂ ē̂ a a poiȩ̄̂",
  );
  const etaWithCircumflex = convert(
    "ποιῇ",
    "greek",
    "transliteration",
    options,
  );
  assertEquals(
    convert(etaWithCircumflex, "transliteration", "transliteration", options),
    etaWithCircumflex,
  );
  assertNfcEquals(
    convert("a̓́", "transliteration", "greek", options),
    "ἄ",
  );
  assertNfcEquals(
    convert("ᾱ ᾰ", "greek", "greek", options),
    "ᾱ ᾰ",
  );
  assertNfcEquals(
    convert("ᾱ ᾰ", "greek", "transliteration", {
      preset: "bnf-ancient",
      transliteration: { quantity: "preserve" },
    }),
    "ā ă",
  );
  assertEquals(
    convertDetailed("ᾱ", "greek", "transliteration", options).lossy,
    true,
  );
});

test("ISO Type 1 uses apostrophe and distinct punctuation for cited marks", () => {
  const options = { preset: "iso-843-type-1" } as const;

  assertNfcEquals(
    convert("ἄ αὐ;·", "greek", "transliteration", options),
    "’á ’au?;",
  );
  assertNfcEquals(
    convert("ἄ;·", "greek", "transliteration", {
      preset: "bnf-ancient",
    }),
    "a̓́?;",
  );
  assertEquals(convert(";·", "greek", "transliteration", options), "?;");
});

test("applies ancient ALA-LC policies without inferring breathings", () => {
  assertNfcEquals(
    convert(
      "Ἡσίοδου ἄϋλος υἱός κἀγώ βʹ",
      "greek",
      "transliteration",
      { preset: "ala-lc-ancient" },
    ),
    "Hēsiodou aylos huios kagō 2",
  );
});

test("contextual y retains an omitted diaeresis semantically", () => {
  const options = { preset: "ala-lc-ancient" } as const;
  const once = convert("ἄϋλος", "greek", "transliteration", options);

  assertEquals(once, "aylos");
  assertEquals(
    convert(once, "transliteration", "transliteration", options),
    once,
  );
  const reparsed = parse(once, "transliteration", options);
  assertEquals(reparsed[1].kind, "grapheme");
  if (reparsed[1].kind === "grapheme") {
    assertEquals(reparsed[1].diacritics.has("diaeresis"), true);
  }
});

test("applies modern ALA-LC contextual spellings", () => {
  assertNfcEquals(
    convert(
      "Βίος Μπάλα ΝΤΟ αγκά αγκ βʹ",
      "greek",
      "transliteration",
      { preset: "ala-lc-modern-monotonic" },
    ),
    "Vios Bala D̲O anka agk 2",
  );
});

test("the SBL preset writes no mark but the rough breathing", () => {
  // The SBL Handbook (§5.3) makes no provision for accents, the iota
  // subscript, or the diaeresis, which the default transliteration keeps.
  assertNfcEquals(
    convert("ἄϋλος υἱός ᾠδῇ Ἠσαΐας", "greek", "transliteration"),
    "áÿlos huiós ō̧dȩ̄̃ Ēsaḯas",
  );
  assertNfcEquals(
    convert("ἄϋλος υἱός ᾠδῇ Ἠσαΐας", "greek", "transliteration", {
      preset: "sbl-general",
    }),
    "aylos huios ōdē Ēsaias",
  );
});

test("core presets remain conservative and mixable", () => {
  assertNfcEquals(
    convert("ϲοϲ", "greek", "beta-code", { preset: "tlg-core" }),
    "S3OS3",
  );
  assertNfcEquals(
    convert("κἀγώ", "greek", "transliteration", {
      preset: "bnf-ancient",
      transliteration: { coronis: "greek" },
    }),
    "ka᾽gṓ",
  );
  assertNfcEquals(
    convert("ϟϙ", "greek", "transliteration", { preset: "bnf-ancient" }),
    "qq",
  );
  assertNfcEquals(
    convert("ϳ", "greek", "beta-code", { preset: "tlg-core" }),
    "#401",
  );
  assertNfcEquals(
    convert("ϙ", "greek", "transliteration", {
      preset: "bnf-ancient",
      transliteration: { archaicKoppa: "k-dot-below" },
    }),
    "ḳ",
  );
});

test("Perseus emits lowercase Beta Code", () => {
  assertNfcEquals(
    convert("Ἄνθρωπος", "greek", "beta-code", { preset: "perseus" }),
    "*)/anqrwpos",
  );
});

test("convertDetailed reports losses introduced by presets", () => {
  const result = convertDetailed(
    "ἄνθρωπος",
    "greek",
    "transliteration",
    { preset: "ala-lc-ancient" },
  );

  assertEquals(result.lossy, true);
  assertEquals(
    result.losses.map(({ code, diacritic }) => ({ code, diacritic })),
    [
      { code: "removed-diacritic", diacritic: "smooth" },
      { code: "removed-diacritic", diacritic: "acute" },
    ],
  );

  const bnfKoppa = convertDetailed(
    "ϙ",
    "greek",
    "transliteration",
    { preset: "bnf-ancient" },
  );
  assertEquals(bnfKoppa.output, "q");
  assertEquals(bnfKoppa.losses.map((loss) => loss.code), [
    "unrepresented-grapheme",
  ]);
});

test("the default transliteration is the SBL letters with every mark, but for ωυ", () => {
  const texts = [
    "Θουκυδίδης Ἀθηναῖος ξυνέγραψε τὸν πόλεμον τῶν Πελοποννησίων καὶ Ἀθηναίων",
    "ψυχή ῥήτωρ αὐτός Ἅιδης ὑΐδιον εὕρηκα οὗτος ἄϋλος Μοῦσα",
    "ΑΙΑΣ Αἴας ᾍδης ῠ ῡ υἱός",
  ];
  for (const text of texts) {
    // Without its marks, the default writes what `sbl-general` writes.
    const bare = {
      diacritics: { all: "remove", roughBreathing: "preserve" },
    } as const;
    for (const from of ["greek", "beta-code"] as const) {
      const input = convert(text, "greek", from);
      assertEquals(
        convert(input, from, "transliteration", bare),
        convert(input, from, "transliteration", { preset: "sbl-general" }),
        text,
      );
    }
  }
  assertEquals(
    DEFAULT_CONVERSION_OPTIONS.transliteration.upsilon,
    "y-with-diphthong-u",
  );
  // The preset differs from the default by ωυ alone, which the Handbook's
  // note does not list among its diphthongs: the ALA-LC table does.
  assertEquals(
    resolveConversionOptions({ preset: "sbl-general" }).transliteration,
    {
      ...resolveConversionOptions().transliteration,
      upsilon: "y-with-diphthong-u-except-omega",
    },
  );
  assertEquals(
    convert("Μωυσῆς ἑωυτοῦ", "greek", "transliteration", {
      diacritics: { all: "remove", roughBreathing: "preserve" },
    }),
    "Mōusēs heōutou",
  );
  assertEquals(
    convert("Μωυσῆς ἑωυτοῦ", "greek", "transliteration", {
      preset: "sbl-general",
    }),
    "Mōysēs heōytou",
  );
});
