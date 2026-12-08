import { test } from "node:test";
import { assertEquals, assertThrows } from "./assertions.ts";
import {
  convert,
  getPresetOptions,
  listPresetMetadata,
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
  // A value that no option takes, in every group, and in the shorthand of
  // diacritics: none may reach the options of a preset.
  const groups = {
    transliteration: { chi: "polluted" },
    greek: { sigma: "polluted" },
    betaCode: { case: "polluted" },
    text: { letterCase: "polluted" },
    diacritics: { all: "polluted", accents: "polluted" },
  };
  const presets = listPresetMetadata().map(({ id }) => id);
  const polluted = (options: object) =>
    JSON.stringify(options).includes("polluted");
  try {
    Object.assign(prototype, groups);
    for (const preset of presets) {
      assertEquals(polluted(resolveConversionOptions({ preset })), false);
      assertEquals(polluted(getPresetOptions(preset)), false);
      convert("Θεός χάος", "greek", "transliteration", { preset });
      prepareOptions({ preset });
    }
    assertEquals(polluted(resolveConversionOptions()), false);
  } finally {
    for (const key of Object.keys(groups)) delete prototype[key];
  }
  // Nothing stays in the presets expanded or the profiles shared meanwhile.
  for (const preset of presets) {
    assertEquals(polluted(resolveConversionOptions({ preset })), false);
  }
  assertThrows(
    () =>
      convert("θ", "greek", "transliteration", {
        text: { letterCase: "polluted" as "uppercase" },
      }),
    OptionError,
  );
});
