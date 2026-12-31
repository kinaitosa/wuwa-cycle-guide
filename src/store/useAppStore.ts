import { create } from 'zustand';
import { RESONATORS, RESONATOR_BY_NAME, ROTATIONS_DB } from '../data';
import {
  processTrackerKeyInput,
  stepTrackerManually,
  type KeyInputSignal,
} from '../engine/actionTracker';
import { appendKeyHistory } from '../engine/keyHistory';
import {
  createDefaultSpec,
  normalizeEchoSetName,
  normalizeWeaponName,
  resolveRecommendedMainEcho,
  synthesizeCustomRotation,
} from '../engine/cycleEngine';
import { computeSpecErBreakdown } from '../engine/damageCalculator';
import { isSustainRole } from '../engine/partyGroups';
import type {
  ActionDisplayMode,
  CyclePhase,
  GamepadKeyBindings,
  InGameKeyBindings,
  InputDeviceMode,
  KeyHistoryItem,
  OverlayDisplayToggles,
  OverlayHotkeys,
  OverlayLayout,
  OverlaySettings,
  PartyRotation,
  PhaseDisplayMode,
  ProgressMode,
  ResolvedRotationStep,
  UserResonatorSpec,
} from '../types/domain';
import {
  DEFAULT_DUALSENSE_BINDINGS,
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SWITCH_BINDINGS,
  DEFAULT_XBOX_BINDINGS,
  getActiveGamepadBindings,
} from '../engine/actionFormatter';

const STORAGE_KEY = 'wuwa-cycle-guide-state-v1';

const STARTER_OWNED = new Set([
  '파수인',
  '벨리나',
  '에이메스',
  '안나',
  '모니에',
  '카를로타',
  '절지',
  '카멜리아',
  '산화',
  '금희',
  '장리',
  '브렌트',
  '루파',
  '방랑자·회절',
  '방랑자·인멸',
  '방랑자·기류',
]);

export const DEFAULT_OVERLAY_SETTINGS: OverlaySettings = {
  layout: 'slots-321',
  phaseDisplayMode: 'toggle',
  activePhase: 'loop',
  progressMode: 'static',
  actionTrackerEnabled: false,
  keyHistoryEnabled: false,
  inputMode: 'keyboard',
  actionDisplayMode: 'keybind',
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
  gamepadBindings: { ...DEFAULT_XBOX_BINDINGS },
  dualsenseBindings: { ...DEFAULT_DUALSENSE_BINDINGS },
  switchBindings: { ...DEFAULT_SWITCH_BINDINGS },
  opacity: 0.88,
  hudOpacity: 1,
  scale: 1,
  width: 560,
  height: 270,
  locked: false,
  visible: false,
  enableSingleKeyPhaseHotkey: true,
  displayToggles: {
    showNotes: false,
    showSpecBadges: true,
    showTimer: false,
    showNames: false,
    showHeader: true,
  },
  hotkeys: {
    togglePhase: '5',
    toggleVisible: 'Alt+Q',
    toggleLock: 'Alt+L',
    toggleActionTracker: 'Alt+X',
    nextStep: 'Alt+D',
    prevStep: 'Alt+A',
    toggleTimer: 'Alt+S',
    resetCycle: 'Alt+R',
  },
};

function buildInitialSpecs(): Record<string, UserResonatorSpec> {
  const map: Record<string, UserResonatorSpec> = {};
  for (const r of RESONATORS) {
    const base = createDefaultSpec(r);
    if (!r.ijalki) {
      const autoEr = computeSpecErBreakdown(base).total;
      if (autoEr > base.erPercent) {
        base.erPercent = autoEr;
      }
    }
    if (STARTER_OWNED.has(r.name)) {
      base.owned = true;
    }
    map[r.name] = base;
  }
  return map;
}

/**
 * 자유 3인 편성 슬롯([메인딜, 서브딜, 서폿]) 중 미보유 캐릭터가 있으면
 * 현재 보유 중인 공명자(최신순·역할 우선)로 자동 치환한다.
 */
export function syncCustomMembersWithOwned(
  current: [string, string, string],
  specs: Record<string, UserResonatorSpec>,
): [string, string, string] {
  const ownedList = RESONATORS.filter((r) => specs[r.name]?.owned).map((r) => r.name);
  if (ownedList.length === 0) return current;

  const isMain = (name: string) => {
    const res = RESONATORS.find((r) => r.name === name);
    const pos = res?.ijalki?.position ?? res?.namuwikiGuide?.position ?? '';
    return pos.includes('메인');
  };

  const next: [string, string, string] = [...current] as [string, string, string];
  const used = new Set<string>();

  // Keep slots that are already owned and unique
  for (let i = 0; i < 3; i++) {
    if (specs[next[i]]?.owned && !used.has(next[i])) {
      used.add(next[i]);
    } else {
      next[i] = '';
    }
  }

  const pickCandidate = (predicate: (name: string) => boolean): string => {
    const preferred = ownedList.find((n) => !used.has(n) && predicate(n));
    if (preferred) return preferred;
    const anyUnused = ownedList.find((n) => !used.has(n));
    if (anyUnused) return anyUnused;
    return ownedList[0];
  };

  // Fill slot 2 (서포터/힐러) first, then slot 0 (메인딜), then slot 1 (서브딜)
  if (!next[2]) {
    next[2] = pickCandidate((n) => isSustainRole(n));
    used.add(next[2]);
  }
  if (!next[0]) {
    next[0] = pickCandidate((n) => isMain(n) && !isSustainRole(n));
    used.add(next[0]);
  }
  if (!next[1]) {
    next[1] = pickCandidate((n) => !isSustainRole(n));
    used.add(next[1]);
  }

  return next;
}

export interface PersistedSnapshot {
  savedAt?: number;
  specs: Record<string, UserResonatorSpec>;
  customRotations: PartyRotation[];
  selectedRotationId: string;
  activeGroupId: string | null;
  groupSlotOverrides: Record<string, { slot2?: string; slot3?: string }>;
  favoriteGroupIds: string[];
  customPartyMembers: [string, string, string];
  overlay: OverlaySettings;
}

function loadFromLocalStorage(): Partial<PersistedSnapshot> | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<PersistedSnapshot>;
  } catch {
    return null;
  }
}

function loadBestPersistedSnapshot(): Partial<PersistedSnapshot> | null {
  const local = loadFromLocalStorage();
  let disk: { savedAt: number; snapshot: Partial<PersistedSnapshot> } | null = null;
  try {
    if (typeof window !== 'undefined' && window.wuwaOverlay?.loadPersistedStateSync) {
      disk = window.wuwaOverlay.loadPersistedStateSync();
    }
  } catch {
    disk = null;
  }

  if (disk?.snapshot && local) {
    const localTs = typeof local.savedAt === 'number' ? local.savedAt : 0;
    const diskTs = typeof disk.savedAt === 'number' ? disk.savedAt : 0;
    return diskTs >= localTs ? disk.snapshot : local;
  }
  return disk?.snapshot ?? local ?? null;
}

export interface AppState {
  specs: Record<string, UserResonatorSpec>;
  customRotations: PartyRotation[];
  selectedRotationId: string;
  activeGroupId: string | null;
  groupSlotOverrides: Record<string, { slot2?: string; slot3?: string }>;
  favoriteGroupIds: string[];
  customPartyMembers: [string, string, string];
  overlay: OverlaySettings;
  activeStepIndex: number;
  timerRunning: boolean;
  stepElapsedSec: number;
  trackerActive: boolean;
  trackerStepIndex: number;
  trackerActionIndex: number;
  trackerHitCount: number;
  keyHistory: KeyHistoryItem[];

  // Actions
  setResonatorSpec: (name: string, patch: Partial<UserResonatorSpec>) => void;
  toggleOwned: (name: string) => void;
  selectAllOwned: (names?: string[]) => void;
  clearAllOwned: () => void;
  selectRotation: (rotationId: string) => void;
  selectPartyGroup: (groupId: string) => void;
  setGroupSlotMember: (groupId: string, slot: 'slot2' | 'slot3', resonatorName: string) => void;
  toggleFavoriteGroup: (groupId: string) => void;
  setCustomPartyMember: (slotIndex: 0 | 1 | 2, resonatorName: string) => void;
  setCustomPartyMembers: (members: [string, string, string]) => void;
  upsertCustomRotation: (rotation: PartyRotation) => void;
  deleteCustomRotation: (rotationId: string) => void;
  purgeUnownedAutoRotations: () => void;

  // Overlay & Playback Actions
  updateOverlay: (patch: Partial<OverlaySettings>) => void;
  updateOverlayLocal: (patch: Partial<OverlaySettings>) => void;
  setOverlayLayout: (layout: OverlayLayout) => void;
  setPhaseDisplayMode: (mode: PhaseDisplayMode) => void;
  setActivePhase: (phase: CyclePhase) => void;
  toggleActivePhase: () => void;
  setProgressMode: (mode: ProgressMode) => void;
  setInputMode: (mode: InputDeviceMode) => void;
  setActionDisplayMode: (mode: ActionDisplayMode) => void;
  setKeyBinding: (key: keyof InGameKeyBindings, value: string) => void;
  swapLiberationAndEchoKeys: () => void;
  resetKeyBindings: () => void;
  setGamepadBinding: (key: keyof GamepadKeyBindings, value: string) => void;
  resetGamepadBindings: () => void;
  applyXboxDpadPreset: (preset: 'up-right-down' | 'left-up-right') => void;
  toggleDisplayOption: (key: keyof OverlayDisplayToggles) => void;
  setHotkey: (key: keyof OverlayHotkeys, value: string) => void;

  // Playback state
  setActiveStepIndex: (idx: number) => void;
  stepNext: (totalSteps: number) => void;
  stepPrev: (totalSteps: number) => void;
  toggleTimer: () => void;
  tickTimer: (deltaSec: number, stepDurations: number[]) => void;
  resetPlayback: () => void;
  setTrackerActive: (active: boolean) => void;
  toggleActionTracker: () => void;
  resetActionTracker: () => void;
  applyTrackerKeySignal: (
    signal: KeyInputSignal,
    orderedSteps: ResolvedRotationStep[],
    hasDistinctOpening: boolean,
  ) => void;
  stepTrackerManual: (delta: 1 | -1, orderedSteps: ResolvedRotationStep[]) => void;
  recordKeyHistorySignal: (signal: KeyInputSignal) => void;
  clearKeyHistory: () => void;

  // Sync / Backup
  hydrateSnapshot: (snapshot: Partial<PersistedSnapshot>) => void;
  exportSnapshotJson: () => string;
  importSnapshotJson: (jsonText: string) => { ok: boolean; error?: string };
}

function buildHydratedState(): PersistedSnapshot {
  const saved = typeof window !== 'undefined' ? loadBestPersistedSnapshot() : null;
  const baseSpecs = buildInitialSpecs();
  const mergedSpecs: Record<string, UserResonatorSpec> = { ...baseSpecs };
  if (saved?.specs) {
    for (const [k, v] of Object.entries(saved.specs)) {
      if (mergedSpecs[k]) {
        const nextSpec = { ...mergedSpecs[k], ...v };
        const filledFromDefault =
          (!nextSpec.weaponName && Boolean(mergedSpecs[k].weaponName)) ||
          (!nextSpec.echoSet && Boolean(mergedSpecs[k].echoSet));
        // 과거 저장분에서 이잘키표 미수록 공명자 등의 무기/에코가 비어 있었다면 추천 기본값 자동 채움
        if (!nextSpec.weaponName && mergedSpecs[k].weaponName) {
          nextSpec.weaponName = mergedSpecs[k].weaponName;
        }
        if (!nextSpec.echoSet && mergedSpecs[k].echoSet) {
          nextSpec.echoSet = mergedSpecs[k].echoSet;
        }
        // 과거 저장분에서 (메인: ...) 등이 붙어 미매칭되던 에코 세트/무기명 자동 정제
        if (nextSpec.echoSet) {
          const normEcho = normalizeEchoSetName(nextSpec.echoSet);
          if (normEcho) nextSpec.echoSet = normEcho;
        }
        if (nextSpec.weaponName) {
          const normWeapon = normalizeWeaponName(nextSpec.weaponName);
          if (normWeapon) nextSpec.weaponName = normWeapon;
        }
        // 기존 저장분에서 메인 에코가 미지정('없음 / 일반')이면 현재 에코 세트의 추천 메인 에코 자동 적용
        if (!nextSpec.mainEcho || nextSpec.mainEcho === '없음 / 일반') {
          nextSpec.mainEcho = resolveRecommendedMainEcho(
            RESONATOR_BY_NAME[k],
            nextSpec.echoSet,
          );
        }
        // 새로 추천 무기/에코가 채워진 미수록 공명자는 자동 합산 ER이 기존 기본치보다 높으면 반영
        if (filledFromDefault && !RESONATOR_BY_NAME[k]?.ijalki) {
          const autoEr = computeSpecErBreakdown(nextSpec).total;
          if (autoEr > nextSpec.erPercent) {
            nextSpec.erPercent = autoEr;
          }
        }
        mergedSpecs[k] = nextSpec;
      }
    }
  }
  return {
    specs: mergedSpecs,
    customRotations: saved?.customRotations ?? [],
    selectedRotationId:
      saved?.selectedRotationId ?? ROTATIONS_DB.partyRotations[0]?.id ?? 'rot_aemeath_anna_mornye',
    activeGroupId: saved?.activeGroupId ?? null,
    groupSlotOverrides: saved?.groupSlotOverrides ?? {},
    favoriteGroupIds: Array.isArray(saved?.favoriteGroupIds) ? saved.favoriteGroupIds : [],
    customPartyMembers: syncCustomMembersWithOwned(
      saved?.customPartyMembers ?? ['에이메스', '안나', '모니에'],
      mergedSpecs,
    ),
    overlay: {
      ...DEFAULT_OVERLAY_SETTINGS,
      ...(saved?.overlay ?? {}),
      // 앱 기동 직후 오버레이 창은 항상 닫힘·배치(미잠금) 상태이므로 저장된 런타임 플래그 무시
      visible: false,
      locked: false,
      keyBindings: {
        ...DEFAULT_OVERLAY_SETTINGS.keyBindings,
        ...(saved?.overlay?.keyBindings ?? {}),
        tuneBreak: saved?.overlay?.keyBindings?.tuneBreak || DEFAULT_KEY_BINDINGS.tuneBreak,
      },
      gamepadBindings: {
        ...DEFAULT_XBOX_BINDINGS,
        ...(saved?.overlay?.gamepadBindings ?? {}),
      },
      dualsenseBindings: {
        ...DEFAULT_DUALSENSE_BINDINGS,
        ...(saved?.overlay?.dualsenseBindings ?? {}),
      },
      switchBindings: {
        ...DEFAULT_SWITCH_BINDINGS,
        ...(saved?.overlay?.switchBindings ?? {}),
      },
      inputMode:
        saved?.overlay?.inputMode === 'xbox' ||
        saved?.overlay?.inputMode === 'dualsense' ||
        saved?.overlay?.inputMode === 'switch'
          ? saved.overlay.inputMode
          : 'keyboard',
      displayToggles: {
        ...DEFAULT_OVERLAY_SETTINGS.displayToggles,
        ...(saved?.overlay?.displayToggles ?? {}),
      },
      hotkeys: {
        ...DEFAULT_OVERLAY_SETTINGS.hotkeys,
        ...(saved?.overlay?.hotkeys ?? {}),
        ...(saved?.overlay?.hotkeys?.toggleActionTracker === 'Alt+G'
          ? { toggleActionTracker: 'Alt+X' }
          : {}),
      },
    },
  };
}

let pendingPersistSnap: PersistedSnapshot | null = null;
let localStorageTimer: ReturnType<typeof setTimeout> | null = null;
let ipcSyncTimer: ReturnType<typeof setTimeout> | null = null;

function flushPendingPersist() {
  if (!pendingPersistSnap) return;
  const snap = pendingPersistSnap;
  pendingPersistSnap = null;
  if (localStorageTimer) {
    clearTimeout(localStorageTimer);
    localStorageTimer = null;
  }
  if (ipcSyncTimer) {
    clearTimeout(ipcSyncTimer);
    ipcSyncTimer = null;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
  } catch {
    // ignore storage quota errors
  }
  window.wuwaOverlay?.syncState(snap);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', flushPendingPersist);
}

function persistState(state: AppState) {
  const snap: PersistedSnapshot = {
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
  pendingPersistSnap = snap;

  // 슬라이더·드래그 중 60FPS JSON 직렬화 및 동기 저장 병목 방지 (종료 시 beforeunload에서 즉시 플러시)
  if (typeof window === 'undefined') {
    return;
  }
  if (ipcSyncTimer) clearTimeout(ipcSyncTimer);
  ipcSyncTimer = setTimeout(() => {
    ipcSyncTimer = null;
    if (pendingPersistSnap) {
      window.wuwaOverlay?.syncState(pendingPersistSnap);
    }
  }, 60);

  if (localStorageTimer) clearTimeout(localStorageTimer);
  localStorageTimer = setTimeout(() => {
    localStorageTimer = null;
    if (!pendingPersistSnap) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pendingPersistSnap));
    } catch {
      // ignore storage quota errors
    }
  }, 240);
}

const initial = buildHydratedState();

// 구버전 localStorage 데이터를 영구 파일(%APPDATA%)에도 최초 1회 동기화해 업데이트 시 유실 방지 (메인 창 전용)
if (
  typeof window !== 'undefined' &&
  !window.location.hash.includes('overlay') &&
  window.wuwaOverlay?.syncState
) {
  const initialSnap: PersistedSnapshot = {
    ...initial,
    savedAt: initial.savedAt ?? Date.now(),
  };
  window.wuwaOverlay.syncState(initialSnap);
}

export const useAppStore = create<AppState>((set, get) => ({
  ...initial,
  activeStepIndex: 0,
  timerRunning: false,
  stepElapsedSec: 0,
  trackerActive: false,
  trackerStepIndex: 0,
  trackerActionIndex: 0,
  trackerHitCount: 0,
  keyHistory: [],

  setResonatorSpec: (name, patch) => {
    set((state) => {
      const current = state.specs[name];
      if (!current) return state;
      const mergedSpec: UserResonatorSpec = { ...current, ...patch };
      // 에코 세트를 변경하고 메인 에코를 별도 지정하지 않았으면 공명자·세트 기준 추천 메인 에코 자동 연동
      if (patch.echoSet !== undefined && patch.mainEcho === undefined) {
        mergedSpec.mainEcho = patch.echoSet
          ? resolveRecommendedMainEcho(RESONATOR_BY_NAME[name], patch.echoSet)
          : '없음 / 일반';
      }
      const erSourceChanged =
        patch.weaponName !== undefined ||
        patch.weaponRank !== undefined ||
        patch.echoSet !== undefined ||
        patch.mainEcho !== undefined ||
        patch.echoOcr !== undefined;
      if (erSourceChanged && patch.erPercent === undefined) {
        mergedSpec.erPercent = computeSpecErBreakdown(mergedSpec).total;
      }
      const nextSpecs = {
        ...state.specs,
        [name]: mergedSpec,
      };
      const nextCustomMembers =
        patch.owned !== undefined
          ? syncCustomMembersWithOwned(state.customPartyMembers, nextSpecs)
          : state.customPartyMembers;
      return {
        specs: nextSpecs,
        customPartyMembers: nextCustomMembers,
      };
    });
    persistState(get());
  },

  toggleOwned: (name) => {
    const cur = get().specs[name];
    if (!cur) return;
    get().setResonatorSpec(name, { owned: !cur.owned });
  },

  selectAllOwned: (names) => {
    set((state) => {
      const targetSet = names ? new Set(names) : null;
      const next: Record<string, UserResonatorSpec> = {};
      for (const [k, v] of Object.entries(state.specs)) {
        next[k] = !targetSet || targetSet.has(k) ? { ...v, owned: true } : v;
      }
      return {
        specs: next,
        customPartyMembers: syncCustomMembersWithOwned(state.customPartyMembers, next),
      };
    });
    persistState(get());
  },

  clearAllOwned: () => {
    set((state) => {
      const next: Record<string, UserResonatorSpec> = {};
      for (const [k, v] of Object.entries(state.specs)) {
        next[k] = { ...v, owned: false, favorite: false };
      }
      return { specs: next };
    });
    persistState(get());
  },

  selectRotation: (rotationId) => {
    set({
      selectedRotationId: rotationId,
      activeGroupId: null,
      activeStepIndex: 0,
      stepElapsedSec: 0,
      timerRunning: false,
    });
    persistState(get());
  },

  selectPartyGroup: (groupId) => {
    set({
      activeGroupId: groupId,
      activeStepIndex: 0,
      stepElapsedSec: 0,
      timerRunning: false,
    });
    persistState(get());
  },

  setGroupSlotMember: (groupId, slot, resonatorName) => {
    set((state) => {
      const prev = state.groupSlotOverrides[groupId] ?? {};
      return {
        activeGroupId: groupId,
        groupSlotOverrides: {
          ...state.groupSlotOverrides,
          [groupId]: {
            ...prev,
            [slot]: resonatorName,
          },
        },
        activeStepIndex: 0,
        stepElapsedSec: 0,
      };
    });
    persistState(get());
  },

  toggleFavoriteGroup: (groupId) => {
    set((state) => {
      const exists = state.favoriteGroupIds.includes(groupId);
      const next = exists
        ? state.favoriteGroupIds.filter((id) => id !== groupId)
        : [groupId, ...state.favoriteGroupIds];
      return { favoriteGroupIds: next };
    });
    persistState(get());
  },

  setCustomPartyMember: (slotIndex, resonatorName) => {
    set((state) => {
      const next: [string, string, string] = [...state.customPartyMembers] as [
        string,
        string,
        string,
      ];
      next[slotIndex] = resonatorName;

      // 현재 자동 조합 사이클을 보고 있다면 드롭다운 변경 즉시 해당 사이클을 실시간 갱신한다
      if (state.activeGroupId === null) {
        const activeCustom = state.customRotations.find(
          (r) => r.id === state.selectedRotationId && r.archetype === '커스텀 3-2-1',
        );
        if (activeCustom) {
          const updated = synthesizeCustomRotation(next);
          const filtered = state.customRotations.filter(
            (r) => r.id !== activeCustom.id && r.id !== updated.id,
          );
          return {
            customPartyMembers: next,
            customRotations: [updated, ...filtered],
            selectedRotationId: updated.id,
            activeStepIndex: 0,
            stepElapsedSec: 0,
          };
        }
      }

      return { customPartyMembers: next };
    });
    persistState(get());
  },

  setCustomPartyMembers: (members) => {
    set({ customPartyMembers: [...members] as [string, string, string] });
    persistState(get());
  },

  upsertCustomRotation: (rotation) => {
    set((state) => {
      const exists = state.customRotations.some((r) => r.id === rotation.id);
      const nextList = exists
        ? state.customRotations.map((r) => (r.id === rotation.id ? rotation : r))
        : [rotation, ...state.customRotations];
      return {
        customRotations: nextList,
        selectedRotationId: rotation.id,
        activeGroupId: null,
      };
    });
    persistState(get());
  },

  deleteCustomRotation: (rotationId) => {
    set((state) => {
      const nextList = state.customRotations.filter((r) => r.id !== rotationId);
      const nextSelected =
        state.selectedRotationId === rotationId
          ? nextList[0]?.id ?? ROTATIONS_DB.partyRotations[0]?.id ?? ''
          : state.selectedRotationId;
      return { customRotations: nextList, selectedRotationId: nextSelected };
    });
    persistState(get());
  },

  purgeUnownedAutoRotations: () => {
    set((state) => {
      const nextList = state.customRotations.filter((rot) => {
        if (rot.archetype !== '커스텀 3-2-1') return true;
        return rot.members.every((m) => state.specs[m]?.owned);
      });
      const stillExists = nextList.some((r) => r.id === state.selectedRotationId);
      const nextSelected = stillExists
        ? state.selectedRotationId
        : nextList[0]?.id ?? ROTATIONS_DB.partyRotations[0]?.id ?? '';
      return {
        customRotations: nextList,
        selectedRotationId: nextSelected,
      };
    });
    persistState(get());
  },

  updateOverlay: (patch) => {
    set((state) => ({
      overlay: { ...state.overlay, ...patch },
    }));
    persistState(get());
  },

  updateOverlayLocal: (patch) => {
    set((state) => ({
      overlay: { ...state.overlay, ...patch },
    }));
  },

  setOverlayLayout: (layout) => get().updateOverlay({ layout }),
  setPhaseDisplayMode: (phaseDisplayMode) => get().updateOverlay({ phaseDisplayMode }),
  setActivePhase: (activePhase) => {
    set((state) => ({
      overlay: { ...state.overlay, activePhase },
      activeStepIndex: 0,
      stepElapsedSec: 0,
    }));
    persistState(get());
  },
  toggleActivePhase: () => {
    const cur = get().overlay.activePhase;
    get().setActivePhase(cur === 'opening' ? 'loop' : 'opening');
  },
  setProgressMode: (progressMode) => {
    set((state) => ({
      overlay: { ...state.overlay, progressMode },
      timerRunning: false,
      stepElapsedSec: 0,
    }));
    persistState(get());
  },
  setInputMode: (inputMode) => {
    get().updateOverlay({ inputMode });
  },
  setActionDisplayMode: (actionDisplayMode) => {
    get().updateOverlay({ actionDisplayMode });
  },
  setKeyBinding: (key, value) => {
    set((state) => ({
      overlay: {
        ...state.overlay,
        keyBindings: {
          ...state.overlay.keyBindings,
          [key]: value.slice(0, 6),
        },
      },
    }));
    persistState(get());
  },
  swapLiberationAndEchoKeys: () => {
    const cur = get().overlay.keyBindings;
    set((state) => ({
      overlay: {
        ...state.overlay,
        keyBindings: {
          ...cur,
          liberation: cur.echo,
          echo: cur.liberation,
        },
      },
    }));
    persistState(get());
  },
  resetKeyBindings: () => {
    set((state) => ({
      overlay: {
        ...state.overlay,
        keyBindings: { ...DEFAULT_KEY_BINDINGS },
      },
    }));
    persistState(get());
  },
  setGamepadBinding: (key, value) => {
    set((state) => {
      if (state.overlay.inputMode === 'dualsense') {
        return {
          overlay: {
            ...state.overlay,
            dualsenseBindings: {
              ...DEFAULT_DUALSENSE_BINDINGS,
              ...(state.overlay.dualsenseBindings ?? {}),
              [key]: value.slice(0, 8),
            },
          },
        };
      }
      if (state.overlay.inputMode === 'switch') {
        return {
          overlay: {
            ...state.overlay,
            switchBindings: {
              ...DEFAULT_SWITCH_BINDINGS,
              ...(state.overlay.switchBindings ?? {}),
              [key]: value.slice(0, 8),
            },
          },
        };
      }
      return {
        overlay: {
          ...state.overlay,
          gamepadBindings: {
            ...DEFAULT_XBOX_BINDINGS,
            ...(state.overlay.gamepadBindings ?? {}),
            [key]: value.slice(0, 8),
          },
        },
      };
    });
    persistState(get());
  },
  resetGamepadBindings: () => {
    set((state) =>
      state.overlay.inputMode === 'dualsense'
        ? {
            overlay: {
              ...state.overlay,
              dualsenseBindings: { ...DEFAULT_DUALSENSE_BINDINGS },
            },
          }
        : state.overlay.inputMode === 'switch'
          ? {
              overlay: {
                ...state.overlay,
                switchBindings: { ...DEFAULT_SWITCH_BINDINGS },
              },
            }
          : {
              overlay: {
                ...state.overlay,
                gamepadBindings: { ...DEFAULT_XBOX_BINDINGS },
              },
            },
    );
    persistState(get());
  },
  applyXboxDpadPreset: (preset) => {
    const slots =
      preset === 'left-up-right'
        ? { slot1: '←', slot2: '↑', slot3: '→' }
        : { slot1: '↑', slot2: '→', slot3: '↓' };
    set((state) =>
      state.overlay.inputMode === 'dualsense'
        ? {
            overlay: {
              ...state.overlay,
              dualsenseBindings: {
                ...DEFAULT_DUALSENSE_BINDINGS,
                ...(state.overlay.dualsenseBindings ?? {}),
                ...slots,
              },
            },
          }
        : state.overlay.inputMode === 'switch'
          ? {
              overlay: {
                ...state.overlay,
                switchBindings: {
                  ...DEFAULT_SWITCH_BINDINGS,
                  ...(state.overlay.switchBindings ?? {}),
                  ...slots,
                },
              },
            }
          : {
              overlay: {
                ...state.overlay,
                gamepadBindings: {
                  ...DEFAULT_XBOX_BINDINGS,
                  ...(state.overlay.gamepadBindings ?? {}),
                  ...slots,
                },
              },
            },
    );
    persistState(get());
  },
  toggleDisplayOption: (key) => {
    set((state) => ({
      overlay: {
        ...state.overlay,
        displayToggles: {
          ...state.overlay.displayToggles,
          [key]: !state.overlay.displayToggles[key],
        },
      },
    }));
    persistState(get());
  },
  setHotkey: (key, value) => {
    set((state) => ({
      overlay: {
        ...state.overlay,
        hotkeys: {
          ...state.overlay.hotkeys,
          [key]: value,
        },
      },
    }));
    persistState(get());
  },

  setActiveStepIndex: (idx) => set({ activeStepIndex: Math.max(0, idx), stepElapsedSec: 0 }),
  stepNext: (totalSteps) => {
    if (totalSteps <= 0) return;
    set((state) => ({
      activeStepIndex: (state.activeStepIndex + 1) % totalSteps,
      stepElapsedSec: 0,
    }));
  },
  stepPrev: (totalSteps) => {
    if (totalSteps <= 0) return;
    set((state) => ({
      activeStepIndex: (state.activeStepIndex - 1 + totalSteps) % totalSteps,
      stepElapsedSec: 0,
    }));
  },
  toggleTimer: () => set((state) => ({ timerRunning: !state.timerRunning })),
  tickTimer: (deltaSec, stepDurations) => {
    const state = get();
    if (!state.timerRunning || stepDurations.length === 0) return;
    const curIdx = state.activeStepIndex % stepDurations.length;
    const targetDur = Math.max(1, stepDurations[curIdx] || 4);
    const nextElapsed = state.stepElapsedSec + deltaSec;
    if (nextElapsed >= targetDur) {
      set({
        activeStepIndex: (curIdx + 1) % stepDurations.length,
        stepElapsedSec: 0,
      });
    } else {
      set({ stepElapsedSec: nextElapsed });
    }
  },
  resetPlayback: () =>
    set({
      activeStepIndex: 0,
      stepElapsedSec: 0,
      timerRunning: false,
      trackerStepIndex: 0,
      trackerActionIndex: 0,
      trackerHitCount: 0,
      keyHistory: [],
    }),

  setTrackerActive: (active) =>
    set((state) => {
      if (state.trackerActive === active) return state;
      return {
        trackerActive: active,
        trackerStepIndex: 0,
        trackerActionIndex: 0,
        trackerHitCount: 0,
      };
    }),

  toggleActionTracker: () =>
    set((state) => {
      if (!state.overlay.actionTrackerEnabled) {
        return { trackerActive: false };
      }
      const next = !state.trackerActive;
      return {
        trackerActive: next,
        trackerStepIndex: 0,
        trackerActionIndex: 0,
        trackerHitCount: 0,
      };
    }),

  resetActionTracker: () =>
    set({
      trackerStepIndex: 0,
      trackerActionIndex: 0,
      trackerHitCount: 0,
    }),

  applyTrackerKeySignal: (signal, orderedSteps, hasDistinctOpening) => {
    const state = get();
    if (!state.overlay.actionTrackerEnabled || !state.trackerActive) return;
    const mode = state.overlay.inputMode ?? 'keyboard';
    const activePad = getActiveGamepadBindings(
      mode,
      state.overlay.gamepadBindings,
      state.overlay.dualsenseBindings,
      state.overlay.switchBindings,
    );
    const res = processTrackerKeyInput(
      {
        stepIndex: state.trackerStepIndex,
        actionIndex: state.trackerActionIndex,
        hitCount: state.trackerHitCount,
      },
      signal,
      orderedSteps,
      state.overlay.keyBindings,
      mode,
      activePad,
    );
    if (!res.matched) return;
    if (res.completedCycle && hasDistinctOpening && state.overlay.activePhase === 'opening') {
      set({
        overlay: { ...state.overlay, activePhase: 'loop' },
        trackerStepIndex: 0,
        trackerActionIndex: 0,
        trackerHitCount: 0,
      });
      persistState(get());
      return;
    }
    set({
      trackerStepIndex: res.nextState.stepIndex,
      trackerActionIndex: res.nextState.actionIndex,
      trackerHitCount: res.nextState.hitCount,
    });
  },

  stepTrackerManual: (delta, orderedSteps) => {
    const state = get();
    if (!state.overlay.actionTrackerEnabled || !state.trackerActive) return;
    const next = stepTrackerManually(
      {
        stepIndex: state.trackerStepIndex,
        actionIndex: state.trackerActionIndex,
        hitCount: state.trackerHitCount,
      },
      delta,
      orderedSteps,
    );
    set({
      trackerStepIndex: next.stepIndex,
      trackerActionIndex: next.actionIndex,
      trackerHitCount: next.hitCount,
    });
  },

  recordKeyHistorySignal: (signal) => {
    const state = get();
    if (!state.overlay.keyHistoryEnabled) return;
    const mode = state.overlay.inputMode ?? 'keyboard';
    const activePad = getActiveGamepadBindings(
      mode,
      state.overlay.gamepadBindings,
      state.overlay.dualsenseBindings,
      state.overlay.switchBindings,
    );
    const nextHistory = appendKeyHistory(
      state.keyHistory,
      signal,
      state.overlay.keyBindings,
      mode,
      activePad,
      Date.now(),
      40,
      state.overlay.actionDisplayMode,
    );
    set({ keyHistory: nextHistory });
  },

  clearKeyHistory: () => set({ keyHistory: [] }),

  hydrateSnapshot: (snapshot) => {
    set((state) => {
      const nextSpecs = { ...state.specs };
      if (snapshot.specs) {
        for (const [k, v] of Object.entries(snapshot.specs)) {
          if (nextSpecs[k]) {
            const merged = { ...nextSpecs[k], ...v };
            if (merged.echoSet) {
              const normEcho = normalizeEchoSetName(merged.echoSet);
              if (normEcho) merged.echoSet = normEcho;
            }
            if (merged.weaponName) {
              const normWeapon = normalizeWeaponName(merged.weaponName);
              if (normWeapon) merged.weaponName = normWeapon;
            }
            nextSpecs[k] = merged;
          }
        }
      }
      const nextCustomMembers = syncCustomMembersWithOwned(
        snapshot.customPartyMembers ?? state.customPartyMembers,
        nextSpecs,
      );
      return {
        specs: nextSpecs,
        customRotations: snapshot.customRotations ?? state.customRotations,
        selectedRotationId: snapshot.selectedRotationId ?? state.selectedRotationId,
        activeGroupId:
          snapshot.activeGroupId !== undefined ? snapshot.activeGroupId : state.activeGroupId,
        groupSlotOverrides: snapshot.groupSlotOverrides ?? state.groupSlotOverrides,
        favoriteGroupIds: Array.isArray(snapshot.favoriteGroupIds)
          ? snapshot.favoriteGroupIds
          : state.favoriteGroupIds,
        customPartyMembers: nextCustomMembers,
        overlay: snapshot.overlay
          ? {
              ...state.overlay,
              ...snapshot.overlay,
              keyBindings: {
                ...state.overlay.keyBindings,
                ...(snapshot.overlay.keyBindings ?? {}),
              },
              gamepadBindings: {
                ...DEFAULT_XBOX_BINDINGS,
                ...(state.overlay.gamepadBindings ?? {}),
                ...(snapshot.overlay.gamepadBindings ?? {}),
              },
              dualsenseBindings: {
                ...DEFAULT_DUALSENSE_BINDINGS,
                ...(state.overlay.dualsenseBindings ?? {}),
                ...(snapshot.overlay.dualsenseBindings ?? {}),
              },
              switchBindings: {
                ...DEFAULT_SWITCH_BINDINGS,
                ...(state.overlay.switchBindings ?? {}),
                ...(snapshot.overlay.switchBindings ?? {}),
              },
              displayToggles: {
                ...state.overlay.displayToggles,
                ...(snapshot.overlay.displayToggles ?? {}),
              },
              hotkeys: {
                ...state.overlay.hotkeys,
                ...(snapshot.overlay.hotkeys ?? {}),
              },
            }
          : state.overlay,
      };
    });
  },

  exportSnapshotJson: () => {
    const s = get();
    return JSON.stringify(
      {
        version: 'wuwa-cycle-guide-v1',
        exportedAt: new Date().toISOString(),
        specs: s.specs,
        customRotations: s.customRotations,
        selectedRotationId: s.selectedRotationId,
        activeGroupId: s.activeGroupId,
        groupSlotOverrides: s.groupSlotOverrides,
        favoriteGroupIds: s.favoriteGroupIds,
        customPartyMembers: s.customPartyMembers,
        overlay: s.overlay,
      },
      null,
      2,
    );
  },

  importSnapshotJson: (jsonText) => {
    try {
      const parsed = JSON.parse(jsonText) as Partial<PersistedSnapshot>;
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, error: '유효한 JSON 객체가 아닙니다.' };
      }
      const liveVisible = get().overlay.visible;
      const liveLocked = get().overlay.locked;
      get().hydrateSnapshot({
        ...parsed,
        overlay: parsed.overlay
          ? { ...parsed.overlay, visible: liveVisible, locked: liveLocked }
          : undefined,
      });
      persistState(get());
      return { ok: true };
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : 'JSON 파싱에 실패했습니다.',
      };
    }
  },
}));
