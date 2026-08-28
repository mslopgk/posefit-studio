/**
 * MediaPipe Pose 의 33개 랜드마크를 "옷을 걸 수 있는 몸 좌표계"로 바꾼다.
 * 렌더러(옷/스켈레톤)는 랜드마크 인덱스를 직접 만지지 않고 이 프레임만 본다.
 */
import { add, sub, mul, mid, norm, perp, dist, len, clamp, lerp } from './geom.js';

/** 랜드마크 인덱스 (MediaPipe Pose Landmarker, 33 points) */
export const LM = {
  nose: 0,
  eyeInnerL: 1, eyeL: 2, eyeOuterL: 3,
  eyeInnerR: 4, eyeR: 5, eyeOuterR: 6,
  earL: 7, earR: 8,
  mouthL: 9, mouthR: 10,
  shoulderL: 11, shoulderR: 12,
  elbowL: 13, elbowR: 14,
  wristL: 15, wristR: 16,
  pinkyL: 17, pinkyR: 18,
  indexL: 19, indexR: 20,
  thumbL: 21, thumbR: 22,
  hipL: 23, hipR: 24,
  kneeL: 25, kneeR: 26,
  ankleL: 27, ankleR: 28,
  heelL: 29, heelR: 30,
  footL: 31, footR: 32,
};

/** 스켈레톤 그리기용 연결 그룹. 부위별로 색을 달리 주기 위해 나눠 둔다. */
export const BONES = {
  torso: [
    [LM.shoulderL, LM.shoulderR],
    [LM.shoulderL, LM.hipL],
    [LM.shoulderR, LM.hipR],
    [LM.hipL, LM.hipR],
  ],
  arms: [
    [LM.shoulderL, LM.elbowL], [LM.elbowL, LM.wristL],
    [LM.shoulderR, LM.elbowR], [LM.elbowR, LM.wristR],
  ],
  hands: [
    [LM.wristL, LM.thumbL], [LM.wristL, LM.indexL], [LM.wristL, LM.pinkyL],
    [LM.indexL, LM.pinkyL],
    [LM.wristR, LM.thumbR], [LM.wristR, LM.indexR], [LM.wristR, LM.pinkyR],
    [LM.indexR, LM.pinkyR],
  ],
  legs: [
    [LM.hipL, LM.kneeL], [LM.kneeL, LM.ankleL],
    [LM.hipR, LM.kneeR], [LM.kneeR, LM.ankleR],
  ],
  feet: [
    [LM.ankleL, LM.heelL], [LM.heelL, LM.footL], [LM.ankleL, LM.footL],
    [LM.ankleR, LM.heelR], [LM.heelR, LM.footR], [LM.ankleR, LM.footR],
  ],
  face: [
    [LM.earL, LM.eyeL], [LM.eyeL, LM.nose], [LM.nose, LM.eyeR], [LM.eyeR, LM.earR],
    [LM.mouthL, LM.mouthR],
  ],
};

const CORE = [LM.shoulderL, LM.shoulderR, LM.hipL, LM.hipR];

/**
 * @param {Array<{x:number,y:number,z:number,visibility:number}>} landmarks 정규화 좌표
 * @param {number} w 캔버스 너비(px)
 * @param {number} h 캔버스 높이(px)
 * @param {number} minVis 이 값 미만이면 "안 보이는 관절"로 취급
 * @param {{face?:Array,handL?:Array,handR?:Array}|null} extras Holistic 검출 시의
 *   얼굴/손 랜드마크. 있으면 픽셀 좌표로 변환해 프레임에 붙여 준다.
 * @returns {object|null} 코어 관절이 부족하면 null
 */
export function buildFrame(landmarks, w, h, minVis = 0.4, extras = null) {
  if (!landmarks || landmarks.length < 33) return null;

  const px = landmarks.map((l) => ({
    x: l.x * w,
    y: l.y * h,
    z: (l.z ?? 0) * w,
    v: l.visibility ?? 1,
  }));

  for (const i of CORE) {
    if (!px[i] || px[i].v < minVis) return null;
  }

  const pt = (i) => px[i];
  const vis = (i) => (px[i] ? px[i].v : 0) >= minVis;
  const anyVis = (...idx) => idx.some(vis);

  const shoulderL = pt(LM.shoulderL);
  const shoulderR = pt(LM.shoulderR);
  const hipL = pt(LM.hipL);
  const hipR = pt(LM.hipR);

  const neck = mid(shoulderL, shoulderR);
  const pelvis = mid(hipL, hipR);
  const chest = lerp(neck, pelvis, 0.34);
  const waist = lerp(neck, pelvis, 0.74);

  const shoulderW = Math.max(dist(shoulderL, shoulderR), 1);
  const hipW = Math.max(dist(hipL, hipR), 1);
  const torsoH = Math.max(dist(neck, pelvis), 1);

  // 몸통 축: down = 목→골반, up = 그 반대, across = 오른어깨→왼어깨
  const down = norm(sub(pelvis, neck));
  const up = mul(down, -1);
  const across = norm(sub(shoulderL, shoulderR));

  // 옷 두께의 기준 단위. 어깨폭과 몸통길이를 섞어 극단적인 포즈에서 덜 튀게 한다.
  const unit = shoulderW * 0.62 + torsoH * 0.38;

  // 머리: 귀 간격이 가장 안정적이고, 없으면 어깨폭으로 추정한다.
  let headC;
  let headR;
  if (vis(LM.earL) && vis(LM.earR)) {
    headC = mid(pt(LM.earL), pt(LM.earR));
    headR = Math.max(dist(pt(LM.earL), pt(LM.earR)) * 0.62, shoulderW * 0.17);
  } else if (vis(LM.nose)) {
    headC = add(pt(LM.nose), mul(down, shoulderW * 0.06));
    headR = shoulderW * 0.26;
  } else {
    headC = add(neck, mul(up, shoulderW * 0.42));
    headR = shoulderW * 0.26;
  }
  const headTop = add(headC, mul(up, headR * 1.02));

  // 정면/측면 추정: 어깨폭 대 몸통길이 비율. 측면이면 어깨가 좁게 투영된다.
  const spread = shoulderW / torsoH;
  const view = spread < 0.40 ? 'side' : spread < 0.60 ? 'threeQuarter' : 'front';

  // 어느 팔이 카메라 쪽인지 (z 가 작을수록 가까움) → 소매 그리는 순서에 쓴다.
  const frontArm = (pt(LM.shoulderL).z ?? 0) <= (pt(LM.shoulderR).z ?? 0) ? 'L' : 'R';

  const legLen = (() => {
    const l = vis(LM.ankleL) ? dist(hipL, pt(LM.ankleL)) : 0;
    const r = vis(LM.ankleR) ? dist(hipR, pt(LM.ankleR)) : 0;
    const both = [l, r].filter((n) => n > 0);
    return both.length ? both.reduce((a, b) => a + b, 0) / both.length : torsoH * 1.5;
  })();

  /** 팔 관절 체인 (어깨→팔꿈치→손목). 안 보이는 뒤쪽은 잘라서 준다. */
  const armChain = (side) => {
    const s = side === 'L' ? LM.shoulderL : LM.shoulderR;
    const e = side === 'L' ? LM.elbowL : LM.elbowR;
    const wr = side === 'L' ? LM.wristL : LM.wristR;
    const chain = [pt(s)];
    if (vis(e)) chain.push(pt(e));
    if (chain.length === 2 && vis(wr)) chain.push(pt(wr));
    if (chain.length === 1) {
      // 팔이 전혀 안 보이면 몸통 옆으로 떨어진 팔을 가정한다.
      const outward = side === 'L' ? across : mul(across, -1);
      chain.push(add(add(pt(s), mul(down, torsoH * 0.5)), mul(outward, shoulderW * 0.1)));
    }
    return chain;
  };

  /** 다리 관절 체인 (엉덩이→무릎→발목). */
  const legChain = (side) => {
    const hp = side === 'L' ? LM.hipL : LM.hipR;
    const kn = side === 'L' ? LM.kneeL : LM.kneeR;
    const an = side === 'L' ? LM.ankleL : LM.ankleR;
    const chain = [pt(hp)];
    if (vis(kn)) chain.push(pt(kn));
    if (chain.length === 2 && vis(an)) chain.push(pt(an));
    if (chain.length === 1) {
      chain.push(add(pt(hp), mul(down, legLen)));
    }
    return chain;
  };

  /** 정규화 랜드마크 배열 → 픽셀 좌표 배열 */
  const toPx = (arr) => (Array.isArray(arr) && arr.length
    ? arr.map((l) => ({ x: l.x * w, y: l.y * h, z: (l.z ?? 0) * w, v: l.visibility ?? 1 }))
    : null);

  return {
    px, pt, vis, anyVis,
    /** Holistic 전용: 얼굴 478점 / 손 21점씩. 없으면 null. */
    face: toPx(extras?.face),
    handL: toPx(extras?.handL),
    handR: toPx(extras?.handR),
    shoulderL, shoulderR, hipL, hipR,
    neck, pelvis, chest, waist,
    headC, headR, headTop,
    up, down, across,
    shoulderW, hipW, torsoH, unit, legLen,
    view, frontArm,
    armChain, legChain,
    /** 몸통 좌표계 → 화면 좌표. u: across 방향(+가 인물의 왼쪽), v: down 방향, 둘 다 unit 배수. */
    at: (origin, u, v) => add(add(origin, mul(across, u * unit)), mul(down, v * unit)),
    /** 하체가 화면에 충분히 들어왔는지 (바지/치마를 그릴 만한지) */
    hasLegs: () => (vis(LM.kneeL) || vis(LM.kneeR)),
    hasAnkles: () => (vis(LM.ankleL) || vis(LM.ankleR)),
  };
}

/** 랜드마크 신뢰도의 평균 — HUD 표시용. */
export function frameConfidence(landmarks) {
  if (!landmarks || !landmarks.length) return 0;
  const keys = [...CORE, LM.nose, LM.kneeL, LM.kneeR];
  const vals = keys.map((i) => landmarks[i]?.visibility ?? 0);
  return clamp(vals.reduce((a, b) => a + b, 0) / vals.length, 0, 1);
}

export { len, perp };
