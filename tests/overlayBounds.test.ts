import { describe, expect, it } from 'vitest';
import {
  clampBoundsTopLeft,
  computeDragResizeResult,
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

  it('하단·우측·우하단 모서리 드래그 리사이즈가 가로 폭과 세로 배율(확대/축소)을 모두 정확히 반영한다', () => {
    // 1) 하단 테두리 아래로 +50px 드래그 → 세로 배율 증가 + 비례 확대
    const growV = computeDragResizeResult({
      mode: 'bottom',
      dx: 0,
      dy: 50,
      startWidth: 560,
      startCardHeight: 200,
      startScale: 1,
      layout: 'slots-321',
    });
    expect(growV.scale).toBeCloseTo(1.25, 2);
    expect(growV.height).toBe(262);
    expect(growV.width).toBe(700);

    // 2) 하단 테두리 위로 -60px 드래그 → 세로 배율 축소 (최소 0.6 하한 보호)
    const shrinkV = computeDragResizeResult({
      mode: 'bottom',
      dx: 0,
      dy: -60,
      startWidth: 560,
      startCardHeight: 200,
      startScale: 1,
      layout: 'slots-321',
    });
    expect(shrinkV.scale).toBeCloseTo(0.7, 2);
    expect(shrinkV.height).toBe(152);
    expect(shrinkV.width).toBe(392);

    // 3) 우측 테두리 드래그 → 배율 유지, 가로 폭만 변경
    const widen = computeDragResizeResult({
      mode: 'right',
      dx: 120,
      dy: 40,
      startWidth: 560,
      startCardHeight: 200,
      startScale: 1,
      layout: 'slots-321',
    });
    expect(widen.scale).toBe(1);
    expect(widen.width).toBe(680);

    // 4) 우하단 모서리 드래그 → 가로·세로 동시 조절
    const corner = computeDragResizeResult({
      mode: 'corner',
      dx: -100,
      dy: -40,
      startWidth: 560,
      startCardHeight: 200,
      startScale: 1,
      layout: 'slots-321',
    });
    expect(corner.scale).toBeCloseTo(0.8, 2);
    expect(corner.width).toBe(460);
    expect(corner.height).toBe(172);
  });
});
