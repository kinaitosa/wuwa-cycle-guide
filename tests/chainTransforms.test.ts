import { describe, expect, it } from 'vitest';
import { RESONATORS, ROTATIONS_DB } from '../src/data';
import { buildResolvedRotation, createDefaultSpec } from '../src/engine/cycleEngine';
import type { UserResonatorSpec } from '../src/types/domain';

function makeDefaultSpecs(): Record<string, UserResonatorSpec> {
  const map: Record<string, UserResonatorSpec> = {};
  for (const r of RESONATORS) {
    map[r.name] = createDefaultSpec(r);
  }
  return map;
}

describe('공명 체인(돌파)별 사이클 액션키 자동 변동 검증', () => {
  it('카를로타 S1 적용 시 마무리 EE(영민 30pt)가 생략되고 파수인 S3 적용 시 평4가 생략된다', () => {
    const rot = ROTATIONS_DB.partyRotations.find(
      (r) => r.id === 'rot_carlotta_zhezhi_shorekeeper',
    )!;

    const specsS0 = makeDefaultSpecs();
    const resS0 = buildResolvedRotation(rot, specsS0);
    const carlS0 = resS0.loopSteps.find((s) => s.resonator === '카를로타')!;
    const skS0 = resS0.loopSteps.find((s) => s.resonator === '파수인')!;
    expect(carlS0.actions).toContain('EE(영민 30pt)');
    expect(skS0.actions).toContain('평4');

    const specsUp = makeDefaultSpecs();
    specsUp['카를로타'].sequence = 1;
    specsUp['파수인'].sequence = 3;
    const resUp = buildResolvedRotation(rot, specsUp);
    const carlS1 = resUp.loopSteps.find((s) => s.resonator === '카를로타')!;
    const skS3 = resUp.loopSteps.find((s) => s.resonator === '파수인')!;

    expect(carlS1.actions).not.toContain('EE(영민 30pt)');
    expect(carlS1.actions).toContain('EE(S1 즉만충)');
    expect(carlS1.estimatedSec).toBeLessThan(carlS0.estimatedSec);

    expect(skS3.actions).not.toContain('평4');
    expect(skS3.actions).toContain('R(S3 협주+20)');
    expect(skS3.estimatedSec).toBeLessThan(skS0.estimatedSec);
  });

  it('에이메스 S1 적용 시 평꾹→평2→R1로 단축되고 로코코 S1 적용 시 평4가 생략된다', () => {
    const aemRot = ROTATIONS_DB.partyRotations.find(
      (r) => r.id === 'rot_aemeath_anna_mornye',
    )!;
    const camRot = ROTATIONS_DB.partyRotations.find(
      (r) => r.id === 'rot_camellya_roccia_shorekeeper',
    )!;

    const specsS1 = makeDefaultSpecs();
    specsS1['에이메스'].sequence = 1;
    specsS1['로코코'].sequence = 1;

    const aemRes = buildResolvedRotation(aemRot, specsS1);
    const aemStep = aemRes.loopSteps.find((s) => s.resonator === '에이메스')!;
    expect(aemStep.actions).toContain('평꾹(S1 단축)');
    expect(aemStep.actions).not.toContain('E');
    expect(aemStep.shortcutApplied).toContain('에이메스 S1');

    const camRes = buildResolvedRotation(camRot, specsS1);
    const rocciaStep = camRes.loopSteps.find((s) => s.resonator === '로코코')!;
    expect(rocciaStep.actions).not.toContain('평4');
    expect(rocciaStep.actions).toContain('E(S1 상상력+200)');
  });

  it('플로로 S1은 오프닝(1사이클) 평타만 단축하고 루프는 원본을 유지한다', () => {
    const rot = ROTATIONS_DB.partyRotations.find(
      (r) => r.id === 'rot_phrolova_cantarella_guwon',
    )!;
    const specs = makeDefaultSpecs();
    specs['플로로'].sequence = 1;

    const res = buildResolvedRotation(rot, specs);
    const openingPhro = res.openingSteps.find(
      (s) => s.resonator === '플로로' && s.actions.includes('강공'),
    )!;
    const loopPhro = res.loopSteps.find((s) => s.resonator === '플로로')!;

    expect(openingPhro.actions).not.toContain('평(1)');
    expect(openingPhro.actions).not.toContain('평(2)');
    expect(openingPhro.shortcutApplied).toContain('플로로 S1');
    expect(loopPhro.actions).toContain('평(1)');
  });

  it('카멜리아 S6은 시들지 않는 꽃을 추가하고, 젠니 S6은 불빛+70 연장을 반영한다', () => {
    const camRot = ROTATIONS_DB.partyRotations.find(
      (r) => r.id === 'rot_camellya_roccia_shorekeeper',
    )!;
    const zaniRot = ROTATIONS_DB.partyRotations.find(
      (r) => r.id === 'rot_zani_phoebe_shorekeeper',
    )!;

    const specs = makeDefaultSpecs();
    specs['카멜리아'].sequence = 6;
    specs['젠니'].sequence = 6;

    const camRes = buildResolvedRotation(camRot, specs);
    const camStep = camRes.loopSteps.find((s) => s.resonator === '카멜리아')!;
    expect(camStep.actions).toContain('강E(S6 시들지 않는 꽃)');

    const zaniRes = buildResolvedRotation(zaniRot, specs);
    const zaniStep = zaniRes.loopSteps.find((s) => s.resonator === '젠니')!;
    expect(zaniStep.actions).toContain('평 연타(S6 불빛+70 연장)');
  });

  it('모니에 S3·릴리 S3·린네 S2 오프닝 단축이 정확히 반영된다', () => {
    const waveRot = ROTATIONS_DB.partyRotations.find(
      (r) => r.id === 'rot_aemeath_lynae_mornye',
    )!;
    const lilyRot = ROTATIONS_DB.partyRotations.find(
      (r) => r.id === 'rot_starfox_swaemyeong_lily',
    )!;

    const specs = makeDefaultSpecs();
    specs['모니에'].sequence = 3;
    specs['린네'].sequence = 2;
    specs['릴리'].sequence = 3;

    const waveRes = buildResolvedRotation(waveRot, specs);
    const mornyeStep = waveRes.loopSteps.find((s) => s.resonator === '모니에')!;
    const lynaeOpening = waveRes.openingSteps.find((s) => s.resonator === '린네')!;
    const lynaeLoop = waveRes.loopSteps.find((s) => s.resonator === '린네')!;

    expect(mornyeStep.actions).toContain('E(S3 협주+25·만충)');
    expect(lynaeOpening.actions).toContain('평꾹(S2 스펙트럼 만충)');
    expect(lynaeOpening.actions).not.toContain('E(스펙트럼 120)');
    expect(lynaeLoop.actions).toContain('E(스펙트럼 120)');

    const lilyRes = buildResolvedRotation(lilyRot, specs);
    const lilyStep = lilyRes.loopSteps.find((s) => s.resonator === '릴리')!;
    expect(lilyStep.actions).not.toContain('평/E');
    expect(lilyStep.actions).toContain('R(S3 협주+10)');
  });
});
