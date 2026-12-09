import { test } from "node:test";
import { assertEquals, assertNfcEquals } from "./assertions.ts";
import {
  type ConversionOptions,
  convert,
  convertDetailed,
  type Format,
  type GlyphVariant,
  reencode,
} from "../src/mod.ts";
import { encode, grapheme, parse, validateDocument } from "../src/document.ts";
import { applyGreekOrthography } from "./greek_orthography_view.ts";
import { parseResolved } from "../src/conversion.ts";
import { resolveConversionOptions } from "../src/presets.ts";
import { converterFor } from "./characters.ts";

/** The losses of a conversion, as `code:glyphVariant@index`. */
function glyphLosses(
  input: string,
  from: Format,
  to: Format,
  options?: ConversionOptions,
): string[] {
  return convertDetailed(input, from, to, options).losses.map((loss) =>
    `${loss.code}${
      loss.glyphVariant === undefined ? "" : `:${loss.glyphVariant}`
    }@${loss.index}`
  );
}

const SYMBOLS = "ϐίος ϑεός ϕῶς ϖ ϰ ϱ ϵ ϒ ϓ ϔ ϴ";

test("Greek output keeps every letter form by default, without loss", () => {
  const forms = `${SYMBOLS} ϲῶμα ϹΩΜΑ λόγοσ ςόσ`;
  assertNfcEquals(convert(forms, "greek", "greek"), forms);
  assertEquals(glyphLosses(forms, "greek", "greek"), []);
  assertEquals(
    parse("ϐϑϕϖϰϱϵϒϴ", "greek").map((token) =>
      token.kind === "grapheme" ? token.glyphVariant : undefined
    ),
    [
      "beta-symbol",
      "theta-symbol",
      "phi-symbol",
      "pi-symbol",
      "kappa-symbol",
      "rho-symbol",
      "lunate-epsilon",
      "upsilon-hook",
      "capital-theta-symbol",
    ],
  );
});

test("each letter-form option folds its own forms, without loss", () => {
  const forms = "ϐίος ϑεός ϲῶμα λόγοσ";
  for (
    const [greek, expected] of [
      [{ medialBeta: "standard" }, "βίος ϑεός ϲῶμα λόγοσ"],
      [{ symbolForms: "standard" }, "ϐίος θεός ϲῶμα λόγοσ"],
      [{ sigma: "standard" }, "ϐίος ϑεός σῶμα λόγοσ"],
      [{ finalSigma: "contextual" }, "ϐίος ϑεός ϲῶμα λόγος"],
      [{ finalSigma: "medial" }, "ϐίοσ ϑεόσ ϲῶμα λόγοσ"],
    ] as const
  ) {
    assertNfcEquals(convert(forms, "greek", "greek", { greek }), expected);
    assertEquals(glyphLosses(forms, "greek", "greek", { greek }), []);
  }
});

test("the rc.8 options give the rc.8 output", () => {
  assertNfcEquals(
    reencode("ϐίος ϑεός ϲῶμα λόγοσ ϴ", "greek", {
      greek: {
        sigma: "standard",
        finalSigma: "contextual",
        medialBeta: "standard",
        symbolForms: "standard",
      },
    }),
    "βίος θεός σῶμα λόγος Θ",
  );
});

test("medialBeta: symbol writes ϐ by position, whatever the source", () => {
  const symbol = { greek: { medialBeta: "symbol" } } as const;
  assertNfcEquals(
    convert("βίος ἅβα ϐίος ἅϐα", "greek", "greek", symbol),
    "βίος ἅϐα βίος ἅϐα",
  );
  assertEquals(glyphLosses("βίος ἅβα ϐίος", "greek", "greek", symbol), []);
  // A text set this way gives no loss in transliteration: the options write
  // the ϐ again from the text read back.
  assertNfcEquals(
    convert("βίος ἅϐα", "greek", "transliteration", symbol),
    "bíos hába",
  );
  assertEquals(
    glyphLosses("βίος ἅϐα", "greek", "transliteration", symbol),
    [],
  );
  assertNfcEquals(
    convert("hába", "transliteration", "greek", symbol),
    "ἅϐα",
  );
  // A capital and a numeral keep β.
  assertNfcEquals(convert("ΑΒΑ βʹ", "greek", "greek", symbol), "ΑΒΑ βʹ");
});

test("a form the target cannot write is lost, and named", () => {
  assertNfcEquals(
    convert(SYMBOLS, "greek", "transliteration"),
    "bíos theós phō̃s p k rh e Y Ý Ÿ Th",
  );
  assertEquals(
    glyphLosses("ϐίος ϑεός ϲῶμα λόγοσ ϴ", "greek", "transliteration"),
    [
      "removed-glyph-variant:beta-symbol@0",
      "removed-glyph-variant:theta-symbol@5",
      "removed-glyph-variant:lunate-sigma@10",
      "removed-glyph-variant:medial-sigma@19",
      "removed-glyph-variant:capital-theta-symbol@21",
    ],
  );
  // Beta Code writes the lunate sigma.
  assertEquals(convert("ϐίος ϲῶμα", "greek", "beta-code"), "bi/os s3w=ma");
  assertEquals(glyphLosses("ϐίος ϲῶμα", "greek", "beta-code"), [
    "removed-glyph-variant:beta-symbol@0",
  ]);
  // So does transliteration, under lunateSigma: "c".
  assertEquals(
    glyphLosses("ϲῶμα", "greek", "transliteration", {
      transliteration: { lunateSigma: "c" },
    }),
    [],
  );
  // A loss names its message as before.
  assertEquals(
    convertDetailed("ϐ", "greek", "transliteration").losses,
    [{
      code: "removed-glyph-variant",
      index: 0,
      offset: 0,
      length: 1,
      glyphVariant: "beta-symbol",
      message:
        "The target representation does not retain the source glyph variant.",
    }],
  );
});

test("a fold the options ask for is not a loss in any target", () => {
  const fold = {
    greek: {
      sigma: "standard",
      medialBeta: "standard",
      symbolForms: "standard",
    },
  } as const;
  for (const target of ["beta-code", "transliteration"] as const) {
    assertEquals(glyphLosses("ϐίος ϑεός ϲῶμα", "greek", target, fold), []);
  }
});

test("a lossless conversion converts back to the same canonical text", () => {
  for (
    const options of [
      {},
      { greek: { medialBeta: "symbol" } },
      { greek: { symbolForms: "standard", medialBeta: "standard" } },
      { transliteration: { lunateSigma: "c" } },
    ] as ConversionOptions[]
  ) {
    for (const target of ["beta-code", "transliteration"] as const) {
      for (const input of ["ἅϐα", "ϑεός", "ϲῶμαϲ", "λόγοσ", "βίος", "Ϲ"]) {
        const result = convertDetailed(input, "greek", target, options);
        if (result.lossy) continue;
        assertNfcEquals(
          convert(result.output, target, "greek", options),
          reencode(input, "greek", options),
          `${input} → ${target}`,
        );
      }
    }
  }
});

test("a form that exists in one case is lost when the case changes", () => {
  const upper = { text: { letterCase: "uppercase" } } as const;
  const lower = { text: { letterCase: "lowercase" } } as const;
  assertNfcEquals(convert("ϑ ϐ ϲ", "greek", "greek", upper), "Θ Β Ϲ");
  assertEquals(glyphLosses("ϑ ϐ ϲ", "greek", "greek", upper), [
    "changed-case@0",
    "removed-glyph-variant:theta-symbol@0",
    "changed-case@2",
    "removed-glyph-variant:beta-symbol@2",
    "changed-case@4",
  ]);
  assertNfcEquals(convert("ϴ ϒ Ϲ", "greek", "greek", lower), "θ υ ϲ");
  assertEquals(glyphLosses("ϴ ϒ", "greek", "greek", lower), [
    "changed-case@0",
    "removed-glyph-variant:capital-theta-symbol@0",
    "changed-case@2",
    "removed-glyph-variant:upsilon-hook@2",
  ]);
  // A form the options write by position is compared in the source's case:
  // the capital beta had none.
  assertEquals(
    glyphLosses("ΑΒΑ", "greek", "greek", {
      greek: { medialBeta: "symbol" },
      ...lower,
    }),
    ["changed-case@0", "changed-case@1", "changed-case@2"],
  );
  // The document drops the variant with the case it belonged to.
  const [theta] = applyGreekOrthography(parse("ϑ", "greek"), upper);
  assertEquals(
    theta.kind === "grapheme" ? [theta.uppercase, theta.glyphVariant] : [],
    [true, undefined],
  );
});

test("a numeral keeps a lunate sigma the source notes", () => {
  assertNfcEquals(convert("ϲʹ ͵ϲ σʹ", "greek", "greek"), "ϲʹ ͵ϲ σʹ");
  assertEquals(convert("ϲʹ σʹ", "greek", "beta-code"), "s3# s#");
  assertNfcEquals(convert("s3# s#", "beta-code", "greek"), "ϲʹ σʹ");
  assertEquals(glyphLosses("ϲʹ", "greek", "beta-code"), []);
  // The style of "lunate" leaves numerals standard, and "standard" folds.
  for (const sigma of ["lunate", "standard"] as const) {
    assertNfcEquals(
      convert("ϲʹ σʹ", "greek", "greek", { greek: { sigma } }),
      "σʹ σʹ",
    );
    assertEquals(glyphLosses("ϲʹ", "greek", "greek", { greek: { sigma } }), []);
  }
});

test("Beta Code s3 and the BnF c give a lunate sigma", () => {
  assertNfcEquals(convert("s3w=ma", "beta-code", "greek"), "ϲῶμα");
  assertNfcEquals(
    convert("cōma", "transliteration", "greek", { preset: "bnf-ancient" }),
    "ϲωμα",
  );
  assertEquals(convert("s3w=ma", "beta-code", "beta-code"), "s3w=ma");
});

test("Beta Code reads s1 and s2, and writes them where the shape contradicts the place", () => {
  assertNfcEquals(
    convert("lo/gos1 s2o/s lo/gos s1a S1 *s1", "beta-code", "greek"),
    "λόγοσ ςός λόγος σα σ Σ1",
  );
  assertEquals(
    convert("λόγοσ ςόσ λόγος σα σʹ", "greek", "beta-code"),
    "lo/gos1 s2o/s1 lo/gos sa s#",
  );
  assertEquals(glyphLosses("λόγοσ ςόσ", "greek", "beta-code"), []);
  // Where the position gives the noted shape, the code is not needed.
  assertEquals(convert("s1a lo/gos2", "beta-code", "beta-code"), "sa lo/gos");
  assertEquals(
    convert("λόγοσ", "greek", "beta-code", {
      betaCode: { case: "uppercase" },
    }),
    "LO/GOS1",
  );
  // An elision apostrophe does not end the word.
  assertEquals(
    convert("ἔχουσ’ ἐγώ ἔχους’ ἐγώ", "greek", "beta-code"),
    "e)/xous' e)gw/ e)/xous2' e)gw/",
  );
  // Under finalSigma: "contextual", the position decides every shape.
  const contextual = { greek: { finalSigma: "contextual" } } as const;
  assertEquals(
    convert("λόγοσ ςόσ", "greek", "beta-code", contextual),
    "lo/gos so/s",
  );
  assertEquals(glyphLosses("λόγοσ ςόσ", "greek", "beta-code", contextual), []);
  // Transliteration cannot write the shapes.
  assertEquals(glyphLosses("lo/gos1 s2o/s", "beta-code", "transliteration"), [
    "removed-glyph-variant:medial-sigma@4",
    "removed-glyph-variant:final-sigma@6",
  ]);
  // A capital has no shape, even when a case policy keeps the provenance.
  assertEquals(
    convert("λόγοσ", "greek", "beta-code", {
      text: { letterCase: "uppercase" },
    }),
    "*l*/o*g*o*s",
  );
  // Marks follow a sigma code as they follow a letter.
  assertNfcEquals(convert("s2/a s3+", "beta-code", "greek"), "ς́α ϲ̈");
  assertEquals(convert("s2/a", "beta-code", "beta-code"), "s2/a");
  // A kept sigma takes its code from its place in the whole source: here, a
  // quotation opened two words before.
  const keepSigma = converterFor({ exclude: ["sigma"] });
  for (
    const [text, expected] of [
      ["‘a)ei\\ lo/gos1' ", "‘aeì lógos1’ "],
      ["‘lo/gos1' ", "‘lógos1’ "],
    ]
  ) {
    assertNfcEquals(
      keepSigma.convert(text, "beta-code", "transliteration"),
      expected,
    );
  }
  // The shared tokens of the converting reader are the tokens parse() builds.
  const text = "s1a s2a s3a *s3 S1";
  assertEquals(
    parseResolved(text, "beta-code", resolveConversionOptions({}), true),
    parse(text, "beta-code"),
  );
});

test("a sigma before a digit from 1 to 3 keeps the digit in Beta Code", () => {
  for (
    const [finalSigma, beta] of [
      ["preserve", "lo/gos22 lo/gos11 s23 s11a"],
      ["contextual", "lo/gos22 lo/gos21 s23 s21a"],
      ["medial", "lo/gos12 lo/gos11 s13 s11a"],
    ] as const
  ) {
    const options = { greek: { finalSigma } };
    const output = convert(
      "λόγος2 λόγοσ1 ς3 σ1α",
      "greek",
      "beta-code",
      options,
    );
    assertEquals(output, beta, finalSigma);
    assertEquals(convert(output, "beta-code", "beta-code", options), beta);
    assertNfcEquals(
      convert(output, "beta-code", "greek", options),
      convert("λόγος2 λόγοσ1 ς3 σ1α", "greek", "greek", options),
    );
    assertEquals(
      convertDetailed("λόγος2 λόγοσ1 ς3", "greek", "beta-code", options).lossy,
      false,
    );
  }
  assertEquals(convert("logos1", "transliteration", "beta-code"), "logos21");
  // The TLG defines no code for a capital: before 3, `*s3` is a lunate sigma.
  assertEquals(convert("Σ1 Σ3", "greek", "beta-code"), "*s1 *s3");
  assertEquals(glyphLosses("Σ3", "greek", "beta-code"), [
    "added-glyph-variant:lunate-sigma@0",
    "unrepresented-literal@1",
  ]);
});

test("a lunate sigma the source does not have is reported when it reads back otherwise", () => {
  const options = {
    transliteration: { lunateSigma: "c" },
    greek: { sigma: "lunate" },
  } as const;
  assertNfcEquals(convert("sōma", "transliteration", "greek", options), "ϲωμα");
  assertEquals(
    convertDetailed("sōma", "transliteration", "greek", options).losses
      .map(({ code, glyphVariant }) => [code, glyphVariant]),
    [["added-glyph-variant", "lunate-sigma"]],
  );
  // Without lunateSigma: "c", the lunate sigma reads back as s.
  assertEquals(
    glyphLosses("sōma", "transliteration", "greek", {
      greek: { sigma: "lunate" },
    }),
    [],
  );
});

test("a restyle compares the forms with the source options", () => {
  // Folding is part of the target style, which the source style does not
  // write: converting back with the options swapped cannot restore ϐ.
  assertEquals(
    glyphLosses("ϐίος", "greek", "greek", {
      greek: { medialBeta: "standard" },
      source: {},
    }),
    ["removed-glyph-variant:beta-symbol@0"],
  );
});

test("a symbol form fits its letter and its case", () => {
  const diagnostics = validateDocument([
    grapheme("theta", true, [], "theta-symbol"),
    grapheme("theta", false, [], "capital-theta-symbol"),
    grapheme("beta", false, [], "phi-symbol"),
    grapheme("upsilon", false, [], "upsilon-hook"),
    grapheme("theta", false, [], "theta-symbol"),
    grapheme("sigma", true, [], "lunate-sigma"),
  ]);
  assertEquals(
    diagnostics.map(({ code, index }) => [code, index]),
    [
      ["invalid-glyph-variant", 0],
      ["invalid-glyph-variant", 1],
      ["invalid-glyph-variant", 2],
      ["invalid-glyph-variant", 3],
    ],
  );
  // A case policy and Greek output accept an unknown variant, which only
  // validation reports.
  assertNfcEquals(
    encode([grapheme("theta", false, [], "unknown" as GlyphVariant)], "greek", {
      text: { letterCase: "uppercase" },
    }),
    "Θ",
  );
  // Greek output writes neither a form of another letter nor of the other
  // case.
  assertNfcEquals(
    encode([
      grapheme("theta", true, [], "theta-symbol"),
      grapheme("beta", false, [], "phi-symbol"),
      grapheme("pi", false, [], "theta-symbol"),
    ], "greek"),
    "Θβπ",
  );
});

test("a final sigma as the units of a numeral is a stigma", () => {
  const decimal = { text: { numerals: "decimal" } } as const;
  assertNfcEquals(
    convert("ςʹ ιςʹ ρκςʹ ͵αςʹ σʹ", "greek", "greek", decimal),
    "6 16 126 1006 200",
  );
  assertNfcEquals(convert("s2# is2#", "beta-code", "greek", decimal), "6 16");
  // The Greek numeral sign is the keraia, after NFC.
  assertNfcEquals(convert("ις\u0374", "greek", "greek", decimal), "16");
  assertEquals(
    parse("ιςʹ", "greek").map((token) =>
      token.kind === "grapheme" ? [token.letter, token.glyphVariant] : []
    ),
    [["iota", undefined], ["stigma", "final-sigma-stigma"], []],
  );

  // Greek output keeps the sign of the source, which the other formats
  // cannot write.
  assertNfcEquals(convert("ιςʹ", "greek", "greek"), "ιςʹ");
  assertEquals(glyphLosses("ιςʹ", "greek", "greek"), []);
  assertNfcEquals(
    convert("ιςʹ", "greek", "greek", { greek: { symbolForms: "standard" } }),
    "ιϛʹ",
  );
  assertNfcEquals(
    convert("ιςʹ", "greek", "greek", { text: { letterCase: "uppercase" } }),
    "ΙϚʹ",
  );
  assertNfcEquals(convert("ιςʹ", "greek", "beta-code"), "i#2#");
  assertNfcEquals(convert("ιςʹ", "greek", "transliteration"), "ic̄ʹ");
  for (const format of ["beta-code", "transliteration"] as const) {
    assertEquals(glyphLosses("ιςʹ", "greek", format), [
      "removed-glyph-variant:final-sigma-stigma@1",
    ]);
  }

  // A final sigma that is not the units before the keraia stays a sigma,
  // which Greek output keeps, and a capital sigma has no final form.
  assertNfcEquals(
    convert("αςʹ ςαʹ ς́ʹ ͵ας ΙΣʹ", "greek", "greek", decimal),
    "αςʹ 201 ς́ʹ 1200 ΙΣʹ",
  );
  assertNfcEquals(convert("αςʹ ςαʹ", "greek", "greek"), "αςʹ ςαʹ");
  assertNfcEquals(
    convert("αςʹ ςαʹ ς́ʹ", "greek", "beta-code"),
    "as2# s2a# s2/#",
  );
  // Before the keraia, a final sigma that the marks of the source keep from
  // a numeral is written as the stigma where the output leaves them out:
  // `is2#` would read back as 16, as Greek output, `ιςʹ`, does (#291).
  for (
    const [input, options, output] of [
      ["ἰςʹ", { diacritics: { all: "remove" } }, "i#2#"],
      ["ἰςʹ", { greek: { accentuation: "monotonic" } }, "i#2#"],
      ["ιαʹἰςʹ", { preset: "ala-lc-modern-monotonic" }, "ia#i#2#"],
      // Kept, the marks keep it a sigma: the breathing, an overline, or the
      // diaeresis that monotonic accentuation writes for a hiatus.
      ["ἰςʹ", {}, "i)s2#"],
      ["ι̅ςʹ", { greek: { accentuation: "monotonic" } }, "<i>s2#"],
      ["ὁιςʹ", { greek: { accentuation: "monotonic" } }, "oi+s2#"],
    ] as const
  ) {
    const once = convert(input, "greek", "beta-code", options);
    assertNfcEquals(once, output);
    assertEquals(convert(once, "beta-code", "beta-code", options), once);
  }
  // Greek output writes it as the stigma under `symbolForms: "standard"`,
  // which `ιςʹ` gives.
  const standard = {
    diacritics: { all: "remove" },
    greek: { symbolForms: "standard" },
  } as const;
  const greek = convert("ἰςʹ", "greek", "greek", standard);
  assertNfcEquals(greek, "ιϛʹ");
  assertEquals(convert(greek, "greek", "greek", standard), greek);
  assertNfcEquals(convert("as2# s2a#", "beta-code", "greek"), "αςʹ ςαʹ");

  // Elsewhere, where `ς` would read back as a sigma, the stigma is written.
  assertNfcEquals(
    encode([grapheme("stigma", false, [], "final-sigma-stigma")], "greek"),
    "ϛ",
  );
});
