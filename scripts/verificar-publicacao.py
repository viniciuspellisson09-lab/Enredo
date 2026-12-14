"""Confere os exemplos de O sino da ilha, sem alterar arquivos nem abrir a obra."""
import argparse
import hashlib
import re
import shutil
import subprocess
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import BadZipFile, ZipFile

SAMPLES = {
    "O-sino-da-ilha": "5701a567e66ca178ac44b7793f51a1790d7c7bcef84c953da78d4f44436acd41",
    "A-carta-do-farol": "348daf2e8f17a6b16d3fb3c9c10cc2fac391990bbd5d02ed41985615d8acedf1",
}
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def check(condition, error):
    if not condition:
        raise ValueError(error)


def normalized(lines):
    return " ".join(" ".join(lines).split())


def contents(path):
    with ZipFile(path) as archive:
        entries = archive.infolist()
        check(len(entries) <= 30 and sum(e.file_size for e in entries) < 2_000_000,
              f"{path.name} excede o tamanho esperado da demonstração")
        check(len(entries) == len(set(archive.namelist())), "Entrada duplicada")
        files = {e.filename: archive.read(e) for e in entries}
    for data in files.values():
        check(b"Registro de sa" not in data and b"SEGREDO-" not in data,
              f"Marcador privado em {path.name}")
    return files


def docx(path, full):
    files = contents(path)
    check(("word/media/cover.png" in files) == full, "Capa inesperada ou ausente no DOCX")
    xml = {name: ET.fromstring(data) for name, data in files.items()
           if name != "word/media/cover.png"}
    for name, root in xml.items():
        if name.endswith(".rels"):
            base = "word/" if name.startswith("word/") else ""
            for rel in root:
                check(rel.get("TargetMode") != "External" and base + rel.attrib["Target"] in files,
                      f"Relação externa ou inválida em {name}")
    body = xml["word/document.xml"]
    names = [x.attrib[W+"name"] for x in body.iter(W+"bookmarkStart")]
    links = [x.attrib[W+"anchor"] for x in body.iter(W+"hyperlink")]
    check(len(set(names)) == len(names) == (3 if full else 1), "Marcadores do DOCX")
    check(links == (names if full else []), "Links do sumário do DOCX")
    check(any("TOC " in (x.text or "") for x in body.iter(W+"instrText")) == full,
          "Campo de sumário do DOCX")
    if full:
        check(body.find(".//{*}docPr").attrib["descr"].strip(), "Descrição ausente")
    return normalized("".join(t.text or "" for t in p.iter(W+"t")) for p in body.iter(W+"p"))


def epub(path, full):
    files = contents(path)
    check(files["mimetype"] == b"application/epub+zip", "Tipo do EPUB")
    check(("EPUB/cover.png" in files) == full, "Capa inesperada ou ausente no EPUB")
    opf = ET.fromstring(files["EPUB/book.opf"])
    items = {e.attrib["id"]: e.attrib["href"] for e in opf.find("{*}manifest")}
    texts = []
    for ref in opf.find("{*}spine"):
        page = ET.fromstring(files["EPUB/" + items[ref.attrib["idref"]]])
        body = page.find("{*}body")
        for block in body:
            texts.append(" ".join(block.itertext()))
    return normalized(texts)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pasta", type=Path, help="Pasta com as exportações de demonstração")
    parser.add_argument("--pdf", action="store_true", help="Comparar o miolo com pdftotext")
    args = parser.parse_args()
    for name, digest in SAMPLES.items():
        base = args.pasta / name
        full = name == "O-sino-da-ilha"
        text = base.with_suffix(".txt").read_text(encoding="utf-8")
        check(hashlib.sha256(text.encode()).hexdigest() == digest, f"TXT diferente em {name}")
        expected = normalized(re.sub(r"^[123]\. ", "", line) for line in text.splitlines())
        for suffix, reader in [(".docx", docx), (".epub", epub)]:
            path = base.with_suffix(suffix)
            # O índice do EPUB inclui as duas páginas anteriores ao sumário.
            reference = expected
            if full and suffix == ".epub":
                reference = expected.replace("Sumário ", "Sumário Capa Folha de rosto ", 1)
            check(reader(path, full) == reference, f"Texto ou ordem incorreta em {path.name}")
        print(f"OK • {name} • TXT, DOCX e EPUB")
        if full and args.pdf:
            tool = shutil.which("pdftotext")
            check(tool, "Instale pdftotext (Poppler) para usar --pdf")
            result = subprocess.check_output([tool, "-enc", "UTF-8", str(base.with_suffix(".pdf").resolve()), "-"])
            pages = result.decode().split("\f")
            check(len(pages) == 8 and all(not pages[i].strip() for i in [3, 5, 7]),
                  "Paginação do miolo")
            lines = (line.strip() for page in pages for line in page.splitlines())
            plain = normalized(line for line in lines if not re.fullmatch(r"([135]|Capítulo [123])", line))
            check(plain == normalized([text]), "Texto ou ordem incorreta no miolo em PDF")
            print("OK • Miolo PDF • Texto e sete páginas")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, BadZipFile, KeyError, AttributeError, ET.ParseError,
            subprocess.CalledProcessError) as exc:
        sys.exit(f"Falha na conferência — {exc}")
