import { test } from "node:test";
import { assertEquals } from "./assertions.ts";
import {
  type Diacritic,
  type Document,
  encode,
  type GlyphVariant,
  grapheme,
  type Letter,
  literal,
  parse,
  validateDocument,
  type ValidationCode,
} from "../src/document.ts";
import { applyGreekOrthography } from "./greek_orthography_view.ts";
import { EQUIVALENCES, FORMATS, valueFor } from "./fixtures.ts";

interface InvalidCase {
  letter: Letter;
  diacritics: readonly Diacritic[];
  codes: readonly ValidationCode[];
}

const INVALID_CASES = [
  {
    letter: "alpha",
    diacritics: ["acute", "grave"],
    codes: ["conflicting-accents"],
  },
  {
    letter: "alpha",
    diacritics: ["smooth", "rough"],
    codes: ["conflicting-breathings"],
  },
  {
    letter: "alpha",
    diacritics: ["coronis"],
    codes: ["invalid-coronis"],
  },
  {
    letter: "alpha",
    diacritics: ["coronis", "rough"],
    codes: ["conflicting-coronis-breathing", "invalid-coronis"],
  },
  {
    letter: "alpha",
    diacritics: ["macron", "breve"],
    codes: ["conflicting-quantities"],
  },
  {
    letter: "beta",
    diacritics: ["acute"],
    codes: ["invalid-accent"],
  },
  {
    letter: "beta",
    diacritics: ["rough"],
    codes: ["invalid-breathing"],
  },
  {
    letter: "epsilon",
    diacritics: ["circumflex"],
    codes: ["invalid-circumflex"],
  },
  {
    letter: "alpha",
    diacritics: ["diaeresis"],
    codes: ["invalid-diaeresis"],
  },
  {
    letter: "iota",
    diacritics: ["smooth", "diaeresis"],
    codes: ["conflicting-diaeresis-breathing"],
  },
  {
    letter: "iota",
    diacritics: ["iota-subscript"],
    codes: ["invalid-iota-subscript"],
  },
  {
    letter: "eta",
    diacritics: ["breve"],
    codes: ["invalid-quantity"],
  },
] as const satisfies readonly InvalidCase[];

test("canonical fixtures produce no validation diagnostics", () => {
  for (const equivalence of EQUIVALENCES) {
    for (const format of FORMATS) {
      assertEquals(
        validateDocument(parse(valueFor(equivalence, format), format)),
        [],
      );
    }
  }

  assertEquals(validateDocument(parse("κἀγώ", "greek")), []);
  assertEquals(validateDocument(parse("η̄ ω̄", "greek")), []);
  assertEquals(validateDocument(parse("ka)gw/", "beta-code")), []);
});

test("invalid graphemes produce structured diagnostics", async (t) => {
  for (const invalid of INVALID_CASES) {
    await t.test(`${invalid.letter}: ${invalid.codes.join(", ")}`, () => {
      // A literal that is no letter: one that writes a letter is a letter
      // of the word, after which a vowel is not initial.
      const diagnostics = validateDocument([
        literal("("),
        grapheme(invalid.letter, false, invalid.diacritics),
      ]);

      assertEquals(diagnostics.map(({ code }) => code), [...invalid.codes]);
      assertEquals(
        diagnostics.map(({ index }) => index),
        invalid.codes.map(() => 1),
      );
      assertEquals(
        diagnostics.every(({ message }) => message.length > 0),
        true,
      );
    });
  }
});

test("validation is pure", () => {
  const document = [grapheme("alpha", false, ["acute", "grave"])];
  const before = new Set(document[0].diacritics);

  validateDocument(document);

  assertEquals(document[0].diacritics, before);
});

test("validation catches invalid manually modified document values", () => {
  const letter = grapheme("alpha");
  letter.letter = "unknown" as Letter;
  // An unknown value cannot be shared; grapheme() keeps it for validation.
  const mark = grapheme("alpha", false, ["unknown" as Diacritic]);
  const variant = grapheme("beta", false, [], "lunate-sigma");
  const unknownVariant = grapheme(
    "sigma",
    false,
    [],
    "unknown" as GlyphVariant,
  );
  const diagnostics = validateDocument([letter, mark, variant, unknownVariant]);

  assertEquals(
    diagnostics.map(({ code, index }) => [code, index]),
    [
      ["invalid-letter", 0],
      ["invalid-diacritic", 1],
      ["invalid-glyph-variant", 2],
      ["invalid-glyph-variant", 3],
    ],
  );
});

test("validation takes a letter or a variant by its name only", () => {
  // Looked up as keys, any other value would be read as the name that it
  // gives as a string.
  const named = { toString: () => "alpha" };
  const document = [
    { ...grapheme("alpha"), letter: ["alpha"] },
    { ...grapheme("alpha"), letter: named },
    { ...grapheme("alpha"), letter: Object.create(null) },
    { ...grapheme("alpha"), letter: 1 },
    { ...grapheme("sigma"), glyphVariant: ["lunate-sigma"] },
    { ...grapheme("sigma"), glyphVariant: { toString: () => "lunate-sigma" } },
    grapheme("alpha"),
    grapheme("sigma", false, [], "lunate-sigma"),
  ] as unknown as Document;
  assertEquals(
    validateDocument(document).map(({ code, index }) => [code, index]),
    [
      ["invalid-letter", 0],
      ["invalid-letter", 1],
      ["invalid-letter", 2],
      ["invalid-letter", 3],
      ["invalid-glyph-variant", 4],
      ["invalid-glyph-variant", 5],
    ],
  );
});

test("sigma source variants survive case transformations", () => {
  const source = parse("σ ς ϲ", "greek");
  for (const letterCase of ["uppercase", "title"] as const) {
    const transformed = applyGreekOrthography(source, {
      text: { letterCase },
    });
    assertEquals(validateDocument(transformed), []);
  }
  const finalSigma = applyGreekOrthography(parse("ς", "greek"), {
    greek: { finalSigma: "preserve" },
    text: { letterCase: "uppercase" },
  });
  assertEquals(validateDocument(finalSigma), []);
  assertEquals(encode(finalSigma, "greek"), "Σ");
});

test("validation diagnoses malformed tokens before contextual checks", () => {
  const malformed = [
    null,
    { kind: "other" },
    { kind: "literal", value: 42 },
    { kind: "grapheme", letter: "alpha", uppercase: "false", diacritics: [] },
    grapheme("alpha", false, ["coronis"]),
  ] as unknown as Document;

  assertEquals(
    validateDocument(malformed).map(({ code, index }) => [code, index]),
    [
      ["invalid-token", 0],
      ["invalid-token", 1],
      ["invalid-literal", 2],
      ["invalid-uppercase", 3],
      ["invalid-diacritic-set", 3],
    ],
  );
});

test("validation diagnoses holes in a constructed document", () => {
  // oxlint-disable-next-line no-sparse-arrays -- the hole is under test.
  const sparse = [grapheme("alpha"), , grapheme("alpha")];
  const document = sparse as unknown as Document;
  assertEquals(
    validateDocument(document).map(({ code, index }) => [code, index]),
    [["invalid-token", 1]],
  );
});
