/**
 * The transliteration writer.
 *
 * Internal: exported by the `./transliteration` entry point.
 */
import { makeWriter, type Writer, type WriterHooks } from "../codec.ts";
import {
  encodeTransliteration,
  transliterationGlyphForm,
  transliterationReadBack,
} from "../encode.ts";
import { kaiAccents } from "../steps.ts";
import { applyNumeralOrthography } from "../orthography.ts";

/** How transliteration is written. */
export const TRANSLITERATION_WRITING: WriterHooks & {
  readonly format: "transliteration";
} = {
  format: "transliteration",
  prepare: (document, options, targets) =>
    applyNumeralOrthography(
      kaiAccents(document, "transliteration", options),
      options,
      targets,
      "transliteration",
      undefined,
      transliterationReadBack,
    ),
  write: encodeTransliteration,
  form: () => "NFC",
  finish: (text) => text.normalize("NFC"),
  glyphForm: transliterationGlyphForm,
};

/**
 * Writes scientific transliteration, for the functions of the `./core` entry
 * point.
 *
 * @example
 * ```ts
 * import { convert } from "@humanities/greek-conversion/core";
 * import { greekReader } from "@humanities/greek-conversion/greek";
 * import { transliterationWriter } from "@humanities/greek-conversion/transliteration";
 *
 * convert("λόγος", greekReader, transliterationWriter); // → lógos
 * ```
 */
export const transliterationWriter: Writer = /* @__PURE__ */ makeWriter(
  TRANSLITERATION_WRITING,
);
