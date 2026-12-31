import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DUALSENSE_BINDINGS,
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SWITCH_BINDINGS,
  DEFAULT_XBOX_BINDINGS,
} from '../src/engine/actionFormatter';
import { appendKeyHistory, formatKeyHistoryAsText } from '../src/engine/keyHistory';
import type { KeyHistoryItem } from '../src/types/domain';

describe('실시간 키입력 트래킹(입력 기록) 엔진 검증', () => {
  it('연속 클릭은 평×3으로 묶고, 직전 press 뒤 600ms 이내 hold는 평꾹으로 깔끔하게 병합한다', () => {
    let hist: KeyHistoryItem[] = [];
    hist = appendKeyHistory(hist, { code: '3', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'keyboard', DEFAULT_XBOX_BINDINGS, 1000);
    hist = appendKeyHistory(hist, { code: 'LMB', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'keyboard', DEFAULT_XBOX_BINDINGS, 1100);
    hist = appendKeyHistory(hist, { code: 'LMB', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'keyboard', DEFAULT_XBOX_BINDINGS, 1250);
    hist = appendKeyHistory(hist, { code: 'LMB', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'keyboard', DEFAULT_XBOX_BINDINGS, 1400);
    expect(formatKeyHistoryAsText(hist)).toBe('3 → 평×3');

    // 다음 클릭 후 300ms 뒤 hold → 평×3 유지 + 새 평꾹 1개로 분리
    hist = appendKeyHistory(hist, { code: 'LMB', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'keyboard', DEFAULT_XBOX_BINDINGS, 1600);
    hist = appendKeyHistory(hist, { code: 'LMB', kind: 'hold' }, DEFAULT_KEY_BINDINGS, 'keyboard', DEFAULT_XBOX_BINDINGS, 1900);
    expect(formatKeyHistoryAsText(hist)).toBe('3 → 평×3 → 평꾹');

    // 단독 press 뒤 300ms 뒤 hold → 평꾹 1개로 치환 병합
    hist = appendKeyHistory(hist, { code: 'E', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'keyboard', DEFAULT_XBOX_BINDINGS, 2100);
    hist = appendKeyHistory(hist, { code: 'LMB', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'keyboard', DEFAULT_XBOX_BINDINGS, 2300);
    hist = appendKeyHistory(hist, { code: 'LMB', kind: 'hold' }, DEFAULT_KEY_BINDINGS, 'keyboard', DEFAULT_XBOX_BINDINGS, 2600);
    hist = appendKeyHistory(hist, { code: 'RMB', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'keyboard', DEFAULT_XBOX_BINDINGS, 2800);
    hist = appendKeyHistory(hist, { code: 'SHIFT', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'keyboard', DEFAULT_XBOX_BINDINGS, 2950);
    expect(formatKeyHistoryAsText(hist)).toBe('3 → 평×3 → 평꾹 → E → 평꾹 → 회피 → 회피');
  });

  it('Q↔R 스왑 및 Xbox 패드(X/Y/RT/LB+X/십자키) 시맨틱 색상과 라벨을 정확히 기록한다', () => {
    const swappedQR = { skill: 'E', liberation: 'Q', echo: 'R', tuneBreak: 'F' };
    let hist: KeyHistoryItem[] = [];
    hist = appendKeyHistory(hist, { code: 'Q', kind: 'press' }, swappedQR, 'keyboard', DEFAULT_XBOX_BINDINGS, 1000);
    hist = appendKeyHistory(hist, { code: 'R', kind: 'press' }, swappedQR, 'keyboard', DEFAULT_XBOX_BINDINGS, 1200);
    expect(hist[0].tone).toBe('liberation');
    expect(hist[1].tone).toBe('echo');

    let gpHist: KeyHistoryItem[] = [];
    gpHist = appendKeyHistory(gpHist, { code: 'GP_DOWN', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS, 1000);
    gpHist = appendKeyHistory(gpHist, { code: 'GP_Y', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS, 1150);
    gpHist = appendKeyHistory(gpHist, { code: 'GP_X', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS, 1300);
    gpHist = appendKeyHistory(gpHist, { code: 'GP_X', kind: 'hold' }, DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS, 1600);
    gpHist = appendKeyHistory(gpHist, { code: 'GP_RT', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS, 1800);
    gpHist = appendKeyHistory(gpHist, { code: 'GP_LB+X', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS, 2000);
    expect(formatKeyHistoryAsText(gpHist)).toBe('↓ → Y → X꾹 → RT → LB+X');
    expect(gpHist.map((h) => h.tone)).toEqual(['slot', 'skill', 'basic', 'liberation', 'echo']);

    let dsHist: KeyHistoryItem[] = [];
    dsHist = appendKeyHistory(dsHist, { code: 'GP_DOWN', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS, 1000);
    dsHist = appendKeyHistory(dsHist, { code: 'GP_Y', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS, 1150);
    dsHist = appendKeyHistory(dsHist, { code: 'GP_X', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS, 1300);
    dsHist = appendKeyHistory(dsHist, { code: 'GP_X', kind: 'hold' }, DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS, 1600);
    dsHist = appendKeyHistory(dsHist, { code: 'GP_RT', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS, 1800);
    dsHist = appendKeyHistory(dsHist, { code: 'GP_LB+X', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS, 2000);
    expect(formatKeyHistoryAsText(dsHist)).toBe('↓ → △ → □꾹 → R2 → L1+□');
    expect(dsHist.map((h) => h.tone)).toEqual(['slot', 'skill', 'basic', 'liberation', 'echo']);

    let swHist: KeyHistoryItem[] = [];
    swHist = appendKeyHistory(swHist, { code: 'GP_DOWN', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'switch', DEFAULT_SWITCH_BINDINGS, 1000);
    swHist = appendKeyHistory(swHist, { code: 'GP_Y', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'switch', DEFAULT_SWITCH_BINDINGS, 1150);
    swHist = appendKeyHistory(swHist, { code: 'GP_X', kind: 'hold' }, DEFAULT_KEY_BINDINGS, 'switch', DEFAULT_SWITCH_BINDINGS, 1400);
    swHist = appendKeyHistory(swHist, { code: 'GP_RT', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'switch', DEFAULT_SWITCH_BINDINGS, 1600);
    swHist = appendKeyHistory(swHist, { code: 'GP_LB+X', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'switch', DEFAULT_SWITCH_BINDINGS, 1800);
    swHist = appendKeyHistory(swHist, { code: 'GP_B', kind: 'press' }, DEFAULT_KEY_BINDINGS, 'switch', DEFAULT_SWITCH_BINDINGS, 2000);
    expect(formatKeyHistoryAsText(swHist)).toBe('↓ → X → Y꾹 → ZR → L+Y → A');
    expect(swHist.map((h) => h.tone)).toEqual(['slot', 'skill', 'basic', 'liberation', 'echo', 'tuneBreak']);
  });

  it('표기 방식(한글 스킬명 / 병기)에 맞춰 E·R·Q·F가 스킬·해방·에코·조화파괴로 실시간 변환된다', () => {
    const swappedQR = { skill: 'E', liberation: 'Q', echo: 'R', tuneBreak: 'F' };
    let hist: KeyHistoryItem[] = [];
    hist = appendKeyHistory(hist, { code: 'E', kind: 'press' }, swappedQR, 'keyboard', DEFAULT_XBOX_BINDINGS, 1000, 40, 'korean');
    hist = appendKeyHistory(hist, { code: 'Q', kind: 'press' }, swappedQR, 'keyboard', DEFAULT_XBOX_BINDINGS, 1200, 40, 'korean');
    hist = appendKeyHistory(hist, { code: 'R', kind: 'press' }, swappedQR, 'keyboard', DEFAULT_XBOX_BINDINGS, 1400, 40, 'korean');
    hist = appendKeyHistory(hist, { code: 'F', kind: 'press' }, swappedQR, 'keyboard', DEFAULT_XBOX_BINDINGS, 1600, 40, 'korean');

    expect(formatKeyHistoryAsText(hist)).toBe('스킬 → 해방 → 에코 → 조화파괴');
    expect(
      formatKeyHistoryAsText(hist, {
        bindings: swappedQR,
        inputMode: 'keyboard',
        displayMode: 'both',
      }),
    ).toBe('E(스킬) → Q(해방) → R(에코) → F(조화파괴)');
    expect(
      formatKeyHistoryAsText(hist, {
        bindings: swappedQR,
        inputMode: 'keyboard',
        displayMode: 'keybind',
      }),
    ).toBe('E → Q → R → F');
  });
});
