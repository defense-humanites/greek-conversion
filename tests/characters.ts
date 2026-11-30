/**
 * Conversions with character options, as the converters of rc.16 made them:
 * a helper of the tests, which keeps their cases as they were written. A
 * converter's configuration is the character options (`characters`), and
 * its preset the preset of the options, whose scope it holds the text to.
 * The options are prepared once, as a converter checked its configuration
 * when it was made: a configuration that is not valid throws there.
 */
import {
  type CharacterAliasDefinition,
  type ConversionOptions,
  type ConversionResult,
  convert,
  convertDetailed,
  convertGreekPassages,
  convertGreekPassagesDetailed,
  type CustomCharacterDefinition,
  type Format,
  type OutOfScopeBehavior,
  type PreparedOptions,
  prepareOptions,
  type Preset,
} from "../src/mod.ts";

/** The configuration of a converter of rc.16. */
export interface ConverterConfiguration {
  preset?: Preset;
  outOfScopeBehavior?: OutOfScopeBehavior;
  aliases?: readonly CharacterAliasDefinition[];
  characters?: readonly CustomCharacterDefinition[];
  repertoire?: readonly string[];
  exclude?: readonly string[];
}

/** The conversion functions, with the options of a configuration. */
export interface Conversions {
  convert(
    input: string,
    from: Format,
    to: Format,
    options?: ConversionOptions | PreparedOptions,
  ): string;
  reencode(
    input: string,
    format: Format,
    options?: ConversionOptions | PreparedOptions,
  ): string;
  convertDetailed(
    input: string,
    from: Format,
    to: Format,
    options?: ConversionOptions | PreparedOptions,
  ): ConversionResult;
  convertGreekPassages(
    input: string,
    to: Format,
    options?: ConversionOptions | PreparedOptions,
  ): string;
  convertGreekPassagesDetailed(
    input: string,
    to: Format,
    options?: ConversionOptions | PreparedOptions,
  ): ConversionResult;
}

/** The options of a configuration: its preset, and its characters. */
export function optionsFor(
  configuration: ConverterConfiguration,
): ConversionOptions {
  const {
    preset,
    outOfScopeBehavior,
    aliases,
    characters,
    repertoire,
    exclude,
  } = configuration;
  return {
    ...(preset === undefined ? {} : { preset }),
    characters: {
      scope: preset === undefined ? undefined : "preset",
      outOfScope: outOfScopeBehavior,
      aliases,
      custom: characters,
      repertoire,
      exclude,
    },
  };
}

/**
 * The conversion functions with the options of `configuration`, and of each
 * call, which add to them: a configuration's preset, when it has one,
 * replaces the call's, where a converter of rc.16 threw a `RangeError` for
 * another preset (no test here gives one). Prepared options are given as
 * they are, for an empty configuration only.
 */
export function converterFor(
  configuration: ConverterConfiguration = {},
): Conversions {
  const base = optionsFor(configuration);
  const prepared = prepareOptions(base);
  const optionsOf = (options?: ConversionOptions | PreparedOptions) => {
    if (options === undefined) return prepared;
    if (Object.getPrototypeOf(options) !== Object.prototype) {
      if (Object.values(configuration).some((value) => value !== undefined)) {
        throw new Error("Prepared options with a configuration: prepare both.");
      }
      return options;
    }
    return { ...(options as ConversionOptions), ...base };
  };
  return {
    convert: (input, from, to, options) =>
      convert(input, from, to, optionsOf(options)),
    reencode: (input, format, options) =>
      convert(input, format, format, optionsOf(options)),
    convertDetailed: (input, from, to, options) =>
      convertDetailed(input, from, to, optionsOf(options)),
    convertGreekPassages: (input, to, options) =>
      convertGreekPassages(input, to, optionsOf(options)),
    convertGreekPassagesDetailed: (input, to, options) =>
      convertGreekPassagesDetailed(input, to, optionsOf(options)),
  };
}
