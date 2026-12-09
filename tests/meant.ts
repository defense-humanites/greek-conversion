/**
 * The changes of output that are meant (`differential.ts`), until the
 * reference moves to the release that makes them, when the list is emptied
 * (RELEASING.md). `scripts/differential_changes.ts` lists the inputs that
 * change and that the list does not have yet.
 */

import type { StyleOptions } from "../src/mod.ts";

/**
 * A change of output that is meant: the input, and, where it changes under
 * some options or calls only, their label and the call, as a difference
 * reports them, with the reason. Without an input, the change is meant for
 * every input under its options and call: the change of an option, which
 * every input it acts on shows. A pattern stands for the inputs or the
 * labels it matches. The change of a default goes with `undoneBy`, the
 * options that restore the reference: a difference is meant only where the
 * current tree, given them, gives the reference again. The comparison then
 * checks only what those options keep: an error in the code that they turn
 * off, which the default runs, is for that code's own tests to find.
 */
export interface MeantChange {
  input?: string | RegExp;
  label?: string | RegExp;
  call?: string;
  undoneBy?: StyleOptions;
  /**
   * Whether the outcome of the reference and the current one differ only as
   * meant, where no option restores the reference: the outcomes as the
   * comparison gives them, a string or the JSON of a detailed result.
   */
  differs?: (reference: string, current: string) => boolean;
  reason: string;
}

/**
 * Whether `current` is `reference` with an `h` or `H` written right after
 * some rhos that start a word (`r`, `R`), compared decomposed: not before
 * another rho, which takes it (`RRH`), nor in a numeral, which takes none
 * (after a lower keraia, or in a word that a keraia ends); marks of the rho
 * follow its `h`.
 */
function insertsInitialRhoH(reference: string, current: string): boolean {
  const before = [...reference.normalize("NFD")];
  const after = [...current.normalize("NFD")];
  if (after.length <= before.length) return false;
  const isMark = (character: string) => /\p{M}/u.test(character);
  // Whether the h at `index` of `after` may be one that the change writes.
  const follows = (index: number) => {
    if (after[index] !== "h" && after[index] !== "H") return false;
    if (!/^[rR]$/u.test(after[index - 1] ?? "")) return false;
    // After a hyphen that cuts a word (followed by white space, or a soft
    // hyphen), only the second rho of a pair: the rest of a word cut at the
    // end of a line.
    let back = index - 2;
    let space = false;
    while (back >= 0 && /\s/u.test(after[back])) {
      space = true;
      back--;
    }
    const hyphen = after[back] ?? "";
    if (
      (space && /^[-\u2010\u00AD\u2E17\u00AC]$/u.test(hyphen) ||
        hyphen === "\u00AD") &&
      /[\p{L}\p{M}]/u.test(after[back - 1] ?? "")
    ) {
      let letter = back - 1;
      while (letter >= 0 && isMark(after[letter])) letter--;
      if (/^[hH]$/u.test(after[letter] ?? "")) letter--;
      return /^[rR]$/u.test(after[letter] ?? "");
    }
    // Otherwise only after a capital: a lowercase rho without a breathing
    // keeps r.
    if (after[index - 1] !== "R") return false;
    if (/^[͵\u0375]$/u.test(after[index - 2] ?? "")) return false;
    let at = index - 2;
    while (at >= 0 && isMark(after[at])) at--;
    if (at >= 0 && /\p{L}/u.test(after[at])) return false;
    let next = index + 1;
    while (next < after.length && isMark(after[next])) next++;
    if (/^[rR]$/u.test(after[next] ?? "")) return false;
    while (
      next < after.length && /[\p{L}\p{M}]/u.test(after[next]) &&
      !/^[ʹ\u0374]$/u.test(after[next])
    ) next++;
    return !/^[ʹ\u0374]$/u.test(after[next] ?? "");
  };
  // reach[i] after j steps: whether before[0, i) matches after[0, j).
  let reach = new Uint8Array(before.length + 1);
  reach[0] = 1;
  for (let index = 0; index < after.length; index++) {
    const next = new Uint8Array(before.length + 1);
    const skips = follows(index);
    for (let at = 0; at <= before.length; at++) {
      if (!reach[at]) continue;
      if (skips) next[at] = 1;
      if (at < before.length && before[at] === after[index]) next[at + 1] = 1;
    }
    reach = next;
  }
  return reach[before.length] === 1;
}

/**
 * Whether two outcomes differ only by the h after a rho that starts a word:
 * written by the current tree, and, in a detailed result, reported as an
 * inferred rough breathing where the source did not write it, or no longer
 * reported removed where it did. The rest of a detailed result is the same:
 * the diagnostics, each span, but for the h that it gained, and `lossy`,
 * which tells whether losses remain; each loss that differs is on a rho that
 * gained its h, or on the vowel group after it.
 */
function addsInitialRhoH(reference: string, current: string): boolean {
  type Loss = { code: string; diacritic?: string; offset?: number };
  type Span = {
    inputStart: number;
    inputEnd: number;
    outputStart: number;
    outputEnd: number;
  };
  type Detailed = {
    output: string;
    lossy: boolean;
    losses: Loss[];
    spans?: Span[];
    diagnostics?: unknown;
  };
  // The outcomes are JSON: a string, or a detailed result.
  let before: Detailed | string, after: Detailed | string;
  try {
    [before, after] = [JSON.parse(reference), JSON.parse(current)];
  } catch {
    return false;
  }
  if (typeof before === "string" || typeof after === "string") {
    return typeof before === "string" && typeof after === "string" &&
      insertsInitialRhoH(before, after);
  }
  if (
    typeof before?.output !== "string" || typeof after?.output !== "string" ||
    !Array.isArray(before.losses) || !Array.isArray(after.losses) ||
    !insertsInitialRhoH(before.output, after.output) ||
    after.lossy !== after.losses.length > 0 ||
    JSON.stringify(after.diagnostics) !== JSON.stringify(before.diagnostics)
  ) return false;
  const inputs = (spans: Span[] | undefined) =>
    JSON.stringify(
      spans?.map(({ inputStart, inputEnd }) => [
        inputStart,
        inputEnd,
      ]),
    );
  if (inputs(after.spans) !== inputs(before.spans)) return false;
  // The spans that gained an h: each other one writes what it wrote, where
  // it wrote it, after the h's gained before it.
  const spans = after.spans ?? [];
  const gained: number[] = [];
  const text = (index: number) =>
    index < 0
      ? ""
      : after.output.slice(spans[index].outputStart, spans[index].outputEnd);
  let shift = 0;
  for (const [index, span] of spans.entries()) {
    const was = before.spans![index];
    const old = before.output.slice(was.outputStart, was.outputEnd);
    const now = text(index);
    if (span.outputStart !== was.outputStart + shift) return false;
    shift += now.length - old.length;
    if (span.outputEnd !== was.outputEnd + shift) return false;
    if (now === old) continue;
    if (!insertsInitialRhoH(old, now)) return false;
    gained.push(index);
  }
  const spanAt = (loss: Loss) =>
    spans.findIndex(({ inputStart }) => inputStart === loss.offset);
  const near = (loss: Loss, reach: number) => {
    const at = spanAt(loss);
    return gained.some((index) => at >= index && at <= index + reach);
  };
  // The losses of one side that the other lacks.
  const unmatched = (from: Loss[], to: Loss[]) => {
    const left = to.map((loss) => JSON.stringify(loss));
    return from.filter((loss) => {
      const at = left.indexOf(JSON.stringify(loss));
      if (at < 0) return true;
      left.splice(at, 1);
      return false;
    });
  };
  const added = unmatched(after.losses, before.losses);
  const dropped = unmatched(before.losses, after.losses);
  // Each h written reads back as a rough breathing: inferred where the
  // source wrote none, no longer removed where the options removed it, or
  // where it merged into the rho (`ρἁ`). A token with another loss reports
  // no inferred breathing, as for a vowel; a lossless reference makes it
  // the only one.
  const written = [...after.output.normalize("NFD")].length -
    [...before.output.normalize("NFD")].length;
  return gained.length > 0 &&
    added.every((loss) =>
      loss.code === "inferred-breathing" && loss.diacritic === "rough" &&
      near(loss, 0)
    ) &&
    // A breathing no longer removed is the rho's, or that of a vowel after
    // it that now writes its own h (`ρἁ`, whose h merged into the rho).
    dropped.every((loss) =>
      loss.code === "removed-diacritic" && loss.diacritic === "rough" &&
      gained.some((index) => {
        // The h of a diphthong is written before its first vowel.
        const at = spanAt(loss);
        return at === index || at > index && at <= index + 2 &&
            /^[hH]./su.test(text(index + 1));
      })
    ) &&
    added.length <= written &&
    // Each rho that gained its h reports a loss, or no longer reports the
    // breathing removed from it or from its vowel group.
    gained.every((index) =>
      after.losses.some((loss) => spanAt(loss) === index) ||
      dropped.some((loss) => {
        const at = spanAt(loss);
        return at >= index && at <= index + 2;
      })
    );
}

/** The changes of output that are meant. */
export const MEANT: readonly MeantChange[] = [
  {
    input: "ec̄ì ec̄ʹ",
    label: /^scope of iso-843-type-[12]$/,
    reason:
      "Under the scope of ISO 843, a letter without an ISO mapping read from a transliteration keeps its spelling, as it is kept when written in one, so that the text converts back.",
  },
  {
    label: /^(scope of )?bnf-ancient$|"preset":"bnf-ancient"/,
    undoneBy: { transliteration: { nasalGamma: "nasal" } },
    reason:
      "The BnF writes gamma g before a velar: its tables transliterate letter by letter (examples 24, Gkaspár, and 31, ’Aggelákī).",
  },
  {
    label: /^(scope of )?iso-843-type-[12]$|"preset":"iso-843-type-[12]"/,
    undoneBy: { transliteration: { quantity: "preserve" } },
    reason:
      "ISO 843 converts no makron or vrachy (note 14): its presets leave out the quantity marks.",
  },
  {
    label: "source",
    undoneBy: { transliteration: { quantity: "preserve" } },
    reason:
      "The set writes iso-843-type-2, which leaves out the quantity marks.",
  },
  {
    // The sets that write rho: "contextual" into transliteration: neither a
    // preset nor options that select another value.
    label:
      /^(?!.*(iso-843|bnf-ancient|ala-lc-modern|"rho":"(marked|systematic)"|^source$))/,
    differs: addsInitialRhoH,
    reason:
      'Under rho: "contextual", transliteration writes the h of a capital rho that starts a word, which Greek orthography always aspirates and capitals leave unmarked, as it writes that of the second rho of a pair, which a word cut at the end of a line may separate; the detailed conversion reports the breathing inferred.',
  },
  {
    input: /[ϳͿjJ]/,
    reason:
      "Beta Code writes yot #401, its TLG code, under every option (betaCode.yot is removed), and reads j as a final sigma, as the Perseids mapping does.",
  },
];
