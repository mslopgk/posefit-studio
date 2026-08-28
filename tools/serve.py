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
"""
from __future__ import annotations

import argparse
import functools
import http.server
import os
import socketserver
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

EXTRA_TYPES = {
    '.webp': 'image/webp',
    '.mjs': 'text/javascript',
    '.task': 'application/octet-stream',
}


class Handler(http.server.SimpleHTTPRequestHandler):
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
    args = ap.parse_args()

    handler = functools.partial(Handler, directory=ROOT)
    with Server((args.host, args.port), handler) as httpd:
        where = 'localhost' if args.host in ('127.0.0.1', 'localhost') else args.host
        print(f'포즈핏 스튜디오: http://{where}:{args.port}/')
        if args.host == '0.0.0.0':
            print('네트워크 전체에 공개됨. 원격 접속 시 웹캠은 https 가 아니라 동작하지 않습니다.')
        print('종료: Ctrl+C')
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print('\n종료')
    return 0


if __name__ == '__main__':
    sys.exit(main())
