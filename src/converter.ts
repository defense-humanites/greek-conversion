import { ALPHABET } from "./alphabet.ts";
import {
  encodeResolved,
  encodeTracked,
  parse,
  parseResolved,
  readerFor,
  writerFor,
} from "./conversion.ts";
import {
  type ConversionResult,
  type ConversionSpan,
  findConversionLosses,
  type OutputPositions,
} from "./losses.ts";
import {
  adjacentIndex,
  type DocumentContext,
  isBoundaryTransparent,
  isElisionMark,
  isKeptLetter,
  isVowel,
  keptLetter,
  markKeptInNumeral,
  sigmaEndsWord,
  startsTitleCaseWord,
} from "./context.ts";
import {
  assertFormat,
  assertTextInput,
  FORMATS,
  grapheme,
  literal,
} from "./model.ts";
import type {
  Document,
  Format,
  Grapheme,
  Letter,
  Literal,
  Token,
} from "./model.ts";
import {
  type ConversionOptions,
  DEFAULT_CONVERSION_OPTIONS,
  OptionError,
  type Preset,
  type ResolvedConversionOptions,
} from "./options.ts";
import { betaSigma, greekGlyphForm } from "./encode.ts";
import { decimalNumeralTokens } from "./orthography.ts";
import { perProfile, sealProfile } from "./profile_cache.ts";
import {
  conversionProfiles,
  isCharacterInPresetScope,
  presetChecksLetters,
  presetMappingIssue,
  withSteps,
} from "./presets.ts";
import { hasPreparedMark } from "./prepared_mark.ts";
import { type PreparedOptions, preparedProfiles } from "./prepared.ts";
import {
  type ReadPositions,
  readSpans,
  type SegmentMap,
  segmentMap,
  spansIn,
  type SpanTable,
} from "./parsers/positions.ts";
import {
  conversionSpans,
  convertPassages,
  type DetailedPassages,
  detailPassages,
  documentPassages,
  passageBounds,
  type PassageFinish,
  type ReadPassages,
} from "./passages.ts";
import { DOT_BELOW, parsePunctuation } from "./punctuation.ts";
import { shownValue } from "./shown.ts";

/**
 * What a conversion does with a recognized character outside its scope:
 * keeps it as the source writes it, and reports it, or rejects the text.
 */
export type OutOfScopeBehavior = "preserve" | "reject";

/**
 * The characters a conversion holds the text to: every character the
 * library knows, or those that the preset of the options provides for, as
 * the preset repertoire audit records them.
 */
export type CharacterScope = "library" | "preset";

/** One additional input spelling that resolves to a built-in Greek letter. */
export interface CharacterAlias {
  /** Built-in semantic letter that receives the additional spelling. */
  letter: Letter;
  /** Representation in which the spelling is recognized. */
  format: Format;
  /** Additional source spellings. Longest spellings are matched first. */
  spellings: readonly string[];
  /** Semantic case represented by every supplied spelling. */
  uppercase?: boolean;
  /** Allows the alias to take precedence over an existing parser match. */
  override?: boolean;
}

/**
 * Lowercase and optional uppercase spellings in one representation. Each form
 * should spell one letter: a later release may write a multi-letter uppercase
 * form in full capitals among capitals, as built-in letters are (see
 * `docs/character-extensions.md`, *Word context*).
 */
export interface CustomCharacterForms {
  /** Canonical lowercase spelling. */
  lowercase: string;
  /** Canonical uppercase spelling; derived mechanically when omitted. */
  uppercase?: string;
}

/** Direct spellings of one opaque user-defined character. */
export interface CustomCharacter {
  /** Stable identifier distinct from every built-in {@link Letter}. */
  id: string;
  /** Canonical spellings in every supported representation. */
  forms: Readonly<Record<Format, CustomCharacterForms>>;
  /** Allows its input spellings to take precedence over parser matches. */
  override?: boolean;
}

/**
 * The characters of a conversion (`characters` in its options): the
 * spellings and characters it adds, the characters it holds the text to,
 * and what it does with the others. The main entry point takes them; the
 * `./core` entry point does not.
 */
export interface CharacterOptions {
  /**
   * The characters the text is held to: every character the library knows
   * (`"library"`, the default), or those that the preset of the options
   * provides for (`"preset"`), which needs a preset.
   */
  scope?: CharacterScope;
  /**
   * What the conversion does with a recognized character outside its scope:
   * keeps it (`"preserve"`, the default), written as the source writes it
   * in its word, of the options only `text` changing it, and reports it; or
   * rejects the text (`"reject"`) with a {@link CharacterScopeError}.
   */
  outOfScope?: OutOfScopeBehavior;
  /**
   * The only characters converted, by identifier: built-in letters and
   * custom characters. Without it, every character is.
   */
  // `string & {}`: any identifier, the letters offered by an editor.
  repertoire?: readonly (Letter | (string & {}))[];
  /** Characters left out, after `repertoire`. */
  exclude?: readonly (Letter | (string & {}))[];
  /** Additional spellings of built-in letters. */
  aliases?: readonly CharacterAlias[];
  /** Opaque characters converted only through their declared forms. */
  custom?: readonly CustomCharacter[];
}

/** The character inventory of a converter. */
interface CharacterRepertoireDefinition {
  /** Exact allow-list. Omitting it enables every registered character. */
  repertoire?: readonly string[];
  /** Characters removed after the allow-list is resolved. */
  exclude?: readonly string[];
}

/**
 * The configuration of the internal converter that runs a conversion with
 * {@link CharacterOptions}: `preset` is the preset whose scope it holds the
 * text to, which the options name too.
 */
interface ConverterConfiguration extends CharacterRepertoireDefinition {
  /**
   * Preset options and audited built-in scope bound to every conversion. The
   * preset writes the output, and reads the input unless `source` describes
   * it.
   */
  preset?: Preset;
  /**
   * Preserves unsupported recognized input by default or rejects the
   * conversion. A preserved letter is written as the source writes it in its
   * word: of the conversion's options, only `text` changes it, as it changes
   * the whole text.
   */
  outOfScope?: OutOfScopeBehavior;
  /** Additional spellings of built-in semantic letters. */
  aliases?: readonly CharacterAlias[];
  /** Opaque characters converted only through their declared direct forms. */
  characters?: readonly CustomCharacter[];
}

/** Stable codes of the diagnostics of character options (`characters`). */
export type CharacterScopeDiagnosticCode =
  | "out-of-scope-character"
  | "undefined-preset-mapping"
  | "unresolved-preset-mapping";

/**
 * One recognized character outside the scope of the character options:
 * excluded, outside their repertoire, or lacking a defined mapping in the
 * preset whose scope they hold the text to.
 */
export interface CharacterScopeDiagnostic {
  /** Stable category suitable for programmatic handling. */
  code: CharacterScopeDiagnosticCode;
  /**
   * Zero-based token index in the source document as the conversion prepared
   * it, the document that `losses` and `spans` index as well: a custom form
   * preserved as several literals is reported at the first of them, and
   * `spans[index]` is where the character was read.
   */
  index: number;
  /**
   * Offset, in UTF-16 code units, of the character in the input as supplied:
   * the spelling recognized (an alias, a custom form, or the built-in
   * spelling).
   */
  offset: number;
  /** Length of that spelling in the input, in UTF-16 code units. */
  length: number;
  /**
   * Built-in letter name or user-defined character identifier, as
   * `repertoire` and `exclude` name it.
   */
  character: Letter | (string & {});
  /** Human-readable English explanation. */
  message: string;
}

/**
 * Error thrown when character options with `outOfScope: "reject"` meet
 * recognized characters outside their scope: `diagnostics` locates each.
 */
export class CharacterScopeError extends RangeError {
  /** Every rejected occurrence, indexed in the parsed source document. */
  readonly diagnostics: readonly CharacterScopeDiagnostic[];

  /** Creates an error with an immutable snapshot of the source diagnostics. */
  constructor(diagnostics: readonly CharacterScopeDiagnostic[]) {
    const onlyScope = diagnostics.every(({ code }) =>
      code === "out-of-scope-character"
    );
    super(
      `Conversion rejected: ${diagnostics.length} ${
        onlyScope ? "out-of-scope" : "unsupported"
      } ${diagnostics.length === 1 ? "character" : "characters"}.`,
    );
    this.name = "CharacterScopeError";
    this.diagnostics = Object.freeze(
      diagnostics.map((diagnostic) => Object.freeze({ ...diagnostic })),
    );
  }
}

/** A detailed result, its diagnostics included (`losses.ts`). */
type ConverterConversionResult = ConversionResult;

interface AliasEntry {
  kind: "alias";
  format: Format;
  spelling: string;
  normalized: readonly string[];
  letter: Letter;
  uppercase: boolean;
}

interface CustomEntry {
  kind: "custom";
  format: Format;
  spelling: string;
  normalized: readonly string[];
  id: string;
  uppercase: boolean;
  sentinel: string;
}

type InputEntry = AliasEntry | CustomEntry;

interface NormalizedCustomCharacter {
  id: string;
  forms: Readonly<Record<Format, Readonly<Required<CustomCharacterForms>>>>;
  lowercaseSentinel: string;
  uppercaseSentinel: string;
  override: boolean;
}

/**
 * One spelling the preprocessing replaced: the units it covered in the
 * normalized input and the units of its replacement in the preprocessed
 * text. Outside the matches, the two texts run unit for unit.
 */
interface Match {
  normalizedStart: number;
  normalizedEnd: number;
  valueStart: number;
  valueEnd: number;
}

interface PreprocessedInput {
  /** The text the reader receives: the input with the spellings replaced. */
  value: string;
  originals: ReadonlyMap<string, readonly string[]>;
  /** What was supplied, its normalized form, and the replacements made. */
  input: string;
  normalized: string;
  format: Format;
  matches: readonly Match[];
}

/** The formats and options of a conversion. */
interface Conversion {
  from: Format;
  to: Format;
  reading: ResolvedConversionOptions;
  writing: ResolvedConversionOptions;
}

interface PreparedSource {
  document: Document;
  diagnostics: readonly CharacterScopeDiagnostic[];
  /** The span in the supplied input of each token of `document`, if asked. */
  spans?: SpanTable;
  /**
   * The indices of the tokens of `document` that keep a letter out of scope,
   * in a source prepared with spans for a target, and whether one of these
   * letters has marks.
   */
  kept?: number[];
  keptMarks?: boolean;
}

const BUILTIN_LETTERS = new Set<string>(Object.keys(ALPHABET));

/** Whether a kept token's spelling holds a combining mark. */
function hasCombiningMark(token: Token): boolean {
  return token.kind === "literal" &&
    /\p{M}/u.test(token.value.normalize("NFD"));
}
const NO_ORIGINALS: ReadonlyMap<string, readonly string[]> = new Map();
const SENTINEL_START = 0xF0000;

/**
 * The options that write an alias's letter in place of its spelling, for the
 * reader: those of the conversion, but for the letter case of the whole
 * text, which the writer of the output applies. Changed here, the case would
 * reach the reader changed already, and its loss would go unreported
 * (`changed-case`).
 */
const aliasOptions = perProfile((options) =>
  options.text?.letterCase === undefined ||
    options.text.letterCase === "preserve"
    ? options
    : sealProfile({
      ...(options as ResolvedConversionOptions),
      text: {
        ...(options as ResolvedConversionOptions).text,
        letterCase: "preserve",
      },
    })
) as (options: ResolvedConversionOptions) => ResolvedConversionOptions;

/**
 * The conversion of a text with character options (`characters`): the main
 * entry point's functions make one from the options, or take the one that
 * `prepareOptions()` made, and hand it the conversion (`mod.ts`). Internal.
 *
 * Aliases resolve to built-in letters and therefore receive the complete
 * contextual behavior of those letters. New characters are deliberately
 * opaque: only direct format mapping and semantic case are guaranteed.
 */
export class Converter {
  readonly #entries: Readonly<Record<Format, readonly InputEntry[]>>;
  /** The characters that start a spelling of `#entries`, by format. */
  readonly #entryStarts: Readonly<Record<Format, ReadonlySet<string>>>;
  readonly #characters: ReadonlyMap<string, NormalizedCustomCharacter>;
  readonly #sentinels: ReadonlyMap<string, {
    character: NormalizedCustomCharacter;
    uppercase: boolean;
  }>;
  readonly #repertoire?: ReadonlySet<string>;
  readonly #excluded: ReadonlySet<string>;
  readonly #preset?: Preset;
  readonly #outOfScope: OutOfScopeBehavior;
  /** Whether a recognized letter can fall outside this converter's scope. */
  readonly #keepsLetters: boolean;

  /** Creates an isolated converter from copied and validated definitions. */
  constructor(configuration: ConverterConfiguration = {}) {
    this.#preset = configuration.preset;
    this.#outOfScope = configuration.outOfScope ?? "preserve";

    const characters = normalizeCharacters(configuration.characters ?? []);
    this.#characters = new Map(characters.map((value) => [value.id, value]));
    const sentinels: Array<
      readonly [string, {
        character: NormalizedCustomCharacter;
        uppercase: boolean;
      }]
    > = characters.flatMap((character) => [
      [character.lowercaseSentinel, { character, uppercase: false }] as const,
      [character.uppercaseSentinel, { character, uppercase: true }] as const,
    ]);
    this.#sentinels = new Map(sentinels);

    const aliases = normalizeAliases(configuration.aliases ?? []);
    const entries = buildEntries(aliases, characters);
    validateEntries(entries);
    this.#entries = {
      greek: freezeEntries(entries.filter((entry) => entry.format === "greek")),
      "beta-code": freezeEntries(
        entries.filter((entry) => entry.format === "beta-code"),
      ),
      transliteration: freezeEntries(
        entries.filter((entry) => entry.format === "transliteration"),
      ),
    };
    const startsOf = (format: Format) =>
      new Set(this.#entries[format].map((entry) => entry.normalized[0]));
    this.#entryStarts = {
      greek: startsOf("greek"),
      "beta-code": startsOf("beta-code"),
      transliteration: startsOf("transliteration"),
    };

    const known = new Set([...BUILTIN_LETTERS, ...this.#characters.keys()]);
    this.#repertoire = configuration.repertoire === undefined
      ? undefined
      : new Set(
        validateCharacterIds(configuration.repertoire, known, "repertoire"),
      );
    this.#excluded = new Set(
      validateCharacterIds(configuration.exclude ?? [], known, "exclude"),
    );
    this.#keepsLetters = this.#excluded.size > 0 ||
      this.#repertoire !== undefined ||
      this.#preset !== undefined && presetChecksLetters(this.#preset);

    Object.freeze(this);
  }

  /**
   * Converts text using this converter's immutable character registry,
   * with the options without their characters, or the prepared options that
   * hold this converter (`mod.ts`).
   *
   * @throws {CharacterScopeError} When the converter rejects characters
   * outside its scope.
   */
  convert(
    input: string,
    from: Format,
    to: Format,
    options: ConversionOptions | PreparedOptions = {},
  ): string {
    return this.#run(input, from, to, options).output;
  }

  /**
   * Converts text and reports both information loss and repertoire scope.
   * It takes options as {@link Converter.convert} does.
   *
   * @throws {CharacterScopeError} When the converter rejects characters
   * outside its scope.
   */
  convertDetailed(
    input: string,
    from: Format,
    to: Format,
    options: ConversionOptions | PreparedOptions = {},
  ): ConverterConversionResult {
    assertTextInput(input);
    assertFormat(from);
    assertFormat(to);
    const { reading, writing: resolved } = this.#resolveProfiles(options);
    const sourceInput = this.#preprocess(input, from, reading);
    const prepared = this.#prepareSource(
      sourceInput,
      from,
      reading,
      resolved,
      to,
      "spans",
    );
    this.#assertScope(prepared.diagnostics);
    const encoded = encodeTracked(prepared.document, to, resolved);
    const { output, map } = this.#postprocess(encoded.output, to, true);

    const targetInput = this.#preprocess(output, to, resolved);
    // The positions of the target, for the losses, recorded as it is read
    // where its letters read back as others (`convertDetailed()` of the
    // main entry point), and else read again only if the losses need them.
    const targetRead = this.#prepareSource(
      targetInput,
      to,
      resolved,
      resolved,
      undefined,
      to === "transliteration" &&
        resolved.transliteration.longVowels === "omit"
        ? "spans"
        : "none",
    );
    const target = targetRead.document;
    const inputSpans = prepared.spans!;
    const outputSpans = map === undefined ? encoded.spans : spansIn(
      encoded.spans.starts,
      encoded.spans.ends,
      prepared.document.length,
      map,
    );
    // Reading the output again with positions, only if the losses need it.
    let positions: OutputPositions | undefined;
    const lossesWith = (unreadKept?: ReadonlySet<number>) =>
      findConversionLosses(
        prepared.document,
        target,
        inputSpans,
        () =>
          positions ??= {
            written: outputSpans,
            read: targetRead.spans ?? this.#prepareSource(
              targetInput,
              to,
              resolved,
              resolved,
              undefined,
              "spans",
            ).spans!,
          },
        {
          glyphForm: writerFor(from).glyphForm,
          options: reading,
          format: from,
          target: to,
        },
        unreadKept,
      );
    // The letters kept as text, which may not read back (see
    // #unreadKeptLetters()).
    const kept = from === to ? undefined : prepared.kept;
    const conversion = { from, to, reading, writing: resolved };
    let losses = lossesWith(
      kept === undefined ? undefined : this.#unreadKeptLetters(
        kept,
        prepared,
        output,
        outputSpans,
        conversion,
      ),
    );
    if (
      kept !== undefined && prepared.keptMarks && losses.length === 0 &&
      !this.#convertsBack(input, output, conversion)
    ) {
      losses = lossesWith(new Set(kept));
    }
    const spans: ConversionSpan[] = new Array(prepared.document.length);
    for (let index = 0; index < spans.length; index++) {
      spans[index] = {
        inputStart: inputSpans.starts[index],
        inputEnd: inputSpans.ends[index],
        outputStart: outputSpans.starts[index],
        outputEnd: outputSpans.ends[index],
      };
    }

    return {
      output,
      lossy: losses.length > 0,
      losses,
      spans,
      diagnostics: prepared.diagnostics,
    };
  }

  /**
   * Converts the Greek passages of a text, and copies the rest as it is:
   * {@link convertGreekPassages} with this converter's characters and scope.
   * The converter's own Greek spellings, those of its aliases and the Greek
   * forms of its characters, belong to the passages, whatever characters
   * they are made of. It takes options as {@link Converter.convert} does.
   *
   * @param to The format of the passages in the output.
   * @throws {CharacterScopeError} When the converter rejects a character.
   */
  convertGreekPassages(
    input: string,
    to: Format,
    options: ConversionOptions | PreparedOptions = {},
  ): string {
    assertTextInput(input);
    assertFormat(to);
    const { reading, writing } = this.#resolveProfiles(options);
    const preprocessed = this.#preprocess(input, "greek", reading);
    const greekBounds = passageBounds(input, spellingRanges(preprocessed));
    // Without Greek, the text is copied: it has nothing in scope or out.
    if (greekBounds.length === 2) return input;
    const { passages } = this.#readPassages(
      preprocessed,
      greekBounds,
      to,
      reading,
      writing,
    );
    return convertPassages(
      input,
      writerFor(to),
      reading,
      writing,
      passages,
      this.#finishPassage(to),
    );
  }

  /**
   * {@link Converter.convertGreekPassages}, with the losses, the spans, and
   * the diagnostics of {@link Converter.convertDetailed}: the text copied
   * keeps what it has, and its spans in the output are those in the input,
   * moved.
   *
   * @param to The format of the passages in the output.
   * @throws {CharacterScopeError} When the converter rejects a character.
   */
  convertGreekPassagesDetailed(
    input: string,
    to: Format,
    options: ConversionOptions | PreparedOptions = {},
  ): ConverterConversionResult {
    assertTextInput(input);
    assertFormat(to);
    const { reading, writing } = this.#resolveProfiles(options);
    const preprocessed = this.#preprocess(input, "greek", reading);
    const { prepared, passages } = this.#readPassages(
      preprocessed,
      passageBounds(input, spellingRanges(preprocessed)),
      to,
      reading,
      writing,
    );
    const detailed = detailPassages(
      input,
      passages,
      writerFor(to),
      readerFor(to),
      writing,
      this.#finishPassage(to),
      (text) => {
        const target = this.#prepareSource(
          this.#preprocess(text, to, writing),
          to,
          writing,
          writing,
          undefined,
          "spans",
        );
        return { document: target.document, spans: target.spans! };
      },
    );
    const { output, source, inputSpans, outputSpans, target, targetSpans } =
      detailed;
    const lossesWith = (unreadKept?: ReadonlySet<number>) =>
      findConversionLosses(
        source,
        target,
        inputSpans,
        () => ({ written: outputSpans, read: targetSpans }),
        { glyphForm: greekGlyphForm, options: reading },
        unreadKept,
      );
    // The letters kept as text, which may not read back, as in
    // convertDetailed().
    const kept = to === "greek" ? undefined : prepared.kept;
    const conversion: Conversion = { from: "greek", to, reading, writing };
    let losses = lossesWith(
      kept === undefined ? undefined : this.#unreadKeptLetters(
        kept,
        prepared,
        output,
        outputSpans,
        conversion,
      ),
    );
    if (
      kept !== undefined && prepared.keptMarks && losses.length === 0 &&
      !this.#passagesConvertBack(input, detailed, conversion)
    ) {
      losses = lossesWith(new Set(kept));
    }
    return {
      output,
      lossy: losses.length > 0,
      losses,
      spans: conversionSpans(inputSpans, outputSpans),
      diagnostics: prepared.diagnostics,
    };
  }

  /**
   * The source of a conversion of Greek passages, prepared as
   * `convertDetailed()` prepares it, with the span of each token in the
   * input as supplied, and its passages: those of `greekBounds`, in which
   * the tokens that start in each go.
   */
  #readPassages(
    input: PreprocessedInput,
    greekBounds: readonly number[],
    to: Format,
    reading: ResolvedConversionOptions,
    writing: ResolvedConversionOptions,
  ): { prepared: PreparedSource; passages: ReadPassages } {
    const prepared = this.#prepareSource(
      input,
      "greek",
      reading,
      writing,
      to,
      "spans",
    );
    this.#assertScope(prepared.diagnostics);
    return {
      prepared,
      passages: documentPassages(
        input.input,
        greekBounds,
        prepared.document,
        prepared.spans!,
      ),
    };
  }

  /** What writes the forms of this converter's characters in a passage. */
  #finishPassage(to: Format): PassageFinish | undefined {
    if (this.#sentinels.size === 0) return undefined;
    return (text, track) => this.#postprocess(text, to, track);
  }

  /**
   * Whether each Greek passage of the output converts back to the canonical
   * passage of the input, as {@link Converter.#convertsBack} checks a whole
   * text.
   */
  #passagesConvertBack(
    input: string,
    { bounds, outputs }: DetailedPassages,
    { to, reading, writing }: Conversion,
  ): boolean {
    for (let k = 1; k + 1 < bounds.length; k += 2) {
      const passage = input.slice(bounds[k], bounds[k + 1]);
      if (
        this.#convertResolved(outputs[k], to, "greek", writing, reading) !==
        this.#convertResolved(passage, "greek", "greek", reading, reading)
      ) return false;
    }
    return true;
  }

  /**
   * The letters kept out of scope (`kept`) whose output does not convert back
   * to their spelling in the source, which `convertDetailed()` reports lost:
   * the source format may spell them, their case, or their marks with
   * characters that the target reads as those characters (`*a`, `a)`, `#2` in
   * Beta Code, `’a` under ISO 843). Each spelling is converted back once, as
   * the guarantees say: read with the options that wrote it and written with
   * those that read the source.
   */
  #unreadKeptLetters(
    kept: readonly number[],
    prepared: PreparedSource,
    output: string,
    spans: SpanTable,
    conversion: Conversion,
  ): ReadonlySet<number> | undefined {
    const { from, to, reading, writing } = conversion;
    const readsBack = new Map<string, boolean>();
    let unread: Set<number> | undefined;
    for (const index of kept) {
      const spelling = (prepared.document[index] as Literal).value;
      const written = output.slice(spans.starts[index], spans.ends[index]);
      const key = `${written}\u0000${spelling}`;
      let same = readsBack.get(key);
      if (same === undefined) {
        same = this.#convertResolved(written, to, from, writing, reading)
          .normalize("NFC") === spelling.normalize("NFC");
        readsBack.set(key, same);
      }
      if (!same) (unread ??= new Set()).add(index);
    }
    return unread;
  }

  /**
   * Whether the output converts back to the canonical source, as the
   * guarantees say: read with the options that wrote it and written with
   * those that read the source. A lossless conversion with letters kept with
   * marks may not, though each letter does alone: the target may read their
   * combining marks apart, and the letters after them otherwise (`ᾆωʹ`, with
   * alpha out of scope, gives `ᾆōʹ`, whose `ōʹ` reads back as a numeral under
   * decimal numerals). Checked only then, since it converts the text twice.
   */
  #convertsBack(
    input: string,
    output: string,
    { from, to, reading, writing }: Conversion,
  ): boolean {
    return this.#convertResolved(output, to, from, writing, reading) ===
      this.#convertResolved(input, from, from, reading, reading);
  }

  #run(
    input: string,
    from: Format,
    to: Format,
    options: ConversionOptions | PreparedOptions,
  ): { output: string } {
    assertTextInput(input);
    assertFormat(from);
    assertFormat(to);
    const { reading, writing: resolved } = this.#resolveProfiles(options);
    return {
      output: this.#convertResolved(input, from, to, reading, resolved),
    };
  }

  /** {@link convert} with resolved options, input and formats checked. */
  #convertResolved(
    input: string,
    from: Format,
    to: Format,
    reading: ResolvedConversionOptions,
    resolved: ResolvedConversionOptions,
  ): string {
    const preprocessed = this.#preprocess(input, from, reading);
    // Only a rejection shows the diagnostics, in the error it throws.
    const prepared = this.#prepareSource(
      preprocessed,
      from,
      reading,
      resolved,
      to,
      this.#outOfScope === "reject" ? "diagnostics" : "none",
    );
    this.#assertScope(prepared.diagnostics);
    const encoded = encodeResolved(prepared.document, to, resolved);
    return this.#postprocess(encoded, to).output;
  }

  #preprocess(
    input: string,
    format: Format,
    options: ResolvedConversionOptions,
  ): PreprocessedInput {
    for (const sentinel of this.#sentinels.keys()) {
      if (input.includes(sentinel)) {
        throw new TypeError(
          "Input contains a private-use scalar reserved for the custom characters of the options.",
        );
      }
    }

    const normalizedInput = normalizeSpelling(input, format);
    const entries = this.#entries[format];
    // Without aliases or characters of its own in this format, a converter
    // has nothing to replace: the reader receives the normalized text.
    if (entries.length === 0) {
      return {
        value: normalizedInput,
        originals: NO_ORIGINALS,
        input,
        normalized: normalizedInput,
        format,
        matches: [],
      };
    }
    const chars = Array.from(normalizedInput);
    const output: string[] = [];
    const originals = new Map<string, string[]>();
    const matches: Match[] = [];
    // Code-unit offset of character `scanned` in the normalized input, and
    // how much longer the output is so far than the input it replaces: only
    // computed at a match, which is rare.
    let scanned = 0;
    let scannedOffset = 0;
    let valueDelta = 0;
    const offsetOf = (index: number): number => {
      for (; scanned < index; scanned++) scannedOffset += chars[scanned].length;
      return scannedOffset;
    };

    const starts = this.#entryStarts[format];
    for (let index = 0; index < chars.length;) {
      const match = starts.has(chars[index])
        ? entries.find((entry) =>
          entry.normalized.every((char, offset) =>
            chars[index + offset] === char
          )
        )
        : undefined;

      if (match === undefined) {
        output.push(chars[index]);
        index++;
        continue;
      }

      let replacement: string;
      if (match.kind === "alias") {
        replacement = encodeResolved(
          [grapheme(match.letter, match.uppercase)],
          format,
          aliasOptions(options),
        );
      } else {
        replacement = match.sentinel;
        const values = originals.get(match.sentinel) ?? [];
        values.push(
          chars.slice(index, index + match.normalized.length).join(""),
        );
        originals.set(match.sentinel, values);
      }
      output.push(replacement);
      const normalizedStart = offsetOf(index);
      const normalizedEnd = offsetOf(index + match.normalized.length);
      const valueStart = normalizedStart + valueDelta;
      matches.push({
        normalizedStart,
        normalizedEnd,
        valueStart,
        valueEnd: valueStart + replacement.length,
      });
      valueDelta += replacement.length - (normalizedEnd - normalizedStart);
      index += match.normalized.length;
    }

    return {
      value: output.join(""),
      originals,
      input,
      normalized: normalizedInput,
      format,
      matches,
    };
  }

  /**
   * Parses the preprocessed input with the `reading` options and preserves or
   * rejects the characters outside the converter's scope, as the conversion
   * writes them with `options`. `positions` says which positions to report:
   * those of the diagnostics only, computed when there are any by reading the
   * text again with positions; those of every token of the document as well
   * (`spans`); or none, for a target document that is only compared.
   */
  #prepareSource(
    input: PreprocessedInput,
    format: Format,
    reading: ResolvedConversionOptions,
    options: ResolvedConversionOptions,
    target?: Format,
    positions: "diagnostics" | "spans" | "none" = "diagnostics",
  ): PreparedSource {
    const track = positions === "spans";
    // A transliterated letter kept out of scope is copied from where it was
    // read: a converter that can keep letters records it while reading, which
    // costs less than reading the text again.
    const read: ReadPositions | undefined = track ||
        format === "transliteration" && this.#keepsLetters
      ? { text: "", starts: [] }
      : undefined;
    const parsed = parseResolved(input.value, format, reading, true, read);
    const diagnostics: CharacterScopeDiagnostic[] = [];
    // The parsed token each diagnostic reports: its index in the prepared
    // document, where it may have become several literals, is the one the
    // diagnostic carries, like the losses and the spans.
    const reported: number[] = [];
    const occurrences = new Map<string, number>();
    // A converter that keeps every letter, its own characters included,
    // prepares each token as it was read.
    const asRead = !this.#keepsLetters;
    // The parsed token each prepared token comes from, where they differ.
    const origins: number[] | undefined = track && !asRead ? [] : undefined;
    // The letters kept as text, which may not read back from the target.
    let keptLetters: number[] | undefined;
    let keptMarks = false;
    const kept: KeptLetters = {
      parsed,
      format,
      reading,
      options,
      target,
      value: input.value,
      read,
    };

    let document: Document = parsed;
    if (!asRead) {
      const tokens: Token[] = [];
      for (let index = 0; index < parsed.length; index++) {
        const token = parsed[index];
        const before = diagnostics.length;
        const replaced = this.#prepareToken(
          token,
          index,
          parsed,
          input,
          format,
          reading,
          options,
          target,
          diagnostics,
          occurrences,
          kept,
        );
        if (diagnostics.length > before) {
          diagnostics[before].index = tokens.length;
          reported.push(index);
        }
        const count = replaced === undefined ? 1 : replaced.length;
        if (replaced === undefined) tokens.push(token);
        else tokens.push(...replaced);
        if (
          track && target !== undefined && count === 1 &&
          replaced !== undefined && isKeptLetter(replaced[0]) &&
          token.kind === "grapheme"
        ) {
          (keptLetters ??= []).push(tokens.length - 1);
          // A mark of the letter, or, before a numeral that decimal
          // numerals would write, of its kept spelling (the macron of `c̄`),
          // which the output may read apart from it. So may a dot below,
          // which is `?` in Beta Code, be apart from the spelling (`s3?`).
          const after = parsed[index + 1];
          if (
            token.diacritics.size > 0 ||
            after?.kind === "literal" && after.value === DOT_BELOW ||
            options.text.numerals === "decimal" && hasCombiningMark(replaced[0])
          ) {
            keptMarks = true;
          }
        }
        if (origins !== undefined) {
          for (let k = 0; k < count; k++) origins.push(index);
        }
      }
      document = tokens;
    }

    if (!track && (positions === "none" || diagnostics.length === 0)) {
      return { document, diagnostics };
    }

    // Where each parsed token was read, in the input as supplied.
    const parsedSpans = parsedInputSpans(
      input,
      read ?? readAgain(input.value, format, reading),
    );
    for (const [k, diagnostic] of diagnostics.entries()) {
      diagnostic.offset = parsedSpans.starts[reported[k]];
      diagnostic.length = parsedSpans.ends[reported[k]] - diagnostic.offset;
    }
    if (asRead) return { document, diagnostics, spans: parsedSpans };
    if (origins === undefined) return { document, diagnostics };

    // The literals an out-of-scope token became share its span.
    const starts = new Array<number>(document.length).fill(0);
    const ends = new Array<number>(document.length).fill(0);
    for (let index = 0; index < document.length; index++) {
      starts[index] = parsedSpans.starts[origins[index]];
      ends[index] = parsedSpans.ends[origins[index]];
    }
    return {
      document,
      diagnostics,
      spans: { starts, ends },
      kept: keptLetters,
      keptMarks,
    };
  }

  /**
   * The tokens that the parsed token at `index` becomes, out of scope, or
   * `undefined` when it stays as read.
   */
  #prepareToken(
    token: Token,
    index: number,
    parsed: Document,
    input: PreprocessedInput,
    format: Format,
    reading: ResolvedConversionOptions,
    options: ResolvedConversionOptions,
    target: Format | undefined,
    diagnostics: CharacterScopeDiagnostic[],
    occurrences: Map<string, number>,
    kept: KeptLetters,
  ): readonly Token[] | undefined {
    if (token.kind === "grapheme") {
      if (!this.#isAllowed(token.letter, parsed, index, kept)) {
        const numeral = inDecimalNumeral(kept, index);
        diagnostics.push(
          scopeDiagnostic(
            index,
            token.letter,
            this.#outOfScope,
            numeral,
          ),
        );
        return numeral ? [token] : keptTokens(kept, index);
      }
      const issue = this.#preset !== undefined && target !== undefined
        ? presetMappingIssue(this.#preset, token.letter, format, target)
        : undefined;
      // A letter of a numeral written as a number needs no mapping; one of a
      // numeral that stays letters does.
      if (issue === undefined || inDecimalNumeral(kept, index)) {
        return undefined;
      }
      diagnostics.push(
        mappingDiagnostic(index, token.letter, issue, this.#outOfScope),
      );
      return keptTokens(kept, index);
    }

    const custom = this.#sentinels.get(token.value);
    if (
      custom === undefined ||
      this.#isAllowed(custom.character.id, parsed, index, kept)
    ) {
      return undefined;
    }

    diagnostics.push(
      scopeDiagnostic(index, custom.character.id, this.#outOfScope),
    );
    const occurrence = occurrences.get(token.value) ?? 0;
    occurrences.set(token.value, occurrence + 1);
    const original = input.originals.get(token.value)?.[occurrence] ??
      customForm(custom.character, format, custom.uppercase, reading);
    return literalTokens(original);
  }

  /**
   * Writes the custom characters' forms in place of their sentinels. With
   * `track`, also returns, for each unit of `input` (and its length), the
   * range it became in the output: a sentinel's two units both become its
   * form.
   */
  #postprocess(
    input: string,
    format: Format,
    track = false,
  ): { output: string; map?: SegmentMap } {
    if (this.#sentinels.size === 0) return { output: input };
    const starts = track
      ? new Array<number>(input.length + 1).fill(0)
      : undefined;
    const ends = track
      ? new Array<number>(input.length + 1).fill(0)
      : undefined;
    let output = "";
    // Start of the run of ordinary units not yet copied to the output.
    let run = 0;
    // The units of a run keep their order: each becomes the one at the same
    // distance from the run's start in the output.
    const copyRun = (end: number) => {
      if (starts !== undefined && ends !== undefined) {
        const delta = output.length - run;
        for (let k = run; k < end; k++) {
          starts[k] = k + delta;
          ends[k] = k + delta + 1;
        }
      }
      output += input.slice(run, end);
    };
    for (let i = 0; i < input.length; i++) {
      const unit = input.charCodeAt(i);
      // Sentinels are private-use scalars of planes 15 and 16: a high
      // surrogate in U+DB80–U+DBFF followed by a low one.
      if (unit < 0xDB80 || unit > 0xDBFF || i + 1 >= input.length) continue;
      const sentinel = this.#sentinels.get(input.slice(i, i + 2));
      if (sentinel === undefined) continue;
      copyRun(i);
      const form = customForm(sentinel.character, format, sentinel.uppercase);
      if (starts !== undefined && ends !== undefined) {
        starts[i] = starts[i + 1] = output.length;
        ends[i] = ends[i + 1] = output.length + form.length;
      }
      output += form;
      i++;
      run = i + 1;
    }
    if (run === 0) return { output: input };
    copyRun(input.length);
    if (starts === undefined || ends === undefined) return { output };
    starts[input.length] = ends[input.length] = output.length;
    return { output, map: { starts, ends } };
  }

  /**
   * The profiles of one conversion: those of prepared options, which hold
   * this converter, or of the options given without their characters, which
   * name the preset of the converter's scope, if any (`mod.ts`).
   */
  #resolveProfiles(
    given: ConversionOptions | PreparedOptions,
  ): {
    reading: ResolvedConversionOptions;
    writing: ResolvedConversionOptions;
  } {
    return preparedProfiles(given) ?? conversionProfiles(given);
  }

  #assertScope(diagnostics: readonly CharacterScopeDiagnostic[]): void {
    if (this.#outOfScope === "reject" && diagnostics.length > 0) {
      throw new CharacterScopeError(diagnostics);
    }
  }

  /**
   * Whether the converter's scope holds the character at `index`: `kept`
   * keeps what the numerals of `document`, its parsed source, read for the
   * other letters (`isCharacterInPresetScope()`).
   */
  #isAllowed(
    id: string,
    document: Document,
    index: number,
    kept: KeptLetters,
  ): boolean {
    return !this.#excluded.has(id) &&
      (this.#repertoire === undefined || this.#repertoire.has(id)) &&
      (this.#preset === undefined ||
        isCharacterInPresetScope(
          this.#preset,
          id,
          document,
          index,
          kept.context ??= {},
        ));
  }
}

/**
 * The converter of a conversion with character options: `group` is
 * `characters`, checked as the other options are, and `preset` the preset
 * of the options, whose scope `scope: "preset"` holds the text to.
 *
 * A misspelled key never falls back to a default: an unknown key, at any
 * depth, an alias of no built-in letter, a value of `scope` or `outOfScope`
 * that is not accepted, or an identifier of `repertoire` or `exclude` that
 * names no character, throws an {@link OptionError} whose `path` names it
 * (`"characters.exclude[0]"`), as does a definition that cannot be used (an
 * empty or ambiguous spelling, a duplicate identifier, a spelling that
 * already has a meaning without `override`). A list, a definition, or a
 * field of the wrong type throws a `TypeError`.
 */
export function converterOf(
  group: unknown,
  preset: Preset | undefined,
): Converter {
  return new Converter(characterConfiguration(group, preset));
}

/** The accepted values of `characters.outOfScope`. */
const OUT_OF_SCOPE_BEHAVIORS: readonly OutOfScopeBehavior[] = [
  "preserve",
  "reject",
];
/** The accepted values of `characters.scope`. */
const CHARACTER_SCOPES: readonly CharacterScope[] = ["library", "preset"];

const GROUP_KEYS = [
  "scope",
  "outOfScope",
  "repertoire",
  "exclude",
  "aliases",
  "custom",
];
const ALIAS_KEYS = ["letter", "format", "spellings", "uppercase", "override"];
const CHARACTER_KEYS = ["id", "forms", "override"];
const FORM_KEYS = ["lowercase", "uppercase"];

/**
 * Checks the character options and makes the configuration of their
 * converter (see {@link converterOf}). The other values are checked where
 * the converter reads them.
 */
function characterConfiguration(
  group: unknown,
  preset: Preset | undefined,
): ConverterConfiguration {
  assertKeys(group, GROUP_KEYS, "characters");
  const { scope, outOfScope, aliases, custom, repertoire, exclude } =
    group as Record<string, unknown>;
  for (
    const [name, value, accepted] of [
      ["scope", scope, CHARACTER_SCOPES],
      ["outOfScope", outOfScope, OUT_OF_SCOPE_BEHAVIORS],
    ] as const
  ) {
    if (
      value === undefined || (accepted as readonly unknown[]).includes(value)
    ) {
      continue;
    }
    throw new OptionError(
      `Invalid value for characters.${name}: ${shownValue(value)}; ` +
        `expected one of ${
          accepted.map((item) => JSON.stringify(item)).join(", ")
        }.`,
      { path: `characters.${name}`, received: value, accepted },
    );
  }
  if (scope === "preset" && preset === undefined) {
    throw new OptionError(
      'characters.scope "preset" holds the text to the characters of the ' +
        "preset of the options, which name none.",
      { path: "characters.scope", received: scope, accepted: ["library"] },
    );
  }
  for (
    const [name, list] of Object.entries({
      aliases,
      custom,
      repertoire,
      exclude,
    })
  ) {
    if (list !== undefined && !Array.isArray(list)) {
      throw new TypeError(
        `Expected characters.${name} to be an array, received ${
          typeName(list)
        }.`,
      );
    }
  }
  (aliases as unknown[] | undefined)?.forEach((alias, index) => {
    const path = `characters.aliases[${index}]`;
    assertKeys(alias, ALIAS_KEYS, path);
    const { letter, format, spellings, uppercase, override } = alias as Record<
      string,
      unknown
    >;
    if (!(FORMATS as readonly unknown[]).includes(format)) {
      throw new OptionError(
        `Unknown format in ${path}.format: ${shownValue(format)}.`,
        { path: `${path}.format`, received: format, accepted: FORMATS },
      );
    }
    if (typeof letter !== "string" || !BUILTIN_LETTERS.has(letter)) {
      throw new OptionError(
        `Unknown letter in ${path}.letter: ${shownValue(letter)}.`,
        {
          path: `${path}.letter`,
          received: letter,
          accepted: [...BUILTIN_LETTERS],
        },
      );
    }
    if (!Array.isArray(spellings)) {
      throw new TypeError(
        `Expected ${path}.spellings to be an array, received ${
          typeName(spellings)
        }.`,
      );
    }
    spellings.forEach((spelling, at) => {
      assertType(spelling, "string", `${path}.spellings[${at}]`);
    });
    assertType(uppercase, "boolean", `${path}.uppercase`, true);
    assertType(override, "boolean", `${path}.override`, true);
  });
  (custom as unknown[] | undefined)?.forEach((character, index) => {
    const path = `characters.custom[${index}]`;
    assertKeys(character, CHARACTER_KEYS, path);
    const { id, forms, override } = character as Record<string, unknown>;
    assertType(id, "string", `${path}.id`);
    assertType(override, "boolean", `${path}.override`, true);
    assertKeys(forms, FORMATS, `${path}.forms`);
    for (const format of FORMATS) {
      const formsPath = `${path}.forms.${format}`;
      const spelled = (forms as Record<string, unknown>)[format];
      assertKeys(spelled, FORM_KEYS, formsPath);
      const { lowercase, uppercase } = spelled as Record<string, unknown>;
      assertType(lowercase, "string", `${formsPath}.lowercase`);
      assertType(uppercase, "string", `${formsPath}.uppercase`, true);
    }
  });
  return {
    preset: scope === "preset" ? preset : undefined,
    outOfScope: outOfScope as OutOfScopeBehavior | undefined,
    aliases: aliases as readonly CharacterAlias[] | undefined,
    characters: custom as readonly CustomCharacter[] | undefined,
    repertoire: repertoire as readonly string[] | undefined,
    exclude: exclude as readonly string[] | undefined,
  };
}

/**
 * Checks that a field of a definition has the expected type, or is absent
 * when it is optional.
 */
function assertType(
  value: unknown,
  type: "string" | "boolean",
  path: string,
  optional = false,
): void {
  if (typeof value === type || (optional && value === undefined)) return;
  throw new TypeError(
    `Expected ${path} to be a ${type}, received ${typeName(value)}.`,
  );
}

/**
 * The keys of a converter's configuration in rc.16 that the character
 * options name otherwise, by their path in them.
 */
const REPLACED_CHARACTER_KEYS: Readonly<Record<string, string>> = {
  "characters.characters": "characters.custom",
  "characters.outOfScopeBehavior": "characters.outOfScope",
};

/** Checks that `value` is an object with no key outside `keys`. */
function assertKeys(
  value: unknown,
  keys: readonly string[],
  path: string,
): void {
  if (
    value === null || typeof value !== "object" || Array.isArray(value) ||
    hasPreparedMark(value)
  ) {
    const name = path === "characters" ? "character options" : path;
    throw new TypeError(
      typeof value === "object" && value !== null && hasPreparedMark(value)
        ? `Expected ${name} to be an object, received ${typeName(value)}, ` +
          "which stand for all the options of a conversion: give the " +
          'character options as an object, as in { characters: { scope: "preset" } }.'
        : `Expected ${name} to be an object, received ${typeName(value)}.`,
    );
  }
  for (const [key, entry] of Object.entries(value)) {
    if (entry === undefined || keys.includes(key)) continue;
    const option = `${path}.${key}`;
    const replacement = Object.hasOwn(REPLACED_CHARACTER_KEYS, option)
      ? REPLACED_CHARACTER_KEYS[option]
      : undefined;
    throw new OptionError(
      `Unknown conversion option: ${option}${
        replacement !== undefined
          ? ` (${option} is now ${replacement})`
          : option === "characters.preset"
          ? ' (the preset is named in the options, and characters.scope: "preset" holds the text to its characters)'
          : ""
      }`,
      {
        path: option,
        received: undefined,
        accepted: keys,
        ...(replacement === undefined ? {} : { replacement }),
      },
    );
  }
}

function typeName(value: unknown): string {
  return value === null
    ? "null"
    : Array.isArray(value)
    ? "array"
    : typeof value === "object" && hasPreparedMark(value)
    ? preparedProfiles(value) === undefined
      ? "a copy of prepared options"
      : "prepared options"
    : typeof value;
}

/**
 * An `OptionError` for a value of a character definition that has the right
 * type but cannot be used: its `path` names the value, and no value is
 * listed as accepted, since the list is the caller's.
 */
function definitionError(
  message: string,
  path: string,
  received: unknown,
): OptionError {
  return new OptionError(message, { path, received, accepted: [] });
}

function normalizeAliases(
  definitions: readonly CharacterAlias[],
): readonly CharacterAlias[] {
  return definitions.map((definition, index) => {
    if (definition.spellings.length === 0) {
      throw definitionError(
        "A character alias must contain at least one spelling.",
        `characters.aliases[${index}].spellings`,
        [],
      );
    }
    return {
      ...definition,
      spellings: Object.freeze([...definition.spellings]),
    };
  });
}

function normalizeCharacters(
  definitions: readonly CustomCharacter[],
): readonly NormalizedCustomCharacter[] {
  const ids = new Set<string>();

  return definitions.map((definition, index) => {
    const path = `characters.custom[${index}]`;
    if (definition.id.length === 0) {
      throw definitionError(
        "A custom character identifier cannot be empty.",
        `${path}.id`,
        definition.id,
      );
    }
    if (BUILTIN_LETTERS.has(definition.id)) {
      throw definitionError(
        `Custom character identifier ${definition.id} names a built-in ` +
          "letter: give its spellings in characters.aliases, or name the " +
          "character otherwise.",
        `${path}.id`,
        definition.id,
      );
    }
    if (ids.has(definition.id)) {
      throw definitionError(
        `Duplicate character identifier: ${definition.id}.`,
        `${path}.id`,
        definition.id,
      );
    }
    ids.add(definition.id);

    const forms = Object.fromEntries(
      (["greek", "beta-code", "transliteration"] as const).map((format) => {
        const supplied = definition.forms[format];
        if (supplied.lowercase.length === 0) {
          throw definitionError(
            `Custom character ${definition.id} has an empty ${format} form.`,
            `${path}.forms.${format}.lowercase`,
            supplied.lowercase,
          );
        }
        return [
          format,
          Object.freeze({
            lowercase: supplied.lowercase,
            uppercase: supplied.uppercase ??
              deriveUppercase(supplied.lowercase, format),
          }),
        ];
      }),
    ) as Record<Format, Readonly<Required<CustomCharacterForms>>>;

    return Object.freeze({
      id: definition.id,
      forms: Object.freeze(forms),
      lowercaseSentinel: String.fromCodePoint(SENTINEL_START + index * 2),
      uppercaseSentinel: String.fromCodePoint(SENTINEL_START + index * 2 + 1),
      override: definition.override === true,
    });
  });
}

function buildEntries(
  aliases: readonly CharacterAlias[],
  characters: readonly NormalizedCustomCharacter[],
): readonly DefinedEntry[] {
  const entries: DefinedEntry[] = [];

  for (const [index, alias] of aliases.entries()) {
    for (const [at, spelling] of alias.spellings.entries()) {
      const normalized = normalizeSpelling(spelling, alias.format);
      entries.push({
        path: `characters.aliases[${index}].spellings[${at}]`,
        kind: "alias",
        format: alias.format,
        spelling,
        normalized: Array.from(normalized),
        letter: alias.letter,
        uppercase: alias.uppercase ?? isUppercase(spelling, alias.format),
        override: alias.override,
      });
    }
  }

  for (const [index, character] of characters.entries()) {
    for (const format of ["greek", "beta-code", "transliteration"] as const) {
      const forms = character.forms[format];
      const path = `characters.custom[${index}].forms.${format}`;
      entries.push({
        path: `${path}.lowercase`,
        kind: "custom",
        format,
        spelling: forms.lowercase,
        normalized: Array.from(normalizeSpelling(forms.lowercase, format)),
        id: character.id,
        uppercase: false,
        sentinel: character.lowercaseSentinel,
        override: character.override,
      });
      if (forms.uppercase !== forms.lowercase) {
        entries.push({
          path: `${path}.uppercase`,
          kind: "custom",
          format,
          spelling: forms.uppercase,
          normalized: Array.from(normalizeSpelling(forms.uppercase, format)),
          id: character.id,
          uppercase: true,
          sentinel: character.uppercaseSentinel,
          override: character.override,
        });
      }
    }
  }

  return entries;
}

/** An entry with what it may override, and the path of its spelling. */
type DefinedEntry = InputEntry & { override?: boolean; path: string };

function validateEntries(entries: readonly DefinedEntry[]): void {
  const seen = new Map<string, InputEntry>();

  for (const entry of entries) {
    if (entry.normalized.length === 0) {
      throw definitionError(
        "A character spelling cannot be empty.",
        entry.path,
        entry.spelling,
      );
    }
    const key = `${entry.format}\0${entry.normalized.join("")}`;
    const previous = seen.get(key);
    if (previous !== undefined) {
      throw definitionError(
        `Ambiguous ${entry.format} character spelling: ${entry.spelling}.`,
        entry.path,
        entry.spelling,
      );
    }
    seen.set(key, entry);

    const spelling = entry.normalized.join("");
    const parsed = parse(spelling, entry.format);
    const rawLiterals = Array.from(spelling);
    const shadowsMeaning =
      rawLiterals.some((value) =>
        parsePunctuation(value, entry.format) !== undefined
      ) || parsed.length !== rawLiterals.length ||
      parsed.some((token, index) =>
        token.kind !== "literal" || token.value !== rawLiterals[index]
      );
    if (shadowsMeaning && entry.override !== true) {
      throw definitionError(
        `${entry.format} spelling ${entry.spelling} already has a meaning; set override to true to replace it.`,
        entry.path,
        entry.spelling,
      );
    }
  }
}

function freezeEntries(entries: readonly InputEntry[]): readonly InputEntry[] {
  return Object.freeze(
    [...entries].sort((left, right) =>
      right.normalized.length - left.normalized.length
    ).map((entry) => Object.freeze({ ...entry })),
  );
}

/**
 * Checks the identifiers of `repertoire` or `exclude`: one that names no
 * character throws an `OptionError` whose `path` is its place in the list and
 * whose `accepted` lists the identifiers of the converter.
 */
function validateCharacterIds(
  values: readonly string[],
  known: ReadonlySet<string>,
  name: "repertoire" | "exclude",
): readonly string[] {
  return values.map((value, index) => {
    if (!known.has(value)) {
      const path = `characters.${name}[${index}]`;
      throw new OptionError(
        `Unknown character identifier in ${path}: ${shownValue(value)}.`,
        { path, received: value, accepted: [...known] },
      );
    }
    return value;
  });
}

function normalizeSpelling(value: string, format: Format): string {
  return format === "beta-code"
    ? value.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
    : value.normalize("NFD");
}

function deriveUppercase(value: string, format: Format): string {
  if (format === "beta-code") return `*${value}`;
  const locale = format === "greek" ? "el" : undefined;
  const chars = Array.from(value);
  if (chars.length === 0) return value;
  chars[0] = locale === undefined
    ? chars[0].toUpperCase()
    : chars[0].toLocaleUpperCase(locale);
  return chars.join("");
}

function isUppercase(value: string, format: Format): boolean {
  if (format === "beta-code") return value.startsWith("*");
  const locale = format === "greek" ? "el" : undefined;
  const lowercase = locale === undefined
    ? value.toLowerCase()
    : value.toLocaleLowerCase(locale);
  return value !== lowercase;
}

function customForm(
  character: NormalizedCustomCharacter,
  format: Format,
  uppercase: boolean,
  options?: ResolvedConversionOptions,
): string {
  let value = uppercase
    ? character.forms[format].uppercase
    : character.forms[format].lowercase;
  if (format === "beta-code" && options !== undefined) {
    const semanticPrefix = value.startsWith("*") ? "*" : "";
    const base = semanticPrefix === "" ? value : value.slice(1);
    value = semanticPrefix +
      (options.betaCode.case === "uppercase"
        ? base.toUpperCase()
        : base.toLowerCase());
  }
  return value;
}

function scopeDiagnostic(
  index: number,
  character: string,
  behavior: OutOfScopeBehavior,
  numeral = false,
): CharacterScopeDiagnostic {
  return {
    code: "out-of-scope-character",
    index,
    offset: 0,
    length: 0,
    character,
    message:
      `Character ${character} is outside the scope of the character options and was ${
        outcome(behavior, numeral)
      }.`,
  };
}

/**
 * What became of an out-of-scope character: under `numerals: "decimal"`, a
 * letter of a numeral is written in the number.
 */
function outcome(
  behavior: OutOfScopeBehavior,
  numeral: boolean,
): string {
  if (behavior === "reject") return "rejected";
  return numeral ? "written in a decimal numeral" : "preserved literally";
}

function mappingDiagnostic(
  index: number,
  character: string,
  code: "undefined-preset-mapping" | "unresolved-preset-mapping",
  behavior: OutOfScopeBehavior,
): CharacterScopeDiagnostic {
  const reason = code === "undefined-preset-mapping"
    ? "has no ISO 843 conversion"
    : "cannot be identified unambiguously with ISO 843's koppa";
  return {
    code,
    index,
    offset: 0,
    length: 0,
    character,
    message: `Character ${character} ${reason} and was ${
      outcome(behavior, false)
    }.`,
  };
}

function literalTokens(value: string): readonly Token[] {
  return Array.from(value).map(literal);
}

/**
 * The letters of a source document that a converter keeps as they were, and
 * what writes them, found once for all of them.
 */
interface KeptLetters {
  readonly parsed: Document;
  readonly format: Format;
  /** The options the source was read with. */
  readonly reading: ResolvedConversionOptions;
  /** The options that write the output. */
  readonly options: ResolvedConversionOptions;
  /** The format they write, when the conversion writes one. */
  readonly target: Format | undefined;
  /** The preprocessed text the document was read from. */
  readonly value: string;
  /** Where each token was read in it, when the reading recorded it. */
  read?: ReadPositions;
  /** The options that write them in Greek or Beta Code (`keptOptions()`). */
  writing?: ResolvedConversionOptions;
  /** The last word written with them (`writtenWord()`). */
  word?: WrittenWord;
  /** The tokens of decimal numerals (`decimalNumeralTokens()`). */
  numerals?: Uint8Array;
  /** What a writer finds once in the parsed document (`sigmaEndsWord()`). */
  context?: DocumentContext;
  /** How the output reads each kept spelling alone (`readsBackAsLetter()`). */
  readBack?: Map<string, Grapheme | null>;
}

/**
 * The tokens `start` to `end` of a document, written in its format, with the
 * span of each in the output.
 */
interface WrittenWord {
  readonly start: number;
  readonly end: number;
  /** Its tokens, with the sigma shapes that the whole source gives. */
  readonly tokens: readonly Token[];
  readonly output: string;
  readonly spans: SpanTable;
}

/**
 * Whether the letter at `index` belongs to a numeral that `numerals:
 * "decimal"` writes as a number. Such a letter stays a letter, outside the
 * converter's scope or not, so that the numeral is written as one number, as
 * the transformations of the whole text are.
 */
function inDecimalNumeral(kept: KeptLetters, index: number): boolean {
  if (kept.options.text.numerals !== "decimal") return false;
  kept.numerals ??= decimalNumeralTokens(
    kept.parsed,
    kept.options,
    kept.target ?? "greek",
  );
  return kept.numerals[index] === 1;
}

/**
 * The literal that keeps the letter at `index` as it was, outside the
 * converter's scope: its spelling in the source format (`keptSpelling()`),
 * in one literal that is a letter of its word, with the case it takes in the
 * output (`keptLetter()`). One literal, so that a reader that reorders its
 * marks reads it back whole.
 */
function keptTokens(kept: KeptLetters, index: number): readonly Token[] {
  const uppercase = keptCase(kept, index);
  const spelling = keptSpelling(kept, index, uppercase);
  if (spelling === "") return [];
  const source = kept.parsed[index];
  const token = keptLetter(
    spelling,
    uppercase,
    source.kind === "grapheme" ? source.letter : undefined,
  );
  // A letter of a chain of numerals that stays letters: the writer of
  // numerals keeps the chain whole (`writtenNumerals()`) where the output
  // reads the letter back as that letter. A spelling it does not read so
  // (another format, or a transliteration restyled: iso-843's `v` under
  // sbl) gets no mark, and the chain is ended there as without the letter.
  if (
    kept.numerals?.[index] === 2 && kept.format === kept.target &&
    readsBackAsLetter(kept, spelling, index)
  ) {
    markKeptInNumeral(token);
  }
  return [token];
}

/**
 * Whether the output's reader reads `spelling` alone as the letter at `index`,
 * with its marks: a reader that reads `ô` as a bare omega (sbl-general) would
 * read the chain back with another letter. A smooth breathing that the
 * reader adds is left aside, which it infers on a vowel read alone, at the
 * start of a word; one that the letter has and the spelling lost is not
 * (`Ἀ` kept as `Α` under `letterCase: "uppercase"`).
 */
function readsBackAsLetter(
  kept: KeptLetters,
  spelling: string,
  index: number,
): boolean {
  kept.readBack ??= new Map();
  let read = kept.readBack.get(spelling);
  if (read === undefined) {
    const tokens = parseResolved(spelling, kept.target!, kept.options);
    read = tokens.length === 1 && tokens[0].kind === "grapheme"
      ? tokens[0]
      : null;
    kept.readBack.set(spelling, read);
  }
  const letter = kept.parsed[index] as Grapheme;
  return read !== null && read.letter === letter.letter &&
    sameMarksButSmooth(read, letter);
}

function sameMarksButSmooth(read: Grapheme, letter: Grapheme): boolean {
  for (const mark of read.diacritics) {
    if (mark !== "smooth" && !letter.diacritics.has(mark)) return false;
  }
  for (const mark of letter.diacritics) {
    if (!read.diacritics.has(mark)) return false;
  }
  return true;
}

/** Whether the letter at `index` is a capital in the output: `text.letterCase` applies to it. */
function keptCase(kept: KeptLetters, index: number): boolean {
  switch (kept.options.text.letterCase) {
    case "uppercase":
      return true;
    case "lowercase":
      return false;
    case "title":
      return startsTitleCaseWord(kept.parsed, index);
    default:
      return (kept.parsed[index] as Grapheme).uppercase;
  }
}

/**
 * How the source writes the letter at `index`, in its word, with only the
 * transformations of the whole text (`text`) applied. Greek and Beta Code
 * are written in their canonical spelling, which notes every mark and shape
 * they can note (`writtenSpelling()`). A transliteration is copied from the
 * source (`copiedSpelling()`): its spelling depends on options, some of which
 * leave marks out, and no options would write every source again.
 */
function keptSpelling(
  kept: KeptLetters,
  index: number,
  uppercase: boolean,
): string {
  return kept.format === "transliteration"
    ? copiedSpelling(kept, index, uppercase)
    : writtenSpelling(kept, index, uppercase);
}

/**
 * The span of the letter at `index` in its word, written in Greek or Beta
 * Code with the source's own marks and shapes and the conversion's letter
 * case (`keptOptions()`). A sigma whose shape the source does not note, a
 * capital that the letter case lowercases, takes the shape of its place in
 * the whole source, which may depend on a quotation opened before its word.
 * A mark that the reader does not know, written after a letter with marks,
 * shares the letter's span in Greek, whose normalization writes them as one
 * cluster (`ἅ̇`): the letter is then written alone, in the case `uppercase`
 * gives it, since the mark stays a literal of its own after it.
 */
function writtenSpelling(
  kept: KeptLetters,
  index: number,
  uppercase: boolean,
): string {
  const options = kept.writing ??= keptOptions(kept.options.text.letterCase);
  let word = kept.word;
  if (word === undefined || index < word.start || index >= word.end) {
    word = kept.word = writtenWord(kept, index, options);
  }
  const position = index - word.start;
  let spelling = sharesSpan(word.spans, position)
    ? encodeResolved(
      [{ ...word.tokens[position] as Grapheme, uppercase }],
      kept.format,
      keptOptions("preserve"),
    )
    : word.output.slice(
      word.spans.starts[position],
      word.spans.ends[position],
    );
  const token = kept.parsed[index] as Grapheme;
  if (kept.format !== "beta-code") return spelling;
  // Beta Code writes an overline around a run of letters, whose first and
  // last spans take its `<` and `>`: a letter kept alone is a run of its own.
  const overlined = token.diacritics.has("overline");
  if (overlined) spelling = spelling.replace(/^</, "").replace(/>$/, "");
  // Whether a small sigma takes its Beta Code (`s1`, `s2`) depends on its
  // place, which a quotation opened before its word or the word after an
  // apostrophe decide: it is decided on the whole source.
  if (token.letter === "sigma" && SMALL_SIGMA_CODE.test(spelling)) {
    spelling = spelling.replace(
      SMALL_SIGMA_CODE,
      betaSigma(
        kept.parsed,
        index,
        { ...token, uppercase: false },
        options,
        kept.context ??= {},
      ),
    );
  }
  return overlined ? `<${spelling}>` : spelling;
}

/** Whether the span of the token at `position` overlaps a neighbour's. */
function sharesSpan({ starts, ends }: SpanTable, position: number): boolean {
  return position > 0 && ends[position - 1] > starts[position] ||
    position + 1 < starts.length && starts[position + 1] < ends[position];
}

/** A small sigma at the start of its Beta Code, with its code. */
const SMALL_SIGMA_CODE = /^s[123]?/;

/**
 * The word of the letter at `index`, with the token on either side of it (a
 * space, a keraia, an apostrophe), written in the source format. Before an
 * apostrophe, it takes the token before it too, which title case reads
 * (`startsTitleCaseWord()`: `τ’ἀνήρ` keeps a small alpha). Only the
 * shape of a sigma depends on more than the word, and is decided on the whole
 * source (here for Greek, in `writtenSpelling()` for the Beta Code sigma
 * codes), so that a conversion writes no more of the source again than the
 * words of the letters it keeps.
 */
function writtenWord(
  kept: KeptLetters,
  index: number,
  options: ResolvedConversionOptions,
): WrittenWord {
  const document = kept.parsed;
  const inWord = (token: Token) =>
    token.kind === "grapheme" || isBoundaryTransparent(token);
  let start = index;
  while (start > 0 && inWord(document[start - 1])) start--;
  let end = index + 1;
  while (end < document.length && inWord(document[end])) end++;
  start = Math.max(0, start - 1);
  if (isElisionMark(document[start])) {
    start = Math.max(0, adjacentIndex(document, start, -1));
  }
  end = Math.min(document.length, end + 1);

  const tokens = document.slice(start, end);
  if (kept.format === "greek") {
    for (let k = 0; k < tokens.length; k++) {
      const token = tokens[k];
      if (
        token.kind !== "grapheme" || token.letter !== "sigma" ||
        token.glyphVariant !== undefined
      ) continue;
      const context = kept.context ??= {};
      tokens[k] = {
        ...token,
        glyphVariant: sigmaEndsWord(document, start + k, context)
          ? "final-sigma"
          : "medial-sigma",
      };
    }
  }
  const { output, spans } = encodeTracked(tokens, kept.format, options);
  return { start, end, tokens, output, spans };
}

/**
 * The options that write a letter kept as it was in Greek or Beta Code: the
 * canonical spelling of its format (the defaults, whatever `betaCode`
 * options the conversion has, since no reader needs them), the sigma shapes
 * of the source (`greek.sigma` and `greek.finalSigma` set to `"preserve"`),
 * and, of the conversion's options, only the letter case, which `text`
 * applies to the whole text, with its step (`withSteps()`). A sign that
 * stands for several letters (`ϗ`) is written as its letters, each in a
 * span of its own, so that a letter kept from it is written alone.
 */
function keptOptions(
  letterCase: ResolvedConversionOptions["text"]["letterCase"],
): ResolvedConversionOptions {
  const defaults = DEFAULT_CONVERSION_OPTIONS;
  return withSteps({
    transliteration: { ...defaults.transliteration },
    greek: {
      ...defaults.greek,
      sigma: "preserve",
      finalSigma: "preserve",
      ligatures: "standard",
    },
    betaCode: { ...defaults.betaCode },
    text: { ...defaults.text, letterCase },
    diacritics: { ...defaults.diacritics },
  });
}

/**
 * The spelling of the transliterated letter at `index` as the source wrote
 * it (`ng` keeps its `n`, a macron or a coronis stays), in the case the
 * letter takes. The `h` of a rough breathing on a diphthong, written before
 * both vowels, goes with the vowel that has the breathing (`hoi`: `o`, and
 * `hi`). A letter whose spelling the reader shares with a neighbour, as the
 * two letters of a modern digraph do (`b` for μπ), is written alone, as the
 * source was read.
 */
function copiedSpelling(
  kept: KeptLetters,
  index: number,
  uppercase: boolean,
): string {
  const { text, starts } = kept.read ??= readAgain(
    kept.value,
    kept.format,
    kept.reading,
  );
  const empty = (k: number) =>
    k >= 0 && k < kept.parsed.length && starts[k] === starts[k + 1];
  const token = kept.parsed[index] as Grapheme;
  if (empty(index) || empty(index - 1) || empty(index + 1)) {
    return encodeResolved(
      [{ ...token, uppercase }],
      kept.format,
      {
        ...keptOptions("preserve"),
        transliteration: kept.reading.transliteration,
      },
    );
  }

  let spelling = text.slice(starts[index], starts[index + 1]).normalize("NFC");
  if (isVowel(token.letter)) {
    const rough = token.diacritics.has("rough");
    if (!rough && /^[hH]/.test(spelling)) spelling = spelling.slice(1);
    else if (rough && !/[hH]|\u0314/.test(spelling)) {
      spelling = (uppercase && !/\p{Ll}/u.test(spelling) ? "H" : "h") +
        spelling;
    }
  }
  switch (kept.options.text.letterCase) {
    case "uppercase":
      return spelling.toUpperCase();
    case "lowercase":
      return spelling.toLowerCase();
    case "title":
      return uppercase
        ? capitalized(spelling.toLowerCase())
        : spelling.toLowerCase();
    default:
      // The letter keeps the case it was read with, which the h of another
      // vowel may have carried (`Hoi`), or which its own h takes (`HOI`).
      return uppercase === /\p{Lu}/u.test(spelling)
        ? spelling
        : uppercase
        ? capitalized(spelling)
        : spelling.toLowerCase();
  }
}

/** The spelling with its first letter in capitals (`th` → `Th`). */
function capitalized(spelling: string): string {
  return spelling.replace(/\p{L}/u, (letter) => letter.toUpperCase());
}

/** Reads the preprocessed text again, for its positions only. */
function readAgain(
  value: string,
  format: Format,
  options: ResolvedConversionOptions,
): ReadPositions {
  const read: ReadPositions = { text: "", starts: [] };
  parseResolved(value, format, options, true, read);
  return read;
}

/**
 * The span in the supplied input of each token read from the preprocessed
 * text: the reader's positions are mapped to the preprocessed text, then
 * through the replacements to the normalized input, then through the
 * normalization to the input as supplied. The tokens read from one
 * replacement (an alias written in its canonical spelling, a custom
 * character's sentinel) share the span of the spelling it replaced.
 */
function parsedInputSpans(
  input: PreprocessedInput,
  read: ReadPositions,
): SpanTable {
  const inValue = readSpans(input.value, read);
  const map = sourceMap(input);
  return map === undefined
    ? inValue
    : spansIn(inValue.starts, inValue.ends, inValue.starts.length, map);
}

/**
 * Where the converter's spellings were found in the input as supplied: the
 * start and the end of each in turn. In Greek, they belong to the passages
 * of `convertGreekPassages()`, whatever characters they are made of.
 */
function spellingRanges(input: PreprocessedInput): number[] {
  if (input.matches.length === 0) return [];
  const nfd = segmentMap(input.normalized, input.input, "to", "NFD");
  const ranges: number[] = [];
  for (const { normalizedStart: start, normalizedEnd: end } of input.matches) {
    ranges.push(
      nfd === undefined ? start : nfd.starts[start],
      nfd === undefined ? end : nfd.ends[end - 1],
    );
  }
  return ranges;
}

/**
 * For each unit of the preprocessed text (and its length), the range of the
 * supplied input it came from, or undefined when the two are the same text.
 * Between the replacements the preprocessed and the normalized texts run unit
 * for unit, and the normalized text is aligned with the supplied one segment
 * by segment (Beta Code is only lowercased, unit for unit).
 */
function sourceMap(input: PreprocessedInput): SegmentMap | undefined {
  const { value, normalized, matches, format } = input;
  const nfd = format === "beta-code"
    ? undefined
    : segmentMap(normalized, input.input, "to", "NFD");
  if (matches.length === 0) return nfd;

  const starts = new Array<number>(value.length + 1).fill(0);
  const ends = new Array<number>(value.length + 1).fill(0);
  let v = 0;
  let n = 0;
  const copy = (until: number) => {
    for (; v < until; v++, n++) {
      starts[v] = nfd === undefined ? n : nfd.starts[n];
      ends[v] = nfd === undefined ? n + 1 : nfd.ends[n];
    }
  };
  for (const match of matches) {
    copy(match.valueStart);
    const start = nfd === undefined
      ? match.normalizedStart
      : nfd.starts[match.normalizedStart];
    const end = nfd === undefined
      ? match.normalizedEnd
      : nfd.ends[match.normalizedEnd - 1];
    for (; v < match.valueEnd; v++) {
      starts[v] = start;
      ends[v] = end;
    }
    n = match.normalizedEnd;
  }
  copy(value.length);
  starts[value.length] = ends[value.length] = input.input.length;
  return { starts, ends };
}
