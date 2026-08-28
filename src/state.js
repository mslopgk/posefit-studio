/** 앱 설정 상태. 아주 작은 구독형 스토어 + localStorage 저장. */

const KEY = 'posefit.state.v1';

export const DEFAULTS = {
  source: 'sample',          // 'sample' | 'webcam' | 'upload'
  sampleId: 'studio-standing',
  model: 'full',             // pose 모델 크기

  wardrobe: 'photo',         // 'photo' = 실사 의상 세트, 'draw' = 절차적 도식 의상
  outfitId: 'white-tee-jeans',

  top: 'tshirt',
  bottom: 'jeans',
  onepiece: 'none',
  accessory: 'none',
  pattern: 'plain',
  fit: 1,

  colors: {
    top: '#e8e9ec',
    bottom: '#3c5a80',
    onepiece: '#b8446a',
    accessory: '#1f2a44',
  },

  background: 'none',
  bgColor: '#1c2740',

  showGarment: true,
  showSkeleton: true,
  showAxes: false,
  mirror: true,
};

export const PALETTE = [
  '#e8e9ec', '#b9bec7', '#6c7480', '#2b2f38', '#12141a',
  '#ffb340', '#f2704b', '#c9354a', '#b8446a', '#7a3f8f',
  '#3f5aa6', '#3c5a80', '#2f8f8a', '#4f9c4b', '#8a6a44',
];

function reviveColors(raw) {
  return { ...DEFAULTS.colors, ...(raw && typeof raw === 'object' ? raw : {}) };
}

export function createStore() {
  let state = { ...DEFAULTS, colors: { ...DEFAULTS.colors } };

  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && typeof saved === 'object') {
      state = { ...state, ...saved, colors: reviveColors(saved.colors) };
    }
  } catch {
    // 저장된 설정이 깨졌으면 그냥 기본값으로 시작한다.
  }

  const listeners = new Set();
  let flushing = false;

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // 시크릿 모드 등 저장 불가 — 동작에는 영향 없음
    }
  }

  function emit(changed) {
    if (flushing) return;
    flushing = true;
    try {
      // 리스너 하나가 던져도 나머지는 돌아야 하고, flushing 은 반드시 풀려야 한다.
      // (예전에는 예외 한 번으로 스토어가 영구히 조용해졌다)
      for (const fn of listeners) {
        try {
          fn(state, changed);
        } catch (err) {
          console.error('store listener failed', err);
        }
      }
    } finally {
      flushing = false;
    }
  }

  return {
    get() {
      return state;
    },
    set(patch) {
      const changed = {};
      for (const [k, v] of Object.entries(patch)) {
        if (k === 'colors') {
          state.colors = { ...state.colors, ...v };
          changed.colors = true;
        } else if (state[k] !== v) {
          state[k] = v;
          changed[k] = true;
        }
      }
      if (Object.keys(changed).length === 0) return;
      persist();
      emit(changed);
    },
    setColor(slot, value) {
      this.set({ colors: { [slot]: value } });
    },
    reset() {
      state = { ...DEFAULTS, colors: { ...DEFAULTS.colors } };
      persist();
      emit({ all: true });
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
