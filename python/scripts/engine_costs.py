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
import time
from collections.abc import Callable
from pathlib import Path

import greek_conversion as gc
from greek_conversion import _engine

ROOT = Path(__file__).resolve().parents[2]
SOURCE = (ROOT / "bench" / "thucydides.ts").read_text(encoding="utf-8")
GREEK = SOURCE[SOURCE.index("`") + 1 : SOURCE.rindex("`")]
FORMATS = ("greek", "beta-code", "transliteration")
SHORT, LONG = 300, 3000


def median(run: Callable[[], object], repeat: int) -> float:
    """The median time of one call, in microseconds."""
    for _ in range(2):
        run()
    times = []
    for _ in range(repeat):
        start = time.perf_counter()
        run()
        times.append(time.perf_counter() - start)
    return statistics.median(times) * 1e6


def per_character(run: Callable[[str], object], text: str) -> float:
    """The cost of one more character, between two lengths of ``text``."""
    short, long = text[:SHORT], text[:LONG]
    return (median(lambda: run(long), 5) - median(lambda: run(short), 15)) / (
        LONG - SHORT
    )


def measure(engine: str, texts: dict[str, str]) -> None:
    gc.set_engine(engine)
    words = GREEK.split()[:300]
    print(engine)
    call = median(lambda: gc.convert("", "greek", "greek"), 200)
    many = median(lambda: gc.convert_many(words, "greek", "greek"), 7)
    single = median(lambda: gc.convert(" ".join(words), "greek", "greek"), 7)
    print(
        f"  call {call:.0f} µs (module: {_engine._CALL[engine]:.0f}),"
        f" string {(many - single) / len(words):.1f} µs"
        f" (module: {_engine._STRING[engine]:.1f})"
    )
    for source in FORMATS:
        row = []
        for target in FORMATS:
            cost = per_character(
                lambda t, s=source, d=target: gc.convert(t, s, d), texts[source]
            )
            row.append(f"{target} {cost:.2f}")
        print(f"  {source} → " + ", ".join(row) + " µs a character")
    convert = per_character(lambda t: gc.convert(t, "greek", "transliteration"), GREEK)
    for kind, run in (
        ("detailed", lambda t: gc.convert_detailed(t, "greek", "transliteration")),
        ("passages", lambda t: gc.convert_greek_passages(t, "transliteration")),
        (
            "passages detailed",
            lambda t: gc.convert_greek_passages_detailed(t, "transliteration"),
        ),
    ):
        cost = per_character(run, GREEK)
        quickjs, v8 = _engine._KIND[kind]
        module = quickjs if engine == "quickjs" else v8
        shown = cost / convert if engine == "quickjs" else cost
        unit = "× convert()" if engine == "quickjs" else "µs a character"
        print(f"  {kind}: {shown:.2f} {unit} (module: {module})")
    if engine == "v8":
        print(
            f"  convert(): {convert:.2f} µs a character (module: {_engine._KIND['convert'][1]})"
        )


def main() -> None:
    gc.set_engine("quickjs")
    texts = {fmt: gc.convert(GREEK, "greek", fmt) for fmt in FORMATS}
    print("module, QuickJS per character:")
    for source in FORMATS:
        row = ", ".join(
            f"{target} {_engine._QUICKJS_CHARACTER[(source, target)]:.2f}"
            for target in FORMATS
        )
        print(f"  {source} → {row}")
    for engine in ("quickjs", "v8"):
        measure(engine, texts)
    gc.set_engine(None)


if __name__ == "__main__":
    main()
