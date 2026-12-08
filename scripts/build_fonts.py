#!/usr/bin/env python3
"""Builds the fonts of the playground and the documentation site (web/shared/fonts)
from the files of google/fonts.

    pip install "fonttools[woff]==4.67.0"
    python3 scripts/build_fonts.py [--sources DIR] [--output DIR]

Without --sources, the source fonts are downloaded from google/fonts.
With it, DIR holds them under the names google/fonts gives them. Either way,
each file is checked against the SHA-256 the fonts were built from, so that a
newer release is a deliberate change: pass --any-version to accept one.

The output (web/shared/fonts by default) is reproducible: each font keeps the
modification date of its source, so the same sources and the same fontTools
give the same bytes, without uharfbuzz installed (fontTools packs the layout
tables with it when it is). web/shared/fonts/README.md says what each step does and why.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import sys
import tempfile
import urllib.request
from dataclasses import dataclass
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables import otTables
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphComponent
from fontTools.varLib import instancer

GOOGLE_FONTS = "https://raw.githubusercontent.com/google/fonts/main/ofl"


@dataclass(frozen=True)
class Source:
    name: str
    folder: str
    sha256: str

    @property
    def url(self) -> str:
        quoted = (
            self.name.replace("[", "%5B").replace("]", "%5D").replace(",", "%2C")
        )
        return f"{GOOGLE_FONTS}/{self.folder}/{quoted}"


BRICOLAGE = Source(
    "BricolageGrotesque[opsz,wdth,wght].ttf",
    "bricolagegrotesque",
    "413e7357809ddd12fd80a96a8a396de0e401638d4acd3cb3e37532f0472ac682",
)
LITERATA = Source(
    "Literata[opsz,wght].ttf",
    "literata",
    "b41138c9373112f32abb589cc22e8674b06ed4048b0c513be922bdd26f274440",
)
NOTO_SERIF = Source(
    "NotoSerif[wdth,wght].ttf",
    "notoserif",
    "4d8e6761424656867019081a1a01336f3cb086982682698714054fc33f782713",
)
NOTO_SANS_MONO = Source(
    "NotoSansMono[wdth,wght].ttf",
    "notosansmono",
    "2cb2adb378a8f574213e23df697050b83c54c27df465a2015552740b2769a081",
)
FIRA_MONO = Source(
    "FiraMono-Regular.ttf",
    "firamono",
    "2e00b0cf3106a3d792f35711b7722740b76c02ee7300ea8c60f940584b7a8ac9",
)


def span(first: int, last: int) -> list[int]:
    return list(range(first, last + 1))


# Shared by the two subsets: the euro, the trade mark, the arrows the
# interface draws (← →), and the minus.
SYMBOLS = [0x20AC, 0x2122, 0x2190, 0x2192, 0x2212]

# Bricolage Grotesque: Basic Latin, Latin-1, Latin Extended-A, the acute and
# the macron, general punctuation.
BRICOLAGE_UNICODES = (
    span(0x0020, 0x007E)
    + span(0x00A0, 0x00FF)
    + span(0x0100, 0x017F)
    + [0x0301, 0x0304]
    + span(0x2000, 0x206F)
    + SYMBOLS
)

# Literata GC: Latin with Latin Extended-B and Extended Additional, spacing
# modifiers, combining diacritics, Greek and Coptic, Greek Extended, general
# punctuation.
LITERATA_UNICODES = (
    span(0x0020, 0x007E)
    + span(0x00A0, 0x024F)
    + span(0x02B0, 0x02FF)
    + span(0x0300, 0x036F)
    + span(0x0370, 0x03FF)
    + span(0x1E00, 0x1EFF)
    + span(0x1F00, 0x1FFF)
    + span(0x2000, 0x206F)
    + SYMBOLS
)

# The sixteen letters Literata lacks: the reversed and dotted lunate sigmas,
# and the symbol forms of Greek letters.
NOTO_UNICODES = (
    span(0x037B, 0x037D)
    + span(0x03D0, 0x03D6)
    + [0x03F0, 0x03F1, 0x03F5]
    + span(0x03FD, 0x03FF)
)

# The letter forms that Noto Sans Mono draws as the ordinary letters (ϐ as β,
# ϑ as θ, Ϲ as Σ...): the reversed and dotted lunate sigmas, the symbol forms,
# the lunate sigmas. Fira Mono, at the same advance, draws them apart.
MONO_SYMBOLS = (
    span(0x037B, 0x037D)
    + span(0x03D0, 0x03D6)
    + [0x03F0, 0x03F1, 0x03F2, 0x03F4, 0x03F5, 0x03F9]
    + span(0x03FD, 0x03FF)
)

# Noto Sans Mono: the code of the playground and the site, in all three
# formats, with the Latin of transliterations, every combining diacritic
# and Greek Extended, less the forms Fira Mono draws.
MONO_UNICODES = [
    codepoint
    for codepoint in (
        span(0x0020, 0x007E)
        + span(0x00A0, 0x024F)
        + span(0x02B0, 0x02FF)
        + span(0x0300, 0x036F)
        + span(0x0370, 0x03FF)
        + span(0x1E00, 0x1EFF)
        + span(0x1F00, 0x1FFF)
        + span(0x2000, 0x206F)
        + span(0x2190, 0x2199)
        + SYMBOLS
    )
    if codepoint not in MONO_SYMBOLS
]

# Modified, Literata takes another name, as a courtesy: the font declares no
# Reserved Font Name (OFL 1.1).
LITERATA_NAMES = {
    1: "Literata GC",
    2: "Regular",
    3: "3.103;TT;LiterataGC-Regular",
    4: "Literata GC Regular",
    6: "LiterataGC-Regular",
}

# The layout features the texts need: composition, local forms, marks,
# kerning and the standard ligatures. Fractions and the other numeral forms
# stay out, with the glyphs they would bring.
LAYOUT_FEATURES = ["ccmp", "locl", "mark", "mkmk", "kern", "liga"]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def fetch(source: Source, folder: Path | None, cache: Path) -> Path:
    """The source file, from `folder` or downloaded into `cache`."""
    if folder is not None:
        path = folder / source.name
        if not path.is_file():
            raise SystemExit(f"missing: {path}")
        return path
    path = cache / source.name
    print(f"downloading {source.url}")
    with urllib.request.urlopen(source.url) as response:
        path.write_bytes(response.read())
    return path


def check(source: Source, path: Path, any_version: bool) -> None:
    digest = sha256(path)
    if digest == source.sha256:
        return
    message = (
        f"{path.name}: SHA-256 {digest}, not {source.sha256}, the version "
        "the fonts were built from"
    )
    if not any_version:
        raise SystemExit(f"{message}. Pass --any-version to build anyway.")
    print(f"warning: {message}", file=sys.stderr)


def reloaded(font: TTFont) -> TTFont:
    """
    The font saved and read again: the instancer and added glyphs leave
    tables and glyph maps that the subsetter cannot read as they are.
    """
    buffer = io.BytesIO()
    font.save(buffer)
    buffer.seek(0)
    return TTFont(buffer)


def instance(path: Path, location: dict) -> tuple[TTFont, int]:
    """The font instantiated at `location`, and its source's date."""
    font = TTFont(path)
    modified = font["head"].modified
    return reloaded(instancer.instantiateVariableFont(font, location)), modified


def subset_font(
    font: TTFont,
    unicodes: list[int],
    notdef_outline: bool = True,
) -> None:
    """Keeps the code points given and the glyphs their features reach."""
    options = subset.Options()
    options.layout_features = LAYOUT_FEATURES
    # Every name, the licence and the designers' included, and the outline
    # of .notdef, which shows a missing glyph.
    options.name_IDs = ["*"]
    options.notdef_outline = notdef_outline
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)


def save_woff2(font: TTFont, path: Path, modified: int) -> None:
    """Saves the font as WOFF2, dated as its source, for the same bytes."""
    font["head"].modified = modified
    font.recalcTimestamp = False
    font.flavor = "woff2"
    font.save(path)
    print(
        f"{path}: {len(font.getBestCmap())} characters, "
        f"{path.stat().st_size} bytes"
    )


def bricolage(path: Path, output: Path) -> None:
    """Width fixed at 100, weight limited to 400–800, optical size kept."""
    font, modified = instance(path, {"wdth": 100, "wght": (400, 800)})
    subset_font(font, BRICOLAGE_UNICODES)
    save_woff2(font, output / "bricolage-grotesque.woff2", modified)


def mark_offset(font: TTFont, base: str, mark: str) -> int:
    """
    The horizontal offset that puts `mark` on `base` as the font's own
    mark-to-base attachment does: the base's anchor minus the mark's, for
    the first anchor class that both glyphs have.
    """
    for lookup in font["GPOS"].table.LookupList.Lookup:
        for table in lookup.SubTable:
            if lookup.LookupType == 9:  # extension
                table = table.ExtSubTable
            if getattr(table, "LookupType", lookup.LookupType) != 4:
                continue
            marks = table.MarkCoverage.glyphs
            bases = table.BaseCoverage.glyphs
            if mark not in marks or base not in bases:
                continue
            record = table.MarkArray.MarkRecord[marks.index(mark)]
            anchors = table.BaseArray.BaseRecord[bases.index(base)].BaseAnchor
            anchor = anchors[record.Class]
            if anchor is not None:
                return anchor.XCoordinate - record.MarkAnchor.XCoordinate
    raise LookupError(f"no anchor puts {mark} on {base}")


def add_composite(
    font: TTFont,
    codepoint: int,
    parts: list[tuple[str, int]],
) -> None:
    """Adds a glyph made of others, as wide as the first, for `codepoint`."""
    name = f"uni{codepoint:04X}"
    glyph = Glyph()
    glyph.numberOfContours = -1
    glyph.components = []
    for part, x in parts:
        component = GlyphComponent()
        component.glyphName = part
        component.x, component.y = x, 0
        component.flags = 0x4  # ROUND_XY_TO_GRID, as font compilers set it
        glyph.components.append(component)
    font["glyf"][name] = glyph
    font["hmtx"][name] = font["hmtx"][parts[0][0]]
    if "vmtx" in font:
        font["vmtx"][name] = font["vmtx"][parts[0][0]]
    glyph.recalcBounds(font["glyf"])
    order = font.getGlyphOrder()
    if name not in order:
        font.setGlyphOrder(order + [name])
    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap[codepoint] = name


def mark_records(font: TTFont, mark: str) -> list[tuple[object, object]]:
    """
    The mark-to-base subtables that attach `mark`, each with its record (the
    mark's class and anchor).
    """
    found = []
    for lookup in font["GPOS"].table.LookupList.Lookup:
        for table in lookup.SubTable:
            if lookup.LookupType == 9:  # extension
                table = table.ExtSubTable
            if getattr(table, "LookupType", lookup.LookupType) != 4:
                continue
            marks = table.MarkCoverage.glyphs
            if mark in marks:
                found.append((table, table.MarkArray.MarkRecord[marks.index(mark)]))
    return found


def add_mark(font: TTFont, codepoint: int, part: str, like: str) -> None:
    """
    Adds a combining mark for `codepoint`, of no width, drawn as the glyph
    `part` and attached to the bases as the mark `like`: centred on its
    anchor and resting as high above it, or hanging as low under it for a
    mark below, with its class and anchor in each of its mark-to-base
    subtables.
    """
    glyphs = font["glyf"]
    records = mark_records(font, like)
    if not records:
        raise LookupError(f"no mark-to-base attachment for {like}")
    anchor = records[0][1].MarkAnchor
    shape, model = glyphs[part], glyphs[like]
    x = round(anchor.XCoordinate - (shape.xMin + shape.xMax) / 2)
    if model.yMax <= anchor.YCoordinate:  # a mark below
        y = model.yMax - shape.yMax
    else:
        y = model.yMin - shape.yMin
    name = f"uni{codepoint:04X}"
    glyph = Glyph()
    glyph.numberOfContours = -1
    component = GlyphComponent()
    component.glyphName = part
    component.x, component.y = x, y
    component.flags = 0x4  # ROUND_XY_TO_GRID, as font compilers set it
    glyph.components = [component]
    glyphs[name] = glyph
    glyph.recalcBounds(glyphs)
    font["hmtx"][name] = (0, glyph.xMin)
    if "vmtx" in font:
        font["vmtx"][name] = font["vmtx"][like]
    # Last in the glyph order, so last in each coverage, which stays sorted.
    order = font.getGlyphOrder()
    if name not in order:
        font.setGlyphOrder(order + [name])
    assert font.getGlyphOrder()[-1] == name
    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap[codepoint] = name
    for table, record in records:
        table.MarkCoverage.glyphs.append(name)
        table.MarkArray.MarkRecord.append(record)
        table.MarkArray.MarkCount = len(table.MarkArray.MarkRecord)
    if "GDEF" in font and font["GDEF"].table.GlyphClassDef is not None:
        font["GDEF"].table.GlyphClassDef.classDefs[name] = 3  # mark


# Between two marks stacked one above the other (ē̓, a̓̂), and between the comma
# above and the acute or grave set beside it (a̓́), as in Literata's ἄ.
STACK_GAP = 40
SIDE_GAP = 13


def bounds(font: TTFont, name: str) -> tuple[int, int, int, int]:
    glyph = font["glyf"][name]
    glyph.recalcBounds(font["glyf"])
    return glyph.xMin, glyph.yMin, glyph.xMax, glyph.yMax


def anchor(x: float, y: float) -> otTables.Anchor:
    point = otTables.Anchor()
    point.Format = 1
    point.XCoordinate, point.YCoordinate = round(x), round(y)
    return point


def raise_over_macrons(font: TTFont, like: str) -> None:
    """
    Raises the top anchor of the letters drawn with a macron (ā ē ō Ē...), at
    the height of the letter's own top in Literata: a mark on ē would sit on
    its macron. A mark set there, as `like` would be, rests STACK_GAP above
    the macron.
    """
    macrons = {"macron", "macron.case", "uni0304"}
    for table, record in mark_records(font, like):
        lift = bounds(font, like)[1] - record.MarkAnchor.YCoordinate
        for base, entry in zip(
            table.BaseCoverage.glyphs,
            table.BaseArray.BaseRecord,
        ):
            glyph = font["glyf"][base]
            if not glyph.isComposite() or not macrons & {
                component.glyphName for component in glyph.components
            }:
                continue
            point = entry.BaseAnchor[record.Class]
            if point is not None:
                point.YCoordinate = max(
                    point.YCoordinate,
                    bounds(font, base)[3] + STACK_GAP - lift,
                )


def add_mark_stacking(font: TTFont, acute: str) -> None:
    """
    A mark-to-mark lookup, which Literata lacks, for the stacks of the BnF's
    breathings: a mark above a combining macron (ȩ̄̓), the circumflex or
    tilde above the comma (a̓̂), the acute or grave beside it, at its right
    (a̓́), as Literata's ἄ sets them.
    """
    cmap = font.getBestCmap()
    beside = [cmap[0x0301], cmap[0x0300]]
    above = [cmap[0x0302], cmap[0x0303], cmap[0x0313], cmap[0x0314]]
    under = [cmap[0x0304], cmap[0x0313], cmap[0x0314]]
    own = {}
    for name in beside + above:
        own[name] = mark_records(font, name)[0][1].MarkAnchor
    lift = bounds(font, acute)[1] - own[acute].YCoordinate
    classes = {name: index for index, name in enumerate(beside)}
    for name in above:
        classes[name] = len(beside)

    def placed(mark2: str, mark1_class: int) -> otTables.Anchor:
        _, _, x_max, y_max = bounds(font, mark2)
        base = mark_records(font, mark2)[0][1].MarkAnchor
        # On a macron, every mark stacks above it; on the comma, the
        # circumflex and the tilde too.
        if mark1_class == len(beside) or mark2 == cmap[0x0304]:
            return anchor(base.XCoordinate, y_max + STACK_GAP - lift)
        mark1 = beside[mark1_class]
        left = bounds(font, mark1)[0] - own[mark1].XCoordinate
        return anchor(x_max + SIDE_GAP - left, base.YCoordinate)

    ids = {name: index for index, name in enumerate(font.getGlyphOrder())}
    order = ids.__getitem__
    table = otTables.MarkMarkPos()
    table.Format = 1
    table.ClassCount = len(beside) + 1
    table.Mark1Coverage = otTables.Coverage()
    table.Mark1Coverage.glyphs = sorted(classes, key=order)
    table.Mark1Array = otTables.MarkArray()
    table.Mark1Array.MarkRecord = []
    for name in table.Mark1Coverage.glyphs:
        record = otTables.MarkRecord()
        record.Class = classes[name]
        record.MarkAnchor = anchor(own[name].XCoordinate, own[name].YCoordinate)
        table.Mark1Array.MarkRecord.append(record)
    table.Mark1Array.MarkCount = len(table.Mark1Array.MarkRecord)
    table.Mark2Coverage = otTables.Coverage()
    table.Mark2Coverage.glyphs = sorted(set(under), key=order)
    table.Mark2Array = otTables.Mark2Array()
    table.Mark2Array.Mark2Record = []
    for name in table.Mark2Coverage.glyphs:
        record = otTables.Mark2Record()
        record.Mark2Anchor = [placed(name, index) for index in range(table.ClassCount)]
        table.Mark2Array.Mark2Record.append(record)
    table.Mark2Array.Mark2Count = len(table.Mark2Array.Mark2Record)
    lookup = otTables.Lookup()
    lookup.LookupType = 6
    lookup.LookupFlag = 0
    lookup.SubTable = [table]
    lookup.SubTableCount = 1
    gpos = font["GPOS"].table
    gpos.LookupList.Lookup.append(lookup)
    gpos.LookupList.LookupCount = len(gpos.LookupList.Lookup)
    index = gpos.LookupList.LookupCount - 1
    # In the mark feature, after its mark-to-base lookups, which every
    # script and language of the font already lists.
    for record in gpos.FeatureList.FeatureRecord:
        if record.FeatureTag == "mark":
            record.Feature.LookupListIndex.append(index)
            record.Feature.LookupCount = len(record.Feature.LookupListIndex)


def literata(path: Path, output: Path) -> None:
    """
    A static Regular at optical size 24, with the four letters, the two
    combining breathings, and the combining low line it lacks made of its
    own glyphs, renamed Literata GC because it is modified.
    """
    font, modified = instance(path, {"opsz": 24, "wght": 400})
    cmap = font.getBestCmap()
    k, capital_k, dot = cmap[ord("k")], cmap[ord("K")], cmap[0x0323]
    # The lunate sigma: the Latin c and C.
    add_composite(font, 0x03F2, [(cmap[ord("c")], 0)])
    add_composite(font, 0x03F9, [(cmap[ord("C")], 0)])
    # The archaic koppa of ALA-LC: k and K with the dot below, where the
    # font's anchors put it.
    add_composite(font, 0x1E33, [(k, 0), (dot, mark_offset(font, k, dot))])
    add_composite(
        font,
        0x1E32,
        [(capital_k, 0), (dot, mark_offset(font, capital_k, dot))],
    )
    # The combining comma above and reversed comma above, which the BnF's
    # transliteration puts on Latin letters (a̓, ē̓): the Greek psili and
    # dasia, placed on the letters as the acute is.
    add_mark(font, 0x0313, cmap[0x1FBF], cmap[0x0301])
    add_mark(font, 0x0314, cmap[0x1FFE], cmap[0x0301])
    # The combining low line, which ALA-LC puts under the d of initial ντ
    # (d̲): the low line, hung under the letters as the macron below is.
    add_mark(font, 0x0332, cmap[ord("_")], cmap[0x0331])
    raise_over_macrons(font, cmap[0x0301])
    add_mark_stacking(font, cmap[0x0301])
    font = reloaded(font)
    subset_font(font, LITERATA_UNICODES)
    names = font["name"]
    for record in list(names.names):
        if record.nameID in LITERATA_NAMES:
            names.setName(
                LITERATA_NAMES[record.nameID],
                record.nameID,
                record.platformID,
                record.platEncID,
                record.langID,
            )
    save_woff2(font, output / "literata-gc.woff2", modified)


def noto(path: Path, output: Path) -> None:
    """The sixteen letters, from a static Regular at width 100."""
    font, modified = instance(path, {"wght": 400, "wdth": 100})
    # Literata's .notdef shows a missing glyph: the fallback needs none.
    subset_font(font, NOTO_UNICODES, notdef_outline=False)
    save_woff2(font, output / "noto-serif-greek-symbols.woff2", modified)


def noto_sans_mono(path: Path, output: Path) -> None:
    """Width fixed at 100, weight limited to 400–700 for bold code."""
    font, modified = instance(path, {"wdth": 100, "wght": (400, 700)})
    subset_font(font, MONO_UNICODES)
    save_woff2(font, output / "noto-sans-mono.woff2", modified)


def fira_mono(path: Path, output: Path) -> None:
    """The letter forms Noto Sans Mono does not tell apart."""
    font = TTFont(path)
    modified = font["head"].modified
    # Noto Sans Mono's .notdef shows a missing glyph: the fallback needs none.
    subset_font(font, MONO_SYMBOLS, notdef_outline=False)
    save_woff2(font, output / "fira-mono-greek-symbols.woff2", modified)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Builds the shared fonts from google/fonts.",
    )
    parser.add_argument(
        "--sources",
        type=Path,
        help="folder holding the variable fonts (default: download them)",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "web" / "shared" / "fonts",
        help="folder to write the fonts to (default: web/shared/fonts)",
    )
    parser.add_argument(
        "--any-version",
        action="store_true",
        help="build from sources whose SHA-256 differs from the pinned one",
    )
    arguments = parser.parse_args()
    arguments.output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as cache:
        paths = {}
        for source in (BRICOLAGE, LITERATA, NOTO_SERIF, NOTO_SANS_MONO, FIRA_MONO):
            path = fetch(source, arguments.sources, Path(cache))
            check(source, path, arguments.any_version)
            paths[source.name] = path
        bricolage(paths[BRICOLAGE.name], arguments.output)
        literata(paths[LITERATA.name], arguments.output)
        noto(paths[NOTO_SERIF.name], arguments.output)
        noto_sans_mono(paths[NOTO_SANS_MONO.name], arguments.output)
        fira_mono(paths[FIRA_MONO.name], arguments.output)


if __name__ == "__main__":
    main()
