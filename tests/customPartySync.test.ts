import { describe, expect, it } from 'vitest';
import { RESONATORS } from '../src/data';
import { createDefaultSpec } from '../src/engine/cycleEngine';
import { syncCustomMembersWithOwned } from '../src/store/useAppStore';
import type { UserResonatorSpec } from '../src/types/domain';

describe('자유 3인 편성 보유 공명자 자동 동기화 검증', () => {
  it('기본 선택(에이메스/안나/모니에)이 모두 미보유면 현재 보유 중인 공명자로 자동 치환된다', () => {
    const specs: Record<string, UserResonatorSpec> = {};
    for (const r of RESONATORS) {
      specs[r.name] = { ...createDefaultSpec(r), owned: false };
    }
    specs['시그리카'].owned = true;
    specs['구원'].owned = true;
    specs['릴리'].owned = true;

    const synced = syncCustomMembersWithOwned(['에이메스', '안나', '모니에'], specs);
    expect(synced).toHaveLength(3);
    expect(new Set(synced).size).toBe(3);
    for (const name of synced) {
      expect(specs[name].owned).toBe(true);
    }
    // 서포터/힐러(릴리)는 슬롯 3(인덱스 2)에 우선 배치된다
    expect(synced[2]).toBe('릴리');
  });

  it('이미 보유 중인 슬롯은 유지하고 미보유 슬롯만 중복 없이 보유 공명자로 교체한다', () => {
    const specs: Record<string, UserResonatorSpec> = {};
    for (const r of RESONATORS) {
      specs[r.name] = { ...createDefaultSpec(r), owned: false };
    }
    specs['카를로타'].owned = true;
    specs['절지'].owned = true;
    specs['파수인'].owned = true;

    const synced = syncCustomMembersWithOwned(['카를로타', '안나', '파수인'], specs);
    expect(synced[0]).toBe('카를로타');
    expect(synced[1]).toBe('절지');
    expect(synced[2]).toBe('파수인');
  });
});
