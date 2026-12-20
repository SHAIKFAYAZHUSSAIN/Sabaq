#!/usr/bin/env python3
"""Generate original, safe PDF test fixtures for سبق Reader QA."""
from pathlib import Path
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

OUT = Path(__file__).resolve().parents[1] / "test-documents"
OUT.mkdir(parents=True, exist_ok=True)


def make_single_page(name: str, title: str, lines: list[str], password: str | None = None):
    c = canvas.Canvas(str(OUT / name), pagesize=letter, encrypt=password)
    c.setFont("Helvetica-Bold", 18)
    c.drawString(72, 720, title)
    c.setFont("Helvetica", 12)
    y = 680
    for line in lines:
        c.drawString(72, y, line)
        y -= 20
    c.save()


def make_two_column():
    c = canvas.Canvas(str(OUT / "research-paper-two-columns.pdf"), pagesize=letter)
    c.setFont("Helvetica-Bold", 16)
    c.drawString(72, 735, "Systems Notes: Scheduling and Memory")
    c.setFont("Helvetica", 11)
    # Left column
    left = [
        "Operating systems use scheduling algorithms",
        "to allocate processor time fairly among",
        "competing tasks. Starvation occurs when a",
        "process waits indefinitely for resources.",
    ]
    y = 680
    for line in left:
        c.drawString(54, y, line)
        y -= 17
    # Right column
    right = [
        "Memory management determines how physical",
        "memory is assigned to active applications.",
        "A packet travels through multiple routers",
        "before reaching its final destination host.",
    ]
    y = 680
    for line in right:
        c.drawString(330, y, line)
        y -= 17
    c.save()


def make_long_pdf(pages: int = 15):
    c = canvas.Canvas(str(OUT / "long-document.pdf"), pagesize=letter)
    for p in range(1, pages + 1):
        c.setFont("Helvetica-Bold", 15)
        c.drawString(72, 720, f"Chapter {p}: Reading Without Interruption")
        c.setFont("Helvetica", 12)
        c.drawString(72, 680, f"Despite his apprehension on page {p}, he stepped onto the stage.")
        c.drawString(72, 656, "He deposited his savings in the bank before visiting the river bank.")
        c.drawString(72, 632, "The team refused to give up even when resources were scarce.")
        c.showPage()
    c.save()


if __name__ == "__main__":
    make_single_page(
        "basic-english.pdf",
        "Reading Notes",
        [
            "Despite his apprehension, he stepped onto the stage.",
            "The proposal was met with considerable resistance.",
            "She was oblivious to the danger surrounding her.",
            "He sat on the bank of the river after work.",
            "He deposited money in the bank before noon.",
        ],
    )
    make_single_page(
        "vocabulary-context.pdf",
        "Context Samples",
        [
            "The battery lost its charge overnight.",
            "The lawyer will charge a fee for legal advice.",
            "She wore a light jacket for the cool breeze.",
            "Turn off the light before going to sleep.",
        ],
    )
    make_single_page(
        "operating-systems.pdf",
        "Operating Systems",
        [
            "Starvation occurs when a process waits indefinitely for resources.",
            "A deadlock happens when two threads hold locks each other needs.",
        ],
    )
    make_single_page(
        "computer-networks.pdf",
        "Computer Networks",
        [
            "A packet travels through multiple routers across the network.",
            "The current flows steadily through the copper wire.",
        ],
    )
    make_single_page(
        "programming.pdf",
        "Object-Oriented Programming",
        [
            "The class contains multiple methods that manipulate its internal state.",
            "Each object has a distinct field representing its current value.",
        ],
    )
    make_single_page(
        "password-protected.pdf",
        "Protected Document",
        ["This confidential sample requires a password to read."],
        password="sabaq",
    )
    make_two_column()
    make_long_pdf(15)
    print(f"Generated {len(list(OUT.glob('*.pdf')))} PDF fixtures in {OUT}")
