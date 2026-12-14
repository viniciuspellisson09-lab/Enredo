"""Reproduz as instâncias estáticas das fontes locais da interface para o PDF.
Executar na raiz após pnpm install, com fonttools[woff].
"""
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

out = Path("crates/author-print/fonts")
for package, label in (("literata", "Literata"), ("ibm-plex-sans", "IBMPlexSans")):
    root = Path("node_modules/@fontsource-variable") / package
    license_text = (root / "LICENSE").read_text(encoding="utf-8").rstrip()
    (out / f"{label}.txt").write_text(
        "\n".join(line.rstrip() for line in license_text.splitlines()) + "\n", encoding="utf-8"
    )
    for style, weight in (("Regular", 400), ("Bold", 700), ("Italic", 400), ("BoldItalic", 700)):
        variant = "italic" if "Italic" in style else "normal"
        path = root / "files" / f"{package}-latin-standard-{variant}.woff2"
        source = TTFont(path, recalcTimestamp=False)
        axes = {axis.axisTag: axis.defaultValue for axis in source["fvar"].axes}
        axes["wght"] = weight
        font = instantiateVariableFont(source, axes)
        font.flavor = None
        font.recalcTimestamp = False
        for record in font["name"].names:
            if record.nameID == 6:
                record.string = f"{label}-{style}".encode(record.getEncoding())
        font.save(out / f"{label}-{style}.ttf")
