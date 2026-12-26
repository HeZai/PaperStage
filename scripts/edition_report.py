"""Join web, PWA, autoplay, offline, PDF and EPUB checks in a printable index."""
import json
from argparse import ArgumentParser
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import pymupdf
from pypdf import PdfReader

from picture_books import (
    BOLD, DISPLAY, HEIGHT, INK, LATIN, LEVELS, LIB, PAGES, ROOT, SOFT, WIDTH, ZH, Canvas,
    book_base, box, draw_image, fonts, load_books, logo, put, rule, toc_link,
)


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def json_file(path):
    return json.loads(path.read_text(encoding='utf8'))


def check_sound(data, embedded):
    assert data['release'] == {
        'books': 50, 'embedded': embedded, 'demo': False, 'stageLinkOpensLibrary': True,
    }
    assert set(data['scores']) == {'moonlight', 'garden', 'sky', 'workshop', 'harbor'}
    assert set(data['effects']) == {'open', 'page', 'back', 'heart', 'success', 'finish'}
    for loop, group in [(True, 'scores'), (False, 'effects')]:
        for clip in data[group].values():
            assert clip['rms'] > .002 and clip['durationMs'] > 0 and clip['loop'] is loop
            if loop:
                assert 0 < clip['loopStartMs'] < clip['loopEndMs'] == clip['durationMs'] == 48000
    for context in ['shelf', 'reader']:
        button = data['controls'][context]['trigger']
        assert min(button['width'], button['height']) >= 44
    assert data['mutedStarts'] == 0 and data['persisted'] == {'music': True, 'effects': False}
    speech = data['narration']
    assert speech['rms'] > .002 and speech['before'] > speech['during'] < speech['after']
    for context, mode in [('chinese', 'zh'), ('sharedReading', 'both')]:
        result = data[context]
        assert result['speechStarts'] == result['speaking'] == 0
        assert result['language'] == mode and result['effects'] == ['page']
    assert data['sharedReading']['word']['rms'] > .002


def verify_epubs(folder, books):
    meta = json_file(folder / 'epub-checks.json')
    archive = folder / 'LittleFox-50-EPUBs.zip'
    assert digest(archive) == meta['archive'] and archive.stat().st_size == meta['bytes']
    assert set(meta['books']) == {b['slug'] for b in books}
    with ZipFile(archive) as z:
        assert len(z.namelist()) == len(books) and z.testzip() is None
        for b in books:
            row = meta['books'][b['slug']]
            assert sha256(z.read(row['path'])).hexdigest() == row['sha256']
            assert row['title'] == b['title'] and row['pages'] == row['words'] == row['questions'] == len(b['pages'])
            assert row['images'] == row['pages'] + 1 and row['narratedPages'] == b['spoken']
            assert row['epubcheck'] == {'checkerVersion': '5.4.0', 'nError': 0, 'nWarning': 0, 'nFatal': 0}
            if b['spoken']:
                assert row['audio']['pcmPrefixMatches'] and row['durationMs'] > 0
            else:
                assert 'audio' not in row and row['durationMs'] == 0


def verify_app(folder, standalone):
    web = ROOT / 'apps/web/dist'
    worker = digest(web / 'sw.js')
    size = json_file(folder / 'size-checks.json')
    pwa = json_file(folder / 'pwa-checks.json')
    updates = json_file(folder / 'pwa-update-checks.json')
    assert pwa['browser'] == updates['browser'] == standalone['browser']
    assert pwa['serviceWorkerSha256'] == updates['serviceWorkerSha256'] == worker
    assert pwa['cache'] == updates['cache']
    assert pwa['cache']['bytes'] == size['cache']['bytes']
    assert pwa['cache']['files'] == size['cache']['files'] == size['total']['files'] - 1
    assert size['mediaIdentical'] == 499 and size['groups']['initial']['gzip'] <= size['budgets']['initialGzip']
    assert {e['path']: e['sha256'] for e in size['details']} == {
        '/' + p.relative_to(web).as_posix(): digest(p) for p in web.rglob('*') if p.is_file()
    }
    assert not updates['installability']['errors'] and pwa['manifest']['display'] == 'standalone'
    assert updates['localStart'] == {'online': False, 'pausedShelf': 50, 'saved': 50, 'files': 559}
    assert updates['pause']['openedOffline'] and updates['corruption']['readable'] == 49
    assert updates['quota']['restored'] == pwa['cache']['files']
    assert updates['upgrade']['failedKeptOriginal'] and updates['upgrade']['unchangedBookRequests'] == 0
    assert updates['upgrade']['oldClientsUnchanged'] and updates['upgrade']['unusedKeyRemoved']
    paused = updates['pausedUpgrade']
    assert 0 < paused['saved'] < 50 and paused['paused'] and paused['unchangedBookRequests'] == 0
    assert updates['slowOpen'] == ['manifest', 'reader'] and len(updates['interruptions']) == 2
    assert paused['foreground'].endswith('/page-2.webp')
    assert updates['readerChunkRecovery'] and updates['firstVisitIntegrity'] == ['catalog', 'book']
    assert len(pwa['soundClips']) == 11 and all(c['durationMs'] > 0 for c in pwa['soundClips'])
    dates = [pwa['verifiedAt'], updates['verifiedAt'], size['verifiedAt']]
    for file, sha in [('three', worker), ('three-offline', standalone['sha256'])]:
        three = json_file(folder / (file + '-checks.json'))
        dates.append(three['verifiedAt'])
        assert three['sha256'] == sha and three['browser'] == pwa['browser']
        assert [(r['mode'], r['engine']) for r in three['results']] == [
            ('three', 'three'), ('blocked', 'canvas'), ('limited', 'canvas'),
        ]
        mesh = three['results'][0]
        assert mesh['maxDepth'] > 300 and mesh['triangles'] == 768 and mesh['contextLossFallback']
        assert all(all(row[k] for k in ['forward', 'reverse', 'rapid', 'portrait', 'reducedMotion'])
                   for row in three['results'])
    assert len(pwa['results']) == 50
    library = json_file(folder / 'three-library-checks.json')
    dates.append(library['verifiedAt'])
    assert library['serviceWorkerSha256'] == worker and library['browser'] == pwa['browser']
    assert library['offline'] and library['pinyin'] and library['cache'] == pwa['cache']
    assert library['viewport'] == {'width': 1366, 'height': 960} and library['triangles'] == 768
    assert library['turns'] == 620 and library['faces'] == 1240 and len(library['results']) == 50
    ready = {row['slug']: row for row in pwa['results']}
    assert set(ready) == {row['slug'] for row in library['results']}
    turns = 0
    for i, row in enumerate(library['results'], 1):
        source = ready[row['slug']]
        assert row['bookSha256'] == source['bookSha256'] and row['pages'] == source['pages']
        assert [t['target'] for t in row['forward']] == list(range(2, row['pages'] + 1))
        assert [t['target'] for t in row['reverse']] == list(range(row['pages'] - 1, 0, -1))
        for flip in row['forward'] + row['reverse']:
            assert flip['depth'] >= 300 and flip['draws'] >= 3 and max(flip['front'], flip['back']) <= 9
            turns += 1
        ctx = row['lifetime']
        assert ctx['contexts'] == i and ctx['projection'] and ctx['lost'] and not ctx['errors']
        for kind, count in [('Program', i), ('Buffer', 4 * i), ('Shader', 2 * i), ('Texture', 2 * turns)]:
            assert ctx['resources'][kind] == {'created': count, 'deleted': count}
    assert turns == library['turns']
    return ready, max(dates)


def verify(args, books):
    standalone = json_file(args.offline / 'offline-checks.json')
    pwa, app_date = verify_app(args.offline.parent, standalone)
    shelf = json_file(args.offline.parent / 'shelf-checks.json')
    sound = json_file(args.offline.parent / 'sound-checks.json')
    assert sound['browser'] == shelf['browser'] == standalone['browser'] and len(shelf['results']) == 2
    check_sound(sound, False)
    check_sound(standalone['sound'], True)
    groups = {}
    for book in books:
        groups.setdefault((book['level'], book['topic']), set()).add(book['slug'])
    assert len(groups) == 35
    for row, (w, h) in zip(shelf['results'], [(1024, 768), (360, 740)]):
        assert row['viewport'] == {'width': w, 'height': h}
        assert row['searches'] == 200 and row['grades'] == 6 and row['reset'] and row['restore']
        assert len(row['links']) == 35 and sum(len(link['slugs']) for link in row['links']) == 50
        assert {(item['level'], item['topic']): set(item['slugs']) for item in row['links']} == groups
    words = json_file(args.offline.parent / 'word-checks.json')
    timed = json_file(args.offline.parent / 'landscape-checks.json')
    autoplay = json_file(args.offline.parent / 'autoplay-checks.json')
    keyboard = json_file(args.offline.parent / 'keyboard-checks.json')
    assert keyboard['browser'] == standalone['browser'] and len(keyboard['trips']) == 100
    trips = {}
    for trip in keyboard['trips']:
        viewport = trip['viewport']
        key = (trip['slug'], viewport['width'], viewport['height'])
        assert key not in trips
        assert all(trip[field] for field in ['search', 'picture', 'word', 'quiz', 'returnedToResult', 'modalFocusRestored'])
        assert trip['keys'] > trip['pages']
        trips[key] = trip
    assert autoplay['browser'] == standalone['browser'] and len(autoplay['results']) == 50
    continuous = {r['slug']: r for r in autoplay['results']}
    assert set(continuous) == {b['slug'] for b in books}
    assert sum(len(r['pages']) for r in continuous.values()) == autoplay['pages'] == 360
    assert sum(r['narrated'] for r in continuous.values()) == autoplay['narration'] == 354
    dimensions = [(667, 375), (568, 320), (844, 390), (390, 844), (320, 640), (568, 240)]
    assert timed['browser'] == standalone['browser'] and len(timed['results']) == len(dimensions)
    for i, (row, (w, h)) in enumerate(zip(timed['results'], dimensions)):
        assert row['viewport'] == {'width': w, 'height': h}
        assert row['books'] == (50 if not i else 3) and row['pages'] == (360 if not i else 6)
    assert timed['results'][0]['turns'] == 2 and timed['results'][-1]['followed']
    assert [r['language'] for r in timed['scroll']] == ['both', 'zh', 'en']
    for row in timed['scroll']:
        assert row['initialY'] >= 22 and row['calls'] == (0 if row['language'] == 'zh' else 3)
        assert row['resumed'] and row['pictureFound'] and row['nextPageFollowed']
    assert all(row['extraSearches'] == 87 and row['titleOrder'] for row in shelf['results'])
    assert words['viewport'] == {'width': 320, 'height': 640} and words['browser'] == standalone['browser']
    button_checks = {entry['slug']: entry for entry in words['results']}
    assert digest(args.offline / 'index.html') == standalone['sha256']
    offline = {r['slug']: r for r in standalone['results']}
    printed = json_file(args.print_dir / 'print-checks.json')
    archive = args.print_dir / 'LittleFox-50-PDFs.zip'
    assert digest(args.print_dir / 'LittleFox-Collection.pdf') == printed['collection']
    assert digest(archive) == printed['archive'] and printed['pages'] == 466
    assert set(printed['books']) == set(pwa) == set(offline) == set(button_checks) == {b['slug'] for b in books}
    assert len(words['results']) == len(standalone['results']) == 50
    first = 7
    dates = set()
    with ZipFile(archive) as z:
        assert len(z.namelist()) == 50 and z.testzip() is None
        for b in books:
            key, count = b['slug'], len(b['pages'])
            folder = PAGES / key
            web = json_file(folder / 'verification-report.json')
            assert web['passed'] and web['slug'] == key and web['browser'] == standalone['browser']
            dates.add(web['verifiedAt'])
            h = sha256()
            for name in ['book.json', 'cover.webp', *['page-' + str(i + 1) + '.webp' for i in range(count)], 'voice.mp3']:
                h.update((ROOT / 'apps/web/dist/books' / key / name).read_bytes())
            audio = json_file(ROOT / 'content/narration' / (key + '.json'))
            banks = audio.get('banks', {})
            assert set(banks) == {clip[2] for clip in audio['clips'].values() if len(clip) == 3}
            for bank, info in sorted(banks.items()):
                bank_path = folder.parent / 'words' / (bank + '.mp3')
                assert info['audioHash'] == digest(bank_path)
                h.update(bank_path.read_bytes())
            assert h.hexdigest() == web['bookSha256'] == offline[key]['bookSha256'] == pwa[key]['bookSha256']
            assert pwa[key]['pages'] == count and pwa[key]['quizVerified']
            for probe in ['speech', 'sharedSpeech'] if banks else ['speech']:
                clip = pwa[key][probe]
                assert clip['rms'] > .001 and audio['clips'][clip['id']][:2] == [clip['startMs'], clip['durationMs']]
                if probe == 'sharedSpeech':
                    assert clip['src'] == '/books/words/' + audio['clips'][clip['id']][2] + '.mp3'
                else:
                    assert clip['src'] == '/books/' + key + '/voice.mp3'
            for w, height in [(1366, 768), (768, 1024)]:
                trip = trips[key, w, height]
                assert trip['title'] == b['title'] and trip['pages'] == count and trip['bookSha256'] == h.hexdigest()
            stages = web['stageQaSummary']
            assert len(stages) == 5 and all(r['passed'] and not r['errors'] for r in stages.values())
            assert audio['audioHash'] == digest(folder / 'voice.mp3')
            b['clips'] = len(audio['clips'])
            metrics = stages['story-pedagogy-author']['metrics']
            b['words'] = metrics['wordButtons']
            b['textOnly'] = metrics['textOnlyWords']
            b['spoken'] = metrics['englishNarrationPages']
            assert b['words'] + b['textOnly'] == sum(len(p[1].split()) for p in b['pages'])
            assert b['spoken'] == len(audio['wordStarts'])
            assert b['spoken'] + len(audio.get('readAlongMs', {})) == count
            assert not any(name.startswith('zh') for name in audio['clips'])
            reading = continuous[key]
            assert reading['bookSha256'] == h.hexdigest() and reading['narrated'] == b['spoken']
            assert reading['reachedQuiz'] and reading['finished'] and len(reading['pages']) == count
            assert all(page['image'] and not page['obscured'] for page in reading['pages'])
            spreads = json_file(folder / 'book.json')['spreads']
            assert sum(p['autoPlayTimeline']['totalDurationMs'] for p in spreads) == reading['expectedMs']
            assert sum(p['ms'] for p in reading['pages']) == reading['elapsedMs']
            for i, (page, spread) in enumerate(zip(reading['pages'], spreads)):
                assert page['page'] == i + 1 and page['image']
                assert page['highlighted'] == bool(spread['sentences'][0].get('audioTrackId'))
                assert page['ms'] >= spread['autoPlayTimeline']['totalDurationMs'] - 300
            assert button_checks[key] == {
                'bookSha256': h.hexdigest(), 'slug': key, 'buttons': b['words'], 'textOnly': b['textOnly'], 'pages': count,
                'pictureGames': count,
            }
            assert len(offline[key]['results']) == 2
            for checks in [[web['ipadLandscapeCheck'], web['mobileCheck']], offline[key]['results']]:
                for i, result in enumerate(checks):
                    assert result['spreadCountVerified'] == result['wordGamesVerified'] == result['pictureGamesVerified'] == count
                    assert result['minPictureTargetPx'] >= 44
                    assert result['narrationPlaysVerified'] == b['spoken']
                    assert result['sharedReadingVerified'] == count - b['spoken']
                    assert result['clipsVerified'] == b['clips'] and result['minRms'] >= .002
                    assert result['coverInteractiveReady'] and result['quizVerified'] and result['safeAreaCompliant']
                    assert [result['viewport']['width'], result['viewport']['height']] == [[1180, 820], [390, 844]][i]
                    assert result['minTouchTargetPx'] >= 44
            pdf = printed['books'][key]
            assert sha256(z.read(pdf['path'])).hexdigest() == pdf['sha256']
            assert pdf['pages'] == count + 2 and pdf['first'] == first
            assert pdf['questions'] == count
            b['first'] = first
            first += count + 2
    assert len(dates) == 1 and first == 467
    verify_epubs(args.epub_dir, books)
    verified = max(app_date, dates.pop(), standalone['verifiedAt'], words['verifiedAt'], shelf['verifiedAt'],
                   sound['verifiedAt'], timed['verifiedAt'], autoplay['verifiedAt'], keyboard['verifiedAt'])
    return verified[:10], standalone['browser']


def summary_page(c, books, dt, browser):
    book_base(c)
    c.bookmarkPage('home')
    c.addOutlineEntry('逐册回归总览', 'home')
    logo(c, 42, 548)
    put(c, 796, 549, dt + '    /    ' + browser, LATIN, 11, SOFT, 'right')
    rule(c, 42, 521, 800)
    draw_image(c, LIB / 'fox-above-the-clouds.webp', 42, 332, 758, 169, 14, True)
    put(c, 70, 450, '逐册回归报告', DISPLAY, 32, '#174252')
    put(c, 70, 407, '50 本绘本全部通过', ZH, 24, '#174252')
    put(c, 70, 368, '网页  ·  PWA  ·  单文件  ·  PDF  ·  EPUB 3', ZH, 14.5, '#194459')
    total = sum(len(b['pages']) for b in books)
    stats = [(total, '故事页'), (total + 50, '封面与插图'), (sum(b['words'] for b in books), '英文点读位置'),
             (sum(b['clips'] for b in books), '音频片段'), (total * 8, '两种游戏四轮核验')]
    for i, (value, label) in enumerate(stats):
        x = 42 + 152 * i
        put(c, x + 72, 290, f'{value:,}', BOLD, 22, '#176C5E', 'center')
        put(c, x + 72, 266, label, ZH, 14, SOFT, 'center')
    rule(c, 42, 244, 800)
    spoken = sum(b['spoken'] for b in books)
    plain = sum(b['textOnly'] for b in books)
    notes = [
        '书架在两个尺寸下各测 35 个年龄与主题组合、287 次搜索、小学六个年级、拼音排序及筛选链接恢复。',
        '网页和单文件均模拟平板横屏（1180 × 820）与手机竖屏（390 × 844），每册共测四遍，未测真机。',
        '逐页检查图文、拼音、词卡、找词与看图题。逐册核对问答、收藏与续读。触控区域最短边至少 44 像素。',
        f'{spoken} 页含英文旁白，《生气的小火车》{total - spoken} 页供亲子共读。核对 5 首配乐、6 个音效与中文无旁白翻页。',
        f'另用 320 × 640 视口逐词点读、逐图答题。30 个单词共 {plain} 处只显示文字。音频片段按册内去重。',
        '另让 50 本书从首页连续读到读后题，核对页序、播放、英文高亮和完成记录。中文横屏定时阅读另测 360 页。',
        '另用键盘逐册搜索、翻页和答题，检查弹窗关闭和返回书架后的焦点。横屏和竖屏共测 720 页次。',
        '关停服务器、清空普通缓存，重启浏览器后离线读完 PWA 全套。另测断点续存、空间不足和更新失败。',
        '断网逐册检查 Three.js 正反向翻页共 620 次，并测无 WebGL 回退。模拟安装事件，未测文件管理器双击。',
        '核对 PDF 分册、466 页合订本的图文与目录。50 本 EPUB 均通过 EPUBCheck 5.4.0，零警告。',
    ]
    for i, line in enumerate(notes):
        put(c, 46, 227 - 13.9 * i, line, ZH, 11.95, INK)
    for i, (label, age, dark, light) in enumerate(LEVELS):
        x = 42 + i * 154
        box(c, x, 25, 142, 58, 11, light)
        put(c, x + 71, 56, label, ZH, 16.5, dark, 'center')
        put(c, x + 71, 36, age + '  ›', ZH, 12.5, dark, 'center')
        toc_link(c, 'group' + str(i), x, 25, x + 142, 83)
    c.showPage()


def group_page(c, group, rows):
    label, age, dark, light = LEVELS[group]
    book_base(c)
    c.bookmarkPage('group' + str(group))
    c.addOutlineEntry(label + ' · ' + age, 'group' + str(group))
    logo(c, 40, 551)
    toc_link(c, 'home', 36, 531, 192, 579)
    put(c, WIDTH / 2, 546, label + '   ' + age, ZH, 23, dark, 'center')
    put(c, 798, 550, '10 / 10  通过', ZH, 16.5, dark, 'right')
    box(c, 34, 496, 774, 32, 8, light)
    headings = [(56, '序号'), (121, '书名'), (298, '主题'), (371, '正文'), (420, '点读'), (466, '音频'),
                (511, '网页'), (560, 'PWA'), (610, '单文件'), (660, 'PDF'), (710, 'EPUB'), (769, '合订本')]
    for x, text in headings:
        put(c, x, 507, text, ZH, 13, dark, 'left' if x == 121 else 'center')
    for j, b in enumerate(rows):
        y = 468 - 43.1 * j
        draw_image(c, PAGES / b['slug'] / 'cover.webp', 78, y - 11, 28, 35, 2.5, True)
        put(c, 56, y + 1, str(b['n']).zfill(2), LATIN, 11.5, SOFT, 'center')
        put(c, 121, y, b['title'], ZH, 15.5)
        put(c, 298, y, b['topic'], ZH, 13.5, SOFT, 'center')
        for x, text in [(371, str(len(b['pages'])) + ' 页'), (420, str(b['words'])), (466, str(b['clips']))]:
            put(c, x, y + 1, text, ZH, 13, INK, 'center')
        for x in [511, 560, 610, 660, 710]:
            put(c, x, y, '通过', ZH, 13.5, '#166C55', 'center')
        put(c, 769, y + 1, 'p. ' + str(b['first']), LATIN, 11.8, dark, 'center')
        rule(c, 39, y - 15.2, 803)
    put(c, 40, 35, '网页与单文件各测横竖屏。PWA 列为断网重启结果。点读按词位、音频按册内片段统计。合订本列为封面页。', ZH, 12.4, SOFT)
    put(c, 40, 16, '点左上角小狐图标返回总览。', ZH, 11, SOFT)
    spoken = sum(b['spoken'] for b in rows)
    shared = sum(len(b['pages']) for b in rows) - spoken
    plain = sum(b['textOnly'] for b in rows)
    extra = f'，另有 {shared} 页亲子共读' if shared else ''
    put(c, 235, 16, f'本组 {spoken} 页有英文旁白{extra}。英文单词中有 {plain} 处只显示文字。', ZH, 11, SOFT)
    put(c, 798, 19, f'{group + 2} / 6', LATIN, 11.5, SOFT, 'right')
    c.showPage()


def main():
    parser = ArgumentParser()
    parser.add_argument('--fonts', type=Path, required=True)
    parser.add_argument('--offline', type=Path, default=ROOT / 'dist/offline')
    parser.add_argument('--print-dir', type=Path, default=ROOT / 'dist/print')
    parser.add_argument('--epub-dir', type=Path, default=ROOT / 'dist/epub')
    parser.add_argument('--out', type=Path, default=ROOT / 'dist/LittleFox-QA.pdf')
    args = parser.parse_args()
    fonts(args.fonts)
    books = load_books()
    dt, browser = verify(args, books)
    stream = BytesIO()
    c = Canvas(stream, pagesize=(WIDTH, HEIGHT), pageCompression=1, invariant=1)
    c.setTitle('小狐绘本馆 · 逐册回归报告')
    c.setAuthor('小狐绘本馆 · PaperStage')
    summary_page(c, books, dt, browser)
    for i in range(5):
        group_page(c, i, books[i * 10:i * 10 + 10])
    c.save()
    # Only this report uses tiny thumbnails. Avoid embedding full-resolution cover art on each row.
    with pymupdf.open(stream=stream.getvalue(), filetype='pdf') as original:
        original.rewrite_images(dpi_threshold=260, dpi_target=200, quality=90)
        data = original.tobytes(garbage=4, deflate=True)
    doc = pymupdf.open(stream=data, filetype='pdf')
    check = PdfReader(BytesIO(data))
    assert len(doc) == len(doc.get_toc()) == len(check.pages) == 6
    refs = {p.indirect_reference.idnum: i for i, p in enumerate(check.pages)}
    for i, p in enumerate(check.pages):
        targets = [refs[a.get_object()['/Dest'][0].idnum] for a in p['/Annots']]
        assert targets == (list(range(1, 6)) if i == 0 else [0])
    assert len(doc[0].get_links()) == 5
    for i in range(5):
        page = doc[i + 1]
        text = page.get_text()
        assert text.count('通过') == 51 and len(page.get_links()) == 1
        for b in books[i * 10:i * 10 + 10]:
            assert b['title'] in text and 'p. ' + str(b['first']) in text
    assert all(-.1 < box[0] < box[2] < WIDTH and 0 < box[1] < box[3] < HEIGHT
               for p in doc for box in p.get_text('blocks'))
    doc.close()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(data)
    print('Verified 50 matching web, PWA, offline, individual PDF, EPUB and collection entries in', args.out)


if __name__ == '__main__':
    main()
