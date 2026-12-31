import { memo, type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Lock,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { ELEMENT_META, RESONATOR_BY_NAME } from '../data';
import {
  DEFAULT_DUALSENSE_BINDINGS,
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SWITCH_BINDINGS,
  DEFAULT_XBOX_BINDINGS,
  formatActionToken,
  getActionChipClass,
  getActiveGamepadBindings,
} from '../engine/actionFormatter';
import {
  getNextTrackerStepIndex,
  orderTrackerSteps,
  resolveActionRequirement,
} from '../engine/actionTracker';
import {
  formatKeyHistoryItem,
  getKeyHistoryChipClass,
} from '../engine/keyHistory';
import {
  computeRequiredOverlayMinBounds,
  type OverlayResizeMode,
} from '../engine/overlayBounds';
import { formatResonatorWithMode } from '../engine/resonatorModes';
import { ResonatorAvatar } from '../components/ResonatorAvatar';
import type {
  CyclePhase,
  KeyHistoryItem,
  OverlaySettings,
  ResolvedRotation,
  ResolvedRotationStep,
} from '../types/domain';

interface OverlayHudProps {
  rotation: ResolvedRotation;
  settings: OverlaySettings;
  activeStepIndex: number;
  timerRunning: boolean;
  stepElapsedSec: number;
  trackerActive?: boolean;
  trackerStepIndex?: number;
  trackerActionIndex?: number;
  trackerHitCount?: number;
  keyHistory?: KeyHistoryItem[];
  isPreview?: boolean;
  fitTrigger?: number;
  onContentBoundsMeasure?: (
    minWidth: number,
    minHeight: number,
    fitHeightToMin?: boolean,
  ) => void;
  onTogglePhase?: () => void;
  onToggleActionTracker?: () => void;
  onClearKeyHistory?: () => void;
  onStepPrev?: () => void;
  onStepNext?: () => void;
  onToggleTimer?: () => void;
  onReset?: () => void;
  onToggleLock?: () => void;
  onSelectStep?: (idx: number) => void;
  onChangeHudOpacity?: (value: number) => void;
}

export const OverlayHud = memo(function OverlayHud({
  rotation,
  settings,
  activeStepIndex,
  timerRunning,
  stepElapsedSec,
  trackerActive = false,
  trackerStepIndex = 0,
  trackerActionIndex = 0,
  trackerHitCount = 0,
  keyHistory = [],
  isPreview = false,
  fitTrigger = 0,
  onContentBoundsMeasure,
  onTogglePhase,
  onToggleActionTracker,
  onClearKeyHistory,
  onStepPrev,
  onStepNext,
  onToggleTimer,
  onReset,
  onToggleLock,
  onSelectStep,
  onChangeHudOpacity,
}: OverlayHudProps) {
  const {
    layout,
    phaseDisplayMode,
    activePhase,
    progressMode,
    inputMode = 'keyboard',
    actionDisplayMode = 'keybind',
    keyBindings = DEFAULT_KEY_BINDINGS,
    gamepadBindings = DEFAULT_XBOX_BINDINGS,
    dualsenseBindings = DEFAULT_DUALSENSE_BINDINGS,
    switchBindings = DEFAULT_SWITCH_BINDINGS,
    opacity,
    hudOpacity = 1,
    scale,
    locked,
    displayToggles,
    hotkeys,
  } = settings;
  const clampedHudOpacity = Math.max(0.25, Math.min(1, Number.isFinite(hudOpacity) ? hudOpacity : 1));
  const rowBgAlpha = Math.max(0, Math.min(0.82, opacity * 0.85));
  const borderAlpha = opacity <= 0.05 ? 0.18 : 0.5;

  const cardRef = useRef<HTMLDivElement | null>(null);
  const lockBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastReportedRef = useRef<{ minW: number; minH: number }>({ minW: 0, minH: 0 });
  const dragSessionRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const resizeSessionRef = useRef<{
    pointerId: number;
    mode: OverlayResizeMode;
  } | null>(null);
  const latestScaleRef = useRef(scale);
  latestScaleRef.current = scale;
  const suppressNextClickRef = useRef(false);

  const handleResizePointerDown =
    (mode: OverlayResizeMode) => (e: ReactPointerEvent<HTMLDivElement>) => {
      if (isPreview || locked || e.button !== 0 || !window.wuwaOverlay?.startOverlayResize) {
        return;
      }
      e.stopPropagation();
      e.preventDefault();
      const cardHeight = Math.ceil(cardRef.current?.offsetHeight || 180);
      resizeSessionRef.current = { pointerId: e.pointerId, mode };
      e.currentTarget.setPointerCapture(e.pointerId);
      window.wuwaOverlay.startOverlayResize({
        mode,
        startScale: latestScaleRef.current,
        startCardHeight: cardHeight,
        layout,
      });
    };

  const handleResizePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const sess = resizeSessionRef.current;
    if (!sess || sess.pointerId !== e.pointerId) return;
    e.stopPropagation();
    window.wuwaOverlay?.updateOverlayResize();
  };

  const handleResizePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const sess = resizeSessionRef.current;
    if (!sess || sess.pointerId !== e.pointerId) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    window.wuwaOverlay?.endOverlayResize();
    resizeSessionRef.current = null;
    // 리사이즈 종료 후 최종 카드 높이에 창 세로를 딱 맞게 1회 정밀 보정
    window.requestAnimationFrame(() => {
      const el = cardRef.current;
      if (!el || !onContentBoundsMeasure) return;
      const naturalHeight = Math.ceil(el.offsetHeight);
      if (naturalHeight <= 0) return;
      const { minWidth, minHeight } = computeRequiredOverlayMinBounds({
        layout,
        scale: latestScaleRef.current,
        contentHeightPx: naturalHeight,
        paddingPx: 12,
      });
      lastReportedRef.current = { minW: minWidth, minH: minHeight };
      onContentBoundsMeasure(minWidth, minHeight, true);
    });
  };

  const handleCardPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isPreview || locked || e.button !== 0 || !window.wuwaOverlay?.startOverlayDrag) {
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, select, textarea, a, [data-no-drag="true"]')) {
      return;
    }
    // 창 외곽 6px 테두리는 네이티브 리사이즈에 양보하고 보이는 카드 내부에서만 드래그 시작
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    ) {
      return;
    }

    dragSessionRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    window.wuwaOverlay.startOverlayDrag();
  };

  const handleCardPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const sess = dragSessionRef.current;
    if (!sess || sess.pointerId !== e.pointerId) return;
    if (
      !sess.moved &&
      Math.hypot(e.clientX - sess.startX, e.clientY - sess.startY) >= 3
    ) {
      sess.moved = true;
    }
    if (sess.moved) {
      window.wuwaOverlay?.updateOverlayDrag();
    }
  };

  const handleCardPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const sess = dragSessionRef.current;
    if (!sess || sess.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (sess.moved) {
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 60);
    }
    window.wuwaOverlay?.endOverlayDrag();
    dragSessionRef.current = null;
  };

  // 잠금(클릭 투과) 상태에서도 '잠금' 버튼 위에 마우스를 올리면 다시 눌러 해제할 수 있게 제어
  useEffect(() => {
    if (isPreview || !locked || !window.wuwaOverlay?.setOverlayMousePassthrough) {
      return;
    }
    let overLockBtn = false;

    const handleMove = (e: MouseEvent) => {
      const btn = lockBtnRef.current;
      if (!btn) {
        if (overLockBtn) {
          overLockBtn = false;
          window.wuwaOverlay?.setOverlayMousePassthrough(true);
        }
        return;
      }
      const rect = btn.getBoundingClientRect();
      const pad = 3;
      const inside =
        e.clientX >= rect.left - pad &&
        e.clientX <= rect.right + pad &&
        e.clientY >= rect.top - pad &&
        e.clientY <= rect.bottom + pad;
      if (inside !== overLockBtn) {
        overLockBtn = inside;
        window.wuwaOverlay?.setOverlayMousePassthrough(!inside);
      }
    };

    const handleLeave = () => {
      if (overLockBtn) {
        overLockBtn = false;
        window.wuwaOverlay?.setOverlayMousePassthrough(true);
      }
    };

    window.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseleave', handleLeave);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseleave', handleLeave);
    };
  }, [isPreview, locked]);

  useEffect(() => {
    if (isPreview || !onContentBoundsMeasure) return;
    const el = cardRef.current;
    if (!el) return;

    const report = (fitHeight: boolean) => {
      // 하단·모서리 드래그 리사이즈 진행 중에는 ResizeObserver와 충돌하지 않도록 보류
      if (
        resizeSessionRef.current &&
        (resizeSessionRef.current.mode === 'bottom' ||
          resizeSessionRef.current.mode === 'corner')
      ) {
        return;
      }
      const naturalHeight = Math.ceil(el.offsetHeight);
      if (naturalHeight <= 0) return;
      const { minWidth, minHeight } = computeRequiredOverlayMinBounds({
        layout,
        scale,
        contentHeightPx: naturalHeight,
        paddingPx: 12,
      });
      if (
        fitHeight ||
        minWidth !== lastReportedRef.current.minW ||
        minHeight !== lastReportedRef.current.minH
      ) {
        lastReportedRef.current = { minW: minWidth, minH: minHeight };
        // 투명 창 하단에 빈 데드존이 남지 않도록 항상 카드 높이에 딱 맞게 보정
        onContentBoundsMeasure(minWidth, minHeight, true);
      }
    };

    const rafId = window.requestAnimationFrame(() => report(false));
    const ro = new ResizeObserver(() => report(false));
    ro.observe(el);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [
    isPreview,
    onContentBoundsMeasure,
    layout,
    scale,
    phaseDisplayMode,
    activePhase,
    inputMode,
    actionDisplayMode,
    keyBindings,
    gamepadBindings,
    dualsenseBindings,
    switchBindings,
    displayToggles,
    settings.keyHistoryEnabled,
    rotation,
  ]);

  useEffect(() => {
    if (isPreview || !onContentBoundsMeasure || fitTrigger <= 0) return;
    const el = cardRef.current;
    if (!el) return;
    const naturalHeight = Math.ceil(el.offsetHeight);
    if (naturalHeight <= 0) return;
    const { minWidth, minHeight } = computeRequiredOverlayMinBounds({
      layout,
      scale,
      contentHeightPx: naturalHeight,
      paddingPx: 12,
    });
    lastReportedRef.current = { minW: minWidth, minH: minHeight };
    onContentBoundsMeasure(minWidth, minHeight, true);
  }, [fitTrigger, isPreview, onContentBoundsMeasure, layout, scale]);

  const activePadBindings = useMemo(
    () =>
      getActiveGamepadBindings(
        inputMode,
        gamepadBindings,
        dualsenseBindings,
        switchBindings,
      ),
    [inputMode, gamepadBindings, dualsenseBindings, switchBindings],
  );
  const fmt = (rawAct: string) =>
    formatActionToken(rawAct, actionDisplayMode, keyBindings, inputMode, activePadBindings);
  const showPhaseControls = rotation.hasDistinctOpening;
  const effectivePhaseDisplayMode = showPhaseControls ? phaseDisplayMode : 'toggle';

  const renderPhaseBlock = (
    phase: CyclePhase,
    rawSteps: ResolvedRotationStep[],
    isInteractiveBlock: boolean,
  ) => {
    const starter = !showPhaseControls ? rotation.starterStep : undefined;
    const steps = orderTrackerSteps(rawSteps, starter);
    const phaseLabel = phase === 'opening' ? '오프닝 (1사이클)' : '루프 (2사이클+)';

        if (layout === 'mini-line') {
      const current = steps[activeStepIndex % Math.max(1, steps.length)];
      if (!current) return null;
      return (
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/75 border border-slate-700/60">
          {effectivePhaseDisplayMode === 'both' && (
            <span className="font-display text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 border border-sky-500/40 shrink-0">
              {phase === 'opening' ? 'OP' : 'LP'}
            </span>
          )}
          <span className="font-display text-xs font-bold text-amber-300 shrink-0">
            #{current.slot}
          </span>
          <ResonatorAvatar name={current.resonator} size="xs" />
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            {current.actions.map((act, idx) => (
              <span key={idx} className="inline-flex items-center gap-1">
                <span
                  className={`px-1.5 py-0.5 rounded text-[11px] border leading-tight whitespace-nowrap ${getActionChipClass(act)}`}
                >
                  {fmt(act)}
                </span>
                {idx < current.actions.length - 1 && (
                  <span className="text-slate-400 text-[10px] select-none" aria-hidden="true">›</span>
                )}
              </span>
            ))}
          </div>
        </div>
      );
    }

    if (layout === 'horizontal-bar') {
      return (
        <div className="space-y-1">
          {effectivePhaseDisplayMode === 'both' && (
            <div className="text-[10px] font-display uppercase tracking-wider text-sky-300/90 px-1">
              {phaseLabel}
            </div>
          )}
          <div className="grid grid-cols-3 gap-1.5">
            {steps.map((step, idx) => {
              const isCurrent =
                isInteractiveBlock &&
                progressMode !== 'static' &&
                idx === activeStepIndex % steps.length;
              const elMeta = RESONATOR_BY_NAME[step.resonator]
                ? ELEMENT_META[RESONATOR_BY_NAME[step.resonator].element]
                : null;
              const pct =
                isCurrent && progressMode === 'timer'
                  ? Math.min(100, (stepElapsedSec / Math.max(1, step.estimatedSec)) * 100)
                  : 0;
              return (
                <div
                  key={`${phase}-${step.slot}-${idx}`}
                  onClick={() => {
                    if (suppressNextClickRef.current) return;
                    if (isInteractiveBlock) onSelectStep?.(idx);
                  }}
                  className={`rounded-lg px-2 py-1.5 border transition-colors ${
                    isCurrent
                      ? 'bg-sky-500/18 border-sky-400/80 shadow-[0_0_14px_rgba(56,189,248,0.22)]'
                      : 'bg-slate-900/70 border-slate-700/60'
                  } ${!locked && isInteractiveBlock && progressMode !== 'static' ? 'cursor-pointer' : ''}`}
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <span
                      className="font-display text-[11px] font-bold px-1.5 py-0.5 rounded border"
                      style={{
                        color: elMeta?.color ?? '#e2e8f0',
                        borderColor: elMeta?.border ?? 'rgba(148,163,184,0.4)',
                        backgroundColor: elMeta?.bg ?? 'rgba(30,41,59,0.6)',
                      }}
                    >
                      슬롯 {step.slot}
                    </span>
                    <ResonatorAvatar name={step.resonator} size="xs" />
                    {displayToggles.showNames && (
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {formatResonatorWithMode(
                          step.resonator,
                          rotation.archetype,
                          step.slot,
                        )}
                      </span>
                    )}
                    {displayToggles.showTimer && (
                      <span className="ml-auto font-display text-[10px] text-slate-400">
                        {step.estimatedSec}s
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {step.actions.map((act, aIdx) => (
                      <span
                        key={aIdx}
                        className={`px-1.5 py-0.5 rounded text-[11px] border leading-tight whitespace-nowrap ${getActionChipClass(act)}`}
                      >
                        {fmt(act)}
                      </span>
                    ))}
                  </div>
                  {displayToggles.showTimer && isCurrent && progressMode === 'timer' && (
                    <div className="mt-1.5 h-1 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-sky-400 transition-all duration-100"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // Default layout: 'slots-321' -> 슬롯 3 | 초상화 | 액션키 배치 (3-row stack)
    return (
      <div className="space-y-1.5">
        {effectivePhaseDisplayMode === 'both' && (
          <div className="flex items-center justify-between px-1">
            <span className="font-display text-[11px] font-semibold tracking-wide text-sky-300">
              {phaseLabel}
            </span>
          </div>
        )}
        {steps.map((step, idx) => {
          const isTrackBlock = Boolean(
            settings.actionTrackerEnabled && trackerActive && isInteractiveBlock,
          );
          const safeTrackStep = steps.length > 0 ? trackerStepIndex % steps.length : 0;
          const isCurrent = isTrackBlock
            ? idx === safeTrackStep
            : isInteractiveBlock &&
              progressMode !== 'static' &&
              idx === activeStepIndex % steps.length;
          const res = RESONATOR_BY_NAME[step.resonator];
          const elMeta = res ? ELEMENT_META[res.element] : null;
          const pct =
            isCurrent && progressMode === 'timer'
              ? Math.min(100, (stepElapsedSec / Math.max(1, step.estimatedSec)) * 100)
              : 0;
          const topBadges = step.evaluation?.badges
            .filter((b) => b.tone === 'danger' || b.tone === 'warn' || b.tone === 'boost')
            .slice(0, 2);
          const { nextStepIndex } = getNextTrackerStepIndex(idx, steps);
          const nextStep = steps[nextStepIndex];
          const hasStarterLead = Boolean(steps[0]?.isStarter);
          const isQuickswap4Plus = !hasStarterLead && steps.length > 3;

          return (
            <div
              key={`${phase}-${step.isStarter ? 'starter' : step.slot}-${idx}`}
              onClick={() => {
                    if (suppressNextClickRef.current) return;
                    if (isInteractiveBlock) onSelectStep?.(idx);
                  }}
              className={`rounded-xl px-2.5 py-1.5 border transition-all duration-150 ${
                isCurrent
                  ? isTrackBlock
                    ? 'bg-cyan-500/16 border-cyan-300/85 shadow-[0_0_18px_rgba(34,211,238,0.28)]'
                    : 'bg-sky-500/18 border-sky-400/85 shadow-[0_0_16px_rgba(56,189,248,0.22)]'
                  : step.isStarter
                    ? 'border-amber-400/45'
                    : 'border-slate-700/60'
              } ${!locked && isInteractiveBlock && progressMode !== 'static' ? 'cursor-pointer hover:border-slate-500' : ''}`}
              style={
                isCurrent
                  ? undefined
                  : { backgroundColor: `rgba(15, 23, 42, ${rowBgAlpha})` }
              }
            >
              <div className="flex items-center gap-2.5">
                {/* Column 1: 슬롯 번호 (3번 시작 사이클은 '시작 3', 퀵스왑 4스텝+는 순번 표기) */}
                <div
                  className={`shrink-0 ${
                    isQuickswap4Plus ? 'w-[66px]' : 'w-[56px]'
                  } text-center py-1 rounded-lg border font-display text-xs font-bold leading-none`}
                  style={
                    step.isStarter
                      ? {
                          color: '#fde68a',
                          borderColor: 'rgba(251, 191, 36, 0.6)',
                          backgroundColor: 'rgba(245, 158, 11, 0.18)',
                        }
                      : {
                          color: elMeta?.color ?? '#e2e8f0',
                          borderColor: elMeta?.border ?? 'rgba(148,163,184,0.35)',
                          backgroundColor: elMeta?.bg ?? 'rgba(30,41,59,0.65)',
                        }
                  }
                >
                  {step.isStarter
                    ? `시작 ${step.slot}`
                    : isQuickswap4Plus
                      ? `#${idx + 1} · S${step.slot}`
                      : `슬롯 ${step.slot}`}
                </div>

                {/* Column 2: 초상화 (+ 옵션 이름) */}
                <div className="shrink-0 flex items-center gap-1.5">
                  <ResonatorAvatar name={step.resonator} size="sm" />
                  {displayToggles.showNames && (
                    <span className="text-xs font-semibold text-slate-100 whitespace-nowrap max-w-[130px] truncate">
                      {formatResonatorWithMode(
                        step.resonator,
                        rotation.archetype,
                        step.slot,
                      )}
                    </span>
                  )}
                </div>

                {/* Column 3: 액션키 배치 */}
                <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1">
                  {step.actions.map((act, aIdx) => {
                    const isTargetAction =
                      isTrackBlock && idx === safeTrackStep && aIdx === trackerActionIndex;
                    const isDoneAction =
                      isTrackBlock &&
                      ((step.isStarter && safeTrackStep > 0) ||
                        (!step.isStarter &&
                          ((!hasStarterLead && idx < safeTrackStep) ||
                            (hasStarterLead && idx > 0 && idx < safeTrackStep && safeTrackStep > 0) ||
                            (idx === safeTrackStep && aIdx < trackerActionIndex))) ||
                        (step.isStarter && safeTrackStep === 0 && aIdx < trackerActionIndex));
                    const req = isTargetAction
                      ? resolveActionRequirement(
                          act,
                          step,
                          nextStep,
                          keyBindings,
                          inputMode,
                          activePadBindings,
                          steps,
                          aIdx,
                        )
                      : null;
                    return (
                      <span key={aIdx} className="inline-flex items-center gap-1">
                        <span
                          className={`relative inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs border leading-snug whitespace-nowrap transition-all duration-150 ${getActionChipClass(act)} ${
                            isTargetAction
                              ? 'ring-2 ring-cyan-300 border-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.82)] scale-[1.06] z-10'
                              : isDoneAction
                                ? 'opacity-35'
                                : ''
                          }`}
                        >
                          <span>{fmt(act)}</span>
                          {isTargetAction && req && (
                            <span className="font-display text-[10px] font-bold px-1 rounded bg-cyan-400/25 text-cyan-100 border border-cyan-300/60">
                              {req.requiredCount > 1
                                ? `${trackerHitCount}/${req.requiredCount}`
                                : req.requiresHold
                                  ? '꾹'
                                  : req.autoSkipNextIntro
                                    ? req.badgeHint
                                    : '▶'}
                            </span>
                          )}
                        </span>
                        {aIdx < step.actions.length - 1 && (
                          <span className="text-slate-400/90 text-[11px] select-none" aria-hidden="true">→</span>
                        )}
                      </span>
                    );
                  })}
                </div>

                {/* Optional Timer indicator */}
                {displayToggles.showTimer && (
                  <div className="shrink-0 font-display text-[11px] text-slate-300/90 pl-1">
                    {step.estimatedSec}s
                  </div>
                )}
              </div>

              {/* Optional Spec Badges */}
              {displayToggles.showSpecBadges && topBadges && topBadges.length > 0 && (
                <div className="mt-1.5 pl-[64px] flex flex-wrap gap-1">
                  {topBadges.map((b, bIdx) => (
                    <span
                      key={bIdx}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] border ${
                        b.tone === 'danger'
                          ? 'bg-red-500/20 text-red-200 border-red-400/55'
                          : b.tone === 'warn'
                            ? 'bg-amber-500/20 text-amber-200 border-amber-400/55'
                            : 'bg-emerald-500/18 text-emerald-200 border-emerald-400/45'
                      }`}
                      title={b.detail}
                    >
                      {b.tone === 'danger' || b.tone === 'warn' ? (
                        <AlertTriangle className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Sparkles className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      )}
                      {b.label}
                    </span>
                  ))}
                </div>
              )}

              {/* Optional Step Note */}
              {displayToggles.showNotes && step.note && (
                <p className="mt-1 pl-[64px] text-[11px] text-slate-300/85 leading-snug">
                  {step.note}
                </p>
              )}

              {/* Optional Timer Progress Bar */}
              {displayToggles.showTimer && isCurrent && progressMode === 'timer' && (
                <div className="mt-1.5 h-1 rounded-full bg-slate-800/90 overflow-hidden">
                  <div
                    className="h-full bg-sky-400 transition-all duration-100"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className="select-none flex flex-col items-start justify-start"
      style={{
        transform: isPreview ? undefined : `scale(${scale})`,
        transformOrigin: 'top left',
        width: isPreview ? '100%' : `${100 / scale}%`,
      }}
    >
      <div
        ref={cardRef}
        onPointerDown={handleCardPointerDown}
        onPointerMove={handleCardPointerMove}
        onPointerUp={handleCardPointerEnd}
        onPointerCancel={handleCardPointerEnd}
        className={`relative w-full rounded-2xl border shadow-[0_14px_34px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.08)] p-2.5 flex flex-col gap-2 ${
          opacity > 0.08 ? 'backdrop-blur-md' : ''
        } ${
          !isPreview && !locked ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        style={{
          backgroundColor: `rgba(10, 14, 24, ${opacity})`,
          borderColor: `rgba(100, 116, 139, ${borderAlpha})`,
          opacity: clampedHudOpacity,
        }}
      >
        {/* Optional Header Bar */}
        {displayToggles.showHeader && (
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-700/65">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-slate-50 truncate">
                {rotation.name}
              </span>
              {showPhaseControls &&
                (phaseDisplayMode === 'toggle' ? (
                  <button
                    type="button"
                    onClick={onTogglePhase}
                    className="no-drag inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-display font-semibold bg-sky-500/20 text-sky-200 border border-sky-400/50 hover:bg-sky-500/30 cursor-pointer shrink-0 transition-colors duration-150"
                    title={`단축키 [${hotkeys.togglePhase}]로 오프닝 ↔ 루프 전환`}
                  >
                    <Repeat className="w-3 h-3 shrink-0" aria-hidden="true" />
                    {activePhase === 'opening' ? '오프닝' : '루프'}
                    <span className="text-[10px] text-sky-300/90">[{hotkeys.togglePhase}]</span>
                  </button>
                ) : (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-display font-semibold bg-violet-500/20 text-violet-200 border border-violet-400/50 shrink-0 whitespace-nowrap">
                    오프닝 + 루프 동시
                  </span>
                ))}
              {settings.actionTrackerEnabled && (
                <button
                  type="button"
                  onClick={onToggleActionTracker}
                  aria-pressed={trackerActive}
                  className={`no-drag inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-display font-semibold border shrink-0 cursor-pointer transition-colors duration-150 ${
                    trackerActive
                      ? 'bg-cyan-500/25 text-cyan-100 border-cyan-300/75 shadow-[0_0_10px_rgba(34,211,238,0.35)]'
                      : 'bg-slate-800/85 text-slate-300 border-slate-600/70 hover:text-cyan-200'
                  }`}
                  title={`단축키 [${hotkeys.toggleActionTracker || 'Alt+X'}]로 세부 진행 체크 시작/중지 (BETA)`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      trackerActive ? 'bg-cyan-300 animate-pulse' : 'bg-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  {trackerActive ? '체크 중' : '세부 체크'}
                  <span className="text-[9px] opacity-80">
                    [{hotkeys.toggleActionTracker || 'Alt+X'}]
                  </span>
                </button>
              )}
            </div>

            <div className="no-drag flex items-center gap-1.5 shrink-0">
              {!isPreview && !locked && onChangeHudOpacity && (
                <div
                  data-no-drag="true"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-900/80 border border-slate-700/70"
                  title={`오버레이 전체 투명도 (${Math.round(clampedHudOpacity * 100)}%)`}
                >
                  <span className="font-display text-[9px] text-slate-300 whitespace-nowrap">
                    {Math.round(clampedHudOpacity * 100)}%
                  </span>
                  <input
                    type="range"
                    min={0.25}
                    max={1}
                    step={0.05}
                    value={clampedHudOpacity}
                    onChange={(e) => onChangeHudOpacity(Number(e.target.value))}
                    aria-label="오버레이 전체 투명도"
                    className="w-12 h-1 accent-sky-400 cursor-pointer"
                  />
                </div>
              )}
              {progressMode !== 'static' && (
                <>
                  <button
                    type="button"
                    onClick={onStepPrev}
                    className="p-1 rounded hover:bg-slate-700/75 text-slate-300 cursor-pointer transition-colors duration-150"
                    title={`이전 스텝 (${hotkeys.prevStep})`}
                    aria-label="이전 스텝"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onStepNext}
                    className="p-1 rounded hover:bg-slate-700/75 text-slate-300 cursor-pointer transition-colors duration-150"
                    title={`다음 스텝 (${hotkeys.nextStep})`}
                    aria-label="다음 스텝"
                  >
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </>
              )}
              {progressMode === 'timer' && (
                <>
                  <button
                    type="button"
                    onClick={onToggleTimer}
                    className="p-1 rounded hover:bg-slate-700/75 text-sky-300 cursor-pointer transition-colors duration-150"
                    title={`타이머 시작/일시정지 (${hotkeys.toggleTimer})`}
                    aria-label="타이머 시작 또는 일시정지"
                  >
                    {timerRunning ? <Pause className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    onClick={onReset}
                    className="p-1 rounded hover:bg-slate-700/75 text-slate-300 cursor-pointer transition-colors duration-150"
                    title={`사이클 리셋 (${hotkeys.resetCycle})`}
                    aria-label="사이클 리셋"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </>
              )}
              <button
                ref={lockBtnRef}
                type="button"
                onClick={onToggleLock}
                aria-pressed={locked}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer transition-colors duration-150 ${
                  locked
                    ? 'bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 border-emerald-400/60'
                    : 'bg-slate-800/85 text-slate-200 border-slate-600/65 hover:bg-slate-700'
                }`}
                title={
                  locked
                    ? `클릭하거나 ${hotkeys.toggleLock}로 잠금 해제 (배치/리사이즈 복귀)`
                    : `클릭하거나 ${hotkeys.toggleLock}로 클릭 투과 잠금`
                }
              >
                {locked ? <Lock className="w-3 h-3 shrink-0" aria-hidden="true" /> : <Unlock className="w-3 h-3 shrink-0" aria-hidden="true" />}
                {locked ? '잠금' : '배치'}
              </button>
            </div>
          </div>
        )}

        {/* Phase Body: Single Cycle OR Distinct Opening (Toggle / Both) */}
        {!showPhaseControls ? (
          renderPhaseBlock('loop', rotation.loopSteps, true)
        ) : phaseDisplayMode === 'both' ? (
          <div className="space-y-2.5">
            {renderPhaseBlock('opening', rotation.openingSteps, activePhase === 'opening')}
            <div className="border-t border-slate-700/60 pt-2">
              {renderPhaseBlock('loop', rotation.loopSteps, activePhase === 'loop')}
            </div>
          </div>
        ) : activePhase === 'opening' ? (
          renderPhaseBlock('opening', rotation.openingSteps, true)
        ) : (
          renderPhaseBlock('loop', rotation.loopSteps, true)
        )}

        {/* Optional Key-Input History Strip (키입력 트래킹 ON 시 표시) */}
        {settings.keyHistoryEnabled && (
          <div
            className="pt-1.5 border-t border-slate-700/60 flex items-center gap-1.5 min-w-0"
            data-no-drag="true"
          >
            <span className="shrink-0 font-display text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/50">
              입력 기록
            </span>
            <div className="flex-1 min-w-0 flex items-center gap-1 overflow-hidden">
              {keyHistory.length === 0 ? (
                <span className="text-[10px] text-slate-400 truncate">
                  키/패드 입력 대기 중... ({hotkeys.resetCycle} 초기화)
                </span>
              ) : (
                keyHistory.slice(-14).map((item, hIdx, arr) => {
                  const isNewest = hIdx === arr.length - 1;
                  return (
                    <span key={item.id} className="inline-flex items-center gap-0.5 shrink-0">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-display border leading-none whitespace-nowrap ${getKeyHistoryChipClass(item.tone)} ${
                          isNewest ? 'ring-1 ring-sky-300 shadow-[0_0_10px_rgba(56,189,248,0.5)]' : 'opacity-85'
                        }`}
                      >
                        {formatKeyHistoryItem(item, {
                          bindings: keyBindings,
                          inputMode,
                          gamepadBindings: activePadBindings,
                          displayMode: actionDisplayMode,
                        })}
                      </span>
                      {!isNewest && (
                        <span className="text-slate-500 text-[9px] select-none" aria-hidden="true">
                          ›
                        </span>
                      )}
                    </span>
                  );
                })
              )}
            </div>
            {!locked && onClearKeyHistory && keyHistory.length > 0 && (
              <button
                type="button"
                onClick={onClearKeyHistory}
                className="shrink-0 px-1.5 py-0.5 rounded text-[10px] bg-slate-800/85 hover:bg-slate-700 text-slate-300 border border-slate-600/60 cursor-pointer transition-colors"
                title={`입력 기록 지우기 (${hotkeys.resetCycle})`}
              >
                지우기
              </button>
            )}
          </div>
        )}

        {/* Optional Notes: Party Warnings */}
        {displayToggles.showNotes && rotation.warnings.length > 0 && (
          <div className="pt-1 border-t border-slate-700/50 flex flex-wrap gap-1.5">
            {rotation.warnings.map((w, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 text-[10px] text-amber-200/90"
              >
                <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" aria-hidden="true" />
                {w}
              </span>
            ))}
          </div>
        )}

        {/* Custom Resize Handles on Visible Card Edges (active only when unlocked in live overlay) */}
        {!isPreview && !locked && (
          <>
            {/* Right edge: horizontal width resize */}
            <div
              data-no-drag="true"
              onPointerDown={handleResizePointerDown('right')}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerEnd}
              onPointerCancel={handleResizePointerEnd}
              className="absolute top-2 bottom-4 right-0 w-2.5 cursor-ew-resize z-20"
              title="드래그하여 가로 폭 조절"
            />
            {/* Bottom edge: vertical scale resize */}
            <div
              data-no-drag="true"
              onPointerDown={handleResizePointerDown('bottom')}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerEnd}
              onPointerCancel={handleResizePointerEnd}
              className="absolute left-2 right-4 bottom-0 h-2.5 cursor-ns-resize z-20"
              title="드래그하여 세로 크기(배율) 조절"
            />
            {/* Bottom-right corner grip: width + vertical scale resize */}
            <div
              data-no-drag="true"
              onPointerDown={handleResizePointerDown('corner')}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerEnd}
              onPointerCancel={handleResizePointerEnd}
              className="absolute right-0.5 bottom-0.5 w-4 h-4 cursor-nwse-resize z-30 flex items-end justify-end p-0.5 text-slate-400/75 hover:text-sky-300 transition-colors"
              title="드래그하여 가로·세로 크기 동시 조절"
            >
              <svg
                viewBox="0 0 12 12"
                className="w-3 h-3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 10L10 4" />
                <path d="M8 10L10 8" />
              </svg>
            </div>
          </>
        )}
      </div>
    </div>
  );
});
