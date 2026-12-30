import { getPartyReleaseScore, RESONATORS } from '../data';
import { buildPartyGroups, isSustainRole } from './partyGroups';
import type { PartyPreset, UserResonatorSpec } from '../types/domain';

export interface AutoPartySuggestion {
  members: [string, string, string];
  reason: string;
  signature: string;
}

function makeSignature(members: string[]): string {
  return [...members].sort().join('|');
}

function isMainDps(name: string): boolean {
  const pos = RESONATORS.find((r) => r.name === name)?.ijalki?.position ?? '';
  return pos.includes('메인');
}

/**
 * 현재 보유 중인 공명자만을 대상으로 최적의 3인 조합 후보를 우선순위대로 생성하고,
 * 이전 선택(excludeSignatures)을 피해 순환 추천한다.
 */
export function pickAutoOwnedParty(
  specs: Record<string, UserResonatorSpec>,
  parties: PartyPreset[],
  excludeSignatures: string[] = [],
): AutoPartySuggestion | null {
  const ownedNames = RESONATORS.filter((r) => specs[r.name]?.owned).map((r) => r.name);
  if (ownedNames.length === 0) return null;

  const groups = buildPartyGroups(parties);
  const candidates: Array<AutoPartySuggestion & { tier: number; score: number }> = [];
  const seen = new Set<string>();

  const pushCandidate = (
    members: [string, string, string],
    reason: string,
    tier: number,
  ) => {
    const sig = makeSignature(members);
    if (seen.has(sig)) return;
    seen.add(sig);
    const { maxOrder, avgOrder } = getPartyReleaseScore(members);
    candidates.push({
      members,
      reason,
      signature: sig,
      tier,
      score: maxOrder * 100 + avgOrder,
    });
  };

  // Tier 1: Built-in party group where all 3 slots (slot1 + an owned slot2 + an owned slot3) are owned
  for (const g of groups) {
    if (!specs[g.slot1]?.owned) continue;
    const ownedS2 = g.slot2Options.filter((n) => specs[n]?.owned && n !== g.slot1);
    const ownedS3 = g.slot3Options.filter((n) => specs[n]?.owned && n !== g.slot1);
    for (const s2 of ownedS2) {
      for (const s3 of ownedS3) {
        if (s2 === s3) continue;
        pushCandidate([g.slot1, s2, s3], `보유 시너지 추천 · ${g.title}`, 1);
      }
    }
  }

  // Tier 2: Owned slot1 + owned slot2 (or slot3), filling the missing 1 slot with best owned role match
  for (const g of groups) {
    if (!specs[g.slot1]?.owned) continue;
    const ownedS2 = g.slot2Options.find((n) => specs[n]?.owned && n !== g.slot1);
    const ownedS3 = g.slot3Options.find(
      (n) => specs[n]?.owned && n !== g.slot1 && n !== ownedS2,
    );
    if (ownedS2 && !ownedS3) {
      const fillS3 =
        ownedNames.find((n) => n !== g.slot1 && n !== ownedS2 && isSustainRole(n)) ??
        ownedNames.find((n) => n !== g.slot1 && n !== ownedS2);
      if (fillS3) {
        pushCandidate([g.slot1, ownedS2, fillS3], `보유 2인 시너지 보완 · ${g.title}`, 2);
      }
    } else if (!ownedS2 && ownedS3) {
      const fillS2 =
        ownedNames.find(
          (n) => n !== g.slot1 && n !== ownedS3 && !isSustainRole(n) && !isMainDps(n),
        ) ?? ownedNames.find((n) => n !== g.slot1 && n !== ownedS3);
      if (fillS2) {
        pushCandidate([g.slot1, fillS2, ownedS3], `보유 2인 시너지 보완 · ${g.title}`, 2);
      }
    }
  }

  // Tier 3: Role-balanced owned fallback (Main DPS + Sub-DPS + Support/Healer)
  const slot3 = ownedNames.find((n) => isSustainRole(n)) ?? ownedNames[ownedNames.length - 1];
  const slot1 =
    ownedNames.find((n) => n !== slot3 && isMainDps(n)) ??
    ownedNames.find((n) => n !== slot3) ??
    ownedNames[0];
  const slot2 =
    ownedNames.find((n) => n !== slot1 && n !== slot3 && !isSustainRole(n)) ??
    ownedNames.find((n) => n !== slot1 && n !== slot3) ??
    ownedNames[0];
  pushCandidate([slot1, slot2, slot3], '보유 공명자 역할 균형 자동 조합', 3);

  candidates.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    return b.score - a.score;
  });

  const excludeSet = new Set(excludeSignatures);
  const picked = candidates.find((c) => !excludeSet.has(c.signature)) ?? candidates[0];
  return picked
    ? {
        members: picked.members,
        reason: picked.reason,
        signature: picked.signature,
      }
    : null;
}
