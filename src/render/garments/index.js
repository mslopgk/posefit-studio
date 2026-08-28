/** 옷장 색인 + 한 벌 전체를 순서대로 입히는 함수. */
import { TOPS, TOP_BY_ID } from './tops.js';
import { BOTTOMS, BOTTOM_BY_ID } from './bottoms.js';
import { ONEPIECES, ONEPIECE_BY_ID } from './onepiece.js';
import { ACCESSORIES, ACCESSORY_BY_ID } from './accessories.js';

export { TOPS, BOTTOMS, ONEPIECES, ACCESSORIES };

export const WARDROBE = {
  top: { items: TOPS, byId: TOP_BY_ID, label: '상의' },
  bottom: { items: BOTTOMS, byId: BOTTOM_BY_ID, label: '하의' },
  onepiece: { items: ONEPIECES, byId: ONEPIECE_BY_ID, label: '원피스' },
  accessory: { items: ACCESSORIES, byId: ACCESSORY_BY_ID, label: '액세서리' },
};

export function garment(slot, id) {
  return WARDROBE[slot]?.byId.get(id) ?? null;
}

/**
 * 한 벌 입히기. 원피스가 선택되면 상·하의를 대신한다.
 * 그리는 순서 = 뒤에서 앞으로: 하의 → 상의 → 액세서리.
 */
export function drawOutfit(ctx, f, s) {
  const fit = s.fit ?? 1;
  const one = garment('onepiece', s.onepiece);

  if (one && s.onepiece !== 'none') {
    if (!one.needsLegs || f.hasLegs()) {
      one.draw(ctx, f, {
        color: s.colors.onepiece,
        accent: s.colors.bottom,
        pattern: s.pattern,
        fit,
      });
    }
  } else {
    const bottom = garment('bottom', s.bottom);
    if (bottom && s.bottom !== 'none' && (!bottom.needsLegs || f.hasLegs())) {
      bottom.draw(ctx, f, { color: s.colors.bottom, pattern: s.pattern, fit });
    }
    const top = garment('top', s.top);
    if (top && s.top !== 'none') {
      top.draw(ctx, f, { color: s.colors.top, pattern: s.pattern, fit });
    }
  }

  const acc = garment('accessory', s.accessory);
  if (acc && s.accessory !== 'none') {
    acc.draw(ctx, f, { color: s.colors.accessory, pattern: 'plain', fit });
  }
}

/** 지금 선택으로 다리 랜드마크가 필요한지 (안내 문구용). */
export function needsLegs(s) {
  const one = garment('onepiece', s.onepiece);
  if (one && s.onepiece !== 'none') return !!one.needsLegs;
  const bottom = garment('bottom', s.bottom);
  return !!(bottom && bottom.needsLegs);
}
