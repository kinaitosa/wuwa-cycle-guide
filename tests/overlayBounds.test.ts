import { describe, expect, it } from 'vitest';
import {
  clampBoundsTopLeft,
  computeRequiredOverlayMinBounds,
  getOverlayBaseMinWidth,
} from '../src/engine/overlayBounds';

describe('오버레이 최소 크기 및 좌측 최상단 기준 크기 보정 검증', () => {
  it('레이아웃과 UI 배율에 따라 적절한 최소 가로 폭을 계산한다', () => {
    expect(getOverlayBaseMinWidth('slots-321', 1)).toBe(440);
    expect(getOverlayBaseMinWidth('horizontal-bar', 1)).toBe(560);
    expect(getOverlayBaseMinWidth('mini-line', 1)).toBe(360);
    // 배율을 70%로 줄이면 최소 가로도 비례 축소되되 하한(300px)을 유지한다
    expect(getOverlayBaseMinWidth('slots-321', 0.7)).toBe(308);
    expect(getOverlayBaseMinWidth('mini-line', 0.6)).toBe(300);
  });

  it('콘텐츠 높이와 배율을 반영해 잘림 없는 최소 세로 크기를 산출한다', () => {
    const bounds = computeRequiredOverlayMinBounds({
      layout: 'slots-321',
      scale: 1,
      contentHeightPx: 294,
    });
    expect(bounds.minWidth).toBe(440);
    expect(bounds.minHeight).toBe(304);
  });

  it('창 크기를 최소 크기로 보정하거나 자동 맞춤할 때 좌측 최상단 (x, y)은 절대 이동하지 않는다', () => {
    const next = clampBoundsTopLeft(
      { x: 120, y: 80, width: 320, height: 180 },
      { minWidth: 440, minHeight: 300 },
    );
    expect(next).toEqual({ x: 120, y: 80, width: 440, height: 300 });

    const fitted = clampBoundsTopLeft(
      { x: 120, y: 80, width: 580, height: 520 },
      { minWidth: 440, minHeight: 260 },
      true,
    );
    expect(fitted).toEqual({ x: 120, y: 80, width: 580, height: 260 });
  });
});
