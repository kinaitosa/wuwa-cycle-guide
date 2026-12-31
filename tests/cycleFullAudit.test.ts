import { describe, expect, it } from 'vitest';
import { PARTIES, RESONATORS, ROTATIONS_DB } from '../src/data';
import {
  DEFAULT_DUALSENSE_BINDINGS,
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SWITCH_BINDINGS,
  DEFAULT_XBOX_BINDINGS,
  formatActionToken,
} from '../src/engine/actionFormatter';
import {
  getNextTrackerStepIndex,
  orderTrackerSteps,
  processTrackerKeyInput,
  resolveActionRequirement,
  type ActionTrackerState,
} from '../src/engine/actionTracker';
import { buildResolvedRotation, createDefaultSpec } from '../src/engine/cycleEngine';
import { appendKeyHistory } from '../src/engine/keyHistory';
import { buildPartyGroups, resolveActiveAppRotation } from '../src/engine/partyGroups';
import type {
  ActionDisplayMode,
  InputDeviceMode,
  KeyHistoryItem,
  UserResonatorSpec,
} from '../src/types/domain';

function buildDefaultSpecsMap(): Record<string, UserResonatorSpec> {
  const map: Record<string, UserResonatorSpec> = {};
  for (const r of RESONATORS) {
    map[r.name] = { ...createDefaultSpec(r), owned: true };
  }
  return map;
}

describe('전체 사이클·표기·추적·키입력 기록 전수 검증 (16개 프리셋 + 30개 통합 파티 × 3입력모드)', () => {
  const specs = buildDefaultSpecsMap();
  const groups = buildPartyGroups(PARTIES);

  const inputModes: Array<{
    mode: InputDeviceMode;
    pad: typeof DEFAULT_XBOX_BINDINGS;
  }> = [
    { mode: 'keyboard', pad: DEFAULT_XBOX_BINDINGS },
    { mode: 'xbox', pad: DEFAULT_XBOX_BINDINGS },
    { mode: 'dualsense', pad: DEFAULT_DUALSENSE_BINDINGS },
    { mode: 'switch', pad: DEFAULT_SWITCH_BINDINGS },
  ];
  const displayModes: ActionDisplayMode[] = ['keybind', 'korean', 'both'];

  it('모든 16개 내장 프리셋 사이클이 3가지 입력 모드 × 3가지 표기 모드에서 깨짐 없이 포맷되고 2사이클 끝까지 완주된다', () => {
    for (const rot of ROTATIONS_DB.partyRotations) {
      const resolved = buildResolvedRotation(rot, specs);
      const phases = resolved.hasDistinctOpening
        ? [resolved.openingSteps, resolved.loopSteps]
        : [resolved.loopSteps];

      // starterStep 정합성: 단일 사이클 & 첫 스텝이 슬롯 3일 때만 존재하며 반주 대상이 2번째 스텝과 일치해야 함
      if (resolved.starterStep) {
        expect(resolved.hasDistinctOpening).toBe(false);
        expect(resolved.loopSteps[0]?.slot).toBe(3);
        const lastAction =
          resolved.starterStep.actions[resolved.starterStep.actions.length - 1] ?? '';
        expect(lastAction).toContain(resolved.loopSteps[1].resonator);
      }

      for (const rawSteps of phases) {
        const starter = !resolved.hasDistinctOpening ? resolved.starterStep : undefined;
        const ordered = orderTrackerSteps(rawSteps, starter);
        // 원본 순서 보존 확인 (starter 제외)
        const body = starter ? ordered.slice(1) : ordered;
        expect(body.map((s) => s.slot)).toEqual(rawSteps.map((s) => s.slot));

        for (const { mode, pad } of inputModes) {
          // 1) 모든 토큰 포맷 이상 유무 검증
          for (const step of ordered) {
            expect(step.actions.length).toBeGreaterThan(0);
            for (const act of step.actions) {
              for (const dm of displayModes) {
                const formatted = formatActionToken(act, dm, DEFAULT_KEY_BINDINGS, mode, pad);
                expect(formatted.trim().length).toBeGreaterThan(0);
                expect(formatted).not.toContain('undefined');
                expect(formatted).not.toContain('NaN');
                expect(formatted).not.toContain('××');
                expect(formatted).not.toContain('R21');
                expect(formatted).not.toContain('R22');
                expect(formatted).not.toContain('특수X꾹');
                expect(formatted).not.toContain('특수□꾹');
              }
            }
          }

          // 2) 2사이클 연속 키 입력 완주 시뮬레이션 (멈춤/무한루프 여부 확인)
          let st: ActionTrackerState = { stepIndex: 0, actionIndex: 0, hitCount: 0 };
          let completedCycles = 0;
          let keyHist: KeyHistoryItem[] = [];
          let guard = 0;

          while (completedCycles < 2 && guard < 300) {
            guard++;
            const curStep = ordered[st.stepIndex];
            const { nextStepIndex } = getNextTrackerStepIndex(st.stepIndex, ordered);
            const nextStep = ordered[nextStepIndex];
            const curAct = curStep.actions[st.actionIndex];
            const req = resolveActionRequirement(
              curAct,
              curStep,
              nextStep,
              DEFAULT_KEY_BINDINGS,
              mode,
              pad,
              ordered,
              st.actionIndex,
            );

            expect(req.expectedKeys.length).toBeGreaterThan(0);
            expect(req.requiredCount).toBeGreaterThanOrEqual(1);

            const sig = {
              code: req.expectedKeys[0],
              kind: req.requiresHold ? ('hold' as const) : ('press' as const),
            };
            const res = processTrackerKeyInput(
              st,
              sig,
              ordered,
              DEFAULT_KEY_BINDINGS,
              mode,
              pad,
            );
            expect(res.matched).toBe(true);
            keyHist = appendKeyHistory(
              keyHist,
              sig,
              DEFAULT_KEY_BINDINGS,
              mode,
              pad,
              1000 + guard * 120,
            );
            st = res.nextState;
            if (res.completedCycle) {
              completedCycles++;
            }
          }

          expect(completedCycles).toBe(2);
          expect(keyHist.length).toBeGreaterThan(0);
          // 1사이클 후 starterStep(index 0)으로 돌아가지 않고 루프 시작(index 1)으로 진입 확인
          if (starter) {
            expect(st.stepIndex).toBe(1);
          }
        }
      }
    }
  });

  it('모든 30개 통합 파티 그룹도 3가지 입력 모드에서 1사이클 이상 끊김 없이 완주된다', () => {
    expect(groups.length).toBeGreaterThanOrEqual(25);
    for (const grp of groups) {
      const resolved = resolveActiveAppRotation({
        groups,
        activeGroupId: grp.id,
        groupSlotOverrides: {},
        selectedRotationId: '',
        customRotations: [],
        customPartyMembers: [grp.slot1, grp.slot2Options[0], grp.slot3Options[0]],
        specs,
      });

      const starter = !resolved.hasDistinctOpening ? resolved.starterStep : undefined;
      const ordered = orderTrackerSteps(resolved.loopSteps, starter);
      expect(ordered.length).toBeGreaterThanOrEqual(3);

      for (const { mode, pad } of inputModes) {
        let st: ActionTrackerState = { stepIndex: 0, actionIndex: 0, hitCount: 0 };
        let completed = false;
        let guard = 0;
        while (!completed && guard < 200) {
          guard++;
          const curStep = ordered[st.stepIndex];
          const { nextStepIndex } = getNextTrackerStepIndex(st.stepIndex, ordered);
          const req = resolveActionRequirement(
            curStep.actions[st.actionIndex],
            curStep,
            ordered[nextStepIndex],
            DEFAULT_KEY_BINDINGS,
            mode,
            pad,
            ordered,
            st.actionIndex,
          );
          const res = processTrackerKeyInput(
            st,
            { code: req.expectedKeys[0], kind: req.requiresHold ? 'hold' : 'press' },
            ordered,
            DEFAULT_KEY_BINDINGS,
            mode,
            pad,
          );
          expect(res.matched).toBe(true);
          st = res.nextState;
          if (res.completedCycle) completed = true;
        }
        expect(completed).toBe(true);
      }
    }
  });
});
