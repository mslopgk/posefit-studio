/**
 * 옵션 패널을 스키마에서 생성한다.
 * 옷 버튼의 아이콘은 그림이 아니라 "실제 렌더러로 마네킹에 입혀 본 미리보기"다.
 * 미리보기와 결과가 같은 코드를 타므로 어긋날 수 없다.
 */
import { WARDROBE } from '../render/garments/index.js';
import { buildFrame } from '../render/frame.js';
import { mannequinLandmarks } from '../render/mannequin.js';
import { PATTERNS } from '../render/patterns.js';
import { BACKGROUNDS } from '../render/background.js';
import { SAMPLES, sampleSrc } from '../sources.js';
import { PRECISIONS, modelSizeLabel } from '../pose.js';
import { PALETTE } from '../state.js';

const PREVIEW_W = 46;
const PREVIEW_H = 60;

/** 미리보기용 마네킹 실루엣. */
function drawMannequin(ctx, f) {
  ctx.save();
  ctx.strokeStyle = '#39424f';
  ctx.lineCap = 'round';
  ctx.lineWidth = f.unit * 0.19;

  const limb = (chain) => {
    ctx.beginPath();
    ctx.moveTo(chain[0].x, chain[0].y);
    for (let i = 1; i < chain.length; i++) ctx.lineTo(chain[i].x, chain[i].y);
    ctx.stroke();
  };
  limb(f.armChain('L'));
  limb(f.armChain('R'));
  ctx.lineWidth = f.unit * 0.23;
  limb(f.legChain('L'));
  limb(f.legChain('R'));

  ctx.fillStyle = '#39424f';
  ctx.beginPath();
  ctx.moveTo(f.shoulderL.x, f.shoulderL.y);
  ctx.lineTo(f.shoulderR.x, f.shoulderR.y);
  ctx.lineTo(f.hipR.x, f.hipR.y);
  ctx.lineTo(f.hipL.x, f.hipL.y);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(f.headC.x, f.headC.y, f.headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function previewFrame(w, h) {
  return buildFrame(mannequinLandmarks(), w, h, 0.3);
}

/** 하나의 옷 버튼 미리보기를 다시 그린다. */
function renderPreview(canvas, slot, item, color, pattern, accent) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = PREVIEW_W;
  const h = PREVIEW_H;
  if (canvas.width !== w * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const f = previewFrame(w, h);
  if (!f) return;
  drawMannequin(ctx, f);
  if (item.id !== 'none') {
    try {
      item.draw(ctx, f, { color, pattern, fit: 1, accent });
    } catch (err) {
      // 미리보기가 깨져도 패널 전체가 멈추지는 않게 한다.
      console.warn('preview failed', slot, item.id, err);
    }
  }
}

/* ---------- 작은 DOM 헬퍼 ---------- */

const el = (tag, cls, attrs = {}) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null) continue;
    if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v);
  }
  return n;
};

function group(title, hint) {
  const g = el('section', 'group');
  const head = el('div', 'group__head');
  head.append(el('h2', 'group__title', { text: title }));
  if (hint) head.append(el('span', 'group__hint', { text: hint }));
  g.append(head);
  return g;
}

function field(label) {
  const f = el('div', 'field');
  if (label) f.append(el('span', 'field__label', { text: label }));
  return f;
}

function segmented(name, options, value, onPick) {
  const wrap = el('div', 'seg', { role: 'radiogroup' });
  for (const o of options) {
    const lab = el('label');
    const input = el('input', null, { type: 'radio', name });
    input.checked = o.id === value;
    input.addEventListener('change', () => onPick(o.id));
    lab.append(input, document.createTextNode(o.label));
    wrap.append(lab);
  }
  return wrap;
}

function swatchRow(name, value, onPick) {
  const wrap = el('div', 'swatches');
  for (const hex of PALETTE) {
    const lab = el('label', 'swatch', { title: hex, style: `background:${hex}` });
    const input = el('input', null, { type: 'radio', name });
    input.checked = hex.toLowerCase() === String(value).toLowerCase();
    input.addEventListener('change', () => onPick(hex));
    lab.append(input);
    wrap.append(lab);
  }
  const custom = el('label', 'swatch--custom', { title: '직접 고르기' });
  const picker = el('input', null, { type: 'color', value });
  picker.addEventListener('input', () => onPick(picker.value));
  custom.append(picker, el('span', null, { text: '+' }));
  wrap.append(custom);
  return wrap;
}

function toggle(label, checked, onChange) {
  const lab = el('label', 'toggle');
  const input = el('input', null, { type: 'checkbox' });
  input.checked = !!checked;
  input.addEventListener('change', () => onChange(input.checked));
  lab.append(input, el('span', 'toggle__track'), el('span', 'toggle__text', { text: label }));
  return lab;
}

function slider({ label, min, max, step, value, format, onInput }) {
  const wrap = el('div', 'slider');
  const top = el('div', 'slider__top');
  const val = el('span', 'slider__val', { text: format(value) });
  top.append(el('span', 'field__label', { text: label }), val);
  const input = el('input', null, { type: 'range', min, max, step, value });
  input.addEventListener('input', () => {
    const n = Number(input.value);
    val.textContent = format(n);
    onInput(n);
  });
  wrap.append(top, input);
  return wrap;
}

/* ---------- 패널 조립 ---------- */

/**
 * @param {HTMLElement} root
 * @param {object} store createStore() 결과
 * @param {object} handlers { onSource, onSample, onUpload, onModel }
 */
export function buildPanel(root, store, handlers, library) {
  root.textContent = '';
  const s = store.get();
  /** 색이 바뀌면 다시 그려야 할 미리보기 목록 */
  const previews = { top: [], bottom: [], onepiece: [], accessory: [] };

  /* --- 1. 입력 --- */
  {
    const g = group('입력', '카메라 또는 사진');
    const f1 = field();
    f1.append(segmented('src', [
      { id: 'sample', label: '샘플 사진' },
      { id: 'webcam', label: '웹캠' },
      { id: 'upload', label: '내 사진' },
    ], s.source, (id) => handlers.onSource(id)));
    g.append(f1);

    const f2 = field('샘플 고르기');
    const grid = el('div', 'samples');
    for (const sample of SAMPLES) {
      const lab = el('label', 'sample', { title: sample.label });
      const input = el('input', null, { type: 'radio', name: 'sample' });
      input.checked = sample.id === s.sampleId;
      input.addEventListener('change', () => handlers.onSample(sample.id));
      const img = el('img', null, { src: sampleSrc(sample.id), alt: sample.label, loading: 'lazy' });
      lab.append(input, img);
      grid.append(lab);
    }
    f2.append(grid);
    g.append(f2);

    const f3 = field('내 사진 올리기');
    const row = el('div', 'uploadrow');
    const pick = el('button', 'btn', { type: 'button', text: '파일 선택' });
    pick.addEventListener('click', () => handlers.onUpload());
    const name = el('span', 'filename', { id: 'upload-name', text: '선택된 파일 없음' });
    row.append(pick, name);
    f3.append(row);
    g.append(f3);

    root.append(g);
  }

  /* --- 2. 옷장 모드 + 실사 의상 세트 --- */
  let outfitGroup = null;
  {
    const g = group('의상', '실사 세트 또는 도식 의상');
    const f1 = field();
    f1.append(segmented('wardrobe', [
      { id: 'photo', label: '실사 세트' },
      { id: 'draw', label: '도식 의상' },
    ], s.wardrobe, (id) => store.set({ wardrobe: id })));
    g.append(f1);

    const f2 = field('세트 고르기');
    const grid = el('div', 'outfits');
    const list = library?.outfits() ?? [];
    if (list.length === 0) {
      f2.append(el('p', 'field__empty', {
        text: '의상 세트가 없습니다. tools/prep-outfits.py 를 실행해 주세요.',
      }));
    } else {
      for (const o of list) {
        const lab = el('label', 'outfit', { title: o.label });
        const input = el('input', null, { type: 'radio', name: 'outfitId' });
        input.checked = o.id === s.outfitId;
        input.addEventListener('change', () => store.set({ outfitId: o.id, wardrobe: 'photo' }));
        const img = el('img', null, { src: library.thumbUrl(o.id), alt: o.label, loading: 'lazy' });
        lab.append(input, img, el('span', 'outfit__label', { text: o.label }));
        grid.append(lab);
      }
      f2.append(grid);
    }
    g.append(f2);
    outfitGroup = g;
    root.append(g);
  }

  /* --- 2~5. 옷장 슬롯 --- */
  const slotGroups = {};
  const SLOT_UI = [
    { slot: 'top', title: '상의', cols: 3 },
    { slot: 'bottom', title: '하의', cols: 3 },
    { slot: 'onepiece', title: '원피스', cols: 2, hint: '선택하면 상·하의를 대신합니다' },
    { slot: 'accessory', title: '액세서리', cols: 3 },
  ];

  for (const cfg of SLOT_UI) {
    const wardrobe = WARDROBE[cfg.slot];
    const g = group(cfg.title, cfg.hint);
    slotGroups[cfg.slot] = g;

    const f1 = field();
    const grid = el('div', `choices${cfg.cols === 2 ? ' choices--2' : ''}`);
    for (const item of wardrobe.items) {
      const lab = el('label', 'choice', { title: item.label });
      const input = el('input', null, { type: 'radio', name: cfg.slot });
      input.checked = item.id === s[cfg.slot];
      input.addEventListener('change', () => store.set({ [cfg.slot]: item.id }));

      const canvas = el('canvas', 'choice__preview');
      previews[cfg.slot].push({ canvas, item });

      lab.append(input, canvas, el('span', 'choice__label', { text: item.label }));
      grid.append(lab);
    }
    f1.append(grid);
    g.append(f1);

    const f2 = field('색');
    f2.append(swatchRow(`${cfg.slot}-color`, s.colors[cfg.slot], (hex) => store.setColor(cfg.slot, hex)));
    g.append(f2);

    root.append(g);
  }

  /* --- 6. 원단 · 핏 --- */
  {
    const g = group('원단과 핏');
    const f1 = field('무늬');
    const grid = el('div', 'choices');
    for (const p of PATTERNS) {
      const lab = el('label', 'choice', { title: p.label });
      const input = el('input', null, { type: 'radio', name: 'pattern' });
      input.checked = p.id === s.pattern;
      input.addEventListener('change', () => store.set({ pattern: p.id }));
      const sw = el('span', 'choice__patch');
      sw.dataset.pattern = p.id;
      lab.append(input, sw, el('span', 'choice__label', { text: p.label }));
      grid.append(lab);
    }
    f1.append(grid);
    g.append(f1);

    const f2 = field();
    f2.append(slider({
      label: '옷 여유 (핏)',
      min: 0.8, max: 1.35, step: 0.01, value: s.fit,
      format: (n) => `${Math.round(n * 100)}%`,
      onInput: (n) => store.set({ fit: n }),
    }));
    g.append(f2);

    root.append(g);
  }

  /* --- 7. 배경 --- */
  {
    const g = group('배경');
    const f1 = field();
    const grid = el('div', 'choices');
    for (const b of BACKGROUNDS) {
      const lab = el('label', 'choice', { title: b.label });
      const input = el('input', null, { type: 'radio', name: 'background' });
      input.checked = b.id === s.background;
      input.addEventListener('change', () => store.set({ background: b.id }));
      const sw = el('span', 'choice__patch');
      sw.dataset.bg = b.id;
      lab.append(input, sw, el('span', 'choice__label', { text: b.label }));
      grid.append(lab);
    }
    f1.append(grid);
    g.append(f1);

    const f2 = field('배경 색 (그라디언트·단색)');
    f2.append(swatchRow('bg-color', s.bgColor, (hex) => store.set({ bgColor: hex })));
    g.append(f2);

    root.append(g);
  }

  /* --- 8. 표시 · 인식 --- */
  {
    const g = group('표시와 인식');
    const f1 = field();
    const toggles = el('div', 'toggles');
    toggles.append(
      toggle('옷 입히기', s.showGarment, (v) => store.set({ showGarment: v })),
      toggle('관절·뼈대 보기', s.showSkeleton, (v) => store.set({ showSkeleton: v })),
      toggle('몸통 기준선 보기', s.showAxes, (v) => store.set({ showAxes: v })),
      toggle('웹캠 좌우 반전 (거울 모드)', s.mirror, (v) => store.set({ mirror: v })),
    );
    f1.append(toggles);
    g.append(f1);

    const f2 = field('인식 정밀도');
    const grid = el('div', 'choices choices--2');
    for (const m of PRECISIONS) {
      const lab = el('label', 'choice choice--text', { title: `${m.points}점 · ${modelSizeLabel(m.id)}` });
      const input = el('input', null, { type: 'radio', name: 'model' });
      input.checked = m.id === s.model;
      input.addEventListener('change', () => handlers.onModel(m.id));
      lab.append(
        input,
        el('span', 'choice__label choice__label--lead', { text: m.label }),
        el('span', 'choice__meta', { text: `${m.points}점 · ${modelSizeLabel(m.id)}` }),
      );
      grid.append(lab);
    }
    f2.append(grid);
    g.append(f2);

    root.append(g);
  }

  /* --- 상태 반영 --- */
  function refreshPreviews(changed) {
    const st = store.get();
    for (const [slot, list] of Object.entries(previews)) {
      const touched = !changed || changed.all || changed.colors || changed.pattern;
      if (!touched) continue;
      for (const { canvas, item } of list) {
        renderPreview(canvas, slot, item, st.colors[slot], st.pattern, st.colors.bottom);
      }
    }
  }

  function syncControls() {
    const st = store.get();
    const photo = st.wardrobe === 'photo';
    const oneActive = st.onepiece !== 'none';

    // 실사 모드에서는 절차적 슬롯 전체를, 도식 모드에서는 세트 목록을 흐리게 한다.
    for (const [slot, node] of Object.entries(slotGroups)) {
      const muted = photo || (slot !== 'accessory' && oneActive && slot !== 'onepiece');
      node.dataset.muted = String(muted);
    }
    if (outfitGroup) {
      outfitGroup.querySelector('.outfits')?.setAttribute('data-muted', String(!photo));
    }

    for (const [name, value] of Object.entries({
      src: st.source, sample: st.sampleId, wardrobe: st.wardrobe, outfitId: st.outfitId,
      top: st.top, bottom: st.bottom,
      onepiece: st.onepiece, accessory: st.accessory, pattern: st.pattern,
      background: st.background, model: st.model,
    })) {
      const inputs = root.querySelectorAll(`input[name="${name}"]`);
      let i = 0;
      const ids = name === 'src'
        ? ['sample', 'webcam', 'upload']
        : name === 'wardrobe' ? ['photo', 'draw']
        : name === 'outfitId' ? (library?.outfits() ?? []).map((x) => x.id)
        : name === 'sample' ? SAMPLES.map((x) => x.id)
          : name === 'pattern' ? PATTERNS.map((x) => x.id)
            : name === 'background' ? BACKGROUNDS.map((x) => x.id)
              : name === 'model' ? PRECISIONS.map((x) => x.id)
                : WARDROBE[name].items.map((x) => x.id);
      for (const input of inputs) {
        input.checked = ids[i] === value;
        i++;
      }
    }

    // 색 스와치도 되돌린다 (설정 초기화 대응)
    for (const [name, value] of Object.entries({
      'top-color': st.colors.top,
      'bottom-color': st.colors.bottom,
      'onepiece-color': st.colors.onepiece,
      'accessory-color': st.colors.accessory,
      'bg-color': st.bgColor,
    })) {
      const inputs = root.querySelectorAll(`input[name="${name}"][type="radio"]`);
      let i = 0;
      for (const input of inputs) {
        input.checked = PALETTE[i].toLowerCase() === String(value).toLowerCase();
        i++;
      }
    }
  }

  refreshPreviews({ all: true });
  syncControls();

  const unsubscribe = store.subscribe((_, changed) => {
    refreshPreviews(changed);
    syncControls();
  });

  return { refreshPreviews, syncControls, unsubscribe };
}
