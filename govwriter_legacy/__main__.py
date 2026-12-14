"""Export clean editable manuscript text using the isolated legacy formatter."""

from argparse import ArgumentParser
from pathlib import Path

from .runtime.host_docx import render_host_docx


def main() -> None:
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="UTF-8 clean draft text")
    parser.add_argument("output", type=Path, help="New DOCX file")
    args = parser.parse_args()
    content = render_host_docx(args.source.read_text(encoding="utf-8"))
    with args.output.open("xb") as file:
        file.write(content)


if __name__ == "__main__":
    main()
