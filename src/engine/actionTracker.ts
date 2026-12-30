import { classifyActionToken, DEFAULT_KEY_BINDINGS } from './actionFormatter';
import type { InGameKeyBindings, ResolvedRotationStep } from '../types/domain';

export type TrackedKeyCode = string; // 'LMB' | 'RMB' | 'SPACE' | 'SHIFT' | '1' | '2' | '3' | 'E' | 'R' | 'Q' | 'F' ...

export interface KeyInputSignal {
  code: TrackedKeyCode;
  kind: 'press' | 'hold';
}

export interface ActionKeyRequirement {
  expectedKeys: TrackedKeyCode[];
  requiredCount: number;
  requiresHold: boolean;
  autoSkipNextIntro: boolean;
  /** 오버레이 칩에 보조 표시할 짧은 키 힌트 (예: '클릭×3', '꾹', '[2]') */
  badgeHint: string;
}

export interface ActionTrackerState {
  stepIndex: number;
  actionIndex: number;
  hitCount: number;
}

export interface TrackerTransitionResult {
  matched: boolean;
  completedCycle: boolean;
  nextState: ActionTrackerState;
}

/**
 * OverlayHud의 3-2-1 시각 정렬과 완전히 동일한 순서로 스텝을 정렬한다.
 * starterStep(3번 캐릭터 시작 사이클)이 있으면 맨 앞에 추가해 [시작3, 3, 2, 1] 4행으로 구성한다.
 */
export function orderTrackerSteps(
  steps: ResolvedRotationStep[],
  starterStep?: ResolvedRotationStep,
): ResolvedRotationStep[] {
  const bySlot = new Map<number, ResolvedRotationStep>();
  for (const s of steps) {
    if (!bySlot.has(s.slot)) bySlot.set(s.slot, s);
  }
  const ordered =
    bySlot.has(3) && bySlot.has(2) && bySlot.has(1) && steps.length === 3
      ? [bySlot.get(3)!, bySlot.get(2)!, bySlot.get(1)!]
      : steps;

  if (starterStep) {
    return [starterStep, ...ordered];
  }
  return ordered;
}

/**
 * 현재 스텝의 실제 다음 실행 스텝 인덱스를 계산한다.
 * - [시작3, 슬롯3, 슬롯2, 슬롯1] 구조에서:
 *   - 시작3(0) 완료 후 → 슬롯3(1)을 건너뛰고 슬롯2(2)로 이동
 *   - 슬롯1(3) 완료 후 → 시작3(0)을 건너뛰고 슬롯3(1) 루프로 순환
 */
export function getNextTrackerStepIndex(
  stepIndex: number,
  orderedSteps: ResolvedRotationStep[],
): { nextStepIndex: number; completedCycle: boolean } {
  const curStep = orderedSteps[stepIndex];
  const hasStarterLead = Boolean(orderedSteps[0]?.isStarter && orderedSteps.length >= 2);

  if (curStep?.isStarter) {
    const nextIdx = stepIndex + 1;
    if (
      nextIdx < orderedSteps.length &&
      orderedSteps[nextIdx].slot === curStep.slot &&
      nextIdx + 1 < orderedSteps.length
    ) {
      return { nextStepIndex: nextIdx + 1, completedCycle: false };
    }
    return { nextStepIndex: nextIdx % orderedSteps.length, completedCycle: false };
  }

  if (stepIndex + 1 < orderedSteps.length) {
    return { nextStepIndex: stepIndex + 1, completedCycle: false };
  }

  // 마지막 스텝 완료 → 시작3 행이 있으면 건너뛰고 2사이클 루프(index 1)로 순환
  return {
    nextStepIndex: hasStarterLead ? 1 : 0,
    completedCycle: true,
  };
}

function normalizeKey(raw: string | undefined, fallback: string): string {
  const cleaned = (raw || fallback).trim().toUpperCase();
  return cleaned || fallback;
}

function extractMultiplierCount(rawAction: string): number {
  // 예: 강공×3, 낙공×3, 강화×4, 평3, 평4, 공평2, EEE, EE
  const timesMatch = rawAction.match(/[×xX*]\s*(\d+)/);
  if (timesMatch) {
    return Math.max(1, Math.min(9, Number(timesMatch[1]) || 1));
  }
  const normalMatch = rawAction.match(/(?:공평|평|낙공)\s*(\d+)/);
  if (normalMatch) {
    return Math.max(1, Math.min(9, Number(normalMatch[1]) || 1));
  }
  if (/^EEE(?![A-Za-z])/.test(rawAction)) return 3;
  if (/^EE(?![A-Za-z])/.test(rawAction)) return 2;
  return 1;
}

function isIntroOrSwapToken(rawAction: string): boolean {
  const act = rawAction.trim();
  return act.startsWith('변주') || act.startsWith('교대');
}

/**
 * 액션 토큰 하나를 실제 눌러야 할 키 코드·횟수·홀드 여부로 해석한다.
 */
export function resolveActionRequirement(
  rawAction: string,
  step: ResolvedRotationStep,
  nextStep: ResolvedRotationStep | undefined,
  bindings: InGameKeyBindings = DEFAULT_KEY_BINDINGS,
): ActionKeyRequirement {
  const act = rawAction.trim();
  const skillKey = normalizeKey(bindings.skill, 'E');
  const libKey = normalizeKey(bindings.liberation, 'R');
  const echoKey = normalizeKey(bindings.echo, 'Q');
  const tuneKey = normalizeKey(bindings.tuneBreak, 'F');

  const kind = classifyActionToken(act);

  // 1) 반주 → 다음 스텝의 슬롯 숫자키(1/2/3) 1회로 다음 변주까지 자동 통과
  if (kind === 'outro') {
    const targetSlot = nextStep ? String(nextStep.slot) : String(step.slot === 1 ? 3 : step.slot - 1);
    return {
      expectedKeys: [targetSlot],
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: true,
      badgeHint: `[${targetSlot}]`,
    };
  }

  // 2) 변주 / 교대 / 퀵스왑 → 현재 스텝의 슬롯 숫자키(1/2/3)
  if (kind === 'intro' || act.startsWith('퀵스왑')) {
    const slotKey = String(step.slot);
    return {
      expectedKeys: [slotKey],
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: false,
      badgeHint: `[${slotKey}]`,
    };
  }

  // 3) 조화도 파괴
  if (kind === 'tuneBreak') {
    return {
      expectedKeys: [tuneKey],
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: false,
      badgeHint: tuneKey,
    };
  }

  // 4) 공명 해방 (R, R1, R2, R꾹, 해방)
  if (kind === 'liberation') {
    const hold = act.includes('꾹');
    const count = extractMultiplierCount(act);
    return {
      expectedKeys: [libKey],
      requiredCount: count,
      requiresHold: hold,
      autoSkipNextIntro: false,
      badgeHint: hold ? `${libKey}꾹` : count > 1 ? `${libKey}×${count}` : libKey,
    };
  }

  // 5) 에코 (Q, 에코)
  if (kind === 'echo') {
    return {
      expectedKeys: [echoKey],
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: false,
      badgeHint: echoKey,
    };
  }

  // 6) 배터리 수급 (E 또는 평타)
  if (kind === 'battery') {
    return {
      expectedKeys: [skillKey, 'LMB'],
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: false,
      badgeHint: `${skillKey}/클릭`,
    };
  }

  // 7) 복합 평/E, 평/스킬
  if (act.includes('평/E') || act.includes('평/스킬')) {
    return {
      expectedKeys: [skillKey, 'LMB'],
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: false,
      badgeHint: `${skillKey}/클릭`,
    };
  }

  // 8) 공명 스킬 (E, 강E, 강화E, E꾹, EE, EEE)
  if (kind === 'skill') {
    const hold = act.includes('꾹');
    const count = extractMultiplierCount(act);
    return {
      expectedKeys: [skillKey],
      requiredCount: count,
      requiresHold: hold,
      autoSkipNextIntro: false,
      badgeHint: hold ? `${skillKey}꾹` : count > 1 ? `${skillKey}×${count}` : skillKey,
    };
  }

  // 9) 점프 / 회피
  if (act.includes('점프')) {
    return {
      expectedKeys: ['SPACE'],
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: false,
      badgeHint: 'Space',
    };
  }
  if (act.includes('회피')) {
    return {
      expectedKeys: ['SHIFT', 'RMB'],
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: false,
      badgeHint: 'Shift/우클',
    };
  }

  // 10) 평꾹 / 강공 / 차지 → 마우스 좌클릭 홀드 (×N 표기 시 N회 홀드)
  if (act.includes('평꾹') || act.includes('강공') || act.includes('차지')) {
    const count = extractMultiplierCount(act);
    return {
      expectedKeys: ['LMB'],
      requiredCount: count,
      requiresHold: true,
      autoSkipNextIntro: false,
      badgeHint: count > 1 ? `꾹×${count}` : '꾹',
    };
  }

  // 11) 평타 / 공평 / 낙공 / 회로 → 마우스 좌클릭 표기 횟수 카운트
  const count = extractMultiplierCount(act);
  return {
    expectedKeys: ['LMB'],
    requiredCount: count,
    requiresHold: false,
    autoSkipNextIntro: false,
    badgeHint: count > 1 ? `클릭×${count}` : '클릭',
  };
}

function advanceOneAction(
  stepIndex: number,
  actionIndex: number,
  orderedSteps: ResolvedRotationStep[],
): { stepIndex: number; actionIndex: number; completedCycle: boolean } {
  const curStep = orderedSteps[stepIndex];
  if (curStep && actionIndex + 1 < curStep.actions.length) {
    return { stepIndex, actionIndex: actionIndex + 1, completedCycle: false };
  }
  const { nextStepIndex, completedCycle } = getNextTrackerStepIndex(stepIndex, orderedSteps);
  return { stepIndex: nextStepIndex, actionIndex: 0, completedCycle };
}

/**
 * 실시간 키 입력 신호를 처리해 다음 세부 진행 상태를 계산한다.
 */
export function processTrackerKeyInput(
  state: ActionTrackerState,
  signal: KeyInputSignal,
  orderedSteps: ResolvedRotationStep[],
  bindings: InGameKeyBindings = DEFAULT_KEY_BINDINGS,
): TrackerTransitionResult {
  if (orderedSteps.length === 0) {
    return { matched: false, completedCycle: false, nextState: state };
  }

  const safeStepIdx = Math.max(0, Math.min(orderedSteps.length - 1, state.stepIndex));
  const curStep = orderedSteps[safeStepIdx];
  if (!curStep || curStep.actions.length === 0) {
    return { matched: false, completedCycle: false, nextState: { stepIndex: 0, actionIndex: 0, hitCount: 0 } };
  }

  const safeActIdx = Math.max(0, Math.min(curStep.actions.length - 1, state.actionIndex));
  const { nextStepIndex } = getNextTrackerStepIndex(safeStepIdx, orderedSteps);
  const nextStep = orderedSteps[nextStepIndex];
  const req = resolveActionRequirement(
    curStep.actions[safeActIdx],
    curStep,
    nextStep,
    bindings,
  );

  const code = signal.code.trim().toUpperCase();
  const matchesCurrent =
    req.expectedKeys.includes(code) &&
    (req.requiresHold ? signal.kind === 'hold' : signal.kind === 'press');

  // 현재 액션이 '변주'/'교대'인데 사용자가 이미 필드에 나와 있어 바로 다음 액션 키(예: E)를 누른 경우:
  // 변주를 자동 통과하고 바로 다음 액션에 해당 키 입력을 적용한다.
  if (
    !matchesCurrent &&
    isIntroOrSwapToken(curStep.actions[safeActIdx]) &&
    safeActIdx + 1 < curStep.actions.length
  ) {
    const skippedState: ActionTrackerState = {
      stepIndex: safeStepIdx,
      actionIndex: safeActIdx + 1,
      hitCount: 0,
    };
    const nextTry = processTrackerKeyInput(skippedState, signal, orderedSteps, bindings);
    if (nextTry.matched) {
      return nextTry;
    }
    return { matched: false, completedCycle: false, nextState: state };
  }

  if (!matchesCurrent) {
    return { matched: false, completedCycle: false, nextState: state };
  }

  const nextHits = state.hitCount + 1;
  if (nextHits < req.requiredCount) {
    return {
      matched: true,
      completedCycle: false,
      nextState: {
        stepIndex: safeStepIdx,
        actionIndex: safeActIdx,
        hitCount: nextHits,
      },
    };
  }

  // 현재 액션 완료 → 다음 액션으로 이동
  let moved = advanceOneAction(safeStepIdx, safeActIdx, orderedSteps);

  // 반주→다음 캐릭터 슬롯 키(1/2/3) 1회 입력으로 다음 스텝의 첫 '변주'/'교대'까지 자동 통과
  if (req.autoSkipNextIntro) {
    const landedStep = orderedSteps[moved.stepIndex];
    const landedAction = landedStep?.actions[moved.actionIndex];
    if (
      landedStep &&
      landedAction &&
      isIntroOrSwapToken(landedAction) &&
      landedStep.actions.length > 1
    ) {
      const skipped = advanceOneAction(moved.stepIndex, moved.actionIndex, orderedSteps);
      moved = {
        stepIndex: skipped.stepIndex,
        actionIndex: skipped.actionIndex,
        completedCycle: moved.completedCycle || skipped.completedCycle,
      };
    }
  }

  return {
    matched: true,
    completedCycle: moved.completedCycle,
    nextState: {
      stepIndex: moved.stepIndex,
      actionIndex: moved.actionIndex,
      hitCount: 0,
    },
  };
}

/**
 * 수동 보정 단축키(Alt+D 다음 / Alt+A 이전)로 세부 액션 포커스를 1칸 이동한다.
 */
export function stepTrackerManually(
  state: ActionTrackerState,
  delta: 1 | -1,
  orderedSteps: ResolvedRotationStep[],
): ActionTrackerState {
  if (orderedSteps.length === 0) {
    return { stepIndex: 0, actionIndex: 0, hitCount: 0 };
  }
  const safeStepIdx = Math.max(0, Math.min(orderedSteps.length - 1, state.stepIndex));
  const curStep = orderedSteps[safeStepIdx];
  const safeActIdx = Math.max(0, Math.min((curStep?.actions.length ?? 1) - 1, state.actionIndex));

  if (delta === 1) {
    const moved = advanceOneAction(safeStepIdx, safeActIdx, orderedSteps);
    return { stepIndex: moved.stepIndex, actionIndex: moved.actionIndex, hitCount: 0 };
  }

  if (safeActIdx > 0) {
    return { stepIndex: safeStepIdx, actionIndex: safeActIdx - 1, hitCount: 0 };
  }
  const prevStepIdx = (safeStepIdx - 1 + orderedSteps.length) % orderedSteps.length;
  const prevLen = orderedSteps[prevStepIdx]?.actions.length ?? 1;
  return {
    stepIndex: prevStepIdx,
    actionIndex: Math.max(0, prevLen - 1),
    hitCount: 0,
  };
}

/**
 * 현재 인게임 키바인딩을 바탕으로 Windows 읽기 전용 키 감시 워커에 전달할
 * 단일 문자 키 목록을 추출한다. (LMB/RMB/SPACE/SHIFT/1/2/3은 기본 감시)
 */
export function getWatchedBindingKeys(
  bindings: InGameKeyBindings = DEFAULT_KEY_BINDINGS,
): string[] {
  const keys = new Set<string>(['1', '2', '3']);
  for (const raw of [bindings.skill, bindings.liberation, bindings.echo, bindings.tuneBreak]) {
    const k = (raw || '').trim().toUpperCase();
    if (/^[A-Z0-9]$/.test(k)) {
      keys.add(k);
    }
  }
  return Array.from(keys);
}
