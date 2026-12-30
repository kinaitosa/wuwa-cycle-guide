import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { UpdateModal } from './components/UpdateModal';
import { PARTIES } from './data';
import { getWatchedBindingKeys, orderTrackerSteps } from './engine/actionTracker';
import { buildPartyGroups, resolveActiveAppRotation } from './engine/partyGroups';
import { OverlayHud } from './overlay/OverlayHud';
import { DamageCalcPage } from './pages/DamageCalcPage';
import { EditorPage } from './pages/EditorPage';
import { OverlaySettingsPage } from './pages/OverlaySettingsPage';
import { PartyCyclePage } from './pages/PartyCyclePage';
import { RosterPage } from './pages/RosterPage';
import { SourcesPage } from './pages/SourcesPage';
import { useAppStore } from './store/useAppStore';
import type {
  AppRuntimeInfo,
  UpdateCheckResult,
  UpdateProgressEvent,
} from './types/electron';

type NavTab = 'roster' | 'party' | 'damage' | 'editor' | 'settings' | 'sources';

export function App() {
  const isOverlayWindow =
    typeof window !== 'undefined' &&
    (window.location.hash.includes('overlay') ||
      new URLSearchParams(window.location.search).get('mode') === 'overlay');

  const [tab, setTab] = useState<NavTab>('party');
  const [selectedRosterName, setSelectedRosterName] = useState<string>('안나');
  const [fitTrigger, setFitTrigger] = useState(0);

  // App update state (main window only)
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [appInfo, setAppInfo] = useState<AppRuntimeInfo | null>(null);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgressEvent | null>(null);
  const [manualSavedPath, setManualSavedPath] = useState<string | null>(null);
  const [updateApplyError, setUpdateApplyError] = useState<string | null>(null);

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
    hydrateSnapshot,
    toggleActivePhase,
    stepNext,
    stepPrev,
    toggleTimer,
    tickTimer,
    resetPlayback,
    setActiveStepIndex,
    updateOverlay,
    setTrackerActive,
    toggleActionTracker,
    applyTrackerKeySignal,
    stepTrackerManual,
  } = useAppStore();

  const partyGroups = useMemo(() => buildPartyGroups(PARTIES), []);

  const resolved = useMemo(
    () =>
      resolveActiveAppRotation({
        groups: partyGroups,
        activeGroupId,
        groupSlotOverrides,
        selectedRotationId,
        customRotations,
        customPartyMembers,
        specs,
      }),
    [
      partyGroups,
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

  // Apply transparent overlay document class when in overlay window
  useEffect(() => {
    if (isOverlayWindow) {
      document.documentElement.classList.add('overlay-mode');
      document.body.classList.add('overlay-mode');
    }
    return () => {
      document.documentElement.classList.remove('overlay-mode');
      document.body.classList.remove('overlay-mode');
    };
  }, [isOverlayWindow]);

  // Timer tick (100ms precision)
  useEffect(() => {
    if (!timerRunning || overlay.progressMode !== 'timer') return;
    const durations = activeSteps.map((s) => s.estimatedSec);
    const id = window.setInterval(() => {
      tickTimer(0.1, durations);
    }, 100);
    return () => window.clearInterval(id);
  }, [timerRunning, overlay.progressMode, activeSteps, tickTimer]);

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
        toggleActivePhase();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [overlay.enableSingleKeyPhaseHotkey, overlay.hotkeys.togglePhase, toggleActivePhase]);

  const handleToggleActionTracker = useCallback(() => {
    if (!overlay.actionTrackerEnabled) return;
    const next = !trackerActive;
    setTrackerActive(next);
    if (window.wuwaOverlay?.setKeyTrackerActive) {
      const watched = getWatchedBindingKeys(overlay.keyBindings);
      window.wuwaOverlay.setKeyTrackerActive(next, watched).catch(() => {});
    }
  }, [overlay.actionTrackerEnabled, overlay.keyBindings, trackerActive, setTrackerActive]);

  // Turn off tracker & stop worker automatically if option is disabled
  useEffect(() => {
    if (!overlay.actionTrackerEnabled && trackerActive) {
      setTrackerActive(false);
      if (!isOverlayWindow) {
        window.wuwaOverlay?.setKeyTrackerActive?.(false, []).catch(() => {});
      }
    }
  }, [isOverlayWindow, overlay.actionTrackerEnabled, trackerActive, setTrackerActive]);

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
    if (isOverlayWindow || !trackerActive || !overlay.actionTrackerEnabled) return;
    const watched = watchedKeySig ? watchedKeySig.split(',') : [];
    window.wuwaOverlay?.setKeyTrackerActive?.(true, watched).catch(() => {});
  }, [isOverlayWindow, trackerActive, overlay.actionTrackerEnabled, watchedKeySig]);

  // Electron IPC sync & global shortcut command listener
  useEffect(() => {
    const api = window.wuwaOverlay;
    if (!api) return;

    if (isOverlayWindow) {
      api.requestInitialState().then((snap) => {
        if (snap) hydrateSnapshot(snap);
      });
    }

    const unsubSync = api.onStateSync((snap) => {
      hydrateSnapshot(snap);
    });

    const unsubCmd = api.onOverlayCommand((cmd) => {
      switch (cmd.type) {
        case 'toggle-phase':
          toggleActivePhase();
          break;
        case 'next-step':
          if (overlay.actionTrackerEnabled && trackerActive) {
            stepTrackerManual(1, orderedActiveSteps);
          } else {
            stepNext(activeSteps.length);
          }
          break;
        case 'prev-step':
          if (overlay.actionTrackerEnabled && trackerActive) {
            stepTrackerManual(-1, orderedActiveSteps);
          } else {
            stepPrev(activeSteps.length);
          }
          break;
        case 'toggle-timer':
          toggleTimer();
          break;
        case 'reset-cycle':
          resetPlayback();
          break;
        case 'toggle-action-tracker':
          toggleActionTracker();
          break;
        case 'tracker-state-changed':
          setTrackerActive(cmd.active);
          break;
        case 'tracker-key':
          applyTrackerKeySignal(
            { code: cmd.code, kind: cmd.kind },
            orderedActiveSteps,
            resolved.hasDistinctOpening,
          );
          break;
        case 'lock-changed':
          updateOverlay({ locked: cmd.locked });
          break;
        case 'visibility-changed':
          updateOverlay({ visible: cmd.visible });
          if (!cmd.visible) setTrackerActive(false);
          break;
        case 'bounds-changed':
          updateOverlay({ width: cmd.width, height: cmd.height });
          break;
        case 'resize-updated':
          updateOverlay({ width: cmd.width, height: cmd.height, scale: cmd.scale });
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
  }, [
    isOverlayWindow,
    activeSteps.length,
    orderedActiveSteps,
    overlay.actionTrackerEnabled,
    trackerActive,
    resolved.hasDistinctOpening,
    hydrateSnapshot,
    toggleActivePhase,
    stepNext,
    stepPrev,
    toggleTimer,
    resetPlayback,
    updateOverlay,
    setTrackerActive,
    toggleActionTracker,
    applyTrackerKeySignal,
    stepTrackerManual,
  ]);

  const handleOpenOverlay = async () => {
    updateOverlay({ visible: true });
    if (window.wuwaOverlay) {
      await window.wuwaOverlay.openOverlay();
    } else {
      window.open(
        `${window.location.origin}${window.location.pathname}#overlay`,
        'wuwa-overlay-preview',
        `width=${overlay.width},height=${overlay.height}`,
      );
    }
  };

  const handleCloseOverlay = async () => {
    updateOverlay({ visible: false });
    await window.wuwaOverlay?.closeOverlay();
  };

  const handleToggleLock = async () => {
    const nextLocked = !overlay.locked;
    updateOverlay({ locked: nextLocked });
    await window.wuwaOverlay?.setOverlayLocked(nextLocked);
  };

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
    if (isOverlayWindow) return;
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
  }, [isOverlayWindow, handleCheckUpdate]);

  const handleDownloadAndApplyUpdate = async () => {
    const api = window.wuwaOverlay;
    if (!api?.downloadAndApplyUpdate || !updateResult?.assetUrl || !updateResult.assetName) {
      return;
    }
    setDownloadingUpdate(true);
    setUpdateApplyError(null);
    setManualSavedPath(null);
    setUpdateProgress({
      stage: 'downloading',
      percent: 0,
      downloadedBytes: 0,
      totalBytes: updateResult.assetSize || 0,
      message: '사용자 데이터 백업 및 다운로드 준비 중...',
    });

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

    try {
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

  const handleContentBoundsMeasure = useCallback(
    (minWidth: number, minHeight: number, fitHeightToMin = false) => {
      window.wuwaOverlay?.setOverlayMinSize(minWidth, minHeight, fitHeightToMin);
    },
    [],
  );

  // Overlay-only transparent renderer (strictly anchored at top-left)
  if (isOverlayWindow) {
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
          fitTrigger={fitTrigger}
          onContentBoundsMeasure={handleContentBoundsMeasure}
          onTogglePhase={toggleActivePhase}
          onToggleActionTracker={handleToggleActionTracker}
          onStepPrev={() =>
            overlay.actionTrackerEnabled && trackerActive
              ? stepTrackerManual(-1, orderedActiveSteps)
              : stepPrev(activeSteps.length)
          }
          onStepNext={() =>
            overlay.actionTrackerEnabled && trackerActive
              ? stepTrackerManual(1, orderedActiveSteps)
              : stepNext(activeSteps.length)
          }
          onToggleTimer={toggleTimer}
          onReset={resetPlayback}
          onToggleLock={handleToggleLock}
          onSelectStep={(idx) => setActiveStepIndex(idx)}
          onChangeHudOpacity={(hudOpacity) => updateOverlay({ hudOpacity })}
        />
      </div>
    );
  }

  const ownedCount = Object.values(specs).filter((s) => s.owned).length;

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
                    app v{appInfo?.version ?? updateResult?.currentVersion ?? '0.1.1'}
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
      </main>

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
        onLaunchDownloaded={handleLaunchDownloaded}
        onOpenReleasePage={handleOpenReleasePage}
        onOpenUserDataFolder={() => {
          window.wuwaOverlay?.openUserDataFolder?.();
        }}
      />
    </div>
  );
}

export default App;
