import {
  CONVERSION_OPTION_VALUES,
  OptionError,
  resolveConversionOptions,
} from "../../src/mod.ts";
import type { Format, Preset, StyleOptions } from "../../src/mod.ts";
import { OPTION_RELEVANCE } from "./option_relevance.ts";

/** A field of `StyleOptions` that holds options. */
export type OptionGroup = Exclude<
  keyof StyleOptions,
  "preset" | "source" | "characters"
>;

/** One conversion option, as the playground offers it. */
export interface OptionEntry {
  group: OptionGroup;
  key: string;
  /** A name for people: "Long vowels", not `longVowels`. */
  label: string;
  values: readonly string[];
}

/** One option set to one value. */
export interface OptionSetting {
  group: OptionGroup;
  key: string;
  value: string;
}

export const GROUP_NAMES: Readonly<Record<OptionGroup, string>> = {
  transliteration: "Transliteration",
  greek: "Greek",
  betaCode: "Beta Code",
  text: "Text",
  diacritics: "Diacritics",
};

/** Names that the key alone does not give well. */
const LABELS: Readonly<Record<string, string>> = {
  "transliteration.muPi": "Mu pi",
  "transliteration.nuTau": "Nu tau",
  "greek.questionMark": "Question mark",
  "greek.anoTeleia": "Ano teleia",
  "betaCode.case": "Beta Code case",
  "diacritics.all": "All diacritics",
};

/** `longVowels` gives "Long vowels". */
function humanize(key: string): string {
  const words = key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Every option, in the order of the library's table. */
export const OPTION_ENTRIES: readonly OptionEntry[] = Object.entries(
  CONVERSION_OPTION_VALUES,
).flatMap(([group, table]) =>
  Object.entries(table as Record<string, readonly string[]>).map((
    [key, values],
  ) => ({
    group: group as OptionGroup,
    key,
    label: LABELS[`${group}.${key}`] ?? humanize(key),
    values,
  }))
);

/** Whether another group has an option of the same name. */
export function isAmbiguous(entry: OptionEntry): boolean {
  return OPTION_ENTRIES.some((other) =>
    other.label === entry.label && other.group !== entry.group
  );
}

export function findEntry(
  group: string,
  key: string,
): OptionEntry | undefined {
  return OPTION_ENTRIES.find((entry) =>
    entry.group === group && entry.key === key
  );
}

/**
 * Whether an option acts on a conversion: whether one of its values changes
 * the result of the probe texts (`scripts/generate_option_relevance.ts`).
 * Options govern reading as well as writing, so an option of the target
 * format may also act on reading the source, or on nothing at all when
 * both sides share a format.
 */
export function actsOn(
  entry: Pick<OptionEntry, "group" | "key">,
  from: Format,
  to: Format,
): boolean {
  return OPTION_RELEVANCE[`${entry.group}.${entry.key}`]?.includes(
    `${from}>${to}`,
  ) ?? false;
}

/** The options set in `options`, in the order of `OPTION_ENTRIES`. */
export function settingsOf(options: StyleOptions): OptionSetting[] {
  return OPTION_ENTRIES.flatMap(({ group, key }) => {
    const value = (options[group] as Record<string, unknown> | undefined)
      ?.[key];
    return typeof value === "string" ? [{ group, key, value }] : [];
  });
}

/** `options` with one option set, or removed when `value` is undefined. */
export function withSetting(
  options: StyleOptions,
  group: OptionGroup,
  key: string,
  value: string | undefined,
): StyleOptions {
  const fields = { ...(options[group] as Record<string, string> | undefined) };
  if (value === undefined) delete fields[key];
  else fields[key] = value;
  const next: StyleOptions = { ...options };
  if (Object.keys(fields).length) {
    (next as Record<string, unknown>)[group] = fields;
  } else {
    delete next[group];
  }
  return next;
}

/**
 * The settings that `options` require besides, as
 * `resolveConversionOptions()` names them: one value of another option,
 * without which a value does not combine (`longVowels: "grave-circumflex"`
 * requires `diacritics.accents: "remove"`).
 */
export function requiredSettings(
  options: StyleOptions,
): OptionSetting[] {
  const required: OptionSetting[] = [];
  let current = options;
  for (const _ of OPTION_ENTRIES) {
    try {
      resolveConversionOptions(current);
      return required;
    } catch (error) {
      if (!(error instanceof OptionError) || error.accepted.length !== 1) {
        return required;
      }
      const entry = OPTION_ENTRIES.find(({ group, key }) =>
        `${group}.${key}` === error.path
      );
      if (entry === undefined) return required;
      const value = error.accepted[0];
      required.push({ group: entry.group, key: entry.key, value });
      current = withSetting(current, entry.group, entry.key, value);
    }
  }
  return required;
}

/** `options` with the settings of `settings`. */
export function withSettings(
  options: StyleOptions,
  settings: readonly OptionSetting[],
): StyleOptions {
  return settings.reduce(
    (next, { group, key, value }) => withSetting(next, group, key, value),
    options,
  );
}

/**
 * The current spelling of a value that the library renamed, as its error
 * names it (`replacement`, as for `keraia: "bnf"`, now `"acute-comma"`), or
 * undefined.
 */
function renamedValue(
  group: OptionGroup,
  key: string,
  value: string,
): string | undefined {
  try {
    resolveConversionOptions({ [group]: { [key]: value } } as StyleOptions);
  } catch (error) {
    if (error instanceof OptionError) return error.replacement;
  }
  return undefined;
}

/**
 * Keeps the known options of a parsed value and drops anything else. A value
 * that the library renamed is read by its new spelling, so that a link
 * shared before the rename keeps the setting.
 */
export function knownOptions(value: unknown): StyleOptions {
  let options: StyleOptions = {};
  if (typeof value !== "object" || value === null) return options;
  for (const { group, key, values } of OPTION_ENTRIES) {
    const field = (value as Record<string, unknown>)[group];
    const given = typeof field === "object" && field !== null
      ? (field as Record<string, unknown>)[key]
      : undefined;
    if (typeof given !== "string") continue;
    const setting = values.includes(given)
      ? given
      : renamedValue(group, key, given);
    if (setting !== undefined && values.includes(setting)) {
      options = withSetting(options, group, key, setting);
    }
  }
  return options;
}

/** Whether two sets of options set the same values. */
export function sameOptions(
  a: StyleOptions,
  b: StyleOptions,
): boolean {
  const key = (options: StyleOptions) => JSON.stringify(settingsOf(options));
  return key(a) === key(b);
}

/**
 * The value a standard, or the library's defaults, gives an option, when
 * the resolved options carry it; `diacritics.all` is only an input.
 */
export function standardValue(
  preset: Preset | "",
  group: OptionGroup,
  key: string,
): string | undefined {
  const resolved = resolveConversionOptions(preset ? { preset } : {});
  const value = (resolved[group] as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

/**
 * Entries whose label, key, or group contains `query`, ignoring case. Within
 * a group, those whose name starts with it come first: "eta" puts Eta
 * before Beta.
 */
export function matchEntries(
  entries: readonly OptionEntry[],
  query: string,
): OptionEntry[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...entries];
  const found = entries.filter(({ group, key, label }) =>
    [label, key, GROUP_NAMES[group]].some((text) =>
      text.toLowerCase().includes(needle)
    )
  );
  const groups = [...new Set(found.map(({ group }) => group))];
  const starts = (entry: OptionEntry) =>
    entry.label.toLowerCase().startsWith(needle) ? 0 : 1;
  return groups.flatMap((group) =>
    found.filter((entry) => entry.group === group)
      .sort((a, b) => starts(a) - starts(b))
  );
}
