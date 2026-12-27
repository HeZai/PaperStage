"""Five complete stories with a linked shelf and a short family reading guide."""
from argparse import ArgumentParser
from io import BytesIO
from pathlib import Path

import pymupdf
from pypdf import PdfReader

from picture_books import (
    DISPLAY, HEIGHT, INK, LEVELS, LIB, PAGES, ROOT, SOFT, WIDTH, ZH, Canvas,
    book_base, box, destination, draw_image, fonts, jacket, load_books, logo,
    passage, put, reflection, rule, toc_link, width,
)

# One story from each shelf, chosen to offer five different kinds of play.
PICKS = {
    'bear-borrows-the-moon': (
        '摇一摇', '两手捧成一只小碗，一起轻轻走。碗里的月亮是不是也在摇呀？',
        '把“晚安，小兔”里的小兔换成孩子的名字，再悄悄说一遍。'),
    'tiger-cubs-lion-dance': (
        '听鼓点', '一人当狮头，一人当狮尾。坐在一起，听到“咚”就低头，听到“锵”就抬头。',
        '轮到你敲鼓了。想让狮子打个喷嚏，你会敲出什么节奏？'),
    'fox-above-the-clouds': (
        '猜一猜', '读到第 4 页时，先别往后翻。听到那声“哞”，你觉得船底下有什么？',
        '挑一件屋里的东西，只露出一小角。换个方向看，它又像什么？'),
    'goodbye-orchestra': (
        '听十秒', '闭上眼，安静十秒。你和身边的人听到的第一种声音一样吗？',
        '如果只能寄一种声音给远方的朋友，你想让他听见什么？学给对方听听。'),
    'city-of-swifts': (
        '画地图', '隔着窗找一处鸟儿常来的地方，画下它的轮廓。每天观察一次，记下日期。',
        '给飞过、停留、钻进去各画一个符号。哪次观察让你改变了最初的猜想？'),
}


def cover(c, books):
    book_base(c)
    destination(c, 'home', '今晚，想读哪一本？', 0)
    for b in books:
        # Reuse the collection's navigation, but this edition has a single shelf.
        c.bookmarkPage('shelf-' + str(b['level']))
    draw_image(c, LIB / 'bear-borrows-the-moon.webp', 0, 327, WIDTH, 268, cover=True)
    put(c, 48, 526, '小狐绘本馆', DISPLAY, 24, '#FFDC90')
    put(c, 45, 451, '今晚，想读哪一本？', DISPLAY, 43, '#FFFCEE')
    put(c, 48, 409, '五个年龄段，五个双语故事', ZH, 19, '#FFEAC4')
    put(c, 42, 291, '点封面读故事', ZH, 17, INK)
    put(c, 799, 291, '读完一起玩  ›', ZH, 16, '#15665A', 'right')
    toc_link(c, 'games', 650, 274, 808, 318)
    for i, b in enumerate(books):
        _, age, dark, light = LEVELS[i]
        x = 111 + 155 * i
        box(c, x - 58, 105, 123, 155, 7, '#E5DFCF')
        draw_image(c, PAGES / b['slug'] / 'cover.webp', x - 61, 108, 122, 153, 6, True)
        put(c, x, 79, b['title'], ZH, 18.5, INK, 'center')
        box(c, x - 68, 30, 136, 32, 16, light)
        put(c, x, 41, age + '  ' + b['topic'], ZH, 13, dark, 'center')
        toc_link(c, b['slug'], x - 72, 25, x + 72, 267)
    c.showPage()


def play(c, books):
    book_base(c)
    destination(c, 'games', '合上书，再玩一会儿', 0)
    logo(c, 40, 545)
    toc_link(c, 'home', 36, 530, 198, 582)
    put(c, 420, 541, '合上书，再玩一会儿', DISPLAY, 27, '#1D554F', 'center')
    put(c, 798, 545, '点封面回到故事', ZH, 14, SOFT, 'right')
    rule(c, 43, 519, 799)
    for i, b in enumerate(books):
        _, age, dark, light = LEVELS[i]
        y = 454 - 94 * i
        box(c, 40, y - 35, 762, 82, 10, light)
        draw_image(c, PAGES / b['slug'] / 'cover.webp', 48, y - 29, 56, 70, 4, True)
        toc_link(c, b['slug'], 40, y - 35, 222, y + 47)
        activity, first, second = PICKS[b['slug']]
        put(c, 125, y + 10, activity, DISPLAY, 23, dark)
        put(c, 126, y - 15, age, ZH, 14, dark)
        for dy, sentence in [(14, first), (-13, second)]:
            size = min(16, 559 / width(sentence, ZH, 1))
            assert size >= 14.2
            put(c, 225, y + dy, sentence, ZH, size, INK)
    put(c, 43, 17, '点左上角小狐图标返回书架。', ZH, 12, SOFT)
    c.showPage()


def verify(data, books):
    reader = PdfReader(BytesIO(data))
    to_page = {p.indirect_reference.idnum: i for i, p in enumerate(reader.pages)}

    def links(i):
        return [to_page[x.get_object()['/Dest'][0].idnum] for x in reader.pages[i]['/Annots']]

    with pymupdf.open(stream=data, filetype='pdf') as doc:
        starts = []
        first = 1
        toc = doc.get_toc()
        assert len(doc) == len(reader.pages) == 48 and len(toc) == 7
        for i, book in enumerate(books):
            starts.append(first)
            assert toc[i + 1] == [2, book['title'], first + 1]
            assert book['title'] in doc[0].get_text()
            for text in PICKS[book['slug']]:
                assert text in doc[-1].get_text()
            count = len(book['pages'])
            for j in range(count + 2):
                page = doc[first + j]
                assert book['title'] in page.get_text()
                assert links(first + j) == [0] * (1 + int(j == count + 1))
                if 0 < j <= count:
                    text = ''.join(page.get_text().split())
                    assert ''.join(book['pages'][j - 1][1].split()) in text
                    assert book['discoveries'][j - 1][0] in text and len(page.get_images()) == 2
                if j == count + 1:
                    assert '参考答案' in page.get_text() and '故事里的词' in page.get_text()
            first += count + 2
        assert first == len(doc) - 1
        assert links(0) == [first, *starts] and links(first) == [0, *starts]
        for p in doc:
            assert all(-1 < x0 < x1 < WIDTH + 1 and -1 < y0 < y1 < HEIGHT + 1
                       for x0, y0, x1, y1, *_ in p.get_text('blocks'))
            assert min(p.get_pixmap(matrix=pymupdf.Matrix(.45, .45)).samples) < 75


def main():
    parser = ArgumentParser()
    parser.add_argument('--fonts', type=Path, required=True)
    parser.add_argument('--out', type=Path, default=ROOT / 'dist/LittleFox-Sampler.pdf')
    args = parser.parse_args()
    fonts(args.fonts)
    books = [b for b in load_books() if b['slug'] in PICKS]
    assert [b['level'] for b in books] == [1, 2, 3, 4, 5]
    stream = BytesIO()
    c = Canvas(stream, pagesize=(WIDTH, HEIGHT), pageCompression=1, invariant=1)
    c.setTitle('小狐绘本馆 · 今晚，想读哪一本？')
    c.setAuthor('小狐绘本馆 · PaperStage')
    cover(c, books)
    for b in books:
        jacket(c, b, True)
        for i in range(len(b['pages'])):
            passage(c, b, i, True)
        reflection(c, b, True)
    play(c, books)
    c.save()
    data = stream.getvalue()
    verify(data, books)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(data)
    print('Verified 5 complete stories, 36 story pages and 5 family activities in', args.out)


if __name__ == '__main__':
    main()
