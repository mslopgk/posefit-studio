#!/usr/bin/env python
"""
개발용 정적 서버.

`python -m http.server` 와 달리 캐시를 끄고(Cache-Control: no-store) 돌기 때문에
JS/CSS 를 고친 뒤 새로고침하면 항상 새 파일이 실행된다.
(기본 http.server 는 Last-Modified 만 주므로 크롬이 모듈을 캐시에서 꺼내 써서,
 코드를 고쳐도 반영되지 않는 것처럼 보이는 일이 생긴다)

사용:
    python tools/serve.py                 # 127.0.0.1:8777 (이 PC 에서만)
    python tools/serve.py --host 0.0.0.0  # 네트워크 전체에 공개
    python tools/serve.py --port 9000
    python tools/serve.py --allow-snapshot     # test/visual.html 이 콘택트시트를 저장하게 허용
"""
from __future__ import annotations

import argparse
import functools
import http.server
import os
import re
import socketserver
import sys
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SNAPSHOT_DIR = os.path.join(ROOT, 'test', 'snapshots')
MAX_SNAPSHOT = 32 * 1024 * 1024

EXTRA_TYPES = {
    '.webp': 'image/webp',
    '.mjs': 'text/javascript',
    '.task': 'application/octet-stream',
}


# 프록시/터널을 거쳐 들어온 요청이 붙이는 헤더. 하나라도 있으면 외부 요청으로 본다.
FORWARD_HEADERS = (
    'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto',
    'cf-connecting-ip', 'cf-ray', 'forwarded', 'via',
)


class Handler(http.server.SimpleHTTPRequestHandler):
    # 스냅샷 저장 허용 여부. --allow-snapshot 으로만 켜진다.
    allow_snapshot = False
    # 기본값은 HTTP/1.0 이라 응답마다 연결을 끊는다. 터널(cloudflared) 뒤에서
    # 동시 요청이 몰리면 이미지 일부가 실패하므로 keep-alive 를 켠다.
    # SimpleHTTPRequestHandler 는 파일 응답에 Content-Length 를 정확히 실어 주므로 안전하다.
    protocol_version = 'HTTP/1.1'

    def end_headers(self):
        # 개발 중에는 무조건 새로 받아 온다.
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        # 웹캠(getUserMedia)은 보안 컨텍스트가 필요하다. localhost 는 허용되지만
        # 다른 기기에서 http 로 접속하면 브라우저가 카메라를 막는다는 점을 헤더로 남겨 둔다.
        self.send_header('Permissions-Policy', 'camera=(self)')
        super().end_headers()

    def do_POST(self):
        """
        시각 테스트가 합성한 콘택트시트를 디스크에 저장한다.
        POST /__snapshot?name=<이름>  (본문 = PNG 바이트)

        로컬(루프백)에서 온 요청만 받는다. --host 0.0.0.0 으로 외부에 열어 둔
        상태에서 아무나 파일을 쓰게 두면 안 된다.
        """
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != '/__snapshot' or not self.allow_snapshot:
            self.send_error(404, 'Not Found')
            return

        # cloudflared 같은 터널은 서버에 127.0.0.1 로 접속하므로 client_address 만으로는
        # 외부 요청을 구분할 수 없다. 프록시가 붙이는 헤더도 함께 본다.
        if self.client_address[0] not in ('127.0.0.1', '::1'):
            self.send_error(403, 'snapshot is local-only')
            return
        for name in FORWARD_HEADERS:
            if self.headers.get(name):
                self.send_error(403, f'snapshot refused: proxied request ({name})')
                return

        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_SNAPSHOT:
            self.send_error(413, 'bad Content-Length')
            return

        query = urllib.parse.parse_qs(parsed.query)
        raw = (query.get('name') or ['sheet'])[0]
        # 경로 탈출 방지: 안전한 문자만 남긴다
        name = re.sub(r'[^A-Za-z0-9._-]', '-', raw)[:64] or 'sheet'
        if not name.lower().endswith('.png'):
            name += '.png'

        body = self.rfile.read(length)
        os.makedirs(SNAPSHOT_DIR, exist_ok=True)
        dst = os.path.join(SNAPSHOT_DIR, name)
        with open(dst, 'wb') as fh:
            fh.write(body)
        rel = os.path.relpath(dst, ROOT).replace(os.sep, '/')
        print(f'스냅샷 저장: {rel} ({len(body) // 1024}KB)')

        payload = rel.encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain; charset=utf-8')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def guess_type(self, path):
        ext = os.path.splitext(path)[1].lower()
        if ext in EXTRA_TYPES:
            return EXTRA_TYPES[ext]
        return super().guess_type(path)

    def log_message(self, fmt, *args):
        # 404 와 5xx 만 남긴다 (정상 요청 로그로 콘솔이 묻히지 않게)
        status = str(args[1]) if len(args) > 1 else ''
        if status.startswith('4') or status.startswith('5'):
            sys.stderr.write(f'{self.address_string()} {fmt % args}\n')


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main() -> int:
    ap = argparse.ArgumentParser(description='포즈핏 스튜디오 개발 서버')
    ap.add_argument('--host', default='127.0.0.1')
    ap.add_argument('--port', type=int, default=8777)
    ap.add_argument(
        '--allow-snapshot', action='store_true',
        help='test/visual.html 이 콘택트시트를 test/snapshots/ 에 저장하도록 허용. '
             '파일을 쓰는 기능이므로 기본은 꺼져 있고, 외부에 공개한 상태에서는 켜지 말 것.',
    )
    args = ap.parse_args()

    Handler.allow_snapshot = args.allow_snapshot

    handler = functools.partial(Handler, directory=ROOT)
    with Server((args.host, args.port), handler) as httpd:
        where = 'localhost' if args.host in ('127.0.0.1', 'localhost') else args.host
        print(f'포즈핏 스튜디오: http://{where}:{args.port}/')
        if args.host == '0.0.0.0':
            print('네트워크 전체에 공개됨. 원격 접속 시 웹캠은 https 가 아니라 동작하지 않습니다.')
        if args.allow_snapshot:
            print('스냅샷 저장 허용 (POST /__snapshot). 외부 공개 중에는 끄는 것을 권합니다.')
        print('종료: Ctrl+C')
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print('\n종료')
    return 0


if __name__ == '__main__':
    sys.exit(main())
