/**
 * Convert Ancient, Byzantine, and Modern Greek between Greek script, Beta Code,
 * and Latin script, with atomic options composed into standards-based presets,
 * and information-loss diagnostics.
 *
 * Use {@link convert} for ordinary conversions and {@link convertDetailed}
 * when information-loss diagnostics are required, and
 * {@link convertGreekPassages} for Greek quoted in a text in another
 * language. Advanced access to the canonical document is available from the
 * `./document` entry point.
 *
 * @module
 */

import {
  encodeResolved,
  encodeTracked,
  parseResolved,
  readerFor,
  writerFor,
} from "./conversion.ts";
import { type Converter, converterOf } from "./converter.ts";
export { CharacterScopeError } from "./converter.ts";
export type {
  CharacterAlias,
  CharacterOptions,
  CharacterScope,
  CharacterScopeDiagnostic,
  CharacterScopeDiagnosticCode,
  CustomCharacter,
  CustomCharacterForms,
  OutOfScopeBehavior,
} from "./converter.ts";
import {
  type ConversionResult,
  type ConversionSpan,
  findConversionLosses,
} from "./losses.ts";
import {
  assertFormat,
  assertTextInput,
  type Document,
  type Format,
} from "./model.ts";
import type {
  ConversionOptions,
  ResolvedConversionOptions,
  StyleOptions,
} from "./options.ts";
import { type ReadPositions, readSpans } from "./parsers/positions.ts";
import { convertPassages, convertPassagesDetailed } from "./passages.ts";
import {
  makePrepared,
  preparedCharacters,
  type PreparedOptions,
  preparedProfiles,
} from "./prepared.ts";
import { hasPreparedMark } from "./prepared_mark.ts";
import { conversionProfiles, resolveConversionProfiles } from "./presets.ts";

export { FORMATS } from "./model.ts";
export type {
  Diacritic,
  Document,
  Format,
  GlyphVariant,
  Grapheme,
  Letter,
  Literal,
  Token,
} from "./model.ts";
export type {
  ConversionLoss,
  ConversionLossCode,
  ConversionResult,
  ConversionSpan,
} from "./losses.ts";
export type {
  AnoTeleiaTransliteration,
  ArchaicKoppaTransliteration,
  BetaCodeCase,
  BetaCodeOptions,
  BetaTransliteration,
  CapitalMarksOrthography,
  ChiTransliteration,
  CircumflexTransliteration,
  ConversionOptions,
  ConversionOptionValues,
  CoronisTransliteration,
  DefaultConversionOptions,
  DentalSigmaOrthography,
  DiacriticClassOptions,
  DiacriticDisposition,
  DiacriticsOptions,
  DoubleRhoOrthography,
  ElidedStopOrthography,
  EnotikonTransliteration,
  EtaTransliteration,
  FinalSigmaOrthography,
  GreekAccentuation,
  GreekAcuteForm,
  GreekAnoTeleiaForm,
  GreekOptions,
  GreekQuestionMarkForm,
  HyphenTransliteration,
  IotaSubscriptOrthography,
  KaiAccent,
  KeraiaTransliteration,
  LetterCaseOrthography,
  LigatureOrthography,
  LongVowelTransliteration,
  LunateSigmaTransliteration,
  MedialBetaOrthography,
  MuPiTransliteration,
  NasalGammaTransliteration,
  NumeralOrthography,
  NuTauTransliteration,
  OptionValueTable,
  PhiTransliteration,
  Preset,
  QuantityTransliteration,
  ResolvedConversionOptions,
  RhoTransliteration,
  SigmaOrthography,
  SmoothBreathingTransliteration,
  SourceOptions,
  StigmaReading,
  StyleOptions,
  SymbolFormOrthography,
  TextOptions,
  TransliterationOptions,
  UnicodeComposition,
  UpsilonTransliteration,
  WhitespaceOrthography,
  XiTransliteration,
} from "./options.ts";
export {
  CONVERSION_OPTION_VALUES,
  DEFAULT_CONVERSION_OPTIONS,
  OptionError,
} from "./options.ts";
export { getPresetMetadata, listPresetMetadata } from "./preset_metadata.ts";
export type {
  PresetCoverage,
  PresetMetadata,
  PresetReference,
} from "./preset_metadata.ts";
export { getPresetOptions, resolveConversionOptions } from "./presets.ts";
export type { PreparedOptions } from "./prepared.ts";
export type { PresetOptions } from "./presets.ts";

/**
 * Converts text between Greek, Beta Code, and scientific transliteration.
 *
 * Unknown literals are preserved. The result is canonical and idempotent for
 * fixed formats and options, converted again without `source`, but a reverse
 * conversion is not necessarily lossless; use {@link convertDetailed} when
 * that distinction matters.
 *
 * Without a preset, transliteration is the library's own: the letters of the
 * SBL Handbook of Style, with the accents, iota subscript, diaeresis, and
 * quantity marks that the Handbook leaves out, and `ωυ` written `ōu`, as
 * the ALA-LC table writes it.
 *
 * The defaults and each preset are checked and resolved once; other options,
 * at each call, unless they are prepared once with {@link prepareOptions}.
 *
 * @example
 * ```ts
 * import { convert } from "@humanities/greek-conversion";
 *
 * convert("λόγος", "greek", "beta-code"); // → lo/gos
 * convert("Θεσσαλονίκη", "greek", "transliteration", {
 *   preset: "iso-843-type-2",
 * });
 * // → Thessaloníki
 * ```
 *
 * @throws {TypeError} If `input` is not a string, or holds one of the
 * private-use characters that custom characters reserve; if an option group
 * has the wrong type, or prepared options are spread or given as `source`,
 * a group, or `characters`; if a definition of `characters` has the wrong
 * type.
 * @throws {RangeError} If a format is unknown; an {@link OptionError} (a
 * `RangeError`) if a preset, an option key, an option value, or a character
 * identifier is, or a definition of `characters` cannot be used (a
 * duplicate identifier, an empty or ambiguous spelling).
 * @throws {CharacterScopeError} If the character options reject a
 * character outside their scope (`outOfScope: "reject"`).
 */
export function convert(
  input: string,
  from: Format,
  to: Format,
  options: ConversionOptions | PreparedOptions = {},
): string {
  const characters = charactersOf(options, input, from, to);
  if (characters !== undefined) {
    return characters.converter.convert(input, from, to, characters.options);
  }
  return runConversion(input, from, to, options).output;
}

/**
 * Parses and re-encodes text in the same format.
 *
 * This is the expressive shorthand for `convert(input, format, format,
 * options)`. It canonicalizes accepted aliases and applies the selected
 * orthographic policies. The options describe the input as well, which
 * normalizes a text in its own style. Reading transliteration depends on its
 * options: to restyle a transliteration, give the style it is written in as
 * `options.source` ({@link ConversionOptions.source}).
 *
 * @example
 * ```ts
 * import { reencode } from "@humanities/greek-conversion";
 *
 * reencode("λόγος", "greek", {
 *   greek: { finalSigma: "medial" },
 * });
 * // → λόγοσ
 *
 * reencode("phílos", "transliteration", {
 *   transliteration: { phi: "f" },
 *   source: {},
 * });
 * // → fílos
 * ```
 *
 * @throws As {@link convert}.
 */
export function reencode(
  input: string,
  format: Format,
  options: ConversionOptions | PreparedOptions = {},
): string {
  return convert(input, format, format, options);
}

/**
 * Converts text and reports information that the target representation cannot
 * retain, or adds, and where each source token was read and written.
 *
 * Unicode composition and tonos/oxia are representational differences and are
 * not reported as loss. A letter form of the source (`glyphVariant`) is
 * reported when the target cannot keep it and the options do not write it
 * again; a form the options fold is not. The conversion itself is executed
 * once; only the rendered target is parsed again for comparison.
 *
 * Positions ({@link ConversionResult.spans}, {@link ConversionLoss.offset})
 * are offsets in UTF-16 code units in the input as supplied and in the
 * output as returned: the readers and writers normalize the text, but the
 * positions are mapped back to the caller's strings.
 *
 * @example
 * ```ts
 * import { convertDetailed } from "@humanities/greek-conversion";
 *
 * const result = convertDetailed("ἐν ἀρχῇ", "greek", "transliteration", {
 *   preset: "sbl-general",
 * });
 * result.output; // → en archē
 * result.lossy; // → true
 * result.losses.map((loss) => loss.diacritic);
 * // → ["smooth","smooth","circumflex","iota-subscript"]
 * ```
 *
 * @throws {TypeError} If `input` is not a string, or holds one of the
 * private-use characters that custom characters reserve; if an option group
 * has the wrong type, or prepared options are spread or given as `source`,
 * a group, or `characters`; if a definition of `characters` has the wrong
 * type.
 * @throws {RangeError} If a format is unknown; an {@link OptionError} (a
 * `RangeError`) if a preset, an option key, an option value, or a character
 * identifier is, or a definition of `characters` cannot be used (a
 * duplicate identifier, an empty or ambiguous spelling).
 * @throws {CharacterScopeError} If the character options reject a
 * character outside their scope (`outOfScope: "reject"`).
 */
export function convertDetailed(
  input: string,
  from: Format,
  to: Format,
  options: ConversionOptions | PreparedOptions = {},
): ConversionResult {
  const characters = charactersOf(options, input, from, to);
  if (characters !== undefined) {
    return characters.converter.convertDetailed(
      input,
      from,
      to,
      characters.options,
    );
  }
  assertTextInput(input);
  assertFormat(from);
  assertFormat(to);
  const { reading, writing: resolved } = conversionProfiles(options, true);
  const read: ReadPositions = { text: "", starts: [] };
  const source = parseResolved(input, from, reading, true, read);
  const inputSpans = readSpans(input, read);
  const { output, spans: outputSpans } = encodeTracked(source, to, resolved);
  // Where the target tokens were read, only if the losses need it: reading
  // the output again with positions costs less than recording them each
  // time. Where the output writes letters that read back as others, as
  // transliteration without length marks writes eta (ISO 843 Type 2), the
  // losses need them for nearly every text: they are recorded as it is read.
  const readTarget: ReadPositions | undefined = to === "transliteration" &&
      resolved.transliteration.longVowels === "omit"
    ? { text: "", starts: [] }
    : undefined;
  const target = parseResolved(output, to, resolved, true, readTarget);
  const losses = findConversionLosses(
    source,
    target,
    inputSpans,
    () => {
      let reread = readTarget;
      if (reread === undefined) {
        reread = { text: "", starts: [] };
        parseResolved(output, to, resolved, true, reread);
      }
      return { written: outputSpans, read: readSpans(output, reread) };
    },
    {
      glyphForm: writerFor(from).glyphForm,
      options: reading,
      format: from,
      target: to,
    },
  );

  const spans: ConversionSpan[] = new Array(source.length);
  for (let index = 0; index < source.length; index++) {
    spans[index] = {
      inputStart: inputSpans.starts[index],
      inputEnd: inputSpans.ends[index],
      outputStart: outputSpans.starts[index],
      outputEnd: outputSpans.ends[index],
    };
  }

  return { output, lossy: losses.length > 0, losses, spans, diagnostics: [] };
}

/**
 * Converts the Greek passages of a text, for Greek quoted in a text in
 * another language, and copies the rest as it is, code unit by code unit.
 *
 * A Greek passage is a run of Greek letters with their combining marks, and
 * of the signs that only Greek uses, by their code points: the Greek
 * question mark (U+037E), the ano teleia (U+0387), the koronis (U+1FBD), the
 * spacing breathings and accents, and the keraiai (U+0374, which
 * normalization makes U+02B9, and U+0375). Everything else is copied: the
 * punctuation that Greek shares with other scripts (`;`, `?`, `·`, `'`,
 * `’`, `-`), whitespace, and the text around. The options apply to the
 * passages; the rules of the conversion see the whole text, so that before
 * `.`, `Θ` is an initial (`Th.`). The source is Greek: in Beta Code and
 * transliteration, Latin letters are the Greek text. Into Greek, the
 * passages are normalized in the style of the options.
 *
 * @example
 * ```ts
 * import { convertGreekPassages } from "@humanities/greek-conversion";
 *
 * convertGreekPassages("see λόγος; also ‘ἀπ᾽ αὐτοῦ’", "transliteration");
 * // → see lógos; also ‘ap’ autoũ’
 * ```
 *
 * @param to The format of the passages in the output.
 * @throws {TypeError} If `input` is not a string, or holds one of the
 * private-use characters that custom characters reserve; if an option group
 * has the wrong type, or prepared options are spread or given as `source`,
 * a group, or `characters`; if a definition of `characters` has the wrong
 * type.
 * @throws {RangeError} If the format is unknown; an {@link OptionError} (a
 * `RangeError`) if a preset, an option key, an option value, or a character
 * identifier is, or a definition of `characters` cannot be used (a
 * duplicate identifier, an empty or ambiguous spelling).
 * @throws {CharacterScopeError} If the character options reject a
 * character outside their scope (`outOfScope: "reject"`).
 */
export function convertGreekPassages(
  input: string,
  to: Format,
  options: ConversionOptions | PreparedOptions = {},
): string {
  const characters = charactersOf(options, input, to);
  if (characters !== undefined) {
    return characters.converter.convertGreekPassages(
      input,
      to,
      characters.options,
    );
  }
  assertTextInput(input);
  assertFormat(to);
  const { reading, writing } = conversionProfiles(options, true);
  return convertPassages(input, writerFor(to), reading, writing);
}

/**
 * {@link convertGreekPassages}, with the losses and the spans of
 * {@link convertDetailed}. The text copied keeps what it has, and its spans
 * in the output are those in the input, moved; the losses are those of the
 * passages.
 *
 * @example
 * ```ts
 * import { convertGreekPassagesDetailed } from "@humanities/greek-conversion";
 *
 * const result = convertGreekPassagesDetailed("voir ϐίος ;", "beta-code");
 * result.output; // → voir bi/os ;
 * result.losses.map((loss) => loss.code); // → ["removed-glyph-variant"]
 * ```
 *
 * @param to The format of the passages in the output.
 * @throws {TypeError} If `input` is not a string, or holds one of the
 * private-use characters that custom characters reserve; if an option group
 * has the wrong type, or prepared options are spread or given as `source`,
 * a group, or `characters`; if a definition of `characters` has the wrong
 * type.
 * @throws {RangeError} If the format is unknown; an {@link OptionError} (a
 * `RangeError`) if a preset, an option key, an option value, or a character
 * identifier is, or a definition of `characters` cannot be used (a
 * duplicate identifier, an empty or ambiguous spelling).
 * @throws {CharacterScopeError} If the character options reject a
 * character outside their scope (`outOfScope: "reject"`).
 */
export function convertGreekPassagesDetailed(
  input: string,
  to: Format,
  options: ConversionOptions | PreparedOptions = {},
): ConversionResult {
  const characters = charactersOf(options, input, to);
  if (characters !== undefined) {
    return characters.converter.convertGreekPassagesDetailed(
      input,
      to,
      characters.options,
    );
  }
  assertTextInput(input);
  assertFormat(to);
  const { reading, writing } = conversionProfiles(options, true);
  return convertPassagesDetailed(
    input,
    writerFor(to),
    readerFor(to),
    reading,
    writing,
  );
}

function runConversion(
  input: string,
  from: Format,
  to: Format,
  options: ConversionOptions | PreparedOptions,
): { source: Document; output: string; resolved: ResolvedConversionOptions } {
  assertTextInput(input);
  assertFormat(from);
  assertFormat(to);
  const { reading, writing: resolved } = conversionProfiles(options, true);
  const source = parseResolved(input, from, reading, true);
  return { source, output: encodeResolved(source, to, resolved), resolved };
}

/**
 * The converter of the character options of `options`, and the options it
 * converts with, without them: the converter that `prepareOptions()` made,
 * and the prepared options themselves; or one made from `characters`, which
 * a conversion with these options makes again at each call, after it has
 * checked `input` and the formats. `undefined` without character options,
 * the conversion's own path then.
 */
function charactersOf(
  options: ConversionOptions | PreparedOptions,
  input: string,
  from: Format,
  to?: Format,
):
  | { converter: Converter; options: ConversionOptions | PreparedOptions }
  | undefined {
  const prepared = preparedCharacters(options);
  if (prepared !== undefined) {
    return { converter: prepared as Converter, options };
  }
  const characters = givenCharacters(options);
  if (characters === undefined) return undefined;
  // The input and the formats first, as a conversion without characters
  // checks them before the options.
  assertTextInput(input);
  assertFormat(from);
  if (to !== undefined) assertFormat(to);
  const { characters: _, ...style } = options as ConversionOptions;
  return {
    converter: converterOf(characters, ownPreset(style)),
    options: style,
  };
}

/**
 * The preset of options without `characters`, given as an own property: one
 * given to Object.prototype is none, as the validation reads it.
 */
function ownPreset(style: StyleOptions): StyleOptions["preset"] {
  return Object.hasOwn(style, "preset") ? style.preset : undefined;
}

/**
 * The character options given in `options`, as the validation reads options:
 * an own enumerable property of an object, which a copy of prepared options
 * spread into it is not, whose own error the validation of the other options
 * gives. `undefined` without them.
 */
function givenCharacters(options: unknown): unknown {
  if (
    typeof options !== "object" || options === null ||
    Array.isArray(options) || hasPreparedMark(options) ||
    !Object.prototype.propertyIsEnumerable.call(options, "characters")
  ) {
    return undefined;
  }
  return (options as ConversionOptions).characters;
}

/**
 * Checks and resolves conversion options once, for any number of
 * conversions: the functions of this entry point take prepared options in
 * place of options.
 *
 * The options are those that the functions take: a preset by name, custom
 * options that override it, a `source` profile for reading the input, and
 * the characters of the conversion (`characters`). They are validated as
 * strictly, with the same errors. Prepare options once, outside a loop: the
 * result can be used for any number of conversions, and cannot be changed.
 * The functions resolve the defaults and each preset once anyway; other
 * options, they check and resolve at each call, which a short text, such
 * as a word, takes about twice as long to convert, and character options,
 * whose spellings and scope they make again, two to three times as long.
 * Options that are prepared already are returned as they are.
 *
 * A preset with no custom option is also exported as prepared options, by
 * the `./presets` entry point, which brings neither the validation nor the
 * table of the presets into a bundle. The `./core` entry point has a
 * `prepareOptions()` of its own, which refuses character options.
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
 * import { convert, prepareOptions } from "@humanities/greek-conversion";
 *
 * const sbl = prepareOptions({
 *   preset: "sbl-general",
 *   characters: { scope: "preset" },
 * });
 * convert("ὁ ϝάναξ", "greek", "transliteration", sbl); // → ho ϝanax
 * ```
 *
 * @throws {OptionError} If a preset, an option key, an option value, or a
 * character identifier is unknown, two values are incompatible, or a
 * definition of `characters` cannot be used (a duplicate identifier, an
 * empty or ambiguous spelling). An `OptionError` is a `RangeError`.
 * @throws {TypeError} If `options`, `source`, an option group, or a
 * definition of `characters` has the wrong type.
 */
export function prepareOptions(
  options: ConversionOptions | PreparedOptions = {},
): PreparedOptions {
  if (preparedProfiles(options) !== undefined) {
    return options as PreparedOptions;
  }
  const characters = givenCharacters(options);
  if (characters === undefined) {
    const { reading, writing } = resolveConversionProfiles(
      options as StyleOptions,
      true,
    );
    return makePrepared(writing, reading, null);
  }
  const { characters: _, ...style } = options as ConversionOptions;
  // The character options first, as a conversion checks them.
  const converter = converterOf(characters, ownPreset(style));
  const { reading, writing } = resolveConversionProfiles(style, true);
  return makePrepared(writing, reading, null, converter);
}
