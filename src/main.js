/**
 * 포즈핏 스튜디오 — 오케스트레이션.
 * 소스(웹캠/사진) → 포즈 추론 → 배경 합성 → 옷 → 스켈레톤 순서로 한 프레임을 만든다.
 */
import { createStore } from './state.js';
import { PoseEngine, modelSizeLabel, PRECISION_BY_ID } from './pose.js';
import { SourceManager, sampleById } from './sources.js';
import { buildFrame, frameConfidence } from './render/frame.js';
import { drawSkeleton, drawAxes, drawFine, landmarkCount } from './render/skeleton.js';
import { createCompositor, BACKGROUND_BY_ID } from './render/background.js';
import { drawOutfit, needsLegs } from './render/garments/index.js';
import { createOutfitLibrary, drawPhotoOutfit, poseMismatch } from './render/outfitImage.js';
import { buildPanel } from './ui/panel.js';

const MAX_EDGE = 900; // 캔버스 최대 변 길이 (렌더 비용 상한)

const dom = {
  canvas: document.getElementById('canvas'),
  video: document.getElementById('video'),
  file: document.getElementById('file'),
  panel: document.getElementById('panel'),
  hud: document.getElementById('hud'),
  note: document.getElementById('stage-note'),
  chipModel: document.getElementById('chip-model'),
  chipDetect: document.getElementById('chip-detect'),
  chipFps: document.getElementById('chip-fps'),
  overlayLoading: document.getElementById('overlay-loading'),
  overlayEmpty: document.getElementById('overlay-empty'),
  overlayError: document.getElementById('overlay-error'),
  errorTitle: document.getElementById('error-title'),
  errorBody: document.getElementById('error-body'),
  btnRetry: document.getElementById('btn-retry'),
  btnCapture: document.getElementById('btn-capture'),
  btnReset: document.getElementById('btn-reset'),
};

const ctx = dom.canvas.getContext('2d', { alpha: false });
const store = createStore();
const source = new SourceManager(dom.video);
const pose = new PoseEngine();
const compositor = createCompositor();
const outfitLib = createOutfitLibrary();

const app = {
  ready: false,
  dirty: true,
  lastResult: null,   // 정지 이미지용 캐시
  lastFrameTime: 0,
  fps: 0,
  detected: false,
  confidence: 0,
  videoTs: -1,
  loadingModel: false,
  lastError: null,
};

/* ------------------------------------------------------------------ */
/* 상태 표시                                                           */
/* ------------------------------------------------------------------ */

function setChip(node, text, tone, dotClass) {
  node.textContent = '';
  if (dotClass) {
    const dot = document.createElement('i');
    dot.className = `dot ${dotClass}`;
    node.append(dot);
  }
  node.append(document.createTextNode(text));
  if (tone) node.dataset.tone = tone;
  else delete node.dataset.tone;
}

function openOverlay(which) {
  for (const key of ['overlayLoading', 'overlayEmpty', 'overlayError']) {
    dom[key].dataset.open = String(key === which);
  }
}

function showError(title, body, retryLabel) {
  dom.errorTitle.textContent = title;
  dom.errorBody.textContent = body;
  dom.btnRetry.textContent = retryLabel || '다시 시도';
  openOverlay('overlayError');
}

function updateNote() {
  const s = store.get();
  dom.note.textContent = '';
  if (s.source !== 'sample') {
    if (s.source === 'webcam') {
      dom.note.textContent = '카메라 영상은 이 브라우저 안에서만 처리되며 어디에도 전송되지 않습니다.';
    }
    return;
  }
  const sample = sampleById(s.sampleId);
  const c = sample.credit;
  if (!c) return;
  dom.note.append(document.createTextNode(`샘플 사진: ${c.author} · ${c.license} · `));
  const a = document.createElement('a');
  a.href = c.url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = '출처';
  dom.note.append(a);
}

/* ------------------------------------------------------------------ */
/* 캔버스 크기                                                          */
/* ------------------------------------------------------------------ */

function resizeCanvas() {
  const w = source.width;
  const h = source.height;
  if (!w || !h) return false;
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const cw = Math.max(2, Math.round(w * scale));
  const chh = Math.max(2, Math.round(h * scale));
  if (dom.canvas.width !== cw || dom.canvas.height !== chh) {
    dom.canvas.width = cw;
    dom.canvas.height = chh;
    app.dirty = true;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* 추론                                                                */
/* ------------------------------------------------------------------ */

function segmentationWanted() {
  const spec = BACKGROUND_BY_ID.get(store.get().background);
  return !!spec?.needsMask;
}

function releaseResult(result) {
  pose.release(result);
}

/** 정지 이미지 1회 추론 후 캐시. */
async function detectStill() {
  if (!app.ready || !source.ready || source.isVideo) return;
  await pose.setMode('IMAGE');
  await pose.setSegmentation(segmentationWanted());
  releaseResult(app.lastResult);
  app.lastResult = null;
  try {
    app.lastResult = pose.detectImage(source.element);
  } catch (err) {
    console.error('detect failed', err);
    showError('포즈 인식에 실패했습니다', String(err?.message || err), '다시 시도');
    return;
  }
  app.dirty = true;
}

/* ------------------------------------------------------------------ */
/* 렌더                                                                */
/* ------------------------------------------------------------------ */

function drawFrame(result) {
  const s = store.get();
  const w = dom.canvas.width;
  const h = dom.canvas.height;
  const landmarks = result?.pose ?? null;
  const mask = result?.mask ?? null;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const flip = s.mirror && source.isVideo;
  if (flip) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }

  compositor.draw(ctx, {
    source: source.element,
    mask,
    mode: s.background,
    color: s.bgColor,
    w,
    h,
  });

  const f = landmarks ? buildFrame(landmarks, w, h, 0.4, result) : null;
  app.detected = !!f;
  app.confidence = landmarks ? frameConfidence(landmarks) : 0;

  let photoDrawn = false;
  if (f) {
    if (s.showGarment) {
      if (s.wardrobe === 'photo') {
        const spec = outfitLib.byId(s.outfitId);
        const img = outfitLib.image(s.outfitId, () => { app.dirty = true; });
        photoDrawn = drawPhotoOutfit(ctx, f, spec, img, { fit: s.fit });
        // 이미지가 아직 안 왔으면 도식 의상으로 자리를 채운다 (깜빡임 방지)
        if (!photoDrawn) drawOutfit(ctx, f, s);
      } else {
        drawOutfit(ctx, f, s);
      }
    }
    if (s.showSkeleton) {
      drawSkeleton(ctx, f);
      drawFine(ctx, f, pose.connections);
    }
    if (s.showAxes) drawAxes(ctx, f);
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // 상태 칩 / HUD
  if (app.detected) {
    const pct = Math.round(app.confidence * 100);
    const pts = landmarkCount(f);
    setChip(dom.chipDetect, `감지 ${pct}% · ${pts}점`, 'ok', 'dot--ok');
    if (dom.overlayEmpty.dataset.open === 'true') openOverlay(null);
  } else if (app.ready) {
    setChip(dom.chipDetect, '사람 미감지', 'bad', 'dot--bad');
    if (dom.overlayError.dataset.open !== 'true') openOverlay('overlayEmpty');
  }

  dom.hud.dataset.open = 'true';
  const legHint = f && needsLegs(s) && !f.hasLegs() ? ' · 하체 미인식' : '';
  const fine = f && (f.face || f.handL || f.handR) ? ' · 얼굴/손' : '';
  let poseHint = '';
  if (f && photoDrawn) {
    const m = poseMismatch(f);
    if (m === 'arms') poseHint = ' · 팔 내리면 더 잘 맞음';
    else if (m === 'legs') poseHint = ' · 다리 모으면 더 잘 맞음';
  }
  dom.hud.textContent = `${w}×${h} · ${source.label}${legHint}${fine}${poseHint}`;
}

function loop(now) {
  requestAnimationFrame(loop);
  if (!app.ready || !source.ready) return;
  if (!resizeCanvas()) return;

  if (source.isVideo) {
    const ts = Math.max(now, app.videoTs + 1);
    app.videoTs = ts;
    let result = null;
    try {
      result = pose.detectVideo(source.element, ts);
    } catch (err) {
      console.error('detectForVideo failed', err);
    }
    drawFrame(result);
    releaseResult(result);

    const dt = now - app.lastFrameTime;
    if (app.lastFrameTime && dt > 0) {
      app.fps = app.fps ? app.fps * 0.85 + (1000 / dt) * 0.15 : 1000 / dt;
      setChip(dom.chipFps, `${app.fps.toFixed(0)} fps`);
    }
    app.lastFrameTime = now;
  } else if (app.dirty) {
    app.dirty = false;
    drawFrame(app.lastResult);
    setChip(dom.chipFps, '정지 이미지');
  }
}

/* ------------------------------------------------------------------ */
/* 소스 전환                                                            */
/* ------------------------------------------------------------------ */

async function applySource(kind, { sampleId, file } = {}) {
  try {
    if (kind === 'webcam') {
      await source.useWebcam();
      await pose.setMode('VIDEO');
      await pose.setSegmentation(segmentationWanted());
      app.videoTs = -1;
      releaseResult(app.lastResult);
      app.lastResult = null;
      openOverlay(null);
    } else if (kind === 'upload') {
      if (!file) return;               // 파일 선택 대화상자는 별도로 열린다
      await source.useFile(file);
      await detectStill();
      openOverlay(null);
    } else {
      await source.useSample(sampleId ?? store.get().sampleId);
      await detectStill();
      openOverlay(null);
    }
    app.dirty = true;
    updateNote();
  } catch (err) {
    console.error(err);
    const code = err?.code;
    if (code === 'denied') {
      showError('카메라 권한이 거부되었습니다',
        '브라우저 주소창의 카메라 아이콘에서 권한을 허용한 뒤 다시 시도하거나, 샘플 사진으로 테스트해 보세요.',
        '카메라 다시 요청');
    } else if (code === 'nocam') {
      showError('연결된 카메라를 찾지 못했습니다',
        '카메라를 연결한 뒤 다시 시도하거나, 샘플 사진 / 내 사진으로 테스트해 보세요.', '다시 시도');
    } else if (code === 'unsupported') {
      showError('이 브라우저는 카메라를 지원하지 않습니다',
        '샘플 사진이나 내 사진을 올려서 사용해 주세요.', '샘플로 보기');
    } else {
      showError('입력을 불러오지 못했습니다', String(err?.message || err), '다시 시도');
    }
  }
}

/* ------------------------------------------------------------------ */
/* 부팅                                                                */
/* ------------------------------------------------------------------ */

async function loadModel(modelId) {
  app.loadingModel = true;
  app.ready = false;
  setChip(dom.chipModel, `모델 로딩중 ${modelSizeLabel(modelId)}`, null, 'dot--wait');
  openOverlay('overlayLoading');
  try {
    await pose.load(modelId, {
      mode: source.isVideo ? 'VIDEO' : 'IMAGE',
      segmentation: segmentationWanted(),
    });
    app.ready = true;
    app.loadingModel = false;
    setChip(dom.chipModel, `${PRECISION_BY_ID.get(modelId)?.label ?? ''} 모델 준비됨`, 'ok', 'dot--ok');
    openOverlay(null);
    if (!source.isVideo) await detectStill();
    app.dirty = true;
  } catch (err) {
    app.loadingModel = false;
    console.error(err);
    setChip(dom.chipModel, '모델 실패', 'bad', 'dot--bad');
    showError('포즈 모델을 불러오지 못했습니다',
      '인터넷 연결을 확인해 주세요. 모델과 wasm 은 jsdelivr / storage.googleapis.com 에서 내려받습니다.',
      '다시 시도');
    app.lastError = 'model';
  }
}

let panel = null;

const panelHandlers = {
  onSource(kind) {
    if (kind === 'upload') {
      // 업로드는 파일 선택 후에야 소스가 정해진다
      dom.file.click();
      return;
    }
    // 실제 로딩은 store 구독에서 한 번만 처리한다
    store.set({ source: kind });
  },
  onSample(id) {
    store.set({ source: 'sample', sampleId: id });
  },
  onUpload() {
    dom.file.click();
  },
  onModel(id) {
    // 실제 모델 재로딩은 store 구독에서 한 번만 처리한다 (중복 로드 방지)
    store.set({ model: id });
  },
};

dom.file.addEventListener('change', async () => {
  const file = dom.file.files?.[0];
  if (!file) return;
  const nameNode = document.getElementById('upload-name');
  if (nameNode) nameNode.textContent = file.name;
  store.set({ source: 'upload' });
  await applySource('upload', { file });
  dom.file.value = '';
});

store.subscribe((s, changed) => {
  // 정밀도(모델)가 바뀌면 다시 로드한다. 여기가 유일한 재로딩 경로다.
  if (changed.model && pose.precisionId !== s.model && !app.loadingModel) {
    loadModel(s.model);
    return;
  }
  // 입력 소스나 샘플이 바뀌면 다시 불러온다. 여기가 유일한 로딩 경로다.
  if ((changed.source || changed.sampleId) && s.source !== 'upload') {
    applySource(s.source, { sampleId: s.sampleId });
  }
  // 배경 모드가 마스크를 요구하는지 바뀌면 모델 옵션을 다시 맞춘다.
  if (changed.background || changed.all) {
    const want = segmentationWanted();
    if (pose.segmentation !== want) {
      pose.setSegmentation(want)
        .then(() => (source.isVideo ? null : detectStill()))
        .catch((err) => console.error(err));
    }
  }
  if (changed.all) {
    panel?.syncControls();
  }
  app.dirty = true;
  updateNote();
});

dom.btnRetry.addEventListener('click', async () => {
  openOverlay(null);
  if (app.lastError === 'model') {
    app.lastError = null;
    await loadModel(store.get().model);
    return;
  }
  const s = store.get();
  if (s.source === 'webcam') await applySource('webcam');
  else {
    store.set({ source: 'sample' });
    await applySource('sample', { sampleId: s.sampleId });
  }
});

dom.btnCapture.addEventListener('click', () => {
  dom.canvas.toBlob((blob) => {
    if (!blob) return;
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `posefit-${stamp}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
});

dom.btnReset.addEventListener('click', () => {
  store.reset();
  // 이전 패널의 store 구독을 반드시 끊는다 (누적되면 같은 이벤트가 중복 처리된다)
  panel?.unsubscribe();
  panel = buildPanel(dom.panel, store, panelHandlers, outfitLib);
});

window.addEventListener('beforeunload', () => {
  source.dispose();
  pose.close();
});

// 테스트/디버그용 훅
window.__posefit = { app, store, source, pose, dom, outfitLib, get panel() { return panel; } };

(async function boot() {
  updateNote();
  setChip(dom.chipDetect, '대기');
  setChip(dom.chipFps, '--');
  await outfitLib.load();
  panel = buildPanel(dom.panel, store, panelHandlers, outfitLib);
  const s = store.get();
  try {
    await applySource(s.source === 'webcam' ? 'webcam' : 'sample', { sampleId: s.sampleId });
  } catch (err) {
    console.error(err);
  }
  requestAnimationFrame(loop);
  await loadModel(s.model);
}());
