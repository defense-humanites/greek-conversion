/**
 * The format of the release notes (`release-notes/v<version>.md`), which the
 * publish workflow gives as they are as the body of a GitHub release
 * (RELEASING.md, "The release notes"). GitHub renders that body as a comment
 * of the release's page: it breaks a paragraph at each of its lines, and
 * resolves a relative link against that page, where nothing answers.
 *
 * `release_prepare.ts` drafts the notes with it, and `check_release_notes.ts`
 * checks them.
 */

/** Where the links of the notes to a file of the repository lead. */
const BLOB = "https://github.com/defense-humanites/greek-conversion/blob/main/";

/**
 * The target of an inline link, of a link definition (not of a footnote), or
 * of an attribute of HTML.
 */
const LINK_TARGET =
  /((?<!\\)\]\(\s*<?|^ {0,3}\[(?!\^)[^\]]+\]:\s*<?|\b(?:href|src)=["'])([^\s)>"']+)/gm;

/** A target that does not depend on the page: a scheme, or an anchor. */
const ABSOLUTE = /^(?:[a-z][a-z\d+.-]*:|#)/i;

/**
 * What a line of Markdown is, as far as joining lines goes. A line `alone`
 * is neither joined nor refused: a quotation, whose alerts (`> [!NOTE]`)
 * need their lines, a link definition, a block of HTML.
 */
type Line = "blank" | "code" | "heading" | "item" | "row" | "alone" | "text";

/** The opening of a code block, under a list item's marker too. */
const FENCE = /^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+)?(`{3,}(?=[^`]*$)|~{3,})/;

/** A quotation, a comment, or a tag of a block of HTML; not `<kbd>` or a URL. */
const ALONE = /^\s*(?:>|<!--|<\/?(?:details|summary|div|p|table|img|br|hr)\b)/i;

/**
 * The kind of each line. Tables have a `|` before their first cell, and code
 * blocks a fence. A line that starts with a number starts an item only as
 * number 1, after a line that is no text, or in the list of the numbered
 * item before it, whose indentation is `numbered`, as in CommonMark: in a
 * paragraph, `220) comes before…` goes on with the sentence.
 */
function kinds(lines: readonly string[]): Line[] {
  const found: Line[] = [];
  let fence: string | undefined;
  let numbered = -1;
  for (const line of lines) {
    const previous = found.at(-1) ?? "blank";
    if (fence !== undefined) {
      const end = line.trim();
      if (end.startsWith(fence) && /^(`+|~+)$/.test(end)) fence = undefined;
      found.push("code");
      continue;
    }
    const indent = line.search(/\S|$/);
    const number = line.match(/^\s*(\d{1,9})[.)]\s/)?.[1];
    fence = line.match(FENCE)?.[1];
    if (fence !== undefined) {
      found.push("code");
    } else if (line.trim() === "") {
      found.push("blank");
    } else if (/^ {0,3}#{1,6}\s/.test(line)) {
      numbered = -1;
      found.push("heading");
    } else if (/^\s*[-*+]\s/.test(line)) {
      // A list under a numbered item leaves its list open.
      if (indent <= numbered) numbered = -1;
      found.push("item");
    } else if (
      number !== undefined &&
      (Number(number) === 1 || !["text", "item"].includes(previous) ||
        indent <= numbered)
    ) {
      numbered = indent;
      found.push("item");
    } else if (/^\s*\|/.test(line)) {
      found.push("row");
    } else if (
      ALONE.test(line) ||
      // In a paragraph, a line that starts as a definition is its text.
      !["text", "item"].includes(previous) && /^ {0,3}\[[^\]]+\]:/.test(line)
    ) {
      found.push("alone");
    } else {
      // A paragraph beside the list ends it.
      if (previous === "blank" && indent <= numbered) numbered = -1;
      found.push("text");
    }
  }
  return found;
}

/** Whether line `i` goes on with the paragraph or the item before it. */
function continues(kind: readonly Line[], i: number): boolean {
  return kind[i] === "text" && i > 0 &&
    ["text", "item", "row"].includes(kind[i - 1]);
}

/**
 * The text with its code blocks and code spans blanked, of the same length
 * and with the same lines: what looks like a link in them is not one. A
 * span ends in the paragraph or the item where it starts.
 */
function withoutCode(text: string): string {
  const lines = text.split("\n");
  const kind = kinds(lines);
  const blocks: string[] = [];
  lines.forEach((line, i) => {
    if (kind[i] === "code") blocks.push(" ".repeat(line.length));
    else if (continues(kind, i)) blocks.push(`${blocks.pop()}\n${line}`);
    else blocks.push(line);
  });
  return blocks
    .map((block) =>
      block.replace(
        /(?<![`\\])(`+)(?!`)([^]*?[^`])\1(?!`)/g,
        (span) => span.replace(/[^\n]/g, " "),
      )
    )
    .join("\n");
}

/** The targets of the links of a text that only resolve in the repository. */
function relativeTargets(text: string): { start: number; target: string }[] {
  return [...withoutCode(text).matchAll(LINK_TARGET)]
    .map((link) => ({
      start: link.index + link[1].length,
      target: link[2],
    }))
    .filter(({ target }) => !ABSOLUTE.test(target));
}

/**
 * A section of the CHANGELOG as the notes need it: one line for a paragraph
 * or a list item, and links in full. Headings, tables, blank lines, and
 * code blocks stay as they are.
 */
export function draftNotes(section: string): string {
  const lines = section.split("\n");
  const kind = kinds(lines);
  const joined: string[] = [];
  lines.forEach((line, i) => {
    if (continues(kind, i) && kind[i - 1] !== "row") {
      joined.push(`${joined.pop()!.trimEnd()} ${line.trim()}`);
    } else {
      joined.push(line);
    }
  });
  let text = joined.join("\n");
  for (const { start, target } of relativeTargets(text).reverse()) {
    text = text.slice(0, start) + BLOB + target.replace(/^(?:\.?\/)+/, "") +
      text.slice(start + target.length);
  }
  return text;
}

/** What the body of a release would show wrong, each with its line number. */
export function notesFaults(notes: string): string[] {
  const lines = notes.split("\n");
  const kind = kinds(lines);
  const faults = new Map<number, string[]>();
  const add = (line: number, fault: string) =>
    faults.set(line, [...faults.get(line) ?? [], `line ${line}: ${fault}`]);
  lines.forEach((_, i) => {
    if (continues(kind, i)) {
      add(
        i + 1,
        "goes on with the paragraph, the item, or the table before it, " +
          "which the release would break here: write it on one line",
      );
    }
  });
  for (const { start, target } of relativeTargets(notes)) {
    add(
      notes.slice(0, start).split("\n").length,
      `the relative link ${target} resolves against the release's page: ` +
        `write it in full (${BLOB}…)`,
    );
  }
  return [...faults].sort(([a], [b]) => a - b).flatMap(([, found]) => found);
}
