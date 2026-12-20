---
title: "Performance"
description: "How fast the Python package converts on each engine, what a call costs, which engine to choose, and how to keep conversions fast on many short strings, on long texts, and across processes."
---

A conversion runs in the JavaScript engine that the package embeds
([The Python package](/python/package/)). Its time is that of the
conversion in the engine, and a cost that every call pays to cross into it,
with the text and the options, and back, with the result. The two engines
share this time out differently: QuickJS converts more slowly than Node.js,
and calls quickly; V8 converts almost as fast as Node.js, and calls slowly.

|                                       | QuickJS      | V8              |
| ------------------------------------- | ------------ | --------------- |
| Start: the package and a first call   | **70 ms**    | 130 ms          |
| One word, one call                    | **50 µs**    | 400 µs          |
| A text of 10,000 characters           | 15 to 50 ms  | **3 to 4 ms**   |
| The 1,671 words of that text, at once | 40 µs a word | **4 µs a word** |

QuickJS is the quicker for a word or a sentence at a time, V8 for anything
longer, and for lists of strings given at once. With both installed, the
package gives each conversion to the quicker
([Choosing an engine](#choosing-an-engine)). Here and below, each row gives
its times in one unit, and the quicker engine's in bold.

## Measures

Thucydides 1.1–10, the input of the library's benchmark (10,555
characters, 1,671 words), with `convert()` unless the row says otherwise.
Node.js, the library itself, is measured on the same machine by its own
benchmark:

| Conversion                                    | QuickJS | V8         | Node.js |
| --------------------------------------------- | ------- | ---------- | ------- |
| Greek → Beta Code                             | 15 ms   | **2.8 ms** | 1.6 ms  |
| Beta Code → Greek                             | 37 ms   | **3.0 ms** | 1.5 ms  |
| Greek → transliteration                       | 29 ms   | **3.7 ms** | 2.4 ms  |
| Transliteration → Greek                       | 47 ms   | **3.8 ms** | 2.8 ms  |
| Greek → transliteration, `convert_detailed()` | 111 ms  | **19 ms**  | 6.2 ms  |

One word, `Ἕλλησιν`, a call, where Node.js takes 1 to 5 µs:

| Call                                                    | QuickJS    | V8     |
| ------------------------------------------------------- | ---------- | ------ |
| `convert()` into Beta Code                              | **45 µs**  | 410 µs |
| `convert()` into transliteration                        | **65 µs**  | 380 µs |
| `convert()` into transliteration, with other options    | **99 µs**  | 420 µs |
| `convert()` into transliteration, with prepared options | **65 µs**  | 410 µs |
| `convert_detailed()` into transliteration               | **200 µs** | 430 µs |
| `convert()` into transliteration, in a preset's scope   | **130 µs** | 460 µs |
| …with the character options prepared                    | **90 µs**  | 400 µs |

The 1,671 words of the text, Greek → transliteration:

| Call                                | QuickJS    | V8         |
| ----------------------------------- | ---------- | ---------- |
| `convert()`, one call a word        | **107 ms** | 636 ms     |
| `convert_many()`, one call          | 67 ms      | **6.7 ms** |
| `convert_detailed_many()`, one call | 241 ms     | **32 ms**  |

These times were measured with Python 3.13, quickjs-ng 0.18, and
mini-racer 0.14, on one core of a cloud server (Intel Xeon), during the
development of `1.0.0`. Another machine gives other times, but the ratios
between the rows and between the engines hold better;
`python python/scripts/bench.py`, in a clone of the repository, with the
package installed, measures them on yours.

## Choosing an engine

With `pip install "greek-conversion[v8]"`, the package uses both engines,
and chooses for each conversion: the one it should take the least time in,
by its operation, its formats, and the length of its text, or of its
strings together. QuickJS converts the words and the short sentences, V8
the longer texts and the lists of strings. The two cross where a call
carries a sentence or two: from about 150 characters a call into
transliteration, 300 into Beta Code, and 50 with `convert_detailed()`,
which costs QuickJS the most for each character. Near these lengths, both
take about the same time, and a choice a little off costs little. Both give
the same results.

QuickJS starts at the first call given to it, most often the first call.
V8, which takes some 70 ms to start and 60 MB of memory, starts once the
time it would have saved on the calls given to QuickJS pays for its start:
after a few long texts, or a dozen of some thousands of characters. A
program that converts words and sentences, or one text of up to some 30,000
characters into transliteration (58,000 into Beta Code, 9,000 with
`convert_detailed()`), never starts it; one that converts a corpus starts
it early, and loses little either way.

Without the extra, QuickJS converts alone. It suits strings converted one
at a time as they come, a form, a request, a loop that cannot gather its
strings first, and where a wheel of 22 MB is unwelcome; on a long text, it
converts five to twelve times more slowly than V8.

`set_engine()`, or the environment variable `GREEK_CONVERSION_ENGINE`,
gives every call to one engine, `"quickjs"` or `"v8"`, or to both,
`"auto"`, for the whole process:

```python
from greek_conversion import engine_name, set_engine

set_engine("quickjs")
engine_name()  # → quickjs
set_engine(None)
```

To see when each engine starts, enable the `greek_conversion` logger at the
`DEBUG` level, for instance with `logging.basicConfig(level=logging.DEBUG)`.
The package logs each engine it starts, and how long it took; for V8 in the
auto mode, how much longer the calls given to QuickJS took than V8 would
have:

```text
QuickJS started in 25 ms (auto mode).
V8 started in 79 ms (auto mode), after 80 ms lost to QuickJS.
```

It also logs an engine started again after an interrupted call, V8 closed
before a fork, and the engines that `set_engine()` closes. Which engine converts
each call is neither logged nor given by the API: the choice may change
from one release to another, as the costs that decide it are measured
again.

## Many strings in one call

`convert_many()`, `reencode_many()`, and `convert_detailed_many()` convert
a list of strings in one call into the engine, and give a list of results
in its order. With V8, they convert the words of a text a hundred times
faster than one call a word; with
QuickJS, whose cost lies more in the conversion itself, about a third
faster. Each string is converted on its own, as by one call:

```python
from greek_conversion import convert_many

lines = ["ἄνδρα μοι ἔννεπε", "Μοῦσα πολύτροπον"]
convert_many(lines, "greek", "beta-code")
# → ['a)/ndra moi e)/nnepe', '*mou=sa polu/tropon']
```

The list and its results are held whole, in Python and in the engine: give
a corpus of millions of words in batches of some thousands of strings.

## What costs what

- **The call.** Each call waits for V8: some 0.1 to 0.5 ms, whatever it
  converts, an empty string included.
  QuickJS runs a short call in the calling thread: an empty string costs
  it about 20 µs, and the rest of a call is the conversion itself. A call
  of some hundreds of characters or more runs in a thread of the engine's
  own, so that it can be [interrupted](#interrupting-a-conversion): from
  some 10 µs to 200 µs more, by the machine and its load, and more beside
  a Python thread that computes, which the two then take turns with.
- **The text and the result.** They cross as JSON, each way: a cost that
  grows with their length, and that `convert_detailed()` pays the most,
  with a span for every token and its losses. On a text, it costs 4 to 5
  times what `convert()` does on either engine: call it where the losses
  or the positions are wanted.
- **Options.** As in the library, the defaults and the presets are
  resolved once, and options of any other form at each call. With QuickJS,
  a word takes half again as long under such options; prepare them once
  with `prepare_options()`, and give the prepared options in their place:

  ```python
  from greek_conversion import convert, prepare_options

  scheme = prepare_options(transliteration={"chi": "kh", "upsilon": "u"})
  convert("ψυχή", "greek", "transliteration", scheme)  # → psukhḗ
  ```

- **Character options.** A call with character options (`characters`)
  first makes what they look for in the text, which costs a word some 60 µs
  with QuickJS: prepare them once with `prepare_options()`. In a preset's
  scope, each letter is checked against its repertoire, as in the library.
  Give them to check or extend a repertoire, and not for a preset's style
  alone: `convert()` given the preset's name costs less.
- **The first call.** Each process loads the package and starts its engine
  at its first call: some 70 ms with QuickJS, 130 ms with V8. With both,
  each starts at the first call given to it: QuickJS most often at the
  first call, and V8 once it pays for itself, in some 70 ms more. A child
  process created by `fork` starts engines of its own at its first calls.
  When `mini-racer` was loaded outside the main thread, or by other code,
  V8 is closed before a fork, where the child would crash, and the parent
  starts it again at its next long conversion, in some 20 ms. A fork,
  `subprocess` with `preexec_fn` included, waits then for the call of
  another thread, up to a second, after which the child converts with
  QuickJS in the auto mode, and raises a `RuntimeError` in the v8 mode.

## Processes and threads

An engine converts one call at a time: threads that convert at once wait
for one another, and gain nothing. To convert a corpus on several cores,
use processes, with `multiprocessing` or `concurrent.futures`: each has an
engine of its own, which it starts once, and converts its share in batches
with the functions that take many strings.

## Interrupting a conversion

A conversion can be interrupted, with Ctrl+C or the *Interrupt* of a
notebook: the call raises `KeyboardInterrupt` at once, and the next call
converts at once. Either engine stops converting, within a fraction of a
second, and starts again at the next call, QuickJS in some 30 ms. The
calls of other threads go on, but under Python 3.14, where an
interruption may leave a lock of `threading` itself held, after which no
thread can start. The
process does not wait for a conversion left behind to exit. A call of less
than some hundreds of characters runs in the calling thread, where it
cannot be interrupted, and takes QuickJS a fraction of a second at most.
Where the system refuses a thread (a limit on the processes or threads of
a user or a container), a long call runs in the calling thread too, and
cannot be interrupted either, and so does every long call where gevent or
eventlet has patched `threading`, whose threads are then greenlets of one
thread. In a process forked
from a thread that is not the main one, every call of QuickJS runs in the
calling thread. With the `fork` start method, such
are the workers that a `multiprocessing.Pool` replaces, those of a
`multiprocessing.Pool` made outside the main thread, and those of a
`ProcessPoolExecutor` first used outside it. One case escapes: a process
forked from a thread that `threading` did not start (a thread of C code,
or of `_thread.start_new_thread()`) before the package is imported runs
its long calls in the engine's thread, and then ends by `os._exit()`
alone, not by the end of its thread.

A finalizer (`__del__`) that converts, or a signal handler, may run in the
middle of another conversion: the garbage collector runs finalizers in any
thread, the engine's included. Such a call does not wait for the one under
way: it runs at once, where it is made, in a QuickJS of its own, which is
started at the first one, in some 30 ms, and kept. It cannot be interrupted.
So does, under Python 3.11 and once V8 has started, every call from a
thread that `threading` did not start (by C code, or by `_thread`), which
nothing tells from V8's own there. While the interpreter ends, a finalizer that converts may raise an
error, where no engine can start any more.

## Long texts and memory

The time of a conversion grows with the length of its text, and no faster,
on either engine. While it converts, the library holds about 100 bytes for
each character of the text in the engine, and `convert_detailed()` two to
three times as much, besides the text and its result in Python: convert a
corpus by paragraphs or in batches, a call costing little.

One input is slow, as in the library: thousands of combining marks on one
letter, which no text has. Limit the length of untrusted input accordingly,
as [Guarantees and limits](/python/reference/guarantees/) says.
