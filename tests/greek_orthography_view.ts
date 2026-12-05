/**
 * The Greek-output orthographic view of a document, for the tests.
 *
 * @module
 */

import { isTonosKeraia, tonosKeraia } from "../src/context.ts";
import { sharedDiacritics } from "../src/model.ts";
import type { Document } from "../src/model.ts";
import type { StyleOptions } from "../src/options.ts";
import type { PreparedOptions } from "../src/prepared.ts";
import { applyGreekOrthography as applyResolvedGreekOrthography } from "../src/orthography.ts";
import { conversionProfiles } from "../src/presets.ts";

/**
 * Returns a Greek-output orthographic view after resolving preset options:
 * the document with the policies that `orthography.ts` applies before the
 * Greek writer (case, numerals, monotonic accentuation, capital marks), but
 * not those that the writer applies itself. Internal: the tests read the
 * view through it; the public API is `encode(document, "greek", options)`.
 * The returned tokens and their diacritic sets are detached from the source.
 */
export function applyGreekOrthography(
  document: Document,
  options: StyleOptions | PreparedOptions = {},
): Document {
  // The profile that writes, with the steps it takes (see `steps.ts`),
  // which a copy of the options would not carry.
  const transformed = applyResolvedGreekOrthography(
    document,
    conversionProfiles(options).writing,
  );
  return transformed.map((token) =>
    token.kind === "literal"
      // A keraia typed as a tonos is written so from its copy too.
      ? isTonosKeraia(token) ? tonosKeraia() : { ...token }
      : { ...token, diacritics: sharedDiacritics(token.diacritics) }
  );
}
