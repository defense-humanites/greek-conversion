import { test } from "node:test";
import { assertEquals, assertNfcEquals, assertThrows } from "./assertions.ts";
import {
  CharacterScopeError,
  type ConversionOptions,
  convert,
  convertDetailed,
  convertGreekPassages,
  convertGreekPassagesDetailed,
  type Format,
  OptionError,
  prepareOptions,
  reencode,
} from "../src/mod.ts";
import { sblGeneral } from "../src/prepared_presets.ts";
import { converterFor } from "./characters.ts";

const FORMATS: readonly Format[] = ["greek", "beta-code", "transliteration"];

const SAN = {
  id: "san",
  forms: {
    greek: { lowercase: "ϻ", uppercase: "Ϻ" },
    "beta-code": { lowercase: "#9", uppercase: "*#9" },
    transliteration: { lowercase: "š", uppercase: "Š" },
  },
  override: true,
} as const;

test("the default converter preserves the functional contract", () => {
  const converter = converterFor();
  const cases = [
    ["ἄνθρωπος", "greek", "beta-code"],
    ["a)/nqrwpos", "beta-code", "transliteration"],
    ["ánthrōpos", "transliteration", "greek"],
  ] as const;

  for (const [input, from, to] of cases) {
    assertEquals(
      converter.convert(input, from, to),
      convert(input, from, to),
    );
  }
});

test("reencode() writes the text again with the converter's characters", () => {
  const converter = converterFor({
    aliases: [{ letter: "theta", format: "transliteration", spellings: ["þ"] }],
  });
  assertEquals(converter.reencode("þeós", "transliteration"), "theós");
  // The default converter reencodes as the function does, options included.
  const options = { greek: { sigma: "standard" } } as const;
  assertEquals(
    converterFor().reencode("ϲοφίαϲ", "greek", options),
    reencode("ϲοφίαϲ", "greek", options),
  );
  // Its scope holds too.
  const strict = converterFor({
    exclude: ["digamma"],
    outOfScopeBehavior: "reject",
  });
  let error: unknown;
  try {
    strict.reencode("ϝάναξ", "greek");
  } catch (caught) {
    error = caught;
  }
  assertEquals(error instanceof CharacterScopeError, true);
});

test("a converter converts the Greek passages of a text with its characters", () => {
  // Without extensions, as the function does, losses and spans included.
  const plain = converterFor();
  for (
    const input of ["see λόγος; also ‘ἀπ᾽ αὐτοῦ’", "Θ. Δημητρίου, p. 3", "é"]
  ) {
    for (const to of FORMATS) {
      assertEquals(
        plain.convertGreekPassages(input, to),
        convertGreekPassages(input, to),
      );
      assertEquals(
        plain.convertGreekPassagesDetailed(input, to, sblGeneral),
        {
          ...convertGreekPassagesDetailed(input, to, sblGeneral),
          diagnostics: [],
        },
      );
    }
  }

  const san = converterFor({ characters: [SAN] });
  assertEquals(
    san.convertGreekPassages("the letter ϻ; Ϻαν", "transliteration"),
    "the letter š; Šan",
  );
  assertEquals(
    san.convertGreekPassages("the letter ϻ; Ϻαν", "beta-code"),
    "the letter #9; *#9an",
  );
  // The span of a custom form is that of its form in the output.
  const detailed = san.convertGreekPassagesDetailed("voir ϻα", "beta-code");
  assertEquals(detailed.output, "voir #9a");
  assertEquals(detailed.spans[5], {
    inputStart: 5,
    inputEnd: 6,
    outputStart: 5,
    outputEnd: 7,
  });
  assertEquals(detailed.spans[6].outputStart, 7);

  // The converter's own Greek spellings belong to the passages, whatever
  // characters they are made of.
  const digamma = converterFor({
    aliases: [{ letter: "digamma", format: "greek", spellings: ["𝟋"] }],
  });
  assertEquals(
    digamma.convertGreekPassages("voir 𝟋άναξ, 𝟋", "transliteration"),
    "voir wánax, w",
  );
  const pua = converterFor({
    characters: [{
      id: "private",
      forms: {
        greek: { lowercase: "\uE000" },
        "beta-code": { lowercase: "#900" },
        transliteration: { lowercase: "ẍ" },
      },
      override: true,
    }],
  });
  assertEquals(
    pua.convertGreekPassages("a \uE000αβ b", "transliteration"),
    "a ẍab b",
  );
});

test("a converter keeps its scope in the Greek passages of a text", () => {
  const preserving = converterFor({ exclude: ["gamma"] });
  const result = preserving.convertGreekPassagesDetailed(
    "see γάμος; ok",
    "transliteration",
  );
  assertEquals(result.output, "see γámos; ok");
  assertEquals(
    result.diagnostics.map(({ character, offset, length }) => ({
      character,
      offset,
      length,
    })),
    [{ character: "gamma", offset: 4, length: 1 }],
  );
  const rejecting = converterFor({
    exclude: ["gamma"],
    outOfScopeBehavior: "reject",
  });
  for (
    const run of [
      () => rejecting.convertGreekPassages("see γάμος", "beta-code"),
      () => rejecting.convertGreekPassagesDetailed("see γάμος", "beta-code"),
    ]
  ) {
    const error = assertThrows(run, CharacterScopeError);
    assertEquals(error.diagnostics[0].offset, 4);
  }
  // Letters kept with their marks may not read back, though each does alone:
  // checked passage by passage, as convertDetailed() checks a whole text.
  // Under decimal numerals, `ōʹ` reads back as a numeral.
  const noAlpha = converterFor({ exclude: ["alpha"] });
  const decimal = { text: { numerals: "decimal" } } as const;
  assertEquals(
    noAlpha.convertGreekPassagesDetailed(
      "voir ᾆωʹ ᾆ",
      "transliteration",
      decimal,
    ).losses.map(({ code, offset }) => [code, offset]),
    [["unrepresented-literal", 5], ["unrepresented-literal", 9]],
  );
  assertEquals(
    noAlpha.convertGreekPassagesDetailed(
      "voir ᾆω ᾆ",
      "transliteration",
      decimal,
    )
      .losses,
    [],
  );
  // A text without Greek has nothing out of scope.
  assertEquals(rejecting.convertGreekPassages("no Greek", "greek"), "no Greek");

  // A preset's scope writes the passages, prepared with the options too.
  const sbl = converterFor({ preset: "sbl-general" });
  assertEquals(
    sbl.convertGreekPassages("cf. ψυχή", "transliteration"),
    "cf. psychē",
  );
  assertEquals(
    convertGreekPassages(
      "cf. ψυχή ϝ",
      "transliteration",
      prepareOptions({
        preset: "sbl-general",
        characters: { scope: "preset" },
        text: { letterCase: "title" },
      }),
    ),
    "cf. Psychē Ϝ",
  );
  const iso = converterFor({ preset: "iso-843-type-1" });
  assertEquals(
    iso.convertGreekPassagesDetailed("voir ϟ et Αθήνα", "transliteration")
      .diagnostics.map(({ code, offset }) => [code, offset]),
    [["undefined-preset-mapping", 5]],
  );
});

test("bound presets apply their options and audited scope", () => {
  const perseus = converterFor({ preset: "perseus" });
  const perseusResult = perseus.convertDetailed(
    "Ἄνθρωπος ϝ",
    "greek",
    "beta-code",
  );
  assertEquals(perseusResult.output, "*)/anqrwpos ϝ");
  assertEquals(
    perseusResult.diagnostics.map(({ character }) => character),
    ["digamma"],
  );

  const modernAlaLc = converterFor({ preset: "ala-lc-modern-monotonic" });
  const alaResult = modernAlaLc.convertDetailed(
    "ϛ ϛʹ ϳ",
    "greek",
    "transliteration",
  );
  assertEquals(alaResult.output, "ϛ 6 ϳ");
  assertEquals(
    alaResult.diagnostics.map(({ character }) => character),
    ["stigma", "yot"],
  );
});

test("rejects all out-of-scope source characters with structured diagnostics", () => {
  const converter = converterFor({
    preset: "perseus",
    outOfScopeBehavior: "reject",
  });

  for (const detailed of [false, true]) {
    let error: unknown;
    try {
      if (detailed) {
        converter.convertDetailed("αϝϳ", "greek", "beta-code");
      } else {
        converter.convert("αϝϳ", "greek", "beta-code");
      }
    } catch (caught) {
      error = caught;
    }

    assertEquals(error instanceof CharacterScopeError, true);
    const rejected = error as CharacterScopeError;
    assertEquals(rejected.name, "CharacterScopeError");
    assertEquals(
      rejected.message,
      "Conversion rejected: 2 out-of-scope characters.",
    );
    assertEquals(
      rejected.diagnostics.map(({ code, index, character, message }) => ({
        code,
        index,
        character,
        message,
      })),
      [
        {
          code: "out-of-scope-character",
          index: 1,
          character: "digamma",
          message:
            "Character digamma is outside the scope of the character options and was rejected.",
        },
        {
          code: "out-of-scope-character",
          index: 2,
          character: "yot",
          message:
            "Character yot is outside the scope of the character options and was rejected.",
        },
      ],
    );
    assertEquals(Object.isFrozen(rejected.diagnostics), true);
    assertEquals(Object.isFrozen(rejected.diagnostics[0]), true);
  }

  assertEquals(converter.convert("α☃", "greek", "beta-code"), "a☃");
});

test("strict ALA-LC accepts marked numerals but rejects unmarked letters", () => {
  const converter = converterFor({
    preset: "ala-lc-modern-monotonic",
    outOfScopeBehavior: "reject",
  });

  assertEquals(converter.convert("ϛʹ", "greek", "transliteration"), "6");

  let error: unknown;
  try {
    converter.convert("ϛ ϛʹ", "greek", "transliteration");
  } catch (caught) {
    error = caught;
  }
  assertEquals(error instanceof CharacterScopeError, true);
  assertEquals(
    (error as CharacterScopeError).diagnostics.map(({ index, character }) => [
      index,
      character,
    ]),
    [[0, "stigma"]],
  );
});

test("strict repertoire exclusions cover custom and Beta Code forms", () => {
  const converter = converterFor({
    preset: "perseus",
    characters: [SAN],
    exclude: ["san"],
    outOfScopeBehavior: "reject",
  });

  let error: unknown;
  try {
    converter.convert("ϻϝ", "greek", "beta-code");
  } catch (caught) {
    error = caught;
  }
  assertEquals(error instanceof CharacterScopeError, true);
  assertEquals(
    (error as CharacterScopeError).diagnostics.map(({ character }) =>
      character
    ),
    ["san", "digamma"],
  );

  const beta = converterFor({
    exclude: ["stigma"],
    outOfScopeBehavior: "reject",
  });
  try {
    beta.convert("a#2b", "beta-code", "greek");
    error = undefined;
  } catch (caught) {
    error = caught;
  }
  assertEquals(error instanceof CharacterScopeError, true);
  assertEquals((error as CharacterScopeError).diagnostics[0].index, 1);
  assertEquals(beta.convert("ab", "beta-code", "greek"), "αβ");
});

/** The error that preparing `characters` throws, of the class expected. */
function refusal<T extends Error>(
  characters: unknown,
  type: new (...args: never[]) => T,
): T {
  try {
    prepareOptions({ characters } as ConversionOptions);
  } catch (error) {
    if (error instanceof type) return error;
    throw error;
  }
  throw new Error("The character options were accepted.");
}

test("checks the keys of character options, as the other options are checked", () => {
  const unknown = (characters: unknown) => refusal(characters, OptionError);
  const forms = { ...SAN.forms };

  const top = unknown({ exlude: ["stigma"] });
  assertEquals(top.message, "Unknown conversion option: characters.exlude");
  assertEquals(top instanceof RangeError, true);
  assertEquals(top.path, "characters.exlude");
  assertEquals(top.received, undefined);
  assertEquals(top.accepted, [
    "scope",
    "outOfScope",
    "repertoire",
    "exclude",
    "aliases",
    "custom",
  ]);
  // The names of the converters of rc.16 are not those of the group: the
  // error gives the current one.
  const behavior = unknown({ outOfScopeBehavior: "reject" });
  assertEquals(behavior.path, "characters.outOfScopeBehavior");
  assertEquals(behavior.replacement, "characters.outOfScope");
  const custom = unknown({ characters: [SAN] });
  assertEquals(custom.path, "characters.characters");
  assertEquals(custom.replacement, "characters.custom");
  assertEquals(
    unknown({ preset: "sbl-general" }).message,
    'Unknown conversion option: characters.preset (the preset is named in the options, and characters.scope: "preset" holds the text to its characters)',
  );
  // Given at the top level, as a converter's configuration was, a key of the
  // group points to its path in it.
  for (const [key, path] of [
    ["exclude", "characters.exclude"],
    ["scope", "characters.scope"],
    ["outOfScopeBehavior", "characters.outOfScope"],
  ]) {
    try {
      convert("α", "greek", "greek", { [key]: [] } as ConversionOptions);
      throw new Error(`${key} was accepted.`);
    } catch (error) {
      if (!(error instanceof OptionError)) throw error;
      assertEquals(error.replacement, path);
    }
  }
  // An alias's format is a value of a known set.
  const latin = unknown({
    aliases: [{ letter: "theta", format: "latin", spellings: ["þ"] }],
  });
  assertEquals(latin.path, "characters.aliases[0].format");
  assertEquals(latin.accepted, ["greek", "beta-code", "transliteration"]);

  const alias = unknown({
    aliases: [
      { letter: "theta", format: "transliteration", spellings: ["þ"] },
      { letter: "theta", format: "transliteration", spelings: ["ð"] },
    ],
  });
  assertEquals(alias.path, "characters.aliases[1].spelings");
  assertEquals(alias.accepted, [
    "letter",
    "format",
    "spellings",
    "uppercase",
    "override",
  ]);
  assertEquals(
    unknown({ custom: [{ ...SAN, overide: true }] }).path,
    "characters.custom[0].overide",
  );
  const format = unknown({
    custom: [{ id: "san", forms: { ...forms, betacode: forms.greek } }],
  });
  assertEquals(format.path, "characters.custom[0].forms.betacode");
  assertEquals(format.accepted, ["greek", "beta-code", "transliteration"]);
  assertEquals(
    unknown({
      custom: [{
        id: "san",
        forms: { ...forms, greek: { lowercase: "ϻ", upper: "Ϻ" } },
      }],
    }).path,
    "characters.custom[0].forms.greek.upper",
  );

  // A key left undefined is no key, as in the other options.
  prepareOptions({
    characters: { exclude: undefined, exlude: undefined } as never,
  });
  prepareOptions({ characters: { custom: [SAN], exclude: ["san"] } });
});

test("says which part of character options has the wrong type", () => {
  const message = (characters: unknown) =>
    refusal(characters, TypeError).message;

  assertEquals(
    message("all"),
    "Expected character options to be an object, received string.",
  );
  assertEquals(
    message({ exclude: "stigma" }),
    "Expected characters.exclude to be an array, received string.",
  );
  assertEquals(
    message({ aliases: ["þ"] }),
    "Expected characters.aliases[0] to be an object, received string.",
  );
  assertEquals(
    message({ custom: [{ id: "san", forms: { greek: SAN.forms.greek } }] }),
    "Expected characters.custom[0].forms.beta-code to be an object, received undefined.",
  );
  const alias = {
    letter: "theta",
    format: "transliteration",
    spellings: ["þ"],
  };
  assertEquals(
    message({ aliases: [{ ...alias, spellings: "þ" }] }),
    "Expected characters.aliases[0].spellings to be an array, received string.",
  );
  assertEquals(
    message({ aliases: [{ ...alias, spellings: ["þ", 5] }] }),
    "Expected characters.aliases[0].spellings[1] to be a string, received number.",
  );
  assertEquals(
    message({ aliases: [{ ...alias, uppercase: "yes" }] }),
    "Expected characters.aliases[0].uppercase to be a boolean, received string.",
  );
  assertEquals(
    message({ aliases: [{ ...alias, override: 1 }] }),
    "Expected characters.aliases[0].override to be a boolean, received number.",
  );
  assertEquals(
    message({ custom: [{ ...SAN, id: 5 }] }),
    "Expected characters.custom[0].id to be a string, received number.",
  );
  assertEquals(
    message({ custom: [{ ...SAN, override: "yes" }] }),
    "Expected characters.custom[0].override to be a boolean, received string.",
  );
  assertEquals(
    message({
      custom: [{
        ...SAN,
        forms: { ...SAN.forms, greek: { lowercase: "ϻ", uppercase: null } },
      }],
    }),
    "Expected characters.custom[0].forms.greek.uppercase to be a string, received null.",
  );
});

test("checks the values of character options from a known set, as the other options are checked", () => {
  const invalid = (characters: unknown) => refusal(characters, OptionError);

  const behavior = invalid({ outOfScope: "rejct" });
  assertEquals(behavior instanceof RangeError, true);
  assertEquals(
    behavior.message,
    'Invalid value for characters.outOfScope: "rejct"; expected one of "preserve", "reject".',
  );
  assertEquals(behavior.path, "characters.outOfScope");
  assertEquals(behavior.received, "rejct");
  assertEquals(behavior.accepted, ["preserve", "reject"]);
  assertEquals(invalid({ outOfScope: 5 }).received, 5);
  const scope = invalid({ scope: "presets" });
  assertEquals(
    scope.message,
    'Invalid value for characters.scope: "presets"; expected one of "library", "preset".',
  );
  assertEquals(scope.accepted, ["library", "preset"]);

  const excluded = invalid({ exclude: ["stigma", "stigam"] });
  assertEquals(
    excluded.message,
    'Unknown character identifier in characters.exclude[1]: "stigam".',
  );
  assertEquals(excluded.path, "characters.exclude[1]");
  assertEquals(excluded.received, "stigam");
  assertEquals(excluded.accepted.includes("stigma"), true);
  // A custom character is an identifier of the options.
  const repertoire = invalid({ custom: [SAN], repertoire: ["alpha", 5] });
  assertEquals(repertoire.path, "characters.repertoire[1]");
  assertEquals(repertoire.accepted.includes("san"), true);

  const letter = invalid({
    aliases: [{
      letter: "thetta",
      format: "transliteration",
      spellings: ["þ"],
    }],
  });
  assertEquals(
    letter.message,
    'Unknown letter in characters.aliases[0].letter: "thetta".',
  );
  assertEquals(letter.path, "characters.aliases[0].letter");
  assertEquals(letter.accepted.includes("theta"), true);
  assertEquals(letter.accepted.includes("san"), false);
});

test("bound preset scopes match the audited additional-letter matrix", () => {
  const source = "αϝϳϛϟϙϡ";
  const cases = [
    ["ala-lc-ancient", ["yot", "stigma", "koppa", "sampi"]],
    [
      "ala-lc-modern-monotonic",
      ["digamma", "yot", "stigma", "koppa", "archaic-koppa", "sampi"],
    ],
    ["bnf-ancient", []],
    ["iso-843-type-1", []],
    ["iso-843-type-2", []],
    [
      "perseus",
      ["digamma", "yot", "stigma", "koppa", "archaic-koppa", "sampi"],
    ],
    [
      "sbl-general",
      ["digamma", "yot", "stigma", "koppa", "archaic-koppa", "sampi"],
    ],
    ["tlg-core", []],
  ] as const;

  for (const [preset, expected] of cases) {
    const result = converterFor({ preset }).convertDetailed(
      source,
      "greek",
      "greek",
    );
    assertEquals(
      result.diagnostics.map(({ character }) => character),
      [...expected],
      preset,
    );
  }
});

test("the scope of bnf-ancient or tlg-core converts as convert() does", () => {
  // Their scopes hold every character and they report no mapping, so that
  // the converter reads the source as convert() does, without checking its
  // letters.
  const greek = "ϝϳϛϟϙϡ ϜϚϞϘϠ ϛʹ ϟʹ ͵ϡ λόγος";
  for (const preset of ["bnf-ancient", "tlg-core"] as const) {
    const converter = converterFor({ preset });
    for (const from of FORMATS) {
      const input = from === "greek"
        ? greek
        : convert(greek, "greek", from, { preset });
      for (const to of FORMATS) {
        const bound = converter.convertDetailed(input, from, to);
        const unbound = convertDetailed(input, from, to, { preset });
        assertEquals(bound.diagnostics, [], `${preset}: ${from} → ${to}`);
        assertEquals(
          { output: bound.output, lossy: bound.lossy, losses: bound.losses },
          {
            output: unbound.output,
            lossy: unbound.lossy,
            losses: unbound.losses,
          },
          `${preset}: ${from} → ${to}`,
        );
      }
    }
  }
});

for (const preset of ["iso-843-type-1", "iso-843-type-2"] as const) {
  test(`${preset} preserves in-scope characters without defined letter mappings`, () => {
    const converter = converterFor({ preset });
    const result = converter.convertDetailed(
      "ϝϳϛϟϙϡ",
      "greek",
      "transliteration",
    );

    assertEquals(result.output, "wjϛϟϙϡ");
    assertEquals(result.lossy, false);
    assertEquals(
      result.diagnostics.map(({ code, index, character }) => [
        code,
        index,
        character,
      ]),
      [
        ["undefined-preset-mapping", 2, "stigma"],
        ["undefined-preset-mapping", 3, "koppa"],
        ["unresolved-preset-mapping", 4, "archaic-koppa"],
        ["undefined-preset-mapping", 5, "sampi"],
      ],
    );

    // The preset alone retains its documented engine-default behavior.
    assertEquals(
      convert("ϛ", "greek", "transliteration", { preset }),
      "c̄",
    );
    assertEquals(converter.convert("ϛ", "greek", "greek"), "ϛ");
    assertEquals(converter.convert("ϛ", "greek", "beta-code"), "#2");
    assertEquals(
      converter.convert("ϛʹ", "greek", "transliteration", {
        text: { numerals: "decimal" },
      }),
      "6",
    );
    // A numeral that decimal numerals leave as letters needs the mapping
    // that it would need under alphabetic numerals (#341).
    for (
      const [text, from, to] of [
        ["͵ϡ", "greek", "transliteration"],
        ["͵ϡʹ", "greek", "transliteration"],
        ["͵s̄", "transliteration", "greek"],
      ] as const
    ) {
      const outcomes = (["decimal", "alphabetic"] as const).map((numerals) => {
        const { output, diagnostics } = converter.convertDetailed(
          text,
          from,
          to,
          { text: { numerals } },
        );
        return [
          output,
          diagnostics.map(({ code, character }) => [code, character]),
        ];
      });
      assertEquals(outcomes[0], outcomes[1], text);
      assertEquals(outcomes[0][1], [["undefined-preset-mapping", "sampi"]]);
    }
    // A numeral written as a number needs none, in any position of the
    // number, and strict mode accepts it.
    const strict = converterFor({ preset, outOfScopeBehavior: "reject" });
    for (const [text, number] of [["͵ϛϛ", "6006"], ["͵αϡ", "1900"]]) {
      const options = { text: { numerals: "decimal" } } as const;
      const result = converter.convertDetailed(
        text,
        "greek",
        "transliteration",
        options,
      );
      assertEquals([result.output, result.diagnostics], [number, []]);
      assertEquals(
        strict.convert(text, "greek", "transliteration", options),
        number,
      );
    }
    assertThrows(
      () =>
        strict.convert("͵ϡ", "greek", "transliteration", {
          text: { numerals: "decimal" },
        }),
      CharacterScopeError,
    );
    // A letter kept as its TLG code after a keraia is no digit that would
    // make the numeral before it part of a number: that numeral is written
    // as one, and the kept letter alone is reported.
    const kept = converter.convertDetailed(
      "#2##2",
      "beta-code",
      "transliteration",
      { text: { numerals: "decimal" } },
    );
    assertEquals(kept.output, "6#2");
    assertEquals(
      kept.diagnostics.map(({ code, index }) => [code, index]),
      [["undefined-preset-mapping", 2]],
    );
  });
}

for (const preset of ["iso-843-type-1", "iso-843-type-2"] as const) {
  test(`${preset} keeps the spellings of letters without mappings when it reads a transliteration`, () => {
    // The reader holds the text to the scope that the writer does: a letter
    // that the writer keeps in Greek is kept as spelled when it is read, so
    // that a conversion without loss converts back.
    const converter = converterFor({ preset });
    for (
      const [text, letter, code] of [
        ["c̄", "stigma", "undefined-preset-mapping"],
        ["q", "koppa", "undefined-preset-mapping"],
        ["Q", "koppa", "undefined-preset-mapping"],
        ["s̄", "sampi", "undefined-preset-mapping"],
        ["ŝ", "sampi", "undefined-preset-mapping"],
        ["ĉ", "stigma", "undefined-preset-mapping"],
        ["ḳ", "archaic-koppa", "unresolved-preset-mapping"],
      ] as const
    ) {
      for (const target of ["greek", "beta-code"] as const) {
        const result = converter.convertDetailed(
          text,
          "transliteration",
          target,
        );
        assertEquals(result.output, text, `${text} → ${target}`);
        assertEquals(
          result.diagnostics.map(({ code, character }) => [code, character]),
          [[code, letter]],
        );
        if (!result.lossy) {
          assertEquals(
            converter.convert(result.output, target, "transliteration"),
            text,
          );
        }
      }
    }
    // A numeral keeps its spelling, and its keraia.
    assertEquals(converter.convert("c̄ʹ", "transliteration", "greek"), "c̄ʹ");
    // A numeral that the options write in decimal is read as one.
    assertEquals(
      converter.convert("c̄ʹ", "transliteration", "greek", {
        text: { numerals: "decimal" },
      }),
      "6",
    );
    // Where the letter is in the input, and what it becomes in the output:
    // the two code units of its spelling.
    const located = converter.convertDetailed(
      "ac̄e",
      "transliteration",
      "greek",
    );
    assertEquals(located.output, "αc̄ε");
    assertEquals(
      located.diagnostics.map(({ index, offset, length }) => [
        index,
        offset,
        length,
      ]),
      [[1, 1, 2]],
    );
    assertEquals(located.spans[1], {
      inputStart: 1,
      inputEnd: 3,
      outputStart: 1,
      outputEnd: 3,
    });
    // A spelling with a mark before a numeral sign, which the output reads
    // apart from it, does not convert back: the loss is reported.
    const numeral = converter.convertDetailed(
      "c̄͵a",
      "transliteration",
      "greek",
      {
        text: { numerals: "decimal" },
      },
    );
    assertEquals([numeral.output, numeral.lossy], ["c̄͵α", true]);
    // Strict mode rejects the spellings, as it rejects the letters.
    assertThrows(
      () =>
        converterFor({ preset, outOfScopeBehavior: "reject" }).convert(
          "c̄ʹ",
          "transliteration",
          "greek",
        ),
      CharacterScopeError,
    );
    // The preset alone reads them as the engine does.
    assertEquals(convert("c̄ʹ", "transliteration", "greek", { preset }), "ϛʹ");
  });
}

test("a kept spelling with a mark before a numeral sign reports its loss", () => {
  // Under decimal numerals, the mark of a kept Latin spelling reads apart
  // from it in Greek, so that the numeral sign after it starts a numeral.
  for (
    const options of [
      { exclude: ["stigma"] },
      { preset: "sbl-general" },
      { preset: "ala-lc-ancient" },
    ] as const
  ) {
    // Before a lower numeral sign, and before a letter and a keraia.
    for (const text of ["c̄͵a", "c̄aʹ"]) {
      const result = converterFor(options).convertDetailed(
        text,
        "transliteration",
        "greek",
        { text: { numerals: "decimal" } },
      );
      if (!result.lossy) {
        assertEquals(
          converterFor(options).convert(
            result.output,
            "greek",
            "transliteration",
            { text: { numerals: "decimal" } },
          ),
          text,
          `${text} ${JSON.stringify(options)}`,
        );
      }
    }
  }
});

test("strict ISO Type 1 rejects missing mappings separately from exclusions", () => {
  const converter = converterFor({
    preset: "iso-843-type-1",
    exclude: ["digamma"],
    outOfScopeBehavior: "reject",
  });

  for (const detailed of [false, true]) {
    let error: unknown;
    try {
      if (detailed) {
        converter.convertDetailed("ϝϛϙ", "greek", "transliteration");
      } else {
        converter.convert("ϝϛϙ", "greek", "transliteration");
      }
    } catch (caught) {
      error = caught;
    }
    assertEquals(error instanceof CharacterScopeError, true);
    assertEquals(
      (error as CharacterScopeError).diagnostics.map(({ code, index }) => [
        code,
        index,
      ]),
      [
        ["out-of-scope-character", 0],
        ["undefined-preset-mapping", 1],
        ["unresolved-preset-mapping", 2],
      ],
    );
    assertEquals(
      (error as CharacterScopeError).message,
      "Conversion rejected: 3 unsupported characters.",
    );
  }
  assertEquals(
    converterFor({
      preset: "iso-843-type-1",
      outOfScopeBehavior: "reject",
    }).convert("ϝϳ", "greek", "transliteration"),
    "wj",
  );
});

test("strict repertoire rejection does not promise lossless conversion", () => {
  const bnf = converterFor({
    preset: "bnf-ancient",
    outOfScopeBehavior: "reject",
  });
  const markedNumeral = bnf.convertDetailed(
    "αʹ",
    "greek",
    "transliteration",
  );
  assertEquals(markedNumeral.output, "á");
  assertEquals(markedNumeral.diagnostics, []);
  assertEquals(markedNumeral.lossy, true);
  assertEquals(markedNumeral.losses.length > 0, true);
});

test("options prepared with characters convert as the options themselves", () => {
  const texts = ["ἄνθρωπος", "Ἀθῆναι καὶ Ῥώμη", "χάος ψυχή ϝάναξ"];
  const own: ConversionOptions = {
    transliteration: { chi: "kh", longVowels: "circumflex" },
  };
  for (
    const options of [
      { ...own, characters: {} },
      { ...own, characters: { exclude: ["digamma"] } },
      { preset: "sbl-general", ...own, characters: { scope: "preset" } },
      { preset: "sbl-general", characters: { scope: "preset" } },
    ] as ConversionOptions[]
  ) {
    const prepared = prepareOptions(options);
    for (const text of texts) {
      // The same output, losses, positions, and diagnostics.
      assertEquals(
        convertDetailed(text, "greek", "transliteration", prepared),
        convertDetailed(text, "greek", "transliteration", options),
      );
      assertEquals(
        reencode(text, "greek", prepared),
        reencode(text, "greek", options),
      );
    }
  }
});

test("character options are checked where they are given", () => {
  // Anything but an object of options is refused.
  for (const characters of [null, [], 3]) {
    assertThrows(
      () =>
        convert("χάος", "greek", "transliteration", {
          characters,
        } as unknown as ConversionOptions),
      TypeError,
      "Expected character options to be an object",
    );
  }
  // The scope of a preset needs a preset.
  assertThrows(
    () =>
      convert("χάος", "greek", "transliteration", {
        characters: { scope: "preset" },
      }),
    OptionError,
    'characters.scope "preset" holds the text to the characters of the preset of the options, which name none.',
  );
  // They apply to reading and writing alike, and not as source.
  assertThrows(
    () =>
      convert("χάος", "greek", "transliteration", {
        source: { characters: {} },
      } as unknown as ConversionOptions),
    OptionError,
    "Character options apply to reading and writing alike: give them at the top level of the options, not as source.characters.",
  );
  // Prepared options of another copy of the library, which this copy cannot
  // read: the error says so.
  const foreign = Object.freeze(
    Object.assign(Object.create({}), {
      [Symbol.for("@humanities/greek-conversion/prepared")]: "sbl-general",
    }),
  );
  assertThrows(
    () => convert("χάος", "greek", "transliteration", foreign),
    TypeError,
    'Expected conversion options, received prepared options of another copy of the library, or a wrapper of them: prepare them with this copy\'s prepareOptions(), or name the preset instead, as in { preset: "sbl-general" }.',
  );
});

test("the options of a preset's scope remain overridable", () => {
  const options = {
    preset: "bnf-ancient",
    characters: { scope: "preset" },
  } as const;
  assertEquals(convert("ϙ", "greek", "transliteration", options), "q");
  assertEquals(
    convert("ϙ", "greek", "transliteration", {
      ...options,
      transliteration: { archaicKoppa: "k-dot-below" },
    }),
    "ḳ",
  );
});

test("custom characters remain explicit preset extensions", () => {
  const converter = converterFor({ preset: "perseus", characters: [SAN] });
  const result = converter.convertDetailed("ϻϝ", "greek", "beta-code");

  assertEquals(result.output, "#9ϝ");
  assertEquals(
    result.diagnostics.map(({ character }) => character),
    ["digamma"],
  );
});

test("aliases receive the semantics of their built-in letter", () => {
  const converter = converterFor({
    aliases: [{
      letter: "theta",
      format: "transliteration",
      spellings: ["þ"],
    }],
  });

  assertEquals(
    converter.convert("þeos", "transliteration", "greek"),
    "θεος",
  );
  assertEquals(
    converter.convert("þeos", "transliteration", "beta-code"),
    "qeos",
  );
});

test("custom characters map directly without acquiring Greek rules", () => {
  const converter = converterFor({ characters: [SAN] });

  assertEquals(converter.convert("ϻ", "greek", "beta-code"), "#9");
  assertEquals(
    converter.convert("*#9", "beta-code", "transliteration"),
    "Š",
  );
  assertEquals(converter.convert("š", "transliteration", "greek"), "ϻ");
  assertEquals(
    converter.convert("ϻ", "greek", "transliteration"),
    "š",
  );

  const detailed = converter.convertDetailed(
    "Ϻϻ",
    "greek",
    "transliteration",
  );
  assertEquals(detailed.output, "Šš");
  assertEquals(detailed.lossy, false);
  assertEquals(detailed.losses, []);
  assertEquals(detailed.diagnostics, []);
});

test("custom Beta Code spellings ignore ASCII case", () => {
  const converter = converterFor({
    characters: [{
      id: "custom",
      forms: {
        greek: { lowercase: "ꙗ", uppercase: "Ꙗ" },
        "beta-code": { lowercase: "x9", uppercase: "*x9" },
        transliteration: { lowercase: "x̣", uppercase: "X̣" },
      },
      override: true,
    }],
  });

  assertEquals(converter.convert("X9", "beta-code", "greek"), "ꙗ");
  assertEquals(converter.convert("*X9", "beta-code", "greek"), "Ꙗ");
});

test("character exclusions preserve source-format spelling", () => {
  const converter = converterFor({ exclude: ["stigma"] });

  assertEquals(
    converter.convert("αϛβ", "greek", "transliteration"),
    "aϛb",
  );
  assertEquals(
    converter.convert("a#2b", "beta-code", "greek"),
    "α#2β",
  );
  // The code of the stigma is text in Greek, which Beta Code writes as such
  // (`a%1012b`): the conversion does not convert back, and says so.
  assertEquals(
    converter.convertDetailed("a#2b", "beta-code", "greek").losses.map((
      { code, index },
    ) => [code, index]),
    [["unrepresented-literal", 1]],
  );

  const detailed = converter.convertDetailed(
    "ἀϛβ",
    "greek",
    "transliteration",
  );
  assertEquals(detailed.lossy, false);
  assertEquals(detailed.diagnostics, [{
    code: "out-of-scope-character",
    index: 1,
    offset: 1,
    length: 1,
    character: "stigma",
    message:
      "Character stigma is outside the scope of the character options and was preserved literally.",
  }]);
});

test("an excluded letter keeps its spelling in its word", () => {
  const sigma = converterFor({ exclude: ["sigma"] });

  // Written alone, the medial sigma of σῶμα became final (#68).
  assertNfcEquals(sigma.convert("λόγος σῶμα", "greek", "greek"), "λόγος σῶμα");
  assertNfcEquals(
    sigma.convert("λόγος σῶμα", "greek", "transliteration"),
    "lógoς σō̃ma",
  );
  assertNfcEquals(
    sigma.convert("λόγος σῶμα", "greek", "beta-code"),
    "lo/goς σw=ma",
  );
  assertNfcEquals(sigma.convert("λόγοϲ ϲῶμα", "greek", "greek"), "λόγοϲ ϲῶμα");
  const spans = sigma.convertDetailed("λόγος σῶμα", "greek", "transliteration")
    .spans.slice(4, 8).map(({ inputStart, outputStart, outputEnd }) => [
      inputStart,
      outputStart,
      outputEnd,
    ]);
  assertEquals(spans, [[4, 4, 5], [5, 5, 6], [6, 6, 7], [7, 7, 9]]);

  // A Beta Code mark is part of the letter, not a parenthesis to escape.
  assertNfcEquals(
    converterFor({ exclude: ["epsilon"] }).convert(
      "w(s e)pole/mhsan",
      "beta-code",
      "beta-code",
    ),
    "w(s e)pole/mhsan",
  );

  // A sigma whose shape the source does not note, lowercased, takes the
  // shape of its place in the whole source, beyond its word.
  for (const letterCase of ["lowercase", "title"] as const) {
    for (
      const text of ["‘Ο ΛΟΓΟΣ’ ΚΑΙ", "‘ΛΟΓΟΣ’ ΕΓΩ", "ΕΧΟΥΣ’ ΕΓΩ", "ΛΟΓΟΣ ΚΑΙ"]
    ) {
      const options = { text: { letterCase } };
      assertNfcEquals(
        sigma.convert(text, "greek", "greek", options),
        convert(text, "greek", "greek", options),
        `${letterCase}: ${text}`,
      );
    }
  }

  // Beta Code is written in its canonical spelling: the betaCode options only
  // say how the converted text is written, and no reader needs them.
  assertNfcEquals(
    sigma.convert("lo/gos", "beta-code", "greek", {
      betaCode: { case: "uppercase" },
    }),
    "λόγοs",
  );
  assertNfcEquals(
    converterFor({ preset: "tlg-core", exclude: ["sigma"] }).convert(
      "LO/GOS",
      "beta-code",
      "greek",
    ),
    "λόγοs",
  );
  // A yot kept from Beta Code is written #401, as the other letters with a
  // TLG code are kept as their codes, and reported lost: Greek reads the
  // code back as text.
  for (
    const configuration of [
      { exclude: ["yot"] },
      { preset: "perseus" },
    ] as const
  ) {
    const kept = converterFor(configuration).convertDetailed(
      "#401a",
      "beta-code",
      "greek",
    );
    assertNfcEquals(kept.output, "#401α", JSON.stringify(configuration));
    assertEquals(kept.lossy, true, JSON.stringify(configuration));
  }
  // `j` is a final sigma, which keeps its shape when sigma is excluded.
  assertNfcEquals(sigma.convert("ja", "beta-code", "greek"), "s2α");
});

test("an excluded letter that does not convert back is reported lost", () => {
  // A kept letter is written as its source spells it: the case and marks
  // that the source format notes with characters of its own read back as
  // those characters.
  const alpha = converterFor({ exclude: ["alpha"] });
  const iso = converterFor({ preset: "iso-843-type-1", exclude: ["alpha"] });
  const decimal = { text: { numerals: "decimal" } } as const;
  const cases = [
    [alpha, "a)", "beta-code", "greek", {}, true],
    [alpha, "*a", "beta-code", "greek", {}, true],
    [alpha, "a/", "beta-code", "transliteration", {}, true],
    [iso, "1’a", "transliteration", "greek", {}, true],
    [iso, "1’a", "transliteration", "beta-code", {}, true],
    // Combining marks read back, and Greek letters in Beta Code.
    [alpha, "ā", "transliteration", "greek", {}, false],
    [alpha, "ἀ", "greek", "beta-code", {}, false],
    [alpha, "ᾆω", "greek", "transliteration", decimal, false],
    // A letter whose marks the target reads apart, which makes a numeral of
    // the letters after it.
    [alpha, "ᾆωʹ", "greek", "transliteration", decimal, true],
  ] as const;
  for (const [converter, input, from, to, options, lossy] of cases) {
    const label = `${input}: ${from} → ${to}`;
    const result = converter.convertDetailed(input, from, to, options);
    assertEquals(result.lossy, lossy, label);
    if (lossy) {
      const kept = result.diagnostics[0].index;
      assertEquals(
        result.losses.some(({ code, index }) =>
          code === "unrepresented-literal" && index === kept
        ),
        true,
        label,
      );
    } else {
      assertEquals(
        converter.convert(result.output, to, from, options),
        converter.convert(input, from, from, options),
        label,
      );
    }
  }
});

test("an excluded letter of a transliteration is copied from the source", () => {
  const copy = (
    letter: string,
    input: string,
    configuration: { preset?: "bnf-ancient" | "ala-lc-modern-monotonic" } = {},
  ) =>
    converterFor({ ...configuration, exclude: [letter] }).convert(
      input,
      "transliteration",
      "greek",
    );

  // Marks that the transliteration options leave out stay: bnf-ancient omits
  // the quantity, and the defaults the coronis and the smooth breathing.
  assertNfcEquals(copy("alpha", "pā́n", { preset: "bnf-ancient" }), "πā́ν");
  assertNfcEquals(copy("alpha", "ka᾽gṓ"), "κa᾽γώ");
  assertNfcEquals(copy("omicron", "o̓"), "o̓");
  // The spelling its neighbours give it stays.
  assertNfcEquals(copy("gamma", "ángelos"), "ἄngελος");
  assertNfcEquals(copy("upsilon", "autós"), "αuτός");
  // The h of a rough diphthong, written before both vowels, goes with the
  // vowel that has the breathing, in its case.
  assertNfcEquals(copy("iota", "hoi"), "οhi");
  assertNfcEquals(copy("omicron", "hoi"), "oἱ");
  assertNfcEquals(copy("omicron", "Hoi"), "Oἱ");
  assertNfcEquals(copy("iota", "HOI"), "ΟHI");
  assertNfcEquals(copy("upsilon", "heurískō"), "εhuρίσκω");
  assertNfcEquals(copy("alpha", "ta̓hi"), "τa̓ἱ");
  assertNfcEquals(copy("iota", "ta̓hi"), "τἀhi");
  // A letter whose spelling it shares with a neighbour is written alone.
  assertNfcEquals(
    copy("pi", "bála", { preset: "ala-lc-modern-monotonic" }),
    "μpαλα",
  );
  assertNfcEquals(
    converterFor({ preset: "ala-lc-modern-monotonic", exclude: ["mu"] })
      .convert(
        "bála",
        "transliteration",
        "greek",
        { text: { letterCase: "title" } },
      ),
    "Mπαλα",
  );
});

test("the options of the converted text do not reach an excluded letter", () => {
  const omega = converterFor({ exclude: ["omega"] });
  const cases: Array<[ConversionOptions, Format, string]> = [
    [{ diacritics: { all: "remove" } }, "transliteration", "tῷ"],
    [{ diacritics: { iotaSubscript: "remove" } }, "beta-code", "tῷ"],
    [{ greek: { accentuation: "monotonic" } }, "greek", "τῷ"],
    [{ greek: { iotaSubscript: "adscript" } }, "beta-code", "tῷ"],
    [{ greek: { iotaSubscript: "adscript" } }, "transliteration", "tῷ"],
    [{ greek: { composition: "decomposed" } }, "transliteration", "tῷ"],
    [{ preset: "sbl-general" }, "transliteration", "tῷ"],
  ];
  for (const [options, to, expected] of cases) {
    assertNfcEquals(omega.convert("τῷ", "greek", to, options), expected);
  }

  const detailed = omega.convertDetailed("τῷ", "greek", "greek", {
    diacritics: { all: "remove" },
  });
  assertNfcEquals(detailed.output, "τῷ");
  assertEquals(detailed.lossy, false);
  assertEquals(detailed.diagnostics.length, 1);
  // Read back as a letter and its marks, the kept letter is retained.
  for (const options of [{}, { diacritics: { all: "remove" } }] as const) {
    const result = omega.convertDetailed(
      "τῷ",
      "greek",
      "transliteration",
      options,
    );
    assertNfcEquals(result.output, "tῷ");
    assertEquals(result.lossy, false);
  }
  assertEquals(
    omega.convertDetailed("τῷ", "greek", "transliteration", {
      text: { letterCase: "uppercase" },
    }).losses.map(({ code }) => code),
    ["changed-case"],
  );

  // The Unicode form of Greek output applies to the whole output.
  const alpha = converterFor({ exclude: ["alpha"] });
  assertEquals(
    alpha.convert("βά", "greek", "greek", { greek: { acute: "tonos" } }),
    "β\u03AC",
  );
  assertEquals(
    alpha.convert("βά", "greek", "greek", { greek: { acute: "oxia" } }),
    "β\u1F71",
  );
  assertEquals(
    alpha.convert("βά", "greek", "greek", {
      greek: { composition: "decomposed" },
    }),
    "β\u03B1\u0301",
  );
});

test("the transformations of the whole text reach an excluded letter", () => {
  const sigma = converterFor({ exclude: ["sigma"] });
  const title = { text: { letterCase: "title" } } as const;

  assertNfcEquals(
    sigma.convert("σῶμα λόγος", "greek", "greek", title),
    "Σῶμα Λόγος",
  );
  assertNfcEquals(
    sigma.convert("λόγος σῶμα", "greek", "transliteration", title),
    "Lógoς Σō̃ma",
  );
  assertNfcEquals(
    sigma.convert("lo/gos sw=ma", "beta-code", "greek", title),
    "Λόγοs *sῶμα",
  );
  assertNfcEquals(
    sigma.convert("λόγος σῶμα", "greek", "greek", {
      text: { letterCase: "uppercase" },
    }),
    "ΛΟΓΟΣ ΣΩΜΑ",
  );
  const omega = converterFor({ exclude: ["omega"] });
  assertNfcEquals(
    omega.convert("τῷ λόγῳ", "greek", "transliteration", title),
    "Tῷ Lógῳ",
  );
  assertNfcEquals(
    omega.convert("Τῼ͂", "greek", "transliteration", {
      text: { letterCase: "lowercase" },
    }),
    "tῷ",
  );
  assertNfcEquals(
    converterFor({ preset: "perseus" }).convert("ϝάναξ", "greek", "greek", {
      text: { letterCase: "title" },
    }),
    "Ϝάναξ",
  );
  assertNfcEquals(
    converterFor({ preset: "iso-843-type-1" }).convert(
      "ϛ λόγος",
      "greek",
      "transliteration",
      { text: { letterCase: "uppercase" } },
    ),
    "Ϛ LÓGOS",
  );
  // A transliteration copied from the source takes the case of its letter.
  assertNfcEquals(
    sigma.convert("lógos sō̃ma", "transliteration", "greek", title),
    "Λόγοs Sῶμα",
  );
  assertNfcEquals(
    sigma.convert("lógos sō̃ma", "transliteration", "greek", {
      text: { letterCase: "uppercase" },
    }),
    "ΛΟΓΟS SΩΜΑ",
  );
  const theta = converterFor({ exclude: ["theta"] });
  assertNfcEquals(
    theta.convert("Thoukydídēs", "transliteration", "greek", {
      text: { letterCase: "lowercase" },
    }),
    "thουκυδίδης",
  );
  assertNfcEquals(
    theta.convert("Thoukydídēs", "transliteration", "greek", {
      text: { letterCase: "uppercase" },
    }),
    "THΟΥΚΥΔΙΔΗΣ",
  );
  assertNfcEquals(
    sigma.convert(" λόγος \n\t σῶμα ", "greek", "greek", {
      text: { whitespace: "collapse" },
    }),
    "λόγος σῶμα",
  );

  // A numeral is written as one number, its excluded letters included.
  const stigma = converterFor({ exclude: ["stigma"] });
  const decimal = { text: { numerals: "decimal" } } as const;
  assertNfcEquals(
    stigma.convert("ϛʹ ιϛʹ ΙϚʹ αϛ", "greek", "transliteration", decimal),
    "6 16 16 aϛ",
  );
  const detailed = stigma.convertDetailed(
    "ιϛʹ",
    "greek",
    "transliteration",
    decimal,
  );
  assertNfcEquals(detailed.output, "16");
  assertEquals(
    detailed.diagnostics.map(({ index, character, message }) => [
      index,
      character,
      message,
    ]),
    [[
      1,
      "stigma",
      "Character stigma is outside the scope of the character options and was written in a decimal numeral.",
    ]],
  );
  // Its spans and losses are those of the same conversion without exclusion.
  const plain = converterFor().convertDetailed(
    "ιϛʹ α",
    "greek",
    "transliteration",
    decimal,
  );
  const excluded = stigma.convertDetailed(
    "ιϛʹ α",
    "greek",
    "transliteration",
    decimal,
  );
  assertEquals(excluded.spans, plain.spans);
  assertEquals(excluded.losses, plain.losses);
  let error: unknown;
  try {
    converterFor({ exclude: ["stigma"], outOfScopeBehavior: "reject" })
      .convert("ϛʹ", "greek", "transliteration", decimal);
  } catch (caught) {
    error = caught;
  }
  assertEquals(error instanceof CharacterScopeError, true);
});

test("the letters around an excluded letter keep their place in its word", () => {
  const omicron = converterFor({ exclude: ["omicron"] });

  // A literal ended the word: σο gave ςο, and title case capitalized every
  // letter after the omicron.
  assertNfcEquals(
    omicron.convert("σο λόγος οἱ", "greek", "greek"),
    "σο λόγος οἱ",
  );
  assertNfcEquals(
    omicron.convert("λόγος", "greek", "greek", {
      text: { letterCase: "title" },
    }),
    "Λόγος",
  );
  assertNfcEquals(
    omicron.convert("λόγος οἱ", "greek", "transliteration", {
      text: { letterCase: "title" },
    }),
    "Lόgοs Οhi",
  );

  // A capital next to a kept capital is among capitals.
  assertNfcEquals(
    converterFor({ exclude: ["epsilon"] }).convert(
      "ΘΕΟΣ",
      "greek",
      "transliteration",
    ),
    "THΕOS",
  );
  assertNfcEquals(
    converterFor({ exclude: ["tau"] }).convert("Τῌ", "greek", "greek", {
      greek: { iotaSubscript: "capital-adscript" },
    }),
    "ΤΗΙ",
  );

  // A numeral cannot start inside a word.
  const alpha = converterFor({ exclude: ["alpha"] });
  assertNfcEquals(
    alpha.convert("αιʹ ͵α", "greek", "transliteration", {
      text: { numerals: "decimal" },
    }),
    "αiʹ 1000",
  );
  // The syllables of a word with an excluded letter cannot be counted: under
  // monotonic accentuation, it keeps its accent.
  assertNfcEquals(
    alpha.convert("καὶ θεοῦ", "greek", "greek", {
      greek: { accentuation: "monotonic" },
    }),
    "καί θεού",
  );
});

test("excluding a letter leaves Greek and Beta Code written again unchanged", () => {
  const text = "Θουκυδίδης Ἀθηναῖος ξυνέγραψε τὸν πόλεμον, ὡς ἐπολέμησαν " +
    "ῥᾳδίως ἔχουσ’ ἐγώ ‘λόγος’ ϲῶμαϲ ιϛʹ ΙΣΤʹ ͵αστʹ";
  const letters = [
    "alpha",
    "beta",
    "gamma",
    "delta",
    "epsilon",
    "zeta",
    "eta",
    "theta",
    "iota",
    "kappa",
    "lambda",
    "mu",
    "nu",
    "xi",
    "omicron",
    "pi",
    "rho",
    "sigma",
    "tau",
    "upsilon",
    "phi",
    "chi",
    "psi",
    "omega",
    "stigma",
  ];
  for (const format of ["greek", "beta-code"] as const) {
    const source = convert(text, "greek", format);
    for (
      const letterCase of [
        "preserve",
        "title",
        "uppercase",
        "lowercase",
      ] as const
    ) {
      for (const numerals of ["alphabetic", "decimal"] as const) {
        const options = { text: { letterCase, numerals } };
        const expected = convert(source, format, format, options);
        for (const letter of letters) {
          assertEquals(
            converterFor({ exclude: [letter] }).convert(
              source,
              format,
              format,
              options,
            ),
            expected,
            `${format}, ${letterCase}, ${numerals}, without ${letter}`,
          );
        }
      }
    }
  }
});

test("allow-lists apply to built-in and custom characters", () => {
  const converter = converterFor({
    characters: [SAN],
    repertoire: ["alpha", "beta"],
  });

  assertEquals(
    converter.convert("αϻγβ", "greek", "transliteration"),
    "aϻγb",
  );
  assertEquals(
    converter.convertDetailed("αϻγβ", "greek", "transliteration")
      .diagnostics.map(({ character }) => character),
    ["san", "gamma"],
  );
});

test("converter construction rejects ambiguous registries", () => {
  let message = "";
  try {
    converterFor({
      characters: [{
        id: "conflicting-a",
        forms: {
          greek: { lowercase: "ꙗ" },
          "beta-code": { lowercase: "~9" },
          transliteration: { lowercase: "a" },
        },
      }],
    });
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }

  assertEquals(
    message,
    "transliteration spelling a already has a meaning; set override to true to replace it.",
  );
});

test("a custom character named as a built-in letter points to the aliases", () => {
  const definition = (id: string) => ({
    id,
    forms: {
      greek: { lowercase: "ꙗ" },
      "beta-code": { lowercase: "~9" },
      transliteration: { lowercase: "ꙗ" },
    },
  });
  const builtIn = assertThrows(
    () => converterFor({ characters: [definition("yot")] }),
    OptionError,
    "Custom character identifier yot names a built-in letter: give its " +
      "spellings in characters.aliases, or name the character otherwise.",
  );
  assertEquals(
    [builtIn.path, builtIn.received, builtIn.accepted],
    ["characters.custom[0].id", "yot", []],
  );
  const duplicate = assertThrows(
    () => converterFor({ characters: [definition("ja"), definition("ja")] }),
    OptionError,
    "Duplicate character identifier: ja.",
  );
  assertEquals(duplicate.path, "characters.custom[1].id");
});

test("an unusable character definition names its place", () => {
  // A value of the right type that cannot be used is an OptionError, whose
  // path names it, as an unknown value at the same place is.
  const failure = (definitions: object) =>
    assertThrows(() => converterFor(definitions), OptionError);
  const forms = (greek: string, upper?: string) => ({
    greek: { lowercase: greek, uppercase: upper },
    "beta-code": { lowercase: "~9" },
    transliteration: { lowercase: "ꙗ" },
  });
  assertEquals(
    failure({ aliases: [{ letter: "alpha", format: "greek", spellings: [] }] })
      .path,
    "characters.aliases[0].spellings",
  );
  assertEquals(
    failure({ characters: [{ id: "ja", forms: forms("") }] }).path,
    "characters.custom[0].forms.greek.lowercase",
  );
  assertEquals(
    failure({ characters: [{ id: "", forms: forms("ꙗ") }] }).path,
    "characters.custom[0].id",
  );
  const ambiguous = failure({
    aliases: [{ letter: "alpha", format: "greek", spellings: ["ꙗ"] }],
    characters: [{ id: "ja", forms: forms("ꙗ") }],
  });
  assertEquals(
    [ambiguous.path, ambiguous.received],
    ["characters.custom[0].forms.greek.lowercase", "ꙗ"],
  );
  const taken = failure({ characters: [{ id: "ja", forms: forms("ꙗ", "Α") }] });
  assertEquals(
    [taken.path, taken.received],
    ["characters.custom[0].forms.greek.uppercase", "Α"],
  );
});

test("custom characters may be spelled outside the BMP", () => {
  // The readers must keep a surrogate pair as one literal, as Array.from()
  // does; otherwise this spelling would seem to have a meaning and require
  // override, and its sentinel would not be found again after parsing.
  const zero = "\u{1018A}"; // GREEK ZERO SIGN
  const converter = converterFor({
    characters: [{
      id: "zero",
      forms: {
        greek: { lowercase: zero },
        "beta-code": { lowercase: zero },
        transliteration: { lowercase: zero },
      },
    }],
  });

  for (
    const [source, from, to, output] of [
      [`${zero} ἄνθρωπος`, "greek", "transliteration", `${zero} ánthrōpos`],
      [`${zero} ἄνθρωπος`, "greek", "beta-code", `${zero} a)/nqrwpos`],
      [`${zero} a)/nqrwpos`, "beta-code", "greek", `${zero} ἄνθρωπος`],
      [`${zero} ánthrōpos`, "transliteration", "greek", `${zero} ἄνθρωπος`],
    ] as const
  ) {
    assertEquals(
      converter.convert(source, from, to).normalize("NFC"),
      output.normalize("NFC"),
    );
  }
});

test("spellings that a reader folds onto a letter already have a meaning", () => {
  // The Beta Code reader does not normalize and lowercases the Kelvin sign
  // to `k`, kappa; the Greek reader's NFD turns the ohm sign into omega.
  const neutral = "";
  const messageFor = (format: "greek" | "beta-code", spelling: string) => {
    try {
      converterFor({
        characters: [{
          id: "custom",
          forms: {
            greek: { lowercase: format === "greek" ? spelling : neutral },
            "beta-code": {
              lowercase: format === "beta-code" ? spelling : neutral,
            },
            transliteration: { lowercase: neutral },
          },
        }],
      });
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    return "accepted";
  };

  assertEquals(
    messageFor("beta-code", "K"),
    "beta-code spelling K already has a meaning; set override to true to replace it.",
  );
  assertEquals(
    messageFor("greek", "Ω"),
    "greek spelling Ω already has a meaning; set override to true to replace it.",
  );
});

test("converter configuration is copied before use", () => {
  const forms = {
    greek: { lowercase: "ϻ", uppercase: "Ϻ" },
    "beta-code": { lowercase: "#9", uppercase: "*#9" },
    transliteration: { lowercase: "š", uppercase: "Š" },
  };
  const converter = converterFor({
    characters: [{ id: "san", forms, override: true }],
  });
  forms.transliteration.lowercase = "changed";

  assertEquals(converter.convert("ϻ", "greek", "transliteration"), "š");
});

test("a letter kept from a sign for several letters is written alone", () => {
  // Each letter of `ϗ`, `ȣ`, or a stigma read as `στ` is written alone, not
  // as the whole sign.
  assertNfcEquals(
    converterFor({ exclude: ["kappa"] }).convert(
      "ϗ τοῦ",
      "greek",
      "beta-code",
    ),
    "κai tou=",
  );
  assertNfcEquals(
    converterFor({ exclude: ["iota"] }).convert(
      "ϗ́ τοῦ",
      "greek",
      "transliteration",
    ),
    "kaί toũ",
  );
  assertNfcEquals(
    converterFor({ exclude: ["iota"] }).convert(
      "#1532/",
      "beta-code",
      "transliteration",
    ),
    "kai/",
  );
  assertNfcEquals(
    converterFor({ exclude: ["upsilon"] }).convert(
      "ȣ̓κ",
      "greek",
      "transliteration",
    ),
    "oὐk",
  );
  assertNfcEquals(
    converterFor({ exclude: ["tau"] }).convert(
      "ἐϛὶ",
      "greek",
      "transliteration",
      { greek: { stigma: "ligature" } },
    ),
    "esτì",
  );
});

test("a letter kept from an overlined run of Beta Code keeps its overline", () => {
  // The `<` and `>` of the run belong to its first and last letters: a
  // letter kept alone is written in a run of its own.
  const iso = converterFor({ preset: "iso-843-type-1" });
  assertNfcEquals(
    iso.convert("<i#2>", "beta-code", "transliteration"),
    "i̅<#2>",
  );
  assertNfcEquals(
    iso.convert("<#2i>", "beta-code", "transliteration"),
    "<#2>i̅",
  );
  const stigma = converterFor({ exclude: ["stigma"] });
  assertEquals(
    stigma.convert("<a#2b>", "beta-code", "beta-code"),
    "<a><#2><b>",
  );
  // What it writes reads as the source does.
  assertEquals(
    stigma.convert("<a><#2><b>", "beta-code", "greek"),
    stigma.convert("<a#2b>", "beta-code", "greek"),
  );
});

test("a mark the reader does not know stays once after a kept letter", () => {
  // Unicode writes it in one cluster with the marks of the letter, whose
  // span in Greek it shared: the kept letter took it, and the literal of the
  // mark followed, so that each conversion doubled it.
  const noAlpha = converterFor({ exclude: ["alpha"] });
  for (
    const [target, expected] of [
      ["greek", "ἅ̇ιδης"],
      ["beta-code", "ἅ̇idhs"],
      ["transliteration", "ἅ̇idēs"],
    ] as const
  ) {
    assertNfcEquals(noAlpha.convert("ἅ̇ιδης", "greek", target), expected);
  }
  const dots = (text: string) =>
    text.normalize("NFD").split("\u0307").length - 1;
  for (
    const [text, options] of [
      ["ἀ̇́ ᾅ̇", {}],
      ["Ἅ̇ιδης", { text: { letterCase: "uppercase" } }],
      ["ἅ̇ιδης", { text: { letterCase: "title" } }],
      ["Ἅ̇ιδης", { text: { letterCase: "lowercase" } }],
    ] as const
  ) {
    const output = noAlpha.convert(text, "greek", "greek", options);
    assertEquals(dots(output), dots(text));
    assertEquals(noAlpha.convert(output, "greek", "greek", options), output);
  }
  // Nothing is reported lost.
  assertEquals(
    noAlpha.convertDetailed("ἅ̇ιδης", "greek", "greek").lossy,
    false,
  );
});

test("a spacing breathing stays apart from a kept capital", () => {
  // A capital kept out of scope is a literal, whose letter no rule reads:
  // the writer keeps a sign before it apart, as before a capital that could
  // take it, so that the sign does not join it when read again: a spacing
  // breathing, or the spacing tonos `΄`.
  const zwnj = "\u200C";
  const noAlpha = converterFor({ exclude: ["alpha"] });
  const upper = { text: { letterCase: "uppercase" } } as const;
  for (
    const [text, format] of [
      ["῾ά λόγος", "greek"],
      ["΄ά λόγος", "greek"],
      ["%31a/ lo/gos", "beta-code"],
      ["῾á lógos", "transliteration"],
    ] as const
  ) {
    const output = noAlpha.convert(text, format, format, upper);
    assertEquals(output.includes(zwnj), true);
    assertEquals(noAlpha.convert(output, format, format, upper), output);
  }
  assertNfcEquals(
    converterFor({ exclude: ["rho"] }).convert(
      "῾ρόδος",
      "greek",
      "greek",
      upper,
    ),
    `῾${zwnj}ΡΟΔΟΣ`,
  );
});

test("an alias keeps its case for the reader, which reports a change", () => {
  // The case of the whole text is the writer's: an alias in capitals reaches
  // the reader as a capital, as the letter it stands for would.
  const converter = converterFor({
    aliases: [
      {
        letter: "theta",
        format: "transliteration",
        spellings: ["Þ"],
        uppercase: true,
      },
      { letter: "digamma", format: "greek", spellings: ["𝟊"], uppercase: true },
    ],
  });
  for (const letterCase of ["lowercase", "uppercase", "title"] as const) {
    const options = { text: { letterCase } };
    for (
      const [alias, letter, from, to] of [
        ["Þa", "Tha", "transliteration", "greek"],
        ["𝟊ἄναξ", "Ϝἄναξ", "greek", "transliteration"],
      ] as const
    ) {
      const expected = convertDetailed(letter, from, to, options);
      const result = converter.convertDetailed(alias, from, to, options);
      assertEquals(result.output, expected.output, alias);
      assertEquals(
        result.losses.map(({ code }) => code),
        expected.losses.map(({ code }) => code),
        `${alias} ${letterCase}`,
      );
    }
  }
});

test("a spacing sign before a kept consonant needs no non-joiner", () => {
  // No reader joins the sign to a consonant other than rho: written as it
  // is, it converts back; before a vowel the non-joiner keeps it apart.
  const iso = converterFor({ preset: "iso-843-type-1" });
  for (const text of ["΄Ϡ", "῾Ϡ", "᾿Ϛ"]) {
    for (const to of ["transliteration", "greek"] as const) {
      const result = iso.convertDetailed(text, "greek", to);
      assertEquals(result.output.includes("\u200C"), false, `${text} ${to}`);
      assertEquals(result.lossy, false);
      assertEquals(iso.convert(result.output, to, "greek"), text);
    }
  }
  // Nor before a kept vowel or rho that the sign does not suit.
  for (
    const [text, letter] of [["῏Ε", "epsilon"], ["΄Ρ", "rho"]] as const
  ) {
    const output = converterFor({ exclude: [letter] }).convert(
      text,
      "greek",
      "transliteration",
    );
    assertEquals(output, text);
  }
  // `῾ά` in capitals, with alpha out of scope (character extensions).
  const capitals = converterFor({ exclude: ["alpha"] }).convert(
    "῾ά",
    "greek",
    "greek",
    { text: { letterCase: "uppercase" } },
  );
  assertEquals(capitals.includes("\u200C"), true, capitals);
});

test("a letter kept as its Beta Code is no digit beside a numeral", () => {
  // Its code may end with a digit; the numeral before it is written as a
  // number of its own, and the kept letter alone is reported.
  for (
    const [text, letter, output] of [
      ["a##2", "stigma", "1#2"],
      ["a#s1", "sigma", "1s1"],
    ] as const
  ) {
    const result = converterFor({ exclude: [letter] }).convertDetailed(
      text,
      "beta-code",
      "transliteration",
      { text: { numerals: "decimal" } },
    );
    assertEquals(result.output, output);
    assertEquals(
      result.diagnostics.map(({ code, index }) => [code, index]),
      [["out-of-scope-character", 2]],
    );
  }
});
