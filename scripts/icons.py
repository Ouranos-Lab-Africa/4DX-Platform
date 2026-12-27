"""Makes the small icon font from the full one, with only the icons the app uses.
It goes inside the stylesheet, so the icons are there as soon as the page is.
Run after using a new icon:  pip install fonttools brotli && python3 scripts/icons.py"""
import base64, io, pathlib, re
from fontTools import subset
from fontTools.ttLib import TTFont

root = pathlib.Path(__file__).resolve().parent.parent
full = root / "4dx-frontend/assets/material-symbols-full.woff2"
fonts = root / "4dx-frontend/app/fonts"

font = TTFont(full)
letters = {g: chr(c) for c, g in font.getBestCmap().items()}
known = {}
for lookup in font["GSUB"].table.LookupList.Lookup:
    for st in lookup.SubTable:
        st = getattr(st, "ExtSubTable", st)
        for first, ligs in getattr(st, "ligatures", {}).items():
            for l in ligs:
                known["".join(letters.get(g, "?") for g in [first, *l.Component])] = l.LigGlyph

# Any quoted word that is also an icon's name is kept, so none can be missed.
words = set()
for d in ("4dx-frontend/app", "4dx-frontend/lib", "server"):
    for f in (root / d).rglob("*.ts*"):
        words |= set(re.findall(r"[\"'`>]([a-z0-9_]+)[\"'`<]", f.read_text()))
used = sorted(words & known.keys())

o = subset.Options(flavor="woff2", layout_features=["*"], layout_closure=False)
s = subset.Subsetter(o)
s.populate(glyphs=[known[n] for n in used], text="abcdefghijklmnopqrstuvwxyz0123456789_")
s.subset(font)
out = io.BytesIO()
subset.save_font(font, out, o)
data = out.getvalue()
(fonts / "icons.css").write_text(f"""/* Made by scripts/icons.py. Don't edit by hand. Icons inside: {", ".join(used)} */
@font-face {{
  font-family: 'Material Symbols Outlined';
  font-style: normal;
  font-weight: 400;
  font-display: block;
  src: url('data:font/woff2;base64,{base64.b64encode(data).decode()}') format('woff2');
}}
""")
print(len(used), "icons,", len(data), "bytes")
