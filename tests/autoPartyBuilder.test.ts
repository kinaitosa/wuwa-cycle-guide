import { describe, expect, it } from 'vitest';
import { PARTIES, RESONATORS } from '../src/data';
import { pickAutoOwnedParty } from '../src/engine/autoPartyBuilder';
import { createDefaultSpec } from '../src/engine/cycleEngine';
import type { UserResonatorSpec } from '../src/types/domain';

describe('보유 공명자 기반 자동 조합 생성 엔진 검증', () => {
  function makeEmptySpecs(): Record<string, UserResonatorSpec> {
    const specs: Record<string, UserResonatorSpec> = {};
    for (const r of RESONATORS) {
      specs[r.name] = { ...createDefaultSpec(r), owned: false };
    }
    return specs;
  }

  it('보유한 공명자 중에서만 최적 시너지 조합을 선정한다 (미보유 캐릭터 절대 미포함)', () => {
    const specs = makeEmptySpecs();
    specs['시그리카'].owned = true;
    specs['구원'].owned = true;
    specs['릴리'].owned = true;

    const picked = pickAutoOwnedParty(specs, PARTIES);
    expect(picked).not.toBeNull();
    expect(picked?.members).toEqual(['시그리카', '구원', '릴리']);
    expect(picked?.reason).toContain('시그리카 에코 파티');
  });

  it('보유 조합이 여러 개일 때 이전 조합을 제외하면 다음 보유 조합으로 순환 추천한다', () => {
    const specs = makeEmptySpecs();
    specs['시그리카'].owned = true;
    specs['구원'].owned = true;
    specs['루실라'].owned = true;
    specs['릴리'].owned = true;

    const first = pickAutoOwnedParty(specs, PARTIES, []);
    expect(first).not.toBeNull();
    const second = pickAutoOwnedParty(specs, PARTIES, first ? [first.signature] : []);
    expect(second).not.toBeNull();
    expect(second?.signature).not.toBe(first?.signature);
    for (const m of second!.members) {
      expect(specs[m].owned).toBe(true);
    }
  });
});
