---
title: "Options, characters, and errors"
description: "Check options, prepare them once, add or restrict characters, and hold a text to the characters of a preset."
---

Options are given to each conversion, and checked strictly. They fix how the
text is written, and, in their `characters` group, which characters are
converted:

- **Style options**, a preset and the groups that refine it, fix how the
  text is written.
- **Character options**, `characters`, add spellings of letters or
  characters of one's own, restrict the characters converted to a list or by
  exclusion, or hold the text to the characters of the preset of the
  options. The characters outside their scope are kept, or the text
  rejected.

`prepareOptions()` checks and resolves both once, for many conversions, as
[Prepare options once](#prepare-options-once) shows.

## Options are checked

A misspelled option never falls back silently to a default. An unknown key,
value, or preset throws an `OptionError`, a `RangeError` that names the option
(`path`), what it received, what it accepts, and the current spelling of a key
or value an earlier release knew; its message also names the option a key was
likely meant for, such as `transliteration.longVowels` for
`transliteration.long_vowels`. An unknown format throws a plain `RangeError`,
and an option group of the wrong type a `TypeError`. This matters most when
options come from a configuration file or a form:

```ts
import { convert, OptionError } from "@humanities/greek-conversion";

const options = JSON.parse('{ "transliteration": { "eta": "ē" } }');
try {
  convert("λόγος", "greek", "transliteration", options);
} catch (error) {
  if (!(error instanceof OptionError)) throw error;
  error.message;
  // → Invalid value for transliteration.eta: "ē"; expected one of "e", "i".
  error.path; // → transliteration.eta
  error.accepted; // → ["e","i"]
}
```

`FORMATS` and `CONVERSION_OPTION_VALUES` list everything that is accepted, which
is convenient for building a user interface:

```ts
import {
  CONVERSION_OPTION_VALUES,
  FORMATS,
} from "@humanities/greek-conversion";

FORMATS; // → ["greek","beta-code","transliteration"]
CONVERSION_OPTION_VALUES.transliteration.eta; // → ["e","i"]
```

## Prepare options once

`prepareOptions()` checks and resolves options once, with the same errors,
and returns prepared options, which every conversion function takes in
their place:

```ts
import { convert, prepareOptions } from "@humanities/greek-conversion";

const options = prepareOptions({ transliteration: { chi: "kh" } });
const words = ["χάος", "ψυχή"];
words.map((word) => convert(word, "greek", "transliteration", options));
// → ["kháos","psykhḗ"]
```

The defaults and each preset named are resolved once anyway. Other options
are checked and resolved at each call, which a word takes about twice as
long to convert, and character options make what they look for in the text
at each call, which costs a few microseconds more: prepare them where many
short texts are converted, or where options come from a configuration file
or a form, to check them once. Prepared options cannot be changed, nor
spread into other options, which they would leave empty: spread, or given
as `source` or `characters`, they throw a `TypeError` that says what to
write instead.

## A preset's style, and its scope

A preset named in options, as `{ preset: "sbl-general" }`, is a style: a set
of options, which the defaults complete and the options given with it
refine. Every conversion function takes it so. With
`characters: { scope: "preset" }`, it is that style and a scope: the
characters that its standard provides for, as the
[preset repertoire audit](/reference/preset-repertoire-audit/) records them.
The others are preserved and reported, or rejected.

The SBL Handbook makes no provision for the digamma. As a style, the preset
writes it as the library does; held to its scope, the text keeps it in
Greek, and the detailed result says where:

```ts
import { convert, convertDetailed } from "@humanities/greek-conversion";

convert("ὁ ϝάναξ", "greek", "transliteration", { preset: "sbl-general" });
// → ho wanax

const result = convertDetailed("ὁ ϝάναξ", "greek", "transliteration", {
  preset: "sbl-general",
  characters: { scope: "preset" },
});
result.output; // → ho ϝanax
result.diagnostics[0].code; // → out-of-scope-character
result.diagnostics[0].offset; // → 2
```

With `outOfScope: "reject"`, the conversion throws instead, and the error's
`diagnostics` list each rejected occurrence; here, koppa, for which ISO 843
defines no transliteration:

```ts
import { convert } from "@humanities/greek-conversion";

convert("ϟ", "greek", "transliteration", {
  preset: "iso-843-type-1",
  characters: { scope: "preset", outOfScope: "reject" },
});
// throws CharacterScopeError: Conversion rejected: 1 unsupported character.
```

The options given with the preset refine its style; the scope stays that of
the preset named. `source` describes the input, is resolved on its own, and
may name any preset. Name a preset for its style alone, which costs least;
hold the text to its scope where it must keep to its standard's characters.
See
[character extensions and repertoires](/reference/character-extensions/#preset-scope).

## Add, restrict, or exclude characters

Character options can teach new spellings of a letter, `aliases`, or
characters of one's own, `custom`; keep to a list of characters,
`repertoire`; or leave some out, `exclude`:

```ts
import { convert } from "@humanities/greek-conversion";

convert("þeos", "transliteration", "greek", {
  characters: {
    aliases: [
      { letter: "theta", format: "transliteration", spellings: ["þ"] },
    ],
    exclude: ["stigma", "koppa", "sampi"],
  },
});
// → θεος
```

An alias inherits every rule of its built-in letter. A custom character
maps directly between formats and keeps its case, but does not join the
contextual rules for diphthongs, breathings, or numerals. In the
[Greek passages](/reference/character-extensions/#greek-passages) of a text,
the Greek spellings of the aliases and the Greek forms of the custom
characters are Greek, whatever characters they are made of. Excluded
characters are kept as the source writes them in their word. Of the other
options, only the transformations of the whole text (`text`) still apply to
them:

```ts
import { convert } from "@humanities/greek-conversion";

convert("λόγος ϛ", "greek", "transliteration", {
  text: { letterCase: "uppercase" },
  characters: { exclude: ["stigma"] },
});
// → LÓGOS Ϛ
```

See [character extensions and repertoires](/reference/character-extensions/)
for the definitions of aliases and custom characters, and the identifiers of
the characters.

## Prepare character options once

Character options are prepared with the others, in one object:

```ts
import { convert, prepareOptions } from "@humanities/greek-conversion";

const sbl = prepareOptions({
  preset: "sbl-general",
  text: { letterCase: "uppercase" },
  characters: { scope: "preset", outOfScope: "reject" },
});
["λόγος", "ψυχή"].map((word) =>
  convert(word, "greek", "transliteration", sbl)
);
// → ["LOGOS","PSYCHĒ"]
```

They belong to the conversion functions of the main entry point: those of
the `./core` and `./document` entry points, which leave their code out of a
bundle, refuse them, and options prepared with them (see
[smaller bundles](/guide/smaller-bundles/)). Each preset imported from
`@humanities/greek-conversion/presets` is options prepared with that preset,
as a style: to hold a text to its scope, prepare
`{ preset, characters: { scope: "preset" } }`.
