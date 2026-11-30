/**
 * Prepared options: options checked and resolved once, which the functions
 * of the main and document entry points take in place of options, and those
 * of the `./core` entry point take alone.
 *
 * Internal: the entry points export the type, `prepareOptions()` and the
 * presets made with it.
 */
import type { ResolvedConversionOptions } from "./options.ts";
import { PREPARED } from "./prepared_mark.ts";
import { sealProfile } from "./profile_cache.ts";

/**
 * Conversion options already checked and resolved: a preset imported from
 * `./presets`, or what `prepareOptions()` returns. The functions of the main
 * and `./document` entry points take them in place of options, without
 * checking or resolving them again; those of the `./core` entry point take
 * no other, so that a bundle that does not prepare any leaves the validation
 * out. The type has no member to use, and an object of another shape is not
 * one.
 */
export declare class PreparedOptions {
  // The brand that makes the type nominal, declared only.
  // oxlint-disable-next-line no-unused-private-class-members
  #prepared: true;
  /** Prepared options are imported from `./presets` or prepared, not made. */
  private constructor();
}

/** The two profiles of a conversion: what reads the input, what writes. */
export interface Profiles {
  readonly reading: ResolvedConversionOptions;
  readonly writing: ResolvedConversionOptions;
}

/** What the library passes to prepare options: `new` from outside throws. */
const MADE = Symbol();

/** The profiles of prepared options, or `undefined` for any other value. */
export let preparedProfiles: (value: unknown) => Profiles | undefined;

/** The preset that prepared options start from, `undefined` for none, or
 * `null` for a value that is not prepared options. */
export let preparedBase: (value: unknown) => string | undefined | null;

/**
 * The converter of the character options that prepared options were
 * prepared with (`characters`), made once by the main entry point's
 * `prepareOptions()`, or `undefined`: an opaque value here, which this
 * module, part of the `./core` entry point, neither makes nor reads.
 */
export let preparedCharacters: (value: unknown) => object | undefined;

/**
 * Refuses prepared options made with character options, where they cannot
 * be taken: by the functions of the `./core` and `./document` entry points,
 * which do not bring the converter of the characters into a bundle, and by
 * `resolveConversionOptions()`, whose result does not hold them.
 */
export function refusePreparedCharacters(value: unknown): void {
  if (preparedCharacters(value) !== undefined) {
    throw new TypeError(
      "Expected prepared options without character options: only the " +
        'conversion functions of "@humanities/greek-conversion" take them, ' +
        "not those of its ./core and ./document entry points, nor " +
        "resolveConversionOptions().",
    );
  }
}

/**
 * The runtime class of prepared options, which the type above, declared
 * only, describes from outside. Nothing reaches the profiles but this
 * module, as for readers and writers (see `codec.ts`): the options cannot be
 * read or changed once prepared, and an object built by hand is not
 * prepared. Frozen, prepared options are also kept as they are by the state
 * of reactive frameworks, which wrap other objects in a `Proxy` that has no
 * private field.
 */
class Prepared {
  readonly #profiles: Profiles;
  readonly #base: string | undefined;
  readonly #characters: object | undefined;
  /**
   * The preset prepared, or `null`: the mark that a copy made by spreading
   * keeps, which the validation of options refuses (see
   * `prepared_mark.ts`).
   */
  readonly [PREPARED]: string | null;

  constructor(
    made: symbol,
    profiles: Profiles,
    preset: string | null,
    base: string | undefined,
    characters: object | undefined,
  ) {
    if (made !== MADE) {
      throw new TypeError("Illegal constructor");
    }
    this.#profiles = profiles;
    this.#base = base;
    this.#characters = characters;
    this[PREPARED] = preset;
    Object.freeze(this);
  }

  // Assigns the function that reads the private field, from inside the
  // class, as in `codec.ts`.
  // oxlint-disable-next-line no-unused-private-class-members
  static #accessor = (() => {
    preparedProfiles = (value) =>
      typeof value === "object" && value !== null && #profiles in value
        ? value.#profiles
        : undefined;
    preparedBase = (value) =>
      typeof value === "object" && value !== null && #profiles in value
        ? value.#base
        : null;
    preparedCharacters = (value) =>
      typeof value === "object" && value !== null && #profiles in value
        ? value.#characters
        : undefined;
  })();
}
Object.freeze(Prepared.prototype);
Object.freeze(Prepared);

/**
 * Prepared options that write with `writing` and read with `reading`: the
 * options of the preset `preset`, or of other options (`null`), with the
 * converter of their character options, if any. The objects are frozen and
 * sealed (`profile_cache.ts`), not copied: the caller passes objects that
 * nothing else holds.
 */
export function makePrepared(
  writing: ResolvedConversionOptions,
  reading: ResolvedConversionOptions,
  preset: string | null,
  base: string | undefined = preset ?? undefined,
  characters?: object,
): PreparedOptions {
  return new Prepared(
    MADE,
    Object.freeze({
      reading: sealProfile(reading),
      writing: sealProfile(writing),
    }),
    preset,
    base,
    characters,
  ) as unknown as PreparedOptions;
}
