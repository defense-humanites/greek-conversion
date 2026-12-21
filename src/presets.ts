import {
  CONVERSION_OPTION_VALUES,
  type ConversionOptions,
  DEFAULT_CONVERSION_OPTIONS,
  type DiacriticClassOptions,
  type DiacriticsOptions,
  OptionError,
  type Preset,
  type ResolvedConversionOptions,
  type StyleOptions,
} from "./options.ts";
import { type DocumentContext, isGreekNumeralContext } from "./context.ts";
import { supplyKaiAccents } from "./kai_accent.ts";
import { readStigmaLigatures } from "./ligatures.ts";
import type { Document, Format, Letter } from "./model.ts";
import {
  applyLetterCaseOrthography,
  applyMonotonicOrthography,
  applyWhitespaceOrthography,
} from "./orthography.ts";
import { hasPreparedMark, PREPARED } from "./prepared_mark.ts";
import {
  type PreparedOptions,
  preparedProfiles,
  refusePreparedCharacters,
} from "./prepared.ts";
import { sealProfile } from "./profile_cache.ts";
import { shownName, shownValue } from "./shown.ts";
import { linkSteps, type Steps } from "./steps.ts";

/** Partial option fields contributed by one registered preset. */
export type PresetOptions = Omit<
  StyleOptions,
  "preset" | "source" | "characters"
>;

const ADDITIONAL_LETTERS = new Set<Letter>([
  "digamma",
  "yot",
  "stigma",
  "koppa",
  "archaic-koppa",
  "sampi",
]);

const ALA_LC_NUMERAL_ONLY = new Set<Letter>([
  "digamma",
  "stigma",
  "koppa",
  "archaic-koppa",
  "sampi",
]);

/**
 * Whether the scope of a preset (`characters.scope: "preset"`) checks the
 * letters read: whether {@link isCharacterInPresetScope} may leave one out,
 * or {@link presetMappingIssue} report one. The scopes of BnF and of the TLG
 * hold every character, and neither preset reports a mapping: in their
 * scope, no letter is kept, and the text reads as without it. Both
 * functions answer for these presets by this one.
 */
export function presetChecksLetters(preset: Preset): boolean {
  return preset !== "bnf-ancient" && preset !== "tlg-core";
}

const OMIT_NON_ROUGH_DIACRITICS = {
  all: "remove",
  roughBreathing: "preserve",
} as const satisfies DiacriticsOptions;

const PRESET_OPTIONS = {
  "ala-lc-ancient": {
    diacritics: OMIT_NON_ROUGH_DIACRITICS,
    transliteration: {
      upsilon: "y-with-diphthong-u",
    },
    text: {
      numerals: "decimal",
    },
  },
  "ala-lc-modern-monotonic": {
    diacritics: OMIT_NON_ROUGH_DIACRITICS,
    transliteration: {
      beta: "v",
      muPi: "b-initial",
      nasalGamma: "nasal-medial-kappa",
      nuTau: "d-underline-initial",
      rho: "marked",
      upsilon: "y-with-diphthong-u",
    },
    text: {
      numerals: "decimal",
    },
  },
  "ala-lc-modern-polytonic": {
    diacritics: OMIT_NON_ROUGH_DIACRITICS,
    transliteration: {
      beta: "v",
      muPi: "b-initial",
      nasalGamma: "nasal-medial-kappa",
      nuTau: "d-underline-initial",
      upsilon: "y-with-diphthong-u",
    },
    text: {
      numerals: "decimal",
    },
  },
  "bnf-ancient": {
    transliteration: {
      archaicKoppa: "q",
      coronis: "greek",
      circumflexAccent: "circumflex",
      hyphen: "typographic",
      keraia: "acute-comma",
      lunateSigma: "c",
      nasalGamma: "literal",
      quantity: "omit",
      rho: "marked",
      smoothBreathing: "greek",
      upsilon: "y-with-au-eu-ou",
    },
    greek: {
      questionMark: "greek",
    },
  },
  "iso-843-type-1": {
    transliteration: {
      beta: "v",
      circumflexAccent: "circumflex",
      coronis: "apostrophe",
      enotikon: "hyphen",
      eta: "i",
      nasalGamma: "literal",
      phi: "f",
      quantity: "omit",
      rho: "marked",
      smoothBreathing: "apostrophe",
      upsilon: "y-with-au-eu-ou",
    },
  },
  "iso-843-type-2": {
    transliteration: {
      beta: "v",
      circumflexAccent: "circumflex",
      coronis: "apostrophe",
      enotikon: "hyphen",
      eta: "i",
      longVowels: "omit",
      muPi: "b-initial-final",
      nasalGamma: "nasal-except-kappa",
      phi: "f",
      quantity: "omit",
      rho: "marked",
      smoothBreathing: "apostrophe",
      upsilon: "y-with-ou-v-f",
    },
  },
  "perseus": {
    betaCode: {
      case: "lowercase",
    },
  },
  "sbl-general": {
    diacritics: {
      all: "remove",
      roughBreathing: "preserve",
    },
    transliteration: {
      upsilon: "y-with-diphthong-u-except-omega",
    },
  },
  "tlg-core": {
    betaCode: {
      case: "uppercase",
    },
  },
} as const satisfies Record<Preset, PresetOptions>;

/**
 * Returns a detached copy of one bundled preset configuration.
 *
 * A preset written with `diacritics.all` is returned with the shorthand
 * expanded into the eight classes, as `resolveConversionOptions()` reads it.
 *
 * @throws {RangeError} If the identifier is not registered at runtime.
 */
export function getPresetOptions(preset: Preset): PresetOptions {
  // A plain object, as the caller expects one: the merge makes them
  // without a prototype, which no option given to Object.prototype reaches.
  return {
    ...mergeConversionOptions(registeredPreset(preset), Object.create(null)),
  };
}

/**
 * Merges one preset with custom options and removes the preset marker.
 *
 * Custom fields override corresponding preset fields while unrelated preset
 * fields remain active. The returned object is detached from the registry.
 *
 * Options are validated strictly: an unknown option key, an unknown option
 * value, or a value of the wrong type is rejected rather than ignored, so a
 * misspelled policy cannot silently fall back to the engine default. A field
 * set to `undefined` is treated as absent. `diacritics.all` is expanded where
 * it is written, in the preset or in the custom options, into the classes
 * not named alongside it, before the two are merged. The merged options are
 * then checked for the two incompatible pairs of values: `longVowels:
 * "circumflex"` with `circumflexAccent: "circumflex"`, which would write the
 * length mark of eta and omega and the circumflex accent alike, and
 * `longVowels: "grave-circumflex"` without `diacritics.accents: "remove"`,
 * which would write the length mark of eta as the grave accent of epsilon. A
 * preset value counts, so `{ preset: "bnf-ancient", transliteration: {
 * longVowels: "circumflex" } }` is rejected too. The `source` profile is checked and
 * resolved as well, on its own, and left out of the result, which holds the
 * options that write the output. Prepared options give a copy of the options
 * they write with.
 *
 * Character options are refused, and options prepared with them: what this
 * function returns, the options that write the output, holds none.
 *
 * @throws {OptionError} If `options.preset` is not registered at runtime, if
 * an option key or value is unknown, if two values are incompatible, or for
 * character options. An `OptionError` is a `RangeError`.
 * @throws {TypeError} If `options` or an option group has the wrong type,
 * or for options prepared with character options.
 */
export function resolveConversionOptions(
  options: StyleOptions | PreparedOptions = {},
): ResolvedConversionOptions {
  const prepared = preparedProfiles(options);
  refusePreparedCharacters(options);
  return copyProfile(
    prepared === undefined
      ? resolveConversionProfiles(options as ConversionOptions).writing
      : prepared.writing,
  );
}

/**
 * A copy of resolved options that the caller may change, without the steps
 * that the library links to them (see `steps.ts`): given back as options,
 * they are resolved again.
 */
function copyProfile(
  profile: ResolvedConversionOptions,
): ResolvedConversionOptions {
  return {
    transliteration: { ...profile.transliteration },
    greek: { ...profile.greek },
    betaCode: { ...profile.betaCode },
    text: { ...profile.text },
    diacritics: { ...profile.diacritics },
  };
}

/**
 * The steps that only options outside the presets take, which the options
 * resolved here carry (see `steps.ts`): a bundle that resolves no options
 * leaves them out.
 */
const STEPS: Steps = {
  kaiAccents: supplyKaiAccents,
  monotonic: applyMonotonicOrthography,
  stigmaLigatures: readStigmaLigatures,
  letterCase: applyLetterCaseOrthography,
  whitespace: applyWhitespaceOrthography,
};

/**
 * Resolved options that the library makes itself, linked to the steps they
 * take (see `steps.ts`): those that write the letters a converter keeps, in
 * the letter case of the conversion.
 *
 * Internal: not exported by an entry point.
 */
export function withSteps(
  options: ResolvedConversionOptions,
): ResolvedConversionOptions {
  return linkSteps(options, STEPS);
}

/**
 * The two profiles of a conversion: the options that write its output, and
 * those that read its input. The input is read with `options.source`,
 * resolved on its own, when it is given, and otherwise with the options that
 * write the output, which are then the same object. Both are validated.
 *
 * @throws {OptionError} As {@link resolveConversionOptions}, with the path of
 * an option of `source` starting with `source.`.
 * @throws {TypeError} If `options`, `source`, or an option group has the
 * wrong type.
 */
export function resolveConversionProfiles(
  options: ConversionOptions = {},
  takesCharacters = false,
): { reading: ResolvedConversionOptions; writing: ResolvedConversionOptions } {
  validateConversionOptions(options, "", takesCharacters);
  const writing = resolveProfile(options, "");
  const source = ownOption(options, "source") as ConversionOptions | undefined;
  const reading = source === undefined
    ? writing
    : resolveProfile(source, "source.");
  return { reading, writing };
}

/**
 * An option given in `options`: an own, enumerable property, as
 * `Object.entries()` and spreading read them. An inherited or hidden
 * `preset`, as a polluted `Object.prototype.preset`, is not one.
 */
function ownOption(options: object, key: string): unknown {
  return Object.prototype.propertyIsEnumerable.call(options, key)
    ? (options as Record<string, unknown>)[key]
    : undefined;
}

/** The two profiles of a conversion. */
type Profiles = ReturnType<typeof resolveConversionProfiles>;

/**
 * The profiles of the options that conversions take most often, resolved
 * once: none, `{}`, `{ preset }`, and either with `source: {}` or
 * `source: { preset }`, by the key that `simpleOptionsKey()` gives. At most
 * one entry for each registered preset or none, read and written: options
 * that fail are never kept.
 */
const SIMPLE_PROFILES = new Map<string, Profiles>();

/**
 * The profiles of a conversion, as {@link resolveConversionProfiles}, for
 * the conversions of the library. The options of the forms that
 * `SIMPLE_PROFILES` holds are resolved once and shared, frozen; any other
 * is resolved at each call. `resolveConversionOptions()` and
 * `prepareOptions()` do not use it: the options they return are their own.
 *
 * Internal: not exported by an entry point.
 */
export function conversionProfiles(
  options: ConversionOptions | PreparedOptions = {},
  takesCharacters = false,
): Profiles {
  // Prepared options hold their profiles, resolved once.
  const prepared = preparedProfiles(options);
  if (prepared !== undefined) {
    refusePreparedCharacters(options);
    return prepared;
  }
  const key = simpleOptionsKey(options, true);
  if (key === undefined) {
    return resolveConversionProfiles(
      options as ConversionOptions,
      takesCharacters,
    );
  }
  let profiles = SIMPLE_PROFILES.get(key);
  if (profiles === undefined) {
    // Resolved from the key, not from the caller's object, which could
    // answer otherwise when read again: what is kept is what the key says.
    const { reading, writing } = resolveConversionProfiles(optionsOfKey(key));
    profiles = Object.freeze({
      reading: sealProfile(reading),
      writing: sealProfile(writing),
    });
    SIMPLE_PROFILES.set(key, profiles);
  }
  return profiles;
}

/**
 * A key for options of the forms that `SIMPLE_PROFILES` holds: a plain
 * object whose own properties are enumerable, with string keys, `preset`, a
 * registered name, and, where `withSource` allows it, `source`, an object of
 * the same form without a `source`. The key is the name, or `""` without a
 * preset, followed, with a `source`, by a space and the key of the source.
 * Registered names hold no space, and the empty name is none of them, so
 * that a key stands for one form of options only ({@link optionsOfKey}).
 * Each property is read once: an accessor, or a proxy, that answers
 * otherwise the next time has no effect on the key, and the profiles are
 * resolved from the key. `undefined` for options of any other form, which
 * are resolved at each call: a property that is not enumerable, which
 * `Object.keys()` would not list, a name that is not registered, a symbol
 * key (the copy of prepared options that spreading makes holds the symbol of
 * their mark, which validation refuses).
 */
function simpleOptionsKey(
  options: unknown,
  withSource: boolean,
): string | undefined {
  if (typeof options !== "object" || options === null) return undefined;
  const prototype = Object.getPrototypeOf(options);
  if (
    prototype !== Object.prototype && prototype !== null ||
    Object.getOwnPropertySymbols(options).length > 0
  ) return undefined;
  let preset = "";
  let source: string | undefined;
  for (const key of Object.getOwnPropertyNames(options)) {
    if (!Object.prototype.propertyIsEnumerable.call(options, key)) {
      return undefined;
    }
    const value: unknown = (options as Record<string, unknown>)[key];
    if (
      key === "preset" && typeof value === "string" &&
      Object.hasOwn(PRESET_OPTIONS, value)
    ) {
      preset = value;
    } else if (key === "source" && withSource) {
      source = simpleOptionsKey(value, false);
      if (source === undefined) return undefined;
    } else {
      return undefined;
    }
  }
  return source === undefined ? preset : `${preset} ${source}`;
}

/** The options that a key of {@link simpleOptionsKey} stands for. */
function optionsOfKey(key: string): ConversionOptions {
  const [preset, source] = key.split(" ");
  const options: ConversionOptions = preset === ""
    ? {}
    : { preset: preset as Preset };
  if (source === undefined) return options;
  return {
    ...options,
    source: source === "" ? {} : { preset: source as Preset },
  };
}

/**
 * Resolves validated options, whose errors name their paths after `prefix`,
 * with the steps that they take (see `steps.ts`).
 */
function resolveProfile(
  options: ConversionOptions,
  prefix: string,
): ResolvedConversionOptions {
  // The options given, as their own enumerable properties, in objects
  // without a prototype: a group given to Object.prototype is none.
  const custom: PresetOptions = Object.assign(
    Object.create(null),
    Object.fromEntries(
      Object.entries(options).filter(([key]) =>
        key !== "preset" && key !== "source"
      ),
    ),
  );
  const preset = ownOption(options, "preset") as Preset | undefined;
  const base = preset === undefined
    ? Object.create(null) as ExpandedOptions
    : registeredPreset(preset, prefix);
  const merged = mergeConversionOptions(base, custom);
  assertCompatibleOptions(merged, preset, custom, prefix);

  return linkSteps({
    transliteration: {
      ...DEFAULT_CONVERSION_OPTIONS.transliteration,
      ...merged.transliteration,
    },
    greek: {
      ...DEFAULT_CONVERSION_OPTIONS.greek,
      ...merged.greek,
    },
    betaCode: {
      ...DEFAULT_CONVERSION_OPTIONS.betaCode,
      ...merged.betaCode,
    },
    text: {
      ...DEFAULT_CONVERSION_OPTIONS.text,
      ...merged.text,
    },
    diacritics: {
      ...DEFAULT_CONVERSION_OPTIONS.diacritics,
      ...merged.diacritics,
    },
  }, STEPS);
}

/**
 * Rejects `longVowels: "circumflex"` with `circumflexAccent: "circumflex"`:
 * `ῆ` would be written `ê̂`, which reads back as `η` without its accent.
 * Rejects `longVowels: "grave-circumflex"` unless accents are removed: `ὲ`
 * would be written `è`, which reads back as `η`. The message of the first
 * names the preset when one of its two values comes from it.
 */
function assertCompatibleOptions(
  merged: ExpandedOptions,
  preset: Preset | undefined,
  custom: PresetOptions,
  prefix: string,
): void {
  const transliteration = merged.transliteration;
  if (
    transliteration?.longVowels === "grave-circumflex" &&
    merged.diacritics?.accents !== "remove"
  ) {
    throw new OptionError(
      `${prefix}transliteration.longVowels "grave-circumflex" requires ` +
        `${prefix}diacritics.accents "remove": the length mark of eta ` +
        "would be written as the grave accent of epsilon.",
      {
        path: `${prefix}diacritics.accents`,
        received: merged.diacritics?.accents ?? "preserve",
        accepted: ["remove"],
      },
    );
  }
  if (
    transliteration?.longVowels !== "circumflex" ||
    transliteration.circumflexAccent !== "circumflex"
  ) return;
  const fromPreset = preset !== undefined &&
    (custom.transliteration?.longVowels !== "circumflex" ||
      custom.transliteration?.circumflexAccent !== "circumflex");
  throw new OptionError(
    `${prefix}transliteration.longVowels "circumflex" cannot be combined ` +
      `with ${prefix}transliteration.circumflexAccent "circumflex"` +
      (fromPreset ? ` (set by preset "${preset}")` : "") +
      ": the length mark and the accent would be written alike.",
    {
      path: `${prefix}transliteration.longVowels`,
      received: "circumflex",
      // `"grave-circumflex"` marks omega with the circumflex too.
      accepted: CONVERSION_OPTION_VALUES.transliteration.longVowels.filter((
        value,
      ) => value !== "circumflex" && value !== "grave-circumflex"),
    },
  );
}

/** The current path of each option `1.0.0-rc.5` knew under another key. */
/**
 * The keys of the character options, which a converter of rc.16 took at the
 * top level of its configuration, or that may be given there by mistake:
 * named at the top level, they point to their path in `characters`.
 */
const CHARACTER_KEYS: readonly string[] = [
  "scope",
  "outOfScope",
  "repertoire",
  "exclude",
  "aliases",
  "custom",
];

const REPLACED_KEYS: Readonly<Record<string, string>> = {
  removeDiacritics: "diacritics.all",
  // The key of a converter's configuration in rc.16.
  outOfScopeBehavior: "characters.outOfScope",
  "orthography.betaCodeCase": "betaCode.case",
  ...Object.fromEntries(
    Object.keys(CONVERSION_OPTION_VALUES.transliteration).map((
      key,
    ) => [`orthography.${key}`, `transliteration.${key}`]),
  ),
  ...Object.fromEntries(
    [
      "sigma",
      "finalSigma",
      "medialBeta",
      "doubleRho",
      "dentalSigma",
      "accentuation",
    ].map((key) => [`orthography.${key}`, `greek.${key}`]),
  ),
  ...Object.fromEntries(
    Object.keys(CONVERSION_OPTION_VALUES.text).map((
      key,
    ) => [`orthography.${key}`, `text.${key}`]),
  ),
  ...Object.fromEntries(
    ["composition", "acute", "questionMark", "anoTeleia"].map((
      key,
    ) => [`unicode.${key}`, `greek.${key}`]),
  ),
};

/**
 * Options removed before 1.0.0, with the reason, named in the error for
 * them. `orthography.betaCodeYot` is the key of `betaCode.yot` in rc.5.
 */
const REMOVED_KEYS: Readonly<Record<string, string>> = {
  "betaCode.yot": "Beta Code writes yot #401, its TLG code",
  "orthography.betaCodeYot": "Beta Code writes yot #401, its TLG code",
  // Its values each bundled several rules, which no one path replaces.
  "orthography.modernDigraphs":
    "use transliteration.muPi, transliteration.nuTau, and " +
    "transliteration.nasalGamma",
};

/** Options whose `diacritics.all` has been expanded into the classes. */
type ExpandedOptions = Omit<PresetOptions, "diacritics"> & {
  diacritics?: DiacriticClassOptions;
};

/** The eight diacritic classes, in the order of the defaults. */
const DIACRITIC_CLASSES: readonly string[] = Object.keys(
  DEFAULT_CONVERSION_OPTIONS.diacritics,
);

/** Each preset's options with `diacritics.all` expanded, filled on first use. */
const EXPANDED_PRESETS = new Map<Preset, ExpandedOptions>();

/**
 * Presets removed before 1.0.0, with what to do instead, named in the error
 * for them.
 */
const REMOVED_PRESETS: Readonly<Record<string, string>> = {
  "sbl-academic":
    "the SBL Handbook defines no academic style for Greek; the defaults write what it wrote, so omit the preset",
  "ala-lc-modern":
    "the ALA-LC table of Modern Greek writes monotonic and polytonic text differently; use ala-lc-modern-monotonic or ala-lc-modern-polytonic",
};

/** Presets renamed before 1.0.0, named in the error for the old name. */
const RENAMED_PRESETS: Readonly<Record<string, string>> = {
  "bnf-core": "bnf-ancient",
};

/** Values renamed before 1.0.0, named in the error for the old value. */
const RENAMED_VALUES: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  "transliteration.eta": { "e-macron": "e", "i-macron": "i" },
  "transliteration.keraia": { bnf: "acute-comma" },
  "greek.kaiAccent": { byzantine: "grave", modern: "contextual" },
  "greek.questionMark": { canonical: "semicolon" },
  "greek.anoTeleia": { canonical: "middle-dot" },
};

function registeredPreset(preset: Preset, prefix = ""): ExpandedOptions {
  const known = EXPANDED_PRESETS.get(preset);
  if (known !== undefined) return known;
  const expanded = mergeConversionOptions(
    Object.create(null),
    registeredOptions(preset, prefix),
  );
  EXPANDED_PRESETS.set(preset, expanded);
  return expanded;
}

const OPTION_GROUPS = [
  "transliteration",
  "greek",
  "betaCode",
  "text",
  "diacritics",
] as const;
/** The keys of a profile, which `source` is. */
const PROFILE_KEYS: readonly string[] = ["preset", ...OPTION_GROUPS];
const TOP_LEVEL_KEYS: readonly string[] = [...PROFILE_KEYS, "source"];
/** The top-level keys where the caller takes character options. */
const TOP_LEVEL_KEYS_WITH_CHARACTERS: readonly string[] = [
  ...TOP_LEVEL_KEYS,
  "characters",
];
/** The top-level names a suggestion is drawn from where character options are taken. */
const SUGGESTED_KEYS_WITH_CHARACTERS: readonly string[] = [
  ...PROFILE_KEYS,
  "characters",
];

/** The groups of `1.0.0-rc.5`, whose keys the error for them names. */
const REPLACED_GROUPS: ReadonlySet<string> = new Set([
  "orthography",
  "unicode",
]);

/**
 * Validates the options of a conversion (`prefix` empty), or its `source`
 * profile (`prefix` `"source."`), which cannot have a `source` of its own.
 */
function validateConversionOptions(
  options: unknown,
  prefix: string,
  takesCharacters = false,
): void {
  if (
    options === null || typeof options !== "object" || Array.isArray(options)
  ) {
    throw new TypeError(
      `Expected ${
        prefix === "" ? "conversion" : prefix.slice(0, -1)
      } options to be an object, received ${typeName(options)}.`,
    );
  }
  // Prepared options, and the copies that spreading makes of them, hold no
  // key: they would read as no option at all (see `prepared_mark.ts`).
  if (hasPreparedMark(options)) {
    // The options of a conversion may be prepared, of this copy: those
    // that reach here are of another.
    throw preparedOptionsError(
      options,
      `${prefix === "" ? "conversion" : prefix.slice(0, -1)} options`,
      undefined,
      prefix === "",
    );
  }
  const keys = prefix === "" ? TOP_LEVEL_KEYS : PROFILE_KEYS;
  for (const [key, value] of Object.entries(options)) {
    if (value === undefined) continue;
    if (keys.includes(key)) continue;
    // The conversion functions of the main entry point take `characters`
    // apart (`mod.ts`), and their callers take character options.
    if (key === "characters") {
      if (prefix === "" && takesCharacters) continue;
      throw charactersRefused(prefix, keys);
    }
    if (
      REPLACED_GROUPS.has(key) && value !== null && typeof value === "object"
    ) {
      // The error is about the first key of the old group, which is what the
      // caller has to move: a key the group had is named with its new path.
      const inner = Object.keys(value as object);
      const first =
        inner.find((name) =>
          Object.hasOwn(REPLACED_KEYS, `${key}.${name}`) ||
          Object.hasOwn(REMOVED_KEYS, `${key}.${name}`)
        ) ?? inner[0];
      throw unknownKey(
        first === undefined ? key : `${key}.${first}`,
        prefix,
        takesCharacters,
      );
    }
    throw unknownKey(key, prefix, takesCharacters);
  }
  for (const group of OPTION_GROUPS) {
    const value = ownOption(options, group);
    if (value === undefined) continue;
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      throw new TypeError(
        `Expected ${prefix}${group} options to be an object, received ${
          typeName(value)
        }.`,
      );
    }
    if (hasPreparedMark(value)) {
      throw preparedOptionsError(value, `${prefix}${group} options`);
    }
    const table = CONVERSION_OPTION_VALUES[group] as Record<
      string,
      readonly string[]
    >;
    for (const [key, choice] of Object.entries(value)) {
      if (choice === undefined) continue;
      const accepted = Object.hasOwn(table, key) ? table[key] : undefined;
      if (accepted === undefined) {
        const removed = REMOVED_KEYS[`${group}.${key}`];
        throw new OptionError(
          `Unknown conversion option: ${prefix}${group}.${key}${
            removed === undefined
              ? didYouMean(prefix, suggestKey(key, group))
              : ` (removed: ${removed})`
          }`,
          {
            path: `${prefix}${group}.${key}`,
            received: undefined,
            accepted: Object.keys(table),
          },
        );
      }
      if (!accepted.includes(choice as string)) {
        const renames = RENAMED_VALUES[`${group}.${key}`];
        const renamed = typeof choice === "string" && renames !== undefined &&
            Object.hasOwn(renames, choice)
          ? renames[choice]
          : undefined;
        throw new OptionError(
          `Invalid value for ${prefix}${group}.${key}: ${
            shownValue(choice)
          }; expected one of ${
            accepted.map((v) => JSON.stringify(v)).join(", ")
          }.${
            renamed === undefined
              ? ""
              : ` ${shownValue(choice)} is now ${JSON.stringify(renamed)}.`
          }`,
          {
            path: `${prefix}${group}.${key}`,
            received: choice,
            accepted,
            ...(renamed === undefined ? {} : { replacement: renamed }),
          },
        );
      }
    }
  }
  const source = ownOption(options, "source");
  if (prefix === "" && source !== undefined) {
    validateConversionOptions(source, "source.", takesCharacters);
  }
}

/**
 * The error for prepared options, or a copy of them, given where `expected`
 * is: its `source`, a group, or the options or the configuration of a
 * converter (`refusal` says why these do not take them). It says what to
 * write instead: the name of the preset, which the mark holds, or the
 * options that were prepared. Where prepared options are taken
 * (`takesPrepared`), the only ones refused are those of another copy of
 * the library, or a wrapper of them, which this copy cannot read.
 *
 * Internal: `converter.ts` refuses them too.
 */
export function preparedOptionsError(
  options: object,
  expected: string,
  refusal = "which stand for all the options of a conversion",
  takesPrepared = false,
): TypeError {
  const preset = (options as { [PREPARED]?: unknown })[PREPARED];
  const instead = typeof preset === "string"
    ? `name the preset instead, as in { preset: ${JSON.stringify(preset)} }`
    : "give the options that were prepared instead";
  return new TypeError(
    Object.getPrototypeOf(options) === Object.prototype
      ? `Expected ${expected}, received a copy of prepared options, ` +
        `which holds none of them: ${instead}.`
      : takesPrepared && preparedProfiles(options) === undefined
      // Prepared by another copy of the library (two versions installed,
      // or one passed to a worker), or wrapped: this copy cannot read them.
      ? `Expected ${expected}, received prepared options of another copy ` +
        `of the library, or a wrapper of them: prepare them with this ` +
        `copy's prepareOptions(), or ${instead}.`
      : `Expected ${expected}, received prepared options, ${refusal}: ` +
        `${instead}.`,
  );
}

function typeName(value: unknown): string {
  return value === null
    ? "null"
    : Array.isArray(value)
    ? "array"
    : typeof value;
}

/**
 * The error for a key outside the option groups: a top-level key, or a key
 * of a group that `1.0.0-rc.5` had. A key the earlier release knew is named
 * with its current path.
 */
function unknownKey(
  key: string,
  prefix: string,
  takesCharacters = false,
): OptionError {
  const replaced = Object.hasOwn(REPLACED_KEYS, key)
    ? REPLACED_KEYS[key]
    : prefix === "" && CHARACTER_KEYS.includes(key)
    ? `characters.${key}`
    : undefined;
  const path = prefix + key;
  // The keys of rc.5 were never accepted in `source`, which is newer: they
  // have no replacement there (docs/stability.md).
  const replacement = prefix === "" ? replaced : undefined;
  const removed = prefix === "" && Object.hasOwn(REMOVED_KEYS, key)
    ? REMOVED_KEYS[key]
    : undefined;
  return new OptionError(
    `Unknown conversion option: ${path}${
      removed !== undefined
        ? ` (removed: ${removed})`
        : replacement === undefined
        ? didYouMean(
          prefix,
          replaced === undefined
            ? suggestKey(key, undefined, prefix === "" && takesCharacters)
            : undefined,
        )
        : Object.hasOwn(REPLACED_KEYS, key)
        ? ` (${path} is now ${replacement})`
        : ` (${path} is a character option: ${replacement})`
    }`,
    {
      path,
      received: undefined,
      accepted: prefix === ""
        ? takesCharacters ? TOP_LEVEL_KEYS_WITH_CHARACTERS : TOP_LEVEL_KEYS
        : PROFILE_KEYS,
      ...(replacement === undefined ? {} : { replacement }),
    },
  );
}

/** The error for `characters` where it is not taken. */
function charactersRefused(
  prefix: string,
  keys: readonly string[],
): OptionError {
  return new OptionError(
    prefix === ""
      ? "Character options are taken by the conversion functions and " +
        'prepareOptions() of "@humanities/greek-conversion" only: not by ' +
        "its ./core and ./document entry points, nor by " +
        "resolveConversionOptions()."
      : `Character options apply to reading and writing alike: give them ` +
        `at the top level of the options, not as ${prefix}characters.`,
    { path: `${prefix}characters`, received: undefined, accepted: keys },
  );
}

/**
 * A name as written with any case and separator, so that `long_vowels`,
 * `LongVowels`, and `longVowels` compare equal, as do `iso843Type2` and
 * `iso-843-type-2`.
 */
function loose(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * The option that an unknown key was likely meant for, as a path from the
 * options: a key of `group` spelled otherwise (`long_vowels` for
 * `longVowels`), a group spelled otherwise (`beta_code`), or the key of
 * another group, or of a group when it was given at the top level
 * (`letterCase` for `text.letterCase`). Undefined when no name matches, or
 * when several groups have it.
 */
function suggestKey(
  key: string,
  group?: string,
  takesCharacters = false,
): string | undefined {
  const wanted = loose(key);
  if (group === undefined) {
    const names = takesCharacters
      ? SUGGESTED_KEYS_WITH_CHARACTERS
      : PROFILE_KEYS;
    const named = names.find((name) => loose(name) === wanted);
    if (named !== undefined) return named;
  }
  const found = OPTION_GROUPS.flatMap((candidate) =>
    Object.keys(CONVERSION_OPTION_VALUES[candidate]).filter((name) =>
      loose(name) === wanted && (candidate !== group || name !== key)
    ).map((name) => `${candidate}.${name}`)
  );
  const own = found.find((path) => path.startsWith(`${group}.`));
  return own ?? (found.length === 1 ? found[0] : undefined);
}

/** The end of a message that suggests an option, if there is one. */
function didYouMean(prefix: string, path: string | undefined): string {
  return path === undefined ? "" : `; did you mean ${prefix}${path}?`;
}

/**
 * Expands `diacritics.all` into the classes not named alongside it, so that
 * the shorthand applies at the level where it is written. A class set to
 * `undefined` is absent: it does not cancel the shorthand.
 */
function expandDiacritics(
  diacritics: DiacriticsOptions | undefined,
): DiacriticClassOptions | undefined {
  if (diacritics === undefined) return undefined;
  // As own properties, as the group itself is read.
  const all = ownOption(diacritics, "all") as DiacriticsOptions["all"];
  // Without the shorthand, the classes are the group itself; the merge
  // copies them and leaves out `all` with the other undefined fields.
  if (all === undefined) return diacritics;
  const classes = diacritics as Record<string, unknown>;
  const expanded: Record<string, unknown> = {};
  for (const key of DIACRITIC_CLASSES) {
    const value = ownOption(classes, key);
    expanded[key] = value === undefined ? all : value;
  }
  return expanded as DiacriticClassOptions;
}

/**
 * Returns whether one character occurrence is inside a bound preset's scope.
 * `context` keeps what the numerals of `document` read for its other
 * occurrences (`isGreekNumeralContext()`).
 */
export function isCharacterInPresetScope(
  preset: Preset,
  character: string,
  document: Document,
  index: number,
  context?: DocumentContext,
): boolean {
  if (
    !ADDITIONAL_LETTERS.has(character as Letter) ||
    !presetChecksLetters(preset)
  ) return true;

  const letter = character as Letter;
  switch (preset) {
    case "ala-lc-ancient":
      if (letter === "digamma" || letter === "archaic-koppa") return true;
      return ALA_LC_NUMERAL_ONLY.has(letter) &&
        isGreekNumeralContext(document, index, context);
    case "ala-lc-modern-monotonic":
    case "ala-lc-modern-polytonic":
      return ALA_LC_NUMERAL_ONLY.has(letter) &&
        isGreekNumeralContext(document, index, context);
    case "perseus":
    case "sbl-general":
      return false;
    // `bnf-ancient` and `tlg-core` check no letter (presetChecksLetters()).
    case "bnf-ancient":
    case "iso-843-type-1":
    case "iso-843-type-2":
    case "tlg-core":
      return true;
  }
}

/**
 * A recognized ISO source character without an established Type 1 or 2
 * mapping, written in a transliteration or read from one: the reader and
 * the writer hold the text to the same scope. A letter of a numeral that
 * `numerals: "decimal"` writes as a number needs none, as ISO's separate
 * numeral table permits: the converter, which knows which numerals are
 * written so, exempts it.
 */
export function presetMappingIssue(
  preset: Preset,
  character: Letter,
  source: Format,
  target: Format,
): "undefined-preset-mapping" | "unresolved-preset-mapping" | undefined {
  // Only ISO 843 reports mappings, as presetChecksLetters() counts on.
  if (
    (preset !== "iso-843-type-1" && preset !== "iso-843-type-2") ||
    (source !== "transliteration" && target !== "transliteration")
  ) {
    return undefined;
  }
  return character === "archaic-koppa"
    ? "unresolved-preset-mapping"
    : character === "stigma" || character === "koppa" ||
        character === "sampi"
    ? "undefined-preset-mapping"
    : undefined;
}

/**
 * The name that prepared options hold, for a preset imported from
 * `./presets` and given in place of its name; `null` for other prepared
 * options, and `undefined` for any other value, one that no question can be
 * asked about included, such as a revoked `Proxy`.
 */
function preparedName(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  try {
    return hasPreparedMark(value)
      ? (value as { [PREPARED]?: unknown })[PREPARED]
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The options of a bundled preset, or an `OptionError` that says what to do
 * instead if it was removed, and names its new name if it was renamed.
 *
 * A preset is named by a string. Any other value is refused, whatever it
 * would give as a string: an array of one name (`["sbl-general"]`, as a
 * query string written `preset[]=sbl-general` gives), a `String` object, or
 * an object whose `toString()` answers a name is not that name, which the
 * tables below, read by their keys, would take it for.
 *
 * Internal: not exported by the package entry points.
 */
export function registeredOptions(
  preset: Preset,
  prefix = "",
): PresetOptions {
  const name: unknown = preset;
  if (typeof name !== "string" || !Object.hasOwn(PRESET_OPTIONS, name)) {
    const removed = typeof name === "string" &&
        Object.hasOwn(REMOVED_PRESETS, name)
      ? REMOVED_PRESETS[name]
      : undefined;
    const renamed = typeof name === "string" &&
        Object.hasOwn(RENAMED_PRESETS, name)
      ? RENAMED_PRESETS[name]
      : undefined;
    const named = preparedName(name);
    throw new OptionError(
      `Unknown conversion preset${
        prefix === "" ? "" : ` for ${prefix}preset`
      }: ${
        named === undefined
          ? shownName(name)
          : `prepared options, which are not its name${
            typeof named === "string"
              ? `: name it instead, as in { preset: ${JSON.stringify(named)} }`
              : ""
          }`
      }${removed === undefined ? "" : ` (removed: ${removed})`}${
        renamed === undefined ? "" : ` (${String(name)} is now ${renamed})`
      }${
        named !== undefined || removed !== undefined || renamed !== undefined
          ? ""
          : presetHint(preset)
      }`,
      {
        path: `${prefix}preset`,
        received: preset,
        accepted: Object.keys(PRESET_OPTIONS),
        ...(renamed === undefined ? {} : { replacement: renamed }),
      },
    );
  }
  return PRESET_OPTIONS[preset];
}

/**
 * The end of the message for an unknown preset: the preset spelled
 * otherwise (`ISO-843-type-2`, `iso843Type2`), or the presets accepted.
 */
function presetHint(preset: unknown): string {
  const names = Object.keys(PRESET_OPTIONS);
  const wanted = typeof preset === "string" ? loose(preset) : undefined;
  const spelled = names.find((name) => loose(name) === wanted);
  return spelled !== undefined
    ? `; did you mean ${JSON.stringify(spelled)}?`
    : `; expected one of ${
      names.map((name) => JSON.stringify(name)).join(", ")
    }.`;
}

/**
 * Merges two levels of options group by group, into new objects. The base
 * (a preset) is already expanded; `diacritics.all` of the overrides is
 * expanded at its own level first, so that the shorthand of one level
 * overrides the classes of the other.
 */
function mergeConversionOptions(
  base: ExpandedOptions,
  overrides: PresetOptions,
): ExpandedOptions {
  // The groups are read as own properties of both: a group given to
  // Object.prototype is none, even where a preset has no such group.
  const group = <K extends keyof PresetOptions>(
    options: PresetOptions,
    key: K,
  ) => ownOption(options, key) as PresetOptions[K];
  const merged: ExpandedOptions = Object.create(null);
  const transliteration = mergeGroup(
    group(base, "transliteration"),
    group(overrides, "transliteration"),
  );
  if (transliteration !== undefined) merged.transliteration = transliteration;
  const greek = mergeGroup(group(base, "greek"), group(overrides, "greek"));
  if (greek !== undefined) merged.greek = greek;
  const betaCode = mergeGroup(
    group(base, "betaCode"),
    group(overrides, "betaCode"),
  );
  if (betaCode !== undefined) merged.betaCode = betaCode;
  const text = mergeGroup(group(base, "text"), group(overrides, "text"));
  if (text !== undefined) merged.text = text;
  const diacritics = mergeGroup(
    group(base, "diacritics") as ExpandedOptions["diacritics"],
    expandDiacritics(group(overrides, "diacritics")),
  );
  if (diacritics !== undefined) merged.diacritics = diacritics;
  return merged;
}

/** A copy of the base with the defined fields of the overrides on top. */
function mergeGroup<T extends object>(
  base: T | undefined,
  overrides: T | undefined,
): T | undefined {
  if (base === undefined && overrides === undefined) return undefined;

  const merged: Record<string, unknown> = { ...base };
  if (overrides !== undefined) {
    for (const key of Object.keys(overrides)) {
      const value = (overrides as Record<string, unknown>)[key];
      if (value !== undefined) merged[key] = value;
    }
  }
  return merged as T;
}
