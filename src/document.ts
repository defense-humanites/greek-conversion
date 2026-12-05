/**
 * Advanced access to the canonical document used by the conversion engine.
 *
 * This supported advanced entry point is intended for validation, custom
 * analysis, and controlled transformations.
 * Ordinary conversions should use the package's main entry point instead.
 *
 * A document may be constructed manually, but {@link validateDocument} should
 * be used before encoding data that did not originate from {@link parse}.
 * `Document` has a readonly sequence but mutable tokens; diacritic sets are
 * shared and read-only, so assign a new set to change a grapheme's marks.
 *
 * @module
 */

export {
  encode,
  parse,
  parseDetailed,
  type ParseResult,
  type TokenSpan,
} from "./conversion.ts";

export {
  type Diacritic,
  type Document,
  type Format,
  type GlyphVariant,
  type Grapheme,
  grapheme,
  type Letter,
  type Literal,
  literal,
  type Token,
} from "./model.ts";
export type { SourceOptions, StyleOptions } from "./options.ts";
export {
  validateDocument,
  type ValidationCode,
  type ValidationDiagnostic,
} from "./validation.ts";
