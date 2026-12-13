"""Ensaio local da 5.1. Não recebe manuscritos. Consulte docs/DECISIONS.md."""

import re
import resource
import subprocess
import sys
import tempfile
import time
import unicodedata
from pathlib import Path


def sample(length):
    paragraphs = ["O sino da ilha"]
    for index in range(1, length + 1):
        paragraphs.append(
            f"Trecho {index}. — Amanhã, quando o sol nascer, será possível enxergar "
            "a embarcação? Às três da manhã, Aurora observou a superfície do oceano. "
            "“Não sei”, disse João. A tripulação já conhecia a história, mas ninguém "
            "conseguia explicar o silêncio do relógio na estação."
        )
    return paragraphs + ["Fim da travessia."]


def generate(engine, length, target):
    blocks = sample(length)
    start = time.perf_counter()
    if engine == "typst":
        import typst

        document = (
            '#set page(paper: "a5", margin: 18mm)\n'
            '#set text(font: "Liberation Serif", size: 11pt, lang: "pt", region: "BR")\n'
            '#set par(justify: true, leading: 0.65em)\n'
            + "\n\n".join(blocks)
        )
        typst.compile(document.encode(), output=str(target), root=str(target.parent))
    else:
        from weasyprint import HTML

        body = subprocess.check_output(
            ["pandoc", "-f", "markdown-smart", "-t", "html5"],
            input="\n\n".join(blocks).encode(),
        ).decode()
        style = """
          @page { size: A5; margin: 18mm; }
          body { margin: 0; font: 11pt/1.35 "Liberation Serif"; }
          p { text-align: justify; hyphens: auto; widows: 2; orphans: 2; }
        """
        HTML(string=f'<html lang="pt-BR"><style>{style}</style>{body}</html>').write_pdf(target)
    elapsed = time.perf_counter() - start
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
    child = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / 1024
    print(f"{engine} {length} parágrafos | {elapsed:.2f}s | RSS {rss:.1f} MiB | filho {child:.1f} MiB")


def inspect(target, length):
    def read(*args):
        output = ["-"] if args[0] == "pdftotext" else []
        return subprocess.check_output([*args, str(target), *output], text=True)

    pages = re.search(r"Pages:\s+(\d+)", read("pdfinfo")).group(1)
    fonts = read("pdffonts").splitlines()[2:]
    assert fonts and all(re.search(r"\byes\s+(?:yes|no)\s+(?:yes|no)\s+\d+\s+\d+\s*$", f) for f in fonts)
    raw = read("pdftotext", "-nopgbrk", "-enc", "UTF-8")
    # A amostra não contém palavras compostas. Retirar só hífens de fim de linha.
    text, hyphens = re.subn(r"(?<=\w)[-\u00ad\u2010]\s*\n\s*(?=\w)", "", raw)
    assert unicodedata.normalize("NFKC", text).split() == " ".join(sample(length)).split()
    # Cada parágrafo numerado ocupa várias linhas, começa por Trecho e acaba
    # em estação. O título e o fecho de uma linha são exceções deliberadas.
    paged = read("pdftotext", "-layout", "-enc", "UTF-8").split("\f")
    lone = 0
    for page in paged:
        lines = [line.strip() for line in page.splitlines() if line.strip()]
        if lines:
            lone += int(lines[-1].startswith("Trecho "))
            lone += int(lines[0].endswith("estação."))
    print(f"{pages} pág. | {target.stat().st_size} bytes | {len(fonts)} fonte(s) incorporada(s)"
          f" | {hyphens} hífens extraídos | {lone} linhas isoladas", flush=True)


if __name__ == "__main__":
    if len(sys.argv) == 4:
        generate(sys.argv[1], int(sys.argv[2]), Path(sys.argv[3]))
    else:
        with tempfile.TemporaryDirectory() as tmp:
            for size in (3, 1200):
                for name in ("typst", "pandoc"):
                    path = Path(tmp) / f"{name}-{size}.pdf"
                    subprocess.run([sys.executable, __file__, name, str(size), str(path)], check=True)
                    inspect(path, size)
