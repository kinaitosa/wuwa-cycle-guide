import {
  ECHO_SETS,
  getPartyReleaseScore,
  RECOMMENDED_MAIN_ECHO_BY_SET,
  RESONATOR_BY_NAME,
  ROTATIONS_DB,
  SPECIAL_MAIN_ECHOES,
  WEAPONS,
  WEAPON_BY_NAME,
} from '../data';
import { applyChainStepTransform, getChainSpecBadges } from './chainTransforms';
import type {
  CyclePhase,
  EvaluatedMemberSpec,
  PartyPreset,
  PartyRotation,
  RecommendedPartyItem,
  Resonator,
  ResolvedRotation,
  ResolvedRotationStep,
  RotationStep,
  SpecBadge,
  UserResonatorSpec,
} from '../types/domain';

export interface ParsedErRequirement {
  min: number | null;
  recommended: number | null;
  cap: number | null;
  exempt: boolean;
  flexible: boolean;
}

const CONCERTO_4STAR_RESTORE = [8, 10, 12, 14, 16];
const CONCERTO_4STAR_NAMES = new Set([
  '판타지 변주',
  '행진의 서곡',
  '기묘한 울림',
  '화려한 악곡',
  '바람의 악센트',
]);

const ER_RELAX_CHAINS: Record<string, { minSeq: number; text: string }> = {
  기염: { minSeq: 1, text: 'S1(E +1회): 요구 공효 완화' },
  절지: { minSeq: 1, text: 'S1(에너지 +15pt): 요구 공효 완화' },
  카카루: { minSeq: 1, text: 'S1(에너지 회복): 요구 공효 완화' },
  앙코: { minSeq: 2, text: 'S2(에너지 회복): 요구 공효 완화' },
  음림: { minSeq: 2, text: 'S2(에너지 회복): 요구 공효 완화' },
  '방랑자·회절': { minSeq: 3, text: 'S3(공효 +20%): 요구 공효 완화' },
};

const WEAPON_NAME_ALIASES: Record<string, string> = {
  '죽음의 춤': '죽음과 춤',
  쿠모키리: '쿠모키리(曇斬)',
};

export function normalizeWeaponName(raw: string | undefined): string {
  if (!raw) return '';
  const cleaned = raw
    .split(',')[0]
    .replace(/\*\*/g, '')
    .replace(/\[.*?\]/g, '')
    .trim();
  if (!cleaned) return '';
  const aliased = WEAPON_NAME_ALIASES[cleaned] ?? cleaned;
  if (WEAPON_BY_NAME[aliased]) return aliased;
  const prefixHit = WEAPONS.find(
    (w) => w.name.startsWith(aliased) || aliased.startsWith(w.name),
  );
  return prefixHit ? prefixHit.name : '';
}

export function normalizeEchoSetName(raw: string | undefined): string {
  if (!raw) return '';
  const cleaned = raw
    .split(/[\/+]/)[0]
    .replace(/\*\*/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/\(.*?\)/g, '')
    .trim();
  if (!cleaned) return '';
  const exact = ECHO_SETS.find((es) => es.name === cleaned);
  if (exact) return exact.name;
  const compact = cleaned.replace(/\s+/g, '');
  const fuzzy = ECHO_SETS.find((es) => {
    const t = es.name.replace(/\s+/g, '');
    return t === compact || compact.startsWith(t) || t.startsWith(compact);
  });
  return fuzzy ? fuzzy.name : '';
}

function normalizeMainEchoName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '없음 / 일반';
  if (SPECIAL_MAIN_ECHOES.includes(trimmed)) return trimmed;
  const hit = SPECIAL_MAIN_ECHOES.find(
    (me) => me !== '없음 / 일반' && (me.startsWith(trimmed) || trimmed.startsWith(me)),
  );
  return hit ?? trimmed;
}

/**
 * 공명자의 이잘키표(또는 나무위키 참고) 추천 에코 문구 및 선택된 에코 세트 기준으로
 * 기본 추천 메인 에코를 반환한다.
 */
export function resolveRecommendedMainEcho(
  resonator: Resonator | undefined,
  echoSetName: string,
): string {
  // 0) 나무위키 참고 기준에 전용 추천 메인 에코가 있고 현재 세트가 기본 추천 세트와 일치할 때 우선 적용
  const guide = resonator?.namuwikiGuide;
  if (guide?.recommendedMainEcho) {
    const guideDefaultEcho = normalizeEchoSetName(guide.recommendedEcho);
    if (!echoSetName || echoSetName === guideDefaultEcho) {
      return normalizeMainEchoName(guide.recommendedMainEcho);
    }
  }

  // 1) 에코 세트별 대표 메인 에코가 지정되어 있으면 우선 적용
  if (echoSetName && RECOMMENDED_MAIN_ECHO_BY_SET[echoSetName]) {
    // 단, 릴리(찬란한 광휘/추억에 붉게 물든 꽃)처럼 이잘키표에 전용 메인 에코가 명시된 경우 우선
    const rawRec = resonator?.ijalki?.recommendedEcho ?? guide?.recommendedEcho ?? '';
    const explicitMatch = rawRec.match(/\(메인:\s*(?:3코\s*|4코\s*)?([^)]+)\)/);
    if (explicitMatch && explicitMatch[1]) {
      return normalizeMainEchoName(explicitMatch[1]);
    }
    return RECOMMENDED_MAIN_ECHO_BY_SET[echoSetName];
  }

  // 2) 추천 에코 문구 안의 `(메인: ...)` 표기 파싱
  const rawRec = resonator?.ijalki?.recommendedEcho ?? guide?.recommendedEcho ?? '';
  const explicitMatch = rawRec.match(/\(메인:\s*(?:3코\s*|4코\s*)?([^)]+)\)/);
  if (explicitMatch && explicitMatch[1]) {
    return normalizeMainEchoName(explicitMatch[1]);
  }

  if (resonator?.name === '파수인' || resonator?.name === '벨리나') {
    return '돌아갈 곳이 없는 오류';
  }
  return '없음 / 일반';
}

export function createDefaultSpec(resonator: Resonator): UserResonatorSpec {
  const parsed = parseBaseErRequirement(resonator);
  const recommendedWeaponsRaw =
    resonator.ijalki?.recommendedWeapons ?? resonator.namuwikiGuide?.recommendedWeapons;
  const recommendedEchoRaw =
    resonator.ijalki?.recommendedEcho ?? resonator.namuwikiGuide?.recommendedEcho;
  const matchedWeapon = normalizeWeaponName(recommendedWeaponsRaw);
  const matchedEcho = normalizeEchoSetName(recommendedEchoRaw);
  const recommendedMainEcho = resolveRecommendedMainEcho(resonator, matchedEcho);

  return {
    owned: false,
    favorite: false,
    level: 90,
    sequence: 0,
    weaponName: matchedWeapon,
    weaponRank: 1,
    erPercent: parsed.recommended ?? (resonator.investmentTier === 'minimal_investment' ? 130 : 125),
    echoSet: matchedEcho,
    mainEcho: recommendedMainEcho,
  };
}

export function parseBaseErRequirement(resonator: Resonator): ParsedErRequirement {
  if (resonator.ultEnergy === 0) {
    return { min: 0, recommended: 0, cap: 0, exempt: true, flexible: false };
  }
  const raw = resonator.ijalki?.erTarget?.trim();
  if (!raw) {
    return { min: null, recommended: null, cap: null, exempt: false, flexible: true };
  }
  if (raw === '0') {
    return { min: 0, recommended: 0, cap: 0, exempt: true, flexible: false };
  }
  if (raw.includes('유효옵')) {
    return { min: null, recommended: null, cap: null, exempt: false, flexible: true };
  }
  if (resonator.name === '브렌트') {
    return { min: 250, recommended: 270, cap: 280, exempt: false, flexible: false };
  }
  if (resonator.name === '파수인') {
    return { min: 240, recommended: 240, cap: 250, exempt: false, flexible: false };
  }

  const nums = raw.match(/\d+/g)?.map(Number) ?? [];
  if (nums.length === 0) {
    return { min: null, recommended: null, cap: null, exempt: false, flexible: true };
  }
  if (nums.length === 1) {
    return { min: nums[0], recommended: nums[0], cap: null, exempt: false, flexible: false };
  }
  return {
    min: Math.min(nums[0], nums[1]),
    recommended: Math.max(nums[0], nums[1]),
    cap: null,
    exempt: false,
    flexible: false,
  };
}

export function evaluateMemberSpec(
  resonator: Resonator,
  userSpec: UserResonatorSpec | undefined,
  partyMembers: string[],
): EvaluatedMemberSpec {
  const spec = userSpec ?? createDefaultSpec(resonator);
  const parsed = parseBaseErRequirement(resonator);
  const badges: SpecBadge[] = [];

  if (resonator.investmentTier === 'minimal_investment') {
    badges.push({
      tone: 'info',
      label: '최소 육성 권장',
      detail: '이잘키표 미수록 — 고투자 비권장(사이클·협주·버프 보조용)',
    });
  } else if (resonator.investmentTier === 'upcoming_4_0_p2') {
    badges.push({
      tone: 'info',
      label: '4.0 후반 예정',
      detail: 'encore.moe 원문 반영(이잘키표 출시 후 갱신 예정)',
    });
  }

  // Compute effective ER target with verified rules
  let effectiveTarget = parsed.min;

  if (resonator.name === '카를로타' && partyMembers.includes('절지')) {
    effectiveTarget = 110;
    badges.push({
      tone: 'boost',
      label: '절지 시너지 공효 110%',
      detail: '절지 편성 시 이잘키표 요구 공효 130% → 110% 완화',
    });
  }

  if (resonator.name === '파수인' && spec.mainEcho === '돌아갈 곳이 없는 오류') {
    effectiveTarget = 230;
    badges.push({
      tone: 'boost',
      label: '오류 공효 230% 충족선',
      detail: '메인 에코 [돌아갈 곳이 없는 오류] 착용 시 스펙창 230%로 250% 버프 상한 달성',
    });
  }

  if (
    (resonator.name === '구원' || resonator.name === '로코코') &&
    spec.echoSet.includes('떠오르는 구름') &&
    effectiveTarget !== null
  ) {
    effectiveTarget = Math.max(100, effectiveTarget - 10);
    badges.push({
      tone: 'boost',
      label: '구름셋 공효 -10%',
      detail: `떠오르는 구름 세트 적용으로 요구 공효 ${effectiveTarget}%로 완화`,
    });
  }

  // Chain rules (ER relaxation + verified S1~S6 cycle-affecting badges)
  const relaxInfo = ER_RELAX_CHAINS[resonator.name];
  if (relaxInfo && spec.sequence >= relaxInfo.minSeq) {
    badges.push({
      tone: 'boost',
      label: `S${spec.sequence} 공효 완화`,
      detail: relaxInfo.text,
    });
  }
  badges.push(...getChainSpecBadges(resonator.name, spec.sequence));

  // Weapon rules
  const weapon = spec.weaponName ? WEAPON_BY_NAME[spec.weaponName] : undefined;
  const rankIdx = Math.min(4, Math.max(0, (spec.weaponRank || 1) - 1));
  if (weapon && CONCERTO_4STAR_NAMES.has(weapon.name)) {
    const pt = CONCERTO_4STAR_RESTORE[rankIdx];
    badges.push({
      tone: 'boost',
      label: `${weapon.name} R${spec.weaponRank} (협주 +${pt}pt)`,
      detail: '공명 스킬 시 협주 에너지 즉시 회복 → 평타 수급 단축',
    });
  } else if (weapon?.name === '뭇별의 교향곡') {
    badges.push({
      tone: 'boost',
      label: '뭇별의 교향곡 (공효 77%·협주 +8pt)',
      detail: '공명 해방 시 협주 에너지 회복으로 후속 평타 단축',
    });
  }

  if (resonator.name === '모니에' && spec.weaponName === '기묘한 울림') {
    badges.push({
      tone: 'warn',
      label: '3코 공효 2개 필수',
      detail: '모니에가 4성 [기묘한 울림] 착용 시 이잘키표 기준 3코스트 공효 2개 필수',
    });
  }

  const useVerinaFastModule =
    resonator.name === '벨리나' &&
    spec.sequence >= 2 &&
    spec.weaponName === '판타지 변주';

  if (useVerinaFastModule) {
    badges.push({
      tone: 'boost',
      label: 'S2+판타지변주 초고속 (2~3초)',
      detail: '2돌(E 시 협주+10pt, 광합성+1) + 판타지 변주 → 공명 해방 생략 초고속 교대 활성화',
    });
  }

  // Level safety tip
  if (spec.level < 70) {
    badges.push({
      tone: 'warn',
      label: `Lv.${spec.level} 생존 주의`,
      detail: '70레벨 미만 — 교체 직후 피격 회피 및 짧은 온필드 유지 권장',
    });
  }

  // Final ER status evaluation
  // 일반 공명자는 실전 피격·입자 변수를 감안해 기준 대비 -5% 이내를 유효 허용 범위로 인정.
  // 단, 브렌트 250%는 [파도에 맞선 용기] 5세트(+30%) 발동 하한선(하드컷)이므로 예외 없이 엄격 유지.
  const ER_TOLERANCE_PCT = 5;
  let erStatus: EvaluatedMemberSpec['erStatus'] = 'ok';
  let erDeficit = 0;
  let needsBatteryStep = false;

  if (parsed.exempt) {
    erStatus = 'exempt';
    badges.push({
      tone: 'info',
      label: '궁통 0 (공효 불필요)',
      detail: '공명 에너지 소모 0 특수 구조로 ER 경고 제외',
    });
  } else if (resonator.investmentTier === 'minimal_investment') {
    erStatus = 'minimal';
  } else if (parsed.flexible || effectiveTarget === null) {
    erStatus = 'flexible';
  } else if (resonator.name === '브렌트' && spec.erPercent < 250) {
    erStatus = 'warn';
    erDeficit = Number((250 - spec.erPercent).toFixed(1));
    needsBatteryStep = true;
    badges.unshift({
      tone: 'danger',
      label: `공효 -${erDeficit}% (250% 미달!)`,
      detail: '[파도에 맞선 용기] 5세트(+30%) 미발동! 공효 250~280% 하드컷 필수',
    });
  } else if (spec.erPercent < effectiveTarget - ER_TOLERANCE_PCT) {
    erStatus = 'warn';
    erDeficit = Number((effectiveTarget - spec.erPercent).toFixed(1));
    needsBatteryStep = true;
    badges.unshift({
      tone: 'danger',
      label: `공효 -${erDeficit}% 부족 (기준 ${effectiveTarget}%)`,
      detail: `허용 범위(${effectiveTarget - ER_TOLERANCE_PCT}%~) 미만 → E 1회 / 평타 추가 수급(배터리) 스텝 삽입`,
    });
  } else if (spec.erPercent < effectiveTarget) {
    erStatus = 'ok';
    erDeficit = Number((effectiveTarget - spec.erPercent).toFixed(1));
    needsBatteryStep = false;
    badges.unshift({
      tone: 'ok',
      label: `공효 허용 범위 (${spec.erPercent}% / 기준 ${effectiveTarget}%)`,
      detail:
        resonator.name === '파수인'
          ? `기준 대비 -${erDeficit}% (유효 허용 -5% 이내 · 전투 250% 풀버프까지 소폭 부족)`
          : `기준 대비 -${erDeficit}% (유효 허용 -5% 이내 — 실전 1사이클 회전 가능)`,
    });
  } else {
    erStatus = 'ok';
    badges.unshift({
      tone: 'ok',
      label: `공효 충족 (${spec.erPercent}% / 기준 ${effectiveTarget}%)`,
      detail: '이잘키표 공명효율 기준 충족 — 표준/고속 사이클 유지 가능',
    });
  }

  return {
    resonatorName: resonator.name,
    erStatus,
    effectiveErTarget: effectiveTarget,
    erDeficit,
    badges,
    useVerinaFastModule,
    needsBatteryStep,
  };
}

function buildDefaultOpeningSteps(loopSteps: RotationStep[]): RotationStep[] {
  return loopSteps.map((step, idx) => {
    const openingActions = step.actions.map((act, actIdx) => {
      if (idx === 0 && actIdx === 0 && act.startsWith('변주')) {
        return '교대(예열 시작)';
      }
      return act;
    });
    return {
      ...step,
      actions: openingActions,
      note: idx === 0 ? `[오프닝 예열] 협주 0 시작 — ${step.note}` : step.note,
    };
  });
}

function applyEvaluationToSteps(
  steps: RotationStep[],
  evalMap: Record<string, EvaluatedMemberSpec>,
  specsByName: Record<string, UserResonatorSpec>,
  phase: CyclePhase,
): ResolvedRotationStep[] {
  const verinaFast = ROTATIONS_DB.supportModules.find(
    (m) => m.id === 'verina_s2_variation',
  );

  return steps.map((step) => {
    const evaluation = evalMap[step.resonator];
    const sequence = specsByName[step.resonator]?.sequence ?? 0;
    const originalActions = [...step.actions];
    let actions = [...step.actions];
    let estimatedSec = step.estimatedSec;
    let note = step.note;
    let shortcutApplied: string | undefined;
    let batteryInserted = false;

    if (evaluation?.useVerinaFastModule && verinaFast) {
      const targetMatch = originalActions.find((a) => a.startsWith('반주→'));
      actions = verinaFast.actions.map((a) =>
        a === '반주' && targetMatch ? targetMatch : a,
      );
      estimatedSec = verinaFast.estimatedSec;
      note = `[S2+판타지변주 초고속] ${verinaFast.note}`;
      shortcutApplied = '벨리나 S2+판타지변주 (R 생략 2~3초)';
    } else if (sequence > 0) {
      const transformed = applyChainStepTransform({
        resonatorName: step.resonator,
        sequence,
        phase,
        actions,
        estimatedSec,
        note,
      });
      actions = transformed.actions;
      estimatedSec = transformed.estimatedSec;
      note = transformed.note;
      shortcutApplied = transformed.shortcutApplied;
    }

    if (evaluation?.needsBatteryStep) {
      const insertAt = Math.max(1, actions.length - 1);
      actions.splice(insertAt, 0, 'E/평 추가(배터리)');
      estimatedSec = Number((estimatedSec + 1.5).toFixed(1));
      batteryInserted = true;
    }

    return {
      ...step,
      actions,
      originalActions,
      estimatedSec,
      note,
      evaluation,
      batteryInserted,
      shortcutApplied,
    };
  });
}

/**
 * 프리셋이 없는 조합(예: 시그리카·루크·헤르센·청초·갈브레나·여우의 별자리 전자 등) 및
 * 2·3번 슬롯 교체 시에도 원문 정석 콤보를 유지하기 위한 검증 공명자 템플릿.
 */
export const VERIFIED_CHARACTER_TEMPLATES: Record<
  string,
  { actions: string[]; estimatedSec: number; note: string }
> = {
  에이메스: {
    actions: ['변주', '평2', 'E', '평3', 'R1', '강E', '평3', '강E', '평꾹', 'R2', '반주'],
    estimatedSec: 12.5,
    note: '명함(S0) 원문 정석: 동기화율 충전 → R1 → 강E×2 → 평꾹 → R2 (S1 시 평꾹→평2 단축)',
  },
  안나: {
    actions: ['변주', 'E', 'E(변신)', 'R', 'E', '평꾹', 'E', '반주'],
    estimatedSec: 6.0,
    note: '원문 정석: 변주-E-E(변신)-R-E-평꾹-E-반주',
  },
  린네: {
    actions: ['변주', 'R', 'E(스펙트럼 120)', '평꾹(흐르는 빛)', '점프×3', '강E/평(시각적 충격)', 'Q', '반주'],
    estimatedSec: 6.0,
    note: '원문 정석: 변주-R-E-평꾹-점프×3-강E/평-Q-반주',
  },
  시그리카: {
    actions: ['변주', '평3', '평(E)', '평꾹', 'R', 'E', '평2', '평(E)', '평꾹', 'E꾹', '반주'],
    estimatedSec: 11.5,
    note: '원문 정석: 변주-평3-평(E)-평꾹-R-E-평2-평(E)-평꾹-E꾹(마침표 100pt)-반주',
  },
  '루크·헤르센': {
    actions: ['변주', '평4', '강E1', '평4', '강E2', '평4', '강E3', '평', 'R', 'Q', '반주'],
    estimatedSec: 11.5,
    note: '원문 정석: 평4-강E 3회 반복 후 평→R→Q→반주',
  },
  청초: {
    actions: ['변주', '공평3', '평3·4', 'E', '평꾹(선인의 몸)', '평/E', '평꾹(하늘의 정화)', 'R', 'Q', '반주'],
    estimatedSec: 11.0,
    note: '원문 정석: 금심·검운 완충 → 선인의 몸 → 심검의 완충 강공 → 반주',
  },
  갈브레나: {
    actions: ['변주', '강평', 'E', '평2', '강E', 'R', '평4', '회피', '평2', 'Q', '반주'],
    estimatedSec: 11.0,
    note: '원문 정석: 죄의 불꽃 100% → 강E → R → 정화의 불 소모 → Q → 반주',
  },
  경연: {
    actions: ['변주', 'E', '평', '강공(강화×4)', 'R', 'Q', '반주'],
    estimatedSec: 11.0,
    note: '원문 정석: 기(炁) 완충 후 양/음 상태별 강화 강공 4회 소모 → 반주',
  },
  '여우의 별자리': {
    actions: ['변주', '평/E', '평꾹', 'R1', '평/E', 'E', '평', '평꾹', 'R2', 'Q', '반주'],
    estimatedSec: 12.0,
    note: '원문 전자 모드 정석: 변주-평/E-평꾹-R1-평/E-E-평-평꾹-R2-반주',
  },
  루실라: {
    actions: ['변주', 'E꾹', 'R', '평꾹', 'Q(글로모스)', '반주'],
    estimatedSec: 5.5,
    note: '원문 정석: 변주-E꾹-R-평꾹-교대 (궁통/공효 0)',
  },
  구원: {
    actions: ['변주', '평', '평3', '강공×3', 'Q', '반주'],
    estimatedSec: 5.0,
    note: '원문 정석: 변주-평-평3-강공×3-Q-반주 (에코 부스트 + 크피)',
  },
  로코코: {
    actions: ['변주', '평4', 'R', 'E', '낙공×3', 'Q', '반주'],
    estimatedSec: 5.5,
    note: '명함(S0) 원문 정석: 변주-평4-R-E-낙공×3-Q-반주 (1돌 시 평4 생략)',
  },
  산화: {
    actions: ['변주', 'E', 'R', '평꾹(빙결 파쇄)', 'Q', '반주'],
    estimatedSec: 3.0,
    note: '원문 정석(변주-E-R-평꾹-교대) · 일반 공격 +38%(14초) 초고속 협주',
  },
  복링: {
    actions: ['변주', '평4', 'E', '평', '강공', 'R', 'Q', '반주'],
    estimatedSec: 5.0,
    note: '원문 정석: 평4-E-평-강공(소양/소음)-R-교대',
  },
  '방랑자·기류': {
    actions: ['변주', 'E', '공평2', '낙공', '강E', 'R', 'Q', '반주'],
    estimatedSec: 5.0,
    note: '원문 정석: 지상 E-공평2-낙공 반복 → 특수 E 마무리',
  },
  '방랑자·인멸': {
    actions: ['변주', 'E', '강공(다크서지)', 'E', '평3', 'R', 'Q', '평/E', '반주'],
    estimatedSec: 10.5,
    note: '원문 정석: 변주-E-다크서지-E-평3-R-Q-반주',
  },
};

export function synthesizeCustomRotation(members: string[]): PartyRotation {
  const cleanMembers = members.filter((m) => Boolean(RESONATOR_BY_NAME[m])).slice(0, 3);
  // Assign slots: Slot 1 = main DPS (index 0), Slot 2 = sub-DPS (index 1), Slot 3 = support/healer (index 2)
  // Execution order: Slot 3 -> Slot 2 -> Slot 1
  const ordered = [
    { slot: 3 as const, name: cleanMembers[2] },
    { slot: 2 as const, name: cleanMembers[1] },
    { slot: 1 as const, name: cleanMembers[0] },
  ].filter((x): x is { slot: 1 | 2 | 3; name: string } => Boolean(x.name));

  const loopSteps: RotationStep[] = ordered.map((item, idx) => {
    const nextName = ordered[(idx + 1) % ordered.length]?.name;
    const mod = ROTATIONS_DB.supportModules.find(
      (m) => m.resonator === item.name && m.id.endsWith('_std'),
    );
    const verifiedTpl = VERIFIED_CHARACTER_TEMPLATES[item.name];
    const res = RESONATOR_BY_NAME[item.name];
    const comboInfo = ROTATIONS_DB.characterCombos[item.name];

    let actions: string[];
    let estimatedSec = item.slot === 1 ? 11.0 : 5.0;
    let note = res?.outroSkill
      ? `반주(${res.outroSkill.name}): ${res.outroSkill.desc.slice(0, 58)}`
      : comboInfo?.summary?.slice(0, 60) || '커스텀 조합 기본 사이클';

    if (mod) {
      actions = mod.actions.map((a) =>
        a === '반주' && nextName ? `반주→${nextName}` : a,
      );
      estimatedSec = mod.estimatedSec;
      note = mod.note;
    } else if (verifiedTpl) {
      actions = verifiedTpl.actions.map((a) =>
        a === '반주' && nextName ? `반주→${nextName}` : a,
      );
      estimatedSec = verifiedTpl.estimatedSec;
      note = verifiedTpl.note;
    } else if (item.slot === 1) {
      actions = ['변주', 'E', '회로/강공', 'R', 'Q', nextName ? `반주→${nextName}` : '반주'];
    } else {
      actions = ['변주', 'E', '평/회로', 'R', 'Q', nextName ? `반주→${nextName}` : '반주'];
    }

    return {
      slot: item.slot,
      resonator: item.name,
      actions,
      estimatedSec,
      note,
    };
  });

  return {
    id: `custom_${cleanMembers.join('_')}`,
    partyId: null,
    name: `${cleanMembers.join(' + ')} (자동 조합)`,
    archetype: '커스텀 3-2-1',
    members: cleanMembers,
    durationSource: 'estimated_default',
    openingNote:
      '자동 생성된 3-2-1 기본 사이클입니다. [사이클 편집기]에서 본인 손맛에 맞게 키 배치를 자유롭게 수정할 수 있습니다.',
    loopSteps,
    warnings: [],
    isCustom: true,
  };
}

/**
 * 변주 없이 1사이클을 시작하는 3번 서포터의 오프닝 예열(회로 게이지 충전 등) 콤보 템플릿.
 * 단일 사이클 파티에서 [시작 3 / 슬롯 3 / 슬롯 2 / 슬롯 1] 4행으로 표시된다.
 */
const SLOT3_STARTER_TEMPLATES: Record<
  string,
  { actions: string[]; estimatedSec: number; note: string }
> = {
  모니에: {
    actions: ['교대', '평3', '강공(광역관측)', 'E', '평꾹(반전)', 'R', 'Q', '반주'],
    estimatedSec: 6.5,
    note: '1사이클 시작(회로 게이지 0): 평3으로 게이지 충전 → 강공(광역 관측 모드 진입) → E → 평꾹(반전) → R → Q → 반주',
  },
  파수인: {
    actions: ['교대', '평4', '강공', 'E', '평4', '강공', 'R', 'Q', '반주'],
    estimatedSec: 6.5,
    note: '1사이클 시작(변주 없음): 평4·강공 2회로 협주 충전 후 해방 → 에코 → 반주',
  },
  벨리나: {
    actions: ['교대', '평3', 'E', '점프', '공평2', 'R', 'Q', '반주'],
    estimatedSec: 5.0,
    note: '1사이클 시작(변주 없음): 평3으로 광합성 확보 후 E → 공중 평타 → 해방 → 반주',
  },
  릴리: {
    actions: ['교대', '평/E', '평꾹(자동 특수강공)', 'R(꿈의 안식처)', 'Q', '반주'],
    estimatedSec: 5.5,
    note: '1사이클 시작(변주 없음): 평/E로 게이지 충전 → 특수강공 → 해방 → 반주',
  },
  수수: {
    actions: ['교대', 'E', '평4', 'R', 'Q', '반주'],
    estimatedSec: 5.5,
    note: '1사이클 시작(변주 없음): E → 평4 → 해방 → 에코 → 반주',
  },
};

function buildSlot3StarterStep(
  loopSteps: ResolvedRotationStep[],
  evalMap: Record<string, EvaluatedMemberSpec>,
  specsByName: Record<string, UserResonatorSpec>,
): ResolvedRotationStep | undefined {
  if (loopSteps.length !== 3) return undefined;
  const slot3Step = loopSteps.find((s) => s.slot === 3);
  const slot2Step = loopSteps.find((s) => s.slot === 2);
  if (!slot3Step || !slot2Step) return undefined;

  const tpl = SLOT3_STARTER_TEMPLATES[slot3Step.resonator];
  if (!tpl) return undefined;

  const nextTarget = slot2Step.resonator;
  const rawActions = tpl.actions.map((a) =>
    a === '반주' ? `반주→${nextTarget}` : a,
  );
  const rawStep: RotationStep = {
    slot: 3,
    resonator: slot3Step.resonator,
    actions: rawActions,
    estimatedSec: tpl.estimatedSec,
    note: tpl.note,
  };
  const [resolved] = applyEvaluationToSteps([rawStep], evalMap, specsByName, 'opening');
  if (!resolved) return undefined;
  return {
    ...resolved,
    isStarter: true,
  };
}

export function buildResolvedRotation(
  rotation: PartyRotation,
  specsByName: Record<string, UserResonatorSpec>,
): ResolvedRotation {
  const evalMap: Record<string, EvaluatedMemberSpec> = {};
  for (const name of rotation.members) {
    const res = RESONATOR_BY_NAME[name];
    if (res) {
      evalMap[name] = evaluateMemberSpec(res, specsByName[name], rotation.members);
    }
  }

  // Also cover any resonator appearing inside steps
  for (const st of [...(rotation.openingSteps ?? []), ...rotation.loopSteps]) {
    if (!evalMap[st.resonator] && RESONATOR_BY_NAME[st.resonator]) {
      evalMap[st.resonator] = evaluateMemberSpec(
        RESONATOR_BY_NAME[st.resonator],
        specsByName[st.resonator],
        rotation.members,
      );
    }
  }

  const hasExplicitOpening = Boolean(
    rotation.openingSteps && rotation.openingSteps.length > 0,
  );
  const rawOpening = hasExplicitOpening
    ? rotation.openingSteps!
    : buildDefaultOpeningSteps(rotation.loopSteps);

  const openingSteps = applyEvaluationToSteps(rawOpening, evalMap, specsByName, 'opening');
  const loopSteps = applyEvaluationToSteps(rotation.loopSteps, evalMap, specsByName, 'loop');

  const hasOpeningOnlyChainDiff = openingSteps.some(
    (s, idx) =>
      Boolean(s.shortcutApplied) &&
      s.shortcutApplied !== loopSteps[idx]?.shortcutApplied,
  );
  const hasDistinctOpening = hasExplicitOpening || hasOpeningOnlyChainDiff;

  // Check outro swap order warning (14~16s sub-DPS outro should hand off to slot 1)
  const dynamicWarnings = [...rotation.warnings];
  const slot2Step = loopSteps.find((s) => s.slot === 2);
  if (slot2Step) {
    const outroDesc = RESONATOR_BY_NAME[slot2Step.resonator]?.outroSkill?.desc ?? '';
    if (
      outroDesc.includes('즉시 종료') &&
      !dynamicWarnings.some((w) => w.includes(slot2Step.resonator))
    ) {
      dynamicWarnings.push(
        `${slot2Step.resonator} 반주는 조기 교대 시 즉시 해제됩니다 — 슬롯 1 메인 딜러 직결 유지`,
      );
    }
  }

  const starterStep = !hasDistinctOpening
    ? buildSlot3StarterStep(loopSteps, evalMap, specsByName)
    : undefined;

  return {
    id: rotation.id,
    name: rotation.name,
    archetype: rotation.archetype,
    members: rotation.members,
    openingNote: rotation.openingNote,
    memo: rotation.memo,
    hasDistinctOpening,
    starterStep,
    openingSteps,
    loopSteps,
    warnings: dynamicWarnings,
    memberEvaluations: evalMap,
  };
}

export type PartySortMode = 'latest' | 'owned';

export function recommendPartiesByRoster(
  parties: PartyPreset[],
  specsByName: Record<string, UserResonatorSpec>,
  rotations: PartyRotation[],
  sortBy: PartySortMode = 'latest',
): RecommendedPartyItem[] {
  const rotByPartyId = new Map<string, string>();
  for (const rot of rotations) {
    if (rot.partyId) {
      rotByPartyId.set(rot.partyId, rot.id);
    }
  }

  const items: RecommendedPartyItem[] = parties.map((party) => {
    const missingMembers = party.members.filter((m) => !specsByName[m]?.owned);
    const ownedCount = party.members.length - missingMembers.length;
    const ownedAlternatives = party.alternatives.filter(
      (alt) => Boolean(specsByName[alt]?.owned),
    );
    return {
      party,
      ownedCount,
      missingMembers,
      ownedAlternatives,
      rotationId: rotByPartyId.get(party.id) ?? null,
    };
  });

  items.sort((a, b) => {
    const ra = getPartyReleaseScore(a.party.members);
    const rb = getPartyReleaseScore(b.party.members);

    if (sortBy === 'owned') {
      if (b.ownedCount !== a.ownedCount) return b.ownedCount - a.ownedCount;
      if (rb.maxOrder !== ra.maxOrder) return rb.maxOrder - ra.maxOrder;
      if (rb.avgOrder !== ra.avgOrder) return rb.avgOrder - ra.avgOrder;
      return b.party.sources.length - a.party.sources.length;
    }

    // Default: 'latest' (최신 출시 공명자 포함 파티 우선)
    if (rb.maxOrder !== ra.maxOrder) return rb.maxOrder - ra.maxOrder;
    if (rb.avgOrder !== ra.avgOrder) return rb.avgOrder - ra.avgOrder;
    if (b.ownedCount !== a.ownedCount) return b.ownedCount - a.ownedCount;
    return b.party.sources.length - a.party.sources.length;
  });

  return items;
}
