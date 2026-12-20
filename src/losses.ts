import type { WriterHooks } from "./codec.ts";
import type { CharacterScopeDiagnostic } from "./converter.ts";
import { type DocumentContext, isTonosKeraia, isVowel } from "./context.ts";
import { preservesDiacritic } from "./diacritics.ts";
import { ACCENTS } from "./kai_accent.ts";
import { sharedMask } from "./model.ts";
import type {
  Diacritic,
  Document,
  Format,
  GlyphVariant,
  Grapheme,
  Token,
} from "./model.ts";
import type { ConversionOptions } from "./options.ts";
import type { SpanTable } from "./parsers/positions.ts";

/** Machine-readable categories of information loss. */
export type ConversionLossCode =
  | "changed-case"
  | "removed-glyph-variant"
  | "added-glyph-variant"
  | "removed-diacritic"
  | "added-diacritic"
  | "displaced-diacritic"
  | "inferred-breathing"
  | "unrepresented-grapheme"
  | "unrepresented-literal";

/**
 * One difference between a source token and what the rendered target reads
 * back as: a distinction of the source that the target does not retain, or a
 * mark or letter form that it adds (`"added-diacritic"`,
 * `"added-glyph-variant"`) or reads back with (`"inferred-breathing"`).
 */
export interface ConversionLoss {
  /** Stable category suitable for programmatic handling. */
  code: ConversionLossCode;
  /** Zero-based token index in the canonical source document. */
  index: number;
  /**
   * Offset, in UTF-16 code units, of the source token in the input as
   * supplied: `spans[index].inputStart` of the result.
   */
  offset: number;
  /** Length of the source token in the input, in UTF-16 code units. */
  length: number;
  /** Human-readable English explanation. */
  message: string;
  /**
   * The affected semantic mark when {@link code} is `"removed-diacritic"`,
   * `"added-diacritic"`, `"displaced-diacritic"`, or `"inferred-breathing"`:
   * the smooth breathing of an unmarked initial vowel, or the rough one of a
   * capital rho that starts a word, unmarked or whose smooth breathing is
   * left out, which transliteration writes `RH`, or of
   * the second rho of a pair that a cut word separates (`Πύρ-` and `ρος` give
   * `Pýr-` and `rhos`).
   * An added diacritic is the diaeresis that transliteration writes on a
   * contextual `y`, or Greek output in capitals under `greek.capitalMarks`,
   * the accent of `καί` that `greek.kaiAccent` writes for `ϗ`, or a
   * breathing that `greek.doubleRho` writes on a double rho read from a
   * transliteration that writes it (`rho: "marked"`), or the `h` of a vowel
   * written after a rho, which reads back as the rough breathing of the rho
   * under `rho: "marked"` (`rohi` gives `rhoi`).
   */
  diacritic?: Diacritic;
  /**
   * The source glyph variant when {@link code} is `"removed-glyph-variant"`,
   * such as `"beta-symbol"` for `ϐ`, and the variant the target writes when
   * it is `"added-glyph-variant"`: a sigma read from `s` under
   * `lunateSigma: "c"`, written `ϲ` under `greek.sigma: "lunate"`
   * (`"lunate-sigma"`), converts back to `c`.
   */
  glyphVariant?: GlyphVariant;
}

/**
 * Where one source token was read in the input and where its output was
 * written, as ranges of UTF-16 code units (the unit of `String.length`,
 * `slice()` and editor selections), start included and end excluded.
 *
 * Spans are in order: their starts and their ends never decrease. Input
 * spans cover the input without gaps; a token read from part of a character
 * that the previous token also draws on (a stray mark of a precomposed
 * letter) has that character's span, inside the previous token's and ending
 * with it. Output spans cover the output; several tokens written as one share
 * a span (a Greek numeral written as a decimal number, a whitespace run
 * collapsed to one space, the two letters of a modern digraph), and a token
 * the output has nothing for has an empty span where the output of the next
 * token starts. See the positions contract in `docs/conversion-analysis.md`.
 */
export interface ConversionSpan {
  /** Offset of the token's first code unit in the input as supplied. */
  inputStart: number;
  /** Offset after its last code unit in the input. */
  inputEnd: number;
  /** Offset of the first code unit of the token's output. */
  outputStart: number;
  /** Offset after the last code unit of the token's output. */
  outputEnd: number;
}

/** Output and information-loss diagnostics returned by detailed conversion. */
export interface ConversionResult {
  /** Rendered target text. */
  output: string;
  /**
   * Whether {@link losses} reports at least one difference between the source
   * and what the output reads back as, an addition alone included.
   */
  lossy: boolean;
  /** Structured losses in source-token order. */
  losses: readonly ConversionLoss[];
  /**
   * One span per token of the parsed source, in token order: where it was
   * read and where its output was written. With character options, the
   * source is prepared: the characters outside the scope are kept as
   * literals, but the letters of a decimal numeral, and the positions are
   * in the input as supplied, before the options' own spellings are
   * substituted, and in the output as returned, after the custom forms are
   * written.
   */
  spans: readonly ConversionSpan[];
  /**
   * The characters outside the scope of the character options, and those
   * that their preset does not map: none without character options. They
   * are not losses: a character kept is kept, and a preset that maps a
   * character in no standard way still writes it.
   */
  diagnostics: readonly CharacterScopeDiagnostic[];
}

const BREATHINGS: readonly Diacritic[] = ["smooth", "rough"];

const DIACRITIC_NAMES: Readonly<Record<Diacritic, string>> = {
  smooth: "smooth breathing",
  rough: "rough breathing",
  coronis: "coronis",
  acute: "acute accent",
  grave: "grave accent",
  circumflex: "circumflex accent",
  diaeresis: "diaeresis",
  "iota-subscript": "iota subscript",
  macron: "macron",
  breve: "breve",
  overline: "overline",
};

/** Where the output was written and read again, in output code units. */
export interface OutputPositions {
  /** The range each source token was written to. */
  written: SpanTable;
  /** Where each target token was read from. */
  read: SpanTable;
}

/**
 * Compares the source document with the target read back from the output and
 * reports what the target does not retain, or adds. `spans` gives the
 * position of each source token in the input, carried by the losses.
 *
 * When both documents have the same tokens letter for letter, each source
 * token is compared with the target token at the same index. Otherwise they
 * are paired by position in the output, which `positions` gives on demand: a
 * target token belongs to the source token whose output range it starts in.
 * When several do (a breathing written as an apostrophe, a coronis after its
 * vowel), the one that keeps most of the source token stands for it: one that
 * keeps it whole, then one with the same letter, then one of the same kind. A
 * target token starting in no range is not paired. Pairing by content instead
 * would have to guess where the documents agree again after a change, and
 * could guess wrong: `παιδαγωγῶν` under `iso-843-type-2` reported its loss on
 * `γ` and `ῶ` instead of `ω`, and a loss in a long text could land on another
 * line.
 *
 * `unreadKept` holds the source tokens that character options kept out of
 * their scope as letters whose marks the target reads as other characters
 * (`convertDetailed()` with `characters`): each is reported as a literal that
 * the target does not represent.
 */
export function findConversionLosses(
  source: Document,
  target: Document,
  spans: SpanTable,
  positions: () => OutputPositions,
  glyphs: SourceGlyphs,
  unreadKept?: ReadonlySet<number>,
): readonly ConversionLoss[] {
  const losses = new Losses(spans);
  let positioned: OutputPositions | undefined;
  const at = () => positioned ??= positions();
  const sameGlyph = glyphComparison(source, glyphs);
  const paired = sameLetters(source, target)
    ? undefined
    : pairByPosition(source, target, at(), sameGlyph);
  const counterparts = paired?.counterparts;
  // The accent of καί is looked for only where the source has a καί symbol.
  const kaiSymbols = source.some((token) =>
    token.kind === "grapheme" && token.glyphVariant === "kai-symbol"
  );
  // The breathings of rho that a transliterated source would write.
  const rhoBreathings = glyphs.format === "transliteration"
    ? writtenRhoBreathings(glyphs.options)
    : undefined;
  const hReadsBack = glyphs.target === "transliteration";

  for (let index = 0; index < source.length; index++) {
    if (unreadKept?.has(index)) {
      losses.add(
        "unrepresented-literal",
        index,
        "A letter kept out of the scope of the character options is written as its source format spells it, which does not convert back from the target.",
      );
      continue;
    }
    if (paired?.spelled[index] === 1) continue;
    const counterpart = counterparts === undefined
      ? index
      : counterparts[index] < 0
      ? undefined
      : counterparts[index];
    let inferredRho = false;
    if (
      counterpart !== undefined &&
      preservesToken(source[index], target[counterpart], index, sameGlyph)
    ) {
      inferredRho = addInferredBreathing(
        losses,
        source,
        target,
        index,
        counterpart,
        at,
      );
    } else {
      addTokenLoss(losses, source, target, index, counterpart, sameGlyph);
      // A rho that loses its smooth breathing may read back with the rough
      // one, which the source denies: a second difference.
      inferredRho = counterpart !== undefined &&
        losesSmooth(source[index], target[counterpart]) &&
        addInferredRough(losses, source, target, index, counterpart, at);
    }
    if (kaiSymbols && counterpart !== undefined) {
      addKaiAccent(losses, source, target, index, counterpart);
    }
    if (rhoBreathings !== undefined && counterpart !== undefined) {
      addRhoBreathing(
        losses,
        source,
        target,
        index,
        counterpart,
        rhoBreathings,
        inferredRho,
        hReadsBack,
      );
    }
  }

  return losses.all;
}

/**
 * The breathings that transliteration writes on a rho under the options of
 * the source: the rough one under `rho: "marked"`, where the second rho of a
 * pair takes no `h` of its own, and the smooth one under
 * `smoothBreathing: "greek"` (`r̓`). Undefined if neither.
 */
function writtenRhoBreathings(
  options: ConversionOptions,
): readonly Diacritic[] | undefined {
  const marks = BREATHINGS.filter((mark) =>
    preservesDiacritic(mark, options, "transliteration") &&
    (mark === "rough"
      ? options.transliteration?.rho === "marked"
      : options.transliteration?.smoothBreathing === "greek")
  );
  return marks.length > 0 ? marks : undefined;
}

/**
 * Reports a breathing that the target writes on a rho of a transliterated
 * source, which the source format would write (`marks`): those that
 * `greek.doubleRho: "smooth-rough"` writes on a double rho. Under
 * `rho: "marked"`, `rr` is a double rho without them, and `ῤῥ` converts back
 * to `rrh`.
 */
function addRhoBreathing(
  losses: Losses,
  sourceDocument: Document,
  targetDocument: Document,
  index: number,
  targetIndex: number,
  marks: readonly Diacritic[],
  inferredRho: boolean,
  hReadsBack: boolean,
): void {
  const source = sourceDocument[index];
  const target = targetDocument[targetIndex];
  if (
    source.kind !== "grapheme" || source.letter !== "rho" ||
    target?.kind !== "grapheme" || target.letter !== "rho"
  ) return;
  // The rough breathing of a rho that starts a word, when the target writes
  // its h, is reported inferred (addInferredRough()). greek.doubleRho
  // writes breathings in Greek and Beta Code only: in transliteration, the
  // rough breathing read back is that of an h after the rho, its own beside
  // another loss (`rodos` under rho: "marked", restyled in capitals), or that
  // of the vowel group after it (`rohi`, `arohi`).
  for (const mark of marks) {
    if (!target.diacritics.has(mark) || source.diacritics.has(mark)) continue;
    if (inferredRho && mark === "rough") continue;
    losses.add(
      "added-diacritic",
      index,
      hReadsBack && mark === "rough"
        ? "The target representation writes an h after this rho, which the source does not mark as its breathing; the h reads back as the rough breathing of the rho."
        : `The target representation writes a ${
          DIACRITIC_NAMES[mark]
        } on rho that the source does not have, as greek.doubleRho writes it on a double rho; the source format writes it, and the breathing is read back.`,
      mark,
    );
  }
}

/**
 * Reports the accent that the target writes on the `ι` of `καί` where the
 * source has the καί symbol `ϗ`, which marks none (`greek.kaiAccent`).
 */
function addKaiAccent(
  losses: Losses,
  sourceDocument: Document,
  targetDocument: Document,
  index: number,
  targetIndex: number,
): void {
  const source = sourceDocument[index];
  const target = targetDocument[targetIndex];
  const kappa = sourceDocument[index - 2];
  if (
    source.kind !== "grapheme" || source.letter !== "iota" ||
    target?.kind !== "grapheme" || target.letter !== "iota" ||
    kappa?.kind !== "grapheme" || kappa.glyphVariant !== "kai-symbol" ||
    ACCENTS.some((mark) => source.diacritics.has(mark))
  ) return;
  const accent = ACCENTS.find((mark) => target.diacritics.has(mark));
  if (accent === undefined) return;
  losses.add(
    "added-diacritic",
    index,
    "The target representation writes an accent that the source does not have: the accent of καί, which greek.kaiAccent writes where ϗ is written as letters.",
    accent,
  );
}

/**
 * How the format the source was read from writes letter forms (the
 * `glyphForm` hook of its writer), and the options that write it: those of
 * the conversion, or its `source` profile.
 */
export interface SourceGlyphs {
  readonly glyphForm: WriterHooks["glyphForm"];
  readonly options: ConversionOptions;
  /**
   * The source format, for the breathings of rho that a transliterated
   * source writes (addRhoBreathing()).
   */
  readonly format?: Format;
  /**
   * The target format, which tells addRhoBreathing() whether the breathing
   * is that of `greek.doubleRho` or of an h that transliteration writes.
   */
  readonly target?: Format;
}

/**
 * Whether the target token at a source index keeps the glyph of the source
 * token there: whether the source format, under the options, writes them
 * alike (`glyphForm()`). A variant that the options write again from the text
 * read back is kept (`ϐ` inside a word under `medialBeta: "symbol"`); one
 * they fold is not reported (`ϲ` under `sigma: "standard"`), since the
 * canonical source has none.
 */
type GlyphComparison = (
  index: number,
  source: Grapheme,
  target: Grapheme,
) => boolean;

function glyphComparison(
  document: Document,
  { glyphForm, options }: SourceGlyphs,
): GlyphComparison {
  const context: DocumentContext = {};
  // The target is compared in the source's case: `changed-case` reports the
  // case, and a variant is lost only if the other case has no such form
  // (`ϑ` → `Θ`) and the options do not write it again.
  return (index, source, target) =>
    source.glyphVariant === target.glyphVariant ||
    glyphForm(document, index, source, options, context) ===
      glyphForm(
        document,
        index,
        target.uppercase === source.uppercase
          ? target
          : { ...target, uppercase: source.uppercase },
        options,
        context,
      );
}

/** Whether both documents have the same tokens, letter for letter. */
function sameLetters(source: Document, target: Document): boolean {
  if (source.length !== target.length) return false;
  for (let index = 0; index < source.length; index++) {
    if (!sameTokenIdentity(source[index], target[index])) return false;
  }
  return true;
}

/**
 * The target token paired with each source token, or -1, and the source
 * literals that the literals read where they were written spell together
 * (`spelled[i]` is 1): a reader may read a letter and its marks as several
 * literals (`ῷ` in transliteration), and the text is retained.
 */
function pairByPosition(
  source: Document,
  target: Document,
  { written, read }: OutputPositions,
  sameGlyph: GlyphComparison,
): { counterparts: Int32Array; spelled: Uint8Array } {
  const counterparts = new Int32Array(source.length).fill(-1);
  const spelled = new Uint8Array(source.length);
  let first = 0;
  for (let index = 0; index < source.length; index++) {
    const start = written.starts[index];
    const end = written.ends[index];
    while (first < target.length && read.starts[first] < start) first++;

    const token = source[index];
    let text: string | undefined = token.kind === "literal" ? "" : undefined;
    let closeness = -1;
    for (
      let targetIndex = first;
      targetIndex < target.length && read.starts[targetIndex] < end;
      targetIndex++
    ) {
      const candidate = target[targetIndex];
      if (text !== undefined) {
        text = candidate.kind === "literal"
          ? text + candidate.value
          : undefined;
      }
      const score = preservesToken(source[index], candidate, index, sameGlyph)
        ? 3
        : sameTokenIdentity(source[index], candidate)
        ? 2
        : candidate.kind === source[index].kind
        ? 1
        : 0;
      if (score > closeness) {
        counterparts[index] = targetIndex;
        closeness = score;
      }
    }
    if (
      text !== undefined && text !== "" && token.kind === "literal" &&
      !isTonosKeraia(token)
    ) {
      // A writer may also write several literals as one character, which
      // the reader reads as one (`é`, a letter and a mark kept as text, in
      // Beta Code): the literals after this one that share its output, as
      // an empty piece does (joinPieces()), belong to its text. A run of
      // more than twice the code units of the text's NFD cannot spell it
      // (sameLiteral()), and is not read on: read to its end from each of
      // its literals, a long run with one output (whitespace collapsed to one
      // space) would take a time that grows with its square. The bound is
      // computed only for a run, which few literals start.
      let longest = Infinity;
      let run = token.value;
      let next = index + 1;
      for (
        let following = source[next];
        following?.kind === "literal" && written.starts[next] === start &&
        written.ends[next] === end;
        following = source[++next]
      ) {
        if (longest === Infinity) longest = 2 * text.normalize("NFD").length;
        if (run.length > longest) break;
        run += following.value;
      }
      if (run.length <= longest && sameLiteral(run, text)) {
        spelled.fill(1, index, next);
      }
    }
  }
  return { counterparts, spelled };
}

/** The losses found so far, each located at its source token. */
class Losses {
  readonly all: ConversionLoss[] = [];
  readonly #spans: SpanTable;

  constructor(spans: SpanTable) {
    this.#spans = spans;
  }

  add(
    code: ConversionLossCode,
    index: number,
    message: string,
    diacritic?: Diacritic,
    glyphVariant?: GlyphVariant,
  ): void {
    const offset = this.#spans.starts[index];
    const length = this.#spans.ends[index] - offset;
    const loss: ConversionLoss = { code, index, offset, length, message };
    if (diacritic !== undefined) loss.diacritic = diacritic;
    if (glyphVariant !== undefined) loss.glyphVariant = glyphVariant;
    this.all.push(loss);
  }
}

function addTokenLoss(
  losses: Losses,
  sourceDocument: Document,
  targetDocument: Document,
  index: number,
  targetIndex: number | undefined,
  sameGlyph: GlyphComparison,
): void {
  const source = sourceDocument[index];
  const target = targetIndex === undefined
    ? undefined
    : targetDocument[targetIndex];

  if (
    source.kind === "grapheme" &&
    target?.kind === "grapheme" &&
    source.letter === target.letter
  ) {
    let changed = false;
    if (source.uppercase !== target.uppercase) {
      changed = true;
      losses.add(
        "changed-case",
        index,
        "The target representation does not retain letter case.",
      );
    }

    const removed = [...source.diacritics].filter((mark) =>
      !target.diacritics.has(mark)
    );
    if (removed.length > 0) {
      changed = true;
      for (const diacritic of removed) {
        if (
          isDisplacedBreathing(
            diacritic,
            sourceDocument,
            targetDocument,
            index,
            targetIndex,
          )
        ) {
          losses.add(
            "displaced-diacritic",
            index,
            `The target representation moves the ${
              DIACRITIC_NAMES[diacritic]
            } onto the next vowel; the hiatus it marked is read as a diphthong.`,
            diacritic,
          );
          continue;
        }
        losses.add(
          "removed-diacritic",
          index,
          `The target representation does not retain the ${
            DIACRITIC_NAMES[diacritic]
          }.`,
          diacritic,
        );
      }
    }
    if (addsDiaeresis(source, target)) {
      changed = true;
      losses.add(
        "added-diacritic",
        index,
        "The target representation writes a diaeresis to keep a hiatus, and does not distinguish this vowel from one with a diaeresis; the diaeresis is read back.",
        "diaeresis",
      );
    }
    if (!sameGlyph(index, source, target)) {
      changed = true;
      if (source.glyphVariant === undefined) {
        losses.add(
          "added-glyph-variant",
          index,
          "The target representation writes a glyph variant that converts back otherwise.",
          undefined,
          target.glyphVariant,
        );
      } else {
        losses.add(
          "removed-glyph-variant",
          index,
          "The target representation does not retain the source glyph variant.",
          undefined,
          source.glyphVariant,
        );
      }
    }
    if (changed) return;
  }

  if (source.kind === "grapheme") {
    losses.add(
      "unrepresented-grapheme",
      index,
      `The target representation does not retain ${source.letter}.`,
    );
    return;
  }

  losses.add(
    "unrepresented-literal",
    index,
    "The target representation does not retain this literal token.",
  );
}

function sameTokenIdentity(source: Token, target: Token): boolean {
  if (source.kind !== target.kind) return false;
  if (source.kind === "literal" && target.kind === "literal") {
    return sameLiteral(source.value, target.value);
  }
  return source.kind === "grapheme" &&
    target.kind === "grapheme" &&
    source.letter === target.letter;
}

function preservesToken(
  source: Token,
  target: Token,
  index: number,
  sameGlyph: GlyphComparison,
): boolean {
  if (source.kind !== target.kind) return false;
  if (source.kind === "literal" && target.kind === "literal") {
    // A keraia typed as a tonos, which Greek output keeps, reads back as a
    // keraia from the other formats.
    return sameLiteral(source.value, target.value) &&
      (!isTonosKeraia(source) || isTonosKeraia(target));
  }
  if (source.kind !== "grapheme" || target.kind !== "grapheme") return false;
  return source.letter === target.letter &&
    source.uppercase === target.uppercase &&
    sameGlyph(index, source, target) &&
    includesMarks(target.diacritics, source.diacritics) &&
    !addsDiaeresis(source, target);
}

/**
 * Whether the target reads back a diaeresis the source token does not have:
 * the one transliteration writes on a contextual `y` to keep a hiatus that
 * the reader would otherwise lose (`αἑυ` → `aheÿ`), which reads back as `ϋ`.
 */
function addsDiaeresis(source: Grapheme, target: Grapheme): boolean {
  return source.diacritics !== target.diacritics &&
    target.diacritics.has("diaeresis") && !source.diacritics.has("diaeresis");
}

/**
 * The Greek question mark (U+037E) and ano teleia (U+0387), which the
 * readers give as punctuation, are canonically a semicolon and a middle dot.
 */
const GREEK_SIGNS = /([;·])/;

/**
 * Whether two literals are canonically equivalent; most are equal. The Greek
 * question mark and ano teleia are not the semicolon and middle dot that a
 * reader keeps as literals: a middle dot in transliteration, which Greek
 * output copies, reads back as the ano teleia.
 */
function sameLiteral(source: string, target: string): boolean {
  if (source === target) return true;
  if (!GREEK_SIGNS.test(source) && !GREEK_SIGNS.test(target)) {
    return source.normalize("NFD") === target.normalize("NFD");
  }
  const sourceParts = source.split(GREEK_SIGNS);
  const targetParts = target.split(GREEK_SIGNS);
  return sourceParts.length === targetParts.length &&
    sourceParts.every((part, i) => sameLiteral(part, targetParts[i]));
}

/** Whether `marks` has every mark of `subset`; by mask for shared sets. */
function includesMarks(
  marks: ReadonlySet<Diacritic>,
  subset: ReadonlySet<Diacritic>,
): boolean {
  if (marks === subset) return true;
  const mask = sharedMask(marks);
  const subsetMask = sharedMask(subset);
  if (mask !== undefined && subsetMask !== undefined) {
    return (subsetMask & ~mask) === 0;
  }
  for (const mark of subset) if (!marks.has(mark)) return false;
  return true;
}

/** Whether the target leaves out the smooth breathing of a source letter. */
function losesSmooth(source: Token, target: Token): boolean {
  return source.kind === "grapheme" && target.kind === "grapheme" &&
    source.diacritics.has("smooth") && !target.diacritics.has("smooth");
}

/**
 * Reports the rough breathing that a rho without one reads back with, from
 * the `h` that transliteration writes under `rho: "contextual"` on a capital
 * rho that starts a word, or on the second rho of a pair that a cut word
 * separates. Returns whether it did.
 */
function addInferredRough(
  losses: Losses,
  source: Document,
  target: Document,
  index: number,
  targetIndex: number,
  positions: () => OutputPositions,
): boolean {
  const sourceToken = source[index];
  const targetToken = target[targetIndex];
  if (
    sourceToken.kind !== "grapheme" || targetToken.kind !== "grapheme" ||
    sourceToken.letter !== "rho" || targetToken.letter !== "rho" ||
    !targetToken.diacritics.has("rough") ||
    sourceToken.diacritics.has("rough") ||
    source[index - 1]?.kind === "grapheme"
  ) return false;
  // An h that is the breathing of the next vowel group, merged into the
  // rho (`ρἁ` → `rha` under `rho: "marked"`, or a rho of a numeral), reads
  // back on the rho: that breathing is reported removed from its vowel,
  // and the rho infers none of its own. A rough breathing missing from a
  // vowel nearby only suggests it; the rho wrote the h itself if the rho
  // read back ends within what it wrote (`ρἁ` → `rha` under
  // `roughBreathing: "remove"`, `ρἁι` → `rhhai`).
  const mergedFromVowel = [1, 2].some((step) => {
    const after = source[index + step];
    const read = target[targetIndex + step];
    return after?.kind === "grapheme" && after.diacritics.has("rough") &&
      !(read?.kind === "grapheme" && read.diacritics.has("rough"));
  });
  // So does a literal h after the rho (`r̓h`), which is looked for only where
  // the rho has another loss already.
  if (mergedFromVowel || sourceToken.diacritics.has("smooth")) {
    const { written, read } = positions();
    if (read.ends[targetIndex] > written.ends[index]) return false;
  }
  losses.add(
    "inferred-breathing",
    index,
    sourceToken.diacritics.has("smooth")
      ? "The target representation writes the h of a rho that Greek orthography always aspirates, where the source has a smooth breathing that the output leaves out; a rough breathing is inferred when the target is read back."
      : "The target representation writes the h of a rho that Greek orthography always aspirates and the source leaves unmarked: a capital rho that starts a word, or the second rho of a pair that a cut word separates; the breathing is inferred when the target is read back.",
    "rough",
  );
  return true;
}

/**
 * Reports a smooth breathing that the target carries on a vowel the source
 * left unmarked, and a rough one on a rho, which transliteration under
 * `rho: "contextual"` writes `rh` at the start of a word.
 *
 * Transliteration writes nothing for a smooth breathing and nothing for an
 * unmarked initial vowel, so the reparsed target infers a smooth breathing
 * that monotonic or uncial sources did not have. A breathing that merely moved
 * from the previous vowel is reported there as displaced, not here.
 *
 * Returns whether it reported the rough breathing of a rho, which
 * addRhoBreathing() then leaves alone.
 */
function addInferredBreathing(
  losses: Losses,
  source: Document,
  target: Document,
  index: number,
  targetIndex: number,
  positions: () => OutputPositions,
): boolean {
  const sourceToken = source[index];
  const targetToken = target[targetIndex];
  if (sourceToken.kind === "grapheme" && sourceToken.letter === "rho") {
    return addInferredRough(
      losses,
      source,
      target,
      index,
      targetIndex,
      positions,
    );
  }
  if (
    sourceToken.kind !== "grapheme" || targetToken.kind !== "grapheme" ||
    !isVowel(sourceToken.letter) ||
    !targetToken.diacritics.has("smooth") ||
    BREATHINGS.some((mark) => sourceToken.diacritics.has(mark))
  ) return false;

  const previousSource = source[index - 1];
  const previousTarget = target[targetIndex - 1];
  const displaced = previousSource?.kind === "grapheme" &&
    previousTarget?.kind === "grapheme" &&
    BREATHINGS.some((mark) =>
      previousSource.diacritics.has(mark) &&
      !previousTarget.diacritics.has(mark)
    );
  if (displaced) return false;

  losses.add(
    "inferred-breathing",
    index,
    "The target representation does not distinguish an unmarked initial vowel from one with a smooth breathing; the breathing is inferred when the target is read back.",
    "smooth",
  );
  return false;
}

/**
 * Whether a breathing absent from the target token reappears on the following
 * target vowel, where the source had none.
 *
 * This happens when a hiatus marked only by a breathing on its first vowel is
 * rendered in a format that does not write that breathing in place, so the
 * reparsed target reads the pair as a diphthong.
 */
function isDisplacedBreathing(
  diacritic: Diacritic,
  source: Document,
  target: Document,
  index: number,
  targetIndex: number | undefined,
): boolean {
  if (!BREATHINGS.includes(diacritic) || targetIndex === undefined) {
    return false;
  }
  const nextSource = source[index + 1];
  const nextTarget = target[targetIndex + 1];
  return nextSource?.kind === "grapheme" &&
    nextTarget?.kind === "grapheme" &&
    nextSource.letter === nextTarget.letter &&
    !BREATHINGS.some((mark) => nextSource.diacritics.has(mark)) &&
    nextTarget.diacritics.has(diacritic);
}
