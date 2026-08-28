/**
 * 배경 교체. Pose Landmarker 의 사람 세그멘테이션 마스크로 인물만 오려내고
 * 그 뒤에 새 배경을 깐다. 마스크가 없으면 원본을 그대로 쓴다.
 */

export const BACKGROUNDS = [
  { id: 'none', label: '원본', needsMask: false },
  { id: 'studio', label: '스튜디오', needsMask: true },
  { id: 'gradient', label: '그라디언트', needsMask: true, usesColor: true },
  { id: 'solid', label: '단색', needsMask: true, usesColor: true },
  { id: 'blur', label: '블러', needsMask: true },
  { id: 'grid', label: '격자', needsMask: true },
];

export const BACKGROUND_BY_ID = new Map(BACKGROUNDS.map((b) => [b.id, b]));

function scratch() {
  const c = document.createElement('canvas');
  return { canvas: c, ctx: c.getContext('2d', { willReadFrequently: false }) };
}

function fit(target, w, h) {
  if (target.canvas.width !== w || target.canvas.height !== h) {
    target.canvas.width = w;
    target.canvas.height = h;
  }
  return target;
}

/** 배경 자체를 그린다 (인물 없이). */
function drawBackdrop(ctx, mode, w, h, color, source) {
  switch (mode) {
    case 'studio': {
      const g = ctx.createRadialGradient(w * 0.5, h * 0.32, w * 0.05, w * 0.5, h * 0.42, w * 0.85);
      g.addColorStop(0, '#3a4250');
      g.addColorStop(0.55, '#242a34');
      g.addColorStop(1, '#12151b');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // 바닥 반사
      const floor = ctx.createLinearGradient(0, h * 0.7, 0, h);
      floor.addColorStop(0, 'rgba(255,255,255,0)');
      floor.addColorStop(1, 'rgba(255,255,255,0.07)');
      ctx.fillStyle = floor;
      ctx.fillRect(0, h * 0.7, w, h * 0.3);
      break;
    }
    case 'gradient': {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, color);
      g.addColorStop(1, '#0d1016');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'solid': {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'blur': {
      ctx.save();
      ctx.filter = `blur(${Math.max(6, Math.round(w * 0.022))}px)`;
      // 블러 테두리가 비지 않도록 살짝 확대해서 깐다
      const pad = w * 0.06;
      ctx.drawImage(source, -pad, -pad, w + pad * 2, h + pad * 2);
      ctx.restore();
      ctx.fillStyle = 'rgba(10,12,16,0.28)';
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'grid': {
      ctx.fillStyle = '#0f131a';
      ctx.fillRect(0, 0, w, h);
      const step = Math.max(24, Math.round(w / 16));
      ctx.strokeStyle = 'rgba(255,179,64,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = step; x < w; x += step) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
      }
      for (let y = step; y < h; y += step) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
      }
      ctx.stroke();
      const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.8);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    default:
      break;
  }
}

export function createCompositor() {
  const maskLayer = scratch();
  const personLayer = scratch();
  let maskData = null;

  /** MPMask(Float32) → 알파 채널 캔버스 */
  function paintMask(mask) {
    const mw = mask.width;
    const mh = mask.height;
    fit(maskLayer, mw, mh);
    if (!maskData || maskData.width !== mw || maskData.height !== mh) {
      maskData = maskLayer.ctx.createImageData(mw, mh);
      const px = maskData.data;
      for (let i = 0; i < px.length; i += 4) {
        px[i] = 255;
        px[i + 1] = 255;
        px[i + 2] = 255;
      }
    }
    const values = mask.getAsFloat32Array();
    const px = maskData.data;
    for (let i = 0, j = 3; i < values.length; i++, j += 4) {
      const v = values[i];
      px[j] = v > 0.94 ? 255 : v < 0.06 ? 0 : v * 255;
    }
    maskLayer.ctx.putImageData(maskData, 0, 0);
    return maskLayer.canvas;
  }

  return {
    /**
     * @param {CanvasRenderingContext2D} ctx 대상
     * @param {object} o
     * @param {CanvasImageSource} o.source 비디오/이미지
     * @param {object|null} o.mask MPMask 또는 null
     * @param {string} o.mode BACKGROUNDS 의 id
     * @param {string} o.color 사용자 지정 색
     * @param {number} o.w
     * @param {number} o.h
     * @returns {boolean} 배경 교체가 실제로 적용됐는지
     */
    draw(ctx, { source, mask, mode, color, w, h }) {
      const spec = BACKGROUND_BY_ID.get(mode) ?? BACKGROUNDS[0];

      if (!spec.needsMask || !mask) {
        ctx.drawImage(source, 0, 0, w, h);
        return !spec.needsMask;
      }

      drawBackdrop(ctx, spec.id, w, h, color, source);

      const maskCanvas = paintMask(mask);
      const p = fit(personLayer, w, h);
      p.ctx.setTransform(1, 0, 0, 1, 0, 0);
      p.ctx.clearRect(0, 0, w, h);
      p.ctx.globalCompositeOperation = 'source-over';
      p.ctx.filter = 'none';
      p.ctx.drawImage(source, 0, 0, w, h);
      p.ctx.globalCompositeOperation = 'destination-in';
      // 마스크를 살짝 흐리게 넣어 오려낸 경계가 톱니처럼 보이지 않게 한다.
      p.ctx.filter = `blur(${Math.max(1, w * 0.0035)}px)`;
      p.ctx.drawImage(maskCanvas, 0, 0, w, h);
      p.ctx.filter = 'none';
      p.ctx.globalCompositeOperation = 'source-over';

      // 인물 바깥쪽에 아주 얇은 어두운 테두리를 깔아 합성 티를 줄인다.
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = Math.max(4, w * 0.012);
      ctx.drawImage(p.canvas, 0, 0);
      ctx.restore();

      return true;
    },

    dispose() {
      maskData = null;
    },
  };
}
