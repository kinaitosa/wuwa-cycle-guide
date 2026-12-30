import { describe, expect, it } from 'vitest';
import {
  getWatchedBindingKeys,
  orderTrackerSteps,
  processTrackerKeyInput,
  resolveActionRequirement,
  stepTrackerManually,
  type ActionTrackerState,
} from '../src/engine/actionTracker';
import type { InGameKeyBindings, ResolvedRotationStep } from '../src/types/domain';

function makeStep(
  slot: 1 | 2 | 3,
  resonator: string,
  actions: string[],
): ResolvedRotationStep {
  return {
    slot,
    resonator,
    actions,
    originalActions: actions,
    estimatedSec: 5,
    note: '',
    batteryInserted: false,
    evaluation: {
      resonatorName: resonator,
      erStatus: 'ok',
      effectiveErTarget: 120,
      erDeficit: 0,
      badges: [],
      useVerinaFastModule: false,
      needsBatteryStep: false,
    },
  };
}

const DEFAULT_BINDINGS: InGameKeyBindings = {
  skill: 'E',
  liberation: 'R',
  echo: 'Q',
  tuneBreak: 'F',
};

describe('세부 진행 체크(키 입력 연동) 엔진 검증', () => {
  const steps: ResolvedRotationStep[] = [
    makeStep(3, '모니에', ['변주', 'E', '평꾹(반전)', 'R', 'Q', '반주→안나']),
    makeStep(2, '안나', ['변주', 'E', '평3', 'R', '반주→에이메스']),
    makeStep(1, '에이메스', ['변주', '평2', '강E', 'R1', 'R2', '반주→모니에']),
  ];

  it('평3은 좌클릭 3회, 평꾹은 홀드, Q↔R 스왑은 바뀐 키로 정확히 요구한다', () => {
    const swapped: InGameKeyBindings = {
      skill: 'E',
      liberation: 'Q',
      echo: 'R',
      tuneBreak: 'F',
    };

    const reqNormal3 = resolveActionRequirement('평3', steps[1], steps[2], DEFAULT_BINDINGS);
    expect(reqNormal3.expectedKeys).toEqual(['LMB']);
    expect(reqNormal3.requiredCount).toBe(3);
    expect(reqNormal3.requiresHold).toBe(false);

    const reqHold = resolveActionRequirement('평꾹(반전)', steps[0], steps[1], DEFAULT_BINDINGS);
    expect(reqHold.expectedKeys).toEqual(['LMB']);
    expect(reqHold.requiresHold).toBe(true);
    expect(reqHold.requiredCount).toBe(1);

    const reqLibSwapped = resolveActionRequirement('R', steps[0], steps[1], swapped);
    expect(reqLibSwapped.expectedKeys).toEqual(['Q']);

    const reqEchoSwapped = resolveActionRequirement('Q', steps[0], steps[1], swapped);
    expect(reqEchoSwapped.expectedKeys).toEqual(['R']);
  });

  it('평꾹은 일반 클릭(press)에는 넘어가지 않고 홀드(hold) 입력 시에만 통과한다', () => {
    let st: ActionTrackerState = { stepIndex: 0, actionIndex: 2, hitCount: 0 }; // 평꾹(반전)
    const pressed = processTrackerKeyInput(st, { code: 'LMB', kind: 'press' }, steps, DEFAULT_BINDINGS);
    expect(pressed.matched).toBe(false);
    expect(pressed.nextState.actionIndex).toBe(2);

    const held = processTrackerKeyInput(st, { code: 'LMB', kind: 'hold' }, steps, DEFAULT_BINDINGS);
    expect(held.matched).toBe(true);
    expect(held.nextState).toEqual({ stepIndex: 0, actionIndex: 3, hitCount: 0 }); // R로 이동
  });

  it('평3은 좌클릭 1→2→3회 카운트 후 다음 액션으로 넘어가고, 반주→안나는 슬롯 2 키 1회로 다음 변주까지 자동 통과한다', () => {
    // 모니에 마지막 액션 '반주→안나' (step 0, action 5)
    let st: ActionTrackerState = { stepIndex: 0, actionIndex: 5, hitCount: 0 };
    const swappedToAnna = processTrackerKeyInput(st, { code: '2', kind: 'press' }, steps, DEFAULT_BINDINGS);
    expect(swappedToAnna.matched).toBe(true);
    // 안나(step 1)의 action 0('변주')를 자동 통과해 action 1('E')에 즉시 안착!
    expect(swappedToAnna.nextState).toEqual({ stepIndex: 1, actionIndex: 1, hitCount: 0 });

    // 안나 E 입력 → action 2('평3')
    st = processTrackerKeyInput(swappedToAnna.nextState, { code: 'E', kind: 'press' }, steps, DEFAULT_BINDINGS).nextState;
    expect(st).toEqual({ stepIndex: 1, actionIndex: 2, hitCount: 0 });

    // 평3: 1회, 2회, 3회 카운트
    st = processTrackerKeyInput(st, { code: 'LMB', kind: 'press' }, steps, DEFAULT_BINDINGS).nextState;
    expect(st).toEqual({ stepIndex: 1, actionIndex: 2, hitCount: 1 });
    st = processTrackerKeyInput(st, { code: 'LMB', kind: 'press' }, steps, DEFAULT_BINDINGS).nextState;
    expect(st).toEqual({ stepIndex: 1, actionIndex: 2, hitCount: 2 });
    st = processTrackerKeyInput(st, { code: 'LMB', kind: 'press' }, steps, DEFAULT_BINDINGS).nextState;
    expect(st).toEqual({ stepIndex: 1, actionIndex: 3, hitCount: 0 }); // R로 전진
  });

  it('마지막 스텝의 반주→모니에에서 3번 키 입력 시 completedCycle=true로 첫 스텝의 첫 스킬로 순환한다', () => {
    const st: ActionTrackerState = { stepIndex: 2, actionIndex: 5, hitCount: 0 }; // 반주→모니에
    const res = processTrackerKeyInput(st, { code: '3', kind: 'press' }, steps, DEFAULT_BINDINGS);
    expect(res.matched).toBe(true);
    expect(res.completedCycle).toBe(true);
    // 모니에(step 0)의 변주(0)를 자동 통과해 E(1)로 바로 순환
    expect(res.nextState).toEqual({ stepIndex: 0, actionIndex: 1, hitCount: 0 });
  });

  it('첫 사이클 변주 상태에서 슬롯 키 대신 바로 다음 액션 키(E 또는 평타)를 누르면 변주를 자동 통과하고 해당 액션까지 이어진다', () => {
    // 모니에: ['변주', 'E', '평꾹(반전)', 'R', 'Q', '반주→안나']
    const startState: ActionTrackerState = { stepIndex: 0, actionIndex: 0, hitCount: 0 };
    // 변주 상태에서 E를 바로 누르면 변주 + E를 통과해 action 2('평꾹(반전)')로 이동
    const pressE = processTrackerKeyInput(
      startState,
      { code: 'E', kind: 'press' },
      steps,
      DEFAULT_BINDINGS,
    );
    expect(pressE.matched).toBe(true);
    expect(pressE.nextState).toEqual({ stepIndex: 0, actionIndex: 2, hitCount: 0 });

    // 상관없는 R 키는 무시
    const pressR = processTrackerKeyInput(
      startState,
      { code: 'R', kind: 'press' },
      steps,
      DEFAULT_BINDINGS,
    );
    expect(pressR.matched).toBe(false);
    expect(pressR.nextState).toEqual(startState);

    // 에이메스: ['변주', '평2', '강E', ...] — 변주 상태에서 좌클릭 1회 시 변주 통과 + 평2 1/2로 진입
    const aemStart: ActionTrackerState = { stepIndex: 2, actionIndex: 0, hitCount: 0 };
    const pressLmb = processTrackerKeyInput(
      aemStart,
      { code: 'LMB', kind: 'press' },
      steps,
      DEFAULT_BINDINGS,
    );
    expect(pressLmb.matched).toBe(true);
    expect(pressLmb.nextState).toEqual({ stepIndex: 2, actionIndex: 1, hitCount: 1 });
  });

  it('[시작 3 / 슬롯 3 / 슬롯 2 / 슬롯 1] 4행 구조에서 1사이클은 시작3→2→1, 2사이클부터는 3→2→1로 자동 순환한다', () => {
    const starter3: ResolvedRotationStep = {
      ...makeStep(3, '모니에', ['교대', '평3', '강공(광역관측)', 'E', '평꾹(반전)', 'R', 'Q', '반주→안나']),
      isStarter: true,
    };
    const fourRows = orderTrackerSteps(steps, starter3);
    expect(fourRows).toHaveLength(4);
    expect(fourRows[0].isStarter).toBe(true);
    expect(fourRows.map((s) => s.slot)).toEqual([3, 3, 2, 1]);

    // 시작3(0)에서 '교대' 상태에서 바로 좌클릭 → 교대 통과 + 평3 1/3
    let st: ActionTrackerState = { stepIndex: 0, actionIndex: 0, hitCount: 0 };
    st = processTrackerKeyInput(st, { code: 'LMB', kind: 'press' }, fourRows, DEFAULT_BINDINGS).nextState;
    expect(st).toEqual({ stepIndex: 0, actionIndex: 1, hitCount: 1 });

    // 시작3(0) 마지막 '반주→안나'에서 2번 키 → 슬롯3 루프(1)를 건너뛰고 슬롯2 안나(2)의 'E'(1)로 직행!
    const fromStarterOutro = processTrackerKeyInput(
      { stepIndex: 0, actionIndex: 7, hitCount: 0 },
      { code: '2', kind: 'press' },
      fourRows,
      DEFAULT_BINDINGS,
    );
    expect(fromStarterOutro.matched).toBe(true);
    expect(fromStarterOutro.nextState).toEqual({ stepIndex: 2, actionIndex: 1, hitCount: 0 });

    // 슬롯1 에이메스(3) 마지막 '반주→모니에'에서 3번 키 → 시작3(0)을 건너뛰고 슬롯3 루프(1)의 'E'(1)로 순환!
    const toLoop2 = processTrackerKeyInput(
      { stepIndex: 3, actionIndex: 5, hitCount: 0 },
      { code: '3', kind: 'press' },
      fourRows,
      DEFAULT_BINDINGS,
    );
    expect(toLoop2.matched).toBe(true);
    expect(toLoop2.completedCycle).toBe(true);
    expect(toLoop2.nextState).toEqual({ stepIndex: 1, actionIndex: 1, hitCount: 0 });
  });

  it('수동 보정(Alt+D / Alt+A)과 감시 키 추출이 정상 동작한다', () => {
    const fwd = stepTrackerManually({ stepIndex: 0, actionIndex: 5, hitCount: 0 }, 1, steps);
    expect(fwd).toEqual({ stepIndex: 1, actionIndex: 0, hitCount: 0 });
    const bwd = stepTrackerManually(fwd, -1, steps);
    expect(bwd).toEqual({ stepIndex: 0, actionIndex: 5, hitCount: 0 });

    const keys = getWatchedBindingKeys({ skill: 'E', liberation: 'Q', echo: 'R', tuneBreak: 'F' });
    expect(keys).toEqual(expect.arrayContaining(['1', '2', '3', 'E', 'Q', 'R', 'F']));
  });
});
