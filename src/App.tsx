import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  BookOpen,
  Calculator,
  Eye,
  EyeOff,
  Layers,
  Lock,
  RefreshCw,
  Sliders,
  Sparkles,
  Unlock,
  Users,
  Wrench,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { PARTIES } from './data';
import { getWatchedBindingKeys, orderTrackerSteps } from './engine/actionTracker';
import { buildPartyGroups, resolveActiveAppRotation } from './engine/partyGroups';
import { OverlayHud } from './overlay/OverlayHud';
import { useAppStore } from './store/useAppStore';
import type {
  AppRuntimeInfo,
  UpdateCheckResult,
  UpdateProgressEvent,
} from './types/electron';

// 메인 창 전용 페이지 및 모달을 지연 로딩해 인게임 투명 오버레이 창(#overlay)이 불필요한 탭 코드를 로드하지 않도록 경량화
const PartyCyclePage = lazy(() =>
  import('./pages/PartyCyclePage').then((m) => ({ default: m.PartyCyclePage })),
);
const RosterPage = lazy(() =>
  import('./pages/RosterPage').then((m) => ({ default: m.RosterPage })),
);
const DamageCalcPage = lazy(() =>
  import('./pages/DamageCalcPage').then((m) => ({ default: m.DamageCalcPage })),
);
const EditorPage = lazy(() =>
  import('./pages/EditorPage').then((m) => ({ default: m.EditorPage })),
);
const OverlaySettingsPage = lazy(() =>
  import('./pages/OverlaySettingsPage').then((m) => ({ default: m.OverlaySettingsPage })),
);
const SourcesPage = lazy(() =>
  import('./pages/SourcesPage').then((m) => ({ default: m.SourcesPage })),
);
const UpdateModal = lazy(() =>
  import('./components/UpdateModal').then((m) => ({ default: m.UpdateModal })),
);

type NavTab = 'roster' | 'party' | 'damage' | 'editor' | 'settings' | 'sources';

const STATIC_PARTY_GROUPS = buildPartyGroups(PARTIES);

function PageLoadingFallback() {
  return (
    <div className="h-full w-full flex items-center justify-center text-xs text-slate-400">
      화면을 불러오는 중...
    </div>
  );
}

/**
 * 인게임 투명 오버레이 전용 경량 루트 (#overlay)
 */
function OverlayWindowApp() {
  const [fitTrigger, setFitTrigger] = useState(0);

  const {
    specs,
    customRotations,
    selectedRotationId,
    activeGroupId,
    groupSlotOverrides,
    customPartyMembers,
    overlay,
    activeStepIndex,
    timerRunning,
    stepElapsedSec,
    trackerActive,
    trackerStepIndex,
    trackerActionIndex,
    trackerHitCount,
    keyHistory,
  } = useAppStore(
    useShallow((s) => ({
      specs: s.specs,
      customRotations: s.customRotations,
      selectedRotationId: s.selectedRotationId,
      activeGroupId: s.activeGroupId,
      groupSlotOverrides: s.groupSlotOverrides,
      customPartyMembers: s.customPartyMembers,
      overlay: s.overlay,
      activeStepIndex: s.activeStepIndex,
      timerRunning: s.timerRunning,
      stepElapsedSec: s.stepElapsedSec,
      trackerActive: s.trackerActive,
      trackerStepIndex: s.trackerStepIndex,
      trackerActionIndex: s.trackerActionIndex,
      trackerHitCount: s.trackerHitCount,
      keyHistory: s.keyHistory,
    })),
  );

  const resolved = useMemo(
    () =>
      resolveActiveAppRotation({
        groups: STATIC_PARTY_GROUPS,
        activeGroupId,
        groupSlotOverrides,
        selectedRotationId,
        customRotations,
        customPartyMembers,
        specs,
      }),
    [
      activeGroupId,
      groupSlotOverrides,
      selectedRotationId,
      customRotations,
      customPartyMembers,
      specs,
    ],
  );

  const activeSteps =
    resolved.hasDistinctOpening && overlay.activePhase === 'opening'
      ? resolved.openingSteps
      : resolved.loopSteps;
  const orderedActiveSteps = useMemo(
    () =>
      orderTrackerSteps(
        activeSteps,
        !resolved.hasDistinctOpening ? resolved.starterStep : undefined,
      ),
    [activeSteps, resolved.hasDistinctOpening, resolved.starterStep],
  );

  const runtimeRef = useRef({
    activeStepsLength: activeSteps.length,
    orderedActiveSteps,
    hasDistinctOpening: resolved.hasDistinctOpening,
  });
  runtimeRef.current = {
    activeStepsLength: activeSteps.length,
    orderedActiveSteps,
    hasDistinctOpening: resolved.hasDistinctOpening,
  };

  useEffect(() => {
    document.documentElement.classList.add('overlay-mode');
    document.body.classList.add('overlay-mode');
    return () => {
      document.documentElement.classList.remove('overlay-mode');
      document.body.classList.remove('overlay-mode');
    };
  }, []);

  // Timer tick (100ms precision)
  useEffect(() => {
    if (!timerRunning || overlay.progressMode !== 'timer') return;
    const durations = activeSteps.map((s) => s.estimatedSec);
    const id = window.setInterval(() => {
      useAppStore.getState().tickTimer(0.1, durations);
    }, 100);
    return () => window.clearInterval(id);
  }, [timerRunning, overlay.progressMode, activeSteps]);

  // Turn off tracker automatically if option is disabled
  useEffect(() => {
    if (!overlay.actionTrackerEnabled && trackerActive) {
      useAppStore.getState().setTrackerActive(false);
    }
  }, [overlay.actionTrackerEnabled, trackerActive]);

  // Electron IPC 리스너 마운트 시 1회 고정 등록 (불필요한 재구독 제거)
  useEffect(() => {
    const api = window.wuwaOverlay;
    if (!api) return;

    api.requestInitialState().then((snap) => {
      if (snap) useAppStore.getState().hydrateSnapshot(snap);
    });

    const unsubSync = api.onStateSync((snap) => {
      useAppStore.getState().hydrateSnapshot(snap);
    });

    const unsubCmd = api.onOverlayCommand((cmd) => {
      const store = useAppStore.getState();
      const rt = runtimeRef.current;
      switch (cmd.type) {
        case 'toggle-phase':
          store.toggleActivePhase();
          break;
        case 'next-step':
          if (store.overlay.actionTrackerEnabled && store.trackerActive) {
            store.stepTrackerManual(1, rt.orderedActiveSteps);
          } else {
            store.stepNext(rt.activeStepsLength);
          }
          break;
        case 'prev-step':
          if (store.overlay.actionTrackerEnabled && store.trackerActive) {
            store.stepTrackerManual(-1, rt.orderedActiveSteps);
          } else {
            store.stepPrev(rt.activeStepsLength);
          }
          break;
        case 'toggle-timer':
          store.toggleTimer();
          break;
        case 'reset-cycle':
          store.resetPlayback();
          break;
        case 'toggle-action-tracker':
          store.toggleActionTracker();
          break;
        case 'tracker-state-changed':
          store.setTrackerActive(cmd.active);
          break;
        case 'tracker-key':
          store.applyTrackerKeySignal(
            { code: cmd.code, kind: cmd.kind },
            rt.orderedActiveSteps,
            rt.hasDistinctOpening,
          );
          store.recordKeyHistorySignal({ code: cmd.code, kind: cmd.kind });
          break;
        case 'lock-changed':
          store.updateOverlayLocal({ locked: cmd.locked });
          break;
        case 'visibility-changed':
          store.updateOverlayLocal({ visible: cmd.visible });
          if (!cmd.visible) store.setTrackerActive(false);
          break;
        case 'bounds-changed':
          store.updateOverlayLocal({ width: cmd.width, height: cmd.height });
          break;
        case 'resize-updated':
          store.updateOverlayLocal({ width: cmd.width, height: cmd.height, scale: cmd.scale });
          break;
        case 'fit-to-content':
          setFitTrigger((n) => n + 1);
          break;
      }
    });

    return () => {
      unsubSync();
      unsubCmd();
    };
  }, []);

  const handleContentBoundsMeasure = useCallback(
    (minWidth: number, minHeight: number, fitHeightToMin = false) => {
      window.wuwaOverlay?.setOverlayMinSize(minWidth, minHeight, fitHeightToMin);
    },
    [],
  );

  const handleToggleActionTracker = useCallback(() => {
    const store = useAppStore.getState();
    if (!store.overlay.actionTrackerEnabled) return;
    const next = !store.trackerActive;
    store.setTrackerActive(next);
    if (window.wuwaOverlay?.setKeyTrackerActive) {
      const watched = getWatchedBindingKeys(store.overlay.keyBindings);
      window.wuwaOverlay.setKeyTrackerActive(next, watched).catch(() => {});
    }
  }, []);

  const handleToggleLock = useCallback(async () => {
    const store = useAppStore.getState();
    const nextLocked = !store.overlay.locked;
    store.updateOverlayLocal({ locked: nextLocked });
    await window.wuwaOverlay?.setOverlayLocked(nextLocked);
  }, []);

  const handleTogglePhase = useCallback(() => useAppStore.getState().toggleActivePhase(), []);
  const handleClearKeyHistory = useCallback(() => useAppStore.getState().clearKeyHistory(), []);
  const handleToggleTimer = useCallback(() => useAppStore.getState().toggleTimer(), []);
  const handleReset = useCallback(() => useAppStore.getState().resetPlayback(), []);
  const handleSelectStep = useCallback((idx: number) => useAppStore.getState().setActiveStepIndex(idx), []);
  const handleChangeHudOpacity = useCallback(
    (hudOpacity: number) => useAppStore.getState().updateOverlay({ hudOpacity }),
    [],
  );
  const handleStepPrev = useCallback(() => {
    const store = useAppStore.getState();
    const rt = runtimeRef.current;
    if (store.overlay.actionTrackerEnabled && store.trackerActive) {
      store.stepTrackerManual(-1, rt.orderedActiveSteps);
    } else {
      store.stepPrev(rt.activeStepsLength);
    }
  }, []);
  const handleStepNext = useCallback(() => {
    const store = useAppStore.getState();
    const rt = runtimeRef.current;
    if (store.overlay.actionTrackerEnabled && store.trackerActive) {
      store.stepTrackerManual(1, rt.orderedActiveSteps);
    } else {
      store.stepNext(rt.activeStepsLength);
    }
  }, []);

  return (
    <div className="w-screen h-screen p-1 overflow-hidden flex items-start justify-start">
      <OverlayHud
        rotation={resolved}
        settings={overlay}
        activeStepIndex={activeStepIndex}
        timerRunning={timerRunning}
        stepElapsedSec={stepElapsedSec}
        trackerActive={trackerActive}
        trackerStepIndex={trackerStepIndex}
        trackerActionIndex={trackerActionIndex}
        trackerHitCount={trackerHitCount}
        keyHistory={keyHistory}
        fitTrigger={fitTrigger}
        onContentBoundsMeasure={handleContentBoundsMeasure}
        onTogglePhase={handleTogglePhase}
        onToggleActionTracker={handleToggleActionTracker}
        onClearKeyHistory={handleClearKeyHistory}
        onStepPrev={handleStepPrev}
        onStepNext={handleStepNext}
        onToggleTimer={handleToggleTimer}
        onReset={handleReset}
        onToggleLock={handleToggleLock}
        onSelectStep={handleSelectStep}
        onChangeHudOpacity={handleChangeHudOpacity}
      />
    </div>
  );
}

/**
 * 메인 데스크톱 창 루트 (고빈도 trackerHitCount / keyHistory / stepElapsedSec 구독 제외로 리렌더링 최소화)
 */
function MainWindowApp() {
  const [tab, setTab] = useState<NavTab>('party');
  const [selectedRosterName, setSelectedRosterName] = useState<string>('안나');

  // App update state
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [appInfo, setAppInfo] = useState<AppRuntimeInfo | null>(null);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgressEvent | null>(null);
  const [manualSavedPath, setManualSavedPath] = useState<string | null>(null);
  const [updateApplyError, setUpdateApplyError] = useState<string | null>(null);

  // 고빈도 변동 상태(stepElapsedSec, trackerHitCount, keyHistory 등)는 구독하지 않아 인게임 입력 중 메인 셸 리렌더 0회 유지
  const {
    specs,
    customRotations,
    selectedRotationId,
    activeGroupId,
    groupSlotOverrides,
    customPartyMembers,
    overlay,
    timerRunning,
    trackerActive,
  } = useAppStore(
    useShallow((s) => ({
      specs: s.specs,
      customRotations: s.customRotations,
      selectedRotationId: s.selectedRotationId,
      activeGroupId: s.activeGroupId,
      groupSlotOverrides: s.groupSlotOverrides,
      customPartyMembers: s.customPartyMembers,
      overlay: s.overlay,
      timerRunning: s.timerRunning,
      trackerActive: s.trackerActive,
    })),
  );

  const resolved = useMemo(
    () =>
      resolveActiveAppRotation({
        groups: STATIC_PARTY_GROUPS,
        activeGroupId,
        groupSlotOverrides,
        selectedRotationId,
        customRotations,
        customPartyMembers,
        specs,
      }),
    [
      activeGroupId,
      groupSlotOverrides,
      selectedRotationId,
      customRotations,
      customPartyMembers,
      specs,
    ],
  );

  const activeSteps =
    resolved.hasDistinctOpening && overlay.activePhase === 'opening'
      ? resolved.openingSteps
      : resolved.loopSteps;
  const orderedActiveSteps = useMemo(
    () =>
      orderTrackerSteps(
        activeSteps,
        !resolved.hasDistinctOpening ? resolved.starterStep : undefined,
      ),
    [activeSteps, resolved.hasDistinctOpening, resolved.starterStep],
  );

  const runtimeRef = useRef({
    activeStepsLength: activeSteps.length,
    orderedActiveSteps,
    hasDistinctOpening: resolved.hasDistinctOpening,
  });
  runtimeRef.current = {
    activeStepsLength: activeSteps.length,
    orderedActiveSteps,
    hasDistinctOpening: resolved.hasDistinctOpening,
  };

  // Timer tick (100ms precision)
  useEffect(() => {
    if (!timerRunning || overlay.progressMode !== 'timer') return;
    const durations = activeSteps.map((s) => s.estimatedSec);
    const id = window.setInterval(() => {
      useAppStore.getState().tickTimer(0.1, durations);
    }, 100);
    return () => window.clearInterval(id);
  }, [timerRunning, overlay.progressMode, activeSteps]);

  // Keyboard fallback when running in browser preview (non-Electron)
  useEffect(() => {
    if (window.wuwaOverlay?.isElectron) return;
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (
        overlay.enableSingleKeyPhaseHotkey &&
        e.key.toLowerCase() === overlay.hotkeys.togglePhase.toLowerCase() &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey
      ) {
        e.preventDefault();
        useAppStore.getState().toggleActivePhase();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [overlay.enableSingleKeyPhaseHotkey, overlay.hotkeys.togglePhase]);

  // Turn off tracker & stop worker automatically if option is disabled
  useEffect(() => {
    if (!overlay.actionTrackerEnabled && trackerActive) {
      useAppStore.getState().setTrackerActive(false);
      window.wuwaOverlay?.setKeyTrackerActive?.(false, []).catch(() => {});
    }
  }, [overlay.actionTrackerEnabled, trackerActive]);

  const watchedKeySig = useMemo(
    () => getWatchedBindingKeys(overlay.keyBindings).sort().join(','),
    [
      overlay.keyBindings.skill,
      overlay.keyBindings.liberation,
      overlay.keyBindings.echo,
      overlay.keyBindings.tuneBreak,
    ],
  );

  // Update watched keys ONLY when actual keybinding string changes while tracker is active
  useEffect(() => {
    if (!trackerActive || !overlay.actionTrackerEnabled) return;
    const watched = watchedKeySig ? watchedKeySig.split(',') : [];
    window.wuwaOverlay?.setKeyTrackerActive?.(true, watched).catch(() => {});
  }, [trackerActive, overlay.actionTrackerEnabled, watchedKeySig]);

  // Sync independent real-time Key-Input History (키입력 트래킹) worker state
  useEffect(() => {
    const enabled = Boolean(overlay.keyHistoryEnabled);
    const watched = watchedKeySig ? watchedKeySig.split(',') : [];
    window.wuwaOverlay?.setKeyHistoryEnabled?.(enabled, watched).catch(() => {});
  }, [overlay.keyHistoryEnabled, watchedKeySig]);

  // Electron IPC 리스너 마운트 시 1회 고정 등록
  useEffect(() => {
    const api = window.wuwaOverlay;
    if (!api) return;

    const unsubSync = api.onStateSync((snap) => {
      useAppStore.getState().hydrateSnapshot(snap);
    });

    const unsubCmd = api.onOverlayCommand((cmd) => {
      const store = useAppStore.getState();
      const rt = runtimeRef.current;
      switch (cmd.type) {
        case 'toggle-phase':
          store.toggleActivePhase();
          break;
        case 'next-step':
          if (store.overlay.actionTrackerEnabled && store.trackerActive) {
            store.stepTrackerManual(1, rt.orderedActiveSteps);
          } else {
            store.stepNext(rt.activeStepsLength);
          }
          break;
        case 'prev-step':
          if (store.overlay.actionTrackerEnabled && store.trackerActive) {
            store.stepTrackerManual(-1, rt.orderedActiveSteps);
          } else {
            store.stepPrev(rt.activeStepsLength);
          }
          break;
        case 'toggle-timer':
          store.toggleTimer();
          break;
        case 'reset-cycle':
          store.resetPlayback();
          break;
        case 'toggle-action-tracker':
          store.toggleActionTracker();
          break;
        case 'tracker-state-changed':
          store.setTrackerActive(cmd.active);
          break;
        case 'tracker-key':
          store.applyTrackerKeySignal(
            { code: cmd.code, kind: cmd.kind },
            rt.orderedActiveSteps,
            rt.hasDistinctOpening,
          );
          store.recordKeyHistorySignal({ code: cmd.code, kind: cmd.kind });
          break;
        case 'lock-changed':
          store.updateOverlayLocal({ locked: cmd.locked });
          break;
        case 'visibility-changed':
          store.updateOverlayLocal({ visible: cmd.visible });
          if (!cmd.visible) store.setTrackerActive(false);
          break;
        case 'bounds-changed':
          store.updateOverlayLocal({ width: cmd.width, height: cmd.height });
          break;
        case 'resize-updated':
          store.updateOverlayLocal({ width: cmd.width, height: cmd.height, scale: cmd.scale });
          break;
      }
    });

    return () => {
      unsubSync();
      unsubCmd();
    };
  }, []);

  const handleOpenOverlay = useCallback(async () => {
    const store = useAppStore.getState();
    store.updateOverlayLocal({ visible: true });
    if (window.wuwaOverlay) {
      await window.wuwaOverlay.openOverlay();
    } else {
      window.open(
        `${window.location.origin}${window.location.pathname}#overlay`,
        'wuwa-overlay-preview',
        `width=${store.overlay.width},height=${store.overlay.height}`,
      );
    }
  }, []);

  const handleCloseOverlay = useCallback(async () => {
    useAppStore.getState().updateOverlayLocal({ visible: false });
    await window.wuwaOverlay?.closeOverlay();
  }, []);

  const handleToggleLock = useCallback(async () => {
    const store = useAppStore.getState();
    const nextLocked = !store.overlay.locked;
    store.updateOverlayLocal({ locked: nextLocked });
    await window.wuwaOverlay?.setOverlayLocked(nextLocked);
  }, []);

  const handleCheckUpdate = useCallback(async () => {
    const api = window.wuwaOverlay;
    if (!api?.checkForUpdate) return;
    setCheckingUpdate(true);
    setUpdateApplyError(null);
    try {
      const res = await api.checkForUpdate();
      setUpdateResult(res);
    } finally {
      setCheckingUpdate(false);
    }
  }, []);

  // Load app version & silently check GitHub Releases once shortly after startup
  useEffect(() => {
    const api = window.wuwaOverlay;
    if (!api) return;

    api.getAppInfo?.().then((info) => setAppInfo(info)).catch(() => {});
    const unsubProgress = api.onUpdateProgress?.((prog) => {
      setUpdateProgress(prog);
      if (prog.stage === 'error') {
        setDownloadingUpdate(false);
      }
    });

    const timer = window.setTimeout(() => {
      handleCheckUpdate().catch(() => {});
    }, 2500);

    return () => {
      window.clearTimeout(timer);
      unsubProgress?.();
    };
  }, [handleCheckUpdate]);

  const handleDownloadAndApplyUpdate = async () => {
    const api = window.wuwaOverlay;
    if (!api?.downloadAndApplyUpdate || !updateResult?.assetUrl || !updateResult.assetName) {
      return;
    }
    setDownloadingUpdate(true);
    setUpdateApplyError(null);
    setManualSavedPath(null);
    try {
      const state = useAppStore.getState();
      const snapshot = {
        savedAt: Date.now(),
        specs: state.specs,
        customRotations: state.customRotations,
        selectedRotationId: state.selectedRotationId,
        activeGroupId: state.activeGroupId,
        groupSlotOverrides: state.groupSlotOverrides,
        favoriteGroupIds: state.favoriteGroupIds,
        customPartyMembers: state.customPartyMembers,
        overlay: state.overlay,
      };
      const res = await api.downloadAndApplyUpdate({
        assetUrl: updateResult.assetUrl,
        assetName: updateResult.assetName,
        latestVersion: updateResult.latestVersion,
        assetSize: updateResult.assetSize,
        snapshot,
      });
      if (!res.ok) {
        setUpdateApplyError(res.error || '업데이트 다운로드에 실패했습니다.');
        setDownloadingUpdate(false);
        return;
      }
      if (res.mode === 'manual-launch' && res.savedPath) {
        setManualSavedPath(res.savedPath);
        setDownloadingUpdate(false);
      }
    } catch (err) {
      setUpdateApplyError(
        err instanceof Error ? err.message : '업데이트 처리 중 오류가 발생했습니다.',
      );
      setDownloadingUpdate(false);
    }
  };

  const handleOpenReleasePage = () => {
    const url =
      updateResult?.releaseUrl ||
      `${appInfo?.repoUrl || 'https://github.com/kinaitosa/wuwa-cycle-guide'}/releases`;
    if (window.wuwaOverlay?.openExternalUrl) {
      window.wuwaOverlay.openExternalUrl(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleLaunchDownloaded = async (openFolderOnly = false) => {
    if (!manualSavedPath || !window.wuwaOverlay?.launchDownloadedUpdate) return;
    await window.wuwaOverlay.launchDownloadedUpdate(manualSavedPath, openFolderOnly);
  };

  const ownedCount = useMemo(
    () => Object.values(specs).filter((s) => s.owned).length,
    [specs],
  );
  const displayVersion =
    appInfo?.version ?? updateResult?.currentVersion ?? (typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.6');

  return (
    <div className="w-screen h-screen flex flex-col app-shell-canvas text-slate-100 overflow-hidden">
      {/* Top App Bar */}
      <header className="h-14 shrink-0 px-5 border-b border-slate-700/55 bg-[#0b101e]/92 backdrop-blur-md shadow-[0_6px_22px_-10px_rgba(0,0,0,0.7)] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 shrink-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-400 via-cyan-400 to-indigo-500 flex items-center justify-center text-slate-950 font-display font-bold shadow-[0_0_18px_rgba(56,189,248,0.34),inset_0_1px_0_rgba(255,255,255,0.45)]">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-sm font-bold tracking-wide text-slate-50">
                WUWA CYCLE GUIDE
              </h1>
              <span className="font-display text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-400/40 whitespace-nowrap">
                v4.0
              </span>
              <button
                type="button"
                onClick={() => {
                  setUpdateModalOpen(true);
                  if (!updateResult && !checkingUpdate) {
                    handleCheckUpdate();
                  }
                }}
                className={`inline-flex items-center gap-1 font-display text-[10px] font-semibold px-1.5 py-0.5 rounded-md border whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                  updateResult?.status === 'available'
                    ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border-emerald-400/60 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                    : 'bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 border-slate-700'
                }`}
                title={
                  updateResult?.status === 'available'
                    ? `새 버전 v${updateResult.latestVersion} 업데이트 가능 — 클릭하여 확인`
                    : '프로그램 버전 및 업데이트 확인'
                }
              >
                {downloadingUpdate ? (
                  <>
                    <RefreshCw className="w-2.5 h-2.5 animate-spin" aria-hidden="true" />
                    {updateProgress?.percent ?? 0}%
                  </>
                ) : updateResult?.status === 'available' ? (
                  <>
                    <ArrowUpCircle className="w-2.5 h-2.5 text-emerald-300" aria-hidden="true" />
                    업데이트 v{updateResult.latestVersion}
                  </>
                ) : (
                  <>
                    <RefreshCw
                      className={`w-2.5 h-2.5 ${checkingUpdate ? 'animate-spin text-sky-300' : 'text-slate-400'}`}
                      aria-hidden="true"
                    />
                    app v{displayVersion}
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-slate-400 leading-tight">
              명조 스펙 기반 사이클 가이드 · 인게임 투명 HUD
            </p>
          </div>
        </div>

        {/* Center Navigation Tabs */}
        <nav
          role="tablist"
          aria-label="주요 메뉴"
          className="flex items-center gap-1 bg-slate-950/75 p-1 rounded-xl border border-slate-700/65 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]"
        >
          {(
            [
              ['party', '파티 & 사이클', Layers],
              ['roster', `보유 · 스펙 (${ownedCount})`, Users],
              ['damage', '대미지 계산', Calculator],
              ['editor', '사이클 편집기', Wrench],
              ['settings', '오버레이 설정', Sliders],
              ['sources', '자료 출처', BookOpen],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                  active
                    ? 'bg-sky-500/20 text-sky-100 border border-sky-400/55 shadow-[0_0_12px_rgba(56,189,248,0.16),inset_0_1px_0_rgba(255,255,255,0.1)]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </nav>

        {/* Right Quick Overlay Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          {overlay.visible && (
            <button
              type="button"
              onClick={handleToggleLock}
              aria-pressed={overlay.locked}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap border cursor-pointer transition-colors duration-150 ${
                overlay.locked
                  ? 'bg-emerald-500/18 hover:bg-emerald-500/28 text-emerald-200 border-emerald-400/55'
                  : 'bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 border-slate-600/70'
              }`}
              title={`클릭 또는 ${overlay.hotkeys.toggleLock}로 오버레이 잠금/해제`}
            >
              {overlay.locked ? (
                <>
                  <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  잠금 해제
                </>
              ) : (
                <>
                  <Unlock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  배치 중
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={overlay.visible ? handleCloseOverlay : handleOpenOverlay}
            aria-pressed={overlay.visible}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border cursor-pointer transition-colors duration-150 ${
              overlay.visible
                ? 'bg-rose-500/18 hover:bg-rose-500/28 text-rose-100 border-rose-400/60 shadow-[0_0_14px_rgba(244,63,94,0.16)]'
                : 'bg-sky-500 hover:bg-sky-400 text-slate-950 border-sky-300 shadow-[0_0_16px_rgba(56,189,248,0.24)]'
            }`}
          >
            {overlay.visible ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" aria-hidden="true" />
                <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                오버레이 ON
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                오버레이 띄우기
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 min-h-0 p-4 overflow-hidden">
        <Suspense fallback={<PageLoadingFallback />}>
          {tab === 'roster' && (
            <RosterPage
              selectedResonatorName={selectedRosterName}
              onSelectResonatorName={setSelectedRosterName}
            />
          )}
          {tab === 'party' && (
            <PartyCyclePage
              onOpenOverlay={handleOpenOverlay}
              onCloseOverlay={handleCloseOverlay}
              onGoToEditor={() => setTab('editor')}
            />
          )}
          {tab === 'damage' && (
            <DamageCalcPage
              onGoToResonatorSpec={(name) => {
                setSelectedRosterName(name);
                setTab('roster');
              }}
            />
          )}
          {tab === 'editor' && <EditorPage />}
          {tab === 'settings' && <OverlaySettingsPage />}
          {tab === 'sources' && <SourcesPage />}
        </Suspense>
      </main>

      {updateModalOpen && (
        <Suspense fallback={null}>
          <UpdateModal
            open={updateModalOpen}
            onClose={() => setUpdateModalOpen(false)}
            appInfo={appInfo}
            checkResult={updateResult}
            checking={checkingUpdate}
            progress={updateProgress}
            downloading={downloadingUpdate}
            manualSavedPath={manualSavedPath}
            applyError={updateApplyError}
            onCheckNow={handleCheckUpdate}
            onDownloadAndApply={handleDownloadAndApplyUpdate}
            onOpenReleasePage={handleOpenReleasePage}
            onLaunchDownloaded={handleLaunchDownloaded}
            onOpenUserDataFolder={() => window.wuwaOverlay?.openUserDataFolder?.()}
          />
        </Suspense>
      )}
    </div>
  );
}

export function App() {
  const isOverlayWindow =
    typeof window !== 'undefined' &&
    (window.location.hash.includes('overlay') ||
      new URLSearchParams(window.location.search).get('mode') === 'overlay');

  return isOverlayWindow ? <OverlayWindowApp /> : <MainWindowApp />;
}
