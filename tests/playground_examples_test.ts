import { test } from "node:test";
import { assertEquals } from "./assertions.ts";
import {
  convert,
  FORMATS,
  getPresetOptions,
  listPresetMetadata,
} from "../src/mod.ts";
import { parse, validateDocument } from "../src/document.ts";
import {
  exampleFrom,
  exampleOptions,
  EXAMPLES,
  INVALID_MARKS,
  THUCYDIDES,
} from "../web/playground/examples.ts";

test("every playground example gives the output its note describes", () => {
  for (const [preset, examples] of Object.entries(EXAMPLES)) {
    for (const example of examples) {
      const options = exampleOptions(example, preset as "");
      assertEquals(
        convert(example.text, example.from, example.to, options),
        example.output,
        `${preset || "library defaults"}: ${example.title}`,
      );
    }
  }
});

test("every standard has examples", () => {
  for (const { id } of listPresetMetadata()) {
    assertEquals(EXAMPLES[id].length > 0, true, id);
  }
});

test("the examples of a standard to one format have distinct titles", () => {
  // The menu lists the examples to the target format; the reader tells
  // them apart by their titles.
  for (const [preset, examples] of Object.entries(EXAMPLES)) {
    for (const to of FORMATS) {
      const titles = examples.filter((example) => example.to === to)
        .map(({ title }) => title);
      assertEquals(
        new Set(titles).size,
        titles.length,
        `${preset || "library defaults"} to ${to}`,
      );
    }
  }
});

test("Thucydides comes first under every standard, and to every format", () => {
  for (const [preset, examples] of Object.entries(EXAMPLES)) {
    const [first] = examples;
    assertEquals(
      [first?.title, first?.text, first?.from],
      ["Thucydides 1.1", THUCYDIDES, "greek"],
      preset || "library defaults",
    );
  }
  for (const to of FORMATS) {
    assertEquals(
      EXAMPLES[""].some((example) =>
        example.title === "Thucydides 1.1" && example.to === to
      ),
      true,
      `library defaults to ${to}`,
    );
  }
});

test("every standard has examples to every format it can be chosen for", () => {
  // A standard is offered when the source or the target is in its format:
  // a transliteration standard to transliteration and, from it, to Greek;
  // a Beta Code standard to Beta Code and, from it, to Greek or
  // transliteration.
  for (const { id } of listPresetMetadata()) {
    const targets = "betaCode" in getPresetOptions(id)
      ? ["beta-code", "greek", "transliteration"]
      : ["transliteration", "greek"];
    for (const to of targets) {
      assertEquals(
        EXAMPLES[id].some((example) => example.to === to),
        true,
        `${id} to ${to}`,
      );
    }
  }
});

test("an example of a standard to another format starts from its own", () => {
  // The standard is offered only when the source or the target is in its
  // format: an example to Greek, or from Beta Code to transliteration,
  // starts from that format, or the reader could never reach it.
  for (const { id } of listPresetMetadata()) {
    const format = "betaCode" in getPresetOptions(id)
      ? "beta-code"
      : "transliteration";
    for (const example of EXAMPLES[id]) {
      if (example.to === format) continue;
      assertEquals(example.from, format, `${id}: ${example.title}`);
    }
  }
});

test("every example of invalid marks gives the diagnostics it names", () => {
  for (const example of INVALID_MARKS) {
    assertEquals(
      validateDocument(parse(example.text, example.from)).map(({ code }) =>
        code
      ),
      [...example.codes],
      example.title,
    );
  }
});

test("an example written in the chosen source format gives the same output", () => {
  for (const [preset, examples] of Object.entries(EXAMPLES)) {
    for (const example of examples) {
      for (const from of FORMATS) {
        const written = exampleFrom(example, from, preset as "");
        if (!written) continue;
        const options = exampleOptions(example, preset as "");
        assertEquals(
          convert(written.text, from, example.to, options),
          example.output,
          `${preset || "library defaults"}: ${example.title} from ${from}`,
        );
      }
    }
  }
});

test("a Greek example of a transliteration standard is offered from Beta Code", () => {
  for (const [preset, examples] of Object.entries(EXAMPLES)) {
    for (const example of examples) {
      if (example.from !== "greek" || example.to !== "transliteration") {
        continue;
      }
      assertEquals(
        exampleFrom(example, "beta-code", preset as "") !== undefined,
        true,
        `${preset || "library defaults"}: ${example.title}`,
      );
    }
  }
});

test("an example from Beta Code keeps the marks the standard drops", () => {
  const [, angel] = EXAMPLES["ala-lc-ancient"];
  assertEquals(
    exampleFrom(angel!, "beta-code", "ala-lc-ancient")?.text,
    "a)/ggelos",
  );
});

test("an example is not offered from its target format", () => {
  const [thucydides] = EXAMPLES["ala-lc-ancient"];
  assertEquals(
    exampleFrom(thucydides!, "transliteration", "ala-lc-ancient"),
    undefined,
  );
});

test("an example whose note names its source is offered from it only", () => {
  for (const example of EXAMPLES[""].filter(({ sourceBound }) => sourceBound)) {
    for (const from of FORMATS) {
      assertEquals(
        exampleFrom(example, from, "") !== undefined,
        from === example.from,
        `${example.title} from ${from}`,
      );
    }
  }
});

test("a restyle example needs its source style", () => {
  for (const [preset, examples] of Object.entries(EXAMPLES)) {
    for (const example of examples.filter(({ sourceStyle }) => sourceStyle)) {
      const { source: _, ...options } = exampleOptions(example, preset as "")!;
      assertEquals(
        convert(example.text, example.from, example.to, options) !==
          example.output,
        true,
        `${preset || "library defaults"}: ${example.title}`,
      );
    }
  }
});
