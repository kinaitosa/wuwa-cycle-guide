import { describe, expect, it } from 'vitest';
import { PARTIES, RESONATORS, RESONATOR_BY_NAME, ROTATIONS_DB } from '../src/data';
import { createDefaultSpec } from '../src/engine/cycleEngine';
import {
  buildPartyGroups,
  evaluatePartyGroups,
  resolveGroupRotation,
} from '../src/engine/partyGroups';
import type { UserResonatorSpec } from '../src/types/domain';

describe('중복 파티 통합 및 2·3번 슬롯 교체 엔진 검증', () => {
  const groups = buildPartyGroups(PARTIES);

  it('원본 43개 중복 파티가 메인 딜러·아키타입 기준 중복 없는 통합 그룹으로 압축된다', () => {
    expect(groups.length).toBeLessThan(PARTIES.length);
    const sigrikaEco = groups.find(
      (g) => g.slot1 === '시그리카' && g.archetype === '에코',
    );
    expect(sigrikaEco).toBeDefined();
    expect(sigrikaEco?.slot2Options).toContain('구원');
    expect(sigrikaEco?.slot2Options).toContain('루실라');
    expect(sigrikaEco?.slot3Options).toContain('릴리');
    expect(sigrikaEco?.slot3Options.length).toBeGreaterThanOrEqual(2);
  });

  it('에이메스 조화 파동 그룹에서 2번(안나/린네)이 통합되고 최신순 최상단에 위치한다', () => {
    const specs: Record<string, UserResonatorSpec> = {};
    for (const r of RESONATORS) specs[r.name] = createDefaultSpec(r);

    const aemeathWave = groups.find(
      (g) => g.slot1 === '에이메스' && g.archetype === '조화 파동',
    );
    expect(aemeathWave).toBeDefined();
    expect(aemeathWave?.slot2Options).toContain('안나');
    expect(aemeathWave?.slot2Options).toContain('린네');

    const evaluated = evaluatePartyGroups(
      groups,
      specs,
      ROTATIONS_DB.partyRotations,
      {},
      'latest',
    );
    expect(evaluated[0].group.slot2Options).toContain('안나');
  });

  it('시그리카 에코 파티에서 2번을 구원 → 루실라, 3번을 릴리 → 벨리나(2돌+판타지변주)로 바꾸면 사이클과 반주 대상이 즉시 갱신된다', () => {
    const specs: Record<string, UserResonatorSpec> = {};
    for (const r of RESONATORS) specs[r.name] = createDefaultSpec(r);
    specs['벨리나'] = {
      ...createDefaultSpec(RESONATOR_BY_NAME['벨리나']),
      sequence: 2,
      weaponName: '판타지 변주',
      weaponRank: 5,
      erPercent: 230,
    };

    const sigrikaEco = groups.find(
      (g) => g.slot1 === '시그리카' && g.archetype === '에코',
    )!;

    const rotGuwon = resolveGroupRotation(
      sigrikaEco,
      '구원',
      '릴리',
      specs,
      ROTATIONS_DB.partyRotations,
    );
    expect(rotGuwon.loopSteps.find((s) => s.slot === 2)?.resonator).toBe('구원');
    expect(rotGuwon.loopSteps.find((s) => s.slot === 3)?.actions).toContain('반주→구원');

    const rotLucillaVerina = resolveGroupRotation(
      sigrikaEco,
      '루실라',
      '벨리나',
      specs,
      ROTATIONS_DB.partyRotations,
    );
    const s2 = rotLucillaVerina.loopSteps.find((s) => s.slot === 2)!;
    const s3 = rotLucillaVerina.loopSteps.find((s) => s.slot === 3)!;
    expect(s2.resonator).toBe('루실라');
    expect(s2.evaluation.erStatus).toBe('exempt'); // 루실라 궁통 0 자동 반영!
    expect(s3.resonator).toBe('벨리나');
    expect(s3.shortcutApplied).toContain('벨리나 S2'); // 벨리나 S2 초고속 모듈 자동 치환!
    expect(s3.actions).toContain('반주→루실라'); // 반주 화살표도 자동 갱신!
  });

  it('에이메스 조화 파동 파티와 불꽃 파티가 서로의 타 아키타입 후보 없이 깔끔히 분리된다', () => {
    const aemeathWave = groups.find(
      (g) => g.slot1 === '에이메스' && g.archetype === '조화 파동',
    );
    const aemeathFlame = groups.find(
      (g) => g.slot1 === '에이메스' && g.archetype === '불꽃',
    );
    expect(aemeathWave).toBeDefined();
    expect(aemeathFlame).toBeDefined();

    // 조화 파동에는 린네/안나만 포함되고 불꽃(데니아)/해킹(레베카)이 섞이지 않는다
    expect(aemeathWave?.slot2Options).toEqual(['린네', '안나']);
    expect(aemeathWave?.slot2Options).not.toContain('데니아');
    expect(aemeathWave?.slot2Options).not.toContain('레베카');

    // 불꽃에는 데니아만 포함되고 서리(루실라)/풍식(샤콘)이 섞이지 않는다
    expect(aemeathFlame?.slot2Options).toEqual(['데니아']);
    expect(aemeathFlame?.slot2Options).not.toContain('루실라');
    expect(aemeathFlame?.slot2Options).not.toContain('샤콘');

    // 양양·현령 암흑 파티는 치사(2번)와 수수/파수인/벨리나/모니에(3번)가 중복 없이 분리된다
    const yangyangDark = groups.find(
      (g) => g.slot1 === '양양·현령' && g.archetype === '암흑',
    );
    expect(yangyangDark).toBeDefined();
    expect(yangyangDark?.slot2Options).toEqual(['치사']);
    expect(yangyangDark?.slot3Options).toContain('수수');
    expect(yangyangDark?.slot3Options).not.toContain('치사');
  });

  it('여우의 별자리 합일 파티는 3→2→1→2→1(5스텝) 순환이며 3번을 파수인으로 교체해도 5스텝 구조가 유지된다', () => {
    const specs: Record<string, UserResonatorSpec> = {};
    for (const r of RESONATORS) specs[r.name] = createDefaultSpec(r);

    const starfoxGroup = groups.find(
      (g) => g.slot1 === '여우의 별자리' && g.archetype === '합일',
    )!;
    expect(starfoxGroup).toBeDefined();

    const withLily = resolveGroupRotation(
      starfoxGroup,
      '쇄명',
      '릴리',
      specs,
      ROTATIONS_DB.partyRotations,
    );
    expect(withLily.loopSteps.map((s) => s.slot)).toEqual([3, 2, 1, 2, 1]);
    expect(withLily.loopSteps.map((s) => s.resonator)).toEqual([
      '릴리',
      '쇄명',
      '여우의 별자리',
      '쇄명',
      '여우의 별자리',
    ]);
    expect(withLily.loopSteps[2].actions).toContain('반주→쇄명');
    expect(withLily.loopSteps[4].actions).toContain('반주→릴리');

    const withSk = resolveGroupRotation(
      starfoxGroup,
      '쇄명',
      '파수인',
      specs,
      ROTATIONS_DB.partyRotations,
    );
    expect(withSk.loopSteps.map((s) => s.slot)).toEqual([3, 2, 1, 2, 1]);
    expect(withSk.loopSteps[0].resonator).toBe('파수인');
    expect(withSk.loopSteps[4].actions).toContain('반주→파수인');
  });

  it('플로로 에코 파티는 칸타렐라 2번 고정, 구원·로코코·파수인·벨리나가 3번 교체 후보(루실라 제외)로 배치된다', () => {
    const phrolovaEco = groups.find(
      (g) => g.slot1 === '플로로' && g.archetype === '에코',
    );
    expect(phrolovaEco).toBeDefined();
    expect(phrolovaEco?.slot2Options).toEqual(['칸타렐라']);
    expect(phrolovaEco?.slot3Options).toEqual(['구원', '로코코', '파수인', '벨리나']);
    expect(phrolovaEco?.slot3Options).not.toContain('루실라');
  });

  it('여우의 별자리 전자 파티는 합일 5스텝을 상속하지 않고 정석 3-2-1(3스텝) 사이클로 생성된다', () => {
    const specs: Record<string, UserResonatorSpec> = {};
    for (const r of RESONATORS) specs[r.name] = createDefaultSpec(r);

    const starfoxElectro = groups.find(
      (g) => g.slot1 === '여우의 별자리' && g.archetype === '전자',
    )!;
    expect(starfoxElectro).toBeDefined();

    const resolved = resolveGroupRotation(
      starfoxElectro,
      '방랑자·전도',
      '수수',
      specs,
      ROTATIONS_DB.partyRotations,
    );
    expect(resolved.loopSteps.map((s) => s.slot)).toEqual([3, 2, 1]);
    expect(resolved.loopSteps.map((s) => s.resonator)).toEqual([
      '수수',
      '방랑자·전도',
      '여우의 별자리',
    ]);
  });
});
