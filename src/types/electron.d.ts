import type { OverlaySettings, PersistedSnapshot } from '../store/useAppStore';

export type OverlayCommand =
  | { type: 'toggle-phase' }
  | { type: 'next-step' }
  | { type: 'prev-step' }
  | { type: 'toggle-timer' }
  | { type: 'reset-cycle' }
  | { type: 'lock-changed'; locked: boolean }
  | { type: 'visibility-changed'; visible: boolean }
  | { type: 'bounds-changed'; width: number; height: number }
  | { type: 'resize-updated'; width: number; height: number; scale: number }
  | { type: 'fit-to-content' };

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
  requestInitialState: () => Promise<PersistedSnapshot | null>;
  updateHotkeys: (overlay: OverlaySettings) => Promise<{ ok: boolean; failed: string[] }>;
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
  interface Window {
    wuwaOverlay?: WuWaOverlayAPI;
  }
}
