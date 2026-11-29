import { test } from "node:test";
import { assertEquals } from "./assertions.ts";
import { codeOf, pythonKey, pythonLiteral } from "../web/playground/code.ts";

test("the Python code writes the library's keys in snake_case", () => {
  assertEquals(pythonKey("longVowels"), "long_vowels");
  assertEquals(pythonKey("outOfScopeBehavior"), "out_of_scope_behavior");
  assertEquals(pythonKey("chi"), "chi");
  // A format keys a custom character's forms, and stays as it is.
  assertEquals(pythonKey("beta-code"), "beta-code");
  assertEquals(
    pythonLiteral({ a: true, b: false, c: null, d: ["x"], e: 1 }),
    '{"a": True, "b": False, "c": None, "d": ["x"], "e": 1}',
  );
});

test("the Python code gives the call on one line when it fits", () => {
  assertEquals(
    codeOf("python", {
      text: "a)/nqrwpos",
      from: "beta-code",
      to: "greek",
      preset: "",
      options: {},
      result: "ἄνθρωπος",
    }),
    "from greek_conversion import convert\n\n" +
      'text = "a)/nqrwpos"\n\n' +
      'convert(text, "beta-code", "greek")\n' +
      '# → "ἄνθρωπος"',
  );
});

test("the Python code gives the options as keyword arguments", () => {
  assertEquals(
    codeOf("python", {
      text: "ψυχή",
      from: "greek",
      to: "transliteration",
      preset: "sbl-general",
      options: {
        transliteration: { chi: "kh", upsilon: "u", longVowels: "macron" },
        text: { letterCase: "title" },
      },
    }),
    "from greek_conversion import convert\n\n" +
      'text = "ψυχή"\n\n' +
      "convert(\n" +
      "    text,\n" +
      '    "greek",\n' +
      '    "transliteration",\n' +
      '    preset="sbl-general",\n' +
      '    transliteration={"chi": "kh", "upsilon": "u", "long_vowels": "macron"},\n' +
      '    text={"letter_case": "title"},\n' +
      ")",
  );
});

test("a converter is written as in TypeScript, its preset first", () => {
  const call = {
    text: "ϝάναξ",
    from: "greek",
    to: "transliteration",
    preset: "sbl-general",
    options: {},
    converter: { exclude: ["digamma"], outOfScopeBehavior: "reject" },
  } as const;
  assertEquals(
    codeOf("python", call),
    "from greek_conversion import create_converter\n\n" +
      'text = "ϝάναξ"\n\n' +
      "converter = create_converter(\n" +
      '    preset="sbl-general",\n' +
      '    exclude=["digamma"],\n' +
      '    out_of_scope_behavior="reject",\n' +
      ")\n" +
      'converter.convert(text, "greek", "transliteration")',
  );
  assertEquals(
    codeOf("typescript", call),
    'import { createConverter } from "@humanities/greek-conversion";\n\n' +
      'const text = "ϝάναξ";\n\n' +
      "const converter = createConverter({\n" +
      '  preset: "sbl-general",\n' +
      "  exclude: [\n" +
      '    "digamma"\n' +
      "  ],\n" +
      '  outOfScopeBehavior: "reject"\n' +
      "});\n" +
      'converter.convert(text, "greek", "transliteration");',
  );
});

test("a conversion within a format is written with reencode()", () => {
  const call = {
    text: "ϲοφίαϲ",
    from: "greek",
    to: "greek",
    preset: "",
    options: { greek: { sigma: "standard" } },
    result: "σοφίας",
  } as const;
  assertEquals(
    codeOf("typescript", call),
    'import { reencode } from "@humanities/greek-conversion";\n\n' +
      'const text = "ϲοφίαϲ";\n\n' +
      'reencode(text, "greek", {\n' +
      "  greek: {\n" +
      '    sigma: "standard"\n' +
      "  }\n" +
      "});\n" +
      '// → "σοφίας"',
  );
  assertEquals(
    codeOf("python", call),
    "from greek_conversion import reencode\n\n" +
      'text = "ϲοφίαϲ"\n\n' +
      'reencode(text, "greek", greek={"sigma": "standard"})\n' +
      '# → "σοφίας"',
  );
  // A converter has no reencode(): its convert() names the format twice.
  assertEquals(
    codeOf("python", { ...call, converter: { exclude: ["digamma"] } }).split(
      "\n",
    ).at(-2),
    'converter.convert(text, "greek", "greek", greek={"sigma": "standard"})',
  );
});
