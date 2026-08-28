/** 액세서리. 머리 방향(귀 중점 → 코)을 축으로 삼아 모자·안경을 앉힌다. */
import { paint, shape, P, detailUnit, add, sub, mul, mid, norm, perp, dist, shade, rgba, traceSmooth } from './cloth.js';
import { LM } from '../frame.js';

/** 얼굴이 향하는 방향 단위벡터. 얼굴 랜드마크가 없으면 화면 아래쪽 기준으로 추정. */
function facing(f) {
  const nose = f.vis(LM.nose) ? f.pt(LM.nose) : null;
  if (!nose) return { x: 0, y: 0 };
  const base = f.vis(LM.earL) && f.vis(LM.earR)
    ? mid(f.pt(LM.earL), f.pt(LM.earR))
    : f.headC;
  const v = sub(nose, base);
  return dist(nose, base) < 1 ? { x: 0, y: 0 } : norm(v);
}

export const ACCESSORIES = [
  {
    id: 'none',
    label: '없음',
    draw() {},
  },

  {
    id: 'cap',
    label: '볼캡',
    defaultColor: '#1f2a44',
    draw(ctx, f, o) {
      const r = f.headR;
      const c = add(f.headC, mul(f.up, r * 0.28));
      const fwd = facing(f);
      const side = perp(f.up);

      // 크라운
      const crown = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const a = Math.PI * t;
        const p = add(
          add(c, mul(side, Math.cos(a + Math.PI) * r * 1.06)),
          mul(f.up, Math.sin(a) * r * 0.92),
        );
        crown.push(p);
      }
      crown.push(add(c, mul(side, r * 1.06)));
      paint(ctx, f, shape(crown), { color: o.color, pattern: o.pattern, gloss: 0.16, shadow: false });

      // 챕(브림) — 얼굴이 향하는 쪽으로 뻗는다
      const dir = (fwd.x || fwd.y) ? fwd : side;
      const brimBase = add(c, mul(f.down, r * 0.06));
      const brim = [
        add(brimBase, mul(side, r * 0.9)),
        add(add(brimBase, mul(dir, r * 1.5)), mul(side, r * 0.5)),
        add(add(brimBase, mul(dir, r * 1.62)), mul(side, r * -0.5)),
        add(brimBase, mul(side, r * -0.9)),
      ];
      paint(ctx, f, shape(brim), {
        color: shade(o.color, -0.3), gloss: 0.08, shadow: false,
      });
    },
  },

  {
    id: 'beanie',
    label: '비니',
    defaultColor: '#6b4e7a',
    draw(ctx, f, o) {
      const r = f.headR;
      const c = add(f.headC, mul(f.up, r * 0.2));
      const side = perp(f.up);
      const dome = [];
      for (let i = 0; i <= 16; i++) {
        const a = Math.PI * (i / 16);
        dome.push(add(
          add(c, mul(side, Math.cos(a + Math.PI) * r * 1.1)),
          mul(f.up, Math.sin(a) * r * 1.15),
        ));
      }
      dome.push(add(c, mul(side, r * 1.1)));
      paint(ctx, f, shape(dome), { color: o.color, pattern: o.pattern, gloss: 0.12, shadow: false });

      // 접힌 밴드
      const band = [
        add(add(c, mul(side, r * 1.12)), mul(f.up, -r * 0.02)),
        add(add(c, mul(side, -r * 1.12)), mul(f.up, -r * 0.02)),
        add(add(c, mul(side, -r * 1.14)), mul(f.down, r * 0.34)),
        add(add(c, mul(side, r * 1.14)), mul(f.down, r * 0.34)),
      ];
      paint(ctx, f, shape(band), { color: shade(o.color, -0.24), gloss: 0.1, shadow: false });
    },
  },

  {
    id: 'glasses',
    label: '선글라스',
    defaultColor: '#14161c',
    draw(ctx, f, o) {
      const hasEyes = f.vis(LM.eyeL) && f.vis(LM.eyeR);
      const eL = hasEyes ? f.pt(LM.eyeL) : P(f, f.headC, 0.09, -0.01);
      const eR = hasEyes ? f.pt(LM.eyeR) : P(f, f.headC, -0.09, -0.01);
      const span = Math.max(dist(eL, eR), f.headR * 0.6);
      const axis = norm(sub(eL, eR));
      const nrm = perp(axis);
      const lensR = span * 0.42;

      ctx.save();
      ctx.fillStyle = rgba(o.color, 0.88);
      ctx.strokeStyle = rgba(shade(o.color, 0.5), 0.6);
      ctx.lineWidth = Math.max(1, f.headR * 0.05);

      for (const e of [eL, eR]) {
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, lensR, lensR * 0.74,
          Math.atan2(axis.y, axis.x), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // 브리지
      ctx.lineWidth = Math.max(1.4, f.headR * 0.07);
      ctx.beginPath();
      ctx.moveTo(eL.x - axis.x * lensR, eL.y - axis.y * lensR);
      ctx.lineTo(eR.x + axis.x * lensR, eR.y + axis.y * lensR);
      ctx.stroke();

      // 렌즈 반사
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      for (const e of [eL, eR]) {
        const p = add(add(e, mul(axis, lensR * 0.3)), mul(nrm, -lensR * 0.3));
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, lensR * 0.3, lensR * 0.14,
          Math.atan2(axis.y, axis.x) - 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },
  },

  {
    id: 'scarf',
    label: '목도리',
    defaultColor: '#a8412f',
    draw(ctx, f, o) {
      const u = detailUnit(f);
      const ring = [
        P(f, f.neck, 0.23, -0.01),
        P(f, f.neck, 0, 0.09),
        P(f, f.neck, -0.23, -0.01),
        P(f, f.neck, 0, -0.08),
      ];
      paint(ctx, f, shape(ring), { color: o.color, pattern: o.pattern, gloss: 0.14, shadow: false });

      // 한쪽으로 늘어진 자락
      const tail = [
        P(f, f.neck, 0.11, 0.07),
        P(f, f.neck, 0.24, 0.07),
        P(f, f.neck, 0.26, 0.62),
        P(f, f.neck, 0.11, 0.62),
      ];
      paint(ctx, f, shape(tail), { color: shade(o.color, -0.12), pattern: o.pattern, gloss: 0.1, shadow: false });

      // 자락 끝 프린지
      ctx.save();
      ctx.strokeStyle = rgba(shade(o.color, 0.35), 0.8);
      ctx.lineWidth = Math.max(1, u * 0.012);
      for (let i = 0; i < 5; i++) {
        const a = P(f, f.neck, 0.115 + i * 0.036, 0.62);
        const b = P(f, f.neck, 0.115 + i * 0.036, 0.68);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    },
  },
];

export const ACCESSORY_BY_ID = new Map(ACCESSORIES.map((a) => [a.id, a]));
