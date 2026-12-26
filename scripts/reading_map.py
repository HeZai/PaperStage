"""Printable, fillable age-by-topic reading tracker indexed to the collected edition."""
from argparse import ArgumentParser
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path

from PIL import Image
from pypdf import PdfReader
import pymupdf
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader

from picture_books import (
    BOLD, DISPLAY, HEIGHT, INK, LEVELS, LIB, ROOT, SOFT, WIDTH, ZH, Canvas,
    box, draw_image, fonts, load_books, put, rule, width,
)

TOPICS = ('自然科学', '奇幻想象', '情绪成长', '生活认知', '探索冒险', '友情与爱', '人文艺术')


def icon(c, sheet, n, x, y, size):
    c.saveState()
    path = c.beginPath()
    path.rect(x, y, size, size)
    c.clipPath(path, stroke=0)
    c.drawImage(sheet, x - n % 4 * size, y - (1 - n // 4) * size, size * 4, size * 2, mask='auto')
    c.restoreState()


def title_cell(c, b, x, y, dark):
    color = HexColor(dark)
    c.acroForm.checkbox(
        x=x + 7, y=y - 5.9, size=11.8, name=b['slug'], tooltip=b['title'],
        fieldFlags='', buttonStyle='check', checked=False, shape='square', borderWidth=.9,
        fillColor=HexColor('#FFFFFF'), borderColor=HexColor('#829F94'), textColor=color,
    )
    space = 129.5 - 23 - 6.5 - width(str(b['first']), BOLD, 9.1)
    font_size = min(13.7, space / width(b['title'], ZH, 1))
    put(c, x + 23, y - .34 * font_size, b['title'], ZH, font_size)
    put(c, x + 129.5, y - 3.4, str(b['first']), BOLD, 9.1, dark, 'right')


def draw(books):
    stream = BytesIO()
    c = Canvas(stream, pagesize=(WIDTH, HEIGHT), pageCompression=1, invariant=1)
    c.setTitle('小狐绘本馆 · 我的绘本地图')
    c.setAuthor('小狐绘本馆 · PaperStage')
    c.setFillColor(HexColor('#FFFDF8'))
    c.rect(0, 0, WIDTH, HEIGHT, fill=1, stroke=0)
    draw_image(c, LIB / 'fox.webp', 27, 531, 46, 46)
    put(c, 84, 545, '我的绘本地图', DISPLAY, 28, '#18564D')
    put(c, 276, 546, '选一列年龄，沿着喜欢的主题找故事。读完一本，打一个勾！', ZH, 13.4, SOFT)
    put(c, 679, 546, '小读者', ZH, 14, INK)
    rule(c, 730, 543, 812, '#94ADA1', 1)
    box(c, 26, 478, 81, 42, 9, '#F1EEE3')
    put(c, 66, 494, '主题', ZH, 16, SOFT, 'center')
    for i, (name, age, dark, light) in enumerate(LEVELS):
        x = 112 + 141.5 * i
        box(c, x, 478, 136.5, 42, 9, light)
        put(c, x + 68.25, 502, name, DISPLAY, 17.5, dark, 'center')
        put(c, x + 68.25, 485, age, ZH, 12.5, dark, 'center')

    # The web shelf uses a single 4 by 2 icon atlas. Keep its transparent background.
    with Image.open(LIB / 'topics.webp') as source:
        sheet = ImageReader(source.convert('RGBA'))
    seen = []
    for row, topic in enumerate(TOPICS):
        y = 445 - 58.2 * row
        box(c, 26, y - 26.8, 81, 53.6, 7, '#F6F4EB')
        icon(c, sheet, row + 1, 53, y - 3, 27)
        put(c, 66.5, y - 19, topic, ZH, 13, INK, 'center')
        for i, (_, _, dark, light) in enumerate(LEVELS):
            x = 112 + 141.5 * i
            group = [b for b in books if b['level'] == i + 1 and b['topic'] == topic]
            assert 1 <= len(group) <= 2
            c.setStrokeColor(HexColor('#D8E0DB'))
            c.setFillColor(HexColor('#FFFFFF'))
            c.setLineWidth(.8)
            c.roundRect(x, y - 26.8, 136.5, 53.6, 7, fill=1, stroke=1)
            if len(group) == 2:
                rule(c, x + 6, y, x + 130.5, '#E9EDE8', .7)
            for j, b in enumerate(group):
                title_cell(c, b, x, y if len(group) == 1 else y + 13.3 - 26.6 * j, dark)
                seen.append(b['slug'])
    assert len(set(seen)) == len(seen) == 50
    rule(c, 26, 53, 815, '#C8D8CC')
    put(c, 28, 27, '彩色数字是合订本页码。可在支持表单的 PDF 阅读器中勾选并保存，也可以打印填写。', ZH, 12.3, SOFT)
    put(c, 635, 26, '我读完了', ZH, 14.5, INK)
    rule(c, 701, 24, 746, '#94ADA1', 1)
    put(c, 755, 26, '/ 50 本', ZH, 15, '#156E5F')
    c.showPage()
    c.save()
    return stream.getvalue()


def verify(data, books):
    fields = PdfReader(BytesIO(data)).get_fields()
    assert len(fields) == len(books)
    doc = pymupdf.open(stream=data, filetype='pdf')
    assert len(doc) == 1
    page = doc[0]
    text = page.get_text()
    printed = [pymupdf.Rect(word[:4]) for word in page.get_text('words')]
    spans = [span for block in page.get_text('dict')['blocks'] if block['type'] == 0
             for line in block['lines'] for span in line['spans']]
    numbers = {int(s['text']): s['bbox'] for s in spans if s['text'].isdigit()}
    assert len(numbers) == 50
    boxes = []
    labels = set()
    for item in page.widgets():
        assert item.field_type == pymupdf.PDF_WIDGET_TYPE_CHECKBOX and item.field_value == 'Off'
        assert all(not item.rect.intersects(other) for other in boxes)
        boxes.append(item.rect)
        labels.add(item.field_label)
        item.field_value = item.on_state()
        item.update()
    assert len(boxes) == 50
    assert all(not word.intersects(rect) for word in printed for rect in boxes)
    for b in books:
        assert b['title'] in text and b['title'] in labels
        assert b['slug'] in fields and b['first'] in numbers
        left = next(s['bbox'] for s in spans if s['text'] == b['title'])
        right = numbers[b['first']]
        assert 6 <= right[0] - left[2] < 100 and abs(right[1] - left[1]) < 6
    checked = pymupdf.open(stream=doc.tobytes(), filetype='pdf')
    widgets = list(checked[0].widgets())
    assert len(widgets) == 50 and all(w.field_value == 'Yes' for w in widgets)
    doc.close()
    checked.close()


def main():
    parser = ArgumentParser()
    parser.add_argument('--fonts', type=Path, required=True)
    parser.add_argument('--print-dir', type=Path, default=ROOT / 'dist/print')
    parser.add_argument('--out', type=Path, default=ROOT / 'dist/LittleFox-Map.pdf')
    args = parser.parse_args()
    fonts(args.fonts)
    books = load_books()
    printed = json.loads((args.print_dir / 'print-checks.json').read_text(encoding='utf8'))
    collection = args.print_dir / 'LittleFox-Collection.pdf'
    assert sha256(collection.read_bytes()).hexdigest() == printed['collection']
    with pymupdf.open(collection) as doc:
        for b in books:
            b['first'] = printed['books'][b['slug']]['first']
            assert b['title'] in doc[b['first'] - 1].get_text()
    data = draw(books)
    verify(data, books)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(data)
    print('Verified 35 cells, 50 titles, 50 page references and 50 fillable checkboxes in', args.out)


if __name__ == '__main__':
    main()
