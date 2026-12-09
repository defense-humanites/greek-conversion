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
  reason: string;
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
    label: /^(scope of )?ala-lc-modern$|"preset":"ala-lc-modern"/,
    undoneBy: { transliteration: { rho: "marked" } },
    reason:
      "ALA-LC Modern supplies the h of a double rho, as its polytonic notes and the ancient table do (rh after rho).",
  },
  {
    label: "source",
    undoneBy: {
      transliteration: { quantity: "preserve" },
      source: { preset: "ala-lc-modern", transliteration: { rho: "marked" } },
    },
    reason:
      "The set writes iso-843-type-2, which leaves out the quantity marks, and reads ala-lc-modern, which reads rh after a rho as the h of a double rho.",
  },
  {
    input: /[ϳͿjJ]/,
    reason:
      "Beta Code writes yot #401, its TLG code, under every option: betaCode.yot is removed, and j, which other tools read as final sigma, is no longer written.",
  },
];
