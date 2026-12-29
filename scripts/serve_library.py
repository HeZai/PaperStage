"""Serve LittleFox-Web.zip on this computer using only the Python 3 standard library."""
import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
from zipfile import BadZipFile, ZipFile

TYPES = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
    '.webp': 'image/webp', '.png': 'image/png', '.woff': 'font/woff', '.woff2': 'font/woff2',
    '.mp3': 'audio/mpeg',
}
DEFAULT_PORT = 58250


def index(z):
    # Project the site from the ZIP directory only. Never unpack it or serve files next to the archive.
    files = {}
    total = 0
    for item in z.infolist():
        name = item.filename
        if item.is_dir():
            continue
        total += item.file_size
        if len(files) > 2000 or item.file_size > 16_000_000 or total > 180_000_000:
            raise ValueError('Archive exceeds the Little Fox Library size limits')
        if (not name.isascii() or '\\' in name or any(p in ('', '.', '..') for p in name.split('/'))
                or name in files or Path(name).suffix not in TYPES):
            raise ValueError('Use an unmodified Little Fox Library web archive')
        files[name] = item
    for name in ('index.html', 'manifest.webmanifest', 'sw.js', 'books/index.json'):
        if name not in files:
            raise ValueError('Missing library file ' + name)
    catalog = json.loads(z.read('books/index.json'))
    if (not isinstance(catalog, dict) or not isinstance(catalog.get('books'), list)
            or len(catalog['books']) != 50):
        raise ValueError('Expected an archive of 50 books')
    for book in catalog['books']:
        if not isinstance(book, dict) or 'books/' + str(book.get('slug')) + '/book.json' not in files:
            raise ValueError('Incomplete catalog. Download the web archive again.')
    if z.testzip():
        raise ValueError('Damaged files. Download the web archive again.')
    return files


def open_server(z, port):
    files = index(z)

    class Shelf(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass  # Avoid logging a child's reading choices.

        def do_HEAD(self):
            self.serve(False)

        def do_GET(self):
            self.serve(True)

        def serve(self, send_bytes):
            if self.headers.get('Host') != '127.0.0.1:' + str(self.server.server_port):
                self.send_error(403)
                return
            path = unquote(self.path.partition('?')[0])
            if path in ('/', '/stage/'):
                path += 'index.html'
            item = files.get(path[1:] if path.startswith('/') else '')
            if not item:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header('Content-Type', TYPES[Path(item.filename).suffix])
            self.send_header('Content-Length', str(item.file_size))
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
            self.send_header('Cache-Control', 'no-cache')
            self.end_headers()
            if send_bytes:
                try:
                    self.wfile.write(z.read(item))
                except (BrokenPipeError, ConnectionResetError):
                    pass

    return ThreadingHTTPServer(('127.0.0.1', port), Shelf)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    nearby = Path(__file__).resolve().with_name('LittleFox-Web.zip')
    parser.add_argument('archive', type=Path, nargs='?', help='path to the web archive',
                        default=nearby if nearby.is_file() else Path('LittleFox-Web.zip'))
    parser.add_argument('--port', type=int, default=DEFAULT_PORT, help='changing the local port creates separate offline storage and reading history')
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('Choose a port between 1 and 65535')
    try:
        with ZipFile(args.archive) as package, open_server(package, args.port) as server:
            print(f'Little Fox Library is ready. Open http://127.0.0.1:{server.server_port}/', flush=True)
            print('Keep this window open while you read. Press Ctrl+C to stop the local server.', flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    except FileNotFoundError:
        parser.error('Place LittleFox-Web.zip next to this script or specify its path.')
    except (BadZipFile, ValueError, RuntimeError) as error:
        parser.error(f'Could not read the web archive. {error}')
    except OSError as error:
        parser.error(f'Check file permissions and the local port. Use --port to choose another port. {error}')


if __name__ == '__main__':
    main()
