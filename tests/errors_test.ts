import { test } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { assertEquals, assertThrows } from "./assertions.ts";
import {
  CONVERSION_OPTION_VALUES,
  convert,
  convertDetailed,
  DEFAULT_CONVERSION_OPTIONS,
  FORMATS,
  getPresetMetadata,
  getPresetOptions,
  OptionError,
  prepareOptions,
  reencode,
  resolveConversionOptions,
} from "../src/mod.ts";
import { encode, parse } from "../src/document.ts";
import { converterFor } from "./characters.ts";

/** The end of the message for a preset that nothing resembles. */
const PRESETS =
  'expected one of "ala-lc-ancient", "ala-lc-modern-monotonic", "ala-lc-modern-polytonic", "bnf-ancient", "iso-843-type-1", "iso-843-type-2", "perseus", "sbl-general", "tlg-core".';

test("rejects an unknown format with a RangeError", () => {
  const unknown = "latin" as never;
  for (
    const run of [
      () => convert("ἄνθρωπος", "greek", unknown),
      () => convert("abc", unknown, "greek"),
      () => convertDetailed("ἄνθρωπος", unknown, "greek"),
      () => parse("abc", unknown),
      () => encode([], unknown),
      () => converterFor().convert("ἄνθρωπος", "greek", unknown),
      () => converterFor().convertDetailed("ἄνθρωπος", unknown, "greek"),
    ]
  ) {
    const error = assertThrows(run, RangeError);
    assertEquals(
      error.message,
      'Unknown format: latin; expected one of "greek", "beta-code", "transliteration".',
    );
  }
  assertEquals([...FORMATS], ["greek", "beta-code", "transliteration"]);
  // A value that is not a string is shown as such, whatever it would give
  // as a string, and a value that JSON does not write as what it is: never
  // the engine's TypeError.
  const cycle: unknown[] = [];
  cycle.push(cycle);
  for (
    const [format, shown] of [
      [null, "null"],
      [3, "3"],
      [NaN, "NaN"],
      [["greek"], '["greek"]'],
      [10n, "a bigint"],
      [Symbol("greek"), "a symbol"],
      [cycle, "an object"],
    ] as const
  ) {
    for (
      const run of [
        () => convert("ἄνθρωπος", "greek", format as never),
        () => reencode("ἄνθρωπος", format as never),
        () => encode([], format as never),
      ]
    ) {
      assertEquals(
        assertThrows(run, RangeError).message,
        `Unknown format: ${shown}, which is not a string; expected one of "greek", "beta-code", "transliteration".`,
      );
    }
  }
  // An object whose JSON would fill the message, which may hold what the
  // caller would not log (`process`, with its environment), and a revoked
  // proxy, which no question about it answers.
  const big = Object.fromEntries(
    Array.from({ length: 50 }, (_, index) => [`key${index}`, "secret"]),
  );
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  for (const format of [big, proxy, [JSON.stringify(big)]]) {
    const error = assertThrows(
      () => convert("ἄνθρωπος", "greek", format as never),
      RangeError,
    );
    assertEquals(error.message.startsWith("Unknown format: an object, "), true);
    assertEquals(error.message.includes("secret"), false);
  }
  // An object, a reader perhaps, even without a prototype.
  assertEquals(
    assertThrows(
      () => convert("ἄνθρωπος", Object.create(null), "greek"),
      RangeError,
    ).message,
    'Unknown format: {}, which is not a string; readers and writers go to "@humanities/greek-conversion/core"',
  );
});

test("rejects non-string input with a TypeError", () => {
  for (
    const [input, received] of [
      [null, "null"],
      [undefined, "undefined"],
      [123, "number"],
      [["α"], "object"],
    ] as const
  ) {
    const error = assertThrows(
      () => convert(input as never, "greek", "beta-code"),
      TypeError,
    );
    assertEquals(
      error.message,
      `Expected a string to convert, received ${received}.`,
    );
  }
  assertThrows(() => parse(null as never, "greek"), TypeError);
  assertThrows(
    () => converterFor().convert(1 as never, "greek", "beta-code"),
    TypeError,
  );
});

test("rejects unknown option keys instead of ignoring them", () => {
  assertEquals(
    assertThrows(
      () => resolveConversionOptions({ foo: true } as never),
      RangeError,
    ).message,
    "Unknown conversion option: foo",
  );
  assertEquals(
    assertThrows(
      () =>
        convert("ἄνθρωπος", "greek", "transliteration", {
          transliteration: { etaa: "ī" } as never,
        }),
      RangeError,
    ).message,
    "Unknown conversion option: transliteration.etaa",
  );
});

test("option errors are OptionErrors that locate the option", () => {
  const unknownKey = assertThrows(
    () => resolveConversionOptions({ text: { foo: "bar" } } as never),
    OptionError,
  );
  assertEquals(unknownKey instanceof RangeError, true);
  assertEquals(unknownKey.name, "OptionError");
  assertEquals(unknownKey.path, "text.foo");
  assertEquals(unknownKey.received, undefined);
  assertEquals(unknownKey.accepted, [
    "letterCase",
    "whitespace",
    "numerals",
  ]);
  assertEquals(unknownKey.replacement, undefined);

  const badValue = assertThrows(
    () => resolveConversionOptions({ greek: { sigma: "nope" } } as never),
    OptionError,
  );
  assertEquals(badValue.path, "greek.sigma");
  assertEquals(badValue.received, "nope");
  assertEquals(badValue.accepted, ["preserve", "standard", "lunate"]);

  const badPreset = assertThrows(
    () => convert("α", "greek", "beta-code", { preset: "nope" } as never),
    OptionError,
  );
  assertEquals(badPreset.path, "preset");
  assertEquals(badPreset.received, "nope");
  assertEquals(badPreset.accepted.includes("sbl-general"), true);
  // A preset removed before 1.0.0 says what to do instead; nothing replaces
  // it, since the defaults write what it wrote.
  const removed = assertThrows(
    () =>
      convert(
        "α",
        "greek",
        "transliteration",
        { preset: "sbl-academic" } as never,
      ),
    OptionError,
  );
  assertEquals(removed.path, "preset");
  assertEquals(removed.replacement, undefined);
  assertEquals(
    removed.message.startsWith(
      "Unknown conversion preset: sbl-academic (removed: the SBL Handbook defines no academic style for Greek",
    ),
    true,
  );
  assertEquals(
    convert("α", "greek", "transliteration", { preset: "sbl-general" }),
    "a",
  );
  // A preset split in two before 1.0.0 names both, and replaces it with
  // neither: the orthography of the text decides.
  const split = assertThrows(
    () =>
      convert(
        "α",
        "greek",
        "transliteration",
        { source: { preset: "ala-lc-modern" } } as never,
      ),
    OptionError,
  );
  assertEquals(split.path, "source.preset");
  assertEquals(split.replacement, undefined);
  assertEquals(
    split.message.includes(
      "use ala-lc-modern-monotonic or ala-lc-modern-polytonic",
    ),
    true,
  );
  // A preset renamed before 1.0.0 names its new name, as a source preset.
  const renamed = assertThrows(
    () =>
      convert(
        "α",
        "greek",
        "transliteration",
        { preset: "bnf-core" } as never,
      ),
    OptionError,
  );
  assertEquals(renamed.path, "preset");
  assertEquals(renamed.received, "bnf-core");
  assertEquals(renamed.replacement, "bnf-ancient");
  assertEquals(
    renamed.message,
    "Unknown conversion preset: bnf-core (bnf-core is now bnf-ancient)",
  );
  const renamedSource = assertThrows(
    () =>
      convert(
        "α",
        "greek",
        "transliteration",
        { source: { preset: "bnf-core" } } as never,
      ),
    OptionError,
  );
  assertEquals(renamedSource.path, "source.preset");
  assertEquals(renamedSource.replacement, "bnf-ancient");
  // A value renamed before 1.0.0 names its new spelling.
  const renamedValue = assertThrows(
    () =>
      convert(
        "αʹ",
        "greek",
        "transliteration",
        { transliteration: { keraia: "bnf" } } as never,
      ),
    OptionError,
  );
  assertEquals(renamedValue.path, "transliteration.keraia");
  assertEquals(renamedValue.received, "bnf");
  assertEquals(renamedValue.replacement, "acute-comma");
  assertEquals(
    renamedValue.message,
    'Invalid value for transliteration.keraia: "bnf"; expected one of "greek", "acute-comma". "bnf" is now "acute-comma".',
  );
  for (
    const [old, current] of [["byzantine", "grave"], ["modern", "contextual"]]
  ) {
    const renamedKai = assertThrows(
      () =>
        convert("ϗ", "greek", "transliteration", {
          greek: { kaiAccent: old },
        } as never),
      OptionError,
    );
    assertEquals(renamedKai.path, "greek.kaiAccent");
    assertEquals(renamedKai.replacement, current);
  }
  for (
    const [key, current] of [
      ["questionMark", "semicolon"],
      ["anoTeleia", "middle-dot"],
    ]
  ) {
    const canonical = assertThrows(
      () =>
        convert("λόγος;", "greek", "greek", {
          greek: { [key]: "canonical" },
        } as never),
      OptionError,
    );
    assertEquals(canonical.path, `greek.${key}`);
    assertEquals(canonical.replacement, current);
  }
  // Removed with no value that writes the same: the error names the others.
  const system = assertThrows(
    () =>
      convert("λόγος", "greek", "greek", {
        greek: { acute: "system" },
      } as never),
    OptionError,
  );
  assertEquals(system.path, "greek.acute");
  assertEquals(system.replacement, undefined);
  assertEquals(
    system.message,
    'Invalid value for greek.acute: "system"; expected one of "tonos", "oxia".',
  );

  const incompatible = assertThrows(
    () =>
      resolveConversionOptions({
        transliteration: {
          longVowels: "circumflex",
          circumflexAccent: "circumflex",
        },
      }),
    OptionError,
  );
  assertEquals(incompatible.path, "transliteration.longVowels");
  assertEquals(incompatible.received, "circumflex");
  assertEquals(incompatible.accepted, ["macron", "omit"]);
  assertEquals(Object.isFrozen(incompatible.accepted), true);
});

test("the grave of eta requires transliteration without accents", () => {
  // `ὲ` would be written `è`, the eta of `"grave-circumflex"`.
  const graveEta = { longVowels: "grave-circumflex" } as const;
  const error = assertThrows(
    () => resolveConversionOptions({ transliteration: graveEta }),
    OptionError,
  );
  assertEquals(error.path, "diacritics.accents");
  assertEquals(error.received, "preserve");
  assertEquals(error.accepted, ["remove"]);
  assertEquals(
    error.message,
    'transliteration.longVowels "grave-circumflex" requires ' +
      'diacritics.accents "remove": the length mark of eta would be written ' +
      "as the grave accent of epsilon.",
  );
  assertEquals(
    assertThrows(
      () =>
        convert("ὕλη", "greek", "transliteration", {
          source: { transliteration: graveEta },
        }),
      OptionError,
    ).path,
    "source.diacritics.accents",
  );
  // Removed accents, by their class or with every diacritic, a preset's
  // included.
  for (
    const options of [
      { transliteration: graveEta, diacritics: { accents: "remove" } },
      { transliteration: graveEta, diacritics: { all: "remove" } },
      { preset: "sbl-general", transliteration: graveEta },
    ] as const
  ) {
    assertEquals(
      resolveConversionOptions(options).transliteration.longVowels,
      "grave-circumflex",
    );
  }
});

test("the options of source are checked, with paths that start with source.", () => {
  const cases: Array<[unknown, string, unknown]> = [
    [{ source: { source: {} } }, "source.source", undefined],
    [{ source: { foo: 1 } }, "source.foo", undefined],
    [
      { source: { transliteration: { phi: "x" } } },
      "source.transliteration.phi",
      "x",
    ],
    [{ source: { preset: "nope" } }, "source.preset", "nope"],
    [
      {
        source: {
          transliteration: {
            longVowels: "circumflex",
            circumflexAccent: "circumflex",
          },
        },
      },
      "source.transliteration.longVowels",
      "circumflex",
    ],
  ];
  for (const [options, path, received] of cases) {
    const error = assertThrows(
      () => convert("α", "greek", "greek", options as never),
      OptionError,
    );
    assertEquals(error.path, path);
    assertEquals(error.received, received);
  }
  // A source has the keys of a conversion, without a source of its own.
  assertEquals(
    assertThrows(
      () => resolveConversionOptions({ source: { foo: 1 } } as never),
      OptionError,
    ).accepted.includes("source"),
    false,
  );
  const replaced = assertThrows(
    () =>
      resolveConversionOptions(
        { source: { orthography: { betaCodeCase: "uppercase" } } } as never,
      ),
    OptionError,
  );
  // The keys of rc.5 were never accepted in source: no replacement there.
  assertEquals(replaced.path, "source.orthography.betaCodeCase");
  assertEquals("replacement" in replaced, false);
  assertEquals(
    "replacement" in assertThrows(
      () =>
        resolveConversionOptions(
          { source: { orthography: { modernDigraphs: true } } } as never,
        ),
      OptionError,
    ),
    false,
  );
  assertEquals(
    assertThrows(
      () => resolveConversionOptions({ source: { preset: "nope" } } as never),
      OptionError,
    ).message,
    `Unknown conversion preset for source.preset: nope; ${PRESETS}`,
  );
  for (const source of ["sbl-general", null, []]) {
    assertThrows(
      () => resolveConversionOptions({ source } as never),
      TypeError,
    );
  }
  assertEquals(
    resolveConversionOptions({ source: undefined }),
    DEFAULT_CONVERSION_OPTIONS,
  );
  assertThrows(
    () => resolveConversionOptions({ source: { text: "lowercase" } } as never),
    TypeError,
  );
  // The resolved options are those that write the output.
  assertEquals(
    resolveConversionOptions({ source: { preset: "ala-lc-modern-monotonic" } }),
    DEFAULT_CONVERSION_OPTIONS,
  );
});

test("an OptionError has a replacement only when there is one", () => {
  // docs/stability.md: `replacement` is set only for keys and values that a
  // release candidate accepted, so `"replacement" in error` tells them apart.
  const unknown = assertThrows(
    () => resolveConversionOptions({ unknownKey: 1 } as never),
    OptionError,
  );
  assertEquals(Object.hasOwn(unknown, "replacement"), false);
  assertEquals("replacement" in unknown, false);

  const moved = assertThrows(
    () => resolveConversionOptions({ orthography: { eta: "i" } } as never),
    OptionError,
  );
  assertEquals(Object.hasOwn(moved, "replacement"), true);
  assertEquals(moved.replacement, "transliteration.eta");
});

test("names the current path of the options of 1.0.0-rc.5", () => {
  // `path` is the key `replacement` replaces: for an old group, its first key.
  const cases: [Record<string, unknown>, string, string][] = [
    [{ orthography: { eta: "i" } }, "orthography.eta", "transliteration.eta"],
    [{ orthography: { sigma: "lunate" } }, "orthography.sigma", "greek.sigma"],
    [
      { orthography: { numerals: "decimal" } },
      "orthography.numerals",
      "text.numerals",
    ],
    [
      { orthography: { betaCodeCase: "uppercase" } },
      "orthography.betaCodeCase",
      "betaCode.case",
    ],
    [{ unicode: { acute: "oxia" } }, "unicode.acute", "greek.acute"],
    [{ removeDiacritics: true }, "removeDiacritics", "diacritics.all"],
  ];
  for (const [options, path, replacement] of cases) {
    const error = assertThrows(
      () => resolveConversionOptions(options as never),
      OptionError,
    );
    assertEquals(error.path, path, JSON.stringify(options));
    assertEquals(error.received, undefined, JSON.stringify(options));
    assertEquals(error.replacement, replacement, JSON.stringify(options));
    assertEquals(error.message.includes(replacement), true, error.message);
  }
  // A key whose values bundled several rules has no one replacement: its
  // message names the keys, and `replacement` is not set (stability.md).
  const digraphs = assertThrows(
    () =>
      resolveConversionOptions(
        { orthography: { modernDigraphs: "ala-lc" } } as never,
      ),
    OptionError,
  );
  assertEquals(digraphs.path, "orthography.modernDigraphs");
  assertEquals("replacement" in digraphs, false);
  assertEquals(
    digraphs.message,
    "Unknown conversion option: orthography.modernDigraphs (removed: use " +
      "transliteration.muPi, transliteration.nuTau, and " +
      "transliteration.nasalGamma)",
  );
  assertEquals(
    assertThrows(
      () => resolveConversionOptions({ orthography: { eta: "i" } } as never),
      OptionError,
    ).message,
    "Unknown conversion option: orthography.eta (orthography.eta is now transliteration.eta)",
  );
  // A key of an old group that no release had is named without replacement,
  // like the group itself when it is empty; a key the group never had is not
  // given one either.
  for (
    const [options, path] of [
      [
        { orthography: { quantityTransliteration: "omit" } },
        "orthography.quantityTransliteration",
      ],
      [{ orthography: {} }, "orthography"],
      [{ orthography: "x" }, "orthography"],
      [
        { orthography: { composition: "decomposed" } },
        "orthography.composition",
      ],
      [{ unicode: { eta: "i" } }, "unicode.eta"],
    ] as const
  ) {
    const error = assertThrows(
      () => resolveConversionOptions(options as never),
      OptionError,
    );
    assertEquals(error.path, path, JSON.stringify(options));
    assertEquals(error.replacement, undefined, JSON.stringify(options));
    assertEquals(error.message, `Unknown conversion option: ${path}`);
  }
  // An option removed before 1.0.0 says why, with no replacement, under its
  // rc.5 key too; in `source` as well, where rc.19 took it.
  for (
    const [options, path] of [
      [{ betaCode: { yot: "#401" } }, "betaCode.yot"],
      [{ source: { betaCode: { yot: "j" } } }, "source.betaCode.yot"],
      [{ orthography: { betaCodeYot: "#401" } }, "orthography.betaCodeYot"],
    ] as const
  ) {
    const error = assertThrows(
      () => resolveConversionOptions(options as never),
      OptionError,
    );
    assertEquals(error.path, path, JSON.stringify(options));
    assertEquals(error.replacement, undefined, JSON.stringify(options));
    assertEquals(
      error.message,
      `Unknown conversion option: ${path} (removed: Beta Code writes yot #401, its TLG code)`,
    );
  }
  // A value renamed before 1.0.0 names its replacement too.
  assertEquals(
    assertThrows(
      () =>
        resolveConversionOptions({
          transliteration: { eta: "i-macron" as never },
        }),
      OptionError,
    ).replacement,
    "i",
  );
});

test("rejects a circumflex for both length and accent", () => {
  // ῆ would be written ê̂ and read back as η without its accent.
  const both = {
    transliteration: {
      longVowels: "circumflex",
      circumflexAccent: "circumflex",
    },
  } as const;
  assertThrows(() => resolveConversionOptions(both), RangeError);
  assertThrows(
    () => convert("ῆ", "greek", "transliteration", both),
    RangeError,
  );
  assertThrows(
    () =>
      converterFor({ preset: "bnf-ancient" }).convert(
        "ῆ",
        "greek",
        "transliteration",
        { transliteration: { longVowels: "circumflex" } },
      ),
    RangeError,
  );
  // A preset value counts as much as a custom one.
  for (const preset of ["bnf-ancient", "iso-843-type-1"] as const) {
    assertEquals(
      assertThrows(
        () =>
          resolveConversionOptions({
            preset,
            transliteration: { longVowels: "circumflex" },
          }),
        RangeError,
      ).message,
      'transliteration.longVowels "circumflex" cannot be combined with ' +
        `transliteration.circumflexAccent "circumflex" (set by preset "${preset}"): ` +
        "the length mark and the accent would be written alike.",
    );
  }
  // The preset is named only when one of the two values comes from it.
  assertEquals(
    assertThrows(
      () =>
        resolveConversionOptions({
          preset: "perseus",
          transliteration: {
            longVowels: "circumflex",
            circumflexAccent: "circumflex",
          },
        }),
      OptionError,
    ).message.includes("set by preset"),
    false,
  );
  // Either circumflex alone is accepted.
  resolveConversionOptions({ transliteration: { longVowels: "circumflex" } });
  resolveConversionOptions({
    preset: "bnf-ancient",
    transliteration: { longVowels: "circumflex", circumflexAccent: "tilde" },
  });
});

test("rejects invalid option values instead of applying defaults", () => {
  assertEquals(
    assertThrows(
      () =>
        convert("ἄνθρωπος", "greek", "transliteration", {
          transliteration: { eta: "ē" as never },
        }),
      RangeError,
    ).message,
    'Invalid value for transliteration.eta: "ē"; expected one of "e", "i".',
  );
  // A value renamed before 1.0.0 names its replacement.
  assertEquals(
    assertThrows(
      () =>
        resolveConversionOptions({
          transliteration: { eta: "i-macron" as never },
        }),
      RangeError,
    ).message,
    'Invalid value for transliteration.eta: "i-macron"; expected one of "e", "i". "i-macron" is now "i".',
  );
  assertThrows(
    () =>
      resolveConversionOptions({ diacritics: { accents: "drop" } } as never),
    RangeError,
  );
  assertThrows(
    () =>
      converterFor({ preset: "perseus" }).convert(
        "ἄνθρωπος",
        "greek",
        "beta-code",
        { greek: { acute: "sharp" } } as never,
      ),
    RangeError,
  );
});

test("a value that JSON does not write is refused as any other", () => {
  const cycle: unknown[] = [];
  cycle.push(cycle);
  const values = [
    [10n, "a bigint"],
    [Symbol("e"), "a symbol"],
    [() => "e", "a function"],
    [cycle, "an object"],
    [{ toJSON: () => undefined }, "an object"],
    [
      {
        toJSON() {
          throw new Error("no");
        },
      },
      "an object",
    ],
    [NaN, "NaN"],
    [Infinity, "Infinity"],
    [{ long: "x".repeat(300) }, "an object"],
    // At the bound, and past it, which a string has not.
    [["x".repeat(196)], `["${"x".repeat(196)}"]`],
    [["x".repeat(197)], "an object"],
    ["x".repeat(300), `"${"x".repeat(300)}"`],
    [Object.assign(() => "e", { toJSON: () => "x".repeat(300) }), "a function"],
    [undefined, ""],
  ] as const;
  for (const [value, shown] of values) {
    if (value === undefined) continue; // An option set to undefined is absent.
    for (
      const [run, path] of [
        [
          () =>
            convert("η", "greek", "transliteration", {
              transliteration: { eta: value },
            } as never),
          "transliteration.eta",
        ],
        [
          () =>
            convert("e", "transliteration", "greek", {
              source: { transliteration: { eta: value } },
            } as never),
          "source.transliteration.eta",
        ],
        [
          () => prepareOptions({ transliteration: { eta: value } } as never),
          "transliteration.eta",
        ],
        [
          () =>
            resolveConversionOptions(
              { transliteration: { eta: value } } as never,
            ),
          "transliteration.eta",
        ],
      ] as const
    ) {
      const error = assertThrows(run, OptionError);
      assertEquals(
        error.message,
        `Invalid value for ${path}: ${shown}; expected one of "e", "i".`,
      );
      assertEquals(error.path, path);
      assertEquals(error.received, value);
    }
  }
  // The character options.
  for (
    const [characters, message] of [
      [
        { scope: 10n },
        'Invalid value for characters.scope: a bigint; expected one of "library", "preset".',
      ],
      [
        { outOfScope: Symbol("x") },
        'Invalid value for characters.outOfScope: a symbol; expected one of "preserve", "reject".',
      ],
      [
        { aliases: [{ letter: "eta", format: 10n, spellings: ["h"] }] },
        "Unknown format in characters.aliases[0].format: a bigint.",
      ],
      [
        { aliases: [{ letter: cycle, format: "greek", spellings: ["h"] }] },
        "Unknown letter in characters.aliases[0].letter: an object.",
      ],
      [
        { exclude: [10n] },
        "Unknown character identifier in characters.exclude[0]: a bigint.",
      ],
    ] as const
  ) {
    assertEquals(
      assertThrows(
        () => convert("η", "greek", "transliteration", { characters } as never),
        OptionError,
      ).message,
      message,
    );
  }
});

test("rejects options of the wrong type with a TypeError", () => {
  assertThrows(() => resolveConversionOptions([] as never), TypeError);
  assertThrows(() => resolveConversionOptions(null as never), TypeError);
  assertThrows(
    () => resolveConversionOptions({ text: "lowercase" } as never),
    TypeError,
  );
  assertThrows(
    () => resolveConversionOptions({ diacritics: ["remove"] } as never),
    TypeError,
  );
});

test("treats an undefined option field as absent", () => {
  assertEquals(
    resolveConversionOptions({
      transliteration: { eta: undefined },
      greek: undefined,
      diacritics: { all: undefined },
    }),
    DEFAULT_CONVERSION_OPTIONS,
  );
});

test("the option value table matches the defaults", () => {
  for (
    const group of [
      "transliteration",
      "greek",
      "betaCode",
      "text",
      "diacritics",
    ] as const
  ) {
    const defaults = DEFAULT_CONVERSION_OPTIONS[group] as Record<
      string,
      string
    >;
    const table = CONVERSION_OPTION_VALUES[group] as Record<
      string,
      readonly string[]
    >;
    // `diacritics.all` is a shorthand with no default of its own.
    assertEquals(
      Object.keys(table).filter((key) => key !== "all").sort(),
      Object.keys(defaults).sort(),
    );
    for (const [key, value] of Object.entries(defaults)) {
      assertEquals(
        table[key].includes(value),
        true,
        `${group}.${key} default ${value} is an accepted value`,
      );
    }
    assertEquals(Object.isFrozen(table), true);
    for (const values of Object.values(table)) {
      for (const value of values) {
        // Every value must be typeable on any keyboard.
        assertEquals(/^[\x20-\x7E]+$/.test(value), true, value);
      }
    }
  }
  assertEquals(Object.isFrozen(CONVERSION_OPTION_VALUES), true);
});

test("an unknown name spelled otherwise is named as it is written", () => {
  for (
    const [options, message] of [
      [
        { transliteration: { long_vowels: "omit" } },
        "Unknown conversion option: transliteration.long_vowels; did you mean transliteration.longVowels?",
      ],
      [
        { greek: { eta: "i" } },
        "Unknown conversion option: greek.eta; did you mean transliteration.eta?",
      ],
      [
        { letterCase: "lowercase" },
        "Unknown conversion option: letterCase; did you mean text.letterCase?",
      ],
      [
        { beta_code: { case: "uppercase" } },
        "Unknown conversion option: beta_code; did you mean betaCode?",
      ],
      [
        { source: { diacritics: { rough_breathing: "preserve" } } },
        "Unknown conversion option: source.diacritics.rough_breathing; did you mean source.diacritics.roughBreathing?",
      ],
      [
        { preset: "ISO-843-type-2" },
        'Unknown conversion preset: ISO-843-type-2; did you mean "iso-843-type-2"?',
      ],
      [{ preset: "iso843" }, `Unknown conversion preset: iso843; ${PRESETS}`],
    ] as const
  ) {
    const error = assertThrows(
      () => resolveConversionOptions(options as never),
      OptionError,
    );
    assertEquals(error.message, message);
    assertEquals(error.replacement, undefined);
  }
  // A key that two groups have is not guessed.
  assertEquals(
    assertThrows(
      () => resolveConversionOptions({ iotaSubscript: "adscript" } as never),
      OptionError,
    ).message,
    "Unknown conversion option: iotaSubscript",
  );
  assertEquals(
    assertThrows(
      () => convert("λόγος", "greek", "beta_code" as never),
      RangeError,
    ).message,
    'Unknown format: beta_code; did you mean "beta-code"?',
  );
});

test("a preset is named by a string, and nothing else is read as one", () => {
  // Each of these gives the name of a preset when it is made a string, as
  // the key of a table makes it: none is that preset.
  const circular: unknown[] = [];
  circular.push(circular);
  // A proxy that answers no question, and one whose traps throw.
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  const refusing = () => {
    throw new Error("no answer");
  };
  const throwing = new Proxy(
    {},
    {
      get: refusing,
      getOwnPropertyDescriptor: refusing,
      has: refusing,
      ownKeys: refusing,
    },
  );
  for (
    const [value, shown] of [
      [["iso-843-type-2"], '["iso-843-type-2"]'],
      [new String("tlg-core"), '"tlg-core"'],
      [{ toString: () => "tlg-core" }, "{}"],
      [() => "tlg-core", "a function"],
      // A removed or renamed preset is named by a string too.
      [["sbl-academic"], '["sbl-academic"]'],
      [["bnf-core"], '["bnf-core"]'],
      // Values that are no name at all, some of which no message could
      // hold as they are.
      [3, "3"],
      [NaN, "NaN"],
      [null, "null"],
      [true, "true"],
      [10n, "a bigint"],
      [Symbol("sbl-general"), "a symbol"],
      [circular, "an object"],
      [revoked, "an object"],
      [throwing, "an object"],
    ] as const
  ) {
    const message =
      `Unknown conversion preset: ${shown}, which is not a string; ${PRESETS}`;
    const preset = value as never;
    for (
      const run of [
        () => convert("βῆτα", "greek", "transliteration", { preset }),
        () => convertDetailed("βῆτα", "greek", "transliteration", { preset }),
        () => reencode("βῆτα", "greek", { preset }),
        () => resolveConversionOptions({ preset }),
        () => prepareOptions({ preset }),
        () => prepareOptions({ preset, characters: { scope: "preset" } }),
        () => getPresetOptions(preset),
        () => getPresetMetadata(preset),
        () => parse("βῆτα", "greek", { preset }),
        () => converterFor({ preset }).convert("βῆτα", "greek", "beta-code"),
      ]
    ) {
      const error = assertThrows(run, OptionError);
      assertEquals(error.message, message);
      assertEquals(error.path, "preset");
      assertEquals(error.received, value);
      assertEquals(error.replacement, undefined);
    }
    const source = assertThrows(
      () => convert("vita", "transliteration", "greek", { source: { preset } }),
      OptionError,
    );
    assertEquals(
      source.message,
      `Unknown conversion preset for source.preset: ${shown}, which is not a string; ${PRESETS}`,
    );
    assertEquals(source.path, "source.preset");
  }
  // The name itself still converts, after the values refused: none of them
  // was kept in its place.
  assertEquals(
    convert("βῆτα", "greek", "transliteration", { preset: "iso-843-type-2" }),
    "vîta",
  );
});

test("a value refused for a preset is not kept", async () => {
  // Each value was kept as a key of the presets expanded, with the options
  // expanded for it, for as long as the process ran.
  setFlagsFromString("--expose-gc");
  const collect = runInNewContext("gc") as () => void;
  const refused = (): WeakRef<object>[] => {
    const references: WeakRef<object>[] = [];
    for (
      const make of [
        () => ["iso-843-type-2"],
        () => new String("tlg-core"),
        () => ({ toString: () => "tlg-core" }),
      ]
    ) {
      for (
        const run of [
          (preset: never) =>
            convert("βῆτα", "greek", "transliteration", { preset }),
          (preset: never) =>
            convert("vita", "transliteration", "greek", {
              source: { preset },
            }),
          (preset: never) => resolveConversionOptions({ preset }),
          (preset: never) => getPresetOptions(preset),
        ]
      ) {
        const value = make();
        references.push(new WeakRef(value));
        assertThrows(() => run(value as never), OptionError);
      }
    }
    return references;
  };
  const references = refused();
  // A reference is not cleared in the turn that made it.
  await new Promise((done) => setTimeout(done, 0));
  collect();
  assertEquals(
    references.map((reference) => reference.deref() === undefined),
    references.map(() => true),
  );
});

test("a bigint that JSON writes is bounded as any value other than a string", () => {
  const prototype = BigInt.prototype as { toJSON?: () => string };
  prototype.toJSON = function (this: bigint) {
    return String(this);
  };
  try {
    for (
      const [value, shown] of [
        [10n ** 197n, `"1${"0".repeat(197)}"`],
        [10n ** 198n, "a bigint"],
      ] as const
    ) {
      const error = assertThrows(
        () => prepareOptions({ transliteration: { eta: value } } as never),
        OptionError,
      );
      assertEquals(
        error.message,
        `Invalid value for transliteration.eta: ${shown}; expected one of "e", "i".`,
      );
    }
  } finally {
    delete prototype.toJSON;
  }
});
