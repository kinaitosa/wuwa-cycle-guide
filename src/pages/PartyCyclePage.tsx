import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  ArrowLeftRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Gamepad2,
  Heart,
  Keyboard,
  Layers,
  PlusCircle,
  Repeat,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  Wand2,
} from 'lucide-react';
import { PARTIES, RESONATORS, ROTATIONS_DB } from '../data';
import { getActiveGamepadBindings } from '../engine/actionFormatter';
import { getWatchedBindingKeys } from '../engine/actionTracker';
import { pickAutoOwnedParty } from '../engine/autoPartyBuilder';
import {
  type PartySortMode,
  synthesizeCustomRotation,
} from '../engine/cycleEngine';
import {
  buildPartyGroups,
  evaluatePartyGroups,
  resolveActiveAppRotation,
} from '../engine/partyGroups';
import { formatResonatorWithMode } from '../engine/resonatorModes';
import { useAppStore } from '../store/useAppStore';
import { ResonatorAvatar } from '../components/ResonatorAvatar';
import { OverlayHud } from '../overlay/OverlayHud';
import type {
  OverlayDisplayToggles,
  PartyRotation,
  ResolvedRotation,
} from '../types/domain';

interface LivePartyHudPreviewProps {
  rotation: ResolvedRotation;
  activeStepsCount: number;
  onToggleTrackerSynced: () => void;
}

/**
 * 고빈도 상태(stepElapsedSec, trackerHitCount, keyHistory 등)만 단독 구독해
 * 인게임 입력/타이머 중 30개 파티 카드 목록이 리렌더링되지 않도록 격리한다.
 */
function LivePartyHudPreview({
  rotation,
  activeStepsCount,
  onToggleTrackerSynced,
}: LivePartyHudPreviewProps) {
  const {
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

  return (
    <OverlayHud
      rotation={rotation}
      settings={overlay}
      activeStepIndex={activeStepIndex}
      timerRunning={timerRunning}
      stepElapsedSec={stepElapsedSec}
      trackerActive={trackerActive}
      trackerStepIndex={trackerStepIndex}
      trackerActionIndex={trackerActionIndex}
      trackerHitCount={trackerHitCount}
      keyHistory={keyHistory}
      isPreview
      onTogglePhase={() => useAppStore.getState().toggleActivePhase()}
      onToggleActionTracker={onToggleTrackerSynced}
      onClearKeyHistory={() => useAppStore.getState().clearKeyHistory()}
      onStepPrev={() => useAppStore.getState().stepPrev(activeStepsCount)}
      onStepNext={() => useAppStore.getState().stepNext(activeStepsCount)}
      onToggleTimer={() => useAppStore.getState().toggleTimer()}
      onReset={() => useAppStore.getState().resetPlayback()}
      onToggleLock={() => {
        const cur = useAppStore.getState();
        const nextLocked = !cur.overlay.locked;
        cur.updateOverlayLocal({ locked: nextLocked });
        window.wuwaOverlay?.setOverlayLocked(nextLocked);
      }}
      onSelectStep={(idx) => useAppStore.getState().setActiveStepIndex(idx)}
    />
  );
}

interface PartyCyclePageProps {
  onOpenOverlay: () => void;
  onCloseOverlay: () => void;
  onGoToEditor: () => void;
}

const TOGGLE_LABELS: Array<{ key: keyof OverlayDisplayToggles; label: string }> = [
  { key: 'showNotes', label: '스텝 메모' },
  { key: 'showSpecBadges', label: '스펙/ER 배지' },
  { key: 'showTimer', label: '시간/타이머' },
  { key: 'showNames', label: '이름 표시' },
  { key: 'showHeader', label: '상단 헤더' },
];

export function PartyCyclePage({
  onOpenOverlay,
  onCloseOverlay,
  onGoToEditor,
}: PartyCyclePageProps) {
  const {
    specs,
    customRotations,
    selectedRotationId,
    activeGroupId,
    groupSlotOverrides,
    favoriteGroupIds,
    customPartyMembers,
    overlay,
    trackerActive,
    selectRotation,
    selectPartyGroup,
    setGroupSlotMember,
    toggleFavoriteGroup,
    setCustomPartyMember,
    setCustomPartyMembers,
    upsertCustomRotation,
    deleteCustomRotation,
    purgeUnownedAutoRotations,
    setPhaseDisplayMode,
    setInputMode,
    setActionDisplayMode,
    swapLiberationAndEchoKeys,
    toggleDisplayOption,
    toggleActionTracker,
    updateOverlay,
  } = useAppStore(
    useShallow((s) => ({
      specs: s.specs,
      customRotations: s.customRotations,
      selectedRotationId: s.selectedRotationId,
      activeGroupId: s.activeGroupId,
      groupSlotOverrides: s.groupSlotOverrides,
      favoriteGroupIds: s.favoriteGroupIds,
      customPartyMembers: s.customPartyMembers,
      overlay: s.overlay,
      trackerActive: s.trackerActive,
      selectRotation: s.selectRotation,
      selectPartyGroup: s.selectPartyGroup,
      setGroupSlotMember: s.setGroupSlotMember,
      toggleFavoriteGroup: s.toggleFavoriteGroup,
      setCustomPartyMember: s.setCustomPartyMember,
      setCustomPartyMembers: s.setCustomPartyMembers,
      upsertCustomRotation: s.upsertCustomRotation,
      deleteCustomRotation: s.deleteCustomRotation,
      purgeUnownedAutoRotations: s.purgeUnownedAutoRotations,
      setPhaseDisplayMode: s.setPhaseDisplayMode,
      setInputMode: s.setInputMode,
      setActionDisplayMode: s.setActionDisplayMode,
      swapLiberationAndEchoKeys: s.swapLiberationAndEchoKeys,
      toggleDisplayOption: s.toggleDisplayOption,
      toggleActionTracker: s.toggleActionTracker,
      updateOverlay: s.updateOverlay,
    })),
  );

  const [partyFilter, setPartyFilter] = useState<'READY' | 'FAVORITE' | 'ALL'>('ALL');
  const [partySort, setPartySort] = useState<PartySortMode>('latest');
  const [onlyOwnedCustom, setOnlyOwnedCustom] = useState(true);
  const [autoPickNote, setAutoPickNote] = useState<string>('');
  const [recentAutoSigs, setRecentAutoSigs] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [isElevated, setIsElevated] = useState<boolean | null>(null);

  useEffect(() => {
    window.wuwaOverlay?.getAppInfo?.().then((info) => {
      setIsElevated(Boolean(info.isElevated));
    }).catch(() => {});
  }, []);

  const handleToggleTrackerSynced = () => {
    if (!overlay.actionTrackerEnabled) return;
    const next = !trackerActive;
    toggleActionTracker();
    if (window.wuwaOverlay?.setKeyTrackerActive) {
      window.wuwaOverlay
        .setKeyTrackerActive(next, getWatchedBindingKeys(overlay.keyBindings))
        .catch(() => {});
    }
  };

  const ownedResonators = useMemo(
    () => RESONATORS.filter((r) => specs[r.name]?.owned),
    [specs],
  );

  const customDropdownResonators = useMemo(() => {
    if (onlyOwnedCustom && ownedResonators.length > 0) {
      return ownedResonators;
    }
    return RESONATORS;
  }, [onlyOwnedCustom, ownedResonators]);

  const effectiveCustomMembers = useMemo<[string, string, string]>(() => {
    if (!onlyOwnedCustom || ownedResonators.length === 0) {
      return customPartyMembers;
    }
    const ownedNames = ownedResonators.map((r) => r.name);
    const used = new Set<string>();
    return customPartyMembers.map((m) => {
      if (specs[m]?.owned && !used.has(m)) {
        used.add(m);
        return m;
      }
      const fallback = ownedNames.find((n) => !used.has(n)) ?? ownedNames[0];
      used.add(fallback);
      return fallback;
    }) as [string, string, string];
  }, [onlyOwnedCustom, ownedResonators, customPartyMembers, specs]);

  const hasUnownedAutoRotations = useMemo(
    () =>
      customRotations.some(
        (rot) =>
          rot.archetype === '커스텀 3-2-1' &&
          rot.members.some((m) => !specs[m]?.owned),
      ),
    [customRotations, specs],
  );

  const allRotations = useMemo(
    () => [...customRotations, ...ROTATIONS_DB.partyRotations],
    [customRotations],
  );

  const partyGroups = useMemo(() => buildPartyGroups(PARTIES), []);

  const evaluatedGroups = useMemo(
    () =>
      evaluatePartyGroups(
        partyGroups,
        specs,
        allRotations,
        groupSlotOverrides,
        partySort,
      ),
    [partyGroups, specs, allRotations, groupSlotOverrides, partySort],
  );

  const favoriteSet = useMemo(() => new Set(favoriteGroupIds), [favoriteGroupIds]);

  const visibleCustomRotations = useMemo(() => {
    if (partyFilter === 'FAVORITE') {
      return customRotations.filter((rot) => favoriteSet.has(rot.id));
    }
    if (partyFilter === 'READY') {
      return customRotations.filter((rot) =>
        rot.members.every((m) => specs[m]?.owned),
      );
    }
    return customRotations;
  }, [customRotations, partyFilter, favoriteSet, specs]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return evaluatedGroups.filter((item) => {
      if (partyFilter === 'READY' && item.bestOwnedCount < 3) return false;
      if (partyFilter === 'FAVORITE' && !favoriteSet.has(item.group.id)) return false;
      if (q) {
        const g = item.group;
        const hitTitle = g.title.toLowerCase().includes(q);
        const hitArch = g.archetype.toLowerCase().includes(q);
        const hitMember =
          g.slot1.toLowerCase().includes(q) ||
          g.slot2Options.some((m) => m.toLowerCase().includes(q)) ||
          g.slot3Options.some((m) => m.toLowerCase().includes(q)) ||
          item.activeMembers.some((m) => m.toLowerCase().includes(q));
        const hitSource = g.sourceParties.some((sp) =>
          sp.name.toLowerCase().includes(q),
        );
        if (!hitTitle && !hitArch && !hitMember && !hitSource) return false;
      }
      return true;
    });
  }, [evaluatedGroups, partyFilter, favoriteSet, search]);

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

  const isViewingCustomRotation = useMemo(
    () =>
      activeGroupId === null &&
      customRotations.some((r) => r.id === selectedRotationId),
    [activeGroupId, customRotations, selectedRotationId],
  );

  const activeEvaluatedGroup = useMemo(() => {
    if (activeGroupId) {
      return evaluatedGroups.find((item) => item.group.id === activeGroupId) ?? null;
    }
    if (isViewingCustomRotation) return null;
    // Initial default preset match so Slot 2/3 swap controls are immediately ready
    return (
      evaluatedGroups.find((item) =>
        item.group.sourceParties.some((sp) =>
          ROTATIONS_DB.partyRotations.some(
            (r) => r.id === selectedRotationId && r.partyId === sp.id,
          ),
        ),
      ) ??
      evaluatedGroups.find((item) => item.group.slot1 === resolved.members[0]) ??
      null
    );
  }, [
    activeGroupId,
    isViewingCustomRotation,
    evaluatedGroups,
    selectedRotationId,
    resolved.members,
  ]);

  const handleBuildCustomParty = () => {
    const membersToUse = effectiveCustomMembers;
    setCustomPartyMembers(membersToUse);
    const synth = synthesizeCustomRotation(membersToUse);
    upsertCustomRotation(synth);
    setAutoPickNote('');
  };

  const handleAutoBuildParty = () => {
    const suggestion = pickAutoOwnedParty(specs, PARTIES, recentAutoSigs);
    if (!suggestion) {
      setAutoPickNote('보유 공명자가 없습니다. [보유 · 스펙] 탭에서 공명자를 체크해 주세요.');
      return;
    }
    setCustomPartyMembers(suggestion.members);
    const synth = synthesizeCustomRotation(suggestion.members);
    upsertCustomRotation(synth);
    setAutoPickNote(suggestion.reason);
    setRecentAutoSigs((prev) =>
      prev.includes(suggestion.signature) ? [suggestion.signature] : [...prev, suggestion.signature],
    );
  };

  const handleSaveCurrentAsCustom = () => {
    const customCopy: PartyRotation = {
      id: `custom_${Date.now()}`,
      partyId: null,
      name: `${resolved.name} (내 커스텀)`,
      archetype: resolved.archetype,
      members: [...resolved.members],
      durationSource: 'user_custom',
      openingNote: resolved.openingNote,
      memo: resolved.memo ?? '',
      warnings: [...resolved.warnings],
      openingSteps: resolved.hasDistinctOpening
        ? resolved.openingSteps.map((s) => ({
            slot: s.slot,
            resonator: s.resonator,
            actions: [...s.actions],
            estimatedSec: s.estimatedSec,
            note: s.note,
          }))
        : undefined,
      loopSteps: resolved.loopSteps.map((s) => ({
        slot: s.slot,
        resonator: s.resonator,
        actions: [...s.actions],
        estimatedSec: s.estimatedSec,
        note: s.note,
      })),
    };
    upsertCustomRotation(customCopy);
    onGoToEditor();
  };

  const activeStepsCount =
    overlay.activePhase === 'opening'
      ? resolved.openingSteps.length
      : resolved.loopSteps.length;

  return (
    <div className="h-full flex gap-4 min-h-0">
      {/* Left: Deduplicated Party Group Cards + Custom 3-Slot Builder */}
      <div className="w-[450px] shrink-0 flex flex-col gap-3 min-h-0">
        {/* Custom 3-Slot Builder */}
        <div className="ui-panel rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-100 whitespace-nowrap">
              <Users className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              자유 3인 편성
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setOnlyOwnedCustom((v) => !v)}
                aria-pressed={onlyOwnedCustom}
                className={`px-2 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap border cursor-pointer transition-colors duration-150 ${
                  onlyOwnedCustom
                    ? 'bg-emerald-500/18 text-emerald-200 border-emerald-400/50'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-slate-100 hover:border-slate-500'
                }`}
                title="보유 중인 공명자만 선택지에 표시하거나 전체 공명자를 표시합니다"
              >
                {onlyOwnedCustom ? `보유만 (${ownedResonators.length})` : '전체 공명자'}
              </button>
              <button
                type="button"
                onClick={handleAutoBuildParty}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/55 cursor-pointer transition-colors duration-150"
                title="현재 보유 중인 공명자만으로 최적 3인 조합과 사이클을 자동 생성합니다 (반복 클릭 시 다음 조합 순환)"
              >
                <Wand2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                자동 조합 생성
              </button>
              <button
                type="button"
                onClick={handleBuildCustomParty}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/50 cursor-pointer transition-colors duration-150"
                title="아래 3개 슬롯에서 직접 선택한 공명자로 사이클을 생성합니다"
              >
                <PlusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                사이클 생성
              </button>
            </div>
          </div>
          {autoPickNote && (
            <div className="px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-400/35 text-[10px] text-amber-200">
              {autoPickNote}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            {[
              { idx: 2 as const, label: '슬롯 3 (서포터)' },
              { idx: 1 as const, label: '슬롯 2 (서브딜)' },
              { idx: 0 as const, label: '슬롯 1 (메인딜)' },
            ].map(({ idx, label }) => (
              <div key={idx}>
                <div className="text-[10px] text-slate-400 mb-1">{label}</div>
                <select
                  value={effectiveCustomMembers[idx]}
                  onChange={(e) => setCustomPartyMember(idx, e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-100 cursor-pointer"
                >
                  {customDropdownResonators.map((r) => (
                    <option key={r.name} value={r.name}>
                      {specs[r.name]?.owned ? '★ ' : ''}
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        {/* Deduplicated Party Groups List */}
        <div className="flex-1 min-h-0 flex flex-col ui-panel rounded-2xl p-3.5">
          <div className="mb-2 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-100 whitespace-nowrap">
                추천 파티 ({filteredGroups.length})
              </h2>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setPartySort((s) => (s === 'latest' ? 'owned' : 'latest'))}
                  className="px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap bg-amber-500/15 text-amber-200 border border-amber-400/45 cursor-pointer hover:bg-amber-500/25 transition-colors duration-150"
                  title="추천 파티 정렬 기준 전환"
                >
                  {partySort === 'latest' ? '최신 출시순' : '보유 우선순'}
                </button>
                {(
                  [
                    ['READY', '3/3'],
                    ['FAVORITE', favoriteGroupIds.length > 0 ? `선호파티 (${favoriteGroupIds.length})` : '선호파티'],
                    ['ALL', '전체'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={partyFilter === k}
                    onClick={() => setPartyFilter(k)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] whitespace-nowrap border cursor-pointer transition-colors duration-150 ${
                      partyFilter === k
                        ? k === 'FAVORITE'
                          ? 'bg-rose-500/20 text-rose-200 border-rose-400/60 font-semibold'
                          : 'bg-sky-500/20 text-sky-200 border-sky-400/60 font-semibold'
                        : 'bg-slate-900/90 text-slate-300 border-slate-700/80 hover:text-slate-100 hover:border-slate-500'
                    }`}
                  >
                    {k === 'FAVORITE' && (
                      <Heart
                        aria-hidden="true"
                        className={`w-3 h-3 shrink-0 ${
                          partyFilter === 'FAVORITE'
                            ? 'fill-rose-400 text-rose-400'
                            : 'text-rose-300/80'
                        }`}
                      />
                    )}
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              중복 파티 통합 · 카드나 우측 패널에서 2·3번 슬롯을 클릭해 즉시 교체
            </p>
          </div>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="파티명 · 공명자(시그리카, 구원, 루실라...) · 아키타입 검색"
            className="w-full px-3 py-1.5 mb-2.5 rounded-lg text-xs bg-slate-950/75 border border-slate-700/85 text-slate-100 placeholder:text-slate-400/80 focus:outline-none focus:border-sky-400 transition-colors duration-150"
          />

          <div className="flex-1 overflow-y-auto pr-1 space-y-2">
            {/* Custom Rotations quick section */}
            {visibleCustomRotations.length > 0 && (
              <div className="pb-2 mb-2 border-b border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold text-violet-300">
                    내 커스텀 사이클 ({visibleCustomRotations.length})
                  </div>
                  {hasUnownedAutoRotations && (
                    <button
                      type="button"
                      onClick={purgeUnownedAutoRotations}
                      className="px-2 py-0.5 rounded text-[10px] bg-rose-500/18 hover:bg-rose-500/30 text-rose-200 border border-rose-400/45 cursor-pointer transition-colors"
                      title="미보유 캐릭터가 포함된 이전 자동 조합 항목을 한 번에 정리합니다"
                    >
                      미보유 자동조합 정리
                    </button>
                  )}
                </div>
                {visibleCustomRotations.map((rot) => {
                  const rotOwned = rot.members.filter((m) => specs[m]?.owned).length;
                  const hasMissing = rotOwned < rot.members.length;
                  const isFav = favoriteSet.has(rot.id);
                  return (
                    <div
                      key={rot.id}
                      onClick={() => selectRotation(rot.id)}
                      className={`w-full text-left p-2.5 rounded-xl border cursor-pointer transition-colors ${
                        isViewingCustomRotation && selectedRotationId === rot.id
                          ? 'bg-violet-500/18 border-violet-400'
                          : 'bg-slate-900/75 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavoriteGroup(rot.id);
                            }}
                            className="p-0.5 rounded hover:bg-rose-500/15 cursor-pointer shrink-0 transition-colors"
                            title={isFav ? '선호 파티 해제' : '선호 파티 지정'}
                            aria-label={isFav ? '선호 파티 해제' : '선호 파티 지정'}
                          >
                            <Heart
                              className={`w-3.5 h-3.5 ${
                                isFav
                                  ? 'fill-rose-400 text-rose-400'
                                  : 'text-slate-500 hover:text-rose-300'
                              }`}
                            />
                          </button>
                          <span className="text-xs font-bold text-slate-100 truncate">
                            {rot.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {hasMissing && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/18 text-amber-200 border border-amber-400/40">
                              미보유 포함 ({rotOwned}/{rot.members.length})
                            </span>
                          )}
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200">
                            커스텀
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteCustomRotation(rot.id);
                            }}
                            className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-200 cursor-pointer"
                            title="이 커스텀 사이클 삭제"
                            aria-label="커스텀 사이클 삭제"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1 truncate">
                        {rot.members.join(' · ')}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {filteredGroups.map((item) => {
              const { group, selectedSlot2, selectedSlot3, ownedCount, bestOwnedCount } =
                item;
              const isSelected = activeEvaluatedGroup?.group.id === group.id;
              const hasSwapChoices =
                group.slot2Options.length > 1 || group.slot3Options.length > 1;

              return (
                <div
                  key={group.id}
                  onClick={() => selectPartyGroup(group.id)}
                  className={`p-2.5 rounded-xl border cursor-pointer transition-colors duration-150 ${
                    isSelected
                      ? 'bg-sky-500/15 border-sky-400 shadow-[0_0_14px_rgba(56,189,248,0.16)]'
                      : 'ui-card ui-card-interactive'
                  }`}
                >
                  {/* Header row */}
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavoriteGroup(group.id);
                        }}
                        className="p-0.5 rounded hover:bg-rose-500/15 cursor-pointer shrink-0 transition-colors"
                        title={
                          favoriteSet.has(group.id)
                            ? '선호 파티 해제'
                            : '선호 파티 지정'
                        }
                        aria-label={
                          favoriteSet.has(group.id)
                            ? '선호 파티 해제'
                            : '선호 파티 지정'
                        }
                      >
                        <Heart
                          className={`w-3.5 h-3.5 ${
                            favoriteSet.has(group.id)
                              ? 'fill-rose-400 text-rose-400'
                              : 'text-slate-500 hover:text-rose-300'
                          }`}
                        />
                      </button>
                      <span className="text-xs font-bold text-slate-100 truncate">
                        {group.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {group.sourceParties.length > 1 && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-400/40"
                          title={`중복 추천 파티 ${group.sourceParties.length}개를 하나로 통합`}
                        >
                          통합 {group.sourceParties.length}종
                        </span>
                      )}
                      {item.hasPresetRotation && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/40">
                          프리셋
                        </span>
                      )}
                      <span
                        className={`font-display text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                          ownedCount === 3
                            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                            : ownedCount === 2 || bestOwnedCount === 3
                              ? 'bg-amber-500/18 text-amber-200 border-amber-400/50'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                        title={`현재 편성 보유 ${ownedCount}/3 · 대체 조합 최대 ${bestOwnedCount}/3`}
                      >
                        {ownedCount}/3
                      </span>
                    </div>
                  </div>

                  {/* Active 3-slot lineup */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { slotNum: 1 as const, role: '메인', name: group.slot1 },
                      { slotNum: 2 as const, role: '서브', name: selectedSlot2 },
                      { slotNum: 3 as const, role: '서폿', name: selectedSlot3 },
                    ].map((entry) => {
                      const displayName = formatResonatorWithMode(
                        entry.name,
                        group.archetype,
                        entry.slotNum,
                      );
                      return (
                        <div
                          key={entry.slotNum}
                          className="flex items-center gap-1.5 min-w-0 px-1.5 py-1 rounded-lg bg-slate-950/55 border border-slate-800/80"
                          title={displayName}
                        >
                          <ResonatorAvatar
                            name={entry.name}
                            size="xs"
                            className={specs[entry.name]?.owned ? '' : 'opacity-40 grayscale'}
                          />
                          <div className="min-w-0">
                            <div className="text-[9px] text-slate-400 leading-none">
                              {entry.slotNum}번 · {entry.role}
                            </div>
                            <div
                              className={`text-[11px] font-medium truncate mt-0.5 ${
                                specs[entry.name]?.owned ? 'text-slate-100' : 'text-slate-500'
                              }`}
                            >
                              {displayName}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Inline quick-swap chips when selected, or compact hint when collapsed */}
                  {isSelected ? (
                    <div
                      className="mt-2 pt-2 border-t border-sky-400/25 space-y-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-semibold text-amber-300 w-10 shrink-0">
                          2번 교체
                        </span>
                        {group.slot2Options.map((opt) => {
                          const active = selectedSlot2 === opt;
                          const owned = specs[opt]?.owned;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setGroupSlotMember(group.id, 'slot2', opt)}
                              className={`px-2 py-0.5 rounded-md text-[10px] border cursor-pointer transition-colors ${
                                active
                                  ? 'bg-amber-500/25 text-amber-100 border-amber-400 font-bold'
                                  : owned
                                    ? 'bg-slate-900 text-slate-200 border-slate-700 hover:border-amber-400/60'
                                    : 'bg-slate-950/70 text-slate-500 border-slate-800 hover:text-slate-300'
                              }`}
                            >
                              {owned ? '★ ' : ''}
                              {formatResonatorWithMode(opt, group.archetype, 2)}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-semibold text-emerald-300 w-10 shrink-0">
                          3번 교체
                        </span>
                        {group.slot3Options.map((opt) => {
                          const active = selectedSlot3 === opt;
                          const owned = specs[opt]?.owned;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setGroupSlotMember(group.id, 'slot3', opt)}
                              className={`px-2 py-0.5 rounded-md text-[10px] border cursor-pointer transition-colors ${
                                active
                                  ? 'bg-emerald-500/25 text-emerald-100 border-emerald-400 font-bold'
                                  : owned
                                    ? 'bg-slate-900 text-slate-200 border-slate-700 hover:border-emerald-400/60'
                                    : 'bg-slate-950/70 text-slate-500 border-slate-800 hover:text-slate-300'
                              }`}
                            >
                              {owned ? '★ ' : ''}
                              {formatResonatorWithMode(opt, group.archetype, 2)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    hasSwapChoices && (
                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                        <span className="truncate">
                          2번 후보: {group.slot2Options.join(' / ')}
                        </span>
                        <span className="shrink-0 ml-2 text-emerald-300/80">
                          3번 {group.slot3Options.length}종
                        </span>
                      </div>
                    )
                  )}
                </div>
              );
            })}

            {filteredGroups.length === 0 && visibleCustomRotations.length === 0 && (
              <div className="p-6 text-center rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
                <Heart className="w-5 h-5 text-rose-400/75 mx-auto" aria-hidden="true" />
                <div className="text-xs font-semibold text-slate-200">
                  {partyFilter === 'FAVORITE'
                    ? '지정된 선호 파티가 없습니다.'
                    : '조건에 맞는 추천 파티가 없습니다.'}
                </div>
                <p className="text-[11px] text-slate-400">
                  {partyFilter === 'FAVORITE'
                    ? '전체 또는 3/3 탭에서 파티명 옆 하트(♡) 버튼을 눌러 자주 쓰는 파티를 등록해 보세요.'
                    : '검색어나 필터 조건을 변경해 보세요.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right: Top Action Bar + Slot 2/3 Quick Swapper + Live HUD + Spec Breakdown */}
      <div className="flex-1 min-w-0 flex flex-col gap-3 min-h-0 overflow-y-auto pr-1">
        {/* Top Action Bar */}
        <div className="ui-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {(activeEvaluatedGroup || isViewingCustomRotation) && (() => {
                const favId = activeEvaluatedGroup
                  ? activeEvaluatedGroup.group.id
                  : selectedRotationId;
                const isFav = favoriteSet.has(favId);
                return (
                  <button
                    type="button"
                    onClick={() => toggleFavoriteGroup(favId)}
                    className={`p-1 rounded-lg border cursor-pointer transition-colors ${
                      isFav
                        ? 'bg-rose-500/20 border-rose-400/60 text-rose-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-rose-300 hover:border-rose-400/40'
                    }`}
                    title={isFav ? '선호 파티 해제' : '선호 파티 지정'}
                    aria-label={isFav ? '선호 파티 해제' : '선호 파티 지정'}
                  >
                    <Heart
                      className={`w-4 h-4 ${isFav ? 'fill-rose-400 text-rose-400' : ''}`}
                    />
                  </button>
                );
              })()}
              <h2 className="text-base font-bold text-slate-100">{resolved.name}</h2>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-400/35">
                {resolved.archetype}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">{resolved.openingNote}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSaveCurrentAsCustom}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer transition-colors"
              title="현재 2·3번 교체 조합을 커스텀 사이클로 복제하여 세부 액션 편집"
            >
              <Save className="w-3.5 h-3.5" />
              이 조합 편집
            </button>
            <button
              type="button"
              onClick={onGoToEditor}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              편집기
            </button>
            <button
              type="button"
              onClick={overlay.visible ? onCloseOverlay : onOpenOverlay}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                overlay.visible
                  ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border-rose-400/60'
                  : 'bg-sky-500 hover:bg-sky-400 text-slate-950 border-sky-300 shadow-[0_0_20px_rgba(56,189,248,0.3)]'
              }`}
            >
              {overlay.visible ? (
                <>
                  <EyeOff className="w-4 h-4" />
                  오버레이 닫기
                </>
              ) : (
                <>
                  <Eye className="w-4 h-4" />
                  게임 위 오버레이 띄우기
                </>
              )}
            </button>
          </div>
        </div>

        {/* Whole-cycle Memo Card (when custom cycle has an overall explanation memo) */}
        {resolved.memo?.trim() && (
          <div className="ui-panel rounded-2xl p-3.5 border border-sky-500/35 bg-sky-500/[0.06] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-200">
                <FileText className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                전체 사이클 메모
              </span>
              <button
                type="button"
                onClick={onGoToEditor}
                className="text-[11px] text-sky-300 hover:text-sky-200 cursor-pointer"
              >
                편집기에서 수정 →
              </button>
            </div>
            <p className="text-xs text-slate-200/95 leading-relaxed whitespace-pre-line">
              {resolved.memo.trim()}
            </p>
          </div>
        )}

        {/* Dedicated Slot 1 / 2 / 3 Quick-Swap Panel */}
        {activeEvaluatedGroup && (
          <div className="ui-panel rounded-2xl p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-amber-300" />
                <span className="text-xs font-bold text-slate-100">
                  {activeEvaluatedGroup.group.title} — 2·3번 슬롯 빠른 교체
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                클릭 즉시 사이클·반주 대상·오버레이 자동 갱신
              </span>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-2.5">
              {/* Slot 1 Fixed Main DPS */}
              <div className="p-2.5 rounded-xl bg-slate-900/75 border border-sky-500/30 flex items-center gap-2.5">
                <ResonatorAvatar name={activeEvaluatedGroup.group.slot1} size="sm" />
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-sky-300">
                    슬롯 1 · 메인 딜러 (고정)
                  </div>
                  <div className="text-sm font-bold text-slate-100 truncate">
                    {formatResonatorWithMode(
                      activeEvaluatedGroup.group.slot1,
                      activeEvaluatedGroup.group.archetype,
                      1,
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {specs[activeEvaluatedGroup.group.slot1]?.owned
                      ? `보유 · S${specs[activeEvaluatedGroup.group.slot1]?.sequence ?? 0}`
                      : '미보유'}
                  </div>
                </div>
              </div>

              {/* Slot 2 Sub-DPS / Buffer Swapper */}
              <div className="p-2.5 rounded-xl bg-slate-900/75 border border-amber-500/30 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-amber-300">
                    슬롯 2 · 서브딜 / 버퍼 교체
                  </span>
                  <select
                    value={activeEvaluatedGroup.selectedSlot2}
                    onChange={(e) =>
                      setGroupSlotMember(
                        activeEvaluatedGroup.group.id,
                        'slot2',
                        e.target.value,
                      )
                    }
                    className="px-1.5 py-0.5 rounded text-[10px] bg-slate-950 border border-slate-700 text-slate-200 cursor-pointer"
                    title="추천 외 다른 공명자로 2번 슬롯 직접 교체"
                  >
                    {RESONATORS.filter(
                      (r) => r.name !== activeEvaluatedGroup.group.slot1,
                    ).map((r) => (
                      <option key={r.name} value={r.name}>
                        {specs[r.name]?.owned ? '★ ' : ''}
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeEvaluatedGroup.group.slot2Options.map((opt) => {
                    const active = activeEvaluatedGroup.selectedSlot2 === opt;
                    const owned = specs[opt]?.owned;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setGroupSlotMember(activeEvaluatedGroup.group.id, 'slot2', opt)
                        }
                        className={`inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-lg text-[11px] border cursor-pointer transition-all ${
                          active
                            ? 'bg-amber-500/22 text-amber-100 border-amber-400 font-bold shadow-[0_0_8px_rgba(251,191,36,0.2)]'
                            : owned
                              ? 'bg-slate-950/70 text-slate-200 border-slate-700 hover:border-amber-400/60'
                              : 'bg-slate-950/40 text-slate-500 border-slate-800 hover:text-slate-300'
                        }`}
                      >
                        <ResonatorAvatar
                          name={opt}
                          size="xs"
                          className={owned || active ? '' : 'opacity-45 grayscale'}
                        />
                        <span>
                          {formatResonatorWithMode(
                            opt,
                            activeEvaluatedGroup.group.archetype,
                            2,
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Slot 3 Support / Healer Swapper */}
              <div className="p-2.5 rounded-xl bg-slate-900/75 border border-emerald-500/30 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-emerald-300">
                    슬롯 3 · 서포터 / 힐러 교체
                  </span>
                  <select
                    value={activeEvaluatedGroup.selectedSlot3}
                    onChange={(e) =>
                      setGroupSlotMember(
                        activeEvaluatedGroup.group.id,
                        'slot3',
                        e.target.value,
                      )
                    }
                    className="px-1.5 py-0.5 rounded text-[10px] bg-slate-950 border border-slate-700 text-slate-200 cursor-pointer"
                    title="추천 외 다른 공명자로 3번 슬롯 직접 교체"
                  >
                    {RESONATORS.filter(
                      (r) =>
                        r.name !== activeEvaluatedGroup.group.slot1 &&
                        r.name !== activeEvaluatedGroup.selectedSlot2,
                    ).map((r) => (
                      <option key={r.name} value={r.name}>
                        {specs[r.name]?.owned ? '★ ' : ''}
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeEvaluatedGroup.group.slot3Options.map((opt) => {
                    const active = activeEvaluatedGroup.selectedSlot3 === opt;
                    const owned = specs[opt]?.owned;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setGroupSlotMember(activeEvaluatedGroup.group.id, 'slot3', opt)
                        }
                        className={`inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-lg text-[11px] border cursor-pointer transition-all ${
                          active
                            ? 'bg-emerald-500/22 text-emerald-100 border-emerald-400 font-bold shadow-[0_0_8px_rgba(52,211,153,0.2)]'
                            : owned
                              ? 'bg-slate-950/70 text-slate-200 border-slate-700 hover:border-emerald-400/60'
                              : 'bg-slate-950/40 text-slate-500 border-slate-800 hover:text-slate-300'
                        }`}
                      >
                        <ResonatorAvatar
                          name={opt}
                          size="xs"
                          className={owned || active ? '' : 'opacity-45 grayscale'}
                        />
                        <span>
                          {formatResonatorWithMode(
                            opt,
                            activeEvaluatedGroup.group.archetype,
                            2,
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Live HUD Preview Box */}
        <div className="ui-panel rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              <span className="text-xs font-bold text-slate-200">
                인게임 오버레이 실시간 미리보기 (슬롯 3 → 2 → 1)
              </span>
            </div>

            {/* Phase Mode Switcher (only shown when party has a distinct opening) */}
            {resolved.hasDistinctOpening ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPhaseDisplayMode('toggle')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                    overlay.phaseDisplayMode === 'toggle'
                      ? 'bg-sky-500/20 text-sky-200 border-sky-400/60'
                      : 'bg-slate-900 text-slate-400 border-slate-700'
                  }`}
                >
                  <Repeat className="w-3 h-3" />
                  {overlay.hotkeys.togglePhase}번 키 전환형
                </button>
                <button
                  type="button"
                  onClick={() => setPhaseDisplayMode('both')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                    overlay.phaseDisplayMode === 'both'
                      ? 'bg-violet-500/20 text-violet-200 border-violet-400/60'
                      : 'bg-slate-900 text-slate-400 border-slate-700'
                  }`}
                >
                  오프닝+루프 동시 표시
                </button>
              </div>
            ) : (
              <span className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-900 text-slate-400 border border-slate-800">
                단일 사이클 (오프닝·루프 동일)
              </span>
            )}
          </div>

          {/* Quick Display Toggles for Optional Info + Input Preset + Keybind / Korean Mode */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex items-center rounded-md border border-slate-700 bg-slate-900 p-0.5 mr-0.5">
                <button
                  type="button"
                  aria-pressed={(overlay.inputMode ?? 'keyboard') === 'keyboard'}
                  onClick={() => setInputMode('keyboard')}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] cursor-pointer transition-colors ${
                    (overlay.inputMode ?? 'keyboard') === 'keyboard'
                      ? 'bg-sky-500/25 text-sky-100 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="키보드 · 마우스 프리셋"
                >
                  <Keyboard className="w-3 h-3 shrink-0" aria-hidden="true" />
                  키마
                </button>
                <button
                  type="button"
                  aria-pressed={(overlay.inputMode ?? 'keyboard') === 'xbox'}
                  onClick={() => setInputMode('xbox')}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] cursor-pointer transition-colors ${
                    (overlay.inputMode ?? 'keyboard') === 'xbox'
                      ? 'bg-emerald-500/25 text-emerald-100 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Xbox 패드 기본 프리셋 (X/Y/RT/LB+X/B · XInput 실시간 추적)"
                >
                  <Gamepad2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                  Xbox
                </button>
                <button
                  type="button"
                  aria-pressed={(overlay.inputMode ?? 'keyboard') === 'dualsense'}
                  onClick={() => setInputMode('dualsense')}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] cursor-pointer transition-colors ${
                    (overlay.inputMode ?? 'keyboard') === 'dualsense'
                      ? 'bg-indigo-500/28 text-indigo-100 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="듀얼센스 / PS 기본 프리셋 (□/△/R2/L1+□/○ · 네이티브 HID + XInput)"
                >
                  <Gamepad2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                  PS
                </button>
                <button
                  type="button"
                  aria-pressed={(overlay.inputMode ?? 'keyboard') === 'switch'}
                  onClick={() => setInputMode('switch')}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] cursor-pointer transition-colors ${
                    (overlay.inputMode ?? 'keyboard') === 'switch'
                      ? 'bg-rose-500/28 text-rose-100 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="닌텐도 스위치 프로콘 기본 프리셋 (Y/X/ZR/L+Y/A · 네이티브 HID + XInput)"
                >
                  <Gamepad2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                  Switch
                </button>
              </div>
              <span className="text-slate-400 mr-0.5">표기:</span>
              {(() => {
                const curMode = overlay.inputMode ?? 'keyboard';
                const isPad =
                  curMode === 'xbox' || curMode === 'dualsense' || curMode === 'switch';
                const activePad = getActiveGamepadBindings(
                  curMode,
                  overlay.gamepadBindings,
                  overlay.dualsenseBindings,
                  overlay.switchBindings,
                );
                return (
                  [
                    [
                      'keybind',
                      isPad
                        ? `패드 (${activePad.basic}/${activePad.skill}/${activePad.liberation}/${activePad.echo})`
                        : `키 (${overlay.keyBindings.skill}/${overlay.keyBindings.liberation}/${overlay.keyBindings.echo}/${overlay.keyBindings.tuneBreak || 'F'})`,
                    ],
                    ['korean', '스킬·해방·에코'],
                    ['both', '키+명칭 병기'],
                  ] as const
                ).map(([mode, lbl]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setActionDisplayMode(mode)}
                    className={`px-2 py-0.5 rounded-md border cursor-pointer transition-colors ${
                      overlay.actionDisplayMode === mode
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/60 font-semibold'
                        : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ));
              })()}
              {(overlay.inputMode ?? 'keyboard') === 'keyboard' && (
                <button
                  type="button"
                  onClick={swapLiberationAndEchoKeys}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border-rose-400/45 cursor-pointer transition-colors"
                  title="공명 해방(R)과 에코(Q) 키바인딩을 즉시 맞바꿉니다"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  Q↔R 스왑
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-400 mr-0.5">참고사항:</span>
              <button
                type="button"
                aria-pressed={Boolean(overlay.actionTrackerEnabled)}
                onClick={() =>
                  updateOverlay({ actionTrackerEnabled: !overlay.actionTrackerEnabled })
                }
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                  overlay.actionTrackerEnabled
                    ? 'bg-cyan-500/20 text-cyan-100 border-cyan-400/65 font-semibold'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-cyan-200 hover:border-cyan-500/50'
                }`}
                title={`사이클 시작 키(${overlay.hotkeys.toggleActionTracker || 'Alt+X'})로 다음 눌러야 할 액션에 발광 테두리를 표시하고 키 입력 시 자동 진행합니다 (BETA)`}
              >
                <span>세부 진행 체크</span>
                <span className="font-display text-[9px] font-bold px-1 rounded bg-amber-500/25 text-amber-200 border border-amber-400/50">
                  BETA
                </span>
                <span>{overlay.actionTrackerEnabled ? 'ON' : 'OFF'}</span>
              </button>
              {overlay.actionTrackerEnabled && (
                <button
                  type="button"
                  aria-pressed={trackerActive}
                  onClick={handleToggleTrackerSynced}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                    trackerActive
                      ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-bold'
                      : 'bg-slate-800 text-cyan-200 border-cyan-500/45 hover:bg-slate-700'
                  }`}
                >
                  {trackerActive
                    ? `진행 중지 (${overlay.hotkeys.toggleActionTracker || 'Alt+X'})`
                    : `체크 시작 (${overlay.hotkeys.toggleActionTracker || 'Alt+X'})`}
                </button>
              )}
              <button
                type="button"
                aria-pressed={Boolean(overlay.keyHistoryEnabled)}
                onClick={() =>
                  updateOverlay({ keyHistoryEnabled: !overlay.keyHistoryEnabled })
                }
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                  overlay.keyHistoryEnabled
                    ? 'bg-sky-500/20 text-sky-100 border-sky-400/65 font-semibold'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-sky-200 hover:border-sky-500/50'
                }`}
                title="키보드 테스트처럼 방금 누른 키·마우스·Xbox 패드 입력을 실시간으로 오버레이 하단에 기록합니다"
              >
                <span>키입력 트래킹</span>
                <span>{overlay.keyHistoryEnabled ? 'ON' : 'OFF'}</span>
              </button>
              {(overlay.actionTrackerEnabled || overlay.keyHistoryEnabled) &&
                window.wuwaOverlay?.isElectron &&
                isElevated === false && (
                <button
                  type="button"
                  onClick={() => window.wuwaOverlay?.relaunchAsAdmin?.()}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-amber-500/18 hover:bg-amber-500/28 text-amber-200 border-amber-400/55 whitespace-nowrap cursor-pointer transition-colors duration-150"
                  title="명조가 관리자 권한으로 실행 중일 때는 Windows 보안(UIPI)상 본 앱도 관리자 권한으로 실행해야 인게임 키가 인식됩니다."
                >
                  <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
                  관리자 권한으로 재실행
                </button>
              )}
              {TOGGLE_LABELS.map(({ key, label }) => {
                const on = overlay.displayToggles[key];
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDisplayOption(key)}
                    className={`px-2 py-0.5 rounded-md border whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                      on
                        ? 'bg-emerald-500/18 text-emerald-200 border-emerald-400/50'
                        : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200 hover:border-slate-500'
                    }`}
                  >
                    {label} {on ? 'ON' : 'OFF'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Overlay Transparency Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80 text-[11px]">
            <div className="flex items-center gap-2">
              <span className="text-slate-400 whitespace-nowrap">전체 투명도:</span>
              <input
                type="range"
                min={0.25}
                max={1}
                step={0.05}
                value={overlay.hudOpacity ?? 1}
                onChange={(e) => updateOverlay({ hudOpacity: Number(e.target.value) })}
                aria-label="오버레이 전체 투명도"
                className="w-24 accent-sky-400 cursor-pointer"
              />
              <span className="font-display text-sky-300 w-9 text-right">
                {Math.round((overlay.hudOpacity ?? 1) * 100)}%
              </span>
              <div className="flex items-center gap-1">
                {[1, 0.8, 0.6, 0.4].map((v) => {
                  const active = Math.abs((overlay.hudOpacity ?? 1) - v) < 0.03;
                  return (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updateOverlay({ hudOpacity: v })}
                      className={`px-1.5 py-0.5 rounded font-display text-[10px] border cursor-pointer transition-colors duration-150 ${
                        active
                          ? 'bg-sky-500/22 text-sky-200 border-sky-400/60 font-bold'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {Math.round(v * 100)}%
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-400 whitespace-nowrap">배경 불투명도:</span>
              <input
                type="range"
                min={0}
                max={0.98}
                step={0.02}
                value={overlay.opacity}
                onChange={(e) => updateOverlay({ opacity: Number(e.target.value) })}
                aria-label="오버레이 배경 불투명도"
                className="w-20 accent-emerald-400 cursor-pointer"
              />
              <span className="font-display text-emerald-300 w-9 text-right">
                {Math.round(overlay.opacity * 100)}%
              </span>
              <button
                type="button"
                aria-pressed={overlay.opacity <= 0.02}
                onClick={() =>
                  updateOverlay({ opacity: overlay.opacity <= 0.02 ? 0.88 : 0 })
                }
                className={`px-2 py-0.5 rounded text-[10px] border whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                  overlay.opacity <= 0.02
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/55 font-semibold'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                }`}
              >
                배경 0%
              </button>
            </div>
          </div>

          {/* Simulated Game Backdrop */}
          <div className="rounded-xl p-4 border border-slate-700/70 bg-[radial-gradient(circle_at_25%_20%,rgba(56,189,248,0.16),transparent_45%),radial-gradient(circle_at_80%_75%,rgba(250,204,21,0.12),transparent_45%),linear-gradient(135deg,#0f172a,#1e293b)]">
            <LivePartyHudPreview
              rotation={resolved}
              activeStepsCount={activeStepsCount}
              onToggleTrackerSynced={handleToggleTrackerSynced}
            />
          </div>
        </div>

        {/* Member Spec Evaluation Cards */}
        <div className="ui-panel rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            <h3 className="text-xs font-bold text-slate-100">
              내 스펙 반영 진단 결과 (돌파 · 무기 · 레벨 · 공명효율)
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {resolved.members.map((m) => {
              const ev = resolved.memberEvaluations[m];
              const sp = specs[m];
              return (
                <div
                  key={m}
                  className="p-3 rounded-xl ui-card space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <ResonatorAvatar name={m} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-100 truncate">
                        {formatResonatorWithMode(
                          m,
                          resolved.archetype,
                          (resolved.members.indexOf(m) + 1) as 1 | 2 | 3,
                        )}
                      </div>
                      <div className="font-display text-[11px] text-slate-400">
                        Lv.{sp?.level ?? 90} · S{sp?.sequence ?? 0} · ER {sp?.erPercent ?? 120}%
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-300 truncate">
                    무기: {sp?.weaponName ? `${sp.weaponName} R${sp.weaponRank}` : '미선택'}
                  </div>
                  <div className="space-y-1">
                    {ev?.badges.slice(0, 3).map((b, idx) => (
                      <div
                        key={idx}
                        className={`text-[10px] px-2 py-1 rounded border flex items-center gap-1 ${
                          b.tone === 'danger'
                            ? 'bg-red-500/18 text-red-200 border-red-400/50'
                            : b.tone === 'warn'
                              ? 'bg-amber-500/18 text-amber-200 border-amber-400/50'
                              : b.tone === 'ok'
                                ? 'bg-emerald-500/14 text-emerald-200 border-emerald-400/40'
                                : 'bg-sky-500/14 text-sky-200 border-sky-400/40'
                        }`}
                        title={b.detail}
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{b.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
