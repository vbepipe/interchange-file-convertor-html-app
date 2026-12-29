"""Columns held together by nothing but their position, a header and footer on each page, and no tags.

Run:  python3 invoice.py ../invoice.pdf      (needs reportlab)
"""

import sys

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

ITEMS = [
    ("Mooring line, 24 mm, 50 m", 4, 182.50),
    ("Fender, cylindrical, 60 x 200 cm", 6, 249.00),
    ("Shackle, galvanised, 16 mm", 40, 3.95),
    ("Life jacket, adult", 25, 61.20),
    ("Life jacket, child", 10, 44.80),
    ("Deck paint, grey, 10 l", 3, 118.00),
]


def page(c, number, items, first):
    width, height = A4
    c.setFont("Helvetica", 8)
    c.drawString(56, height - 34, "Harbour Lines supply office")
    c.drawRightString(width - 56, height - 34, "Invoice 2026-118")
    c.drawCentredString(width / 2, 28, f"Page {number} of 2")
    y = height - 80
    if first:
        c.setFont("Helvetica-Bold", 20)
        c.drawString(56, y, "Invoice")
        c.setFont("Helvetica", 10)
        for i, (left, right) in enumerate([("Date", "2 November 2026"), ("Due", "2 December 2026"), ("Customer", "North Pier Marina")]):
            c.drawString(56, y - 28 - 15 * i, left)
            c.drawString(140, y - 28 - 15 * i, right)
        y -= 100
    c.setFont("Helvetica-Bold", 10)
    for x, text, right in [(56, "Item", 0), (330, "Quantity", 1), (430, "Unit price", 1), (width - 56, "Amount", 1)]:
        (c.drawRightString if right else c.drawString)(x, y, text)
    c.setFont("Helvetica", 10)
    for name, count, price in items:
        y -= 18
        c.drawString(56, y, name)
        c.drawRightString(330, y, str(count))
        c.drawRightString(430, y, f"{price:,.2f}")
        c.drawRightString(width - 56, y, f"{count * price:,.2f}")
    if not first:
        total = sum(n * p for _, n, p in ITEMS)
        c.setFont("Helvetica-Bold", 10)
        c.drawString(56, y - 30, "Total")
        c.drawRightString(width - 56, y - 30, f"{total:,.2f}")
        c.setFont("Helvetica", 10)
        c.drawString(56, y - 70, "Please pay within thirty days and quote the invoice number.")
    c.showPage()


c = canvas.Canvas(sys.argv[1], pagesize=A4, invariant=1)
c.setTitle("Invoice 2026-118")
c.setAuthor("Harbour Lines")
page(c, 1, ITEMS[:3], True)
page(c, 2, ITEMS[3:], False)
c.save()
