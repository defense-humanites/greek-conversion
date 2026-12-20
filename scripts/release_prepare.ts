/**
 * Prepares the release commit of a version (RELEASING.md, step 1): the
 * version in `package.json` and `package-lock.json` (through `npm version`),
 * `jsr.json`, and `CITATION.cff`; the `Unreleased` section of
 * `CHANGELOG.md`, dated, and its comparison link; the version that the
 * installation section of `MIGRATION.md` names; and a draft of the release
 * notes, `release-notes/v<version>.md`, made of the CHANGELOG's section, with
 * one line per paragraph and per list item and its links in full
 * (`release_notes.ts`), and the comparison link. The paragraph that opens the
 * CHANGELOG's section, and the notes themselves, are then written by hand.
 *
 * Run with `npm run release:prepare -- <version> [--date YYYY-MM-DD]`.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { draftNotes } from "./release_notes.ts";

const ROOT = new URL("../", import.meta.url);
const read = (path: string) => readFile(new URL(path, ROOT), "utf8");
const write = (path: string, text: string) =>
  writeFile(new URL(path, ROOT), text);

const args = process.argv.slice(2);
const dateAt = args.indexOf("--date");
const date = dateAt === -1
  ? new Date().toISOString().slice(0, 10)
  : args.splice(dateAt, 2)[1];
const [version] = args;
const VERSION =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(beta|rc)\.(0|[1-9]\d*))?$/;
if (version === undefined || args.length !== 1 || !VERSION.test(version)) {
  throw new Error(
    "Usage: npm run release:prepare -- <version> [--date YYYY-MM-DD]",
  );
}
if (
  date === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
  Number.isNaN(Date.parse(`${date}T00:00:00Z`)) ||
  new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date
) {
  throw new Error(`Invalid date: ${date}`);
}

/** The order of two versions: negative when `a` comes before `b`. */
function compare(a: string, b: string): number {
  const [, ...x] = a.match(VERSION)!;
  const [, ...y] = b.match(VERSION)!;
  for (const i of [0, 1, 2]) {
    if (Number(x[i]) !== Number(y[i])) return Number(x[i]) - Number(y[i]);
  }
  // A pre-release comes before its version; a beta before a candidate.
  const rank = (kind?: string) => kind === "beta" ? 0 : kind === "rc" ? 1 : 2;
  if (rank(x[3]) !== rank(y[3])) return rank(x[3]) - rank(y[3]);
  return Number(x[4] ?? 0) - Number(y[4] ?? 0);
}

const previous: string = JSON.parse(await read("package.json")).version;
if (compare(version, previous) <= 0) {
  throw new Error(`${version} does not come after ${previous}.`);
}

const changelog = await read("CHANGELOG.md");
const heading = "## [Unreleased]";
if (!changelog.includes(`\n${heading}\n`)) {
  throw new Error(`CHANGELOG.md has no "${heading}" section to release.`);
}
const unreleasedLink = new RegExp(
  `^\\[Unreleased\\]: (https://github\\.com/[^/]+/[^/]+)/compare/v${
    previous.replaceAll(".", "\\.")
  }\\.\\.\\.HEAD$`,
  "m",
);
const link = changelog.match(unreleasedLink);
if (link === null) {
  throw new Error(
    `CHANGELOG.md has no comparison link "[Unreleased]: …/compare/` +
      `v${previous}...HEAD".`,
  );
}
const comparison = `${link[1]}/compare/v${previous}...v${version}`;
const released = changelog
  .replace(`\n${heading}\n`, `\n## [${version}] - ${date}\n`)
  .replace(unreleasedLink, `[${version}]: ${comparison}`);

// The section, for the draft of the notes: from its heading to the next.
const start = released.indexOf(`\n## [${version}]`);
const next = released.indexOf("\n## [", start + 1);
const section = released
  .slice(released.indexOf("\n", start + 1) + 1, next)
  .trim();

const migration = await read("MIGRATION.md");
const installation = migration.indexOf("\n## Installation\n");
const afterInstallation = migration.indexOf("\n## ", installation + 1);
if (installation === -1 || afterInstallation === -1) {
  throw new Error("MIGRATION.md has no installation section.");
}
const named = migration
  .slice(installation, afterInstallation)
  .replaceAll(previous, version);

const jsr = await read("jsr.json");
const citation = await read("CITATION.cff");
if (!jsr.includes(`"version": "${previous}"`)) {
  throw new Error(`jsr.json does not have ${previous}.`);
}
if (!/^version: .+$/m.test(citation)) {
  throw new Error("CITATION.cff has no version.");
}

const notes = `release-notes/v${version}.md`;
if (existsSync(new URL(notes, ROOT))) {
  throw new Error(`${notes} exists already.`);
}

execFileSync("npm", ["version", "--no-git-tag-version", version], {
  cwd: ROOT,
  stdio: "inherit",
});
await write(
  "jsr.json",
  jsr.replace(`"version": "${previous}"`, `"version": "${version}"`),
);
await write(
  "CITATION.cff",
  citation.replace(/^version: .+$/m, `version: ${version}`),
);
await write("CHANGELOG.md", released);
await write(
  "MIGRATION.md",
  migration.slice(0, installation) + named +
    migration.slice(afterInstallation),
);
await write(
  notes,
  `${draftNotes(section)}\n\n**Full changelog**: ${comparison}\n`,
);

// The section describes the release candidates of 1.0.0: a version that it
// did not name, or a stable one, needs it rewritten by hand.
if (named === migration.slice(installation, afterInstallation)) {
  console.warn(
    `MIGRATION.md: the installation section does not name ${previous}; ` +
      "update it by hand.",
  );
} else if (!version.includes("-") && previous.includes("-")) {
  console.warn(
    `MIGRATION.md: the installation section names ${version} now, as a ` +
      "pre-release; rewrite it for a stable version.",
  );
}
console.log(
  `Prepared ${version} (${date}), after ${previous}. Write the paragraph ` +
    `that opens its CHANGELOG section, and ${notes} from the draft there; ` +
    "then run npm run docs:bundles and the checks (RELEASING.md, step 2).",
);
