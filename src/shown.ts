/**
 * Values as the messages of errors show them.
 *
 * Internal: not exported by the package entry points.
 */

/**
 * A value as the message of an error shows it: as JSON, as the values of
 * options are written, but a number as it is written, since JSON writes
 * `NaN` and the infinities as `null`; and a value that JSON does not write
 * (a symbol, a function, a `bigint`, an object that refers to itself, a
 * `toJSON()` that throws or answers nothing) as what it is: `a symbol`,
 * `a bigint`, `an object`, `undefined`. It never throws.
 */
export function shownValue(value: unknown): string {
  if (typeof value === "number") return String(value);
  let shown: string | undefined;
  try {
    shown = JSON.stringify(value);
  } catch {
    // A `bigint`, a cycle, a getter or a `toJSON()` that throws.
  }
  if (shown !== undefined) return shown;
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
