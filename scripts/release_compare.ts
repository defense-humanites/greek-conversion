/**
 * Moves the comparison with the previous release to a published version
 * (RELEASING.md, step 9): `greek-conversion-previous` in `package.json`
 * and `package-lock.json`, for that alias alone, with the registry's
 * integrity; `MEANT` in `tests/meant.ts`, whose changes the version holds;
 * `RENAMED_PRESETS`, `RENAMED_VALUES`, and `REMOVED_OPTIONS` in
 * `tests/differential.ts`, whose names and options it has; and the `bench:ab` examples of `CONTRIBUTING.md`. Any other
 * adaptation of the options given to the reference is removed by hand.
 *
 * Run with `npm run release:compare -- <version>`, then `npm ci`.
 */
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";

const ROOT = new URL("../", import.meta.url);
const read = (path: string) => readFile(new URL(path, ROOT), "utf8");
const write = (path: string, text: string) =>
  writeFile(new URL(path, ROOT), text);
const PACKAGE = "@humanities/greek-conversion";

const [version, ...rest] = process.argv.slice(2);
if (
  version === undefined || rest.length > 0 ||
  !/^\d+\.\d+\.\d+(-(beta|rc)\.\d+)?$/.test(version)
) {
  throw new Error("Usage: npm run release:compare -- <version>");
}

const integrity = execFileSync(
  "npm",
  ["view", `${PACKAGE}@${version}`, "dist.integrity"],
  { cwd: ROOT, encoding: "utf8" },
).trim();
if (!integrity.startsWith("sha512-")) {
  throw new Error(`npm has no ${PACKAGE}@${version}.`);
}

/**
 * The text of `path`, with each pattern replaced (every match for a global
 * one), or an error naming the file and the pattern not found.
 */
async function replaced(
  path: string,
  pairs: readonly (readonly [RegExp, string])[],
): Promise<readonly [string, string]> {
  let text = await read(path);
  for (const [pattern, replacement] of pairs) {
    pattern.lastIndex = 0;
    if (!pattern.test(text)) throw new Error(`${path}: ${pattern} not found.`);
    text = text.replace(pattern, replacement);
  }
  return [path, text];
}

const alias =
  /"greek-conversion-previous": "npm:@humanities\/greek-conversion@[^"]+"/;
const aliased = `"greek-conversion-previous": "npm:${PACKAGE}@${version}"`;
// Every file is read and changed before any is written: a pattern not
// found leaves the tree as it was.
const files = await Promise.all([
  replaced("package.json", [[alias, aliased]]),
  replaced("package-lock.json", [
    [alias, aliased],
    [
      /("node_modules\/greek-conversion-previous": \{\n\s+"name": "@humanities\/greek-conversion",\n\s+"version": )"[^"]+",\n(\s+"resolved": )"[^"]+",\n(\s+"integrity": )"[^"]+"/,
      `$1"${version}",\n$2"https://registry.npmjs.org/${PACKAGE}/-/greek-conversion-${version}.tgz",\n$3"${integrity}"`,
    ],
  ]),
  replaced("tests/meant.ts", [
    [
      /^export const MEANT: readonly MeantChange\[\] = \[(?:\];|[\s\S]*?^\];)$/m,
      "export const MEANT: readonly MeantChange[] = [];",
    ],
  ]),
  replaced("tests/differential.ts", [
    [/^(const RENAMED_PRESETS: [^=]+= )\{[\s\S]*?\};$/m, "$1{};"],
    [
      /^(const RENAMED_VALUES: Readonly<\n[^\n]+\n> = )\{[\s\S]*?\};$/m,
      "$1{};",
    ],
    [/^(const REMOVED_OPTIONS: [^=]+= )\{[\s\S]*?\};$/m, "$1{};"],
  ]),
  replaced("CONTRIBUTING.md", [
    [/(npm run bench:ab -- [^\n]*?)v\d\S* \./g, `$1v${version} .`],
  ]),
]);
for (const [path, text] of files) await write(path, text);

console.log(
  `The comparison is now with ${version}. Run npm ci, remove any other ` +
    "adaptation of the options given to the reference, then the checks.",
);
