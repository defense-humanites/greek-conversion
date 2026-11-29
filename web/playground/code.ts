/**
 * The conversion of the playground as code: the call to the library in
 * TypeScript, or to its Python package, input text included, with what it
 * returns in a comment. The two give the same output: the Python package
 * runs the library, and takes its options with their keys in snake_case.
 */
import type {
  ConversionOptions,
  ConverterConfiguration,
  Format,
  Preset,
} from "../../src/mod.ts";

/** The language of the code. */
export type CodeLanguage = "typescript" | "python";

export const CODE_LANGUAGES: readonly CodeLanguage[] = ["typescript", "python"];

/** The conversion that the code reproduces. */
export interface Call {
  text: string;
  from: Format;
  to: Format;
  preset: Preset | "";
  options: ConversionOptions;
  /** The converter's characters and scope, without its preset; none when
   * `convert()` does it alone. */
  converter?: ConverterConfiguration;
  /** What the conversion returns, shown in a comment. */
  result?: string;
}

/** Long results are cut in the comment; the code itself is complete. */
const RESULT_PREVIEW = 100;

function preview(result: string): string {
  return JSON.stringify(
    result.length > RESULT_PREVIEW
      ? `${result.slice(0, RESULT_PREVIEW)}…`
      : result,
  );
}

/** The arguments of the call: the options, and the converter's. */
function argumentsOf(call: Call): {
  options: Record<string, unknown>;
  configuration?: Record<string, unknown>;
} {
  const preset = call.preset ? { preset: call.preset } : {};
  if (call.converter === undefined) {
    return { options: { ...preset, ...call.options } };
  }
  return {
    options: { ...call.options },
    configuration: { ...preset, ...call.converter },
  };
}

/**
 * The function that a conversion calls without a converter: `reencode()`
 * when the text stays in its format, which it reads and writes again, and
 * `convert()` between two formats. A converter has only `convert()`, which
 * also writes a format again.
 */
function functionOf(call: Call): "convert" | "reencode" {
  return call.from === call.to ? "reencode" : "convert";
}

/** The formats that the call names: one for `reencode()`, else two. */
function formatsOf(call: Call, bound: boolean): string[] {
  return !bound && call.from === call.to
    ? [JSON.stringify(call.from)]
    : [JSON.stringify(call.from), JSON.stringify(call.to)];
}

/** Writes a value as a TypeScript literal, with unquoted identifier keys. */
function typescriptLiteral(value: unknown): string {
  return JSON.stringify(value, null, 2)
    .replace(/"([A-Za-z_$][\w$]*)":/g, "$1:");
}

function typescriptCode(call: Call): string {
  const text = `const text = ${JSON.stringify(call.text)};\n\n`;
  const comment = call.result === undefined
    ? ""
    : `\n// → ${preview(call.result)}`;
  const { options, configuration } = argumentsOf(call);
  const argument = Object.keys(options).length
    ? `, ${typescriptLiteral(options)}`
    : "";
  if (configuration === undefined) {
    const name = functionOf(call);
    const formats = formatsOf(call, false).join(", ");
    return `import { ${name} } from "@humanities/greek-conversion";\n\n` +
      text + `${name}(text, ${formats}${argument});` + comment;
  }
  const formats = formatsOf(call, true).join(", ");
  return `import { createConverter } from "@humanities/greek-conversion";\n\n` +
    text +
    `const converter = createConverter(${
      typescriptLiteral(configuration)
    });\n` +
    `converter.convert(text, ${formats}${argument});` + comment;
}

/**
 * A key as the Python package writes it: the library's keys in snake_case
 * (`longVowels` → `long_vowels`). The only keys in camelCase that options
 * and a converter's configuration can hold are the library's: the others
 * are formats, written with a hyphen (`"beta-code"`).
 */
export function pythonKey(key: string): string {
  return /^[a-z][a-z0-9]*(?:[A-Z][a-z0-9]*)+$/.test(key)
    ? key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
    : key;
}

/** The width of a line, as Python's formatters keep it. */
const WIDTH = 79;
const INDENT = "    ";

/**
 * Writes a value as a Python literal: dictionaries with their keys in
 * snake_case, `True`, `False`, and `None`. A dictionary or a list is written
 * on one line when it fits after `prefix`, else one item a line, as Black
 * writes it.
 */
export function pythonLiteral(
  value: unknown,
  indent = "",
  prefix = "",
): string {
  if (value === null || value === undefined) return "None";
  if (value === true) return "True";
  if (value === false) return "False";
  if (typeof value !== "object") return JSON.stringify(value);
  const entries = Array.isArray(value)
    ? value.map((item) => ["", item] as const)
    : Object.entries(value).map(([key, item]) =>
      [`${JSON.stringify(pythonKey(key))}: `, item] as const
    );
  const [open, close] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
  if (entries.length === 0) return open + close;
  const line = open +
    entries.map(([key, item]) => key + pythonLiteral(item, indent, "")).join(
      ", ",
    ) + close;
  if (
    indent.length + prefix.length + line.length <= WIDTH &&
    !line.includes("\n")
  ) return line;
  const inner = indent + INDENT;
  return `${open}\n` +
    entries.map(([key, item]) =>
      inner + key + pythonLiteral(item, inner, key) + ",\n"
    ).join("") + indent + close;
}

/**
 * A call with positional and keyword arguments: on one line when it fits
 * after `prefix`, else one argument a line, with a trailing comma.
 */
function pythonCall(
  name: string,
  positional: readonly string[],
  keywords: Record<string, unknown>,
  prefix = "",
): string {
  const named = Object.entries(keywords).map(([key, value]) =>
    [`${pythonKey(key)}=`, value] as const
  );
  const line = `${name}(` + [
    ...positional,
    ...named.map(([key, value]) => key + pythonLiteral(value)),
  ].join(", ") + ")";
  if (prefix.length + line.length <= WIDTH && !line.includes("\n")) {
    return line;
  }
  return `${name}(\n` + [
    ...positional.map((argument) => `${INDENT}${argument},\n`),
    ...named.map(([key, value]) =>
      `${INDENT}${key}${pythonLiteral(value, INDENT, key)},\n`
    ),
  ].join("") + ")";
}

function pythonCode(call: Call): string {
  const text = `text = ${JSON.stringify(call.text)}\n\n`;
  const comment = call.result === undefined
    ? ""
    : `\n# → ${preview(call.result)}`;
  const { options, configuration } = argumentsOf(call);
  if (configuration === undefined) {
    const name = functionOf(call);
    return `from greek_conversion import ${name}\n\n` + text +
      pythonCall(name, ["text", ...formatsOf(call, false)], options) +
      comment;
  }
  const positional = ["text", ...formatsOf(call, true)];
  return "from greek_conversion import create_converter\n\n" + text +
    `converter = ${
      pythonCall("create_converter", [], configuration, "converter = ")
    }\n` +
    pythonCall("converter.convert", positional, options) + comment;
}

/** The code of a conversion, in a language. */
export function codeOf(language: CodeLanguage, call: Call): string {
  return language === "python" ? pythonCode(call) : typescriptCode(call);
}

/** The tokens of each language, for highlighting. */
export const CODE_TOKENS: Readonly<Record<CodeLanguage, RegExp>> = {
  typescript: new RegExp(
    [
      String.raw`(?<comment>\/\/.*)`,
      String.raw`(?<string>"(?:\\.|[^"\\])*")`,
      String.raw`(?<keyword>\b(?:import|from|const|true|false|null)\b)`,
      String.raw`(?<function>\b[A-Za-z_$][\w$]*(?=\())`,
      String.raw`(?<key>\b[A-Za-z_$][\w$]*(?=:))`,
      String.raw`(?<punctuation>[{}()[\],;:.=])`,
    ].join("|"),
    "g",
  ),
  python: new RegExp(
    [
      String.raw`(?<comment>#.*)`,
      String.raw`(?<string>"(?:\\.|[^"\\])*")`,
      String.raw`(?<keyword>\b(?:import|from|True|False|None)\b)`,
      String.raw`(?<function>\b[A-Za-z_]\w*(?=\())`,
      // A keyword argument.
      String.raw`(?<key>\b[A-Za-z_]\w*(?==))`,
      String.raw`(?<punctuation>[{}()[\],:.=])`,
    ].join("|"),
    "g",
  ),
};
