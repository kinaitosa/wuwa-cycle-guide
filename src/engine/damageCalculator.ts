import {
  COMBAT_STATS_BY_NAME,
  ECHO_SETS,
  RESONATOR_BY_NAME,
  WEAPON_BY_NAME,
} from '../data';
import { createEmptyEchoOcrStats } from './echoOcrParser';
import type {
  CombatSkillEntry,
  CombatStatProfile,
  EchoOcrStats,
  UserResonatorSpec,
} from '../types/domain';

export interface DamageCalcEnv {
  enemyLevel: number;       // 기본 90 (역경의 탑 중앙 100 선택 가능)
  enemyResPct: number;      // 기본 10 (%)
  includePartyBuffs: boolean;
  cycleDurationSec: number; // 현재 활성 사이클 예상 총 시간(초)
}

export interface AggregatedStats {
  baseHp: number;
  baseAtk: number;
  baseDef: number;
  weaponAtk: number;
  finalHp: number;
  finalAtk: number;
  finalDef: number;
  critRatePct: number;
  critDmgPct: number;
  erPct: number;
  elementDmgPct: number;
  typeDmgBonus: Record<string, number>;
  deepenByType: Record<string, number>;
  allDeepenPct: number;
  defIgnorePct: number;
  defIgnoreByType: Record<string, number>;
  resShredPct: number;
  resShredByType: Record<string, number>;
  appliedBuffNotes: string[];
}

export interface SkillDamageRow {
  skill: CombatSkillEntry;
  isSignature: boolean;
  soloNonCrit: number;
  soloCrit: number;
  soloExpected: number;
  buffedNonCrit: number;
  buffedCrit: number;
  buffedExpected: number;
}

export interface DamageCalculationResult {
  resonatorName: string;
  profile: CombatStatProfile;
  dealerStyleLabel: string;
  soloStats: AggregatedStats;
  buffedStats: AggregatedStats;
  signatureSkill: SkillDamageRow | null;
  skillRows: SkillDamageRow[];
  soloCycleTotal: number;
  buffedCycleTotal: number;
  soloDps: number;
  buffedDps: number;
  defMultiplierSolo: number;
  defMultiplierBuffed: number;
  resMultiplierSolo: number;
  resMultiplierBuffed: number;
}

export interface ObservedDamageDiagnosis {
  ratioPct: number;
  status: 'optimal' | 'partial' | 'missing_buffs';
  headline: string;
  detail: string;
}

function interpolateBaseStats(
  profile: CombatStatProfile,
  level: number,
): { hp: number; atk: number; def: number } {
  const clamped = Math.max(1, Math.min(90, level || 90));
  const anchors = [1, 50, 70, 80, 90];
  const exact = profile.baseStatsByLevel[String(clamped)];
  if (exact) return exact;

  let lo = 1;
  let hi = 90;
  for (let i = 0; i < anchors.length - 1; i++) {
    if (clamped >= anchors[i] && clamped <= anchors[i + 1]) {
      lo = anchors[i];
      hi = anchors[i + 1];
      break;
    }
  }
  const sLo = profile.baseStatsByLevel[String(lo)] ?? { hp: 1000, atk: 50, def: 100 };
  const sHi = profile.baseStatsByLevel[String(hi)] ?? { hp: 11000, atk: 420, def: 1100 };
  const t = hi === lo ? 1 : (clamped - lo) / (hi - lo);
  return {
    hp: Math.round(sLo.hp + (sHi.hp - sLo.hp) * t),
    atk: Number((sLo.atk + (sHi.atk - sLo.atk) * t).toFixed(1)),
    def: Number((sLo.def + (sHi.def - sLo.def) * t).toFixed(1)),
  };
}

function parsePctNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const m = raw.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 0;
}

function emptyTypeMap(): Record<string, number> {
  return {
    '일반 공격': 0,
    강공격: 0,
    '공명 스킬': 0,
    '공명 해방': 0,
    '에코 어빌리티': 0,
  };
}

function parseRankStr(raw: string, rank: number): number {
  const parts = raw
    .split('/')
    .map((p) => Number(p.replace(/[^\d.]/g, '')))
    .filter((n) => Number.isFinite(n));
  if (parts.length === 0) return 0;
  const idx = Math.min(parts.length - 1, Math.max(0, rank - 1));
  return parts[idx];
}

function parseRankValue(text: string, pattern: RegExp, rank: number): number {
  const m = text.match(pattern);
  if (!m || !m[1]) return 0;
  return parseRankStr(m[1], rank);
}

function splitKoreanSentences(text: string): string[] {
  return text.split(/(?<!\d)[.。](?!\d)\s*/).filter((s) => Boolean(s.trim()));
}

/**
 * 한 문장 내에 "최대 N스택" 표기가 있으면 해당 스택 배수를 곱하고,
 * 여러 문장에서 같은 스탯이 각각 증가(예: 태평성대 24%+24%, 날카로운 봄 10%×3 + 40%)하면 모두 합산한다.
 */
function sumSentenceRankMatches(text: string, pattern: RegExp, rank: number): number {
  const sentences = splitKoreanSentences(text);
  let total = 0;
  for (const s of sentences) {
    const m = s.match(pattern);
    if (!m || !m[1]) continue;
    const val = parseRankStr(m[1], rank);
    if (val <= 0) continue;
    const stackMatch = s.match(/최대\s*(\d+)\s*스택/);
    const stacks = stackMatch ? Math.max(1, Number(stackMatch[1])) : 1;
    total += val * stacks;
  }
  return Number(total.toFixed(2));
}

function parseWeaponPassives(
  weaponName: string,
  weaponRank: number,
  targetElement: string,
) {
  const weapon = weaponName ? WEAPON_BY_NAME[weaponName] : undefined;
  const out = {
    weaponAtk: weapon?.lv90Atk ?? 0,
    atkPct: 0,
    hpPct: 0,
    defPct: 0,
    critRatePct: 0,
    critDmgPct: 0,
    erPct: 0,
    elementDmgPct: 0,
    allDeepenPct: 0,
    defIgnorePct: 0,
    defIgnoreByType: emptyTypeMap(),
    resShredPct: 0,
    resShredByType: emptyTypeMap(),
    typeBonus: emptyTypeMap(),
    deepenByType: emptyTypeMap(),
    note: '',
  };
  if (!weapon) return out;

  // Substat
  const subVal = parsePctNumber(weapon.substatValue);
  if (weapon.substatType.includes('크리티컬 피해')) out.critDmgPct += subVal;
  else if (weapon.substatType.includes('크리티컬')) out.critRatePct += subVal;
  else if (weapon.substatType.includes('공격력')) out.atkPct += subVal;
  else if (weapon.substatType.includes('공명 효율')) out.erPct += subVal;
  else if (weapon.substatType.includes('HP')) out.hpPct += subVal;
  else if (weapon.substatType.includes('방어력')) out.defPct += subVal;

  // Passive skill text (clean markdown)
  const desc = (weapon.skillDesc || '').replace(/\*\*/g, '');
  const erPass = parseRankValue(desc, /공명\s*효율(?:이|을)?\s*([\d./%]+)\s*증가/, weaponRank);
  if (erPass > 0) out.erPct += erPass;

  // 공격력% (교체 캐릭터/파티원 버프 문장 제외, 본인 스택 반영)
  const selfDesc = splitKoreanSentences(desc)
    .filter((s) => !s.includes('교체 캐릭터') && !s.includes('근처 파티') && !s.includes('등장 캐릭터의'))
    .join('. ');

  out.atkPct += sumSentenceRankMatches(selfDesc, /공격력이\s*([\d./%]+)\s*증가/, weaponRank);
  out.hpPct += sumSentenceRankMatches(selfDesc, /HP가\s*([\d./%]+)\s*증가/, weaponRank);
  out.critRatePct += sumSentenceRankMatches(selfDesc, /크리티컬이\s*([\d./%]+)\s*증가/, weaponRank);

  // 전체 속성 / 파티 피해 보너스 (예: 악몽의 욕망 파티 피해 24~48% 증가)
  out.elementDmgPct += sumSentenceRankMatches(
    desc,
    /(?:모든\s*속성|전체\s*속성)\s*피해\s*보너스가\s*([\d./%]+)\s*증가/,
    weaponRank,
  );
  const partyAllDmg = parseRankValue(
    desc,
    /파티\s*내\s*캐릭터가\s*입히는\s*피해를\s*([\d./%]+)\s*증가/,
    weaponRank,
  );
  if (partyAllDmg > 0) out.elementDmgPct += partyAllDmg;

  // 단일 속성 피해 보너스 (예: 악몽의 욕망 용융 피해 보너스 24~48%)
  const elemRegex = new RegExp(`${targetElement}\\s*피해\\s*보너스를?\\s*([\\d./%]+)`);
  out.elementDmgPct += sumSentenceRankMatches(desc, elemRegex, weaponRank);

  // 스킬 유형별 피해 보너스 (스택 및 다중 문장 합산)
  out.typeBonus['공명 해방'] += sumSentenceRankMatches(
    desc,
    /공명\s*해방\s*피해(?:가|를|\s*보너스가|\s*보너스를)?\s*([\d./%]+)\s*증가/,
    weaponRank,
  );
  out.typeBonus['공명 스킬'] += sumSentenceRankMatches(
    desc,
    /공명\s*스킬\s*피해(?:가|를|\s*보너스가|\s*보너스를)?\s*([\d./%]+)\s*증가/,
    weaponRank,
  );
  out.typeBonus['일반 공격'] += sumSentenceRankMatches(
    desc,
    /일반\s*공격\s*피해(?:가|를|\s*보너스가|\s*보너스를)?\s*([\d./%]+)\s*증가/,
    weaponRank,
  );
  out.typeBonus['강공격'] += sumSentenceRankMatches(
    desc,
    /강공격\s*피해(?:가|를|\s*보너스가|\s*보너스를)?\s*([\d./%]+)\s*증가/,
    weaponRank,
  );

  // 피해 부스트(Deepen) — 전체/속성/스킬 유형별
  const allBoost = parseRankValue(
    desc,
    /목표에게\s*입히는\s*피해가\s*([\d./%]+)\s*부스트/,
    weaponRank,
  );
  if (allBoost > 0) out.allDeepenPct += allBoost;

  const elemBoostRegex = new RegExp(`${targetElement}\\s*피해가\\s*([\\d./%]+)\\s*부스트`);
  const elemBoost = parseRankValue(desc, elemBoostRegex, weaponRank);
  if (elemBoost > 0) out.allDeepenPct += elemBoost;

  const echoBoost = parseRankValue(desc, /에코\s*어빌리티\s*피해가\s*([\d./%]+)\s*부스트/, weaponRank);
  if (echoBoost > 0) out.deepenByType['에코 어빌리티'] += echoBoost;
  const skillBoost = parseRankValue(desc, /공명\s*스킬\s*피해가\s*([\d./%]+)\s*부스트/, weaponRank);
  if (skillBoost > 0) out.deepenByType['공명 스킬'] += skillBoost;
  const heavyBoost = parseRankValue(desc, /강공격\s*피해가\s*([\d./%]+)\s*부스트/, weaponRank);
  if (heavyBoost > 0) out.deepenByType['강공격'] += heavyBoost;
  const basicBoost = parseRankValue(desc, /일반\s*공격\s*피해가\s*([\d./%]+)\s*부스트/, weaponRank);
  if (basicBoost > 0) out.deepenByType['일반 공격'] += basicBoost;
  const libBoost = parseRankValue(desc, /공명\s*해방\s*피해가\s*([\d./%]+)\s*부스트/, weaponRank);
  if (libBoost > 0) out.deepenByType['공명 해방'] += libBoost;

  // 방어력 무시 (스킬 유형 한정 vs 전체 적용 정확 분리 + 스택 반영)
  const sentences = splitKoreanSentences(desc);
  for (let i = 0; i < sentences.length; i += 1) {
    const s = sentences[i];
    const mDef =
      s.match(/목표의\s*([\d./%]+)\s*방어력(?:을|과)/) ??
      s.match(/방어력을\s*([\d./%]+)\s*무시/);
    if (mDef && mDef[1]) {
      let val = parseRankStr(mDef[1], weaponRank);
      const nextS = sentences[i + 1] ?? '';
      const stackM = s.match(/최대\s*(\d+)\s*스택/) ?? nextS.match(/최대\s*(\d+)\s*스택/);
      if (stackM && (s.includes('실드를 획득') || nextS.includes('0.5초마다'))) {
        val *= Number(stackM[1]);
      }
      if (s.includes('공명 해방 피해는')) out.defIgnoreByType['공명 해방'] += val;
      else if (s.includes('강공격 피해는')) out.defIgnoreByType['강공격'] += val;
      else if (s.includes('공명 스킬 피해는')) out.defIgnoreByType['공명 스킬'] += val;
      else if (s.includes('일반 공격 피해는')) out.defIgnoreByType['일반 공격'] += val;
      else out.defIgnorePct += val;
    }

    // 속성 저항 무시 ("10%의 용융 저항을 무시" / "10% 전도 피해 저항을 무시")
    const resRegex = new RegExp(
      `([\\d./%]+)\\s*(?:의\\s*)?${targetElement}(?:\\s*피해)?\\s*저항을\\s*무시`,
    );
    const mRes = s.match(resRegex);
    if (mRes && mRes[1]) {
      const val = parseRankStr(mRes[1], weaponRank);
      if (s.includes('공명 해방 피해는')) out.resShredByType['공명 해방'] += val;
      else if (s.includes('공명 스킬 피해는')) out.resShredByType['공명 스킬'] += val;
      else if (s.includes('강공격 피해는')) out.resShredByType['강공격'] += val;
      else out.resShredPct += val;
    }
  }

  const maxDefIg = Math.max(out.defIgnorePct, ...Object.values(out.defIgnoreByType));
  const maxResIg = Math.max(out.resShredPct, ...Object.values(out.resShredByType));
  const maxBoost = Math.max(out.allDeepenPct, ...Object.values(out.deepenByType));
  const extraTags: string[] = [];
  if (maxDefIg > 0) extraTags.push(`방무 ${Number(maxDefIg.toFixed(1))}%`);
  if (maxResIg > 0) extraTags.push(`저항무시 ${Number(maxResIg.toFixed(1))}%`);
  if (maxBoost > 0) extraTags.push(`부스트 +${Number(maxBoost.toFixed(1))}%`);
  out.note = `${weapon.name} R${weaponRank} (기초공 ${weapon.lv90Atk}, ${weapon.substatType} ${weapon.substatValue}${extraTags.length ? ` · ${extraTags.join(', ')}` : ''})`;
  return out;
}

function getMainEchoSelfBonus(
  mainEcho: string | undefined,
  resonatorName: string,
  element: string,
) {
  const out = {
    elementDmgPct: 0,
    typeBonus: emptyTypeMap(),
    note: '',
  };
  if (!mainEcho || mainEcho === '없음 / 일반') return out;

  if (mainEcho.includes('시길룸')) {
    if (element === '용융') out.elementDmgPct += 12;
    if (resonatorName === '에이메스') out.typeBonus['공명 해방'] += 12;
    out.note = '메인 에코 [시길룸] 상시 보너스 반영';
  } else if (mainEcho.includes('악몽 · 헤카테')) {
    if (element === '인멸') out.elementDmgPct += 12;
    out.typeBonus['에코 어빌리티'] += 20;
    out.note = '메인 에코 [악몽 · 헤카테] 상시 보너스 반영';
  } else if (mainEcho.includes('플뢰르 드 리스')) {
    if (element === '기류') out.elementDmgPct += resonatorName === '카르티시아' ? 20 : 10;
    out.note = '메인 에코 [플뢰르 드 리스] 상시 보너스 반영';
  } else if (mainEcho.includes('거짓의 신왕')) {
    if (element === '전도') out.elementDmgPct += 12;
    out.typeBonus['강공격'] += 12;
    out.note = '메인 에코 [거짓의 신왕] 상시 보너스 반영';
  } else if (mainEcho.includes('코로사우루스')) {
    if (element === '용융') out.elementDmgPct += 12;
    out.typeBonus['에코 어빌리티'] += 20;
    out.note = '메인 에코 [코로사우루스] 상시 보너스 반영';
  } else if (mainEcho.includes('트윈 노바·블레이드')) {
    if (element === '회절') out.elementDmgPct += 12;
    out.typeBonus['일반 공격'] += 12;
    out.note = '메인 에코 [트윈 노바·블레이드] 상시 보너스 반영';
  } else if (mainEcho.includes('악몽 · 지옥불 기사')) {
    if (element === '용융') out.elementDmgPct += 12;
    out.typeBonus['공명 스킬'] += 12;
    out.note = '메인 에코 [악몽 · 지옥불 기사] 상시 보너스 반영';
  } else if (mainEcho.includes('악몽 · 크라운리스')) {
    if (element === '인멸') out.elementDmgPct += 12;
    out.typeBonus['일반 공격'] += 12;
    out.note = '메인 에코 [악몽 · 크라운리스] 상시 보너스 반영';
  } else if (mainEcho.includes('악몽 · 폭주의 고릴라')) {
    if (element === '기류') out.elementDmgPct += 12;
    out.typeBonus['강공격'] += 12;
    out.note = '메인 에코 [악몽 · 폭주의 고릴라] 상시 보너스 반영';
  } else if (mainEcho.includes('악몽 · 천둥의 비늘')) {
    if (element === '전도') out.elementDmgPct += 12;
    out.typeBonus['강공격'] += 12;
    out.note = '메인 에코 [악몽 · 천둥의 비늘] 상시 보너스 반영';
  } else if (mainEcho.includes('악몽 · 뇌운의 비늘')) {
    if (element === '전도') out.elementDmgPct += 12;
    out.typeBonus['공명 스킬'] += 12;
    out.note = '메인 에코 [악몽 · 뇌운의 비늘] 상시 보너스 반영';
  }
  return out;
}

function parseEchoSetSelfBonus(echoSetName: string, element: string, effectiveErPct: number) {
  const out = {
    atkPct: 0,
    hpPct: 0,
    erPct: 0,
    critRatePct: 0,
    critDmgPct: 0,
    elementDmgPct: 0,
    typeBonus: emptyTypeMap(),
    note: '',
  };
  if (!echoSetName) return out;
  const es = ECHO_SETS.find((e) => e.name === echoSetName);
  if (!es) return out;

  const one = es.effects['1set'] ?? '';
  const two = es.effects['2set'] ?? '';
  const three = es.effects['3set'] ?? '';
  const five = es.effects['5set'] ?? '';

  // 2-set bonuses (정확한 스탯 분류: 치료 효과/HP/공스/공효/속성 구분)
  const twoNum = parsePctNumber(two);
  if (two.includes('공격력')) out.atkPct += twoNum;
  else if (two.includes('HP')) out.hpPct += twoNum;
  else if (two.includes('공명 효율')) out.erPct += twoNum;
  else if (two.includes('공명 스킬 피해')) out.typeBonus['공명 스킬'] += twoNum;
  else if (two.includes('치료 효과')) {
    // non-damage stat
  } else if (two.includes(element)) {
    out.elementDmgPct += twoNum;
  }

  // 1-set & 3-set & 5-set exact combat bonuses
  switch (es.name) {
    case '꿈을 깨뜨리는 망령의 악몽': // 1set
      out.typeBonus['일반 공격'] += 35;
      out.typeBonus['강공격'] += 35;
      break;
    case '뒤틀린 피안의 꿈': // 3set (플로로)
      out.critRatePct += 20;
      out.typeBonus['에코 어빌리티'] += 35;
      break;
    case '영광의 칼날로 만들어진 왕관': // 3set (아우구스타: 공6%×5, 크피4%×5)
      out.atkPct += 30;
      out.critDmgPct += 20;
      break;
    case '만물의 숨결에 비롯된 울림': // 3set (구원: 강공30% + 에코4%×4)
      out.typeBonus['강공격'] += 30;
      out.typeBonus['에코 어빌리티'] += 16;
      break;
    case '불타는 깃털을 펼친 사냥꾼의 그림자': // 3set (갈브레나)
      out.critRatePct += 20;
      if (element === '용융') out.elementDmgPct += 16;
      break;
    case '운명을 붕괴시키는 현': // 3set (치사)
      out.atkPct += 20;
      out.typeBonus['공명 해방'] += 30;
      break;
    case '야밤의 서리': // 5set: 10%×3
      if (element === '응결') out.elementDmgPct += 30;
      break;
    case '솟구치는 용암':
      if (element === '용융') out.elementDmgPct += 30;
      break;
    case '울려퍼지는 뇌음': // 15%×2
      if (element === '전도') out.elementDmgPct += 30;
      break;
    case '스쳐가는 바람':
      if (element === '기류') out.elementDmgPct += 30;
      break;
    case '빛나는 별':
      if (element === '회절') out.elementDmgPct += 30;
      break;
    case '빛을 삼키는 해': // 7.5%×4
      if (element === '인멸') out.elementDmgPct += 30;
      break;
    case '끊임없는 잔향': // 공5%×4
      out.atkPct += 20;
      break;
    case '냉철한 결단': // 응결 22.5% + 공스 18%×2
      if (element === '응결') out.elementDmgPct += 22.5;
      out.typeBonus['공명 스킬'] += 36;
      break;
    case '영원의 광채':
      out.critRatePct += 20;
      if (element === '회절') out.elementDmgPct += 15;
      break;
    case '파도에 맞선 용기':
      out.atkPct += 15;
      if (effectiveErPct >= 250) out.elementDmgPct += 30;
      break;
    case '끝없는 하늘':
      if (element === '기류') out.elementDmgPct += 30;
      break;
    case '영광이 깃든 바람':
      out.critRatePct += 10;
      if (element === '기류') out.elementDmgPct += 30;
      break;
    case '울부짖는 늑대의 불꽃':
      if (element === '용융') out.elementDmgPct += 15;
      out.typeBonus['공명 해방'] += 20;
      break;
    case '흐르는 금빛 속 진리의 답':
      if (element === '회절') out.elementDmgPct += 30;
      out.typeBonus['일반 공격'] += 40;
      break;
    case '긴 여정을 떠나는 별':
      out.critRatePct += 20;
      if (element === '용융') out.elementDmgPct += 20;
      break;
    case '오색찬란한 거품':
      if (element === '용융') out.elementDmgPct += 10;
      break;
    case '함의의 소리를 따라':
      out.critRatePct += 20;
      if (element === '기류') out.elementDmgPct += 15;
      break;
    case '소리 없이 내려앉은 기도의 눈':
      if (element === '응결') out.elementDmgPct += 10;
      out.critRatePct += 25;
      break;
    case '내려앉은 깃털의 노래':
      out.critRatePct += 20;
      out.typeBonus['강공격'] += 35;
      break;
    case '악을 씻어내는 마음':
      out.critDmgPct += 20;
      if (element === '기류') out.elementDmgPct += 30;
      break;
    case '황천길을 밝히는 등불': // 크확 5%×4 + 용융 15%
      out.critRatePct += 20;
      if (element === '용융') out.elementDmgPct += 15;
      break;
    case '꿈으로 세상을 비추는 마음':
      out.critRatePct += 15;
      if (element === '전도') out.elementDmgPct += 22.5;
      break;
    case '거울 그림자에 번개가 스치는 찰나':
      if (element === '전도') out.elementDmgPct += 10;
      break;
    default: {
      // Fallback for any future sets
      const text = `${one} ${three} ${five}`;
      if (text.includes('크리티컬') && text.includes('20%')) out.critRatePct += 20;
      if (text.includes(`${element} 피해`) && text.includes('30%')) out.elementDmgPct += 30;
      break;
    }
  }

  const pieceLabel = es.pieces.join('/');
  out.note = `${es.name} (${pieceLabel}세트 전투 발동 반영)`;
  return out;
}

interface PartyBuffTotals {
  atkPct: number;
  flatAtk: number;
  critRatePct: number;
  critDmgPct: number;
  elementDmgPct: number;
  allDeepenPct: number;
  deepenByType: Record<string, number>;
  defIgnorePct: number;
  resShredPct: number;
  notes: string[];
}

function collectPartyBuffs(
  targetName: string,
  targetElement: string,
  partyMembers: string[],
  partyArchetype: string,
  specsByName: Record<string, UserResonatorSpec>,
): PartyBuffTotals {
  const totals: PartyBuffTotals = {
    atkPct: 0,
    flatAtk: 0,
    critRatePct: 0,
    critDmgPct: 0,
    elementDmgPct: 0,
    allDeepenPct: 0,
    deepenByType: {
      '일반 공격': 0,
      강공격: 0,
      '공명 스킬': 0,
      '공명 해방': 0,
      '에코 어빌리티': 0,
    },
    defIgnorePct: 0,
    resShredPct: 0,
    notes: [],
  };

  const allies = partyMembers.filter((m) => m !== targetName);
  for (const ally of allies) {
    const allySpec = specsByName[ally];
    const allySeq = allySpec?.sequence ?? 0;
    const allyEchoSet = allySpec?.echoSet ?? '';
    const allyWeapon = allySpec?.weaponName ?? '';
    const allyWeaponRank = allySpec?.weaponRank ?? 1;

    // 서포터·서브딜러 에코 세트 파티 버프 (장착 세트 기준 정확히 1회만 합산)
    if (allyEchoSet.includes('떠오르는 구름')) {
      totals.atkPct += 22.5;
      totals.notes.push(`${ally} 구름셋 공+22.5%`);
    } else if (allyEchoSet.includes('찬란한 광휘')) {
      totals.atkPct += 15;
      totals.notes.push(`${ally} 광휘셋 공+15%`);
    } else if (allyEchoSet.includes('빛을 쫓는 별의 고리')) {
      totals.atkPct += 25;
      totals.notes.push(`${ally} 별의고리셋 공+25%`);
    } else if (allyEchoSet.includes('추억에 붉게 물든 꽃')) {
      const bonus = partyArchetype.includes('합일') ? 25 : 10;
      totals.atkPct += bonus;
      totals.notes.push(`${ally} 추억꽃셋 공+${bonus}%`);
    } else if (allyEchoSet.includes('욕망의 핏빛 가시관')) {
      totals.atkPct += 40;
      totals.notes.push(`${ally} 가시관셋 공+40%`);
    } else if (allyEchoSet.includes('역광 속 눈부신 서약')) {
      totals.atkPct += 30;
      totals.notes.push(`${ally} 역광서약셋 공+30%`);
    } else if (allyEchoSet.includes('내일을 품은 맹세')) {
      const er = allySpec?.erPercent ?? 250;
      const dmg = Math.min(25, Number((er * 0.1).toFixed(1)));
      totals.elementDmgPct += dmg;
      totals.notes.push(`${ally} 내일맹세셋 전체 피증+${dmg}%`);
    } else if (allyEchoSet.includes('하늘의 합주곡')) {
      totals.atkPct += 20;
      totals.notes.push(`${ally} 합주곡셋 공+20%`);
    } else if (allyEchoSet.includes('어둠의 장막') && targetElement === '인멸') {
      totals.elementDmgPct += 15;
      totals.notes.push(`${ally} 장막셋 인멸+15%`);
    } else if (allyEchoSet.includes('오색찬란한 거품') && targetElement === '용융') {
      totals.elementDmgPct += 25;
      totals.notes.push(`${ally} 거품셋 용융+25%`);
    } else if (allyEchoSet.includes('거울 그림자에 번개가 스치는 찰나') && targetElement === '전도') {
      totals.elementDmgPct += 25;
      totals.notes.push(`${ally} 거울번개셋 전도+25%`);
    } else if (allyEchoSet.includes('울부짖는 늑대의 불꽃') && targetElement === '용융') {
      totals.elementDmgPct += 15;
      totals.notes.push(`${ally} 늑대불꽃셋 용융+15%`);
    } else if (allyEchoSet.includes('끝없는 하늘') && targetElement === '기류') {
      totals.elementDmgPct += 15;
      totals.notes.push(`${ally} 끝없는하늘셋 기류+15%`);
    } else if (allyEchoSet.includes('만물의 숨결에 비롯된 울림')) {
      totals.elementDmgPct += 0;
      totals.notes.push(`${ally} 울림셋 파티 에코피증+16%`);
    }

    // 서포터 전용 무기 파티 버프
    if (allyWeapon === '악몽의 욕망') {
      const dmg = parseRankStr('24/30/36/42/48', allyWeaponRank);
      totals.elementDmgPct += dmg;
      totals.notes.push(`${ally} 악몽의 욕망 R${allyWeaponRank} 파티 피증+${dmg}%`);
    } else if (allyWeapon === '미야오') {
      const atk = parseRankStr('20/25/30/35/40', allyWeaponRank);
      totals.atkPct += atk;
      totals.notes.push(`${ally} 미야오 R${allyWeaponRank} 파티 공+${atk}%`);
    }

    switch (ally) {
      case '파수인':
        totals.allDeepenPct += 15;
        totals.critRatePct += 12.5;
        totals.critDmgPct += 25;
        if (allySeq >= 2) totals.atkPct += 40;
        totals.notes.push(
          allySeq >= 2
            ? '파수인(S2): 전피부+15%, 크확+12.5%, 크피+25%, 공+40%'
            : '파수인: 전피부+15%, 크확+12.5%, 크피+25%',
        );
        break;
      case '모니에':
        totals.allDeepenPct += 25;
        totals.elementDmgPct += 40;
        totals.notes.push('모니에: 전피부+25%, 간섭 피증+40%');
        break;
      case '루시엘':
        totals.allDeepenPct += 25;
        totals.notes.push('루시엘: 반주 전체 피해 부스트 +25%');
        break;
      case '벨리나':
        totals.allDeepenPct += 15;
        totals.atkPct += 20;
        totals.notes.push('벨리나: 전피부+15%, 공+20%');
        break;
      case '안나':
        if (partyArchetype.includes('조화 파동') || partyArchetype === '조화도') {
          totals.allDeepenPct += 40;
          totals.notes.push('안나(파동): 반주 전체 피해 부스트 +40%');
        } else {
          totals.allDeepenPct += 15;
          totals.deepenByType['일반 공격'] += 25;
          totals.notes.push('안나(유지): 반주 전피부+15% + 일반공격+25%');
        }
        break;
      case '린네':
        totals.allDeepenPct += 15;
        totals.deepenByType['공명 해방'] += 25;
        totals.notes.push('린네: 반주 전피부+15% + 공명 해방+25%');
        break;
      case '데니아':
        if (partyArchetype.includes('불꽃')) {
          if (targetElement === '용융') totals.elementDmgPct += 25;
          totals.allDeepenPct += 20;
          totals.notes.push('데니아(불꽃): 용융+25% · 불꽃 부스트');
        } else {
          totals.allDeepenPct += 40;
          totals.notes.push('데니아(밀집): 반주 전체 피해 부스트 +40%');
        }
        break;
      case '절지':
        if (targetElement === '응결') totals.allDeepenPct += 20;
        totals.deepenByType['공명 스킬'] += 25;
        totals.notes.push('절지: 반주 응결+20% + 공명 스킬+25%');
        break;
      case '산화':
        totals.deepenByType['일반 공격'] += 38;
        totals.notes.push('산화: 반주 일반공격 부스트 +38%');
        break;
      case '모르테피':
        totals.deepenByType['강공격'] += 38;
        totals.notes.push('모르테피: 반주 강공격 부스트 +38%');
        break;
      case '로코코':
        if (targetElement === '인멸') totals.allDeepenPct += 20;
        totals.deepenByType['일반 공격'] += 25;
        totals.flatAtk += 200;
        totals.notes.push('로코코: 반주 인멸+20% + 평타+25%, 공+200');
        break;
      case '칸타렐라':
        if (targetElement === '인멸') totals.allDeepenPct += 20;
        totals.deepenByType['공명 스킬'] += 25;
        totals.notes.push('칸타렐라: 반주 인멸+20% + 공명 스킬+25%');
        break;
      case '음림':
        if (targetElement === '전도') totals.allDeepenPct += 20;
        totals.deepenByType['공명 해방'] += 25;
        totals.notes.push('음림: 반주 전도+20% + 공명 해방+25%');
        break;
      case '구원':
        totals.deepenByType['에코 어빌리티'] += 50;
        totals.critDmgPct += 30;
        totals.notes.push('구원: 반주 에코 부스트 +50%, 크피+30%');
        break;
      case '루실라':
        if (partyArchetype.includes('에코')) {
          totals.deepenByType['에코 어빌리티'] += 50;
          totals.notes.push('루실라(에코): 반주 에코 부스트 +50%');
        } else {
          if (targetElement === '응결') totals.elementDmgPct += 25;
          totals.allDeepenPct += 20;
          totals.notes.push('루실라(서리): 기도셋 응결+25% · 서리 지원');
        }
        break;
      case '치사':
        totals.defIgnorePct += 18;
        totals.elementDmgPct += 15;
        totals.notes.push('치사: 방어 무시 18% + 이상 파티 피증');
        break;
      case '수수':
        totals.allDeepenPct += 25;
        totals.elementDmgPct += 12;
        totals.atkPct += 25;
        totals.notes.push('수수: 전피부+25%, 피증+12%, 공+25%');
        break;
      case '릴리':
        totals.elementDmgPct += 30;
        if (allySeq >= 2) {
          totals.critRatePct += 8;
          totals.critDmgPct += 24;
        }
        totals.notes.push(
          allySeq >= 2
            ? '릴리(S2): 합일 변주 피증+30%, 크확+8%/크피+24%'
            : '릴리: 합일 변주 피증+30%',
        );
        break;
      case '쇄명':
        if (targetElement === '전도') totals.elementDmgPct += 25;
        totals.allDeepenPct += 20;
        totals.notes.push('쇄명: 합일 전도 피증+25% + 부스트');
        break;
      case '유노':
        totals.deepenByType['강공격'] += 50;
        totals.notes.push('유노: 반주 강공격 부스트 +50%');
        break;
      case '루파':
        if (targetElement === '용융') totals.elementDmgPct += 20;
        totals.deepenByType['일반 공격'] += 25;
        totals.notes.push('루파: 용융+20% + 평타 부스트+25%');
        break;
      case '브렌트':
        if (targetElement === '용융') totals.allDeepenPct += 20;
        totals.deepenByType['공명 스킬'] += 25;
        totals.notes.push('브렌트: 반주 용융+20% + 공명 스킬+25%');
        break;
      case '샤콘':
        if (targetElement === '기류') totals.elementDmgPct += 24;
        totals.allDeepenPct += 15;
        totals.notes.push('샤콘: 기류+24% + 풍식 시너지');
        break;
      case '페비':
        totals.resShredPct += 10;
        totals.allDeepenPct += 25;
        totals.notes.push('페비(고해): 회절 내성 -10% + 광학 지원');
        break;
      default:
        break;
    }
  }
  return totals;
}

export function computeDefenseMultiplier(
  charLevel: number,
  enemyLevel: number,
  defIgnorePct: number,
): number {
  const num = 800 + 8 * charLevel;
  const enemyDef = (792 + 8 * enemyLevel) * Math.max(0, 1 - defIgnorePct / 100);
  return num / (num + enemyDef);
}

export function computeResistanceMultiplier(
  enemyResPct: number,
  resShredPct: number,
): number {
  const r = (enemyResPct - resShredPct) / 100;
  if (r < 0) return 1 - r / 2;
  if (r < 0.8) return 1 - r;
  return 1 / (1 + 5 * r);
}

export interface ErAutoBreakdown {
  base: number;
  weaponSubstat: number;
  weaponPassive: number;
  echoSet2pc: number;
  mainEchoPassive: number;
  echoStats: number;
  total: number;
}

/**
 * 현재 공명자의 무기(부옵 + 패시브 재련), 에코 세트(2세트), 상시 메인 에코(리액터 허스크),
 * 에코 합산 스탯(OCR/수동)을 기반으로 총 공명 효율(%)을 자동 계산한다.
 * - '돌아갈 곳이 없는 오류'의 발동형 +10%는 인게임 전투 버프이며 기존 파수인 230% 기준과 중복 방지를 위해 제외.
 */
export function computeSpecErBreakdown(
  spec: Pick<UserResonatorSpec, 'weaponName' | 'weaponRank' | 'echoSet' | 'mainEcho' | 'echoOcr'>,
): ErAutoBreakdown {
  const weapon = spec.weaponName ? WEAPON_BY_NAME[spec.weaponName] : undefined;
  let weaponSubstat = 0;
  let weaponPassive = 0;
  if (weapon) {
    if (weapon.substatType.includes('공명 효율')) {
      weaponSubstat = parsePctNumber(weapon.substatValue);
    }
    const desc = (weapon.skillDesc || '').replace(/\*\*/g, '');
    weaponPassive = parseRankValue(
      desc,
      /공명\s*효율(?:이|을)?\s*([\d./%]+)\s*증가/,
      spec.weaponRank || 1,
    );
  }

  let echoSet2pc = 0;
  if (spec.echoSet) {
    const es = ECHO_SETS.find((e) => e.name === spec.echoSet);
    const two = es?.effects['2set'] ?? '';
    if (two.includes('공명 효율')) {
      echoSet2pc = parsePctNumber(two);
    }
  }

  let mainEchoPassive = 0;
  if (spec.mainEcho && spec.mainEcho.includes('리액터 허스크')) {
    mainEchoPassive = 10;
  }

  const echoStats = Number(spec.echoOcr?.erPct ?? 0) || 0;
  const total = Number(
    (100 + weaponSubstat + weaponPassive + echoSet2pc + mainEchoPassive + echoStats).toFixed(1),
  );

  return {
    base: 100,
    weaponSubstat: Number(weaponSubstat.toFixed(1)),
    weaponPassive: Number(weaponPassive.toFixed(1)),
    echoSet2pc: Number(echoSet2pc.toFixed(1)),
    mainEchoPassive,
    echoStats: Number(echoStats.toFixed(1)),
    total,
  };
}

function buildAggregatedStats(
  resonatorName: string,
  profile: CombatStatProfile,
  spec: UserResonatorSpec,
  echoOcr: EchoOcrStats,
  partyBuffs: PartyBuffTotals | null,
): AggregatedStats {
  const base = interpolateBaseStats(profile, spec.level);
  const wPass = parseWeaponPassives(spec.weaponName, spec.weaponRank, profile.element);
  const erBreakdown = computeSpecErBreakdown({
    weaponName: spec.weaponName,
    weaponRank: spec.weaponRank,
    echoSet: spec.echoSet,
    mainEcho: spec.mainEcho,
    echoOcr,
  });
  const effectiveErPct = Math.max(spec.erPercent || 100, erBreakdown.total);
  const esPass = parseEchoSetSelfBonus(spec.echoSet, profile.element, effectiveErPct);
  const mePass = getMainEchoSelfBonus(spec.mainEcho, resonatorName, profile.element);
  const inh = profile.inherentBonuses;

  const pAtkPct = partyBuffs?.atkPct ?? 0;
  const pFlatAtk = partyBuffs?.flatAtk ?? 0;
  const pCritR = partyBuffs?.critRatePct ?? 0;
  const pCritD = partyBuffs?.critDmgPct ?? 0;
  const pElem = partyBuffs?.elementDmgPct ?? 0;

  // 에코 탭의 공격력/HP/방어력은 이미 (기초 × 에코% + 에코 깡스탯) 합산된 불변 수치!
  const baseCombinedAtk = base.atk + wPass.weaponAtk;
  const finalAtk = Math.round(
    baseCombinedAtk * (1 + (inh.atkPct + wPass.atkPct + esPass.atkPct + pAtkPct) / 100) +
      echoOcr.atk +
      pFlatAtk,
  );
  const finalHp = Math.round(
    base.hp * (1 + (inh.hpPct + wPass.hpPct + esPass.hpPct) / 100) + echoOcr.hp,
  );
  const finalDef = Math.round(
    base.def * (1 + (inh.defPct + wPass.defPct) / 100) + echoOcr.def,
  );

  const critRatePct = Math.min(
    100,
    Number(
      (5 + inh.critRate + wPass.critRatePct + esPass.critRatePct + echoOcr.critRatePct + pCritR).toFixed(1),
    ),
  );
  const critDmgPct = Number(
    (150 + inh.critDmg + wPass.critDmgPct + esPass.critDmgPct + echoOcr.critDmgPct + pCritD).toFixed(1),
  );
  const erPct = erBreakdown.total;
  const elementDmgPct = Number(
    (
      inh.elementDmgPct +
      wPass.elementDmgPct +
      esPass.elementDmgPct +
      mePass.elementDmgPct +
      echoOcr.elementDmgPct +
      pElem
    ).toFixed(1),
  );

  const typeDmgBonus: Record<string, number> = {
    '일반 공격':
      wPass.typeBonus['일반 공격'] +
      esPass.typeBonus['일반 공격'] +
      mePass.typeBonus['일반 공격'] +
      echoOcr.basicDmgPct,
    강공격:
      wPass.typeBonus['강공격'] +
      esPass.typeBonus['강공격'] +
      mePass.typeBonus['강공격'] +
      echoOcr.heavyDmgPct,
    '공명 스킬':
      wPass.typeBonus['공명 스킬'] +
      esPass.typeBonus['공명 스킬'] +
      mePass.typeBonus['공명 스킬'] +
      echoOcr.skillDmgPct,
    '공명 해방':
      wPass.typeBonus['공명 해방'] +
      esPass.typeBonus['공명 해방'] +
      mePass.typeBonus['공명 해방'] +
      echoOcr.libDmgPct,
    '에코 어빌리티':
      wPass.typeBonus['에코 어빌리티'] +
      esPass.typeBonus['에코 어빌리티'] +
      mePass.typeBonus['에코 어빌리티'] +
      echoOcr.echoDmgPct +
      (partyBuffs?.notes.some((n) => n.includes('울림셋')) ? 16 : 0),
    '변주 스킬': 0,
  };

  const notes: string[] = [];
  if (wPass.note) notes.push(wPass.note);
  if (esPass.note) notes.push(esPass.note);
  if (mePass.note) notes.push(mePass.note);
  if (partyBuffs) notes.push(...partyBuffs.notes);

  const mergedDeepenByType: Record<string, number> = {
    '일반 공격': (wPass.deepenByType['일반 공격'] ?? 0) + (partyBuffs?.deepenByType['일반 공격'] ?? 0),
    강공격: (wPass.deepenByType['강공격'] ?? 0) + (partyBuffs?.deepenByType['강공격'] ?? 0),
    '공명 스킬': (wPass.deepenByType['공명 스킬'] ?? 0) + (partyBuffs?.deepenByType['공명 스킬'] ?? 0),
    '공명 해방': (wPass.deepenByType['공명 해방'] ?? 0) + (partyBuffs?.deepenByType['공명 해방'] ?? 0),
    '에코 어빌리티':
      (wPass.deepenByType['에코 어빌리티'] ?? 0) + (partyBuffs?.deepenByType['에코 어빌리티'] ?? 0),
  };

  return {
    baseHp: base.hp,
    baseAtk: base.atk,
    baseDef: base.def,
    weaponAtk: wPass.weaponAtk,
    finalHp,
    finalAtk,
    finalDef,
    critRatePct,
    critDmgPct,
    erPct,
    elementDmgPct,
    typeDmgBonus,
    deepenByType: mergedDeepenByType,
    allDeepenPct: wPass.allDeepenPct + (partyBuffs?.allDeepenPct ?? 0),
    defIgnorePct: wPass.defIgnorePct + (partyBuffs?.defIgnorePct ?? 0),
    defIgnoreByType: wPass.defIgnoreByType,
    resShredPct: wPass.resShredPct + (partyBuffs?.resShredPct ?? 0),
    resShredByType: wPass.resShredByType,
    appliedBuffNotes: notes,
  };
}

function calcSingleSkill(
  skill: CombatSkillEntry,
  stats: AggregatedStats,
  charLevel: number,
  enemyLevel: number,
  enemyResPct: number,
): { nonCrit: number; crit: number; expected: number } {
  const scalingVal =
    skill.scalingStat === 'HP'
      ? stats.finalHp
      : skill.scalingStat === '방어력'
        ? stats.finalDef
        : stats.finalAtk;

  const mult = skill.lv10TotalPct / 100;
  const dmgBonus = 1 + (stats.elementDmgPct + (stats.typeDmgBonus[skill.damageType] ?? 0)) / 100;
  const deepen = 1 + (stats.allDeepenPct + (stats.deepenByType[skill.damageType] ?? 0)) / 100;
  const effectiveDefIgnore = stats.defIgnorePct + (stats.defIgnoreByType[skill.damageType] ?? 0);
  const effectiveResShred = stats.resShredPct + (stats.resShredByType[skill.damageType] ?? 0);
  const defMult = computeDefenseMultiplier(charLevel, enemyLevel, effectiveDefIgnore);
  const resMult = computeResistanceMultiplier(enemyResPct, effectiveResShred);

  const nonCrit = scalingVal * mult * dmgBonus * deepen * defMult * resMult;
  const critMult = stats.critDmgPct / 100;
  const crit = nonCrit * critMult;
  const cr = Math.min(1, Math.max(0, stats.critRatePct / 100));
  const expected = nonCrit * (1 + cr * (critMult - 1));

  return {
    nonCrit: Math.round(nonCrit),
    crit: Math.round(crit),
    expected: Math.round(expected),
  };
}

export function calculateResonatorDamage(params: {
  resonatorName: string;
  specsByName: Record<string, UserResonatorSpec>;
  partyMembers: string[];
  partyArchetype: string;
  env: DamageCalcEnv;
}): DamageCalculationResult | null {
  const { resonatorName, specsByName, partyMembers, partyArchetype, env } = params;
  const profile = COMBAT_STATS_BY_NAME[resonatorName];
  const res = RESONATOR_BY_NAME[resonatorName];
  if (!profile || !res) return null;

  const spec = specsByName[resonatorName];
  if (!spec) return null;

  const echoOcr = spec.echoOcr ?? createEmptyEchoOcrStats();
  const partyBuffs = env.includePartyBuffs
    ? collectPartyBuffs(resonatorName, profile.element, partyMembers, partyArchetype, specsByName)
    : null;

  const soloStats = buildAggregatedStats(resonatorName, profile, spec, echoOcr, null);
  const buffedStats = buildAggregatedStats(resonatorName, profile, spec, echoOcr, partyBuffs);

  const sigType = profile.skills[0]?.damageType ?? '';
  const defMultSolo = computeDefenseMultiplier(
    spec.level,
    env.enemyLevel,
    soloStats.defIgnorePct + (soloStats.defIgnoreByType[sigType] ?? 0),
  );
  const defMultBuffed = computeDefenseMultiplier(
    spec.level,
    env.enemyLevel,
    buffedStats.defIgnorePct + (buffedStats.defIgnoreByType[sigType] ?? 0),
  );
  const resMultSolo = computeResistanceMultiplier(
    env.enemyResPct,
    soloStats.resShredPct + (soloStats.resShredByType[sigType] ?? 0),
  );
  const resMultBuffed = computeResistanceMultiplier(
    env.enemyResPct,
    buffedStats.resShredPct + (buffedStats.resShredByType[sigType] ?? 0),
  );

  const skillRows: SkillDamageRow[] = profile.skills.map((skill, idx) => {
    const solo = calcSingleSkill(skill, soloStats, spec.level, env.enemyLevel, env.enemyResPct);
    const buffed = calcSingleSkill(skill, buffedStats, spec.level, env.enemyLevel, env.enemyResPct);
    return {
      skill,
      isSignature: idx === 0,
      soloNonCrit: solo.nonCrit,
      soloCrit: solo.crit,
      soloExpected: solo.expected,
      buffedNonCrit: buffed.nonCrit,
      buffedCrit: buffed.crit,
      buffedExpected: buffed.expected,
    };
  });

  // 1-Cycle representative total estimate:
  // Top 5 distinct skills weighted realistically (signature burst ×1, secondary skills ×1~2)
  const topForCycle = skillRows.slice(0, 6);
  const soloCycleTotal = topForCycle.reduce(
    (sum, row, idx) => sum + row.soloExpected * (idx === 0 ? 1 : idx <= 2 ? 1.5 : 2),
    0,
  );
  const buffedCycleTotal = topForCycle.reduce(
    (sum, row, idx) => sum + row.buffedExpected * (idx === 0 ? 1 : idx <= 2 ? 1.5 : 2),
    0,
  );

  const cycleSec = Math.max(8, env.cycleDurationSec || 22);
  const isHpNuke =
    profile.primaryScalingStat === 'HP' && (profile.skills[0]?.lv10TotalPct ?? 0) >= 40;
  const dealerStyleLabel =
    profile.dealerStyle === 'support'
      ? '서포터 · 보조 딜링'
      : profile.dealerStyle === 'nuke' || isHpNuke
        ? '한방 누킹 + 콤보형'
        : '지속딜 · 연타 콤보형';

  return {
    resonatorName,
    profile,
    dealerStyleLabel,
    soloStats,
    buffedStats,
    signatureSkill: skillRows[0] ?? null,
    skillRows,
    soloCycleTotal: Math.round(soloCycleTotal),
    buffedCycleTotal: Math.round(buffedCycleTotal),
    soloDps: Math.round(soloCycleTotal / cycleSec),
    buffedDps: Math.round(buffedCycleTotal / cycleSec),
    defMultiplierSolo: defMultSolo,
    defMultiplierBuffed: defMultBuffed,
    resMultiplierSolo: resMultSolo,
    resMultiplierBuffed: resMultBuffed,
  };
}

export function diagnoseObservedDamage(
  observed: number,
  expectedBuffedCrit: number,
  expectedSoloCrit: number,
): ObservedDamageDiagnosis | null {
  if (!Number.isFinite(observed) || observed <= 0 || expectedBuffedCrit <= 0) {
    return null;
  }
  const ratioPct = Math.round((observed / expectedBuffedCrit) * 100);
  if (ratioPct >= 88) {
    return {
      ratioPct,
      status: 'optimal',
      headline: `정상 사이클 범위 (예상 풀버프 크리 대비 ${ratioPct}%)`,
      detail: '반주 부스트·에코 세트·파티 버프가 정상적으로 중첩된 상태의 화력입니다.',
    };
  }
  if (observed >= expectedSoloCrit * 1.15) {
    return {
      ratioPct,
      status: 'partial',
      headline: `일부 버프 누락 의심 (예상 풀버프 대비 ${ratioPct}%)`,
      detail: '서포터 버프 또는 2번 반주 부스트 중 일부가 만료되었거나 조기 교대됐을 가능성이 높습니다.',
    };
  }
  return {
    ratioPct,
    status: 'missing_buffs',
    headline: `노버프/반주 미적용 수준 (예상 풀버프 대비 ${ratioPct}%)`,
    detail: '단독 노버프 수치에 가깝습니다. 3→2→1 반주 직결 순서와 이중모드(파동/불꽃 등) 일치 여부를 확인하세요.',
  };
}
