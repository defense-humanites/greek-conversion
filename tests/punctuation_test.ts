import { test } from "node:test";
import { assertEquals, assertNfcEquals } from "./assertions.ts";
import {
  convert,
  convertDetailed,
  convertGreekPassages,
  type Format,
} from "../src/mod.ts";

test("converts Greek punctuation semantically between formats", () => {
  const greek = "; · ‿ ‐ ’";

  assertNfcEquals(convert(greek, "greek", "beta-code"), "; : ‿ - '");
  assertNfcEquals(
    convert(greek, "greek", "transliteration"),
    "? ; ‿ - ’",
  );
  assertNfcEquals(convert("; : ‿ - '", "beta-code", "greek"), greek);
  assertNfcEquals(
    convert("? ; ‿ - '", "transliteration", "greek"),
    greek,
  );
});

test("keeps ASCII hyphen in canonical transliteration unless typography is requested", () => {
  assertNfcEquals(
    convert("ὁδός-ῥόδος", "greek", "transliteration"),
    "hodós-rhódos",
  );
  assertNfcEquals(
    convert("hodos‐rhodos", "transliteration", "transliteration"),
    "hodos-rhodos",
  );
  assertNfcEquals(
    convert("hodos-rhodos", "transliteration", "transliteration", {
      transliteration: { hyphen: "typographic" },
    }),
    "hodos‐rhodos",
  );
});

test("canonicalizes Unicode punctuation aliases", () => {
  for (const question of [";", "\u037E", "?"]) {
    assertNfcEquals(convert(question, "greek", "greek"), ";");
  }
  for (const raisedDot of ["\u00B7", "\u0387"]) {
    assertNfcEquals(convert(raisedDot, "greek", "greek"), "·");
  }
  for (const enotikon of ["\u203F", "\u035C"]) {
    assertNfcEquals(convert(enotikon, "greek", "greek"), "‿");
  }
  for (const apostrophe of ["'", "\u02BC", "\u1FBD", "\u2019"]) {
    assertNfcEquals(convert(apostrophe, "greek", "greek"), "’");
  }
  for (const hyphen of ["-", "\u2010"]) {
    assertNfcEquals(convert(hyphen, "greek", "greek"), "‐");
  }
});

test("reads a word-final U+0313 as an elision where no breathing can stand", () => {
  for (
    const [typed, greek] of [
      ["ἀλλ̓ ἐγώ", "ἀλλ’ ἐγώ"],
      ["δ̓", "δ’"],
      ["Δ̓", "Δ’"],
      ["ὡς̓", "ὡς’"],
      ["ἀλλ\u0343", "ἀλλ’"],
      ["‘ἀλλ̓’.", "‘ἀλλ’’."],
      ["δ̓ʼ", "δ’’"],
      ["δ̓\u0304 ἦν", "δ̄’ ἦν"],
      ["παῤ αὐτοῦ", "παρ’ αὐτοῦ"],
      ["ὄφῤ, ἔρῤ", "ὄφρ’, ἔρρ’"],
      ["ῥ̓ ἄρα", "ῥ’ ἄρα"],
      ["οἷ̓ ἐστίν", "οἷ’ ἐστίν"],
      // A breathing or a coronis, or what the mark alone does not tell.
      ["οὐ εἰ κεἰ οὔ εὖ", "οὐ εἰ κεἰ οὔ εὖ"],
      ["δἰ δύ̓", "δἰ δὔ"],
      // The letter cited, and the first rho of a pair.
      ["τὸ ῤ", "τὸ ῤ"],
      ["ἄῤῥητος", "ἄῤῥητος"],
      ["Πυῤ‐ῥος", "Πυῤ‐ῥος"],
      ["Πυῤ‐\nῥος", "Πυῤ‐\nῥος"],
      ["Πυῤ\u00ADῥος", "Πυῤ\u00ADῥος"],
      ["Πυῤ[ῥος]", "Πυῤ[ῥος]"],
      ["Πυῤ][(ϱος", "Πυῤ][(ϱος"],
      ["πυῤ[Ρος]", "πυῤ[Ρος]"],
      // Written in the order of the library: the same marks.
      ["ῥ̓‐", "ῤ̔‐"],
      // The second rho is on another line, or not in the text.
      ["Πυῤ‐", "Πυῤ‐"],
      ["Πυῤ‐\n5 ῥος, ἀῤ‐", "Πυῤ‐\n5 ῥος, ἀῤ‐"],
      ["Πυῤ⸗\nῥος", "Πυῤ⸗\nῥος"],
      // The elision is there already.
      ["παῤ’ αὐτοῦ", "παῤ’ αὐτοῦ"],
      // Not the end of the word, or not read as one.
      ["κτ̓αι", "κτ̓αι"],
      ["λ̓\u200Dα", "λ̓\u200Dα"],
      ["λ̓\u200Cα", "λ̓\u200Cα"],
      ["λ̓\u2060α", "λ̓\u2060α"],
      ["λ̓\uFEFFα", "λ̓\uFEFFα"],
      ["δ̣̓", "δ̣̓"],
    ] as const
  ) {
    const result = convertDetailed(typed, "greek", "greek");
    assertNfcEquals(result.output, greek);
    assertEquals(result.lossy, false);
    assertEquals(convert(greek, "greek", "greek"), result.output);
  }
});

test("the elision of a word-final U+0313 counts as one, at its place", () => {
  const typed = "ἀλλ̓ ἔσθ̓";
  const detailed = convertDetailed(typed, "greek", "beta-code");
  assertEquals(detailed.output, "a)ll' e)/sq'");
  assertEquals(
    detailed.spans.map((span) => typed.slice(span.inputStart, span.inputEnd)),
    ["ἀ", "λ", "λ", "\u0313", " ", "ἔ", "σ", "θ", "\u0313"],
  );
  // A precomposed letter is one unit, which the two tokens share.
  assertEquals(
    convertDetailed("παῤ", "greek", "greek").spans.slice(2),
    [
      { inputStart: 2, inputEnd: 3, outputStart: 2, outputEnd: 3 },
      { inputStart: 2, inputEnd: 3, outputStart: 3, outputEnd: 4 },
    ],
  );
  const aspirate = { greek: { elidedStop: "aspirate" } } as const;
  assertNfcEquals(convert("ὅτ̓ ὁ", "greek", "greek", aspirate), "ὅθ’ ὁ");
  assertEquals(
    convert("τοῦτ̓ ἔσθ̓ ὡς̓", "greek", "transliteration", {
      preset: "ala-lc-ancient",
    }),
    "tout’ esth’ hōs’",
  );
  assertEquals(
    convertGreekPassages("voir ἀλλ̓ ἐγώ", "transliteration"),
    "voir all’ egṓ",
  );
  // Beta Code and transliteration keep the mark, which Greek reads back as
  // the apostrophe: a loss.
  const parenthesis = convertDetailed("(lo/gos)", "beta-code", "greek");
  assertNfcEquals(parenthesis.output, "(λόγος̓");
  assertEquals(
    parenthesis.losses.map(({ code, diacritic }) => `${code}:${diacritic}`),
    ["removed-diacritic:smooth"],
  );
});

test("keeps format-specific semicolon semantics distinct", () => {
  assertNfcEquals(convert(";", "greek", "transliteration"), "?");
  assertNfcEquals(convert(";", "transliteration", "greek"), "·");
  assertNfcEquals(convert(";", "beta-code", "greek"), ";");
});

test("keeps a middle dot outside Greek as a literal, lost in Greek output", () => {
  // Transliteration and Beta Code write the ano teleia `;` and `:`: a middle
  // dot is not read, whichever of its two code points is typed, and Greek
  // output, which reads it as the ano teleia, reports it.
  const sources: [string, Format][] = [
    ["lógos· ésti", "transliteration"],
    ["lógos\u0387 ésti", "transliteration"],
    ["lo/gos· e)/sti", "beta-code"],
    ["lo/gos\u0387 e)/sti", "beta-code"],
  ];
  for (const [input, from] of sources) {
    for (const anoTeleia of ["middle-dot", "greek"] as const) {
      const result = convertDetailed(input, from, "greek", {
        greek: { anoTeleia },
      });
      assertNfcEquals(result.output, "λόγος· ἔστι");
      assertEquals(
        result.losses.map((loss) => [loss.code, loss.offset]),
        [["unrepresented-literal", input.search(/[\u00B7\u0387]/)]],
        `${from} ${input} (${anoTeleia})`,
      );
    }
    for (const to of ["beta-code", "transliteration"] as const) {
      const result = convertDetailed(input, from, to);
      assertEquals(result.output.includes("\u00B7"), true, `${from} → ${to}`);
      assertEquals(result.lossy, false, `${from} → ${to}`);
    }
  }
  // The ano teleia of each format converts without loss.
  for (
    const [input, from] of [
      ["λόγος· ἔστι", "greek"],
      ["lógos; ésti", "transliteration"],
      ["lo/gos: e)/sti", "beta-code"],
    ] as const
  ) {
    assertEquals(convertDetailed(input, from, "greek").lossy, false, from);
  }
});

test("writes and reads the ano teleia as a middle dot in transliteration on demand", () => {
  const middleDot = { transliteration: { anoTeleia: "middle-dot" } } as const;
  for (const greek of ["ναί· ἀλλ’ οὖν;", "ναί\u0387 ἀλλ’ οὖν;"]) {
    const result = convertDetailed(
      greek,
      "greek",
      "transliteration",
      middleDot,
    );
    assertNfcEquals(result.output, "naí· all’ oũn?");
    assertEquals(result.lossy, false, greek);
  }
  // The middle dot reads back as the ano teleia, whichever of its two code
  // points is typed, and so does the semicolon.
  for (const latin of ["lógos· ésti", "lógos\u0387 ésti", "lógos; ésti"]) {
    const result = convertDetailed(
      latin,
      "transliteration",
      "greek",
      middleDot,
    );
    assertNfcEquals(result.output, "λόγος· ἔστι");
    assertEquals(result.lossy, false, latin);
    assertNfcEquals(
      convert(latin, "transliteration", "beta-code", middleDot),
      "lo/gos: e)/sti",
    );
    assertNfcEquals(
      convert(latin, "transliteration", "transliteration", middleDot),
      "lógos· ésti",
    );
  }
  // By default, the ano teleia is written `;`, and a middle dot is kept.
  assertNfcEquals(convert("ναί·", "greek", "transliteration"), "naí;");
  assertNfcEquals(
    convert("lógos· ésti", "transliteration", "transliteration"),
    "lógos· ésti",
  );
});

test("distinguishes Beta Code breve from apostrophe", () => {
  assertNfcEquals(convert("a%27 p'", "beta-code", "greek"), "ᾰ π’");
  assertNfcEquals(convert("ᾰ π’", "greek", "beta-code"), "a%27 p'");
  // In TLG Beta Code, ' is the apostrophe after a vowel too.
  assertNfcEquals(convert("a' a%27'", "beta-code", "greek"), "α’ ᾰ’");
});
