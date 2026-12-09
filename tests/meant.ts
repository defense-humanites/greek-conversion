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
 * Whether `current` is `reference` with an `h` or `H` written after some
 * rhos that start a word (`r`, `R`, with their marks), compared decomposed.
 */
function insertsInitialRhoH(reference: string, current: string): boolean {
  const before = [...reference.normalize("NFD")];
  const after = [...current.normalize("NFD")];
  if (after.length <= before.length) return false;
  const isMark = (character: string) => /\p{M}/u.test(character);
  // Whether the h at `index` of `after` follows a rho that starts a word.
  const follows = (index: number) => {
    if (after[index] !== "h" && after[index] !== "H") return false;
    let at = index - 1;
    while (at >= 0 && isMark(after[at])) at--;
    if (after[at] !== "r" && after[at] !== "R") return false;
    at--;
    while (at >= 0 && isMark(after[at])) at--;
    return at < 0 || !/\p{L}/u.test(after[at]);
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
 * reported removed where it did. The positions of the detailed result follow
 * the output, and are left to their own tests.
 */
function addsInitialRhoH(reference: string, current: string): boolean {
  type Loss = { code: string; diacritic?: string };
  type Detailed = { output: string; losses: Loss[] };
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
    before.output !== after.output &&
      !insertsInitialRhoH(before.output, after.output)
  ) return false;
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
  return unmatched(after.losses, before.losses).every((loss) =>
    loss.code === "inferred-breathing" && loss.diacritic === "rough"
  ) &&
    unmatched(before.losses, after.losses).every((loss) =>
      loss.code === "removed-diacritic" && loss.diacritic === "rough"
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
    input: "ρὅϊ̓ΖώȣϟΥ῎ϕ漢̣",
    label: /ala-lc|sbl-general|"preset":"(ala-lc|sbl-general)/,
    call: "convertDetailed(greek → transliteration)",
    reason:
      "The rho that starts the word writes its own h, so that the rough breathing of ὅ keeps its h too; ALA-LC and SBL leaving out the diaeresis, the two read back on the diphthong οι, which the detailed conversion reports displaced, where it reported it removed.",
  },
  {
    differs: addsInitialRhoH,
    reason:
      'Under rho: "contextual", transliteration writes the h of a rho that starts a word, which Greek orthography always aspirates, as it writes that of the second rho of a pair; the detailed conversion reports the breathing inferred where the source did not write it.',
  },
];
