"""Draws the moving pictures in the README, one set for light and one for dark.

    pip install fonttools brotli uharfbuzz && python docs/readme/build.py

GitHub shows SVG files as pictures, so there are no scripts and no web fonts here: every letter is
an outline and every movement is CSS. People who ask for reduced motion get a still picture.
The figures come from reports/, like everywhere else in this project.
"""
import io, json, math, random, statistics
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
INKS = {
    "light": dict(paper="#eef2ee", sheet="#f9fbf8", ink="#1b2440", soft="#535d74", line="#c9d2cd", them="#8d97a8", h=["#c01f74", "#0e7db4", "#b57a00", "#6a55c2"], on="#fff"),
    "dark": dict(paper="#151d36", sheet="#1e2846", ink="#e9efe9", soft="#a5b0c6", line="#3a4668", them="#77839c", h=["#e2569d", "#3d9fd6", "#d39a2b", "#9a86ea"], on="#151d36"),
}


class Face:
    """One weight of the typeface, turned into outlines."""

    def __init__(self, weight, width):
        font = instantiateVariableFont(TTFont(ROOT / "docs/report/anek.woff2"), {"wght": weight, "wdth": width})
        font.flavor = None
        raw = io.BytesIO(); font.save(raw)
        self.hb, self.glyphs, self.names = hb.Font(hb.Face(raw.getvalue())), font.getGlyphSet(), font.getGlyphOrder()
        self.em = font["head"].unitsPerEm

    def set(self, text, size):
        buf = hb.Buffer(); buf.add_str(text); buf.guess_segment_properties(); hb.shape(self.hb, buf)
        k, x, out = size / self.em, 0, []
        for g, p in zip(buf.glyph_infos, buf.glyph_positions):
            pen = SVGPathPen(self.glyphs, lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
            self.glyphs[self.names[g.codepoint]].draw(TransformPen(pen, (k, 0, 0, -k, (x + p.x_offset) * k, 0)))
            out.append(pen.getCommands()); x += p.x_advance
        return "".join(out), x * k


BIG, BOLD, TEXT = Face(750, 122), Face(650, 110), Face(450, 100)


def words(face, text, size, x, y, fill, anchor="start", extra=""):
    d, w = face.set(text, size)
    x -= {"start": 0, "middle": w / 2, "end": w}[anchor]
    return f'<g transform="translate({x:.1f} {y:.1f})"><path d="{d}" fill="{fill}" {extra}/></g>'


def svg(name, mode, w, h, label, css, body):
    calm = "@media (prefers-reduced-motion:reduce){*{animation:none!important}}"
    text = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="{label}"><style>{css}{calm}</style>{body}</svg>'
    (HERE / f"{name}-{mode}.svg").write_text(text)
    print(f"{name}-{mode}.svg", len(text) // 1024, "KB")


def petal_edge(a, shares):
    a %= 1; start = 0
    for i, s in enumerate(shares):
        if a < start + s or i == len(shares) - 1:
            return 0.42 + 0.58 * max(0, math.sin(math.pi * min(1, (a - start) / s))) ** 0.62, i
        start += s


def flower(cx, cy, size, shares, hues, rings=15, points=22, sparks=True):
    """The app's rosette: petals as wide as each creator's share, engraved twice with opposite twists."""
    out = []
    for fam in (1, -1):
        lines, runs = [], []
        for n in range(1, rings + 1):
            v, start = n / rings, 0
            for i, s in enumerate(shares):
                pts = []
                for k in range(points + 1):
                    b = start + s * k / points
                    r = size * v * petal_edge(b if k < points else start + s * 0.99999, shares)[0]
                    a = 2 * math.pi * (b - 0.25) - fam * 0.30 * math.sin(v * 5)
                    pts.append(f"{r * math.cos(a):.1f} {r * math.sin(a):.1f}")
                d = "M" + "L".join(pts)
                lines.append(f'<path d="{d}" stroke="{hues[i]}" pathLength="100" style="animation-delay:{n * 0.05 + i * 0.07:.2f}s"/>')
                if sparks and (n * 7 + i * 3 + fam) % 5 == 0:
                    runs.append(f'<path d="{d}" stroke="{hues[i]}" pathLength="100" style="animation-delay:{-((n * 1.7 + i * 2.3) % 6):.1f}s"/>')
                start += s
        out.append(f'<g class="{"turn" if fam > 0 else "back"}"><g class="draw">{"".join(lines)}</g><g class="run">{"".join(runs)}</g></g>')
    return f'<g transform="translate({cx} {cy})"><g class="breathe" fill="none">{"".join(out)}</g></g>'


FLOWER = """
.draw path{stroke-width:1;stroke-opacity:.72;stroke-dasharray:100;animation:draw 1.8s ease-out backwards}
.run path{stroke-width:2.6;stroke-linecap:round;stroke-dasharray:16 184;stroke-dashoffset:16;stroke-opacity:.95;animation:run 6s linear infinite}
.turn{animation:turn 16s ease-in-out infinite alternate}.back{animation:back 16s ease-in-out infinite alternate}.breathe{animation:breathe 7s ease-in-out infinite alternate}
@keyframes draw{from{stroke-dashoffset:100}to{stroke-dashoffset:0}}@keyframes run{from{stroke-dashoffset:16}to{stroke-dashoffset:-184}}
@keyframes turn{from{transform:rotate(-5deg)}to{transform:rotate(11deg)}}@keyframes back{from{transform:rotate(7deg)}to{transform:rotate(-9deg)}}
@keyframes breathe{from{transform:scale(.97)}to{transform:scale(1.04)}}
"""


def waves(w, top, bottom, gap, colour, hues, period=400):
    out = []
    for n, y in enumerate(range(top, bottom, gap)):
        d = "M" + "L".join(f"{x} {y + 9 * math.sin(2 * math.pi * x / period + n * 0.33) + 5 * math.sin(4 * math.pi * x / period - n * 0.21):.1f}" for x in range(-period, w + period + 1, 20))
        out.append(f'<path d="{d}" stroke="{colour}" stroke-opacity=".55"/>')
        if n % 5 == 2:
            out.append(f'<path class="lit" d="{d}" pathLength="100" stroke="{hues[n // 5 % 3]}" style="animation-delay:{-(n * 1.3) % 9 - 9:.1f}s"/>')
    return f'<g class="drift" fill="none">{"".join(out)}</g>'


WAVES = """.drift{animation:drift 22s linear infinite}@keyframes drift{to{transform:translateX(400px)}}
.lit{stroke-width:2;stroke-linecap:round;stroke-dasharray:9 191;stroke-dashoffset:9;animation:lit 9s linear infinite}@keyframes lit{from{stroke-dashoffset:9}to{stroke-dashoffset:-100}}"""


def hero(mode, c):
    w, h, h_ = 1280, 560, c["h"]
    lines = ["Say what you are launching.", "Say what you can spend.", "Get one plan that can defend itself."]
    css = FLOWER + WAVES + """
.say{opacity:0;animation:say 12s infinite}.say:first-of-type{opacity:1}@keyframes say{0%{opacity:0;transform:translateY(16px)}4%,29%{opacity:1;transform:none}33.3%,100%{opacity:0;transform:translateY(-16px)}}
.up{animation:up 1s cubic-bezier(.2,.8,.2,1) backwards}@keyframes up{from{opacity:0;transform:translateY(34px)}}"""
    shares = [0.275, 0.268, 0.267, 0.125, 0.065]
    body = f'<defs><clipPath id="c"><rect width="{w}" height="{h}" rx="22"/></clipPath><linearGradient id="g"><stop offset=".25" stop-color="{c["paper"]}"/><stop offset=".62" stop-color="{c["paper"]}" stop-opacity="0"/></linearGradient></defs><g clip-path="url(#c)"><rect width="{w}" height="{h}" fill="{c["paper"]}"/>'
    body += waves(w, 14, h + 10, 15, c["line"], h_) + f'<rect width="{w}" height="{h}" fill="url(#g)" opacity=".8"/>'
    body += flower(955, 284, 292, shares, [h_[1], h_[0], h_[2], h_[3], h_[0]])
    body += f'<g class="up">{words(BIG, "BackRight", 116, 62, 236, c["ink"])}</g>'
    for i, t in enumerate(lines):
        body += f'<g class="say" style="animation-delay:{i * 4}s">{words(BOLD, t, 35, 67, 306, h_[0])}</g>'
    body += f'<g class="up" style="animation-delay:.25s">{words(TEXT, "An AI co-pilot for creator budgets, trained on", 25, 67, 372, c["soft"])}{words(TEXT, "60 lakh real posts and tested on 34 lakh later ones.", 25, 67, 406, c["soft"])}</g>'
    body += f'<g>{words(TEXT, "EnCode x Live2.ai 2027, Spend It Right", 20, 67, 498, c["soft"])}</g></g>'
    svg("hero", mode, w, h, "BackRight. Say what you are launching and what you can spend. Get one plan that can defend itself.", css, body)


def flow(mode, c):
    w, h, h_ = 1280, 470, c["h"]
    css = FLOWER + """
.type{animation:type 10s steps(46) infinite}@keyframes type{0%{transform:scaleX(0)}22%,100%{transform:scaleX(1)}}
.wire{stroke-width:2;fill:none}.pulse{stroke-width:5;fill:none;stroke-linecap:round;stroke-dasharray:5 195;stroke-dashoffset:5;stroke-opacity:0;animation:pulse 10s infinite linear}
.a1{--s:22%}.in1{animation-name:p1}.in2{animation-name:p2}.in3{animation-name:p3}
@keyframes p1{0%,21%{stroke-dashoffset:5;stroke-opacity:0}23%{stroke-opacity:1}33%{stroke-dashoffset:-96;stroke-opacity:1}34%,100%{stroke-dashoffset:-100;stroke-opacity:0}}
@keyframes p2{0%,43%{stroke-dashoffset:5;stroke-opacity:0}45%{stroke-opacity:1}55%{stroke-dashoffset:-96;stroke-opacity:1}56%,100%{stroke-dashoffset:-100;stroke-opacity:0}}
@keyframes p3{0%,63%{stroke-dashoffset:5;stroke-opacity:0}65%{stroke-opacity:1}72%{stroke-dashoffset:-96;stroke-opacity:1}73%,100%{stroke-dashoffset:-100;stroke-opacity:0}}
.glow{opacity:.0;animation:g1 10s infinite}.g0{animation:none}.g2{animation-name:g2}.g3{animation-name:g3}@keyframes g1{0%,32%{opacity:0}36%,46%{opacity:1}54%,100%{opacity:0}}@keyframes g2{0%,54%{opacity:0}58%,64%{opacity:1}72%,100%{opacity:0}}@keyframes g3{0%,71%{opacity:0}75%,90%{opacity:1}100%{opacity:0}}
.wob{animation:wob 3s ease-in-out infinite alternate}@keyframes wob{from{transform:scaleY(.72)}to{transform:scaleY(1.15)}}
.slide{animation:slide 4s linear infinite}@keyframes slide{to{transform:translateX(-60px)}}
.odd{animation:odd 2.2s ease-in-out infinite}@keyframes odd{50%{transform:translateY(-9px)}}"""
    wire = lambda d, k: f'<path class="wire" d="{d}" stroke="{c["line"]}"/><path class="pulse {k}" pathLength="100" d="{d}" stroke="{h_[0]}"/>'
    card = lambda x, y, W, H, k: f'<rect x="{x}" y="{y}" width="{W}" height="{H}" rx="14" fill="{c["sheet"]}" stroke="{c["line"]}" stroke-width="1.5"/><rect class="glow {k}" x="{x}" y="{y}" width="{W}" height="{H}" rx="14" fill="none" stroke="{h_[0]}" stroke-width="3"/>'
    body = f'<rect width="{w}" height="{h}" rx="22" fill="{c["paper"]}"/>'
    ys = [82, 235, 388]
    body += "".join(wire(f"M330 235C392 235 378 {y} 436 {y}", "in1") + wire(f"M758 {y}C812 {y} 800 235 852 235", "in2") for y in ys) + wire("M986 235H1040", "in3")
    body += card(36, 148, 294, 174, "g0") + words(TEXT, "You say", 19, 60, 184, c["soft"])
    said = ["A sunscreen for college", "students. We have", "10 lakh rupees."]
    body += '<defs>' + "".join(f'<clipPath id="t{i}"><rect x="58" y="{196 + i * 34}" width="262" height="34"/></clipPath>' for i in range(3)) + '</defs>'
    body += "".join(words(BOLD, t, 22.5, 60, 220 + i * 34, c["ink"]) for i, t in enumerate(said))
    # a sheet of paper slides away, as if the words were being typed
    body += "".join(f'<g clip-path="url(#t{i})"><rect class="wipe w{i}" x="58" y="{196 + i * 34}" width="262" height="34" fill="{c["sheet"]}"/></g>' for i in range(3))
    css += "".join(f".w{i}{{transform:translateX(262px);animation:w{i} 10s infinite steps(24)}}@keyframes w{i}{{0%,{i * 6 + 1}%{{transform:none}}{i * 6 + 7}%,100%{{transform:translateX(262px)}}}}" for i in range(3))
    who = [("Trend Scout", "Which topics are rising?", h_[1]), ("Influencer Intel", "How many views, low to high?", h_[0]), ("Campaign Auditor", "Do the numbers look odd?", h_[2])]
    for i, ((name, asks, ink), y) in enumerate(zip(who, ys)):
        body += card(436, y - 56, 322, 112, "g1") + words(BOLD, name, 23, 532, y - 5, c["ink"]) + words(TEXT, asks, 16.5, 532, y + 22, c["soft"])
        if i == 0:
            d = "M" + "L".join(f"{x} {y - x * 0.0 + 11 * math.sin(x / 60 * 2 * math.pi) + 4 * math.sin(x / 20 * 2 * math.pi):.1f}" for x in range(440, 590, 3))
            body += f'<clipPath id="k"><rect x="458" y="{y - 30}" width="56" height="60"/></clipPath><g clip-path="url(#k)"><path class="slide" d="{d}" fill="none" stroke="{ink}" stroke-width="2.5"/></g>'
        if i == 1:
            body += f'<g transform="translate(486 {y})"><g class="wob" fill="none" stroke="{ink}" stroke-width="1.6">' + "".join(f'<path d="M-29 0Q-6 {k * 9} 29 0"/>' for k in range(-5, 6)) + "</g></g>"
        if i == 2:
            body += "".join(f'<circle cx="{463 + (k % 4) * 15.5}" cy="{y - 15 + (k // 4) * 15}" r="4.4" fill="{ink if k == 6 else c["them"]}"/>' for k in range(12))
            body += f'<g class="odd"><circle cx="494" cy="{y}" r="8.5" fill="none" stroke="{ink}" stroke-width="2.4"/></g>'
    body += card(852, 172, 134, 126, "g2") + words(BOLD, "Planner", 23, 919, 226, c["ink"], "middle") + words(TEXT, "best use of", 16, 919, 252, c["soft"], "middle") + words(TEXT, "every rupee", 16, 919, 272, c["soft"], "middle")
    body += flower(1146, 222, 98, [0.275, 0.268, 0.267, 0.125, 0.065], [h_[1], h_[0], h_[0], h_[2], h_[3]], 9, 18)
    body += words(BOLD, "One plan", 24, 1146, 372, c["ink"], "middle") + words(TEXT, "reasons, risks, and", 16.5, 1146, 398, c["soft"], "middle") + words(TEXT, "what it gave up", 16.5, 1146, 419, c["soft"], "middle")
    back = "M1146 436V452H183V326"
    body += f'<path class="wire" d="{back}" stroke="{c["line"]}" stroke-dasharray="3 7"/><path class="pulse back2" pathLength="100" d="{back}" stroke="{h_[1]}"/>'
    css += ".back2{animation-name:p4}@keyframes p4{0%,79%{stroke-dashoffset:5;stroke-opacity:0}81%{stroke-opacity:1}97%{stroke-dashoffset:-95;stroke-opacity:1}99%,100%{stroke-dashoffset:-100;stroke-opacity:0}}"
    body += f'<rect x="230" y="438" width="176" height="28" fill="{c["paper"]}"/>' + words(TEXT, "push back, it replans", 17, 318, 457, c["soft"], "middle")
    svg("flow", mode, w, h, "You say one sentence. Trend Scout, Influencer Intel and Campaign Auditor read the evidence. The planner turns it into one plan. Push back and it plans again.", css, body)


def proof(mode, c):
    w, h, h_ = 1280, 452, c["h"]
    m, p = json.loads((ROOT / "reports/model.json").read_text()), json.loads((ROOT / "reports/plan.json").read_text())
    s, cov, fame = m["scores"], m["coverage"]["all"], p["views"]["famous"]["typical"]
    err = {k: s[k]["mae_log10"] for k in ("BackRight", "Recent median", "Recent average")}
    less = 100 * (1 - err["BackRight"] / err["Recent average"])
    css = """.grow{animation:grow 11s cubic-bezier(.2,.8,.2,1) infinite}@keyframes grow{0%{transform:scaleX(0)}14%,94%{transform:scaleX(1);opacity:1}100%{transform:scaleX(1);opacity:0}}
.drop{animation:drop 11s ease-in infinite}@keyframes drop{0%{opacity:0;transform:translateY(-74px)}5%{opacity:1;transform:none}94%{opacity:1;transform:none}100%{opacity:0;transform:none}}
.beat{animation:beat 3.6s ease-in-out infinite alternate}@keyframes beat{to{transform:scale(1.045)}}"""
    body = f'<rect width="{w}" height="{h}" rx="22" fill="{c["paper"]}"/>'
    xs, W = [40, 452, 864], 376
    fact = lambda i, big, a, b, ink: f'<rect x="{xs[i]}" y="36" width="{W}" height="380" rx="16" fill="{c["sheet"]}"/><g transform="translate({xs[i] + 26} 126)"><g class="beat">{words(BIG, big, 74, 0, 0, ink)}</g></g>' + words(BOLD, a, 22, xs[i] + 28, 168, c["ink"]) + words(TEXT, b, 17, xs[i] + 28, 196, c["soft"])
    bar = lambda x, y, wide, ink, name, val, d: words(TEXT, name, 16.5, x, y - 8, c["soft"]) + f'<g transform="translate({x} {y})"><rect class="grow" style="animation-delay:{d}s" width="{wide:.0f}" height="17" rx="3" fill="{ink}"/></g>' + words(BOLD, val, 17, x + wide + 10, y + 14.5, c["ink"])
    body += fact(0, f"{less:.0f}%", "less forecast error", "than using a creator's recent average", h_[0])
    for k, (name, key, ink) in enumerate([("BackRight", "BackRight", h_[0]), ("Median of last ten posts", "Recent median", c["them"]), ("Recent average", "Recent average", c["them"])]):
        body += bar(xs[0] + 28, 248 + k * 54, 250 * err[key] / err["Recent average"], ink, name, f"{10 ** err[key]:.2f}×", 0)
    body += fact(1, f"{100 * cov:.1f}%", "landed inside the range", "when it promised 80%", h_[1])
    x0, y0 = xs[1] + 28, 372
    body += f'<rect x="{x0 + 45}" y="226" width="230" height="{y0 - 222}" rx="10" fill="{h_[1]}" opacity=".13"/><path d="M{x0} {y0 + 5}h320" stroke="{c["line"]}" stroke-width="2"/>'
    # a picture of the rate, not a plot of single posts: fifty dots, with the tested share inside
    rnd, inside, bell = random.Random(4), round(50 * cov), statistics.NormalDist(0, 44)
    spots = [(bell.inv_cdf((k + 0.5) / inside), 1) for k in range(inside)] + [((1 if k % 2 else -1) * (128 + 7 * (k // 2)), 0) for k in range(50 - inside)]
    heap = {}
    order = list(range(50)); rnd.shuffle(order)
    for n, q in enumerate(order):
        dx, ok = spots[q]; col = round(max(-105, min(105, dx)) / 13) * 13 if ok else dx
        if not ok: col = math.copysign(128 + 13 * (abs(dx) > 142), dx)
        lvl = heap.get(col, 0); heap[col] = lvl + 1
        body += f'<g transform="translate({x0 + 160 + col:.0f} {y0 - 3 - lvl * 13})"><circle class="drop" style="animation-delay:{n * 0.045:.2f}s" r="5.4" fill="{h_[1] if ok else c["them"]}"/></g>'
    body += fact(2, f"{fame:.1f}×", "the views, same money", "against the most-followed creators", h_[2])
    body += bar(xs[2] + 28, 262, 262, h_[2], "BackRight's picks", f"{fame:.1f}", 0) + bar(xs[2] + 28, 322, 262 / fame, c["them"], "The famous ones", "1", 0)
    body += words(TEXT, f"Won {100 * p['views']['famous']['won']:.0f}% of {p['n']} plans. Prices are simulated.", 16, xs[2] + 28, 386, c["soft"])
    svg("proof", mode, w, h, f"{less:.0f}% less forecast error than a recent average. {100 * cov:.1f}% of posts landed inside an 80% range. {fame:.1f} times the views of the most-followed creators for the same money, with simulated prices.", css, body)


def button(mode, c):
    w, h = 300, 72
    css = ".shine{animation:shine 3.4s ease-in-out infinite}@keyframes shine{0%,35%{transform:translateX(-120px)}80%,100%{transform:translateX(340px)}}"
    for name, text, fill, on in (("open", "Open the live app", "#c01f74", "#fff"), ("watch", "Watch the demo", c["ink"], c["paper"]), ("read", "Read the report", c["ink"], c["paper"])):
        svg(name, mode, w, h, text, css, f'<defs><clipPath id="b"><rect x="2" y="2" width="{w - 4}" height="{h - 4}" rx="16"/></clipPath></defs><g clip-path="url(#b)"><rect width="{w}" height="{h}" fill="{fill}"/><path class="shine" d="M30 0h46l-34 72H-4z" fill="#fff" opacity="{.22 if on == "#fff" else .16}"/></g>' + words(BOLD, text, 25, w / 2, 44.5, on, "middle"))


for mode, inks in INKS.items():
    hero(mode, inks); flow(mode, inks); proof(mode, inks); button(mode, inks)
