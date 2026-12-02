/**
 * Compares JavaScript runtimes on the working tree: Node.js and Bun, for
 * instance. Two runtimes cannot be measured in one process, as versions are
 * by `bench/ab.ts`; each case of `bench/ab.ts` is run under each runtime in
 * turn, the order rotated from one pass to the next, so that the noise of
 * the machine falls on them alike, and the median of the passes is printed.
 *
 *   npm run bench:runtimes -- [options] <runtime> <runtime>...
 *
 *   --passes <n>   passes over the cases (5)
 *   --rounds <n>   rounds of measures of each case in a pass (60)
 *
 * A runtime is a command on the `PATH` or the path to one, which runs
 * `bench/ab.ts` as Node.js does: `npm run bench:runtimes -- node bun`. The
 * first runtime is the reference of the ratios. On a noisy machine, one
 * measure varies by 20 % or more from one pass to the next: the range of the
 * passes, printed for each runtime, tells how far to trust a ratio.
 *
 * @module
 */
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    passes: { type: "string", default: "5" },
    rounds: { type: "string", default: "60" },
  },
});
const passes = Number(values.passes);
if (
  positionals.length < 2 || !Number.isInteger(passes) || passes < 1 ||
  !/^[1-9]\d*$/.test(values.rounds)
) {
  console.error(
    "Usage: npm run bench:runtimes -- [--passes n] [--rounds n] <runtime> <runtime>...",
  );
  process.exit(2);
}

const ROOT = resolve(import.meta.dirname, "..");

/** The cases: a mode of `bench/ab.ts` and its formats. */
const CASES: readonly (readonly [mode: string, from: string, to: string])[] = [
  ["long", "greek", "transliteration"],
  ["long", "greek", "beta-code"],
  ["long", "beta-code", "greek"],
  ["long", "transliteration", "greek"],
  ["detailed", "greek", "transliteration"],
  ["short", "greek", "transliteration"],
  ["short", "transliteration", "greek"],
  ["word", "greek", "transliteration"],
  ["word", "greek", "beta-code"],
  ["parse", "transliteration", "transliteration"],
];

/** The median of `bench/ab.ts` for one case under one runtime, in µs. */
function measure(
  runtime: string,
  [mode, from, to]: readonly [string, string, string],
): number {
  const output = execFileSync(
    runtime,
    [
      "bench/ab.ts",
      "--mode",
      mode,
      "--from",
      from,
      "--to",
      to,
      "--rounds",
      values.rounds,
      ".",
    ],
    { cwd: ROOT, encoding: "utf8" },
  );
  const match = /^\s+\.\s+([\d.]+) µs/m.exec(output);
  if (match === null) {
    throw new Error(`No measure in the output of ${runtime}:\n${output}`);
  }
  return Number(match[1]);
}

function median(list: readonly number[]): number {
  const sorted = [...list].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function format(microseconds: number): string {
  return microseconds >= 1000
    ? `${(microseconds / 1000).toFixed(2)} ms`
    : `${microseconds.toFixed(2)} µs`;
}

// times[case][runtime]: the measure of each pass.
const times = CASES.map(() => positionals.map((): number[] => []));
for (let pass = 0; pass < passes; pass++) {
  for (let index = 0; index < CASES.length; index++) {
    for (let step = 0; step < positionals.length; step++) {
      const runtime = (pass + step) % positionals.length;
      times[index][runtime].push(measure(positionals[runtime], CASES[index]));
    }
  }
  console.error(`pass ${pass + 1} of ${passes}`);
}

console.log(
  `Median of ${passes} passes of ${values.rounds} rounds; range of the passes in brackets\n`,
);
console.log(
  `| Case | ${
    positionals.map((runtime, index) =>
      index === 0 ? runtime : `${runtime} | ratio`
    ).join(" | ")
  } |`,
);
console.log(
  `| --- |${
    positionals.map((_, index) => index === 0 ? " --- |" : " --- | --- |").join(
      "",
    )
  }`,
);
for (let index = 0; index < CASES.length; index++) {
  const [mode, from, to] = CASES[index];
  const reference = median(times[index][0]);
  const cells = times[index].map((list, runtime) => {
    const value = median(list);
    const cell = `${format(value)} (${format(Math.min(...list))}–${
      format(Math.max(...list))
    })`;
    return runtime === 0 ? cell : `${cell} | ${(value / reference).toFixed(2)}`;
  });
  console.log(`| ${mode}, ${from} → ${to} | ${cells.join(" | ")} |`);
}
