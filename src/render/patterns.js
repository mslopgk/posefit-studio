/**
 * 원단 패턴. 작은 오프스크린 타일을 만들어 CanvasPattern 으로 재사용한다.
 * 타일은 몸통 기울기에 맞춰 회전시키므로 옷이 기울면 무늬도 같이 기운다.
 */
import { shade, rgba, luminance } from './geom.js';

export const PATTERNS = [
  { id: 'plain', label: '무지' },
  { id: 'denim', label: '데님' },
  { id: 'stripe', label: '스트라이프' },
  { id: 'check', label: '체크' },
  { id: 'knit', label: '니트' },
  { id: 'dot', label: '도트' },
];

const cache = new Map();

function tile(kind, color, size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const x = c.getContext('2d');
  const dark = luminance(color) > 0.35;
  const ink = dark ? shade(color, -0.4) : shade(color, 0.42);

  x.fillStyle = color;
  x.fillRect(0, 0, size, size);

  switch (kind) {
    case 'denim': {
      x.strokeStyle = rgba(ink, 0.24);
      x.lineWidth = Math.max(1, size * 0.05);
      for (let i = -size; i < size * 2; i += size * 0.26) {
        x.beginPath();
        x.moveTo(i, 0);
        x.lineTo(i + size, size);
        x.stroke();
      }
      x.strokeStyle = rgba(shade(color, dark ? 0.3 : -0.3), 0.12);
      for (let i = -size; i < size * 2; i += size * 0.34) {
        x.beginPath();
        x.moveTo(i + size, 0);
        x.lineTo(i, size);
        x.stroke();
      }
      break;
    }
    case 'stripe': {
      x.fillStyle = rgba(ink, 0.55);
      x.fillRect(0, 0, size, size * 0.42);
      break;
    }
    case 'check': {
      x.fillStyle = rgba(ink, 0.34);
      x.fillRect(0, 0, size * 0.5, size);
      x.fillRect(0, 0, size, size * 0.5);
      x.fillStyle = rgba(ink, 0.2);
      x.fillRect(0, 0, size * 0.5, size * 0.5);
      break;
    }
    case 'knit': {
      x.strokeStyle = rgba(ink, 0.3);
      x.lineWidth = Math.max(1, size * 0.08);
      x.lineCap = 'round';
      for (let row = 0; row < 2; row++) {
        const oy = row * size * 0.5;
        for (let col = 0; col < 2; col++) {
          const ox = col * size * 0.5 + (row % 2 ? size * 0.25 : 0);
          x.beginPath();
          x.moveTo(ox + size * 0.06, oy + size * 0.4);
          x.lineTo(ox + size * 0.25, oy + size * 0.1);
          x.lineTo(ox + size * 0.44, oy + size * 0.4);
          x.stroke();
        }
      }
      break;
    }
    case 'dot': {
      x.fillStyle = rgba(ink, 0.42);
      const r = size * 0.11;
      for (const [cx, cy] of [[0.25, 0.25], [0.75, 0.75]]) {
        x.beginPath();
        x.arc(size * cx, size * cy, r, 0, Math.PI * 2);
        x.fill();
      }
      break;
    }
    default:
      break;
  }
  return c;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} kind PATTERNS 의 id
 * @param {string} color 기본 색 (#rrggbb)
 * @param {number} unit 몸 크기 단위 — 타일 크기를 몸에 비례시킨다
 * @param {number} angle 몸통 기울기(라디안)
 * @returns {CanvasPattern|string} 패턴 또는 단색
 */
export function fabric(ctx, kind, color, unit, angle = 0) {
  if (!kind || kind === 'plain') return color;
  const size = Math.max(8, Math.round(unit * 0.22));
  const key = `${kind}|${color}|${size}`;
  let canvas = cache.get(key);
  if (!canvas) {
    canvas = tile(kind, color, size);
    cache.set(key, canvas);
    if (cache.size > 48) cache.delete(cache.keys().next().value);
  }
  const pattern = ctx.createPattern(canvas, 'repeat');
  if (pattern && typeof DOMMatrix === 'function' && pattern.setTransform) {
    pattern.setTransform(new DOMMatrix().rotate((angle * 180) / Math.PI));
  }
  return pattern || color;
}
