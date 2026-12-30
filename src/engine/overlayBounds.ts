import type { OverlayLayout } from '../types/domain';

export interface OverlayMinBounds {
  minWidth: number;
  minHeight: number;
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function getOverlayBaseMinWidth(layout: OverlayLayout, scale: number): number {
  const safeScale = Math.max(0.6, Math.min(1.5, Number.isFinite(scale) ? scale : 1));
  const raw =
    layout === 'horizontal-bar' ? 560 : layout === 'mini-line' ? 360 : 440;
  return Math.max(300, Math.round(raw * safeScale));
}

export function computeRequiredOverlayMinBounds(params: {
  layout: OverlayLayout;
  scale: number;
  contentHeightPx: number;
  paddingPx?: number;
}): OverlayMinBounds {
  const { layout, scale, contentHeightPx, paddingPx = 10 } = params;
  const safeScale = Math.max(0.6, Math.min(1.5, Number.isFinite(scale) ? scale : 1));
  const minWidth = getOverlayBaseMinWidth(layout, safeScale);
  const scaledHeight = Math.ceil(Math.max(80, contentHeightPx) * safeScale) + paddingPx;
  const minHeight = Math.max(110, Math.min(960, scaledHeight));
  return { minWidth, minHeight };
}

/**
 * 좌측 최상단 (x, y)을 고정 기준으로 최소 크기를 보장하는 새 창 영역을 계산한다.
 */
export function clampBoundsTopLeft(
  current: WindowBounds,
  min: OverlayMinBounds,
  fitHeightToMin = false,
): WindowBounds {
  return {
    x: Math.round(current.x),
    y: Math.round(current.y),
    width: Math.max(Math.round(current.width), min.minWidth),
    height: fitHeightToMin
      ? min.minHeight
      : Math.max(Math.round(current.height), min.minHeight),
  };
}
