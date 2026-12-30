import {
  getPartyReleaseScore,
  getResonatorReleaseOrder,
  RESONATOR_BY_NAME,
  ROTATIONS_DB,
} from '../data';
import {
  buildResolvedRotation,
  type PartySortMode,
  synthesizeCustomRotation,
  VERIFIED_CHARACTER_TEMPLATES,
} from './cycleEngine';
import type {
  PartyPreset,
  PartyRotation,
  ResolvedRotation,
  RotationStep,
  UserResonatorSpec,
} from '../types/domain';

/** 3번 서포터/힐러 우선 판별 (유노 등은 2번 서브딜/버퍼로 남기고 순수 힐러/서포터를 3번에 배치) */
const PRIMARY_SUSTAIN_PRIORITY = new Set([
  '파수인',
  '벨리나',
  '모니에',
  '수수',
  '릴리',
  '치사',
  '설지',
  '복링',
  '방랑자·기류',
  '유호',
  '루시엘',
]);

const SECONDARY_SUSTAIN = new Set(['브렌트', '감심', '도기', '유노']);

/** 원문 기준 대표 2번 서브딜러/버퍼 콤보 (슬롯 2 교체 시 즉시 적용) */
const SUB_DPS_QUICK_COMBOS: Record<
  string,
  { actions: string[]; estimatedSec: number; note: string }
> = {
  구원: {
    actions: ['변주', '평', '평3', '강공×3', 'Q', '반주'],
    estimatedSec: 5.0,
    note: '에코 어빌리티 피해 부스트 + 해방 크피 버프',
  },
  루실라: {
    actions: ['변주', 'E/회로', 'Q(글로모스)', '반주'],
    estimatedSec: 5.0,
    note: '궁통 0 / 공효 0 특수 구조. 기도셋 반주 시 응결 +25%',
  },
  안나: {
    actions: ['변주(70pt)', 'E(30pt)', 'E(변신)', 'R', '평4', '강E', '반주'],
    estimatedSec: 6.0,
    note: '조화 파동(전체 15%→40%) / 조화 유지(전체 15%+평타 25%, 16초)',
  },
  린네: {
    actions: ['변주', '평/E(스펙트럼 120)', '평꾹', '특수 평', 'R', '반주'],
    estimatedSec: 6.0,
    note: '전체 피해 + 공명 해방 피해 부스트',
  },
  데니아: {
    actions: ['변주', '평', 'E', 'R(변신)', '평4', 'EE', 'R', '반주'],
    estimatedSec: 7.0,
    note: '원문 정석 콤보. 오색찬란한 거품 용융 +25%',
  },
  절지: {
    actions: ['변주', '평3', 'E', '강공(구성)', 'EEE', 'R', 'Q', '반주'],
    estimatedSec: 6.0,
    note: '협동 공격 + 반주 응결 20% + 공명 스킬 25%(14초)',
  },
  산화: {
    actions: ['변주', 'E', 'R', '강공(얼음 폭발)', 'Q', '반주'],
    estimatedSec: 3.5,
    note: '초고속 협주 + 반주 일반 공격 피해 +38%(14초)',
  },
  로코코: {
    actions: ['변주', 'E', '낙공×3', 'R', 'Q', '반주'],
    estimatedSec: 5.5,
    note: '반주 인멸 20% + 일반 공격 25%(14초)',
  },
  칸타렐라: {
    actions: ['변주', 'E', 'R', '강공(신기루)', '평(떨림 3pt)', '강E', 'Q', '반주'],
    estimatedSec: 6.5,
    note: '협동 + 반주 인멸 20% + 공명 스킬 25%(14초)',
  },
  음림: {
    actions: ['변주', 'E', '평/강공(심판 표식)', 'E2', 'R', 'Q', '반주'],
    estimatedSec: 5.5,
    note: '협동 + 반주 전도 20% + 공명 해방 25%(14초)',
  },
  모르테피: {
    actions: ['변주', 'E', '평/강E', 'R', 'Q', '반주'],
    estimatedSec: 5.0,
    note: '협동 + 반주 강공격 피해 +38%(14초)',
  },
  유노: {
    actions: ['변주', 'R', '점프', 'Q·회피', 'E', '평3', 'E', '강공', '반주'],
    estimatedSec: 6.5,
    note: '달의 순환 강공격 시너지 버퍼',
  },
  샤콘: {
    actions: ['변주', '평2', 'E', '평3', '특수 강공', 'Q', 'R', '반주'],
    estimatedSec: 5.5,
    note: '풍식 스택 + 끝없는 하늘 기류 버프',
  },
  페비: {
    actions: ['변주', 'E꾹(광학 부여)', '평/강공', 'R', 'Q', '반주'],
    estimatedSec: 5.5,
    note: '광학 스택 누적 및 회절 지원',
  },
  쇄명: {
    actions: ['변주(깊은 염원)', '평꾹', '강E', 'R(합일)', 'Q', '반주'],
    estimatedSec: 5.5,
    note: '합일 보유 반주 시 합일 파티 전도 피해 증가',
  },
  레베카: {
    actions: ['변주', 'E', '평/회로(해킹·이탈)', 'R', 'Q', '반주'],
    estimatedSec: 5.5,
    note: '해킹·이탈 부여 서브딜러',
  },
  루파: {
    actions: ['변주', 'E 콤보', 'R(용융 +15%)', '공평3', '반주'],
    estimatedSec: 5.5,
    note: '울부짖는 늑대의 불꽃 + 강화 변주 연계',
  },
  '방랑자·전도': {
    actions: ['변주', 'E', '평/회로(전자 부여)', 'R', 'Q', '반주'],
    estimatedSec: 5.0,
    note: '전자 이상 효과 서브딜러',
  },
};

export interface PartyGroup {
  id: string;
  title: string;
  archetype: string;
  slot1: string; // 메인 딜러 (고정 축)
  slot2Options: string[]; // 교체 가능한 2번 서브딜러/버퍼 목록
  slot3Options: string[]; // 교체 가능한 3번 서포터/힐러 목록
  defaultSlot2: string;
  defaultSlot3: string;
  sourceParties: PartyPreset[];
  summary: string;
  maxReleaseOrder: number;
  avgReleaseOrder: number;
}

export interface EvaluatedPartyGroup {
  group: PartyGroup;
  selectedSlot2: string;
  selectedSlot3: string;
  activeMembers: [string, string, string];
  ownedCount: number; // 현재 선택된 3인 중 보유 수
  bestOwnedCount: number; // 이 그룹 옵션 조합으로 달성 가능한 최대 보유 수
  hasPresetRotation: boolean;
}

function normalizeArchetype(arch: string, slot1?: string): string {
  if (arch === '조화 파동' || arch === '조화도') return '조화 파동';
  if (slot1 === '양양·현령' && arch === '표준/시너지') return '암흑';
  return arch;
}

/**
 * 다중 파티 요약문에서 스크래핑된 타 아키타입 대체 후보가 잘못 섞이는 것을 차단한다.
 * (예: 에이메스 조화 파동에 데니아/레베카 유입 차단, 에이메스 불꽃에 루실라/샤콘 유입 차단)
 */
const ARCHETYPE_EXCLUDED_SLOT2_ALTS: Record<string, Set<string>> = {
  '조화 파동': new Set(['데니아', '레베카', '루실라', '샤콘', '페비', '방랑자·전도']),
  불꽃: new Set(['루실라', '샤콘', '페비', '방랑자·전도', '린네', '안나', '레베카']),
  서리: new Set(['린네', '데니아', '샤콘', '페비', '방랑자·전도', '안나']),
  암흑: new Set(['루실라', '데니아', '샤콘', '페비', '방랑자·전도']),
  풍식: new Set(['루실라', '데니아', '페비', '방랑자·전도']),
  광학: new Set(['루실라', '데니아', '샤콘', '방랑자·전도']),
  강공격: new Set(['로코코']),
};

function isCompatibleSlot2Alternative(archetype: string, candidate: string): boolean {
  const blocked = ARCHETYPE_EXCLUDED_SLOT2_ALTS[archetype];
  if (blocked && blocked.has(candidate)) return false;
  return true;
}

function isPureMainDps(name: string): boolean {
  const pos = RESONATOR_BY_NAME[name]?.ijalki?.position ?? '';
  return pos.includes('메인') && !pos.includes('서브') && !pos.includes('서폿') && !pos.includes('힐');
}

function isSustainCandidate(name: string): boolean {
  return PRIMARY_SUSTAIN_PRIORITY.has(name) || SECONDARY_SUSTAIN.has(name);
}

function splitPartyRoles(party: PartyPreset): {
  slot1: string;
  slot2: string;
  slot3: string;
} {
  const details = party.memberDetails;
  const names = details.map((d) => d.name);

  // 플로로 파티는 칸타렐라 2번 고정, 나머지 멤버(구원/로코코 등)를 3번에 배치
  if (names.includes('플로로') && names.includes('칸타렐라')) {
    const third = names.find((n) => n !== '플로로' && n !== '칸타렐라') ?? '구원';
    return { slot1: '플로로', slot2: '칸타렐라', slot3: third };
  }

  // 1) Pick slot3 (primary sustain first, preferring non-치사 when 치사+수수 appear together in 암흑)
  let slot3 =
    names.find((n) => PRIMARY_SUSTAIN_PRIORITY.has(n) && n !== '치사') ??
    names.find((n) => PRIMARY_SUSTAIN_PRIORITY.has(n)) ??
    details.find((d) => d.roles.includes('생존 치료') && !isPureMainDps(d.name))?.name ??
    names.find((n) => SECONDARY_SUSTAIN.has(n)) ??
    names[names.length - 1];

  const remaining = details.filter((d) => d.name !== slot3);

  // 2) Pick slot1 (main DPS)
  let slot1 =
    remaining.find((d) => d.roles.includes('메인 딜러'))?.name ??
    remaining.find((d) => isPureMainDps(d.name))?.name ??
    remaining[0]?.name ??
    names[0];

  // 3) Pick slot2 (remaining sub-DPS/buffer)
  let slot2 =
    remaining.find((d) => d.name !== slot1)?.name ??
    names.find((n) => n !== slot1 && n !== slot3) ??
    names[1];

  // Safety guard: ensure 3 distinct members
  if (slot2 === slot1 || slot2 === slot3) {
    slot2 = names.find((n) => n !== slot1 && n !== slot3) ?? slot2;
  }

  return { slot1, slot2, slot3 };
}

export function buildPartyGroups(parties: PartyPreset[]): PartyGroup[] {
  const map = new Map<
    string,
    {
      slot1: string;
      archetype: string;
      slot2Set: string[];
      slot3Set: string[];
      sourceParties: PartyPreset[];
      summaries: string[];
    }
  >();

  for (const party of parties) {
    if (party.members.length < 3) continue;
    const { slot1, slot2, slot3 } = splitPartyRoles(party);
    const archetype = normalizeArchetype(party.archetype, slot1);
    const key = `${slot1}::${archetype}`;

    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        slot1,
        archetype,
        slot2Set: [],
        slot3Set: [],
        sourceParties: [],
        summaries: [],
      };
      map.set(key, bucket);
    }

    if (!bucket.slot2Set.includes(slot2)) bucket.slot2Set.push(slot2);
    if (!bucket.slot3Set.includes(slot3)) bucket.slot3Set.push(slot3);
    bucket.sourceParties.push(party);
    if (party.summary && !bucket.summaries.includes(party.summary)) {
      bucket.summaries.push(party.summary);
    }
  }

  // Add role-appropriate alternatives from sourceParties (without cross-archetype leakage)
  const groups: PartyGroup[] = [];
  let idx = 1;
  for (const bucket of map.values()) {
    // Filter any cross-archetype slot2 leakage (e.g. 방랑자·전도 in 양양·현령 암흑)
    bucket.slot2Set = bucket.slot2Set.filter(
      (n, i) => i === 0 || isCompatibleSlot2Alternative(bucket.archetype, n),
    );

    // If slot2 has a single core member (e.g. 치사 in 양양·현령 암흑), avoid duplicating it into slot3
    if (bucket.slot2Set.length === 1 && bucket.slot3Set.length > 1) {
      bucket.slot3Set = bucket.slot3Set.filter((n) => n !== bucket.slot2Set[0]);
    }

    for (const p of bucket.sourceParties) {
      for (const alt of p.alternatives) {
        if (!RESONATOR_BY_NAME[alt] || alt === bucket.slot1) continue;
        // 플로로 파티는 칸타렐라 2번 고정, 3번은 구원/로코코 + 파수인/벨리나 (루실라 제외)
        if (bucket.slot1 === '플로로' && bucket.slot2Set.includes('칸타렐라')) {
          if (
            alt !== '칸타렐라' &&
            alt !== '루실라' &&
            !isPureMainDps(alt) &&
            !bucket.slot3Set.includes(alt)
          ) {
            bucket.slot3Set.push(alt);
          }
          continue;
        }
        if (PRIMARY_SUSTAIN_PRIORITY.has(alt)) {
          if (!bucket.slot2Set.includes(alt) && !bucket.slot3Set.includes(alt)) {
            bucket.slot3Set.push(alt);
          }
        } else if (
          !isPureMainDps(alt) &&
          !bucket.slot3Set.includes(alt) &&
          isCompatibleSlot2Alternative(bucket.archetype, alt)
        ) {
          if (!bucket.slot2Set.includes(alt)) bucket.slot2Set.push(alt);
        }
      }
    }

    // 플로로 파티 3번 자리에 파수인·벨리나 추가 (루실라 제외 보장)
    if (bucket.slot1 === '플로로' && bucket.slot2Set.includes('칸타렐라')) {
      bucket.slot3Set = bucket.slot3Set.filter((n) => n !== '루실라');
      for (const sup of ['파수인', '벨리나']) {
        if (!bucket.slot3Set.includes(sup)) bucket.slot3Set.push(sup);
      }
    }

    // Ensure slot3 always has universal fallback sustain choices if only 1 option exists
    if (bucket.slot3Set.length === 1) {
      for (const universal of ['파수인', '벨리나']) {
        if (
          universal !== bucket.slot1 &&
          !bucket.slot2Set.includes(universal) &&
          !bucket.slot3Set.includes(universal)
        ) {
          bucket.slot3Set.push(universal);
        }
      }
    }

    // Sort slot2/slot3 options by release order desc (keeping canonical first member if tied)
    const defaultSlot2 = bucket.slot2Set[0];
    const defaultSlot3 = bucket.slot3Set[0];
    const coreMembers = [bucket.slot1, defaultSlot2, defaultSlot3];
    const { maxOrder, avgOrder } = getPartyReleaseScore(coreMembers);
    // Also consider newest option in slot2/slot3 (e.g. 안나 in 에이메스 조화 파동)
    const allGroupMembers = [bucket.slot1, ...bucket.slot2Set, ...bucket.slot3Set];
    const maxWithOptions = Math.max(
      maxOrder,
      ...bucket.sourceParties.flatMap((sp) => sp.members.map(getResonatorReleaseOrder)),
    );
    const title =
      bucket.archetype === '표준/시너지'
        ? `${bucket.slot1} 파티`
        : `${bucket.slot1} ${bucket.archetype} 파티`;

    groups.push({
      id: `grp_${String(idx++).padStart(3, '0')}`,
      title,
      archetype: bucket.archetype,
      slot1: bucket.slot1,
      slot2Options: bucket.slot2Set,
      slot3Options: bucket.slot3Set,
      defaultSlot2,
      defaultSlot3,
      sourceParties: bucket.sourceParties,
      summary: bucket.summaries[0] ?? '',
      maxReleaseOrder: maxWithOptions,
      avgReleaseOrder:
        allGroupMembers.length > 0
          ? avgOrder
          : 0,
    });
  }

  return groups;
}

export function evaluatePartyGroups(
  groups: PartyGroup[],
  specs: Record<string, UserResonatorSpec>,
  allRotations: PartyRotation[],
  slotOverrides: Record<string, { slot2?: string; slot3?: string }>,
  sortBy: PartySortMode = 'latest',
): EvaluatedPartyGroup[] {
  const evaluated = groups.map((group) => {
    const ov = slotOverrides[group.id];

    // Pick smart default: user override -> first owned option -> canonical default
    const selectedSlot2 =
      ov?.slot2 && RESONATOR_BY_NAME[ov.slot2] && ov.slot2 !== group.slot1
        ? ov.slot2
        : group.slot2Options.find((n) => specs[n]?.owned) ?? group.defaultSlot2;

    const selectedSlot3 =
      ov?.slot3 &&
      RESONATOR_BY_NAME[ov.slot3] &&
      ov.slot3 !== group.slot1 &&
      ov.slot3 !== selectedSlot2
        ? ov.slot3
        : group.slot3Options.find((n) => n !== selectedSlot2 && specs[n]?.owned) ??
          group.slot3Options.find((n) => n !== selectedSlot2) ??
          group.defaultSlot3;

    const activeMembers: [string, string, string] = [
      group.slot1,
      selectedSlot2,
      selectedSlot3,
    ];

    const ownedCount = activeMembers.filter((m) => specs[m]?.owned).length;
    const bestOwnedCount =
      (specs[group.slot1]?.owned ? 1 : 0) +
      (group.slot2Options.some((m) => specs[m]?.owned) ? 1 : 0) +
      (group.slot3Options.some((m) => specs[m]?.owned) ? 1 : 0);

    const hasPresetRotation = allRotations.some(
      (r) =>
        r.members.includes(group.slot1) &&
        group.sourceParties.some((sp) => sp.id === r.partyId),
    );

    return {
      group,
      selectedSlot2,
      selectedSlot3,
      activeMembers,
      ownedCount,
      bestOwnedCount,
      hasPresetRotation,
    };
  });

  evaluated.sort((a, b) => {
    if (sortBy === 'owned') {
      if (b.bestOwnedCount !== a.bestOwnedCount) return b.bestOwnedCount - a.bestOwnedCount;
      if (b.ownedCount !== a.ownedCount) return b.ownedCount - a.ownedCount;
      if (b.group.maxReleaseOrder !== a.group.maxReleaseOrder) {
        return b.group.maxReleaseOrder - a.group.maxReleaseOrder;
      }
      return b.group.avgReleaseOrder - a.group.avgReleaseOrder;
    }

    // Default: 'latest'
    if (b.group.maxReleaseOrder !== a.group.maxReleaseOrder) {
      return b.group.maxReleaseOrder - a.group.maxReleaseOrder;
    }
    if (b.group.avgReleaseOrder !== a.group.avgReleaseOrder) {
      return b.group.avgReleaseOrder - a.group.avgReleaseOrder;
    }
    return b.bestOwnedCount - a.bestOwnedCount;
  });

  return evaluated;
}

function buildStepForSwappedMember(
  slot: 2 | 3,
  resonatorName: string,
  nextTargetName: string,
): RotationStep {
  const supportMod = ROTATIONS_DB.supportModules.find(
    (m) => m.resonator === resonatorName && m.id.endsWith('_std'),
  );
  if (supportMod) {
    return {
      slot,
      resonator: resonatorName,
      actions: supportMod.actions.map((a) =>
        a === '반주' ? `반주→${nextTargetName}` : a,
      ),
      estimatedSec: supportMod.estimatedSec,
      note: supportMod.note,
    };
  }

  const subPreset = SUB_DPS_QUICK_COMBOS[resonatorName];
  if (subPreset) {
    return {
      slot,
      resonator: resonatorName,
      actions: subPreset.actions.map((a) =>
        a === '반주' ? `반주→${nextTargetName}` : a,
      ),
      estimatedSec: subPreset.estimatedSec,
      note: subPreset.note,
    };
  }

  const verifiedTpl = VERIFIED_CHARACTER_TEMPLATES[resonatorName];
  if (verifiedTpl) {
    return {
      slot,
      resonator: resonatorName,
      actions: verifiedTpl.actions.map((a) =>
        a === '반주' ? `반주→${nextTargetName}` : a,
      ),
      estimatedSec: verifiedTpl.estimatedSec,
      note: verifiedTpl.note,
    };
  }

  const res = RESONATOR_BY_NAME[resonatorName];
  return {
    slot,
    resonator: resonatorName,
    actions: ['변주', 'E', '평/회로', 'R', 'Q', `반주→${nextTargetName}`],
    estimatedSec: slot === 3 ? 4.5 : 5.5,
    note: res?.outroSkill
      ? `반주(${res.outroSkill.name}): ${res.outroSkill.desc.slice(0, 56)}`
      : `${resonatorName} 교체 기본 사이클`,
  };
}

function rewriteOutroTarget(actions: string[], nextTargetName: string): string[] {
  return actions.map((a) =>
    a.startsWith('반주→') || a === '반주' ? `반주→${nextTargetName}` : a,
  );
}

/**
 * 선택된 통합 파티 그룹 + (slot1, slot2, slot3)에 맞는 최적의 ResolvedRotation을 생성한다.
 * 1) 3명 정확 일치 프리셋/커스텀이 있으면 그대로 사용
 * 2) 같은 메인 딜러(slot1) 프리셋이 있으면 2·3번 스텝만 교체된 공명자로 동적 치환 + 반주 화살표 갱신
 * 3) 없으면 3-2-1 자동 합성
 */
export function resolveGroupRotation(
  group: PartyGroup,
  slot2: string,
  slot3: string,
  specs: Record<string, UserResonatorSpec>,
  allRotations: PartyRotation[],
): ResolvedRotation {
  const members: [string, string, string] = [group.slot1, slot2, slot3];

  // 1) Exact 3-member match in custom or preset rotations
  const exact = allRotations.find(
    (r) =>
      r.members.length === 3 &&
      members.every((m) => r.members.includes(m)),
  );
  if (exact) {
    return buildResolvedRotation(exact, specs);
  }

  // 2) Base preset match ONLY for same slot1 + same archetype (never bleed 합일 into 전자, 불꽃 into 조화 파동, etc.)
  const baseRot =
    allRotations.find(
      (r) =>
        r.members.includes(group.slot1) &&
        group.sourceParties.some((sp) => sp.id === r.partyId),
    ) ??
    allRotations.find(
      (r) =>
        r.members[0] === group.slot1 &&
        normalizeArchetype(r.archetype, group.slot1) === group.archetype,
    );

  if (baseRot) {
    // 4스텝 이상 다중 순환 프리셋(예: 여우의 별자리 합일 3→2→1→2→1)은 전체 순환 길이를 보존한다
    if (baseRot.loopSteps.length > 3) {
      const slotMemberMap: Record<1 | 2 | 3, string> = {
        1: group.slot1,
        2: slot2,
        3: slot3,
      };
      const rebuilt = baseRot.loopSteps.map((s, idx) => {
        const nextStep = baseRot.loopSteps[(idx + 1) % baseRot.loopSteps.length];
        const targetRes = slotMemberMap[s.slot];
        const nextRes = slotMemberMap[nextStep.slot];
        if (s.resonator === targetRes) {
          return { ...s, actions: rewriteOutroTarget(s.actions, nextRes) };
        }
        if (s.slot === 2 || s.slot === 3) {
          return buildStepForSwappedMember(s.slot, targetRes, nextRes);
        }
        return {
          ...s,
          resonator: targetRes,
          actions: rewriteOutroTarget(s.actions, nextRes),
        };
      });

      const variant: PartyRotation = {
        ...baseRot,
        id: `${group.id}_${slot2}_${slot3}`,
        name: `${group.title} (${group.slot1} · ${slot2} · ${slot3})`,
        members,
        openingSteps: undefined,
        loopSteps: rebuilt,
      };
      return buildResolvedRotation(variant, specs);
    }

    const stepBySlot = new Map<number, RotationStep>();
    for (const s of baseRot.loopSteps) {
      stepBySlot.set(s.slot, s);
    }

    const s3Base = stepBySlot.get(3);
    const s2Base = stepBySlot.get(2);
    const s1Base = stepBySlot.get(1);

    const newS3: RotationStep =
      s3Base && s3Base.resonator === slot3
        ? { ...s3Base, actions: rewriteOutroTarget(s3Base.actions, slot2) }
        : buildStepForSwappedMember(3, slot3, slot2);

    const newS2: RotationStep =
      s2Base && s2Base.resonator === slot2
        ? { ...s2Base, actions: rewriteOutroTarget(s2Base.actions, group.slot1) }
        : buildStepForSwappedMember(2, slot2, group.slot1);

    const newS1: RotationStep = s1Base
      ? {
          ...s1Base,
          resonator: group.slot1,
          actions: rewriteOutroTarget(s1Base.actions, slot3),
        }
      : {
          slot: 1,
          resonator: group.slot1,
          actions: ['변주', 'E', '회로/강공', 'R', 'Q', `반주→${slot3}`],
          estimatedSec: 11.0,
          note: `${group.slot1} 메인 딜링`,
        };

    const variant: PartyRotation = {
      ...baseRot,
      id: `${group.id}_${slot2}_${slot3}`,
      name: `${group.title} (${group.slot1} · ${slot2} · ${slot3})`,
      members,
      openingSteps: undefined, // regenerate opening from swapped loop
      loopSteps: [newS3, newS2, newS1],
    };

    return buildResolvedRotation(variant, specs);
  }

  // 3) Synthesize fresh 3-2-1 rotation using known sub-DPS/support combos
  const synth = synthesizeCustomRotation(members);
  synth.name = `${group.title} (${group.slot1} · ${slot2} · ${slot3})`;
  synth.archetype = group.archetype;
  synth.loopSteps = [
    buildStepForSwappedMember(3, slot3, slot2),
    buildStepForSwappedMember(2, slot2, group.slot1),
    synth.loopSteps.find((s) => s.slot === 1) ?? {
      slot: 1,
      resonator: group.slot1,
      actions: ['변주', 'E', '회로/강공', 'R', 'Q', `반주→${slot3}`],
      estimatedSec: 11.0,
      note: `${group.slot1} 메인 딜링`,
    },
  ];
  return buildResolvedRotation(synth, specs);
}

export function isSustainRole(name: string): boolean {
  return isSustainCandidate(name);
}

/**
 * 스토어의 현재 선택 상태(통합 파티 그룹 + 2/3번 오버라이드 OR 커스텀/프리셋 선택)에서
 * 메인 창·오버레이 창·설정 미리보기가 공통으로 사용할 ResolvedRotation을 단일 진입점으로 계산한다.
 */
export function resolveActiveAppRotation(params: {
  groups: PartyGroup[];
  activeGroupId: string | null;
  groupSlotOverrides: Record<string, { slot2?: string; slot3?: string }>;
  selectedRotationId: string;
  customRotations: PartyRotation[];
  customPartyMembers: [string, string, string];
  specs: Record<string, UserResonatorSpec>;
}): ResolvedRotation {
  const {
    groups,
    activeGroupId,
    groupSlotOverrides,
    selectedRotationId,
    customRotations,
    customPartyMembers,
    specs,
  } = params;
  const allRotations = [...customRotations, ...ROTATIONS_DB.partyRotations];

  if (activeGroupId) {
    const group = groups.find((g) => g.id === activeGroupId);
    if (group) {
      const ov = groupSlotOverrides[group.id];
      const slot2 =
        ov?.slot2 && RESONATOR_BY_NAME[ov.slot2]
          ? ov.slot2
          : group.slot2Options.find((n) => specs[n]?.owned) ?? group.defaultSlot2;
      const slot3 =
        ov?.slot3 && RESONATOR_BY_NAME[ov.slot3] && ov.slot3 !== slot2
          ? ov.slot3
          : group.slot3Options.find((n) => n !== slot2 && specs[n]?.owned) ??
            group.slot3Options.find((n) => n !== slot2) ??
            group.defaultSlot3;
      return resolveGroupRotation(group, slot2, slot3, specs, allRotations);
    }
  }

  const direct = allRotations.find((r) => r.id === selectedRotationId);
  if (direct) {
    return buildResolvedRotation(direct, specs);
  }

  const fallback = allRotations[0] ?? synthesizeCustomRotation(customPartyMembers);
  return buildResolvedRotation(fallback, specs);
}
