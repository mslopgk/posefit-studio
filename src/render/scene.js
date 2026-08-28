/**
 * 한 프레임을 그리는 유일한 경로.
 *
 * 배경 합성 → 의상 → 관절 오버레이 순서로 캔버스 하나를 완성한다.
 * main.js(실사용)와 test/visual.html(시각 테스트)이 같은 함수를 쓰기 때문에
 * 테스트 화면과 실제 화면이 어긋날 수 없다.
 */
import { buildFrame, frameConfidence } from './frame.js';
import { drawSkeleton, drawAxes, drawFine } from './skeleton.js';
import { drawOutfit } from './garments/index.js';
import { drawPhotoOutfit, poseMismatch } from './outfitImage.js';

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} o
 * @param {CanvasImageSource} o.sourceEl      비디오 또는 이미지 엘리먼트
 * @param {object|null} o.result              PoseEngine 의 정규화 결과
 * @param {number} o.w
 * @param {number} o.h
 * @param {object} o.state                    설정 스토어의 상태 스냅샷
 * @param {boolean} [o.mirror]                좌우 반전 여부 (웹캠 거울 모드)
 * @param {object} o.compositor               createCompositor() 결과
 * @param {object} [o.outfitLib]              실사 의상 라이브러리
 * @param {object|null} [o.poseConnections]   PoseEngine.connections (얼굴/손 연결)
 * @param {Function} [o.onOutfitReady]        의상 이미지가 뒤늦게 도착했을 때 호출
 * @returns {{frame: object|null, confidence: number, photoDrawn: boolean,
 *           mismatch: string|null, backgroundApplied: boolean}}
 */
export function renderScene(ctx, o) {
  const {
    sourceEl, result, w, h, state: s, mirror = false,
    compositor, outfitLib, poseConnections = null, onOutfitReady,
  } = o;

  const landmarks = result?.pose ?? null;
  const mask = result?.mask ?? null;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }

  const backgroundApplied = compositor.draw(ctx, {
    source: sourceEl,
    mask,
    mode: s.background,
    color: s.bgColor,
    w,
    h,
  });

  const frame = landmarks ? buildFrame(landmarks, w, h, 0.4, result) : null;
  const confidence = landmarks ? frameConfidence(landmarks) : 0;

  let photoDrawn = false;
  let mismatch = null;

  if (frame) {
    if (s.showGarment) {
      if (s.wardrobe === 'photo' && outfitLib) {
        const spec = outfitLib.byId(s.outfitId);
        const img = outfitLib.image(s.outfitId, onOutfitReady);
        photoDrawn = drawPhotoOutfit(ctx, frame, spec, img, { fit: s.fit });
        // 이미지가 아직 안 왔으면 도식 의상으로 자리를 채운다 (깜빡임 방지)
        if (!photoDrawn) drawOutfit(ctx, frame, s);
      } else {
        drawOutfit(ctx, frame, s);
      }
    }
    if (s.showSkeleton) {
      drawSkeleton(ctx, frame);
      drawFine(ctx, frame, poseConnections);
    }
    if (s.showAxes) drawAxes(ctx, frame);
    if (photoDrawn) mismatch = poseMismatch(frame);
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);

  return { frame, confidence, photoDrawn, mismatch, backgroundApplied };
}
