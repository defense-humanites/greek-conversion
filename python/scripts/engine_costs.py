"""Measures what a call costs each engine, as the auto mode estimates it.

The auto mode (``greek_conversion._engine``) gives each conversion to the
engine it should take the least time in, from a fixed cost per call, a cost
per string, and a cost per character, by the formats read and written and by
the kind of operation. This script measures them on Thucydides 1.1-10, the
input of the library's benchmark, and prints them beside the constants of
the module, to check them on another machine or after a change of the
library:

    python python/scripts/engine_costs.py

The ratios between the engines matter, more than the times: where the two
engines cross, a choice a little off costs little.
"""

from __future__ import annotations

import statistics
import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path

import greek_conversion as gc
from greek_conversion import _engine
from greek_conversion._engine import ENGINES

ROOT = Path(__file__).resolve().parents[2]
SOURCE = (ROOT / "bench" / "thucydides.ts").read_text(encoding="utf-8")
GREEK = SOURCE[SOURCE.index("`") + 1 : SOURCE.rindex("`")]
FORMATS = ("greek", "beta-code", "transliteration")
KINDS = {
    "detailed": lambda t: gc.convert_detailed(t, "greek", "transliteration"),
    "passages": lambda t: gc.convert_greek_passages(t, "transliteration"),
    "passages detailed": lambda t: gc.convert_greek_passages_detailed(
        t, "transliteration"
    ),
}


def median(run: Callable[[], object], repeat: int) -> float:
    """The median time of one call, in microseconds."""
    for _ in range(3):
        run()
    times = []
    for _ in range(repeat):
        start = time.perf_counter()
        run()
        times.append(time.perf_counter() - start)
    return statistics.median(times) * 1e6


def per_character(run: Callable[[str], object], text: str) -> float:
    """The cost of one more character, between two lengths of ``text``: long
    enough that V8's own noise, its collections, weighs little."""
    short, long = text[:1000], text[:10000]
    return (median(lambda: run(long), 9) - median(lambda: run(short), 15)) / 9000


def measure(engine: str, texts: dict[str, str]) -> None:
    gc.set_engine(engine)
    words = GREEK.split()[:300]
    call = median(lambda: gc.convert("", "greek", "greek"), 200)
    many = median(lambda: gc.convert_many(words, "greek", "greek"), 9)
    single = median(lambda: gc.convert(" ".join(words), "greek", "greek"), 9)
    print(f"{engine} (measured, and in the module)")
    print(
        f"  a call {call:.0f} µs ({_engine._CALL[engine]:.0f}),"
        f" a string {(many - single) / len(words):.1f} µs"
        f" ({_engine._STRING[engine]:.1f})"
    )
    print("  a character, by the formats read and written:")
    for source in FORMATS:
        row = []
        for target in FORMATS:
            cost = per_character(
                lambda t, s=source, d=target: gc.convert(t, s, d), texts[source]
            )
            module = _engine._CHARACTER[engine][(source, target)]
            row.append(f"{target} {cost:.2f} ({module:.2f})")
        print(f"    {source} → " + ", ".join(row))
    convert = per_character(lambda t: gc.convert(t, "greek", "transliteration"), GREEK)
    print("  each kind, as a multiple of a conversion greek → transliteration:")
    for kind, run in KINDS.items():
        ratio = per_character(run, GREEK) / convert
        print(f"    {kind} × {ratio:.2f} ({_engine._KIND[kind][engine]})")
    gc.set_engine(None)
    if engine == "v8":
        start = statistics.median(started(engine) for _ in range(5))
        print(f"  start {start:.0f} µs ({_engine._V8_START:.0f})")


def started(engine: str) -> float:
    """The time to start ``engine`` in a new process, where it loads its
    library too, and convert nothing, in microseconds."""
    code = (
        "import time, greek_conversion as g;"
        f"g.set_engine({engine!r});"
        "t = time.perf_counter(); g.convert('', 'greek', 'greek');"
        "print((time.perf_counter() - t) * 1e6)"
    )
    output = subprocess.run(
        [sys.executable, "-c", code], check=True, capture_output=True, text=True
    ).stdout
    return float(output)


def main() -> None:
    gc.set_engine("quickjs")
    texts = {fmt: gc.convert(GREEK, "greek", fmt) for fmt in FORMATS}
    for engine in ENGINES:
        measure(engine, texts)


if __name__ == "__main__":
    main()
