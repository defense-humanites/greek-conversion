import assert from "node:assert/strict";
import { test } from "node:test";
import { draftNotes, notesFaults } from "../scripts/release_notes.ts";

const BLOB = "https://github.com/defense-humanites/greek-conversion/blob/main";

test("a draft has one line per paragraph and per list item", () => {
  const section = [
    "A correction of the presets, which",
    "a user found.",
    "",
    "### Fixed",
    "",
    "- **A name.** Its details, on `options:",
    '  "value"`, and more (#1,',
    "  #2).",
    "  - An item inside it, wrapped",
    "    too.",
    "- Another, whose marks come",
    "  220) comes before the others, so that",
    "  they follow.",
    "",
    "  A second paragraph of it, also",
    "  wrapped.",
    "",
    "1. First,",
    "   wrapped.",
    "2. Second.",
    "",
    "| a | b |",
    "| --- | --- |",
    "| c | d |",
    "",
    "```ts",
    "const a = 1;",
    "const b = 2; // [not](a/link.md)",
    "```",
  ].join("\n");
  const draft = draftNotes(section);
  assert.equal(
    draft,
    [
      "A correction of the presets, which a user found.",
      "",
      "### Fixed",
      "",
      '- **A name.** Its details, on `options: "value"`, and more (#1, #2).',
      "  - An item inside it, wrapped too.",
      "- Another, whose marks come 220) comes before the others, so that " +
      "they follow.",
      "",
      "  A second paragraph of it, also wrapped.",
      "",
      "1. First, wrapped.",
      "2. Second.",
      "",
      "| a | b |",
      "| --- | --- |",
      "| c | d |",
      "",
      "```ts",
      "const a = 1;",
      "const b = 2; // [not](a/link.md)",
      "```",
    ].join("\n"),
  );
  assert.deepEqual(notesFaults(draft), []);
  assert.equal(draftNotes(draft), draft);
});

test("a draft writes the links of the CHANGELOG in full", () => {
  assert.equal(
    draftNotes(
      "The [guarantees](docs/guarantees.md#exceptions), the [long\n" +
        "guide](./MIGRATION.md), [npm](https://www.npmjs.com/), and the\n" +
        "code `[a](b.md)`.\n\n[stability]: docs/stability.md",
    ),
    `The [guarantees](${BLOB}/docs/guarantees.md#exceptions), the [long ` +
      `guide](${BLOB}/MIGRATION.md), [npm](https://www.npmjs.com/), and the ` +
      `code \`[a](b.md)\`.\n\n[stability]: ${BLOB}/docs/stability.md`,
  );
});

test("the notes are refused with a relative link, at its line", () => {
  const faults = notesFaults(
    "A summary.\n\n- **An entry.** See the [guarantees](docs/guarantees.md)" +
      " and the [site](https://greek-conversion.humanites.fr/).\n",
  );
  assert.equal(faults.length, 1);
  assert.match(faults[0], /^line 3: .*docs\/guarantees\.md/);
  assert.deepEqual(notesFaults("Not a link: `[a](b.md)`, [c](#d)."), []);
});

test("the notes are refused with a line that goes on, at that line", () => {
  const faults = notesFaults(
    [
      "A summary that is",
      "wrapped.",
      "",
      "### Fixed",
      "- An entry, right under its heading,",
      "  wrapped.",
      "- Another.",
      "",
      "| a | b |",
      "| --- | --- |",
      "a line under a table",
    ].join("\n"),
  );
  assert.deepEqual(
    faults.map((fault) => fault.match(/^line \d+/)?.[0]),
    ["line 2", "line 6", "line 11"],
  );
});
