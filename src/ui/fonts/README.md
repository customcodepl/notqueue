# Fonts

`inter-latin.woff2` is Inter 4.1 (variable), self-hosted through `next/font/local` in `../font.ts` ([ADR-0025](../../../docs/adr/0025-self-hosted-fonts-and-ui-assets.md), [DESIGN.md §3.4](../../../docs/DESIGN.md#34-fonts)). Licence: SIL Open Font License 1.1, in `LICENSE-Inter.txt`.

It is a subset of `InterVariable.ttf` from the [official release](https://github.com/rsms/inter/releases/tag/v4.1) (`Inter-4.1.zip`, SHA-256 `9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e`), about 36 KB instead of 352 KB:
- characters: Basic Latin, Latin-1 Supplement and Latin Extended-A (Polish included), general punctuation, `€`, `₴`, `™`, arrows, minus and division slash;
- OpenType features: `kern`, `liga`, `calt`, `ccmp`, `locl`, `mark`, `mkmk`, `tnum` (tabular numerals), `case`;
- axes: `wght` limited to 400–800; `opsz` pinned at 14 (the text design), which saves 18 KB.

Cyrillic is added with a Cyrillic locale (F-DESIGN-SYSTEM decision 4).

To rebuild it, with `fonttools` and `brotli` installed in a Python virtual environment:

```python
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

font = TTFont("InterVariable.ttf", lazy=False)
options = subset.Options()
options.flavor = "woff2"
options.layout_features = ["kern", "liga", "calt", "ccmp", "locl", "mark", "mkmk", "tnum", "case"]
options.name_IDs = ["*"]
options.notdef_outline = True
subsetter = subset.Subsetter(options)
subsetter.populate(unicodes=subset.parse_unicodes(
    "U+0000-00FF,U+0100-017F,U+2000-206F,U+20AC,U+20B4,U+2122,U+2190-2199,U+2212,U+2215,U+FEFF,U+FFFD"
))
subsetter.subset(font)  # subset before limiting the axes
font = instancer.instantiateVariableFont(font, {"wght": (400, 800), "opsz": None})
font.flavor = "woff2"
font.save("inter-latin.woff2")
```
