import type {
  ActionDisplayMode,
  GamepadKeyBindings,
  InGameKeyBindings,
  InputDeviceMode,
} from '../types/domain';

export const DEFAULT_KEY_BINDINGS: InGameKeyBindings = {
  skill: 'E',
  liberation: 'R',
  echo: 'Q',
  tuneBreak: 'F',
};

/**
 * 명조: 워더링 웨이브 기본 Xbox 컨트롤러 배치 프리셋
 */
export const DEFAULT_XBOX_BINDINGS: GamepadKeyBindings = {
  basic: 'X',
  skill: 'Y',
  liberation: 'RT',
  echo: 'LB+X',
  tuneBreak: 'B',
  jump: 'A',
  dodge: 'RB',
  slot1: '↑',
  slot2: '→',
  slot3: '↓',
};

export const XBOX_BUTTON_OPTIONS = [
  'X',
  'Y',
  'A',
  'B',
  'RB',
  'RT',
  'LB',
  'LT',
  'LB+X',
  'LB+Y',
  'LB+A',
  'LB+B',
  'LB+RB',
  'LB+RT',
  '↑',
  '→',
  '↓',
  '←',
] as const;

/**
 * 명조: 워더링 웨이브 기본 PlayStation 듀얼센스(PS5) 배치 프리셋
 */
export const DEFAULT_DUALSENSE_BINDINGS: GamepadKeyBindings = {
  basic: '□',
  skill: '△',
  liberation: 'R2',
  echo: 'L1+□',
  tuneBreak: '○',
  jump: '×',
  dodge: 'R1',
  slot1: '↑',
  slot2: '→',
  slot3: '↓',
};

export const DUALSENSE_BUTTON_OPTIONS = [
  '□',
  '△',
  '×',
  '○',
  'R1',
  'R2',
  'L1',
  'L2',
  'L1+□',
  'L1+△',
  'L1+×',
  'L1+○',
  'L1+R1',
  'L1+R2',
  '↑',
  '→',
  '↓',
  '←',
] as const;

/**
 * 명조: 워더링 웨이브 기본 닌텐도 스위치 프로콘 배치 프리셋 (물리 위치 기준 Xbox 대비 A↔B, X↔Y 반전)
 */
export const DEFAULT_SWITCH_BINDINGS: GamepadKeyBindings = {
  basic: 'Y',
  skill: 'X',
  liberation: 'ZR',
  echo: 'L+Y',
  tuneBreak: 'A',
  jump: 'B',
  dodge: 'R',
  slot1: '↑',
  slot2: '→',
  slot3: '↓',
};

export const SWITCH_BUTTON_OPTIONS = [
  'Y',
  'X',
  'B',
  'A',
  'R',
  'ZR',
  'L',
  'ZL',
  'L+Y',
  'L+X',
  'L+B',
  'L+A',
  'L+R',
  'L+ZR',
  '↑',
  '→',
  '↓',
  '←',
] as const;

export function getActiveGamepadBindings(
  inputMode: InputDeviceMode = 'keyboard',
  xboxBindings?: GamepadKeyBindings,
  dualsenseBindings?: GamepadKeyBindings,
  switchBindings?: GamepadKeyBindings,
): GamepadKeyBindings {
  if (inputMode === 'dualsense') {
    return { ...DEFAULT_DUALSENSE_BINDINGS, ...(dualsenseBindings ?? {}) };
  }
  if (inputMode === 'switch') {
    return { ...DEFAULT_SWITCH_BINDINGS, ...(switchBindings ?? {}) };
  }
  return { ...DEFAULT_XBOX_BINDINGS, ...(xboxBindings ?? {}) };
}

export type ActionSemanticKind =
  | 'battery'
  | 'outro'
  | 'intro'
  | 'liberation'
  | 'skill'
  | 'echo'
  | 'tuneBreak'
  | 'other';

/**
 * Raw token(표준 E/R/Q 기준)에서 시맨틱 분류를 판별한다.
 * 키바인딩을 Q<->R 바꿔도 색상은 항상 스킬 의미(해방=로즈, 에코=에메랄드, 스킬=바이올렛)를 유지한다.
 */
export function classifyActionToken(rawAction: string): ActionSemanticKind {
  const act = rawAction.trim();
  if (act.includes('배터리')) return 'battery';
  if (act.startsWith('반주')) return 'outro';
  if (act.startsWith('변주') || act.startsWith('교대')) return 'intro';
  if (act.includes('조화파괴')) return 'tuneBreak';
  if (/^R(\d|꾹|\(|$)/.test(act) || act.includes('해방')) return 'liberation';
  if (/^Q(\(|·|$)/.test(act) || act.startsWith('에코')) return 'echo';
  if (/^(강화?E|E+)/.test(act) || act.includes('/E') || act === 'E Q') return 'skill';
  return 'other';
}

export function getActionChipClass(rawAction: string): string {
  switch (classifyActionToken(rawAction)) {
    case 'battery':
      return 'bg-red-500/25 text-red-200 border-red-400/70 border-dashed font-semibold';
    case 'outro':
      return 'bg-amber-500/22 text-amber-200 border-amber-400/60 font-semibold';
    case 'intro':
      return 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50 font-semibold';
    case 'liberation':
      return 'bg-rose-500/24 text-rose-200 border-rose-400/60 font-bold';
    case 'skill':
      return 'bg-violet-500/22 text-violet-200 border-violet-400/55 font-semibold';
    case 'echo':
      return 'bg-emerald-500/22 text-emerald-200 border-emerald-400/55 font-semibold';
    case 'tuneBreak':
      return 'bg-orange-500/28 text-orange-200 border-orange-400/70 font-bold';
    default:
      return 'bg-slate-700/65 text-slate-100 border-slate-500/45';
  }
}

/**
 * 표준 액션 토큰(E=공명 스킬, R=공명 해방, Q=에코)을
 * 사용자 키바인딩 및 표기 모드(keybind / korean / both)에 맞춰 단일 패스로 변환한다.
 * (Q <-> R 스왑 시 이중 치환이 일어나지 않도록 placeholder 없이 단일 regex 콜백 사용)
 */
export function formatActionToken(
  rawAction: string,
  mode: ActionDisplayMode,
  bindings: InGameKeyBindings,
  inputMode: InputDeviceMode = 'keyboard',
  gamepadBindings: GamepadKeyBindings = DEFAULT_XBOX_BINDINGS,
): string {
  const isGamepad =
    inputMode === 'xbox' || inputMode === 'dualsense' || inputMode === 'switch';
  const fallbackPad =
    inputMode === 'dualsense'
      ? DEFAULT_DUALSENSE_BINDINGS
      : inputMode === 'switch'
        ? DEFAULT_SWITCH_BINDINGS
        : DEFAULT_XBOX_BINDINGS;
  const sKey = isGamepad
    ? (gamepadBindings.skill || fallbackPad.skill).trim().toUpperCase()
    : (bindings.skill || 'E').trim().toUpperCase();
  const lKey = isGamepad
    ? (gamepadBindings.liberation || fallbackPad.liberation).trim().toUpperCase()
    : (bindings.liberation || 'R').trim().toUpperCase();
  const eKey = isGamepad
    ? (gamepadBindings.echo || fallbackPad.echo).trim().toUpperCase()
    : (bindings.echo || 'Q').trim().toUpperCase();
  const tKey = isGamepad
    ? (gamepadBindings.tuneBreak || fallbackPad.tuneBreak).trim().toUpperCase()
    : (bindings.tuneBreak || '').trim().toUpperCase();
  const bKey = (gamepadBindings.basic || fallbackPad.basic).trim().toUpperCase();
  const jKey = (gamepadBindings.jump || fallbackPad.jump).trim().toUpperCase();
  const dKey = (gamepadBindings.dodge || fallbackPad.dodge).trim().toUpperCase();
  const libEndsWithDigit = /\d$/.test(lKey);

  let text = rawAction;

  // 1) 조화파괴 커스텀 키 반영 (키보드 기본 F / Xbox 기본 B / 듀얼센스 기본 ○)
  if (text.includes('조화파괴')) {
    if (mode === 'keybind' && tKey) {
      text = text.replace('조화파괴', tKey);
    } else if (mode === 'both' && tKey) {
      text = text.replace('조화파괴', `${tKey}(조화파괴)`);
    }
  }

  // 2) 단일 패스로 E / R / Q 계열 토큰 치환 (이중 치환 방지)
  // 매칭 우선순위: 강화E / 강E / EEE / EE / E / R1 / R2 / R꾹 / R / Q
  const tokenRegex = /(강화E|강E|EEE|EE|E|R1|R2|R꾹|R|Q)(?![A-Za-z])/g;

  text = text.replace(tokenRegex, (match) => {
    if (mode === 'korean') {
      switch (match) {
        case '강화E':
        case '강E':
          return '강화스킬';
        case 'EEE':
          return '스킬×3';
        case 'EE':
          return '스킬×2';
        case 'E':
          return '스킬';
        case 'R1':
          return '해방1';
        case 'R2':
          return '해방2';
        case 'R꾹':
          return '해방꾹';
        case 'R':
          return '해방';
        case 'Q':
          return '에코';
        default:
          return match;
      }
    }

    if (mode === 'both') {
      switch (match) {
        case '강화E':
        case '강E':
          return `강${sKey}(스킬)`;
        case 'EEE':
          return `${sKey}×3(스킬)`;
        case 'EE':
          return `${sKey}×2(스킬)`;
        case 'E':
          return `${sKey}(스킬)`;
        case 'R1':
          return libEndsWithDigit ? `${lKey}(해방1)` : `${lKey}1(해방)`;
        case 'R2':
          return libEndsWithDigit ? `${lKey}(해방2)` : `${lKey}2(해방)`;
        case 'R꾹':
          return `${lKey}꾹(해방)`;
        case 'R':
          return `${lKey}(해방)`;
        case 'Q':
          return `${eKey}(에코)`;
        default:
          return match;
      }
    }

    // mode === 'keybind'
    switch (match) {
      case '강화E':
        return `강화${sKey}`;
      case '강E':
        return `강${sKey}`;
      case 'EEE':
        return sKey.length === 1 ? sKey.repeat(3) : `${sKey}×3`;
      case 'EE':
        return sKey.length === 1 ? sKey.repeat(2) : `${sKey}×2`;
      case 'E':
        return sKey;
      case 'R1':
        return libEndsWithDigit ? `${lKey}(1)` : `${lKey}1`;
      case 'R2':
        return libEndsWithDigit ? `${lKey}(2)` : `${lKey}2`;
      case 'R꾹':
        return `${lKey}꾹`;
      case 'R':
        return lKey;
      case 'Q':
        return eKey;
      default:
        return match;
    }
  });

  // 3) 게임패드(Xbox / 듀얼센스) 모드: 단일 패스로 일반공격(평/강공), 점프, 회피를 버튼 표기로 변환 (괄호 내 설명 원문 보존 · 이중 치환 원천 차단)
  if (isGamepad && mode !== 'korean') {
    const parenIdx = text.indexOf('(');
    const head = parenIdx >= 0 ? text.slice(0, parenIdx) : text;
    const tail = parenIdx >= 0 ? text.slice(parenIdx) : '';
    const padTokenRegex = /(평꾹|강공|공평\d+|평\d+|평(?=×|$|\/|\s)|점프×\d+|점프|회피)/g;
    const formattedHead = head.replace(padTokenRegex, (m) => {
      if (m === '평꾹') return mode === 'both' ? `${bKey}꾹(평꾹)` : `${bKey}꾹`;
      if (m === '강공') return mode === 'both' ? `${bKey}꾹(강공)` : `${bKey}꾹`;
      if (m.startsWith('공평')) {
        const n = m.slice(2);
        return mode === 'both' ? `공${bKey}${n}(공평)` : `공${bKey}${n}`;
      }
      if (m.startsWith('평') && m.length > 1) {
        const n = m.slice(1);
        return mode === 'both' ? `${bKey}${n}(평)` : `${bKey}${n}`;
      }
      if (m === '평') return bKey;
      if (m.startsWith('점프×')) {
        const n = m.slice(3);
        if (mode === 'both') return jKey === '×' ? `${jKey}(점프×${n})` : `${jKey}×${n}(점프)`;
        return jKey === '×' ? `${jKey}(${n})` : `${jKey}×${n}`;
      }
      if (m === '점프') return mode === 'both' ? `${jKey}(점프)` : jKey;
      if (m === '회피') return mode === 'both' ? `${dKey}(회피)` : dKey;
      return m;
    });
    text = formattedHead + tail;
  }

  return text;
}
