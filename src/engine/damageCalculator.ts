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
  resShredPct: number;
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

function parseRankValue(text: string, pattern: RegExp, rank: number): number {
  const m = text.match(pattern);
  if (!m || !m[1]) return 0;
  const parts = m[1]
    .split('/')
    .map((p) => Number(p.replace(/[^\d.]/g, '')))
    .filter((n) => Number.isFinite(n));
  if (parts.length === 0) return 0;
  const idx = Math.min(parts.length - 1, Math.max(0, rank - 1));
  return parts[idx];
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
    defIgnorePct: 0,
    resShredPct: 0,
    typeBonus: {
      '일반 공격': 0,
      강공격: 0,
      '공명 스킬': 0,
      '공명 해방': 0,
      '에코 어빌리티': 0,
    } as Record<string, number>,
    deepenByType: {
      '일반 공격': 0,
      강공격: 0,
      '공명 스킬': 0,
      '공명 해방': 0,
      '에코 어빌리티': 0,
    } as Record<string, number>,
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
  const atkPass = parseRankValue(desc, /공격력이\s*([\d./%]+)\s*증가/, weaponRank);
  if (atkPass > 0) out.atkPct += atkPass;
  const hpPass = parseRankValue(desc, /HP가\s*([\d./%]+)\s*증가/, weaponRank);
  if (hpPass > 0) out.hpPct += hpPass;
  const allElemPass = parseRankValue(
    desc,
    /(?:모든\s*속성|전체\s*속성)\s*피해\s*보너스가\s*([\d./%]+)\s*증가/,
    weaponRank,
  );
  if (allElemPass > 0) out.elementDmgPct += allElemPass;

  // Single-element damage bonus (e.g. 악몽의 욕망: 용융 피해 보너스 24~48%)
  const elemRegex = new RegExp(
    `${targetElement}\\s*피해\\s*보너스를?\\s*([\\d./%]+)`,
  );
  const elemPass = parseRankValue(desc, elemRegex, weaponRank);
  if (elemPass > 0) out.elementDmgPct += elemPass;

  // Skill-type damage bonuses
  const libPass = parseRankValue(desc, /공명\s*해방\s*피해(?:가|를|\s*보너스가)?\s*([\d./%]+)\s*증가/, weaponRank);
  if (libPass > 0) out.typeBonus['공명 해방'] += libPass;
  const skillPass = parseRankValue(desc, /공명\s*스킬\s*피해(?:가|를|\s*보너스가)?\s*([\d./%]+)\s*증가/, weaponRank);
  if (skillPass > 0) out.typeBonus['공명 스킬'] += skillPass;
  const basicPass = parseRankValue(desc, /일반\s*공격\s*피해(?:가|를|\s*보너스가)?\s*([\d./%]+)\s*증가/, weaponRank);
  if (basicPass > 0) out.typeBonus['일반 공격'] += basicPass;
  const heavyPass = parseRankValue(desc, /강공격\s*피해(?:가|를|\s*보너스가)?\s*([\d./%]+)\s*증가/, weaponRank);
  if (heavyPass > 0) out.typeBonus['강공격'] += heavyPass;

  // Skill-type deepen/boost (e.g. 솔스원의 해석: 에코 어빌리티 피해가 32~64% 부스트)
  const echoBoost = parseRankValue(desc, /에코\s*어빌리티\s*피해가\s*([\d./%]+)\s*부스트/, weaponRank);
  if (echoBoost > 0) out.deepenByType['에코 어빌리티'] += echoBoost;

  // DEF ignore (e.g. 영원한 샛별: 목표의 32~64% 방어력, 솔스원의 해석: 목표의 10~20% 방어력을 무시)
  const defIg = parseRankValue(
    desc,
    /목표의\s*([\d./%]+)\s*방어력(?:을|과)/,
    weaponRank,
  );
  if (defIg > 0) out.defIgnorePct += defIg;

  // Elemental RES ignore (e.g. 영원한 샛별: 10~30%의 용융 저항을 무시)
  const resIgRegex = new RegExp(
    `([\\d./%]+)\\s*의\\s*${targetElement}\\s*저항을\\s*무시`,
  );
  const resIg = parseRankValue(desc, resIgRegex, weaponRank);
  if (resIg > 0) out.resShredPct += resIg;

  const extraTags: string[] = [];
  if (out.defIgnorePct > 0) extraTags.push(`방무 ${out.defIgnorePct}%`);
  if (out.resShredPct > 0) extraTags.push(`저항무시 ${out.resShredPct}%`);
  if (out.deepenByType['에코 어빌리티'] > 0) {
    extraTags.push(`에코부스트 +${out.deepenByType['에코 어빌리티']}%`);
  }
  out.note = `${weapon.name} R${weaponRank} (기초공 ${weapon.lv90Atk}, ${weapon.substatType} ${weapon.substatValue}${extraTags.length ? ` · ${extraTags.join(', ')}` : ''})`;
  return out;
}

function parseEchoSetSelfBonus(echoSetName: string, element: string) {
  const out = {
    atkPct: 0,
    erPct: 0,
    critRatePct: 0,
    elementDmgPct: 0,
    typeBonus: {
      '일반 공격': 0,
      강공격: 0,
      '공명 스킬': 0,
      '공명 해방': 0,
      '에코 어빌리티': 0,
    } as Record<string, number>,
    note: '',
  };
  if (!echoSetName) return out;
  const es = ECHO_SETS.find((e) => e.name === echoSetName);
  if (!es) return out;

  const two = es.effects['2set'] ?? '';
  const five = es.effects['5set'] ?? '';

  // 2-set bonuses
  const twoNum = parsePctNumber(two);
  if (two.includes('공격력')) out.atkPct += twoNum;
  else if (two.includes('공명 효율')) out.erPct += twoNum;
  else if (two.includes(element) || two.includes('피해가')) out.elementDmgPct += twoNum;

  // 5-set conservative standard combat bonuses
  if (five.includes('크리티컬') && five.includes('20%')) {
    out.critRatePct += 20;
  } else if (five.includes('크리티컬') && five.includes('15%')) {
    out.critRatePct += 15;
  }
  if (five.includes(`${element} 피해가 30%`) || five.includes(`${element} 피해 보너스가 30%`)) {
    out.elementDmgPct += 30;
  } else if (five.includes(`${element} 피해가 20%`) || five.includes(`${element} 피해 보너스가 20%`)) {
    out.elementDmgPct += 20;
  } else if (five.includes(`${element} 피해가 15%`)) {
    out.elementDmgPct += 15;
  } else if (five.includes('10%') && five.includes('3스택')) {
    out.elementDmgPct += 30;
  } else if (five.includes('15%') && five.includes('2스택')) {
    out.elementDmgPct += 30;
  }

  if (five.includes('공명 해방 피해') && five.includes('25%')) out.typeBonus['공명 해방'] += 25;
  if (five.includes('공명 해방 피해') && five.includes('30%')) out.typeBonus['공명 해방'] += 30;
  if (five.includes('공명 스킬 피해') && five.includes('30%')) out.typeBonus['공명 스킬'] += 30;
  if (five.includes('공명 스킬 피해') && five.includes('25%')) out.typeBonus['공명 스킬'] += 25;
  if (five.includes('일반 공격 피해') && five.includes('30%')) out.typeBonus['일반 공격'] += 30;
  if (five.includes('강공격 피해') && five.includes('35%')) out.typeBonus['강공격'] += 35;
  if (five.includes('에코 어빌리티 피해') && five.includes('30%')) out.typeBonus['에코 어빌리티'] += 30;
  if (five.includes('에코 어빌리티 피해') && five.includes('25%')) out.typeBonus['에코 어빌리티'] += 25;

  out.note = `${es.name} (2/5세트 전투 발동 반영)`;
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
    const allySeq = specsByName[ally]?.sequence ?? 0;
    const allyEchoSet = specsByName[ally]?.echoSet ?? '';

    if (allyEchoSet.includes('떠오르는 구름')) {
      totals.atkPct += 22.5;
      totals.notes.push(`${ally} 구름셋 공+22.5%`);
    } else if (allyEchoSet.includes('찬란한 광휘')) {
      totals.atkPct += 15;
      totals.notes.push(`${ally} 광휘셋 공+15%`);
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
        totals.atkPct += 20;
        totals.notes.push('모니에: 전피부+25%, 간섭 피증+40%, 세트 공+20%');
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
        totals.atkPct += 20;
        if (allySeq >= 2) {
          totals.critRatePct += 8;
          totals.critDmgPct += 24;
        }
        totals.notes.push(
          allySeq >= 2
            ? '릴리(S2): 합일 변주 피증+30%, 공+20%, 크확+8%/크피+24%'
            : '릴리: 합일 변주 피증+30%, 공+20%',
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
        if (targetElement === '용융') totals.elementDmgPct += 35;
        totals.deepenByType['일반 공격'] += 25;
        totals.notes.push('루파: 용융+35%(늑대셋 포함) + 평타 부스트');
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
  if (r < 0.75) return 1 - r;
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
  profile: CombatStatProfile,
  spec: UserResonatorSpec,
  echoOcr: EchoOcrStats,
  partyBuffs: PartyBuffTotals | null,
): AggregatedStats {
  const base = interpolateBaseStats(profile, spec.level);
  const wPass = parseWeaponPassives(spec.weaponName, spec.weaponRank, profile.element);
  const esPass = parseEchoSetSelfBonus(spec.echoSet, profile.element);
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
    base.hp * (1 + (inh.hpPct + wPass.hpPct) / 100) + echoOcr.hp,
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
    (150 + inh.critDmg + wPass.critDmgPct + echoOcr.critDmgPct + pCritD).toFixed(1),
  );
  const erBreakdown = computeSpecErBreakdown({
    weaponName: spec.weaponName,
    weaponRank: spec.weaponRank,
    echoSet: spec.echoSet,
    mainEcho: spec.mainEcho,
    echoOcr,
  });
  const erPct = erBreakdown.total;
  const elementDmgPct = Number(
    (inh.elementDmgPct + wPass.elementDmgPct + esPass.elementDmgPct + echoOcr.elementDmgPct + pElem).toFixed(1),
  );

  const typeDmgBonus: Record<string, number> = {
    '일반 공격': wPass.typeBonus['일반 공격'] + esPass.typeBonus['일반 공격'] + echoOcr.basicDmgPct,
    강공격: wPass.typeBonus['강공격'] + esPass.typeBonus['강공격'] + echoOcr.heavyDmgPct,
    '공명 스킬': wPass.typeBonus['공명 스킬'] + esPass.typeBonus['공명 스킬'] + echoOcr.skillDmgPct,
    '공명 해방': wPass.typeBonus['공명 해방'] + esPass.typeBonus['공명 해방'] + echoOcr.libDmgPct,
    '에코 어빌리티': wPass.typeBonus['에코 어빌리티'] + esPass.typeBonus['에코 어빌리티'] + echoOcr.echoDmgPct,
    '변주 스킬': 0,
  };

  const notes: string[] = [];
  if (wPass.note) notes.push(wPass.note);
  if (esPass.note) notes.push(esPass.note);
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
    allDeepenPct: partyBuffs?.allDeepenPct ?? 0,
    defIgnorePct: wPass.defIgnorePct + (partyBuffs?.defIgnorePct ?? 0),
    resShredPct: wPass.resShredPct + (partyBuffs?.resShredPct ?? 0),
    appliedBuffNotes: notes,
  };
}

function calcSingleSkill(
  skill: CombatSkillEntry,
  stats: AggregatedStats,
  defMult: number,
  resMult: number,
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

  const soloStats = buildAggregatedStats(profile, spec, echoOcr, null);
  const buffedStats = buildAggregatedStats(profile, spec, echoOcr, partyBuffs);

  const defMultSolo = computeDefenseMultiplier(spec.level, env.enemyLevel, soloStats.defIgnorePct);
  const defMultBuffed = computeDefenseMultiplier(spec.level, env.enemyLevel, buffedStats.defIgnorePct);
  const resMultSolo = computeResistanceMultiplier(env.enemyResPct, soloStats.resShredPct);
  const resMultBuffed = computeResistanceMultiplier(env.enemyResPct, buffedStats.resShredPct);

  const skillRows: SkillDamageRow[] = profile.skills.map((skill, idx) => {
    const solo = calcSingleSkill(skill, soloStats, defMultSolo, resMultSolo);
    const buffed = calcSingleSkill(skill, buffedStats, defMultBuffed, resMultBuffed);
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
