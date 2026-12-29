"""Build and audit the reflowable Little Fox EPUB 3 edition, entirely offline.

Use scripts/requirements-print.txt and FFmpeg. Pass the path of the W3C
EPUBCheck JAR with --epubcheck to additionally validate each archived book.
"""
from argparse import ArgumentParser
from datetime import datetime, timezone
from hashlib import sha256
from html import escape
from io import BytesIO
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from uuid import NAMESPACE_URL, uuid5
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED, ZIP_STORED

from PIL import Image, ImageChops, ImageStat
import pymupdf as fitz

from picture_books import CONTENT, HAN, LEVELS, PAGES, PINYIN, ROOT, load_books

ARCHIVE = 'LittleFox-50-EPUBs.zip'
MIME = b'application/epub+zip'
XML = '<?xml version="1.0" encoding="utf-8"?>\n'
CONTAINER = XML + """<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
 <rootfiles><rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>"""
NS = {'o': 'http://www.idpf.org/2007/opf', 'd': 'http://purl.org/dc/elements/1.1/',
      'h': 'http://www.w3.org/1999/xhtml', 's': 'http://www.w3.org/ns/SMIL',
      'epub': 'http://www.idpf.org/2007/ops', 'ncx': 'http://www.daisy.org/z3986/2005/ncx/'}
TYPES = {'xhtml': 'application/xhtml+xml', 'css': 'text/css', 'jpg': 'image/jpeg',
         'smil': 'application/smil+xml', 'mp3': 'audio/mpeg', 'ncx': 'application/x-dtbncx+xml'}

# Keep prose in the reader's preferred font, size and theme. Only paired foreground
# and background colours are specified so the annotations also work in night mode.
CSS = """
body { margin: 0 auto; padding: 0 2%; max-width: 35em; line-height: 1.6; }
h1, h2, p, ol, .picture { margin: 0; padding: 0; text-indent: 0; }
h1, h2, .caption, .meta, .word, .actions { font-family: sans-serif; }
h1 { font-size: 1.8em; line-height: 1.3; margin-top: .45em; }
h2 { font-size: 1.1em; margin: 1em 0 .3em; }
h1, h2 { break-after: avoid; page-break-after: avoid; }
a { color: inherit; text-decoration: underline; }
img { display: block; margin: 0 auto; max-width: 100%; height: auto; }
body.cover { padding: 0; text-align: center; max-width: none; }
.cover img { max-height: 96vh; width: auto; }
.meta, .tag, .letter { background: LIGHT; color: DARK; font-weight: bold; }
.meta { margin: .5em 0; padding: .35em .7em; font-size: .87em; border-radius: .4em; }
.tag, .letter { display: inline; padding: .12em .5em; border-radius: .35em; }
.subtitle { font-size: 1.18em; margin: .25em 0 .8em; }
.lead { font-size: 1.08em; margin: .75em 0; }
.small { font-size: .86em; margin: .65em 0; }
.page { font-size: .9em; font-weight: normal; margin: .5em 0 .55em; }
.picture, .word, li, .actions, .english { break-inside: avoid; page-break-inside: avoid; }
.picture img { border-radius: .55em; max-height: 55vh; width: auto; }
.caption { margin: .55em 0; font-size: .9em; line-height: 1.6; }
.story { text-align: left; font-size: SIZEem; line-height: 2.02; margin: .4em 0 .25em; }
rt { font-family: sans-serif; font-size: .48em; font-weight: normal; }
rp { font-size: .62em; }
.landmarks { display: none; }
.english { font-size: 1.05em; line-height: 1.5; text-align: left; }
.english strong { font-weight: bold; border-bottom: .08em solid DARK; }
.reading, .-epub-media-overlay-active { color: #302111; background: #ffecac; }
.word { margin: .6em 0; border-left: .25em solid DARK; padding-left: .65em; }
.word b { padding-right: .5em; }
.actions { text-align: center; font-size: .9em; margin: 1em 0 .5em; }
ol { list-style-type: none; }
li { margin: .2em 0; padding: .25em 0; border-bottom: 1px solid #b6bbb5; }
li a { display: block; text-decoration: none; }
.choices li { padding: .55em 0; }
.answer { background: LIGHT; color: DARK; padding: .8em; border-radius: .45em; margin: 1em 0; }
"""


def check(ok, *context):
    if not ok:
        raise ValueError(' '.join(map(str, context)))


def digest(data):
    return sha256(data).hexdigest()


def filename(b):
    return f"L{b['level']} {LEVELS[b['level']-1][0]}/{b['n']:02d} {b['title']}.epub"


def clock(ms):
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d}.{ms % 1000:03d}'


def uid(b):
    return uuid5(NAMESPACE_URL, 'urn:paperstage:littlefox:epub:' + b['slug']).urn


def source(b):
    """Check the archival manuscript and its shared English story and recording."""
    slug = b['slug']
    pub = json.loads((PAGES / slug / 'book.json').read_text(encoding='utf8'))
    popup = json.loads((CONTENT / 'popups' / (slug + '.json')).read_text(encoding='utf8'))
    audio = json.loads((CONTENT / 'narration' / (slug + '.json')).read_text(encoding='utf8'))
    check(digest((PAGES / slug / 'voice.mp3').read_bytes()) == audio['audioHash'], slug, 'MP3')
    lines = json.dumps([p[1] for p in b['pages']], ensure_ascii=False, separators=(',', ':'))
    check(digest(lines.encode('utf8')) == audio['textHash'], slug, 'recording text')

    # Only the archive retains translated copy, ruby and its original quiz.
    question, choices, answer, explanation = b['quiz']
    check(len(choices) == 3 and 0 <= answer < len(choices) and all(HAN.search(s) for s in
          [b['title'], b['blurb'], question, *choices, explanation]), slug, 'print metadata')
    check(len(b['discoveries']) == len(PINYIN[slug]) == len(b['pages']), slug, 'print pages')
    topics = {'自然科学': 'Nature', '奇幻想象': 'Fantasy', '情绪成长': 'Feelings', '生活认知': 'Everyday life',
              '探索冒险': 'Adventure', '友情与爱': 'Friendship', '人文艺术': 'Arts'}
    guide = pub['guide']
    check(pub['id'] == slug and pub['locale'] == 'en-US' and pub['title'] == pub['cover']['title'] == b['en']
          and guide['level'] == b['level'] and guide['topic'] == topics[b['topic']]
          and guide['blurb'] == popup['blurb'], slug, 'English metadata')
    check(guide['quiz'] == popup['quiz'], slug, 'English quiz')
    check(len(b['pages']) == len(pub['spreads']) == len(popup['pages']), slug, 'pages')
    check(guide['discoveries'] == [{k: v for k, v in p.items() if k != 'gloss'} for p in popup['pages']],
          slug, 'English discoveries')
    clips = audio['clips']
    # Shared vocabulary audio lives in separate files and can never be in the story prefix.
    words = min((clip[0] for k, clip in clips.items() if k.startswith('word-') and len(clip) == 2),
                default=audio['durationMs'])
    times = []
    for i, (zh, en, word, gloss, alt) in enumerate(b['pages'], 1):
        check(HAN.search(zh) and HAN.search(gloss) and len(HAN.findall(zh)) == len(PINYIN[slug][i-1].split())
              and all(HAN.search(s) for s in b['discoveries'][i-1][:3]), slug, i, 'print text')
        spread = pub['spreads'][i-1]
        sentence, = spread['sentences']
        check(sentence['text'] == en and spread['sceneLayers'][0]['asset']['alt'] == alt, slug, i, 'story')
        hotspot, = spread['hotspots']
        check(hotspot['spokenWord'] == word and hotspot['label'] == spread['title'] == popup['pages'][i-1]['gloss'],
              slug, i, 'word')
        track = [t for t in spread['audioTracks'] if t['role'] == 'narration']
        key = f'en{i}'
        if key not in clips:
            check(not track and 'audioTrackId' not in sentence and
                  spread['autoPlayTimeline']['totalDurationMs'] == audio.get('readAlongMs', {}).get(key),
                  slug, i, 'unmarked gap')
            continue
        start, length = clips[key]
        check(len(track) == 1 and sentence.get('audioTrackId') == track[0]['id'] == key and
              track[0]['src'] == f'/books/{slug}/voice.mp3' and
              [w['startMs'] for w in sentence['words']] == audio['wordStarts'][key] and
              [track[0]['startMs'], track[0]['durationMs']] == [start, length], slug, i, 'timing')
        check(start == (times[-1][1] + 165 if times else 0) and length > 0, slug, i, 'gap')
        times.append((start, start + length))
    check(len(times) == (0 if slug == 'grumpy-little-train' else len(b['pages'])), slug, 'coverage')
    check(not times or words >= times[-1][1] + 65, slug, 'word boundary')
    return times


def ffmpeg(*args):
    subprocess.run(['ffmpeg', '-nostdin', '-hide_banner', '-loglevel', 'error', '-xerror',
                    '-cpucount', '1', '-filter_threads', '1', '-threads', '1', *args], check=True)


def prefix(b, end):
    # Copy MPEG frames, including a small part of the 165 ms silence before the
    # word list. A seekable output preserves the gapless playback information.
    with TemporaryDirectory() as tmp:
        track = Path(tmp) / 'story.mp3'
        ffmpeg('-i', PAGES / b['slug'] / 'voice.mp3', '-t', clock(end + 40), '-map', '0:a:0',
               '-map_metadata', '-1', '-codec:a', 'copy', '-id3v2_version', '0', '-write_xing', '1', track)
        return track.read_bytes()


def jpeg(path):
    # EPUB core image type, same pixels in each direction as the approved WebP.
    out = BytesIO()
    with Image.open(path) as im:
        check(im.mode == 'RGB', path, 'unexpected image mode')
        im.save(out, 'JPEG', quality=92, subsampling=0, optimize=True)
    return out.getvalue()


def xhtml(title, content, cls=''):
    return XML + f"""<!DOCTYPE html>
<html xmlns="{NS['h']}" xmlns:epub="{NS['epub']}" lang="zh-CN" xml:lang="zh-CN">
<head><title>{escape(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body class="{cls}">{content}</body></html>"""


def ruby(zh, readings):
    check(len(HAN.findall(zh)) == len(readings.split()), zh, 'ruby')
    sounds = iter(readings.split())
    # A word joiner in the opening fallback parenthesis keeps a syllable next
    # to its character even in engines that display ruby as ordinary text.
    return ''.join(f'<ruby>{ch}<rp>&#x2060;(</rp><rt>{escape(next(sounds))}</rt><rp>)</rp></ruby>'
                   if HAN.fullmatch(ch) else escape(ch) for ch in zh)


def emphasized(en, target):
    match = re.search(r'(?<![a-z])' + re.escape(target) + r'(?![a-z])', en, re.I)
    check(match, en, target)
    return (escape(en[:match.start()]) + '<strong>' + escape(match.group()) +
            '</strong>' + escape(en[match.end():]))


def chapter(b, n):
    zh, en, word, gloss, alt = b['pages'][n-1]
    label = f"{b['title']} · 第 {n} 页"
    return xhtml(label, f"""
<h1 class="page"><span class="tag">{n:02d} / {len(b['pages']):02d}</span>　{escape(b['title'])}</h1>
<div class="picture"><img src="page-{n}.jpg" lang="en" xml:lang="en" alt="{escape(alt)}"/>
<p class="caption"><b class="tag">找一找</b>　<span id="question">{escape(b['discoveries'][n-1][0])}</span></p></div>
<p class="story" id="zh">{ruby(zh, PINYIN[b['slug']][n-1])}</p>
<p class="english" id="en" lang="en" xml:lang="en">{emphasized(en, word)}</p>
<p class="word"><b id="word" lang="en" xml:lang="en">{escape(word)}</b> <span id="gloss">{escape(gloss)}</span></p>
""", 'chapter')


def toc(b):
    entries = [('cover', '封面'), ('nav', '关于本书与目录')]
    entries.extend((f'page-{n}', f'第 {n} 页　{p[2]} · {p[3]}') for n, p in enumerate(b['pages'], 1))
    return entries + [('quiz', '读后想一想'), ('answer', '参考答案与故事里的词')]


def front(b, narrated):
    label, ages, _, _ = LEVELS[b['level']-1]
    note = ('支持 EPUB 同步朗读的阅读器可播放英文正文。' if narrated else
            '这一本适合亲子共读，请和孩子一起朗读。')
    listing = ''.join(f'<li><a href="{key}.xhtml">{escape(title)}</a></li>' for key, title in toc(b))
    return xhtml(b['title'], f"""
<header><p class="meta">小狐绘本馆　{b['n']:02d} / 50　·　{escape(b['topic'])}</p>
<h1>{escape(b['title'])}</h1>
<p class="subtitle" lang="en" xml:lang="en">{escape(b['en'])}</p></header>
<p><span class="tag">{label}　{ages}</span></p>
<p class="lead">{escape(b['blurb'])}</p>
<p class="small">{note}</p>
<p><a href="page-1.xhtml">开始阅读</a></p>
<nav epub:type="toc" id="toc"><h2>目录</h2><ol>{listing}</ol></nav>
<nav epub:type="landmarks" hidden="hidden" class="landmarks"><h2>阅读导航</h2><ol>
<li><a epub:type="cover" href="cover.xhtml">封面</a></li>
<li><a epub:type="toc" href="nav.xhtml#toc">目录</a></li>
<li><a epub:type="bodymatter" href="page-1.xhtml">正文</a></li>
</ol></nav>""", 'intro')


def review(b):
    question, choices, index, explanation = b['quiz']
    options = ''.join(f'<li><b class="letter">{letter}</b>　<span>{escape(text)}</span></li>'
                      for letter, text in zip('ABC', choices))
    words = ''.join(f'<li><a href="page-{n}.xhtml"><b lang="en" xml:lang="en">{escape(p[2])}</b>'
                    f'　{escape(p[3])}　·　第 {n} 页</a></li>' for n, p in enumerate(b['pages'], 1))
    quiz = xhtml('读后想一想', f"""
<p class="meta">{escape(b['title'])}</p><h1>读后想一想</h1>
<p class="lead" id="quiz">{escape(question)}</p><ol class="choices">{options}</ol>
<p class="actions"><a href="answer.xhtml">查看参考答案</a>　·　<a href="nav.xhtml#toc">回到目录</a></p>""", 'quiz')
    answer = xhtml('参考答案与故事里的词', f"""
<p class="meta">{escape(b['title'])}</p><h1>参考答案</h1>
<div class="answer"><b id="solution">{'ABC'[index]}　{escape(choices[index])}</b>
<p id="explanation">{escape(explanation)}</p></div>
<h2>故事里的词</h2><ol>{words}</ol>
<p class="actions"><a href="quiz.xhtml">回到问题</a>　·　<a href="page-1.xhtml">再读一遍</a></p>
<p class="small">小狐绘本馆　·　PaperStage</p>""", 'review')
    return quiz, answer


def ncx(b):
    points = ''.join(f'<navPoint id="pt{n}" playOrder="{n}"><navLabel><text>{escape(label)}</text>'
                     f'</navLabel><content src="{key}.xhtml"/></navPoint>'
                     for n, (key, label) in enumerate(toc(b), 1))
    return XML + f"""<ncx xmlns="{NS['ncx']}" version="2005-1" xml:lang="zh-CN">
<head><meta name="dtb:uid" content="{uid(b)}"/><meta name="dtb:depth" content="1"/>
<meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>
<docTitle><text>{escape(b['title'])}</text></docTitle><navMap>{points}</navMap></ncx>"""


def overlay(n, start, end):
    return XML + f"""<smil xmlns="{NS['s']}" version="3.0">
<body><par><text src="page-{n}.xhtml#en"/>
<audio src="story.mp3" clipBegin="{clock(start)}" clipEnd="{clock(end)}"/></par></body></smil>"""


def opf(b, files, times, modified):
    label, age, _, _ = LEVELS[b['level']-1]
    manifest = []
    for path in files:
        key, ext = path.split('.')
        attr = ''
        if path == 'cover.jpg':
            key, attr = 'cover-image', ' properties="cover-image"'
        elif path == 'nav.xhtml':
            attr = ' properties="nav"'
        elif ext == 'jpg':
            key = 'image-' + key
        elif ext == 'xhtml' and key.startswith('page-') and times:
            attr = f' media-overlay="mo-{key}"'
        elif ext == 'smil':
            key = 'mo-' + key
        manifest.append(f'<item id="{key}" href="{path}" media-type="{TYPES[ext]}"{attr}/>')
    spine = ''.join(f'<itemref idref="{key}"/>' for key, _ in toc(b))
    media = ''
    if times:
        media = '<meta property="media:active-class">reading</meta>'
        media += f'<meta property="media:duration">{clock(sum(y-x for x, y in times))}</meta>'
        media += ''.join(f'<meta property="media:duration" refines="#mo-page-{n}">{clock(y-x)}</meta>'
                         for n, (x, y) in enumerate(times, 1))
    return XML + f"""<package xmlns="{NS['o']}" version="3.0" unique-identifier="uid" xml:lang="zh-CN">
<metadata xmlns:dc="{NS['d']}">
<dc:identifier id="uid">{uid(b)}</dc:identifier>
<dc:title>{escape(b['title'])} · {escape(b['en'])}</dc:title>
<dc:creator>PaperStage</dc:creator><dc:publisher>小狐绘本馆</dc:publisher>
<dc:language>zh-CN</dc:language><dc:language>en</dc:language>
<dc:subject>{escape(b['topic'])}</dc:subject><dc:subject>{label} {age}</dc:subject>
<dc:description>{escape(b['blurb'])}</dc:description>
<meta property="dcterms:modified">{modified}</meta>
<meta property="belongs-to-collection" id="series">小狐绘本馆</meta>
<meta refines="#series" property="collection-type">series</meta>
<meta refines="#series" property="group-position">{b['n']}</meta>
<meta name="cover" content="cover-image"/>{media}
</metadata><manifest>{''.join(manifest)}</manifest><spine toc="toc">{spine}</spine></package>"""


def write(z, key, data, compress=False):
    info = ZipInfo(key)
    info.compress_type = ZIP_DEFLATED if compress else ZIP_STORED
    z.writestr(info, data)


def build(b, modified):
    folder = PAGES / b['slug']
    times = source(b)
    _, _, dark, light = LEVELS[b['level']-1]
    size = ['1.52', '1.39', '1.26', '1.18', '1.13'][b['level']-1]
    files = {
        'style.css': CSS.replace('LIGHT', light).replace('DARK', dark).replace('SIZE', size),
        'cover.jpg': jpeg(folder / 'cover.webp'),
        'cover.xhtml': xhtml('封面', f'<img src="cover.jpg" alt="{escape(b["title"])}"/>', 'cover'),
        'nav.xhtml': front(b, bool(times)), 'toc.ncx': ncx(b),
    }
    for n in range(1, len(b['pages']) + 1):
        files[f'page-{n}.jpg'] = jpeg(folder / f'page-{n}.webp')
        files[f'page-{n}.xhtml'] = chapter(b, n)
    files['quiz.xhtml'], files['answer.xhtml'] = review(b)
    if times:
        files['story.mp3'] = prefix(b, times[-1][1])
        for n, (x, y) in enumerate(times, 1):
            files[f'page-{n}.smil'] = overlay(n, x, y)
    stream = BytesIO()
    with ZipFile(stream, 'w') as z:
        write(z, 'mimetype', MIME)
        write(z, 'META-INF/container.xml', CONTAINER, True)
        write(z, 'EPUB/book.opf', opf(b, files, times, modified), True)
        for path, data in files.items():
            write(z, 'EPUB/' + path, data, isinstance(data, str))
    return stream.getvalue()


def export(output, books):
    stamp = datetime.fromtimestamp(int(os.environ.get('SOURCE_DATE_EPOCH', datetime.now().timestamp())),
                                   timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    output.mkdir(parents=True, exist_ok=True)
    with ZipFile(output / ARCHIVE, 'w') as z:
        for b in books:
            name = filename(b)
            path = output / name
            path.parent.mkdir(exist_ok=True)
            data = build(b, stamp)
            path.write_bytes(data)
            write(z, name, data)
            print('Exported', name, len(data), flush=True)


def epubcheck(jar, output, books):
    # Reuse one JVM for the unmodified W3C command-line checker. Source-file mode
    # leaves no .class files and runs the same CLI with a fresh checker per book.
    runner = """
import com.adobe.epubcheck.tool.EpubChecker;
class CheckBooks {
    public static void main(String[] args) {
        for (int i = 0; i < args.length; i += 2) {
            System.out.println("Checking " + args[i]);
            int result = new EpubChecker().run(new String[] {
                args[i], "--locale", "en", "--failonwarnings", "--json", args[i+1]
            });
            if (result != 0) System.exit(result);
        }
    }
}
"""
    results = {}
    with TemporaryDirectory() as tmp:
        entry = Path(tmp) / 'CheckBooks.java'
        entry.write_text(runner, encoding='utf8')
        cmd = ['java', '-XX:ActiveProcessorCount=1', '-Xmx384m', '-Djava.awt.headless=true',
               '-cp', jar, entry]
        for b in books:
            cmd.extend([output / filename(b), Path(tmp) / (b['slug'] + '.json')])
        subprocess.run(cmd, check=True)
        for b in books:
            report = json.loads((Path(tmp) / (b['slug'] + '.json')).read_text(encoding='utf8'))
            checker, pub = report['checker'], report['publication']
            check(checker['filename'] == Path(filename(b)).name and pub['identifier'] == uid(b)
                  and pub['nSpines'] == len(b['pages']) + 4 and pub['renditionLayout'] == 'reflowable'
                  and not pub['isScripted'] and pub['hasAudio'] == (b['slug'] != 'grumpy-little-train')
                  and not any(checker[k] for k in ('nFatal', 'nError', 'nWarning')), b['slug'], checker)
            results[b['slug']] = {k: checker[k] for k in ('checkerVersion', 'nFatal', 'nError', 'nWarning')}
    return results


def verify_audio(b, data, end):
    """Compare every decoded sample up through the trailing silence, not just duration."""
    with TemporaryDirectory() as tmp:
        clip = Path(tmp) / 'story.mp3'
        clip.write_bytes(data)
        original = Path(tmp) / 'original.pcm'
        exported = Path(tmp) / 'exported.pcm'
        fmt = ['-ac', '1', '-ar', '24000', '-f', 's16le']
        ffmpeg('-t', clock(end + 150), '-i', PAGES / b['slug'] / 'voice.mp3',
               '-threads', '1', '-i', clip, '-map', '0:a:0', *fmt, original,
               '-map', '1:a:0', *fmt, exported)
        samples = exported.read_bytes()
        # 24 samples per millisecond, 16-bit mono. The shortest padding before vocabulary is >= 65 ms.
        check(end * 48 <= len(samples) < (end + 65) * 48 and original.read_bytes().startswith(samples),
              b['slug'], 'audio truncation, offset or vocabulary leak')
        return {'sha256': digest(data), 'pcmPrefixMatches': True,
                'trailingMs': round(len(samples) / 48 - end, 3)}


def text(element):
    return ''.join(element.itertext())


def field(root, key):
    return text(root.find(f'.//*[@id="{key}"]'))


def verify_book(b, data):
    slug, pages = b['slug'], len(b['pages'])
    times = source(b)
    total = sum(y - x for x, y in times)
    row = {'path': filename(b), 'title': b['title'], 'sha256': digest(data), 'bytes': len(data),
           'pages': pages, 'questions': pages, 'words': pages, 'images': pages + 1, 'ruby': 0,
           'narratedPages': len(times), 'durationMs': total}
    with ZipFile(BytesIO(data)) as z:
        first = z.infolist()[0]
        check(z.testzip() is None and first.filename == 'mimetype' and first.compress_type == ZIP_STORED
              and not first.extra and z.read('mimetype') == MIME
              and z.read('META-INF/container.xml') == CONTAINER.encode(), slug, 'OCF')

        def read(name):
            return z.read('EPUB/' + name)

        package = ET.fromstring(read('book.opf'))
        check(package.get('version') == '3.0' and package.findtext('.//d:identifier', namespaces=NS) == uid(b)
              and package.findtext('.//d:description', namespaces=NS) == b['blurb'], slug, 'package')
        manifest = {item.get('id'): item for item in package.findall('o:manifest/o:item', NS)}
        files = {item.get('href') for item in manifest.values()}
        expected = {key + '.xhtml' for key, _ in toc(b)} | {'style.css', 'toc.ncx', 'cover.jpg'}
        expected.update(f'page-{n}.jpg' for n in range(1, pages+1))
        if times:
            expected |= {'story.mp3', *(f'page-{n}.smil' for n in range(1, pages+1))}
        names = {'mimetype', 'META-INF/container.xml', 'EPUB/book.opf'} | {'EPUB/' + p for p in files}
        check(files == expected and set(z.namelist()) == names and len(z.namelist()) == len(names)
              and manifest['cover-image'].get('properties') == 'cover-image'
              and manifest['nav'].get('properties') == 'nav', slug, 'manifest')
        keys = [key for key, label in toc(b)]
        check([node.get('idref') for node in package.findall('o:spine/o:itemref', NS)] == keys,
              slug, 'spine')
        docs = {k: ET.fromstring(read(k)) for k in files if k.endswith('.xhtml')}
        for name, doc in docs.items():
            for node in doc.iter():
                target = node.get('href') or node.get('src')
                if target:
                    path, _, fragment = target.partition('#')
                    check(path in files and (not fragment or
                          docs[path].find(f'.//*[@id="{fragment}"]') is not None), slug, name, target)
        intro = docs['nav.xhtml']
        check(all(s in text(intro) for s in (b['title'], b['en'], b['blurb'], b['topic'],
                                            *LEVELS[b['level']-1][:2])), slug, 'intro')
        links = intro.findall('.//h:nav[@id="toc"]//h:a', NS)
        check([(a.get('href'), text(a)) for a in links] ==
              [(k + '.xhtml', label) for k, label in toc(b)], slug, 'navigation')
        legacy = ET.fromstring(read('toc.ncx'))
        check([n.get('src') for n in legacy.findall('.//ncx:content', NS)] ==
              [k + '.xhtml' for k in keys], slug, 'NCX')

        for key in ['cover', *(f'page-{n}' for n in range(1, pages+1))]:
            img, = docs[key + '.xhtml'].findall('.//h:img', NS)
            check(img.get('src') == key + '.jpg' and img.get('alt'), slug, key, 'image')
            with Image.open(PAGES / slug / (key + '.webp')) as original, \
                    Image.open(BytesIO(read(key + '.jpg'))) as copy:
                check(original.size == copy.size and copy.format == 'JPEG'
                      and max(ImageStat.Stat(ImageChops.difference(original, copy)).rms) < 10,
                      slug, key, 'image mismatch')
        durations = {n.get('refines', 'all'): n.text for n in
                     package.findall('o:metadata/o:meta[@property="media:duration"]', NS)}
        check(len(durations) == (pages + 1 if times else 0), slug, 'durations')
        for n, (zh, en, word, gloss, _) in enumerate(b['pages'], 1):
            key = f'page-{n}'
            doc = docs[key + '.xhtml']
            para = doc.find('.//h:p[@id="zh"]', NS)
            actual = (para.text or '') + ''.join(r.text + (r.tail or '') for r in para)
            sounds = [r.text for r in para.findall('h:ruby/h:rt', NS)]
            row['ruby'] += len(sounds)
            check(actual == zh and sounds == PINYIN[slug][n-1].split(), slug, key, 'Chinese or pinyin')
            check(field(doc, 'en') == en and field(doc, 'word') == word and field(doc, 'gloss') == gloss
                  and field(doc, 'question') == b['discoveries'][n-1][0], slug, key, 'story text')
            mo = manifest[key].get('media-overlay')
            check(bool(mo) == bool(times), slug, key, 'overlay coverage')
            if mo:
                start, end = times[n-1]
                smil = ET.fromstring(read(manifest[mo].get('href')))
                audio, = smil.findall('s:body/s:par/s:audio', NS)
                target, = smil.findall('s:body/s:par/s:text', NS)
                check(audio.attrib == dict(src='story.mp3', clipBegin=clock(start), clipEnd=clock(end))
                      and target.get('src') == key + '.xhtml#en'
                      and durations['#' + mo] == clock(end-start), slug, key, 'SMIL')
        if times:
            check(durations['all'] == clock(total), slug, 'overlay duration')
            row['audio'] = verify_audio(b, read('story.mp3'), times[-1][1])
        question, options, correct, explanation = b['quiz']
        quiz, answer = docs['quiz.xhtml'], docs['answer.xhtml']
        check(field(quiz, 'quiz') == question and
              [text(x) for x in quiz.findall('.//h:li/h:span', NS)] == options
              and field(answer, 'solution') == 'ABC'[correct] + '　' + options[correct]
              and field(answer, 'explanation') == explanation, slug, 'quiz')
        check([text(x) for x in answer.findall('.//h:li/h:a', NS)] ==
              [f'{p[2]}　{p[3]}　·　第 {n} 页' for n, p in enumerate(b['pages'], 1)], slug, 'glossary')

    with fitz.open(stream=data, filetype='epub') as book:
        book.layout(width=360, height=740, fontsize=14)
        check(book.chapter_count == len(keys) == len(book.get_toc()), slug, 'reflow navigation')
        for n, key in enumerate(keys):
            page = book[n, 0]
            if key.startswith('page-') or key == 'cover':
                check(page.get_image_info(), slug, key, 'missing illustration at phone width')
            else:
                check(page.get_text().strip(), slug, key, 'empty chapter')
        row['reflowPages360x740'] = len(book)
    return row


def verify(output, books, jar):
    archive = output / ARCHIVE
    rows = {}
    with ZipFile(archive) as z:
        check(z.namelist() == [filename(b) for b in books] and z.testzip() is None, 'archive')
        for b in books:
            data = z.read(filename(b))
            check(data == (output / filename(b)).read_bytes(), b['slug'], 'file differs from ZIP')
            rows[b['slug']] = verify_book(b, data)
            print('PASS', filename(b), flush=True)
    totals = {k: sum(r[k] for r in rows.values()) for k in
              ('pages', 'images', 'questions', 'words', 'ruby', 'narratedPages', 'durationMs')}
    check(len(rows) == 50 and totals['pages'] == 360 and totals['narratedPages'] == 354, totals)
    audit = {'archive': digest(archive.read_bytes()), 'bytes': archive.stat().st_size,
             'totals': totals, 'books': rows}
    if jar:
        checks = epubcheck(jar, output, books)
        for slug, result in checks.items():
            rows[slug]['epubcheck'] = result
    name = 'epub-checks.json' if jar else 'epub-local-checks.json'
    (output / name).write_text(json.dumps(audit, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print('PASS', len(rows), 'EPUBs', totals, output / name)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=ROOT / 'dist' / 'epub')
    parser.add_argument('--verify-only', action='store_true')
    parser.add_argument('--epubcheck', type=Path, help='W3C EPUBCheck JAR (keep its lib/ directory)')
    args = parser.parse_args()
    if args.epubcheck and not args.epubcheck.is_file():
        parser.error('EPUBCheck JAR not found')
    books = load_books()
    if not args.verify_only:
        export(args.out, books)
    verify(args.out, books, args.epubcheck)


if __name__ == '__main__':
    main()
