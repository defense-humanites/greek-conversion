# Changelog

All notable changes to `greek-conversion` are documented in this file. The
project follows [Semantic Versioning](https://semver.org/); the
[stability policy](docs/stability.md) states what each kind of release may
change.

## [Unreleased]

### Changed

- **Greek: an elision written with U+0313 is read as one.** Some digitized
  texts write the apostrophe of an elision with the combining smooth
  breathing. The Greek reader takes it for the apostrophe at the end of a
  word where no breathing can stand: on a consonant other than rho (`ἀλλ̓` →
  `ἀλλ’`), on a rho that ends a word of two letters or more (`παῤ` →
  `παρ’`), and on a letter that has a rough breathing too (`ῥ̓` → `ῥ’`),
  where it kept the mark as a breathing. A vowel keeps it otherwise (`οὐ`,
  `δύ̓`), which the mark alone does not tell from a breathing. See
  [Punctuation and
  numerals](docs/punctuation-and-numerals.md#an-elision-written-as-a-breathing).
  `convertDetailed()` reports a loss where Beta Code or transliteration
  gives Greek such a mark, which reads back as an apostrophe (#411).

### Fixed

- **What the documentation says of losses, and of the values refused
  together.** `ConversionLoss` and `ConversionResult.lossy` are described as
  what they report: differences between the source and what the output reads
  back as, a mark or a letter form that the output adds (`added-diacritic`,
  `added-glyph-variant`) or reads back with (`inferred-breathing`) as well
  as what it does not keep. `CONVERSION_OPTION_VALUES` names the second pair
  of values that `resolveConversionOptions()` rejects, `longVowels:
  "grave-circumflex"` without `diacritics.accents: "remove"`. No conversion
  changes (#405).
- **A smooth breathing written on a capital rho keeps the `h` away.** Under
  `transliteration.rho: "contextual"`, the default, which `sbl-general`,
  `ala-lc-ancient`, and `ala-lc-modern-polytonic` select, a capital rho that
  starts a word takes the `h` that capitals leave unmarked, unless a smooth
  breathing says otherwise. One that the output left out was not heard:
  `Ρ̓ᾶρος`, for whose smooth breathing the LSJ cites Herodian, gave `Rhãros`,
  which reads back with the rough breathing that the source denies. It gives
  `Rãros` (`Raros` under `ala-lc-ancient`), as `ῤόδος` gives `ródos`. So
  does `ῤ` written in capitals by `text.letterCase` (`RÓDOS`, where it gave
  `RHÓDOS`), and the second rho of a pair that a cut word separates (`πυρ-`
  and `ῤος`). A capital without a breathing keeps its `h` (`ΡΟΔΟΣ` →
  `RHODOS`). As `Rãros` reads back without a breathing, converting it again
  with the same options writes the `h`: `convertDetailed()` reports the
  breathing removed (#408).
- **A proxy that answers nothing, given for a preset, is an unknown
  preset.** A revoked `Proxy`, or one whose traps throw, given as `preset`
  threw an error of the engine or of the trap (`Cannot perform
  'getOwnPropertyDescriptor' on a proxy that has been revoked`) where the
  [guarantees](docs/guarantees.md) promise the `OptionError` of an unknown
  preset, which it now throws, in `source` too, and from
  `getPresetOptions()` and `getPresetMetadata()` (#407).
- **Python: surrogates in a row in prepared options stay apart.** Two code
  points that JavaScript would read as one character (`"\ud800\udc00"`),
  in a form or an identifier of a custom character, came back from prepared
  options as a private character and the second of them, where the same
  options given unprepared kept them. They are kept in both, and a text
  with a character of U+10FC00 to U+10FFFF, which keeps them apart, raises
  the same `ValueError` with both (#407).
- **The rough upsilon of a pair, before an iota in a numeral, reads back.**
  In a numeral, which has no diphthong, transliteration writes the `h` right
  before the upsilon (`͵αὑι` → `͵ahyi`, `αὑιʹ` → `ahyiʹ`); its reader moved
  the breathing to the iota, or gave the iota a diaeresis, so that a second
  conversion changed the output (`͵īhyi` → `͵īyhi` under `iso-843-type-1`,
  `͵ahyi` → `͵ahyï` under the defaults). It reads `͵ahyi` as `͵αὑι`, under
  every value of `transliteration.upsilon`, and the conversion is without
  loss. Where the options remove the diaeresis of `͵αὑϊ`, that loss is now
  reported. The [guarantees](docs/guarantees.md) listed the form among the
  exceptions to idempotence (#409).
- **Python: Ctrl+C under V8 no longer crashes the process.** It did so
  rarely, as seen on macOS: a conversion interrupted as it was starting
  could still start while V8 was closing, at the next conversion or at exit,
  since mini-racer (0.14.1) frees a context without waiting for a call that
  was cancelled. The package now waits for it (#414).
- **Python: a finalizer that converts no longer hangs the process.** The
  garbage collector may run a finalizer (`__del__`) in the thread of an
  engine, or while that thread starts: one that converted waited for the
  call under way, which waited for that thread. This was a known limit of
  1.0.0 under QuickJS, and of V8. A call made from within another now has a
  QuickJS of its own, run where it is called. A signal handler that converts
  during a long call is served so too, and no longer makes the engine start
  again. Under Python 3.11, once V8 has started, so are the calls from a
  thread that `threading` did not start. V8 is not started while the interpreter
  ends, where Python 3.11 waited for ever (#413).
- **Python: an interrupted call no longer holds up the other threads.**
  Under Python 3.14, where `with lock:` may let the exception of a signal
  handler (Ctrl+C) come between the lock taken and its block, an
  interrupted call could keep the package's lock, and every other thread
  that converted then waited for ever: within a few hundred interruptions
  at most, where another thread converted meanwhile. Under any version, an
  interruption could also leave held the lock of the future or the event
  through which V8 or QuickJS answers, so that the engine's thread, and the
  calls after, could wait for ever. The package takes its locks so that an
  interruption gives them back, and waits for the engines on locks of its
  own. Python 3.14 may still leave a lock of `threading` itself held, in
  `Thread.start()`, which then keeps any thread from starting (#422).

## [1.0.0] - 2026-12-15

The first stable release of the 1.0 rewrite: `1.0.0-rc.21` under its stable
version, which no problem found during its window changed. From now on, the
[stability policy](docs/stability.md) applies: the public API changes in a
compatible way within 1.x, and outputs change only to correct a defect.

### Changed

- **Python: the package is marked stable.** Its PyPI classifiers say
  `Development Status :: 5 - Production/Stable`.

## [1.0.0-rc.21] - 2026-12-12

Twenty-first release candidate for `1.0.0`, which it is meant to become
unchanged unless a problem is found. It follows three audits of rc.20, of
the code, of the presets against their standards, and of the
documentation. `sbl-general` writes `ωυ` as `ōy`, as the SBL Handbook
does, through a new value of `transliteration.upsilon`. The presets
declare more exactly what they leave out, and the guarantee of idempotence
describes its exceptions by kind. Under QuickJS, the Python package lets
Ctrl+C, or a notebook's *Interrupt*, stop a long conversion at once. A
preset is named by a string, and values that are not what they should be
are refused with the errors that the guarantees promise, in TypeScript and
in Python, whose messages show what was given. The documentation, the
playground, and the READMEs carry the label of the Association pour la
défense des humanités.

### Added

- **`transliteration.upsilon: "y-with-diphthong-u-except-omega"`.** The
  value writes `u` in the five diphthongs that the SBL Handbook lists (§5.3.2,
  note 4: *au*, *eu*, *ēu*, *ou*, *ui*) and `y` elsewhere, `ωυ` included:
  `Μωυσῆς` is `Mōysē̃s`, where the default, `"y-with-diphthong-u"`, which
  writes the six diphthongs of the ALA-LC table, gives `Mōusē̃s`. Its `ōy`
  reads back as `ωυ`, without loss; a diaeresis written there (`Μωϋσῆς`) is
  written on the `y` where diaereses are kept. After an omega, the upsilon
  is `y` before an iota too (`ωυι` is `ōyi`). Where omega is written `o`
  (`longVowels: "omit"`), `ωυ` is written as `ου` is, as under the default.
- **The label of the Association pour la défense des humanités.** The pages
  of the documentation site, its home page, the playground, and the two
  READMEs end with "A project of" and the logo of the association that
  carries the project, a link to its site. The logos are loaded from
  `humanites.fr`, which serves them for all the projects it carries. The
  copyright and the authorship do not change.

### Changed

- **`sbl-general` writes `ωυ` as `ōy`.** The preset takes the new value of
  `transliteration.upsilon`, and so writes `u` in the five diphthongs of the
  Handbook only: `Μωυσῆς` gives `Mōysēs` and `ἑωυτοῦ` gives `heōytou`, where
  they gave `Mōusēs` and `heōutou`. The preset wrote the `u` of `ωυ` as
  ALA-LC does, and its metadata said that the pair does not occur in the
  Greek of the Bible, for which the Handbook writes: the Septuagint writes
  the name of Moses so. The limitation now states the rule; the coverage
  stays `complete`. The preset reads as it writes: its `ōy` is the
  diphthong `ωυ`, where the `y` was read as an upsilon apart. `hōytos` is
  read `ωὑτος` (was `ὡυτος`), and `Mōysēs`, read with the preset as
  `source` and written with the defaults, gives `Mōusēs` (was `Mōÿsēs`).
  The defaults and the ALA-LC presets
  do not change: `transliteration: { upsilon: "y-with-diphthong-u" }` with
  the preset gives the former spelling. Found by the audit of the presets
  after rc.20.
- **The scope of a preset, in the playground's code and the metadata.** The
  playground converts in the scope of the preset chosen
  (`characters: { scope: "preset" }`), and its *Code* tab now names that
  scope for every preset that leaves letters out, where it named it only
  for a text that held such a letter: the copied code converts another
  text as the page does. The limitations of the ALA-LC presets and of
  `perseus` say, as those of `sbl-general` and ISO 843 do, that in the
  scope of the preset the letters their tables leave out (yot; stigma,
  koppa, and sampi outside a numeral; digamma in Modern Greek; all six
  additional letters for `perseus`) are kept in Greek, while the preset
  named alone writes the engine's spellings.
- **The guarantee of idempotence, and its exceptions.** The
  [guarantees](docs/guarantees.md) gave the exceptions to idempotence as a
  closed list, set between the first guarantee and the second, which each
  audit lengthened. The guarantee now says what it holds for, Greek as it
  is written, and that the forms that escape it are ones that no such text
  holds, or the signs of another format; the exceptions have a section of
  their own, by their kinds, as the examples that are known: the list is
  not closed. It gains a pi or a kappa before a sigma written as psi or xi
  are (`λάμπΣα` gives `lámpSa`, then `lámpsa`). The limit on a letter with
  thousands of combining marks says where the time goes: in the pairing
  that `convertDetailed()` makes of each mark with the output, into Greek
  from Beta Code or transliteration and from Beta Code into
  transliteration, not from Beta Code alone, and, from tens of thousands of
  marks, in the normalization that every conversion applies. No conversion
  changes.
- **What the presets declare, after the audit of rc.20.** The limitations of
  `iso-843-type-1` and `iso-843-type-2` now say three things that they left
  out: the presets keep a Greek numeral as its letters, where Table 5 and
  note 13 of ISO 843 ask for decimal numbers in the numbering of laws,
  decrees, and other documents, which the text does not tell from other
  numerals (`text.numerals: "decimal"` writes them all, up to 9,999); an
  iota adscript written on the line stays a letter, where Table 3 writes
  it as a cedilla (`τῶι`); and Type 1 does not read the macron written
  after the letter (`I¯`), which Table 1 allows. The ALA-LC limitations say
  why a lowercase rho without a breathing takes no `h`: it may be a part
  of a word, which is not a matter of dictionary, as they said. Where the
  metadata and two comments cited note 8 of ISO 843 for `ωυ`, they now say
  that the note is about the combinations that Table 2 gives in
  parentheses, which the preset follows for a pair that the table does not
  list. The reference also says that the `h` of a rho that starts a
  word is that of a capital; that the ALA-LC table for Ancient Greek does
  list the lunate sigma; and the guide to Modern Greek, that the UN's
  reversible system also marks the `n` of `γγ`, `γξ`, `γχ`, that the
  ALA-LC table says nothing of the `h` in monotonic text, and which marks
  share a spelling under ISO 843 Type 1. The limitation of
  `iso-843-type-2` on the transliteration of the UN system says that it is
  a reversible version of the transcription (Annex B), not ISO 843 Type 1,
  the standard's transliteration. No conversion changes.
- **The characters named by `repertoire` and `exclude` are typed.** In
  TypeScript, they are `Letter | (string & {})`, where they were `string`:
  an editor offers the letters, and an identifier of a custom character is
  still a string. In Python, they are `Letter | CharacterId`, where they
  were `str`: an editor offers the letters, and a type checker reports a
  letter misspelled (`"digama"`) and a string given for the list
  (`exclude="yot"`, which a `str`, a sequence of `str`, passed); it now
  reports a string given for the spellings of an alias too. A custom
  character is named `CharacterId("san")`, a `NewType` of `str` now
  exported. A list built apart takes the type of its elements: annotated
  (`names: list[Letter] = ["digamma"]`), since a list of strings is not a
  list of letters, or with a `cast`. The character that a diagnostic names
  (`CharacterScopeDiagnostic.character`) has the same type, so that it can
  be given back to `exclude`; a diagnostic built by hand, in a test, names
  its character so too. The TypeScript reference writes `string & {}`,
  where it wrote `string & object`. Nothing changes when the code runs.
- **Documentation, after the audit of rc.20.** The path of the site, from
  page to page, goes from *Choosing a preset* on to what a conversion
  loses, where it went through the reference of the presets and four
  conformance documents; these stay beside the guide in the sidebar.
  *Choosing a preset* gives the coverage of each preset and says what the
  word means, and has a section on a preset's style and its scope, which
  the playground converts in; the home pages lead to it, and to the other
  language; the README names the Python package. *Getting started*
  presents the options before the function that normalizes a text, as its
  introduction said. The glossary gains the standards, by their names, and
  the library's *coverage*, *format*, *option*, and *scope*. Corrected:
  `iso-843-type-1` sets eleven options, not ten; `Β΄ Παγκόσμιος` gives
  `2 Pankosmios` under the ALA-LC presets, and `Vʹ Pagkósmios` under
  `iso-843-type-2`; `Εύβοια` gives `Évvoia` under that preset, not under
  its upsilon alone; four options of `greek` choose an encoding, and the
  others spellings, some of which lose information; no preset infers a
  breathing; QuickJS is 10 to 25 times slower than Node on a long text,
  and its wheel weighs 2.5 MB; a bundle of one direction is less than half
  as heavy; the differential corpus is in `tests/differential.ts`. The
  table of the functions has `convertGreekPassages()`.

- **The Python package presented as such.** Its README and the home page of
  its documentation call it "A Python package that converts…", and its
  README links the TypeScript library it distributes. The links of both home
  pages under the buttons take the style of the site's links, and the table
  of the main functions in both READMEs follows the order of their examples:
  `convert()`, `convertDetailed()`, `reencode()`.

### Fixed

- **Python: any sequence in the options.** The types of the options say
  `Sequence`, but the bridge took only a list or a tuple: a `UserList`, a
  `deque`, or a sequence of one's own passed the type checker, then raised
  a `TypeError`. Any sequence is now a list for the library, text and bytes
  excepted, and the message for a value given where a list is expected says
  "a list or a tuple" (#356).
- **A preset is named by a string.** A value that is not a string was read
  as the name that it gives when it is made one: an array of one name
  (`{ preset: ["iso-843-type-2"] }`, as a query string written
  `preset[]=iso-843-type-2` gives), a `String` object, or an object whose
  `toString()` answers a name converted under that preset, where the
  [guarantees](docs/guarantees.md) say that an unknown preset throws. Each
  such conversion also kept its value, and the options expanded for it,
  for as long as the process ran. Such a value now throws the `OptionError`
  of an unknown preset, whose message shows it and says that it is not a
  string, in `source` too, and from `getPresetOptions()` and
  `getPresetMetadata()`; nothing is kept. A symbol given for a preset
  throws that error too, where it threw the engine's `TypeError`. In
  Python, a list or a tuple of one name (`preset=["iso-843-type-2"]`) is
  refused in the same way, and the message shows `None`, `True`, or
  `False` given for a preset as Python writes them (#360).
- **Python: a conversion can be interrupted under QuickJS.** QuickJS, the
  engine of a default installation, runs a call to its end, and Python
  handled no signal meanwhile: Ctrl+C, or the *Interrupt* of a notebook,
  waited for the conversion, of half a minute for a letter with thousands of
  combining marks, and the conversions of the other threads waited with it,
  where V8 stops at once. A call whose arguments, as JSON, are 300
  characters or more (a text of some 260) now runs in a thread of the
  engine's own, where the caller waits and is interrupted at once. The
  conversion left behind is stopped within a fraction of a second, and the
  calls that follow take a new engine, started in some 30 ms, as V8 starts
  again after an interrupted call; options prepared before are made again
  there. The exit of the process does not wait for it. That thread is ended
  before a fork, in a process that has no other thread, and started again by
  the next such call. A shorter call runs where it is called, as before, and
  takes a fraction of a second at most. Where the system refuses a thread (a
  limit on the processes or threads of a user or a container), a long call
  runs where it is called too, as before, and cannot be interrupted; the
  thread is asked for again a second later. A long call made while the
  interpreter ends, from a finalizer, runs where it is called as well, and
  so do the long calls where gevent or eventlet has patched `threading`,
  whose threads are then greenlets of one thread. A finalizer (`__del__`)
  that converts, run by the garbage collector in the engine's thread or
  while it starts, may hang: a known limit of this release. In a process
  forked from a thread that is not the main one, every call runs where it is
  called: the engine's thread would keep such a process from ending, as it
  does one forked from a thread that `threading` did not start before the
  package is imported, which the package cannot tell. A call run in the
  thread takes from some 10 µs to 200 µs more, by the machine and its load,
  and more beside a Python thread that computes.
- **A value that is not what it should be is refused as the guarantees
  say.** A value given for an option that JSON does not write threw the
  engine's `TypeError` (`{ transliteration: { eta: 10n } }`: "Do not know
  how to serialize a BigInt"; an array that holds itself: "Converting
  circular structure to JSON"), where the guarantees promise the
  `OptionError` of an invalid value; a symbol or a function was shown as
  `undefined`, and `NaN` as `null`. Each now throws that `OptionError`,
  which shows the value as what it is (`a bigint`, `a symbol`, `an object`,
  `NaN`), in the conversion options, `source`, and the character options
  alike. A format without a prototype (`Object.create(null)`) threw the
  engine's `TypeError` where an unknown format throws a `RangeError`; a
  format that is not a string is now shown as a preset is, followed by
  what it is not (`Unknown format: null, which is not a string`), and an
  array is no longer sent to the readers and writers of `./core`. In every
  message, a value other than a string whose JSON is longer than 200
  characters is shown as what it is (`an object`), so that the message
  does not carry it whole. In the document API, `validateDocument()` took
  a letter or a glyph variant that is not a string for the name it gives
  as one (`letter: ["alpha"]`, an object whose `toString()` answers
  `"alpha"`), and threw the engine's `TypeError` for one without a
  prototype: it reports `invalid-letter` or `invalid-glyph-variant` (#363,
  #364).
- **Python: the messages show what was given.** The name of an unknown
  preset or format is shown as it was written: `preset="null"` showed
  `None`, Python's word for JSON's `null`, `"true"` and `"false"` showed
  `True` and `False`, and a name spelled as a key of the library showed that key
  in snake_case (`preset="longVowels"` showed `long_vowels`, a format
  `"betaCode"` showed `beta_code`) (#369). A format that is not a string is
  said not to be one, as a preset is (`Unknown format: None, which is not a
  string`). A key of a character option that is not given is said to be
  missing, where the message said `received undefined`
  (`characters.custom[0].forms.transliteration`), or showed `undefined` for
  the letter or the format of an alias (#359).
- **Python: a message built from a caller's value takes no long time, and
  does not carry it whole.** An unknown key holding a run of `"\` made the
  message take a time that grows as its square, with the interpreter held:
  40,000 characters took 14 s, 0.01 s now (#377). A format, or an engine
  given to `set_engine()`, that is not a string was shown by its whole
  `repr` (`os.environ` put the environment into the error); such a value
  whose `repr` is longer than 200 characters is now shown by its type
  alone, and the others after their type, unless they are `None`, a bool,
  an int, or a float (`UserString 'greek'`, `bytes b'greek'`).
  `get_preset_metadata()` and `get_preset_options()` refuse a value that
  JSON does not carry as `convert()` refuses it, where they raised the
  error of JSON (`Object of type bytes is not JSON serializable`), and
  prepared options with a message that says to name the preset (#378). A
  preset is expected to be a string, and a mapping given for one is shown
  as it was given, its keys neither converted nor checked as options; a
  container that holds itself, anywhere in the options, is refused in
  Python's terms, where it raised `RecursionError`.
- **Python: `set_engine()` takes a name, and the options take string
  keys.** `set_engine(UserString("v8"))` was taken, since it compares equal
  to `"v8"`; the engines were then keyed by it, and every later call to
  `set_engine()` raised a `TypeError` until the process ended. A value
  that is not a string is now refused as an unknown engine, and a subclass
  of `str` is read by its text, as a plain string (a `(str, Enum)` member
  by its value, not by its `str()`). A key of the options that is not a
  string raised the error of JSON (a tuple), or was made a string by it and
  refused as an unknown option (`1`, `None`, `True`): each now raises a
  `TypeError` that names where it was; in a preset given as a mapping, a
  `TypeError` that says that a preset is a string (#380).
- **Python: an empty list is checked as any other.** `convert_many()`,
  `reencode_many()`, and `convert_detailed_many()` given an empty list
  returned an empty list without checking the formats or the options: an
  unknown format, option, or preset passed until the first list that held
  a string. They are checked whatever the list holds.

## [1.0.0-rc.20] - 2026-12-10

Twentieth release candidate for `1.0.0`. It settles what rc.19 left open
before `1.0.0`. Transliteration writes the `h` of a capital rho that starts
a word, as the SBL Handbook and the ALA-LC tables do, and `ala-lc-modern`
gives way to `ala-lc-modern-monotonic` and `ala-lc-modern-polytonic`. Beta
Code writes yot `#401`, its TLG code, and reads `j` as a final sigma;
`betaCode.yot` is removed. Three presets follow their tables more closely,
and a preset's coverage is `complete` or `partial`. The surface that
`1.0.0` will keep is settled: an unusable character definition throws an
`OptionError` with its path, two validation codes are renamed, and the
Python package types its engine, results, preset metadata, and resolved
options as strictly as the options, and raises its errors in Python's
terms. Fixes keep the scope of ISO 843 as it is written, and letters kept
out of scope beside numerals or after a spacing sign.

### Changed

- **Transliteration writes the h of a capital rho that starts a word, and
  `ala-lc-modern` is split in two.** Greek orthography always aspirates a
  rho that starts a word, as the second rho of a pair, and capitals leave
  its breathing out: under `transliteration.rho: "contextual"`, the default,
  transliteration writes the `h` of a capital rho that starts a word (`ΑΙΤΙΑ
  ΡΩΜΑΙΚΑ` → `AITIA RHŌMAIKA`, `Ρόδος` → `Rhódos`), as the SBL Handbook
  (§5.3.2, note 3) and the ALA-LC tables write it, where it wrote `r`
  (`AITIA RŌMAIKA`). A lowercase rho without a breathing keeps `r` (`ρόδον`
  → `ródon`): in a text that writes the breathings, it is part of a word (a
  syllable in brackets, an ending, a part of a word divided by a dot), which
  the Bailly, among others, writes often, and in a monotonic text it has
  none. A capital takes none either when a smooth breathing is written in
  the output (`R̓`), when it is a numeral whose keraia or overline the output
  writes (`Ρʹ`, `Ρ̅`; under `sbl-general` and `ala-lc-ancient`, which leave
  the overline out, `Ρ̅Κ̅` gives `RHK`, which reads back as a word), or when
  it continues a word cut by a hyphen and a line break or a space, or by a
  soft hyphen (`ΠΑ-` and `ΡΑ`), unless it is the second rho of a pair
  without a smooth breathing written in the output (`ΠΥΡ-` and `ΡΟΣ` give
  `PYR-` and `RHOS`, `Πύρ-` and `ρος` give `Pýr-` and `rhos`); a hyphen between
  letters joins a compound, whose second part starts a word. The case is
  that of the output, which `text.letterCase` sets: in capitals, every rho
  that starts a word is one. `convertDetailed()` reports the breathing
  inferred (`inferred-breathing`, `diacritic: "rough"`), since `RHODOS`
  reads back with a rough breathing on the rho. The output of the default
  options, `sbl-general`, and `ala-lc-ancient` changes only for such a
  capital rho without a rough breathing, and for the second rho of a pair
  that a cut word separates. `ala-lc-modern` gives way to
  `ala-lc-modern-monotonic`, which writes no `h` that Greek does not write
  (`rho: "marked"`, `Ερρίκος` → `Errikos`), as the table does for monotonic
  text and as rc.19 did, and `ala-lc-modern-polytonic`, which writes that of
  a rho as the table does for polytonic text (`ΡΟΔΟΣ` → `RHODOS`, `Πύρρος` →
  `Pyrrhos`); the prepared preset `alaLcModern` gives way to
  `alaLcModernMonotonic` and `alaLcModernPolytonic`. `preset:
  "ala-lc-modern"` throws an `OptionError` that names both. `ala-lc-ancient`
  and both modern presets are `complete` (#333, #339, #349).
- **Beta Code writes yot `#401`, its TLG code, reads `j` as final sigma,
  and `betaCode.yot` is removed.** The default `j` was the library's own
  spelling: no reference writes it for yot. The TLG gives `j` no Greek
  letter, and the Perseids mapping that `perseus` cites reads it as final
  sigma, as the reader now does: `j` is read as `s2` (`logoj` → `λογος`,
  `ja` → `ςα`), and `*j` as a capital sigma. `ϳ` gives `#401` under every
  option, `perseus` included (`*#401` for the capital). A yot before a
  digit is reported lost, as `tlg-core` already reported it: `ϳ9` gives
  `#4019`, which reads back as a code kept as text. A yot read from Beta
  Code and kept out of the scope of the character options (`exclude:
  ["yot"]`, or `scope: "preset"` under a preset without yot) is kept as
  `#401`, as stigma, koppa, and sampi are kept as their codes, and reported
  lost: `#401a` gives `#401α`, where it gave `jα`. Kept from a
  transliteration, a yot stays `j` in Beta Code, which now reads back as a
  final sigma, and is reported lost. Beta Code written by an
  earlier release with yot `j` reads otherwise, without loss reported
  (MIGRATION) (#334).
- **Coverage has a sharper definition.** A `complete` preset applies every
  rule of its reference that the text alone determines; what needs a
  dictionary, the document, or the cataloguing context is stated among its
  limitations. `bnf-ancient` is `complete`: none of its limitations is such
  a rule (#332).
- **Three presets follow their tables more closely.** `bnf-ancient` writes
  gamma `g` before a velar, letter by letter as the BnF transliterates (its
  examples 24, `Γκασπάρ` → `Gkaspár`, and 31, `Ἀγγελάκη` → `’Aggelákī` in
  its main form; the preset gives `Gkaspár` and `A̓ggelákē`), where it wrote
  `n` (`Nkaspár`, `A̓ngelákē`). `iso-843-type-1` and `iso-843-type-2` leave
  out the macron and the breve of the source, which ISO 843 does not convert
  (note 14): `ᾱ` gives `a`, where it gave `ā`, and, under Type 1, `ῑ` no
  longer gives the `ī` of eta. The preset reads its new spelling: a
  transliteration written by rc.19 under `bnf-ancient` reads back otherwise
  (`ángelos` gives `άνγελος`), and is read as before with the former option
  in `source` (MIGRATION). The preset metadata state what the presets still
  leave out: an iota adscript written on the line (`ΑΓΝΩΣΤΩΙ`), which ALA-LC
  omits and the BnF writes as a cedilla; the BnF's numerals written as
  numbers in a record; the stress and the marks that BGN/PCGN writes
  otherwise than ISO 843, and the UN transliteration version; and the TLG
  code `#4`, which the Beta Code Manual deprecates (#328).
- **Python: the engine, the results, and the preset metadata are typed as
  strictly as the options.** `set_engine()` takes, and `engine_name()`
  returns, an `Engine` (`Literal["auto", "v8", "quickjs"]`), where both
  had `str`: a type checker reports `set_engine("v9")`, and a name typed
  `str`, read from a configuration, needs a `cast` or the
  `GREEK_CONVERSION_ENGINE` environment variable; the check when the call
  runs is unchanged. `ConversionLoss.code`, `.diacritic`, and
  `.glyph_variant`, and `CharacterScopeDiagnostic.code`, have the
  `Literal`s of the library's types, `ConversionLossCode`, `Diacritic`,
  `GlyphVariant`, and `CharacterScopeDiagnosticCode`, where they had `str`.
  `get_preset_metadata()` and `list_preset_metadata()` return a
  `PresetMetadata`, a `TypedDict` whose `coverage` is a `PresetCoverage`
  and whose `references` are `PresetReference`s, where they returned
  `dict[str, Any]`, to which it cannot be assigned. A list or a
  dictionary that a type checker infers from these codes no longer takes
  another string without an annotation, and a strict type checker reports
  a comparison with a code that does not exist. These types are exported
  with `Engine`; like those of the options, they are generated from the
  library's, and the type check fails when a code, a name, or a key of the
  metadata is added or removed, or a key made optional (#317).
- **Releases are published from their tag.** Pushing `v<version>` runs the
  publish workflow, which publishes JSR, npm, and PyPI, each skipping a
  version it has already, then creates the GitHub release from the notes
  that the release's pull request holds, `release-notes/v<version>.md`, and
  redeploys the site. `npm run release:prepare` drafts the release commit
  and its notes, `npm run release:compare` moves the comparison with the
  previous release to the new one, and the workflow *Release notes* gives a
  published release its corrected notes (RELEASING.md) (#316).
- **Python: the resolved options have every key.**
  `resolve_conversion_options()` returns, and `DEFAULT_CONVERSION_OPTIONS`
  is, a `ResolvedConversionOptions`, whose groups
  (`ResolvedTransliterationOptions` and the others) have every key, where
  they were a `ConversionOptions` whose keys are optional: Pyright, in its
  standard mode, refused `options["transliteration"]["long_vowels"]`. The
  conversion functions take them as options; as `source`, or a group given
  alone, they take a `cast`, their keys being required. The package's type
  tests run Pyright beside mypy (#320).
- **Python: errors in Python's terms.** A value of an option that JSON
  cannot carry as it is (a float that is not finite, an integer beyond 2⁵³ −
  1, a set, bytes) raises a `TypeError` that names its path and its type,
  where a float that is not finite, a set, or bytes raised the `ValueError`
  or `TypeError` of the JSON encoder, and an integer beyond 2⁵³ − 1 an
  `OptionError`. The messages of the library name Python's types and values:
  `received None`, `to be a mapping`, `True` (#320).

- **Documentation.** The links of the TypeScript documentation, and of the
  README, open the playground with `?docs=typescript`, as those of the
  Python documentation do with `?docs=python`: its code is in TypeScript
  even when the reader last picked Python there. The tables comparing the
  presets, in "Choosing a preset", write the Greek and its transliterations
  in Literata, as the option reference does, rather than as code.
  `iso-843-type-2` is listed for Ancient and Modern Greek, the periods to
  which ISO 843 applies, its transcription following the sound of Modern
  Greek; the playground shows the BnF's cedilla for the iota subscript. The
  default upsilon and the `sbl-general` metadata say that `ωυ` takes `u` as
  in ALA-LC, where the SBL Handbook lists five diphthongs only; the preset
  stays complete, `ωυ` not occurring in Biblical Greek (#321, #323, #329,
  #331).
- **Documentation, after a review before `1.0.0`.** The apostrophe of ISO
  843 is described as it reads back since rc.12, as the mark before the
  vowel group or in a crasis; the Python documentation counts positions in
  characters and gives the options of presets in snake_case; the tables of
  option-induced loss list `quantity: "omit"`, `keraia: "acute-comma"`,
  `enotikon: "hyphen"`, and `whitespace: "collapse"`; the guarantees list
  four more exceptions to idempotence, a hiatus whose diaeresis is removed
  under monotonic accentuation, a run of dentals that `dentalSigma:
  "assimilate"` assimilates one at a time, a Latin `h` after a rho with a
  mark that the options remove, and a rho with its `h` before two vowels
  with a rough breathing under `longVowels: "omit"`; the stability policy
  covers the types of the Python package, and counts the titles of the
  references of presets among the descriptive texts of metadata; the Python
  package says that a keyword replaces the key of the same name in a mapping
  of options, a whole group included. The references of the ISO 843 presets
  are titled as the sample pages they are (`ISO 843:1997 (sample pages)`), a
  title that `getPresetMetadata()` returns, and the example of `kaiAccent`
  in the options reference shows the words around `καί`, which decide its
  accent (#322, #338, #350).

- **Playground: examples to the chosen target, Thucydides under every
  standard.** The menu lists the examples whose output is in the target
  format, so that loading one no longer changes it, and says which formats
  have some when none is left. Loading an example keeps the standard it was
  chosen under. The opening of Thucydides comes first under every standard,
  under one title, and is read back to Greek where the standard writes
  transliteration or Beta Code: loaded under one standard, it stays the
  example on screen under another, whose output can be compared. Every
  standard has examples to each format it can be chosen for, and the
  standards that had the fewest gain six to nine each (#340).

- **Surface before `1.0.0`.** What `1.0.0` would freeze, after an audit of
  the public surface (#348):
  - An unusable character definition of the right type throws an
    `OptionError` whose `path` names the value, as an unknown value there
    does, where it threw a `TypeError` without a path: an alias without
    spellings (`characters.aliases[0].spellings`), an empty, duplicate, or
    built-in identifier (`characters.custom[0].id`), an empty or ambiguous
    spelling, a spelling that already has a meaning without `override`
    (`characters.custom[0].forms.greek.uppercase`). In Python, it is an
    `OptionError`, a `ValueError`, where it was a `TypeError`.
  - The validation codes `invalid-case` and `invalid-diacritics` are now
    `invalid-uppercase` (a grapheme whose `uppercase` is not a boolean) and
    `invalid-diacritic-set` (whose `diacritics` is not a `Set`), which no
    longer read as `invalid-diacritic`.
  - `orthography.modernDigraphs` names the three keys that replace it in
    its message, and has no `replacement`, which is always one path.
  - The stability policy declares open the unions of presets, option
    values, and coverage labels, and names what it covers of preset
    metadata (not its texts) and of `replacement`.
  - Python: `PreparedOptions` is made only by `prepare_options()`, which
    checks the options (its constructor throws a `TypeError`); `dir()` of
    the module lists the names of `__all__`; `Letter` and
    `CustomCharacterForms` are exported, and the required fields of
    `CharacterAlias`, `CustomCharacter`, and `CustomCharacterForms` are
    marked `Required`, the letter of an alias typed as a `Letter`; a key
    written in camelCase lists the keys of its group in `accepted`.

### Removed

- **`PresetCoverage` loses `"adapted"` and `"planned"`,** which no preset
  used, and the second of which overlapped `"partial"`. A minor release may
  add a value (#348).
- **`betaCode.yot` and the type `BetaCodeYot`.** Beta Code writes yot `#401`
  under every option. The option, and its rc.5 key
  `orthography.betaCodeYot`, throw an `OptionError` with no `replacement`
  (#334).

### Fixed

- **ISO 843 scope: numerals under decimal numerals.** In the scope of
  `iso-843-type-1` or `iso-843-type-2` (`characters: { scope: "preset" }`),
  under `text.numerals: "decimal"`, a stigma, koppa, sampi, or archaic koppa
  was exempt from its diagnostic by its place in a numeral, not by how the
  numeral is written. A numeral that decimal numerals leave as letters
  passed without one (`͵ϡ` gave `͵s̄`); it is now reported and kept, as
  under alphabetic numerals. A letter of a numeral written as a number is
  exempt wherever it stands in the number: `͵ϛϛ` gives `6006` without a
  diagnostic, where the second stigma was reported, and strict mode
  (`outOfScope: "reject"`) no longer rejects it (#341, #344).
- **A letter kept as its Beta Code beside a numeral.** Read from Beta Code,
  a letter kept out of the scope of the character options keeps its Beta
  Code, which may end with a digit (`#2`, `*#2`, `s1`). Beside a keraia,
  even across a combining mark, it made the numeral next to it read as part
  of a number, which then stayed letters under decimal numerals: without a
  diagnostic under ISO 843's scope (`#2##2` gave `c̄ʹ#2`, which converts to
  `6#2`), with one saying that the kept letter was written in a decimal
  numeral when it was excluded, and reported lossless though it did not
  convert back (`a#s1`, with sigma out of scope, gave `aʹs1`, which converts
  back to `1s1`). A kept letter is no digit there: the numeral is written as
  one (`6#2`, `1s1`) (#344).
- **A spacing sign before a kept consonant.** A spacing breathing or tonos
  before a capital kept out of the scope of the options was written with a
  zero-width non-joiner after it, lest a reader join the sign to the
  capital. Before a consonant, which no reader joins it to, the non-joiner
  followed the text into a conversion back that had none: `΄Ϡ`, in the scope
  of `iso-843-type-1`, gave `΄‌Ϡ` in transliteration, reported lossless,
  which converts back to `΄‌Ϡ`. The sign is now written as it is before a
  kept capital that could not carry it, as before any capital: a consonant
  other than rho (`΄Ϡ`), or a vowel or rho that the sign does not suit
  (`῏Ε`, with epsilon out of scope; `΄Ρ`, with rho out of scope) (#346).
- **Fonts: the BnF's breathings in Literata GC.** The documentation and the
  playground set the combining comma above and reversed comma above (U+0313,
  U+0314), which the BnF's transliteration puts on Latin letters (`a̓`,
  `e̓géneto`), in Literata GC, which lacked them: a browser took such a
  letter, with its mark, from another font, smaller and of another design,
  the comma beside it. They are drawn as Literata's psili and dasia, and
  stack on a macron (`ē̓`) and with the acute or the circumflex (`ē̓́`,
  `a̓̂`) (#324, #325). So is the combining low line (U+0332), which ALA-LC
  puts under the `d` of initial ντ (`d̲omata`), drawn as Literata's low line
  (#326).
- **The scope of ISO 843 reads as it writes.** Under
  `characters: { scope: "preset" }` with `iso-843-type-1` or
  `iso-843-type-2`, stigma, koppa, and sampi were kept in Greek and
  reported (`undefined-preset-mapping`) when written in a transliteration,
  but read from one (`c̄`, `q`, `s̄`) as the letters, without a diagnostic:
  `c̄ʹ` became `ϛʹ`, reported without loss, which converted back to `ϛʹ`.
  The reader now keeps their spelling (`c̄`, `ĉ`, `q`, `s̄`, `ŝ`, and their
  capitals) and reports them as the writer does, and `c̄ʹ` converts back to
  itself; archaic koppa (`ḳ`) is reported `unresolved-preset-mapping`. In
  Beta Code output, a kept spelling is reported `unrepresented-literal`
  (`c̄#`, where it was `#2#`), and `outOfScope: "reject"` rejects these
  spellings as it rejects the letters. A numeral written in decimal is read
  as before (#318).
- **A kept spelling with a mark reports its loss before a numeral.** Under
  decimal numerals (`text: { numerals: "decimal" }`, which the ALA-LC
  presets set), a letter kept out of scope whose spelling holds a mark
  (`c̄`, `ē`, under an exclusion or the scope of a preset), before a numeral
  sign, was reported without loss: `c̄͵a` became `c̄͵α`, and `c̄aʹ` became
  `c̄αʹ`, whose mark Greek reads apart, so that they converted back as
  `c̄1000` and `c̄1`. The loss is now reported (#318).
- **An inherited preset is not an option.** The options read `preset`,
  `source`, and the groups of options as their own enumerable properties,
  as they read `characters` and as spreading copies them: a preset given to
  `Object.prototype`, or inherited from a prototype, no longer changes
  every conversion (#320).
- **Python: two surrogates in a row stay two code points.** A high
  surrogate followed by a low one, as `surrogatepass` decodes them, reached
  the library as one character outside the BMP: the text changed, and the
  positions after it shifted by one. They now cross the bridge apart, the
  high one as a code point of U+10FC00 to U+10FFFF, which the result gives
  back: a call that holds both such a pair and one of these code points
  raises a `ValueError` (#320).
- A custom character named as a built-in letter (`yot`) says so, and points
  to `characters.aliases`, where it said that the identifier was a
  duplicate (#320).

## [1.0.0-rc.19] - 2026-12-05

Nineteenth release candidate for `1.0.0`. It settles the public surface that
`1.0.0` will keep, and breaks it where it had to. Option values are named
after what they write (`transliteration.keraia: "acute-comma"`,
`greek.kaiAccent: "grave"` and `"contextual"`), `"canonical"`, which wrote
what another value writes, goes, and an old value throws an `OptionError`
that names the new one. Greek output writes the acute with tonos by
default, the form NFC gives, and `greek.acute: "system"`, which wrote the
oxia in polytonic output, is removed: polytonic output changes code points,
not letters. Preset metadata list the fields a reference applies to as
`domains`, three types take the names that Python gives them, a validation
code is renamed, and `applyGreekOrthography()` leaves the document entry
point. Python reports
argument errors in its own terms. Under decimal numerals, the numerals that
a transliteration would read back otherwise, and those that letters out of
scope or characters that do not show border, are written so that a second
conversion keeps them; a final sigma before a keraia is decided on the marks
of the output, and the overline and breathing after an upsilon written `v`
or `f` are that upsilon's. The guarantees list the exceptions that remain.

### Changed

- **`transliteration.keraia: "bnf"` is now `"acute-comma"`.** The value says
  how the keraiai are written, the right one as the combining acute and the
  left one as the comma, as `longVowels: "grave-circumflex"` says how eta and
  omega are; it was the only value of an option named after a standard.
  `bnf-ancient` selects it, and its output does not change. `"bnf"` throws
  an `OptionError` whose `replacement` is `"acute-comma"`.
- **`greek.kaiAccent: "byzantine"` and `"modern"` are now `"grave"` and
  `"contextual"`.** The values say what is written on `καί` for `ϗ`: the
  grave everywhere, or the accent that the context gives, as modern
  editions write it; `"contextual"` is already a value of
  `greek.finalSigma` and `transliteration.rho` for a choice that depends on the
  position. No preset selects them, and the output does not change. The old
  values throw an `OptionError` whose `replacement` names the new one.
- **Greek output writes the acute with tonos by default, and
  `greek.acute: "system"` is removed.** `"system"`, the default, wrote the
  oxia (U+1F71…) in output that carried a polytonic mark and the tonos
  (U+03AC…) in output that carried none. The two are one sign, which NFC
  writes with tonos, so that polytonic output was not NFC, and the form of
  a word's acute depended on what was converted with it: `λόγος` alone took
  the tonos, and in `ὁ λόγος` the oxia, which a text converted word by word
  mixed. `"tonos"`, now the default, writes what NFC gives, and `"oxia"` the
  oxia in every word. Polytonic output changes code points, not letters: a
  text that NFC normalizes is unchanged, and most fonts draw the two forms
  alike. `"system"` throws an
  `OptionError`, with no `replacement`: no value writes what it wrote.
- **`greek.questionMark` and `greek.anoTeleia` lose `"canonical"`,** which
  wrote what `"semicolon"` and `"middle-dot"` write, the characters to
  which normalization maps the Greek question mark and ano teleia: those
  are now the defaults, and `"greek"` still writes U+037E and U+0387. The
  output does not change; `"canonical"` throws an `OptionError` whose
  `replacement` names the value that wrote the same.
- **Preset metadata: `scope` is now `domains`, and `outOfScope` is
  removed.** `domains` lists the fields the reference applies to (`Ancient
  Greek`, `Biblical studies`), which `scope` named as the character options
  name the boundary of a preset's characters (`characters.scope:
  "preset"`). `outOfScope` was `"engine-default"` for every preset, which
  applies the ordinary rules beyond its repertoire, as a preset named in
  the options always does; `characters.outOfScope` says what happens
  there. The type `PresetOutOfScopeBehavior` goes with it; in Python, the
  dictionary loses `out_of_scope` and has `domains`.
- **Types: one name for each concept in TypeScript and Python.**
  `DiacriticOptions`, `CharacterAliasDefinition`, and
  `CustomCharacterDefinition` are now `DiacriticsOptions`, `CharacterAlias`,
  and `CustomCharacter`, as the Python package names them; the group's type
  is named after its key, as the others are.
- **The validation code `incompatible-diaeresis-breathing` is now
  `conflicting-diaeresis-breathing`**, as the other codes of two marks that
  cannot go together on one grapheme are (`conflicting-breathings`,
  `conflicting-coronis-breathing`).
- **Python: argument errors in Python's terms.** A text, or a string of a
  list, that is not a `str` raises a `TypeError` that names its Python type,
  and the string's rank in the list (`received NoneType at index 1`); bytes
  are told to be decoded first. The engine's message spoke JavaScript
  (`received null`, `received number`), or JSON for bytes. A format that is
  not a string raises the `ValueError` of an unknown format, with its Python
  value (`Unknown format: None`) (#293).
- **Playground.** The header's contents are as wide as the page's blocks,
  and line up with their edges at every width; on a phone, the first link
  under the bar reads "Docs", as in the bar (#299).
- **Site analytics.** The documentation site and the playground count their
  visits with Cloudflare Web Analytics, without cookies; the playground's
  address, which carries its text, is not counted as a view at each change
  (#302).

### Removed

- **`applyGreekOrthography()`, from `@humanities/greek-conversion/document`.**
  It returned the document with part of the Greek writer's orthography
  applied (case, numerals, monotonic accentuation, capital marks), but not
  the rest (the accent of `καί`, the elided stop, the sigma shapes, the iota
  subscript), which the writer applies itself: exported, that division
  between the two would have been a promise. `encode(document, "greek",
  options)` applies the whole of it, to its own copy of the document.

### Fixed

- **Numeral signs read through what does not show, in the readers too.**
  Since #304, a numeral reads through a zero-width character or a mark on a
  keraia or digit when it looks at its neighbours. The readers' own windows
  did not, where they decide whether a final sigma before the keraia is a
  stigma or a spacing tonos a keraia: `1\u200Bςʹ` gave `1\u200B#2#` in Beta
  Code, where `1ςʹ` gives `1s2#`, and `α\u200BΒ΄` gave `a\u200B*b#`, where
  `αΒ΄` gives `a*b΄`. They now give the same (part of #306).
- **A breathing after the `v` or `f` of an upsilon.** Under
  `transliteration.upsilon: "y-with-ou-v-f"`, the writer writes the smooth
  breathing of such an upsilon on the `v` or `f` under `smoothBreathing:
  "greek"` (`αὐτός` gives `af̓tós`), which the reader read as a literal
  after it: the conversion was lossy. A breathing after the `v` or `f`,
  before or after the quantity, is now that upsilon's, as its quantity and
  overline are. An accent there stays a literal: the writer moves it onto
  the vowel before. Before such a literal, the breathing stays one too, as
  before: read as the upsilon's, it could have the writer write that
  upsilon `y`, whose mark the literal would then become. Marks that passed
  through as literals are now converted, and a target that does not write
  one leaves it out and reports it: a breathing, a quantity typed after the
  breathing (`av̓̄` gives `af`, as `av̄̓` does), the case of a capital whose
  breathing is written `H` (`aF̔` gives `Haf`), a rough breathing within a
  word, written `h` after the consonant (`tav̔` gives `thaf`) (part of #292).
- **A final sigma before the keraia, without the marks that kept it a
  sigma.** In Beta Code, `s2` before the keraia reads back as the stigma
  where the letters before it make a numeral with it, as `ς` does in Greek.
  The writer decided on the marks of the source: `ἰςʹ`, with the breathings
  removed, gave `is2#`, which read back as `i#2#`. It now reads the letters
  with the marks that the output writes, and writes such a sigma as the
  stigma, as Greek output, `ιςʹ`, reads back. Greek output under
  `greek.symbolForms: "standard"` does so too: it gave `ιςʹ`, then `ιϛʹ`
  (part of #291).
- **Numerals parted by what does not show.** Under
  `text.numerals: "decimal"`, a zero-width space, joiner, or non-joiner, a
  word joiner, a soft hyphen, the combining grapheme joiner, or a combining
  mark on the keraia or on a digit kept two numerals, or a numeral and a digit, from
  being side by side, and both were written as numbers, which show as one:
  `αʹ\u200Bβʹ` gave `1\u200B2`, shown `12`. A numeral now reads through
  them when it looks at its neighbours, and such numerals stay letters, as
  do letters after a letter of their word that such a character follows
  (`α\u200Bβʹ`, shown `αβʹ`, gave `α\u200B2`) (part of #291).
- **The overline of an upsilon written `v` or `f`.** Under
  `transliteration.upsilon: "y-with-ou-v-f"`, the writer writes the overline
  of such an upsilon on the `v` or `f` (`ευ̅` gives `ef̅`), which the reader
  read as a literal after it: the conversion was lossy. An overline after
  the `v` or `f` of such an upsilon now reads back as the upsilon's, as a
  quantity there does (part of #292). From transliteration, such an overline
  is therefore left out, and reported, where the target does not write it
  (`af̅` gives `af` under `sbl-general` with that upsilon, where it gave
  `af̅`), and a quantity after it is that upsilon's, which no style writes
  on `v` or `f`.
- **Numerals side by side with letters out of scope.** Under
  `text.numerals: "decimal"`, a letter that character options keep out of
  their scope split a chain of numerals side by side, which stay letters,
  so that a numeral after it was written as a number, and the output read
  back as another chain: `͵α͵βʹγʹ`, with alpha out of scope, gave `͵α͵βʹ3`
  in Greek, then `1000͵βʹ3`. The kept letters of such a chain are now a
  link of it, where the output reads them back as letters, in the format
  they are spelled in (#290).
- **Numerals as a transliteration reads them back.** Under
  `text.numerals: "decimal"`, a transliteration that reads letters of
  numerals otherwise gave an output that a second conversion changed: the
  numerals of a chain that stays letters, read back alone, became numbers.
  Under `keraia: "acute-comma"`, the acute of a right keraia after a vowel
  reads back as an accent, and a comma as the left keraia before the stigma or
  sampi only: `βʹαʹ` gave `b́á` under `bnf-ancient`, then `2á`, and `α͵βʹ`
  gave `a,b́`, then `a,2`. Under `longVowels: "omit"`, eta and omega without
  an iota subscript that the output writes read back as other letters, and
  under `upsilon: "y-with-ou-v-f"`, an upsilon written `v` or `f` as beta or
  phi where the options write them so: `αʹ͵η` gave `aʹ͵i` under
  `iso-843-type-2`, then `1͵i`. In every style, a nu before a velar reads
  back as gamma: `βʹνγʹ` gave `b́nǵ` under `bnf-ancient`, then `2nǵ`. The
  numerals of the document that the output would read alone are now written
  as numbers at once. Letters that make no numeral, which such an output
  reads as one, stay letters, an exception that the guarantees list (`ηαʹ`
  gives `iaʹ`, then `11`) (#300).
- **Python: the objects to release, after an interrupted release.** Options
  prepared and collected are released in each engine at the next call. If
  that release was interrupted (Ctrl+C) or failed, the objects of the
  engines not released yet were lost, and stayed in QuickJS until the end
  of the process; they now wait for the next call. An engine whose release
  fails is not tried again at every call (#294).

## [1.0.0-rc.18] - 2026-12-03

Eighteenth release candidate for `1.0.0`. It changes no API. With V8
installed, the Python package gives each call to the engine where it should
take the least time, QuickJS for words and sentences and V8 for long texts
and batches, which starts only once it pays for its start; an interrupted
call is cancelled in V8, and the `greek_conversion` logger tells when each
engine starts. Three fixes change outputs: two alphabetic numerals side by
side, or a numeral with two letters of one order, are no longer written as
a number; and under `upsilon: "y-with-ou-v-f"`, the macron or breve of an
upsilon written `v` or `f` is left out rather than written on the consonant,
and read as that upsilon's where an earlier release wrote it. The reader of
transliteration splits a text in one pass, and a bench compares JavaScript
runtimes.

### Changed

- **Python: both engines, each for what it does best.** With
  `pip install "greek-conversion[v8]"`, the package no longer gives every
  call to V8: each conversion goes to the engine it should take the least
  time in, by its operation, its formats, and the length of its text, or of
  its strings together. QuickJS converts the words and the short sentences, whose
  calls V8 makes several times slower, and V8 the longer texts and the
  lists of strings; the two cross from about 150 characters into
  transliteration, 300 into Beta Code, and 50 with `convert_detailed()`.
  QuickJS starts at the first call given to it, and V8, some 70 ms and
  60 MB, once the time it would have saved pays for its start: a program
  that converts words and sentences, or one text of up to some 30,000
  characters into transliteration (58,000 into Beta Code, 9,000 with
  `convert_detailed()`), never starts it, and one that converts a corpus
  starts it after a few texts. A mini-racer that fails to start leaves
  QuickJS to convert, with a warning. Both give the same results.
  `set_engine("auto")` or `GREEK_CONVERSION_ENGINE=auto` asks for this
  mode, which needs V8, and `"quickjs"` or `"v8"` still gives every call
  to one; `engine_name()` returns `"auto"` in this mode.
  `python/scripts/engine_costs.py` measures the costs that the choice
  estimates. The `greek_conversion` logger, at the `DEBUG` level, tells
  when each engine starts, and why V8 does.
- **Python: V8 in a thread of its own.** V8 runs in a thread that makes
  it, closes it, and runs the event loop of its context; calls are made
  from any thread. mini-racer crashed at exit when V8 had been started in a
  thread that ended before it, and bound V8 to the event loop running when
  it started, which left it unusable once that loop closed: both happened
  with `set_engine("v8")` too, as in a pool of threads, or inside
  `asyncio.run()`. A conversion interrupted, by Ctrl+C for instance, is now
  cancelled in V8, which starts again at the next call given to it, rather
  than going on and holding up the calls that follow. When mini-racer was
  loaded outside the main thread, or by other code, V8 is closed before a
  fork, where the child would crash, and starts again in both processes;
  if another thread converts at the fork, the fork waits for its call, up to
  a second, after which the child converts with QuickJS in the auto mode,
  and raises a `RuntimeError` in the v8 mode. This applies to every fork of
  the process, `subprocess` with `preexec_fn` included.
- **Reading transliteration in one pass.** The reader splits the text into
  characters and lowercases them in one pass, from two tables filled when
  the module loads, which share the string of each Latin character and
  combining mark among its occurrences, rather than with `Array.from()`
  and a second loop: it reads transliteration about 12 % faster under Bun,
  and 2 to 3 % faster under Node.js; transliteration into Greek and
  `convertDetailed()` into transliteration gain a part of it. Filling the
  tables adds less than a millisecond to loading the library.
- **Python: `mini-racer` 0.14.1 or later.** The `[v8]` extra requires it:
  0.14 cancels a call, and 0.13.0 to 0.14.0 abort in a forked process at
  its exit.
- **Playground.** Its header is a bar fixed at the top of the page, as the
  documentation's, with the name in the centre and the links at the left;
  below 856 pixels, the name goes to the left and the links under the bar.
  The bar takes its form from the width of the page, without a script, so
  that it no longer moves at each loading. The header links of the
  documentation site ease their hover in, as the site's other links do.
- **Documentation.** Getting started, in TypeScript and in Python, normalizes
  a text right after the first conversion, with two examples that need no
  preset, polytonic Greek made monotonic and Beta Code in capitals brought
  back to the library's form; the transliteration in the BnF's convention
  goes to "Options and presets", after the presets it needs. The guide on
  smaller bundles now says that `core` is worth it in every case of its
  table: since the character options went into the main entry point, `core`
  gives a bundle a quarter to seven tenths smaller.

### Fixed

- **Numerals side by side.** Two numerals with nothing between them were
  written as one number, without a loss to tell it: `Α΄Β΄ Γυμνασίου`, the
  first and second years, gave `12 Gymnasiou` under the ALA-LC presets,
  and `κεφ. ιαʹιβʹ` gave `keph. 1112`, as `͵α͵β` gave `1000͵β`. Their
  letters now stay letters, as next to a digit, and so do those of a
  numeral whose units are `στ`, which ended it before the checks:
  `ιστʹ1` gave `161`. Reading is unchanged: the keraiai and stigmas of
  such numerals are read as before.
- **Numerals of one letter for each order.** A numeral has one letter for
  each order, hundreds, tens, units, as the spacing tonos typed for the
  keraia already required: after the keraia `ʹ`, and `#` in Beta Code,
  letters of one order were added up, `βαʹ` read as 3 and `ολʹ` as 100.
  They are now no numerals.
- **The quantity of an upsilon written `v` or `f`.** Under
  `transliteration.upsilon: "y-with-ou-v-f"`, as in ISO 843 Type 2, the
  macron or breve of the upsilon of a diphthong went onto the consonant
  that writes it: `εῡ` gave `ef̄`, which read back as `εὐ̄`, and
  `Εῡ̓βοια` gave `’Ev̄voia`, which read back as an invalid document. It is
  now left out, as its accents are moved, and reported as lost. The accents
  and the quantity now follow the letter: an upsilon written `y`, in a
  numeral after a rough breathing or where the options remove the
  diaeresis of a hiatus, keeps them, where its accent went onto the vowel
  before it (`αὕʹ` → `ahýʹ`, not `áhyʹ`; `Ταΰγετος` → `Taýgetos` under
  `iso-843-type-2` with `diacritics.diaeresis: "remove"`, not `Táygetos`),
  and its coronis is written `᾽` under `coronis: "greek"` (`καὐ̔ʹ` →
  `kahy᾽ʹ`, not `kahy’ʹ`, which lost it). Under `text.numerals:
  "decimal"`, a numeral whose upsilon written `v` or `f` has a quantity is
  written as a number, since the output reads back as one (`͵εῡ` →
  `5400`, not `͵ef̄`, which read back as `5400̄`).
- **A quantity after `v` or `f`.** Under `transliteration.upsilon:
  "y-with-ou-v-f"`, where the reader takes the `v` or `f` after a vowel for
  the upsilon of `αυ`, `ευ`, `ηυ`, a macron or breve after it, as rc.17
  wrote that upsilon's quantity (`ef̄`), is read as that quantity (`εῡ`),
  rather than as a literal after it: the Greek output was `εὐ̄`, which did
  not convert to itself. So is one after the `e` with a circumflex that
  the upsilon gives back under `longVowels: "omit"`, as in ISO 843 Type 2
  (`êf̄` → `εῡ͂`, not `εῦ̄`).

## [1.0.0-rc.17] - 2026-11-30

Seventeenth release candidate for `1.0.0`. It changes the API: converters
are gone, and their configuration is now a group of the conversion options,
`characters`, which the conversion functions of the main entry point take
and `prepareOptions()` prepares once; a preset holds a text to its
characters with `characters: { scope: "preset" }`. `StyleOptions`, the
options without that group, types the `core` and `document` entry points,
which refuse it. The output is unchanged, except two messages, which name
the scope of the character options instead of a converter's repertoire. The
Greek passages of a text convert with character options too; the playground
gives its code in Python as well as in TypeScript; and the search of the
documentation site keeps to the documentation of the page, TypeScript or
Python. The [migration guide](MIGRATION.md#updating-from-100-rc16) gives the
counterpart of each name of rc.16.

### Changed

- **Character options replace converters.** `createConverter()`, the
  `Converter` type of what it returned, and the converter's own types are
  removed. The conversion functions of the main entry point, `convert()`,
  `reencode()`, `convertDetailed()`, `convertGreekPassages()`, and
  `convertGreekPassagesDetailed()`, take the same definitions as a group of
  their options, `characters`: `aliases`, `custom` (a converter's
  `characters`), `repertoire`, `exclude`, `outOfScope` (its
  `outOfScopeBehavior`), and `scope`. A preset named in the options is still
  its style alone; `scope: "preset"` also holds the text to its characters, as
  a converter that bound it did, and refuses to be given without a preset.
  `prepareOptions()` prepares character options with the others, and makes
  what they look for in the text once, as `createConverter()` did. One object
  now carries what a conversion does, and the combinations that a converter
  refused, its preset with options prepared otherwise, have no counterpart.
  `ConversionResult` has `diagnostics` always, empty without character
  options. The errors name the options by their path
  (`characters.exclude[0]`); a key of the group given at the top level, as a
  converter's configuration took it, or a key of that configuration renamed in
  the group, gives its path in `replacement` (`exclude` →
  `characters.exclude`, `characters.characters` → `characters.custom`). The
  diagnostics of a character out of scope, and the loss of a letter kept out
  of it, say "the scope of the character options". Character options apply to
  reading and writing alike: `source.characters` is refused. The functions of
  the `core` and `document` entry points, and `resolveConversionOptions()`,
  refuse them, and options prepared with them, so that a bundle of `core`
  stays without them; a bundle of `convert()` from the main entry point holds
  them, about 34 kB (11 kB with gzip). Their types say so: they take
  `StyleOptions`, the options without `characters`, which `core` and
  `document` export in place of `ConversionOptions`. The preset metadata's
  `outOfScopeBehavior` is now `outOfScope`, as the option, and the export
  `CharacterRepertoireDefinition` is removed with the converter's types. The
  Python package follows: `characters=` in place of `create_converter()`,
  `Converter`, and `ConverterConversionResult`, with the types
  `CharacterOptions` and `StyleOptions`, which `resolve_conversion_options()`
  takes, and `ConversionResult.diagnostics`. See the [migration
  guide](MIGRATION.md#updating-from-100-rc16).
- **Documentation.** The guide on converters, options, and errors is now
  the guide on options, characters, and errors (`/guide/options/`): it goes
  from checking and preparing options to a preset's style and its scope,
  adding, restricting, or excluding characters, and preparing character
  options once. The guide on smaller bundles no longer gives speed as a
  reason to choose `core`: given the same prepared options, both entry points
  convert at the same speed, and what counts is preparing options. The
  reference on character extensions opens with a table of the character
  options.

- **The documentation site.** Its search keeps to the documentation of the
  page, TypeScript or Python, and leaves out the choice between them; its
  results name the entry point of a function (`convert() (core)`), and leave
  out the lines that say where a declaration is defined and the signatures
  of the Python reference, which repeated the page. On a phone, the results
  start under the field, without a gap; between 800 and 1100 px, the field
  no longer shows a Cancel beside its cross. The selector of the
  documentation, TypeScript or Python, has the height of the search field,
  and keeps a neutral frame on a Python page, with its name in orange. The
  site no longer takes a tag of the `0.x` series for the release it serves:
  the tag `v0.14.5`, set on a commit of `main`, had made it show the
  documentation of `main` as `0.x`.
- **Playground.** Its conversion controls, segments, menus, and buttons,
  have one height, one size of text, and one width of frame; on a phone,
  every block keeps the same inner margin. The masthead's link to the
  documentation reads *Docs*. The Python package is "a Python package", not
  "a Python library", wherever the site and the READMEs name it.

### Added

- **The Greek passages of a text, with character options.**
  `convertGreekPassages()` and `convertGreekPassagesDetailed()` convert the
  Greek passages of a text with the characters and scope of the character
  options; the detailed form reports their diagnostics. Their Greek
  spellings, those of the aliases and of the custom characters, belong to
  the passages, whatever characters they are made of. In the Python package,
  the `_many` forms of `convert()`, `reencode()`, and `convert_detailed()`
  take character options and prepare them once for all their strings. When
  one of the strings is rejected, the `CharacterScopeError` gives its rank in
  the list (`index`), and locates the characters in it.
- **Playground.** The *Code* tab gives the conversion in TypeScript or in
  Python, as a call to the Python package with its options in snake_case,
  and with `reencode()` when the text stays in its format; the character
  options of the *Characters* tab are written as the `characters` of the
  call. The reader's choice of language is remembered. The links of the
  Python documentation open the playground with `?docs=python`: its code is
  then in Python, and its link to the documentation leads back to the Python
  one. The masthead and the footer name the Python package on PyPI, beside
  npm and JSR. The code's Copy is an icon in its top right corner, as in the
  documentation, and the two-way switches of the Code and Document tabs take
  the blue and the orange of the logo.

### Fixed

- **An alias in capitals under `text.letterCase`.** An alias's letter was
  written with the letter case of the whole text before it was read, so that
  the reader never saw the capital, and the change of case went unreported:
  `Þ`, an alias of `Th`, converted in lowercase gave `θα` without
  `changed-case`, where `Tha` reports it. The letter is now written in its
  own case, and the output's case is applied by the writer, as for the
  letter itself.
- **`core` without options.** The functions of `core` converted without
  options more slowly than the main entry point, by 30 to 60 % on a word:
  they did not keep what they derived from the defaults between calls. They
  now convert as fast as it does, or a little faster.
- **Prepared options of another copy of the library.** The main entry point
  refused them as if it did not take prepared options. The error now says
  that they come from another copy, or a wrapper, and what to write instead.

## [1.0.0-rc.16] - 2026-11-28

Sixteenth release candidate for `1.0.0`. It changes no output and no API.
CommonJS code loads the npm package with `require()`, and the package asks for
Node.js 22.13 or later instead of 24; the stability policy now promises the
Node.js versions that are maintained. The migration guide opens with the path
from `0.14.x`, the Python documentation has a page on performance, and the
social cards give the sentence that describes the project.

### Added

- **`require()`.** CommonJS code loads the npm package with `require()`, as
  Node.js loads ES modules, and gets the same module as `import()`.
  TypeScript resolves its types there from version 5.8, under
  `module: "nodenext"`. Each entry point of the package's `exports` now has
  one target, without the `import` condition, which made `require()` fail with
  `ERR_PACKAGE_PATH_NOT_EXPORTED`. The package is still ESM-only.

### Changed

- **The social card gives the sentence that describes the project**, in its
  short form: "Convert Ancient, Byzantine, and Modern Greek to and from Beta
  Code or Latin script, with atomic options composed into standards-based
  presets, and information-loss diagnostics." It takes four lines; the
  card's body is lowered so that the text starts where the three lines of
  the earlier card did, which GitHub shows on a wide screen. The pages of
  the Python documentation give a card of their own, with the same text and
  a foot of its own: "For Python", as the Python logo has it, and `pip
  install greek-conversion`. `scripts/check_metadata.ts` checks both text
  alternatives against the cards.
- **Node.js 22.13.** The npm package asks for Node.js 22.13 or later in its
  `engines` field, instead of 24. The test suite runs there too, and the
  library gives the same output as under Node.js 24, also under the releases
  of Node.js 22 that ship Unicode 16 instead of 17. Node.js 22 is maintained
  until April 2027. The [stability policy](docs/stability.md#runtimes-and-unicode)
  now promises the Node.js versions that the Node.js project maintains: a
  minor release raises the minimum only once the versions below it are no
  longer maintained.
- **Documentation.** The migration guide opens with the path from `0.14.x`,
  before the notes on each prerelease: the package's new name, and the
  counterparts of the helpers `removeDiacritics()`,
  `removeGreekVariants()`, and `applyGreekVariants()`, with the cases where
  they differ. The README and the getting-started page point the users of the
  unscoped `greek-conversion` package, the `0.14.x` series, to it. The Python
  documentation has a page on performance: the times of both engines beside
  Node.js, where they cross (from about 150 characters a call into
  transliteration, and 300 into Beta Code, V8 is the quicker), many strings in
  one call, and what each part of a call costs.

## [1.0.0-rc.15] - 2026-11-27

Fifteenth release candidate for `1.0.0`. A Python package, `greek-conversion`
on PyPI, runs the library with the same results, its functions and options
written in snake_case. ISO 843, ALA-LC Modern, and BnF write a double rho
without breathings `rr`, as their tables do (`transliteration.rho:
"marked"`), and `bnf-core` is now `bnf-ancient`. A bundle of the `core` entry
point with a preset is 2 to 13 % smaller with gzip, the error for an unknown
option, preset, or format suggests the name that was likely meant, and every
page of the documentation site is also in Markdown, listed in `llms.txt`.
Fixes make more outputs convert again to themselves, in numerals, rough
breathings, Beta Code, and title case, and `convertDetailed()` reports more
of what does not convert back. Outputs change: the migration guide says how.

### Added

- **A Python package, `greek-conversion` on PyPI**, runs the library in a
  JavaScript engine embedded in Python, with the same results, losses, and
  positions. Its functions and option keys are written in snake_case
  (`convert_detailed`, `long_vowels`), its positions count characters as
  Python does, and `convert_many()`, `reencode_many()`, and
  `convert_detailed_many()` take a list of strings in one call.
  It lives in `python/` and is published with each release; the stability
  policy covers it, and the documentation site has a Python documentation,
  from `/python/`, which the header's selector leads to.
- **`transliteration.rho: "marked"` writes the `h` of rho only for a rough
  breathing that Greek writes**, the second rho of a pair included, and
  reads every `rh` as one: `Πύρρος` gives `Pýrros`, `ῥήτωρ` `rhḗtōr`.
- **The error for an unknown option, preset, or format says what was likely
  meant.** A name written in another case or with other separators is named
  as it is written: `transliteration.long_vowels` suggests
  `transliteration.longVowels`, `ISO-843-type-2` suggests `iso-843-type-2`,
  and `betacode` suggests `beta-code`. A key given in the wrong group, or
  outside a group, names its group: `greek.eta` suggests `transliteration.eta`,
  and `letterCase` `text.letterCase`. Otherwise, an unknown preset or format
  lists the accepted ones. Only the message changes: `path`, `accepted`, and
  `replacement` are as before.
- **The documentation site gives every page in Markdown as well**, at its
  address followed by `index.md`, and lists them in `llms.txt`, after the
  llms.txt convention, for the coding agents that read documentation: the
  build writes them from the pages and the sidebar. `context7.json` tells
  Context7, an index of documentation that coding agents query, what to
  read and what to leave out, such as the examples of the `0.x` API in the
  migration guide. The API documentation of `convert()`,
  `convertDetailed()`, and `createConverter()` gives examples.

### Changed

- **The sentence that describes the project names the atomic options**:
  "Convert Ancient, Byzantine, and Modern Greek between Greek script, Beta
  Code, and Latin script, with atomic options composed into standards-based
  presets, and information-loss diagnostics." The presets are sets of the
  options, which also combine beyond them. Every copy of the sentence
  follows, but for the social card and its text alternative, which wait for
  the card to be drawn again.
- **The preset `bnf-core` is now `bnf-ancient`**, and its prepared options,
  exported by `./presets`, `bnfAncient`. Its name came from a profile of the
  BnF rules that apply mechanically; the preset now writes the whole BnF
  transliteration of Ancient Greek, except the variants for access points
  and the numerals of the *Iliad* and the *Odyssey*, which depend on the
  item catalogued. `bnf-ancient` stands beside `ala-lc-ancient`. The old
  name throws an `OptionError` whose `replacement` is the new one, until a
  minor release after `1.0.0` removes it. The preset `perseus` is titled
  "Perseus Beta Code — Letters and diacritics": it covers the whole Perseus
  subset, which its former title, "Core subset", did not say.
- **ISO 843, ALA-LC Modern, and BnF write a double rho `rr`.** The tables of
  ISO 843 (both types) and of ALA-LC for Modern Greek write `h` only for a
  rough breathing that Greek writes, and the BnF only for a rho that bears
  one (§ 4.3.5). `iso-843-type-1`, `iso-843-type-2`, `ala-lc-modern`, and
  `bnf-ancient` wrote the second rho of every pair `rh`, as classical studies
  do: `Ερρίκος` gave `Errhíkos` under `iso-843-type-2`, and now gives
  `Erríkos`. They select `transliteration.rho: "marked"`, and so read every
  `rh` as a rho with a rough breathing: `Errhíkos` reads back as `Ερῥίκος`,
  where it read back as `Ερρίκος`.
- **`convertDetailed()` into transliteration under `longVowels: "omit"`
  (ISO 843 Type 2) takes 15 to 20 % less time.** It read its output twice
  when the output's letters read back as others, as eta written `i` does in
  nearly every text: it now reads it once, with the positions of its
  tokens.
- **A converter bound to `bnf-ancient` or `tlg-core` converts nearly as
  fast as `convert()`**, 10 to 17 % faster on a long text: their
  repertoires hold every character, and the converter no longer checks
  each letter.
- **Greek converts into transliteration 3 to 5 % more slowly, and with
  monotonic accentuation about 6 % more slowly**, for the fixes below: the
  transliteration writer checks more cases for each letter (rough
  breathings in numerals, merged `h`, quantity marks), and monotonic
  accentuation looks for a hiatus that a removed mark showed.
- **A bundle of the `core` entry point with a preset or the defaults is 2
  to 13 % smaller with gzip**, the more so as it uses fewer formats. It
  keeps only the code of the options it can take:
  - the accent of καί, monotonic accentuation, the stigma read as `στ`, the
    letter case of the whole text, and collapsed whitespace, which no preset
    takes, come with the resolution of options, which links them to the
    options that take them, and so with `prepareOptions()`;
  - the tables of the formats that a bundle does not use, which esbuild kept
    since calls built them, are built in functions annotated as pure.

  Greek to transliteration with a preset weighs 45.8 kB, 15.3 kB with gzip,
  where it weighed 51.3 kB and 17.0 kB. `prepareOptions()` adds 18.0 kB to
  such a bundle, 5.4 kB with gzip, where it added 9.0 kB and 2.7 kB. The
  steps add 0.9 kB to the main entry point, 0.3 kB with gzip; with the
  fixes below and the suggestions of its errors, `convert()` from the main
  entry point weighs 91.3 kB, 29.7 kB with gzip, where it weighed 85.7 kB
  and 27.8 kB. Outputs do not change.
- **Documentation.** The API documentation of `greek.capitalMarks` and
  `text.letterCase` says what the code does: the search for the word nearest
  to a capital on its own stops at a number or a numeral, past which it
  finds none (`ΘΕΟΣ ιβʹ Θ` gives `THEOS ibʹ Th`), where it said that the
  search passed numerals. The guarantees name the cases that a second
  conversion still changes: a vowel with both a coronis and a breathing, or
  an upsilon with an iota subscript, which `validateDocument()` rejects;
  monotonic accentuation under `longVowels: "omit"`, where `ή` gives `í`
  under `iso-843-type-2`, then `i`; the Latin letters of a Greek source,
  which Beta Code reads as Greek (`hʹ` gives `h#` under ALA-LC, which reads
  back as 8); the BnF keraia after a word with an accent, under monotonic
  accentuation; a coronis written as an apostrophe in a numeral, under
  decimal numerals; and a combining mark that no reader knows after a
  coronis written as an apostrophe, in title case. They and the performance
  guide say that `convertDetailed()` from or into Beta Code takes seconds on
  thousands of combining marks on one letter. The limitations of the presets add the monotonic accentuation of
  `iso-843-type-2`, the dot below (`?`) that `tlg-core` and `perseus` do not
  read, the en dash `%19` of the TLG, and the `j` that the Perseids mapping
  reads as a final sigma. The README gives each period a point of its own,
  and with Getting started presents the atomic options of which the presets
  are made.

### Fixed

- **Two outputs of the transliteration writer convert again to
  themselves.**
  - Under ISO 843 Type 2, eta is written `i` and reads back as iota: with a
    rough breathing after a vowel, it is the second vowel of a rough
    diphthong, whose `h` goes before the pair. The writer put the `h` before
    the eta, where a second conversion moved it: `κεἡ` gave `kehi`, then
    `khei`. It gives `khei` at once, as for an eta before an iota (`ηἱ`).
  - A smooth breathing that marks a hiatus before an upsilon is written as
    a diaeresis on the upsilon where the reader would not infer it, as the
    reader reads a `y` after a vowel. The writer left out the diaeresis
    inside a word too, where the reader infers no breathing: `ke̓u`, in
    transliteration, gave `key`, then `keÿ`, and so did `ce̓u`, whose Latin
    `c` is a letter of the word. They give `keÿ` and `ceÿ` at once.
- **A capital vowel with a rough breathing keeps its case after `t`, `p`,
  or `r` in transliteration.** The `h` forms a letter with the consonant
  before it (`th`, `ph`, `rh`, and `kh` under `chi: "kh"`), which reads back
  with the consonant's case. The writer put a capital on the `h`, which was
  lost: `ρἉ` gave `rHa`, then `rha`, and `r#1521(`, from Beta Code, `rHou`,
  then `rhou`. The `h` now takes the case of the consonant, and the vowel
  keeps its own: `ρἉ` gives `rhA`, which reads back as `ῥΑ`. The loss of the
  breathing is reported as before.
- **Beta Code writes a letter kept as text with the marks that compose
  with it as the character they make.** The reader keeps a character such
  as `é`, which is no Beta Code, as text. Greek and transliteration read
  it as a letter and its mark, which Beta Code wrote apart: `é` in a Beta
  Code source gave `é` in Greek, called lossless, which gave `e` and an
  acute in Beta Code again, read back as an epsilon and a mark kept as
  text. Beta Code now writes `é`, and `Valéry`, in Greek, gives `valéry`,
  whose `é` reads back as itself; only the letters that Beta Code reads as
  Greek are reported. A letter of another script with marks that compose
  with no character is written with its marks in their canonical order, as
  Greek writes them.
- **A rough breathing on the second vowel of a pair in a numeral reads
  back in transliteration.** A numeral has no diphthong, and the reader
  leaves the breathing on the vowel that its `h` precedes. The writer put
  the `h` before the pair, as for a diphthong: `αἱʹ` gave `haiʹ`, read back
  as `ἁιʹ`, and `εὑʹ` gave `heuʹ`, then `heyʹ`. The `h` now precedes its
  vowel, and an upsilon is written as outside a diphthong: `αἱʹ` gives
  `ahiʹ` and `εὑʹ` `ehyʹ`, both without loss. Under the BnF keraiai, the
  rule holds where the right keraia reads back as one, written `ʹ` after an
  accent (`αὗʹ` gives `ahŷʹ`, where `haûʹ` read back as `ἁῦʹ`). Where the
  keraia, or a coronis written as an apostrophe on the pair, may read back
  as no numeral, the pair is written as before.
- **Under decimal numerals, transliteration writes as a number a numeral
  whose marks it leaves out.** The letters of a numeral are written as a
  number when they carry no mark that the output keeps. Transliteration
  does not write the smooth breathing by default, nor the coronis, nor a
  quantity mark on epsilon or omicron, and the reader infers no breathing
  in a numeral: `ἀʹ` gave `aʹ`, read back as `1`, and `͵αἰ` gave `͵ai`,
  read back as `1010`. They give `1` and `1010` at once.
- **A macron on eta or omega reads back in transliteration.**
  - By default, eta with a macron is written `ē̄`, as eta with a breve is
    written `ē̆`, but the reader dropped the second macron: `η̄` gave `ē̄`,
    then `ē`. It reads it as the letter's, and `η̄` converts back and forth
    without loss, as `ω̄` does under ISO 843 Type 1, whose `ō̄` the reader
    dropped too. As on `ē̆`, no smooth breathing is inferred on a vowel with
    a quantity mark: `ē̄` gave `ἠ`, and gives `η̄`.
  - Under `longVowels: "omit"`, omega is written `o`, and eta `e` unless
    `eta: "i"`, and their quantity marks read back otherwise: under ISO 843
    type 2, `ω̄` gave `ō`, read back as omega without the macron, and `ω̆`
    gave `ŏ`, read back as omicron. They take no quantity mark, as epsilon
    and omicron do, and the loss is reported.
- **Title case leaves small the letter after an apostrophe that follows a
  Latin letter.** An apostrophe between two letters does not start a word,
  but title case counted only the Greek letters before it, although a Latin
  letter next to Greek ones is a letter of their word since `1.0.0-rc.14`:
  `l’ἀνήρ` gave `l’Ἀνήρ` in Greek, and `l’Anḗr` in transliteration, which a
  second conversion wrote `L’anḗr`. It gives `l’ἀνήρ`, and `l’anḗr`, whose
  Latin `l` then reads as a lambda. So it does after a Latin letter with a
  combining mark (`é’ἀνήρ`), and after a letter that a converter keeps out of
  its scope. A letter kept after such an apostrophe is small too: with alpha
  out of scope, `τ’ἀνήρ` gave `Τ’Ἀνήρ`, and gives `Τ’ἀνήρ`.
- **A converter reports a letter kept out of its scope whose output does not
  convert back.** A kept letter is written as its source spells it, and the
  target may read that spelling as other characters:
  - with alpha out of scope, `a)` and `*a`, from Beta Code, gave `a)` and
    `*a` in Greek, which convert back to `a]1` and `%2a`;
  - with stigma out of scope, `a#2b` gave `α#2β`, which converts back to
    `a%1012b`;
  - with alpha out of scope, `1’a`, under ISO 843, gave `1’a` in Greek,
    whose apostrophe transliteration writes again as a modifier letter
    (`1ʼa`), lest it read back as a smooth breathing.

  `convertDetailed()` called these conversions lossless. It now reports such
  a letter as a literal that the target does not represent
  (`unrepresented-literal`), and so the letters kept with marks when the
  output does not convert back as a whole: the target may read their
  combining marks apart, and a numeral after them otherwise (`ᾆωʹ` gives
  `ᾆōʹ`, whose `ōʹ` reads back as 800 under decimal numerals). A lossless
  conversion now converts back to its source without exception: the
  guarantees no longer except the marks of kept letters. The check converts
  back each spelling of a kept letter once, and the whole output only when a
  letter kept with marks would otherwise leave the conversion lossless.
- **Five more inputs convert in a time proportional to their length.** In
  each, every letter of a long run read the rest of the run again:
  - letters under one overline written into Beta Code, and `<…>` read from
    Beta Code;
  - omegas before `y`, read from transliteration under ISO 843 Type 2;
  - capital stigmas and sampis written under `bnf-ancient`;
  - signs `ϗ` written without spaces under `greek.kaiAccent: "modern"`;
  - in a converter bound to ALA-LC, its stigmas, sampis, and koppas, and in
    one bound to ISO 843, every letter under decimal numerals.

  Each conversion keeps what it reads once for the whole run. Under
  `kaiAccent: "modern"`, 8,000 signs `ϗ` took 10 s and now take a few
  milliseconds. `tests/scaling_test.ts` checks each of these inputs.
- **`convertGreekPassagesDetailed()` into Greek converts a long text.** It
  threw a `RangeError` past about 120,000 tokens, because it passed the
  spans of the Greek read back as the arguments of one call.
- **The transliteration reader finds its omegas after spacing signs** under
  ISO 843 Type 2. The reader marks an `o` before `y` as an omega, and turns it
  back into an omicron in a numeral (`oyʹ` gives `οϋʹ`). It noted the omegas
  by their place, then joined spacing signs to the tokens around them,
  after which the places no longer named the omegas. `῎oyʹ` gave `῎ωυʹ`, and
  `῎῎oy` threw a `TypeError`; they give `῎οϋʹ` and `῎῎ωυ`.
- **Monotonic accentuation shows a hiatus that a removed mark showed.**
  Where a breathing or an iota subscript on the first of two vowels that
  would form a diphthong was the only sign of their hiatus, the second
  takes a diaeresis, as in words in capitals: `ἀυτμή` gives `αϋτμή`,
  `ἀίδηλος` `αΐδηλος`, in every format. Transliteration wrote `ay` for
  `ἁυ`, which read back as `aÿ`. A word that the hiatus makes two syllables
  keeps its accent: `ἐὺ` gave `ευ`, as a monosyllable, and gives `εΰ`.
- **A numeral next to a digit is not written as a number.** Under
  `text.numerals: "decimal"`, as the ALA-LC presets select, `͵α͵β` gave
  `1000͵β`, which converted again to `10002000`, and `1αʹ` gave `11`. Such
  a numeral now stays as written: `1αʹ` gives `1αʹ`, and `1000͵β` converts
  again to itself.
- **The BnF keraia of a numeral of one syllable under monotonic
  accentuation is written `ʹ`.** An acute after its vowel read back as the
  accent of a monosyllable, which monotonic accentuation removes: `καʹ`
  gave `ká`, then `ka`. It now gives `kaʹ`.
- **`convertDetailed()` reports the breathings that `greek.doubleRho` adds
  to a double rho read from transliteration, where the source writes them.**
  Under `rho: "marked"`, `rr` is a double rho without breathings, and
  `greek.doubleRho: "smooth-rough"` wrote `ῤῥ`, called lossless, which
  converts back to `rrh`; under `bnf-ancient`, which writes the smooth
  breathing on rho, to `r̓rh`. They are reported as added
  (`added-diacritic`).
- **Under `nasalGamma: "nasal-medial-kappa"` (`ala-lc-modern`), `nk` at the
  beginning or end of a word reads back as `νκ`.** ALA-LC writes `γκ` as
  `gk` there, so `Φρανκ`, written `Phrank`, read back as `Φραγκ` and
  converted again to `Phragk`. Before a keraia, `γκ` is now written `gk`
  too: it was written `nk`, which now reads back as `νκ`, the numeral 70.
  `γκʹ` gives `gkʹ`, where it gave `nkʹ`.
- **Two tables no longer stay in bundles that do not use them.** esbuild
  kept the table of glyph variants in a bundle that imports a reader alone
  (0.8 kB), and the set of elided enclitics in a bundle of
  `convertDetailed()` (56 bytes), since it could not prove their values
  pure. `npm run npm:check` now fails when a bundle keeps a declaration
  that nothing in it reaches, which its tolerance on the sizes of the guide
  on smaller bundles did not see; `npm run docs:bundles` writes these sizes
  into the guide.

## [1.0.0-rc.14] - 2026-11-26

Fourteenth release candidate for `1.0.0`. `convertGreekPassages()` converts
the Greek passages of a text in another language and copies the rest, its
punctuation included. A letter that a reader keeps as text, such as a Latin
letter typed in a Greek word, is a letter of its word for every rule that
looks at the letters around it, and in transliteration, a capital on its own
takes the case of the words around it (`Θ, θ` gives `Th, th`). Transliteration
can write the ano teleia as a middle dot and, as French academic writing
does, eta with a grave and omega with a circumflex. A long word converts in a
time proportional to its length. Outputs change: the migration guide says
how.

### Added

- **`convertGreekPassages()` converts the Greek passages of a text** and
  copies the rest as it is, code unit by code unit, for Greek quoted in a
  text in another language. A passage is a run of Greek letters with their
  marks, and of the signs that only Greek uses, by their code points (the
  Greek question mark, the ano teleia, the koronis, the keraiai); the
  punctuation that Greek shares with other scripts is copied, glued to a
  Greek word or not, whitespace too, and the options apply to the passages
  only. The rules see the whole text: in `Voir λόγος ; cf. Θ. Δημητρίου.`,
  the `;` stays, and `Θ` before the period is an initial
  (`Voir lógos ; cf. Th. Dēmētríou.`), where converting word by word, as an
  application had to, lost the period. `convertGreekPassagesDetailed()`
  adds the losses and the spans of `convertDetailed()`. Both are in the main
  and `core` entry points; they read Greek, the only source in which another
  language can be told from the Greek, and take the format of the output (in
  `core`, a writer, or a format whole for the losses). A text takes 1.5 to 2
  times as long as its conversion as a whole. A bundle keeps them only if it
  imports them: `convertGreekPassages()` adds 1.7 kB minified, 0.7 kB with
  gzip, and `convertGreekPassagesDetailed()` 3.1 kB, 1.2 kB with gzip.
  `OptionError` moves to a module of its own, so that the bundles of the
  `core` entry point keep none of the tables of option values.

- **`transliteration.anoTeleia`** writes the ano teleia as the romanization
  tables do, `;` (`"semicolon"`, the default), or as Greek does, `·`
  (`"middle-dot"`). Under `"middle-dot"`, the reader reads a middle dot as
  the ano teleia, as it reads `;`, where it kept it as text: Greek output
  then writes the ano teleia without loss. A bundle grows by 0.2 kB
  minified, under 0.1 kB with gzip.

- **`transliteration.longVowels: "grave-circumflex"`** marks eta with a
  grave and omega with a circumflex, as French academic writing does: `ἠώς`
  gives `èôs`, `ὕλη` `hylè`, and `χώρα` `chôra`, or `khôra` with
  `chi: "kh"`. Under
  `eta: "i"`, eta is `ì`; stigma and sampi take the circumflex (`ĉ`, `ŝ`).
  The value requires `diacritics.accents: "remove"`, since the usage writes
  no Greek accent and `ὲ` would be written `è`; otherwise it throws an
  `OptionError` that names `diacritics.accents`. Read under it, `è` and `ê`
  are eta, and `ô` omega (`hylè, technê` gives `ὑλη, τεχνη`); the accents that
  the usage leaves out are not restored. Elsewhere, a grave on `e` remains an
  accent. A bundle that writes or reads transliteration grows by up to
  0.2 kB minified, under 0.1 kB with gzip, and `prepareOptions()` by 0.4 kB,
  0.1 kB with gzip.

### Changed

- **The sentence that describes the project names Byzantine Greek**:
  "Convert Ancient, Byzantine, and Modern Greek between Greek script, Beta
  Code, and Latin script, with standards-based presets and information-loss
  diagnostics." Standards count Byzantine Greek as Ancient, but a reader of
  "Ancient and Modern Greek" could not tell that the texts of the period are
  covered. The package's `description`, the README's tagline, the
  documentation of the main module, the home page and the description of
  the site, the abstract of `CITATION.cff`, the playground's description,
  and the opening of Getting started follow. The social card and its text
  alternative keep the earlier sentence until the card is drawn again.
- **A letter that a reader keeps as text is a letter of its word.** A
  literal that writes a letter, with its case, is one: a Latin letter in
  Greek, a Greek one in Beta Code or transliteration, and a letter that
  transliteration does not read. The rules that look at the letters around a
  letter count them, as they count a letter that a converter keeps:
  - a sigma before such a letter is medial (`sc`, in transliteration, gives
    `σc`);
  - title case capitalizes the first letter of a word only: `Kαζάρμα`, with a
    Latin `K`, as digitized texts have it, stays `Kαζάρμα`, where rc.13 gave
    `KΑζάρμα`;
  - monotonic accentuation keeps the accent of a word whose syllables it
    cannot count (`ùc` gives `ύc`), a monosyllable included (`Kαί`, with a
    Latin `K`, where rc.13 gave `Kαι`);
  - a word of one Greek capital takes its case from the Latin words around
    it, as from Greek words: under the default `greek.capitalMarks:
    "omit"`, `ABC Ἡ` gives `ABC Η`, and `abc Ἡ ΛΟΓΟΣ` keeps its breathing,
    where rc.13 gave `ABC Ἡ` and `abc Η ΛΟΓΟΣ`;
  - Greek letters glued to such a letter are a word, not a numeral: `mτ΄`
    stays `mτ΄` under `text.numerals: "decimal"`, where rc.13 gave `m300`;
  - a breathing on a vowel after such a letter is a coronis (`Oἰκία`, with
    a Latin `O`);
  - ISO 843 type 2 writes `μπ` before such a letter as `mp`, inside the word,
    not `b` (`abc`, re-encoded, gives `ampc`);
  - the transliteration reader infers no smooth breathing on a vowel after
    a letter that it does not read (`co` gives `cο`, where rc.13 gave `cὀ`,
    whose breathing Greek output read as a coronis), and under ISO 843, an
    apostrophe after such a letter is one (`c’a` gives `c’α`, where rc.13
    gave `cἀ`);
  - the transliteration writer starts no word after such a letter either:
    `cὀἱ`, with a Latin `c`, gives `co’hi` under ISO 843 type 2, not
    `cho’i`, whose `ch` would read back as a chi.

  A letter of a third script, such as a Chinese character, joins no Greek
  word. A bundle that reads a format grows by 0.2 to 0.5 kB minified, up to
  0.2 kB with gzip.

- **A capital on its own takes the case of the words around it.** In
  transliteration, a capital that stands alone, such as a letter name, is
  written in full capitals only where the nearest words on either side are
  in capitals and none is in small letters, as a word of one letter is in
  Greek; elsewhere, it keeps its first letter only. `Θ, ϑ, θ` gives
  `Th, th, th`, where rc.13 gave `TH, th, th`, and `ΘΕΟΣ Θ` still gives
  `THEOS TH`. This holds for every letter that transliteration writes with
  more than one Latin letter: `Φ` gives `Ph`, `Ῥ` `Rh`, and `Ξ`, with
  `transliteration.xi: "ks"`, `Ks`. It holds too for a vowel with a rough
  breathing on its own, which rc.13 wrote with its first letter only:
  `ΚΑΙ Ὁ ΛΟΓΟΣ` gives `KAI HO LOGOS`, and `Ὁ δὲ` still `Ho dè`. Latin words
  are words: `ABC Θ` gives `ABC TH`, and `abc Θ ΛΟΓΟΣ` `abc Th LOGOS`. A
  siglum among words in small letters takes its first letter only too
  (`η οργάνωση Χ και` gives `i orgánosi Ch kai` under ISO 843 type 2). A
  bundle that writes transliteration grows by 1.3 kB minified, 0.4 kB with
  gzip, and by 0.2 kB more if it writes Greek too; one that writes Greek
  only, by 0.3 kB, 0.1 kB with gzip.

### Fixed

- **Under `eta: "i"`, a length mark after a mark that the reader does not
  know no longer makes the i eta.** The reader moved the mark of eta to the
  front of the i's marks from anywhere among them, while marks after an
  unknown one are text: under ISO 843 type 1, `ι⃝̄`, an iota followed by an
  enclosing circle and a macron, gave `i⃝̄`, which read back as eta and gave
  `ī⃝`. It gives `i⃝̄`, which converts again to itself. The same held under
  `longVowels: "circumflex"`.

- **A diphthong of two capitals keeps them before lowercase text** in
  transliteration (#182). `ΕἹα` gave `Heia`, which lost the capital of its
  iota; it gives `HEIa`. A vowel with a rough breathing before a capital,
  without an accent to mark the hiatus (`ἙΙα`), gave `HEIa`, which read back
  as that diphthong and was written `Heia`; its output now converts again to
  itself, as `ἝΙα` does under the presets that drop the accent
  (`ala-lc-modern`, `ala-lc-ancient`, `sbl-general`).
- **The marks typed on a Greek koronis in transliteration are the vowel's**
  (#183). The reader puts the koronis (U+1FBD) on the vowel before it, and
  kept the combining marks after it as text, which joined the vowel when the
  output was read again, in another order: in monotonic Greek, `Ã᾽̈to` gave
  `Ά̈το`, then `Α̈́το`. They go with the koronis, onto the vowel (`Α̈́το`, at
  once). At the start of a word, a vowel with a koronis takes no smooth
  breathing besides, which Greek writes alike: `a᾽to` gave `ἀ̓το`, and gives
  `ἀτο`. A smooth breathing typed on the koronis is the koronis again, and a
  macron on eta or omega the letter's own length; under
  `transliteration.keraia: "bnf"`, a keraia after the koronis is written
  `ʹ`, since an acute there is the vowel's (`ψἀʹ` gives `psa᾽ʹ`). Of 2.9
  million conversions of a vowel, a koronis, and up to two marks that the
  reader knows, under eight sets of options, every output into Greek or Beta
  Code converts again to itself. Into transliteration, 12,096 do not; all but
  108 of them fail as well with the same marks typed on the vowel, before the
  koronis or without it.
- **A letter that a converter keeps out of its scope reads back as a letter
  of its word** (#173). The output of such a converter converts again to
  itself, and back to the source when `convertDetailed()` reports no loss,
  where final sigma, letter case, monotonic accentuation, or numerals read
  otherwise: with alpha out of scope, `σα` gave `sα` in Beta Code, which read
  back as `ςα`, and `έα`, in monotonic Beta Code, gave `e/α`, then `eα`. A
  second conversion still reads otherwise the marks of a kept letter spelled
  in its source format (`a+`), a kept letter in the target's own format, and
  a numeral after a kept letter whose mark the target reads apart, as
  `character-extensions.md` documents.
- **The transliteration reader reads back a vowel with both breathings**,
  which the writer writes after `h’` under the presets that write the smooth
  breathing as an apostrophe, and the vowel group whose second vowel has
  them: `Ὁ̓Υ` gave `H’OY`, which read back without its rough breathing, and
  `οὑ̓` gives `h’ou`.
- **A long word converts in a time proportional to its length** (#181).
  Its sigmas, its betas under `greek.medialBeta: "symbol"`, its `μπ` and
  `ντ` under the presets of Modern Greek, its dentals before sigma under
  `greek.dentalSigma: "assimilate"`, and its rough breathings inside the word
  read from transliteration each read the rest of the word to know whether
  they stood in a numeral. A conversion now keeps what it reads of a long
  word, for the letters that ask after the first: a word of 40,000 sigmas, as
  a text without spaces can make one, took 1.6 s to convert into Greek, and
  takes a few milliseconds, as does a word of Greek and Latin letters, which
  are letters of their word. A bundle grows by 0.25 to 0.3 kB minified, 0.1
  to 0.2 kB with gzip.

## [1.0.0-rc.13] - 2026-11-25

Thirteenth release candidate for `1.0.0`, which writes Modern Greek as its
orthography and its usage set it. Monotonic accentuation applies to Beta Code
and transliteration as it does to Greek, and keeps the accents that monotonic
orthography requires. Greek output writes words in capitals without accents
or breathings, as Greek usage does (`greek.capitalMarks`, `"omit"` by
default). The spacing tonos that Greek keyboards type for the keraia is read
as one after the letters of a numeral, and as the tonos of a capital before
it. The main entry point takes prepared options, a word converts a fifth to
a third faster, and transliteration a tenth faster. Outputs change: the
migration guide says how to keep those of rc.12.

### Added

- **Prepared options for the main entry point.** `prepareOptions()`, which
  the `core` entry point exported, is exported by the main one too, with the
  `PreparedOptions` type, and `convert()`, `convertDetailed()`, `reencode()`,
  `parse()`, `parseDetailed()`, `encode()`, and `resolveConversionOptions()`
  take prepared options in place of options, where they threw a
  `TypeError`. Prepared once, options other than a preset are checked and
  resolved once: a word converts about twice as fast, a clause 20 % faster.
  The presets of the presets entry point are taken as well, and
  `prepareOptions()` returns prepared options as they are. Prepared options
  given as `source`, as a group, or to a converter, which binds its own
  preset, and the copies that spreading makes of them, are still refused. A
  bundle that imports `convert()` grows by 0.3 kB minified, 0.2 kB with
  gzip.

### Changed

- **Words in capitals without marks.** Greek output writes words in
  capitals as Greek usage sets them: without accents, breathings, coronis,
  or quantity marks, with their
  diaeresis, and with one where a mark on the first of two vowels showed
  their hiatus (`Μάιος` in capitals gives `ΜΑΪΟΣ`, `ἀίδηλος` `ΑΪΔΗΛΟΣ`,
  where rc.12 gave `ΜΆΙΟΣ`, `ἈΊΔΗΛΟΣ`), or an iota adscript, which no mark
  tells from a hiatus (`Ἅιδης` gives `ΑΪΔΗΣ`). The disjunctive `ή` keeps
  its accent (`Ή`).
  A capital that begins a word in small letters keeps its marks, as a word
  of one letter does, unless the nearest longer words around it are in
  capitals (`Η Δ’ ΑΕΚΟΥΣ’`) or the text is set in capitals. The new
  option `greek.capitalMarks` selects it: `"omit"`, the default, or
  `"preserve"`, which writes every mark, as rc.12 did. `convertDetailed()`
  reports the marks removed and each diaeresis written. Beta Code and
  transliteration keep the marks. A bundle that writes Greek grows by 2.6 to
  2.7 kB minified, 0.9 to 1.0 kB with gzip.
- **ISO 843: the apostrophes read back.** Under the two ISO 843 presets, an
  apostrophe (U+2019) before the vowel group of a word reads back as the
  smooth breathing it writes (`’Athī́na` gives `Ἀθήνα`, `’eînai` gives
  `εἶναι`), and one between a vowel and a letter, in a crasis, as the coronis
  (`ka’gṓ` gives `κἀγώ`). Both were read as punctuation, so that
  `iso-843-type-1` lost the smooth breathings of a polytonic text: it now
  converts one back without loss, and a polytonic transliteration after ISO
  843 re-encodes as monotonic. `transliteration.smoothBreathing` and
  `coronis` each read the apostrophe of their own mark when set to
  `"apostrophe"`. Elsewhere an apostrophe stays one: after a consonant
  (elision), before a consonant (prodelision, `’gathé`), and at the end of a
  word, where the coronis of `χὠ` (`chō’`) is still reported lost. Two
  spellings change with it: the writer writes U+02BC for an apostrophe of the
  source that would read back as one of these marks (`’Αθήνα` gives
  `ʼAthī́na`), and no longer adds a diaeresis to the `y` after the
  apostrophe, which keeps the hiatus as `h` does (`ἀυτμή` gives `’aytmī́`).
- **Monotonic accentuation in every format.** `greek.accentuation:
  "monotonic"` now applies to Beta Code and transliteration, which spell the
  monotonic text that Greek output writes. It applied to Greek output only,
  and the other formats kept the polytonic marks. A polytonic transliteration
  re-encodes as a monotonic one (`Hē Athḗna eĩnai` gives `Ē Athḗna eínai`),
  and a polytonic text romanizes as a monotonic one in one conversion, as the
  BGN/PCGN rules write it (`Ἐθνικὸν` gives `Ethnikón` under
  `iso-843-type-2`). `convertDetailed()` reports the marks removed. A bundle
  that writes Beta Code or transliteration, but not
  Greek, now keeps the monotonic rules: it grows by 1.6 to 1.8 kB minified,
  0.4 to 0.6 kB with gzip.
- **Monotonic accentuation keeps the accents of monotonic orthography.**
  Under `greek.accentuation: "monotonic"`, in every format, a monotonic text
  converts to itself, where accents that the official orthography requires
  were removed:
  - the accent of a weak pronoun, `μου`, `σου`, `του`, `της`, `μας`, `σας`,
    or `τους`, that an author writes to avoid ambiguity, read from an acute
    before the word it belongs to (`ο πατέρας μού είπε`, `δώσε μού το`,
    which gave `μου`); a circumflex or a grave marks the article (`τοῦ`,
    `τῆς`, `τοὺς`), and an acute before punctuation or an enclitic of
    ancient Greek an oxytone (`σάς.`, `τούς τε`), which lose it;
  - the accent of a word that elision made a monosyllable, which ends in a
    consonant before an apostrophe (`δείξ’ το`, `πάρ’ το`, `ὅτ᾽` → `ότ’`,
    which gave `δειξ’`, `παρ’`, `οτ’`).

  A word accented on its last two syllables, as polytonic Greek accents a
  paroxytone or a properispomenon before an enclitic, keeps the first
  (`τὸ σῶμά μου` gives `το σώμα μου`, `εἶναί τινα` `είναι τινα`, which gave
  `σώμά`, `είναί`): monotonic Greek writes two accents on a proparoxytone
  only (`ο άνθρωπός μου`). `convertDetailed()` reports the accent removed.
  A bundle that writes any format grows by 1.0 to 1.1 kB minified, 0.3 to
  0.4 kB with gzip.
- **The spacing tonos typed for a keraia or before a capital.** The Greek
  keyboard has no keraia, and types the spacing tonos `΄` (U+0384) for it.
  After the letters of a numeral, Greek reads it as the right keraia, which
  Greek output writes as typed, and the other formats as their keraia:
  `Β΄ Παγκόσμιος` gives `*b# *pagko/smios` and, under `ala-lc-modern`,
  `2 Pankosmios` (rc.12: `*b΄ *pagko/smios`, `V΄ Pankosmios`).
  `convertDetailed()` reports the sign typed as lost in those formats
  (`unrepresented-literal`). A consonant alone that elision leaves (`σ`,
  `μ`, `τ`, `ν`, `θ`, `π`), `κι`, and `υπ` before a word that starts with a
  vowel keep the sign as an apostrophe (`σ΄ αγαπώ`, `υπ΄ όψιν`), whatever
  their case and marks, so that a numeral of one such letter before such a
  word is not read (`Θ΄ αιώνας`); so do letters before a vowel that follows
  the sign without a space (`σ΄αγαπώ`), letters that no numeral writes
  (`όλ΄ αυτά`), and any other word (`απ΄ όλα`). Every reader
  takes the sign before a capital vowel, at the start of a word, as its
  tonos, as it takes the spacing breathings (`΄Ελληνας` gives `Έλληνας`).
  A bundle that reads Greek grows by 1.6 to 1.7 kB minified, 0.4 to 0.5 kB
  with gzip.
- **Speed.** Writing Greek and Beta Code computes once, for the options that
  conversions share and for prepared options, what it computed at each call:
  the marks that each format keeps, and the codes that write them. A word
  converts 22 to 37 % faster into Greek and into Beta Code, and a clause 9 to
  22 %. Long texts, transliteration output, and options of other forms
  convert as fast as before. No output changes. A bundle that imports
  `convert()` grows by 0.5 kB minified, 0.2 kB with gzip.
- **Speed of transliteration.** Writing transliteration tests the options
  once for each conversion, where it tested them for each letter, and keeps
  the Latin letter of each Greek one for the options that conversions share.
  Greek and Beta Code convert into transliteration 13 to 20 % faster, long
  texts included, and `convertDetailed()` 5 %. No output changes. A bundle
  that imports `convert()` grows by 0.4 kB minified, 0.2 kB with gzip.
- **Speed of reading transliteration under ISO 843 and ALA-LC for modern
  Greek.** The reader builds the spellings that options add or replace
  (`v`, `f`, `ks`, `kh`, `ī` for eta) once for the options that conversions
  share and for prepared options, and once for each set of spellings under
  options of other forms, where it built them at each call. A word in the
  transliteration of these presets converts 57 to 61 % faster, a clause
  19 %; under options of other forms with such spellings, a word converts
  about 35 % faster. No output changes.
- **Speed of converters.** A converter from `createConverter()` looked for
  its aliases and its own characters at each character of the text, and
  prepared each token for its repertoire, even with neither: it converted
  1.5 to 2 times slower than `convert()`. It now reads the text as it is when
  it has no spelling to look for in the format of the input, skips the
  characters that start none, and prepares no token when it keeps every
  letter. A converter with nothing to look for converts as fast as
  `convert()`, 33 to 40 % faster than before on a long text; one bound to a
  preset 28 %, one with characters of its own 34 %, and `convertDetailed()`
  25 %. No output changes, nor the losses, positions, and diagnostics.
- **Speed of reading transliteration.** The reader of transliteration finds
  each letter without allocating, and reads the rough breathing of each
  letter from the mask of its marks. Transliteration converts into Greek 4
  to 5 % faster, a clause or a long text, and into Beta Code 1 to 3 %. No
  output changes.
- **Documentation.** A guide page on performance gives how fast each
  conversion runs, on a long text and on a word, what costs more
  (`convertDetailed()`, options of other forms than a preset, converters),
  and how much memory a long text takes. The README links to it.
- **Documentation.** The guide on smaller bundles gives how much faster
  `core` converts a word: up to 10 % with the defaults or a preset, where it
  said about 5 %, and two to three times with other options, where it said
  up to 30 %.
- **Documentation.** The guarantees name the two cases where converting the
  output again may change it: the characters of another format that a
  source holds as literals (`ϗ` or U+0301 typed in Beta Code), which the
  target's reader may read, and a letter written as a TLG code before a
  digit. They also say that normalization takes time in the square of the
  marks on one letter. The reference says that Beta Code reads the letters
  of mark-up in angle brackets (`<super>`) as overlined, and gives the
  positions of the letters of a sign, of a breathing joined to its capital,
  and of the `<` and `>` of an overline.
- **Stability policy.** The `replacement` of an `OptionError`, which names
  the current spelling of a key or value that a release candidate accepted
  (`orthography.eta` is now `transliteration.eta`), is a migration aid: the
  `1.0.0` release keeps it, and a minor release may remove it. The error
  keeps its class and condition. The guarantees and the API documentation say
  so too.

### Fixed

- A converter that keeps a Greek letter out of its scope no longer doubles
  a mark that the reader does not know after it, when the letter has marks
  of its own: Unicode writes them in one cluster, which the kept letter
  took whole before the mark was written again, so that `ἅ̇`, with alpha
  out of scope, gave `ἅ̇̇`, and each further conversion doubled the marks
  again. It gives `ἅ̇`, in every target.
- A spacing breathing or tonos (`΄`) before a capital that a converter
  keeps out of its scope stays apart from it: writers now put the
  zero-width non-joiner after it that they put before a capital that cannot
  carry it, so that `῾ά`, with alpha out of scope, written in capitals as
  `῾Α`, no longer reads back as `Ἁ`.
- The transliteration reader keeps the breathing that parts a `y` from the
  vowel before it after a spacing breathing sign: the sign joins the capital
  after it, which moved the positions it kept, so that `῾O aytmḗ` gave
  `Ὁ αὐτμή`; it gives `Ὁ ἀυτμή`, as `aytmḗ` alone does.
- The transliteration reader no longer reads a koronis U+1FBD after a vowel
  with a smooth breathing, which Greek writes alike: `o̓᾽n` gave `ὀ̓ν`, two
  marks that do not read back; it gives `ὀ’ν`.
- The Greek and transliteration readers read the marks of a letter that
  follow a mark they do not read, when only the Unicode canonical order put
  them after it. The dot below of the Leiden conventions (combining class
  220) comes before the accents and breathings (230) once decomposed, so
  `ἄ̣νθρωπος` gave `ạ̓́nthrōpos` in transliteration, its breathing and
  accent kept as literals, and `lọ́gos` in Beta Code for `λό̣γος`; they give
  `ạ́nthrōpos` and `lo/̣gos`.
- The transliteration reader keeps a mark that it does not read, such as
  the dot below of an uncertain letter, or a join control, inside its word,
  as the writer does. The vowel after it took a smooth breathing, as at the
  start of a word, so that `kạe` gave `κα̣ἐ`, and `ạytos` two breathings,
  `ἀ̣ὐτος`; they give `κα̣ε` and `ἀ̣υτος`. `convertDetailed()` into
  transliteration no longer reports that breathing inferred (`κα̣ὶ` converts
  without loss), and a coronis after such a mark (`kạe’ga` under
  `coronis: "apostrophe"`) no longer shares its vowel with a smooth
  breathing, which made the output convert otherwise again.
- The Greek reader reads the Latin tilde U+0303 as the circumflex, on any
  letter, as the transliteration reader does and as it read the Latin
  circumflex U+0302: `ȣ̃`, which Byzantine text has for `ȣ͂`, kept the tilde
  as a literal, which transliteration then read as a circumflex.
- The transliteration reader keeps a rough breathing on the diphthong it
  goes to. The υ of `ου` passed it on to an `ι` after it, as if `υι` were
  the diphthong, so that `houi`, which ALA-LC and SBL write for `οὑϊ`
  without its diaeresis, read as `ουἱ` and converted to itself as `ouhi`.
- A capital sign for several letters that stands alone between words in
  capitals is read in capitals: `ΛΟΓΟΣ Ϗ ΤΟΥ` gave `LOGOS Kai TOU` in
  transliteration; it gives `LOGOS KAI TOU`. The nearest word on each side
  decides, a word of one capital letter deciding nothing. Before, only a
  capital right after the sign did (`ȢΤΟΣ`).
- Output that converted otherwise again:
  - BnF writes a keraia as `ʹ`, which its reader reads as one, after anything
    but a letter without an accent, where the acute it writes elsewhere
    would be a second accent or stand on no letter: `ίʹ` gave `í́`, which
    reads back as `ί`; it gives `íʹ`.
  - Beta Code writes a Latin letter, which it reads back as the Greek letter
    it spells, in the case of its own letters: `H`, kept from a
    transliteration, gave `H`, which converts to `h`; under
    `betaCode.case: "uppercase"` (`tlg-core`), `h` gave `h`.
  - Beta Code writes a code kept as text that would read as a mark right
    after a letter with the code of `%`: `<qs>%26` without its overline gave
    `qs%26`, which reads as a sigma with a macron. Conversely, after the
    `>` of an overline, `%` before digits is written as itself:
    `θ̅ς̅%26` gave `<qs>%826`, which reads as `θ̅ς̅%826`.
  - Transliteration writes a circumflex on a sigma, a stigma, or a sampi,
    which no Greek has, as a tilde where the circumflex is U+0302 (ISO 843,
    BnF): `ŝ` and `ĉ` read back as sampi and stigma, and `c̄̂` as a stigma
    without it.
- A middle dot in transliteration or Beta Code, which the readers keep as a
  literal, is reported lost in Greek output, which reads it as the ano
  teleia: `lógos· ésti` gave `λόγος· ἔστι` without a loss. The Beta Code
  reader keeps the Greek ano teleia U+0387 as the middle dot that
  normalization makes of it, as the transliteration reader does: it read it
  as the ano teleia, and wrote it `:`. No option reads the middle dot as the
  ano teleia: one could be added for texts that need it.

## [1.0.0-rc.12] - 2026-11-22

Twelfth release candidate for `1.0.0`, which converts faster and lets a web
page bundle only what it uses. The `core` entry point converts with the
reader and the writer of each format, which their own entry points export,
and with prepared options, which `/presets` exports for each preset: a page
that writes Greek in transliteration with one preset weighs 40 kB minified,
where `convert()` from the main entry point weighs 70 kB. Conversions are as
fast as in rc.10 or faster, where rc.11 had made most of them slower. No
output changes.

### Added

- **Entry points for smaller bundles.** `@humanities/greek-conversion/core`
  exports `convert()`, `convertDetailed()` and `reencode()`, which take a
  reader and a writer where the main entry point takes the names of formats,
  and prepared options. The reader and the writer of each format come from
  `/greek`, `/beta-code` and `/transliteration` (`greekReader`, `greekWriter`,
  and `greekFormat` for both), the presets as prepared options from `/presets`
  (`iso843Type2` for `iso-843-type-2`, and so on), and other options are
  prepared once by `prepareOptions()`, which takes what the main entry point
  takes. A bundle keeps only what it imports: Greek to transliteration with a
  preset weighs 39.7 kB minified, 13.1 kB with gzip, where `convert()` from
  the main entry point weighs 70.0 kB, 22.6 kB with gzip. The results are
  those of the main entry point. The guide on smaller bundles compares the
  cases; an application that reads and writes every format, or a server,
  gains little or nothing.

### Changed

- The main entry point refuses readers and writers with a `RangeError`, as an
  unknown format, and prepared options with a `TypeError`, each naming the
  `core` entry point: given prepared options, which hold no option key, it
  would have converted with the defaults. It refuses as well, as
  `prepareOptions()` and `createConverter()` do, the copy that spreading makes
  of prepared options, as in `{ ...sblGeneral, transliteration: { chi: "kh" } }`,
  which holds the change alone; the error names the preset to write instead.
  A preset object given for its name, as in `{ preset: sblGeneral }`, throws
  an `OptionError` that names it.
- **Speed.** Conversions are as fast as in rc.10 or faster, where rc.11 had
  made most of them slower, by up to 16 %. On Thucydides 1.1–10, Greek into
  Beta Code is 26 % faster than in rc.10, Beta Code into Greek 16 %, Greek
  into Greek 12 %, and Greek into transliteration 7 %; a word converts 6 to
  23 % faster, the options that conversions take most often being resolved
  once. No output changes, nor the losses and positions that
  `convertDetailed()` reports: a test compares the library with the previous
  release.
- **Bundle size.** The main entry point converts through the readers and
  writers that the `core` entry point takes, so that both convert alike, and
  keeps what makes it faster: a bundle that imports `convert()` grows by
  3.8 kB minified, 1.3 kB with gzip, and one that imports `parse()` from
  `/document` by 2.5 kB, 0.9 kB with gzip.
- **Documentation.** The stability policy covers the new entry points, and
  says what it promises of readers, writers, and prepared options. The
  playground shows the canonical document as a table of its tokens, with the
  JSON a click away.

## [1.0.0-rc.11] - 2026-11-20

Eleventh release candidate for `1.0.0`, which reads Byzantine texts more
fully. The readers take the signs of manuscripts and older printing for what
they stand for: the καί symbol `ϗ` and the ligature `ȣ` as their letters, a
stigma between two letters as `στ` under `greek.stigma: "ligature"`, a
breathing printed before a capital as the capital's, and the overline of the
nomina sacra and of numerals as a mark, which Beta Code writes between `<` and
`>`, as the TLG does. `greek.kaiAccent` writes the accent of `καί` where `ϗ`
is written as letters, as the manuscripts or as modern editions do. Beta Code
reads and writes the TLG's codes for signs, so that a `/` or a `*` in a text
no longer reads back as a mark. The `sbl-academic` preset is removed, since
the SBL Handbook defines no academic style, and `sbl-general` writes no
diaeresis. A bundle that only converts no longer carries the metadata of the
presets.

### Added

- Signs that stand for several letters are read as those letters, and noted as
  the glyph variant of the first: the καί symbol `ϗ` (`Ϗ`, Beta Code `#1532`
  and `#1531`) as `και` (`kai-symbol`), and the ligature `ȣ` (`Ȣ`, Beta Code
  `#1521`), a Latin letter that editions use for the Greek one, as `ου`
  (`ou-ligature`); rc.10 copied them as they were. Marks after a sign belong
  to its last letter (`ϗ́` is `καί`), and no other is supplied unless
  `greek.kaiAccent` asks for the accent of `καί` (below). Greek output writes
  the sign again, Beta Code its TLG code where the TLG has one, and
  transliteration the letters, with a reported loss. `greek.ligatures:
  "standard"` (type `LigatureOrthography`) writes the letters in Greek and
  Beta Code too.
- `greek.stigma: "ligature"` (type `StigmaReading`) reads a stigma between two
  letters as `σ` and `τ`, which older printing joined in that sign (`ἐϛὶ`
  gives `estì`), in every format; a stigma at the end of a word or before a
  keraia stays the numeral. Greek output writes `ϛ` again where the source
  has it (`stigma-ligature`), never for `στ` the source writes as letters.
  The default, `"letter"`, reads the stigma as before.
- The overline of abbreviations and numerals, U+0305, as over the nomina sacra
  (`θ̅ς̅`), is a mark, `overline`, a new member of `Diacritic`, which rc.10
  kept as an unknown combining mark. Greek and transliteration write it after
  its letter (`th̅s̅`), and Beta Code over a run of letters, between `<` and
  `>`, as the TLG does (`<qs>`), which the reader reads; `<` and `>` are then
  written `#18` and `#15`, their TLG codes, and kept as text where no letter
  stands between them or a digit follows one. Monotonic accentuation keeps it,
  and `diacritics.overline: "remove"` removes it, as `diacritics.all:
  "remove"` does, so the presets that remove every mark remove it with a
  reported loss. In transliteration, an overline after `b` or `d̲`, which
  ALA-LC and ISO 843 Type 2 read as two letters, is the second one's (`b̅` is
  `μπ̅`). Abbreviations are not expanded.
- `greek.kaiAccent` (type `KaiAccent`) writes the accent of `καί` where the
  output writes `ϗ`, which marks none, as letters: in transliteration, and in
  Greek and Beta Code under `greek.ligatures: "standard"`. `"byzantine"`
  writes the grave, as the manuscripts do even before punctuation; `"modern"`
  follows modern editions, with the acute before punctuation, at the end of
  the text, and before an enclitic (`καί τινες`, `καὶ τοῦ`). No accent is
  written on a sign that has one, in capitals, or in a text with no polytonic
  mark (a breathing, a grave, a circumflex, an iota subscript, a coronis, or a
  quantity mark). `convertDetailed()` reports each accent written as
  `added-diacritic`. The default, `"none"`, writes no accent, as before.

### Changed

- `sbl-general` writes no diaeresis, which the SBL Handbook does not provide
  for: `ἀΐδιος` gives `aidios` (rc.10: `aïdios`). An upsilon written `y`
  still says that it is not in a diphthong (`Θύιλλος` gives `Thyillos`). The
  preset cites §5.3 of the Handbook, and its coverage becomes `complete`.
- The README presents the library by task, for Ancient and Byzantine Greek
  and for Modern Greek, says what the presets are tested against, and shows
  what a conversion loses. Its example is that of the site's home page, which
  `npm run check` keeps identical, and converts Ancient Greek without a
  preset, "with every accent and breathing". The tables of the presets guide
  give the default in a row of its own, and the playground describes it as
  the letters of the SBL Handbook with the marks that the Handbook leaves
  out; a link shared with `sbl-academic` opens the defaults.
- The API documentation of `Format` and the glossary say in which sense the
  Latin format is named `"transliteration"`: the broad sense that software
  gives the word after Unicode CLDR, which holds transcriptions as well.
- Every reader takes a spacing breathing before a capital for the capital's,
  as older editions and their digitizations write it: at the start of a word,
  before a capital vowel or rho, psili U+1FBF and dasia U+1FFE, and their
  compounds with an accent, join the capital (`῾Ρωμαῖοι` gives `Rhōmaĩoi`,
  rc.10: `῾Rōmaĩoi`, and Greek output writes `Ῥωμαῖοι`), as many of them, the
  nearest, as it can carry: no second breathing or accent, no accent on a rho,
  no circumflex on a short vowel, no breathing with a diaeresis (`῾Ἀ` keeps
  its sign). Where the capital alone could take a sign it kept apart, output
  writes a zero-width non-joiner (U+200C) after the sign, so that the text
  reads back alike once the capital loses its own mark (in transliteration,
  `῾Ἀ` gives `῾`, U+200C, and `A`). A psili after a letter is the apostrophe
  of an elision (`τ᾿ ἐστί` gives `t’ estí`), so that a sigma before it stays
  medial (`ὅσ᾿ ἂν` gives `o(/s' a)\n` in Beta Code, rc.10: `o(/s1᾿ a)\n`).
  Elsewhere, the signs are kept as before. Text that rc.10 wrote from such a
  source reads back: `῾*rwmai=oi` and `῾Rōmaĩoi` give `Ῥωμαῖοι`.
- Beta Code reads and writes signs with the TLG's codes (*Beta Code Manual*,
  §3), listed in the reference on punctuation: the ASCII signs that Beta
  Code would read as something else (`/` is `%3`, `*` `%2`, `:` `%10`, `%`
  `%8`, `#` `%101`), the dagger (`%`), the dash (`_`), the angle brackets,
  braces, and double square brackets (`[2`, `[3`, `[4`), editorial signs (the
  paragraphos `#6`), Byzantine punctuation (`⸒` `#532`, `⁘` `#544`), and the
  spacing accents and breathings of a lacuna (`%30` to `%39`, `%132` to
  `%134`). rc.10 wrote them as themselves: `λόγος/ψυχή` gave `lo/gos/yuxh/`,
  which read back with an acute on the sigma, and `*α` gave `*a`, a capital;
  they now give `lo/gos%3yuxh/` and `%2a`. Before a digit, which would
  extend a code, a sign is written as itself where it reads back as itself:
  `(1)` gives `(1]1`, which reads back (rc.10: `[11]1`, which did not). The
  codes of `&` and `"` are left out, since the TLG uses these signs, bare,
  for mark-up, which Beta Code converted to itself keeps; `<` and `>`, which
  write an overline, take theirs (see Added). Every
  reader takes `〈` (U+2329 or U+3008) for `⟨`, and the right bracket
  likewise. Before anything but a letter, `*` is an asterisk, and what
  follows it is read as if it were not there: `*(` was one piece of text,
  and is now an asterisk and a parenthesis.
- The Byzantine guide shows how to transliterate strictly, as the _Oxford
  Dictionary of Byzantium_ does: `ala-lc-ancient` with `longVowels: "omit"`
  gives `Alexios Komnenos`. The dictionary publishes no table, and keeps a
  traditional form for many names (John, Nicaea), which no option supplies;
  no `odb` preset is added. The guide also shows how to expand the nomina
  sacra with a table of one's own through the document API, since the library
  does not expand abbreviations.
- The playground's examples show Byzantine Greek: the καί symbol written out
  with its accent, or with its TLG code; `ϗ`, `ȣ`, and the stigma of `στ`
  written as letters (Mark 12.32); the nomina sacra in Beta Code; a date of
  the world era and an indiction as numbers; a breathing printed before a
  capital; strict names as the _Oxford Dictionary of Byzantium_ writes them;
  the lunate sigma under `bnf-core`. The playground no longer shows
  `greek.stigma` as idle on a conversion to Greek, where it acts with
  `greek.ligatures: "standard"`.
- The metadata of the presets (names, authorities, scopes, references,
  limitations) is kept apart from their options, so that a bundle that
  converts, without `listPresetMetadata()` or `getPresetMetadata()`, no longer
  carries it, which saves about 10 KB minified and 3 KB with gzip: the bundle
  of `convert()` keeps the size it had in rc.10 (66 KB minified, 21 KB with
  gzip), though this release adds the code of its features, and that of
  `parse()` goes from 42 KB to 38 KB. The API is unchanged.

### Removed

- The `sbl-academic` preset. The SBL Handbook of Style gives Greek a single
  transliteration, for general readers (§5.3), and asks for Greek characters
  for academic readers: it defines no academic style, which the preset's name
  claimed. The defaults write what the preset wrote, so leaving it out
  changes nothing; `preset: "sbl-academic"` now throws an `OptionError` that
  says so. The documentation describes the default transliteration as the
  library's own: the letters of the Handbook, with the accents, iota
  subscript, diaeresis, and quantity marks that the Handbook leaves out.

### Fixed

- The Beta Code reader takes every digit after `#` as the number of one TLG
  code, as it did for `%` and the brackets: `#12`, the obelus, was read as
  koppa followed by `2`, `#532`, the hypodiastole, as sampi followed by `32`,
  and `#6`, the paragraphos, as a keraia followed by `6`. The letters and the
  keraiai read as before (`#`, `#1`, `#2`, `#3`, `#5`, `#22`, `#401`), the
  signs as above, and any other code is kept as text, whole. A letter written
  as a code before a digit (`ϛ5`, which gives `#25`) therefore no longer reads
  back, like a parenthesis before a digit, and `convertDetailed()` reports the
  loss; a sigma before it is written as one that ends its word, so that the
  output stays idempotent.
- The Beta Code reader reads the marks after a letter written as a `#` code,
  as after any letter: `#1/`, which Beta Code output gives for a koppa with
  an acute, was read as a koppa followed by `/`.

## [1.0.0-rc.10] - 2026-11-19

Tenth release candidate for `1.0.0`. Greek output writes the acutes of
monotonic text with tonos, so that monotonic Greek converts back to itself,
and keeps an elided consonant before a rough breathing as the source writes
it (`greek.elidedStop`). ISO 843 Type 2 writes `ωυ` letter by letter. A final
sigma that is the units of a numeral is read as a stigma (`ιςʹ`, 16),
monotonic accentuation keeps the accent of `ό,τι`, `κ.ά.`, and `20ός`, and a
decimal numeral is read on its letters as the output writes them, which made
the ALA-LC presets idempotent. `createConverter()` checks its configuration
as conversion options are checked. The documentation has a site of its own,
https://greek-conversion.humanites.fr/, with a guide for Ancient, Byzantine,
and Modern Greek, a reference of every option, and the redesigned
playground.

### Added

- `greek.elidedStop` decides how Greek output writes a final `π`, `τ`, or `κ`
  whose vowel is elided before a word with a rough breathing: `"preserve"`,
  the default, keeps the consonant of the source, and `"aspirate"` writes
  `φ`, `θ`, or `χ` (`ἀπ’ οὗ` → `ἀφ’ οὗ`). Its type is
  `ElidedStopOrthography`.
- A documentation site, at https://greek-conversion.humanites.fr/, a domain of
  its own (the address the playground had on GitHub Pages redirects to it),
  built with Starlight (`web/docs/`): a guide and recipes taken from the
  README, the reference generated from `docs/` at each build, and the API
  reference generated from the TSDoc of both entry points, with search. It uses
  the playground's design (`web/shared/`) and follows the system's light or dark
  appearance. The playground moves to `/playground/`; a link shared before, to
  the site's root with its state in the fragment, opens the playground. The site
  is laid out for translations, English being the source; none is published yet.
  Code, in the site and the playground, is set in Noto Sans Mono, served with
  the site, which covers polytonic Greek and stacks diacritics on every system,
  with Fira Mono for the symbol forms and lunate sigmas it does not tell apart.
- The guide answers a reader who comes with a Greek. Pages on Ancient Greek
  and on Byzantine and Medieval Greek join the one on Modern Greek, each
  with the conventions that apply, what converts back, the tasks proper to
  the period, and its limits; the Byzantine page says which signs are kept
  but not read yet (`ϗ`, `ȣ`, a spacing breathing before a capital, the
  overline of nomina sacra). The page on presets compares what each preset
  loses on a monotonic and a polytonic text, in a table computed from the
  library (`npm run docs:losses`) and kept up to date by `npm run check`. A
  page on the canonical document takes the section that How it works had.
- A reference of the conversion options, `docs/options.md`: each of the 46
  options with what its API documentation says, its values, its default, an
  example of what each other value changes, and the presets that select it.
  It is generated from the library (`npm run docs:options`): the texts are
  the TSDoc of the options, and each example is the first word of the
  playground's probe text that the value writes otherwise. In the guide, the
  page on presets compares how each transliteration preset writes the
  letters, vowel pairs, digraphs, and marks on which the conventions differ
  (`npm run docs:comparison`). `npm run check` keeps both up to date.
- The reference states how punctuation and numerals are read and written,
  in `docs/punctuation-and-numerals.md`: the six signs read for what they
  mean in Greek and their spelling in each format, the spellings each reader
  accepts, what Greek output therefore changes in a text converted to itself
  (`?` to `;`, `-` to `‐`, `'` to `’`), what a numeral is, its signs, and
  what is not read as one. The guide gains a glossary.
- The README is now a short entry point: installation, one example, the main
  functions, and links to the site. Its development notes move to
  `CONTRIBUTING.md`. `npm run check` (`scripts/check_examples.ts`, formerly
  `check_readme.ts`) type-checks and runs the examples of the guide pages as
  well as the README's, and checks the links between pages. The package's
  `homepage` is the site.
- A Modern Greek page in the guide: which preset to use for names on
  passports and maps (`iso-843-type-2`), for a reversible transliteration
  (`iso-843-type-1`), and for library records (`ala-lc-modern`); how to read
  transliteration back as monotonic Greek, romanize a polytonic text as a
  monotonic one, and make search keys and URL slugs; and what needs more than
  the text. The README, Getting started, and Presets lead to it, and the
  table of presets says which Greek each one is for.
- The ISO 843 presets name ELOT 743, the Greek national standard: Type 2 is
  its transcription, which the United Nations and BGN/PCGN adopted for
  geographical names, and Type 1 its transliteration since 2001.
  `iso-843-type-2` cites the BGN/PCGN and UNGEGN tables, and its conformance
  corpus checks every example of the BGN/PCGN table. The rules that need more
  than the text are recorded: the stress of unaccented capitals, unaccented
  abbreviations, and older polytonic accents. The package's keywords include
  `elot743`, `byzantine-greek`, and `medieval-greek`, and those of
  `CITATION.cff` Byzantine and Medieval Greek. The keywords `beta-code` and
  `iso-843` become `betacode` and `iso843`, the spellings that the
  repository's topics and other Greek packages on npm use.

### Changed

- Greek output that carries no polytonic mark writes its acutes with tonos
  (`ά`, U+03AC), the form monotonic text is typed in and the one NFC gives,
  instead of oxia (`ά`, U+1F71). Monotonic Greek now converts back to itself
  scalar for scalar: `reencode("Αθήνα", "greek")` returns its input, as does
  a round trip through Beta Code or `iso-843-type-1`. Output that carries a
  breathing, a grave, a circumflex, an iota subscript, a coronis, or a
  quantity mark still writes every acute with oxia. This is what
  `greek.acute: "system"`, the default, now means; `"oxia"` and `"tonos"`
  still decide alone. The choice is made for the whole output of one
  conversion, so a polytonic text converted word by word needs
  `greek.acute: "oxia"` to write every acute alike (`λόγος` alone gives
  U+03CC; in `ὁ λόγος`, U+1F79). The two forms are canonically equivalent,
  and no loss is reported either way.
- The names of the ISO 843 presets say what each type does, as the standard
  does: "ISO 843:1997 — Type 1 (transliteration)" and "ISO 843:1997 — Type 2
  (transcription)". Their ids are unchanged.
- The playground has a new design, in the project's identity (tessera
  symbol, Bricolage Grotesque, Papier and Nuit themes). Source and target are
  chosen from two segmented groups; the source is detected from the text by
  default, plain Latin letters reading as transliteration. The standards
  offered are those of the formats in use. Conversion options are pills after
  the standard, added from a searchable list of the options that change the
  result of the conversion in use (measured by `npm run site:options`),
  instead of a JSON field; the sentence says "Restyle" when both sides share
  a format. A transliteration converted to transliteration or Beta Code says
  what it is written in ("written in", the `source` option): read as the
  output writes it, the default, it is normalized ("Normalize"); written in
  another style, it is restyled; towards Greek, the style becomes the
  standard. Losses name the letter form they are about (`glyphVariant`), one
  card per form, and the forms and marks the target adds are listed apart.
  Examples, in a menu of the source field, now go with the selected
  standard, each with a note on the rule it shows, and are checked against
  the library by `tests/playground_examples_test.ts`. Letters whose
  distinctions the target loses are underlined in the source; letters of
  another script, copied as is but read back as Greek
  (`unrepresented-literal`), are dotted, listed under their own heading, and
  not counted as lost distinctions.
  Marks the reader keeps but Greek does not allow (`validateDocument()`) are
  dashed and listed too, with an example per format in the menu. The
  character inventory is edited as pills too, in place of a JSON field:
  characters left out or kept alone, spellings added to letters, and new
  characters, each added from a searchable list or a short form. It sits in
  a tab beside the generated code and the canonical document, both
  highlighted. Texts in all three formats are set in Literata Light, served
  by the playground with the letters it lacked (`web/shared/fonts/README.md`);
  its icons are Lucide's, shared with the documentation site
  (`npm run site:icons`). Reset, beside Share, brings the page back to its
  opening state, and offers to undo it for a few seconds. On a touch screen,
  Share opens the system's share sheet; elsewhere, it copies the link. By
  touch, the pickers of options and characters show their lists without a
  search field, whose keyboard would hide them. The result reads on the
  ground of the code blocks, says where it will appear while empty, and,
  typed in, where to write instead.
- The contract is stated in `docs/` and the API documentation alone: the
  stability policy no longer counts the `README`, which will become a short
  entry point to a documentation site, among the documents that define
  behavior. What only the `README` stated has moved: the guarantees and limits
  to the new `docs/guarantees.md` (the stability policy linked to a heading
  that no longer existed); to the API documentation of their options, the
  capitals of `letterCase: "preserve"` and `"title"`, the trimming of
  `whitespace: "collapse"`, the spelling of eta and omega when diacritics are
  removed, and what a restyle with `source` cannot restore; and the Beta Code
  apostrophe and font shifts to `docs/information-loss.md`. The English text
  prevails over the `README`, guides, and translations. No behavior changes.
- One sentence describes the project: "Convert Ancient and Modern Greek
  between Greek script, Beta Code, and Latin script, with standards-based
  presets and information-loss diagnostics." It is the package's
  `description`, the README's tagline, and the documentation of the main
  module; the text of the site's home page, the description of the site, and
  the abstract of `CITATION.cff` give it after "A TypeScript library that
  converts". `npm run check` keeps the copies identical. The playground's
  description follows it. The social card, which must hold its text on three
  lines, gives a shorter form: "Convert Ancient and Modern Greek to and from
  Beta Code or Latin script, with standards-based presets and
  information-loss diagnostics."; its foot reads "TypeScript library on npm
  and JSR", and its text alternative follows the card.
- Greek output no longer aspirates an elided consonant before a rough
  breathing unless asked: `ἀπ’ οὗ`, `κατ’ ἑωυτούς`, and `μετ’ ἡμέρην`, as
  Herodotus and other Ionic prose are edited, stay as written, where every
  Greek output rewrote them (`ἀφ’ οὗ`, `καθ’ ἑωυτούς`, `μεθ’ ἡμέρην`) and
  reported a loss. This follows the letter forms, kept as the source writes
  them since rc.9. `greek: { elidedStop: "aspirate" }` gives the earlier
  output; transliteration `ap’ hēmō̃n` now reads as `ἀπ’ ἡμῶν` without it.
- The reference (`docs/`) says more: `validation.md` lists the codes of
  `validateDocument()` and how to locate one in the input;
  `ala-lc-conformance-corpus.md` no longer counts the missing `h` of
  monotonic text among the open rules, since the ALA-LC table supplies none
  there (`Ελληνική` → `Ellēnikē`, now a case of the corpus).
- The examples of the README and of the guide are checked code point for
  code point, no longer after NFC normalization: a result is written as it is
  returned, oxia or tonos.
- The examples of the reference (`docs/`) are checked like those of the
  guide. Each of its twenty-three examples is now a module with its imports
  and its results, type-checked and run by `npm run check`, which also checks
  the links between its documents and their headings. A result given inside
  a block, such as a `catch`, is checked too: three of the guide were read as
  plain comments.
- The conversions the documentation cites in its prose (`Ἅιδῃ → Háidȩ̄`,
  "`ἐϛὶ` gives `ec̄ì`") are checked by `npm run check`: each must be what the
  library returns between the formats it is written in, under the defaults,
  a preset its page names, or the options named around it. One citation of
  `docs/information-loss.md` lacked the apostrophe of its smooth breathing
  (`εὖ` → `’ẽf` under ISO 843 Type 1).

### Fixed

- `createConverter()` checks the keys of its configuration, as conversion
  options are checked: `createConverter({ exlude: ["stigma"] })` was
  accepted and excluded nothing. An unknown key, of the configuration, of an
  alias (`aliases[0].spelings`), or of a custom character
  (`characters[0].forms.betacode`), throws an `OptionError` whose `path`
  names it and whose `accepted` lists the keys allowed there. So does a value
  outside a known set, as an option value does: an out-of-scope behavior
  (`outOfScopeBehavior: "rejct"`), an identifier of `repertoire` or `exclude`
  that names no character (`path: "exclude[1]"`), both a `TypeError` in rc.9,
  and the letter of an alias, which rc.9 accepted, then failed on at the
  first conversion. A configuration, a list, a definition, or a field of the
  wrong type throws a `TypeError` that says which (`aliases[0].spellings`, a
  string, or `characters[0].override`, `"yes"`, which rc.9 took for `true`),
  where it failed on a property of `undefined`.
- ISO 843 Type 2 (`iso-843-type-2`) writes `ωυ` letter by letter, as note 8
  requires of a combination that Table 2 does not list: `ἑωυτοῦ` gives
  `heoytoû` (rc.9: `heoutoû`). Omega was written as it reads back, omicron,
  and `ωυ` like `ου`. Since `ου` is written `ou`, or `oy` only with an accent
  on the `o` or a diaeresis on the `y` (note 9), an `o` without marks before
  a `y` without diaeresis now reads back as omega, so that `ωυ` converts back
  without loss. A rough breathing on its upsilon stays there (`κωὑ` gives
  `kohy`). A numeral, whose letters are digits, is still written as it reads
  back (`ωυʹ` gives `ouʹ`, with a reported loss).
- A final sigma before the keraia, as the units of a numeral, is read as a
  stigma written with the sign it resembles, which keyboards have: `ςʹ` is 6,
  `ιςʹ` 16, and `͵αςʹ` 1006 (rc.9: 200, no numeral, and 1200). 200 is `σʹ`,
  the final sigma being no numeral sign of its own. Greek output keeps the
  `ς`, or writes `ϛ` under `greek.symbolForms: "standard"`; Beta Code and
  transliteration write a stigma (`i#2#`, `ic̄ʹ`), and `convertDetailed()`
  reports the form as lost, under the new glyph variant
  `final-sigma-stigma`. A final sigma that is not the units of a numeral
  stays a sigma, which Greek output and Beta Code now keep before a keraia
  (`αςʹ`, `as2#`), where rc.9 wrote `ασʹ` and `as#`.
- Monotonic accentuation (`greek.accentuation: "monotonic"`) keeps the
  accent of a word that abbreviates a longer one, as usage does: `ὅ,τι`
  gives `ό,τι`, whose comma (the hypodiastole) is inside its word, `κ.ἄ.`
  gives `κ.ά.`, a word joined by a period to a letter belonging to an
  abbreviation, and the ending of an ordinal written with digits keeps its
  accent (`20ός`). rc.9 counted each as a monosyllable and wrote `ο,τι`,
  `κ.α.`, and `20ος`, which the documentation listed as limits of the count.
- Under `text.numerals: "decimal"`, a numeral is read on its letters as the
  output writes them, so that converting the output again gives the same
  text. A letter whose marks the options remove counts as bare: under the
  ALA-LC presets, which remove the accents and the smooth breathing, `ἰβʹ`
  gives `12` and `σόʹ` gives `270`, where rc.9 wrote `ιβʹ` and `σοʹ`, which
  read back as those numbers. So does a letter whose breathing monotonic
  Greek output removes, and a final sigma before the keraia that the output
  writes `ς` is a stigma there.

## [1.0.0-rc.9] - 2026-11-15

Ninth release candidate for `1.0.0`. Greek output now keeps the letter forms
the source writes, by default: the lunate sigma, a sigma whose shape
contradicts its place, `ϐ`, and the symbol forms such as `ϑ`; MIGRATION gives
the options that reproduce rc.8. `convertDetailed()` reports a form only where
converting back cannot restore it, and names it. The API gains the `source`
option, which restyles a transliteration (#70), `greek.iotaSubscript`,
`greek.symbolForms`, the loss codes `added-glyph-variant` and
`added-diacritic`, and the `glyphVariant` field of a loss. Beta Code reads and
writes the TLG sigma codes `s1` and `s2`. Checking the Bailly corpus and
fuzzing the options fixed a series of conversions that did not read back as
written, or that were not idempotent.

### Added

- `greek.iotaSubscript` decides where Greek output writes a kept iota
  subscript. `"subscript"`, the default, writes it below the line as before.
  `"capital-adscript"` writes it on the line after a capital, as Smyth
  describes (§ 5) and as Unicode's uppercase mapping does: `ᾨδῇ` gives `Ὠιδῇ`,
  and `τῇ ᾠδῇ` in capitals gives `ΤΗΙ ΩΙΔΗΙ` once the other marks are
  removed. `"adscript"` writes it on the line after every vowel (`τῶι`). An
  iota on the line reads back as a letter, and `convertDetailed()` reports the
  loss of the subscript. The README gives a recipe for Greek in the uncial
  style, with this option.
- `source` describes how the input of a conversion is written, when it is not
  written as the output (#70). The input is read with these options, resolved
  on their own, and the output written with the others. Reading
  transliteration depends on its options, which also described the input in
  a conversion that keeps the format, so `reencode()` could not restyle a
  transliteration into a style that reads it otherwise:
  `reencode("phílos", "transliteration", { transliteration: { phi: "f" } })`
  read `ph` as pi and a rough breathing and gave `phílos`, and ALA-LC Modern
  read the `b` of `barbarōn` as μπ. With `source: {}`, the default style, the
  first gives `fílos`, and with `source: { preset: "sbl-academic" }`, the
  second gives `varvarōn` (README, *Restyle a transliteration*). Without
  `source`, nothing changes: the options describe the input as well, which
  normalizes a text in its own style and keeps output idempotent. `source`
  replaces the options for reading, without merging with them, and works with
  every function that reads text, including a converter bound to another
  preset. Its options are checked like the others, with paths that start with
  `source.`.
- `greek.symbolForms` decides how Greek output writes the symbol forms of
  letters: `ϑ`, `ϴ`, `ϕ`, `ϖ`, `ϰ`, `ϱ`, `ϵ`, and `ϒ`, with its accented forms
  `ϓ` and `ϔ`. `"preserve"`, the default, keeps those the source writes, and
  `"standard"` writes the ordinary letters. No value writes a symbol form
  where the source has the ordinary letter: Unicode reserves them for
  mathematics. The Greek reader records each symbol form as the grapheme's
  `glyphVariant` (`"beta-symbol"` for `ϐ`, `"theta-symbol"`,
  `"capital-theta-symbol"`, `"phi-symbol"`, `"pi-symbol"`, `"kappa-symbol"`,
  `"rho-symbol"`, `"lunate-epsilon"`, `"upsilon-hook"`). A symbol form belongs
  to one case: in capitals, `ϑ` is `Θ`, as `toUpperCase()` writes it, and
  `validateDocument()` reports a symbol form on a grapheme of the other case.
- `greek.medialBeta: "preserve"`, the new default, writes `ϐ` where the source
  notes it and `β` elsewhere.
- A `removed-glyph-variant` loss names the source form in its new
  `glyphVariant` field. The new code `added-glyph-variant` reports a form the
  target writes where the source has none, and that converts back as another
  spelling; its `glyphVariant` is the form written.
- The loss code `added-diacritic` reports a diaeresis the target writes where
  the source has none, and that reads back: under the contextual upsilon,
  `ἀἑυ` gives `aheÿ`, which reads back as `ἀἑϋ`; `convertDetailed()`
  reported no loss.
- Beta Code reads `s1` and `s2`, the medial and final sigma of the TLG, and
  writes them where the shape contradicts the place, under the default
  `greek.finalSigma: "preserve"`: `λόγοσ` gives `lo/gos1` (was `lo/gos`, which
  reads back as `λόγος`), and `lo/gos1` gives `λόγοσ` (was `λόγος1`). A shape
  the place gives needs no code (`s1a` gives `sa`), and the TLG defines none
  for a capital (`*s1` is still a capital sigma and a digit). Since `s1` and
  `s2` now read as sigmas, a small sigma before a digit from 1 to 3 is
  written with its code (`λόγος2` gives `lo/gos22`), so that the digit
  survives; see *Changed* for how existing input reads.

### Changed

- Greek output keeps the letter forms the source writes, by default. The
  defaults of `greek.sigma`, `greek.finalSigma`, and `greek.medialBeta` are
  now `"preserve"` (were `"standard"`, `"contextual"`, and `"standard"`), and
  so is that of the new `greek.symbolForms`. `ϲῶμα`, `λόγοσ`, `ϐίος`, and
  `ϑεός` stay as written (rc.8: `σῶμα`, `λόγος`, `βίος`, `θεός`); so do a
  sigma noted final inside a word and the shapes of a word whose marks are
  removed. The lunate sigma that Beta Code writes `s3`, and `bnf-core` `c`,
  gives `ϲ` in Greek, and Beta Code output writes it `s3` (rc.8: `s`). A sigma
  whose shape the source does not note, as in Beta Code or transliteration,
  is still placed by its position. The options
  `{ greek: { sigma: "standard", finalSigma: "contextual", medialBeta: "standard", symbolForms: "standard" } }`
  give the output of rc.8, and the README gives a recipe to fold the forms
  for comparison (*Keep or fold letter variants*).
- `convertDetailed()` reports a letter form when the source format, under the
  options of the conversion, writes it from the source but not from the text
  read back, so that a conversion without loss still converts back to
  the same text (Information loss, *Letter forms*). A form the target cannot
  write is reported: `ϐίος` gives `bíos` in transliteration, which reads back
  as `βίος`, with a loss whose `glyphVariant` is `"beta-symbol"`; so do `ϑ`,
  and a sigma whose shape contradicts its place (`λόγοσ` → `lógos`). Under
  `medialBeta: "symbol"`, which writes `ϐ` inside a word as French typography
  does, a text written that way gives no loss. A form that the options fold
  is no longer reported: `ϲῶμα` under `sigma: "standard"` gives `σῶμα`, which
  is how the same options write the source (rc.8: `removed-glyph-variant`).
- Under the default `greek.sigma: "preserve"`, Greek and Beta Code output
  keep a lunate sigma in a numeral (`ϲʹ`, Beta Code `s3#`); `"lunate"` still
  writes a numeral with the standard sigma.
- Beta Code `s1` and `s2` read as a sigma with a noted shape, and no longer
  as a sigma followed by a digit: `lo/gos1` gives `λόγοσ` (rc.8: `λόγος1`).
  Marks after a sigma code are read as marks of the sigma (`s2/a` gives
  `ς́α`; rc.8: `ς/α`).

### Fixed

- A sigma before an elision apostrophe stays medial in Greek output: the
  apostrophe stands for the elided vowel. Every apostrophe ended the word, so
  `ἔχουσ’ ἐγώ` gave `ἔχους’ ἐγώ`, the Modern Greek `σ’ αγαπώ` gave `ς’ αγαπώ`,
  and the Beta Code `a)gge/llous'` gave `ἀγγέλλους’`. The sigma is final only
  before an apostrophe that closes a quotation opened by `‘` on the same line,
  and that no word beginning with a vowel follows on that line (‘λόγος’). A
  sigma on its own (`σ’ το πω`) is always medial, and an apostrophe after
  punctuation or a digit always closes the quotation (‘ναί.’). A straight
  quotation mark opens nothing, since it cannot be told from an aphaeresis:
  under `finalSigma: "contextual"`, `'λόγος'` now gives `’λόγοσ’`. This
  applies wherever the position decides the shape: under `"contextual"`, and
  under `"preserve"` for a sigma whose shape the source does not note.
- Under `greek.finalSigma: "preserve"`, a lunate sigma written as a standard
  sigma takes its shape from its place in the word, as a sigma read from Beta
  Code or transliteration does. A lunate sigma notes no position, but it was
  always written `σ`, even at the end of a word: with `sigma: "standard"`,
  `ϲῶμαϲ` gave `σῶμασ` and now gives `σῶμας`; the Beta Code `lo/gos3` and
  `logoc` under `bnf-core` gave `λόγοσ` and `λογοσ`. `finalSigma:
  "contextual"` was not affected.
- Under `text.numerals: "decimal"` (the ALA-LC presets), `στʹ` is also read as
  the units of a longer numeral, as `ϛʹ` is: the ALA-LC tables give
  `ϝʹ, ϛʹ, στʹ` for six, and Modern Greek writes 16 as `ΙΣΤʹ`. Only a lone
  `στʹ` was read, so `ΙΣΤʹ` gave `ISTʹ`; it now gives `16`, and `͵αστʹ` gives
  `1006`. Read as 200 and 300, the pair would break the descending order of
  the digits, so it cannot mean anything else.
- A letter that a converter keeps out of its scope (`createConverter()` with
  `exclude`, a `repertoire`, or a bound preset) is written as the source
  writes it in its word, and the letters around it stay in that word (#68).
  It was written alone, with the options of the converted text: with sigma
  excluded, `λόγος σῶμα` gave `λόγος ςῶμα`, and with omega excluded, `τῷ` gave
  `tω` in transliteration with `diacritics: { all: "remove" }`, which
  `convertDetailed()` did not report. A Greek or Beta Code letter is now
  written in its format's canonical spelling, whatever the `betaCode` options
  (`lo/gos` with `betaCode.case: "uppercase"` gave `λόγοS` and gives `λόγοs`).
  A transliterated letter is copied from the source, with the marks that the
  options would leave out (`pā́n` under `bnf-core`, alpha excluded, gave `πáν`
  and gives `πā́ν`). Only the transformations of the whole text (`text`)
  reach a kept letter, in its context: title case capitalizes it at the start
  of a word only (`σῶμα λόγος`, sigma excluded, gave `ΣΩ͂μα ΛόγοΣ` and gives
  `Σῶμα Λόγος`), and under `numerals: "decimal"` a numeral it belongs to is
  written as one number (`ιϛʹ`, stigma excluded, gave `iϛʹ` and gives `16`).
  A kept letter also ended its word: `σο`, with omicron excluded, gave `ςο`,
  and a capital next to it was not among capitals (`ΘΕΟΣ`, epsilon excluded,
  gave `ThΕOS` and gives `THΕOS`). A kept letter is one literal, which
  `convertDetailed()` no longer reports as lost when a reader splits it into
  a letter and its marks (`τῷ` in transliteration). In Beta Code output, the
  marks of a kept Beta Code letter are no longer escaped as punctuation (`e)`
  gave `e]1`).
- Under `transliteration.upsilon: "y-with-ou-v-f"` alone, the `v` and `f`
  written for the upsilon of `αυ`, `ευ`, `ηυ` read back as that upsilon, with
  the accent the encoder moves onto the vowel: `aftós` gives `αὐτός`. They
  were read as text, which ended the word, so that title case wrote `Aftós`
  again as `AfTós`. Under `beta: "v"` and `phi: "f"`, as in
  `iso-843-type-2`, they still read back as beta and phi.
- BnF numerals (`transliteration.keraia: "bnf"`, as in `bnf-core`) stay as
  written when the output is converted again. An acute after a consonant,
  which bears no accent, reads back as the right keraia (`c̄́` gives `ϛʹ`),
  and a comma before `c̄` or `s̄`, the stigma and sampi of numerals, as the
  left keraia (`,c̄` gives `͵ϛ`). Both read as an accent and a comma, so that
  in capitals `c̄́` became `C̄́` the second time, and with the accents removed,
  the keraia went. With the acute accents removed, the right keraia is now
  written `ʹ`, since an acute after a vowel still reads back as an accent:
  `αʹ` gives `aʹ` (was `á`, then `a`). A small stigma or sampi is written
  only where the numeral reads back: `ϡαʹ` in capitals gives `S̄Á` (was
  `s̄Á`, then `S̄Á`).
- A lunate sigma that the options write where the source has a standard
  sigma is reported when it converts back otherwise. Under
  `transliteration.lunateSigma: "c"` and `greek.sigma: "lunate"`, `sōma`
  gives `ϲωμα`, which converts back to `cōma`; `convertDetailed()` reported
  no loss, and now reports `added-glyph-variant`.
- Beta Code no longer writes a small sigma before the digit 3 as `s3`, which
  read back as a lunate sigma: `ς3` gives `s23` (rc.8: `s3`, read back as
  `ϲ`). A capital sigma before `3` still gives `*s3`, since the TLG defines
  no code for it; `convertDetailed()` reports the loss
  (`added-glyph-variant`).
- A keraia followed by a digit is written as itself in Beta Code, `ʹ`, since
  `#` and a digit are a TLG character code: `αʹ1` gave `a#1`, which reads
  back as `αϟ`.
- In a numeral, which takes no breathing, the contextual `y` keeps its
  separation by a diaeresis, in both directions: `oyʹ` gives `οϋʹ` (was
  `ουʹ`), and `ὀυʹ` gives `oÿʹ` (was `oyʹ`, which read back as `ουʹ` and
  then gave `ouʹ`).
- Under `letterCase: "title"`, a coronis written as an apostrophe and read
  back started a word: `κἀγώ` gave `Ka’gṓ`, which then gave `Ka’Gṓ`. An
  apostrophe between two letters, with no space, no longer starts a word,
  which also changes an elision written without a space (`δ’ἐγώ` gives
  `Δ’ἐγώ`; rc.8: `Δ’Ἐγώ`).
- Under `upsilon: "y-with-ou-v-f"`, three spellings did not read back as
  written:
  - a `v` or `f` after an eta written `i` without a length mark (ISO 843
    Type 2 with `beta: "b"`): `ηὗρον` gives `hîvron`, which now reads back as
    `ηὗρον` (rc.8: `ἷvρον`);
  - a circumflex moved to epsilon, where `ê` is eta (ISO 843 Type 1, BnF):
    `εὖ` gives `’ẽf` (rc.8: `’êf`, which read back as eta);
  - a `v` or `f` before a coronis written as an apostrophe, which counted as
    the end of the word: `κεὐγένειαν` gives `kev’géneian`, which no longer
    gives `kef’géneian` when read back.
- Under `eta: "i"`, an iota with a macron is written like eta (`ī`), and an
  upsilon after it takes the separation diaeresis it would take after eta:
  `ῑῠ` gives `īy̆̈` (rc.8: `īy̆`, which read back as `ηῠ̈`).

## [1.0.0-rc.8] - 2026-11-11

Eighth release candidate for `1.0.0`. The API does not change. Following #47,
a capital consonant that stands alone is written in full capitals in
transliteration (`Θ` → `TH`), and the symbol forms of letters, such as `ϑ`,
are read as those letters. Conversion to transliteration is faster again, back
to rc.6 on long texts and about a quarter faster on words and sentences. A
capital sigma no longer records a medial shape. The next release candidate is
planned to keep glyph variants, such as `ϲ` and `ϐ`, in Greek output by
default.

### Added

- The symbol forms of letters are read as those letters in Greek, as `ϐ`
  already was: `ϑ`, `ϕ`, `ϖ`, `ϰ`, `ϱ`, `ϵ`, and the capital `ϒ`, with its
  accented forms `ϓ` and `ϔ` (#47). They were kept as text: `ϑεός` gave
  `ϑeós` in transliteration, its `ε` taken for the start of a word; it now
  gives `theós`, and `θεός` in Greek output, which writes the ordinary
  letters, as for `ϐ` ([Greek Unicode](docs/greek-unicode.md#letter-forms)).

### Changed

- A capital consonant that stands alone, as a letter name, a numeral, or a
  siglum, is written in full capitals in transliteration, like the capitals
  of a word in capitals (#47): `Θ` → `TH` (was `Th`), `ΘΕΟΣ Θ` → `THEOS TH`
  (was `THEOS Th`), `Ῥ` → `RH`, `Θʹ` → `THʹ`. Followed by a period, it is an
  abbreviated initial and keeps its first letter only: `Θ. Δημητρίου` →
  `Th. Dēmētríou`, as before. A vowel with a rough breathing on its own can be
  a word, such as the article at the head of a sentence, and is unchanged:
  `Ὁ δὲ` → `Ho dè`. Under `letterCase: "title"`, a lone capital keeps its
  first letter only. Both spellings read back as the same capital.
- Conversion to transliteration is faster, and its output is unchanged. The
  Latin spelling of each set of marks is kept from one call to the next with
  the same options, and the encoder follows the start of each word as it
  writes, instead of looking for it at every letter. Measured under Node.js 24
  against rc.7, a word or a sentence converts about 25 % faster, and a text of
  10,000 characters about 6 % faster, as fast as in rc.6.
  `convertDetailed()` also compares the source and the text read back faster,
  by about 8 % on long texts in every direction.

### Fixed

- A capital sigma no longer records a medial shape when Greek is read. It
  has none, but the reader recorded `medial-sigma` for `Σ`, so that under
  `greek.finalSigma: "preserve"` a word in capitals lowercased by
  `text.letterCase` kept a medial sigma at its end: `ΛΟΓΟΣ` gave `λογοσ` under
  `"lowercase"` and `Λογοσ` under `"title"`; it now gives `λογος` and
  `Λογος`. In the document that `parse()` returns, `Σ` has no `glyphVariant`,
  as `*s` read from Beta Code; the capital lunate `Ϲ` is still
  `lunate-sigma`. Lowercase source shapes are kept as before.

## [1.0.0-rc.7] - 2026-11-10

Seventh release candidate for `1.0.0`. The API does not change. Transliteration
writes the `h` of a rough breathing before a whole diphthong inside a word, as
ALA-LC prescribes (#44), and now reads back as it was written in the vowel
sequences where it did not, which an independent audit and a dictionary corpus
found. Beta Code writes parentheses with the TLG codes `[1` and `]1`, and
`convertDetailed()` locates each loss at the token that lost something. The
project leaves Deno for Node.js; the npm package is built by TypeScript. Unless
a problem is found, `1.0.0` will have the same content.

### Fixed

- Transliteration no longer drops or misplaces a rough breathing in a few
  vowel sequences that an independent audit found:
  - after a diphthong, an iota or upsilon with a rough breathing keeps its
    `h`: `αυἱ` gave `aui` and gives `auhi` (vowels pair from the left);
  - a vowel that has its own breathing keeps the `h` before the previous
    vowel: `ἁἱ` gave `hahi`, which read back as `αἱ`; it now reads back as
    `ἁἱ`;
  - where the `h` of the first vowel forms a digraph with the consonant before
    it, the pair is written as it reads back: `τἁἱς` gave `thahis`, written
    again `thhais`, and gives `thais`;
  - a coronis written as an apostrophe keeps the next vowel's `h` on its side:
    `τὠὑτό` gave `thō’ytó` and gives `tō’hytó`;
  - no diaeresis is written or read on a vowel that carries a breathing:
    `ὑἱός` gave `hyhïós`, which read back as an invalid `ὑἱ̈ός`, and gives
    `hyhiós`.
- In Beta Code, `*` before `[1` or `]1` is kept as text and the code read as a
  parenthesis, as after `*` before any character that is not a letter:
  `*[1a]1` gave `*[1α)` and gives `*(α)`.
- Transliteration writes a vowel pair as it reads back, so that the output
  converted again stays the same. A dictionary corpus showed four cases where
  it did not:
  - under `iso-843-type-2`, omega is written `o`, and Ionic `ωυ` is now
    written like `ου`: `ἑωυτοῦ` gave `heoytoû`, read back as the hiatus `οϋ`
    and written again `heoÿtoû`; it gives `heoutoû`. More generally, under
    `longVowels: "omit"`, the choice of `u` or `y` and the place of the `h` of
    a rough breathing follow the letters as they read back (`ηἱ` gives `hei`,
    like `εἱ`, under the default `eta`);
  - under `iso-843-type-2`, the apostrophe written for a coronis reads back
    as punctuation, after which `μπ` counted as the start of a word:
    `τοὔμπαλιν` gave `toú’mpalin`, written again `toú’balin`; the `μπ` now
    stays inside the word both times;
  - under `sbl-general`, which removes the accent that marks the hiatus of
    `υι`, `Θύιλλος` gave `Thyillos`, whose `yi` reads back as a hiatus and was
    written again `Thyïllos`; the diaeresis is now written at once, as it
    already was for a vowel followed by upsilon;
  - such a diaeresis is written before the accent, where a diaeresis of the
    source goes (`ÿ́`); it came after it (`ý̈`), and the two orders are
    different texts.

  A test now converts every pair of a vowel and iota or upsilon, with each
  mark that tells a hiatus from a diphthong, under every combination of the
  vowel options; it found the remaining cases, outside the presets: a
  coronis written as an apostrophe after the first vowel of a diphthong
  splits it in Latin (`τὠυτὸ` gives `to’ytò`), and a Greek coronis after an
  upsilon written `v` or `f` is written as the apostrophe it reads back as.
- Beta Code writes and reads parentheses with the TLG bracket codes `[1` and
  `]1`. They were written `(` and `)`, which are the breathings: `δῆσε(ν)`
  gave `dh=se(n)`, read back as `δῆσἑν̓` (a reported loss), and under the
  presets that remove the smooth breathing (`ala-lc-*`, `sbl-general`), the
  closing parenthesis disappeared when the output was converted again
  (`dhse(n)` → `dhse(n`). It now gives `dh=se[1n]1`, which reads back as
  `δῆσε(ν)`. The other TLG bracket codes (`[2`, `[10`…) are still kept as text.
- `convertDetailed()` reports each loss at the token that lost something, and
  with what it lost. When the output read back did not have the same letters
  as the source, the comparison guessed where the two agreed again, and could
  guess wrong: under `iso-843-type-2`, `παιδαγωγῶν` reported `γ` and `ῶ`
  instead of `ω`, and in a longer text a loss could land on another line, or
  on a token that lost nothing. Source and target tokens are now paired by
  their place in the output. Some codes become more precise: under the ISO 843
  presets, `ἄλφα` reports the smooth breathing it loses (`removed-diacritic`)
  instead of an unrepresented `ἄ`; under `ala-lc-ancient`, the `ὺ` of `ἐνγὺς`
  reports its grave accent instead of the letter. Whether a conversion is
  lossy is not affected. On the 289,857 lines of a dictionary corpus, under
  every preset, each line now reports the same losses alone and within the
  text.
- Transliteration writes the `h` of a rough breathing on the second vowel of a
  diphthong before the whole diphthong inside a word, as at its start and as
  ALA-LC prescribes ("the h precedes the romanized vowel or diphthong"):
  `χοὗτος` gave `chohũtos` and gives `chhoũtos`, `χοἱ` gave `chohi` and gives
  `chhoi` (#44). The reader follows: `chhoi` gave `χὁι`, a hiatus, and gives
  `χοἱ`; under `ala-lc-ancient`, `chhoutos` gave `χὁυτος`, written back
  `chhoytos`, and gives `χοὑτος`. After `t`, `p`, or `r`, the `h` now forms a
  digraph, a loss that `convertDetailed()` reports: `τοὑ` gave `tohu` and gives
  `thou`, which reads back as `θου`. As at the start of a word, an `h` before
  two vowels that can form a diphthong now gives the breathing to the
  diphthong: `mhaidēs` gave `μἁιδης` and gives `μαἱδης`, so `μἁιδης`, whose
  hiatus no accent marks, now reports `displaced-diacritic`, like `ἁι` → `hai`.

### Changed

- Under `phi: "f"`, as in both ISO 843 presets, `ph` reads as pi followed by a
  rough breathing, not as phi, so that the output is idempotent: `πἡ` is
  written `phī` (`iso-843-type-1`), which gave `fī` when converted again and
  now stays `phī`. A `ph` typed for phi in such text is no longer read as phi:
  `philosophía` gave `φιλοσοφία` and gives `πἱλοσοπἵα`.
- Under `chi: "kh"` with `lunateSigma: "c"`, `ch` reads as a lunate sigma
  followed by a rough breathing, not as chi: `ϲἡ` is written `chē`, which gave
  `khē` when converted again and now stays `chē`.
- Under `chi: "kh"` with `nasalGamma: "nasal-except-kappa"` or
  `"nasal-medial-kappa"`, `gkh` before a vowel reads as gamma, kappa, and a
  rough breathing, not as gamma and chi: `γκἡ` is written `gkhē`, which gave
  `nkhē` when converted again and now stays `gkhē`.
- The project leaves Deno, whose development is to end in 2027, for Node.js 24:
  tests run on `node:test`, types are checked by TypeScript, formatting is
  done by dprint with Deno's style, and linting by oxlint. The library itself
  is unchanged and still has no dependencies; it is still published on JSR and
  npm.
- The README and the [stability policy](docs/stability.md) no longer list
  supported runtimes: the library is standard ECMAScript 2022, with no
  runtime-specific API. The npm `engines` field still declares the Node.js
  versions on which the test suite runs.
- The npm package is built by the TypeScript compiler instead of dnt. Its
  exports, declarations, and files are the same, without dnt's `Object.hasOwn`
  polyfill module, which Node.js 24 does not need, and its `package.json`
  declares `"type": "module"`.

## [1.0.0-rc.6] - 2026-10-29

Sixth release candidate for `1.0.0`. It settles the public API for the stable
release: the ten convenience functions are removed, the options are regrouped by
what they describe, the `removeDiacritics` flag becomes `diacritics.all`, the
default transliteration is the SBL academic style, and option errors are
`OptionError`s. Every removed function, key, and flag has a one-line replacement
in the migration guide, and an old key or flag throws an error that names it. It
also adds positions: where each token was read and written. Beta Code now
writes and reads vowel quantity with the TLG codes.

### Added

- `diacritics.all`, which sets every diacritic class at once and yields to a
  class named alongside it (`{ all: "remove", roughBreathing: "preserve" }`). It
  is expanded where it is written, so a caller's `all` overrides every class a
  preset set. The presets that remove most marks are written with it.
- `OptionError`, a `RangeError` thrown for an unknown preset, option key, or
  option value, and for the one incompatible pair of values, with the option's
  `path`, what was `received`, what is `accepted`, and the `replacement` of a
  key or value an earlier release candidate knew.

- Positions. `convertDetailed()` returns `spans`, one per token of the parsed
  source: where the token was read in the input (`inputStart`, `inputEnd`) and
  where its output was written (`outputStart`, `outputEnd`), and each
  `ConversionLoss` carries the `offset` and `length` of its token in the input.
  The `./document` entry point gains `parseDetailed()`, which returns the
  document with the input span of each token. Positions are offsets in UTF-16
  code units in the input as supplied and in the output as returned: a
  character that normalization leaves unchanged, or changes on its own, keeps
  its own units, and the tokens of a group that it composes, decomposes, or
  reorders share the group's range. Starts and ends
  never decrease; the grouping and sharing rules (tokens read from one
  character, a token read from part of a character inside the previous one's
  span, tokens written as one, tokens with no output) are in the
  [conversion-analysis contract](docs/conversion-analysis.md#positions). A bound
  converter reports the same positions, before its own spellings are substituted
  on input and after its custom forms are written on output, and its
  `CharacterScopeDiagnostic`s carry the `offset` and `length` of the character
  they report, in results and in `CharacterScopeError`. `convert()` is unchanged
  in output and speed; `convertDetailed()` costs about a microsecond more than
  in `1.0.0-rc.5` on a word (0.6 to 1.3 µs), 3 to 5 µs more on a sentence, and
  10 to 25 % more on long texts.

### Changed

- The options are grouped by what they describe. `orthography` and `unicode` are
  replaced by `transliteration` (the Latin writing system, 20 keys), `greek`
  (letter shapes, accentuation, assimilation, and the Unicode form of the
  output; `sigma` and `doubleRho` reach Beta Code too), `betaCode` (`case`,
  `yot`, formerly `betaCodeCase` and `betaCodeYot`), and `text` (`letterCase`,
  `whitespace`, `numerals`, in every format); `diacritics` is unchanged. Keys
  and values keep their names and meanings, and output is unchanged. The types
  `OrthographyOptions` and `GreekUnicodeOptions` are replaced by
  `TransliterationOptions`, `GreekOptions`, `BetaCodeOptions`, and
  `TextOptions`; `DEFAULT_CONVERSION_OPTIONS`, `CONVERSION_OPTION_VALUES`, and
  `ResolvedConversionOptions` follow.
- Without a preset, transliteration follows the SBL academic style: the default
  `upsilon` is `"y-with-diphthong-u"` (`ψυχή` → `psychḗ`, `ὑΐδιον` → `hyḯdion`),
  as `sbl-academic`, `sbl-general`, and both ALA-LC presets already wrote it.
  About six words in a hundred of a classical text change; `perseus` and
  `tlg-core`, which set nothing for Latin, follow the default. Reading follows:
  `u` and `y` are both upsilon, and a `y` after a vowel is read as a hiatus, as
  under `sbl-academic`.
- `Converter` is exported as a type only: `createConverter()` is the one way to
  make one. `OutOfScopeBehavior`, the type of a preset's metadata, is renamed
  `PresetOutOfScopeBehavior`, next to `ConverterOutOfScopeBehavior`.
- `CharacterScopeDiagnostic.index` now indexes the source document as the
  conversion prepared it, like `losses.index` and `spans`, rather than the
  document as read: a character preserved as several literals is reported at the
  first of them, and the diagnostics after it shift accordingly (see the
  migration guide).

### Fixed

- Beta Code writes and reads vowel quantity with the TLG codes, `%26` for the
  macron and `%27` for the breve, as `0.14.x` did: `ᾱ` → `a%26`, `ᾰ` → `a%27`,
  `ᾱ̓́` → `a)/%26`, for every preset, `tlg-core` included. The 1.0 prereleases
  wrote `&` and `'`, which in TLG Beta Code shift to the Latin font and write
  the apostrophe; they are now read that way: `&` is kept as text, and `'` is
  the apostrophe after any letter (`a'` → `α’`, was `ᾰ`).

### Removed

- The ten convenience functions: `greekToBetaCode`, `greekToTransliteration`,
  `betaCodeToGreek`, `betaCodeToTransliteration`, `transliterationToGreek`,
  `transliterationToBetaCode`, `removeDiacritics()`, `foldGreekVariants()`,
  `formatGreekUnicode()`, and the debugging helper `toUnicodeCodePoints()`. Each
  was one call to `convert()` or `reencode()` with fixed arguments; the README's
  recipes and the migration guide give those calls.
- The `removeDiacritics: true` flag, replaced by `diacritics.all: "remove"`. The
  flag also kept the rough breathing's `h` in transliteration and forced `sigma`
  and `finalSigma` to `"preserve"`; both are now ordinary options, shown as
  recipes in the README (_Remove all or some diacritics_).

## [1.0.0-rc.5] - 2026-10-26

Fifth release candidate for `1.0.0`. It brings transliteration closer to ISO 843
and settles the last option names before the stable release. Two option changes
break code written for `1.0.0-rc.4`: the values of `orthography.eta`, and
`orthography.modernDigraphs`, split into `muPi`, `nuTau`, and a value of
`nasalGamma` (see the migration guide). One combination of options is now
rejected, and a preset is added, `iso-843-type-2`. Output changes for capitals
spelled with several Latin letters among capitals (`THALASSA`, every preset),
for the perispomeni under `iso-843-type-1` (`toû`), and for eta under `eta: "i"`
with `longVowels: "circumflex"` (`î`); otherwise it is unchanged, and so is
speed, `ala-lc-modern` aside. Unless a problem is found, `1.0.0` will have the
same content.

### Added

- Preset `iso-843-type-2`: the Type 2 transcription of ISO 843:1997, which
  follows pronunciation (identity documents, road signs, maps) and is not
  reversible by design. Examples: `Εύβοια` → `Évvoia`, `αυτός` → `aftós`,
  `άγκυρα` → `ágkyra`, `κλαμπ` → `klab`, `ημέρα` → `iméra`. A conformance corpus
  covers Table 2 and notes 3 to 10. It rests on four new option values, usable
  on their own:
  - `longVowels: "omit"` writes eta and omega without a length mark (stigma and
    sampi keep their macron); a circumflex or an iota subscript on `e`, `i`, or
    `o`, which only the long vowel can bear, still reads back as eta or omega
    (`tôn` → `τῶν`);
  - `nasalGamma: "nasal-except-kappa"` writes `γκ` as `gk` and the other nasal
    gammas as `n`;
  - `muPi: "b-initial-final"` writes `μπ` as `b` at either end of a word (see
    the split of `modernDigraphs` below);
  - `upsilon: "y-with-ou-v-f"` writes the upsilon of `αυ`, `ευ`, `ηυ` as `v`
    before a voiced sound and `f` before a voiceless one or at the end of a
    word, and moves its accent to the vowel; `ου` stays `ou`.

### Changed

- `orthography.eta` takes `"e"` or `"i"` instead of `"e-macron"` or
  `"i-macron"`: it chooses the Latin letter of eta, and `longVowels` its mark,
  as for omega. `eta: "i"` with `longVowels: "circumflex"` now writes `î`
  (`"i-macron"` kept `ī` whatever `longVowels` said) and reads it back as eta;
  under that mark, `ī` is iota with a macron again, so `ῑ` is no longer confused
  with eta. Other output is unchanged. An old value throws a `RangeError` that
  names its replacement. See the migration guide.

- `orthography.modernDigraphs` is replaced by one option per letter pair, so
  that each rule can be combined with the others and no rule depends on a
  preset's name: `muPi` (`"mp"`, `"b-initial"`, `"b-initial-final"`), `nuTau`
  (`"nt"`, `"d-initial"`, `"d-underline-initial"`), and
  `nasalGamma: "nasal-medial-kappa"` for the ALA-LC rule on `γκ`, which
  `modernDigraphs: "ala-lc"` handled apart from `nasalGamma`. `ala-lc-modern` is
  unchanged in output; overriding its `nasalGamma` now applies to `γκ` too. The
  old key throws a `RangeError` that names the new ones. See the migration
  guide.

- The documentation of custom characters (`createConverter({ characters })`) no
  longer presents them as word boundaries by contract. They still act as such
  today, so that a neighbouring sigma takes its final form and a neighbouring
  multi-letter capital keeps only its first letter in capitals; a `1.x` release
  may let them take part in their word and write a multi-letter uppercase form
  in full capitals among capitals. No case or word behavior is guaranteed for a
  form that spells more than one letter.

- Writing `μπ` or `ντ` as one letter tests the two letters before the costlier
  numeral context: `ala-lc-modern` transliterates long texts about 10 % faster
  than in `1.0.0-rc.4` (100,000 characters of Thucydides, medians of five
  processes). Other paths are unchanged in speed, and output is unchanged.

### Fixed

- A Greek capital spelled with several Latin letters is written in full capitals
  among capitals, for every preset and by default, after ISO 843 (Table 1 and
  note 11): `ΘΑΛΑΣΣΑ` → `THALASSA` (was `ThALASSA`), `ΧΘΩΝ` → `CHTHŌN` (was
  `ChThŌN`), `ΓΧ` → `NCH`. The `h` of a rough breathing or of rho follows:
  `ἙΛΛΑΣ` → `HELLAS` (was `HeLLAS`), `ΑἹΜΑ` → `HAIMA` (was `HaiMA`), `ΠΥΡΡΟΣ` →
  `PURRHOS` (was `PURRhOS`). Before lowercase text or for a lone letter, only
  the first letter is a capital, as before: `Θάλασσα` → `Thálassa`, `Θ.` →
  `Th.`. A capital rough-breathing group such as `ΑἹ` or `ΟἹ`, rendered `Hai`
  and `Hoi` before, now reads back with its case, so `convertDetailed()` no
  longer reports `changed-case` for it. Earlier spellings are still read as
  before. Compared with `1.0.0-rc.4` over 52,000 conversions (13 option
  settings, mixed-case text): no other output changes, no new loss.

- `iso-843-type-1` writes the perispomeni as a circumflex, as ISO 843 Table 3
  prescribes for both types: `τοῦ` → `toû` (was `toũ`). The README quick start
  changes accordingly (`tō̂n`, `eipeîn`, `pleîston`).

- `longVowels: "circumflex"` with `circumflexAccent: "circumflex"` wrote `ῆ` as
  `ê̂`, which read back as `η` without its accent, so the output was not
  idempotent. The combination is now rejected with a `RangeError`, including
  when one value comes from a preset (`bnf-core`, and `iso-843-type-1` since it
  writes the perispomeni as a circumflex).

- A capital `B` read as `μπ` (or `D̲` as `ντ`) among capitals now gives `ΜΠ`
  (`ΝΤ`): `BAMPAS` reads back as `ΜΠΑΜΠΑΣ` instead of `ΜπΑΜΠΑΣ` under
  `ala-lc-modern` and `iso-843-type-2`.

- The `iso-843-type-1` metadata records that note 2 (a Latin `s` before a hyphen
  is read back as medial sigma) is not followed: the parser takes the hyphen as
  a word boundary.

## [1.0.0-rc.4] - 2026-10-25

Fourth release candidate for `1.0.0`. It only makes the library faster. Compared
with `1.0.0-rc.3`, converting a long text is 2 to 3 times as fast (Greek →
transliteration on Thucydides, book I: 2.4 to 3 times, depending on the
machine), a short conversion about 3 times as fast, and a word converted with a
preset about 6 times as fast; a Greek → transliteration conversion allocates 7
to 8 times less memory. The entries below give the share of each change. The API
and the output are unchanged (more than two million comparisons with
`1.0.0-rc.3`, errors included). Unless a problem is found, `1.0.0` will have the
same content.

### Changed

- The three readers work on UTF-16 code units instead of one string per
  character, with small lookup tables indexed by code unit (under 10 KB in all);
  marks are gathered in a bitmask everywhere. On Thucydides, book I (10,000 and
  100,000 characters), reading is about 3 times as fast for Greek, 2 to 2.5
  times for Beta Code, and 1.7 to 2.6 times for transliteration, and conversions
  are 1.15 to 1.8 times as fast; reading a short sentence is about twice as
  fast. The exact factors depend on the machine. Output is unchanged (441,936
  conversions and parses compared with `1.0.0-rc.3`, plus 150,000 parses of
  random strings: 10,000 per reader, transliteration under 13 option settings).

- The transliteration encoder writes the marks of a letter once per combination
  of marks instead of building them at every letter, finds diphthongs without
  building a string per pair, and reads which marks the options remove as a
  mask. Encoding to transliteration is about twice as fast, and Greek →
  transliteration 1.5 to 1.65 times as fast, on Thucydides, book I (10,000 and
  100,000 characters); other paths gain up to 20 %. Output is unchanged (441,936
  conversions and parses compared with `1.0.0-rc.3`, plus 414,000 encodings of
  random texts under 23 option settings, half of them with caller-built
  diacritic sets).

- `convert()`, `convertDetailed()`, `removeDiacritics()`, `foldGreekVariants()`
  and the converters returned by `createConverter()` resolve their options once
  per call. They used to pass the resolved options to `parse()` and `encode()`,
  which validated and copied all of them again: about three quarters of the time
  of a short conversion. Converting one word is about 4 times as fast (Greek →
  transliteration with a preset: 24 µs → 6 µs), and so is converting Thucydides
  1.1–10 one word per call (1,672 calls: 40 → 10 ms; 87 → 33 ms on the first
  pass of a process). `parse()`, `encode()` and `resolveConversionOptions()`
  behave as before. Outputs and errors are unchanged (1,442,718 comparisons with
  `1.0.0-rc.3`, invalid inputs and options included).

- Conversions read Greek and Beta Code into tokens shared by every occurrence of
  the same grapheme or literal, instead of one new object per letter, and the
  preparation of diacritics copies a token only when an option removes one of
  its marks, once per distinct token. `parse()` still returns tokens of its own,
  which callers may modify. A conversion allocates about 40 % less memory; on
  Thucydides, book I (100,000 characters), conversions from Greek are 7 to 8 %
  faster with the default options and 23 to 48 % faster with `ala-lc-ancient`,
  and short conversions do not change. Outputs and errors are unchanged
  (1,457,622 comparisons with `1.0.0-rc.3`, and 840,000 conversions of random
  texts).

## [1.0.0-rc.3] - 2026-10-21

Third release candidate for `1.0.0`. It fixes one conversion rule: Greek output
no longer rewrites a labial or a velar before sigma as `ψ` or `ξ`, which altered
correct text such as `ἔκστασις`. The API is unchanged. Unless a problem is
found, `1.0.0` will have the same content.

### Fixed

- Greek output no longer contracts a labial or a velar before sigma to `ψ` or
  `ξ`. Greek writes these pairs where a prefix meets a stem, so the rule altered
  correct text: `ἔκστασις` and the TLG's `e)/kstasis` both became `ἔξτασις`. Psi
  and xi are still read from their own spellings (`y` and `c` in Beta Code, `ps`
  and `x` in transliteration); a transliterated `ks` is now read as two letters
  unless `orthography.xi` is `"ks"`. The opt-in `dentalSigma: "assimilate"` is
  unchanged.

## [1.0.0-rc.2] - 2026-10-21

Second release candidate for `1.0.0`. It changes one type of the advanced
`./document` entry point, which a stable release could no longer change:
`Grapheme.diacritics` becomes read-only, so that graphemes can share their
diacritic sets; see the [migration guide](MIGRATION.md). Conversion output is
unchanged, conversion is faster on long texts, and parsing transliteration under
`orthography.eta: "i-macron"` is linear again. The ordinary conversion functions
are not affected. Unless a problem is found, `1.0.0` will have the same content.

### Changed

- `Grapheme.diacritics` is typed `ReadonlySet<Diacritic>` instead of
  `Set<Diacritic>`. The sets built by the library are shared between the
  graphemes that carry the same marks (at most 1,024 combinations), so parsing
  no longer allocates one set per letter; their `add`, `delete`, and `clear`
  throw a `TypeError`. Assign a new set to change a grapheme's marks. Any `Set`
  is still accepted, and structural equality with one still holds.
- Conversion is 1.1 to 2.6 times faster on texts of 10,000 to 1,000,000
  characters (median of five runs), mostly through less garbage collection;
  encoders also compute the rendered marks once per combination rather than once
  per letter.
- Losses reported for several marks of one grapheme follow the canonical mark
  order instead of the order of the marks in the source spelling; losses remain
  in source-token order. Output is otherwise unchanged (442,584 conversions and
  parses compared with `1.0.0-rc.1`).

### Fixed

- Parsing transliteration with `orthography.eta: "i-macron"` (used by the
  `iso-843-type-1` preset) took time quadratic in the length of the text: each
  `i` searched the rest of the text for a macron. It is linear again, with the
  same results (180,000 parses compared with `1.0.0-rc.1`).

## [1.0.0-rc.1] - 2026-10-19

Release candidate for `1.0.0`. The stable release prepared as `1.0.0` on
2026-09-30 was not published; a review before publication led to the changes
below. Some option identifiers are renamed and some conversion output is
corrected; see the [migration guide](MIGRATION.md) for the renames. Unless a
problem is found, `1.0.0` will have the same content.

### Added

- The README is reorganized around tasks, opens with a Thucydides quick start,
  and documents the option groups, the loss codes, and the error behavior. Every
  TypeScript example in it is type-checked and executed by `deno task check`,
  and its output must match the `// →` comment beside it.
- `CITATION.cff` describes how to cite the library; GitHub offers it as "Cite
  this repository".
- `deno task bench` measures conversion throughput as a baseline for future
  changes.
- A [stability policy](docs/stability.md) states what the version number covers
  from `1.0.0` on: the documented contract rather than the bytes of a release,
  with corrections of output toward the documentation or a preset's reference
  classified as patches, additions of codes, options, and presets as minor
  releases, and open diagnostic unions.
- A property-based invariant suite (`tests/invariants_corpus_test.ts`) checks,
  for every preset and every format pair over a deterministic corpus of
  difficult forms, that canonical output is idempotent, that reparsed output is
  a valid document outside the documented boundaries, and that a conversion
  reported as lossless converts back to the same canonical source.
- `FORMATS` lists the supported format identifiers, and
  `CONVERSION_OPTION_VALUES` lists every option key with its accepted values;
  the playground's option suggestions are derived from that table.
- `convertDetailed()` reports `inferred-breathing` when transliteration of an
  unmarked initial vowel (monotonic or uncial Greek such as `άνθρωπος` or
  `ΑΙΔΗΣ`) reads back with a smooth breathing the source did not have. Such a
  conversion was previously reported as lossless although the round trip changed
  the text.
- `convertDetailed()` reports `displaced-diacritic` when a source breathing is
  reread on the following vowel of the target, instead of the misleading
  `removed-diacritic`. The breathing is retained; the hiatus it marked is not.

### Changed

- Conversion is about twice as fast from Greek and Beta Code, and about four
  times as fast from transliteration, on 20 000-character inputs: Greek case
  mapping is cached per character, the oxia substitution runs in one pass, and
  parsers no longer copy each grapheme's diacritic set. Output is unchanged.
- Greek output writes a macron or breve before the other marks of its vowel,
  following the typographic convention that the quantity sits on the letter with
  breathing and accent above it. `ᾱ́` is now U+1FB1 U+0301 instead of U+1F71
  U+0304, and `ἀ̄` becomes `ᾱ̓` (U+1FB1 U+0313). The canonical document is
  unchanged and either order is still accepted as input; Beta Code keeps the TLG
  order.
- The npm package requires Node.js 24 or later (`engines.node: ">=24"`),
  declares `sideEffects: false` so that bundlers can drop unused exports, and
  carries an up-to-date description. `RELEASING.md`, a maintainer procedure, is
  no longer included in the JSR and npm packages.
- Option identifiers follow one naming rule: `diacritics.X` asks whether a mark
  class is kept, `orthography.X` how X is written in the target format,
  `unicode.X` which scalar represents it; and every accepted value is ASCII.
  Accordingly `orthography.quantityTransliteration` is now
  `orthography.quantity`, `orthography.yotBetaCode` is
  `orthography.betaCodeYot`, and `orthography.eta` takes `"e-macron"` or
  `"i-macron"` instead of `"ē"` or `"ī"`. The value types
  `TransliterationHyphen`, `CoronisOrthography`, `UpsilonOrthography`,
  `LongVowelOrthography`, `NasalGammaOrthography`, `ModernDigraphOrthography`,
  and `YotBetaCode` are renamed `HyphenTransliteration`,
  `CoronisTransliteration`, `UpsilonTransliteration`,
  `LongVowelTransliteration`, `NasalGammaTransliteration`,
  `ModernDigraphTransliteration`, and `BetaCodeYot`, so that the suffix names
  the format a policy applies to. See the migration guide.
- Conversion options are validated strictly. An unknown option key, an unknown
  option value, or an option of the wrong type now throws (`RangeError` for
  unknown identifiers and values, `TypeError` for wrong types) instead of being
  silently replaced by the engine default. A field set to `undefined` is still
  treated as absent.
- The transliteration parser infers a smooth breathing only when the selected
  orthography writes smooth breathings. Under `accentuation: "monotonic"`,
  `removeDiacritics: true`, or `diacritics.smoothBreathing: "remove"` (as in the
  ALA-LC and SBL general presets), an unmarked initial vowel stays unmarked in
  the canonical document. As a consequence, a preset that removes the smooth
  breathing now reports that removal for polytonic sources instead of hiding it
  behind the reparse.
- An unknown format identifier throws `RangeError("Unknown format: …")` from
  `convert()`, `convertDetailed()`, `parse()`, `encode()`, and the `Converter`
  methods; `convert()` with an unknown target format previously returned
  `undefined`. Non-string input throws a `TypeError` with a clear message.

### Fixed

- Reading transliteration took time quadratic in the length of the text: the
  parser copied the whole document at every word-initial vowel. 80 000
  characters took 2.5 s and now take about 60 ms; `convertDetailed()`, which
  reads its target back, benefits for every target format. A scaling test now
  guards every format against superlinear cost.
- `accentuation: "monotonic"` no longer accents monosyllables. Polytonic `καὶ`,
  `τῶν`, `δὲ` gave `καί`, `τών`, `δέ`; they now give `και`, `των`, `δε`, as
  monotonic orthography requires. The exceptions are identified from the
  polytonic marks: disjunctive `ἤ`/`ἢ` gives `ή`, interrogative `ποῦ` and `πῶς`
  give `πού` and `πώς`, and monotonic input is unchanged. Monosyllables by
  synizesis (`γιὰ`, `μιὰ`) keep their accent, because recognizing them needs
  knowledge of the word.
- A breathing or accent written on the first vowel of a pair that could form a
  diphthong is now read as the hiatus or iota-adscript signal it is (`Ἅιδῃ`,
  `Ἀίδης`, `ἀίδηλος`, `ἄυλος`), instead of being moved onto the second vowel.
  Previously `Ἅιδῃ` became the invalid `Άἱδῃ` and the change was not reported as
  a loss. Greek and Beta Code conversions now preserve these forms;
  transliteration keeps a first-vowel accent, and `convertDetailed()` reports
  the loss when a hiatus is marked only by a breathing.
- A hiatus marked only by a breathing on its first vowel is not compensated with
  an inferred diaeresis in transliteration, because the same spelling also marks
  an iota adscript; `smoothBreathing: "greek"` or `"apostrophe"` keeps it
  reversible.
- Removing a diaeresis or an iota subscript no longer turns `ἄϋλος` or `ᾄυ` into
  a diphthong while the first vowel still carries its marks.
- Under the contextual upsilon rules (`y-with-au-eu-ou`, `y-with-diphthong-u`),
  a `y` read after a vowel that could form a diphthong no longer always receives
  a diaeresis. At word start the separation is carried by the breathing on the
  first vowel, as Greek writes it (`ay → ἀυ`, `hay → ἁυ`), so `ἀυτμή` and `ἁυ`
  convert back and forth exactly under `bnf-core` and `ay` is canonical. Where
  no breathing is written or inferred, the encoder writes the diaeresis at once
  (`ἄυλος → aÿlos` under `sbl-general`, `ἀυτμή → ’aÿtmī́` under `iso-843-type-1`)
  instead of producing text that a second conversion changed.
- Transliteration no longer infers a smooth breathing on an initial vowel that
  carries a diaeresis (`ḯ`, `ü`, `Ï`). The result was a document that
  `validateDocument()` rejects as `incompatible-diaeresis-breathing`, and
  `ΐδιος` did not survive a round trip.
- Transliteration writes the combining marks of one vowel in a single canonical
  order: quantity, breathing, diaeresis, accent. An explicit macron is now
  spelled like the structural macron of eta and omega (`ā́` like `ḗ`). Previously
  `ῑ́` rendered as `í̄`, which `iso-843-type-1` reread and rewrote as `ī́`,
  breaking idempotence. Output changes only where an explicit macron or breve
  meets another mark (`á̄` → `ā́`, `ã̄` → `ā̃`); input in either order is still
  accepted.
- A macron or breve on epsilon or omicron is omitted from transliteration,
  because `ē` and `ō` denote eta and omega, and `convertDetailed()` reports the
  removed mark instead of producing text that reparses as another letter.

### Companion website (not included in JSR or npm)

- Each format is shown in its own typeface: a polytonic-capable serif for Greek
  and transliteration, a monospace face for Beta Code, whose marks are letters.
- The page state is kept in the address, so "Copy link" shares a conversion with
  its standard and options; the equivalent library call is shown and can be
  copied.
- Diagnostics are grouped by kind and show the affected letters; a standard's
  references and known limits can be expanded in place.
- Examples are complete scenarios, starting with Thucydides 1.1.2; the page
  follows the system dark mode and fits narrow screens.
- Loss messages name diacritics in full ("the smooth breathing").

## [1.0.0-beta.9] - 2026-09-30

### Added

- Documented ownership, mutation, copying, option reuse, and converter
  boundaries for the supported `./document` entry point, including the fact that
  document validation does not certify source syntax and that lossy orthographic
  views must not replace the reusable parsed source.
- The npm package check now type-checks a separate consumer of the packed
  `./document` entry point and its generated declarations.
- `validateDocument()` reports unknown letters and diacritics and invalid glyph
  variants on manually modified documents before encoding.

### Changed

- The audited `./document` entry point is now documented as a supported advanced
  API, with explicit ownership and validation boundaries.

### Fixed

- The public `applyGreekOrthography()` helper now resolves preset options like
  `parse()` and `encode()` instead of silently ignoring them, and returns an
  independent document whose tokens and diacritic sets can be edited without
  changing the source.
- `validateDocument()` now diagnoses malformed document tokens instead of
  throwing during contextual validation of neighboring graphemes, including
  missing entries in a sparse document.
- Incomplete uppercase Beta Code prefixes retain their marks as literal text
  instead of silently dropping them during parsing.
- `validateDocument()` accepts a final-sigma source variant after a case policy
  changes the grapheme to uppercase; the variant remains source provenance.

### Companion website (not included in JSR or npm)

- Added a browser playground for the three formats, presets, conversion options,
  character repertoires, and loss and scope diagnostics, hosted on GitHub Pages
  and built from the current `main` branch.
- Presented the controls and diagnostics in English, and added contextual JSON
  suggestions for conversion options and custom character inventories.
- Kept the canonical document visible after strict scope rejection and fixed
  placeholder visibility and stale example selection.

## [1.0.0-beta.8] - 2026-09-26

### Added

- A source-traceable conformance corpus for the published ALA-LC Ancient and
  Modern Greek tables, with inverse stability and information-loss checks.
- A source-traceable BnF and ISO 843 Type 1 conformance corpus with forward
  output, inverse stability, loss expectations, and documented open rules.

### Fixed

- Both ALA-LC presets convert the documented `στʹ` form of six and thousands
  marked only by the leading sign (`͵α`, `͵αα`) to decimal numbers. The ancient
  preset reference now points to the published Ancient Greek table.
- `iso-843-type-1` renders the enotikon as a Latin hyphen and reports its
  ambiguous inverse; the new `orthography.enotikon` option controls this
  target-specific rendering.
- `bnf-core` renders marked uppercase stigma and sampi numerals with lowercase
  Latin letters, while leaving unmarked archaic capitals uppercase; detailed
  conversion reports the case lost in marked numerals.
- `bnf-core` parses the `ch` digram as chi before considering standalone `c` as
  Byzantine sigma, so its `Chará` and `téchnē` transliterations can be read back
  correctly.
- `bnf-core` preserves the BnF's typographic U+2010 hyphen in Latin output.

## [1.0.0-beta.7] - 2026-09-25

### Changed

- Starting with this release, the project is distributed under the MIT License
  instead of AGPL-3.0-or-later. Earlier published releases retain their original
  license.

### Added

- `createConverter({ outOfScopeBehavior: "reject" })` rejects recognized
  characters outside the preset or custom repertoire and exposes all source
  diagnostics through the public `CharacterScopeError`.
- Bound ISO 843 Type 1 converters now report undefined transliterations for
  stigma, koppa, and sampi, and the unresolved identification of archaic koppa.
  Preservation retains the source glyph; strict mode rejects it. Decimal
  conversion of marked numerals remains available explicitly.
- Audited each bundled preset's diacritics, punctuation, and numerals against
  its cited references; documented reversibility and remaining contextual
  boundaries in `docs/preset-behavior-audit.md`.
- Target-specific orthography choices for smooth breathing, circumflex, and
  explicit quantity marks in transliteration.

### Fixed

- `bnf-core` and `iso-843-type-1` transliterate `αυ`, `ευ`, and `ου` as `au`,
  `eu`, and `ou` while retaining `y` for other upsilons. The new
  `orthography.upsilon: "y-with-au-eu-ou"` setting also preserves those
  distinctions when parsing transliteration.
- `bnf-core` renders the right keraia as an acute and the left keraia as a comma
  in transliteration through `orthography.keraia: "bnf"`. The inverse is
  ambiguous for some accented vowels; `convertDetailed()` reports the
  information loss.
- `bnf-core` preserves the smooth breathing on the Latin letter, emits a
  combining circumflex (U+0302), and omits explicit macrons and breves in
  transliteration, in line with its reference.
- `iso-843-type-1` prefixes an initial smooth breathing with an apostrophe. The
  Greek question mark and ano teleia retain their distinct `?` and `;`
  transliterations.
- Transliteration with either of those presets no longer invents a smooth
  breathing from unmarked Latin input.

## [1.0.0-beta.6] - 2026-09-23

### Fixed

- `removeDiacritics` retains Greek sigma glyphs by default, including
  noncontextual `σ` and `ς` and lunate `ϲ`. Explicit orthographic policies still
  control sigma output. `finalSigma: "preserve"` is available for same-format
  conversions that need the same behavior.

### Added

- `createConverter({ preset })` binds preset options and enforces audited
  built-in character boundaries while preserving and reporting out-of-scope
  input.

## [1.0.0-beta.5] - 2026-09-23

### Changed

- `removeDiacritics` preserves the Latin `h` of rough breathing in
  transliteration, including `rh`. Greek and Beta Code still remove the mark;
  explicit `diacritics.roughBreathing: "remove"` suppresses the `h`.
- Transliteration emits ASCII `-` by default. Set
  `orthography.hyphen: "typographic"` to request U+2010.
- Audited the built-in character inventory against every preset reference and
  documented exact matches, known mapping differences, undefined conversions,
  numeral-only characters, and repertoire boundaries.

### Fixed

- `bnf-core` now transliterates both koppa forms as `q`, as prescribed by the
  BnF table.
- `tlg-core` now emits and recognizes `#401` for yot while the default Beta Code
  spelling remains `j`.

### Removed

- The optional `GreekText` facade. Use the functional conversion API for
  ordinary calls or `parse()` and `encode()` to reuse one canonical document.

## [1.0.0-beta.4] - 2026-08-29

### Added

- `createConverter()` and immutable `Converter` instances for registering
  built-in-letter aliases, opaque custom characters, exact character
  allow-lists, and semantic exclusions.
- Separate `out-of-scope-character` diagnostics for characters preserved by a
  restricted converter repertoire.

### Fixed

- JSR receives the explicit `AGPL-3.0-or-later` SPDX identifier instead of
  inferring `AGPL-3.0-only` from the license text.

## [1.0.0-beta.3] - 2026-08-26

### Added

- `betaCodeCase` separates lowercase/uppercase ASCII presentation from the
  semantic letter case represented by `*`.

### Changed

- The README now identifies the target format and intended use of every bundled
  preset.
- The README introduction and Beta Code guidance now describe the current
  conversion engine and canonical spelling rules directly.

### Fixed

- Beta Code ASCII letter case is ignored on input; only a preceding asterisk
  produces an uppercase Greek grapheme.
- Canonical Beta Code places ordered diacritics after lowercase letters and
  before uppercase letters, except for the trailing iota subscript.
- The Perseus and TLG presets select lowercase and uppercase ASCII output
  respectively without changing the represented Greek letter case.

## [1.0.0-beta.2] - 2026-08-26

### Added

- `foldGreekVariants()` for normalizing medial beta, lunate sigma, and final
  sigma glyphs without relying on Unicode compatibility normalization.
- `reencode()` as a same-format conversion shorthand.
- Public immutable defaults and resolved-option inspection through
  `DEFAULT_CONVERSION_OPTIONS`, `ResolvedConversionOptions`, and
  `resolveConversionOptions()`.
- Typed preset metadata, references, coverage, out-of-scope behavior, option
  inspection, and generated preset documentation.
- A lowercase Perseus Beta Code preset, with Morpheus, Perseids Tools, and TLG
  references.
- Source provenance for lunate sigma, source-preserving sigma output, uniform
  medial-sigma output, `c` transliteration for provenanced lunate forms, and the
  `removed-glyph-variant` loss diagnostic.

### Changed

- The npm package is now published as `@humanities/greek-conversion`, matching
  its JSR name. The historical unscoped package remains on the `0.x` series.
- The TLG core preset now always emits uppercase Beta Code.
- The BnF core preset now contributes its mechanically expressible options and
  documents the remaining contextual or unsupported rules.
- `longVowels` now selects either `"macron"` or `"circumflex"`; the combined
  `"circumflex-macron"` rendering introduced in the first beta was removed.
- Preset scope, implementation coverage, references, and limitations are now
  documented from the same typed registry used at runtime.
- The README was reorganized to restore the presentation style of the legacy
  package while documenting the rewritten API.

### Fixed

- Package documentation links now resolve correctly on registry pages.
- Lunate sigma can round-trip across Greek, Beta Code, and transliteration
  without losing a known source glyph variant when preservation is requested.

### Removed

- The public `PRESETS` registry from the first beta; use `getPresetOptions()`,
  `getPresetMetadata()`, and `listPresetMetadata()` instead.

## [1.0.0-beta.1] - 2026-08-25

This prerelease is a complete rewrite of the `0.14.x` conversion engine.

### Added

- Bidirectional conversion between Greek, Beta Code, and scientific
  transliteration through one canonical document model.
- Structured information-loss diagnostics with `convertDetailed()`.
- Immutable, reusable `GreekText` representations.
- Standards-oriented presets for ISO 843 Type 1, ancient and modern ALA-LC,
  academic and general SBL, TLG core, and BnF core policies.
- Polytonic and mechanical monotonic Greek output.
- Granular diacritic, case, whitespace, Unicode, transliteration, and contextual
  orthography policies.
- Semantic Greek punctuation, archaic letters, and marked alphabetic numerals.
- Experimental canonical-document API at the `./document` entry point.

### Changed

- The public API is incompatible with `greek-conversion` `0.14.x`; see
  [MIGRATION.md](MIGRATION.md).
- The package is ESM-only. CommonJS and the historical browser bundle are not
  produced.

### Removed

- The `KeyType`, `Preset`, and `GreekString` runtime enums/classes from the
  legacy API.
- Parcel, Jest, and the legacy prebuilt distribution pipeline.

[Unreleased]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.21...v1.0.0
[1.0.0-rc.21]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.20...v1.0.0-rc.21
[1.0.0-rc.20]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.19...v1.0.0-rc.20
[1.0.0-rc.19]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.18...v1.0.0-rc.19
[1.0.0-rc.18]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.17...v1.0.0-rc.18
[1.0.0-rc.17]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.16...v1.0.0-rc.17
[1.0.0-rc.16]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.15...v1.0.0-rc.16
[1.0.0-rc.15]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.14...v1.0.0-rc.15
[1.0.0-rc.14]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.13...v1.0.0-rc.14
[1.0.0-rc.13]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.12...v1.0.0-rc.13
[1.0.0-rc.12]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.11...v1.0.0-rc.12
[1.0.0-rc.11]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.10...v1.0.0-rc.11
[1.0.0-rc.10]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.9...v1.0.0-rc.10
[1.0.0-rc.9]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.8...v1.0.0-rc.9
[1.0.0-rc.8]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.7...v1.0.0-rc.8
[1.0.0-rc.7]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.6...v1.0.0-rc.7
[1.0.0-rc.6]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.5...v1.0.0-rc.6
[1.0.0-rc.5]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.4...v1.0.0-rc.5
[1.0.0-rc.4]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.3...v1.0.0-rc.4
[1.0.0-rc.3]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.2...v1.0.0-rc.3
[1.0.0-rc.2]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-rc.1...v1.0.0-rc.2
[1.0.0-rc.1]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-beta.9...v1.0.0-rc.1
[1.0.0-beta.9]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-beta.8...v1.0.0-beta.9
[1.0.0-beta.8]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-beta.7...v1.0.0-beta.8
[1.0.0-beta.7]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-beta.6...v1.0.0-beta.7
[1.0.0-beta.6]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-beta.5...v1.0.0-beta.6
[1.0.0-beta.5]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-beta.4...v1.0.0-beta.5
[1.0.0-beta.4]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-beta.3...v1.0.0-beta.4
[1.0.0-beta.3]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-beta.2...v1.0.0-beta.3
[1.0.0-beta.2]: https://github.com/defense-humanites/greek-conversion/compare/v1.0.0-beta.1...v1.0.0-beta.2
[1.0.0-beta.1]: https://github.com/defense-humanites/greek-conversion/releases/tag/v1.0.0-beta.1
