/**
 * 실사 의상 렌더러.
 *
 * 생성된 "고스트 마네킹" 의상 이미지를 몸에 맞춰 얹는다.
 * 이미지의 세 앵커(어깨 좌·우, 밑단 중심)를 몸의 세 지점으로 보내는
 * 아핀 변환을 풀어 쓰므로 회전·기울기·비율이 한 번에 맞는다.
 *
 * 절차적 의상(garments/)과 달리 팔·다리를 따라 휘지는 않는다.
 * 서 있는 자세에서 가장 잘 맞고, 팔을 크게 올리면 어긋난다 (HUD 로 알려 준다).
 */
import { add, sub, mul, dist } from './geom.js';
import { gw, spine } from './garments/cloth.js';
import { LM } from './frame.js';

// 문서(HTML) 위치가 아니라 이 모듈 위치를 기준으로 해석한다.
// 그렇지 않으면 /test/visual.html 처럼 다른 경로의 페이지에서 임포트할 때 404 가 난다.
const ASSET_BASE = new URL('../../assets/outfits/', import.meta.url);
const MANIFEST_URL = new URL('manifest.json', ASSET_BASE).href;
const outfitUrl = (file) => new URL(file, ASSET_BASE).href;

/** 매니페스트 + 이미지 지연 로딩 캐시 */
export function createOutfitLibrary() {
  let manifest = null;
  let loading = null;
  const images = new Map();   // id → HTMLImageElement | 'error'

  async function load() {
    if (manifest) return manifest;
    if (!loading) {
      loading = fetch(MANIFEST_URL)
        .then((r) => {
          if (!r.ok) throw new Error(`manifest ${r.status}`);
          return r.json();
        })
        .then((json) => {
          manifest = json?.outfits?.length ? json : { outfits: [] };
          return manifest;
        })
        .catch((err) => {
          console.warn('의상 매니페스트를 불러오지 못했습니다', err);
          manifest = { outfits: [] };
          return manifest;
        });
    }
    return loading;
  }

  function outfits() {
    return manifest?.outfits ?? [];
  }

  function byId(id) {
    return outfits().find((o) => o.id === id) ?? null;
  }

  /** 이미지를 요청한다. 아직 안 왔으면 null 을 돌려주고 백그라운드로 받는다. */
  function image(id, onReady) {
    const cached = images.get(id);
    if (cached instanceof HTMLImageElement) return cached.complete ? cached : null;
    if (cached === 'error') return null;

    const spec = byId(id);
    if (!spec) return null;

    const img = new Image();
    images.set(id, img);
    img.onload = () => onReady?.(id);
    img.onerror = () => {
      images.set(id, 'error');
      console.warn('의상 이미지를 불러오지 못했습니다', id);
    };
    img.src = outfitUrl(spec.file);
    return null;
  }

  return {
    load, outfits, byId, image,
    thumbUrl: (id) => {
      const spec = byId(id);
      return spec ? outfitUrl(spec.file) : '';
    },
  };
}

/**
 * 세 점 → 세 점 아핀 변환을 푼다.
 * 반환: [a, b, c, d, e, f] (canvas ctx.transform 인자 순서)
 *   x' = a*x + c*y + e
 *   y' = b*x + d*y + f
 */
export function solveAffine(s1, s2, s3, d1, d2, d3) {
  const det = s1.x * (s2.y - s3.y) + s2.x * (s3.y - s1.y) + s3.x * (s1.y - s2.y);
  if (Math.abs(det) < 1e-9) return null;

  const solve = (v1, v2, v3) => {
    // 크라메르 공식으로 [p, q, r] 을 구한다: p*sx + q*sy + r = v
    const p = v1 * (s2.y - s3.y) + v2 * (s3.y - s1.y) + v3 * (s1.y - s2.y);
    const q = s1.x * (v2 - v3) + s2.x * (v3 - v1) + s3.x * (v1 - v2);
    const r = s1.x * (s2.y * v3 - s3.y * v2)
      + s2.x * (s3.y * v1 - s1.y * v3)
      + s3.x * (s1.y * v2 - s2.y * v1);
    return [p / det, q / det, r / det];
  };

  const [a, c, e] = solve(d1.x, d2.x, d3.x);
  const [b, d, f] = solve(d1.y, d2.y, d3.y);
  return [a, b, c, d, e, f];
}

/** 이 의상이 몸의 어디에 놓여야 하는지 (목적지 3점). */
export function outfitTargets(f, spec, fit = 1) {
  // 어깨선: 척추 t=0.03 위치. 반폭은 세트별 값 (앵커가 소매 끝까지 포함하므로 옷마다 다름)
  const halfW = gw(f) * (spec.shoulderSpan ?? 0.63) * fit;
  // 어깨 관절선보다 살짝 위에서 시작해야 원래 입은 옷이 위로 비치지 않는다.
  const shoulderLine = spine(f, -0.015);
  const hemLeg = spec.hemLeg ?? 0.98;
  return {
    shoulderL: add(shoulderLine, mul(f.across, halfW)),
    shoulderR: sub(shoulderLine, mul(f.across, halfW)),
    hem: add(f.pelvis, mul(f.down, f.legLen * hemLeg)),
  };
}

/**
 * 실사 의상 한 벌을 그린다.
 * @returns {boolean} 실제로 그렸는지 (이미지 준비 안 됐으면 false)
 */
export function drawPhotoOutfit(ctx, f, spec, img, o = {}) {
  if (!spec || !img || !img.complete || !img.naturalWidth) return false;

  const fit = o.fit ?? 1;
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const a = spec.anchors;

  const src1 = { x: a.shoulderL[0] * iw, y: a.shoulderL[1] * ih };
  const src2 = { x: a.shoulderR[0] * iw, y: a.shoulderR[1] * ih };
  const src3 = { x: a.hem[0] * iw, y: a.hem[1] * ih };

  const t = outfitTargets(f, spec, fit);
  const m = solveAffine(src1, src2, src3, t.shoulderL, t.shoulderR, t.hem);
  if (!m) return false;

  ctx.save();
  // 미러 변환 위에 곱해야 하므로 setTransform 이 아니라 transform 을 쓴다.
  ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = Math.max(6, ih * 0.012);
  ctx.shadowOffsetY = ih * 0.004;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, iw, ih);
  ctx.restore();
  return true;
}

/**
 * 실사 의상이 지금 자세와 얼마나 안 맞는지 대략 판단한다.
 * 이미지의 팔은 아래로 내려가 있으므로, 손목이 어깨보다 위에 있으면 어긋난다.
 * @returns {null|'arms'|'legs'}
 */
export function poseMismatch(f) {
  const wrists = [LM.wristL, LM.wristR].filter((i) => f.vis(i)).map((i) => f.pt(i));
  if (wrists.length) {
    // down 축 기준으로 손목이 어깨선보다 위에 있으면 팔을 올린 상태
    const raised = wrists.some((wr) => {
      const rel = sub(wr, f.neck);
      return rel.x * f.down.x + rel.y * f.down.y < f.torsoH * 0.15;
    });
    if (raised) return 'arms';
  }
  const ankles = [LM.ankleL, LM.ankleR].filter((i) => f.vis(i)).map((i) => f.pt(i));
  if (ankles.length === 2 && dist(ankles[0], ankles[1]) > gw(f) * 0.75) return 'legs';
  return null;
}
