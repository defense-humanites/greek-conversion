import { test } from "node:test";
import { assertEquals, assertNfcEquals } from "./assertions.ts";
import { convert, convertDetailed, reencode } from "../src/mod.ts";
import { parse } from "../src/document.ts";
import { applyGreekOrthography } from "./greek_orthography_view.ts";

const POLYTONIC = { greek: { accentuation: "polytonic" } } as const;
const MONOTONIC = { greek: { accentuation: "monotonic" } } as const;

test("writes the tonos by default, and the oxia under acute: oxia", () => {
  const tonos = "\u{3AC}βα \u{390}βα";
  const oxia = "\u{1F71}βα \u{1FD3}βα";
  const marks = [
    "\u{1F41}", // rough breathing
    "\u{1F00}", // smooth breathing, or coronis
    "\u{1F70}", // grave
    "\u{1FB6}", // circumflex
    "\u{1FB3}", // iota subscript
    "\u{1FB1}", // macron
    "\u{1FB0}", // breve
    "\u{1FE5}", // rough breathing on rho
    "\u{3B5}\u{304}", // a quantity mark with no composed letter
  ];

  // The tonos, from either scalar of the source, whatever else the output
  // carries: NFC writes it.
  assertEquals(convert(tonos, "greek", "greek"), tonos);
  assertEquals(convert(oxia, "greek", "greek"), tonos);
  assertEquals(convert(oxia, "greek", "greek", POLYTONIC), tonos);
  // Polysyllables, because monotonic monosyllables carry no accent.
  assertEquals(convert(oxia, "greek", "greek", MONOTONIC), tonos);
  for (const marked of marks) {
    assertEquals(
      convert(`${oxia} ${marked}`, "greek", "greek"),
      `${tonos} ${marked}`,
      marked,
    );
  }
  assertEquals(
    convert("ho lógos", "transliteration", "greek"),
    "\u{1F41} λ\u{3CC}γος",
  );
  assertEquals(
    convert("o( lo/gos", "beta-code", "greek"),
    "\u{1F41} λ\u{3CC}γος",
  );

  // The oxia, whatever else the output carries, monotonic included.
  const pinned = { greek: { acute: "oxia" } } as const;
  assertEquals(convert(tonos, "greek", "greek", pinned), oxia);
  for (const marked of marks) {
    assertEquals(
      convert(`${tonos} ${marked}`, "greek", "greek", pinned),
      `${oxia} ${marked}`,
      marked,
    );
  }
  assertEquals(
    convert(tonos, "greek", "greek", {
      ...MONOTONIC,
      greek: { ...MONOTONIC.greek, acute: "oxia" },
    }),
    oxia,
  );
});

test("the form of the acute does not depend on what is converted with it", () => {
  // A word converted alone has the form it has in a text.
  const text = "\u{1F41} λ\u{3CC}γος";
  assertEquals(convert(text, "greek", "greek"), text);
  assertEquals(
    text.split(" ").map((word) => convert(word, "greek", "greek")).join(" "),
    text,
  );
  const pinned = { greek: { acute: "oxia" } } as const;
  const oxia = "\u{1F41} λ\u{1F79}γος";
  assertEquals(convert(text, "greek", "greek", pinned), oxia);
  assertEquals(
    text.split(" ").map((word) => convert(word, "greek", "greek", pinned))
      .join(" "),
    oxia,
  );
  // Stable when the options remove the other marks.
  const options = { diacritics: { smoothBreathing: "remove" } } as const;
  const once = convert(
    "\u{1F04}νθρωπος καλ\u{1F79}ς",
    "greek",
    "greek",
    options,
  );
  assertEquals(once, "\u{3AC}νθρωπος καλ\u{3CC}ς");
  assertEquals(convert(once, "greek", "greek", options), once);

  // Monotonic text converts back to itself, scalar for scalar.
  const modern =
    "Η Αθ\u{3AE}να ε\u{3AF}ναι η πρωτε\u{3CD}ουσα\u{B7} Μα\u{390}ου, Τα\u{3B0}γετος;";
  assertEquals(convert(modern, "greek", "greek"), modern);
  assertEquals(
    convert(convert(modern, "greek", "beta-code"), "beta-code", "greek"),
    modern,
  );
  const iso = { preset: "iso-843-type-1" } as const;
  assertEquals(
    convert(
      convert(modern, "greek", "transliteration", iso),
      "transliteration",
      "greek",
      iso,
    ),
    modern,
  );
});

test("keeps polytonic combinations without a tonos alternative", () => {
  assertEquals(
    convert("ἄ ᾴ", "greek", "greek", {
      greek: { acute: "tonos" },
    }),
    "ἄ ᾴ",
  );
});

test("converts polytonic marks to the mechanical monotonic profile", () => {
  const source = "Ἄνθρωπὸς ᾆ ῑ ἄϋλος κἀγώ πολύῤῥιζος";

  assertEquals(
    convert(source, "greek", "greek", MONOTONIC),
    "Άνθρωπός α ι άϋλος καγώ πολύρριζος",
  );
});

test("applies monotonic accentuation in every format", () => {
  // Beta Code and transliteration spell the monotonic text that Greek output
  // writes: an accent, a diaeresis, and nothing else, but for the h that
  // transliteration writes on a rho that starts a word.
  const source = "Ἄνθρωπὸς ᾄδει κἀγὼ ῥᾳδίως ἀΐδιος";
  const expected = {
    "greek": "Άνθρωπός άδει καγώ ραδίως αΐδιος",
    "beta-code": "*/anqrwpo/s a/dei kagw/ radi/ws ai+/dios",
    "transliteration": "Ánthrōpós ádei kagṓ rhadíōs aḯdios",
  } as const;
  const monotonic = convert(source, "greek", "greek", MONOTONIC);
  for (const format of ["greek", "beta-code", "transliteration"] as const) {
    assertNfcEquals(
      convert(source, "greek", format, MONOTONIC),
      expected[format],
    );
    assertNfcEquals(
      convert(monotonic, "greek", format),
      expected[format],
      `${format}, from the monotonic text`,
    );
  }
});

test("reencodes polytonic Beta Code and transliteration as monotonic", () => {
  // The marks the monotonic text has not are reported as removed.
  const transliterated = "Hē Athḗna eĩnai hē prōteúousa";
  const detailed = convertDetailed(
    transliterated,
    "transliteration",
    "transliteration",
    MONOTONIC,
  );
  assertNfcEquals(detailed.output, "Ē Athḗna eínai ē prōteúousa");
  assertEquals(
    detailed.losses.map((loss) => [loss.code, loss.offset]),
    [
      ["removed-diacritic", 0],
      ["removed-diacritic", 11],
      ["removed-diacritic", 16],
    ],
  );
  assertEquals(
    reencode("*(h *)aqh/na ei)=nai h( prwteu/ousa", "beta-code", MONOTONIC),
    "*h *aqh/na ei/nai h prwteu/ousa",
  );
  // From the default style to the romanization of ISO 843 Type 2, which
  // writes only the stress of a monotonic text.
  assertNfcEquals(
    reencode(transliterated, "transliteration", {
      ...MONOTONIC,
      preset: "iso-843-type-2",
      source: {},
    }),
    "I Athína eínai i protévousa",
  );
});

test("monotonic monosyllables carry no accent except ή, πού, and πώς", () => {
  assertEquals(
    convert(
      "Ἕλλησιν ἐγένετο καὶ μέρει τινὶ τῶν βαρβάρων, ὡς δὲ εἰπεῖν",
      "greek",
      "greek",
      MONOTONIC,
    ),
    "Έλλησιν εγένετο και μέρει τινί των βαρβάρων, ως δε ειπείν",
  );
  // Disjunctive ή keeps its accent; the article, ἦ, and ἥ do not.
  assertEquals(
    convert("ἡ γῆ, ἦ, ἥ, ἤ, ἢ, Ἢ", "greek", "greek", MONOTONIC),
    "η γη, η, η, ή, ή, Ή",
  );
  // Interrogative ποῦ and πῶς keep theirs; relative and indefinite forms do not.
  assertEquals(
    convert("Ποῦ; Πῶς; ποὺ πὼς που πως", "greek", "greek", MONOTONIC),
    "Πού; Πώς; που πως που πως",
  );
  // Crasis, elision, and accents on enclisis follow the same syllable count.
  assertEquals(
    convert("κἂν δ’ ἐκεῖνος, ἄνθρωπός τις", "greek", "greek", MONOTONIC),
    "καν δ’ εκείνος, άνθρωπός τις",
  );
  // An accent on the first of two vowels marks hiatus: two syllables.
  assertEquals(
    convert("ἄυλος αἳ οἷς", "greek", "greek", MONOTONIC),
    "άυλος αι οις",
  );
  // Monotonic input is already canonical.
  const monotonic = "Πού είσαι; Ή εδώ ή εκεί, και όχι αλλού.";
  assertEquals(convert(monotonic, "greek", "greek", MONOTONIC), monotonic);
  // Numerals are not words.
  assertEquals(convert("αʹ ιβʹ", "greek", "greek", MONOTONIC), "αʹ ιβʹ");
  // A word that abbreviates a longer one keeps its accent: the comma of ό,τι
  // is inside its word, and a period joins an abbreviation, as a digit does
  // the ending of an ordinal.
  assertEquals(
    convert(
      "ὅ,τι κ.ἄ. ὅ.π. 20ός, ὃ τι, ὅ, τι τῶν. ἤ. ...τῶν",
      "greek",
      "greek",
      MONOTONIC,
    ),
    "ό,τι κ.ά. ό.π. 20ός, ο τι, ο, τι των. ή. ...των",
  );
  const abbreviations = "Ό,τι είπε, κ.ά., το 20ό.";
  assertEquals(
    convert(abbreviations, "greek", "greek", MONOTONIC),
    abbreviations,
  );
});

test("monotonic accentuation keeps the accents of monotonic orthography", () => {
  // Monotonic text keeps them, and is canonical.
  for (
    const text of [
      "ο πατέρας μού είπε, ο πατέρας μου είπε",
      "γράψε μού το, δώσε μού το",
      "δείξ’ το, πάρ’ το, άσ’ το, όσ’ ήθελε",
      "ο άνθρωπός μου, φυτεύοντάς τα",
    ]
  ) assertEquals(reencode(text, "greek", MONOTONIC), text);
  // In capitals, where Greek writes accents only if asked to.
  assertEquals(
    reencode("Ο ΠΑΤΈΡΑΣ ΜΟΎ ΕΊΠΕ", "greek", {
      greek: { accentuation: "monotonic", capitalMarks: "preserve" },
    }),
    "Ο ΠΑΤΈΡΑΣ ΜΟΎ ΕΊΠΕ",
  );
  // The accent of a weak pronoun is an acute: the article, which a
  // circumflex or a grave marks, has none.
  assertNfcEquals(
    reencode("τοῦ πατρός, τῆς μητρός, τοὺς φίλους", "greek", MONOTONIC),
    "του πατρός, της μητρός, τους φίλους",
  );
  // It belongs to the word after: before punctuation, an acute is that of
  // an oxytone, such as the possessive `σάς`.
  assertNfcEquals(
    reencode("σάς. είπε μού, τούς", "greek", MONOTONIC),
    "σας. είπε μου, τους",
  );
  // So does an acute before an ancient enclitic, which follows no weak
  // pronoun of Modern Greek.
  assertNfcEquals(
    reencode("τούς τε Ἀθηναίους, σού γε, τούς μοι", "greek", MONOTONIC),
    "τους τε Αθηναίους, σου γε, τους μοι",
  );
  // A word that elision made a monosyllable keeps its accent, whatever the
  // elision mark; a word in quotation marks or that ends as a word does is
  // no elision.
  assertNfcEquals(
    reencode("δεῖξ᾽ το, ὅτ᾽ ἦλθε, ἀλλ’ ἐκεῖνος", "greek", MONOTONIC),
    "δείξ’ το, ότ’ ήλθε, αλλ’ εκείνος",
  );
  assertNfcEquals(
    reencode("‘πῦρ’ καὶ ‘γῆς’", "greek", MONOTONIC),
    "‘πυρ’ και ‘γης’",
  );
  // Two accents on the last two syllables, of a paroxytone or a
  // properispomenon before an enclitic, are one; a proparoxytone keeps both.
  assertNfcEquals(
    reencode(
      "τὸ σῶμά μου, εἶναί τινα, δῶσέ μου το, ὁ ἄνθρωπός μου",
      "greek",
      MONOTONIC,
    ),
    "το σώμα μου, είναι τινα, δώσε μου το, ο άνθρωπός μου",
  );
  // In every format, and the loss is reported.
  const romanized = convertDetailed("τὸ σῶμά μου", "greek", "transliteration", {
    ...MONOTONIC,
    preset: "iso-843-type-2",
  });
  assertEquals(romanized.output.normalize(), "to sóma mou");
  assertEquals(
    romanized.losses.some((loss) =>
      loss.code === "removed-diacritic" && loss.diacritic === "acute"
    ),
    true,
  );
  assertEquals(
    convert("δεῖξ᾽ το", "greek", "beta-code", MONOTONIC),
    "dei/c' to",
  );
});

test("monotonic accentuation shows a hiatus that a removed mark showed", () => {
  // A breathing or an iota subscript on the first of two vowels that would
  // form a diphthong showed their hiatus; monotonic Greek shows it with a
  // diaeresis, as words in capitals do. An accent on the first still does.
  const source = "ἀυτμή ἀίδηλος ἁυ ᾳυ ἄυλος οἱ";
  const expected = {
    "greek": "αϋτμή αΐδηλος αϋ αϋ άυλος οι",
    "beta-code": "au+tmh/ ai+/dhlos au+ au+ a/ulos oi",
    "transliteration": "aÿtmḗ aḯdēlos aÿ aÿ áylos oi",
  } as const;
  for (const format of ["greek", "beta-code", "transliteration"] as const) {
    const once = convert(source, "greek", format, MONOTONIC);
    assertNfcEquals(once, expected[format]);
    assertEquals(convert(once, format, format, MONOTONIC), once);
  }
});

test("monotonic rendering does not create blocked contractions", () => {
  assertEquals(
    convert("βσ̓ κσ̓", "greek", "greek", {
      ...MONOTONIC,
      greek: { ...MONOTONIC.greek, finalSigma: "contextual" },
    }),
    "βς κς",
  );
});

test("decomposed output uses combining acute regardless of its form", () => {
  const tonos = convert("ά ΐ ἄ", "greek", "greek", {
    greek: { composition: "decomposed", acute: "tonos" },
  });
  const oxia = convert("ά ΐ ἄ", "greek", "greek", {
    greek: { composition: "decomposed", acute: "oxia" },
  });

  assertEquals(tonos, "α\u0301 ι\u0308\u0301 α\u0313\u0301");
  assertEquals(oxia, tonos);
  assertEquals(tonos, tonos.normalize("NFD"));
});

test("forces canonically unstable Greek punctuation on demand", () => {
  const formatted = convert("\u03AC;\u00B7", "greek", "greek", {
    greek: { acute: "oxia", questionMark: "greek", anoTeleia: "greek" },
  });

  assertEquals(formatted, "\u1F71\u037E\u0387");
  assertEquals(formatted === formatted.normalize("NFC"), false);
});

test("the Unicode preferences keep the canonical scalars on demand", () => {
  assertEquals(
    convert("\u03AC;\u00B7", "greek", "greek", {
      greek: {
        acute: "tonos",
        questionMark: "semicolon",
        anoTeleia: "middle-dot",
      },
    }),
    "\u03AC;\u00B7",
  );
});

test("Greek orthography is immutable", () => {
  const source = parse("ἄρα", "greek");
  const transformed = applyGreekOrthography(source, MONOTONIC);

  assertEquals(source[0].kind === "grapheme" && [...source[0].diacritics], [
    "smooth",
    "acute",
  ]);
  assertEquals(
    transformed[0].kind === "grapheme" && [...transformed[0].diacritics],
    ["acute"],
  );
  assertEquals(transformed === source, false);
  assertEquals(applyGreekOrthography(source) === source, false);
});
