import { test } from "node:test";
import { assertEquals, assertNfcEquals, assertThrows } from "./assertions.ts";
import {
  type Diacritic,
  encode,
  grapheme,
  parse,
  validateDocument,
} from "../src/document.ts";
import { applyGreekOrthography } from "./greek_orthography_view.ts";

test("parsed and constructed graphemes share read-only diacritic sets", () => {
  const first = parse("ἄ", "greek");
  const second = parse("ἄ", "greek");
  assertEquals(first === second, false);
  if (first[0].kind !== "grapheme" || second[0].kind !== "grapheme") {
    throw new Error("Expected parsed graphemes");
  }
  // One set per combination of marks, whatever the source.
  assertEquals(first[0].diacritics === second[0].diacritics, true);
  assertEquals(first[0].diacritics, new Set(["smooth", "acute"]));

  const shared = first[0].diacritics as Set<Diacritic>;
  assertThrows(() => shared.delete("acute"), TypeError);
  assertThrows(() => shared.add("rough"), TypeError);
  assertThrows(() => shared.clear(), TypeError);
  assertEquals(second[0].diacritics.has("acute"), true);

  // Replacing a token's set leaves the other graphemes unchanged.
  first[0].diacritics = new Set(["smooth"]);
  assertEquals(second[0].diacritics.has("acute"), true);

  // Shared sets iterate in canonical order, whatever the source order.
  const ordered = grapheme("alpha", false, [
    "iota-subscript",
    "acute",
    "smooth",
  ]);
  assertEquals([...ordered.diacritics], ["smooth", "acute", "iota-subscript"]);

  const marks = new Set(["acute"] as const);
  const token = grapheme("alpha", false, marks);
  marks.clear();
  assertEquals(token.diacritics.has("acute"), true);
  assertEquals(token.diacritics === marks, false);
});

test("encoding and validation leave an edited document unchanged", () => {
  const original = parse("ἄνθρωπος", "greek");
  const edited = original.map((token) =>
    token.kind === "grapheme"
      ? { ...token, diacritics: new Set(token.diacritics) }
      : { ...token }
  );
  if (edited[0].kind !== "grapheme") {
    throw new Error("Expected initial vowel");
  }
  edited[0].diacritics = new Set(
    [...edited[0].diacritics].filter((mark) => mark !== "acute"),
  );

  const before = edited.map((token) =>
    token.kind === "grapheme"
      ? { ...token, diacritics: new Set(token.diacritics) }
      : { ...token }
  );
  assertEquals(validateDocument(edited), []);
  assertNfcEquals(encode(edited, "greek"), "ἀνθρωπος");
  assertEquals(edited, before);
  assertNfcEquals(encode(original, "greek"), "ἄνθρωπος");
});

test("document parsing and encoding share transliteration options", () => {
  const options = { preset: "bnf-ancient" } as const;
  const document = parse("Chará", "transliteration", options);
  assertNfcEquals(encode(document, "greek", options), "Χαρά");
});

test("the public Greek orthography helper resolves preset options", () => {
  const original = parse("αʹ", "greek");
  const transformed = applyGreekOrthography(original, {
    preset: "ala-lc-modern-monotonic",
  });
  assertEquals(transformed, [{ kind: "literal", value: "1" }]);
  assertNfcEquals(encode(original, "greek"), "αʹ");
});

test("a Greek orthographic view does not replace the reusable source", () => {
  const source = parse("ἄρα", "greek");
  const monotonic = applyGreekOrthography(source, {
    greek: { accentuation: "monotonic" },
  });

  assertNfcEquals(encode(monotonic, "greek"), "άρα");
  assertNfcEquals(encode(monotonic, "beta-code"), "a/ra");
  assertNfcEquals(encode(source, "beta-code"), "a)/ra");
});

test("Greek orthographic views own all tokens", () => {
  const source = parse("ἄβ!", "greek");
  const views = [
    applyGreekOrthography(source),
    applyGreekOrthography(source, {
      greek: { accentuation: "monotonic" },
    }),
  ];

  for (const view of views) {
    assertEquals(view === source, false);
    for (let index = 0; index < source.length; index++) {
      assertEquals(view[index] === source[index], false);
    }

    const second = view[1];
    const punctuation = view[2];
    if (second.kind !== "grapheme" || punctuation.kind !== "literal") {
      throw new Error("Expected a grapheme and literal");
    }
    second.letter = "gamma";
    second.diacritics = new Set([...second.diacritics, "rough"]);
    punctuation.value = "?";
    assertNfcEquals(encode(source, "greek"), "ἄβ!");
  }
});

test("preset Greek views remain valid across source formats", () => {
  const presets = [
    "ala-lc-ancient",
    "ala-lc-modern-monotonic",
    "bnf-ancient",
    "iso-843-type-1",
    "iso-843-type-2",
    "perseus",
    "sbl-general",
    "tlg-core",
  ] as const;
  const sources = [
    ["greek", "Ἄνθρωπος ῥόδος ϲ ϛʹ · αʹ"],
    ["beta-code", "*)/ANQRWPOS R(O/DOS S #2 A#"],
    ["transliteration", "Anthrōpos rhodos"],
  ] as const;

  for (const preset of presets) {
    for (const [format, input] of sources) {
      const options = { preset };
      const source = parse(input, format, options);
      const view = applyGreekOrthography(source, options);

      assertEquals(validateDocument(source), []);
      assertEquals(validateDocument(view), []);
      assertEquals(
        encode(view, "greek", options),
        encode(source, "greek", options),
      );
    }
  }
});

test("signs for several letters and the overline make valid documents", () => {
  for (
    const [text, format] of [
      ["ϗ ȣ̓κ θ̅ς̅", "greek"],
      ["#1532 #1521)tos <qs>", "beta-code"],
      ["kai th̅s̅", "transliteration"],
    ] as const
  ) {
    const document = parse(text, format, { greek: { stigma: "ligature" } });
    assertEquals(validateDocument(document), [], text);
  }
  // A sign is written only where its letters follow it unchanged.
  const kai = parse("ϗ", "greek");
  assertNfcEquals(encode(kai, "greek"), "ϗ");
  assertNfcEquals(encode(kai.slice(0, 2), "greek"), "κα");
  const variants = parse("ἐϛὶ", "greek", { greek: { stigma: "ligature" } })
    .flatMap((token) =>
      token.kind === "grapheme" && token.glyphVariant !== undefined
        ? [token.glyphVariant]
        : []
    );
  assertEquals(variants, ["stigma-ligature"]);
  assertNfcEquals(
    encode(parse("θ̅ς̅", "greek"), "beta-code"),
    "<qs>",
  );
});
