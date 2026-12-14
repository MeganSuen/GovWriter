"""Pure presentation of an existing Host WorkVersion as an editable DOCX."""
from __future__ import annotations

from io import BytesIO
import re

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt


_LEVEL_1 = re.compile(r'^[一二三四五六七八九十百]+、')
_LEVEL_2 = re.compile(r'^（[一二三四五六七八九十百]+）')
_LEVEL_3 = re.compile(r'^\d+\.')
_LEVEL_4 = re.compile(r'^（\d+）')


def _font(run, east_asia: str, size: int, *, bold: bool = False) -> None:
    run.font.name = east_asia
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.italic = False
    run.font.underline = False
    run.font.color.rgb = None
    run._element.get_or_add_rPr().rFonts.set(qn('w:eastAsia'), east_asia)


def _paragraph_format(paragraph, *, center: bool = False, indent: bool = True) -> None:
    paragraph.alignment = (
        WD_ALIGN_PARAGRAPH.CENTER if center else WD_ALIGN_PARAGRAPH.JUSTIFY
    )
    fmt = paragraph.paragraph_format
    fmt.space_before = Pt(0)
    fmt.space_after = Pt(0)
    fmt.line_spacing_rule = WD_LINE_SPACING.EXACTLY
    fmt.line_spacing = Pt(28)
    fmt.first_line_indent = Pt(32) if indent else Pt(0)
    fmt.keep_with_next = False
    fmt.widow_control = True


def _body_font(line: str) -> tuple[str, bool]:
    if _LEVEL_1.match(line):
        return '黑体', False
    if _LEVEL_2.match(line):
        return '楷体', False
    if _LEVEL_3.match(line) or _LEVEL_4.match(line):
        return '仿宋', False
    return '仿宋', False


def _page_number(section) -> None:
    footer = section.footer
    paragraph = footer.paragraphs[0]
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fmt = paragraph.paragraph_format
    fmt.space_before = Pt(0)
    fmt.space_after = Pt(0)
    run = paragraph.add_run('－')
    _font(run, '宋体', 14)
    field_run = paragraph.add_run()
    _font(field_run, '宋体', 14)
    begin = OxmlElement('w:fldChar')
    begin.set(qn('w:fldCharType'), 'begin')
    instruction = OxmlElement('w:instrText')
    instruction.set(qn('xml:space'), 'preserve')
    instruction.text = ' PAGE '
    separate = OxmlElement('w:fldChar')
    separate.set(qn('w:fldCharType'), 'separate')
    value = OxmlElement('w:t')
    value.text = '1'
    end = OxmlElement('w:fldChar')
    end.set(qn('w:fldCharType'), 'end')
    field_run._r.extend((begin, instruction, separate, value, end))
    run = paragraph.add_run('－')
    _font(run, '宋体', 14)


def render_host_docx(text: str) -> bytes:
    """Format exact WorkVersion text; never edit, add or reorder its content."""
    if not isinstance(text, str) or not text.strip():
        raise ValueError('host_docx_text_required')
    lines = [line.strip() for line in text.replace('\r\n', '\n').replace('\r', '\n').split('\n')]
    content = [line for line in lines if line]
    if not content:
        raise ValueError('host_docx_text_required')

    document = Document()
    section = document.sections[0]
    section.orientation = WD_ORIENT.PORTRAIT
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(3.6)
    section.bottom_margin = Cm(2.2)
    section.left_margin = Cm(2.6)
    section.right_margin = Cm(2.6)
    section.header_distance = Cm(1.5)
    section.footer_distance = Cm(1.0)
    _page_number(section)

    settings = document.settings._element
    update = settings.find(qn('w:updateFields'))
    if update is None:
        update = OxmlElement('w:updateFields')
        settings.append(update)
    update.set(qn('w:val'), 'true')

    for index, line in enumerate(content):
        paragraph = document.add_paragraph()
        if index == 0:
            _paragraph_format(paragraph, center=True, indent=False)
            _font(paragraph.add_run(line), '宋体', 22, bold=True)
            continue
        if index == 1 and line.startswith('主持人：'):
            _paragraph_format(paragraph, center=True, indent=False)
            _font(paragraph.add_run(line), '仿宋', 16)
            continue
        _paragraph_format(paragraph)
        font, bold = _body_font(line)
        _font(paragraph.add_run(line), font, 16, bold=bold)

    buffer = BytesIO()
    document.save(buffer)
    return buffer.getvalue()
