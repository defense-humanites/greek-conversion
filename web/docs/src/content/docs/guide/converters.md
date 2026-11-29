---
title: "Converters, options, and errors"
description: "Check options, prepare them once, bind a preset and a repertoire in a converter, and use the two together."
---

Options are given to each conversion, and checked strictly. Two objects can
be made once and reused, and they do different things:

- **Prepared options** fix how the text is written. `prepareOptions()`
  checks and resolves options once, preset included, and every conversion
  takes the result in their place.
- **A converter** fixes which characters a conversion knows.
  `createConverter()` binds a preset, holds the text to the characters of
  its standard, and can add characters or exclude some. Its methods convert,
  with options given at each call.

The two work together: a converter takes options at each call, prepared or
not.

|           | Prepared options                  | A converter                                     |
| --------- | --------------------------------- | ----------------------------------------------- |
| Made by   | `prepareOptions(options)`         | `createConverter(configuration)`                |
| Used      | As the options of any conversion  | By its methods, which take options too          |
| Errors    | An `OptionError`, when it is made | An `OptionError` or a `TypeError`, when it is made; a `CharacterScopeError`, when it rejects a text |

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
long to convert: prepare them where many short texts are converted, or
where options come from a configuration file or a form, to check them once.
Prepared options cannot be changed, nor spread into other options, which
they would leave empty: spread, or given as `source`, they throw a
`TypeError` that says what to write instead. A converter takes them too, as
[Prepared options in a converter](#prepared-options-in-a-converter) shows.

## Add or exclude characters

`createConverter()` makes a converter from its configuration, which is not
options: a preset to bind, spellings and characters to add, characters to
exclude, and what to do with those outside its scope
(`outOfScopeBehavior`):

```ts
import { createConverter } from "@humanities/greek-conversion";

const converter = createConverter({
  aliases: [
    { letter: "theta", format: "transliteration", spellings: ["þ"] },
  ],
  exclude: ["stigma", "koppa", "sampi"],
});

converter.convert("þeos", "transliteration", "greek"); // → θεος
```

A converter has the conversion functions as methods, which take options as
the functions do: `convert()`, `reencode()`, `convertDetailed()`,
`convertGreekPassages()`, and `convertGreekPassagesDetailed()`. Its own Greek
spellings, those of its aliases and of its characters, belong to the Greek
passages, whatever characters they are made of.

An alias inherits every rule of its built-in letter. A new character definition
maps directly between formats and keeps its case, but does not join the
contextual rules for diphthongs, breathings, or numerals. Excluded characters
are kept as the source writes them in their word. Of the options, only the
transformations of the whole text (`text`) still apply to them:

```ts
import { createConverter } from "@humanities/greek-conversion";

const noStigma = createConverter({ exclude: ["stigma"] });

noStigma.convert("λόγος ϛ", "greek", "transliteration", {
  text: { letterCase: "uppercase" },
});
// → LÓGOS Ϛ
```

## Restrict to a repertoire

A converter bound to a preset also enforces the preset's character scope.
Characters outside it are preserved and reported; with
`outOfScopeBehavior: "reject"`, the conversion throws instead:

```ts
import { createConverter } from "@humanities/greek-conversion";

const perseus = createConverter({ preset: "perseus" });
const result = perseus.convertDetailed("ἄνθρωπος ϝ", "greek", "beta-code");
result.output; // → a)/nqrwpos ϝ
result.diagnostics[0].code; // → out-of-scope-character
result.diagnostics[0].offset; // → 9

const iso = createConverter({
  preset: "iso-843-type-1",
  outOfScopeBehavior: "reject",
});
iso.convert("ϟ", "greek", "transliteration");
// throws CharacterScopeError: Conversion rejected: 1 unsupported character.
```

The error's `diagnostics` list each rejected occurrence; here, koppa, for which
ISO 843 defines no transliteration. See
[character extensions and repertoires](/reference/character-extensions/)
and the
[preset repertoire audit](/reference/preset-repertoire-audit/).

## A preset, named or bound

A preset plays one part in options, and two in a converter:

- **Named in options**, as `{ preset: "sbl-general" }`, a preset is a style:
  a set of options, which the defaults complete and the options given with
  it refine. Every conversion function takes it so, and `prepareOptions()`
  too.
- **Bound by a converter**, as the `preset` of its configuration, it is that
  style and a scope: the characters that its standard provides
  for, as the [preset repertoire audit](/reference/preset-repertoire-audit/)
  records them. The converter preserves and reports the others, or rejects
  them. The options of a call refine the bound preset's; another preset
  throws a `RangeError`.

The SBL Handbook makes no provision for the digamma. Named, the preset
writes it as the library does; bound, the converter keeps it in Greek and
says so:

```ts
import { convert, createConverter } from "@humanities/greek-conversion";

convert("ϝάναξ", "greek", "transliteration", { preset: "sbl-general" });
// → wanax

const sbl = createConverter({ preset: "sbl-general" });
const result = sbl.convertDetailed("ϝάναξ", "greek", "transliteration");
result.output; // → ϝanax
result.diagnostics[0].code; // → out-of-scope-character
```

Name a preset for its style alone: `convert()` given its name costs less than
a converter. Bind it where the text must keep to its standard's characters.

## Prepared options in a converter

A converter takes options at each call, as the functions do, and prepared
options among them. Prepared options hold the values of a preset, or of the
defaults, already resolved, which cannot be moved onto another preset: a
converter takes those prepared with its preset, or any when it binds none,
and throws a `RangeError` for others. With characters of one's own and
options of one's own, prepare the options once, with the converter's preset,
and give them to each call:

```ts
import {
  createConverter,
  prepareOptions,
} from "@humanities/greek-conversion";

const sbl = createConverter({
  preset: "sbl-general",
  exclude: ["digamma"],
});
const capitals = prepareOptions({
  preset: "sbl-general",
  text: { letterCase: "uppercase" },
});
["λόγος", "ψυχή"].map((word) =>
  sbl.convert(word, "greek", "transliteration", capitals)
);
// → ["LOGOS","PSYCHĒ"]
```

Options prepared without the preset would throw: “Converter is bound to
preset sbl-general; received options prepared without a preset.”

The presets imported from `@humanities/greek-conversion/presets` are options
prepared with their preset, and a converter bound to it takes them as well.
Prepared options are not a configuration: `createConverter()` throws a
`TypeError` for them.
