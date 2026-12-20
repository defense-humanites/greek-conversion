import {
  ALPHABET,
  BETA_FOR,
  BY_BETA,
  GREEK_FOR,
  GREEK_ORDER,
  ORDER,
} from "./alphabet.ts";
import {
  ARISTERI_KERAIA,
  assimilatedDental,
  breathingTarget,
  DEXIA_KERAIA,
  type DocumentContext,
  elidedAspirate,
  followsCoronisApostrophe,
  followsNasalGamma,
  hasHiatusMark,
  isAmongCapitals,
  isAuEuOuAt,
  isBoundaryTransparent,
  isDiphthongAt,
  isDiphthongExceptOmegaAt,
  isGreekNumeralContext,
  isKeptLetter,
  isNasalGamma,
  isTonosKeraia,
  isVowel,
  isVowelUpsilonAt,
  isWordFinal,
  isWordInitial,
  isWordLetter,
  precedesVoicedSound,
  roughDiphthongStart,
  roughDiphthongStarts,
  sigmaEndsWord,
  standsAlone,
  TONOS_SIGN,
} from "./context.ts";
import {
  infersSmoothBreathing,
  prepareDiacriticsForRendering,
  preservesDiacritic,
} from "./diacritics.ts";
import {
  GLYPH_VARIANTS,
  literal,
  NO_DIACRITICS,
  sharedMask,
  withDiacritic,
  withoutDiacritic,
} from "./model.ts";
import type {
  Diacritic,
  Document,
  Format,
  Grapheme,
  Letter,
  Token,
} from "./model.ts";
import type {
  ConversionOptions,
  GreekOptions,
  MuPiTransliteration,
  NuTauTransliteration,
  TransliterationOptions,
} from "./options.ts";
import { greekUpper } from "./case.ts";
import { perKey, perProfile } from "./profile_cache.ts";
import { monotonic } from "./steps.ts";
import {
  amongCapitalWords,
  isNumeralUnits,
  type NearCases,
  writeNumeralsReadAlone,
} from "./orthography.ts";
import { betaLigature, writtenLigature } from "./ligatures.ts";
import { isMarkCode, isUnreadCode } from "./parsers/beta_code.ts";
import { standsApart, ZWNJ } from "./parsers/spacing_marks.ts";
import {
  continuesSegment,
  joinPieces,
  type WrittenPositions,
} from "./parsers/positions.ts";
import {
  APOSTROPHE,
  DOT_BELOW,
  encodePunctuation,
  TLG_CODE_OF,
} from "./punctuation.ts";
import {
  applyGreekUnicode,
  normalizeGreek,
  substituteGreekSigns,
} from "./unicode.ts";

/**
 * Canonical order of combining marks on a Latin vowel: quantity, breathing,
 * diaeresis, accent. Quantity comes first so that an explicit macron and the
 * structural macron of eta and omega share one spelling (`ā́` like `ḗ`),
 * which keeps transliteration output idempotent when the two meet.
 */
const LATIN_ORDER: readonly Diacritic[] = [
  "macron",
  "breve",
  "smooth",
  "coronis",
  "rough",
  "diaeresis",
  "acute",
  "grave",
  "circumflex",
  "iota-subscript",
  "overline",
];

const marks = (token: Grapheme, options: ConversionOptions, format: Format) =>
  (format === "transliteration"
    ? LATIN_ORDER
    : format === "greek"
    ? GREEK_ORDER
    : ORDER).filter((mark) =>
      token.diacritics.has(mark) && preservesDiacritic(mark, options, format)
    );

/**
 * Memoizes a value derived only from a grapheme's marks and the options, for
 * one encoding call, or across calls in `cache`, one of the caches that
 * {@link marksCache} gives for a profile. Shared diacritic sets are keyed by
 * their mask; a caller's own set is computed each time.
 *
 * A cached value is shared by every token with the same marks, so it is
 * frozen: copy it before adding to it (`[...marks, "diaeresis"]`), or the
 * change would reach all those tokens. Values computed for a caller's set
 * are frozen too, so both paths fail the same way.
 */
function byMarks<T>(
  compute: (token: Grapheme) => T,
  cache: (Readonly<T> | undefined)[] = [],
): (token: Grapheme) => Readonly<T> {
  return (token) => {
    const mask = sharedMask(token.diacritics);
    if (mask === undefined) return Object.freeze(compute(token));
    return cache[mask] ??= Object.freeze(compute(token));
  };
}

/**
 * A cache for {@link byMarks}, kept across calls with a sealed profile (see
 * `profile_cache.ts`), and new at each call with other options. What is
 * cached in it must derive from the marks and the profile only.
 */
function marksCache<T>(): (options: ConversionOptions) => T[] {
  return perProfile((): T[] => []);
}

/** The marks that each format writes, by set of marks and profile. */
const GREEK_MARKS = /* @__PURE__ */ marksCache<string>();
const LATIN_MARKS = /* @__PURE__ */ marksCache<readonly Diacritic[]>();
const BETA_MARKS = /* @__PURE__ */ marksCache<readonly Diacritic[]>();

/**
 * The Beta Code of a set of marks after a small letter, and whether the set
 * keeps the overline, which `<` and `>` write around the letters (see
 * {@link writeOverlines}).
 */
interface BetaMarkCodes {
  readonly codes: string;
  readonly overline: boolean;
}

/** The Beta Code of a set of marks before a capital, and after it. */
const BETA_CAPITAL_CODES = /* @__PURE__ */ marksCache<
  readonly [string, string]
>();
const BETA_MARK_CODES = /* @__PURE__ */ marksCache<BetaMarkCodes>();

/**
 * The letters of the Greek and Coptic block, U+0370–U+03FF, composed with
 * marks, by the string of the marks and the letter's offset in the block.
 * Kept across calls: a few hundred strings of marks in practice, and at most
 * one for each set of the eleven marks of `GREEK_ORDER`, 2,048, of up to 144
 * letters each.
 */
const COMPOSED_LETTERS = new Map<string, string[]>();
const GREEK_BLOCK = 0x370;
const GREEK_BLOCK_SIZE = 0x90;

/**
 * A letter followed by its marks, composed (NFC) when the letter is one of
 * the Greek block: Greek output is normalized as a whole afterwards, and a
 * text whose letters are already composed is checked quickly, where one
 * written as letters and combining marks is composed anew. The output is
 * the same, since a text and its parts composed are canonically equivalent.
 * Positions are not always: see {@link continuesLetter}.
 */
function composedLetter(letter: string, marks: string): string {
  if (marks === "") return letter;
  const offset = letter.charCodeAt(0) - GREEK_BLOCK;
  if (letter.length !== 1 || offset < 0 || offset >= GREEK_BLOCK_SIZE) {
    return letter + marks;
  }
  let letters = COMPOSED_LETTERS.get(marks);
  if (letters === undefined) {
    letters = [];
    COMPOSED_LETTERS.set(marks, letters);
  }
  return letters[offset] ??= (letter + marks).normalize("NFC");
}

/**
 * Whether the output of `token`, the token after a letter, continues the
 * letter's segment (`parsers/positions.ts`): a literal that starts with a
 * combining mark the readers do not know (`ạ̓n`). With positions, the letter
 * is then written with its marks apart. Normalization composes the segment,
 * which each of its tokens then spans whole; composed, the letter would leave
 * the segment unchanged, and the segment would be split between its tokens.
 * A literal is written as its value, or as a sign that starts a segment as
 * its value does (`encodePunctuation()`), so its value tells.
 */
function continuesLetter(token: Token | undefined): boolean {
  if (token?.kind !== "literal") return false;
  const first = token.value.codePointAt(0);
  // No code point below U+0300, the first combining mark, continues one.
  return first !== undefined && first >= 0x300 && continuesSegment(first);
}

/**
 * Writes Greek, from a document that the Greek writer has prepared: its
 * numerals and double rho already written (`applyOrthography()`). With
 * `written`, records the range of each token's output in the text assembled
 * before Unicode normalization (see `parsers/positions.ts`).
 */
export function encodeGreek(
  doc: Document,
  options: ConversionOptions = {},
  written?: WrittenPositions,
) {
  let out = "";
  const greekMarks = byMarks(
    (token) =>
      marks(token, options, "greek").map((mark) => GREEK_FOR[mark]).join(""),
    GREEK_MARKS(options),
  );
  const rendered = prepareDiacriticsForRendering(
    monotonic(doc, options),
    options,
    "greek",
  );
  const starts = written?.starts;
  const ends = written?.ends;
  const context: DocumentContext = {};
  const uppercaseOutput = options.text?.letterCase === "uppercase";
  // Decomposed output is written as letters and marks, as it ends.
  const composes = options.greek?.composition !== "decomposed";
  // The tests of options that every letter would make otherwise, made once
  // for the whole call.
  const assimilates = options.greek?.dentalSigma === "assimilate";
  const aspirates = options.greek?.elidedStop === "aspirate";
  const adscript = options.greek?.iotaSubscript;
  const writesAdscript = adscriptUnder(adscript);
  const standardSymbols = options.greek?.symbolForms === "standard";

  for (let i = 0; i < doc.length; i++) {
    const token = rendered[i];
    const start = out.length;
    if (starts !== undefined) starts[i] = start;

    if (token.kind === "literal") {
      out += isKeptLetter(token)
        ? token.value
        : isTonosKeraia(token)
        ? TONOS_SIGN
        : encodePunctuation(token.value, "greek") ?? token.value;
      if (standsApart(rendered, i)) out += ZWNJ;
      if (ends !== undefined) ends[i] = out.length;
      continue;
    }

    const ligature = token.glyphVariant === undefined
      ? undefined
      : writtenLigature(doc, i, options);
    if (ligature !== undefined) {
      // One sign for its letters, with the marks of the last one (`ϗ́`).
      const last = i + ligature.letters.length - 1;
      out += (token.uppercase ? greekUpper(ligature.greek) : ligature.greek) +
        greekMarks(rendered[last] as Grapheme);
      if (starts !== undefined && ends !== undefined) {
        for (let k = i; k <= last; k++) {
          starts[k] = start;
          ends[k] = out.length;
        }
      }
      i = last;
      continue;
    }

    const assimilated = assimilates
      ? assimilatedDental(doc, i, context)
      : undefined;

    if (assimilated !== undefined) {
      let base = ALPHABET.sigma.greek;
      if (writesLunateSigma(doc, i + 1, assimilated, options, context)) {
        base = "ϲ";
      } else if (
        (options.greek?.finalSigma ?? "preserve") === "preserve"
          ? assimilated.glyphVariant === "final-sigma" ||
            assimilated.glyphVariant !== "medial-sigma" &&
              sigmaEndsWord(doc, i + 1, context)
          : options.greek?.finalSigma !== "medial" &&
            sigmaEndsWord(doc, i + 1, context)
      ) base = "ς";
      out += assimilated.uppercase ? greekUpper(base) : base;
      // The dental and the sigma it became are written as one letter.
      if (starts !== undefined && ends !== undefined) {
        starts[i + 1] = start;
        ends[i] = ends[i + 1] = out.length;
      }
      i++;
      continue;
    }

    const outputLetter = aspirates
      ? elidedAspirate(doc, i) ?? token.letter
      : token.letter;
    let base = outputLetter === token.letter
      ? greekGlyph(doc, i, token, options, context)
      : ALPHABET[outputLetter].greek;
    // A final sigma that reads back as the stigma, where the marks that kept
    // it from a numeral are not written, is written as the stigma would be
    // written again under `symbolForms: "standard"` (`ιςʹ` gives `ιϛʹ`), as
    // in Beta Code (betaStigma()).
    if (
      base === "ς" && standardSymbols && doc[i + 1]?.kind === "literal" &&
      (doc[i + 1] as { value: string }).value === DEXIA_KERAIA &&
      isNumeralUnits(rendered, i) && !isNumeralUnits(doc, i)
    ) base = ALPHABET.stigma.greek;
    // greekGlyph() writes a symbol form only in its own case, which
    // greekUpper() leaves as it is (ϴ, ϒ).
    if (token.uppercase) base = greekUpper(base);

    if (writesAdscript && writesIotaAdscript(token, options)) {
      out += base + greekMarks(token).replace("\u0345", "") +
        (token.uppercase && (uppercaseOutput || isAmongCapitals(rendered, i))
          ? "Ι"
          : "ι");
    } else if (
      composes && !(written !== undefined && continuesLetter(rendered[i + 1]))
    ) {
      out += composedLetter(base, greekMarks(token));
    } else {
      out += base + greekMarks(token);
    }
    if (ends !== undefined) ends[i] = out.length;
  }

  if (written === undefined) return applyGreekUnicode(out, options);
  // The positions are aligned on the normalized text: the substitutions that
  // follow replace one code unit by one, and the alignment must compare the
  // text with its exact normalization.
  const normalized = normalizeGreek(out, options);
  written.text = out;
  written.normalized = normalized;
  return substituteGreekSigns(normalized, options);
}

/**
 * The glyph Greek output writes for the letter of `token` at `index`, before
 * its case and marks: the shape of a sigma (`ϲ`, `ς`, `σ`), the beta (`ϐ`,
 * `β`), a symbol form the source notes (`ϑ`, `ϴ`…), or the ordinary letter.
 * A symbol form is returned in its own case. The loss detector compares
 * these glyphs (`greekGlyphForm()`).
 */
export function greekGlyph(
  document: Document,
  index: number,
  token: Grapheme,
  options: ConversionOptions,
  context: DocumentContext,
): string {
  const ordinary = ALPHABET[token.letter].greek;
  if (token.letter === "sigma") {
    if (writesLunateSigma(document, index, token, options, context)) {
      return "ϲ";
    }
    // In a numeral, a sigma is 200, written `σ`; a final sigma the source
    // writes there, which no numeral reads, is kept under `"preserve"`.
    if (isGreekNumeralContext(document, index, context)) {
      return token.glyphVariant === "final-sigma" &&
          (options.greek?.finalSigma ?? "preserve") === "preserve"
        ? "ς"
        : ordinary;
    }
    return ((options.greek?.finalSigma ?? "preserve") === "preserve"
        ? token.glyphVariant === "final-sigma" ||
          token.glyphVariant !== "medial-sigma" &&
            sigmaEndsWord(document, index, context)
        : options.greek?.finalSigma !== "medial" &&
          sigmaEndsWord(document, index, context))
      ? "ς"
      : ordinary;
  }
  // A variant of another letter, which only a document built by hand can
  // have (`validateDocument()` reports it), is not written.
  const variant = token.glyphVariant !== undefined &&
      Object.hasOwn(GLYPH_VARIANTS, token.glyphVariant) &&
      GLYPH_VARIANTS[token.glyphVariant].letter === token.letter
    ? GLYPH_VARIANTS[token.glyphVariant]
    : undefined;
  if (token.letter === "beta") {
    if (token.uppercase) return ordinary;
    switch (options.greek?.medialBeta) {
      case "symbol":
        return isGreekNumeralContext(document, index, context) ||
            isWordInitial(document, index)
          ? ordinary
          : "ϐ";
      case "standard":
        return ordinary;
      default:
        return variant?.symbol ?? ordinary;
    }
  }
  return variant?.symbol !== undefined &&
      variant.uppercase === token.uppercase &&
      options.greek?.symbolForms !== "standard" &&
      (token.glyphVariant !== "final-sigma-stigma" ||
        isNumeralUnits(document, index))
    ? variant.symbol
    : ordinary;
}

/**
 * The glyph that Greek output writes for the letter of `token` at `index`
 * under these options, as far as it depends on the token's glyph variant:
 * what the loss detector compares, so that a variant is lost only when the
 * options do not write it again from the text read back
 * (`docs/information-loss.md`). Case is left out, which `changed-case`
 * reports. The writers' `glyphForm` hook (see `codec.ts`).
 */
export function greekGlyphForm(
  document: Document,
  index: number,
  token: Grapheme,
  options: ConversionOptions,
  context: DocumentContext,
): string {
  return writtenLigature(document, index, options, token)?.greek ??
    greekGlyph(document, index, token, options, context);
}

/** {@link greekGlyphForm} for Beta Code output. */
export function betaCodeGlyphForm(
  document: Document,
  index: number,
  token: Grapheme,
  options: ConversionOptions,
  context: DocumentContext,
): string {
  return betaLigature(document, index, options, token)?.code ??
    (token.letter === "sigma"
      ? betaSigma(document, index, token, options, context)
      : "");
}

/** {@link greekGlyphForm} for transliteration output. */
export function transliterationGlyphForm(
  _document: Document,
  _index: number,
  token: Grapheme,
  options: ConversionOptions,
): string {
  return token.letter === "sigma" && rendersLunateC(token, options) ? "c" : "";
}

/**
 * The letters that Beta Code writes as a TLG `#` code (`#2`, stigma). Built
 * in an annotated function, as `BETA_SIGN_CODES` below: esbuild keeps a
 * `new Set()` whose argument calls functions, even annotated, in bundles
 * that write no Beta Code.
 */
const HASH_CODE_LETTERS: ReadonlySet<Letter> = /* @__PURE__ */ (() =>
  new Set(
    (Object.keys(ALPHABET) as Letter[]).filter((letter) =>
      ALPHABET[letter].beta.startsWith("#")
    ),
  ))();

/**
 * Whether the token at `index` is a letter written as a `#` code that the
 * digit after it extends into another code (`ϛ5` gives `#25`): read back, it
 * is text, and a sigma before it ends its word.
 */
function extendedByDigit(document: Document, index: number): boolean {
  const token = document[index];
  if (token?.kind !== "grapheme" || token.diacritics.size !== 0) return false;
  if (!HASH_CODE_LETTERS.has(token.letter)) return false;
  const next = document[index + 1];
  const unit = next?.kind === "literal" ? next.value.charCodeAt(0) : 0;
  return unit >= 0x30 && unit <= 0x39;
}

/**
 * The Beta Code of a sigma: `s3` for a lunate sigma, `s1` or `s2` for a
 * sigma whose noted shape (`σ` or `ς`) contradicts its place, kept under
 * `greek.finalSigma: "preserve"` (in a numeral, where a sigma is `σ`, the
 * final shape only), and `s` otherwise, whose shape the position decides.
 * Before a digit from 1 to 3, which would make a code of `s`, a small sigma
 * always takes its code, with the shape Greek output writes. A capital has
 * no shape, and the TLG defines no `*s1` or `*s2`; so a capital sigma
 * before `3` reads back as a lunate sigma.
 */
export function betaSigma(
  document: Document,
  index: number,
  token: Grapheme,
  options: ConversionOptions,
  context: DocumentContext,
): "s" | "s1" | "s2" | "s3" {
  if (writesLunateSigma(document, index, token, options, context)) {
    return "s3";
  }
  if (token.uppercase) return "s";
  const next = document[index + 1];
  const code = next?.kind === "literal" ? next.value.charCodeAt(0) : 0;
  const beforeDigit = code >= 0x31 && code <= 0x33;
  const numeral = isGreekNumeralContext(document, index, context);
  const policy = options.greek?.finalSigma ?? "preserve";
  // In a numeral, a sigma is `σ`; a final sigma there is kept, as Greek
  // output keeps it.
  const noted = policy === "preserve" &&
    (token.glyphVariant === "final-sigma" ||
      !numeral && token.glyphVariant === "medial-sigma");
  if (!noted && !beforeDigit) return "s";
  const ends = !numeral &&
    (sigmaEndsWord(document, index, context) ||
      extendedByDigit(document, index + 1));
  const final = noted
    ? token.glyphVariant === "final-sigma"
    : policy !== "medial" && ends;
  if (beforeDigit) return final ? "s2" : "s1";
  return final === ends ? "s" : final ? "s2" : "s1";
}

/**
 * Whether a final sigma before a right keraia is written as the stigma in
 * Beta Code: where the letters before it, with the marks that the output
 * writes (`rendered`, after monotonic accentuation and the options), make a
 * numeral with it, `s2` would read back as the stigma that it resembles
 * (`readFinalSigmaStigmas()`), as `ις` does in Greek. `ἰςʹ`, with
 * the breathings removed, gives `i#2#`, as Greek output, `ιςʹ`, reads back.
 * Where the marks of the document keep it from a numeral, it is a sigma,
 * and `s2` is right.
 */
function betaStigma(
  document: Document,
  rendered: Document,
  index: number,
  token: Grapheme,
  options: ConversionOptions,
): boolean {
  return !token.uppercase && token.glyphVariant === "final-sigma" &&
    (options.greek?.finalSigma ?? "preserve") === "preserve" &&
    document[index + 1]?.kind === "literal" &&
    (document[index + 1] as { value: string }).value === DEXIA_KERAIA &&
    isNumeralUnits(rendered, index) &&
    !isNumeralUnits(document, index);
}

/**
 * Whether Greek output writes the iota subscript of `token` on the line, as a
 * letter after its vowel (`greek.iotaSubscript`). The iota is a capital among
 * capitals and in text set in capitals (`ΤΗΙ ΩΙΔΗΙ`), and small after a capital
 * that begins a word in lowercase, or stands alone (`Ὠιδῇ`, `Ἧι`): read back,
 * the two letters keep the case they were written with.
 */
/**
 * Whether a policy for the iota subscript writes it adscript at all.
 * encodeGreek() tests it once for the call before writesIotaAdscript(),
 * which starts with it.
 */
function adscriptUnder(
  policy: GreekOptions["iotaSubscript"] | undefined,
): policy is Exclude<GreekOptions["iotaSubscript"], "subscript" | undefined> {
  return policy !== undefined && policy !== "subscript";
}

function writesIotaAdscript(
  token: Grapheme,
  options: ConversionOptions,
): boolean {
  const policy = options.greek?.iotaSubscript;
  return adscriptUnder(policy) && token.diacritics.has("iota-subscript") &&
    (policy === "adscript" || token.uppercase);
}

/** The Beta Code of the signs that it writes with a code. */
const BETA_SIGN_CODES: ReadonlyMap<string, string> =
  /* @__PURE__ */ (() =>
    new Map([
      ...TLG_CODE_OF,
      [DEXIA_KERAIA, "#"],
      [ARISTERI_KERAIA, "#22"],
    ]))();

/** A code that a digit after it would extend: `%`, `#`, or one with digits. */
const EXTENDED_CODE = /[%#\d]$/;

/** Signs that the Beta Code reader reads as marks after a letter. */
const MARK_SIGNS = new Set(["(", ")", "/", "\\", "=", "+", "|"]);

/**
 * Whether Beta Code reads `sign`, written as itself after `previous` and
 * before `digits`, back as itself: a sign outside ASCII; `#` or `%` when it
 * makes with the digits a code read as text (`#25`), and no mark after a
 * letter (`%26`); `:` never, the ano teleia; and the other signs, except
 * those that are marks after a letter when they follow one.
 */
function readsBackAsItself(
  sign: string,
  previous: Token | undefined,
  digits: string,
): boolean {
  if (sign.charCodeAt(0) >= 0x80) return true;
  if (sign === ":") return false;
  if (sign === "#" || sign === "%") {
    const code = sign + digits;
    return isUnreadCode(code) &&
      !(previous?.kind === "grapheme" && isMarkCode(code));
  }
  return !MARK_SIGNS.has(sign) || previous?.kind !== "grapheme";
}

/** The digits that the literals from `start` begin with. */
function digitsFrom(document: Document, start: number): string {
  let digits = "";
  for (let index = start; index < document.length; index++) {
    const token = document[index];
    if (token.kind !== "literal") break;
    const match = /^\d*/.exec(token.value)![0];
    digits += match;
    if (match.length < token.value.length) break;
  }
  return digits;
}

/**
 * Puts `<` and `>` around each run of letters under an overline, as the TLG
 * writes it. The letters a ligature's code writes are one unit, under the
 * overline when its last one is, which bears its marks. Before a digit, `>`
 * would be another code: the overline is not written there.
 */
function writeOverlines(
  pieces: string[],
  rendered: Document,
  doc: Document,
  options: ConversionOptions,
  betaMarks: (token: Grapheme) => readonly Diacritic[],
): void {
  const overline = rendered.map((token) =>
    token.kind === "grapheme" && betaMarks(token).includes("overline")
  );
  // The last letter of the unit that each ligature begins.
  const lasts: number[] = [];
  for (let index = 0; index < rendered.length; index++) {
    const ligature = betaLigature(doc, index, options);
    if (ligature === undefined) continue;
    const last = index + ligature.length - 1;
    overline.fill(overline[last], index, last);
    lasts[index] = last;
    index = last;
  }
  const overlined = (index: number): boolean => overline[index] === true;
  // The end of the run of overlined units being written, and whether digits
  // follow it: found once for the run, so that a long one costs no more than
  // its length.
  let runEnd = -1;
  let beforeDigits = false;
  for (let index = 0; index < rendered.length; index++) {
    const last = lasts[index] ?? index;
    if (overlined(last) && pieces[index] !== "") {
      if (last >= runEnd) {
        runEnd = last + 1;
        while (overlined(runEnd)) runEnd++;
        beforeDigits = digitsFrom(rendered, runEnd) !== "";
      }
      if (!beforeDigits) {
        pieces[index] = (overlined(index - 1) ? "" : "<") + pieces[index] +
          (runEnd === last + 1 ? ">" : "");
      }
    }
    index = last;
  }
}

/**
 * Whether Beta Code output reads back a token as a letter, after which the
 * dot below is `?`: a letter, one kept in the spelling of Beta Code (`v`),
 * which is ASCII where that of transliteration may not be (`s̄`), or a Latin
 * letter kept as text that spells one.
 */
function readsAsBetaLetter(token: Token | undefined): boolean {
  return token !== undefined &&
    (token.kind === "grapheme" ||
      (isKeptLetter(token)
        ? /^[!-~]+$/.test(token.value)
        : token.value.length === 1 && BY_BETA.has(token.value.toLowerCase())));
}

/**
 * Writes Beta Code. With `written`, records the range of each token's output
 * (see `parsers/positions.ts`).
 */
export function encodeBetaCode(
  doc: Document,
  options: ConversionOptions = {},
  written?: WrittenPositions,
) {
  const rendered = prepareDiacriticsForRendering(
    monotonic(doc, options),
    options,
    "beta-code",
  );
  const betaMarks = byMarks(
    (token) => marks(token, options, "beta-code"),
    BETA_MARKS(options),
  );
  // The codes of the marks, once for each set of marks: after a small
  // letter; before a capital, all but the iota subscript, then after it.
  const markCodes = byMarks(
    (token): BetaMarkCodes => {
      const kept = betaMarks(token);
      return {
        codes: kept.map((mark) => BETA_FOR[mark]).join(""),
        overline: kept.includes("overline"),
      };
    },
    BETA_MARK_CODES(options),
  );
  const capitalMarkCodes = byMarks(
    (token): readonly [string, string] => {
      const kept = betaMarks(token);
      return [
        kept.filter((mark) => mark !== "iota-subscript")
          .map((mark) => BETA_FOR[mark]).join(""),
        kept.includes("iota-subscript") ? "|" : "",
      ];
    },
    BETA_CAPITAL_CODES(options),
  );
  // Whether a letter keeps the overline, noted as the codes of its marks
  // are read.
  let overline = false;
  const uppercaseCodes = options.betaCode?.case === "uppercase";
  const context: DocumentContext = {};
  // The tokens that an earlier one writes: the letters after the first of a
  // ligature, which its code writes, or the marks that compose with a letter
  // kept as text.
  let writtenEnd = 0;

  // The letter right before `index` in the output, where nothing comes
  // between them: `>` ends the overline of a letter that has one.
  const letterBefore = (index: number): Grapheme | undefined => {
    const previous = rendered[index - 1];
    return previous?.kind === "grapheme" &&
        !betaMarks(previous).includes("overline")
      ? previous
      : undefined;
  };

  const pieces = rendered.map((token, index) => {
    if (index < writtenEnd) return "";
    if (token.kind === "literal") {
      // A space, the most frequent literal, is written as itself.
      if (token.value === " ") return " ";
      if (isKeptLetter(token)) return token.value;
      if (
        token.value === DOT_BELOW && readsAsBetaLetter(rendered[index - 1])
      ) return "?";
      if (token.value.length === 1 && BY_BETA.has(token.value.toLowerCase())) {
        // A Latin letter with marks that compose with it is written as the
        // character they make (`é`), which the reader keeps as text, where
        // the letter and the marks would read back as a letter of Beta Code
        // and marks kept as text.
        const composed = composedLiteral(rendered, index, true);
        if (composed !== undefined) {
          writtenEnd = composed.end;
          return composed.text;
        }
        // A Latin letter reads back as the letter of Beta Code it spells,
        // which convertDetailed() reports: written in the case of the
        // letters, it converts to itself again, but for `j`, a final sigma,
        // which the writer writes `s2` or `s`.
        return uppercaseCodes
          ? token.value.toUpperCase()
          : token.value.toLowerCase();
      }
      const code = BETA_SIGN_CODES.get(token.value);
      // A spacing breathing kept apart from a capital stays apart.
      const apart = standsApart(rendered, index) ? ZWNJ : "";
      if (code === undefined) {
        // So is a letter of a third script (`ǽ`), its marks in their
        // canonical order: it reads back as the same text either way, but
        // Greek and transliteration write it so, and a conversion back to
        // Beta Code gives it as Beta Code does. A Greek letter is text of
        // another format, which Greek output writes in its own forms, and
        // which Beta Code copies.
        if (
          token.value.charCodeAt(0) >= 0xC0 &&
          LETTER_CHARACTER.test(token.value)
        ) {
          const composed = composedLiteral(rendered, index, false);
          if (composed !== undefined) {
            writtenEnd = composed.end;
            return composed.text + apart;
          }
        }
        // A code kept as text that reads as a mark after a letter (`%26`,
        // the macron) is written with the code of `%`, as the text it is.
        if (isMarkCode(token.value) && letterBefore(index) !== undefined) {
          return `%8${token.value.slice(1)}${apart}`;
        }
        return (encodePunctuation(token.value, "beta-code") ?? token.value) +
          apart;
      }
      if (apart !== "") return code + apart;
      // A digit after a code would extend it into another (`#1` is koppa,
      // `#12` the obelus): before one, a sign is written as itself where it
      // reads back as itself.
      if (!EXTENDED_CODE.test(code)) return code;
      const digits = digitsFrom(rendered, index + 1);
      return digits !== "" &&
          readsBackAsItself(token.value, letterBefore(index), digits)
        ? token.value
        : code;
    }
    const ligature = token.glyphVariant === undefined
      ? undefined
      : betaLigature(doc, index, options);
    if (ligature !== undefined) {
      // The code for the letters, with the marks of the last one.
      writtenEnd = index + ligature.length;
      const codes = markCodes(rendered[writtenEnd - 1] as Grapheme);
      if (codes.overline) overline = true;
      return ligature.code + codes.codes;
    }
    // The codes of the alphabet are small letters.
    const code = token.letter === "sigma"
      ? (betaStigma(doc, rendered, index, token, options)
        ? ALPHABET.stigma.beta
        : betaSigma(doc, index, token, options, context))
      : ALPHABET[token.letter].beta;
    const base = uppercaseCodes ? code.toUpperCase() : code;

    const codes = markCodes(token);
    if (codes.overline) overline = true;
    if (!token.uppercase) return base + codes.codes;
    const [beforeLetter, afterLetter] = capitalMarkCodes(token);
    // A capital whose code a digit extends reads back as an asterisk before
    // another code: it is written so, as it reads back.
    const capital = extendedByDigit(doc, index) ? "%2" : "*";
    return `${capital}${beforeLetter}${base}${afterLetter}`;
  });
  // Every letter's marks are read above: the code of a ligature writes
  // those of its last one, and the others have none.
  if (overline) writeOverlines(pieces, rendered, doc, options, betaMarks);
  return written === undefined ? pieces.join("") : joinPieces(pieces, written);
}

/**
 * The literal letter at `index` and the combining marks after it, kept as
 * text, in NFC, with the end of those marks: none where NFC leaves them as
 * they are, or, for a letter of Beta Code (`latin`), where the marks do not
 * compose with it, since it would read back as a letter of Beta Code anyway.
 */
function composedLiteral(
  document: Document,
  index: number,
  latin: boolean,
): { text: string; end: number } | undefined {
  let end = index + 1;
  let text = (document[index] as { value: string }).value;
  while (end < document.length) {
    const token = document[end];
    if (token.kind !== "literal" || !COMBINING_MARK.test(token.value)) break;
    text += token.value;
    end++;
  }
  if (end === index + 1) return undefined;
  const composed = text.normalize("NFC");
  return composed === text ||
      latin && composed.codePointAt(0) === text.codePointAt(0)
    ? undefined
    : { text: composed, end };
}

const COMBINING_MARK = /^\p{M}+$/u;
const LETTER_CHARACTER = /^(?![\u0370-\u03FF\u1F00-\u1FFF])\p{L}$/u;

/**
 * Writes transliteration. With `written`, records the range of each token's
 * output in the text assembled before NFC (see `parsers/positions.ts`).
 */
export function encodeTransliteration(
  doc: Document,
  options: ConversionOptions = {},
  written?: WrittenPositions,
) {
  const uppercaseOutput = options.text?.letterCase === "uppercase";
  const titleCase = options.text?.letterCase === "title";
  const decimal = options.text?.numerals === "decimal";
  // The cases found past words of one capital, for those on their own.
  let near: [NearCases, NearCases] | undefined;
  const rendered = prepareDiacriticsForRendering(
    monotonic(doc, options),
    options,
    "transliteration",
  );
  const latinMarks = byMarks(
    (token) => marks(token, options, "transliteration"),
    LATIN_MARKS(options),
  );
  const preservesDiaeresis = preservesDiacritic(
    "diaeresis",
    options,
    "transliteration",
  );
  // Constant for the whole call: computed once, not at every token.
  const digraphs: DigraphPolicy = {
    muPi: options.transliteration?.muPi ?? "mp",
    nuTau: options.transliteration?.nuTau ?? "nt",
  };
  const rewritesDigraphs = digraphs.muPi !== "mp" || digraphs.nuTau !== "nt";
  // What the letters of `doc` find once (see `DocumentContext`).
  const context: DocumentContext = {};
  const preservesRough = preservesDiacritic(
    "rough",
    options,
    "transliteration",
  );
  // Eta written as iota, without a length mark (ISO 843 Type 2), reads back
  // as one: with a rough breathing after a vowel, it is the second vowel of a
  // rough diphthong, whose h goes before the pair (`κεἡ`, `khei`).
  const etaAsIota = options.transliteration?.longVowels === "omit" &&
    options.transliteration?.eta === "i";
  const preservesSmooth = preservesDiacritic(
    "smooth",
    options,
    "transliteration",
  );
  const smoothInPlace = preservesSmooth &&
    options.transliteration?.smoothBreathing === "greek";
  // The written marks of a token depend only on its marks, on whether it is
  // epsilon or omicron, or a sigma, on a separation diaeresis, and on
  // whether it follows an upsilon written v or f: memoized on those for
  // shared sets, as byMarks() does, across calls with the same options
  // (latinMarkStrings).
  const markStrings = latinMarkStrings(options);
  const circumflexReadsAsLength =
    options.transliteration?.circumflexAccent === "circumflex" &&
    options.transliteration?.longVowels !== "omit";
  // Without length marks, omega is written `o`, and eta `e` unless it is
  // `i`: as epsilon and omicron, they take no quantity mark, which would make
  // `ō` and `ē`, read back as omega and eta with none, or `ŏ` and `ĕ`, read
  // back as omicron and epsilon.
  const omitsLength = options.transliteration?.longVowels === "omit";
  const etaAsI = options.transliteration?.eta === "i";
  const writtenShort = (letter: Letter) =>
    omitsLength && (letter === "omega" || letter === "eta" && !etaAsI);
  const markString = (
    token: Grapheme,
    separation: boolean,
    consonant: boolean,
  ): string => {
    const shortVowel = token.letter === "epsilon" ||
      token.letter === "omicron" || writtenShort(token.letter);
    // A sigma, or a stigma or sampi, whose `c̄` and `s̄` the reader would
    // read with a circumflex U+0302 as part of the letter.
    const sigma = token.letter === "sigma" || token.letter === "stigma" ||
      token.letter === "sampi";
    const mask = sharedMask(token.diacritics);
    if (mask === undefined) {
      return writeLatinMarks(token, shortVowel, sigma, separation, consonant);
    }
    const key = mask << 4 | (sigma ? 8 : 0) | (consonant ? 4 : 0) |
      (shortVowel ? 2 : 0) | (separation ? 1 : 0);
    return markStrings[key] ??= writeLatinMarks(
      token,
      shortVowel,
      sigma,
      separation,
      consonant,
    );
  };
  const writeLatinMarks = (
    token: Grapheme,
    shortVowel: boolean,
    sigma: boolean,
    separation: boolean,
    consonant: boolean,
  ): string => {
    // The separation diaeresis takes the place a written one would, before
    // the accent (`ÿ́`), so that the output reads back as itself.
    const marked = separation && !token.diacritics.has("diaeresis")
      ? { ...token, diacritics: withDiacritic(token.diacritics, "diaeresis") }
      : token;
    // Latin `ē` and `ō` are eta and omega, so a quantity mark on epsilon or
    // omicron has no transliteration; convertDetailed() reports its removal.
    const tokenMarks = latinMarks(marked).filter(
      (mark) => !(mark === "macron" || mark === "breve") || !shortVowel,
    );
    const transliteratedMarks = tokenMarks
      .filter((mark) => mark !== "coronis")
      .map((mark) =>
        // Epsilon and omicron bear a circumflex only where the accent of the
        // upsilon of `ευ` moves to them (`y-with-ou-v-f`). Unless length marks
        // are omitted, `ê` and `ô` read back as eta and omega: the accent is
        // written as a tilde, which reads back as one. So is a circumflex on
        // a sigma, which no Greek has: `ŝ` and `ĉ` read back as sampi and
        // stigma, and `c̄̂` as a stigma without it.
        mark === "circumflex" &&
          (shortVowel && circumflexReadsAsLength || sigma)
          ? "\u0303"
          : trMark(mark, options)
      )
      .join("");
    // The Greek coronis U+1FBD reads back as one only right after a vowel;
    // after an upsilon written v or f, it is the apostrophe it reads as.
    const coronis = !tokenMarks.includes("coronis")
      ? ""
      : consonant && options.transliteration?.coronis === "greek"
      ? "\u2019"
      : trMark("coronis", options);
    return transliteratedMarks + coronis;
  };

  // Where the h of a rough breathing goes depends on the vowel group as it
  // reads back: under `longVowels: "omit"`, `ηἱ` is written like `εἱ`. The
  // eta of `ηυ` keeps its letter where the upsilon is written v or f
  // (ISO 843 Type 2): the pair is no vowel group in Latin, and the breathing
  // goes before it (`ηὔδα` → `’ívda`).
  // The group that starts a word is read back by initialBreathingTarget(),
  // the rest of the document only for the rough diphthongs.
  const upsilonRule = options.transliteration?.upsilon;
  const vowelUpsilonVF = upsilonRule === "y-with-ou-v-f";
  // The tests of options that every letter would make otherwise, made once
  // for the whole call.
  const separatesVowels = separatesUnder(upsilonRule);
  const bnfKeraia = options.transliteration?.keraia === "acute-comma";
  const lunateC = options.transliteration?.lunateSigma === "c";
  const systematicRho = options.transliteration?.rho === "systematic";
  const markedRho = options.transliteration?.rho === "marked";
  const smoothApostrophe =
    options.transliteration?.smoothBreathing === "apostrophe";
  const coronisApostrophe = options.transliteration?.coronis === "apostrophe";
  const nasalGamma = options.transliteration?.nasalGamma;
  const writesNasalGamma = nasalGamma !== "literal";
  const nasalExceptKappa = nasalGamma === "nasal-except-kappa";
  const nasalMedialKappa = nasalGamma === "nasal-medial-kappa";
  // The Latin letter of each Greek one but upsilon, which depends on its
  // neighbors: from the options alone.
  const bases = LATIN_BASES(options);
  // The rough diphthongs inside a word, found once and only when a vowel
  // meets an iota or upsilon with a rough breathing: they are rare.
  let roughDiphthongs: Uint8Array | undefined;
  // The last run of letters that bnfNumeralReadsBack() read.
  let bnfRun: BnfRun | undefined;

  // Whether the rho at `index` takes the h that Greek orthography always
  // gives it, whether the source marks the breathing or not (`rho:
  // "contextual"`): on the second rho of a pair, and on a capital rho that
  // starts a word, since capitals leave out the breathings (`ΡΟΔΟΣ` →
  // `RHODOS`). The case is that of the output, which `text.letterCase` has
  // set: the output reads back so. Not on a lowercase rho without a
  // breathing, even one that the options removed: in a text that writes the
  // breathings, it is part of a word (`[ρᾰ]`, `-ρεύσομαι`), and in a
  // monotonic one it has no h. Nor on a capital that is a numeral (`Ρʹ`, an
  // overline that the output keeps), that a rho follows, which takes the h
  // (`ΡΡ` → `RRH`), that the source writes with a smooth breathing, left out
  // of the output or not (`Ρ̓ᾶρος` → `Rãros`, which reads back without a
  // breathing), or that continues a word cut by a hyphen (`ΠΑ-` and `ΡΑ`),
  // where it takes the h only as the second of a pair (`ΠΥΡ-` and `ΡΟΣ`).
  // The cut is read on the text written so far, as the output reads back
  // (cutWord). Uses `wordStart` and `pieces`, as the tokens are written in
  // order.
  const suppliesRhoH = (index: number): boolean => {
    if (markedRho || systematicRho) return false;
    const before = doc[index - 1];
    if (before?.kind === "grapheme" && before.letter === "rho") return true;
    const token = rendered[index];
    const source = doc[index];
    const after = doc[index + 1];
    const pairs = after?.kind === "grapheme" && after.letter === "rho";
    const cut = cutWord(pieces, index);
    if (cut >= 0) {
      // The rho may end before marks written apart, as a keraia written as
      // an acute (`ŕ` under `keraia: "acute-comma"`).
      let first = cut;
      while (first > 0 && /^\p{M}*$/u.test(pieces[first])) first--;
      return /[rR][hH]?\p{M}*$/u.test(
        pieces.slice(first, cut + 1).join("").normalize("NFD"),
      ) &&
        // The smooth breathing of a pair (`ῤῥ`), which greek.doubleRho writes
        // too, says nothing of the h, unless the output writes it.
        !(source.kind === "grapheme" && source.diacritics.has("smooth") &&
          (!pairs || smoothInPlace && token.kind === "grapheme" &&
              token.diacritics.has("smooth")));
    }
    return wordStart === index && token.kind === "grapheme" &&
      source.kind === "grapheme" && source.uppercase &&
      !token.diacritics.has("overline") &&
      !pairs && !source.diacritics.has("smooth") &&
      !isGreekNumeralContext(rendered, index, context);
  };

  // The `h` of a rough breathing after a consonant that it forms a letter
  // with reads back as that letter's (`ρἁ` → `rha`, read as ῥα), whose case
  // the consonant gives: the `h` before the vowel at `index` is written in
  // it, and the vowel in its own (`ρἉ` → `rhA`, not `rHa`, which reads back
  // as `rha`). A rho written with an `h` of its own leaves the vowel its `h`
  // (`ῥἉ` → `rhHa`), and so does one that starts a word (`ρἉ` → `rhHa`).
  // Undefined where the `h` is the vowel's.
  const mergedH = (index: number): "h" | "H" | undefined => {
    if (!mergesWithH(doc, index - 1, options, digraphs)) return undefined;
    const consonant = doc[index - 1] as Grapheme;
    if (
      consonant.letter === "rho" &&
      (systematicRho || preservesRough && consonant.diacritics.has("rough") ||
        suppliesRhoH(index - 1))
    ) return undefined;
    return uppercaseOutput ||
        consonant.uppercase && isAmongCapitals(doc, index - 1)
      ? "H"
      : "h";
  };

  // The tokens are written in order, so whether a letter starts a word is
  // known from the ones before (isWordInitial): `afterLetter` tells whether
  // the last token that is not transparent to word boundaries is a letter,
  // and `wordStart` is the last grapheme that started a word, or -1 when a
  // letter kept as it was started it.
  let afterLetter = false;
  let wordStart = -1;
  // The apostrophes of the source, where ISO 843 writes a mark as one: they
  // are written once the text around them is (writeApostrophes).
  const apostropheMarks = smoothApostrophe || coronisApostrophe;
  let apostrophes: number[] | undefined;

  const pieces: string[] = [];
  const writeToken = (token: Token, index: number): string => {
    if (token.kind === "literal") {
      // A space, the most frequent literal, ends a word and is written as
      // itself.
      if (token.value === " ") {
        afterLetter = false;
        return " ";
      }
      if (isKeptLetter(token)) {
        if (!afterLetter) wordStart = -1;
        afterLetter = true;
        return token.value;
      }
      // A literal that writes a letter is a letter of its word, as for
      // isWordInitial(): the vowel after it starts no word.
      if (isWordLetter(token)) {
        if (!afterLetter) wordStart = -1;
        afterLetter = true;
      } else if (!isBoundaryTransparent(token)) afterLetter = false;
      if (bnfKeraia) {
        if (token.value === DEXIA_KERAIA) {
          return bnfRightKeraia(options, rendered, index);
        }
        if (token.value === ARISTERI_KERAIA) return ",";
      }
      if (token.value === APOSTROPHE && apostropheMarks) {
        (apostrophes ??= []).push(index);
      }
      return (encodePunctuation(token.value, "transliteration", options) ??
        token.value) + (standsApart(rendered, index) ? ZWNJ : "");
    }

    if (!afterLetter) wordStart = index;
    afterLetter = true;

    if (rewritesDigraphs) {
      const modernDigraph = modernDigraphAt(doc, index, digraphs, context);
      if (modernDigraph !== undefined) {
        const second = doc[index + 1];
        return caseDigraph(modernDigraph, token, second);
      }
      if (modernDigraphAt(doc, index - 1, digraphs, context) !== undefined) {
        return "";
      }
    }

    if (
      token.letter === "sigma" &&
      token.glyphVariant === "lunate-sigma" &&
      lunateC
    ) {
      return token.uppercase ? "C" : "c";
    }

    const next = doc[index + 1];
    // initialBreathingStart() as the output reads back: a vowel that starts
    // a word, or the second vowel of a diphthong that starts one.
    const initialStart = wordStart === index
      ? (isVowel(token.letter) ? index : undefined)
      : wordStart === index - 1 &&
          initialBreathingTarget(
            rendered,
            doc,
            index - 1,
            options,
            vowelUpsilonVF,
          ) === index &&
          !roughInNumeral(rendered, index - 1, options, doc, context)
      ? index - 1
      : undefined;
    // The h of a rough breathing is written only when the breathing is kept.
    const breathingStart = initialStart ??
      (preservesRough && meetsRoughIotaOrUpsilon(rendered, index, etaAsIota)
        ? roughDiphthongStart(
          roughDiphthongs ??= findRoughDiphthongs(
            options.transliteration?.longVowels === "omit"
              ? readBackBeforeBreathings(rendered, doc, options, vowelUpsilonVF)
              : rendered,
            doc,
            options,
            preservesSmooth,
            digraphs,
          ),
          index,
        )
        : undefined);
    // The breathing of a rough diphthong inside a word is on its second vowel.
    // A numeral has no diphthong at its start either (roughInNumeral()).
    let breathingIndex = breathingStart === undefined
      ? undefined
      : initialStart === undefined
      ? breathingStart + 1
      : initialBreathingTarget(
        rendered,
        doc,
        breathingStart,
        options,
        vowelUpsilonVF,
      );
    if (
      initialStart !== undefined && breathingIndex !== breathingStart &&
      roughInNumeral(rendered, breathingStart!, options, doc, context)
    ) breathingIndex = breathingStart;
    const breathingToken = breathingIndex === undefined
      ? undefined
      : rendered[breathingIndex];
    const initialRough = preservesRough &&
      breathingToken?.kind === "grapheme" &&
      breathingToken.diacritics.has("rough");
    const initialSmooth = preservesSmooth &&
      breathingToken?.kind === "grapheme" &&
      breathingToken.diacritics.has("smooth");
    const groupStart = breathingStart === undefined
      ? undefined
      : rendered[breathingStart];
    const groupUppercase = initialRough && groupStart !== undefined &&
      (groupStart.kind === "grapheme" && groupStart.uppercase ||
        breathingToken.uppercase);
    // A Greek capital whose Latin spelling has several letters is written in
    // full capitals among capitals (`ΘΑΛΑΣΣΑ` → `THALASSA`, `ἙΛΛΑΣ` →
    // `HELLAS`), and on its own among words in capitals (`ΘΕΟΣ Θ` → `THEOS
    // TH`), and with its first letter only before lowercase text or a
    // period, or on its own elsewhere (`Θάλασσα` → `Thálassa`, `Θ.` →
    // `Th.`, `Θ, ϑ, θ` → `Th, th, th`). A rough-breathing group is
    // capitalized as a whole: every letter of it must be uppercase; on its
    // own, such as the article, it takes the case of the words around it as
    // any capital on its own does (`ΚΑΙ Ὁ ΛΟΓΟΣ` → `KAI HO LOGOS`, `Ὁ δὲ` →
    // `Ho dè`). A diphthong of two capitals is among capitals by
    // itself, and keeps them before lowercase text (`ΕἹα` → `HEIa`): its
    // second letter is one, which the first letter only would lose, and
    // which the reader reads back. Title case asks for the first letter
    // only.
    const capitals = uppercaseOutput ||
      (groupUppercase
        ? groupStart?.kind === "grapheme" && groupStart.uppercase &&
          breathingToken.uppercase &&
          (breathingIndex !== breathingStart ||
            isAmongCapitals(doc, breathingIndex!) ||
            !titleCase && standsAlone(doc, breathingIndex!) &&
              amongCapitalWords(
                doc,
                breathingIndex!,
                decimal,
                near ??= [new Map(), new Map()],
              ))
        : token.uppercase &&
          (isAmongCapitals(doc, index) ||
            !titleCase && standsAlone(doc, index) &&
              amongCapitalWords(
                doc,
                index,
                decimal,
                near ??= [new Map(), new Map()],
              )));
    const h = capitals ? "H" : "h";
    let base = token.letter === "upsilon"
      ? transliterationBase(
        doc,
        index,
        token.letter,
        options,
        context,
        rendered,
      )
      : token.letter === "gamma" && writesNasalGamma &&
          isNasalGamma(doc, index, nasalExceptKappa) &&
          !(nasalMedialKappa && isEdgeGammaKappa(doc, index))
      ? "n"
      : latinBase(bases, token.letter, options);
    const bnfLowercaseNumeral = bnfKeraia &&
      token.uppercase &&
      (token.letter === "stigma" || token.letter === "sampi") &&
      bnfNumeralReadsBack(
        doc,
        index,
        options,
        bnfRun ??= { start: -1, end: -1, readsBack: false },
      );
    if (
      token.uppercase && !bnfLowercaseNumeral &&
      (!groupUppercase || capitals)
    ) {
      base = capitals
        ? base.toUpperCase()
        : base[0].toUpperCase() + base.slice(1);
    }
    if (
      initialSmooth && index === breathingStart && smoothApostrophe
    ) base = "\u2019" + base;
    // Whether an `h` stands right before this vowel, which then reads back
    // with a rough breathing.
    let hBefore = false;
    if (initialRough && index === breathingStart) {
      const merged = mergedH(index);
      base = merged !== undefined
        ? merged + ownCase(base, token, capitals)
        : (groupUppercase ? "H" : "h") +
          (capitals ? base.toUpperCase() : base.toLowerCase());
      hBefore = true;
    } else if (token.letter === "rho" && systematicRho) {
      if (next?.kind !== "grapheme" || next.letter !== "rho") base += h;
    } else if (
      preservesRough &&
      token.diacritics.has("rough") && index !== breathingIndex
    ) {
      if (token.letter === "rho") base += h;
      else {
        const merged = mergedH(index);
        base = merged !== undefined
          ? merged + ownCase(base, token, capitals)
          : token.uppercase
          ? "H" + (capitals ? base.toUpperCase() : base.toLowerCase())
          : "h" + base;
        hBefore = true;
      }
    } else if (token.letter === "rho" && suppliesRhoH(index)) {
      base += h;
    }
    // A diaeresis and a breathing never share a vowel: none is written where
    // the vowel reads back with one (ὑἱός: `hyhiós`).
    // Only an iota or an upsilon takes one, under a contextual rule for
    // upsilon: tested here with the predicates writesSeparationDiaeresis()
    // starts with, the call is made for few letters.
    const separation = separatesVowels && takesSeparation(token.letter) &&
      writesSeparationDiaeresis(doc, index, options) &&
      preservesDiaeresis && !hBefore &&
      !(smoothInPlace && token.diacritics.has("smooth"));

    return base +
      markString(
        (vowelUpsilonVF &&
          transferredAccents(rendered, doc, index, options, context)) ||
          token,
        separation,
        vowelUpsilonVF && token.letter === "upsilon" &&
          writesUpsilonAsVF(rendered, doc, index - 1, options, context),
      );
  };
  for (let index = 0; index < rendered.length; index++) {
    pieces.push(writeToken(rendered[index], index));
  }
  if (apostrophes !== undefined) {
    writeApostrophes(pieces, rendered, apostrophes, options);
  }
  return (written === undefined ? pieces.join("") : joinPieces(pieces, written))
    .normalize("NFC");
}

/**
 * The rough diphthongs inside a word (roughDiphthongStarts), as the output
 * reads them back.
 */
function findRoughDiphthongs(
  readBack: Document,
  doc: Document,
  options: ConversionOptions,
  preservesSmooth: boolean,
  digraphs: DigraphPolicy,
): Uint8Array {
  const starts = roughDiphthongStarts(
    marksAsReadBack(readBack, doc, options, preservesSmooth, digraphs),
  );
  // Under ISO 843 Type 2, `ωυ` is written letter by letter (`oy`) and read
  // back so: it is no diphthong whose `h` goes before it.
  if (
    options.transliteration?.upsilon === "y-with-ou-v-f" &&
    options.transliteration?.longVowels === "omit"
  ) {
    for (let index = 0; index < starts.length; index++) {
      const token = doc[index];
      const next = doc[index + 1];
      if (
        starts[index] === 1 && token.kind === "grapheme" &&
        token.letter === "omega" && next?.kind === "grapheme" &&
        next.letter === "upsilon"
      ) starts[index] = 0;
    }
  }
  // A numeral has no diphthong (roughInNumeral()). The context keeps what
  // the numerals of a long word read, for each pair of it that asks.
  const context: DocumentContext = {};
  for (let index = 0; index < starts.length; index++) {
    if (
      starts[index] === 1 &&
      roughInNumeral(readBack, index, options, readBack, context)
    ) starts[index] = 0;
  }
  // A coronis written as an apostrophe after the first vowel splits the pair
  // (splitByCoronis): the second vowel keeps its own `h`.
  if (options.transliteration?.coronis === "apostrophe") {
    for (let index = 0; index < starts.length; index++) {
      const token = readBack[index];
      if (
        starts[index] === 1 && token.kind === "grapheme" &&
        splitByCoronis(token, options)
      ) starts[index] = 0;
    }
  }
  return starts;
}

/**
 * The Latin mark strings already written for shared diacritic sets, under
 * the options they depend on: how transliteration writes the circumflex, the
 * smooth breathing, and the coronis (trMark), and whether it omits length
 * marks, under which a circumflex on epsilon or omicron is an accent and not
 * eta or omega (writeLatinMarks). Which marks it keeps does not enter the
 * key: prepareDiacriticsForRendering() has removed the others from the
 * tokens, whose sets are the rest of the key, and a separation diaeresis is
 * added only where diaereses are kept. Kept across calls, since a short text
 * has few tokens to share one call's strings: for each sealed profile, and
 * by key for other options (`perKey()`); the options are resolved, so there
 * are at most 36 keys.
 */
const latinMarkStrings = /* @__PURE__ */ perKey(
  (options) => {
    const transliteration = options.transliteration;
    return transliteration?.circumflexAccent + " " +
      transliteration?.smoothBreathing + " " + transliteration?.coronis +
      (transliteration?.longVowels === "omit" ? " omit" : "");
  },
  (): (string | undefined)[] => [],
);

/** Whether a sigma is written `c` (`lunateSigma: "c"`). */
function rendersLunateC(token: Grapheme, options: ConversionOptions): boolean {
  return token.glyphVariant === "lunate-sigma" &&
    options.transliteration?.lunateSigma === "c";
}

/**
 * Whether Greek and Beta Code output write `token`, a sigma, as a lunate
 * sigma: where the source notes one under `"preserve"`, numerals included,
 * and everywhere but in numerals under `"lunate"`.
 */
function writesLunateSigma(
  document: Document,
  index: number,
  token: Pick<Grapheme, "glyphVariant">,
  options: ConversionOptions,
  context: DocumentContext,
): boolean {
  const policy = options.greek?.sigma ?? "preserve";
  return policy === "preserve"
    ? token.glyphVariant === "lunate-sigma"
    : policy === "lunate" && !isGreekNumeralContext(document, index, context);
}

/**
 * The single Latin letter for `μπ` or `ντ` starting at `index`, under the
 * `muPi` and `nuTau` policies, or undefined when they are written letter by
 * letter.
 */
/** The `muPi` and `nuTau` policies, read once per encoding call. */
interface DigraphPolicy {
  muPi: MuPiTransliteration;
  nuTau: NuTauTransliteration;
}

function modernDigraphAt(
  document: Document,
  index: number,
  { muPi, nuTau }: DigraphPolicy,
  context?: DocumentContext,
): string | undefined {
  if (index < 0) return undefined;

  const first = document[index];
  const second = document[index + 1];
  if (
    first?.kind !== "grapheme" ||
    second?.kind !== "grapheme" ||
    !(first.letter === "mu" && second.letter === "pi" && muPi !== "mp" ||
      first.letter === "nu" && second.letter === "tau" && nuTau !== "nt") ||
    first.diacritics.size > 0 ||
    second.diacritics.size > 0 ||
    // Checked last: the numeral context is the costly test, and most pairs
    // of letters are not a digraph at all.
    isGreekNumeralContext(document, index, context)
  ) {
    return undefined;
  }

  const initial = isWordInitial(document, index) &&
    !followsCoronisApostrophe(document, index);
  if (first.letter === "mu") {
    // ISO 843 Type 2, notes 5 to 7: b at either end of the word, mp inside.
    return initial ||
        muPi === "b-initial-final" && isWordFinal(document, index + 1)
      ? "b"
      : undefined;
  }
  if (!initial) return undefined;
  return nuTau === "d-underline-initial" ? "d\u0332" : "d";
}

/**
 * Under `nasalGamma: "nasal-medial-kappa"` (ALA-LC), `γκ` at the beginning or
 * end of a word keeps a literal `g`: `gk`, and `nk` inside the word. So it
 * does before a keraia, as the reader reads `nk` there as nu and kappa
 * (`νκʹ`, the numeral 70): `γκʹ` gives `gkʹ`, and `͵γκʹ` `͵gkʹ`.
 */
function isEdgeGammaKappa(
  document: Document,
  index: number,
): boolean {
  const first = document[index];
  const second = document[index + 1];
  return first?.kind === "grapheme" && first.letter === "gamma" &&
    second?.kind === "grapheme" && second.letter === "kappa" &&
    first.diacritics.size === 0 && second.diacritics.size === 0 &&
    (isWordInitial(document, index) &&
        !followsCoronisApostrophe(document, index) ||
      isWordFinal(document, index + 1));
}

function caseDigraph(
  value: string,
  first: Grapheme,
  second: Document[number] | undefined,
): string {
  if (!first.uppercase) return value;
  if (second?.kind === "grapheme" && second.uppercase) {
    return value.toUpperCase();
  }
  return value[0].toUpperCase() + value.slice(1);
}

/**
 * The Latin letter of each Greek letter but upsilon under the options, which
 * transliterationBase() writes from the options alone: filled as the letters
 * come, and kept across calls for a sealed profile.
 */
const LATIN_BASES = /* @__PURE__ */ perProfile(() =>
  new Map<Grapheme["letter"], string>()
);

/**
 * transliterationBase() for a letter but upsilon, kept in `bases`. The empty
 * document stands for one that only upsilon reads.
 */
function latinBase(
  bases: Map<Grapheme["letter"], string>,
  letter: Grapheme["letter"],
  options: ConversionOptions,
): string {
  let base = bases.get(letter);
  if (base === undefined) {
    base = transliterationBase([], 0, letter, options);
    bases.set(letter, base);
  }
  return base;
}

function transliterationBase(
  document: Document,
  index: number,
  letter: Grapheme["letter"],
  options: ConversionOptions,
  context?: DocumentContext,
  rendered: Document = document,
): string {
  switch (letter) {
    case "archaic-koppa":
      return options.transliteration?.archaicKoppa === "q"
        ? "q"
        : ALPHABET[letter].tr;
    case "beta":
      return options.transliteration?.beta ?? "b";
    case "xi":
      return options.transliteration?.xi ?? "x";
    case "phi":
      return options.transliteration?.phi ?? "ph";
    case "chi":
      return options.transliteration?.chi ?? "ch";
  }

  if (letter === "upsilon") {
    // A numeral has no diphthong whose second vowel bears a rough breathing,
    // which the reader leaves there (roughInNumeral()): its upsilon is
    // written as outside a diphthong, but the `u` of `ου` under ISO 843
    // Type 2, which reads back after an `h` (`οὑʹ` → `ohuʹ`).
    switch (options.transliteration?.upsilon) {
      case "y":
        return "y";
      case "y-with-ou-v-f": {
        if (
          writesUpsilonAsVF(rendered, document, index - 1, options, context)
        ) {
          return precedesVoicedSound(document, index) ? "v" : "f";
        }
        // Table 2 lists `ου` but not `ωυ`, written letter by letter here, as
        // note 8 has the combinations that the table gives in parentheses
        // converted: `oy`, read back as omega and upsilon. A numeral is written
        // as it reads back (`ωυʹ` like `ουʹ`), since its letters are digits.
        const previous = document[index - 1];
        return previous?.kind === "grapheme" &&
            (previous.letter === "omicron" ||
              readBackLetter(previous, options) === "omicron" &&
                isGreekNumeralContext(document, index - 1, context)) &&
            !splitByCoronis(previous, options) &&
            isDiphthongAt(document, index - 1)
          ? "u"
          : "y";
      }
      case "y-with-au-eu-ou":
        return isDiphthongAt(document, index - 1) &&
            readsBack(document, index - 1, options, isAuEuOuAt) &&
            !roughInNumeral(rendered, index - 1, options, document, context)
          ? "u"
          : "y";
      case "y-with-diphthong-u":
      case "y-with-diphthong-u-except-omega":
        // The upsilon that ends a diphthong, or that starts `υι`. Without
        // `ωυ`, the pair is tested as it reads back: an omega written `o`
        // (`longVowels: "omit"`) is an omicron there, and its `ωυ` is
        // written as `ου` is.
        return isDiphthongAt(document, index - 1) &&
              readsBack(
                document,
                index - 1,
                options,
                diphthongWithU(options.transliteration.upsilon),
              ) &&
              !roughInNumeral(
                rendered,
                index - 1,
                options,
                document,
                context,
              ) ||
            isDiphthongAt(document, index) &&
              readsBack(document, index, options, isDiphthongAt) &&
              !roughInNumeral(rendered, index, options, document, context) &&
              !followsOmegaWrittenY(document, index, options)
          ? "u"
          : "y";
      default:
        return "u";
    }
  }

  let base: string;
  switch (letter) {
    case "eta":
      base = options.transliteration?.eta === "i" ? "i" : "e";
      break;
    case "omega":
      base = "o";
      break;
    case "stigma":
      base = "c";
      break;
    case "sampi":
      base = "s";
      break;
    default:
      return ALPHABET[letter].tr;
  }

  switch (options.transliteration?.longVowels) {
    case "circumflex":
      return `${base}\u0302`;
    case "grave-circumflex":
      return `${base}${letter === "eta" ? "\u0300" : "\u0302"}`;
    case "omit":
      // Stigma and sampi keep the macron that tells them from c and s.
      return letter === "eta" || letter === "omega" ? base : `${base}\u0304`;
    default:
      return `${base}\u0304`;
  }
}

const ACCENTS: readonly Diacritic[] = ["acute", "grave", "circumflex"];

/**
 * The BnF right keraia at `index`: an acute on the letter before it, or the
 * Greek keraia, which the reader also reads as one, where the acute would
 * not read back as the keraia: when acute accents are removed, since it
 * would then go as an accent, after anything but a letter without an accent,
 * where it would be a second accent (`ίʹ`, `í́`) or stand on no letter, and,
 * under monotonic accentuation, after the vowel of letters that read back as
 * a word of one syllable, which loses its accent (`καʹ`, `kaʹ`).
 */
function bnfRightKeraia(
  options: ConversionOptions,
  document: Document,
  index: number,
): string {
  const previous = document[index - 1];
  return preservesDiacritic("acute", options, "transliteration") &&
      previous?.kind === "grapheme" &&
      !ACCENTS.some((accent) => previous.diacritics.has(accent)) &&
      // An acute after the Greek koronis is the vowel's, as the reader reads
      // the marks typed on it: the keraia is written as it is there.
      !(previous.diacritics.has("coronis") &&
        options.transliteration?.coronis === "greek" &&
        preservesDiacritic("coronis", options, "transliteration")) &&
      !(options.greek?.accentuation === "monotonic" &&
        isVowel(previous.letter) && isMonosyllable(document, index))
    ? "\u0301"
    : DEXIA_KERAIA;
}

/** Whether the letters right before `end` count one syllable. */
function isMonosyllable(document: Document, end: number): boolean {
  let start = end;
  while (document[start - 1]?.kind === "grapheme") start--;
  let syllables = 0;
  for (let index = start; index < end; index++) {
    const token = document[index] as Grapheme;
    if (!isVowel(token.letter)) continue;
    if (index > start && isDiphthongAt(document, index - 1)) continue;
    syllables++;
  }
  return syllables === 1;
}

/**
 * How transliteration reads back the letters of numerals, where it reads
 * them otherwise than the document (see `NumeralReadBack`): under `keraia:
 * "acute-comma"`, the acute of a right keraia after a vowel reads back as its accent
 * (bnfRightKeraia()), and the comma of a left keraia as a comma, but before
 * the stigma or sampi (`c̄`, `s̄`), before which a comma reads back as the
 * left keraia; under `longVowels: "omit"`, eta and omega read back as
 * epsilon, or iota, and omicron (readBackLetter()), but before an iota
 * subscript that the output writes; under `upsilon: "y-with-ou-v-f"`, the
 * upsilon written `v` or `f` as beta or phi, where the options write them
 * so, and as the upsilon otherwise, before which eta, written `i`, stays
 * eta; and, as in every style, a nu
 * before a velar as gamma (`νγ`, `ng`). The letters that character
 * options keep out of their scope are literals of the document here.
 */
export function transliterationReadBack(
  document: Document,
  written: Map<number, { value: number; end: number }>,
  options: ConversionOptions,
  format: Format,
): void {
  const transliteration = options.transliteration;
  const bnf = transliteration?.keraia === "acute-comma";
  const upsilonVF = transliteration?.upsilon === "y-with-ou-v-f";
  if (
    !bnf && !upsilonVF && transliteration?.longVowels !== "omit" &&
    transliteration?.nasalGamma === "literal"
  ) return;
  // An iota subscript that the output leaves out leaves eta and omega to
  // read back as other letters (readBackLetter()).
  const subscriptGone =
    !preservesDiacritic("iota-subscript", options, "transliteration") ||
    options.greek?.accentuation === "monotonic";
  // The stigma and sampi, written `c̄` and `s̄`.
  const beforeArchaic = (index: number): boolean => {
    const next = document[index + 1];
    return next?.kind === "grapheme" &&
      (next.letter === "stigma" || next.letter === "sampi");
  };
  // Whether beta or phi claims the `v` or `f` of the upsilon at `index`.
  const claimsUpsilon = (index: number): boolean =>
    precedesVoicedSound(document, index)
      ? transliteration?.beta === "v"
      : transliteration?.phi === "f";
  const readBackToken = (index: number): Token => {
    const token = document[index] as Grapheme;
    // The upsilon of `αυ`, `ευ`, `ηυ`, written `v` or `f`, reads back as
    // beta or phi, where the options write them so, or as that letter.
    if (
      upsilonVF && token.letter === "upsilon" &&
      writesUpsilonAsVF(document, document, index - 1, options)
    ) {
      const voiced = precedesVoicedSound(document, index);
      const letter = voiced
        ? (transliteration?.beta === "v" ? "beta" : undefined)
        : (transliteration?.phi === "f" ? "phi" : undefined);
      // Where beta or phi does not claim `v` or `f`, the reader reads it as
      // the upsilon itself.
      return letter === undefined
        ? token
        : { ...token, letter, diacritics: NO_DIACRITICS };
    }
    // Before such an upsilon, the reader reads an `i` as eta.
    if (
      token.letter === "eta" && upsilonVF &&
      writesUpsilonAsVF(document, document, index, options) &&
      !claimsUpsilon(index + 1)
    ) return token;
    const letter = readBackLetter(
      subscriptGone && token.diacritics.has("iota-subscript")
        ? { ...token, diacritics: NO_DIACRITICS }
        : token,
      options,
    );
    return letter === token.letter ? token : { ...token, letter };
  };
  writeNumeralsReadAlone(document, written, options, format, (from, to) => {
    const view: Token[] = [];
    const starts: number[] = [];
    const ends: number[] = [];
    for (let index = from; index < to;) {
      const numeral = written.get(index);
      if (numeral !== undefined) {
        view.push(literal(String(numeral.value)));
        starts.push(index);
        ends.push(numeral.end);
        index = numeral.end;
        continue;
      }
      const token = document[index];
      const last = view.length - 1;
      const previous = view[last];
      if (
        bnf && token.kind === "literal" && token.value === DEXIA_KERAIA &&
        previous?.kind === "grapheme" && ends[last] === index &&
        isVowel(previous.letter) &&
        bnfRightKeraia(options, document, index) !== DEXIA_KERAIA
      ) {
        view[last] = {
          ...previous,
          diacritics: withDiacritic(previous.diacritics, "acute"),
        };
        ends[last] = index + 1;
        index++;
        continue;
      }
      let read: Token = token;
      if (token.kind === "grapheme") {
        read = readBackToken(index);
      } else if (bnf && token.value === ARISTERI_KERAIA) {
        if (!beforeArchaic(index)) read = literal(",");
      } else if (bnf && token.value === "," && beforeArchaic(index)) {
        // The reader reads a comma before them as the left keraia.
        read = literal(ARISTERI_KERAIA);
      }
      view.push(read);
      starts.push(index);
      ends.push(index + 1);
      index++;
    }
    // The reader reads `n` before a velar as gamma (inferNasalGammas()).
    const nasalGamma = transliteration?.nasalGamma;
    if (nasalGamma !== "literal") {
      for (let index = 0; index < view.length - 1; index++) {
        const token = view[index];
        const next = view[index + 1];
        if (
          token.kind === "grapheme" && token.letter === "nu" &&
          next.kind === "grapheme" &&
          followsNasalGamma(next.letter, nasalGamma === "nasal-except-kappa") &&
          !(nasalGamma === "nasal-medial-kappa" && next.letter === "kappa" &&
            token.diacritics.size === 0 && next.diacritics.size === 0 &&
            (isWordInitial(view, index) || isWordFinal(view, index + 1)))
        ) view[index] = { ...token, letter: "gamma" };
      }
    }
    return { view, starts, ends };
  });
}

/**
 * Whether the BnF numeral of the stigma or sampi at `index` reads back as a
 * numeral, so that the letter can be written small, as BnF prescribes, and
 * stay so when the output is converted again. The comma of the left keraia
 * reads back as one before `c̄` and `s̄`. The right keraia must read back as
 * one: an acute does on a consonant, but reads back as an accent on a vowel.
 */
function bnfNumeralReadsBack(
  document: Document,
  index: number,
  options: ConversionOptions,
  run: BnfRun,
): boolean {
  const previous = document[index - 1];
  if (previous?.kind === "literal" && previous.value === ARISTERI_KERAIA) {
    return true;
  }
  // The letters of a run that was read get its answer: read from each of
  // them, a long run would take a time that grows with its square.
  if (index >= run.start && index < run.end) return run.readsBack;
  let last: Token | undefined;
  let readsBack = false;
  let end = index;
  for (; end < document.length; end++) {
    const token = document[end];
    if (token.kind === "grapheme") {
      last = token;
      continue;
    }
    if (isBoundaryTransparent(token)) continue;
    readsBack = token.value === DEXIA_KERAIA && last?.kind === "grapheme" &&
      (!isVowel(last.letter) ||
        bnfRightKeraia(options, document, end) === DEXIA_KERAIA);
    break;
  }
  run.start = index;
  run.end = end;
  run.readsBack = readsBack;
  return readsBack;
}

/**
 * The run of letters, and the marks and joiners among them, that
 * bnfNumeralReadsBack() read last, from `start` to the token that ends it at
 * `end`, and its answer, which is that of each letter in it.
 */
interface BnfRun {
  start: number;
  end: number;
  readsBack: boolean;
}

/**
 * Whether the upsilon after the vowel at `start` is written `v` or `f`, under
 * `upsilon: "y-with-ou-v-f"`: that of a diphthong in the document (`doc`,
 * before the options remove its marks of hiatus), but in a numeral whose
 * upsilon has a rough breathing (roughInNumeral()). The letter, its accents,
 * and its quantity follow it alike.
 */
function writesUpsilonAsVF(
  rendered: Document,
  doc: Document,
  start: number,
  options: ConversionOptions,
  context?: DocumentContext,
): boolean {
  return isVowelUpsilonAt(doc, start) &&
    !roughInNumeral(rendered, start, options, doc, context);
}

/**
 * The marks of an upsilon written `v` or `f`: its accents and quantity. A
 * literal, which esbuild can prove pure: spread from `ACCENTS`, the bundles
 * that write no transliteration kept both.
 */
const UPSILON_AS_CONSONANT_OMITS: readonly Diacritic[] = [
  "acute",
  "grave",
  "circumflex",
  "macron",
  "breve",
];

/**
 * Under `upsilon: "y-with-ou-v-f"`, the accent of the upsilon of `αυ`, `ευ`,
 * `ηυ`, written `v` or `f`, moves to the preceding vowel (ISO 843, note 10:
 * `Εύβοια` → `Évvoia`). Its quantity, which a consonant cannot carry, is
 * left out. Returns the token whose marks are written at `index` when they
 * differ from its own, or undefined.
 */
function transferredAccents(
  rendered: Document,
  doc: Document,
  index: number,
  options: ConversionOptions,
  context?: DocumentContext,
): Grapheme | undefined {
  if (options.transliteration?.upsilon !== "y-with-ou-v-f") return undefined;
  const token = rendered[index];
  if (token.kind !== "grapheme") return undefined;
  // Only an upsilon, or the vowel before one, can change its marks.
  const next = rendered[index + 1];
  const beforeUpsilon = next?.kind === "grapheme" && next.letter === "upsilon";
  if (token.letter !== "upsilon" && !beforeUpsilon) return undefined;
  if (
    token.letter === "upsilon" &&
    writesUpsilonAsVF(rendered, doc, index - 1, options, context)
  ) {
    let diacritics = token.diacritics;
    for (const mark of UPSILON_AS_CONSONANT_OMITS) {
      diacritics = withoutDiacritic(diacritics, mark);
    }
    return diacritics === token.diacritics
      ? undefined
      : { ...token, diacritics };
  }
  if (
    beforeUpsilon && writesUpsilonAsVF(rendered, doc, index, options, context)
  ) {
    let diacritics = token.diacritics;
    for (const accent of ACCENTS) {
      if (next.diacritics.has(accent)) {
        diacritics = withDiacritic(diacritics, accent);
      }
    }
    return diacritics === token.diacritics
      ? undefined
      : { ...token, diacritics };
  }
  return undefined;
}

function trMark(mark: Diacritic, options: ConversionOptions) {
  switch (mark) {
    case "acute":
      return "\u0301";
    case "grave":
      return "\u0300";
    case "circumflex":
      return options.transliteration?.circumflexAccent === "circumflex"
        ? "\u0302"
        : "\u0303";
    case "smooth":
      return options.transliteration?.smoothBreathing === "greek"
        ? "\u0313"
        : "";
    case "diaeresis":
      return "\u0308";
    case "iota-subscript":
      return "\u0327";
    case "macron":
      return "\u0304";
    case "breve":
      return "\u0306";
    case "overline":
      return "\u0305";
    case "coronis":
      switch (options.transliteration?.coronis) {
        case "apostrophe":
          return "\u2019";
        case "greek":
          return "\u1FBD";
        default:
          return "";
      }
    default:
      return "";
  }
}

/**
 * Whether a vowel is an iota written like eta: under `eta: "i"` with the
 * default `longVowels: "macron"`, eta is `ī`, and so is an iota whose macron
 * is kept (`ῑ`), which reads back as eta.
 */
function writtenAsEta(token: Grapheme, options: ConversionOptions): boolean {
  const longVowels = options.transliteration?.longVowels;
  return token.letter === "iota" && token.diacritics.has("macron") &&
    options.transliteration?.eta === "i" &&
    (longVowels === undefined || longVowels === "macron") &&
    preservesDiacritic("macron", options, "transliteration");
}

/**
 * The letter a vowel reads back as. Under `longVowels: "omit"`, eta and omega
 * are written like epsilon (or iota, under `eta: "i"`) and omicron; with an
 * iota subscript they keep their letter, which only they can bear.
 */
function readBackLetter(token: Grapheme, options: ConversionOptions): Letter {
  if (
    options.transliteration?.longVowels !== "omit" ||
    token.diacritics.has("iota-subscript")
  ) return token.letter;
  if (token.letter === "omega") return "omicron";
  if (token.letter === "eta") {
    return options.transliteration?.eta === "i" ? "iota" : "epsilon";
  }
  return token.letter;
}

/**
 * breathingTarget() for the vowel group that starts a word at `start`, with
 * its two letters as they read back (readBackBeforeBreathings): only these
 * two are read, so that the whole document need not be.
 */
function initialBreathingTarget(
  rendered: Document,
  doc: Document,
  start: number,
  options: ConversionOptions,
  vowelUpsilonVF: boolean,
): number {
  if (options.transliteration?.longVowels !== "omit") {
    return breathingTarget(rendered, start);
  }
  // Under ISO 843 Type 2, `ωυ` is written letter by letter (`oy`) and read
  // back so: it is no diphthong that carries the breathing.
  const head = rendered[start];
  const next = rendered[start + 1];
  if (
    vowelUpsilonVF && head?.kind === "grapheme" && head.letter === "omega" &&
    next?.kind === "grapheme" && next.letter === "upsilon"
  ) return start;
  const first = readBackInitial(rendered, doc, start, options, vowelUpsilonVF);
  const second = readBackInitial(
    rendered,
    doc,
    start + 1,
    options,
    vowelUpsilonVF,
  );
  if (first === rendered[start] && second === rendered[start + 1]) {
    return breathingTarget(rendered, start);
  }
  const pair: Token[] = second === undefined ? [first] : [first, second];
  return start + breathingTarget(pair, 0);
}

/**
 * The token at `index`, among the first two letters of a word, as
 * readBackBeforeBreathings() gives it.
 */
function readBackInitial(
  rendered: Document,
  doc: Document,
  index: number,
  options: ConversionOptions,
  vowelUpsilonVF: boolean,
): Token {
  const token = rendered[index];
  if (
    token?.kind !== "grapheme" ||
    token.letter !== "eta" && token.letter !== "omega"
  ) return token;
  const letter = readBackLetter(token, options);
  if (
    letter === token.letter || vowelUpsilonVF && isVowelUpsilonAt(doc, index)
  ) {
    return token;
  }
  return { ...token, letter };
}

/**
 * `rendered` with the eta and omega on which the place of a breathing depends
 * as they read back (readBackLetter): those among the first two letters of a
 * word, and those before a vowel with a rough breathing. Copied only if one
 * changes.
 */
function readBackBeforeBreathings(
  rendered: Document,
  doc: Document,
  options: ConversionOptions,
  vowelUpsilonVF: boolean,
): Document {
  let copy: Token[] | undefined;
  for (let index = 0; index < rendered.length; index++) {
    const token = rendered[index];
    if (
      token.kind !== "grapheme" ||
      token.letter !== "eta" && token.letter !== "omega"
    ) continue;
    const letter = readBackLetter(token, options);
    if (letter === token.letter) continue;
    const next = rendered[index + 1];
    if (
      !isWordInitial(rendered, index) && !isWordInitial(rendered, index - 1) &&
      !(next?.kind === "grapheme" && next.diacritics.has("rough")) &&
      !token.diacritics.has("rough")
    ) continue;
    if (vowelUpsilonVF && isVowelUpsilonAt(doc, index)) continue;
    copy ??= rendered.slice();
    copy[index] = { ...token, letter };
  }
  return copy ?? rendered;
}

/**
 * Whether the letter at `index` is, or comes right before, an iota or upsilon
 * with a rough breathing: only then can it belong to a rough diphthong inside
 * a word. Called for every letter, so it compares letters before marks.
 */
function meetsRoughIotaOrUpsilon(
  document: Document,
  index: number,
  etaAsIota: boolean,
): boolean {
  const token = document[index] as Grapheme;
  if (isRoughIotaOrUpsilon(token, etaAsIota)) return true;
  const next = document[index + 1];
  return next !== undefined && next.kind === "grapheme" &&
    isRoughIotaOrUpsilon(next, etaAsIota);
}

/**
 * Whether the pair at `start` is two vowels of a numeral, the second with a
 * rough breathing. A numeral has no diphthong, and the reader leaves that
 * breathing on the second vowel: its `h` goes right before it (`αἱʹ` →
 * `ahiʹ`, where `haiʹ` reads back as ἁιʹ). A coronis written as an apostrophe
 * on the pair may read back as punctuation, which ends the numeral, and so
 * may the keraiai of the BnF (bnfKeraiaReadsBack()): the pair is then
 * written as elsewhere. The numeral is found in `numerals`, the document
 * that `document` was rendered from.
 */
function roughInNumeral(
  document: Document,
  start: number,
  options: ConversionOptions,
  numerals: Document = document,
  context?: DocumentContext,
): boolean {
  const first = document[start];
  const second = document[start + 1];
  if (
    first?.kind !== "grapheme" || second?.kind !== "grapheme" ||
    !second.diacritics.has("rough") ||
    !preservesDiacritic("rough", options, "transliteration")
  ) return false;
  if (
    options.transliteration?.coronis === "apostrophe" &&
    (first.diacritics.has("coronis") || second.diacritics.has("coronis"))
  ) return false;
  if (!isGreekNumeralContext(numerals, start, context)) return false;
  return options.transliteration?.keraia !== "acute-comma" ||
    bnfKeraiaReadsBack(document, start, options, context);
}

/**
 * Whether the numeral of the letter at `start`, under the BnF keraiai, ends
 * with a right keraia that reads back as one: written `ʹ` after an accent,
 * or as an acute on a consonant. An acute on a vowel reads back as an
 * accent, and the comma of the left keraia as a comma, but before `c̄` and
 * `s̄`: the reader then finds no numeral to leave a breathing in.
 */
function bnfKeraiaReadsBack(
  document: Document,
  start: number,
  options: ConversionOptions,
  context?: DocumentContext,
): boolean {
  // The letters of the run read last get its answer: read from each pair of
  // a long run, the run would take a time that grows with its square.
  const run = context?.bnfKeraia;
  if (run !== undefined && start >= run.start && start < run.end) {
    return run.readsBack;
  }
  let end = start;
  while (document[end]?.kind === "grapheme") end++;
  const keraia = document[end];
  const readsBack = keraia?.kind === "literal" &&
    keraia.value === DEXIA_KERAIA &&
    (bnfRightKeraia(options, document, end) === DEXIA_KERAIA ||
      !isVowel((document[end - 1] as Grapheme).letter));
  if (context !== undefined) context.bnfKeraia = { start, end, readsBack };
  return readsBack;
}

/**
 * Whether a letter is an iota or upsilon with a rough breathing, or an eta
 * with one, written as iota and read back so, when `etaAsIota`.
 */
function isRoughIotaOrUpsilon(token: Grapheme, etaAsIota: boolean): boolean {
  return (token.letter === "iota" || token.letter === "upsilon" ||
    etaAsIota && token.letter === "eta") &&
    token.diacritics.has("rough");
}

/**
 * `document` with the marks that tell a hiatus from a diphthong as the output
 * reads them back, for the rough diphthongs inside a word:
 * - a smooth breathing is not read back unless written in place
 *   (`smoothBreathing: "greek"`);
 * - nor a rough breathing whose `h` forms a digraph with the consonant before
 *   it (`τἁ` → `tha`, read as θα).
 * Copied only if one changes.
 */
function marksAsReadBack(
  document: Document,
  doc: Document,
  options: ConversionOptions,
  preservesSmooth: boolean,
  digraphs: DigraphPolicy,
): Document {
  const smoothInPlace = preservesSmooth &&
    options.transliteration?.smoothBreathing === "greek";
  let copy: Token[] | undefined;
  for (let index = 0; index < document.length; index++) {
    const token = document[index];
    if (token.kind !== "grapheme" || !isVowel(token.letter)) continue;
    let diacritics = token.diacritics;
    if (diacritics.has("smooth") && !smoothInPlace) {
      diacritics = withoutDiacritic(diacritics, "smooth");
    }
    if (
      diacritics.has("rough") && mergesWithH(doc, index - 1, options, digraphs)
    ) diacritics = withoutDiacritic(diacritics, "rough");
    if (diacritics === token.diacritics) continue;
    copy ??= document.slice();
    copy[index] = { ...token, diacritics };
  }
  return copy ?? document;
}

/**
 * A vowel's Latin letters in its own case, after an `h` that is not its own
 * (see mergedH()): in capitals among capitals, with a capital first letter
 * for a capital, and in small letters otherwise.
 */
function ownCase(base: string, token: Grapheme, capitals: boolean): string {
  return capitals
    ? base.toUpperCase()
    : token.uppercase
    ? base[0].toUpperCase() + base.slice(1)
    : base.toLowerCase();
}

/**
 * Whether the consonant at `index` and the `h` of a rough breathing after it
 * read back as one letter: `th` (θ), `ph` (φ, except under `phi: "f"`), `rh`
 * (ῥ), `kh` under `chi: "kh"` (χ, except after a gamma written `g`), and the
 * lunate `c` under `lunateSigma: "c"` with the default `chi` (`ch`, χ).
 */
function mergesWithH(
  doc: Document,
  index: number,
  options: ConversionOptions,
  digraphs: DigraphPolicy,
): boolean {
  const token = doc[index];
  if (token?.kind !== "grapheme") return false;
  const transliteration = options.transliteration;
  switch (token.letter) {
    case "tau":
    case "pi":
      // A consonant written within one Latin letter (μπ as `b`, ντ as `d`)
      // has no `t` or `p` of its own.
      if (modernDigraphAt(doc, index - 1, digraphs) !== undefined) return false;
      return token.letter === "tau" || transliteration?.phi !== "f";
    case "rho":
      return true;
    case "kappa": {
      if (transliteration?.chi !== "kh") return false;
      const previous = doc[index - 1];
      return !(previous?.kind === "grapheme" && previous.letter === "gamma" &&
        (transliteration.nasalGamma === "nasal-except-kappa" ||
          transliteration.nasalGamma === "nasal-medial-kappa"));
    }
    case "sigma":
      return rendersLunateC(token, options) && transliteration?.chi !== "kh";
    default:
      return false;
  }
}

/**
 * Whether `test` holds for the pair at `start` as it reads back: its first
 * vowel as readBackLetter gives it, and no pair at all when a coronis written
 * as an apostrophe after the first vowel stands between the two
 * (splitByCoronis). The pair is copied only when its letter reads back
 * differently, which happens only when long vowels are omitted.
 */
function readsBack(
  document: Document,
  start: number,
  options: ConversionOptions,
  test: (document: Document, start: number) => boolean,
): boolean {
  const first = document[start];
  const second = document[start + 1];
  if (
    first?.kind !== "grapheme" || second === undefined ||
    splitByCoronis(first, options)
  ) return false;
  const letter = readBackLetter(first, options);
  return letter === first.letter
    ? test(document, start)
    : test([{ ...first, letter }, second], 0);
}

/** The modifier letter apostrophe, which every reader reads as one. */
const MODIFIER_APOSTROPHE = "\u02BC";

/**
 * Writes U+02BC for each apostrophe of the source that would read back as
 * the smooth breathing or the coronis ISO 843 writes as U+2019: at the start
 * of a word, before a vowel (`smoothBreathing: "apostrophe"`), or after a
 * vowel that may bear a coronis (takesCoronisApostrophe()), before a letter
 * other than the `h` of a rough breathing (`coronis: "apostrophe"`). U+02BC
 * reads back as the apostrophe it is.
 *
 * The test is made from the last apostrophe, since one may follow another,
 * and on the text written around it, as the reader sees it: whether a vowel
 * is written as one, an `h` before the next. Whether that text is a letter,
 * and the breathings of the vowel group, are taken from the document, which
 * the text reads back as but for letters kept as they were.
 */
function writeApostrophes(
  pieces: string[],
  document: Document,
  apostrophes: readonly number[],
  options: ConversionOptions,
): void {
  const transliteration = options.transliteration;
  const smoothApostrophe = transliteration?.smoothBreathing === "apostrophe";
  const coronisApostrophe = transliteration?.coronis === "apostrophe";
  const lunateC = transliteration?.lunateSigma === "c";
  for (let rank = apostrophes.length - 1; rank >= 0; rank--) {
    const index = apostrophes[rank];
    if (pieces[index][0] !== APOSTROPHE) continue;
    let before = index - 1;
    while (before >= 0 && pieces[before] === "") before--;
    let after = index + 1;
    while (after < pieces.length && pieces[after] === "") after++;
    const previous = document[before];
    const written = before < 0 ? "" : pieces[before];
    const next = baseLetter(pieces[after]);
    // The smooth breathing starts a word: not after a letter and its marks.
    let letter = before;
    while (isBoundaryTransparent(document[letter])) letter--;
    const marks = previous?.kind !== "grapheme"
      ? smoothApostrophe && !isWordLetter(document[letter]) &&
        LATIN_VOWEL.test(next)
      : written.endsWith(APOSTROPHE)
      // After the apostrophe of a coronis, U+02BC lets it read back as one;
      // where it cannot, it reads as an apostrophe, which this one follows.
      ? coronisApostrophe &&
          takesCoronis(
            document,
            pieces,
            before,
            written.slice(0, -1),
            options,
          ) ||
        smoothApostrophe && LATIN_VOWEL.test(next)
      : coronisApostrophe &&
        takesCoronis(document, pieces, before, written, options) &&
        (next === MODIFIER_APOSTROPHE ||
          document[after]?.kind === "grapheme" &&
            startsLetter(pieces[after], lunateC));
    if (marks) pieces[index] = MODIFIER_APOSTROPHE + pieces[index].slice(1);
  }
}

const LATIN_VOWEL = /^[aeiouy]$/i;

/**
 * Whether `text` starts with a letter that the reader reads as one, but the
 * `h` of a rough breathing: `c` starts one in `ch`, as a stigma with its mark
 * after it, or as a lunate sigma under `lunateSigma: "c"`.
 */
function startsLetter(text: string, lunateC: boolean): boolean {
  const decomposed = text.normalize("NFD");
  return /^[abd-gi-z]/i.test(decomposed) ||
    /^c(?:h|\u0302|\u0304)/i.test(decomposed) ||
    lunateC && /^c/i.test(decomposed);
}

/** The first character of `text` without its marks. */
function baseLetter(text: string | undefined): string {
  return text?.normalize("NFD")[0] ?? "";
}

/** The last letter of `text` without its marks. */
function lastLetter(text: string): string {
  return text.normalize("NFD").replace(/\p{M}+$/u, "").slice(-1);
}

/**
 * Whether an apostrophe after the letter at `index`, written `written`,
 * reads back as its coronis before a letter, as the reader tells it
 * (takesCoronisApostrophe()): after a vowel whose run of vowels follows a
 * consonant and bears no breathing, nor a coronis before it, each letter as
 * the text reads back. An upsilon written `v` or `f` reads back as a vowel
 * where beta and phi are not written so, or after the `ê` that takes its
 * circumflex (ISO 843 Type 2).
 */
function takesCoronis(
  document: Document,
  pieces: readonly string[],
  index: number,
  written: string,
  options: ConversionOptions,
): boolean {
  const transliteration = options.transliteration;
  const vowelUpsilonVF = transliteration?.upsilon === "y-with-ou-v-f";
  const upsilonLetters = !vowelUpsilonVF
    ? ""
    : (transliteration.beta === "v" ? "" : "v") +
      (transliteration.phi === "f" ? "" : "f");
  const movedCircumflex = vowelUpsilonVF &&
    transliteration.longVowels === "omit" && transliteration.eta === "i";
  for (let at = index; at >= 0; at--) {
    const token = document[at];
    if (isBoundaryTransparent(token)) continue;
    if (token.kind !== "grapheme") return false;
    if (at < index && token.diacritics.has("coronis")) return false;
    const letter = lastLetter(at === index ? written : pieces[at])
      .toLowerCase();
    const vowel = isVowel(token.letter) &&
      (LATIN_VOWEL.test(letter) ||
        token.letter === "upsilon" && (letter === "v" || letter === "f") &&
          (upsilonLetters.includes(letter) ||
            movedCircumflex && at > 0 &&
              /e\p{M}*\u0302\p{M}*$/iu.test(pieces[at - 1].normalize("NFD"))));
    if (!vowel) {
      // A consonant written as one the reader reads (`ç̄` is not).
      let piece = at;
      while (piece > 0 && pieces[piece] === "") piece--;
      return at < index &&
        startsLetter(pieces[piece], transliteration?.lunateSigma === "c");
    }
    if (
      token.diacritics.has("smooth") ||
      token.diacritics.has("rough") &&
        roughReadsBack(document, pieces, at, options)
    ) return false;
  }
  return false;
}

/**
 * Whether the reader reads the rough breathing of the vowel at `index`: its
 * `h`, which starts the piece of the vowel or of the group it ends, does not
 * join the consonant before into a letter, as `th`, `ph` (but under
 * `phi: "f"`), `ch` (but where `ch` is a lunate sigma and a rough
 * breathing), `kh` (under `chi: "kh"`), or `rh`, a rough rho.
 */
function roughReadsBack(
  document: Document,
  pieces: readonly string[],
  index: number,
  options: ConversionOptions,
): boolean {
  const transliteration = options.transliteration;
  const khChi = transliteration?.chi === "kh";
  const joining = "tr" + (transliteration?.phi === "f" ? "" : "p") +
    (khChi ? "k" : "") +
    (khChi && transliteration.lunateSigma === "c" ? "" : "c");
  for (let at = index; at >= 0; at--) {
    if (/^h/i.test(pieces[at])) {
      let before = at - 1;
      while (before >= 0 && pieces[before] === "") before--;
      // A mark after the consonant parts it from the `h` (`c̄h`).
      return before < 0 ||
        !joining.includes(
          pieces[before].normalize("NFD").slice(-1).toLowerCase(),
        );
    }
    const token = document[at];
    if (token.kind !== "grapheme" || !isVowel(token.letter)) return false;
  }
  return false;
}

/**
 * Whether the apostrophe of a coronis on this vowel, written after it under
 * `coronis: "apostrophe"`, separates it from the next one: `τὠυτὸ` is
 * written `to’` and then the upsilon, which reads back as a vowel of its own.
 */
function splitByCoronis(token: Grapheme, options: ConversionOptions): boolean {
  return token.diacritics.has("coronis") &&
    options.transliteration?.coronis === "apostrophe" &&
    preservesDiacritic("coronis", options, "transliteration");
}

/**
 * Whether an iota after an upsilon written `y` needs the diaeresis that the
 * reader would otherwise add, under `upsilon: "y-with-diphthong-u"`: `y`
 * before `i` says "not the diphthong υι", which Greek marks on the upsilon
 * (`Θύιλλος`, `ὑι`). The rough breathing does not keep the hiatus, since
 * its `h` stands before the group; an accent or a smooth breathing written
 * in place does.
 */
function separatesIotaAfterY(
  document: Document,
  index: number,
  options: ConversionOptions,
): boolean {
  const first = document[index - 1];
  if (
    first?.kind !== "grapheme" || first.letter !== "upsilon" ||
    splitByCoronis(first, options)
  ) return false;
  // After an omega, the upsilon is written y and starts no `υι`.
  if (followsOmegaWrittenY(document, index - 1, options)) return false;
  // An upsilon that ends a diphthong is written u.
  if (
    isDiphthongAt(document, index - 2) &&
    readsBack(
      document,
      index - 2,
      options,
      diphthongWithU(options.transliteration?.upsilon),
    )
  ) return false;
  const written = (mark: Diacritic) =>
    first.diacritics.has(mark) &&
    preservesDiacritic(mark, options, "transliteration");
  if (written("acute") || written("grave") || written("circumflex")) {
    return false;
  }
  return !(options.transliteration?.smoothBreathing === "greek" &&
    written("smooth"));
}

/**
 * Whether a contextual `y` must carry a diaeresis to keep its separation.
 *
 * Under the contextual upsilon rules, `y` after a vowel already means "not a
 * diphthong". Greek marks that hiatus by a breathing on the first vowel; when
 * this orthography neither writes that breathing in place nor infers it on
 * reading, the separation would be reread as a diaeresis, so the diaeresis
 * is written at once and the output is idempotent.
 */
/**
 * Whether a rule for upsilon writes a separation diaeresis at all: the
 * contextual ones. encodeTransliteration() tests it once for the call
 * before writesSeparationDiaeresis(), which starts with it.
 */
function separatesUnder(
  upsilon: TransliterationOptions["upsilon"] | undefined,
): boolean {
  return upsilon === "y-with-au-eu-ou" || upsilon === "y-with-diphthong-u" ||
    upsilon === "y-with-diphthong-u-except-omega" ||
    upsilon === "y-with-ou-v-f";
}

/**
 * Whether the upsilon at `index` follows an omega under
 * `"y-with-diphthong-u-except-omega"`: it is written `y` there, before an
 * iota too, whatever marks the three vowels carry.
 */
function followsOmegaWrittenY(
  document: Document,
  index: number,
  options: ConversionOptions,
): boolean {
  if (
    options.transliteration?.upsilon !== "y-with-diphthong-u-except-omega"
  ) return false;
  // A keraia written as an acute reads back as the accent of its letter.
  let at = index - 1;
  if (options.transliteration.keraia === "acute-comma") {
    for (
      let token = document[at];
      token?.kind === "literal" && token.value === DEXIA_KERAIA;
      token = document[--at]
    );
  }
  const previous = document[at];
  // An omega written `o` reads back as an omicron, whose `ου` is written u.
  return previous?.kind === "grapheme" && previous.letter === "omega" &&
    options.transliteration.longVowels !== "omit" &&
    !splitByCoronis(previous, options);
}

/** Whether a rule for upsilon writes `u` in the diphthongs, `υι` included. */
function writesDiphthongU(
  upsilon: TransliterationOptions["upsilon"] | undefined,
): boolean {
  return upsilon === "y-with-diphthong-u" ||
    upsilon === "y-with-diphthong-u-except-omega";
}

/**
 * The pairs that end with an upsilon written `u` under such a rule: every
 * diphthong, or every one but `ωυ`.
 */
function diphthongWithU(
  upsilon: TransliterationOptions["upsilon"] | undefined,
): (document: Document, start: number) => boolean {
  return upsilon === "y-with-diphthong-u-except-omega"
    ? isDiphthongExceptOmegaAt
    : isDiphthongAt;
}

/** Whether a letter can take a separation diaeresis: iota or upsilon. */
function takesSeparation(letter: Letter): boolean {
  return letter === "iota" || letter === "upsilon";
}

function writesSeparationDiaeresis(
  document: Document,
  index: number,
  options: ConversionOptions,
): boolean {
  const upsilon = options.transliteration?.upsilon;
  if (!separatesUnder(upsilon)) return false;
  const token = document[index];
  const first = document[index - 1];
  // The letter first: it is cheaper than the marks, and rarely iota or upsilon.
  if (
    token?.kind !== "grapheme" || !takesSeparation(token.letter) ||
    first?.kind !== "grapheme"
  ) return false;
  // An iota written like eta reads back as one, and the pair with it.
  const etaLike = !hasHiatusMark(first) &&
    token.letter === "upsilon" && writtenAsEta(first, options);
  if (!etaLike && !hasHiatusMark(first)) return false;
  if (token.letter === "iota") {
    return writesDiphthongU(upsilon) &&
      separatesIotaAfterY(document, index, options);
  }
  if (token.letter !== "upsilon") return false;

  // Without its hiatus mark the pair would be a diphthong rendered with u
  // (or with v or f).
  const unmarked: Document = [
    {
      ...first,
      letter: etaLike ? "eta" : readBackLetter(first, options),
      diacritics: NO_DIACRITICS,
    },
    token,
  ];
  const wouldBeDiphthong = writesDiphthongU(upsilon)
    ? diphthongWithU(upsilon)(unmarked, 0)
    : isAuEuOuAt(unmarked, 0) ||
      upsilon === "y-with-ou-v-f" && isVowelUpsilonAt(unmarked, 0);
  if (!wouldBeDiphthong) return false;

  // The hiatus survives when one of its marks is reread on the first vowel.
  const written = (mark: Diacritic) =>
    first.diacritics.has(mark) &&
    preservesDiacritic(mark, options, "transliteration");
  if (written("acute") || written("grave") || written("circumflex")) {
    return false;
  }
  if (written("rough") && isWordInitial(document, index - 1)) return false;
  // The reader infers a smooth breathing at the start of a word, but not in
  // a numeral, which takes none. It reads one written in place, and the
  // apostrophe before a word as the breathing of its first vowel (`’ay`),
  // but in a numeral, under monotonic accentuation, which removes it, or for
  // an `o` before `y` where omega is written `o` that does not read back as
  // the omega of `’oy` (ὠυ).
  const smoothBreathing = options.transliteration?.smoothBreathing;
  if (
    first.diacritics.has("smooth") &&
    (infersSmoothBreathing(options) &&
        isWordInitial(document, index - 1) &&
        !isGreekNumeralContext(document, index - 1) ||
      written("smooth") &&
        (smoothBreathing === "greek" ||
          smoothBreathing === "apostrophe" &&
            options.greek?.accentuation !== "monotonic" &&
            isWordInitial(document, index - 1) &&
            !isGreekNumeralContext(document, index - 1) &&
            (upsilon !== "y-with-ou-v-f" ||
              options.transliteration?.longVowels !== "omit" ||
              unmarked[0].kind !== "grapheme" ||
              unmarked[0].letter !== "omicron" ||
              first.letter === "omega" &&
                [...first.diacritics].every((mark) =>
                  mark === "smooth" || mark === "coronis" ||
                  mark === "overline"
                ))))
  ) return false;
  return true;
}

/** The hyphens that may cut a word at the end of a line. */
const HYPHENS: ReadonlySet<string> = new Set([
  "-",
  "\u2010",
  "\u00AD",
  "\u2E17",
  "\u00AC",
]);

/**
 * The index of the letter whose word the text written so far cuts, or -1:
 * the text ends with a letter, a hyphen, and white space, a word cut at the
 * end of a line (OCR, copied pages, a text that keeps the lines of its
 * edition), whose line break `whitespace: "collapse"` or a copy may have
 * made a space; or with a letter and a soft hyphen, which cuts a word with
 * no space. A hyphen between two letters joins the parts of a compound,
 * whose second starts a word (`ΑΓΓΛΟ-ΡΩΜΑΪΚΟΣ`). Read on the output, which
 * reads back so, and not on the document: a mark written as punctuation
 * (`’`, `ʹ`) is no letter there.
 */
function cutWord(pieces: readonly string[], end: number): number {
  let at = end - 1;
  let space = false;
  for (; at >= 0; at--) {
    if (pieces[at] === "") continue;
    if (!/^\s+$/u.test(pieces[at])) break;
    space = true;
  }
  if (at < 1) return -1;
  const hyphen = pieces[at];
  if (!HYPHENS.has(hyphen) || !space && hyphen !== "\u00AD") return -1;
  for (at--; at >= 0 && pieces[at] === ""; at--);
  return at >= 0 && /[\p{L}\p{M}]$/u.test(pieces[at]) &&
      !/[\u02B9\u0374\u0375]$/u.test(pieces[at])
    ? at
    : -1;
}
