import { test } from "node:test";
import { assertEquals, assertThrows } from "./assertions.ts";
import {
  convert,
  OptionError,
  prepareOptions,
  resolveConversionOptions,
} from "../src/mod.ts";

/**
 * Options given to Object.prototype, before any preset is expanded or any
 * profile shared: in a file of its own, which runs in a process of its own,
 * so that no other test has expanded the presets first.
 */
test("a group given to Object.prototype reaches no preset", () => {
  const prototype = Object.prototype as Record<string, unknown>;
  const groups = {
    transliteration: { chi: "kh" },
    greek: { sigma: "weird" },
    betaCode: { case: "weird" },
    text: { letterCase: "upper" },
    diacritics: { accents: "weird" },
  };
  try {
    Object.assign(prototype, groups);
    for (const preset of ["iso-843-type-1", "sbl-general"] as const) {
      assertEquals(
        convert("Θεός χάος", "greek", "transliteration", { preset }),
        preset === "sbl-general" ? "Theos chaos" : "Theós cháos",
      );
      prepareOptions({ preset });
    }
  } finally {
    for (const key of Object.keys(groups)) delete prototype[key];
  }
  // Nothing stays in the presets expanded or the profiles shared meanwhile.
  const resolved = resolveConversionOptions({ preset: "iso-843-type-1" });
  assertEquals(resolved.text.letterCase, "preserve");
  assertEquals(resolved.transliteration.chi, "ch");
  assertThrows(
    () =>
      convert("θ", "greek", "transliteration", {
        text: { letterCase: "upper" as "uppercase" },
      }),
    OptionError,
  );
});
