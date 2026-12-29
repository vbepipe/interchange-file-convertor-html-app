"""Pages made of numbered sentences ("Item12 pier rope tide."), so that a test can check the reading order by counting.

Run:  python3 order.py      (needs pdflatex; writes the order-*.pdf files one folder up)
"""

import pathlib
import random
import shutil
import subprocess
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
WORDS = (
    "harbour ferry tide pier crew cargo winter morning signal channel depth route timetable passenger engine rope anchor "
    "harbourmaster ticket gangway current weather report season licence survey bridge island deck cabin wave coast beacon chart"
).split()


class Writer:
    """Hands out numbered sentences."""

    def __init__(self):
        self.count = 0

    def sentence(self, least=7, most=22):
        self.count += 1
        return f"Item{self.count} " + " ".join(random.choices(WORDS, k=random.randint(least, most))) + "."

    def paragraph(self):
        return " ".join(self.sentence() for _ in range(random.randint(2, 6))) + "\n\n"

    def items(self, kind, count):
        rows = "".join(rf"\item {self.sentence(4, 16)}" + "\n" for _ in range(count))
        return f"\\begin{{{kind}}}\n{rows}\\end{{{kind}}}\n"


def sections(w, count, extra):
    out = ""
    for i in range(count):
        title = " ".join(random.choices(WORDS, k=random.randint(1, 4))).capitalize()
        out += f"\\section{{{title}}}\n" + "".join(w.paragraph() for _ in range(random.randint(2, 4))) + extra(w, i)
    return out


def document(options, preamble, body, kind="article"):
    return (
        f"\\documentclass[{options}]{{{kind}}}\n\\usepackage[T1]{{fontenc}}\\usepackage{{lmodern}}\n{preamble}\n"
        f"\\begin{{document}}\n{body}\n\\end{{document}}\n"
    )


def columns(w):
    note = r"\footnote{A note about the harbour that is long enough to wrap onto a second line here.}"
    extra = lambda w, i: r"\subsection{More detail}" + w.paragraph().strip() + note + "\n\n" + w.paragraph()
    return document("10pt,twocolumn", "", sections(w, 6, extra))


def lists(w):
    head = (
        r"\usepackage{fancyhdr}\pagestyle{fancy}\fancyhf{}\fancyhead[LE,RO]{\thepage}"
        r"\fancyhead[RE]{Harbour notes}\fancyhead[LO]{\leftmark}"
    )
    extra = lambda w, i: w.items("enumerate" if i % 2 else "itemize", 3 if i % 2 else 4)
    return document("11pt,twocolumn,twoside,a4paper", head, sections(w, 9, extra))


def lines(w):
    return document("11pt", r"\usepackage{lineno}\linenumbers", sections(w, 4, lambda w, i: ""))


def picture(w):
    figure = (
        r"\begin{wrapfigure}{r}{0.4\textwidth}\includegraphics[width=0.38\textwidth]{chart.png}"
        r"\caption{Boats in the harbour, counted every quarter by hand}\end{wrapfigure}" + "\n"
    )
    return document("11pt", r"\usepackage{wrapfig,graphicx}", sections(w, 5, lambda w, i: figure + w.paragraph() + w.paragraph()))


def slides(w):
    column = lambda: r"\begin{column}{0.48\textwidth}" + w.items("itemize", 4) + r"\end{column}"
    frames = "".join(
        rf"\begin{{frame}}{{Slide about {random.choice(WORDS)}}}\begin{{columns}}{column()}{column()}\end{{columns}}\end{{frame}}" + "\n"
        for _ in range(5)
    )
    head = r"\usetheme{Madrid}\title{Harbour}\author{Harbour Lines}\date{4 November 2026}"
    return document("11pt", head, r"\frame{\titlepage}" + "\n" + frames, kind="beamer")


for make in (columns, lists, lines, picture, slides):
    random.seed(7)
    with tempfile.TemporaryDirectory() as folder:
        shutil.copy(HERE.parent / "chart.png", folder)
        name = f"order-{make.__name__}"
        pathlib.Path(folder, f"{name}.tex").write_text(make(Writer()))
        for _ in range(2):
            subprocess.run(["pdflatex", "-interaction=batchmode", f"{name}.tex"], cwd=folder, stdout=subprocess.DEVNULL, check=True)
        shutil.copy(pathlib.Path(folder, f"{name}.pdf"), HERE.parent)
        print(name)
