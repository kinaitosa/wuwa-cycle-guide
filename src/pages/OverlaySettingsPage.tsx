import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Copy,
  Download,
  Gamepad2,
  Keyboard,
  Monitor,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { PARTIES } from '../data';
import {
  DEFAULT_DUALSENSE_BINDINGS,
  DEFAULT_SWITCH_BINDINGS,
  DEFAULT_XBOX_BINDINGS,
  DUALSENSE_BUTTON_OPTIONS,
  getActiveGamepadBindings,
  SWITCH_BUTTON_OPTIONS,
  XBOX_BUTTON_OPTIONS,
} from '../engine/actionFormatter';
import {
  formatKeyHistoryAsText,
  formatKeyHistoryItem,
  getKeyHistoryChipClass,
} from '../engine/keyHistory';
import { getOverlayBaseMinWidth } from '../engine/overlayBounds';
import { buildPartyGroups, resolveActiveAppRotation } from '../engine/partyGroups';
import { useAppStore } from '../store/useAppStore';
import { OverlayHud } from '../overlay/OverlayHud';
import type {
  ActionDisplayMode,
  GamepadKeyBindings,
  InGameKeyBindings,
  OverlayDisplayToggles,
  OverlayHotkeys,
  OverlayLayout,
  ProgressMode,
} from '../types/domain';

const DISPLAY_OPTIONS: Array<{
  key: keyof OverlayDisplayToggles;
  title: string;
  desc: string;
}> = [
  {
    key: 'showNotes',
    title: '스텝 1줄 참고 메모 표시',
    desc: '각 슬롯 하단의 운용 팁·주의사항 문구를 켜고 끕니다.',
  },
  {
    key: 'showSpecBadges',
    title: 'ER 부족 · 돌파 · 무기 분기 배지 표시',
    desc: '공효 미달 경고, S2 초고속, 협주 무기 단축 배지를 표시합니다.',
  },
  {
    key: 'showTimer',
    title: '예상 시간(초) & 타이머 바 표시',
    desc: '각 슬롯 예상 소요 시간과 타이머 모드 프로그레스 바를 표시합니다.',
  },
  {
    key: 'showNames',
    title: '캐릭터 이름 라벨 표시',
    desc: '끄면 초상화만 표시해 가로 폭을 더 컴팩트하게 줄입니다.',
  },
  {
    key: 'showHeader',
    title: '상단 헤더 바 표시',
    desc: '파티명, 오프닝/루프 배지, 잠금/배치 버튼을 표시합니다.',
  },
];

const HOTKEY_FIELDS: Array<{ key: keyof OverlayHotkeys; label: string; hint: string }> = [
  { key: 'togglePhase', label: '오프닝 ↔ 루프 전환', hint: '기본 5 (오버레이 표시 시에만 등록)' },
  { key: 'toggleVisible', label: '오버레이 표시 / 숨김', hint: '기본 Alt+Q' },
  { key: 'toggleLock', label: '클릭 투과 잠금 / 배치·리사이즈', hint: '기본 Alt+L' },
  {
    key: 'toggleActionTracker',
    label: '세부 진행 체크 시작 / 중지 (BETA)',
    hint: '기본 Alt+X · 첫 액션에 발광 테두리 표시',
  },
  { key: 'nextStep', label: '다음 스텝 / 액션 스킵', hint: '기본 Alt+D' },
  { key: 'prevStep', label: '이전 스텝 / 액션 복귀', hint: '기본 Alt+A' },
  { key: 'toggleTimer', label: '타이머 시작 / 일시정지', hint: '기본 Alt+S' },
  { key: 'resetCycle', label: '1번 스텝 리셋', hint: '기본 Alt+R' },
];

export function OverlaySettingsPage() {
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
    keyHistory,
    clearKeyHistory,
    updateOverlay,
    setOverlayLayout,
    setPhaseDisplayMode,
    setProgressMode,
    setInputMode,
    setActionDisplayMode,
    setKeyBinding,
    swapLiberationAndEchoKeys,
    resetKeyBindings,
    setGamepadBinding,
    resetGamepadBindings,
    applyXboxDpadPreset,
    toggleDisplayOption,
    toggleActivePhase,
    setHotkey,
    exportSnapshotJson,
    importSnapshotJson,
  } = useAppStore();

  const [statusMsg, setStatusMsg] = useState<string>('');
  const [isElevated, setIsElevated] = useState<boolean | null>(null);

  useEffect(() => {
    window.wuwaOverlay?.getAppInfo?.().then((info) => {
      setIsElevated(Boolean(info.isElevated));
    }).catch(() => {});
  }, []);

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

  const minWidthForLayout = getOverlayBaseMinWidth(overlay.layout, overlay.scale);

  const handleApplyBounds = async (w: number, h: number) => {
    const safeW = Math.max(minWidthForLayout, w);
    const safeH = Math.max(110, h);
    updateOverlay({ width: safeW, height: safeH });
    await window.wuwaOverlay?.setOverlayBounds(safeW, safeH);
  };

  const handleFitOverlayHeight = async () => {
    await window.wuwaOverlay?.fitOverlayToContent();
    setStatusMsg('오버레이 높이를 좌측 최상단 기준으로 현재 내용에 딱 맞게 조정했습니다.');
  };

  const handleApplyHotkeys = async () => {
    if (!window.wuwaOverlay) {
      setStatusMsg('브라우저 미리보기 모드입니다. Electron 데스크톱 앱에서 전역 단축키가 등록됩니다.');
      return;
    }
    const res = await window.wuwaOverlay.updateHotkeys(overlay);
    if (res.ok) {
      setStatusMsg('전역 단축키가 정상 등록되었습니다.');
    } else {
      setStatusMsg(`일부 단축키 등록 실패(타 프로그램 점유): ${res.failed.join(', ')}`);
    }
  };

  const handleExport = async () => {
    const json = exportSnapshotJson();
    if (window.wuwaOverlay) {
      const res = await window.wuwaOverlay.saveProfileDialog(json);
      if (res.saved) setStatusMsg(`프로필 저장 완료: ${res.filePath}`);
      return;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wuwa-cycle-profile.json';
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('브라우저로 프로필 JSON을 다운로드했습니다.');
  };

  const handleImport = async () => {
    if (window.wuwaOverlay) {
      const res = await window.wuwaOverlay.openProfileDialog();
      if (!res) return;
      const result = importSnapshotJson(res.text);
      setStatusMsg(result.ok ? `프로필 불러오기 완료: ${res.name}` : `오류: ${result.error}`);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const text = await file.text();
      const result = importSnapshotJson(text);
      setStatusMsg(result.ok ? `프로필 불러오기 완료: ${file.name}` : `오류: ${result.error}`);
    };
    input.click();
  };

  return (
    <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0 overflow-y-auto pr-1">
      {/* Left: Layout, Phase Mode, Toggles, Size */}
      <div className="lg:col-span-7 space-y-4">
        <div className="ui-panel rounded-2xl p-4 space-y-4">
          <div className="flex items-center gap-2">
            <Monitor className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-100">오버레이 HUD 레이아웃 · 표시 방식</h2>
          </div>

          {/* Layout */}
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-1.5">레이아웃 형태</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['slots-321', '3-2-1 슬롯 행 (기본)', '슬롯 3/2/1 | 초상화 | 액션키'],
                  ['horizontal-bar', '가로 타임라인 바', '상단/하단 3열 배치'],
                  ['mini-line', '초미니 1줄형', '현재 스텝 1줄 요약'],
                ] as Array<[OverlayLayout, string, string]>
              ).map(([id, title, sub]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setOverlayLayout(id)}
                  className={`text-left p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    overlay.layout === id
                      ? 'bg-sky-500/18 border-sky-400 text-sky-100'
                      : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="text-xs font-bold">{title}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Opening / Loop Display Mode */}
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-1.5">
              오프닝 / 루프 표시 방식{' '}
              <span className="text-[10px] font-normal text-slate-400">
                (기본은 단일 사이클 · 오프닝 차이가 큰 파티/커스텀 오프닝에서만 자동 활성)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPhaseDisplayMode('toggle')}
                className={`text-left p-2.5 rounded-xl border cursor-pointer transition-colors ${
                  overlay.phaseDisplayMode === 'toggle'
                    ? 'bg-sky-500/18 border-sky-400 text-sky-100'
                    : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                <div className="text-xs font-bold">
                  전환형 ({overlay.hotkeys.togglePhase}번 키로 전환)
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  오프닝 또는 루프 중 1개만 표시하고 키로 즉시 전환
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPhaseDisplayMode('both')}
                className={`text-left p-2.5 rounded-xl border cursor-pointer transition-colors ${
                  overlay.phaseDisplayMode === 'both'
                    ? 'bg-violet-500/18 border-violet-400 text-violet-100'
                    : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                <div className="text-xs font-bold">동시 표시형 (오프닝 + 루프)</div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  전환 없이 오프닝과 루프를 위·아래로 함께 표시
                </div>
              </button>
            </div>
          </div>

          {/* Progress Mode */}
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-1.5">진행 모드</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['static', '정적 보기', '전체 3행 고정 참조'],
                  ['manual', '수동 단축키', '현재 슬롯 강조 이동'],
                  ['timer', '타이머 모드', '초수 프로그레스 자동 진행'],
                ] as Array<[ProgressMode, string, string]>
              ).map(([id, title, sub]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setProgressMode(id)}
                  className={`text-left p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    overlay.progressMode === id
                      ? 'bg-emerald-500/18 border-emerald-400 text-emerald-100'
                      : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="text-xs font-bold">{title}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* BETA: 세부 진행 체크 (키 입력 연동) */}
          <div className="p-3 rounded-xl bg-slate-900/80 border border-cyan-500/35 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-cyan-200">
                  세부 진행 체크 (키 입력 연동)
                </span>
                <span className="font-display text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/50">
                  BETA
                </span>
              </div>
              <button
                type="button"
                aria-pressed={Boolean(overlay.actionTrackerEnabled)}
                onClick={() =>
                  updateOverlay({ actionTrackerEnabled: !overlay.actionTrackerEnabled })
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer transition-colors duration-150 ${
                  overlay.actionTrackerEnabled
                    ? 'bg-cyan-500/25 text-cyan-100 border-cyan-300/75 shadow-[0_0_12px_rgba(34,211,238,0.25)]'
                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-cyan-400/50'
                }`}
              >
                <span>기능 활성화 (BETA)</span>
                <span className="font-display text-[10px]">
                  {overlay.actionTrackerEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              활성화 후 오버레이가 표시된 상태에서 시작 단축키(
              <strong className="font-display text-cyan-200">
                {overlay.hotkeys.toggleActionTracker || 'Alt+X'}
              </strong>
              )를 누르면 현재 눌러야 할 액션에 발광 테두리가 표시됩니다. 표기된 횟수대로 클릭(예:{' '}
              <span className="text-slate-200">평3 = 좌클릭 3회</span>), 홀드(
              <span className="text-slate-200">평꾹·강공 = 0.28초+ 길게 누르기</span>), 스킬·해방·에코(Q↔R 연동),{' '}
              <span className="text-slate-200">반주→슬롯키(1/2/3) 1회로 다음 변주 자동 통과</span>를 지원하며 게임 입력을 가로채지 않는 읽기 전용 방식으로 동작합니다.
            </p>
            {window.wuwaOverlay?.isElectron && (
              <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
                {isElevated ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300 font-medium">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    관리자 권한 실행 중 — 관리자 권한 게임(명조) 위에서도 키 인식 가능
                  </span>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-200/90">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      명조가 관리자 권한으로 실행 중이면 본 앱도 관리자 권한이어야 인게임 키가 인식됩니다 (Windows UIPI).
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await window.wuwaOverlay?.relaunchAsAdmin?.();
                        if (res && !res.ok && res.error) {
                          setStatusMsg(`관리자 권한 재실행 실패: ${res.error}`);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/55 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      관리자 권한으로 재실행
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Real-time Key-Input History Tracker (ON/OFF) */}
          <div className="p-3 rounded-xl bg-slate-900/80 border border-sky-500/35 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Activity className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                <span className="text-xs font-bold text-sky-200">
                  키입력 트래킹 (실시간 입력 기록)
                </span>
              </div>
              <button
                type="button"
                aria-pressed={Boolean(overlay.keyHistoryEnabled)}
                onClick={() =>
                  updateOverlay({ keyHistoryEnabled: !overlay.keyHistoryEnabled })
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer transition-colors duration-150 ${
                  overlay.keyHistoryEnabled
                    ? 'bg-sky-500/25 text-sky-100 border-sky-300/75 shadow-[0_0_12px_rgba(56,189,248,0.25)]'
                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-sky-400/50'
                }`}
              >
                <span>키입력 기록</span>
                <span className="font-display text-[10px]">
                  {overlay.keyHistoryEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              키보드 테스트처럼 방금 누른 키·마우스·Xbox 패드 입력을 실시간으로 기록해 오버레이 하단에 표시합니다.
              연속 클릭(<span className="text-slate-200">평×3</span>)과 홀드(
              <span className="text-slate-200">평꾹·X꾹</span>)를 자동 구분하며,{' '}
              <strong className="font-display text-sky-200">{overlay.hotkeys.resetCycle || 'Alt+R'}</strong>로 기록을 비울 수 있습니다.
            </p>
            {overlay.keyHistoryEnabled && (
              <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-slate-400">
                    최근 입력 기록 ({keyHistory.length}건)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={keyHistory.length === 0}
                      onClick={() => {
                        const mode = overlay.inputMode ?? 'keyboard';
                        const activePad = getActiveGamepadBindings(
                          mode,
                          overlay.gamepadBindings,
                          overlay.dualsenseBindings,
                          overlay.switchBindings,
                        );
                        const text = formatKeyHistoryAsText(keyHistory, {
                          bindings: overlay.keyBindings,
                          inputMode: mode,
                          gamepadBindings: activePad,
                          displayMode: overlay.actionDisplayMode,
                        });
                        if (!text) return;
                        navigator.clipboard?.writeText(text).catch(() => {});
                        setStatusMsg(`입력 기록을 클립보드에 복사했습니다: ${text}`);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                      복사
                    </button>
                    <button
                      type="button"
                      disabled={keyHistory.length === 0}
                      onClick={clearKeyHistory}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] bg-slate-800 hover:bg-rose-500/20 disabled:opacity-40 text-slate-300 hover:text-rose-200 border border-slate-700 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-2.5 h-2.5" aria-hidden="true" />
                      지우기
                    </button>
                  </div>
                </div>
                <div className="min-h-[30px] p-2 rounded-lg bg-slate-950/80 border border-slate-800 flex flex-wrap items-center gap-1">
                  {keyHistory.length === 0 ? (
                    <span className="text-[10px] text-slate-500">
                      키보드·마우스 또는 Xbox 패드 버튼을 누르면 여기에 실시간으로 기록됩니다.
                    </span>
                  ) : (
                    keyHistory.map((item, idx) => {
                      const mode = overlay.inputMode ?? 'keyboard';
                      const activePad = getActiveGamepadBindings(
                        mode,
                        overlay.gamepadBindings,
                        overlay.dualsenseBindings,
                        overlay.switchBindings,
                      );
                      return (
                        <span key={item.id} className="inline-flex items-center gap-1">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-display border leading-none ${getKeyHistoryChipClass(item.tone)}`}
                          >
                            {formatKeyHistoryItem(item, {
                              bindings: overlay.keyBindings,
                              inputMode: mode,
                              gamepadBindings: activePad,
                              displayMode: overlay.actionDisplayMode,
                            })}
                          </span>
                          {idx < keyHistory.length - 1 && (
                            <span className="text-slate-600 text-[9px]" aria-hidden="true">→</span>
                          )}
                        </span>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Size, Scale, Opacity */}
          <div className="pt-2 border-t border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                좌측 최상단 고정 기준 크기 조절 · 최소 가로{' '}
                <strong className="font-display text-sky-300">{minWidthForLayout}px</strong> · 세로는
                잘리지 않게 자동 보호
              </span>
              <button
                type="button"
                onClick={handleFitOverlayHeight}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-sky-500/18 hover:bg-sky-500/28 text-sky-200 border border-sky-400/45 cursor-pointer transition-colors"
              >
                내용 높이에 딱 맞추기
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">창 가로 크기</span>
                  <span className="font-display text-sky-300">{overlay.width}px</span>
                </div>
                <input
                  type="range"
                  min={minWidthForLayout}
                  max={960}
                  step={10}
                  value={Math.max(minWidthForLayout, overlay.width)}
                  onChange={(e) => handleApplyBounds(Number(e.target.value), overlay.height)}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">창 세로 크기</span>
                  <span className="font-display text-sky-300">{overlay.height}px</span>
                </div>
                <input
                  type="range"
                  min={120}
                  max={720}
                  step={10}
                  value={overlay.height}
                  onChange={(e) => handleApplyBounds(overlay.width, Number(e.target.value))}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">UI 배율 (줄여도 잘림 없음)</span>
                  <span className="font-display text-sky-300">
                    {Math.round(overlay.scale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.45}
                  step={0.05}
                  value={overlay.scale}
                  onChange={(e) => updateOverlay({ scale: Number(e.target.value) })}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">전체 투명도 (HUD 전체)</span>
                  <span className="font-display text-sky-300">
                    {Math.round((overlay.hudOpacity ?? 1) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.05}
                  value={overlay.hudOpacity ?? 1}
                  onChange={(e) => updateOverlay({ hudOpacity: Number(e.target.value) })}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">배경 불투명도 (0% = 완전 투명)</span>
                  <span className="font-display text-emerald-300">
                    {Math.round(overlay.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.98}
                  step={0.02}
                  value={overlay.opacity}
                  onChange={(e) => updateOverlay({ opacity: Number(e.target.value) })}
                  className="w-full accent-emerald-400 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        {/* In-Game Keybindings & Action Label Display Mode */}
        {(() => {
          const curInputMode = overlay.inputMode ?? 'keyboard';
          const isGamepadMode =
            curInputMode === 'xbox' ||
            curInputMode === 'dualsense' ||
            curInputMode === 'switch';
          const isDualSense = curInputMode === 'dualsense';
          const isSwitch = curInputMode === 'switch';
          const activePad = getActiveGamepadBindings(
            curInputMode,
            overlay.gamepadBindings,
            overlay.dualsenseBindings,
            overlay.switchBindings,
          );
          const padOptions = isDualSense
            ? DUALSENSE_BUTTON_OPTIONS
            : isSwitch
              ? SWITCH_BUTTON_OPTIONS
              : XBOX_BUTTON_OPTIONS;
          const xboxPad = { ...DEFAULT_XBOX_BINDINGS, ...(overlay.gamepadBindings ?? {}) };
          const dsPad = { ...DEFAULT_DUALSENSE_BINDINGS, ...(overlay.dualsenseBindings ?? {}) };
          const swPad = { ...DEFAULT_SWITCH_BINDINGS, ...(overlay.switchBindings ?? {}) };

          return (
            <div className="ui-panel rounded-2xl p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-100">
                  <Gamepad2 className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                  인게임 입력 프리셋 & 액션 표기 방식
                </span>
                <div className="flex items-center gap-1.5">
                  {!isGamepadMode ? (
                    <>
                      <button
                        type="button"
                        onClick={swapLiberationAndEchoKeys}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/50 cursor-pointer transition-colors"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        Q ↔ R 스왑
                      </button>
                      <button
                        type="button"
                        onClick={resetKeyBindings}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        기본값
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          applyXboxDpadPreset(
                            activePad.slot1 === '↑' ? 'left-up-right' : 'up-right-down',
                          )
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                          isDualSense
                            ? 'bg-indigo-500/18 hover:bg-indigo-500/28 text-indigo-200 border-indigo-400/50'
                            : isSwitch
                              ? 'bg-rose-500/18 hover:bg-rose-500/28 text-rose-200 border-rose-400/50'
                              : 'bg-emerald-500/18 hover:bg-emerald-500/28 text-emerald-200 border-emerald-400/50'
                        }`}
                        title="슬롯 1/2/3 교대 십자키 배치를 ↑/→/↓ ↔ ←/↑/→ 사이에서 즉시 전환합니다"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        십자키 {activePad.slot1}/{activePad.slot2}/{activePad.slot3} 전환
                      </button>
                      <button
                        type="button"
                        onClick={resetGamepadBindings}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {isDualSense
                          ? '듀얼센스 기본값'
                          : isSwitch
                            ? '프로콘 기본값'
                            : 'Xbox 기본값'}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Input Device Preset Switcher (Keyboard vs Xbox vs DualSense vs Switch Pro) */}
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-1.5">
                  입력 장치 프리셋 (오버레이 표기 + 세부 진행 추적 + 키입력 트래킹 연동)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    aria-pressed={curInputMode === 'keyboard'}
                    onClick={() => setInputMode('keyboard')}
                    className={`text-left p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      curInputMode === 'keyboard'
                        ? 'bg-sky-500/18 border-sky-400 text-sky-100'
                        : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold">
                      <Keyboard className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                      키보드 · 마우스
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {overlay.keyBindings.skill}/{overlay.keyBindings.liberation}/
                      {overlay.keyBindings.echo}/{overlay.keyBindings.tuneBreak || 'F'} · 1/2/3
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-pressed={curInputMode === 'xbox'}
                    onClick={() => setInputMode('xbox')}
                    className={`text-left p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      curInputMode === 'xbox'
                        ? 'bg-emerald-500/18 border-emerald-400 text-emerald-100'
                        : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold">
                      <Gamepad2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                      Xbox 패드
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {xboxPad.basic} · {xboxPad.skill} · {xboxPad.liberation} · {xboxPad.echo}
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-pressed={curInputMode === 'dualsense'}
                    onClick={() => setInputMode('dualsense')}
                    className={`text-left p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      curInputMode === 'dualsense'
                        ? 'bg-indigo-500/20 border-indigo-400 text-indigo-100'
                        : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold">
                      <Gamepad2 className="w-3.5 h-3.5 text-indigo-300 shrink-0" aria-hidden="true" />
                      듀얼센스 / PS
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {dsPad.basic} · {dsPad.skill} · {dsPad.liberation} · {dsPad.echo}
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-pressed={curInputMode === 'switch'}
                    onClick={() => setInputMode('switch')}
                    className={`text-left p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      curInputMode === 'switch'
                        ? 'bg-rose-500/20 border-rose-400 text-rose-100'
                        : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold">
                      <Gamepad2 className="w-3.5 h-3.5 text-rose-300 shrink-0" aria-hidden="true" />
                      닌텐도 프로콘
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {swPad.basic} · {swPad.skill} · {swPad.liberation} · {swPad.echo}
                    </div>
                  </button>
                </div>
              </div>

              {/* Action Display Mode selector */}
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-1.5">
                  오버레이 액션 표기 방식 (택 1)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      [
                        'keybind',
                        isGamepadMode ? '패드 버튼 표기' : '키바인딩 표기',
                        isGamepadMode
                          ? `${activePad.basic}/${activePad.skill}/${activePad.liberation}/${activePad.echo}`
                          : `${overlay.keyBindings.skill}/${overlay.keyBindings.liberation}/${overlay.keyBindings.echo}/${overlay.keyBindings.tuneBreak || 'F'} (내 키)`,
                      ],
                      ['korean', '한글 스킬명 표기', '스킬 / 해방 / 에코 (키 무관)'],
                      [
                        'both',
                        '키 + 스킬명 병기',
                        isGamepadMode
                          ? `${activePad.liberation}(해방) · ${activePad.echo}(에코)`
                          : `${overlay.keyBindings.liberation}(해방) · ${overlay.keyBindings.echo}(에코)`,
                      ],
                    ] as Array<[ActionDisplayMode, string, string]>
                  ).map(([id, title, sub]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActionDisplayMode(id)}
                      className={`text-left p-2.5 rounded-xl border cursor-pointer transition-colors ${
                        overlay.actionDisplayMode === id
                          ? 'bg-amber-500/18 border-amber-400 text-amber-100'
                          : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-bold">{title}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Keybind Inputs (Keyboard vs Xbox vs DualSense) */}
              {!isGamepadMode ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                  {(
                    [
                      ['skill', '공명 스킬', '기본 E', 'text-violet-300'],
                      ['liberation', '공명 해방', '기본 R', 'text-rose-300'],
                      ['echo', '에코 스킬', '기본 Q', 'text-emerald-300'],
                      ['tuneBreak', '조화도 파괴', '기본 F', 'text-orange-300'],
                    ] as Array<[keyof InGameKeyBindings, string, string, string]>
                  ).map(([k, label, placeholder, colorCls]) => (
                    <div
                      key={k}
                      className="p-2.5 rounded-xl bg-slate-900/75 border border-slate-800 space-y-1"
                    >
                      <div className={`text-[11px] font-semibold ${colorCls}`}>{label}</div>
                      <input
                        type="text"
                        value={overlay.keyBindings[k]}
                        placeholder={placeholder}
                        onChange={(e) => setKeyBinding(k, e.target.value.toUpperCase())}
                        className="w-full px-2 py-1 text-center font-display text-sm font-bold rounded-lg bg-slate-950 border border-slate-700 text-slate-100 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {(
                      [
                        ['basic', '일반공격/강공', 'text-slate-200'],
                        ['skill', '공명 스킬', 'text-violet-300'],
                        ['liberation', '공명 해방', 'text-rose-300'],
                        ['echo', '에코 스킬', 'text-emerald-300'],
                        ['tuneBreak', '조화도 파괴', 'text-orange-300'],
                        ['jump', '점프', 'text-sky-300'],
                        ['dodge', '회피', 'text-cyan-300'],
                        ['slot1', '슬롯 1 교대', 'text-amber-200'],
                        ['slot2', '슬롯 2 교대', 'text-amber-200'],
                        ['slot3', '슬롯 3 교대', 'text-amber-200'],
                      ] as Array<[keyof GamepadKeyBindings, string, string]>
                    ).map(([k, label, colorCls]) => (
                      <div
                        key={k}
                        className="p-2 rounded-xl bg-slate-900/75 border border-slate-800 space-y-1"
                      >
                        <div className={`text-[10px] font-semibold ${colorCls}`}>{label}</div>
                        <select
                          value={activePad[k]}
                          onChange={(e) => setGamepadBinding(k, e.target.value)}
                          className={`w-full px-1.5 py-1 text-center font-display text-xs font-bold rounded-lg bg-slate-950 border border-slate-700 text-slate-100 cursor-pointer focus:outline-none ${
                            isDualSense ? 'focus:border-indigo-400' : 'focus:border-emerald-400'
                          }`}
                        >
                          {padOptions.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                  <p
                    className={`text-[11px] leading-relaxed ${
                      isDualSense
                        ? 'text-indigo-200/90'
                        : isSwitch
                          ? 'text-rose-200/90'
                          : 'text-emerald-300/90'
                    }`}
                  >
                    {isDualSense ? (
                      <>
                        Windows 네이티브 Sony HID(<strong className="font-display">winmm.dll</strong>)와 XInput(Steam/DS4Windows)을 동시 지원해 USB·블루투스 듀얼센스(단일 버튼 ·{' '}
                        <strong className="font-display">L1+□</strong> 조합 · <strong className="font-display">□꾹</strong> 홀드 · 십자키 교대)를 바로 인식합니다.
                      </>
                    ) : isSwitch ? (
                      <>
                        Windows 네이티브 Nintendo HID(<strong className="font-display">winmm.dll</strong>)와 XInput(BetterJoy/Steam)을 동시 지원해 스위치 프로콘의 반전 배열(
                        <strong className="font-display">Y(평) · X(스킬) · ZR(해방) · L+Y(에코) · A(조화파괴) · B(점프)</strong>)을 바로 인식합니다.
                      </>
                    ) : (
                      <>
                        Windows 내장 XInput으로 Xbox 패드(단일 버튼 · <strong className="font-display">LB+X</strong> 조합 ·{' '}
                        <strong className="font-display">X꾹</strong> 홀드 · 십자키 교대)를 실시간 감지합니다. 인게임에서 바꾼 버튼이 있으면 위 드롭다운에서 바로 맞출 수 있습니다.
                      </>
                    )}
                  </p>
                </div>
              )}
              <p className="text-[11px] text-slate-400">
                키나 패드 버튼을 바꿔도 배지 색상(스킬=보라 · 해방=로즈 · 에코=에메랄드)은 그대로 유지되어 전투 중 혼동되지 않습니다.
              </p>
            </div>
          );
        })()}

        {/* Optional Reference Display Toggles */}
        <div className="ui-panel rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center gap-2 mb-1">
            <Sliders className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-100">
              부가 참고사항 개별 ON / OFF 옵션
            </h3>
          </div>
          {DISPLAY_OPTIONS.map((opt) => {
            const checked = overlay.displayToggles[opt.key];
            return (
              <button
                key={opt.key}
                type="button"
                role="switch"
                aria-checked={checked}
                onClick={() => toggleDisplayOption(opt.key)}
                className="w-full text-left flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-900/75 border border-slate-800 hover:border-slate-600 cursor-pointer transition-colors duration-150"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-100">{opt.title}</div>
                  <div className="text-[11px] text-slate-400">{opt.desc}</div>
                </div>
                <div
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors duration-150 shrink-0 ${
                    checked ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform duration-150 ${
                      checked ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Hotkeys, Preview, Backup */}
      <div className="lg:col-span-5 space-y-4">
        <div className="ui-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-100">
              <Keyboard className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              전역 단축키 설정
            </span>
            <button
              type="button"
              onClick={handleApplyHotkeys}
              className="px-3 py-1 rounded-lg text-xs font-bold bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer transition-colors duration-150"
            >
              단축키 적용
            </button>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={overlay.enableSingleKeyPhaseHotkey}
            onClick={() =>
              updateOverlay({
                enableSingleKeyPhaseHotkey: !overlay.enableSingleKeyPhaseHotkey,
              })
            }
            className="w-full text-left flex items-center justify-between p-2.5 rounded-xl bg-sky-500/10 border border-sky-400/35 hover:border-sky-400/60 cursor-pointer transition-colors duration-150"
          >
            <div>
              <div className="text-xs font-semibold text-sky-200">
                오버레이 활성 시 단일 키({overlay.hotkeys.togglePhase}) 전환 사용
              </div>
              <div className="text-[10px] text-slate-400">
                오버레이가 숨겨져 있을 때는 자동 해제되어 일반 타이핑을 방해하지 않습니다.
              </div>
            </div>
            <span className="font-display text-xs font-bold text-sky-300 shrink-0 ml-2">
              {overlay.enableSingleKeyPhaseHotkey ? 'ON' : 'OFF'}
            </span>
          </button>

          <div className="space-y-2">
            {HOTKEY_FIELDS.map(({ key, label, hint }) => (
              <div key={key} className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-200">{label}</div>
                  <div className="text-[10px] text-slate-400">{hint}</div>
                </div>
                <input
                  type="text"
                  value={overlay.hotkeys[key]}
                  onChange={(e) => setHotkey(key, e.target.value)}
                  className="w-24 px-2.5 py-1 text-center font-display text-xs rounded-lg bg-slate-950/75 border border-slate-700 text-amber-200 focus:outline-none focus:border-sky-400"
                />
              </div>
            ))}
          </div>

          {statusMsg && (
            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-sky-200">
              {statusMsg}
            </div>
          )}
        </div>

        {/* Mini Preview */}
        <div className="ui-panel rounded-2xl p-4 space-y-2">
          <div className="text-xs font-bold text-slate-100">현재 설정 미리보기</div>
          <OverlayHud
            rotation={resolved}
            settings={overlay}
            activeStepIndex={activeStepIndex}
            timerRunning={timerRunning}
            stepElapsedSec={stepElapsedSec}
            keyHistory={keyHistory}
            isPreview
            onTogglePhase={toggleActivePhase}
            onClearKeyHistory={clearKeyHistory}
          />
        </div>

        {/* Safety & Backup */}
        <div className="ui-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
            <ShieldCheck className="w-4 h-4" />
            안티치트(ACE) 안전 오버레이 원칙
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            게임 메모리 읽기·후킹·자동 입력 매크로를 전혀 사용하지 않는 순수 Windows 투명 최상위 창입니다.
            명조 화면 설정을 <strong className="text-slate-200">테두리 없는 창 모드</strong>로 두고 사용하세요.
          </p>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleExport}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              프로필 내보내기 (JSON)
            </button>
            <button
              type="button"
              onClick={handleImport}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              프로필 불러오기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
