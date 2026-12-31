import {
  DEFAULT_DUALSENSE_BINDINGS,
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SWITCH_BINDINGS,
  DEFAULT_XBOX_BINDINGS,
} from './actionFormatter';
import { gamepadLabelToTrackedCode, type KeyInputSignal } from './actionTracker';
import type {
  ActionDisplayMode,
  GamepadKeyBindings,
  InGameKeyBindings,
  InputDeviceMode,
  KeyHistoryItem,
  KeyHistoryTone,
} from '../types/domain';

let nextHistoryId = 1;

const XBOX_CODE_TO_LABEL: Record<string, string> = {
  GP_A: 'A',
  GP_B: 'B',
  GP_X: 'X',
  GP_Y: 'Y',
  GP_LB: 'LB',
  GP_RB: 'RB',
  GP_LT: 'LT',
  GP_RT: 'RT',
  GP_UP: '↑',
  GP_RIGHT: '→',
  GP_DOWN: '↓',
  GP_LEFT: '←',
};

const DUALSENSE_CODE_TO_LABEL: Record<string, string> = {
  GP_A: '×',
  GP_B: '○',
  GP_X: '□',
  GP_Y: '△',
  GP_LB: 'L1',
  GP_RB: 'R1',
  GP_LT: 'L2',
  GP_RT: 'R2',
  GP_UP: '↑',
  GP_RIGHT: '→',
  GP_DOWN: '↓',
  GP_LEFT: '←',
};

const SWITCH_CODE_TO_LABEL: Record<string, string> = {
  GP_A: 'B',
  GP_B: 'A',
  GP_X: 'Y',
  GP_Y: 'X',
  GP_LB: 'L',
  GP_RB: 'R',
  GP_LT: 'ZL',
  GP_RT: 'ZR',
  GP_UP: '↑',
  GP_RIGHT: '→',
  GP_DOWN: '↓',
  GP_LEFT: '←',
};

function formatGamepadRawCode(code: string, inputMode: InputDeviceMode): string {
  const table =
    inputMode === 'dualsense'
      ? DUALSENSE_CODE_TO_LABEL
      : inputMode === 'switch'
        ? SWITCH_CODE_TO_LABEL
        : XBOX_CODE_TO_LABEL;
  if (table[code]) return table[code];
  if (code.startsWith('GP_LB+')) {
    const rest = code.slice(6);
    const mapped = table[`GP_${rest}`] ?? rest;
    const mod = inputMode === 'dualsense' ? 'L1' : inputMode === 'switch' ? 'L' : 'LB';
    return `${mod}+${mapped}`;
  }
  return code.replace(/^GP_/, '');
}

function formatRoleLabel(
  keyLabel: string,
  koreanName: string,
  isHold: boolean,
  displayMode: ActionDisplayMode,
): string {
  const holdSuffix = isHold ? '꾹' : '';
  if (displayMode === 'korean') {
    return `${koreanName}${holdSuffix}`;
  }
  if (displayMode === 'both') {
    return `${keyLabel}${holdSuffix}(${koreanName})`;
  }
  return `${keyLabel}${holdSuffix}`;
}

export interface KeyHistoryDisplayOptions {
  bindings?: InGameKeyBindings;
  inputMode?: InputDeviceMode;
  gamepadBindings?: GamepadKeyBindings;
  displayMode?: ActionDisplayMode;
}

/**
 * 실시간 입력 신호(키보드/마우스/Xbox/듀얼센스)를 표시 라벨과 시맨틱 색상 분류로 변환한다.
 * - 표기 방식(keybind / korean / both)에 맞춰 스킬·해방·에코·조화파괴 명칭을 실시간 반영한다.
 */
export function describeTrackedKeySignal(
  signal: KeyInputSignal,
  bindings: InGameKeyBindings = DEFAULT_KEY_BINDINGS,
  inputMode: InputDeviceMode = 'keyboard',
  gamepadBindings: GamepadKeyBindings = DEFAULT_XBOX_BINDINGS,
  displayMode: ActionDisplayMode = 'keybind',
): { label: string; tone: KeyHistoryTone; groupable: boolean } {
  const code = signal.code.trim().toUpperCase();
  const isHold = signal.kind === 'hold';
  const fallbackPad =
    inputMode === 'dualsense'
      ? DEFAULT_DUALSENSE_BINDINGS
      : inputMode === 'switch'
        ? DEFAULT_SWITCH_BINDINGS
        : DEFAULT_XBOX_BINDINGS;
  const gb: GamepadKeyBindings = { ...fallbackPad, ...gamepadBindings };

  // 1) 게임패드 입력 (GP_*: Xbox XInput, 네이티브 듀얼센스/스위치 프로콘 HID 공용)
  if (code.startsWith('GP_')) {
    const baseLabel = formatGamepadRawCode(code, inputMode);
    const slotCodes = [
      gamepadLabelToTrackedCode(gb.slot1, fallbackPad.slot1, inputMode),
      gamepadLabelToTrackedCode(gb.slot2, fallbackPad.slot2, inputMode),
      gamepadLabelToTrackedCode(gb.slot3, fallbackPad.slot3, inputMode),
    ];
    const slotIdx = slotCodes.indexOf(code);
    if (slotIdx >= 0) {
      const slotNum = String(slotIdx + 1);
      const label =
        displayMode === 'korean'
          ? slotNum
          : displayMode === 'both'
            ? `${baseLabel}(${slotNum})`
            : baseLabel;
      return { label, tone: 'slot', groupable: false };
    }
    if (code === gamepadLabelToTrackedCode(gb.liberation, fallbackPad.liberation, inputMode)) {
      return {
        label: formatRoleLabel(baseLabel, '해방', isHold, displayMode),
        tone: 'liberation',
        groupable: true,
      };
    }
    if (code === gamepadLabelToTrackedCode(gb.skill, fallbackPad.skill, inputMode)) {
      return {
        label: formatRoleLabel(baseLabel, '스킬', isHold, displayMode),
        tone: 'skill',
        groupable: true,
      };
    }
    if (code === gamepadLabelToTrackedCode(gb.echo, fallbackPad.echo, inputMode)) {
      return {
        label: formatRoleLabel(baseLabel, '에코', isHold, displayMode),
        tone: 'echo',
        groupable: true,
      };
    }
    if (code === gamepadLabelToTrackedCode(gb.tuneBreak, fallbackPad.tuneBreak, inputMode)) {
      return {
        label: formatRoleLabel(baseLabel, '조화파괴', isHold, displayMode),
        tone: 'tuneBreak',
        groupable: true,
      };
    }
    if (code === gamepadLabelToTrackedCode(gb.basic, fallbackPad.basic, inputMode)) {
      return {
        label: formatRoleLabel(baseLabel, '평', isHold, displayMode),
        tone: 'basic',
        groupable: true,
      };
    }
    if (code === gamepadLabelToTrackedCode(gb.jump, fallbackPad.jump, inputMode)) {
      return {
        label: formatRoleLabel(baseLabel, '점프', false, displayMode),
        tone: 'other',
        groupable: true,
      };
    }
    if (code === gamepadLabelToTrackedCode(gb.dodge, fallbackPad.dodge, inputMode)) {
      return {
        label: formatRoleLabel(baseLabel, '회피', isHold, displayMode),
        tone: 'other',
        groupable: true,
      };
    }
    return { label: isHold ? `${baseLabel}꾹` : baseLabel, tone: 'other', groupable: true };
  }

  // 2) 키보드 / 마우스 입력
  if (code === '1' || code === '2' || code === '3') {
    return { label: code, tone: 'slot', groupable: false };
  }
  if (code === 'LMB') {
    return { label: isHold ? '평꾹' : '평', tone: 'basic', groupable: true };
  }
  if (code === 'RMB' || code === 'SHIFT') {
    return { label: isHold ? '회피꾹' : '회피', tone: 'other', groupable: true };
  }
  if (code === 'SPACE') {
    return { label: '점프', tone: 'other', groupable: true };
  }

  const sKey = (bindings.skill || 'E').trim().toUpperCase();
  const lKey = (bindings.liberation || 'R').trim().toUpperCase();
  const eKey = (bindings.echo || 'Q').trim().toUpperCase();
  const tKey = (bindings.tuneBreak || 'F').trim().toUpperCase();

  if (code === lKey) {
    return {
      label: formatRoleLabel(code, '해방', isHold, displayMode),
      tone: 'liberation',
      groupable: true,
    };
  }
  if (code === sKey) {
    return {
      label: formatRoleLabel(code, '스킬', isHold, displayMode),
      tone: 'skill',
      groupable: true,
    };
  }
  if (code === eKey) {
    return {
      label: formatRoleLabel(code, '에코', isHold, displayMode),
      tone: 'echo',
      groupable: true,
    };
  }
  if (tKey && code === tKey) {
    return {
      label: formatRoleLabel(code, '조화파괴', isHold, displayMode),
      tone: 'tuneBreak',
      groupable: true,
    };
  }
  return { label: isHold ? `${code}꾹` : code, tone: 'other', groupable: true };
}

/**
 * 새 키 입력을 기존 기록 배열에 추가한다.
 * - 직전 같은 키의 press(600ms 이내) 뒤 hold가 오면 중복 추가 대신 '꾹'으로 병합
 * - 같은 키를 1.5초 이내 연속 입력하면 count를 올려 평×3 / 스킬×2 형태로 깔끔하게 묶음
 */
export function appendKeyHistory(
  history: KeyHistoryItem[],
  signal: KeyInputSignal,
  bindings: InGameKeyBindings = DEFAULT_KEY_BINDINGS,
  inputMode: InputDeviceMode = 'keyboard',
  gamepadBindings: GamepadKeyBindings = DEFAULT_XBOX_BINDINGS,
  nowMs: number = Date.now(),
  maxItems: number = 40,
  displayMode: ActionDisplayMode = 'keybind',
): KeyHistoryItem[] {
  const code = signal.code.trim().toUpperCase();
  const info = describeTrackedKeySignal(
    signal,
    bindings,
    inputMode,
    gamepadBindings,
    displayMode,
  );
  const next = history.slice();
  const last = next[next.length - 1];

  // Hold 직전의 동일 키 press가 600ms 이내에 찍혔다면 '꾹'으로 치환 병합
  if (
    signal.kind === 'hold' &&
    last &&
    last.code === code &&
    last.kind === 'press' &&
    nowMs - last.timestamp <= 600
  ) {
    if (last.count <= 1) {
      next[next.length - 1] = {
        ...last,
        label: info.label,
        kind: 'hold',
        count: 1,
        tone: info.tone,
        timestamp: nowMs,
      };
      return next.slice(-maxItems);
    }
    next[next.length - 1] = {
      ...last,
      count: last.count - 1,
    };
    next.push({
      id: nextHistoryId++,
      code,
      label: info.label,
      kind: 'hold',
      count: 1,
      tone: info.tone,
      timestamp: nowMs,
    });
    return next.slice(-maxItems);
  }

  // 연속 같은 키 press 묶기 (슬롯 교대 1/2/3 제외)
  if (
    signal.kind === 'press' &&
    info.groupable &&
    last &&
    last.code === code &&
    last.kind === 'press' &&
    nowMs - last.timestamp <= 1500
  ) {
    next[next.length - 1] = {
      ...last,
      count: Math.min(99, last.count + 1),
      timestamp: nowMs,
    };
    return next.slice(-maxItems);
  }

  next.push({
    id: nextHistoryId++,
    code,
    label: info.label,
    kind: signal.kind,
    count: 1,
    tone: info.tone,
    timestamp: nowMs,
  });
  return next.slice(-maxItems);
}

export function formatKeyHistoryItem(
  item: KeyHistoryItem,
  opts?: KeyHistoryDisplayOptions,
): string {
  const baseLabel = opts
    ? describeTrackedKeySignal(
        { code: item.code, kind: item.kind },
        opts.bindings ?? DEFAULT_KEY_BINDINGS,
        opts.inputMode ?? 'keyboard',
        opts.gamepadBindings ?? DEFAULT_XBOX_BINDINGS,
        opts.displayMode ?? 'keybind',
      ).label
    : item.label;
  if (item.count > 1) {
    return `${baseLabel}×${item.count}`;
  }
  return baseLabel;
}

export function formatKeyHistoryAsText(
  history: KeyHistoryItem[],
  opts?: KeyHistoryDisplayOptions,
): string {
  return history.map((item) => formatKeyHistoryItem(item, opts)).join(' → ');
}

export function getKeyHistoryChipClass(tone: KeyHistoryTone): string {
  switch (tone) {
    case 'slot':
      return 'bg-amber-500/22 text-amber-200 border-amber-400/60 font-bold';
    case 'liberation':
      return 'bg-rose-500/24 text-rose-200 border-rose-400/60 font-bold';
    case 'skill':
      return 'bg-violet-500/22 text-violet-200 border-violet-400/55 font-semibold';
    case 'echo':
      return 'bg-emerald-500/22 text-emerald-200 border-emerald-400/55 font-semibold';
    case 'tuneBreak':
      return 'bg-orange-500/26 text-orange-200 border-orange-400/65 font-bold';
    case 'basic':
      return 'bg-slate-700/75 text-slate-100 border-slate-500/55';
    default:
      return 'bg-slate-800/80 text-slate-200 border-slate-600/55';
  }
}
