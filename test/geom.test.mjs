/**
 * 옷 실루엣 계산의 순수 로직 테스트.
 * 실행: node --test test/
 * (렌더링은 브라우저가 필요하지만, 좌표 계산은 여기서 전부 검증한다)
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  add, sub, mul, len, dist, norm, perp, lerp, mid, clamp,
  tangents, ribbonEdges, ribbonOutline, taper, chainLengths,
  trimChain, resample, shade, hexToRgb, rgba, luminance,
} from '../src/render/geom.js';

import { buildFrame, frameConfidence, LM } from '../src/render/frame.js';
import { mannequinLandmarks } from '../src/render/mannequin.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

test('벡터 기본 연산', () => {
  assert.deepEqual(add({ x: 1, y: 2 }, { x: 3, y: 4 }), { x: 4, y: 6 });
  assert.deepEqual(sub({ x: 3, y: 4 }, { x: 1, y: 2 }), { x: 2, y: 2 });
  assert.deepEqual(mul({ x: 2, y: -3 }, 2), { x: 4, y: -6 });
  assert.equal(len({ x: 3, y: 4 }), 5);
  assert.equal(dist({ x: 0, y: 0 }, { x: 0, y: 7 }), 7);
  assert.deepEqual(mid({ x: 0, y: 0 }, { x: 4, y: 8 }), { x: 2, y: 4 });
  assert.deepEqual(lerp({ x: 0, y: 0 }, { x: 10, y: 0 }, 0.25), { x: 2.5, y: 0 });
});

test('norm 은 길이 0 벡터에서 NaN 을 만들지 않는다', () => {
  const n = norm({ x: 0, y: 0 });
  assert.deepEqual(n, { x: 0, y: 0 });
  assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y));
});

test('perp 는 원본과 직교한다', () => {
  const v = { x: 3, y: -4 };
  const p = perp(v);
  assert.equal(v.x * p.x + v.y * p.y, 0);
  assert.equal(len(p), len(v));
});

test('clamp 경계', () => {
  assert.equal(clamp(-5, 0, 1), 0);
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(0.4, 0, 1), 0.4);
});

test('tangents: 끝점은 인접 세그먼트, 중간점은 평균 방향', () => {
  const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
  const t = tangents(pts);
  assert.equal(t.length, 3);
  assert.ok(near(t[0].x, 1) && near(t[0].y, 0));
  assert.ok(near(t[2].x, 0) && near(t[2].y, 1));
  // 중간점은 (1,0) 과 (0,1) 의 평균 → 45도
  assert.ok(near(t[1].x, t[1].y, 1e-9));
  assert.ok(near(len(t[1]), 1, 1e-9));
});

test('ribbonEdges: 양쪽 테두리가 중심선에서 정확히 반폭만큼 떨어진다', () => {
  const pts = [{ x: 0, y: 0 }, { x: 0, y: 100 }];
  const { left, right } = ribbonEdges(pts, [10, 4]);
  assert.equal(left.length, 2);
  assert.ok(near(dist(left[0], pts[0]), 10, 1e-9));
  assert.ok(near(dist(right[0], pts[0]), 10, 1e-9));
  assert.ok(near(dist(left[1], pts[1]), 4, 1e-9));
  // 수직 중심선이면 테두리는 좌우로 벌어져야 한다
  assert.ok(near(left[0].y, 0, 1e-9));
  assert.ok(Math.abs(left[0].x - right[0].x) > 19);
});

test('ribbonOutline 은 닫힌 점열이며 점 수가 두 배', () => {
  const pts = [{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 0, y: 20 }];
  const out = ribbonOutline(pts, [5, 5, 5]);
  assert.equal(out.length, 6);
});

test('taper: 시작/끝 값이 정확하고 개수가 맞는다', () => {
  const t = taper(5, 10, 2);
  assert.equal(t.length, 5);
  assert.equal(t[0], 10);
  assert.equal(t[4], 2);
  assert.equal(taper(1, 7, 3)[0], 7);
});

test('chainLengths 누적 길이', () => {
  const { seg, total } = chainLengths([{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 3, y: 14 }]);
  assert.deepEqual(seg, [0, 5, 15]);
  assert.equal(total, 15);
});

test('trimChain: 길이 비율만큼 잘린다', () => {
  const pts = [{ x: 0, y: 0 }, { x: 0, y: 100 }];
  const half = trimChain(pts, 0.5);
  assert.equal(chainLengths(half).total, 50);
  const third = trimChain([{ x: 0, y: 0 }, { x: 0, y: 60 }, { x: 0, y: 120 }], 0.25);
  assert.ok(near(chainLengths(third).total, 30, 1e-9));
  // 0 이나 1 밖의 값이 들어와도 안전
  assert.ok(chainLengths(trimChain(pts, 5)).total <= 100);
  assert.ok(chainLengths(trimChain(pts, -1)).total >= 0);
});

test('trimChain 은 항상 2점 이상 반환한다 (경로 생성이 깨지지 않도록)', () => {
  const pts = [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 0, y: 200 }];
  for (const t of [0, 0.001, 0.5, 0.999, 1]) {
    assert.ok(trimChain(pts, t).length >= 2, `t=${t}`);
  }
});

test('resample: 개수와 양 끝점 유지', () => {
  const pts = [{ x: 0, y: 0 }, { x: 0, y: 50 }, { x: 0, y: 100 }];
  const r = resample(pts, 6);
  assert.equal(r.length, 6);
  assert.ok(near(r[0].y, 0, 1e-9));
  assert.ok(near(r[5].y, 100, 1e-6));
  // 등간격
  for (let i = 1; i < r.length; i++) {
    assert.ok(near(dist(r[i - 1], r[i]), 20, 1e-6), `gap ${i}`);
  }
});

test('resample 은 길이 0 폴리라인에서도 죽지 않는다', () => {
  const r = resample([{ x: 5, y: 5 }, { x: 5, y: 5 }], 4);
  assert.equal(r.length, 4);
  assert.ok(r.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
});

test('색 유틸', () => {
  assert.deepEqual(hexToRgb('#ff8000'), { r: 255, g: 128, b: 0 });
  assert.deepEqual(hexToRgb('f80'), { r: 255, g: 136, b: 0 });
  assert.equal(shade('#000000', 1), '#ffffff');
  assert.equal(shade('#ffffff', -1), '#000000');
  assert.equal(shade('#808080', 0), '#808080');
  assert.equal(rgba('#ff0000', 0.5), 'rgba(255,0,0,0.5)');
  assert.ok(luminance('#ffffff') > luminance('#808080'));
  assert.ok(luminance('#808080') > luminance('#000000'));
  // 잘못된 입력도 문자열을 돌려준다
  assert.match(shade('nope', -0.2), /^#[0-9a-f]{6}$/);
});

/* ---------- 몸 좌표계 ---------- */

test('buildFrame: 마네킹에서 일관된 프레임이 나온다', () => {
  const w = 600;
  const h = 800;
  const f = buildFrame(mannequinLandmarks(), w, h);
  assert.ok(f, '프레임 생성 실패');

  assert.ok(f.shoulderW > 0 && f.torsoH > 0 && f.unit > 0);
  // 정면 마네킹이므로 어깨가 넓게 투영된다
  assert.equal(f.view, 'front');
  // down 은 화면 아래(+y)를 향한다
  assert.ok(f.down.y > 0.9, `down.y=${f.down.y}`);
  assert.ok(f.up.y < -0.9);
  // across 는 사람의 왼쪽(화면 +x)을 향한다
  assert.ok(f.across.x > 0.9, `across.x=${f.across.x}`);
  // 목은 골반보다 위
  assert.ok(f.neck.y < f.pelvis.y);
  // 머리는 목보다 위, 반지름은 양수
  assert.ok(f.headC.y < f.neck.y);
  assert.ok(f.headR > 0);
  assert.ok(f.headTop.y < f.headC.y);
  // 다리/발목이 보인다
  assert.equal(f.hasLegs(), true);
  assert.equal(f.hasAnkles(), true);
});

test('buildFrame: 코어 관절이 없으면 null', () => {
  const lms = mannequinLandmarks();
  lms[LM.hipL].visibility = 0.05;
  assert.equal(buildFrame(lms, 600, 800), null);
  assert.equal(buildFrame(null, 600, 800), null);
  assert.equal(buildFrame([{ x: 0, y: 0, z: 0, visibility: 1 }], 600, 800), null);
});

test('armChain / legChain 은 관절이 안 보여도 2점 이상을 준다', () => {
  const lms = mannequinLandmarks();
  for (const i of [LM.elbowL, LM.wristL, LM.kneeR, LM.ankleR]) lms[i].visibility = 0;
  const f = buildFrame(lms, 600, 800);
  assert.ok(f);
  assert.ok(f.armChain('L').length >= 2);
  assert.ok(f.legChain('R').length >= 2);
  assert.ok(f.armChain('L').every((p) => Number.isFinite(p.x)));
});

test('at(): 몸 좌표계 오프셋이 픽셀로 변환된다', () => {
  const f = buildFrame(mannequinLandmarks(), 600, 800);
  const p = f.at(f.neck, 1, 0);
  assert.ok(near(dist(p, f.neck), f.unit, 1e-6));
  const q = f.at(f.neck, 0, 0);
  assert.ok(near(dist(q, f.neck), 0, 1e-9));
});

test('frameConfidence 는 0~1 범위', () => {
  const lms = mannequinLandmarks();
  assert.equal(frameConfidence(lms), 1);
  for (const l of lms) l.visibility = 0;
  assert.equal(frameConfidence(lms), 0);
  assert.equal(frameConfidence(null), 0);
});
