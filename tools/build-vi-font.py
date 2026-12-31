"""Bổ sung chữ Việt còn thiếu cho DiabloSerif (chính là PT Serif 1.000, giấy phép ParaType cho sửa và phân phối lại).

Font gốc có ă â đ ê ô á à ã… nhưng thiếu ơ ư, dấu hỏi, dấu nặng và chữ 2 dấu (ế ộ ợ…). Script ghép chúng từ chính nét
của font gốc (chữ cái + acute / grave / tilde / circumflex / breve / dotaccent có sẵn), chỉ vẽ thêm móc (ơ ư) và dấu hỏi.
Kết quả: assets/fonts/DiabloSerif-vi.woff2, DiabloSerif-Medium-vi.woff2 — CHỈ chứa các chữ thiếu (css/app.css dùng unicode-range).

Chạy: pip install fonttools brotli && python tools/build-vi-font.py
"""
import math
import unicodedata

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

LOW = 'ăâđêôơưáàảãạắằẳẵặấầẩẫậéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ'
MARK = {'\u0301': 'acute', '\u0300': 'grave', '\u0303': 'tilde', '\u0302': 'circumflex', '\u0306': 'breve', '\u0309': 'hook', '\u0323': 'dot', '\u031b': 'horn'}
SHAPE, TONE = ('circumflex', 'breve'), ('acute', 'grave', 'tilde', 'hook')


def bezier(p, t):
    while len(p) > 1:
        p = [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for a, b in zip(p, p[1:])]
    return p[0]


def stroke(pen, curves, widths):
    """Vẽ nét theo các đoạn Bézier nối nhau, độ dày đổi dần theo widths [(vị trí 0..1, dày)]."""
    pts = []
    for i, c in enumerate(curves):
        pts += [bezier(c, k / 10) for k in range(0 if i == 0 else 1, 11)]
    n, left, right = len(pts) - 1, [], []
    for i, (x, y) in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(n, i + 1)]
        d = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
        t = i / n
        k = next(j for j in range(1, len(widths)) if t <= widths[j][0])
        (t0, w0), (t1, w1) = widths[k - 1], widths[k]
        w = (w0 + (w1 - w0) * (t - t0) / (t1 - t0)) / 2
        nx, ny = -(b[1] - a[1]) / d * w, (b[0] - a[0]) / d * w
        left.append((x + nx, y + ny))
        right.append((x - nx, y - ny))
    out = left + right[::-1]
    pen.moveTo(out[0])
    for q in out[1:]:
        pen.lineTo(q)
    pen.closePath()


def build(src, dst, bold):
    font = TTFont(src)
    cmap, gs = font.getBestCmap(), font.getGlyphSet()

    def bounds(name):
        p = BoundsPen(gs)
        gs[name].draw(p)
        return p.bounds

    def put(pen, name, dx=0, dy=0, sx=1, sy=1):
        rec = DecomposingRecordingPen(gs)
        gs[name].draw(rec)
        rec.replay(TransformPen(pen, (sx, 0, 0, sy, dx, dy)))

    def mark(pen, name, cx, bottom, sx=1, sy=1):
        """đặt dấu có sẵn: giữa theo cx, đáy ở bottom"""
        x0, y0, x1, _ = bounds(name)
        put(pen, name, cx - (x0 + x1) / 2 * sx, bottom - y0 * sy, sx, sy)

    def hook(pen, cx, bottom, s):
        w = 66 if bold else 50
        q = lambda x, y: (cx + x * s, bottom + y * s)
        stroke(pen, [[q(-52, 118), q(-40, 172), q(58, 172), q(56, 112)], [q(56, 112), q(54, 72), q(4, 74), q(4, 8)]],
               [(0, w * s * 1.05), (.25, w * s * .62), (.5, w * s), (1, w * s * .6)])

    glyphs, metrics, chars = {'.notdef': TTGlyphPen(None).glyph()}, {'.notdef': (500, 0)}, {}
    for ch in sorted(set(LOW + LOW.upper())):
        if ord(ch) in cmap:
            continue
        dec = unicodedata.normalize('NFD', ch)
        base, marks = dec[0], [MARK[m] for m in dec[1:]]
        up = base.isupper()
        shape = next((m for m in marks if m in SHAPE), None)
        tone = next((m for m in marks if m in TONE), None)
        letter = 'dotlessi' if base == 'i' and (tone or shape) else cmap[ord(base)]
        pen, adv = TTGlyphPen(None), gs[letter].width
        put(pen, letter)
        x0, _, x1, top = bounds(letter)
        cx = (x0 + x1) / 2 + (6 if base in 'aA' and not up else 0)
        if 'horn' in marks:
            # móc: nối từ vai phải của chữ, cong lên, đầu dày
            w = 74 if bold else 58
            if base in 'uU':
                sx0, sy0 = x1 - (150 if up else 135), top - 34
                hx = x1 - (10 if up else 20)
            else:
                sx0, sy0 = x1 - (105 if up else 92), top - (92 if up else 72)
                hx = x1 + (6 if up else 18)
            stroke(pen, [[(sx0, sy0), (hx - 10, sy0 - 4), (hx + 42, top + 6), (hx + 22, top + 88)]], [(0, w * .55), (.55, w * .7), (1, w)])
            adv = max(adv, int(hx + 22 + w / 2 + 18))
        gap = 62 if up else 78 if top < 600 else 40
        y = top + gap
        sy = .82 if up else 1
        if shape:
            sb = bounds(shape)
            h, wd = (sb[3] - sb[1]) * sy, (sb[2] - sb[0])
            mark(pen, shape, cx, y, 1, sy)
            if tone == 'hook':
                hook(pen, *((cx + wd / 2 + 22, y + h * .42, .74) if shape == 'circumflex' else (cx, y + h * .62, .74)))
            elif tone == 'tilde':
                mark(pen, 'tilde', cx, y + h + 22 - (0 if shape == 'circumflex' else 18), .85, .85)
            elif tone:
                side = 1 if tone == 'acute' else -1
                if shape == 'circumflex':
                    mark(pen, tone, cx + side * (wd / 2 + 24), y + h * .42, .74, .74)
                else:
                    mark(pen, tone, cx + side * 8, y + h * .62, .74, .74)
        elif tone == 'hook':
            hook(pen, cx, y, .95 * (.9 if up else 1))
        elif tone:
            mark(pen, tone, cx + (18 if tone == 'acute' else -18 if tone == 'grave' else 0), y + (18 if tone == 'tilde' else 0), 1, sy)
        if 'dot' in marks:
            b = bounds('dotaccent')
            mark(pen, 'dotaccent', cx + (105 if base == 'y' else 0), -78 - (b[3] - b[1]) * .92, .92, .92)
        name = 'uni%04X' % ord(ch)
        glyphs[name], chars[ord(ch)] = pen.glyph(), name
        metrics[name] = (adv, 0)

    fb = FontBuilder(font['head'].unitsPerEm, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap(chars)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({n: (a, fb.font['glyf'][n].xMin if hasattr(fb.font['glyf'][n], 'xMin') else 0) for n, (a, _) in metrics.items()})
    hh, os2 = font['hhea'], font['OS/2']
    fb.setupHorizontalHeader(ascent=hh.ascent, descent=hh.descent, lineGap=hh.lineGap)
    fb.setupNameTable({'copyright': font['name'].getDebugName(0) + ' Vietnamese letters added for this project.', 'familyName': 'DiabloSerif Vi',
                       'styleName': 'Bold' if bold else 'Regular', 'licenseDescription': font['name'].getDebugName(13)})
    fb.setupOS2(sTypoAscender=os2.sTypoAscender, sTypoDescender=os2.sTypoDescender, sTypoLineGap=os2.sTypoLineGap,
                usWinAscent=os2.usWinAscent, usWinDescent=os2.usWinDescent, usWeightClass=700 if bold else 400)
    fb.setupPost()
    fb.font.flavor = 'woff2'
    fb.save(dst)
    print(dst, len(chars), 'chars', ','.join('U+%04X' % c for c in sorted(chars)))


build('assets/fonts/DiabloSerif.ttf', 'assets/fonts/DiabloSerif-vi.woff2', False)
build('assets/fonts/DiabloSerif-Medium.ttf', 'assets/fonts/DiabloSerif-Medium-vi.woff2', True)
