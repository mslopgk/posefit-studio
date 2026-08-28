/**
 * 모든 옷이 공유하는 재봉 도구.
 * 옷 하나하나는 "실루엣 프로파일 + 디테일 몇 줄"로만 정의되고,
 * 채색·볼륨 음영·테두리는 전부 여기서 처리한다.
 *
 * 좌표 단위 규칙 (중요):
 *   가로(u) = 어깨폭(f.shoulderW) 배수. u=0.5 면 어깨 관절 위치.
 *   세로(v) = 몸통 길이(f.torsoH) 배수. v=1 이면 목→골반 거리만큼 아래.
 *   다리 길이 기준이 필요하면 downLeg(f, t) 를 쓴다 (t=1 이 발목).
 * 가로와 세로를 분리해야 어깨가 좁은 사람/긴 사람 모두에서 옷이 안 튄다.
 */
import {
  add, sub, mul, mid, lerp, norm, perp, dist, clamp,
  ribbonOutline, taper, traceSmooth, trimChain, resample,
  shade, rgba, luminance,
} from '../geom.js';
import { fabric } from '../patterns.js';

/** 몸통 across 축의 화면 각도(라디안). 패턴 회전에 쓴다. */
export function bodyAngle(f) {
  return Math.atan2(f.across.y, f.across.x);
}

/**
 * MediaPipe 의 어깨/골반 랜드마크는 "관절" 위치라 눈에 보이는 몸 폭보다 좁다.
 * (어깨 랜드마크는 삼각근 바깥선보다 안쪽에 찍힌다)
 * 실측으로 맞춘 보정 계수. 모든 가로 치수는 이 값이 곱해진 gw(f) 를 단위로 쓴다.
 */
export const WIDTH_CAL = 1.4;

/** 옷 가로 치수의 기준 단위 (보정된 어깨폭). */
export const gw = (f) => f.shoulderW * WIDTH_CAL;

/** origin 에서 가로 u(어깨폭 배수), 세로 v(몸통길이 배수) 만큼 이동한 점. */
export function P(f, origin, u, v) {
  return add(add(origin, mul(f.across, u * gw(f))), mul(f.down, v * f.torsoH));
}

/** 척추선 위의 점. t=0 목, t=1 골반, t>1 은 골반 아래로 연장. */
export function spine(f, t) {
  return lerp(f.neck, f.pelvis, t);
}

/** 골반에서 다리 길이의 t 비율만큼 내려간 점. t=0.5 무릎, t=0.95 발목. */
export function downLeg(f, t) {
  return add(f.pelvis, mul(f.down, f.legLen * t));
}

/** 선 굵기·그림자 등 "작은 디테일"의 기준 크기. */
export const detailUnit = (f) => f.shoulderW;

/** 원통형 볼륨 음영: across 축을 따라 어둡게-밝게-어둡게. */
function volumeFill(ctx, f, gloss) {
  const c = f.chest;
  const half = mul(f.across, f.shoulderW * 0.95);
  const g = ctx.createLinearGradient(c.x - half.x, c.y - half.y, c.x + half.x, c.y + half.y);
  g.addColorStop(0, 'rgba(0,0,0,0.34)');
  g.addColorStop(0.22, 'rgba(0,0,0,0.06)');
  g.addColorStop(0.4, `rgba(255,255,255,${gloss})`);
  g.addColorStop(0.66, 'rgba(0,0,0,0.04)');
  g.addColorStop(1, 'rgba(0,0,0,0.38)');
  return g;
}

/**
 * 옷 한 조각을 칠한다.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} f buildFrame 결과
 * @param {(ctx:CanvasRenderingContext2D)=>void} trace 경로를 그리는 함수
 * @param {object} o
 */
export function paint(ctx, f, trace, o = {}) {
  const {
    color = '#888888',
    pattern = 'plain',
    gloss = 0.13,
    edge = 0.5,
    shadow = true,
    detail,
  } = o;
  const u = detailUnit(f);

  ctx.save();
  ctx.beginPath();
  trace(ctx);

  if (shadow) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = u * 0.08;
    ctx.shadowOffsetY = u * 0.02;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = fabric(ctx, pattern, color, u * 1.15, bodyAngle(f));
  ctx.fill();

  ctx.fillStyle = volumeFill(ctx, f, gloss);
  ctx.fill();

  if (edge > 0) {
    ctx.strokeStyle = rgba(shade(color, -0.5), edge);
    ctx.lineWidth = Math.max(1, u * 0.013);
    ctx.stroke();
  }

  // 디테일(주머니 스티치, 단추, 옷깃 등)은 옷 밖으로 새지 않게 클립 안에서 그린다.
  if (detail) {
    ctx.save();
    ctx.beginPath();
    trace(ctx);
    ctx.clip();
    detail(ctx, {
      ink: rgba(shade(color, -0.55), 0.85),
      hi: rgba(shade(color, 0.55), 0.6),
      stitch: luminance(color) > 0.4 ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.3)',
    });
    ctx.restore();
  }

  ctx.restore();
}

/* ------------------------------------------------------------------
   실루엣 생성기
   ------------------------------------------------------------------ */

/**
 * 상의 몸통 실루엣.
 * profile 은 [척추 t, 반폭(어깨폭 배수)] 쌍의 위→아래 목록이다.
 * 어깨 관절이 ±0.5 이므로 0.52 면 어깨보다 살짝 넉넉한 옷이다.
 */
export function torsoOutline(f, o = {}) {
  const {
    profile = [[0.02, 0.52], [0.20, 0.50], [0.45, 0.47], [0.78, 0.45], [1.0, 0.47], [1.28, 0.48]],
    hemSag = 0.03,
    neckWide = 0.107,
    neckDrop = 0.07,
    fit = 1,
  } = o;

  const left = [];
  const right = [];
  for (const [t, halfW] of profile) {
    const c = spine(f, t);
    const off = mul(f.across, halfW * fit * gw(f));
    left.push(add(c, off));
    right.push(sub(c, off));
  }

  const lastT = profile[profile.length - 1][0];
  const hemMid = spine(f, lastT + hemSag);

  const neckL = P(f, f.neck, neckWide, 0.01);
  const neckR = P(f, f.neck, -neckWide, 0.01);
  const neckBottom = P(f, f.neck, 0, neckDrop);

  return [neckL, ...left, hemMid, ...right.reverse(), neckR, neckBottom];
}

/**
 * 소매. 팔 관절 체인을 따라 테이퍼되는 리본.
 * @param {'L'|'R'} side
 * @param {object} o length: 팔 전체 길이의 비율 / wTop·wEnd: 반폭(어깨폭 배수)
 */
export function sleeveOutline(f, side, o = {}) {
  const { length = 1, wTop = 0.17, wEnd = 0.1, fit = 1, samples = 6 } = o;
  const raw = f.armChain(side);
  const trimmed = trimChain(raw, clamp(length, 0.08, 1));
  const pts = resample(trimmed, Math.max(3, samples));

  // 어깨 쪽 첫 점을 몸통 안쪽으로 조금 밀어 넣어 이음선이 벌어지지 않게 한다.
  const inward = side === 'L' ? mul(f.across, -1) : f.across;
  pts[0] = add(add(pts[0], mul(inward, gw(f) * 0.05)), mul(f.up, f.torsoH * 0.015));

  const widths = taper(pts.length, wTop * fit * gw(f), wEnd * fit * gw(f), 0.85);
  return ribbonOutline(pts, widths);
}

/** 바지 한 쪽. 엉덩이 → 무릎 → 발목. 반폭은 어깨폭 배수. */
export function legOutline(f, side, o = {}) {
  const { length = 1, wHip = 0.155, wKnee = 0.115, wEnd = 0.1, fit = 1, samples = 6 } = o;
  const raw = f.legChain(side);
  const trimmed = trimChain(raw, clamp(length, 0.12, 1));
  const pts = resample(trimmed, Math.max(3, samples));

  // 밑위(엉덩이)는 골반 중앙 쪽으로 살짝 당기고 위로 올려 가랑이를 자연스럽게 만든다.
  const inward = side === 'L' ? mul(f.across, -1) : f.across;
  pts[0] = add(add(pts[0], mul(inward, gw(f) * 0.02)), mul(f.up, f.torsoH * 0.05));

  const n = pts.length;
  const widths = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    const w = t < 0.5 ? lerp1(wHip, wKnee, t / 0.5) : lerp1(wKnee, wEnd, (t - 0.5) / 0.5);
    widths.push(w * fit * gw(f));
  }
  return ribbonOutline(pts, widths);
}

const lerp1 = (a, b, t) => a + (b - a) * t;

/** 엉덩이 블록(허리밴드~밑위). 바지 두 통을 하나로 묶어 준다. */
export function seatOutline(f, o = {}) {
  const { rise = 0.06, drop = 0.2, wide = 0.34, fit = 1 } = o;
  const w = wide * fit;
  return [
    P(f, f.pelvis, w, -rise),
    P(f, f.pelvis, -w, -rise),
    P(f, f.pelvis, -w * 0.93, drop),
    P(f, f.pelvis, 0, drop * 0.7),
    P(f, f.pelvis, w * 0.93, drop),
  ];
}

/**
 * 치마/드레스 스커트: 허리에서 밑단으로 벌어지는 종 모양.
 * 밑단 높이는 다리 길이 기준이라 사람 비율이 달라도 무릎/발목에 정확히 걸린다.
 * @param {object} o waist: 허리 반폭 / flare: 밑단 반폭 / hemLeg: 다리 길이 비율(0.5≈무릎, 0.95≈발목)
 */
export function skirtOutline(f, o = {}) {
  const {
    riseT = 1, waist = 0.33, flare = 0.62, hemLeg = 0.5, fit = 1, ripple = 0.02,
  } = o;
  const waistC = spine(f, riseT);
  const wl = waist * fit;
  const fl = flare * fit;

  const pts = [add(waistC, mul(f.across, wl * gw(f)))];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = fl * (1 - 2 * t);
    const wob = Math.sin(t * Math.PI * 3) * ripple;
    pts.push(add(downLeg(f, hemLeg + wob), mul(f.across, u * gw(f))));
  }
  pts.push(add(waistC, mul(f.across, -wl * gw(f))));
  return pts;
}

/** 후드: 목 뒤에서 머리를 감싸는 반원. */
export function hoodOutline(f, o = {}) {
  const { spread = 1.24, lift = 0.26 } = o;
  const r = f.headR * spread;
  const c = add(f.headC, mul(f.down, f.headR * lift));
  const pts = [];
  const start = bodyAngle(f) + Math.PI;
  for (let i = 0; i <= 16; i++) {
    const a = start + (Math.PI * i) / 16;
    pts.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r * 1.08 });
  }
  return pts;
}

/** 점열을 닫힌 부드러운 경로로 그리는 trace 함수를 만든다. */
export function shape(pts, closed = true) {
  return (ctx) => traceSmooth(ctx, pts, closed);
}

/** 여러 점열을 한 경로로 합친다 (예: 바지 두 통 + 엉덩이). */
export function shapes(...lists) {
  return (ctx) => {
    for (const pts of lists) {
      if (pts && pts.length > 1) traceSmooth(ctx, pts, true);
    }
  };
}

/** 목 아래 접촉 음영. 옷이 몸에 얹힌 느낌을 준다. */
export function collarShade(ctx, f, color) {
  const c = P(f, f.neck, 0, 0.04);
  const r = f.shoulderW * 0.3;
  const g = ctx.createRadialGradient(c.x, c.y, r * 0.1, c.x, c.y, r);
  g.addColorStop(0, rgba(shade(color, -0.7), 0.36));
  g.addColorStop(1, rgba(shade(color, -0.7), 0));
  ctx.save();
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 두 점 사이 직선 스티치. */
export function stitch(ctx, f, a, b, color, dash = true) {
  const u = detailUnit(f);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, u * 0.011);
  if (dash) ctx.setLineDash([u * 0.04, u * 0.035]);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();
}

export { add, sub, mul, mid, lerp, norm, perp, dist, clamp, shade, rgba, traceSmooth };
