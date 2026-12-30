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

export type OverlayResizeMode = 'right' | 'bottom' | 'corner';

export interface DragResizeInput {
  mode: OverlayResizeMode;
  dx: number;
  dy: number;
  startWidth: number;
  startCardHeight: number;
  startScale: number;
  layout: OverlayLayout;
  paddingPx?: number;
}

export interface DragResizeResult {
  width: number;
  height: number;
  scale: number;
  minWidth: number;
}

/**
 * 좌측 최상단 (x, y)을 고정 기준으로 우측(가로 폭)·하단(세로 배율)·우하단 모서리(가로+세로 동시)
 * 드래그 리사이즈 결과를 계산한다.
 */
export function computeDragResizeResult(input: DragResizeInput): DragResizeResult {
  const {
    mode,
    dx,
    dy,
    startWidth,
    startCardHeight,
    startScale,
    layout,
    paddingPx = 12,
  } = input;

  const safeStartScale = Math.max(0.6, Math.min(1.5, Number.isFinite(startScale) ? startScale : 1));
  const safeCardH = Math.max(80, startCardHeight || 180);
  const startRenderedH = safeCardH * safeStartScale;

  let nextScale = safeStartScale;
  if (mode === 'bottom' || mode === 'corner') {
    const rawScale = (startRenderedH + dy) / safeCardH;
    nextScale = Number(Math.max(0.6, Math.min(1.5, rawScale)).toFixed(3));
  }

  const minWidth = getOverlayBaseMinWidth(layout, nextScale);
  let nextWidth: number;
  if (mode === 'bottom') {
    const ratio = nextScale / safeStartScale;
    nextWidth = Math.max(minWidth, Math.min(1100, Math.round(startWidth * ratio)));
  } else {
    nextWidth = Math.max(minWidth, Math.min(1100, Math.round(startWidth + dx)));
  }

  const nextHeight = Math.max(
    110,
    Math.min(960, Math.ceil(safeCardH * nextScale) + paddingPx),
  );

  return {
    width: nextWidth,
    height: nextHeight,
    scale: nextScale,
    minWidth,
  };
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
