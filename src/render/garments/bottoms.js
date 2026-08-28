/**
 * 하의. 바지는 다리 체인 2개 + 엉덩이 블록, 치마는 종 모양 하나.
 * 치마 밑단 높이는 다리 길이(legLen) 기준이라 사람 비율이 달라도 무릎/발목에 걸린다.
 */
import {
  paint, shape, legOutline, seatOutline, skirtOutline,
  stitch, P, spine, downLeg, detailUnit,
  add, mul, lerp, shade, rgba, traceSmooth,
} from './cloth.js';

/** 허리 밴드. */
function waistband(ctx, f, o, { rise = 0.07, depth = 0.055, wide = 0.35 } = {}) {
  const w = wide * o.fit;
  const pts = [
    P(f, f.pelvis, w, -rise),
    P(f, f.pelvis, -w, -rise),
    P(f, f.pelvis, -w, -rise + depth),
    P(f, f.pelvis, w, -rise + depth),
  ];
  ctx.save();
  ctx.beginPath();
  traceSmooth(ctx, pts, true);
  ctx.fillStyle = rgba(shade(o.color, -0.28), 0.96);
  ctx.fill();
  ctx.strokeStyle = rgba(shade(o.color, -0.55), 0.5);
  ctx.lineWidth = Math.max(1, detailUnit(f) * 0.01);
  ctx.stroke();
  ctx.restore();
}

/** 바지 공통 그리기: 뒤쪽 다리 → 엉덩이 → 앞쪽 다리. */
function trousers(ctx, f, o, leg, seat, detail) {
  const back = f.frontArm === 'L' ? 'R' : 'L';
  const front = back === 'L' ? 'R' : 'L';
  const common = { color: o.color, pattern: o.pattern, gloss: 0.09, shadow: false };

  paint(ctx, f, shape(legOutline(f, back, { ...leg, fit: o.fit })), common);
  paint(ctx, f, shape(seatOutline(f, { ...seat, fit: o.fit })), {
    color: o.color, pattern: o.pattern, gloss: 0.12, shadow: false, detail,
  });
  paint(ctx, f, shape(legOutline(f, front, { ...leg, fit: o.fit })), common);
}

export const BOTTOMS = [
  {
    id: 'none',
    label: '없음',
    draw() {},
  },

  {
    id: 'jeans',
    label: '청바지',
    defaultColor: '#3c5a80',
    defaultPattern: 'denim',
    needsLegs: true,
    draw(ctx, f, o) {
      trousers(
        ctx, f, o,
        { length: 1, wHip: 0.17, wKnee: 0.128, wEnd: 0.115 },
        { rise: 0.06, drop: 0.2, wide: 0.34 },
        (c, ink) => {
          // 앞 주머니 사선
          for (const s of [1, -1]) {
            stitch(c, f, P(f, f.pelvis, s * 0.16, -0.02), P(f, f.pelvis, s * 0.3, 0.1), ink.stitch);
          }
          // 지퍼 중심선
          stitch(c, f, P(f, f.pelvis, 0, 0.0), P(f, f.pelvis, 0, 0.12), ink.stitch, false);
        },
      );
      waistband(ctx, f, o, { rise: 0.065, depth: 0.055, wide: 0.35 });
    },
  },

  {
    id: 'slacks',
    label: '슬랙스',
    defaultColor: '#2b2f38',
    needsLegs: true,
    draw(ctx, f, o) {
      trousers(
        ctx, f, o,
        { length: 1, wHip: 0.175, wKnee: 0.145, wEnd: 0.135 },
        { rise: 0.09, drop: 0.21, wide: 0.35 },
        (c, ink) => {
          stitch(c, f, P(f, f.pelvis, 0, 0.01), P(f, f.pelvis, 0, 0.13), ink.stitch, false);
        },
      );
      // 다리 중앙 주름선
      ctx.save();
      ctx.strokeStyle = rgba(shade(o.color, 0.5), 0.26);
      ctx.lineWidth = Math.max(1, detailUnit(f) * 0.013);
      for (const s of ['L', 'R']) {
        ctx.beginPath();
        traceSmooth(ctx, f.legChain(s), false);
        ctx.stroke();
      }
      ctx.restore();
      waistband(ctx, f, o, { rise: 0.095, depth: 0.05, wide: 0.36 });
    },
  },

  {
    id: 'shorts',
    label: '반바지',
    defaultColor: '#8a6a44',
    needsLegs: true,
    draw(ctx, f, o) {
      trousers(
        ctx, f, o,
        { length: 0.42, wHip: 0.17, wKnee: 0.16, wEnd: 0.16 },
        { rise: 0.07, drop: 0.22, wide: 0.36 },
        (c, ink) => {
          stitch(c, f, P(f, f.pelvis, 0, 0.01), P(f, f.pelvis, 0, 0.11), ink.stitch, false);
        },
      );
      waistband(ctx, f, o, { rise: 0.075, depth: 0.05, wide: 0.37 });
    },
  },

  {
    id: 'skirt',
    label: 'A라인 스커트',
    defaultColor: '#7d3350',
    needsLegs: true,
    draw(ctx, f, o) {
      paint(ctx, f, shape(skirtOutline(f, {
        riseT: 0.97, waist: 0.34, flare: 0.58, hemLeg: 0.42, ripple: 0.015, fit: o.fit,
      })), {
        color: o.color, pattern: o.pattern, gloss: 0.13,
        detail: (c) => {
          c.strokeStyle = 'rgba(0,0,0,0.16)';
          c.lineWidth = Math.max(1, detailUnit(f) * 0.011);
          for (const u of [-0.34, -0.12, 0.12, 0.34]) {
            const a = P(f, spine(f, 1), u * 0.45, 0);
            const b = add(downLeg(f, 0.42), mul(f.across, u * f.shoulderW));
            c.beginPath();
            c.moveTo(a.x, a.y);
            c.lineTo(b.x, b.y);
            c.stroke();
          }
        },
      });
      waistband(ctx, f, o, { rise: 0.035, depth: 0.05, wide: 0.35 });
    },
  },

  {
    id: 'chima',
    label: '한복 치마',
    defaultColor: '#3f5aa6',
    needsLegs: true,
    draw(ctx, f, o) {
      // 가슴 아래에서 시작하는 높은 허리, 발목까지 넉넉하게
      paint(ctx, f, shape(skirtOutline(f, {
        riseT: 0.42, waist: 0.4, flare: 0.88, hemLeg: 0.95, ripple: 0.022, fit: o.fit,
      })), {
        color: o.color, pattern: o.pattern, gloss: 0.15,
        detail: (c) => {
          c.strokeStyle = 'rgba(0,0,0,0.14)';
          c.lineWidth = Math.max(1, detailUnit(f) * 0.012);
          for (let k = -4; k <= 4; k++) {
            const a = P(f, spine(f, 0.42), k * 0.09, 0);
            const b = add(downLeg(f, 0.95), mul(f.across, k * 0.2 * f.shoulderW));
            c.beginPath();
            c.moveTo(a.x, a.y);
            c.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2, b.x, b.y);
            c.stroke();
          }
        },
      });

      // 가슴 말기(흰 띠)
      ctx.save();
      const bpts = [
        P(f, spine(f, 0.4), 0.42 * o.fit, 0),
        P(f, spine(f, 0.4), -0.42 * o.fit, 0),
        P(f, spine(f, 0.52), -0.42 * o.fit, 0),
        P(f, spine(f, 0.52), 0.42 * o.fit, 0),
      ];
      ctx.beginPath();
      traceSmooth(ctx, bpts, true);
      ctx.fillStyle = 'rgba(250,249,244,0.96)';
      ctx.fill();
      ctx.restore();
    },
  },
];

export const BOTTOM_BY_ID = new Map(BOTTOMS.map((b) => [b.id, b]));
