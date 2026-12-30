# Archival editions

The print and EPUB exporters work from the original editorial manuscripts in `content/level-*.json`. Those editions keep their original type, cover lettering, language references and questions. Their outputs are separate from the English pop-up library. Keep them outside `apps/web/dist`.

Install the packages in `scripts/requirements-print.txt`. Place LXGWWenKai-Regular.ttf, ZCOOLKuaiLe-Regular.ttf, NotoSans-Regular.ttf and NotoSans-Bold.ttf in one font directory. Use the directory in place of `/path/to/fonts` below.

## Print

```sh
python -m pip install -r scripts/requirements-print.txt
python scripts/picture_books.py --fonts /path/to/fonts --out dist/print
python scripts/picture_books.py --out dist/print --verify-only
python scripts/reading_map.py --fonts /path/to/fonts --print-dir dist/print --out dist/LittleFox-Map.pdf
python scripts/reading_sampler.py --fonts /path/to/fonts --out dist/LittleFox-Sampler.pdf
```

The map groups books by reading level and subject. The sampler includes a selection of stories and links to their positions in the collected print edition.

## EPUB

The EPUB 3 exporter uses FFmpeg for audio and can run EPUBCheck with Java. It checks the shared English manuscript, recording timings and art against the current library data. Run `npm run library:publish` first if the manuscript or pop-up data has changed.

```sh
python scripts/epub_books.py --out dist/epub --epubcheck /path/to/epubcheck-5.4.0/epubcheck.jar
python scripts/epub_books.py --out dist/epub --verify-only --epubcheck /path/to/epubcheck-5.4.0/epubcheck.jar
```

Omit `--epubcheck` to run the built-in structural and media checks alone. Playback depends on the reading application’s support for media overlays.

## Combined index

The combined index expects completed print and EPUB checks, including EPUBCheck, and the web and standalone checks listed in [the verification commands](../README.md#build-and-verify). Run those first on the same release.

```sh
python scripts/edition_report.py --fonts /path/to/fonts --print-dir dist/print --epub-dir dist/epub
```
