/**
 * MediaPipe 랜드마커 래퍼.
 *
 * 두 가지 검출기를 같은 인터페이스로 감싼다.
 *   - PoseLandmarker    : 몸 관절 33점 (lite / full / heavy)
 *   - HolisticLandmarker: 몸 33 + 얼굴 478 + 양손 42 = 553점
 *
 * 호출부는 detect* 가 돌려주는 정규화 결과 {pose, face, handL, handR, mask} 만 본다.
 * 정지 이미지(IMAGE)와 웹캠(VIDEO) 모드 전환, 세그멘테이션 마스크 on/off 도 여기서 처리.
 */

const TASKS_VERSION = '1.0.1';
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}`;
const MODEL_ROOT = 'https://storage.googleapis.com/mediapipe-models';

/** 정밀도 옵션. 패널의 세그먼트 컨트롤이 이 목록을 그대로 쓴다. */
export const PRECISIONS = [
  {
    id: 'lite', label: '빠름', task: 'pose', points: 33, bytes: 5777746,
    url: `${MODEL_ROOT}/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`,
  },
  {
    id: 'full', label: '표준', task: 'pose', points: 33, bytes: 9398198,
    url: `${MODEL_ROOT}/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task`,
  },
  {
    id: 'heavy', label: '정밀', task: 'pose', points: 33, bytes: 30664242,
    url: `${MODEL_ROOT}/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task`,
  },
  {
    id: 'holistic', label: '얼굴+손', task: 'holistic', points: 553, bytes: 13683609,
    url: `${MODEL_ROOT}/holistic_landmarker/holistic_landmarker/float16/latest/holistic_landmarker.task`,
  },
];

export const PRECISION_BY_ID = new Map(PRECISIONS.map((p) => [p.id, p]));

/** 파일 크기를 사람이 읽는 문자열로. */
export function modelSizeLabel(id) {
  const p = PRECISION_BY_ID.get(id);
  return p ? `${(p.bytes / 1024 / 1024).toFixed(1)}MB` : '';
}

/** 배열이 [[...]] 인지 [...] 인지 모르는 필드를 첫 번째 사람 것으로 정규화. */
function firstPerson(value) {
  if (!Array.isArray(value) || value.length === 0) return null;
  return Array.isArray(value[0]) ? (value[0] ?? null) : value;
}

const EMPTY = { pose: null, face: null, handL: null, handR: null, mask: null, raw: null };

export class PoseEngine {
  constructor() {
    this.landmarker = null;
    this.precisionId = null;
    this.task = null;
    this.mode = 'IMAGE';
    this.segmentation = false;
    /** 얼굴/손 그리기용 연결 목록. 라이브러리 static 에서 가져온다. */
    this.connections = null;
    this._lib = null;
  }

  async _lib_() {
    if (!this._lib) {
      this._lib = await import(/* @vite-ignore */ `${CDN}/vision_bundle.mjs`);
    }
    return this._lib;
  }

  /** 모델 로드(또는 교체). 같은 정밀도면 옵션만 맞춘다. */
  async load(precisionId = 'full', { mode = 'IMAGE', segmentation = false } = {}) {
    const spec = PRECISION_BY_ID.get(precisionId) ?? PRECISIONS[1];

    if (this.landmarker && this.precisionId === spec.id) {
      await this.setMode(mode);
      await this.setSegmentation(segmentation);
      return this.landmarker;
    }

    const lib = await this._lib_();
    const { FilesetResolver, PoseLandmarker, HolisticLandmarker } = lib;
    const fileset = await FilesetResolver.forVisionTasks(`${CDN}/wasm`);

    const baseOptions = { modelAssetPath: spec.url, delegate: 'GPU' };
    let next;
    if (spec.task === 'holistic') {
      next = await HolisticLandmarker.createFromOptions(fileset, {
        baseOptions,
        runningMode: mode,
        minFaceDetectionConfidence: 0.35,
        minFacePresenceConfidence: 0.35,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        // 전신 사진에서는 손이 작게 잡혀 기본값(0.5)이면 거의 못 찾는다.
        minHandLandmarksConfidence: 0.2,
        outputFaceBlendshapes: false,
        outputPoseSegmentationMasks: segmentation,
      });
      this.connections = {
        hand: HolisticLandmarker.HAND_CONNECTIONS ?? [],
        faceTesselation: HolisticLandmarker.FACE_LANDMARKS_TESSELATION ?? [],
        faceContours: HolisticLandmarker.FACE_LANDMARKS_CONTOURS ?? [],
        faceOval: HolisticLandmarker.FACE_LANDMARKS_FACE_OVAL ?? [],
        irisL: HolisticLandmarker.FACE_LANDMARKS_LEFT_IRIS ?? [],
        irisR: HolisticLandmarker.FACE_LANDMARKS_RIGHT_IRIS ?? [],
      };
    } else {
      next = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions,
        runningMode: mode,
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
        outputSegmentationMasks: segmentation,
      });
      this.connections = null;
    }

    const old = this.landmarker;
    this.landmarker = next;
    this.precisionId = spec.id;
    this.task = spec.task;
    this.mode = mode;
    this.segmentation = segmentation;
    if (old) {
      try { old.close(); } catch { /* 이미 닫힘 */ }
    }
    return next;
  }

  async setMode(mode) {
    if (!this.landmarker || this.mode === mode) return;
    await this.landmarker.setOptions({ runningMode: mode });
    this.mode = mode;
  }

  async setSegmentation(on) {
    const want = !!on;
    if (!this.landmarker || this.segmentation === want) return;
    await this.landmarker.setOptions(
      this.task === 'holistic'
        ? { outputPoseSegmentationMasks: want }
        : { outputSegmentationMasks: want },
    );
    this.segmentation = want;
  }

  /** 원시 결과 → {pose, face, handL, handR, mask} */
  _normalize(raw) {
    if (!raw) return EMPTY;
    if (this.task === 'holistic') {
      return {
        pose: firstPerson(raw.poseLandmarks),
        face: firstPerson(raw.faceLandmarks),
        handL: firstPerson(raw.leftHandLandmarks),
        handR: firstPerson(raw.rightHandLandmarks),
        mask: raw.poseSegmentationMasks?.[0] ?? null,
        raw,
      };
    }
    return {
      pose: raw.landmarks?.[0] ?? null,
      face: null,
      handL: null,
      handR: null,
      mask: raw.segmentationMasks?.[0] ?? null,
      raw,
    };
  }

  /** 정지 이미지 1회 추론. */
  detectImage(el) {
    if (!this.landmarker || this.mode !== 'IMAGE') return null;
    return this._normalize(this.landmarker.detect(el));
  }

  /** 비디오 프레임 추론. timestamp 는 반드시 단조 증가해야 한다. */
  detectVideo(el, timestampMs) {
    if (!this.landmarker || this.mode !== 'VIDEO') return null;
    return this._normalize(this.landmarker.detectForVideo(el, timestampMs));
  }

  /**
   * 결과가 들고 있는 마스크 메모리를 반납한다.
   * PoseLandmarkerResult 는 close() 가 있지만 HolisticLandmarkerResult 는 없어서
   * 마스크를 하나씩 닫아 줘야 누수가 나지 않는다.
   */
  release(result) {
    const raw = result?.raw;
    if (!raw) return;
    if (typeof raw.close === 'function') {
      try { raw.close(); } catch { /* noop */ }
      return;
    }
    for (const key of ['poseSegmentationMasks', 'segmentationMasks']) {
      for (const m of raw[key] ?? []) {
        try { m.close(); } catch { /* noop */ }
      }
    }
  }

  close() {
    if (this.landmarker) {
      try { this.landmarker.close(); } catch { /* noop */ }
      this.landmarker = null;
      this.precisionId = null;
      this.task = null;
    }
  }
}

/** 하위 호환: 기존 이름을 쓰던 곳을 위해 남겨 둔다. */
export const POSE_MODELS = PRECISIONS;
