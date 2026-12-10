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

/** The changes of output that are meant. */
export const MEANT: readonly MeantChange[] = [
  {
    // ωυ in the three formats, with the marks that either letter may carry
    // (and the h of a breathing between the two in Latin script): the
    // change touches no other input, and an error in the rule for the
    // other diphthongs is not undone with it.
    input:
      /[ωώὠ-ὧὼᾠ-ᾧῲ-ῷ]\p{M}*[υϋύὐ-ὗὺΰῠ-ῧ]|w[^a-z\s]*u|(?:ō|[ōṓṑ])\p{M}*h?[uyúýüÿ]/iu,
    label: /^(scope of )?sbl-general(, reject)?$/,
    undoneBy: { transliteration: { upsilon: "y-with-diphthong-u" } },
    reason:
      "sbl-general writes u in the five diphthongs of the SBL Handbook only, and ωυ as ōy (y-with-diphthong-u-except-omega).",
  },
];
