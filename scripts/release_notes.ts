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

/** The target of an inline link, or of a link definition. */
const LINK_TARGET = /(\]\(\s*<?|^ {0,3}\[[^\]]+\]:\s*<?)([^\s)>]+)/gm;

/** A target that does not depend on the page: a scheme, or an anchor. */
const ABSOLUTE = /^(?:[a-z][a-z\d+.-]*:|#)/i;

/** What a line of Markdown is, as far as joining lines goes. */
type Line = "blank" | "code" | "heading" | "item" | "row" | "text";

/**
 * The kind of each line. A line that starts with a number starts an item
 * only after a blank line, an item, or as number 1, as in CommonMark: in a
 * paragraph, `220) comes before…` goes on with the sentence.
 */
function kinds(lines: readonly string[]): Line[] {
  const found: Line[] = [];
  let fence: string | undefined;
  let numbered = false;
  for (const line of lines) {
    const previous = found.at(-1) ?? "blank";
    const mark = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if (fence !== undefined) {
      if (mark?.startsWith(fence) && line.trim() === mark) fence = undefined;
      found.push("code");
      continue;
    }
    const number = line.match(/^\s*(\d{1,9})[.)]\s/)?.[1];
    if (mark !== undefined) {
      fence = mark;
      found.push("code");
    } else if (line.trim() === "") {
      found.push("blank");
    } else if (/^ {0,3}#{1,6}\s/.test(line)) {
      found.push("heading");
    } else if (/^\s*[-*+]\s/.test(line)) {
      numbered = false;
      found.push("item");
    } else if (
      number !== undefined &&
      (Number(number) === 1 || previous === "blank" || numbered)
    ) {
      numbered = true;
      found.push("item");
    } else if (/^\s*\|/.test(line)) {
      found.push("row");
    } else {
      found.push("text");
    }
    if (!["item", "text", "blank"].includes(found.at(-1)!)) numbered = false;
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
 * and with the same lines: what looks like a link in them is not one.
 */
function withoutCode(text: string): string {
  const lines = text.split("\n");
  const kind = kinds(lines);
  return lines
    .map((line, i) => kind[i] === "code" ? " ".repeat(line.length) : line)
    .join("\n")
    .replace(
      /(?<!`)(`+)(?!`)((?:(?!\n\n)[^])*?[^`])\1(?!`)/g,
      (span) => span.replace(/[^\n]/g, " "),
    );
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
