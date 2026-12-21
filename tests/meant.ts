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
 * An outcome without the `h` of a capital rho that starts a word, nor the
 * positions that it moves: the output, and the losses of a detailed result.
 */
function withoutInitialRhoH(outcome: string): string {
  const strip = (text: string) =>
    text.replace(/(?<!\p{L}\p{M}*)(R\p{M}*)h/giu, "$1");
  const result = JSON.parse(outcome);
  if (typeof result === "string") return strip(result);
  const { output, losses } = result;
  return JSON.stringify([
    strip(output),
    losses.map((
      { code, index, diacritic }: {
        code: string;
        index: number;
        diacritic?: string;
      },
    ) => [code, index, diacritic]),
  ]);
}

/**
 * Whether two detailed results differ only by the losses of a smooth
 * breathing on a letter, which the second one also reports.
 */
function addsLostBreathings(reference: string, current: string): boolean {
  if (!reference.startsWith("{")) return false;
  const before = JSON.parse(reference);
  const after = JSON.parse(current);
  const known = new Set(
    before.losses.map((loss: unknown) => JSON.stringify(loss)),
  );
  const added = after.losses.filter((loss: unknown) =>
    !known.has(JSON.stringify(loss))
  );
  return before.output === after.output &&
    JSON.stringify(before.spans) === JSON.stringify(after.spans) &&
    after.losses.length === before.losses.length + added.length &&
    added.every((loss: { code: string; diacritic?: string }) =>
      loss.code === "removed-diacritic" && loss.diacritic === "smooth"
    );
}

const ELISION_REASON =
  "The Greek reader takes a word-final U+0313 for the apostrophe of an elision where no breathing can stand (#403).";

/** The changes of output that are meant. */
export const MEANT: readonly MeantChange[] = [
  {
    // A rho with a smooth breathing, or a spacing one before it.
    input: /ῤ|ρ\p{M}*\u0313|᾿Ρ|\*\)r|r\p{M}*(?:\)|\u0313)/iu,
    differs: (reference, current) =>
      withoutInitialRhoH(reference) === withoutInitialRhoH(current),
    reason:
      "A smooth breathing that the source writes on a capital rho that starts a word keeps the h away though the output leaves it out (#395).",
  },
  {
    input:
      /(?:[βγδζθκλμνξπρστφχψςϐϑϕϖϰϱϲϳϛϝϟϡϙ]\p{M}*\u0313|\u0314\p{M}*\u0313|(?<=\p{L}\p{M}*)ῤ)\p{M}*(?![\p{L}\p{M}])/iu,
    reason: ELISION_REASON,
  },
  // Greek written from the other formats, which reads back so.
  ...["beta-code", "transliteration"].map((from) => ({
    input: from === "beta-code" ? /\)/ : /\u0313/,
    call: `convertDetailed(${from} → greek)`,
    differs: addsLostBreathings,
    reason: ELISION_REASON,
  })),
];
