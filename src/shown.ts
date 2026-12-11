/**
 * Values as the messages of errors show them.
 *
 * Internal: not exported by the package entry points.
 */

/** The longest JSON that a message shows for a value other than a string. */
const LONGEST = 200;

/**
 * A value as the message of an error shows it: as JSON, as the values of
 * options are written, but a number as it is written, since JSON writes
 * `NaN` and the infinities as `null`; and a value that JSON does not write
 * (a symbol, a function, a `bigint`, an object that refers to itself, a
 * `toJSON()` that throws or answers nothing), or a value other than a
 * string whose JSON is longer than a message should be, as what it is:
 * `a symbol`, `a function`, `a bigint`, `an object`; `undefined` as itself.
 * It never throws.
 */
export function shownValue(value: unknown): string {
  if (typeof value === "number") return String(value);
  let shown: string | undefined;
  try {
    shown = JSON.stringify(value);
  } catch {
    // A `bigint`, a cycle, a getter or a `toJSON()` that throws.
  }
  if (
    shown !== undefined &&
    (typeof value === "string" || shown.length <= LONGEST)
  ) {
    return shown;
  }
  const kind = typeof value;
  return kind === "undefined"
    ? kind
    : `${kind === "object" ? "an" : "a"} ${kind}`;
}

/**
 * A value given for a name (a preset, a format), as the message of its
 * error shows it: a string as it is, as the names are written; any other
 * value as {@link shownValue} shows it, followed by what it is not.
 */
export function shownName(value: unknown): string {
  return typeof value === "string"
    ? value
    : `${shownValue(value)}, which is not a string`;
}
