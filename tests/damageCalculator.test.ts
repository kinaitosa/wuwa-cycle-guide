import { describe, expect, it } from 'vitest';
import { RESONATORS } from '../src/data';
import { createDefaultSpec } from '../src/engine/cycleEngine';
import {
  calculateResonatorDamage,
  computeDefenseMultiplier,
  computeResistanceMultiplier,
  computeSpecErBreakdown,
  diagnoseObservedDamage,
} from '../src/engine/damageCalculator';
import type { UserResonatorSpec } from '../src/types/domain';

function makeSpecs(): Record<string, UserResonatorSpec> {
  const map: Record<string, UserResonatorSpec> = {};
  for (const r of RESONATORS) {
    map[r.name] = createDefaultSpec(r);
  }
  return map;
}

describe('명조 표준 예상 대미지 계산 엔진 검증', () => {
  it('방어 계수와 내성 계수가 표준 명조 공식과 일치한다', () => {
    // Lv.90 vs Lv.90 (방무 0%): (800+720)/(1520+1512) = 1520/3032 ≈ 0.5013
    expect(computeDefenseMultiplier(90, 90, 0)).toBeCloseTo(0.5013, 3);
    // 내성 10% → 0.9, 내성 감소 20% 적용(r=-10%) → 1.05
    expect(computeResistanceMultiplier(10, 0)).toBeCloseTo(0.9, 4);
    expect(computeResistanceMultiplier(10, 20)).toBeCloseTo(1.05, 4);
  });

  it('에이메스(레벨+무기+에코 OCR)의 해방2(종결 피해) 대미지와 안나·모니에 풀버프 상승폭을 정확히 계산한다', () => {
    const specs = makeSpecs();
    specs['에이메스'] = {
      ...specs['에이메스'],
      owned: true,
      level: 90,
      weaponName: '영원한 샛별',
      weaponRank: 1,
      echoSet: '역광 속 눈부신 서약',
      echoOcr: {
        hp: 5200,
        atk: 1120,
        def: 210,
        erPct: 24.5,
        critRatePct: 38.4,
        critDmgPct: 112.0,
        elementDmgPct: 60,
        basicDmgPct: 0,
        heavyDmgPct: 0,
        skillDmgPct: 0,
        libDmgPct: 28,
        echoDmgPct: 0,
      },
    };

    const res = calculateResonatorDamage({
      resonatorName: '에이메스',
      specsByName: specs,
      partyMembers: ['에이메스', '안나', '모니에'],
      partyArchetype: '조화 파동',
      env: {
        enemyLevel: 90,
        enemyResPct: 10,
        includePartyBuffs: true,
        cycleDurationSec: 22,
      },
    });

    expect(res).not.toBeNull();
    expect(res!.signatureSkill?.skill.name).toContain('종결');
    // 에이메스 기초공 + 영원한 샛별 + 고유노드 + 에코 합산이 현실적 2100+ 공격력 범위
    expect(res!.soloStats.finalAtk).toBeGreaterThan(2000);
    // 풀버프 크리티컬은 단독 노버프 크리티컬보다 뚜렷하게 높다 (안나 +40% 부스트 + 모니에 +25% 부스트 + 간섭 피증)
    expect(res!.signatureSkill!.buffedCrit).toBeGreaterThan(
      res!.signatureSkill!.soloCrit * 1.7,
    );
    expect(res!.buffedDps).toBeGreaterThan(res!.soloDps * 1.5);
  });

  it('카르티시아는 HP 계수 공명자로 자동 판별되어 최종 HP 기반으로 피해량을 계산한다', () => {
    const specs = makeSpecs();
    specs['카르티시아'].echoOcr = {
      hp: 26000,
      atk: 350,
      def: 120,
      erPct: 20,
      critRatePct: 45,
      critDmgPct: 105,
      elementDmgPct: 60,
      basicDmgPct: 0,
      heavyDmgPct: 0,
      skillDmgPct: 0,
      libDmgPct: 0,
      echoDmgPct: 0,
    };

    const res = calculateResonatorDamage({
      resonatorName: '카르티시아',
      specsByName: specs,
      partyMembers: ['카르티시아', '샤콘', '치사'],
      partyArchetype: '풍식',
      env: {
        enemyLevel: 90,
        enemyResPct: 10,
        includePartyBuffs: true,
        cycleDurationSec: 23,
      },
    });

    expect(res).not.toBeNull();
    expect(res!.profile.primaryScalingStat).toBe('HP');
    expect(res!.profile.skills.length).toBeGreaterThanOrEqual(5);
    expect(res!.soloStats.finalHp).toBeGreaterThan(40000);
    expect(res!.signatureSkill!.buffedCrit).toBeGreaterThan(20000);
  });

  it('영원한 샛별(공명 해방 한정 방무 32%·용융 저항 무시 10%)과 솔스원의 해석(에코 부스트 32%·방무 10%) 패시브가 계산에 정확히 반영된다', () => {
    const specs = makeSpecs();
    specs['에이메스'].weaponName = '영원한 샛별';
    specs['에이메스'].weaponRank = 1;
    const aemeath = calculateResonatorDamage({
      resonatorName: '에이메스',
      specsByName: specs,
      partyMembers: ['에이메스', '안나', '모니에'],
      partyArchetype: '조화 파동',
      env: { enemyLevel: 90, enemyResPct: 10, includePartyBuffs: true, cycleDurationSec: 25 },
    })!;
    expect(aemeath.soloStats.defIgnoreByType['공명 해방']).toBe(32);
    expect(aemeath.soloStats.resShredByType['공명 해방']).toBe(10);
    expect(aemeath.soloStats.defIgnoreByType['일반 공격']).toBe(0);

    specs['시그리카'].weaponName = '솔스원의 해석';
    specs['시그리카'].weaponRank = 1;
    const sigrika = calculateResonatorDamage({
      resonatorName: '시그리카',
      specsByName: specs,
      partyMembers: ['시그리카', '구원', '릴리'],
      partyArchetype: '에코',
      env: { enemyLevel: 90, enemyResPct: 10, includePartyBuffs: true, cycleDurationSec: 25 },
    })!;
    expect(sigrika.soloStats.defIgnorePct).toBe(10);
    expect(sigrika.soloStats.deepenByType['에코 어빌리티']).toBe(32);
  });

  it('3세트 에코(플로로·아우구스타), 무기 부스트(카르티시아·여우의 별자리·히유키), 스택형 무기(장리·카멜리아·금희·브렌트)가 누락 없이 반영된다', () => {
    const specs = makeSpecs();

    // 플로로: 뒤틀린 피안의 꿈 3세트 (크확 +20%, 에코 피증 +35%) + 악몽·헤카테 (인멸+12%, 에코+20%)
    const phrolova = calculateResonatorDamage({
      resonatorName: '플로로',
      specsByName: specs,
      partyMembers: ['플로로', '칸타렐라', '파수인'],
      partyArchetype: '에코',
      env: { enemyLevel: 90, enemyResPct: 10, includePartyBuffs: true, cycleDurationSec: 24.5 },
    })!;
    expect(phrolova.soloStats.typeDmgBonus['에코 어빌리티']).toBeGreaterThanOrEqual(55);
    expect(phrolova.soloStats.critRatePct).toBeGreaterThanOrEqual(5 + 24.3 + 20);

    // 아우구스타: 영광의 칼날 3세트(공+30%, 크피+20%) + 천둥벼락 전무(강공 방무 7.2%×5=36%)
    const augusta = calculateResonatorDamage({
      resonatorName: '아우구스타',
      specsByName: specs,
      partyMembers: ['아우구스타', '유노', '파수인'],
      partyArchetype: '강공격',
      env: { enemyLevel: 90, enemyResPct: 10, includePartyBuffs: true, cycleDurationSec: 25 },
    })!;
    expect(augusta.soloStats.defIgnoreByType['강공격']).toBeCloseTo(36, 1);
    expect(augusta.soloStats.critDmgPct).toBeGreaterThanOrEqual(170);

    // 카르티시아: 숙명에 맞서는 관 (피해 부스트 +20%, 방무 8%) + 영광이 깃든 바람 (크확+10%, 기류+40%)
    const cartethyia = calculateResonatorDamage({
      resonatorName: '카르티시아',
      specsByName: specs,
      partyMembers: ['카르티시아', '샤콘', '치사'],
      partyArchetype: '풍식',
      env: { enemyLevel: 90, enemyResPct: 10, includePartyBuffs: true, cycleDurationSec: 25 },
    })!;
    expect(cartethyia.soloStats.allDeepenPct).toBe(20);
    expect(cartethyia.soloStats.defIgnorePct).toBe(8);
    expect(cartethyia.soloStats.elementDmgPct).toBeGreaterThanOrEqual(60); // 2셋10 + 5셋30 + 플뢰르20

    // 여우의 별자리: 옥궐에 피는 꽃 (공스 부스트 +36%, 공스 전도 저항 무시 10%) + 꿈으로 세상을 비추는 마음 (크확+15%, 전도+32.5%)
    const fox = calculateResonatorDamage({
      resonatorName: '여우의 별자리',
      specsByName: specs,
      partyMembers: ['여우의 별자리', '쇄명', '릴리'],
      partyArchetype: '전도 합일',
      env: { enemyLevel: 90, enemyResPct: 10, includePartyBuffs: true, cycleDurationSec: 26 },
    })!;
    expect(fox.soloStats.deepenByType['공명 스킬']).toBe(36);
    expect(fox.soloStats.resShredByType['공명 스킬']).toBe(10);
    expect(fox.soloStats.elementDmgPct).toBeGreaterThanOrEqual(44.5); // 전무12 + 에코2셋10 + 5셋22.5

    // 히유키: 서린 불꽃 (응결 부스트 +28%, 해방 방무 10%) + 기도셋 (크확+25%, 응결+20%)
    const hiyuki = calculateResonatorDamage({
      resonatorName: '히유키',
      specsByName: specs,
      partyMembers: ['히유키', '루실라', '수수'],
      partyArchetype: '서리',
      env: { enemyLevel: 90, enemyResPct: 10, includePartyBuffs: true, cycleDurationSec: 25 },
    })!;
    expect(hiyuki.soloStats.allDeepenPct).toBe(28);
    expect(hiyuki.soloStats.defIgnoreByType['공명 해방']).toBe(10);

    // 카를로타: 냉철한 결단 (2셋 공스+12% + 5셋 공스+36% + 응결+22.5%) + 죽음과 춤 (공스+48%)
    const carlotta = calculateResonatorDamage({
      resonatorName: '카를로타',
      specsByName: specs,
      partyMembers: ['카를로타', '절지', '파수인'],
      partyArchetype: '응결',
      env: { enemyLevel: 90, enemyResPct: 10, includePartyBuffs: true, cycleDurationSec: 25 },
    })!;
    expect(carlotta.soloStats.typeDmgBonus['공명 스킬']).toBe(96);
    expect(carlotta.soloStats.elementDmgPct).toBe(22.5);

    // 브렌트: 흔들리지 않는 용기 (크확+8%, 평타+48%) + 파도에 맞선 용기 (공효 250% 도달 시 전체 피증 +30%)
    specs['브렌트'].erPercent = 270;
    const brant = calculateResonatorDamage({
      resonatorName: '브렌트',
      specsByName: specs,
      partyMembers: ['브렌트', '장리', '루파'],
      partyArchetype: '용융 퀵스왑',
      env: { enemyLevel: 90, enemyResPct: 10, includePartyBuffs: true, cycleDurationSec: 22.5 },
    })!;
    expect(brant.soloStats.typeDmgBonus['일반 공격']).toBe(48);
    expect(brant.soloStats.elementDmgPct).toBe(30);
    expect(brant.soloStats.critRatePct).toBe(5 + 8 + 8); // 기본5 + 고유8 + 전무8
  });

  it('인게임 실측 대미지 입력 시 정상 사이클/일부 누락/노버프를 정확히 판정한다', () => {
    expect(diagnoseObservedDamage(240000, 250000, 110000)?.status).toBe('optimal');
    expect(diagnoseObservedDamage(175000, 250000, 110000)?.status).toBe('partial');
    expect(diagnoseObservedDamage(112000, 250000, 110000)?.status).toBe('missing_buffs');
  });

  it('무기 부옵·무기 패시브(재련)·에코 2세트·메인 에코(리액터 허스크)·에코 스탯 기반으로 공명 효율을 자동 합산한다', () => {
    // 판타지 변주(부옵 51.8%) + 떠오르는 구름(2셋 10%) + 에코 30% = 191.8%
    const b1 = computeSpecErBreakdown({
      weaponName: '판타지 변주',
      weaponRank: 1,
      echoSet: '떠오르는 구름',
      mainEcho: '없음 / 일반',
      echoOcr: {
        hp: 0, atk: 0, def: 0, erPct: 30, critRatePct: 0, critDmgPct: 0,
        elementDmgPct: 0, basicDmgPct: 0, heavyDmgPct: 0, skillDmgPct: 0, libDmgPct: 0, echoDmgPct: 0,
      },
    });
    expect(b1.weaponSubstat).toBe(51.8);
    expect(b1.echoSet2pc).toBe(10);
    expect(b1.echoStats).toBe(30);
    expect(b1.total).toBe(191.8);

    // 천년의 회류 R1(패시브 12.8%) vs R5(패시브 25.6%)
    const b2 = computeSpecErBreakdown({
      weaponName: '천년의 회류',
      weaponRank: 1,
      echoSet: '',
      mainEcho: '없음 / 일반',
    });
    expect(b2.weaponPassive).toBe(12.8);
    expect(b2.total).toBe(112.8);

    const b3 = computeSpecErBreakdown({
      weaponName: '천년의 회류',
      weaponRank: 5,
      echoSet: '',
      mainEcho: '없음 / 일반',
    });
    expect(b3.weaponPassive).toBe(25.6);
    expect(b3.total).toBe(125.6);

    // 리액터 허스크(+10% 상시) + 에코 98.4% = 208.4%
    const b4 = computeSpecErBreakdown({
      weaponName: '',
      weaponRank: 1,
      echoSet: '빛을 쫓는 별의 고리',
      mainEcho: '리액터 허스크',
      echoOcr: {
        hp: 6283, atk: 447, def: 1587, erPct: 98.4, critRatePct: 33.6, critDmgPct: 13.8,
        elementDmgPct: 0, basicDmgPct: 0, heavyDmgPct: 0, skillDmgPct: 0, libDmgPct: 0, echoDmgPct: 0,
      },
    });
    expect(b4.mainEchoPassive).toBe(10);
    expect(b4.total).toBe(208.4);
  });
});
