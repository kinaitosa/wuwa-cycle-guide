import type { OverlaySettings, PersistedSnapshot } from '../store/useAppStore';

export type OverlayCommand =
  | { type: 'toggle-phase' }
  | { type: 'next-step' }
  | { type: 'prev-step' }
  | { type: 'toggle-timer' }
  | { type: 'reset-cycle' }
  | { type: 'toggle-action-tracker' }
  | { type: 'tracker-state-changed'; active: boolean }
  | { type: 'tracker-key'; code: string; kind: 'press' | 'hold' }
  | { type: 'lock-changed'; locked: boolean }
  | { type: 'visibility-changed'; visible: boolean }
  | { type: 'bounds-changed'; width: number; height: number }
  | { type: 'resize-updated'; width: number; height: number; scale: number }
  | { type: 'fit-to-content' };

export interface AppRuntimeInfo {
  version: string;
  isPackaged: boolean;
  isPortableRuntime: boolean;
  portableExePath: string | null;
  isElevated?: boolean;
  userDataPath: string;
  repoUrl: string;
}

export interface UpdateCheckResult {
  status: 'available' | 'up-to-date' | 'error';
  currentVersion: string;
  latestVersion: string;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  releaseUrl: string;
  assetName: string | null;
  assetUrl: string | null;
  assetSize: number;
  isPortableRuntime: boolean;
  portableExePath: string | null;
  error?: string;
}

export interface UpdateProgressEvent {
  stage: 'downloading' | 'verifying' | 'applying' | 'ready-manual' | 'error';
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  message: string;
  savedPath?: string;
}

export interface UpdateApplyResult {
  ok: boolean;
  mode?: 'auto-relaunch' | 'manual-launch';
  savedPath?: string;
  backupDir?: string | null;
  error?: string;
}

export interface WuWaOverlayAPI {
  isElectron: boolean;
  openOverlay: () => Promise<void>;
  closeOverlay: () => Promise<void>;
  setOverlayLocked: (locked: boolean) => Promise<void>;
  setOverlayMousePassthrough: (ignore: boolean) => void;
  setOverlayBounds: (width: number, height: number) => Promise<void>;
  setOverlayMinSize: (
    minWidth: number,
    minHeight: number,
    fitHeightToMin?: boolean,
  ) => Promise<{ minWidth: number; minHeight: number }>;
  fitOverlayToContent: () => Promise<void>;
  startOverlayDrag: () => void;
  updateOverlayDrag: () => void;
  endOverlayDrag: () => void;
  startOverlayResize: (payload: {
    mode: 'right' | 'bottom' | 'corner';
    startScale: number;
    startCardHeight: number;
    layout: string;
  }) => void;
  updateOverlayResize: () => void;
  endOverlayResize: () => void;
  syncState: (snapshot: PersistedSnapshot) => void;
  loadPersistedStateSync: () => { savedAt: number; snapshot: Partial<PersistedSnapshot> } | null;
  requestInitialState: () => Promise<PersistedSnapshot | null>;
  getAppInfo: () => Promise<AppRuntimeInfo>;
  relaunchAsAdmin: () => Promise<{ ok: boolean; error?: string }>;
  openUserDataFolder: () => Promise<boolean>;
  checkForUpdate: () => Promise<UpdateCheckResult>;
  downloadAndApplyUpdate: (payload: {
    assetUrl: string;
    assetName: string;
    latestVersion: string;
    assetSize?: number;
    snapshot?: PersistedSnapshot;
  }) => Promise<UpdateApplyResult>;
  launchDownloadedUpdate: (filePath: string, openFolderOnly?: boolean) => Promise<boolean>;
  onUpdateProgress: (cb: (progress: UpdateProgressEvent) => void) => () => void;
  updateHotkeys: (overlay: OverlaySettings) => Promise<{ ok: boolean; failed: string[] }>;
  setKeyTrackerActive: (active: boolean, watchedKeys?: string[]) => Promise<boolean>;
  setKeyHistoryEnabled: (enabled: boolean, watchedKeys?: string[]) => Promise<boolean>;
  onStateSync: (cb: (snapshot: PersistedSnapshot) => void) => () => void;
  onOverlayCommand: (cb: (cmd: OverlayCommand) => void) => () => void;
  saveProfileDialog: (jsonText: string) => Promise<{ saved: boolean; filePath: string | null }>;
  openProfileDialog: () => Promise<{ text: string; name: string } | null>;
  saveCycleDialog: (
    jsonText: string,
    suggestedName?: string,
  ) => Promise<{ saved: boolean; filePath: string | null }>;
  openCycleDialog: () => Promise<{ text: string; name: string } | null>;
  openExternalUrl: (url: string) => Promise<boolean>;
  ocrImageDataUrl: (dataUrl: string) => Promise<{
    ok: boolean;
    error?: string;
    lines: Array<{
      text: string;
      x: number;
      y: number;
      words?: Array<{ text: string; x: number; y: number; w: number; h: number }>;
    }>;
  }>;
}

declare global {
  const __APP_VERSION__: string;
  interface Window {
    wuwaOverlay?: WuWaOverlayAPI;
  }
}
