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
  // Under upsilon: "y-with-ou-v-f", the quantity of an upsilon written v or
  // f is left out, rather than written on the consonant.
  {
    input: "zEŭ2íTïY",
    label: /^(iso-843-type-2|source)$/,
    reason: "the quantity of an upsilon written v or f is left out",
  },
  {
    input: "āīêūy\u0301bʹtZ",
    label: "source",
    reason: "the quantity of an upsilon written v or f is left out",
  },
  {
    // In Greek, Beta Code, and transliteration.
    input: new RegExp(
      [
        "Α΄Β΄|ιαʹιςʹ|ΣΤ΄Α΄|ιστʹιζʹ|ιστʹ1|͵α͵β|βαʹ|ηςʹ|ηϛʹ",
        "\\*a#\\*b#|ia#i#2#|\\*s\\*t#\\*a#|ist#iz#|ist#1|#22a#22b|ba#|h#2#",
        "AʹBʹ|iaʹic̄ʹ|STʹAʹ|istʹizʹ|istʹ1|͵a͵b|baʹ|ēc̄ʹ",
      ].join("|"),
    ),
    label: /ala-lc-|decimal/,
    reason: "numerals side by side, or with two letters of one order, are " +
      "not written as numbers",
  },
];
