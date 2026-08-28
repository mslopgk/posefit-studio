/** 원피스 계열. 선택하면 상의·하의 슬롯을 덮어쓴다. */
import {
  paint, shape, torsoOutline, sleeveOutline, skirtOutline,
  collarShade, stitch, P, spine, downLeg, detailUnit,
  add, mul, shade, traceSmooth,
} from './cloth.js';
import { TOP_BY_ID } from './tops.js';
import { BOTTOM_BY_ID } from './bottoms.js';

/** 몸통(보디스) + 스커트를 이어 붙인 드레스. */
function dress(ctx, f, o, { skirt, bodice, sleeve }) {
  paint(ctx, f, shape(skirtOutline(f, { ...skirt, fit: o.fit })), {
    color: o.color, pattern: o.pattern, gloss: 0.14,
    detail: (c) => {
      c.strokeStyle = 'rgba(0,0,0,0.13)';
      c.lineWidth = Math.max(1, detailUnit(f) * 0.011);
      for (const u of [-0.4, -0.16, 0.16, 0.4]) {
        const a = P(f, spine(f, skirt.riseT ?? 1), u * 0.4, 0);
        const b = add(downLeg(f, skirt.hemLeg), mul(f.across, u * f.shoulderW));
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2, b.x, b.y);
        c.stroke();
      }
    },
  });

  const back = f.frontArm === 'L' ? 'R' : 'L';
  if (sleeve) {
    paint(ctx, f, shape(sleeveOutline(f, back, { ...sleeve, fit: o.fit })), {
      color: o.color, pattern: o.pattern, gloss: 0.1, shadow: false,
    });
  }

  paint(ctx, f, shape(torsoOutline(f, { ...bodice, fit: o.fit })), {
    color: o.color, pattern: o.pattern, gloss: 0.17,
    detail: (c, ink) => {
      stitch(c, f, P(f, spine(f, 0.95), 0.3, 0), P(f, spine(f, 0.95), -0.3, 0), ink.stitch);
    },
  });

  if (sleeve) {
    paint(ctx, f, shape(sleeveOutline(f, f.frontArm, { ...sleeve, fit: o.fit })), {
      color: o.color, pattern: o.pattern, gloss: 0.1, shadow: false,
    });
  }
  collarShade(ctx, f, o.color);
}

export const ONEPIECES = [
  {
    id: 'none',
    label: '없음',
    draw() {},
  },

  {
    id: 'dress',
    label: '원피스',
    defaultColor: '#b8446a',
    needsLegs: true,
    draw(ctx, f, o) {
      dress(ctx, f, o, {
        skirt: { riseT: 0.98, waist: 0.34, flare: 0.6, hemLeg: 0.46, ripple: 0.018 },
        bodice: {
          profile: [[0.03, 0.4], [0.26, 0.45], [0.55, 0.43], [0.82, 0.4], [1.0, 0.4]],
          neckWide: 0.093, neckDrop: 0.14, hemSag: 0.01,
        },
        sleeve: { length: 0.26, wTop: 0.16, wEnd: 0.15 },
      });
    },
  },

  {
    id: 'gown',
    label: '롱드레스',
    defaultColor: '#1f4d5c',
    needsLegs: true,
    draw(ctx, f, o) {
      dress(ctx, f, o, {
        skirt: { riseT: 0.86, waist: 0.34, flare: 0.82, hemLeg: 1.0, ripple: 0.026 },
        bodice: {
          profile: [[0.06, 0.3], [0.28, 0.42], [0.55, 0.41], [0.78, 0.38], [0.9, 0.37]],
          neckWide: 0.064, neckDrop: 0.17, hemSag: 0.01,
        },
        sleeve: null,
      });
    },
  },

  {
    id: 'hanbok',
    label: '한복 한 벌',
    defaultColor: '#f4ede1',
    needsLegs: true,
    draw(ctx, f, o) {
      // 치마 먼저, 그 위에 저고리
      BOTTOM_BY_ID.get('chima').draw(ctx, f, { ...o, color: o.accent || '#3f5aa6' });
      TOP_BY_ID.get('jeogori').draw(ctx, f, { ...o, color: o.color });
    },
  },
];

export const ONEPIECE_BY_ID = new Map(ONEPIECES.map((d) => [d.id, d]));
