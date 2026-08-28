/**
 * 상의.
 * 각 항목은 몸통 프로파일(척추 t, 반폭) + 소매 폭 + 디테일 몇 줄로만 정의된다.
 * 반폭 0.5 = 어깨 관절 위치이므로 0.52 는 어깨보다 살짝 넉넉한 옷이다.
 */
import {
  paint, shape, torsoOutline, sleeveOutline, hoodOutline,
  collarShade, stitch, P, spine, downLeg, detailUnit,
  add, mul, lerp, shade, rgba, traceSmooth,
} from './cloth.js';

/** 뒤쪽 팔 → 몸통 → 앞쪽 팔 순서로 그려 소매가 몸통에 자연스럽게 겹치게 한다. */
function sleeved(ctx, f, o, sleeve, torso, extra) {
  const back = f.frontArm === 'L' ? 'R' : 'L';
  const common = { color: o.color, pattern: o.pattern, gloss: 0.1, shadow: false };

  if (sleeve) {
    paint(ctx, f, shape(sleeveOutline(f, back, { ...sleeve, fit: o.fit })), common);
  }
  paint(ctx, f, shape(torsoOutline(f, { ...torso, fit: o.fit })), {
    color: o.color, pattern: o.pattern, gloss: 0.14, detail: extra,
  });
  if (sleeve) {
    paint(ctx, f, shape(sleeveOutline(f, f.frontArm, { ...sleeve, fit: o.fit })), common);
  }
  collarShade(ctx, f, o.color);
}

/** 목선 립(밴드). */
function neckRib(ctx, f, o, { wide = 0.15, drop = 0.08 } = {}) {
  const pts = [
    P(f, f.neck, wide, 0.005),
    P(f, f.neck, 0, drop),
    P(f, f.neck, -wide, 0.005),
    P(f, f.neck, 0, drop - 0.045),
  ];
  ctx.save();
  ctx.beginPath();
  traceSmooth(ctx, pts, true);
  ctx.fillStyle = rgba(shade(o.color, -0.3), 0.95);
  ctx.fill();
  ctx.restore();
}

export const TOPS = [
  {
    id: 'none',
    label: '없음',
    draw() {},
  },

  {
    id: 'tshirt',
    label: '티셔츠',
    defaultColor: '#e8e9ec',
    draw(ctx, f, o) {
      sleeved(
        ctx, f, o,
        { length: 0.34, wTop: 0.17, wEnd: 0.15 },
        {
          profile: [[0.03, 0.52], [0.22, 0.48], [0.5, 0.45], [0.8, 0.43], [1.0, 0.44], [1.14, 0.45]],
          neckWide: 0.107, neckDrop: 0.075,
        },
        (c, ink) => {
          stitch(c, f, P(f, spine(f, 1.09), 0.36, 0), P(f, spine(f, 1.09), -0.36, 0), ink.stitch);
        },
      );
      neckRib(ctx, f, o, { wide: 0.15, drop: 0.08 });
    },
  },

  {
    id: 'longsleeve',
    label: '긴팔티',
    defaultColor: '#3f6b8f',
    draw(ctx, f, o) {
      sleeved(
        ctx, f, o,
        { length: 0.97, wTop: 0.17, wEnd: 0.085 },
        {
          profile: [[0.03, 0.51], [0.22, 0.47], [0.5, 0.44], [0.8, 0.42], [1.0, 0.43], [1.18, 0.44]],
          neckWide: 0.1, neckDrop: 0.07,
        },
        (c, ink) => {
          stitch(c, f, P(f, spine(f, 1.13), 0.35, 0), P(f, spine(f, 1.13), -0.35, 0), ink.stitch);
        },
      );
      neckRib(ctx, f, o, { wide: 0.14, drop: 0.075 });
    },
  },

  {
    id: 'hoodie',
    label: '후디',
    defaultColor: '#4a4f5c',
    draw(ctx, f, o) {
      // 후드는 머리 뒤에 있으니 가장 먼저.
      paint(ctx, f, shape(hoodOutline(f, { spread: 1.3, lift: 0.3 })), {
        color: shade(o.color, -0.14), pattern: o.pattern, gloss: 0.07, shadow: false,
      });

      sleeved(
        ctx, f, o,
        { length: 0.99, wTop: 0.2, wEnd: 0.105 },
        {
          profile: [[0.03, 0.57], [0.24, 0.54], [0.5, 0.52], [0.8, 0.51], [1.0, 0.52], [1.3, 0.52]],
          neckWide: 0.121, neckDrop: 0.1,
        },
        (c, ink) => {
          // 캉가루 주머니
          const top = spine(f, 1.0);
          const bottom = spine(f, 1.2);
          const pocket = [
            P(f, top, 0.3, 0), P(f, bottom, 0.34, 0),
            P(f, bottom, 0, 0.04), P(f, bottom, -0.34, 0), P(f, top, -0.3, 0),
          ];
          c.beginPath();
          traceSmooth(c, pocket, false);
          c.strokeStyle = ink.stitch;
          c.lineWidth = Math.max(1, detailUnit(f) * 0.016);
          c.stroke();
          // 밑단 립
          c.fillStyle = rgba(shade(o.color, -0.26), 0.9);
          c.beginPath();
          traceSmooth(c, [
            P(f, spine(f, 1.23), 0.45, 0), P(f, spine(f, 1.23), -0.45, 0),
            P(f, spine(f, 1.32), -0.45, 0), P(f, spine(f, 1.32), 0.45, 0),
          ], true);
          c.fill();
        },
      );

      // 후드 목 밴드 + 끈
      const bandL = P(f, f.neck, 0.2, 0.05);
      const bandR = P(f, f.neck, -0.2, 0.05);
      const bandC = P(f, f.neck, 0, 0.13);
      ctx.save();
      ctx.beginPath();
      traceSmooth(ctx, [bandL, bandC, bandR, P(f, f.neck, 0, 0.04)], true);
      ctx.fillStyle = rgba(shade(o.color, -0.34), 0.95);
      ctx.fill();
      ctx.strokeStyle = 'rgba(242,242,242,0.75)';
      ctx.lineWidth = Math.max(1.2, detailUnit(f) * 0.018);
      ctx.lineCap = 'round';
      for (const s of [-1, 1]) {
        const from = P(f, f.neck, s * 0.07, 0.12);
        const to = P(f, f.neck, s * 0.09, 0.36);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
      ctx.restore();
    },
  },

  {
    id: 'blazer',
    label: '블레이저',
    defaultColor: '#232936',
    draw(ctx, f, o) {
      // 안에 받쳐 입은 셔츠
      paint(ctx, f, shape(torsoOutline(f, {
        profile: [[0.03, 0.42], [0.24, 0.4], [0.5, 0.38], [0.8, 0.37], [1.0, 0.38], [1.12, 0.38]],
        neckWide: 0.086, neckDrop: 0.09, fit: o.fit,
      })), { color: '#eef1f5', gloss: 0.1, shadow: false, edge: 0.3 });

      sleeved(
        ctx, f, o,
        { length: 0.95, wTop: 0.185, wEnd: 0.09 },
        {
          profile: [[0.01, 0.56], [0.24, 0.52], [0.5, 0.49], [0.8, 0.47], [1.0, 0.48], [1.4, 0.48]],
          neckWide: 0.171, neckDrop: 0.34,
        },
        (c, ink) => {
          // 소매 단추
          c.fillStyle = ink.hi;
          for (const s of ['L', 'R']) {
            const chain = f.armChain(s);
            const wrist = chain[chain.length - 1];
            const prev = chain[chain.length - 2] ?? f.neck;
            for (let i = 0; i < 2; i++) {
              const p = lerp(wrist, prev, 0.1 + i * 0.06);
              c.beginPath();
              c.arc(p.x, p.y, detailUnit(f) * 0.016, 0, Math.PI * 2);
              c.fill();
            }
          }
        },
      );

      // 라펠 두 장
      ctx.save();
      for (const s of [1, -1]) {
        const top = P(f, f.neck, s * 0.22, 0.0);
        const out = P(f, f.neck, s * 0.36, 0.16);
        const low = P(f, f.neck, s * 0.05, 0.38);
        const inn = P(f, f.neck, s * 0.03, 0.16);
        ctx.beginPath();
        traceSmooth(ctx, [top, out, low, inn], true);
        ctx.fillStyle = rgba(shade(o.color, 0.16), 0.97);
        ctx.fill();
        ctx.strokeStyle = rgba(shade(o.color, -0.5), 0.5);
        ctx.lineWidth = Math.max(1, detailUnit(f) * 0.011);
        ctx.stroke();
      }
      // 단추 한 개
      const btn = P(f, f.neck, 0, 0.42);
      ctx.fillStyle = rgba(shade(o.color, 0.45), 0.9);
      ctx.beginPath();
      ctx.arc(btn.x, btn.y, detailUnit(f) * 0.024, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      collarShade(ctx, f, o.color);
    },
  },

  {
    id: 'tank',
    label: '나시',
    defaultColor: '#d9dde3',
    draw(ctx, f, o) {
      paint(ctx, f, shape(torsoOutline(f, {
        profile: [[0.04, 0.32], [0.26, 0.42], [0.52, 0.43], [0.8, 0.41], [1.0, 0.42], [1.1, 0.42]],
        neckWide: 0.079, neckDrop: 0.13, fit: o.fit,
      })), {
        color: o.color, pattern: o.pattern, gloss: 0.16,
        detail: (c, ink) => {
          stitch(c, f, P(f, spine(f, 1.1), 0.32, 0), P(f, spine(f, 1.1), -0.32, 0), ink.stitch);
        },
      });
      collarShade(ctx, f, o.color);
    },
  },

  {
    id: 'jeogori',
    label: '저고리',
    defaultColor: '#f3ece0',
    draw(ctx, f, o) {
      // 한복 저고리: 가슴 아래에서 끝나는 짧은 길이 + 넓은 배래(소매)
      sleeved(
        ctx, f, o,
        { length: 0.88, wTop: 0.21, wEnd: 0.24 },
        {
          profile: [[0.0, 0.6], [0.24, 0.58], [0.5, 0.57], [0.72, 0.57], [0.84, 0.56]],
          neckWide: 0.136, neckDrop: 0.2, hemSag: 0.02,
        },
      );

      const u = detailUnit(f);
      ctx.save();
      // 동정(흰 깃)
      for (const s of [1, -1]) {
        const a = P(f, f.neck, s * 0.2, 0.0);
        const b = P(f, f.neck, s * 0.02, 0.28);
        const c2 = P(f, f.neck, s * 0.08, 0.27);
        const d = P(f, f.neck, s * 0.26, -0.01);
        ctx.beginPath();
        traceSmooth(ctx, [a, b, c2, d], true);
        ctx.fillStyle = '#fbfbf7';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.lineWidth = Math.max(1, u * 0.009);
        ctx.stroke();
      }

      // 고름(가슴 매듭 + 늘어진 끈)
      const knot = P(f, f.neck, 0.11, 0.35);
      ctx.fillStyle = '#b23a48';
      ctx.beginPath();
      ctx.ellipse(knot.x, knot.y, u * 0.06, u * 0.042, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#b23a48';
      ctx.lineWidth = u * 0.055;
      ctx.lineCap = 'round';
      for (const dx of [-0.02, 0.04]) {
        const from = add(knot, mul(f.across, u * dx));
        const to = P(f, f.neck, 0.1 + dx, 0.78);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.quadraticCurveTo(from.x + (to.x - from.x) * 0.3, (from.y + to.y) / 2, to.x, to.y);
        ctx.stroke();
      }
      ctx.restore();
      collarShade(ctx, f, o.color);
    },
  },
];

export const TOP_BY_ID = new Map(TOPS.map((t) => [t.id, t]));
