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

test("a numbered list keeps its items, and a number its sentence", () => {
  const list = [
    "1. First.",
    "   - A detail.",
    "2. Second.",
    "",
    "   | a | b |",
    "   | --- | --- |",
    "3. Third, published in",
    "   1986. This is it.",
    "",
    "A paragraph whose marks come",
    "220) comes before.",
    "",
    "### A list that starts at 4",
    "4. Fourth.",
    "5. Fifth.",
  ];
  assert.equal(
    draftNotes(list.join("\n")),
    [
      ...list.slice(0, 6),
      "3. Third, published in 1986. This is it.",
      "",
      "A paragraph whose marks come 220) comes before.",
      ...list.slice(11),
    ].join("\n"),
  );
  assert.deepEqual(
    notesFaults(list.join("\n")).map((fault) => fault.match(/^line \d+/)?.[0]),
    ["line 8", "line 11"],
  );
});

test("what needs its lines keeps them", () => {
  const notes = [
    "> [!NOTE]",
    "> An alert.",
    ">",
    "> Its second paragraph.",
    "",
    "<details>",
    "<summary>More</summary>",
    "",
    "Text.[^1]",
    "",
    "</details>",
    "",
    "[a]: https://example.org/a",
    "[b]: https://example.org/b",
    "[^1]: The note.",
    "",
    "- ```ts",
    "  const a = 1;",
    "  const b = [a](a);",
    "  ```",
    "- ~~~",
    "  ```",
    "  [a](a)",
    "  ~~~",
  ].join("\n");
  assert.deepEqual(notesFaults(notes), []);
  assert.equal(draftNotes(notes), notes);
});

test("code hides its own links, and no other", () => {
  const shown = (notes: string) =>
    notesFaults(notes).map((fault) =>
      fault.match(/^line (\d+): the relative link (\S+)/)?.slice(1).join(" ")
    );
  // A span of one line, of two, with a backtick inside, after an escaped one.
  assert.deepEqual(shown("`[a](a.md)` ``[b](b.md) ` [c](c.md)``"), []);
  assert.deepEqual(shown("\\`[a](a.md)\\`"), ["1 a.md"]);
  assert.deepEqual(shown("- `[a](a.md)\n  [b](b.md)`").filter(Boolean), []);
  // A backtick alone in an item hides nothing of the next.
  assert.deepEqual(shown("- A ` here.\n- [a](a.md) and `b`."), ["2 a.md"]);
  // Three backticks closed on their line open no block; a block ends.
  assert.deepEqual(shown("``` a ``` is code.\n\n[a](a.md)"), ["3 a.md"]);
  assert.deepEqual(shown("```\n[a](a.md)\n```\n\n[b](b.md)"), ["5 b.md"]);
  // The other forms of a link.
  assert.deepEqual(
    shown('[a](<a.md> "title")\n\n[b]: b.md\n<a href="c.md">c</a>'),
    ["1 a.md", "3 b.md", "4 c.md"],
  );
  assert.deepEqual(shown("\\[a\\](a.md), [b](mailto:b@example.org)"), []);
});

test("a wrapped line that starts with a tag or a bracket is joined", () => {
  const wrapped =
    "- See\n  <https://example.org/> for\n  <kbd>Ctrl</kbd>, and\n  [a]: https://b.";
  assert.equal(
    draftNotes(wrapped),
    "- See <https://example.org/> for <kbd>Ctrl</kbd>, and [a]: https://b.",
  );
  assert.equal(notesFaults(wrapped).length, 3);
});
