import { describe, expect, it } from 'vitest';
import {
  buildSafeCycleFilename,
  deriveMembersFromSteps,
  parseCycleFromJson,
  serializeCycleToJson,
} from '../src/engine/cycleIo';
import type { PartyRotation } from '../src/types/domain';

describe('퀵스왑 다중 스텝 사이클 내보내기/불러오기 검증', () => {
  const quickswapCycle: PartyRotation = {
    id: 'custom_qs_changli_brant_lupa',
    partyId: null,
    name: '장리·브렌트·루파 퀵스왑 5스텝',
    archetype: '퀵스왑',
    members: ['장리', '브렌트', '루파'],
    durationSource: 'user_custom',
    openingNote: '장리 E 후 즉시 브렌트 퀵스왑 연계',
    memo: '1사이클: 브렌트 해방 공효 250% 필수\n2사이클: 루파 반주 직후 장리 해방 콤보 연결',
    openingSteps: [
      { slot: 1, resonator: '장리', actions: ['E', '교대'], estimatedSec: 1.5, note: '심안 예열' },
      { slot: 3, resonator: '브렌트', actions: ['E', '공평', '교대'], estimatedSec: 2.5, note: '' },
      { slot: 2, resonator: '루파', actions: ['E', 'R', '반주→장리'], estimatedSec: 4.0, note: '' },
      { slot: 1, resonator: '장리', actions: ['변주', '강공', 'R', '강공', '반주→브렌트'], estimatedSec: 6.0, note: '' },
    ],
    loopSteps: [
      { slot: 3, resonator: '브렌트', actions: ['변주', 'R', '공평', '강E', '반주→루파'], estimatedSec: 5.5, note: '' },
      { slot: 2, resonator: '루파', actions: ['변주', 'E', '교대'], estimatedSec: 2.0, note: '퀵스왑 1' },
      { slot: 1, resonator: '장리', actions: ['E', '심안·정복', '교대'], estimatedSec: 2.0, note: '퀵스왑 2' },
      { slot: 2, resonator: '루파', actions: ['R', '공평3', '반주→장리'], estimatedSec: 3.5, note: '' },
      { slot: 1, resonator: '장리', actions: ['변주', '강공', 'R', '강공', 'Q', '반주→브렌트'], estimatedSec: 6.5, note: '' },
    ],
    warnings: ['퀵스왑 타이밍 주의'],
    isCustom: true,
  };

  it('5스텝 퀵스왑 사이클을 JSON으로 내보내고 다시 불러오면 모든 스텝과 순서가 보존된다', () => {
    const json = serializeCycleToJson(quickswapCycle);
    const parsed = parseCycleFromJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.cycle.name).toBe('장리·브렌트·루파 퀵스왑 5스텝');
    expect(parsed.cycle.loopSteps).toHaveLength(5);
    expect(parsed.cycle.openingSteps).toHaveLength(4);
    expect(parsed.cycle.loopSteps.map((s) => s.slot)).toEqual([3, 2, 1, 2, 1]);
    expect(parsed.cycle.members).toEqual(['장리', '루파', '브렌트']);
    expect(parsed.cycle.memo).toBe(
      '1사이클: 브렌트 해방 공효 250% 필수\n2사이클: 루파 반주 직후 장리 해방 콤보 연결',
    );
    expect(parsed.cycle.isCustom).toBe(true);
  });

  it('중복 슬롯이 많은 퀵스왑 스텝에서도 파티원 3명을 슬롯 1·2·3 순으로 깔끔히 추출한다', () => {
    expect(deriveMembersFromSteps(quickswapCycle.loopSteps)).toEqual([
      '장리',
      '루파',
      '브렌트',
    ]);
  });

  it('잘못된 JSON이나 loopSteps 누락 파일은 명확한 오류를 반환한다', () => {
    const invalid = parseCycleFromJson('{"hello": "world"}');
    expect(invalid.ok).toBe(false);
    const broken = parseCycleFromJson('{broken json');
    expect(broken.ok).toBe(false);
    expect(buildSafeCycleFilename('장리/브렌트:퀵스왑*테스트')).toBe(
      '장리_브렌트_퀵스왑_테스트.json',
    );
  });
});
