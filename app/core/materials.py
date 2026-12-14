"""Native text extraction and same-version editable export."""

import io
import re
import unicodedata
from zipfile import BadZipFile, ZipFile

from docx import Document
from docx.oxml.ns import qn
from lxml import etree

MAX_UPLOAD = 50_000_000
W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
NS = {"w": W}


# Background and style samples may inform the draft without attesting the event.
EVENT_PURPOSES = {"agenda", "record", "speech", "correction", "other"}
def event_source(row):
    return row["kind"] in {"form", "answer"} or (
        row["kind"] == "upload" and row["purpose"] in EVENT_PURPOSES
    )


def parse_material(filename: str, body: bytes) -> list[dict]:
    if not body or len(body) > MAX_UPLOAD:
        raise ValueError("Upload is empty or exceeds the 50 MB limit.")
    extension = filename.lower().rsplit(".", 1)[-1]
    if extension in {"txt", "md"}:
        text = body.decode("utf-8-sig")
        if any(unicodedata.category(c) == "Cc" and c not in "\r\n\t" for c in text):
            raise ValueError("This file contains binary control characters.")
        return [
            {"anchor": f"line:{number}", "text": line, **(
                {"format": "title"} if extension == "md" and re.match(r"^#\s+\S", line) else {}
            )}
            for number, line in enumerate(text.splitlines(), 1) if line.strip()
        ]
    if extension != "docx":
        raise ValueError("Use TXT, Markdown, or native DOCX.")
    try:
        with ZipFile(io.BytesIO(body)) as archive:
            entries = archive.infolist()
            names = [e.filename for e in entries]
            if len(entries) > 5000 or sum(e.file_size for e in entries) > 150_000_000:
                raise ValueError("DOCX expanded size exceeds the parser limit.")
            if len(set(names)) != len(names) or "word/vbaProject.bin" in names:
                raise ValueError("Invalid native DOCX package.")
            parts = ["word/document.xml", *sorted(
                n for n in names if re.fullmatch(r"word/(header|footer)\d+\.xml", n)
            )]
            return [
                span for part in parts
                for span in _parse_word_xml(part, archive.read(part))
            ]
    except (BadZipFile, OSError, KeyError, etree.XMLSyntaxError, ValueError) as exc:
        raise ValueError("The native DOCX could not be read.") from exc


def _visible_children(parent):
    for node in parent:
        if node.tag in {qn("w:ins"), qn("w:moveTo")}:
            yield from _visible_children(node)
        elif node.tag not in {qn("w:del"), qn("w:moveFrom")}:
            yield node


def _paragraph_text(element):
    return "".join(
        node.text or "" if node.tag == qn("w:t") else "\t" if node.tag == qn("w:tab") else "\n"
        for node in element.xpath(".//w:t|.//w:tab|.//w:br", namespaces=NS)
        if not any(n.tag in {qn("w:del"), qn("w:moveFrom"), qn("w:txbxContent")} for n in node.iterancestors())
    )


def _parse_word_xml(part: str, content: bytes) -> list[dict]:
    parser = etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False)
    root = etree.fromstring(content, parser=parser)
    container = root.find("w:body", NS) if part == "word/document.xml" else root
    if container is None:
        raise ValueError("DOCX has no body.")
    spans = []
    for position, element in enumerate(_visible_children(container), 1):
        anchor = f"{part}:{position}"
        if element.tag == qn("w:tbl"):
            spans.extend(_table_spans(element, anchor))
        elif element.tag == qn("w:p") and (text := _paragraph_text(element)).strip():
            style = element.find("w:pPr/w:pStyle", NS)
            marker = {"format": "title"} if style is not None and style.get(qn("w:val")) == "Title" else {}
            spans.append({"anchor": anchor, "text": text, **marker})
    return spans


def _table_spans(table, anchor):
    rows = [row for row in _visible_children(table) if row.tag == qn("w:tr")]
    for index, row in enumerate(rows, 1):
        row_anchor = f"{anchor}:row:{index}"
        fragments, nested = [], []
        cells = [cell for cell in _visible_children(row) if cell.tag == qn("w:tc")]
        for col, cell in enumerate(cells, 1):
            merge = cell.find("w:tcPr/w:vMerge", NS)
            if merge is not None and merge.get(qn("w:val")) != "restart":
                fragments.append("")
                continue
            paragraphs = []
            for child in _visible_children(cell):
                if child.tag == qn("w:p"):
                    paragraphs.append(_paragraph_text(child))
                if child.tag == qn("w:tbl"):
                    nested.extend(_table_spans(child, f"{row_anchor}:col:{col}:table"))
            fragments.append("\n".join(paragraphs))
        text = "\t".join(fragments)
        if text.strip():
            yield {"anchor": row_anchor, "text": text}
        yield from nested


def exemplar_body(spans):
    content = [r for r in spans if not r["anchor"].startswith(("word/header", "word/footer"))]
    if content and content[0].get("format") == "title":
        content = content[1:]
    return sum(not char.isspace() for row in content for char in row["text"])


def clean_text(article: dict) -> str:
    return "\n\n".join([article["title"], *article["paragraphs"]])


def body_chars(article: dict) -> int:
    return sum(not c.isspace() for p in article["paragraphs"] for c in p)


def render_docx(article: dict) -> bytes:
    document = Document()
    title = document.add_paragraph(article["title"], style="Title")
    title.alignment = 1
    for paragraph in article["paragraphs"]:
        document.add_paragraph(paragraph)
    output = io.BytesIO()
    document.save(output)
    return output.getvalue()
