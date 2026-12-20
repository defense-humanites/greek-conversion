/**
 * Checks the release notes of the version in `package.json`:
 * `release-notes/v<version>.md`, which the publish workflow gives as the
 * body of the version's GitHub release, exists, and ends with the comparison
 * link of that version in `CHANGELOG.md`. `npm run release:prepare` drafts
 * it. Checks then every file of `release-notes/`, whose corrections the
 * workflow *Release notes* publishes, for what the body of a release would
 * show wrong (`release_notes.ts`): a relative link, and a line that goes on
 * with the paragraph, the list item, or the table before it.
 *
 * Run with `node scripts/check_release_notes.ts`.
 */
import { readdir, readFile } from "node:fs/promises";
import { notesFaults } from "./release_notes.ts";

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

/** The faults shown for a file: text pasted from the CHANGELOG has many. */
const SHOWN = 10;
const files = (await readdir(new URL("release-notes/", ROOT)))
  .filter((name) => name.endsWith(".md"))
  .map((name) => `release-notes/${name}`)
  .sort();
for (const file of files) {
  const text = await read(file);
  if (text.includes("\r")) {
    throw new Error(`${file} has carriage returns.`);
  }
  const faults = notesFaults(text);
  if (faults.length > 0) {
    const more = faults.length - SHOWN;
    throw new Error(
      [
        `${file}, the body of a GitHub release (RELEASING.md, "The release ` +
        'notes"):',
        ...faults.slice(0, SHOWN),
        ...(more > 0 ? [`and ${more} more`] : []),
      ].join("\n  "),
    );
  }
}

console.log(
  `The release notes of ${version} end with its comparison link; the ` +
    `${files.length} files of release notes have one line per paragraph ` +
    "and links in full.",
);
