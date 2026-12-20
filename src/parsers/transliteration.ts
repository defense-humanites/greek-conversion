import { ALPHABET, GREEK_MARKS } from "../alphabet.ts";
import { infersSmoothBreathing } from "../diacritics.ts";
import {
  ARISTERI_KERAIA,
  breathingTarget,
  DEXIA_KERAIA,
  type DocumentContext,
  followsNasalGamma,
  hasQuantity,
  isAuEuOuAt,
  isBoundaryTransparent,
  isDiphthongAt,
  isDiphthongExceptOmegaAt,
  isGreekNumeralContext,
  isVowel,
  isVowelUpsilonAt,
  isWordFinal,
  isWordInitial,
  isWordLetter,
} from "../context.ts";
import {
  diacriticBit,
  diacriticsFromMask,
  type Document,
  type Grapheme,
  grapheme,
  type Letter,
  literal,
  ownedGrapheme,
  sharedMask,
  type Token,
  withDiacritic,
  withoutDiacritic,
} from "../model.ts";
import type { ConversionOptions } from "../options.ts";
import { parsePunctuation } from "../punctuation.ts";
import { perKey } from "../profile_cache.ts";
import { Trie } from "../trie.ts";
import { codePointAt, codeUnitTable } from "./code_units.ts";
import { knownMarkAfterIn, knownMarksFirst } from "./mark_order.ts";
import type { ReadPositions } from "./positions.ts";
import { mayHaveSpacingSigns, readSpacingMarks } from "./spacing_marks.ts";

/** The overline alone, on the last letter of a digraph. */
const OVERLINE = diacriticsFromMask(diacriticBit("overline"));

/** The index after the overlines (U+0305) from `start`. */
function afterOverlines(chars: readonly string[], start: number): number {
  let end = start;
  while (chars[end] === "\u0305") end++;
  return end;
}

const CANONICAL_ENTRIES = [
  ...Object.entries(ALPHABET)
    .filter(([letter]) =>
      letter !== "eta" &&
      letter !== "omega" &&
      letter !== "stigma" &&
      letter !== "sampi" &&
      letter !== "archaic-koppa"
    )
    .map(([letter, forms]) =>
      [
        forms.tr.normalize("NFD").replaceAll(/\p{M}/gu, ""),
        letter as Letter,
      ] as const
    ),
  ["y", "upsilon"] as const,
] as const;

const TRIE = new Trie<Letter>(CANONICAL_ENTRIES);

/**
 * Each one-unit character below U+0400 (`CHAR`) and its `toLowerCase()`
 * (`LOWER`), for splitCharacters(): transliteration lives in that range
 * (Latin, combining marks). Other characters are split and lowercased
 * directly. Both tables are filled at load, rather than memoized as the
 * characters come, which spares a check for a hole at every character.
 */
const LOWER_END = 0x400;
const CHAR: readonly string[] = /* @__PURE__ */ Array.from(
  { length: LOWER_END },
  (_, unit) => String.fromCharCode(unit),
);
const LOWER: readonly string[] = /* @__PURE__ */ CHAR.map((char) =>
  char.toLowerCase()
);

/**
 * Bit of each combining mark the reader accepts, by code unit. They all lie
 * in U+0300–U+036F: the Greek marks, the tilde among them, plus the cedilla
 * as an iota subscript.
 */
const MARKS_START = 0x0300;
const MARK_BIT = codeUnitTable(MARKS_START, 0x70, [
  ...[...GREEK_MARKS].map(([mark, diacritic]) =>
    [mark, diacriticBit(diacritic)] as const
  ),
  ["\u0327", diacriticBit("iota-subscript")],
]);

function markBit(char: string): number {
  if (char.length !== 1) return 0;
  const unit = char.charCodeAt(0);
  return unit >= MARKS_START && unit < MARKS_START + 0x70
    ? MARK_BIT[unit - MARKS_START]
    : 0;
}

const ROUGH = diacriticBit("rough");
const SMOOTH = diacriticBit("smooth");
const BREATHINGS = ROUGH | diacriticBit("smooth");
const CIRCUMFLEX = diacriticBit("circumflex");
const ACUTE = diacriticBit("acute");
const IOTA_SUBSCRIPT = diacriticBit("iota-subscript");
const MACRON = diacriticBit("macron");
const DIAERESIS = diacriticBit("diaeresis");

/**
 * Reads transliteration. With `positions`, records where each token starts
 * in the text read (see `positions.ts`).
 */
export function parseTransliteration(
  input: string,
  options: ConversionOptions = {},
  positions?: ReadPositions,
): Document {
  const text = input.normalize("NFD");
  return readTransliteration(text, options, positions, false) ??
    readTransliteration(
      knownMarksFirst(text, isTransliterationMark),
      options,
      positions,
      true,
    )!;
}

/** Whether the reader reads a mark (`mark_order.ts`). */
const isTransliterationMark = (mark: string): boolean => markBit(mark) !== 0;

/**
 * Whether the mark at `chars[i]`, which the reader reads, follows marks of a
 * letter that it does not, and only canonical order put it after them.
 */
function misplacedMark(chars: readonly string[], i: number): boolean {
  const unknown = (char: string) =>
    !isTransliterationMark(char) && /^\p{M}$/u.test(char);
  let start = i;
  while (start > 0 && i - start < 32 && unknown(chars[start - 1])) start--;
  if (start === i || start === 0) return false;
  const before = chars[start - 1];
  return (isTransliterationMark(before) || /^\p{L}$/u.test(before)) &&
    knownMarkAfterIn(chars, start, isTransliterationMark);
}

/**
 * Reads decomposed transliteration; `undefined` when a letter has marks the
 * reader knows after one it does not, unless `ordered`: the text is then
 * read again with its marks in the reader's order (`mark_order.ts`).
 */
function readTransliteration(
  text: string,
  options: ConversionOptions,
  positions: ReadPositions | undefined,
  ordered: boolean,
): Document | undefined {
  const { chars, lowered } = splitCharacters(text);
  prioritizeEtaMark(chars, lowered, options);
  // Starts are recorded as indices in `chars` and converted to code units at
  // the end. prioritizeEtaMark() only reorders the marks of a letter, which
  // are one unit each, so the offset of a character in `text` is its offset
  // in `chars` joined.
  const starts = positions?.starts;
  if (starts !== undefined) starts.length = 0;
  // Whether a letter has marks the reader knows after one it does not.
  let misordered = false;
  const out: Token[] = [];
  const trie = transliterationTrie(options);
  const contextualY = new Set<number>();
  // Upsilons read from a contextual `y` whose separation from the preceding
  // vowel is carried by a breathing on that vowel rather than by a diaeresis:
  // the tokens, which readSpacingMarks() may move.
  const separatedByBreathing = new Set<Token>();
  // The omegas read from an `o` before `y` (ISO 843 Type 2): see below.
  const omegaBeforeY: number[] = [];
  // The iotas that take a diaeresis after an upsilon with an `h` of its own
  // (`ahyi`): see below.
  const separatedIotas: number[] = [];
  const transliteration = options.transliteration;
  // `b` is μπ only where it cannot be beta; `d̲` is never delta.
  const digraphB = transliteration?.muPi !== undefined &&
    transliteration.muPi !== "mp" && transliteration.beta === "v";
  const digraphD = transliteration?.nuTau === "d-underline-initial";
  const lunateC = transliteration?.lunateSigma === "c";
  // ISO 843 writes the smooth breathing as an apostrophe before the vowel
  // group of a word, as it writes the rough one as `h`, and the coronis as
  // an apostrophe after its vowel, inside the word (`ka’gṓ`). Elsewhere, an
  // apostrophe is one: after a consonant (elision, `ap’`), before one
  // (prodelision, `’gathé`), or at the end of a word.
  const smoothApostrophe = transliteration?.smoothBreathing === "apostrophe";
  const coronisApostrophe = transliteration?.coronis === "apostrophe";
  // The vowels whose coronis was read from an apostrophe after them: as the
  // writer does, the apostrophe parts them from the next vowel (`ta’ys` is
  // τἀυς), which a `y` after them then does not part again.
  const splitByCoronis = new Set<number>();
  // The vowels that the apostrophe before them gave a smooth breathing: the
  // tokens, which readSpacingMarks() may move.
  const smoothedByApostrophe = new Set<Token>();
  const systematicRho = transliteration?.rho === "systematic";
  // Under `rho: "marked"`, `h` is written only for a rough breathing, which
  // the second rho of a pair then has too.
  const markedRho = transliteration?.rho === "marked";
  const circumflexAccent = transliteration?.circumflexAccent === "circumflex";
  // Without a length mark, e and o are epsilon and omicron, and a circumflex
  // on them is an accent: one that only the long vowel can bear.
  const omitLength = transliteration?.longVowels === "omit";
  // In a style found in some French-language scholarship, a grave on e is
  // the length of eta (`hylè`), without Greek accents.
  const graveEta = transliteration?.longVowels === "grave-circumflex" &&
    transliteration.eta !== "i";
  // An eta written like an iota, with no length mark (ISO 843 Type 2).
  const etaAsIota = omitLength && transliteration?.eta === "i";
  const upsilon = transliteration?.upsilon;
  // An omega written like an omicron, before the upsilon ISO 843 Type 2
  // writes `y` after it.
  const omegaAsO = omitLength && upsilon === "y-with-ou-v-f";
  // The rules that write `u` in the diphthongs, `υι` included.
  const diphthongU = upsilon === "y-with-diphthong-u" ||
    upsilon === "y-with-diphthong-u-except-omega";
  const nasalGamma = transliteration?.nasalGamma;
  // Where gamma stays `g` before kappa but is `n` before chi, `kh` after `g`
  // is kappa followed by a rough breathing (`γκἡ` → `gkhē`), not chi.
  // BnF writes the right keraia as an acute, which a consonant cannot bear as
  // an accent: there, it is the keraia. The left keraia: see below.
  const bnfKeraia = transliteration?.keraia === "acute-comma";
  const kappaAfterG = transliteration?.chi === "kh" &&
    (nasalGamma === "nasal-except-kappa" ||
      nasalGamma === "nasal-medial-kappa");

  for (let i = 0; i < chars.length;) {
    let rough = false;
    let roughUppercase = false;
    let smooth = false;
    if (starts !== undefined) starts.push(i);

    if (
      smoothApostrophe && chars[i] === "\u2019" && !followsLetter(out) &&
      startsVowel(lowered, i + 1, trie)
    ) {
      smooth = true;
      i++;
    } else if (
      // A vowel with both breathings, which the writer writes `h’` before
      // it, reads back with both.
      smoothApostrophe && lowered[i] === "h" && chars[i + 1] === "\u2019" &&
      !followsLetter(out) && startsVowel(lowered, i + 2, trie)
    ) {
      rough = true;
      roughUppercase = chars[i] !== lowered[i];
      smooth = true;
      i += 2;
    }

    if (digraphB && lowered[i] === "b") {
      const uppercase = chars[i] !== lowered[i];
      // An overline after the digraph is its last letter's, as a mark after
      // a sign for several letters is (`b̅` is `μπ̅`).
      const end = afterOverlines(chars, i + 1);
      out.push(
        grapheme("mu", uppercase),
        grapheme(
          "pi",
          uppercase && capitalFollows(chars, lowered, end),
          end > i + 1 ? OVERLINE : undefined,
        ),
      );
      // Two letters from one character: the same start, so that they share
      // its span.
      if (starts !== undefined) starts.push(i);
      i = end;
      continue;
    }

    if (digraphD && lowered[i] === "d" && chars[i + 1] === "\u0332") {
      const uppercase = chars[i] !== lowered[i];
      const end = afterOverlines(chars, i + 2);
      out.push(
        grapheme("nu", uppercase),
        grapheme(
          "tau",
          uppercase && capitalFollows(chars, lowered, end),
          end > i + 2 ? OVERLINE : undefined,
        ),
      );
      if (starts !== undefined) starts.push(i);
      i = end;
      continue;
    }

    if (
      lowered[i] === "h" && startsVowel(lowered, i + 1, trie)
    ) {
      rough = true;
      roughUppercase = chars[i] !== lowered[i];
      i++;
    }

    const archaic = markedArchaicLetter(chars, lowered, i);
    const ordinary = kappaAfterG && lowered[i] === "k" &&
        lowered[i + 1] === "h" && followsGamma(out) &&
        startsVowel(lowered, i + 2, trie)
      ? KAPPA
      : trie.longest(lowered, i);
    const lunateSigma = !archaic && !ordinary && lunateC && lowered[i] === "c";
    const match = archaic ?? ordinary ??
      (lunateSigma ? { value: "sigma" as const, length: 1 } : undefined);

    if (!match) {
      if (
        upsilon === "y-with-ou-v-f" &&
        (lowered[i] === "v" || lowered[i] === "f") &&
        followsUpsilonVowel(out, etaAsIota)
      ) {
        // ISO 843 Type 2 writes the upsilon of `αυ`, `ευ`, `ηυ` as `v` or
        // `f`, and its accent on the vowel before it (`aftós`, `Évvoia`):
        // where beta and phi do not claim the letter, it is that upsilon,
        // and the accent goes back to it, which makes the pair a diphthong.
        const previous = out[out.length - 1] as Grapheme;
        // Without a length mark, eta is written `i` under `eta: "i"`; `ιυ` is
        // never written with `v` or `f`, so the `i` was that eta.
        if (previous.letter === "iota") previous.letter = "eta";
        let diacritics = diacriticsFromMask(upsilonMarksAfter(chars, i + 1));
        for (const accent of ["acute", "grave", "circumflex"] as const) {
          if (!previous.diacritics.has(accent)) continue;
          previous.diacritics = withoutDiacritic(previous.diacritics, accent);
          diacritics = withDiacritic(diacritics, accent);
        }
        out.push(ownedGrapheme("upsilon", chars[i] !== lowered[i], diacritics));
        i = afterUpsilonMarks(chars, i + 1);
        continue;
      }

      if (
        coronisApostrophe && chars[i] === "\u2019" &&
        startsLetter(chars, lowered, i + 1, trie, lunateC)
      ) {
        const previous = out.at(-1);
        if (
          previous?.kind === "grapheme" &&
          !previous.diacritics.has("coronis") &&
          takesCoronisApostrophe(out, out.length - 1)
        ) {
          previous.diacritics = withDiacritic(previous.diacritics, "coronis");
          splitByCoronis.add(out.length - 1);
          // No token: the apostrophe joins the vowel's span.
          if (starts !== undefined) starts.pop();
          i++;
          continue;
        }
      }

      if (chars[i] === "\u1FBD") {
        const previous = out.at(-1);
        // Not on the vowel of a smooth breathing, which Greek writes alike.
        if (
          previous?.kind === "grapheme" && isVowel(previous.letter) &&
          !previous.diacritics.has("smooth")
        ) {
          previous.diacritics = withDiacritic(previous.diacritics, "coronis");
          // No token: the coronis joins the previous one's span.
          if (starts !== undefined) starts.pop();
          i++;
          // The marks typed on the koronis go with it, onto the vowel, where
          // Greek output writes them: kept as text, they would join the
          // vowel when read again, in another order (#183).
          // A smooth breathing is the koronis again, which Greek writes
          // alike, and a macron on eta or omega is the letter's own length.
          while (i < chars.length && markBit(chars[i]) !== 0) {
            const mark = GREEK_MARKS.get(chars[i]) ?? "iota-subscript";
            if (
              mark !== "smooth" &&
              !(mark === "macron" &&
                (previous.letter === "eta" || previous.letter === "omega"))
            ) {
              previous.diacritics = withDiacritic(previous.diacritics, mark);
            }
            i++;
          }
          continue;
        }
      }

      // A mark the reader knows, read here only after one it does not.
      if (
        !ordered && markBit(chars[i]) !== 0 && misplacedMark(chars, i)
      ) misordered = true;
      if (rough) {
        out.push(literal(roughUppercase ? "H" : "h"));
        if (starts !== undefined) starts.push(i);
      }
      // BnF writes the left keraia as a comma, which reads back as one
      // before `c̄` and `s̄`, the stigma and sampi that only numerals use.
      const leftKeraia = bnfKeraia && chars[i] === "," &&
        markedArchaicLetter(chars, lowered, i + 1) !== undefined &&
        lowered[i + 1] !== "k";
      out.push(
        literal(
          leftKeraia
            ? ARISTERI_KERAIA
            : parsePunctuation(chars[i], "transliteration", options) ??
              chars[i],
        ),
      );
      i++;
      continue;
    }

    const source = chars[i];
    const sourceLower = lowered[i];

    i += match.length;

    if (match.value === "rho" && lowered[i] === "h") {
      const previous = out.at(-1);

      if (
        !systematicRho &&
        (markedRho || previous?.kind !== "grapheme" ||
          previous.letter !== "rho")
      ) {
        rough = true;
      }

      i++;
    }

    let marks = (rough ? ROUGH : 0) | (smooth ? SMOOTH : 0);
    // Whether the breathing of the vowel before parts this one from it.
    let separated = false;
    let lengthMark = false;
    // A second macron after the one that makes `ē` or `ō`, which is the
    // letter's own (`ē̄` is η̄, as `ē̆` is η̆).
    let markedMacron = false;
    // Where an acute was read, for a BnF keraia.
    let acuteAt = -1;

    while (i < chars.length) {
      if (
        !omitLength &&
        chars[i] === "\u0302" &&
        (match.value === "epsilon" || match.value === "omicron") &&
        !((marks & MACRON) !== 0 && circumflexAccent)
      ) {
        lengthMark = true;
        i++;
        continue;
      }
      if (
        graveEta && chars[i] === "\u0300" && match.value === "epsilon" &&
        !lengthMark
      ) {
        lengthMark = true;
        i++;
        continue;
      }
      const bit = markBit(chars[i]);
      if (bit === 0) break;
      if (bit === ACUTE) acuteAt = i;
      if (bit === MACRON && (marks & MACRON) !== 0) markedMacron = true;
      marks |= bit;
      i++;
    }

    let letter = resolveLongVowel(
      match.value,
      (marks & MACRON) !== 0,
      lengthMark,
    );
    // The macron of `ē` and `ō` makes the letter, not a mark.
    if (letter !== match.value && !lengthMark && !markedMacron) {
      marks &= ~MACRON;
    }

    if (omitLength && (marks & IOTA_SUBSCRIPT) !== 0) {
      // Only alpha, eta, and omega bear an iota subscript.
      if (letter === "omicron") letter = "omega";
      else if (
        letter === (transliteration?.eta === "i" ? "iota" : "epsilon")
      ) letter = "eta";
    }
    if (omitLength && (marks & CIRCUMFLEX) !== 0) {
      if (letter === "omicron") letter = "omega";
      else if (letter === "epsilon" && transliteration?.eta !== "i") {
        letter = "eta";
      } else if (
        letter === "epsilon" && upsilon === "y-with-ou-v-f" &&
        (lowered[i] === "v" || lowered[i] === "f")
      ) {
        // `εῦ`, whose accent ISO 843 Type 2 moves onto the e (note 10).
        const epsilon = ownedGrapheme(
          letter,
          roughUppercase || source !== sourceLower,
          diacriticsFromMask(marks & ~CIRCUMFLEX),
        );
        out.push(
          epsilon,
          ownedGrapheme(
            "upsilon",
            chars[i] !== lowered[i],
            diacriticsFromMask(CIRCUMFLEX | upsilonMarksAfter(chars, i + 1)),
          ),
        );
        if (smooth) smoothedByApostrophe.add(epsilon);
        if (starts !== undefined) starts.push(i);
        i = afterUpsilonMarks(chars, i + 1);
        continue;
      }
    }

    // Under ISO 843 Type 2, omega is written `o`, and `ωυ`, which Table 2
    // does not list, letter by letter, as note 8 has the combinations that
    // the table gives in parentheses converted: `oy`. `ου` is written `ou`,
    // or `oy` with an accent on the `o` or a diaeresis on the `y` (note 9),
    // so an `o` without marks, or with a coronis or an overline only
    // (crasis, `τὠυ`; an abbreviation), before a `y` without diaeresis is
    // that omega. The apostrophe of a smooth breathing precedes the group.
    if (
      letter === "upsilon" && omegaAsO && sourceLower === "y" &&
      (marks & DIAERESIS) === 0
    ) {
      const previous = out.at(-1);
      if (
        previous?.kind === "grapheme" && previous.letter === "omicron" &&
        [...previous.diacritics].every((mark) =>
          mark === "coronis" || mark === "overline" ||
          mark === "smooth" && smoothedByApostrophe.has(previous)
        )
      ) {
        previous.letter = "omega";
        omegaBeforeY.push(out.length - 1);
        // The pair is no vowel group: the breathing stays on the omega.
        if (smoothedByApostrophe.has(previous)) separated = true;
      }
    }

    if (
      letter === "upsilon" &&
      (diphthongU || upsilon === "y-with-au-eu-ou" ||
        upsilon === "y-with-ou-v-f") &&
      sourceLower === "y"
    ) {
      const pair = latinPair(
        out.at(-1),
        grapheme(letter, false, diacriticsFromMask(marks)),
        smoothedByApostrophe.has(out[out.length - 1]),
      );
      // Whether the pair, as a diphthong, would be written otherwise than
      // with y (u, or v and f under ISO 843 Type 2).
      const wouldRenderU = upsilon === "y-with-diphthong-u"
        ? isDiphthongAt(pair, 0)
        : upsilon === "y-with-diphthong-u-except-omega"
        ? isDiphthongExceptOmegaAt(pair, 0)
        : isAuEuOuAt(pair, 0) ||
          upsilon === "y-with-ou-v-f" && isVowelUpsilonAt(pair, 0);
      // A diaeresis and a breathing never share a vowel (`hy` is ὑ).
      if (
        wouldRenderU && (marks & BREATHINGS) === 0 &&
        !splitByCoronis.has(out.length - 1)
      ) {
        // `y` says the pair is not a diphthong. Greek marks such a hiatus by
        // a breathing on the first vowel when the word starts there (ἀυτμή,
        // ἁυ); the diaeresis is the fallback where no breathing will sit.
        const first = out[out.length - 1];
        const breathingWillSit = first.kind === "grapheme" &&
          isWordInitial(out, out.length - 1) &&
          (first.diacritics.has("rough") ||
            smoothedByApostrophe.has(first) ||
            infersSmoothBreathing(options));
        if (breathingWillSit) separated = true;
        else marks |= DIAERESIS;
      }
    }

    if (
      letter === "iota" &&
      diphthongU &&
      contextualY.has(out.length - 1) &&
      !splitByCoronis.has(out.length - 1) &&
      // A diaeresis and a breathing never share a vowel (`yhi` is υἱ).
      (marks & BREATHINGS) === 0
    ) {
      const pair = latinPair(
        out.at(-1),
        grapheme(letter, false, diacriticsFromMask(marks)),
        smoothedByApostrophe.has(out[out.length - 1]),
      );
      if (isDiphthongAt(pair, 0)) {
        marks |= DIAERESIS;
        if (hasRough(out[out.length - 1] as Grapheme)) {
          separatedIotas.push(out.length);
        }
      }
    }

    if (
      letter === "upsilon" &&
      diphthongU &&
      sourceLower === "y"
    ) {
      // After an omega, `y` is the upsilon of `ωυ`, which says nothing of
      // the iota after it.
      let at = out.length - 1;
      if (bnfKeraia) {
        for (
          let token = out[at];
          token?.kind === "literal" && token.value === DEXIA_KERAIA;
          token = out[--at]
        );
      }
      const previous = out[at];
      if (
        !(upsilon === "y-with-diphthong-u-except-omega" && !omitLength &&
          previous?.kind === "grapheme" && previous.letter === "omega" &&
          !splitByCoronis.has(out.length - 1))
      ) contextualY.add(out.length);
    }

    const keraia = bnfKeraia && (marks & ACUTE) !== 0 && !isVowel(letter);
    if (keraia) marks &= ~ACUTE;
    const token = ownedGrapheme(
      letter,
      roughUppercase || source !== sourceLower,
      diacriticsFromMask(marks),
      lunateSigma ? "lunate-sigma" : undefined,
    );
    out.push(token);
    if (smooth) smoothedByApostrophe.add(token);
    if (separated) separatedByBreathing.add(token);
    if (keraia) {
      out.push(literal(DEXIA_KERAIA));
      if (starts !== undefined) starts.push(acuteAt);
    }
  }

  if (misordered) return undefined;
  if (positions !== undefined && starts !== undefined) {
    positions.text = text;
    starts.push(chars.length);
    // Character indices to code-unit offsets.
    const offsets = new Array<number>(chars.length + 1).fill(0);
    let offset = 0;
    for (let k = 0; k < chars.length; k++) {
      offsets[k] = offset;
      offset += chars[k].length;
    }
    offsets[chars.length] = offset;
    for (let k = 0; k < starts.length; k++) starts[k] = offsets[starts[k]];
  }

  // A numeral, whose letters Type 2 writes as it reads them back (`ωυʹ` is
  // `ouʹ`), keeps the `o` and the separation the `y` gives, by a diaeresis.
  // Before readSpacingMarks(), which joins tokens, so that the indices are
  // those of the tokens read. The numerals of the tokens are found once: the
  // loop changes letters and marks only, and a long word of such omegas
  // would otherwise be read to its end from each of them.
  const numerals: DocumentContext = {};
  for (const index of omegaBeforeY) {
    const omega = out[index];
    const next = out[index + 1];
    if (
      omega.kind === "grapheme" && next?.kind === "grapheme" &&
      !omega.diacritics.has("coronis") &&
      isGreekNumeralContext(out, index, numerals)
    ) {
      omega.letter = "omicron";
      next.diacritics = withDiacritic(next.diacritics, "diaeresis");
    }
  }
  // In a numeral, the `h` before the upsilon of a pair says that the pair
  // holds the breathing (`͵ahyi` is ͵αὑι), and the `y` nothing of the iota.
  for (const index of separatedIotas) {
    const iota = out[index];
    if (
      iota.kind === "grapheme" &&
      endsNumeralPair(out, index - 1, numerals)
    ) iota.diacritics = withoutDiacritic(iota.diacritics, "diaeresis");
  }
  if (mayHaveSpacingSigns(text)) readSpacingMarks(out, starts);
  if (nasalGamma !== "literal") {
    inferNasalGammas(
      out,
      nasalGamma === "nasal-except-kappa",
      nasalGamma === "nasal-medial-kappa",
    );
  }
  inferInitialBreathings(
    out,
    options,
    separatedByBreathing,
    smoothedByApostrophe,
  );

  return out;
}

/**
 * The marks that follow the `v` or `f` of an upsilon at `start` under
 * `upsilon: "y-with-ou-v-f"`, as a mask: they are that upsilon's, not
 * literals after it. The writer writes its overline there (`ef̅`, an
 * abbreviation) and its smooth breathing under `smoothBreathing: "greek"`
 * (`af̓tós`), the writer of rc.17 its quantity (`ef̄`), and a rough
 * breathing may be typed there, before or after the quantity. Not an
 * accent, which the writer moves onto the vowel before (`áf`), and which,
 * read there, would be a second one on the upsilon, or, under the BnF
 * keraia, the keraia written as an acute (`af́`).
 * {@link afterUpsilonMarks} is where they end.
 */
const UPSILON_MARKS_AFTER = MACRON | diacriticBit("breve") |
  diacriticBit("overline") | BREATHINGS;

function upsilonMarkAfter(char: string | undefined): number {
  if (char === undefined) return 0;
  const bit = markBit(char);
  return (bit & UPSILON_MARKS_AFTER) === bit ? bit : 0;
}

function upsilonMarksAfter(chars: readonly string[], start: number): number {
  let mask = 0;
  const end = afterUpsilonMarks(chars, start);
  for (let i = start; i < end; i++) mask |= upsilonMarkAfter(chars[i]);
  return mask;
}

/**
 * Where the marks of {@link upsilonMarksAfter} end. Before a mark that
 * stays a literal, a breathing stays one too; the quantity and the overline
 * are still read. Read, the breathing would have the writer write that
 * upsilon `y`, in a numeral or after an `h` or `’` before the pair, and the
 * literal after it would then read back as the upsilon's (`av̔͂ʹ`, `ahy͂ʹ`).
 */
function afterUpsilonMarks(chars: readonly string[], start: number): number {
  let i = start;
  while (upsilonMarkAfter(chars[i]) !== 0) i++;
  if (i < chars.length && markBit(chars[i]) !== 0) {
    i = start;
    while ((upsilonMarkAfter(chars[i]) & ~BREATHINGS) !== 0) i++;
  }
  return i;
}

/**
 * The characters of `text`, as `Array.from()` splits it, and their
 * lowercase forms, read in one pass, a character below U+0400 shared by all
 * its occurrences. `Array.from()`, which makes a string of each character,
 * and a second loop to lowercase cost the reader a tenth of its time under
 * JavaScriptCore (Bun, Safari), and a little under V8.
 *
 * Both are built with `push()` rather than `map()`: once readTransliteration()
 * is optimized, V8's inlined `map` returns arrays of a different elements
 * kind from the builtin's, and the reads of `lowered` then deoptimize the
 * whole function every few hundred calls.
 */
function splitCharacters(
  text: string,
): { chars: string[]; lowered: string[] } {
  const chars: string[] = [];
  const lowered: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit < LOWER_END) {
      chars.push(CHAR[unit]);
      lowered.push(LOWER[unit]);
    } else {
      const char = codePointAt(text, i);
      i += char.length - 1;
      chars.push(char);
      lowered.push(char.toLowerCase());
    }
  }
  return { chars, lowered };
}

/**
 * Under `eta: "i"`, the length mark makes the letter: `ī` (or `î` under
 * `longVowels: "circumflex"`, `ì` under `"grave-circumflex"`) is eta, not
 * iota with a mark. The mark is moved
 * to the front of the letter's marks so that the reader matches it with the
 * `i` as one letter, whatever the order of marks in the input. The marks
 * move in `chars` and in `lowered` alike: a mark is its own lowercase.
 */
function prioritizeEtaMark(
  chars: string[],
  lowered: string[],
  options: ConversionOptions,
): void {
  const mark = etaMark(options);
  if (options.transliteration?.eta !== "i" || mark === undefined) return;

  for (let start = 0; start < chars.length; start++) {
    if (lowered[start] !== "i") continue;

    // The marks that the reader reads with this letter: those before a mark
    // that it does not know, after which marks are text (`i⃝̄` is not eta).
    let end = start + 1;
    while (end < chars.length && markBit(chars[end]) !== 0) end++;

    // Look for the mark inside this letter's marks only: scanning the rest
    // of the text at every `i` made parsing quadratic.
    let found = start + 1;
    while (found < end && chars[found] !== mark) found++;
    if (found < end && found > start + 1) {
      // Move the mark to the front of the marks, shifting the others right.
      for (let j = found; j > start + 1; j--) {
        chars[j] = chars[j - 1];
        lowered[j] = lowered[j - 1];
      }
      chars[start + 1] = mark;
      lowered[start + 1] = mark;
    }
    start = end - 1;
  }
}

/**
 * The spellings the reader reads under the options. A trie of its own is
 * built where an option adds or replaces spellings (ISO 843, ALA-LC for
 * modern Greek), which a word read under such options would otherwise spend
 * most of its time building: kept for each sealed profile, and by the
 * spellings, which are all it depends on, for other options (`perKey()` in
 * `profile_cache.ts`). There are 96 keys at most, one for each combination
 * of `beta`, `eta` with its length mark, `xi`, `phi`, and `chi` with
 * `lunateSigma`.
 */
const transliterationTrie = perKey(
  (options) => {
    const { variants, replaced } = spellingsOf(options);
    return variants.map(([spelling, letter]) => `${spelling}=${letter}`)
      .join(" ") + ` / ${[...replaced].join(" ")}`;
  },
  (options): Trie<Letter> => {
    const { variants, replaced } = spellingsOf(options);
    return variants.length === 0 ? TRIE : new Trie<Letter>([
      ...CANONICAL_ENTRIES.filter(([spelling]) => !replaced.has(spelling)),
      ...variants,
    ]);
  },
);

/**
 * The spellings that the options add to those the reader reads, and those
 * of its spellings that they replace.
 */
function spellingsOf(options: ConversionOptions): {
  variants: (readonly [string, Letter])[];
  replaced: Set<string>;
} {
  const variants: Array<readonly [string, Letter]> = [];
  const transliteration = options.transliteration;

  if (transliteration?.beta === "v") variants.push(["v", "beta"]);
  const mark = etaMark(options);
  if (transliteration?.eta === "i" && mark !== undefined) {
    variants.push([`i${mark}`, "eta"]);
  }
  if (transliteration?.xi === "ks") variants.push(["ks", "xi"]);
  // A spelling that an option replaces is still read, unless the encoder
  // writes the same letters with another meaning under these options: then
  // reading it back would change the output (docs/stability.md, "Reading").
  const replaced = new Set<string>();
  if (transliteration?.phi === "f") {
    variants.push(["f", "phi"]);
    // π followed by a rough breathing: `πἡ` → `phē`.
    replaced.add("ph");
  }
  if (transliteration?.chi === "kh") {
    variants.push(["kh", "chi"]);
    // The lunate sigma `c` followed by a rough breathing: `ϲἡ` → `chē`.
    if (transliteration.lunateSigma === "c") replaced.add("ch");
  }
  return { variants, replaced };
}

/** The combining mark that shows the length of eta, if any. */
function etaMark(
  options: ConversionOptions,
): "\u0300" | "\u0302" | "\u0304" | undefined {
  switch (options.transliteration?.longVowels) {
    case "circumflex":
      return "\u0302";
    case "grave-circumflex":
      return "\u0300";
    case "omit":
      return undefined;
    default:
      return "\u0304";
  }
}

function markedArchaicLetter(
  chars: readonly string[],
  lowered: readonly string[],
  start: number,
):
  | { value: "archaic-koppa"; length: 2 }
  | { value: "stigma" | "sampi"; length: number }
  | undefined {
  if (
    lowered[start] === "k" &&
    chars[start + 1] === "\u0323"
  ) {
    return { value: "archaic-koppa", length: 2 };
  }

  const firstMark = chars[start + 1];
  if (firstMark !== "\u0304" && firstMark !== "\u0302") return undefined;

  const secondMark = chars[start + 2];
  const length = secondMark !== firstMark &&
      (secondMark === "\u0304" || secondMark === "\u0302")
    ? 3
    : 2;

  switch (lowered[start]) {
    case "c":
      return { value: "stigma", length };
    case "s":
      return { value: "sampi", length };
    default:
      return undefined;
  }
}

/**
 * Reads `n` before a velar as gamma. Under `medialKappa` (ALA-LC), `γκ` at
 * the beginning or end of a word is written `gk`, so `nk` there is nu and
 * kappa, as `Φρανκ` writes them (`Phrank`).
 */
function inferNasalGammas(
  tokens: Token[],
  exceptKappa: boolean,
  medialKappa: boolean,
) {
  for (let i = 0; i < tokens.length - 1; i++) {
    const token = tokens[i];
    const next = tokens[i + 1];

    if (
      token.kind === "grapheme" &&
      token.letter === "nu" &&
      next.kind === "grapheme" &&
      followsNasalGamma(next.letter, exceptKappa) &&
      !(medialKappa && next.letter === "kappa" &&
        token.diacritics.size === 0 && next.diacritics.size === 0 &&
        (isWordInitial(tokens, i) || isWordFinal(tokens, i + 1)))
    ) {
      token.letter = "gamma";
    }
  }
}

const KAPPA = { value: "kappa", length: 1 } as const;

/**
 * Whether the last token read is the vowel of `αυ`, `ευ`, or `ηυ` whose
 * upsilon ISO 843 Type 2 writes `v` or `f`: alpha, epsilon, or eta, with no
 * diaeresis; or an iota where eta is written like one (`etaAsIota`).
 */
function followsUpsilonVowel(
  tokens: readonly Token[],
  etaAsIota: boolean,
): boolean {
  const previous = tokens.at(-1);
  return previous?.kind === "grapheme" &&
    (previous.letter === "alpha" || previous.letter === "epsilon" ||
      previous.letter === "eta" || etaAsIota && previous.letter === "iota") &&
    !previous.diacritics.has("diaeresis");
}

/** Whether the last token read is a gamma. */
function followsGamma(tokens: readonly Token[]): boolean {
  const previous = tokens.at(-1);
  return previous?.kind === "grapheme" && previous.letter === "gamma";
}

/**
 * Whether a letter that is not the `h` of a rough breathing starts at
 * `start`, or the U+02BC the writer writes for an apostrophe of the source
 * after the apostrophe of a coronis: what follows a coronis written as an
 * apostrophe inside a word.
 */
function startsLetter(
  chars: readonly string[],
  lowered: readonly string[],
  start: number,
  trie: Trie<Letter>,
  lunateC: boolean,
): boolean {
  return chars[start] === "\u02BC" ||
    markedArchaicLetter(chars, lowered, start) !== undefined ||
    lunateC && lowered[start] === "c" ||
    lowered[start] !== "h" && trie.longest(lowered, start) !== undefined;
}

/**
 * Whether the vowel at `index` may bear the coronis that ISO 843 writes as an
 * apostrophe after it: the run of vowels it ends follows a consonant, as in a
 * crasis (`κἀγώ`), and bears no breathing, nor a coronis before it. Greek
 * writes a breathing and a coronis alike, and a vowel group bears one: at the
 * start of a word, the mark is a breathing.
 */
function takesCoronisApostrophe(
  tokens: readonly Token[],
  index: number,
): boolean {
  for (let at = index; at >= 0; at--) {
    const token = tokens[at];
    // A mark the reader kept apart belongs to the letter before it.
    if (isBoundaryTransparent(token)) continue;
    if (token.kind !== "grapheme") return false;
    if (!isVowel(token.letter)) return at < index;
    if (
      token.diacritics.has("rough") || token.diacritics.has("smooth") ||
      at < index && token.diacritics.has("coronis")
    ) return false;
  }
  return false;
}

/**
 * Whether the last token read, but the combining marks after it, is a letter:
 * an apostrophe after it does not start a word.
 */
function followsLetter(out: readonly Token[]): boolean {
  let index = out.length - 1;
  while (isBoundaryTransparent(out[index])) index--;
  return isWordLetter(out[index]);
}

function startsVowel(
  lowered: readonly string[],
  start: number,
  trie: Trie<Letter>,
) {
  const match = trie.longest(lowered, start);
  return !!match && isVowel(match.value);
}

/** Whether the next Latin character, from `start`, is an uppercase letter. */
function capitalFollows(
  chars: readonly string[],
  lowered: readonly string[],
  start: number,
): boolean {
  const char = chars[start];
  return char !== undefined && char !== lowered[start] &&
    /^\p{L}$/u.test(char);
}

function resolveLongVowel(
  letter: Letter,
  macron: boolean,
  lengthMark: boolean,
): Letter {
  if (!macron && !lengthMark) return letter;
  if (letter === "epsilon") return "eta";
  if (letter === "omicron") return "omega";
  return letter;
}

function inferInitialBreathings(
  tokens: Token[],
  options: ConversionOptions,
  separatedByBreathing: ReadonlySet<Token>,
  smoothedByApostrophe: ReadonlySet<Token> = new Set(),
) {
  const infersSmooth = infersSmoothBreathing(options);
  // The numerals of the tokens, found once: the pass moves marks only.
  const context: DocumentContext = {};
  let wordStart = true;
  // The vowel that a rough breathing went to, the second of a diphthong,
  // where it stays: `houi` is οὑι, whose υ does not pass it on to the ι.
  let placed = -1;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

    if (token.kind === "literal") {
      // A combining mark that the reader does not read, such as the dot of
      // an uncertain letter, or a join control stays inside the word, as
      // the writer reads it (`kạe` is κα̣ε).
      if (isWordLetter(token)) wordStart = false;
      else if (!isBoundaryTransparent(token)) wordStart = true;
      continue;
    }

    if (!wordStart) {
      if (i === placed) continue;
      // An `h` inside a word precedes its vowel group too (`chhoi` → χοἱ):
      // the rough breathing goes to the second vowel of a diphthong.
      const next = tokens[i + 1];
      if (
        hasRough(token) &&
        isVowel(token.letter) &&
        next?.kind === "grapheme" &&
        !hasBreathing(next) &&
        !isGreekNumeralContext(tokens, i, context) &&
        breathingTarget(latinPair(token, next), 0) === 1 &&
        !endsNumeralPair(tokens, i, context)
      ) {
        token.diacritics = withoutDiacritic(token.diacritics, "rough");
        next.diacritics = withDiacritic(next.diacritics, "rough");
        placed = i + 1;
      }
      continue;
    }
    wordStart = false;

    if (!isVowel(token.letter)) continue;
    // The apostrophe of a smooth breathing is written in a numeral as well.
    const apostrophe = smoothedByApostrophe.has(token);
    if (!apostrophe && isGreekNumeralContext(tokens, i, context)) {
      // A numeral takes no breathing: a `y` that a smooth breathing was to
      // separate from this vowel keeps its separation as a diaeresis.
      const next = tokens[i + 1];
      if (
        next?.kind === "grapheme" && separatedByBreathing.has(next) &&
        !token.diacritics.has("rough")
      ) next.diacritics = withDiacritic(next.diacritics, "diaeresis");
      continue;
    }

    const targetIndex = separatedByBreathing.has(tokens[i + 1])
      ? i
      : i + breathingTarget(latinPair(token, tokens[i + 1], apostrophe), 0);
    const target = tokens[targetIndex];
    if (target.kind !== "grapheme") continue;

    // The apostrophe of a smooth breathing precedes the whole vowel group, as
    // the `h` of a rough one does.
    const breathing = apostrophe
      ? "smooth"
      : token.diacritics.has("rough")
      ? "rough"
      : undefined;
    if (breathing !== undefined) {
      // A vowel bears a breathing or a coronis (`’ai᾽u`).
      if (
        target !== token && !hasBreathing(target) &&
        !(apostrophe && target.diacritics.has("coronis"))
      ) {
        token.diacritics = withoutDiacritic(token.diacritics, breathing);
        target.diacritics = withDiacritic(target.diacritics, breathing);
        // `h’` precedes the vowel group of a vowel with both breathings:
        // the rough one goes with the smooth one (`h’ou` is οὑ̓).
        if (apostrophe && token.diacritics.has("rough")) {
          token.diacritics = withoutDiacritic(token.diacritics, "rough");
          target.diacritics = withDiacritic(target.diacritics, "rough");
        }
        placed = targetIndex;
      }
    } else if (
      infersSmooth &&
      !target.diacritics.has("rough") &&
      // A vowel bears a breathing or a coronis, which Greek writes alike.
      !target.diacritics.has("coronis") &&
      // A diaeresis and a breathing never share a vowel; Greek writes an
      // initial `ϊ` or `ϋ` without a breathing, so none is inferred.
      !target.diacritics.has("diaeresis") &&
      !hasQuantity(token) &&
      !hasQuantity(target)
    ) {
      target.diacritics = withDiacritic(target.diacritics, "smooth");
    }
  }
}

/**
 * Whether the vowel at `index`, which an `h` precedes, is the second of a
 * pair whose first vowel is in a numeral. A numeral has no diphthong, and the
 * writer leaves the `h` before the vowel that bears the breathing (see
 * `roughInNumeral()` in `encode.ts`), which ends a pair, and so starts no
 * other with the vowel after it. Vowels pair from the left: after a left
 * keraia, whose numeral is the letter beside it, `͵ahyi` is ͵αὑι. A first
 * vowel with a breathing of its own makes no pair (`͵hahui` is ͵ἁυἱ).
 */
function endsNumeralPair(
  tokens: Token[],
  index: number,
  context: DocumentContext,
): boolean {
  return isDiphthongAt(tokens, index - 1) &&
    isGreekNumeralContext(tokens, index - 1, context);
}

/**
 * Whether a grapheme has a rough breathing: read from the mask of its marks,
 * which every set the reader builds has, faster than from the set.
 */
function hasRough(token: Grapheme): boolean {
  const mask = sharedMask(token.diacritics);
  return mask === undefined
    ? token.diacritics.has("rough")
    : (mask & ROUGH) !== 0;
}

/**
 * Whether a vowel already carries a breathing, read from its own `h` (or
 * written in place): the `h` before the previous vowel is then that vowel's,
 * since a vowel group has only one breathing (`hahi` is ἁἱ).
 */
function hasBreathing(token: Grapheme): boolean {
  return token.diacritics.has("rough") || token.diacritics.has("smooth");
}

/**
 * Returns the two-token window that the diphthong helpers inspect, without
 * the breathing provisionally attached to the first vowel.
 *
 * A Latin `h` precedes the whole vowel group, so the rough breathing it places
 * on the first vowel is not the hiatus signal that a breathing written on the
 * first Greek vowel would be. Accents stay: they are attached to one Latin
 * vowel and keep their hiatus meaning. The window avoids copying the document
 * at each vowel, which made parsing quadratic.
 */
function latinPair(
  first: Token | undefined,
  second: Token | undefined,
  apostrophe = false,
): Token[] {
  const pair: Token[] = [];
  if (first === undefined) return pair;
  // The apostrophe of a smooth breathing precedes the group too, and `h’`
  // both breathings.
  pair.push(
    first.kind === "grapheme" && (apostrophe || first.diacritics.has("rough"))
      ? {
        ...first,
        diacritics: withoutDiacritic(
          apostrophe
            ? withoutDiacritic(first.diacritics, "smooth")
            : first.diacritics,
          "rough",
        ),
      }
      : first,
  );
  if (second !== undefined) pair.push(second);
  return pair;
}
