import { describe, expect, it } from 'vitest';
import {
  ECHO_SETS,
  PARTIES,
  RESONATORS,
  RESONATOR_BY_NAME,
  ROTATIONS_DB,
  WEAPONS,
  WEAPON_BY_NAME,
} from '../src/data';
import {
  buildResolvedRotation,
  createDefaultSpec,
  evaluateMemberSpec,
  recommendPartiesByRoster,
  synthesizeCustomRotation,
} from '../src/engine/cycleEngine';
import type { UserResonatorSpec } from '../src/types/domain';

describe('정형 DB 무결성 검증', () => {
  it('63명 공명자, 97종 4~5성 무기(3성 0종), 39종 에코, 43개 파티, 16개 통합 사이클이 로드된다', () => {
    expect(RESONATORS.length).toBe(63);
    expect(WEAPONS.length).toBe(97);
    expect(WEAPONS.every((w) => w.rarity >= 4)).toBe(true);
    expect(ECHO_SETS.length).toBe(39);
    expect(PARTIES.length).toBe(43);
    expect(ROTATIONS_DB.partyRotations.length).toBe(16);
  });
});

describe('스펙 기반 동적 분기 엔진 검증', () => {
  it('카를로타 + 절지 편성 시 요구 공명효율이 130%에서 110%로 완화된다', () => {
    const carlotta = RESONATOR_BY_NAME['카를로타'];
    const spec: UserResonatorSpec = {
      ...createDefaultSpec(carlotta),
      erPercent: 112,
    };
    const withoutZhezhi = evaluateMemberSpec(carlotta, spec, ['카를로타', '산화', '파수인']);
    expect(withoutZhezhi.effectiveErTarget).toBe(130);
    expect(withoutZhezhi.erStatus).toBe('warn');
    expect(withoutZhezhi.needsBatteryStep).toBe(true);

    const withZhezhi = evaluateMemberSpec(carlotta, spec, ['카를로타', '절지', '파수인']);
    expect(withZhezhi.effectiveErTarget).toBe(110);
    expect(withZhezhi.erStatus).toBe('ok');
    expect(withZhezhi.needsBatteryStep).toBe(false);
  });

  it('파수인 메인 에코 [돌아갈 곳이 없는 오류] 착용 시 공효 기준이 230%로 완화된다', () => {
    const sk = RESONATOR_BY_NAME['파수인'];
    const spec: UserResonatorSpec = {
      ...createDefaultSpec(sk),
      erPercent: 232,
      mainEcho: '돌아갈 곳이 없는 오류',
      sequence: 1,
    };
    const res = evaluateMemberSpec(sk, spec, ['금희', '절지', '파수인']);
    expect(res.effectiveErTarget).toBe(230);
    expect(res.erStatus).toBe('ok');
    expect(res.badges.some((b) => b.label.includes('S1 영역'))).toBe(true);
  });

  it('구원/로코코가 [떠오르는 구름] 착용 시 요구 공효가 -10% 완화된다', () => {
    const guwon = RESONATOR_BY_NAME['구원'];
    const spec: UserResonatorSpec = {
      ...createDefaultSpec(guwon),
      erPercent: 122,
      echoSet: '떠오르는 구름',
    };
    const evalRes = evaluateMemberSpec(guwon, spec, ['플로로', '칸타렐라', '구원']);
    expect(evalRes.effectiveErTarget).toBe(120);
    expect(evalRes.erStatus).toBe('ok');
  });

  it('브렌트는 공효 250% 미만 시 위험 경고가 뜨고 배터리 스텝이 필요하다', () => {
    const brant = RESONATOR_BY_NAME['브렌트'];
    const lowSpec: UserResonatorSpec = { ...createDefaultSpec(brant), erPercent: 235 };
    const highSpec: UserResonatorSpec = { ...createDefaultSpec(brant), erPercent: 265 };

    const low = evaluateMemberSpec(brant, lowSpec, ['장리', '브렌트', '루파']);
    expect(low.erStatus).toBe('warn');
    expect(low.erDeficit).toBe(15);
    expect(low.needsBatteryStep).toBe(true);

    const high = evaluateMemberSpec(brant, highSpec, ['장리', '브렌트', '루파']);
    expect(high.erStatus).toBe('ok');
    expect(high.needsBatteryStep).toBe(false);
  });

  it('모니에가 4성 [기묘한 울림] 착용 시 3코 공효 2개 필수 경고를 표시한다', () => {
    const mornye = RESONATOR_BY_NAME['모니에'];
    const spec: UserResonatorSpec = {
      ...createDefaultSpec(mornye),
      weaponName: '기묘한 울림',
      erPercent: 240,
    };
    const res = evaluateMemberSpec(mornye, spec, ['에이메스', '안나', '모니에']);
    expect(res.badges.some((b) => b.label.includes('3코 공효 2개 필수'))).toBe(true);
  });

  it('플로로와 루실라는 궁통 0으로 ER 경고 예외 처리된다', () => {
    for (const name of ['플로로', '루실라']) {
      const r = RESONATOR_BY_NAME[name];
      const spec: UserResonatorSpec = { ...createDefaultSpec(r), erPercent: 100 };
      const ev = evaluateMemberSpec(r, spec, [name, '칸타렐라', '구원']);
      expect(ev.erStatus).toBe('exempt');
      expect(ev.needsBatteryStep).toBe(false);
    }
  });

  it('벨리나 2돌 + 판타지 변주 시 사이클이 R 생략 초고속 모듈로 자동 치환된다', () => {
    const baseRot = synthesizeCustomRotation(['금희', '절지', '벨리나']);
    const specs: Record<string, UserResonatorSpec> = {
      금희: createDefaultSpec(RESONATOR_BY_NAME['금희']),
      절지: createDefaultSpec(RESONATOR_BY_NAME['절지']),
      벨리나: {
        ...createDefaultSpec(RESONATOR_BY_NAME['벨리나']),
        sequence: 2,
        weaponName: '판타지 변주',
        weaponRank: 5,
        erPercent: 225,
      },
    };
    const resolved = buildResolvedRotation(baseRot, specs);
    const verinaStep = resolved.loopSteps.find((s) => s.resonator === '벨리나');
    expect(verinaStep).toBeDefined();
    expect(verinaStep?.shortcutApplied).toContain('벨리나 S2');
    expect(verinaStep?.actions).not.toContain('R');
    expect(verinaStep?.estimatedSec).toBe(2.5);
  });

  it('ER 부족 공명자 스텝에는 자동으로 배터리 수급 스텝이 삽입된다', () => {
    const rot = ROTATIONS_DB.partyRotations.find((r) => r.id === 'rot_aemeath_anna_mornye')!;
    const specs: Record<string, UserResonatorSpec> = {
      에이메스: { ...createDefaultSpec(RESONATOR_BY_NAME['에이메스']), erPercent: 105 },
      안나: { ...createDefaultSpec(RESONATOR_BY_NAME['안나']), erPercent: 125 },
      모니에: { ...createDefaultSpec(RESONATOR_BY_NAME['모니에']), erPercent: 245 },
    };
    const resolved = buildResolvedRotation(rot, specs);
    const aemeathStep = resolved.loopSteps.find((s) => s.resonator === '에이메스')!;
    expect(aemeathStep.batteryInserted).toBe(true);
    expect(aemeathStep.actions).toContain('E/평 추가(배터리)');
  });

  it('이잘키표 미수록 공명자(산화 등)에는 최소 육성 권장 배지가 표시된다', () => {
    const sanhua = RESONATOR_BY_NAME['산화'];
    const ev = evaluateMemberSpec(sanhua, createDefaultSpec(sanhua), ['카멜리아', '산화', '파수인']);
    expect(ev.erStatus).toBe('minimal');
    expect(ev.badges.some((b) => b.label.includes('최소 육성'))).toBe(true);
  });

  it('공명자와 추천 파티 기본 정렬이 최신 출시 순서(안나 등 4.0 최신 우선)로 정렬된다', () => {
    expect(RESONATORS[0].name).toBe('안나');
    expect(RESONATORS[1].name).toBe('루시엘');
    expect(RESONATORS[2].name).toBe('릴리');

    const specs: Record<string, UserResonatorSpec> = {};
    for (const r of RESONATORS) {
      specs[r.name] = { ...createDefaultSpec(r), owned: false };
    }
    const latestRecs = recommendPartiesByRoster(PARTIES, specs, ROTATIONS_DB.partyRotations);
    expect(latestRecs[0].party.members).toContain('안나');

    specs['에이메스'].owned = true;
    specs['린네'].owned = true;
    specs['모니에'].owned = true;
    const ownedRecs = recommendPartiesByRoster(
      PARTIES,
      specs,
      ROTATIONS_DB.partyRotations,
      'owned',
    );
    expect(ownedRecs[0].ownedCount).toBe(3);
    expect(ownedRecs[0].party.members).toContain('에이메스');
  });

  it('기본 3-2-1 파티는 단일 사이클(hasDistinctOpening=false)이고, 오프닝 차이가 큰 파티(장브루·플로로·금희·에이메스 불꽃)만 오프닝 전환을 활성화한다', () => {
    const specs: Record<string, UserResonatorSpec> = {};
    for (const r of RESONATORS) specs[r.name] = createDefaultSpec(r);

    const standardRot = ROTATIONS_DB.partyRotations.find(
      (r) => r.id === 'rot_aemeath_anna_mornye',
    )!;
    expect(buildResolvedRotation(standardRot, specs).hasDistinctOpening).toBe(false);

    for (const id of [
      'rot_changli_brant_lupa',
      'rot_phrolova_cantarella_guwon',
      'rot_jinhsi_zhezhi_shorekeeper',
      'rot_aemeath_denia_chisa',
    ]) {
      const rot = ROTATIONS_DB.partyRotations.find((r) => r.id === id)!;
      const res = buildResolvedRotation(rot, specs);
      expect(res.hasDistinctOpening).toBe(true);
      expect(res.openingSteps.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('전체 63명(이잘키표 48명 + 나무위키/4.0 참고 15명) 전원의 기본 추천 무기와 에코 세트가 DB와 100% 정상 매칭된다', () => {
    const echoNames = new Set(ECHO_SETS.map((e) => e.name));
    for (const r of RESONATORS) {
      const spec = createDefaultSpec(r);
      expect(spec.weaponName, `${r.name} 기본 무기 매칭 실패`).not.toBe('');
      expect(WEAPON_BY_NAME[spec.weaponName], `${r.name} 무기 DB 누락`).toBeDefined();
      expect(WEAPON_BY_NAME[spec.weaponName].weaponType, `${r.name} 무기군 불일치`).toBe(r.weaponType);
      expect(WEAPON_BY_NAME[spec.weaponName].rarity, `${r.name} 3성 이하 무기 금지`).toBeGreaterThanOrEqual(4);
      expect(spec.echoSet, `${r.name} 기본 에코 세트 매칭 실패`).not.toBe('');
      expect(echoNames.has(spec.echoSet), `${r.name} 에코 DB 누락: ${spec.echoSet}`).toBe(true);
    }

    const byName = Object.fromEntries(RESONATORS.map((r) => [r.name, r]));
    expect(createDefaultSpec(byName['산화']).weaponName).toBe('천년의 회류');
    expect(createDefaultSpec(byName['산화']).echoSet).toBe('떠오르는 구름');
    expect(createDefaultSpec(byName['산화']).mainEcho).toBe('음험한 백로');
    expect(createDefaultSpec(byName['감심']).weaponName).toBe('바람의 악센트');
    expect(createDefaultSpec(byName['감심']).echoSet).toBe('떠오르는 구름');
    expect(createDefaultSpec(byName['도기']).weaponName).toBe('장야의 불빛');
    expect(createDefaultSpec(byName['도기']).echoSet).toBe('떠오르는 구름');
    expect(createDefaultSpec(byName['단근']).echoSet).toBe('빛을 삼키는 해');
    expect(createDefaultSpec(byName['단근']).mainEcho).toBe('악몽 · 크라운리스');
    expect(createDefaultSpec(byName['유호']).weaponName).toBe('바람의 악센트');
    expect(createDefaultSpec(byName['유호']).echoSet).toBe('야밤의 서리');
    expect(createDefaultSpec(byName['유호']).mainEcho).toBe('반디의 군세');
    expect(createDefaultSpec(byName['치샤']).echoSet).toBe('솟구치는 용암');
    expect(createDefaultSpec(byName['치샤']).mainEcho).toBe('악몽 · 지옥불 기사');
    expect(createDefaultSpec(byName['방랑자·전도']).echoSet).toBe('울려퍼지는 뇌음');
    expect(createDefaultSpec(byName['방랑자·전도']).mainEcho).toBe('악몽 · 천둥의 비늘');
    expect(createDefaultSpec(byName['루시엘']).weaponName).toBe('미야오');
    expect(createDefaultSpec(byName['루시엘']).echoSet).toBe('내일을 품은 맹세');
  });

  it('이잘키표 및 에코 세트 기준으로 공명자별 추천 메인 에코가 기본 자동 선택된다', () => {
    const byName = Object.fromEntries(RESONATORS.map((r) => [r.name, r]));
    expect(createDefaultSpec(byName['안나']).mainEcho).toBe('폴레모스');
    expect(createDefaultSpec(byName['모니에']).mainEcho).toBe('리액터 허스크');
    expect(createDefaultSpec(byName['에이메스']).mainEcho).toBe('시길룸');
    expect(createDefaultSpec(byName['카르티시아']).mainEcho).toBe('플뢰르 드 리스');
    expect(createDefaultSpec(byName['릴리']).mainEcho).toBe('해형살');
    expect(createDefaultSpec(byName['파수인']).mainEcho).toBe('돌아갈 곳이 없는 오류');
    expect(createDefaultSpec(byName['루크·헤르센']).mainEcho).toBe('트윈 노바·블레이드');
  });

  it('일반 공명자는 기준 공효 -5% 이내를 유효 허용 범위(배터리 미삽입)로 판정하고, 브렌트 250%만 예외 없이 엄격 경고한다', () => {
    const byName = Object.fromEntries(RESONATORS.map((r) => [r.name, r]));

    // 에이메스 기준 120%: 116%(-4%)는 허용 범위(ok, 배터리 없음), 114%(-6%)는 부족 경고(warn, 배터리 삽입)
    const aemSpec116 = { ...createDefaultSpec(byName['에이메스']), erPercent: 116 };
    const ev116 = evaluateMemberSpec(byName['에이메스'], aemSpec116, ['에이메스', '안나', '모니에']);
    expect(ev116.erStatus).toBe('ok');
    expect(ev116.needsBatteryStep).toBe(false);
    expect(ev116.badges[0]?.label).toContain('허용 범위');

    const aemSpec114 = { ...createDefaultSpec(byName['에이메스']), erPercent: 114 };
    const ev114 = evaluateMemberSpec(byName['에이메스'], aemSpec114, ['에이메스', '안나', '모니에']);
    expect(ev114.erStatus).toBe('warn');
    expect(ev114.needsBatteryStep).toBe(true);

    // 브렌트 248%(-2%)는 250% 5세트 하드컷 미달이므로 반드시 경고 유지
    const brantSpec248 = { ...createDefaultSpec(byName['브렌트']), erPercent: 248 };
    const evBrant = evaluateMemberSpec(byName['브렌트'], brantSpec248, ['장리', '브렌트', '루파']);
    expect(evBrant.erStatus).toBe('warn');
    expect(evBrant.needsBatteryStep).toBe(true);
  });

  it('에이메스 명함 정석 콤보(평2·E·평3·R1·강E·평3·강E·평꾹·R2)와 시그리카 자동 합성 정석 콤보가 정상 반영된다', () => {
    const specs: Record<string, UserResonatorSpec> = {};
    for (const r of RESONATORS) specs[r.name] = createDefaultSpec(r);

    const aemRot = ROTATIONS_DB.partyRotations.find(
      (r) => r.id === 'rot_aemeath_anna_mornye',
    )!;
    const resolved = buildResolvedRotation(aemRot, specs);
    const aemStep = resolved.loopSteps.find((s) => s.resonator === '에이메스')!;
    expect(aemStep.actions).toEqual([
      '변주', '평2', 'E', '평3', 'R1', '강E', '평3', '강E', '평꾹', 'R2', '반주→모니에',
    ]);

    const sigSynth = synthesizeCustomRotation(['시그리카', '구원', '파수인']);
    const sigStep = sigSynth.loopSteps.find((s) => s.resonator === '시그리카')!;
    expect(sigStep.actions).toContain('E꾹');
    expect(sigStep.actions).toContain('평3');
  });
});
