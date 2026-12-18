# Turns the logo words into SVG paths (no font needed at runtime). Output: JSON for scripts/logo.mjs.
#   pip install fonttools && python3 scripts/logo/text-paths.py > scripts/logo/text-paths.json
# Fonts (SIL Open Font License, see OFL-*.txt), subset to the logo letters:
#   Russo One (title), Kaushan Script (tagline).
import json, os
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
HERE = os.path.dirname(__file__)

def text_path(font, text, size, spacing=0):
    f = TTFont(os.path.join(HERE, font)); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm
    s = size / upm; x = 0; d = []
    bp = BoundsPen(gs)
    for ch in text:
        g = cmap.get(ord(ch))
        if g is None: continue
        pen = SVGPathPen(gs); tp = TransformPen(pen, (s, 0, 0, -s, x, 0)); gs[g].draw(tp)
        gs[g].draw(TransformPen(bp, (s, 0, 0, -s, x, 0)))
        d.append(pen.getCommands()); x += gs[g].width * s + spacing
    return {"d": " ".join(d), "bounds": bp.bounds, "advance": x - spacing}

print(json.dumps({
    "sin": text_path("RussoOne-subset.ttf", "SIN", 132, 4),
    "amp": text_path("RussoOne-subset.ttf", "&", 96),
    "speed": text_path("RussoOne-subset.ttf", "SPEED", 132, 4),
    "brush": text_path("RussoOne-subset.ttf", "sin & speed", 130, -2),
    "tag": text_path("Kaushan-subset.ttf", "the ultimate category race", 40, 0.5),
}))
