/**
 * `prepareOptions()`, in a module of its own: it brings the validation of
 * the options and the table of the presets into a bundle, which a bundle
 * that converts with the defaults or an imported preset leaves out.
 *
 * Internal: exported by the main and the `./core` entry points.
 */
import type { StyleOptions } from "./options.ts";
import {
  makePrepared,
  type PreparedOptions,
  preparedProfiles,
  refusePreparedCharacters,
} from "./prepared.ts";
import { resolveConversionProfiles } from "./presets.ts";

/**
 * Checks and resolves conversion options once, for any number of
 * conversions: the functions of the main entry point take prepared options
 * in place of options, and those of the `./core` entry point take no other.
 *
 * The options are style options ({@link StyleOptions}): a preset by name,
 * custom options that override it, and a `source` profile for reading the
 * input. They are validated as strictly as the functions of the main entry
 * point validate them, with the same errors. Character options, which the
 * main entry point's `prepareOptions()` takes, are refused. Prepare options once, outside a loop: the result can be used for
 * any number of conversions, and cannot be changed. The main entry point
 * resolves the defaults and each preset once anyway; other options, it
 * checks and resolves at each call, which a short text, such as a word,
 * takes about twice as long to convert. Options that are prepared already
 * are returned as they are, unless they were prepared with character
 * options.
 *
 * A preset with no custom option is also exported as prepared options, by
 * the `./presets` entry point, which brings neither the validation nor the
 * table of the presets into a bundle.
 *
 * @example
 * ```ts
 * import { convert, prepareOptions } from "@humanities/greek-conversion";
 *
 * const options = prepareOptions({ transliteration: { chi: "kh" } });
 * const words = ["χάος", "ψυχή"];
 * words.map((word) => convert(word, "greek", "transliteration", options));
 * // → ["kháos","psykhḗ"]
 * ```
 *
 * @example
 * ```ts
 * import { convert, prepareOptions } from "@humanities/greek-conversion/core";
 * import { greekReader } from "@humanities/greek-conversion/greek";
 * import { transliterationWriter } from "@humanities/greek-conversion/transliteration";
 *
 * const options = prepareOptions({
 *   preset: "sbl-general",
 *   transliteration: { chi: "kh" },
 * });
 * convert("χάος", greekReader, transliterationWriter, options); // → khaos
 * ```
 *
 * @throws {OptionError} If a preset, an option key, or an option value is
 * unknown, two values are incompatible, or for character options. An `OptionError` is a
 * `RangeError`.
 * @throws {TypeError} If `options`, `source`, or an option group has the
 * wrong type, or for options prepared with character options.
 */
export function prepareOptions(
  options: StyleOptions | PreparedOptions = {},
): PreparedOptions {
  if (preparedProfiles(options) !== undefined) {
    refusePreparedCharacters(options);
    return options as PreparedOptions;
  }
  const { reading, writing } = resolveConversionProfiles(
    options as StyleOptions,
  );
  return makePrepared(writing, reading, null);
}
