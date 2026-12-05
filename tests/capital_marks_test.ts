import { test } from "node:test";
import { assertEquals, assertNfcEquals } from "./assertions.ts";
import { convert, convertDetailed, reencode } from "../src/mod.ts";
import { encode, parse } from "../src/document.ts";
import { applyGreekOrthography } from "../src/greek_orthography_view.ts";

const OMIT = { greek: { capitalMarks: "omit" } } as const;
const UPPERCASE = {
  text: { letterCase: "uppercase" },
  greek: { capitalMarks: "omit" },
} as const;

test("words in capitals take no accent by default, but on request", () => {
  const uppercase = { text: { letterCase: "uppercase" } } as const;
  assertNfcEquals(
    reencode("Μάιος, Ἀθῆναι", "greek", uppercase),
    "ΜΑΪΟΣ, ΑΘΗΝΑΙ",
  );
  assertNfcEquals(
    reencode("Μάιος, Ἀθῆναι", "greek", {
      ...uppercase,
      greek: { capitalMarks: "preserve" },
    }),
    "ΜΆΙΟΣ, ἈΘΗ͂ΝΑΙ",
  );
  assertNfcEquals(convert("*MA/IOS", "beta-code", "greek"), "Μάιος");
  assertNfcEquals(convert("*M*A/*I*O*S", "beta-code", "greek"), "ΜΑΪΟΣ");
  // Beta Code and transliteration write them both ways, as the fixture of
  // `ΠΟΙῌ͂` did before the default changed.
  assertNfcEquals(
    convert("*p*o*i*=h|", "beta-code", "transliteration"),
    "POIȨ̄̃",
  );
  assertEquals(convert("POIȨ̄̃", "transliteration", "beta-code"), "*p*o*i*=h|");
  assertNfcEquals(
    convert("*p*o*i*=h|", "beta-code", "greek", {
      greek: { capitalMarks: "preserve" },
    }),
    "ΠΟΙῌ͂",
  );
});

test("words in capitals take no accent or breathing", () => {
  for (
    const [text, capitals, icu] of [
      // The usage of Greek, as `toLocaleUpperCase("el")` writes it.
      [
        "Μάιος, νεράιδα, Αθήνα ή Πάτρα;",
        "ΜΑΪΟΣ, ΝΕΡΑΪΔΑ, ΑΘΗΝΑ Ή ΠΑΤΡΑ;",
        true,
      ],
      ["Ἀθῆναι, Ἅιδης, ὁ λόγος, κἀγώ", "ΑΘΗΝΑΙ, ΑΪΔΗΣ, Ο ΛΟΓΟΣ, ΚΑΓΩ", true],
      // The disjunctive ή keeps its accent, which the article has not.
      ["ἢ ἐδῶ ἢ ἐκεῖ, ἡ γῆ", "Ή ΕΔΩ Ή ΕΚΕΙ, Η ΓΗ", true],
      // A diaeresis stays, and none is written where a diphthong was not
      // parted, nor after a vowel that ends one (`εύι`, where ICU writes
      // `ΕΥΪ`).
      ["προϋπόθεση, ἄυλος, εύι, ᾱ̓́", "ΠΡΟΫΠΟΘΕΣΗ, ΑΫΛΟΣ, ΕΥΙ, Α", false],
    ] as const
  ) {
    const output = reencode(text, "greek", UPPERCASE);
    assertNfcEquals(output, capitals);
    assertEquals(reencode(output, "greek", UPPERCASE), output);
    if (icu) {
      assertEquals(
        reencode(text.toLocaleUpperCase("el"), "greek", OMIT),
        output.normalize(),
      );
    }
  }
});

test("only words in capitals lose their marks", () => {
  // A capital that begins a word in small letters keeps its marks; a word
  // of one letter takes the case of the words around it.
  assertNfcEquals(
    reencode("ΜΆΙΟΣ καὶ Ἕλληνες, Ὁ λόγος, Ο ΛΌΓΟΣ, ΤΟ Ά ΤΟ", "greek", OMIT),
    "ΜΑΪΟΣ καὶ Ἕλληνες, Ὁ λόγος, Ο ΛΟΓΟΣ, ΤΟ Α ΤΟ",
  );
  // Letters of another script are of the word, as they read back.
  assertNfcEquals(
    reencode("ΜΆΙΟΣabc ΜΆΙΟΣABC", "greek", OMIT),
    "ΜΆΙΟΣabc ΜΑΪΟΣABC",
  );
  // Beta Code and transliteration write the marks on capitals.
  assertEquals(convert("ΜΆΙΟΣ", "greek", "beta-code", OMIT), "*m*/a*i*o*s");
  assertNfcEquals(
    convert("ΑΘΉΝΑ", "greek", "transliteration", {
      ...OMIT,
      preset: "iso-843-type-2",
    }),
    "ATHÍNA",
  );
});

test("words of one letter between words of one letter", () => {
  // A word of one letter tells nothing of the case of the text: the search
  // goes on past it, as ancient Greek has many (`ἣ δ’`, `ἦ δ’ ὅς`).
  assertNfcEquals(
    reencode("Ἣ Δ’ ΑΕΚΟΥΣ’, Ὅ, Ἦ Δ’ ὍΣ", "greek", OMIT),
    "Η Δ’ ΑΕΚΟΥΣ’, Ο, Η Δ’ ΟΣ",
  );
  // In text set in capitals, every word is in capitals, alone too.
  assertNfcEquals(reencode("ἣ δʼ", "greek", UPPERCASE), "Η Δ’");
  assertNfcEquals(reencode("ἢ", "greek", UPPERCASE), "Ή");
  // A numeral, which may be written as a number, is no word of either
  // case, and its keraia ends the word before it, as does the end of its
  // letters after a left keraia (`͵αβ`).
  const decimal = { ...OMIT, text: { numerals: "decimal" } } as const;
  assertNfcEquals(
    reencode("͵αβ Ἠ ΛΟΓΟΣ", "greek", decimal),
    "1002 Η ΛΟΓΟΣ",
  );
  // The search stops at a numeral or a number, and finds no word past it.
  assertNfcEquals(reencode("ΘΕΟΣ ιβʹ Ὁ", "greek", OMIT), "ΘΕΟΣ ιβʹ Ὁ");
  assertNfcEquals(reencode("ΘΕΟΣ 12 Ὁ", "greek", OMIT), "ΘΕΟΣ 12 Ὁ");
  // Under decimal numerals, a mark or joiner within letters ends a numeral,
  // as the reader of numerals reads it, and the letters on its other side
  // are a word of their own: in `ΑΑ̇βʹ`, only `βʹ` is a numeral, and `ΑΑ`
  // a word in capitals; in `͵α̇ΟΜΆΙΟΣ`, `͵α` is one, and `ΟΜΆΙΟΣ` a word.
  for (
    const text of [
      "ΑΠΟ Ἠ ιβʹ",
      "αʹἈΫΠΝΊΑ",
      "ὤʹΘὉ",
      "ΑΑ Ἰ\u0307βʹ",
      "Ἠ ΑΑ\u0307βʹ",
      "Ἀ\u0307Β\u0307Γʹ",
      "Α’ Ἢ’ ΟΗ\u0323Εʹ",
      "͵αβ Ἠ ΛΟΓΟΣ",
      "͵α\u0307Ο Ἠ ΛΟΓΟΣ",
      "ΟΗΕ, ͵α\u0307ΟΜΆΙΟΣ",
      "͵Α\u200DΟΜΆΙΟΣ",
    ]
  ) {
    const output = reencode(text, "greek", decimal);
    assertEquals(reencode(output, "greek", decimal), output);
  }
  assertNfcEquals(reencode("Ἠ ΑΑ\u0307βʹ", "greek", decimal), "Η ΑΑ\u03072");
  assertNfcEquals(
    reencode("͵α\u0307ΟΜΆΙΟΣ", "greek", decimal),
    "1000\u0307ΟΜΑΪΟΣ",
  );
  // Letters that no numeral ends stay in the word, whatever the options,
  // and every numeral does where none becomes a number.
  assertNfcEquals(
    reencode("ᾯ\u0307ΙΒ\u0307ʹ", "greek", {
      greek: { iotaSubscript: "capital-adscript" },
    }),
    "ΩΙ\u0307ΙΒ\u0307ʹ",
  );
  for (const joiner of ["\u200D", ""]) {
    assertNfcEquals(
      reencode(`ΚἈΓ\u20DDΏΣ${joiner}Τʹ`, "greek"),
      `ΚΑΓ\u20DDΩΣ${joiner}Τʹ`,
    );
  }
});

test("the iota subscript of capitals follows iotaSubscript", () => {
  assertNfcEquals(reencode("ᾠδῇ", "greek", UPPERCASE), "ῼΔῌ");
  assertEquals(
    reencode("ᾠδῇ", "greek", {
      ...UPPERCASE,
      greek: { capitalMarks: "omit", iotaSubscript: "capital-adscript" },
    }),
    "ΩΙΔΗΙ",
  );
});

test("the marks of capitals removed and written are reported", () => {
  const result = convertDetailed("Μάιος", "greek", "greek", UPPERCASE);
  assertEquals(result.output, "ΜΑΪΟΣ");
  assertEquals(
    result.losses.map(({ code, diacritic }) => [code, diacritic]),
    [
      ["changed-case", undefined],
      ["removed-diacritic", "acute"],
      ["changed-case", undefined],
      ["added-diacritic", "diaeresis"],
      ["changed-case", undefined],
      ["changed-case", undefined],
    ],
  );
  // A numeral in capitals is read once their marks are removed.
  assertEquals(
    reencode("Ἰβʹ ἀγαθοί", "greek", {
      ...UPPERCASE,
      text: { letterCase: "uppercase", numerals: "decimal" },
    }),
    "12 ΑΓΑΘΟΙ",
  );
  // The view of the Greek orthography writes them so.
  assertNfcEquals(
    encode(applyGreekOrthography(parse("ΜΆΙΟΣ", "greek"), OMIT), "greek"),
    "ΜΑΪΟΣ",
  );
});
