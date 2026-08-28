#!/usr/bin/env python
"""
생성된 의상 이미지(그린스크린)를 앱이 바로 쓸 수 있는 형태로 준비한다.

  assets/outfits/raw/*.png  →  assets/outfits/*.webp + assets/outfits/manifest.json

하는 일
  1. 크로마 그린 제거 (알파 채널 생성) + 그린 프린지(spill) 억제
  2. 알파 경계로 크롭 (여백 제거)
  3. 앵커 자동 추출: 어깨선 좌/우, 밑단 중심
     → 앱이 이 3점을 몸 좌표(어깨 좌/우, 밑단)에 아핀 변환으로 맞춘다
  4. 매니페스트(JSON) 작성

실행: python tools/prep-outfits.py
"""
from __future__ import annotations

import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, 'assets', 'outfits', 'raw')
OUT_DIR = os.path.join(ROOT, 'assets', 'outfits')

# 생성 프롬프트에서 지정한 크로마 그린
KEY_RGB = np.array([0x00, 0xB1, 0x40], dtype=np.float32)

# 사람이 붙이는 정보. 파일명 → (표시 이름, hemLeg, shoulderSpan)
#   hemLeg      : 밑단이 "골반에서 다리 길이의 몇 배" 지점인지 (0.98 = 발목)
#   shoulderSpan: 이미지의 어깨 앵커 폭을 몸의 보정어깨폭(gw) 몇 배로 보낼지.
#                 앵커는 소매 끝단까지 포함하므로 옷 종류마다 값이 다르다.
META = {
    'white-tee-jeans':     ('화이트 티 + 청바지',   0.98, 0.70),
    'gray-hoodie-jogger':  ('그레이 후디 + 조거',   0.98, 0.76),
    'navy-blazer-slacks':  ('네이비 블레이저 정장', 0.98, 0.69),
    'trench-knit-denim':   ('트렌치 + 와이드 데님', 0.98, 0.74),
    'hanbok':              ('한복 한 벌',           0.95, 0.78),
    'black-dress':         ('블랙 원피스',          0.80, 0.62),
    'linen-summer':        ('리넨 셔츠 + 반바지',   0.48, 0.72),
    'burgundy-tracksuit':  ('버건디 트랙수트',      0.98, 0.72),
}


def key_green(rgb: np.ndarray) -> np.ndarray:
    """그린 배경을 알파로 바꾼다. 반환: (h, w) float32 알파 0~1."""
    diff = rgb.astype(np.float32) - KEY_RGB
    dist = np.sqrt((diff ** 2).sum(axis=2))

    # 초록 우세도: G 가 R,B 보다 확실히 클 때만 배경 후보로 본다.
    r, g, b = rgb[..., 0].astype(np.float32), rgb[..., 1].astype(np.float32), rgb[..., 2].astype(np.float32)
    greenness = g - np.maximum(r, b)

    # 배경(알파 0) ~ 전경(알파 1) 사이를 부드럽게 잇는다.
    near = 70.0    # 이보다 가까우면 확실한 배경
    far = 150.0    # 이보다 멀면 확실한 전경
    alpha = np.clip((dist - near) / (far - near), 0.0, 1.0)
    # 초록이 강한 픽셀은 거리와 무관하게 배경 쪽으로 끌어내린다.
    alpha = np.where(greenness > 40, np.minimum(alpha, 0.0), alpha)
    alpha = np.where(greenness > 18, np.minimum(alpha, (40 - greenness) / 22.0), alpha)
    return np.clip(alpha, 0.0, 1.0).astype(np.float32)


def despill(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """반투명 경계에 남은 초록 기운을 눌러 준다."""
    out = rgb.astype(np.float32).copy()
    r, g, b = out[..., 0], out[..., 1], out[..., 2]
    limit = np.maximum(r, b)
    spill = np.maximum(g - limit, 0.0)
    edge = (alpha > 0.02) & (alpha < 0.99)
    factor = np.where(edge, 0.9, 0.55)
    out[..., 1] = g - spill * factor
    return np.clip(out, 0, 255)


def largest_component_mask(solid: np.ndarray) -> np.ndarray:
    """가장 큰 덩어리만 남긴다 (배경에 남은 얼룩 제거). 순수 numpy flood fill."""
    h, w = solid.shape
    visited = np.zeros_like(solid, dtype=bool)
    best = None
    best_size = 0
    # 세로로 훑으며 아직 방문하지 않은 전경 픽셀에서 BFS
    ys, xs = np.nonzero(solid)
    for y0, x0 in zip(ys[::37], xs[::37]):   # 성능을 위해 시드를 듬성듬성
        if visited[y0, x0]:
            continue
        stack = [(y0, x0)]
        comp = []
        visited[y0, x0] = True
        while stack:
            y, x = stack.pop()
            comp.append((y, x))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and solid[ny, nx] and not visited[ny, nx]:
                    visited[ny, nx] = True
                    stack.append((ny, nx))
        if len(comp) > best_size:
            best_size = len(comp)
            best = comp
    mask = np.zeros_like(solid, dtype=bool)
    if best:
        idx = np.array(best)
        mask[idx[:, 0], idx[:, 1]] = True
    return mask


def anchors_from_alpha(alpha: np.ndarray) -> dict:
    """
    어깨선 좌/우와 밑단 중심을 알파 마스크에서 찾는다.
    어깨는 "위에서 조금 내려온 지점의 좌우 끝", 밑단은 "가장 아래 행의 중심".
    """
    h, w = alpha.shape
    solid = alpha > 0.5
    rows = np.nonzero(solid.any(axis=1))[0]
    cols = np.nonzero(solid.any(axis=0))[0]
    if len(rows) == 0 or len(cols) == 0:
        raise ValueError('전경이 없습니다')

    top, bottom = int(rows[0]), int(rows[-1])
    height = bottom - top + 1

    # 어깨 솔기: 위에서 6% 내려온 행. 목/후드 때문에 최상단은 피한다.
    shoulder_y = min(bottom, top + max(2, int(height * 0.06)))
    band = solid[shoulder_y:shoulder_y + max(2, int(height * 0.02)), :]
    band_cols = np.nonzero(band.any(axis=0))[0]
    if len(band_cols) < 2:
        band_cols = cols
    sh_left, sh_right = int(band_cols[0]), int(band_cols[-1])

    # 밑단: 가장 아래 5% 구간의 좌우 중심
    hem_band = solid[max(top, bottom - max(2, int(height * 0.05))):bottom + 1, :]
    hem_cols = np.nonzero(hem_band.any(axis=0))[0]
    hem_x = float((hem_cols[0] + hem_cols[-1]) / 2) if len(hem_cols) else (sh_left + sh_right) / 2

    return {
        'shoulderL': [sh_right / w, shoulder_y / h],   # 화면 오른쪽 = 인물의 왼쪽
        'shoulderR': [sh_left / w, shoulder_y / h],
        'hem': [hem_x / w, bottom / h],
    }


def process(path: str) -> dict | None:
    name = os.path.splitext(os.path.basename(path))[0]
    img = Image.open(path).convert('RGB')
    rgb = np.asarray(img)

    alpha = key_green(rgb)
    solid = alpha > 0.5
    if solid.sum() < rgb.shape[0] * rgb.shape[1] * 0.01:
        print(f'  {name}: 전경이 너무 작습니다 (키잉 실패)')
        return None

    keep = largest_component_mask(solid)
    # 큰 덩어리 밖의 얼룩은 지운다 (경계의 반투명은 살림)
    alpha = np.where(keep | (alpha < 0.5), alpha, alpha)
    alpha = alpha * (keep | (alpha <= 0.5))
    rgb = despill(rgb, alpha)

    # 알파 bbox 로 크롭
    ys = np.nonzero((alpha > 0.02).any(axis=1))[0]
    xs = np.nonzero((alpha > 0.02).any(axis=0))[0]
    pad = 4
    y0, y1 = max(0, ys[0] - pad), min(alpha.shape[0], ys[-1] + 1 + pad)
    x0, x1 = max(0, xs[0] - pad), min(alpha.shape[1], xs[-1] + 1 + pad)
    rgb = rgb[y0:y1, x0:x1]
    alpha = alpha[y0:y1, x0:x1]

    rgba = np.dstack([rgb, alpha * 255]).astype(np.uint8)
    out_img = Image.fromarray(rgba, mode='RGBA')

    # 렌더에 필요한 해상도만 남긴다 (세로 1100px 상한)
    max_h = 1100
    if out_img.height > max_h:
        ratio = max_h / out_img.height
        out_img = out_img.resize((max(1, round(out_img.width * ratio)), max_h), Image.LANCZOS)
        alpha_small = np.asarray(out_img)[..., 3].astype(np.float32) / 255.0
    else:
        alpha_small = alpha

    anchors = anchors_from_alpha(alpha_small)

    dst = os.path.join(OUT_DIR, f'{name}.webp')
    out_img.save(dst, 'WEBP', quality=88, method=5)
    label, hem_leg, shoulder_span = META.get(name, (name, 0.98, 0.63))
    print(f'  {name}: {out_img.width}x{out_img.height} '
          f'{os.path.getsize(dst) // 1024}KB  앵커 {anchors["shoulderR"][1]:.3f}')
    return {
        'id': name,
        'label': label,
        'file': f'{name}.webp',
        'w': out_img.width,
        'h': out_img.height,
        'hemLeg': hem_leg,
        'shoulderSpan': shoulder_span,
        'anchors': anchors,
    }


def main() -> int:
    if not os.path.isdir(RAW_DIR):
        print(f'원본 폴더가 없습니다: {RAW_DIR}')
        return 1
    os.makedirs(OUT_DIR, exist_ok=True)
    files = sorted(f for f in os.listdir(RAW_DIR) if f.lower().endswith('.png'))
    if not files:
        print('처리할 원본이 없습니다')
        return 1

    print(f'{len(files)}개 처리')
    items = []
    for f in files:
        try:
            item = process(os.path.join(RAW_DIR, f))
        except Exception as exc:                      # noqa: BLE001
            print(f'  {f}: 실패 — {exc}')
            continue
        if item:
            items.append(item)

    order = list(META.keys())
    items.sort(key=lambda it: order.index(it['id']) if it['id'] in order else 99)
    manifest = {'outfits': items}
    with open(os.path.join(OUT_DIR, 'manifest.json'), 'w', encoding='utf-8') as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)
    print(f'manifest.json: {len(items)}세트')
    return 0


if __name__ == '__main__':
    sys.exit(main())
