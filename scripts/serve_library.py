"""用 Python 3 直接读取 LittleFox-Web.zip，在本机打开绘本馆。只使用标准库。"""
import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
from zipfile import BadZipFile, ZipFile

TYPES = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
    '.webp': 'image/webp', '.png': 'image/png', '.woff': 'font/woff', '.mp3': 'audio/mpeg',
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
            raise ValueError('文件大小与绘本馆不符')
        if (not name.isascii() or '\\' in name or any(p in ('', '.', '..') for p in name.split('/'))
                or name in files or Path(name).suffix not in TYPES):
            raise ValueError('请使用原始 PWA 部署包')
        files[name] = item
    for name in ('index.html', 'manifest.webmanifest', 'sw.js', 'books/index.json'):
        if name not in files:
            raise ValueError('没有找到绘本馆的 ' + name)
    catalog = json.loads(z.read('books/index.json'))
    if (not isinstance(catalog, dict) or not isinstance(catalog.get('books'), list)
            or len(catalog['books']) != 50):
        raise ValueError('需要包含 50 本书的绘本馆部署包')
    for book in catalog['books']:
        if not isinstance(book, dict) or 'books/' + str(book.get('slug')) + '/book.json' not in files:
            raise ValueError('书目不完整，请重新下载部署包')
    if z.testzip():
        raise ValueError('压缩包中的文件损坏，请重新下载')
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
            item = files.get('index.html' if path == '/' else path[1:] if path.startswith('/') else '')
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
    parser.add_argument('archive', type=Path, nargs='?', help='PWA 部署包的路径',
                        default=nearby if nearby.is_file() else Path('LittleFox-Web.zip'))
    parser.add_argument('--port', type=int, default=DEFAULT_PORT, help='端口，换端口会使用独立的离线缓存和阅读记录')
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('请使用 1 到 65535 之间的端口')
    try:
        with ZipFile(args.archive) as package, open_server(package, args.port) as server:
            print(f'小狐绘本馆已就绪。请在浏览器打开 http://127.0.0.1:{server.server_port}/', flush=True)
            print('只在这台电脑提供服务。阅读时请保持窗口开启，结束后按 Ctrl+C 退出。', flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    except FileNotFoundError:
        parser.error('找不到 LittleFox-Web.zip。请将它和启动脚本放在一起，或指定部署包路径。')
    except (BadZipFile, ValueError, RuntimeError) as error:
        parser.error(f'无法读取绘本部署包。{error}')
    except OSError as error:
        parser.error(f'无法启动本机书架。请检查文件权限和端口，必要时用 --port 指定空闲端口。{error}')


if __name__ == '__main__':
    main()
