/** 관절/뼈대 오버레이. 인식 결과를 눈으로 확인하는 용도이므로 옷 위에 얇게 얹는다. */
import { BONES, LM } from './frame.js';

const GROUP_STYLE = {
  torso: { color: '#ffb340', width: 0.019, alpha: 0.95 },
  arms: { color: '#7fd6ff', width: 0.016, alpha: 0.92 },
  legs: { color: '#8ef5b0', width: 0.016, alpha: 0.92 },
  hands: { color: '#7fd6ff', width: 0.009, alpha: 0.6 },
  feet: { color: '#8ef5b0', width: 0.009, alpha: 0.6 },
  face: { color: '#e9edf3', width: 0.008, alpha: 0.45 },
};

const JOINTS = [
  LM.shoulderL, LM.shoulderR, LM.elbowL, LM.elbowR, LM.wristL, LM.wristR,
  LM.hipL, LM.hipR, LM.kneeL, LM.kneeR, LM.ankleL, LM.ankleR, LM.nose,
];

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} f buildFrame 결과
 * @param {object} [o] { scale: 굵기 배율 }
 */
export function drawSkeleton(ctx, f, o = {}) {
  const scale = o.scale ?? 1;
  const u = f.unit;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const [group, bones] of Object.entries(BONES)) {
    const st = GROUP_STYLE[group];
    if (!st) continue;

    // 바깥 글로우 한 겹 → 밝은 선 한 겹. 어두운 옷 위에서도 선이 살아 있다.
    for (const pass of [0, 1]) {
      ctx.strokeStyle = st.color;
      ctx.globalAlpha = pass === 0 ? st.alpha * 0.22 : st.alpha;
      ctx.lineWidth = Math.max(1, u * st.width * scale * (pass === 0 ? 3.1 : 1));
      ctx.beginPath();
      for (const [a, b] of bones) {
        if (!f.vis(a) || !f.vis(b)) continue;
        const pa = f.pt(a);
        const pb = f.pt(b);
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
      }
      ctx.stroke();
    }
  }

  // 관절점
  ctx.globalAlpha = 1;
  const r = Math.max(2, u * 0.022 * scale);
  for (const i of JOINTS) {
    if (!f.vis(i)) continue;
    const p = f.pt(i);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 1.75, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8,9,12,0.72)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  ctx.restore();
}

/** 몸통 축(어깨선/골반선/중심선)만 얇게. 옷 정렬이 맞는지 보는 진단용. */
export function drawAxes(ctx, f) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,179,64,0.55)';
  ctx.lineWidth = Math.max(1, f.unit * 0.008);
  ctx.setLineDash([f.unit * 0.05, f.unit * 0.04]);

  ctx.beginPath();
  ctx.moveTo(f.shoulderL.x, f.shoulderL.y);
  ctx.lineTo(f.shoulderR.x, f.shoulderR.y);
  ctx.moveTo(f.hipL.x, f.hipL.y);
  ctx.lineTo(f.hipR.x, f.hipR.y);
  ctx.moveTo(f.neck.x, f.neck.y);
  ctx.lineTo(f.pelvis.x, f.pelvis.y);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,179,64,0.85)';
  ctx.beginPath();
  ctx.arc(f.headC.x, f.headC.y, f.headR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------------------------------------------
   Holistic 전용: 얼굴 메시와 손가락
   ------------------------------------------------------------------ */

/** 표준 MediaPipe 손 21점 연결 (라이브러리 static 이 없을 때의 대비용). */
const HAND_FALLBACK = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [9, 10], [10, 11], [11, 12],
  [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

function strokePairs(ctx, pts, pairs, width, color, alpha) {
  if (!pts || !pairs?.length) return;
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const c of pairs) {
    const a = pts[c.start ?? c[0]];
    const b = pts[c.end ?? c[1]];
    if (!a || !b) continue;
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();
}

/**
 * 얼굴 메시 + 손가락 관절. Holistic 모델에서만 데이터가 들어온다.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} f buildFrame 결과 (f.face / f.handL / f.handR)
 * @param {object|null} conn PoseEngine.connections (라이브러리 연결 목록)
 * @param {object} [o] { scale, faceMesh: 촘촘한 테셀레이션까지 그릴지 }
 */
export function drawFine(ctx, f, conn, o = {}) {
  const scale = o.scale ?? 1;
  const u = f.unit;
  const hasFace = !!f.face;
  const hasHands = !!(f.handL || f.handR);
  if (!hasFace && !hasHands) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (hasFace) {
    const hair = Math.max(0.4, u * 0.0035 * scale);
    if (o.faceMesh !== false && conn?.faceTesselation?.length) {
      strokePairs(ctx, f.face, conn.faceTesselation, hair, '#cfe8ff', 0.2);
    }
    if (conn?.faceContours?.length) {
      strokePairs(ctx, f.face, conn.faceContours, hair * 2.4, '#7fd6ff', 0.85);
    }
    if (conn?.faceOval?.length) {
      strokePairs(ctx, f.face, conn.faceOval, hair * 2.8, '#ffb340', 0.8);
    }
    for (const iris of [conn?.irisL, conn?.irisR]) {
      if (iris?.length) strokePairs(ctx, f.face, iris, hair * 2.6, '#ffffff', 0.95);
    }
    // 테셀레이션이 없을 때라도 점만으로 메시처럼 보이게
    if (!conn?.faceTesselation?.length) {
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = '#cfe8ff';
      const r = Math.max(0.5, u * 0.004 * scale);
      for (const p of f.face) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (hasHands) {
    const pairs = conn?.hand?.length ? conn.hand : HAND_FALLBACK;
    const w = Math.max(1, u * 0.008 * scale);
    for (const [pts, color] of [[f.handL, '#8ef5b0'], [f.handR, '#ffd08a']]) {
      if (!pts) continue;
      strokePairs(ctx, pts, pairs, w * 2.6, color, 0.22);
      strokePairs(ctx, pts, pairs, w, color, 0.95);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      const r = Math.max(1, u * 0.008 * scale);
      for (const p of pts) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

/** 화면에 실제로 찍힌 랜드마크 개수 — HUD 표시용. */
export function landmarkCount(f) {
  return 33 + (f.face?.length ?? 0) + (f.handL?.length ?? 0) + (f.handR?.length ?? 0);
}
