import type { ActionDisplayMode, InGameKeyBindings } from '../types/domain';

export const DEFAULT_KEY_BINDINGS: InGameKeyBindings = {
  skill: 'E',
  liberation: 'R',
  echo: 'Q',
  tuneBreak: 'F',
};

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
): string {
  const sKey = (bindings.skill || 'E').trim().toUpperCase();
  const lKey = (bindings.liberation || 'R').trim().toUpperCase();
  const eKey = (bindings.echo || 'Q').trim().toUpperCase();
  const tKey = (bindings.tuneBreak || '').trim().toUpperCase();

  let text = rawAction;

  // 1) 조화파괴 커스텀 키 반영 (기본 F)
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

  return text.replace(tokenRegex, (match) => {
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
          return `${lKey}1(해방)`;
        case 'R2':
          return `${lKey}2(해방)`;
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
        return sKey.repeat(3);
      case 'EE':
        return sKey.repeat(2);
      case 'E':
        return sKey;
      case 'R1':
        return `${lKey}1`;
      case 'R2':
        return `${lKey}2`;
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
}
