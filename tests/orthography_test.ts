import { test } from "node:test";
import { assertEquals, assertNfcEquals } from "./assertions.ts";
import {
  type ConversionOptions,
  convert,
  convertDetailed,
} from "../src/mod.ts";
import { parse } from "../src/document.ts";
import { MEDIAL_BETA_SYMBOL, SMOOTH_ROUGH_DOUBLE_RHO } from "./fixtures.ts";
import { converterFor } from "./characters.ts";

/** The position decides the shape of every sigma. */
const CONTEXTUAL = { greek: { finalSigma: "contextual" } } as const;

test("collapses Unicode whitespace on demand", () => {
  const collapse = { text: { whitespace: "collapse" } } as const;
  const input = "\u2003\tἄνθρωπος\n\u00A0  λόγος\u2029";

  assertNfcEquals(
    convert(input, "greek", "greek", collapse),
    "ἄνθρωπος λόγος",
  );
  assertNfcEquals(
    convert(input, "greek", "beta-code", collapse),
    "a)/nqrwpos lo/gos",
  );
  assertNfcEquals(
    convert(input, "greek", "transliteration", collapse),
    "ánthrōpos lógos",
  );
  assertNfcEquals(convert(input, "greek", "greek"), input);
});

test("applies deterministic letter-case policies", () => {
  const source = "ΦΙΛΗΒΟΣ Η ΠΕΡΙ ΗΔΟΝΗΣ";

  assertNfcEquals(
    convert(source, "greek", "transliteration", {
      text: { letterCase: "lowercase" },
    }),
    "philēbos ē peri ēdonēs",
  );
  assertNfcEquals(
    convert(source, "greek", "transliteration", {
      text: { letterCase: "uppercase" },
    }),
    "PHILĒBOS Ē PERI ĒDONĒS",
  );
  assertNfcEquals(
    convert(source, "greek", "transliteration", {
      text: { letterCase: "title" },
    }),
    "Philēbos Ē Peri Ēdonēs",
  );
});

test("applies letter case to every output format", () => {
  const title = { text: { letterCase: "title" } } as const;
  const uppercase = { text: { letterCase: "uppercase" } } as const;

  assertNfcEquals(
    convert("φιληβος-η περι", "greek", "greek", title),
    "Φιληβος‐Η Περι",
  );
  assertNfcEquals(
    convert("φιληβος-η περι", "greek", "beta-code", title),
    "*filhbos-*h *peri",
  );
  assertNfcEquals(
    convert("φ χ θ ψ ἁ αἱ ρρ", "greek", "transliteration", uppercase),
    "PH CH TH PS HA HAI RRH",
  );
});

test("writes Latin digraphs in full capitals among capitals", () => {
  // ISO 843, Table 1 (TH, CH, PS) and note 11: the second letter may be
  // lowercase only before lowercase text.
  const cases = [
    ["ΘΑΛΑΣΣΑ ΧΘΩΝ ΨΑΡΙ ΚΛΩΨ ΦΥΣΙΣ", "THALASSA CHTHŌN PSARI KLŌPS PHYSIS"],
    ["Θάλασσα Χθών Ψάρι", "Thálassa Chthṓn Psári"],
    ["Θ. ΘεΟΣ", "Th. TheOS"],
    ["ἙΛΛΑΣ ΑἹΜΑ ΟἹ ὍΜΗΡΟΣ", "HELLAS HAIMA HOI HÓMĒROS"],
    ["Ἑλλάς Αἷμα Οἱ Ὁ", "Hellás Haĩma Hoi Ho"],
    // A diphthong of two capitals keeps them before lowercase text, as a
    // capital of one Latin letter does (#182).
    ["ΕἹα ΑἹμα", "HEIa HAIma"],
    ["ῬΟΔΟΣ ΠΥΡΡΟΣ ΠΥΡΡ", "RHODOS PYRRHOS PYRRH"],
    ["Ῥόδος Πύρρος", "Rhódos Pýrrhos"],
  ] as const;
  for (const [greek, latin] of cases) {
    assertNfcEquals(convert(greek, "greek", "transliteration"), latin);
    assertNfcEquals(
      convert(latin, "transliteration", "transliteration"),
      latin,
    );
  }
  assertNfcEquals(
    convert("ΞΕΝΟΣ ΧΑΟΣ ΡΟΔΟΝ", "greek", "transliteration", {
      transliteration: { xi: "ks", chi: "kh", rho: "systematic" },
    }),
    "KSENOS KHAOS RHODON",
  );
  assertNfcEquals(
    convert("ΑΘΗΝΑ", "greek", "transliteration", { preset: "iso-843-type-1" }),
    "ATHĪNA",
  );
});

test("writes a capital on its own in full capitals among words in capitals", () => {
  // A capital on its own takes the case of the nearest words on either side,
  // as a word of one letter does in Greek: in full capitals where they are in
  // capitals and none is in small letters, and with its first letter only
  // elsewhere, as a letter name (`Θ, θ`) or before a period, as an initial.
  // Latin words are words too.
  const cases = [
    ["Θ Φ Χ Ψ Ῥ", "Th Ph Ch Ps Rh"],
    ["ΘΕΟΣ Θ", "THEOS TH"],
    ["Ο Θ ΛΟΓΟΣ", "O TH LOGOS"],
    ["ΛΟΓΟΣ Χ λόγος", "LOGOS Ch lógos"],
    ["Θ, θ", "Th, th"],
    ["(Ψ) Θʹ Χ1", "(Ps) Thʹ Ch1"],
    ["Θ. Δημητρίου", "Th. Dēmētríou"],
    ["Ῥ.", "Rh."],
    ["ABC Θ", "ABC TH"],
    ["abc Θ ΛΟΓΟΣ", "abc Th LOGOS"],
    // The search past capitals on their own keeps the case it finds on each
    // side apart: a search to the right does not take, for the capitals it
    // passes, what one to the left found beyond them.
    ["λόγος Θ Θ Θ ΛΟΓΟΣ", "lógos Th Th Th LOGOS"],
    // A number or a numeral ends the search on its side: its case, or that
    // of its letters, says nothing of the words, and it may be written as a
    // number.
    ["ΘΕΟΣ ιβʹ Θ", "THEOS ibʹ Th"],
    ["ΘΕΟΣ 12 Θ", "THEOS 12 Th"],
    ["Θ ιβʹ ΘΕΟΣ", "Th ibʹ THEOS"],
    // So does a vowel with a rough breathing on its own, such as the
    // article.
    ["Ὁ δὲ", "Ho dè"],
    ["ΚΑΙ Ὁ ΛΟΓΟΣ", "KAI HO LOGOS"],
    ["Ὁ ΘΕΟΣ", "HO THEOS"],
  ] as const;
  for (const [greek, latin] of cases) {
    assertNfcEquals(convert(greek, "greek", "transliteration"), latin);
    assertNfcEquals(
      convert(latin, "transliteration", "transliteration"),
      latin,
    );
  }
  assertNfcEquals(
    convert("ΛΟΓΟΣ Ξ Χ", "greek", "transliteration", {
      transliteration: { xi: "ks", chi: "kh" },
    }),
    "LOGOS KS KH",
  );
  assertNfcEquals(
    convert("Ξ Χ", "greek", "transliteration", {
      transliteration: { xi: "ks", chi: "kh" },
    }),
    "Ks Kh",
  );
  // Title case asks for the first letter only.
  assertNfcEquals(
    convert("θ ψ", "greek", "transliteration", {
      text: { letterCase: "title" },
    }),
    "Th Ps",
  );
});

test("finds the case of a capital on its own as the output reads back", () => {
  // A rough breathing on a consonant is written `H`, which reads back as a
  // Latin capital, and a letter that a converter keeps as it was keeps its
  // case: the capital on its own is decided alike both times.
  for (
    const greek of ["Θ Ζ̔Ε", "Ῥ Ζ̔Ε", 'Χ"ΕΘ̔', "ΚΑΙ Ὁ Ζ̔Ε"]
  ) {
    const latin = convert(greek, "greek", "transliteration");
    assertNfcEquals(
      convert(latin, "transliteration", "transliteration"),
      latin,
    );
  }
  const noOmicron = converterFor({ exclude: ["omicron"] });
  const options = { preset: "iso-843-type-2" } as const;
  const latin = noOmicron.convert("ΓΩ\nΘ", "greek", "transliteration", options);
  assertNfcEquals(latin, "GO\nTH");
  assertNfcEquals(
    noOmicron.convert(latin, "transliteration", "transliteration", options),
    latin,
  );
});

test("combines uppercase output with ALA-LC digraphs", () => {
  const options = {
    transliteration: {
      beta: "v",
      muPi: "b-initial",
      nasalGamma: "nasal-medial-kappa",
      nuTau: "d-underline-initial",
    },
    text: { letterCase: "uppercase" },
  } as const;

  assertNfcEquals(
    convert("μπ ντ γκ αγκά αγκ", "greek", "transliteration", options),
    "B D̲ GK ANKÁ AGK",
  );
});

test("a vowel and a capital after it keep their case through a second conversion", () => {
  // Without an accent to mark the hiatus, its breathing moves to the
  // diphthong that transliteration reads back, which convertDetailed()
  // reports; the capitals stay (#182).
  for (
    const options of [
      {},
      { preset: "ala-lc-modern-monotonic" },
      { preset: "ala-lc-ancient" },
      { preset: "sbl-general" },
      { preset: "iso-843-type-1" },
    ] as const
  ) {
    for (const greek of ["ἝΙα", "ἙΙα", "ἍΙα", "ὍΙα"]) {
      const result = convertDetailed(
        greek,
        "greek",
        "transliteration",
        options,
      );
      const label = `${greek} ${JSON.stringify(options)}`;
      assertEquals(
        convert(result.output, "transliteration", "transliteration", options),
        result.output,
        label,
      );
      if (!result.lossy) {
        assertNfcEquals(
          convert(result.output, "transliteration", "greek", options),
          greek,
          label,
        );
      }
    }
  }
  assertNfcEquals(
    convert("ἝΙα", "greek", "transliteration", {
      preset: "ala-lc-modern-monotonic",
    }),
    "HEIa",
  );
});

test("applies double-rho orthography on demand", () => {
  assertNfcEquals(
    convert("polúrrhizos", "transliteration", "greek", SMOOTH_ROUGH_DOUBLE_RHO),
    "πολύῤῥιζος",
  );
  assertNfcEquals(
    convert(
      "polúrrhizos",
      "transliteration",
      "beta-code",
      SMOOTH_ROUGH_DOUBLE_RHO,
    ),
    "polu/r)r(izos",
  );
  assertNfcEquals(
    convert(
      "πολύρριζος",
      "greek",
      "greek",
      SMOOTH_ROUGH_DOUBLE_RHO,
    ),
    "πολύῤῥιζος",
  );
});

test("transliterates every rho with one final h per group", () => {
  const systematic = { transliteration: { rho: "systematic" } } as const;

  assertNfcEquals(
    convert(
      "ρ αρ ρρ ρρρ ῥ ῤῥ Ρ ΡΡ",
      "greek",
      "transliteration",
      systematic,
    ),
    "rh arh rrh rrrh rh rrh Rh RRH",
  );
  assertNfcEquals(
    convert(
      "rh rrh rrrh Rh RRH RRh",
      "transliteration",
      "greek",
      systematic,
    ),
    "ρ ρρ ρρρ Ρ ΡΡ ΡΡ",
  );
  assertNfcEquals(
    convert("ρ αρ ρρ", "greek", "transliteration"),
    "r ar rrh",
  );
});

test("writes the h of a rho that starts a word in capitals", () => {
  // Greek orthography always aspirates a rho that starts a word, as the
  // second rho of a pair. Capitals leave the breathing out: transliteration
  // writes the h of a capital rho, and reports the breathing inferred. A
  // lowercase rho without one is part of a word in a text that writes the
  // breathings (`[ρᾰ]`, `-ρεύσομαι`), and has no h in a monotonic one: it
  // takes none. Nor does a rho of a numeral, or one after a hyphen that
  // ends a line; a pair at the start of a word takes one, after its second
  // rho.
  const result = convertDetailed(
    "ρόδον Ῥόδος ΡΟΔΟΣ ῤόδον ρʹ ΡΡ κατ’ ρ πολύρριζος Ρόδος [ρᾰ] -ρεύσομαι",
    "greek",
    "transliteration",
  );
  assertNfcEquals(
    result.output,
    "ródon Rhódos RHODOS ródon rʹ RRH kat’ r polýrrhizos Rhódos [ră] " +
      "-reúsomai",
  );
  assertEquals(
    result.losses.map(({ code, diacritic, index }) =>
      `${code}:${diacritic}@${index}`
    ),
    [
      "inferred-breathing:rough@12",
      "removed-diacritic:smooth@18",
      "inferred-breathing:rough@48",
    ],
  );
  assertNfcEquals(
    convert(result.output, "transliteration", "greek"),
    "ρόδον Ῥόδος ΡΟΔΟΣ ρόδον ρʹ ΡΡ κατ’ ρ πολύρριζος Ῥόδος [ρᾰ] \u2010ρεύσομαι",
  );
  // A word cut at the end of a line: the rho continues it.
  for (
    const [greek, latin] of [["πα-\nρὰ", "pa-\nrà"], ["ΠΑ-\nΡΑ", "PA-\nRA"]]
  ) {
    assertNfcEquals(convert(greek, "greek", "transliteration"), latin);
  }
  // Cut by a hyphen and a space too (a line break collapsed or lost); a
  // hyphen between letters joins a compound, whose second part starts a
  // word.
  assertNfcEquals(
    convert("ΠΑ-\nΡΑ", "greek", "transliteration", {
      text: { whitespace: "collapse" },
    }),
    "PA- RA",
  );
  assertNfcEquals(
    convert("ΠΑ- ΡΑ ΠΑ-ΡΑ", "greek", "transliteration"),
    "PA- RA PA-RHA",
  );
  // A soft hyphen cuts a word with no space; the second rho of a pair keeps
  // its h across a cut.
  assertNfcEquals(
    convert("ΠΑ\u00ADΡΑ ΠΥΡ-\nΡΟΣ Πύρ- ρος", "greek", "transliteration"),
    "PA\u00ADRA PYR-\nRHOS Pýr- rhos",
  );
  // The cut is read on the output, as it reads back: a keraia, or the
  // apostrophe of a coronis, is no letter there, and a Latin letter is one.
  for (
    const [greek, latin, options] of [
      ["ΚἈ-\nΡΑ", "KA’-\nRHA", { transliteration: { coronis: "apostrophe" } }],
      ["Αʹ-\nΡΑ", "Aʹ-\nRHA", {}],
      ["Αʹ-\nΡΑ", "Á-\nRA", {
        transliteration: { keraia: "acute-comma" },
        diacritics: { roughBreathing: "remove" },
      }],
      ["ΚΑ‿\nΡΑ", "KA-\nRA", {
        transliteration: { enotikon: "hyphen" },
        diacritics: { roughBreathing: "remove" },
      }],
      ["a-\nΡΑ", "a-\nRA", { diacritics: { roughBreathing: "remove" } }],
      // The rho of the pair is read on the output, and the h of a rough
      // breathing after it keeps the case of its vowel.
      ["ΠΥr-\nΡΟΣ", "PYr-\nRHOS", {}],
      ["ΠΥΡ-\nρἉ", "PYR-\nrhHa", {}],
      ["ρ\u00ADρἉ", "r\u00ADrhHa", {}],
      // A keraia written as an acute after the first rho stays a mark of it.
      ["Πυρ́- ρος", "Pyŕ- rhos", {
        transliteration: { keraia: "acute-comma" },
        diacritics: { roughBreathing: "remove" },
      }],
      ["ΠΥΡ́-\nΡΟΣ", "PYŔ-\nRHOS", {
        transliteration: { keraia: "acute-comma" },
        diacritics: { roughBreathing: "remove" },
      }],
    ] as const
  ) {
    const once = convert(greek, "greek", "transliteration", options);
    assertNfcEquals(once, latin);
    assertNfcEquals(
      convert(once, "transliteration", "transliteration", options),
      once,
    );
  }
  // An overlined capital rho is a numeral, while its overline is written:
  // removed, the numeral reads back as a word, as it is written again.
  assertNfcEquals(convert("Ρ̅Κ̅", "greek", "transliteration"), "R̅K̅");
  const sbl = { preset: "sbl-general" } as const;
  const once = convert("Ρ̅Κ̅ ἔτους", "greek", "transliteration", sbl);
  assertNfcEquals(once, "RHK etous");
  assertNfcEquals(
    convert(once, "transliteration", "transliteration", sbl),
    once,
  );
  // The case is that of the output.
  assertNfcEquals(
    convert("ρόδον", "greek", "transliteration", {
      text: { letterCase: "uppercase" },
    }),
    "RHÓDON",
  );
  // A smooth breathing written in place says that the rho is not aspirated
  // (Aeolic); the h stays without the rough breathing, a letter of the
  // spelling.
  assertNfcEquals(
    convert("ῤόδον", "greek", "transliteration", {
      transliteration: { smoothBreathing: "greek" },
    }),
    "r̓ódon",
  );
  // Nor one whose smooth breathing the output leaves out, which the source
  // writes against the rule (`Ρ̓ᾶρος`, so in the LSJ), from any format; the
  // breathing is reported removed, and no other read back (#395).
  for (
    const [text, from, options, expected] of [
      ["Ρ̓ᾶρος", "greek", {}, "Rãros"],
      ["᾿Ρᾶρος", "greek", {}, "Rãros"],
      ["Ρ̓ΑΡΟΣ", "greek", {}, "RAROS"],
      ["*)ra=ros", "beta-code", {}, "Rãros"],
      ["R̓ãros", "transliteration", {
        source: {
          transliteration: { rho: "marked", smoothBreathing: "greek" },
        },
      }, "Rãros"],
      ["Ρ̓ᾶρος", "greek", { preset: "ala-lc-ancient" }, "Raros"],
      ["Ρ̓ᾶρος", "greek", { preset: "ala-lc-modern-polytonic" }, "Raros"],
      ["Ρ̓ᾶρος", "greek", { preset: "sbl-general" }, "Raros"],
      ["Ρ̓ᾶρος", "greek", { diacritics: { all: "remove" } }, "Raros"],
      ["ῤᾶρος", "greek", { text: { letterCase: "uppercase" } }, "RÃROS"],
      ["πυρ-\nῤος", "greek", {}, "pyr-\nros"],
    ] as const
  ) {
    const result = convertDetailed(text, from, "transliteration", options);
    assertNfcEquals(result.output, expected);
    const rho = text.startsWith("πυρ") ? 5 : 0;
    assertEquals(
      result.losses.filter(({ index, code }) =>
        index === rho && code !== "changed-case"
      ).map(({ code, diacritic }) => `${code}:${diacritic}`),
      ["removed-diacritic:smooth"],
    );
  }
  // That of the first rho of a pair, which `greek.doubleRho` writes, denies
  // nothing: the Greek converts back to the same text.
  const pairs = convertDetailed("r-\nrrh", "transliteration", "greek", {
    greek: { doubleRho: "smooth-rough" },
  });
  assertNfcEquals(pairs.output, "ρ‐\nῤῥ");
  assertEquals(pairs.lossy, false);
  assertNfcEquals(
    convert(pairs.output, "greek", "transliteration"),
    "r-\nrhrh",
  );
  // Unless the output writes it. The second rho of a pair within a word
  // keeps its h too: `rrh` is the spelling of the pair.
  assertNfcEquals(
    convert("ρ-\nῤῥ", "greek", "transliteration", {
      transliteration: { smoothBreathing: "greek" },
    }),
    "r-\nr̓rh",
  );
  assertNfcEquals(convert("πυρῤος", "greek", "transliteration"), "pyrrhos");
  // An apostrophe or a quotation mark before it is no breathing.
  for (const mark of ["'", "’", "᾽", "ʼ"]) {
    assertNfcEquals(
      convert(`${mark}Ρόδος`, "greek", "transliteration"),
      "’Rhódos",
    );
  }
  // Across a cut too, a smooth breathing written in place takes no h.
  assertNfcEquals(
    convert("ρ\u00ADῤ", "greek", "transliteration", {
      transliteration: { smoothBreathing: "greek" },
    }),
    "r\u00ADr̓",
  );
  for (const greek of ["Ρ̓όδος", "Ρ̓ΌΔΟΣ"]) {
    assertNfcEquals(
      convert(greek, "greek", "transliteration", {
        transliteration: { smoothBreathing: "greek" },
      }),
      greek === "Ρ̓όδος" ? "R̓ódos" : "R̓ÓDOS",
    );
  }
  assertNfcEquals(
    convert("ῥόδον", "greek", "transliteration", {
      diacritics: { roughBreathing: "remove" },
    }),
    "ródon",
  );
  // The h of the next vowel, merged into a rho that writes none (`marked`,
  // or a numeral), is that vowel's breathing, reported removed there: the
  // rho infers none.
  const losses = (
    greek: string,
    from: "greek" | "transliteration",
    options: ConversionOptions,
  ) =>
    convertDetailed(greek, from, "transliteration", options).losses.map((
      { code, diacritic, index },
    ) => `${code}:${diacritic}@${index}`);
  for (
    const [greek, options] of [
      ["ρἁ", { transliteration: { rho: "marked" } }],
      ["ρἁι", { preset: "ala-lc-modern-monotonic" }],
      ["ρἁʹ", {}],
    ] as const
  ) {
    assertEquals(losses(greek, "greek", options), [
      "removed-diacritic:rough@1",
    ]);
  }
  // The same for the second vowel of a rough diphthong.
  assertEquals(
    losses("ραἱ", "greek", { transliteration: { rho: "marked" } }),
    ["removed-diacritic:rough@2"],
  );
  // A rough breathing missing from the vowel does not make the rho's own h
  // the vowel's: removed, displaced, or on a vowel of the next word.
  for (
    const [greek, options, vowel] of [
      ["ΡἉ", { diacritics: { roughBreathing: "remove" } }, "removed@1"],
      ["Ρ Ἁ", { diacritics: { roughBreathing: "remove" } }, "removed@2"],
      ["Ρἁι", {}, "displaced@1"],
    ] as const
  ) {
    const [code, index] = vowel.split("@");
    assertEquals(losses(greek, "greek", options), [
      "inferred-breathing:rough@0",
      `${code}-diacritic:rough@${index}`,
    ]);
  }
  // Read from a transliteration that marks rho, an initial rho is written
  // with its h, which is reported inferred once.
  assertEquals(
    losses("Rodos", "transliteration", { source: { preset: "bnf-ancient" } }),
    ["inferred-breathing:rough@0"],
  );
  // Where the h is that of the vowel group, merged into a rho that writes
  // none, the rough breathing that the rho reads back is reported added, as
  // in rc.19.
  assertEquals(losses("rohi", "transliteration", { preset: "bnf-ancient" }), [
    "added-diacritic:rough@0",
    "removed-diacritic:rough@2",
  ]);
  // Its message names the h written after the rho, not greek.doubleRho,
  // which writes no breathing in transliteration, inside a word too, and so
  // does that of a rho that writes its own h beside another loss.
  for (
    const [input, options] of [
      ["rohi", { preset: "bnf-ancient" }],
      ["arohi", { preset: "bnf-ancient" }],
      // Character options take the converter's path.
      ["rohi", { preset: "bnf-ancient", characters: { exclude: ["yot"] } }],
      ["rodos", {
        source: { preset: "bnf-ancient" },
        text: { letterCase: "title" },
      }],
    ] as const
  ) {
    const added = convertDetailed(
      input,
      "transliteration",
      "transliteration",
      options,
    ).losses.find(({ code }) => code === "added-diacritic");
    assertEquals(added?.index, input.indexOf("r"));
    assertEquals(added?.message.includes("doubleRho"), false);
    assertEquals(added?.message.includes("an h after this rho"), true);
  }
});

test("writes the h of rho only for a written rough breathing on demand", () => {
  const marked = { transliteration: { rho: "marked" } } as const;

  assertNfcEquals(
    convert("ρ αρ ρρ ρῥ ῥ ῤῥ Ρ ΡΡ", "greek", "transliteration", marked),
    "r ar rr rrh rh rrh R RR",
  );
  // Every rh is a rho with a rough breathing, the second of a pair too.
  assertNfcEquals(
    convert("r rr rrh rh RR", "transliteration", "greek", marked),
    "ρ ρρ ρῥ ῥ ΡΡ",
  );
  assertEquals(
    convertDetailed("ῤῥ", "greek", "transliteration", marked).lossy,
    true,
  );
});

test("reports the breathings that doubleRho adds where transliteration writes them", () => {
  // Under rho: "marked", rr is a double rho without breathings: the rough
  // breathing that greek.doubleRho writes on the second rho reads back as
  // rrh, so the conversion is not lossless.
  for (
    const options of [
      { transliteration: { rho: "marked" } },
      { preset: "iso-843-type-1" },
    ] as const
  ) {
    const doubled = {
      ...options,
      greek: { doubleRho: "smooth-rough" },
    } as const;
    for (const to of ["greek", "beta-code"] as const) {
      const result = convertDetailed("rr", "transliteration", to, doubled);
      assertEquals(
        result.losses.map((loss) => [loss.code, loss.diacritic]),
        [["added-diacritic", "rough"]],
      );
    }
    // A rough breathing that the source writes is no loss.
    assertEquals(
      convertDetailed("rrh", "transliteration", "greek", doubled).lossy,
      false,
    );
  }
  // BnF writes the smooth breathing on rho too (r̓).
  assertEquals(
    convertDetailed("rr", "transliteration", "greek", {
      preset: "bnf-ancient",
      greek: { doubleRho: "smooth-rough" },
    }).losses.map((loss) => loss.diacritic),
    ["smooth", "rough"],
  );
  // The default writes rrh for every double rho: the breathings change
  // nothing there.
  assertEquals(
    convertDetailed("rr", "transliteration", "greek", {
      greek: { doubleRho: "smooth-rough" },
    }).lossy,
    false,
  );
});

test("applies the beta symbol only to medial lowercase beta", () => {
  assertNfcEquals(
    convert("bárbaros", "transliteration", "greek"),
    "βάρβαρος",
  );
  assertNfcEquals(
    convert("bárbaros", "transliteration", "greek", MEDIAL_BETA_SYMBOL),
    "βάρϐαρος",
  );
  assertNfcEquals(
    convert("β β βββ", "greek", "greek", MEDIAL_BETA_SYMBOL),
    "β β βϐϐ",
  );
  assertNfcEquals(
    convert("ΒΒ", "greek", "greek", MEDIAL_BETA_SYMBOL),
    "ΒΒ",
  );
});

test("applies the requested upsilon transliteration", () => {
  const greek = "υ αυ ευ ηυ ου υι ωυ αϋ";

  // The default, `y-with-diphthong-u`, writes u in the six diphthongs of
  // the ALA-LC table.
  assertNfcEquals(
    convert(greek, "greek", "transliteration"),
    "y au eu ēu ou ui ōu aÿ",
  );
  assertNfcEquals(
    convert(greek, "greek", "transliteration", {
      transliteration: { upsilon: "u" },
    }),
    "u au eu ēu ou ui ōu aü",
  );
  assertNfcEquals(
    convert(greek, "greek", "transliteration", {
      transliteration: { upsilon: "y" },
    }),
    "y ay ey ēy oy yi ōy aÿ",
  );
  assertNfcEquals(
    convert(greek, "greek", "transliteration", {
      transliteration: { upsilon: "y-with-diphthong-u" },
    }),
    "y au eu ēu ou ui ōu aÿ",
  );
  // The SBL Handbook lists five diphthongs (§5.3.2, note 4): ωυ is not one.
  const fiveDiphthongs = {
    transliteration: { upsilon: "y-with-diphthong-u-except-omega" },
  } as const;
  assertNfcEquals(
    convert(greek, "greek", "transliteration", fiveDiphthongs),
    "y au eu ēu ou ui ōy aÿ",
  );
  assertNfcEquals(
    convert(
      "Υ ΑΥ ΕΥ ΗΥ ΟΥ ΥΙ ΩΥ ΑΫ",
      "greek",
      "transliteration",
      fiveDiphthongs,
    ),
    "Y AU EU ĒU OU UI ŌY AŸ",
  );
  // Its ōy reads back as ωυ, where the y of the five others says that the
  // pair is no diphthong; a diaeresis written there is kept on the y.
  for (
    const [word, latin] of [
      ["Μωυσῆς", "Mōysē̃s"],
      ["Μωϋσῆς", "Mōÿsē̃s"],
      ["ἑωυτοῦ", "heōytoũ"],
      ["θωυμάζω", "thōymázō"],
      ["πρηΰς", "prēÿ́s"],
      ["ηὑρέθη", "hēuréthē"],
    ] as const
  ) {
    const written = convertDetailed(
      word,
      "greek",
      "transliteration",
      fiveDiphthongs,
    );
    assertNfcEquals(written.output, latin);
    assertEquals(written.lossy, false, word);
    assertNfcEquals(
      convert(latin, "transliteration", "greek", fiveDiphthongs),
      word,
    );
    assertNfcEquals(
      convert(latin, "transliteration", "transliteration", fiveDiphthongs),
      latin,
    );
  }
  assertNfcEquals(
    convert("kōy kay", "transliteration", "transliteration", fiveDiphthongs),
    "kōy kaÿ",
  );
  // After an omega, the upsilon is y before an iota too, whatever marks
  // the three vowels carry: written u there, as the start of υι, it read
  // back with its marks moved, and was written y the second time.
  assertNfcEquals(
    convert("κωυι πρωυιδ", "greek", "transliteration", fiveDiphthongs),
    "kōyi prōyid",
  );
  assertNfcEquals(
    convert("kōyi", "transliteration", "greek", fiveDiphthongs),
    "κωυι",
  );
  for (
    const greek of [
      "ωυι",
      "ὡυι",
      "ωὐἱ",
      "κὡυι",
      "ωυἱ",
      "κωύἱ",
      "Ὠυι",
      "κωυϊ",
      "κωϋι",
    ]
  ) {
    for (
      const options of [fiveDiphthongs, { preset: "sbl-general" } as const]
    ) {
      const written = convert(greek, "greek", "transliteration", options);
      assertNfcEquals(
        convert(written, "transliteration", "transliteration", options),
        written,
      );
    }
  }
  // The υι that follows another vowel is written ui, as under the default.
  assertNfcEquals(
    convert("κηυι υἱός", "greek", "transliteration", fiveDiphthongs),
    "kēui huiós",
  );
  // A breathing on the omega is no hiatus here, as it is under the default:
  // it reads back on the upsilon, which the detailed conversion reports.
  const crasis = convertDetailed(
    "ὡυτός",
    "greek",
    "transliteration",
    fiveDiphthongs,
  );
  assertNfcEquals(crasis.output, "hōytós");
  assertEquals(
    crasis.losses.map((loss) => [loss.code, loss.diacritic]),
    [["displaced-diacritic", "rough"]],
  );
  assertEquals(
    convertDetailed("ὡυτός", "greek", "transliteration").lossy,
    false,
  );
  // In a numeral, the letters are written as they are.
  assertNfcEquals(
    convert("ωυʹ ͵ωυ", "greek", "transliteration", fiveDiphthongs),
    "ōyʹ ͵ōy",
  );
  // The ōu that the default writes is read as ωυ, and written ōy.
  assertNfcEquals(
    convert("Mōusēs kōui", "transliteration", "greek", fiveDiphthongs),
    "Μωυσης κωυι",
  );
  assertNfcEquals(
    convert(
      "Mōusēs kōui",
      "transliteration",
      "transliteration",
      fiveDiphthongs,
    ),
    "Mōysēs kōyi",
  );
  // An omega written o is an omicron when it is read back, and its ωυ is
  // written as ου is, under this value as under the default.
  assertNfcEquals(
    convert("ἑωυτοῦ", "greek", "transliteration", {
      transliteration: {
        upsilon: "y-with-diphthong-u-except-omega",
        longVowels: "omit",
      },
    }),
    "heoutoũ",
  );
  // The `sbl-general` preset takes it, and leaves out the marks.
  assertNfcEquals(
    convert("Μωυσῆς Μωϋσῆς", "greek", "transliteration", {
      preset: "sbl-general",
    }),
    "Mōysēs Mōysēs",
  );
  assertNfcEquals(
    convert(greek, "greek", "transliteration", {
      transliteration: { upsilon: "y-with-au-eu-ou" },
    }),
    "y au eu ēy ou yi ōy aÿ",
  );
  assertNfcEquals(
    convert("Υ ΑΥ ΕΥ ΟΥ ΗΥ ΑΫ", "greek", "transliteration", {
      transliteration: { upsilon: "y-with-au-eu-ou" },
    }),
    "Y AU EU OU ĒY AŸ",
  );
  const threePairs = {
    transliteration: { upsilon: "y-with-au-eu-ou" },
  } as const;
  const canonical = "au eu ou ēy yi ōy aÿ";
  assertNfcEquals(
    convert(canonical, "transliteration", "transliteration", threePairs),
    canonical,
  );
  // `y` after a, e, or o means "not a diphthong". At word start the
  // separation is carried by the breathing on the first vowel, as Greek
  // writes it (ἀυ), so the Latin spelling is already canonical.
  assertNfcEquals(
    convert("ay ey oy", "transliteration", "transliteration", threePairs),
    "ay ey oy",
  );
  assertNfcEquals(
    convert("ay ey oy", "transliteration", "greek", threePairs),
    "ἀυ ἐυ ὀυ",
  );
  // Elsewhere, and where no breathing is written or inferred, the diaeresis
  // carries it and is written at once.
  assertNfcEquals(
    convert("kay", "transliteration", "transliteration", threePairs),
    "kaÿ",
  );
  const unaccented = {
    diacritics: { accents: "remove", smoothBreathing: "remove" },
  } as const;
  assertNfcEquals(
    convert("ἄυλος", "greek", "transliteration", unaccented),
    "aÿlos",
  );
  assertNfcEquals(
    convert("aylos", "transliteration", "transliteration", unaccented),
    "aÿlos",
  );
  // The SBL Handbook does not provide for the diaeresis: y alone says it.
  assertNfcEquals(
    convert("ἄυλος", "greek", "transliteration", { preset: "sbl-general" }),
    "aylos",
  );
  assertNfcEquals(
    convert("Υ ΑΥ ΑΫ", "greek", "transliteration", {
      transliteration: { upsilon: "y-with-diphthong-u" },
    }),
    "Y AU AŸ",
  );
  assertNfcEquals(
    convert("bu by", "transliteration", "greek"),
    "βυ βυ",
  );
});

test("applies individual transliteration variants", () => {
  const variants = {
    transliteration: {
      beta: "v",
      eta: "i",
      xi: "ks",
      phi: "f",
      chi: "kh",
      upsilon: "y",
    },
  } as const;

  assertNfcEquals(
    convert("βήξφυχή", "greek", "transliteration", variants),
    "vī́ksfykhī́",
  );
  assertNfcEquals(
    convert("vī́ksfykhī́", "transliteration", "greek", variants),
    "βήξφυχή",
  );
  assertNfcEquals(
    convert("ΒΗΞΦΧΥ", "greek", "transliteration", variants),
    "VĪKSFKHY",
  );
  assertNfcEquals(
    convert("βηξφχυ", "greek", "transliteration"),
    "bēxphchy",
  );
  assertNfcEquals(
    convert("βῇ", "greek", "transliteration", variants),
    "vī̧̃",
  );
  assertNfcEquals(
    convert("vī̧̃", "transliteration", "greek", variants),
    "βῇ",
  );
});

test("eta takes its letter from eta and its mark from longVowels", () => {
  const cases = [
    [{ eta: "e", longVowels: "macron" }, "ē ō ḗ ē̃ ī ĩ"],
    [{ eta: "e", longVowels: "circumflex" }, "ê ô ế ễ ī ĩ"],
    [{ eta: "i", longVowels: "macron" }, "ī ō ī́ ī̃ ī ĩ"],
    [{ eta: "i", longVowels: "circumflex" }, "î ô î́ î̃ ī ĩ"],
  ] as const;
  for (const [transliteration, latin] of cases) {
    const options = { transliteration };
    assertNfcEquals(
      convert("η ω ή ῆ ῑ ῖ", "greek", "transliteration", options),
      latin,
    );
    assertNfcEquals(
      convert(latin, "transliteration", "transliteration", options),
      latin,
    );
  }
  // Under a circumflex length mark, ī is iota with a macron again, distinct
  // from eta; under a macron, it is eta, and the quantity of iota is lost.
  const circumflex = {
    transliteration: { eta: "i", longVowels: "circumflex" },
  } as const;
  assertNfcEquals(
    convert("τιμῇ ῑ̓ πῖ", "greek", "transliteration", circumflex),
    "timî̧̃ ī pĩ",
  );
  assertNfcEquals(
    convert("timî̧̃ ī pĩ", "transliteration", "greek", circumflex),
    "τιμῇ ῑ πῖ",
  );
  assertEquals(
    convertDetailed("ῑ", "greek", "transliteration", {
      transliteration: { eta: "i" },
    }).losses.map((loss) => loss.code),
    ["unrepresented-grapheme"],
  );
});

test("applies the ISO 843 Type 2 policies one by one", () => {
  const cases = [
    [
      { longVowels: "omit" },
      "ημέρα ῆ ῳ ῶ ϛ ϡ",
      "eméra ẽ o̧ õ c̄ s̄",
      // A circumflex or an iota subscript tells eta and omega back.
      "ἐμέρα ἦ ᾠ ὦ ϛ ϡ",
    ],
    [
      { longVowels: "omit", eta: "i" },
      "ημέρα ῆ ῃ ῑ",
      "iméra ĩ i̧ ī",
      "ἰμέρα ἶ ᾐ ῑ",
    ],
    [
      { nasalGamma: "nasal-except-kappa" },
      "ἄγκυρα ἄγγελος ἐνκαλῶ",
      "ágkyra ángelos enkalō̃",
      "ἄγκυρα ἄγγελος ἐνκαλῶ",
    ],
    [
      { muPi: "b-initial-final", beta: "v" },
      "μπαμπάς κλαμπ ΜΠΑΜΠΑΣ",
      "bampás klab BAMPAS",
      "μπαμπάς κλαμπ ΜΠΑΜΠΑΣ",
    ],
    [
      { upsilon: "y-with-ou-v-f", beta: "v", phi: "f" },
      "Εὔβοια αὐτός ηὗρον οὐ",
      "Évvoia aftós hē̃vron ou",
      "Ἔββοια ἀφτός ἧβρον οὐ",
    ],
  ] as const;
  for (const [transliteration, greek, latin, reread] of cases) {
    const options = { transliteration };
    assertNfcEquals(convert(greek, "greek", "transliteration", options), latin);
    assertNfcEquals(
      convert(latin, "transliteration", "transliteration", options),
      latin,
    );
    assertNfcEquals(
      convert(latin, "transliteration", "greek", options),
      reread,
    );
  }
});

test("μπ, ντ, and γκ follow one option each", () => {
  // Each rule combines with the others: ISO 843's μπ with ALA-LC's ντ.
  const mixed = {
    transliteration: {
      beta: "v",
      muPi: "b-initial-final",
      nuTau: "d-underline-initial",
      nasalGamma: "nasal-medial-kappa",
    },
  } as const;
  assertNfcEquals(
    convert(
      "μπαμπάς κλαμπ ντομάτα πέντε γκρεμός πάγκος",
      "greek",
      "transliteration",
      mixed,
    ),
    "bampás klab d̲omáta pénte gkremós pánkos",
  );
  assertNfcEquals(
    convert(
      "bampás klab d̲omáta pénte gkremós pánkos",
      "transliteration",
      "greek",
      mixed,
    ),
    "μπαμπάς κλαμπ ντομάτα πέντε γκρεμός πάγκος",
  );
  // Under ala-lc-modern, γκ now follows nasalGamma like every other gamma.
  assertNfcEquals(
    convert("άγκυρα γκρεμός", "greek", "transliteration", {
      preset: "ala-lc-modern-monotonic",
      transliteration: { nasalGamma: "literal" },
    }),
    "agkyra gkremos",
  );
});

test("transliterates initial modern Greek digraphs phonetically", () => {
  const modern = {
    transliteration: { muPi: "b-initial", nuTau: "d-initial" },
  } as const;

  assertNfcEquals(
    convert(
      "μπάλα ντομάτα αμπέλι ένταση",
      "greek",
      "transliteration",
      modern,
    ),
    "bála domáta ampéli éntasē",
  );
  assertNfcEquals(
    convert("Μπάλα, ΝΤΟ. μπ", "greek", "transliteration", modern),
    "Bála, DO. b",
  );
  assertNfcEquals(
    convert("μπάλα ντομάτα", "greek", "transliteration"),
    "mpála ntomáta",
  );
});

test("recognizes modern b when beta uses v", () => {
  const modern = {
    transliteration: { beta: "v", muPi: "b-initial", nuTau: "d-initial" },
  } as const;

  assertNfcEquals(
    convert("b v d", "transliteration", "greek", modern),
    "μπ β δ",
  );
  assertNfcEquals(
    convert("μπ β δ", "greek", "transliteration", modern),
    "b v d",
  );
});

test("applies contextual ALA-LC modern digraphs", () => {
  const alaLc = {
    transliteration: {
      beta: "v",
      muPi: "b-initial",
      nasalGamma: "nasal-medial-kappa",
      nuTau: "d-underline-initial",
    },
  } as const;

  assertNfcEquals(
    convert(
      "μπάλα αμπέλι λαμπ ντομάτα ένταση γκαράζ αγκάλη πάρκιγκ",
      "greek",
      "transliteration",
      alaLc,
    ),
    "bála ampéli lamp d̲omáta éntasē gkaráz ankálē párkigk",
  );
  assertNfcEquals(
    convert("Μπάλα ΝΤΟ Γκα ΓΚ αγκά αγκ", "greek", "transliteration", alaLc),
    "Bála D̲O Gka GK anká agk",
  );
});

test("reads nk at the edge of a word as nu and kappa under ALA-LC", () => {
  // ALA-LC writes γκ gk at either end of a word: nk there is νκ, which a
  // foreign name has (Φρανκ), and converts to itself.
  const modern = { preset: "ala-lc-modern-monotonic" } as const;
  assertNfcEquals(
    convert("Φρανκ Νκρούμα Ενκελάδος", "greek", "transliteration", modern),
    "Phrank Nkrouma Enkelados",
  );
  assertNfcEquals(
    convert("Phrank Nkrouma Enkelados", "transliteration", "greek", modern),
    "Φρανκ Νκρουμα Εγκελαδος",
  );
  assertNfcEquals(
    convert("Phrank", "transliteration", "transliteration", modern),
    "Phrank",
  );
  // Before a keraia too: γκ there is gk, and nk νκ, the numeral 70.
  assertNfcEquals(
    convert("γκʹ Γκʹ", "greek", "transliteration", modern),
    "gkʹ Gkʹ",
  );
  assertNfcEquals(
    convert("gkʹ Gkʹ", "transliteration", "transliteration", modern),
    "gkʹ Gkʹ",
  );
  const medial = {
    transliteration: { nasalGamma: "nasal-medial-kappa" },
  } as const;
  assertNfcEquals(
    convert("͵γκʹ νκʹ", "greek", "transliteration", medial),
    "͵gkʹ nkʹ",
  );
  assertNfcEquals(
    convert("͵gkʹ nkʹ", "transliteration", "greek", medial),
    "͵γκʹ νκʹ",
  );
});

test("recognizes reversible ALA-LC digraph spellings", () => {
  const alaLc = {
    transliteration: {
      beta: "v",
      muPi: "b-initial",
      nasalGamma: "nasal-medial-kappa",
      nuTau: "d-underline-initial",
    },
  } as const;

  assertNfcEquals(
    convert("b v d̲ d gk nk", "transliteration", "greek", alaLc),
    "μπ β ντ δ γκ νκ",
  );
  assertNfcEquals(
    convert("μπ β ντ δ γκ αγκά αγκ", "greek", "transliteration", alaLc),
    "b v d̲ d gk anká agk",
  );
});

test("applies the requested coronis transliteration", () => {
  assertNfcEquals(convert("κἀγώ", "greek", "transliteration"), "kagṓ");
  assertNfcEquals(
    convert("κἀγώ", "greek", "transliteration", {
      transliteration: { coronis: "omit" },
    }),
    "kagṓ",
  );
  assertNfcEquals(
    convert("κἀγώ", "greek", "transliteration", {
      transliteration: { coronis: "apostrophe" },
    }),
    "ka\u2019gṓ",
  );
  assertNfcEquals(
    convert("κἀγώ", "greek", "transliteration", {
      transliteration: { coronis: "greek" },
    }),
    "ka\u1FBDgṓ",
  );
  assertNfcEquals(
    convert("τοὔνομα", "greek", "transliteration", {
      transliteration: { coronis: "apostrophe" },
    }),
    "toú\u2019noma",
  );
  assertNfcEquals(
    convert("τοὔνομα", "greek", "transliteration", {
      transliteration: { coronis: "greek" },
    }),
    "toú\u1FBDnoma",
  );
  assertNfcEquals(
    convert("ἄνθρωπος", "greek", "transliteration", {
      transliteration: { coronis: "apostrophe" },
    }),
    "ánthrōpos",
  );
});

test("preserves the provenance of the Greek coronis scalar", () => {
  const greekCoronis = { transliteration: { coronis: "greek" } } as const;
  const transliteration = convert(
    "κἀγώ",
    "greek",
    "transliteration",
    greekCoronis,
  );

  assertNfcEquals(transliteration, "ka\u1FBDgṓ");
  assertNfcEquals(
    convert(
      transliteration,
      "transliteration",
      "transliteration",
      greekCoronis,
    ),
    transliteration,
  );
  assertNfcEquals(
    convert(transliteration, "transliteration", "greek", greekCoronis),
    "κἀγώ",
  );
});

test("reads the marks typed on a Greek koronis as the vowel's", () => {
  // A combining mark after U+1FBD sits on the koronis, which the reader
  // puts on the vowel; kept as text, it joined the vowel once the coronis
  // was written as a mark, or dropped, in another order (#183).
  const monotonic = { greek: { accentuation: "monotonic" } } as const;
  const cases: [string, ConversionOptions][] = [
    ["\u00C3\u1FBD\u0308to", monotonic],
    ["ka\u1FBD\u0308to", {}],
    ["ka\u1FBD\u0308to", monotonic],
    ["YO\u1FBD\u0301A", {}],
    // At the start of a word, the coronis stands for the smooth breathing,
    // which is not inferred besides.
    ["a\u1FBDto", {}],
    // A smooth breathing typed on the koronis is the koronis again, and a
    // macron on eta or omega the letter's own length.
    ["ka\u1FBD\u0313to", {}],
    ["ka\u1FBD\u0313to", { preset: "iso-843-type-2" }],
    ["k\u0113\u1FBD\u0304to", { preset: "iso-843-type-1" }],
    ["\u014D\u1FBD\u0304", { preset: "iso-843-type-2" }],
    // Under BnF, a keraia after the koronis is written as it is: an acute
    // there would be the vowel's.
    ["i\u1FBD\u02B9", { preset: "bnf-ancient" }],
  ];
  for (const [latin, options] of cases) {
    for (const target of ["greek", "transliteration", "beta-code"] as const) {
      const result = convertDetailed(latin, "transliteration", target, options);
      assertEquals(
        convert(result.output, target, target, options),
        result.output,
        `${latin} → ${target} ${JSON.stringify(options)}`,
      );
      if (!result.lossy) {
        assertEquals(
          convert(result.output, target, "transliteration", options),
          convert(latin, "transliteration", "transliteration", options),
        );
      }
    }
  }
  assertNfcEquals(
    convert("\u00C3\u1FBD\u0308to", "transliteration", "greek", monotonic),
    "\u0391\u0308\u0301το",
  );
  assertNfcEquals(convert("a\u1FBDto", "transliteration", "greek"), "ἀτο");
  assertEquals(
    convert("ka\u1FBD\u0313to", "transliteration", "beta-code"),
    "ka)to",
  );
  const bnf = { preset: "bnf-ancient" } as const;
  for (const greek of ["ψἀʹ", "Νἰʹ", "ΤἈʹ"]) {
    const result = convertDetailed(greek, "greek", "transliteration", bnf);
    assertEquals(result.lossy, false, greek);
    assertEquals(
      convert(result.output, "transliteration", "transliteration", bnf),
      result.output,
    );
    assertEquals(
      convert(result.output, "transliteration", "greek", bnf),
      convert(greek, "greek", "greek", bnf),
    );
  }
});

test("does not infer coronis from ordinary apostrophe punctuation", () => {
  assertNfcEquals(
    convert("ka’gṓ", "transliteration", "greek", {
      transliteration: { coronis: "greek" },
    }),
    "κα’γώ",
  );
  assertNfcEquals(
    convert("᾽a", "transliteration", "greek", {
      transliteration: { coronis: "greek" },
    }),
    "’ἀ",
  );
});

test("applies lunate sigma orthography on demand", () => {
  const lunate = { greek: { sigma: "lunate" } } as const;

  assertNfcEquals(convert("σος ΣΟΣ", "greek", "greek"), "σος ΣΟΣ");
  assertNfcEquals(convert("ϲοϲ ϹΟϹ", "greek", "greek"), "ϲοϲ ϹΟϹ");
  assertNfcEquals(
    convert("ϲοϲ ϹΟϹ", "greek", "greek", { greek: { sigma: "standard" } }),
    "σος ΣΟΣ",
  );
  assertNfcEquals(
    convert("σος ΣΟΣ", "greek", "greek", lunate),
    "ϲοϲ ϹΟϹ",
  );
  assertNfcEquals(
    convert("σος ΣΟΣ", "greek", "beta-code", lunate),
    "s3os3 *s3*o*s3",
  );
  assertNfcEquals(
    convert("s3os3 *s3*o*s3", "beta-code", "greek"),
    "ϲοϲ ϹΟϹ",
  );
  assertNfcEquals(
    convert("s3os3 *s3*o*s3", "beta-code", "greek", {
      greek: { sigma: "standard" },
    }),
    "σος ΣΟΣ",
  );
  assertNfcEquals(
    convert("s3os3 *s3*o*s3", "beta-code", "greek", lunate),
    "ϲοϲ ϹΟϹ",
  );
  assertNfcEquals(
    convert("sos", "transliteration", "greek", lunate),
    "ϲοϲ",
  );
  assertNfcEquals(convert("ϲοϲ", "greek", "transliteration"), "sos");
});

test("preserves known lunate sigma glyphs across formats", () => {
  const preserve = { greek: { sigma: "preserve" } } as const;

  assertNfcEquals(
    convert("σϲς ϹΣ", "greek", "greek", preserve),
    "σϲς ϹΣ",
  );
  assertNfcEquals(
    convert("ss3s *s3*s", "beta-code", "greek", preserve),
    "σϲς ϹΣ",
  );
  assertNfcEquals(
    convert("σϲς ϹΣ", "greek", "beta-code", preserve),
    "ss3s *s3*s",
  );
});

test("transliterates only provenanced lunate sigma as c", () => {
  const options = {
    transliteration: { lunateSigma: "c" },
    greek: { sigma: "preserve" },
  } as const;

  assertNfcEquals(
    convert("σϲς ϹΣ", "greek", "transliteration", options),
    "scs CS",
  );
  assertNfcEquals(
    convert("scs CS", "transliteration", "greek", options),
    "σϲς ϹΣ",
  );
  assertNfcEquals(
    convert("sos", "transliteration", "greek", {
      transliteration: { lunateSigma: "c" },
      greek: { sigma: "lunate" },
    }),
    "ϲοϲ",
  );
  assertNfcEquals(convert("c", "transliteration", "greek"), "c");
});

test("lunate c does not shadow marked stigma or sampi", () => {
  const options = {
    transliteration: { longVowels: "circumflex", lunateSigma: "c" },
    greek: { sigma: "preserve" },
  } as const;

  assertNfcEquals(convert("ĉŝ c", "transliteration", "greek", options), "ϛϡ ϲ");
  assertNfcEquals(convert("ϛϡ ϲ", "greek", "transliteration", options), "ĉŝ c");
});

test("selects contextual or uniform medial final sigma", () => {
  const medial = { greek: { finalSigma: "medial" } } as const;

  assertNfcEquals(convert("σος ΣΟΣ", "greek", "greek"), "σος ΣΟΣ");
  assertNfcEquals(
    convert("σος ΣΟΣ", "greek", "greek", medial),
    "σοσ ΣΟΣ",
  );
  assertNfcEquals(
    convert("ψ βς κς", "greek", "greek", medial),
    "ψ βσ κσ",
  );
  assertNfcEquals(
    convert("σος σʹ", "greek", "greek", {
      greek: { finalSigma: "medial", sigma: "lunate" },
    }),
    "ϲοϲ σʹ",
  );
});

test("keeps no sigma shape for a capital", () => {
  // A capital Σ has no final or medial shape: lowercased, it takes the shape
  // of its place, even where the source shapes are preserved.
  const preserve = {
    greek: { sigma: "preserve", finalSigma: "preserve" },
    text: { letterCase: "lowercase" },
  } as const;
  assertNfcEquals(
    convert("ΛΟΓΟΣ ΣΩΜΑ", "greek", "greek", preserve),
    "λογος σωμα",
  );
  // Lowercase source shapes are kept as written, and a capital lunate sigma
  // stays lunate.
  assertNfcEquals(
    convert("λόγοσ ςῶμα ϹΩΜΑ", "greek", "greek", preserve),
    "λόγοσ ςῶμα ϲωμα",
  );
  assertEquals(parse("Σ", "greek")[0], parse("*s", "beta-code")[0]);
});

test("places a lunate sigma written as a standard sigma by its position", () => {
  // A lunate sigma notes no position: when it is written as a standard sigma,
  // the end of the word decides between ς and σ, even where the source shapes
  // are preserved.
  const standard = {
    greek: { sigma: "standard", finalSigma: "preserve" },
  } as const;
  assertNfcEquals(convert("ϲῶμαϲ", "greek", "greek", standard), "σῶμας");
  assertNfcEquals(
    convert("lo/gos3", "beta-code", "greek", standard),
    "λόγος",
  );
  assertNfcEquals(
    convert("logoc", "transliteration", "greek", {
      preset: "bnf-ancient",
      greek: { sigma: "standard", finalSigma: "preserve" },
    }),
    "λογος",
  );
  assertNfcEquals(
    convert("ΛΟΓΟϹ", "greek", "greek", {
      ...standard,
      text: { letterCase: "lowercase" },
    }),
    "λογος",
  );
  // The same holds for the sigma a dental is assimilated into.
  assertNfcEquals(
    convert("ἐλπίδϲ", "greek", "greek", {
      greek: { ...standard.greek, dentalSigma: "assimilate" },
    }),
    "ἐλπίς",
  );
  // Noted shapes are still kept as written.
  assertNfcEquals(
    convert("λόγοσ ςῶμα ϲῶμαϲ", "greek", "greek", {
      greek: { sigma: "preserve", finalSigma: "preserve" },
    }),
    "λόγοσ ςῶμα ϲῶμαϲ",
  );
});

test("keeps a sigma before an elision apostrophe medial", () => {
  // The apostrophe stands for the elided vowel, so the word goes on.
  for (
    const [input, expected] of [
      ["σ’ αγαπώ", "σ’ αγαπώ"],
      ["σ' αγαπώ", "σ’ αγαπώ"],
      ["ἔχουσ’ ἐγώ", "ἔχουσ’ ἐγώ"],
      ["ἔχους’ ἐγώ", "ἔχουσ’ ἐγώ"],
      ["ἀγγέλλουσ’", "ἀγγέλλουσ’"],
      ["« ἔχουσ’ ἐγώ »", "« ἔχουσ’ ἐγώ »"],
      // An elision before punctuation, after an aphaeresis on the same line.
      ["εἰ ’κεῖνος ἐλθοῦσ’, ἤν", "εἰ ’κεῖνος ἐλθοῦσ’, ἤν"],
      // Every elision mark is read as the apostrophe.
      ["ἔχουσʼ ἐγώ", "ἔχουσ’ ἐγώ"],
      ["ἔχουσ᾽ ἐγώ", "ἔχουσ’ ἐγώ"],
      // A sigma on its own is σε or σου, which Modern Greek also elides
      // before a consonant, or the letter quoted.
      ["θα σ’ το πω.", "θα σ’ το πω."],
      ["‘σ’", "‘σ’"],
    ]
  ) assertNfcEquals(convert(input, "greek", "greek", CONTEXTUAL), expected);
  assertNfcEquals(
    convert("a)gge/llous'", "beta-code", "greek"),
    "ἀγγέλλουσ’",
  );
  assertNfcEquals(
    convert("angéllous’", "transliteration", "greek"),
    "ἀγγέλλουσ’",
  );
  // A position decides the shape under `preserve` too, when none is noted.
  assertNfcEquals(
    convert("a)gge/llous'", "beta-code", "greek", {
      greek: { finalSigma: "preserve" },
    }),
    "ἀγγέλλουσ’",
  );
  assertNfcEquals(
    convert("ἐλπίδσ’ ἐγώ", "greek", "greek", {
      greek: { dentalSigma: "assimilate" },
    }),
    "ἐλπίσ’ ἐγώ",
  );
});

test("ends a word with ς before an apostrophe that closes a quotation", () => {
  for (
    const [input, expected] of [
      ["‘λόγος’ est", "‘λόγος’ est"],
      ["‘λόγοσ’.", "‘λόγος’."],
      // An apostrophe before a vowel is an elision, even inside a quotation.
      ["‘οὐκ ἔστ’ ἔτυμος λόγος οὗτος’", "‘οὐκ ἔστ’ ἔτυμος λόγος οὗτος’"],
      ["‘ἔχουσ’ ἐγώ’", "‘ἔχουσ’ ἐγώ’"],
      // A quotation closed earlier on the line, or on another line, is over.
      ["‘a’ puis ἔχουσ’", "‘a’ puis ἔχουσ’"],
      ["‘a\nἔχουσ’", "‘a\nἔχουσ’"],
      ["‘a\r\nἔχουσ’", "‘a\r\nἔχουσ’"],
      ["‘a\u0085ἔχουσ’", "‘a\u0085ἔχουσ’"],
      ["‘a\u2028ἔχουσ’", "‘a\u2028ἔχουσ’"],
      // After punctuation or a digit, an apostrophe closes the quotation.
      ["‘ναί.’ ἐλθοῦσ’, ἤν", "‘ναί.’ ἐλθοῦσ’, ἤν"],
      ["‘Ναι,’ είπε· θα σ’ το πω.", "‘Ναι,’ είπε· θα σ’ το πω."],
      ["‘1821’ θα σ’ το πω.", "‘1821’ θα σ’ το πω."],
      // A word on the next line does not follow the apostrophe.
      ["‘λόγος’\nἐστί", "‘λόγος’\nἐστί"],
    ]
  ) assertNfcEquals(convert(input, "greek", "greek", CONTEXTUAL), expected);
  // Two documented limits. A straight quotation mark cannot be told from an
  // aphaeresis and opens nothing. An apostrophe before a vowel is read as an
  // elision, so the quotation stays open for the rest of the line.
  assertNfcEquals(
    convert("'λόγος' est", "greek", "greek", CONTEXTUAL),
    "’λόγοσ’ est",
  );
  assertNfcEquals(
    convert("‘λόγος’ ἐστί", "greek", "greek", CONTEXTUAL),
    "‘λόγοσ’ ἐστί",
  );
  assertNfcEquals(
    convert("‘Ναι’ είπε ἐλθοῦσ’.", "greek", "greek", CONTEXTUAL),
    "‘Ναι’ είπε ἐλθοῦς’.",
  );
  // Under the default, the shapes the source notes are kept.
  assertNfcEquals(convert("‘λόγοσ’.", "greek", "greek"), "‘λόγοσ’.");
  assertNfcEquals(convert("‘lo/gos’.", "beta-code", "greek"), "‘λόγος’.");
});

test("folds Greek variants while keeping letter case independent", () => {
  // The recipe for a comparison spelling: standard beta and sigma, medial
  // sigma everywhere.
  const fold = {
    greek: { medialBeta: "standard", sigma: "standard", finalSigma: "medial" },
  } as const;
  assertNfcEquals(
    convert("ϐίος ΛΌΓΟΣ ϲῶμα βʹ σʹ", "greek", "greek", fold),
    "βίοσ ΛΟΓΟΣ σῶμα βʹ σʹ",
  );
  assertNfcEquals(
    convert("ϐΊΟΣ ϹῶΜΑ", "greek", "greek", {
      ...fold,
      text: { letterCase: "lowercase" },
    }),
    "βίοσ σῶμα",
  );
  assertNfcEquals(
    convert("ϐίος", "greek", "greek", {
      ...fold,
      diacritics: { all: "remove" },
    }),
    "βιοσ",
  );
});

test("converts marked alphabetic numerals to decimal on demand", () => {
  const decimal = { text: { numerals: "decimal" } } as const;
  const greek = "αʹ ͵βκγʹ ϛʹ ϝʹ ϟʹ ϙʹ ϡʹ σʹ";

  assertNfcEquals(convert(greek, "greek", "greek"), greek);
  for (const format of ["greek", "beta-code", "transliteration"] as const) {
    assertNfcEquals(
      convert(greek, "greek", format, decimal),
      "1 2023 6 6 90 90 900 200",
    );
  }
  assertNfcEquals(
    convert("#22bkg#", "beta-code", "greek", decimal),
    "2023",
  );
  assertNfcEquals(
    convert("͵bkgʹ", "transliteration", "greek", decimal),
    "2023",
  );

  assertNfcEquals(
    convert("αβγ αβʹ ͵ιʹ ͵ααα", "greek", "greek", decimal),
    "αβγ αβʹ ͵ιʹ ͵ααα",
  );
  assertNfcEquals(
    convert("στʹ ͵α ͵αα ͵αβ", "greek", "greek", decimal),
    "6 1000 1001 1002",
  );
});

test("writes as a number a numeral whose marks transliteration leaves out", () => {
  // The reader infers no breathing in a numeral, and the smooth breathing,
  // the coronis, and a quantity mark on omicron are not written: the letters
  // would read back as the number.
  const decimal = { text: { numerals: "decimal" } } as const;
  for (
    const [greek, number, options] of [
      ["ἀʹ", "1", decimal],
      ["͵αἰ", "1010", decimal],
      ["ο̄αʹ", "71", decimal],
      ["ῤκγʹ", "123", {
        ...decimal,
        transliteration: { smoothBreathing: "apostrophe" },
      }],
    ] as const
  ) {
    assertEquals(convert(greek, "greek", "transliteration", options), number);
  }
  // Written in place or as an apostrophe before a vowel, the breathing
  // keeps the letters, which read back with it.
  for (const smoothBreathing of ["greek", "apostrophe"] as const) {
    const options = { ...decimal, transliteration: { smoothBreathing } };
    const output = convert("ἀʹ", "greek", "transliteration", options);
    assertNfcEquals(
      convert(output, "transliteration", "greek", options),
      "ἀʹ",
    );
  }
});

test("writes no numeral as a number beside another", () => {
  // Written as numbers, two numerals side by side would make one, which
  // nothing would tell: their letters stay letters.
  const decimal = { text: { numerals: "decimal" } } as const;
  assertEquals(
    convert("Α΄Β΄ Γυμνασίου", "greek", "transliteration", {
      preset: "ala-lc-modern-monotonic",
    }),
    "AʹVʹ Gymnasiou",
  );
  // Read all the same: their keraiai and stigmas are those of numerals.
  assertEquals(
    convert("Α΄Β΄ Γυμνασίου", "greek", "beta-code"),
    "*a#*b# *gumnasi/ou",
  );
  assertEquals(convert("ιαʹιςʹ", "greek", "transliteration"), "iaʹic̄ʹ");
  for (
    const [input, format] of [
      ["αʹβʹ", "greek"],
      ["κεφ. ιαʹιβʹ", "greek"],
      ["ρʹκʹ", "greek"],
      ["κεφ. ιστʹιζʹ", "greek"],
      ["στʹαʹ", "greek"],
      ["ιστʹ1", "greek"],
      ["͵α͵β", "greek"],
      ["a#b#", "beta-code"],
    ] as const
  ) {
    assertNfcEquals(convert(input, format, format, decimal), input);
  }
  // A chain of numerals is decided as a whole: the output, read again,
  // makes the same chain (`͵α͵βʹγʹ` gave `͵α͵βʹ3`, then `1000͵βʹ3`).
  for (const input of ["͵α͵βʹγʹ", "͵β͵ηʹαʹ"]) {
    const once = convert(input, "greek", "greek", decimal);
    assertNfcEquals(once, input);
    assertEquals(convert(once, "greek", "greek", decimal), once);
  }
  // A letter that character options keep out of scope is a link of its
  // chain, where the output reads it back as a letter (#290).
  const kept = [
    { ...decimal, characters: { exclude: ["alpha"] } },
    { ...decimal, preset: "perseus", characters: { scope: "preset" } },
  ] as const;
  for (const input of ["͵α͵βʹγʹ", "αʹαʹιʹ", "αʹιϝʹϝʹ", "ϝʹαʹ"]) {
    for (const options of kept) {
      const once = convert(input, "greek", "greek", options);
      assertNfcEquals(once, input);
      assertEquals(convert(once, "greek", "greek", options), once);
    }
  }
  for (
    const [input, format] of [
      ["a#a#i#", "beta-code"],
      ["v#a#", "beta-code"],
      ["͵a͵bʹgʹ", "transliteration"],
      ["aʹaʹiʹ", "transliteration"],
      ["wʹaʹ", "transliteration"],
    ] as const
  ) {
    const once = convert(input, format, format, kept[0]);
    assertNfcEquals(once, input);
    assertEquals(convert(once, format, format, kept[0]), once);
  }
  // Restyled, a kept letter the output does not read as that letter ends
  // the chain: iso-843-type-2's `v` is a literal under sbl-general.
  const restyled = {
    ...decimal,
    preset: "sbl-general",
    source: { preset: "iso-843-type-2" },
    characters: { exclude: ["beta"] },
  } as const;
  const result = convertDetailed(
    "vʹaʹ",
    "transliteration",
    "transliteration",
    restyled,
  );
  assertEquals(result.output, "vʹ1");
  assertEquals(result.lossy, true);
  const { source: _, ...target } = restyled;
  assertEquals(
    convert(result.output, "transliteration", "transliteration", target),
    result.output,
  );
  // Nor one it reads as that letter without its marks: sbl-general reads
  // iso-843-type-2's `ô` as a bare omega.
  const marked = convertDetailed("ôʹvʹ", "transliteration", "transliteration", {
    ...restyled,
    characters: { exclude: ["omega"] },
  });
  assertEquals(marked.output, "ôʹ2");
  assertEquals(marked.lossy, true);
  // Nor one whose spelling lost a mark of the letter: `Ἀ` kept as `Α`.
  const capital = convertDetailed("ἈʹΩʹ", "greek", "greek", {
    ...decimal,
    preset: "sbl-general",
    text: { numerals: "decimal", letterCase: "uppercase" },
    characters: { exclude: ["alpha"] },
  });
  assertEquals(capital.output, "Αʹ800");
  assertEquals(capital.lossy, true);
  // Beside what is no numeral, a numeral is one.
  assertEquals(convert("αʹ͵ι", "greek", "greek", decimal), "1͵ι");
  assertEquals(convert("͵α͵ρ", "greek", "greek", decimal), "1000͵ρ");
  assertEquals(convert("χʹΓ", "greek", "greek", decimal), "600Γ");
  // Apart, each is one.
  assertEquals(convert("αʹ βʹ", "greek", "greek", decimal), "1 2");
  // What does not show does not part them, nor a numeral and a digit: a
  // zero-width space, joiner or non-joiner, a word joiner, a byte order
  // mark, a soft hyphen, the combining grapheme joiner, a mark on the keraia
  // (#291).
  for (
    const between of [
      "\u200B",
      "\u200C",
      "\u200D",
      "\u2060",
      "\uFEFF",
      "\u00AD",
      "\u034F",
      "\u0301",
      "\u0300\u0301",
    ]
  ) {
    // A mark after `͵α` would be the letter's.
    const thousands = /\p{M}/u.test(between) ? [] : [`͵α${between}͵β`];
    for (
      const input of [
        `αʹ${between}βʹ`,
        ...thousands,
        `αʹ${between}1`,
        `1${between}αʹ`,
      ]
    ) {
      const once = convert(input, "greek", "greek", decimal);
      assertNfcEquals(once, input);
      assertEquals(convert(once, "greek", "greek", decimal), once);
    }
  }
  // Nor do they part letters from the letter of their word before them.
  for (const input of ["α\u200Bβʹ", "͵α\u200Bβ"]) {
    assertNfcEquals(convert(input, "greek", "greek", decimal), input);
  }
  // The readers read through them too: a final sigma after a digit, or a
  // spacing tonos after a letter of the word, as without them (#306).
  for (
    const [input, output] of [
      ["1\u200Bςʹ", "1\u200Bs2#"],
      ["α\u200BΒ΄", "a\u200B*b΄"],
      ["α\u200Bςʹ", "a\u200Bs2#"],
      // A mark on a digit, read through as by the numeral.
      ["1\u0301\u200Bςʹ", "1\u0301\u200Bs2#"],
    ] as const
  ) {
    const once = convert(input, "greek", "beta-code", decimal);
    assertEquals(once, output);
    assertEquals(convert(once, "beta-code", "beta-code", decimal), once);
  }
  // A mark on a letter belongs to its word: the numeral after it is one.
  assertNfcEquals(
    convert("ΑΑ\u0307 βʹ", "greek", "greek", decimal),
    "ΑΑ\u0307 2",
  );
});

test("writes a numeral that the output reads alone as a number (#300)", () => {
  for (
    const [input, preset, output] of [
      // The BnF acute of a keraia after a vowel reads back as its accent.
      ["βʹαʹ", "bnf-ancient", "2á"],
      // The BnF comma reads back as a left keraia before c̄ and s̄ only.
      ["τβʹ͵β", "bnf-ancient", "302,b"],
      ["α͵βʹ", "bnf-ancient", "a,2"],
      // Eta, written `i`, reads back as iota: `͵ι` is no numeral.
      ["αʹ͵η", "iso-843-type-2", "1͵i"],
      // The upsilon of `αυ`, written `v`, reads back as beta.
      ["αʹ͵αυιʹ", "iso-843-type-2", "1͵aviʹ"],
      // A comma before the stigma reads back as the left keraia.
      ["αβʹ,ϛ", "bnf-ancient", "ab́6000"],
      // A nu before a velar reads back as gamma: `γγʹ` is no numeral.
      ["αʹνγʹ", "sbl-general", "1ngʹ"],
      // The BnF writes gamma g: its nu reads back as nu.
      ["βʹνγʹ", "bnf-ancient", "b́nǵ"],
      // A numeral whose letters read back as others, which make none.
      ["ηʹωιʹ", "iso-843-type-2", "8oiʹ"],
      ["͵ηʹηʹ", "iso-843-type-2", "͵iʹ8"],
    ] as const
  ) {
    const options = { preset, text: { numerals: "decimal" } } as const;
    const once = convert(input, "greek", "transliteration", options);
    assertNfcEquals(once, output);
    assertEquals(
      convert(once, "transliteration", "transliteration", options),
      once,
    );
  }
  // Chains that read back as chains stay letters.
  const bnf = { preset: "bnf-ancient", text: { numerals: "decimal" } } as const;
  for (const [input, output] of [["βʹγʹ", "b́ǵ"], ["αʹ͵ϛ", "á,c̄"]]) {
    const once = convert(input, "greek", "transliteration", bnf);
    assertNfcEquals(once, output);
    assertEquals(
      convert(once, "transliteration", "transliteration", bnf),
      once,
    );
  }
  // Letters that make no numeral stay letters, which the output reads as
  // one (an exception to idempotence, which the guarantees list).
  assertEquals(
    convert("ηαʹ", "greek", "transliteration", {
      preset: "iso-843-type-2",
      text: { numerals: "decimal" },
    }),
    "iaʹ",
  );
  for (
    const [input, options, output] of [
      // An iota subscript that the output leaves out leaves the letter to
      // read back as another: `ῃ` is `i`.
      ["αʹ͵ῃ", {
        preset: "iso-843-type-2",
        greek: { accentuation: "monotonic" },
      }, "1͵i"],
      // A letter that character options keep out of their scope reads back
      // as itself.
      ["ηθʹ", {
        preset: "iso-843-type-2",
        characters: { exclude: ["eta"] },
      }, "ηthʹ"],
      // Where phi is not `f`, the reader reads the `f` of `αυ` as the
      // upsilon: the chain stays one.
      ["αʹ͵αυ", {
        preset: "sbl-general",
        transliteration: { upsilon: "y-with-ou-v-f" },
      }, "aʹ͵af"],
      ["αʹ͵ηυ", {
        preset: "iso-843-type-2",
        transliteration: { phi: "ph" },
      }, "aʹ͵if"],
      // Where phi is `f`, the eta is written `i` and reads back as iota.
      ["αʹ͵ηυ", { preset: "iso-843-type-2" }, "1͵if"],
    ] as const
  ) {
    const decimal = { ...options, text: { numerals: "decimal" } } as const;
    const once = convert(input, "greek", "transliteration", decimal);
    assertNfcEquals(once, output);
    assertEquals(
      convert(once, "transliteration", "transliteration", decimal),
      once,
    );
  }
});

test("reads a numeral of one letter for each order only", () => {
  const decimal = { text: { numerals: "decimal" } } as const;
  for (const input of ["βαʹ", "κιʹ", "ολʹ", "ϡωʹ", "θηζʹ"]) {
    assertNfcEquals(convert(input, "greek", "greek", decimal), input);
  }
  assertEquals(convert("b#a#", "beta-code", "beta-code", decimal), "b#a#");
  // A final sigma after a hundred above 200 ends a word before a spacing
  // tonos, as it did: no stigma.
  assertEquals(
    convert("ως΄ τότε", "greek", "transliteration", {
      preset: "ala-lc-modern-monotonic",
    }),
    "ōs΄ tote",
  );
  assertEquals(
    convert("ιβʹ ρκγʹ ͵αωκαʹ ιστʹ ϡϙθʹ", "greek", "greek", decimal),
    "12 123 1821 16 999",
  );
});

test("writes no numeral as a number next to a digit", () => {
  const decimal = { text: { numerals: "decimal" } } as const;
  // Two numerals side by side would make one number: both stay letters, and
  // the output converts to itself.
  for (const format of ["greek", "beta-code", "transliteration"] as const) {
    const once = convert("͵α͵β", "greek", format, decimal);
    assertEquals(convert(once, format, format, decimal), once);
  }
  assertNfcEquals(convert("͵α͵β", "greek", "greek", decimal), "͵α͵β");
  assertNfcEquals(
    convert("1αʹ αʹ1 ͵α1 2͵β αʹ", "greek", "greek", decimal),
    "1αʹ αʹ1 ͵α1 2͵β 1",
  );
});

test("reads a numeral on its letters as the output writes them", () => {
  // ALA-LC removes the accents and the smooth breathing, and writes numerals
  // as numbers: a letter whose marks it removes is a digit, as the output
  // would read back. The rough breathing stays.
  const alaLc = { preset: "ala-lc-modern-monotonic" } as const;
  assertNfcEquals(
    convert("σόʹ ἰβʹ ἰστʹ σ́τʹ ς́ʹ ἱβʹ", "greek", "greek", alaLc),
    "270 12 16 6 6 ἱβʹ",
  );
  assertNfcEquals(
    convert("σόʹ ἰβʹ ἱβʹ", "greek", "beta-code", alaLc),
    "270 12 i(b#",
  );
  // Transliteration writes no final sigma.
  assertNfcEquals(
    convert("σόʹ ς́ʹ ἱβʹ", "greek", "transliteration", alaLc),
    "270 200 hivʹ",
  );

  // Monotonic accentuation removes the breathings in every format, and
  // transliteration the quantity marks under `quantity: "omit"`; each format
  // reads its own.
  const decimal = { text: { numerals: "decimal" } } as const;
  const monotonic = {
    ...decimal,
    greek: { accentuation: "monotonic" },
  } as const;
  for (const format of ["greek", "beta-code", "transliteration"] as const) {
    assertNfcEquals(convert("ἱβʹ", "greek", format, monotonic), "12");
  }
  const omit = { ...decimal, transliteration: { quantity: "omit" } } as const;
  assertNfcEquals(convert("ᾱʹ", "greek", "transliteration", omit), "1");
  assertNfcEquals(convert("ᾱʹ", "greek", "greek", omit), "ᾱʹ");
  assertEquals(
    convertDetailed("ᾱʹ", "greek", "transliteration", omit).output,
    "1",
  );

  // A final sigma is a stigma before the keraia only where it is written ς:
  // not in capitals, nor under another finalSigma, nor elsewhere.
  const both = { ...alaLc, ...monotonic } as const;
  assertNfcEquals(convert("ὃςʹ ςαʹ", "greek", "greek", both), "76 201");
  assertNfcEquals(
    convert("ὃςʹ", "greek", "greek", {
      ...both,
      text: { numerals: "decimal", letterCase: "uppercase" },
    }),
    "ΟΣʹ",
  );
  assertNfcEquals(
    convert("ὃςʹ", "greek", "greek", {
      ...both,
      greek: { accentuation: "monotonic", finalSigma: "medial" },
    }),
    "οσʹ",
  );

  // A converter writes a letter it keeps in such a numeral as the number,
  // read for the format it writes.
  // A thousands sign alone makes a numeral, without a right keraia.
  assertNfcEquals(convert("͵αωκα", "greek", "greek", decimal), "1821");
  assertNfcEquals(
    converterFor({ exclude: ["stigma"] }).convert(
      "͵ϛ",
      "greek",
      "greek",
      decimal,
    ),
    "6000",
  );
  const noAlpha = converterFor({ exclude: ["alpha"] });
  assertNfcEquals(noAlpha.convert("ᾱʹ", "greek", "transliteration", omit), "1");
  assertNfcEquals(noAlpha.convert("ᾱʹ", "greek", "greek", omit), "ᾱʹ");
});

test("numeral glyphs override contextual letter styling", () => {
  const styled = {
    greek: { medialBeta: "symbol", sigma: "lunate" },
  } as const;

  assertNfcEquals(convert("βίος σός", "greek", "greek", styled), "βίοϲ ϲόϲ");
  assertNfcEquals(convert("βʹ σʹ", "greek", "greek", styled), "βʹ σʹ");
  assertNfcEquals(convert("βʹ σʹ", "greek", "beta-code", styled), "b# s#");
});

test("writes the iota subscript below the line or on it", () => {
  const source = "τῷ ᾠδῷ, ᾨδῇ ᾍδης ᾼ";
  const policies = {
    subscript: "τῷ ᾠδῷ, ᾨδῇ ᾍδης ᾼ",
    "capital-adscript": "τῷ ᾠδῷ, Ὠιδῇ Ἅιδης Αι",
    adscript: "τῶι ὠιδῶι, Ὠιδῆι Ἅιδης Αι",
  } as const;
  for (const [iotaSubscript, expected] of Object.entries(policies)) {
    const options = {
      greek: { iotaSubscript: iotaSubscript as keyof typeof policies },
    };
    assertNfcEquals(convert(source, "greek", "greek", options), expected);
    // The output converts again to itself.
    assertNfcEquals(convert(expected, "greek", "greek", options), expected);
    // Beta Code and transliteration keep their own spelling.
    assertNfcEquals(convert("τῷ", "greek", "beta-code", options), "tw=|");
  }
  // Among capitals the iota is a capital, after an initial capital it is small.
  const capitals = {
    diacritics: { all: "remove", iotaSubscript: "preserve" },
    greek: { iotaSubscript: "capital-adscript" },
  } as const;
  assertNfcEquals(
    convert("τῇ ᾠδῇ", "greek", "greek", {
      ...capitals,
      text: { letterCase: "uppercase" },
    }),
    "ΤΗΙ ΩΙΔΗΙ",
  );
  assertNfcEquals(
    convert("τῇ ᾠδῇ ᾗ", "greek", "greek", {
      ...capitals,
      text: { letterCase: "title" },
    }),
    "Τῃ Ωιδῃ Ηι",
  );
  assertNfcEquals(
    convert("ᾗ", "greek", "greek", {
      ...capitals,
      text: { letterCase: "uppercase" },
    }),
    "ΗΙ",
  );
  // A removed subscript is not written at all.
  assertNfcEquals(
    convert("τῷ", "greek", "greek", {
      diacritics: { iotaSubscript: "remove" },
      greek: { iotaSubscript: "adscript" },
    }),
    "τῶ",
  );
});

test("reports the iota subscript written on the line as lost", () => {
  const result = convertDetailed("τῷ ᾨδῇ", "greek", "greek", {
    greek: { iotaSubscript: "adscript" },
  });
  assertNfcEquals(result.output, "τῶι Ὠιδῆι");
  assertEquals(result.lossy, true);
  assertEquals(
    result.losses.map((loss) => [loss.code, loss.diacritic, loss.offset]),
    [
      ["removed-diacritic", "iota-subscript", 1],
      ["removed-diacritic", "iota-subscript", 3],
      ["removed-diacritic", "iota-subscript", 5],
    ],
  );
  // Below the line, nothing is lost.
  assertEquals(
    convertDetailed("τῷ ᾨδῇ", "greek", "greek", {
      greek: { iotaSubscript: "capital-adscript" },
    }).losses.map((loss) => loss.offset),
    [3],
  );
});

test("writes the iota on the line in Greek output only", () => {
  const source = "τῷ ᾨδῇ ᾍδης";
  for (const iotaSubscript of ["capital-adscript", "adscript"] as const) {
    // Beta Code and transliteration ignore the option, under every preset.
    for (
      const preset of [undefined, "ala-lc-ancient", "sbl-general"] as const
    ) {
      const base = preset === undefined ? {} : { preset };
      for (const to of ["beta-code", "transliteration"] as const) {
        assertEquals(
          convert(source, "greek", to, { ...base, greek: { iotaSubscript } }),
          convert(source, "greek", to, base),
        );
      }
    }
    // Other Greek output choices still apply.
    const greek = (options: object) =>
      convert(source, "greek", "greek", {
        ...options,
        greek: { ...(options as { greek?: object }).greek, iotaSubscript },
      });
    assertEquals(
      greek({ greek: { composition: "decomposed" } }),
      greek({}).normalize("NFD"),
    );
    // Monotonic Greek has no iota subscript to write.
    assertNfcEquals(
      greek({ greek: { accentuation: "monotonic" } }),
      "τω Ωδή Άδης",
    );
    assertNfcEquals(
      greek({ text: { letterCase: "lowercase" } }),
      iotaSubscript === "adscript" ? "τῶι ὠιδῆι ἅιδης" : "τῷ ᾠδῇ ᾅδης",
    );
  }
  // The added iota belongs to its vowel's output range.
  const result = convertDetailed("τῷ ᾨ", "greek", "greek", {
    greek: { iotaSubscript: "adscript" },
  });
  assertNfcEquals(result.output, "τῶι Ὠι");
  assertEquals(
    result.spans.map((span) => [span.outputStart, span.outputEnd]),
    [[0, 1], [1, 3], [3, 4], [4, 6]],
  );
});

test("writes Greek in the uncial style", () => {
  assertNfcEquals(
    convert("τῷ λόγῳ ἐστὶν ἀγαθός", "greek", "greek", {
      text: { letterCase: "uppercase" },
      diacritics: { all: "remove", iotaSubscript: "preserve" },
      greek: { sigma: "lunate", iotaSubscript: "adscript" },
    }),
    "ΤΩΙ ΛΟΓΩΙ ΕϹΤΙΝ ΑΓΑΘΟϹ",
  );
});
