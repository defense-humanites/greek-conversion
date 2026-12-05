/**
 * Checks the release notes of the version in `package.json`:
 * `release-notes/v<version>.md` exists, and ends with the comparison link of
 * that version in `CHANGELOG.md`, which the publish workflow gives as the
 * body of the version's GitHub release. `npm run release:prepare` drafts it.
 *
 * Run with `node scripts/check_release_notes.ts`.
 */
import { readFile } from "node:fs/promises";

const ROOT = new URL("../", import.meta.url);
const read = (path: string) => readFile(new URL(path, ROOT), "utf8");

const { version } = JSON.parse(await read("package.json"));
const path = `release-notes/v${version}.md`;
const notes = await read(path).catch(() => {
  throw new Error(
    `${path} is missing: the publish workflow gives it as the body of the ` +
      `GitHub release of v${version} (npm run release:prepare drafts it).`,
  );
});

const changelog = await read("CHANGELOG.md");
const link = changelog.match(
  new RegExp(`^\\[${version.replaceAll(".", "\\.")}\\]: (\\S+)$`, "m"),
);
if (link === null) {
  throw new Error(`CHANGELOG.md has no comparison link for ${version}.`);
}
const last = notes.trimEnd().split("\n").at(-1);
if (last !== `**Full changelog**: ${link[1]}`) {
  throw new Error(
    `${path} must end with "**Full changelog**: ${link[1]}", the ` +
      `comparison link of CHANGELOG.md.`,
  );
}
if (notes.includes("\r")) {
  throw new Error(`${path} has carriage returns.`);
}

console.log(`The release notes of ${version} end with its comparison link.`);
