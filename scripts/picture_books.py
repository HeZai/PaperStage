"""Export the illustrated print edition with ReportLab and check it in two PDF engines.

Pass a directory containing LXGWWenKai-Regular.ttf, ZCOOLKuaiLe-Regular.ttf,
NotoSans-Regular.ttf and NotoSans-Bold.ttf with --fonts. No network access.
"""
from argparse import ArgumentParser
from functools import lru_cache
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
from zipfile import ZipFile, ZIP_DEFLATED

from PIL import Image
import pymupdf as fitz
from pypdf import PdfReader
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'apps/web/public'
LIB = PUBLIC / 'library'
PAGES = PUBLIC / 'books'
CONTENT = ROOT / 'content'
WIDTH, HEIGHT = 842, 595
INK, SOFT, PAPER, FOX = '#183C3C', '#47615F', '#FFFCF6', '#E9813C'
LEVELS = [
    ('幼儿启蒙', '2–3 岁', '#167965', '#E2F3E7'),
    ('学前阅读', '4–5 岁', '#A54F26', '#FCEADB'),
    ('一二年级', '6–7 岁', '#296685', '#E6F3FB'),
    ('三四年级', '8–9 岁', '#915273', '#F8E8F0'),
    ('五六年级', '10–12 岁', '#54568A', '#ECECFB'),
]
END = '»”’、。，！？…）】》；：」』'
BEGIN = '《【（“‘「『'
ZH, DISPLAY, LATIN, BOLD = 'WenKai', 'KuaiLe', 'Noto', 'NotoBold'
PINYIN = json.loads((CONTENT / 'pinyin.json').read_text(encoding='utf8'))
HAN = re.compile(r'[\u3400-\u9fff]')


def load_books():
    books = []
    clues = {}
    for source in sorted((CONTENT / 'discover').glob('level-*.json')):
        part = json.loads(source.read_text(encoding='utf8'))
        assert not set(part).intersection(clues)
        clues.update(part)
    for source in sorted(CONTENT.glob('level-*.json')):
        for book in json.loads(source.read_text(encoding='utf8')):
            book['level'] = int(source.name[6])
            book['n'] = len(books) + 1
            book['discoveries'] = clues.pop(book['slug'])
            assert len(book['discoveries']) == len(book['pages'])
            books.append(book)
    assert not clues
    assert len(books) == 50 and sum(len(b['pages']) for b in books) == 360
    return books


def fonts(folder):
    for name, filename in [(ZH, 'LXGWWenKai-Regular'), (DISPLAY, 'ZCOOLKuaiLe-Regular'),
                           (LATIN, 'NotoSans-Regular'), (BOLD, 'NotoSans-Bold')]:
        pdfmetrics.registerFont(TTFont(name, str(folder / (filename + '.ttf'))))


def width(text, font, size):
    return pdfmetrics.stringWidth(text, font, size)


@lru_cache(maxsize=512)
def photo(path):
    with Image.open(path) as image:
        # Re-encode WebP into a PDF-supported compressed image at its native resolution.
        out = BytesIO()
        if 'A' in image.getbands():
            rgba = image.convert('RGBA')
            base = Image.new('RGB', image.size, PAPER)
            base.paste(rgba, mask=rgba.getchannel('A'))
            image = base
        image.convert('RGB').save(out, 'JPEG', quality=94, subsampling=0)
    out.seek(0)
    return ImageReader(out)


def draw_image(c, path, x, y, w, h, radius=0, cover=False):
    asset = photo(path)
    sw, sh = asset.getSize()
    ratio = (max if cover else min)(w / sw, h / sh)
    iw, ih = ratio * sw, ratio * sh
    c.saveState()
    clip = c.beginPath()
    clip.roundRect(x, y, w, h, radius)
    c.clipPath(clip, stroke=0)
    c.drawImage(asset, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
    c.restoreState()


def box(c, x, y, w, h, radius, color):
    c.setFillColor(HexColor(color))
    c.roundRect(x, y, w, h, radius, stroke=0, fill=1)


def rule(c, x, y, end, color='#DDDED5', line_width=.75):
    c.setStrokeColor(HexColor(color))
    c.setLineWidth(line_width)
    c.line(x, y, end, y)


def put(c, x, y, text, font=ZH, size=16, color=INK, anchor='left'):
    w = width(text, font, size)
    if anchor == 'center':
        x -= w / 2
    elif anchor == 'right':
        x -= w
    assert -0.2 <= x and x + w < WIDTH + 0.2 and 2 < y < HEIGHT, (text, x, w, y)
    cmap = pdfmetrics.getFont(font).face.charWidths
    assert all(ord(char) in cmap for char in text), (font, text, [ch for ch in text if ord(ch) not in cmap])
    c.setFont(font, size)
    c.setFillColor(HexColor(color))
    c.drawString(x, y, text)
    return x + w


def wrap_cn(text, size, avail, pinyin=None, font=ZH, balance=True):
    syllables = iter(pinyin or [])
    tokens = []
    for char in text:
        sound = next(syllables) if pinyin and HAN.fullmatch(char) else ''
        natural = width(char, font, size) + (.6 if sound else 0)
        w = max(natural, width(sound, LATIN, size * .43) + 2.3 if sound else 0)
        if char in END:
            w *= .7
        tokens.append((char, sound, w))
    assert next(syllables, None) is None
    rows, row, used = [], [], 0
    for i, item in enumerate(tokens):
        reserve = 0
        j = i + 1
        if item[0] in BEGIN and j < len(tokens):
            reserve = tokens[j][2]
            j += 1
        while j < len(tokens) and tokens[j][0] in END:
            reserve += tokens[j][2]
            j += 1
        if row and used + item[2] + reserve > avail and item[0] not in END:
            if row[-1][0] in BEGIN:
                item0 = row.pop()
                rows.append(row)
                row, used = [item0], item0[2]
            else:
                rows.append(row)
                row, used = [], 0
        row.append(item)
        used += item[2]
    if row:
        rows.append(row)
    # Avoid a lone character, a short quotation or part of a word on the last line.
    if balance and len(rows) > 1:
        def score(lines):
            average = sum(t[2] for t in tokens) / len(lines)
            spread = sum((sum(t[2] for t in line) - average) ** 2 for line in lines)
            split = sum(line[-1][0] not in END for line in lines[:-1])
            return spread + split * (size * 1.5) ** 2

        best = rows
        for delta in range(1, 20):
            candidate = wrap_cn(text, size, avail - delta * size * .42, pinyin, font, False)
            if len(candidate) != len(rows):
                break
            if score(candidate) < score(best):
                best = candidate
        rows = best
    return rows


def wrap_en(text, target, size, avail):
    rows, row, used = [], [], 0
    space = width(' ', LATIN, size)
    for word in text.split():
        key = re.sub(r"^[^a-z0-9]+|[^a-z0-9]+$", "", word.lower().replace('’', "'"))
        face = BOLD if key == target.lower() else LATIN
        w = width(word, face, size)
        if row and used + w > avail:
            rows.append(row)
            row, used = [], 0
        row.append((word, face, w))
        used += w + space
    if row:
        rows.append(row)
    if len(rows) > 1:
        while len(rows[-2]) > 1:
            last = sum(it[2] + space for it in rows[-1])
            prev = sum(it[2] + space for it in rows[-2])
            if last + rows[-2][-1][2] + space >= prev - 2 * size or last > .54 * avail:
                break
            rows[-1].insert(0, rows[-2].pop())
    return rows


def text_cn(c, rows, x, y, font, size, leading, color=INK, centered=False, max_w=None):
    for row in rows:
        length = sum(w for _, _, w in row)
        if max_w is not None:
            assert length <= max_w + 1, (row, max_w)
        cursor = x - (length / 2 if centered else 0)
        for char, pin, w in row:
            at = cursor + w / 2
            put(c, at, y, char, font, size, color, 'center')
            if pin:
                put(c, at, y + size * 1.02, pin, LATIN, size * .43, SOFT, 'center')
            cursor += w
        y -= leading
    return y


def book_base(c):
    box(c, 0, 0, WIDTH, HEIGHT, 0, PAPER)


def logo(c, x, y):
    draw_image(c, LIB / 'fox.webp', x, y - 7, 33, 33)
    put(c, x + 40, y + 1, '小狐绘本', DISPLAY, 22, '#23594F')


def level_label(c, book, x, y):
    label, age, dark, light = LEVELS[book['level'] - 1]
    box(c, x, y, 158, 30, 15, light)
    put(c, x + 15, y + 9, label, ZH, 15.5, dark)
    c.setFillColor(HexColor(dark))
    c.circle(x + 92, y + 14.8, 1.6, fill=1, stroke=0)
    put(c, x + 126, y + 9, age, ZH, 14, dark, 'center')


def destination(c, key, title, level):
    c.bookmarkPage(key)
    c.addOutlineEntry(title, key, level=level, closed=False)


def toc_link(c, key, x0, y0, x1, y1):
    c.linkRect('', key, (x0, y0, x1, y1), relative=0, thickness=0)


def front(c):
    book_base(c)
    destination(c, 'home', '小狐绘本馆', 0)
    draw_image(c, LIB / 'fox-above-the-clouds.webp', 0, 245, WIDTH, 350, cover=True)
    put(c, 56, 479, '小狐绘本馆', DISPLAY, 53, '#14495C')
    put(c, 58, 433, '从启蒙到小学的 50 个故事', ZH, 22, '#185164')
    put(c, 59, 397, '50 BILINGUAL PICTURE BOOKS', BOLD, 12.5, '#296577')
    put(c, 50, 188, '选一排书架，开始阅读', ZH, 23, INK)
    for i, (name, age, dark, light) in enumerate(LEVELS):
        x = 50 + 151 * i
        box(c, x, 61, 137, 101, 15, light)
        put(c, x + 68.5, 117, name, DISPLAY, 21, dark, 'center')
        put(c, x + 68.5, 85, age, ZH, 16, dark, 'center')
        toc_link(c, 'shelf-' + str(i + 1), x, 61, x + 137, 162)
    c.showPage()


def shelf(c, level, books):
    label, age, dark, light = LEVELS[level - 1]
    book_base(c)
    c.bookmarkPage('shelf-' + str(level))
    logo(c, 43, 545)
    toc_link(c, 'home', 38, 530, 192, 574)
    put(c, 421, 543, label + '   ' + age, ZH, 24, dark, 'center')
    put(c, 797, 546, '点封面读故事', ZH, 16, SOFT, 'right')
    rule(c, 42, 521, 800)
    for i, book in enumerate(books):
        x, y = 112 + (i % 5) * 154.5, 334 - 244 * (i // 5)
        box(c, x - 58, y - 3, 121, 150, 7, '#E8E3D7')
        draw_image(c, PAGES / book['slug'] / 'cover.webp', x - 60, y, 120, 150, 6, cover=True)
        put(c, x, y - 24, book['title'], ZH, 16.7, INK, 'center')
        put(c, x, y - 44, book['topic'], ZH, 13.4, dark, 'center')
        toc_link(c, book['slug'], x - 73, y - 46, x + 73, y + 155)
    c.showPage()


def jacket(c, book, combined):
    level = book['level']
    label, age, dark, light = LEVELS[level - 1]
    name = book['slug']
    book_base(c)
    destination(c, name, book['title'], 1 if combined else 0)
    box(c, 0, 0, 345, HEIGHT, 0, light)
    box(c, 56, 66, 364, 456, 12, '#D9D5C9')
    draw_image(c, PAGES / name / 'cover.webp', 50, 71, 364, 456, 11, cover=True)
    logo(c, 471, 497)
    put(c, 794, 498, 'Nº ' + str(book['n']).zfill(2), BOLD, 14, dark, 'right')
    if combined:
        toc_link(c, 'shelf-' + str(level), 469, 486, 609, 532)
    fs = min(41.5, 326 / len(book['title']))
    put(c, 470, 394, book['title'], DISPLAY, fs, INK)
    en_size = min(19, 324 / width(book['en'], BOLD, 1))
    put(c, 473, 353, book['en'], BOLD, en_size, dark)
    rule(c, 473, 308, 517, FOX, 3.5)
    rows = wrap_cn(book['blurb'], 20, 309)
    text_cn(c, rows, 475, 258, ZH, 20, 33, SOFT, max_w=309)
    level_label(c, book, 472, 86)
    put(c, 791, 95, book['topic'], ZH, 16, dark, 'right')
    c.showPage()


def passage(c, b, idx, combined):
    level = b['level']
    label, age, dark, light = LEVELS[level - 1]
    n, total = idx + 1, len(b['pages'])
    text, en, target, gloss, _ = b['pages'][idx]
    key = b['slug']
    book_base(c)
    logo(c, 37, 544)
    if combined:
        toc_link(c, 'shelf-' + str(level), 32, 532, 196, 579)
    put(c, WIDTH - 40, 548, b['title'], ZH, 18, SOFT, 'right')
    rule(c, 37, 520, WIDTH - 37)
    # Illustration and text are both placed inside the physical print margin.
    draw_image(c, PAGES / key / ('page-' + str(n) + '.webp'), 35, 185, 376, 280, 10, cover=True)
    question = b['discoveries'][idx][0]
    box(c, 35, 136, 62, 27, 12, light)
    put(c, 66, 144.5, '找一找', ZH, 14, dark, 'center')
    q_size = min([19, 18, 17.5, 17, 17][level - 1], 302 / width(question, ZH, 1))
    assert q_size >= 15
    assert put(c, 109, 143, question, ZH, q_size, INK) <= 411.1
    avail, x = 359, 446
    syllables = PINYIN[key][idx].split(' ')
    size = [29, 26, 23, 21, 20][level - 1]
    while size >= 14:
        e_size = size * .76
        cn_lead, en_lead = size * 1.99, e_size * 1.58
        cn_lines = wrap_cn(text, size, avail - 4, syllables)
        en_lines = wrap_en(en, target, e_size, avail)
        cn_height = cn_lead * (len(cn_lines) - 1) + size * 1.7
        en_height = en_lead * (len(en_lines) - 1) + e_size * 1.18
        height = cn_height + en_height + 38
        if height <= 377:
            break
        size -= .25
    assert size >= 14, (b['title'], n, height)
    top = 300 + height / 2 + 8
    text_cn(c, cn_lines, x, top - 1.46 * size, ZH, size, cn_lead, max_w=avail)
    y = top - cn_height - 38 - e_size * .85
    for row in en_lines:
        at = x
        for word, face, w in row:
            put(c, at, y, word, face, e_size, dark if face == BOLD else SOFT)
            at += w + width(' ', LATIN, e_size)
        assert at - width(' ', LATIN, e_size) < WIDTH - 34
        y -= en_lead
    assert y + en_lead > 104
    rule(c, 37, 81, WIDTH - 37)
    word_end = put(c, 39, 40, target, BOLD, 16.5, dark)
    put(c, word_end + 21, 41, gloss, ZH, 17.5, INK)
    for i in range(total):
        c.setFillColor(HexColor(dark if i == idx else '#D7DED7'))
        c.circle(410 + (i - (total - 1) / 2) * 15, 46, 4 if i == idx else 2.7, fill=1, stroke=0)
    put(c, WIDTH - 40, 40, str(n) + '   /   ' + str(total), BOLD, 14, dark, 'right')
    c.showPage()


def reflection(c, book, combined):
    book_base(c)
    name, question = book['title'], book['quiz']
    q, options, correct, explain = question
    level = book['level']
    label, age, dark, light = LEVELS[level - 1]
    logo(c, 37, 544)
    put(c, WIDTH - 40, 548, name, ZH, 18, SOFT, 'right')
    rule(c, 37, 520, WIDTH - 37)
    put(c, 40, 462, '读后想一想', DISPLAY, 30, dark)
    qrows = wrap_cn(q, 21, 436)
    text_cn(c, qrows, 40, 409, ZH, 21, 33, max_w=436)
    y = 322
    for i, item in enumerate(options):
        box(c, 41, y - 7, 27, 27, 13.5, light)
        put(c, 54, y + .5, 'ABC'[i], BOLD, 12.8, dark, 'center')
        text_cn(c, wrap_cn(item, 16, 401), 82, y, ZH, 16, 24, INK, max_w=401)
        y -= 49
    rule(c, 42, 175, 473, '#DBE2D9')
    put(c, 41, 141, '参考答案  ' + 'ABC'[correct], ZH, 16, dark)
    text_cn(c, wrap_cn(explain, 15.5, 429), 42, 109, ZH, 15.5, 24, SOFT, max_w=429)
    box(c, 515, 80, 284, 401, 17, light)
    put(c, 541, 434, '故事里的词', DISPLAY, 22, dark)
    dy = 305 / (len(book['pages']) - 1)
    for i, page in enumerate(book['pages']):
        word, gloss = page[2:4]
        at = 388 - i * dy * .9
        put(c, 542, at, word, BOLD, 15.2, dark)
        put(c, 771, at, gloss, ZH, 15.7, INK, 'right')
        assert width(word, BOLD, 15.2) + width(gloss, ZH, 15.7) < 220
    if combined:
        put(c, 798, 33, '返回分级书架', ZH, 15, dark, 'right')
        toc_link(c, 'shelf-' + str(level), 678, 24, 805, 59)
        toc_link(c, 'shelf-' + str(level), 33, 533, 194, 578)
    c.showPage()


def create_pdf(target, books, collection):
    c = Canvas(str(target), pagesize=(WIDTH, HEIGHT), pageCompression=1, invariant=1)
    c.setTitle('小狐绘本馆 · 50 本双语绘本' if collection else books[0]['title'] + ' · ' + books[0]['en'])
    c.setAuthor('小狐绘本馆 · PaperStage')
    if collection:
        front(c)
        for i in range(5):
            shelf(c, i + 1, [b for b in books if b['level'] == i + 1])
    for b in books:
        if collection and (b['n'] - 1) % 10 == 0:
            name, age, _, _ = LEVELS[b['level'] - 1]
            c.addOutlineEntry(name + ' · ' + age, 'shelf-' + str(b['level']), level=0, closed=False)
        jacket(c, b, collection)
        for idx in range(len(b['pages'])):
            passage(c, b, idx, collection)
        reflection(c, b, collection)
    c.save()


def check_pdf(target, books, collection):
    def plain(s):
        return re.sub(r'\s+', '', s)

    reader = PdfReader(target)
    doc = fitz.open(target)
    expected = (6 if collection else 0) + sum(len(b['pages']) + 2 for b in books)
    assert len(reader.pages) == len(doc) == expected
    offset = 6 if collection else 0
    if collection:
        page_by_ref = {p.indirect_reference.idnum: i for i, p in enumerate(reader.pages)}

        def destinations(i):
            return [page_by_ref[a.get_object()['/Dest'][0].idnum] for a in reader.pages[i].get('/Annots', [])]

        assert destinations(0) == [1, 2, 3, 4, 5]
        toc = doc.get_toc()
        assert len(toc) == 56
        first = 6
        for level in range(1, 6):
            rows = [b for b in books if b['level'] == level]
            group = 1 + (level - 1) * 11
            assert toc[group][0] == 1 and toc[group][2] == level + 1
            links = [0]
            for j, b in enumerate(rows):
                links.append(first)
                assert toc[group + j + 1] == [2, b['title'], first + 1]
                for k in range(len(b['pages']) + 2):
                    assert destinations(first + k) == [level] * (2 if k == len(b['pages']) + 1 else 1)
                first += len(b['pages']) + 2
            assert destinations(level) == links
    for book in books:
        count = len(book['pages'])
        name = book['title']
        for relative in range(count + 2):
            page = doc[offset + relative]
            text = plain(page.get_text())
            assert plain(name) in text and '\ufffd' not in text, (name, relative)
            pix = page.get_pixmap(matrix=fitz.Matrix(.45, .45), alpha=False)
            assert pix.width > 370 and pix.height > 260
            assert min(pix.samples) < 85
            blocks = page.get_text('blocks')
            assert all(-1 < b[0] < b[2] < WIDTH + 2 and -1 < b[1] < b[3] < HEIGHT + 2 for b in blocks)
            if relative == 0:
                assert len(page.get_images()) >= 2 and plain(book['en']) in text
            elif relative <= count:
                assert len(page.get_images()) >= 2
                zh, en, word, gloss, _ = book['pages'][relative - 1]
                question = book['discoveries'][relative - 1][0]
                assert '找一找' in text and plain(question) in text, (name, relative, question)
                assert plain(en) in text and plain(gloss) in text, (name, relative, en)
                han = ''.join(HAN.findall(text))
                assert ''.join(HAN.findall(zh)) in han, (name, relative, zh)
                latin = ''.join(re.findall('[A-Za-z\u00C0-\u024f\u1e00-\u1eff]', text))
                syllables = plain(PINYIN[book['slug']][relative - 1])
                assert syllables in latin, (name, relative, syllables)
                assert len(page.get_links()) == (1 if collection else 0)
            else:
                for phrase in [book['quiz'][0], *book['quiz'][1], book['quiz'][3]]:
                    assert ''.join(HAN.findall(phrase)) in ''.join(HAN.findall(text)), (name, phrase)
                assert all(plain(p[2]) in text for p in book['pages'])
        offset += count + 2
    doc.close()
    return expected


def verify_edition(output):
    """Read back the exported books, including the actual files in the archive."""
    books = load_books()
    archive = output / 'LittleFox-50-PDFs.zip'
    collection = output / 'LittleFox-Collection.pdf'
    pages = check_pdf(collection, books, True)
    assert pages == 466
    proof = {'collection': sha256(collection.read_bytes()).hexdigest(), 'pages': pages,
             'archive': sha256(archive.read_bytes()).hexdigest(), 'books': {}}
    first = 7
    with ZipFile(archive) as z:
        assert len(z.namelist()) == 50 and z.testzip() is None
        for book in books:
            level = book['level']
            folder = 'L' + str(level) + ' ' + LEVELS[level - 1][0]
            path = folder + '/' + str(book['n']).zfill(2) + ' ' + book['title'] + '.pdf'
            data = z.read(path)
            assert data == (output / path).read_bytes()
            checked = check_pdf(output / path, [book], False)
            proof['books'][book['slug']] = {
                'questions': len(book['discoveries']),
                'pages': checked, 'first': first, 'path': path, 'sha256': sha256(data).hexdigest(),
            }
            first += checked
    assert first == pages + 1
    (output / 'print-checks.json').write_text(json.dumps(proof, ensure_ascii=False, indent=2) + '\n')
    print('PASS · 50 archived books and 466 collection pages')


def main():
    parser = ArgumentParser()
    parser.add_argument('--out', type=Path, default=ROOT / 'dist' / 'print')
    parser.add_argument('--fonts', type=Path)
    parser.add_argument('--verify-only', action='store_true')
    parser.add_argument('--sample', action='store_true')
    parser.add_argument('--collection-only', action='store_true')
    args = parser.parse_args()
    output = args.out
    if args.verify_only:
        return verify_edition(output)
    if not args.fonts:
        parser.error('--fonts is required to typeset the edition')
    fonts(args.fonts)
    output.mkdir(exist_ok=True, parents=True)
    all_books = load_books()
    books = [all_books[i] for i in [0, 5, 16, 20, 30, 40, 42, 46, 49]] if args.sample else all_books
    results = []
    if not args.collection_only:
        for book in books:
            label = LEVELS[book['level'] - 1][0]
            folder = output / ('L' + str(book['level']) + ' ' + label)
            folder.mkdir(exist_ok=True)
            path = folder / (str(book['n']).zfill(2) + ' ' + book['title'] + '.pdf')
            create_pdf(path, [book], False)
            pages = check_pdf(path, [book], False)
            results.append((path, pages, book['slug']))
            print(book['title'], pages, 'PASS', flush=True)
    if args.sample:
        return
    if results:
        archive = output / 'LittleFox-50-PDFs.zip'
        with ZipFile(archive, 'w', ZIP_DEFLATED, compresslevel=6) as z:
            for path, _, _ in results:
                z.write(path, str(path.relative_to(output)))
        with ZipFile(archive) as z:
            assert len(z.namelist()) == 50 and z.testzip() is None
        (output / 'checks.json').write_text(json.dumps({slug: n for _, n, slug in results}, indent=2))
    target = output / 'LittleFox-Collection.pdf'
    create_pdf(target, books, True)
    print(target.name, check_pdf(target, books, True), 'PASS')


if __name__ == '__main__':
    main()
