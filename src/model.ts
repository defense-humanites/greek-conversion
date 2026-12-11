import { shownName } from "./shown.ts";

/**
 * Text representations understood by the conversion engine: Greek script
 * (`"greek"`), Beta Code (`"beta-code"`), and Greek in Latin script
 * (`"transliteration"`). The last is named in the broad sense that software
 * gives the word after Unicode CLDR, for which a transliteration may convert
 * back or not: it holds every convention, a transliteration in the strict
 * sense, such as ISO 843 Type 1, as well as a transcription, such as ISO 843
 * Type 2.
 */
export type Format = "greek" | "beta-code" | "transliteration";

/** Every supported format identifier, in documentation order. */
export const FORMATS: readonly Format[] = /* @__PURE__ */ Object.freeze([
  "greek",
  "beta-code",
  "transliteration",
]);

/**
 * Narrows a runtime value to a supported format identifier.
 *
 * @throws {RangeError} If the value is not a supported format.
 */
export function assertFormat(format: unknown): asserts format is Format {
  if (!FORMATS.includes(format as Format)) {
    // A reader or a writer is an object: one is given to the functions of
    // the `./core` entry point, here by mistake.
    const spelled = typeof format === "string"
      ? FORMATS.find((name) =>
        name.replace("-", "") === format.toLowerCase().replace(/[^a-z]/g, "")
      )
      : undefined;
    throw new RangeError(
      `Unknown format: ${shownName(format)}` +
        (typeof format === "object" && format !== null && !isArray(format)
          ? '; readers and writers go to "@humanities/greek-conversion/core"'
          : spelled !== undefined
          ? `; did you mean "${spelled}"?`
          : `; expected one of ${
            FORMATS.map((name) => `"${name}"`).join(", ")
          }.`),
    );
  }
}

/** `Array.isArray()`, which throws for a revoked `Proxy`: not an array. */
function isArray(value: unknown): boolean {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

/**
 * Checks that conversion input is a string before parsing it.
 *
 * @throws {TypeError} If the input is not a string.
 */
export function assertTextInput(input: unknown): asserts input is string {
  if (typeof input !== "string") {
    throw new TypeError(
      `Expected a string to convert, received ${
        input === null ? "null" : typeof input
      }.`,
    );
  }
}

/** Semantic Greek letters represented by a canonical grapheme. */
export type Letter =
  | "alpha"
  | "beta"
  | "gamma"
  | "delta"
  | "epsilon"
  | "zeta"
  | "eta"
  | "theta"
  | "iota"
  | "kappa"
  | "lambda"
  | "mu"
  | "nu"
  | "xi"
  | "omicron"
  | "pi"
  | "rho"
  | "sigma"
  | "tau"
  | "upsilon"
  | "phi"
  | "chi"
  | "psi"
  | "omega"
  | "digamma"
  | "yot"
  | "stigma"
  | "koppa"
  | "archaic-koppa"
  | "sampi";

/** Semantic diacritics represented independently from Unicode spelling. */
export type Diacritic =
  | "smooth"
  | "coronis"
  | "rough"
  | "acute"
  | "grave"
  | "circumflex"
  | "diaeresis"
  | "iota-subscript"
  | "macron"
  | "breve"
  | "overline";

/**
 * Source glyph distinctions retained independently from the Greek letter:
 * the shapes of sigma (`ϲ`, `ς`, `σ`), and the symbol forms of letters
 * (`ϐ`, `ϑ`, `ϴ`, `ϕ`, `ϖ`, `ϰ`, `ϱ`, `ϵ`, `ϒ`). A symbol form belongs to
 * one case: `ϴ` and `ϒ` are capitals, and the others small letters. The
 * sigma shapes fit both cases: the lunate sigma has a capital and a small
 * form, and a final or medial shape remains as provenance on a capital.
 * `final-sigma-stigma` is a stigma written `ς`, the sign it resembles, as
 * the units of a numeral (`ιςʹ`, 16); it is a small letter, and Greek output
 * writes it `ς` only there, where it reads back as a stigma.
 *
 * Three variants note a sign that stands for several letters, on the first
 * of them: `kai-symbol` on the `κ` of `και` read from `ϗ` (GREEK KAI
 * SYMBOL), `ou-ligature` on the `ο` of `ου` read from `ȣ` (LATIN SMALL
 * LETTER OU, which editions use for the Greek ligature), and
 * `stigma-ligature` on the `σ` of `στ` read from `ϛ` under `greek.stigma:
 * "ligature"`. Greek output writes the sign under `greek.ligatures:
 * "preserve"` when the letters that follow are those it stands for.
 *
 * A name is the Unicode name of the form without `GREEK`, and without
 * `SYMBOL` where a qualifier already tells the form from the letter:
 * `lunate-sigma` (GREEK LUNATE SIGMA SYMBOL), `lunate-epsilon`,
 * `upsilon-hook` (GREEK UPSILON WITH HOOK SYMBOL). The others end in
 * `-symbol`: `beta-symbol`, `capital-theta-symbol`.
 */
export type GlyphVariant =
  | "lunate-sigma"
  | "final-sigma"
  | "medial-sigma"
  | "beta-symbol"
  | "theta-symbol"
  | "capital-theta-symbol"
  | "phi-symbol"
  | "pi-symbol"
  | "kappa-symbol"
  | "rho-symbol"
  | "lunate-epsilon"
  | "upsilon-hook"
  | "final-sigma-stigma"
  | "kai-symbol"
  | "ou-ligature"
  | "stigma-ligature";

/**
 * The letter each glyph variant belongs to, its case when it has only one,
 * and the character that writes it, for the symbol forms. Annotated: the
 * readers do not use it, and a bundle that imports one alone would keep it.
 */
export const GLYPH_VARIANTS: Readonly<
  Record<
    GlyphVariant,
    {
      readonly letter: Letter;
      readonly uppercase?: boolean;
      readonly symbol?: string;
    }
  >
> = /* @__PURE__ */ Object.freeze({
  "lunate-sigma": { letter: "sigma" },
  "final-sigma": { letter: "sigma" },
  "medial-sigma": { letter: "sigma" },
  "beta-symbol": { letter: "beta", uppercase: false, symbol: "ϐ" },
  "theta-symbol": { letter: "theta", uppercase: false, symbol: "ϑ" },
  "capital-theta-symbol": { letter: "theta", uppercase: true, symbol: "ϴ" },
  "phi-symbol": { letter: "phi", uppercase: false, symbol: "ϕ" },
  "pi-symbol": { letter: "pi", uppercase: false, symbol: "ϖ" },
  "kappa-symbol": { letter: "kappa", uppercase: false, symbol: "ϰ" },
  "rho-symbol": { letter: "rho", uppercase: false, symbol: "ϱ" },
  "lunate-epsilon": { letter: "epsilon", uppercase: false, symbol: "ϵ" },
  "upsilon-hook": { letter: "upsilon", uppercase: true, symbol: "ϒ" },
  // The units of a numeral written with the final sigma it resembles (`ιςʹ`
  // for `ιϛʹ`, 16), since keyboards lack the stigma.
  "final-sigma-stigma": { letter: "stigma", uppercase: false, symbol: "ς" },
  // Signs that stand for several letters, noted on the first of them: `ϗ`
  // for `και`, `ȣ` for `ου`, `ϛ` for `στ` (see `ligatures.ts`).
  "kai-symbol": { letter: "kappa" },
  "ou-ligature": { letter: "omicron" },
  "stigma-ligature": { letter: "sigma" },
});

/** One canonical Greek letter with mutable case and semantic diacritics. */
export interface Grapheme {
  /** Discriminant distinguishing Greek graphemes from literal tokens. */
  kind: "grapheme";
  /** Semantic Greek letter. */
  letter: Letter;
  /** Whether the letter is uppercase. */
  uppercase: boolean;
  /**
   * Semantic marks. Sets built by the library are shared between graphemes
   * and read-only: to change the marks, assign a new set (and validate it
   * before encoding).
   */
  diacritics: ReadonlySet<Diacritic>;
  /** Optional source glyph provenance used by preserving output policies. */
  glyphVariant?: GlyphVariant;
}

/** Non-grapheme text, including unknown input and canonical punctuation. */
export interface Literal {
  /** Discriminant distinguishing literal text from Greek graphemes. */
  kind: "literal";
  /** Text passed through unless a format-specific punctuation rule applies. */
  value: string;
}

/** A semantic Greek grapheme or preserved literal text. */
export type Token = Grapheme | Literal;

/**
 * Readonly token sequence. Its tokens are mutable; their diacritic sets are
 * replaced, not modified.
 */
export type Document = readonly Token[];

/**
 * Every diacritic in canonical order, which is also the order of Beta Code
 * marks after the TLG placement rules.
 *
 * The index of a diacritic is its bit in the masks of the shared sets below,
 * so this order is also the iteration order of every set the library builds,
 * and hence the order of losses reported for the marks of one grapheme. A new
 * diacritic goes here, at its canonical rank, and nowhere else.
 */
export const ORDER: readonly Diacritic[] = [
  "smooth",
  "coronis",
  "rough",
  "diaeresis",
  "acute",
  "grave",
  "circumflex",
  "macron",
  "breve",
  "iota-subscript",
  "overline",
];

const BITS = new Map<unknown, number>(
  ORDER.map((diacritic, index) => [diacritic, 1 << index]),
);

const READ_ONLY_MESSAGE =
  "Grapheme diacritic sets are shared and read-only; assign a new Set instead";

/**
 * Diacritic sets shared by every grapheme that carries the same marks.
 *
 * There are at most 2^11 distinct sets, so one instance per combination
 * replaces one allocation per grapheme. They stay plain `Set` objects, so
 * structural equality with a caller's `new Set(...)` still holds; their
 * mutating methods are shadowed by non-enumerable throwing ones, since a
 * mutation would change every grapheme at once.
 *
 * The guard catches ordinary calls (`set.add(...)`), not a deliberate bypass:
 * `Set.prototype.add.call(set, ...)` or `Reflect.apply` still writes the
 * shared set, and every later parse in the process inherits the change.
 * `Object.freeze` below only fixes the shadowing properties; it does not
 * freeze a `Set`'s contents, which live in internal slots. A `Proxy` would
 * close the gap but break structural equality, so the gap is documented
 * instead (docs/document-api.md).
 */
const SHARED: (ReadonlySet<Diacritic> | undefined)[] = new Array(
  1 << ORDER.length,
);
// Non-enumerable, so invisible to structural equality.
const MASK = Symbol("diacritic mask");
type SharedSet = ReadonlySet<Diacritic> & { readonly [MASK]?: number };

const readOnly = (): never => {
  throw new TypeError(READ_ONLY_MESSAGE);
};

function sharedFromMask(mask: number): ReadonlySet<Diacritic> {
  const cached = SHARED[mask];
  if (cached) return cached;
  const set = new Set<Diacritic>();
  for (let bit = 0; bit < ORDER.length; bit++) {
    if (mask & (1 << bit)) set.add(ORDER[bit]);
  }
  for (const method of ["add", "delete", "clear"]) {
    Object.defineProperty(set, method, { value: readOnly });
  }
  Object.defineProperty(set, MASK, { value: mask });
  Object.freeze(set);
  return SHARED[mask] = set;
}

/** Returns the mask of `marks`, or `undefined` if one value is not a diacritic. */
function maskOf(marks: Iterable<unknown>): number | undefined {
  let mask = 0;
  for (const mark of marks) {
    const bit = BITS.get(mark);
    if (bit === undefined) return undefined;
    mask |= bit;
  }
  return mask;
}

/**
 * Returns the mask of a shared set, or `undefined` for a set the library did
 * not build (whose content may change between calls).
 */
export const sharedMask = (marks: ReadonlySet<Diacritic>): number | undefined =>
  (marks as SharedSet)[MASK];

/** Bit of a diacritic in the masks read by {@link diacriticsFromMask}. */
export const diacriticBit = (diacritic: Diacritic): number =>
  BITS.get(diacritic)!;

/** Returns the shared set for a mask built with {@link diacriticBit}. */
export const diacriticsFromMask = (mask: number): ReadonlySet<Diacritic> =>
  SHARED[mask] ?? sharedFromMask(mask);

/** The shared empty diacritic set. */
export const NO_DIACRITICS: ReadonlySet<Diacritic> = sharedFromMask(0);

/**
 * Returns the shared read-only set holding these marks.
 *
 * Values that are not diacritics (possible in documents built by callers
 * outside TypeScript) cannot be shared: they are kept in a new set so that
 * validation still reports them.
 */
export function sharedDiacritics(
  marks: Iterable<Diacritic>,
): ReadonlySet<Diacritic> {
  if ((marks as SharedSet)[MASK] !== undefined) {
    return marks as ReadonlySet<Diacritic>;
  }
  // A one-shot iterable must be read once, whatever the outcome.
  const values = marks instanceof Set || Array.isArray(marks)
    ? marks
    : [...marks];
  const mask = maskOf(values);
  return mask === undefined ? new Set(values) : sharedFromMask(mask);
}

/** Returns the shared set of `marks` with `diacritic` added. */
export function withDiacritic(
  marks: ReadonlySet<Diacritic>,
  diacritic: Diacritic,
): ReadonlySet<Diacritic> {
  if (marks.has(diacritic)) return marks;
  const mask = (marks as SharedSet)[MASK] ?? maskOf(marks);
  return mask === undefined
    ? new Set([...marks, diacritic])
    : sharedFromMask(mask | BITS.get(diacritic)!);
}

/** Returns the shared set of `marks` with `diacritic` removed. */
export function withoutDiacritic(
  marks: ReadonlySet<Diacritic>,
  diacritic: Diacritic,
): ReadonlySet<Diacritic> {
  if (!marks.has(diacritic)) return marks;
  const mask = (marks as SharedSet)[MASK] ?? maskOf(marks);
  return mask === undefined
    ? new Set([...marks].filter((mark) => mark !== diacritic))
    : sharedFromMask(mask & ~BITS.get(diacritic)!);
}

/**
 * Creates a grapheme from a diacritic set that is already shared.
 *
 * Internal to the parsers, which obtain the set from
 * {@link diacriticsFromMask} or {@link sharedDiacritics}; the public
 * {@link grapheme} accepts any iterable instead.
 */
export const ownedGrapheme = (
  letter: Letter,
  uppercase: boolean,
  diacritics: ReadonlySet<Diacritic>,
  glyphVariant?: GlyphVariant,
): Grapheme =>
  glyphVariant === undefined
    ? { kind: "grapheme", letter, uppercase, diacritics }
    : { kind: "grapheme", letter, uppercase, diacritics, glyphVariant };

/** Creates a canonical Greek grapheme. */
export const grapheme = (
  letter: Letter,
  uppercase = false,
  diacritics: Iterable<Diacritic> = [],
  glyphVariant?: GlyphVariant,
): Grapheme => ({
  kind: "grapheme",
  letter,
  uppercase,
  diacritics: sharedDiacritics(diacritics),
  ...(glyphVariant === undefined ? {} : { glyphVariant }),
});

/** Creates a literal token whose value is preserved by conversion. */
export const literal = (value: string): Literal => ({ kind: "literal", value });
