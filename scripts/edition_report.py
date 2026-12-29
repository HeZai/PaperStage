"""Join the English pop-up release and archival PDF and EPUB checks by book ID."""
import json
import re
from argparse import ArgumentParser
from base64 import b64encode
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import pymupdf
from pypdf import PdfReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

from epub_books import source as check_manuscript
from picture_books import (
    BOLD, HEIGHT, INK, LATIN, LEVELS, LIB, PAGES, ROOT, SOFT, WIDTH, Canvas,
    book_base, box, draw_image, load_books, put, rule, toc_link, width,
)

WEB = ROOT / 'apps/web/dist'
LEVEL_NAMES = ['First stories', 'Read together', 'Beginning readers', 'Growing readers', 'Independent readers']
NON_ENGLISH = re.compile(r'[\u3100-\u312f\u3400-\u9fff\uf900-\ufaff\U00020000-\U000323af'
                         r'āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]|pinyin|"(?:zh|translation)"', re.I)


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def json_file(path):
    return json.loads(path.read_text(encoding='utf8'))


def english_json(path):
    data = json_file(path)
    assert not NON_ENGLISH.search(json.dumps(data, ensure_ascii=False)), path
    return data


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
    assert data['discovery'] == {'stoppedNarration': True, 'musicKeptPlaying': True}
    result = data['sharedReading']
    assert result['slug'] == 'grumpy-little-train' and result['language'] == 'en'
    assert result['speechStarts'] == result['speaking'] == 0 and result['effects'] == ['page']
    assert result['elapsedMs'] >= result['expectedMs'] >= 1000 and result['word']['rms'] > .002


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


def verify_release(books, size):
    """The stage editions have their own budget and are outside the library service worker."""
    groups, budgets = size['groups'], size['budgets']
    assert size['mediaIdentical'] == 450
    for group, count in {'reader': 2, 'theatre': 1, 'worker': 1, 'bookData': 51, 'illustrations': 365,
                         'icons': 4, 'narration': 50, 'vocabulary': 18, 'sounds': 11, 'font': 2}.items():
        assert groups[group]['files'] == count, group
    for group in ['initial', 'reader', 'theatre', 'worker']:
        assert groups[group]['gzip'] <= budgets[group + 'Gzip'], group
    assert groups['bookData']['bytes'] <= budgets['bookData']
    assert size['total']['bytes'] <= budgets['totalBytes'] and size['total']['gzip'] <= budgets['totalGzip']
    paths = {'/' + p.relative_to(WEB).as_posix(): p for p in WEB.rglob('*') if p.is_file()}
    stage = {k: p for k, p in paths.items() if k.startswith('/stage/')}
    details = {e['path']: e for e in size['details']}
    assert len(details) == len(size['details']) == size['total']['files']
    assert set(details) == paths.keys() - stage.keys()
    assert not any(path.endswith('/cover.webp') for path in details)
    for path, row in details.items():
        assert (row['bytes'], row['sha256']) == (paths[path].stat().st_size, digest(paths[path])), path
    assert sum(row['bytes'] for row in details.values()) == size['total']['bytes']
    assert size['cache']['bytes'] == size['total']['bytes'] - details['/sw.js']['bytes']

    extra = english_json(WEB / 'stage/stage-books/index.json')['books']
    stage_budgets = size['stageBudgets']
    assert len(stage) == size['popUp']['files']
    assert sum(p.stat().st_size for p in stage.values()) == size['popUp']['bytes'] <= stage_budgets['totalBytes']
    assert size['stageShell']['gzip'] <= stage_budgets['shellGzip']
    assert len(extra) == len(size['stageBooks']) == 10
    assert set(size['stageBooks']) == {b['slug'] for b in books if b['level'] == 1}
    assert {item['slug'] for item in extra} == set(size['stageBooks'])
    for item in extra:
        slug = item['slug']
        edition = english_json(stage['/stage' + item['manifestPath']])
        assert edition['id'] == slug and edition['locale'] == 'en-US'
        assert edition['title'] == item['title'] and len(edition['spreads']) == item['spreadCount']
        files = [p for k, p in stage.items() if f'/{slug}/' in k]
        row = size['stageBooks'][slug]
        assert len(files) == row['files'] and sum(p.stat().st_size for p in files) == row['bytes']
        assert row['bytes'] <= stage_budgets['perBookBytes']

    # Read the actual worker catalog. Every entry must match the byte inventory,
    # and each book must point to exactly its own illustrations and recordings.
    worker = paths['/sw.js'].read_text(encoding='utf8')
    catalog = re.search(r'\{entries:(\[.*?\]),books:(\[.*?\])\}', worker)
    assert catalog, 'Missing service worker inventory'
    entries, resources = (json.loads(group) for group in catalog.groups())
    assert len(entries) == size['cache']['files'] == len(details) - 1
    assert {path for path, _, _ in entries} == details.keys() - {'/sw.js'}
    for path, sha, length in entries:
        assert length == details[path]['bytes']
        assert sha == b64encode(bytes.fromhex(details[path]['sha256'])).decode('ascii'), path
    index = english_json(WEB / 'books/index.json')['books']
    assert [r[0] for r in resources] == [b['slug'] for b in index]
    assert len(index) == len(books) == len({b['slug'] for b in index}) == 50
    by_slug = {b['slug']: b for b in books}
    outlines = set()
    for entry, (slug, ids) in zip(index, resources):
        b = by_slug[slug]
        # Reuse the archive's own checks of the manuscript, vocabulary and
        # shared audio. Preserve its original title and topic for archive lookups.
        b['spoken'] = len(check_manuscript(b))
        manifest = entry['manifestPath']
        assert manifest == f'/books/{slug}/book.json'
        book = english_json(paths[manifest])
        original = json_file(PAGES / slug / 'book.json')
        guide, spreads = book['guide'], book['spreads']
        assert guide == original['guide'] and book['cover'] == original['cover']
        assert entry['id'] == book['id'] == slug and book['locale'] == 'en-US'
        assert entry['title'] == book['title'] == b['en']
        assert len(spreads) == len(b['pages']) == entry['spreadCount'] == len(guide['discoveries'])
        assert entry['summary']['level'] == guide['level'] == b['level']
        b['webTopic'] = guide['topic']
        assert entry['summary']['topic'] == b['webTopic']
        age = entry['targetAge']
        b['ages'] = f"Ages {age['min']}–{age['max']}"
        paintings = [page['sceneLayers'][0]['asset']['src'] for page in spreads]
        assert paintings == [f'/books/{slug}/page-{i + 1}.webp' for i in range(len(spreads))]
        assert entry['coverSrc'] == book['cover']['coverArt']['src'] in paintings
        b['coverArt'] = paths[entry['coverSrc']]
        for i, (page, clue) in enumerate(zip(spreads, guide['discoveries'])):
            line, = page['sentences']
            assert line['text'] == b['pages'][i][1] and page['id'] == f'page-{i + 1}'
            assert clue['partnerLabel'].strip() and clue['question'].strip()
            for piece in ['cut', 'layer', 'foreground']:
                outline = tuple(clue[piece])
                assert outline and outline not in outlines, (slug, page['id'], piece)
                outlines.add(outline)
        words = [w for page in original['spreads'] for w in page['sentences'][0]['words']]
        b['words'] = sum(bool(w.get('audioTrackId')) for w in words)
        b['textOnly'] = sum(bool(w.get('textOnly')) for w in words)
        assert b['words'] + b['textOnly'] == len(words) == sum(len(p[1].split()) for p in b['pages'])
        voice = f'/books/{slug}/voice.mp3'
        banks = sorted({t['src'] for p in spreads for t in p['audioTracks']} - {voice})
        # Match verification-reports.mjs. The jacket is an interior painting,
        # so each illustration contributes just once, in story order.
        ordered = [manifest, *paintings, voice, *banks]
        assert all(0 <= i < len(entries) for i in ids) and len(ids) == len(ordered)
        assert {entries[i][0] for i in ids} == set(ordered)
        h = sha256()
        for path in ordered:
            h.update(paths[path].read_bytes())
        b['bookSha256'] = h.hexdigest()
    assert len(outlines) == 3 * 360
    return details['/sw.js']['sha256']


def verify_scenes(report, ready):
    assert report['viewport'] == {'width': 414, 'height': 896}
    assert len(report['results']) == len(ready) == 50
    assert {row['slug'] for row in report['results']} == set(ready)
    page_count = frames = interactions = 0
    for row in report['results']:
        slug, driver = row['slug'], row['driver']
        assert row['bookSha256'] == ready[slug]['bookSha256'] and len(row['pages']) == ready[slug]['pages']
        count = len(row['pages'])
        targets = list(range(2, count + 1)) + list(range(count - 1, 0, -1))
        assert [turn['to'] for turn in row['turns']] == targets, slug
        for i, turn in enumerate(row['turns']):
            assert .1 < turn['curl'] < .9 * min(turn['fold'], turn['rise']), (slug, i)
            if i >= count - 1:
                assert 0 <= turn['drift'] <= 1.5, (slug, i)
        assert driver['renderer'] and driver['quality'] in ('software', 'accelerated')
        if re.search('swiftshader|llvmpipe', driver['renderer'], re.I):
            assert driver['quality'] == 'software'
        if driver['quality'] == 'software':
            assert driver['notice']
        for i, page in enumerate(row['pages'], 1):
            assert page['id'] == f'page-{i}' and len(page['frames']) == 6, (slug, i)
            assert len(page['drift']) == 2 and all(0 <= error <= 1.5 for error in page['drift'])
            page_count += 1
            # Each set contains the resting page, the primary action and
            # the supporting action, in the order of the reference images.
            for j, frame in enumerate(page['frames']):
                raised = j < 3
                assert frame['view'] == ('pop-up' if raised else 'close-up')
                assert 0 <= frame['meanError'] <= 1.5 and frame['contrast'] > 24, (slug, i, j)
                assert frame['drawn'] >= 5 and frame['textures'] == 7 and 14 <= frame['geometries'] <= 20
                pixels = 112 * 84
                if raised:
                    assert .47 * pixels <= frame['opaque'] <= .94 * pixels
                    assert 14 <= frame['calls'] <= 16 and 10500 <= frame['triangles'] < 23500
                else:
                    assert frame['opaque'] == pixels
                    assert 9 <= frame['calls'] <= 11 and 100 <= frame['triangles'] < 12000
                if j % 3:
                    assert frame['action'] == ('success' if j % 3 == 1 else 'new')
                    assert frame['instanced'] > 0 and frame['changed'] >= 5
                    interactions += 1
                frames += 1
    assert page_count == report['pages'] == 360
    assert report['boundTurns'] == 2 * (page_count - len(ready)) == 620
    assert frames == report['frames'] == 2160 and interactions == report['interactions'] == 1440


def verify_app(folder, standalone, books):
    size = json_file(folder / 'size-checks.json')
    worker = verify_release(books, size)
    pwa = json_file(folder / 'pwa-checks.json')
    updates = json_file(folder / 'pwa-update-checks.json')
    assert pwa['browser'] == updates['browser'] == standalone['browser']
    assert pwa['serviceWorkerSha256'] == updates['serviceWorkerSha256'] == worker, 'Stale PWA checks'
    assert pwa['cache'] == updates['cache']
    assert pwa['cache']['bytes'] == size['cache']['bytes']
    assert pwa['cache']['files'] == size['cache']['files'] == size['total']['files'] - 1
    manifest = english_json(WEB / 'manifest.webmanifest')
    assert manifest['lang'] == 'en-US' and manifest['display'] == pwa['manifest']['display'] == 'standalone'
    assert updates['installability'] == {'manifest': manifest['name'], 'errors': []}
    assert pwa['manifest']['startUrl'] == manifest['start_url']
    assert pwa['manifest']['icons'] == [icon['sizes'] for icon in manifest['icons']]
    assert updates['localStart'] == {'online': False, 'pausedShelf': 50, 'saved': 50, 'files': size['cache']['files']}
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
    assert library['offline'] and library['language'] == 'en' and library['cache'] == pwa['cache']
    assert library['viewport'] == {'width': 1366, 'height': 960} and library['triangles'] == 768
    assert library['turns'] == 620 and library['faces'] == 1240 and len(library['results']) == 50
    ready = {row['slug']: row for row in pwa['results']}
    assert set(ready) == {row['slug'] for row in library['results']} == {b['slug'] for b in books}
    scenes = json_file(folder / 'scene-checks.json')
    assert scenes['serviceWorkerSha256'] == worker and scenes['browser'] == pwa['browser'], 'Stale scene checks'
    dates.append(scenes['verifiedAt'])
    verify_scenes(scenes, ready)
    offline_scenes = json_file(folder / 'scene-offline-checks.json')
    assert offline_scenes['offlineSha256'] == standalone['sha256'] and offline_scenes['browser'] == standalone['browser']
    dates.append(offline_scenes['verifiedAt'])
    verify_scenes(offline_scenes, ready)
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
    return ready, max(dates), worker, size['cache']


def verify_shelf(shelf, books):
    groups = {}
    for book in books:
        groups.setdefault((book['level'], book['webTopic']), set()).add(book['slug'])
    assert len(groups) == 35 and len(shelf['results']) == 2
    assert {w for row in shelf['results'] for w in row['jacketWidths']} == {
        320, 360, 390, 414, 490, 600, 601, 768, 801, 930, 931, 1041, 1161, 1280, 1440,
    }
    for row, (w, h) in zip(shelf['results'], [(1024, 768), (360, 740)]):
        assert row['viewport'] == {'width': w, 'height': h}
        assert row['stageLinks'] == 11 and row['extraSearches'] == 87 and row['titleOrder']
        assert row['searches'] == 200 and row['grades'] == 6 and row['reset'] and row['restore']
        assert len(row['links']) == 35 and sum(len(link['slugs']) for link in row['links']) == 50
        assert {(item['level'], item['topic']): set(item['slugs']) for item in row['links']} == groups


def verify_layout(timed):
    dimensions = [(667, 375), (568, 320), (844, 390), (390, 844), (320, 640), (568, 240)]
    assert len(timed['results']) == len(dimensions)
    for i, (row, (w, h)) in enumerate(zip(timed['results'], dimensions)):
        assert row['viewport'] == {'width': w, 'height': h}
        assert row['books'] == (50 if not i else 3) and row['pages'] == (360 if not i else 6)
        # The full run follows two automatic turns, then repeats the opening page.
        assert row['shared'] == (6 if not i else 2) and row['spoken'] == (357 if not i else 4)
    assert timed['results'][0]['turns'] == 2 and timed['results'][-1]['followed']
    assert len(timed['scroll']) == 3
    for row, (w, h) in zip(timed['scroll'], [(375, 667), (375, 460), (320, 480)]):
        assert row['viewport'] == {'width': w, 'height': h} and row['language'] == 'en'
        assert row['initialY'] >= 22 and row['calls'] == 3
        assert row['resumed'] and row['pictureFound'] and row['nextPageFollowed']


def verify(args, books):
    standalone = json_file(args.offline / 'offline-checks.json')
    pwa, app_date, worker, cache = verify_app(args.offline.parent, standalone, books)
    shelf = json_file(args.offline.parent / 'shelf-checks.json')
    sound = json_file(args.offline.parent / 'sound-checks.json')
    assert sound['browser'] == shelf['browser'] == standalone['browser']
    check_sound(sound, False)
    check_sound(standalone['sound'], True)
    verify_shelf(shelf, books)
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
    assert timed['browser'] == standalone['browser']
    verify_layout(timed)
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
            assert web['passed'] and web['slug'] == web['bookId'] == key and web['browser'] == standalone['browser']
            assert web['serviceWorkerSha256'] == worker, f'Stale web check for {key}'
            dates.add(web['verifiedAt'])
            sha = b['bookSha256']
            assert sha == web['bookSha256'] == offline[key]['bookSha256'] == pwa[key]['bookSha256'], key
            audio = json_file(ROOT / 'content/narration' / (key + '.json'))
            banks = audio.get('banks', {})
            assert set(banks) == {clip[2] for clip in audio['clips'].values() if len(clip) == 3}
            for bank, info in sorted(banks.items()):
                bank_path = folder.parent / 'words' / (bank + '.mp3')
                assert info['audioHash'] == digest(bank_path) == digest(WEB / 'books/words' / bank_path.name)
            assert pwa[key]['pages'] == pwa[key]['scenes'] == count
            assert pwa[key]['quizVerified'] and pwa[key]['discoveryVerified']
            for probe in ['speech', 'sharedSpeech'] if banks else ['speech']:
                clip = pwa[key][probe]
                assert clip['rms'] > .001 and audio['clips'][clip['id']][:2] == [clip['startMs'], clip['durationMs']]
                if probe == 'sharedSpeech':
                    assert clip['src'] == '/books/words/' + audio['clips'][clip['id']][2] + '.mp3'
                else:
                    assert clip['src'] == '/books/' + key + '/voice.mp3'
            for w, height in [(1366, 768), (768, 1024)]:
                trip = trips[key, w, height]
                assert trip['title'] == b['en'] and trip['pages'] == count and trip['bookSha256'] == sha
            stages = web['stageQaSummary']
            assert len(stages) == 5 and all(r['passed'] and not r['errors'] for r in stages.values())
            assert audio['audioHash'] == digest(folder / 'voice.mp3') == digest(WEB / 'books' / key / 'voice.mp3')
            b['clips'] = len(audio['clips'])
            metrics = stages['story-pedagogy-author']['metrics']
            assert metrics['level'] == b['level'] and metrics['quizChoices'] == 3
            assert metrics['wordButtons'] == b['words'] and metrics['textOnlyWords'] == b['textOnly']
            assert metrics['englishNarrationPages'] == b['spoken'] == len(audio['wordStarts'])
            assert metrics['sharedReadingPages'] == len(audio.get('readAlongMs', {})) == count - b['spoken']
            assert metrics['paperPieces'] == count * 2 and metrics['pullTabs'] == count
            assert metrics['wordGames'] == metrics['pictureGames'] == metrics['englishPassages'] == count
            art = stages['visual-asset-forge']['metrics']
            assert art['decodedCovers'] == 1 and art['decodedIllustrations'] == art['foregroundOutlines'] == count
            assembly = stages['book-assembler-verifier']['metrics']
            assert assembly['browserViewports'] == 2 and assembly['verifiedAssets'] == count + 1 + len(banks)
            assert stages['popup-motion-director']['metrics']['maxSlidingWindowGpuMb'] < 250
            assert stages['audio-timeline-studio']['metrics']['clipsDecoded'] == b['clips']
            assert not any(name.startswith('zh') for name in audio['clips'])
            reading = continuous[key]
            assert reading['bookSha256'] == sha and reading['narrated'] == b['spoken']
            assert reading['reachedQuiz'] and reading['finished'] and len(reading['pages']) == count
            assert all(page['image'] and not page['obscured'] for page in reading['pages'])
            book = json_file(folder / 'book.json')
            spreads = book['spreads']
            assert sum(p['autoPlayTimeline']['totalDurationMs'] for p in spreads) == reading['expectedMs']
            assert sum(p['ms'] for p in reading['pages']) == reading['elapsedMs']
            for i, (page, spread) in enumerate(zip(reading['pages'], spreads)):
                assert page['page'] == i + 1 and page['image']
                assert page['text'] == spread['sentences'][0]['text']
                assert page['prompt'] == book['guide']['discoveries'][i]['question']
                assert page['highlighted'] == bool(spread['sentences'][0].get('audioTrackId'))
                assert page['ms'] >= spread['autoPlayTimeline']['totalDurationMs'] - 300
            assert button_checks[key] == {
                'bookSha256': sha, 'slug': key, 'buttons': b['words'], 'textOnly': b['textOnly'], 'pages': count,
                'pictureGames': count,
            }
            assert len(offline[key]['results']) == 2
            for checks in [[web['ipadLandscapeCheck'], web['mobileCheck']], offline[key]['results']]:
                for i, result in enumerate(checks):
                    assert result['spreadCountVerified'] == result['wordGamesVerified'] == result['pictureGamesVerified'] == count
                    assert result['renderer'] == 'No WebGL'
                    assert result['scenePartsVerified'] == count * 2 and result['pullTabsVerified'] == count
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
    return verified[:10], standalone['browser'], worker, cache


def library_logo(c, x, y):
    draw_image(c, LIB / 'fox.webp', x, y - 8, 33, 33)
    put(c, x + 40, y + 1, 'Little Fox Library', BOLD, 15, '#23594F')


def summary_page(c, books, dt, browser, worker, cache):
    book_base(c)
    c.bookmarkPage('home')
    c.addOutlineEntry('Library overview', 'home')
    library_logo(c, 42, 548)
    put(c, 796, 549, dt + '    /    ' + browser, LATIN, 11, SOFT, 'right')
    rule(c, 42, 521, 800)
    draw_image(c, LIB / 'fox-above-the-clouds.webp', 42, 332, 758, 169, 14, True)
    put(c, 70, 449, 'Pop-up book checks', BOLD, 28, '#174252')
    put(c, 70, 409, 'All 50 books passed', BOLD, 19, '#174252')
    put(c, 70, 370, 'Web   ·   PWA   ·   Offline HTML   ·   PDF   ·   EPUB 3', LATIN, 12, '#194459')
    total = sum(len(b['pages']) for b in books)
    stats = [(total, '3D scenes'), (total * 2, 'Interactive pieces'), (total * 6, 'Frames compared'),
             (sum(b['words'] for b in books), 'Playable words'), (sum(b['clips'] for b in books), 'Audio clips')]
    for i, (value, label) in enumerate(stats):
        x = 42 + 152 * i
        put(c, x + 72, 290, f'{value:,}', BOLD, 22, '#176C5E', 'center')
        put(c, x + 72, 266, label, LATIN, 12, SOFT, 'center')
    rule(c, 42, 244, 800)
    spoken = sum(b['spoken'] for b in books)
    plain = sum(b['textOnly'] for b in books)
    notes = [
        'Each English jacket uses an interior painting. Shelf checks covered 15 widths, 35 age and topic filters, and title sorting.',
        'The web and offline HTML readers ran at 1180 × 820 and 390 × 844 in Chromium with WebGL disabled and motion reduced.',
        f'Across {total * 4:,} taps, the pop-up and close-up views matched the reference frames during the action and on return to rest.',
        'Every page had a distinct foreground, two interactive pieces and a pull tab. Touch targets measured at least 44 CSS pixels.',
        f'{spoken} pages had narration and {total - spoken} used timed shared reading. The suite checked five scores and six sound effects.',
        f'The 320 × 640 run checked each word position, including {plain} text-only positions. Every book played through to its quiz.',
        'Keyboard journeys covered both orientations. The 667 × 375 reading check covered every page and tested automatic turns.',
        f"The PWA stored {cache['files']} files ({cache['bytes']:,} bytes). Tests covered offline restarts, storage limits and interrupted updates.",
        'All 620 forward and reverse page turns worked offline. Separate checks covered graphics fallback and context loss.',
        'The print and EPUB archives retain the original editions. All 50 EPUBs passed EPUBCheck 5.4.0 without warnings.',
    ]
    for i, line in enumerate(notes):
        assert width(line, LATIN, 10.5) < 750
        put(c, 46, 227 - 13.5 * i, line, LATIN, 10.5, INK)
    put(c, 46, 90, f'Service worker SHA-256   {worker}', LATIN, 8.5, SOFT)
    for i, label in enumerate(LEVEL_NAMES):
        _, _, dark, light = LEVELS[i]
        x = 42 + i * 154
        box(c, x, 20, 142, 56, 11, light)
        assert width(label, BOLD, 11.5) < 135
        put(c, x + 71, 51, label, BOLD, 11.5, dark, 'center')
        put(c, x + 71, 32, books[10 * i]['ages'] + '  ›', LATIN, 11, dark, 'center')
        toc_link(c, 'group' + str(i), x, 20, x + 142, 76)
    c.showPage()


def group_page(c, group, rows):
    label, age = LEVEL_NAMES[group], rows[0]['ages']
    _, _, dark, light = LEVELS[group]
    assert len(rows) == 10 and all(b['level'] == group + 1 and b['ages'] == age for b in rows)
    book_base(c)
    c.bookmarkPage('group' + str(group))
    c.addOutlineEntry(label + ' · ' + age, 'group' + str(group))
    library_logo(c, 40, 551)
    toc_link(c, 'home', 36, 531, 220, 579)
    put(c, WIDTH / 2, 546, label + '   ·   ' + age, BOLD, 17, dark, 'center')
    put(c, 798, 550, '10 / 10 passed', BOLD, 13, dark, 'right')
    box(c, 34, 496, 774, 32, 8, light)
    editions = [(528, 'Web'), (575, 'PWA'), (622, 'HTML'), (669, 'PDF'), (716, 'EPUB')]
    headings = [(52, '#'), (119, 'Book and topic'), (333, 'Scenes'), (384, 'Words'), (431, 'Clips'),
                (478, 'Frames'), *editions, (773, 'Print')]
    for x, text in headings:
        put(c, x, 508, text, BOLD, 10.5, dark, 'left' if x == 119 else 'center')
    for j, b in enumerate(rows):
        y = 468 - 43.1 * j
        draw_image(c, b['coverArt'], 69, y - 11, 41, 31, 3.5, True)
        put(c, 52, y + 1, str(b['n']).zfill(2), LATIN, 10.5, SOFT, 'center')
        assert width(b['en'], BOLD, 11.5) < 190
        put(c, 119, y + 6, b['en'], BOLD, 11.5, INK)
        put(c, 119, y - 7, b['webTopic'], LATIN, 9.5, SOFT)
        count = len(b['pages'])
        for x, value in [(333, count), (384, b['words']), (431, b['clips']), (478, count * 6)]:
            put(c, x, y + 1, str(value), LATIN, 11, INK, 'center')
        for x, _ in editions:
            put(c, x, y + 1, 'Pass', BOLD, 10.5, '#166C55', 'center')
        put(c, 773, y + 1, 'p. ' + str(b['first']), LATIN, 10.5, dark, 'center')
        rule(c, 39, y - 15.2, 803)
    put(c, 40, 36, 'Words are playable positions. Clips count once per book. Print gives the cover page in the 466-page collection.',
        LATIN, 10.5, SOFT)
    spoken = sum(b['spoken'] for b in rows)
    shared = sum(len(b['pages']) for b in rows) - spoken
    plain = sum(b['textOnly'] for b in rows)
    put(c, 40, 17, 'Select the fox to return to the overview.', LATIN, 10, SOFT)
    put(c, 292, 17, f'{spoken} narrated pages   ·   {shared} shared reading pages   ·   {plain} text-only words', LATIN, 10, SOFT)
    put(c, 798, 17, f'{group + 2} / 6', LATIN, 10.5, SOFT, 'right')
    c.showPage()


def render_report(books, dt, browser, worker, cache):
    stream = BytesIO()
    c = Canvas(stream, pagesize=(WIDTH, HEIGHT), pageCompression=1, invariant=1)
    c.setTitle('Little Fox Library · Pop-up book checks')
    c.setAuthor('Little Fox Library · PaperStage')
    summary_page(c, books, dt, browser, worker, cache)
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
    assert len(doc[0].get_links()) == 5 and worker in doc[0].get_text()
    assert all(not NON_ENGLISH.search(page.get_text()) for page in doc)
    for i in range(5):
        page = doc[i + 1]
        text = page.get_text()
        assert text.count('Pass') == 50 and len(page.get_links()) == 1
        for b in books[i * 10:i * 10 + 10]:
            assert b['en'] in text and b['webTopic'] in text and 'p. ' + str(b['first']) in text
    assert all(-.1 < box[0] < box[2] < WIDTH and 0 < box[1] < box[3] < HEIGHT
               for p in doc for box in p.get_text('blocks'))
    doc.close()
    return data


def main():
    if not __debug__:
        raise RuntimeError('Run without Python optimization to enable the verification checks.')
    parser = ArgumentParser()
    parser.add_argument('--fonts', type=Path, required=True)
    parser.add_argument('--offline', type=Path, default=ROOT / 'dist/offline')
    parser.add_argument('--print-dir', type=Path, default=ROOT / 'dist/print')
    parser.add_argument('--epub-dir', type=Path, default=ROOT / 'dist/epub')
    parser.add_argument('--out', type=Path, default=ROOT / 'dist/LittleFox-QA.pdf')
    args = parser.parse_args()
    for name, face in [(LATIN, 'Regular'), (BOLD, 'Bold')]:
        pdfmetrics.registerFont(TTFont(name, str(args.fonts / f'NotoSans-{face}.ttf')))
    books = load_books()
    checks = verify(args, books)
    data = render_report(books, *checks)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(data)
    print('Verified 50 web, PWA, offline, PDF, EPUB and collection entries and 2,160 scene frames in', args.out)


if __name__ == '__main__':
    main()
