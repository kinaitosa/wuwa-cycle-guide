import {
  classifyActionToken,
  DEFAULT_DUALSENSE_BINDINGS,
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SWITCH_BINDINGS,
  DEFAULT_XBOX_BINDINGS,
} from './actionFormatter';
import type {
  GamepadKeyBindings,
  InGameKeyBindings,
  InputDeviceMode,
  ResolvedRotationStep,
} from '../types/domain';

export type TrackedKeyCode = string; // 'LMB' | 'RMB' | 'SPACE' | 'SHIFT' | '1' | '2' | '3' | 'E' | ... | 'GP_X' | 'GP_Y' | 'GP_RT' | 'GP_LB+X' | 'GP_UP' ...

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
 * 사이클에 정의/편집된 실행 순서를 그대로 유지한다.
 * starterStep(3번 캐릭터 시작 사이클)이 있으면 맨 앞에 추가해 [시작3, 3, ...] 4행으로 구성한다.
 */
export function orderTrackerSteps(
  steps: ResolvedRotationStep[],
  starterStep?: ResolvedRotationStep,
): ResolvedRotationStep[] {
  if (starterStep) {
    return [starterStep, ...steps];
  }
  return steps;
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

const GAMEPAD_SYMBOL_TO_CODE: Record<string, string> = {
  '↑': 'UP',
  '↓': 'DOWN',
  '←': 'LEFT',
  '→': 'RIGHT',
  UP: 'UP',
  DOWN: 'DOWN',
  LEFT: 'LEFT',
  RIGHT: 'RIGHT',
  // PlayStation 듀얼센스 → 공용 게임패드 시그널 코드(GP_*) 정규화
  '□': 'X',
  '△': 'Y',
  '×': 'A',
  '○': 'B',
  L1: 'LB',
  R1: 'RB',
  L2: 'LT',
  R2: 'RT',
};

const SWITCH_SYMBOL_TO_CODE: Record<string, string> = {
  '↑': 'UP',
  '↓': 'DOWN',
  '←': 'LEFT',
  '→': 'RIGHT',
  UP: 'UP',
  DOWN: 'DOWN',
  LEFT: 'LEFT',
  RIGHT: 'RIGHT',
  // 닌텐도 스위치 프로콘 물리 위치 기준 → 공용 게임패드 시그널 코드(GP_*) 정규화
  Y: 'X',   // West (좌측)
  X: 'Y',   // North (상단)
  B: 'A',   // South (하단)
  A: 'B',   // East (우측)
  L: 'LB',
  R: 'RB',
  ZL: 'LT',
  ZR: 'RT',
};

/**
 * Xbox / 듀얼센스 / 스위치 프로콘 패드 라벨(예: 'X', '□', 'Y', 'RT', 'R2', 'ZR', 'LB+X', 'L1+□', 'L+Y', '↑')을
 * 공용 워커 시그널 코드('GP_X', 'GP_RT', 'GP_LB+X', 'GP_UP')로 변환한다.
 */
export function gamepadLabelToTrackedCode(
  raw: string | undefined,
  fallback: string,
  inputMode: InputDeviceMode = 'xbox',
): string {
  const cleaned = (raw || fallback).trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned) return gamepadLabelToTrackedCode(fallback, 'X', inputMode);
  if (cleaned.startsWith('GP_')) return cleaned;
  const table = inputMode === 'switch' ? SWITCH_SYMBOL_TO_CODE : GAMEPAD_SYMBOL_TO_CODE;

  if (cleaned.startsWith('LB+') || cleaned.startsWith('L1+')) {
    const rest = cleaned.slice(3);
    const mapped = table[rest] || rest;
    return `GP_LB+${mapped}`;
  }
  if (cleaned.startsWith('L+')) {
    const rest = cleaned.slice(2);
    const mapped = table[rest] || rest;
    return `GP_LB+${mapped}`;
  }
  const mapped = table[cleaned] || cleaned;
  return `GP_${mapped}`;
}

function resolveXboxSlotBinding(
  slot: number,
  gb: GamepadKeyBindings,
  inputMode: InputDeviceMode = 'xbox',
): { code: string; label: string } {
  if (slot === 1) {
    const label = gb.slot1 || DEFAULT_XBOX_BINDINGS.slot1;
    return { code: gamepadLabelToTrackedCode(label, DEFAULT_XBOX_BINDINGS.slot1, inputMode), label };
  }
  if (slot === 2) {
    const label = gb.slot2 || DEFAULT_XBOX_BINDINGS.slot2;
    return { code: gamepadLabelToTrackedCode(label, DEFAULT_XBOX_BINDINGS.slot2, inputMode), label };
  }
  const label = gb.slot3 || DEFAULT_XBOX_BINDINGS.slot3;
  return { code: gamepadLabelToTrackedCode(label, DEFAULT_XBOX_BINDINGS.slot3, inputMode), label };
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
  return act.startsWith('변주') || (act.startsWith('교대') && !act.includes('→'));
}

/**
 * 반주→1 / 반주→에이메스 / 퀵스왑→1 / 교대→1 등에서 실제 교대 대상 슬롯 번호(1|2|3)를 추출한다.
 * 명시적 대상이 없으면 다음 스텝(nextStep.slot)을 기본 대상으로 사용한다.
 */
function resolveOutgoingTargetSlot(
  rawAction: string,
  step: ResolvedRotationStep,
  nextStep: ResolvedRotationStep | undefined,
  allSteps?: ResolvedRotationStep[],
): number {
  const act = rawAction.trim();

  // 1) 명시적 슬롯 숫자 (예: 반주→1, 반주(1), 반주1, 퀵스왑→1, 교대→1)
  const explicitDigit =
    act.match(/(?:→|\(|\s)([123])(?:\)|$|\s)/) ??
    act.match(/^(?:반주|퀵스왑|교대)([123])$/);
  if (explicitDigit) {
    return Number(explicitDigit[1]);
  }

  // 2) 명시적 공명자명 (예: 반주→에이메스, 퀵스왑→안나)
  const arrowIdx = act.indexOf('→');
  if (arrowIdx >= 0) {
    const targetLabel = act
      .slice(arrowIdx + 1)
      .replace(/\(.*?\)/g, '')
      .trim();
    if (targetLabel) {
      const pool = allSteps && allSteps.length > 0 ? allSteps : nextStep ? [nextStep] : [];
      const exact = pool.find((s) => s.resonator === targetLabel);
      if (exact) return exact.slot;
      const partial = pool.find(
        (s) => s.resonator.includes(targetLabel) || targetLabel.includes(s.resonator),
      );
      if (partial) return partial.slot;
    }
  }

  // 3) 기본값: 다음 실행 스텝의 슬롯 번호
  return nextStep ? nextStep.slot : step.slot === 1 ? 3 : step.slot - 1;
}

/**
 * 액션 토큰 하나를 실제 눌러야 할 키/패드 코드·횟수·홀드 여부로 해석한다.
 */
export function resolveActionRequirement(
  rawAction: string,
  step: ResolvedRotationStep,
  nextStep: ResolvedRotationStep | undefined,
  bindings: InGameKeyBindings = DEFAULT_KEY_BINDINGS,
  inputMode: InputDeviceMode = 'keyboard',
  gamepadBindings: GamepadKeyBindings = DEFAULT_XBOX_BINDINGS,
  allSteps?: ResolvedRotationStep[],
  actionIndex?: number,
): ActionKeyRequirement {
  const act = rawAction.trim();
  const isGamepad =
    inputMode === 'xbox' || inputMode === 'dualsense' || inputMode === 'switch';
  const fallbackPad =
    inputMode === 'dualsense'
      ? DEFAULT_DUALSENSE_BINDINGS
      : inputMode === 'switch'
        ? DEFAULT_SWITCH_BINDINGS
        : DEFAULT_XBOX_BINDINGS;
  const gb: GamepadKeyBindings = { ...fallbackPad, ...gamepadBindings };

  const skillLabel = isGamepad ? gb.skill : normalizeKey(bindings.skill, 'E');
  const libLabel = isGamepad ? gb.liberation : normalizeKey(bindings.liberation, 'R');
  const echoLabel = isGamepad ? gb.echo : normalizeKey(bindings.echo, 'Q');
  const tuneLabel = isGamepad ? gb.tuneBreak : normalizeKey(bindings.tuneBreak, 'F');

  const skillKey = isGamepad ? gamepadLabelToTrackedCode(gb.skill, fallbackPad.skill, inputMode) : skillLabel;
  const libKey = isGamepad ? gamepadLabelToTrackedCode(gb.liberation, fallbackPad.liberation, inputMode) : libLabel;
  const echoKey = isGamepad ? gamepadLabelToTrackedCode(gb.echo, fallbackPad.echo, inputMode) : echoLabel;
  const tuneKey = isGamepad ? gamepadLabelToTrackedCode(gb.tuneBreak, fallbackPad.tuneBreak, inputMode) : tuneLabel;
  const basicKey = isGamepad ? gamepadLabelToTrackedCode(gb.basic, fallbackPad.basic, inputMode) : 'LMB';
  const jumpKey = isGamepad ? gamepadLabelToTrackedCode(gb.jump, fallbackPad.jump, inputMode) : 'SPACE';
  const dodgeKeys = isGamepad ? [gamepadLabelToTrackedCode(gb.dodge, fallbackPad.dodge, inputMode)] : ['SHIFT', 'RMB'];

  const kind = classifyActionToken(act);
  const isTrailingSwap =
    act.startsWith('퀵스왑') ||
    act.startsWith('교대→') ||
    (act.startsWith('교대') &&
      typeof actionIndex === 'number' &&
      actionIndex > 0 &&
      actionIndex === step.actions.length - 1);

  // 1) 반주 / 퀵스왑 / 나가는 교대 → 명시된 대상(반주→1, 퀵스왑→1 등) 또는 다음 스텝 슬롯 키 1회로 다음 변주까지 자동 통과
  if (kind === 'outro' || isTrailingSwap) {
    const targetSlotNum = resolveOutgoingTargetSlot(act, step, nextStep, allSteps);
    if (isGamepad) {
      const slotInfo = resolveXboxSlotBinding(targetSlotNum, gb, inputMode);
      return {
        expectedKeys: [slotInfo.code],
        requiredCount: 1,
        requiresHold: false,
        autoSkipNextIntro: true,
        badgeHint: `[${slotInfo.label}]`,
      };
    }
    const targetSlot = String(targetSlotNum);
    return {
      expectedKeys: [targetSlot],
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: true,
      badgeHint: `[${targetSlot}]`,
    };
  }

  // 2) 들어오는 변주 / 교대 → 현재 스텝의 슬롯 키
  if (kind === 'intro') {
    if (isGamepad) {
      const slotInfo = resolveXboxSlotBinding(step.slot, gb, inputMode);
      return {
        expectedKeys: [slotInfo.code],
        requiredCount: 1,
        requiresHold: false,
        autoSkipNextIntro: false,
        badgeHint: `[${slotInfo.label}]`,
      };
    }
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
      badgeHint: tuneLabel,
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
      badgeHint: hold ? `${libLabel}꾹` : count > 1 ? `${libLabel}×${count}` : libLabel,
    };
  }

  // 5) 에코 (Q, 에코)
  if (kind === 'echo') {
    return {
      expectedKeys: [echoKey],
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: false,
      badgeHint: echoLabel,
    };
  }

  // 6) 배터리 수급 (E 또는 평타)
  if (kind === 'battery') {
    return {
      expectedKeys: [skillKey, basicKey],
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: false,
      badgeHint: isGamepad ? `${skillLabel}/${gb.basic}` : `${skillLabel}/클릭`,
    };
  }

  // 7) 복합 평/E, 평/스킬
  if (act.includes('평/E') || act.includes('평/스킬')) {
    return {
      expectedKeys: [skillKey, basicKey],
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: false,
      badgeHint: isGamepad ? `${skillLabel}/${gb.basic}` : `${skillLabel}/클릭`,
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
      badgeHint: hold ? `${skillLabel}꾹` : count > 1 ? `${skillLabel}×${count}` : skillLabel,
    };
  }

  // 9) 점프 / 회피
  if (act.includes('점프')) {
    const count = extractMultiplierCount(act);
    return {
      expectedKeys: [jumpKey],
      requiredCount: count,
      requiresHold: false,
      autoSkipNextIntro: false,
      badgeHint: isGamepad
        ? count > 1
          ? `${gb.jump}×${count}`
          : gb.jump
        : count > 1
          ? `Space×${count}`
          : 'Space',
    };
  }
  if (act.includes('회피')) {
    return {
      expectedKeys: dodgeKeys,
      requiredCount: 1,
      requiresHold: false,
      autoSkipNextIntro: false,
      badgeHint: isGamepad ? gb.dodge : 'Shift/우클',
    };
  }

  // 10) 평꾹 / 강공 / 차지 → 좌클릭 또는 패드 평타 홀드 (×N 표기 시 N회 홀드)
  if (act.includes('평꾹') || act.includes('강공') || act.includes('차지')) {
    const count = extractMultiplierCount(act);
    return {
      expectedKeys: [basicKey],
      requiredCount: count,
      requiresHold: true,
      autoSkipNextIntro: false,
      badgeHint: isGamepad
        ? count > 1
          ? `${gb.basic}꾹×${count}`
          : `${gb.basic}꾹`
        : count > 1
          ? `꾹×${count}`
          : '꾹',
    };
  }

  // 11) 평타 / 공평 / 낙공 / 회로 → 좌클릭 또는 패드 평타 표기 횟수 카운트
  const count = extractMultiplierCount(act);
  return {
    expectedKeys: [basicKey],
    requiredCount: count,
    requiresHold: false,
    autoSkipNextIntro: false,
    badgeHint: isGamepad
      ? count > 1
        ? `${gb.basic}×${count}`
        : gb.basic
      : count > 1
        ? `클릭×${count}`
        : '클릭',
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
  inputMode: InputDeviceMode = 'keyboard',
  gamepadBindings: GamepadKeyBindings = DEFAULT_XBOX_BINDINGS,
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
    inputMode,
    gamepadBindings,
    orderedSteps,
    safeActIdx,
  );

  const code = signal.code.trim().toUpperCase();
  const matchesCurrent =
    req.expectedKeys.includes(code) &&
    (req.requiresHold ? signal.kind === 'hold' : signal.kind === 'press');

  // 현재 액션이 '변주'/'교대'인데 사용자가 이미 필드에 나와 있어 바로 다음 액션 키(예: E / Xbox Y)를 누른 경우:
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
    const nextTry = processTrackerKeyInput(
      skippedState,
      signal,
      orderedSteps,
      bindings,
      inputMode,
      gamepadBindings,
    );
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

const EXTRA_WATCHABLE_KEYS = new Set([
  'TAB',
  'MMB',
  'MB3',
  'MB4',
  'MB5',
  'X1',
  'X2',
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F8',
  'F9',
  'F10',
  'F11',
  'F12',
]);

/**
 * 현재 인게임 키바인딩을 바탕으로 Windows 읽기 전용 키 감시 워커에 전달할
 * 키 목록을 추출한다. (LMB/RMB/SPACE/SHIFT/1/2/3은 기본 감시, 빈 바인딩은 E/R/Q/F 기본값 보정)
 */
export function getWatchedBindingKeys(
  bindings: InGameKeyBindings = DEFAULT_KEY_BINDINGS,
): string[] {
  const keys = new Set<string>(['1', '2', '3']);
  const resolved = [
    bindings.skill || 'E',
    bindings.liberation || 'R',
    bindings.echo || 'Q',
    bindings.tuneBreak || 'F',
  ];
  for (const raw of resolved) {
    const k = raw.trim().toUpperCase();
    if (/^[A-Z0-9]$/.test(k) || EXTRA_WATCHABLE_KEYS.has(k)) {
      keys.add(k);
    }
  }
  return Array.from(keys);
}
