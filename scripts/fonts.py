"""Makes the small fonts in assets/fonts from the full ones in assets/fonts/source.

    pip install fonttools brotli uharfbuzz
    python3 scripts/fonts.py

Only needed when the characters below change or a typeface is updated. The PDF writer (src/45-write-pdf.js) embeds the
.ttf files, so each is a plain TrueType font with one weight, the characters most documents need, and its kerning in an
old-style "kern" table, which is simple to read. The page itself is set in figtree.woff2.

The licence of some of these typefaces reserves their name for the original files, so the changed ones carry another.
"""

import pathlib
import tempfile

import uharfbuzz as hb
from fontTools import subset
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables._k_e_r_n import KernTable_format_0
from fontTools.varLib import instancer

FONTS = pathlib.Path(__file__).resolve().parent.parent / "assets/fonts"
SOURCE = FONTS / "source"


def characters(*parts):
    """Code points from single ones and from (first, last) pairs."""
    out = []
    for part in parts:
        out += range(part[0], part[1] + 1) if isinstance(part, tuple) else [part]
    return out


# Latin with all its accents, Greek, Cyrillic, punctuation, currency signs, arrows and the usual mathematical signs
TEXT = characters(
    (0x20, 0x7E), (0xA0, 0x17F), 0x192, 0x1A0, 0x1A1, 0x1AF, 0x1B0, (0x1CD, 0x1DC), (0x1E6, 0x1E9), (0x1F8, 0x1FF), (0x218, 0x21B),
    0x237, 0x250, 0x251, 0x254, 0x259, 0x25B, 0x26A, 0x283, 0x28A, 0x28C, 0x292, 0x294, (0x2B0, 0x2B8), (0x2BB, 0x2BD), (0x2C6, 0x2CC),
    (0x2D8, 0x2DD), (0x300, 0x30C), 0x323, 0x326, 0x327, 0x328, (0x370, 0x3FF), (0x400, 0x45F), (0x490, 0x4BB), (0x4D8, 0x4F9),
    (0x1E00, 0x1EFF), (0x2000, 0x205E), (0x2070, 0x209C), (0x20A0, 0x20C0), (0x2100, 0x214F), (0x2150, 0x215F), (0x2190, 0x2199),
    0x2202, 0x2205, 0x2206, 0x220F, 0x2211, 0x2212, 0x2215, 0x221A, 0x221E, 0x222B, 0x2248, 0x2260, 0x2264, 0x2265, 0x25CA, 0x25CF,
    0x25CB, 0x25A0, 0x25A1, 0x2713, 0x2717, 0xFB01, 0xFB02, 0xFFFD,
)  # fmt: skip
# drawing characters, which only make sense where every character is equally wide
MONO = TEXT + characters((0x2500, 0x25FF))
# everything else that turns up in documents: more arrows and signs, circled numbers, boxes, ticks, stars
SYMBOLS = characters(
    (0x2190, 0x21FF), (0x2200, 0x22FF), 0x2300, 0x2302, 0x2308, 0x2309, 0x230A, 0x230B, 0x2318, 0x231A, 0x231B, 0x2320, 0x2321,
    0x2325, 0x2326, 0x232B, 0x23CE, 0x23E9, 0x23EA, 0x23F0, 0x23F3, (0x2460, 0x2473), (0x2500, 0x257F), (0x2580, 0x259F),
    (0x25A0, 0x25FF), (0x2600, 0x266F), (0x2690, 0x269C), 0x26A0, 0x26A1, (0x2701, 0x27BF), (0x27E6, 0x27EB), (0x27F5, 0x27FF),
    (0x2A00, 0x2A06), 0x2A7D, 0x2A7E, (0x1D62, 0x1D6A), (0x2070, 0x209C), (0x2100, 0x214F), (0x2150, 0x218B), 0x2B05, 0x2B06, 0x2B07,
    0x2B1B, 0x2B1C, 0x2B50,
)  # fmt: skip
# the texts of the page itself
INTERFACE = characters(
    (0x20, 0x7E), (0xA0, 0xFF), 0x131, 0x152, 0x153, 0x160, 0x161, 0x178, 0x17D, 0x17E, (0x2010, 0x2026), 0x2030, 0x2039, 0x203A,
    0x20AC, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x2713,
)  # fmt: skip
KERNED = [chr(c) for c in characters((0x21, 0x7E))] + list("ÀÁÂÄÅÇÈÉÓÖÜàáâäåçèéêíñóôöúü–—‘’“”…")
MOST_PAIRS = 2600  # the "kern" table counts its pairs in 16 bits, and the smallest corrections cannot be seen
DROPPED = [
    "GSUB", "GPOS", "GDEF", "DSIG", "STAT", "meta", "gasp", "fpgm", "prep", "cvt ", "kern",
    "MATH", "BASE", "JSTF", "VDMX", "hdmx", "LTSH", "PCLT", "FFTM",
]  # fmt: skip


def kerning(path, glyphs):
    """How far each pair of characters moves together, measured by setting it with HarfBuzz."""
    font = hb.Font(hb.Face(hb.Blob.from_file_path(str(path))))

    def width(text):
        buffer = hb.Buffer()
        buffer.add_str(text)
        buffer.guess_segment_properties()
        hb.shape(font, buffer, {"kern": True, "liga": False, "clig": False, "calt": False})
        return sum(p.x_advance for p in buffer.glyph_positions)

    alone = {c: width(c) for c in KERNED if ord(c) in glyphs}
    pairs = {}
    for a in alone:
        for b in alone:
            moved = width(a + b) - alone[a] - alone[b]
            if abs(moved) >= 8:
                pairs[glyphs[ord(a)], glyphs[ord(b)]] = moved
    return pairs


def rename(font, family, style):
    for record in list(font["name"].names):
        if record.nameID not in (0, 13, 14):  # the copyright and the licence stay
            font["name"].removeNames(record.nameID)
    full = f"{family} {style}"
    for number, text in {1: family, 2: style, 4: full, 6: full.replace(" ", "")}.items():
        font["name"].setName(text, number, 3, 1, 0x409)


def make(source, output, unicodes, family, style="Regular", kern=True, **axes):
    font = TTFont(SOURCE / source, recalcTimestamp=False)
    if axes:
        font = instancer.instantiateVariableFont(font, axes)
    with tempfile.TemporaryDirectory() as folder:
        whole = pathlib.Path(folder, "whole.ttf")
        font.save(whole)
        pairs = kerning(whole, font.getBestCmap()) if kern else {}
    options = subset.Options(
        layout_features=[], hinting=False, notdef_outline=True, glyph_names=False, legacy_kern=False, recalc_bounds=True
    )
    options.name_IDs = ["*"]
    options.drop_tables += DROPPED
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)
    if pairs:
        largest = sorted(pairs.items(), key=lambda pair: -abs(pair[1]))[:MOST_PAIRS]
        table = KernTable_format_0(apple=False)
        table.coverage, table.version, table.kernTable = 1, 0, dict(largest)
        font["kern"] = newTable("kern")
        font["kern"].version, font["kern"].kernTables = 0, [table]
    font["post"].formatType = 3.0
    rename(font, family, style)
    font.save(FONTS / f"{output}.ttf")
    print(f"{output:10} {len(font.getGlyphOrder()):5} glyphs, {min(len(pairs), MOST_PAIRS):5} pairs")
    return set(font.getBestCmap())


def main():
    known = make("SourceSans3.ttf", "sans", TEXT, "Interchange Sans", wght=400)
    make("SourceSans3.ttf", "sans-b", TEXT, "Interchange Sans", "Bold", wght=700)
    make("SourceSans3-Italic.ttf", "sans-i", TEXT, "Interchange Sans", "Italic", wght=400)
    make("SourceSans3-Italic.ttf", "sans-bi", TEXT, "Interchange Sans", "Bold Italic", wght=700)
    make("SourceSerif4.ttf", "serif", TEXT, "Interchange Serif", wght=400, opsz=12)
    make("SourceSerif4.ttf", "serif-b", TEXT, "Interchange Serif", "Bold", wght=700, opsz=12)
    make("SourceSerif4-Italic.ttf", "serif-i", TEXT, "Interchange Serif", "Italic", wght=400, opsz=12)
    make("SourceSerif4-Italic.ttf", "serif-bi", TEXT, "Interchange Serif", "Bold Italic", wght=700, opsz=12)
    make("SourceCodePro.ttf", "mono", MONO, "Interchange Mono", kern=False, wght=400)
    make("SourceCodePro.ttf", "mono-b", MONO, "Interchange Mono", "Bold", kern=False, wght=700)
    make("DejaVuSans.ttf", "symbols", [c for c in SYMBOLS if c not in known], "Interchange Symbols", kern=False)

    # the typeface of the page itself: all weights, Western European characters
    font = TTFont(SOURCE / "Figtree.ttf", recalcTimestamp=False)
    options = subset.Options(layout_features=["kern", "liga", "tnum", "lnum", "mark", "mkmk", "ccmp", "locl"], hinting=False)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=INTERFACE)
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(FONTS / "figtree.woff2")


if __name__ == "__main__":
    main()
