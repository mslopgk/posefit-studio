/**
 * 2D 벡터와 옷 실루엣용 경로(리본) 헬퍼.
 * 순수 함수만 두어 node 로도 단위 테스트할 수 있게 했다. (test/geom.test.mjs)
 */

export const vec = (x, y) => ({ x, y });
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a, s) => ({ x: a.x * s, y: a.y * s });
export const len = (a) => Math.hypot(a.x, a.y);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const perp = (a) => ({ x: -a.y, y: a.x });
export const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const mid = (a, b) => lerp(a, b, 0.5);
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function norm(a) {
  const l = Math.hypot(a.x, a.y);
  return l < 1e-9 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
}

/** a 에서 b 방향으로 d 픽셀 이동한 점. */
export function towards(a, b, d) {
  return add(a, mul(norm(sub(b, a)), d));
}

/** 폴리라인 각 정점의 접선(양옆 세그먼트 평균). */
export function tangents(pts) {
  const n = pts.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    let t;
    if (n === 1) t = { x: 1, y: 0 };
    else if (i === 0) t = norm(sub(pts[1], pts[0]));
    else if (i === n - 1) t = norm(sub(pts[n - 1], pts[n - 2]));
    else {
      const a = norm(sub(pts[i], pts[i - 1]));
      const b = norm(sub(pts[i + 1], pts[i]));
      t = norm(add(a, b));
      if (len(t) < 1e-6) t = a;
    }
    out.push(t);
  }
  return out;
}

/**
 * 폴리라인을 좌우로 벌려 소매·바지통 같은 테이퍼드 리본의 양쪽 테두리를 만든다.
 * @param {{x:number,y:number}[]} pts
 * @param {number[]} halfWidths 정점별 반폭(픽셀)
 * @returns {{left:{x,y}[], right:{x,y}[]}}
 */
export function ribbonEdges(pts, halfWidths) {
  const ts = tangents(pts);
  const left = [];
  const right = [];
  for (let i = 0; i < pts.length; i++) {
    const n = perp(ts[i]);
    const w = halfWidths[Math.min(i, halfWidths.length - 1)];
    left.push(add(pts[i], mul(n, w)));
    right.push(sub(pts[i], mul(n, w)));
  }
  return { left, right };
}

/** 리본을 닫힌 하나의 점열로 (왼쪽 진행 → 오른쪽 역주행). */
export function ribbonOutline(pts, halfWidths) {
  const { left, right } = ribbonEdges(pts, halfWidths);
  return left.concat(right.reverse());
}

/** 시작 반폭에서 끝 반폭까지 정점 수에 맞춘 선형 테이퍼. */
export function taper(count, from, to, curve = 1) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    out.push(from + (to - from) * Math.pow(t, curve));
  }
  return out;
}

/** 폴리라인 누적 길이. */
export function chainLengths(pts) {
  const seg = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += dist(pts[i - 1], pts[i]);
    seg.push(total);
  }
  return { seg, total };
}

/**
 * 폴리라인을 전체 길이의 t(0~1) 지점까지 잘라 반환한다.
 * 소매 길이(반팔/긴팔)나 바지 길이(반바지/긴바지)를 하나의 관절 체인에서 뽑을 때 쓴다.
 */
export function trimChain(pts, t) {
  const tt = clamp(t, 0, 1);
  const { seg, total } = chainLengths(pts);
  if (total < 1e-6) return [pts[0]];
  const target = total * tt;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (seg[i] < target - 1e-6) {
      out.push(pts[i]);
      continue;
    }
    const spanStart = seg[i - 1];
    const spanLen = seg[i] - spanStart || 1;
    out.push(lerp(pts[i - 1], pts[i], (target - spanStart) / spanLen));
    break;
  }
  return out.length >= 2 ? out : [pts[0], lerp(pts[0], pts[1], tt)];
}

/**
 * 점열을 Catmull-Rom 스플라인으로 부드럽게 이어 현재 경로에 넣는다.
 * 중점 이차베지어와 달리 "정점을 정확히 통과"하므로 어깨선·밑단 모서리가
 * 안쪽으로 깎여 옷이 자루처럼 뭉개지지 않는다.
 * @param {number} tension 0 이면 직선, 1 이면 표준 Catmull-Rom
 */
export function traceSmooth(ctx, pts, closed = true, tension = 0.85) {
  const n = pts.length;
  if (n < 2) return;
  if (n === 2) {
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[1].x, pts[1].y);
    if (closed) ctx.closePath();
    return;
  }

  const at = closed
    ? (i) => pts[((i % n) + n) % n]
    : (i) => pts[clamp(i, 0, n - 1)];

  const k = tension / 6;
  ctx.moveTo(pts[0].x, pts[0].y);
  const segments = closed ? n : n - 1;
  for (let i = 0; i < segments; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    ctx.bezierCurveTo(
      p1.x + (p2.x - p0.x) * k, p1.y + (p2.y - p0.y) * k,
      p2.x - (p3.x - p1.x) * k, p2.y - (p3.y - p1.y) * k,
      p2.x, p2.y,
    );
  }
  if (closed) ctx.closePath();
}

/** #rrggbb → {r,g,b} */
export function hexToRgb(hex) {
  let h = String(hex).trim().replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  if (!Number.isFinite(n)) return { r: 128, g: 128, b: 128 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** 밝기 조절. amount > 0 이면 밝게, < 0 이면 어둡게. */
export function shade(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  const f = (c) =>
    Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount));
  const hx = (c) => clamp(f(c), 0, 255).toString(16).padStart(2, '0');
  return `#${hx(r)}${hx(g)}${hx(b)}`;
}

export function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** 색의 상대 휘도(0~1). 밝은 옷 위에는 어두운 디테일을 얹기 위해 쓴다. */
export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * 폴리라인을 등간격 n개 점으로 재샘플. 관절이 2개뿐인 팔도
 * 부드럽게 테이퍼되는 소매로 만들기 위해 필요하다.
 */
export function resample(pts, n) {
  if (pts.length < 2 || n < 2) return pts.slice();
  const { seg, total } = chainLengths(pts);
  if (total < 1e-6) return new Array(n).fill(pts[0]);
  const out = [];
  let j = 1;
  for (let i = 0; i < n; i++) {
    const target = (total * i) / (n - 1);
    while (j < seg.length - 1 && seg[j] < target) j++;
    const a = seg[j - 1];
    const span = seg[j] - a || 1;
    out.push(lerp(pts[j - 1], pts[j], clamp((target - a) / span, 0, 1)));
  }
  return out;
}
