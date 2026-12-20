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
 * The JSON of a detailed result without the rough breathings inferred on a
 * rho whose smooth breathing the output leaves out.
 */
function withoutRoughOfSmoothRho(result: string): string {
  const { losses, ...rest } = JSON.parse(result);
  return JSON.stringify({
    ...rest,
    losses: losses.filter((
      loss: { code: string; diacritic?: string; message: string },
    ) =>
      !(loss.code === "inferred-breathing" && loss.diacritic === "rough" &&
        loss.message.includes("where the source has a smooth breathing"))
    ),
  });
}

/** The changes of output that are meant. */
export const MEANT: readonly MeantChange[] = [
  {
    // A rho with a smooth breathing, or a spacing one before it.
    input: /ῤ|[ρΡ]\p{M}*\u0313|[᾿᾽’'].*Ρ|r\)|\*\)r|r\u0313/iu,
    differs: (reference, current) =>
      reference.startsWith("{") &&
      JSON.stringify(withoutRoughOfSmoothRho(reference)) ===
        JSON.stringify(withoutRoughOfSmoothRho(current)),
    reason:
      "convertDetailed() also reports the rough breathing that a rho reads back with from the h of transliteration, where the output leaves out its smooth breathing (#395).",
  },
];
