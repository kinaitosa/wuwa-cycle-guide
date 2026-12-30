const { app, BrowserWindow, dialog, globalShortcut, ipcMain, screen, shell } = require('electron');
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const GITHUB_OWNER = 'kinaitosa';
const GITHUB_REPO = 'wuwa-cycle-guide';
const GITHUB_REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
let updateInProgress = false;

let mainWindow = null;
let overlayWindow = null;
let latestSnapshot = null;
let currentOverlayLocked = false;
let dragState = null;
let resizeState = null;
let currentOverlayMinBounds = {
  minWidth: 440,
  minHeight: 220,
};
let currentOverlaySettings = {
  width: 560,
  height: 270,
  enableSingleKeyPhaseHotkey: true,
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
let keyTrackerProc = null;
let keyTrackerWatchedSig = '';
let currentTrackerActive = false;
let cachedIsElevated = null;

function isRunningElevated() {
  if (cachedIsElevated !== null) return cachedIsElevated;
  try {
    const { execFileSync } = require('node:child_process');
    execFileSync('net.exe', ['session'], { stdio: 'ignore', windowsHide: true, timeout: 2000 });
    cachedIsElevated = true;
  } catch {
    cachedIsElevated = false;
  }
  return cachedIsElevated;
}

function getBoundsFilePath() {
  return path.join(app.getPath('userData'), 'overlay-bounds.json');
}

function getUserStateFilePath() {
  return path.join(app.getPath('userData'), 'wuwa-user-state.json');
}

function loadPersistedUserState() {
  try {
    const filePath = getUserStateFilePath();
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      if (parsed.snapshot && typeof parsed.snapshot === 'object') {
        return {
          savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : 0,
          snapshot: parsed.snapshot,
        };
      }
      if (parsed.specs && typeof parsed.specs === 'object') {
        return {
          savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : 0,
          snapshot: parsed,
        };
      }
    }
  } catch {
    // ignore corrupt or missing file
  }
  return null;
}

function savePersistedUserState(snapshot, savedAt = Date.now()) {
  if (!snapshot || typeof snapshot !== 'object') return false;
  try {
    const userDataDir = app.getPath('userData');
    fs.mkdirSync(userDataDir, { recursive: true });
    const filePath = getUserStateFilePath();
    const tmpPath = `${filePath}.tmp`;
    const payload = JSON.stringify({ savedAt, snapshot }, null, 2);
    fs.writeFileSync(tmpPath, payload, 'utf-8');
    try {
      fs.renameSync(tmpPath, filePath);
    } catch {
      fs.writeFileSync(filePath, payload, 'utf-8');
      fs.promises.unlink(tmpPath).catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

function parseSemverCjs(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0];
  const parts = cleaned.split('.').map((p) => {
    const n = Number.parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function compareSemverCjs(a, b) {
  const pa = parseSemverCjs(a);
  const pb = parseSemverCjs(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

function getPortableExeInfo() {
  const envFile = process.env.PORTABLE_EXECUTABLE_FILE;
  if (envFile && typeof envFile === 'string' && fs.existsSync(envFile)) {
    return {
      isPortableRuntime: true,
      portableExePath: envFile,
      portableDir: path.dirname(envFile),
    };
  }
  return {
    isPortableRuntime: false,
    portableExePath: null,
    portableDir: null,
  };
}

function sendUpdateProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('wuwa:update-progress', payload);
  }
}

function requestWithRedirects(urlStr, headers, maxRedirects = 5, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const targetUrl = new URL(urlStr);
    const lib = targetUrl.protocol === 'http:' ? http : https;
    const req = lib.get(
      targetUrl,
      {
        headers: {
          'User-Agent': `WuWa-Cycle-Guide/${app.getVersion()}`,
          ...headers,
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        if (
          status >= 300 &&
          status < 400 &&
          res.headers.location &&
          maxRedirects > 0
        ) {
          res.resume();
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          requestWithRedirects(nextUrl, headers, maxRedirects - 1, timeoutMs)
            .then(resolve)
            .catch(reject);
          return;
        }
        resolve(res);
      },
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('네트워크 요청 시간이 초과되었습니다.'));
    });
    req.on('error', reject);
  });
}

async function fetchJsonWithRedirects(urlStr) {
  const res = await requestWithRedirects(
    urlStr,
    {
      Accept: 'application/vnd.github+json',
      'Cache-Control': 'no-cache',
    },
    5,
    12000,
  );
  const status = res.statusCode || 0;
  const chunks = [];
  for await (const chunk of res) {
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks).toString('utf-8');
  if (status < 200 || status >= 300) {
    throw new Error(`GitHub API 응답 오류 (HTTP ${status})`);
  }
  return JSON.parse(body);
}

async function downloadFileWithProgress(urlStr, destPath, onProgress) {
  const res = await requestWithRedirects(
    urlStr,
    { Accept: 'application/octet-stream' },
    6,
    60000,
  );
  const status = res.statusCode || 0;
  if (status < 200 || status >= 300) {
    res.resume();
    throw new Error(`다운로드 실패 (HTTP ${status})`);
  }
  const totalBytes = Number(res.headers['content-length']) || 0;
  let downloadedBytes = 0;
  let lastEmit = 0;

  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    res.on('data', (chunk) => {
      downloadedBytes += chunk.length;
      const now = Date.now();
      if (now - lastEmit >= 120 || (totalBytes > 0 && downloadedBytes >= totalBytes)) {
        lastEmit = now;
        const percent =
          totalBytes > 0
            ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
            : 0;
        onProgress({ downloadedBytes, totalBytes, percent });
      }
    });
    res.on('error', (err) => {
      out.destroy();
      reject(err);
    });
    out.on('error', (err) => {
      res.destroy();
      reject(err);
    });
    out.on('finish', () => {
      out.close(() => resolve());
    });
    res.pipe(out);
  });

  const stat = await fs.promises.stat(destPath);
  if (stat.size < 1024 * 1024) {
    throw new Error('다운로드된 실행 파일 크기가 비정상적으로 작습니다.');
  }
  if (totalBytes > 0 && stat.size !== totalBytes) {
    throw new Error('다운로드가 완전히 끝나지 않았습니다. 다시 시도해 주세요.');
  }
  return { size: stat.size, totalBytes };
}

/**
 * 저장된 오버레이 좌표가 현재 연결된 모니터 작업 영역 바깥으로 벗어난 경우
 * (예: 서브 모니터 분리/해상도 변경) 주 모니터 좌측 상단 안전 위치로 자동 복구한다.
 */
function clampBoundsToVisibleDisplay(bounds) {
  try {
    const displays = screen.getAllDisplays();
    const w = Math.max(currentOverlayMinBounds.minWidth, Math.round(bounds.width || 560));
    const h = Math.max(currentOverlayMinBounds.minHeight, Math.round(bounds.height || 270));
    const x = Math.round(bounds.x ?? 40);
    const y = Math.round(bounds.y ?? 40);

    const isVisibleOnAny = displays.some((d) => {
      const wa = d.workArea;
      const overlapX = Math.min(x + w, wa.x + wa.width) - Math.max(x, wa.x);
      const overlapY = Math.min(y + h, wa.y + wa.height) - Math.max(y, wa.y);
      return overlapX >= 80 && overlapY >= 60;
    });

    if (isVisibleOnAny) {
      return { x, y, width: w, height: h };
    }
    const primary = screen.getPrimaryDisplay().workArea;
    return {
      x: primary.x + 40,
      y: primary.y + 40,
      width: Math.min(w, primary.width - 80),
      height: Math.min(h, primary.height - 80),
    };
  } catch {
    return bounds;
  }
}

function loadSavedBounds() {
  try {
    const raw = fs.readFileSync(getBoundsFilePath(), 'utf-8');
    const parsed = JSON.parse(raw);
    if (
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number'
    ) {
      return parsed;
    }
  } catch {
    // ignore first run
  }
  return { x: 40, y: 40, width: 560, height: 270 };
}

function saveBounds(bounds) {
  try {
    fs.writeFileSync(getBoundsFilePath(), JSON.stringify(bounds, null, 2), 'utf-8');
  } catch {
    // ignore write error
  }
}

function broadcastCommand(cmd) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('wuwa:overlay-command', cmd);
  }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('wuwa:overlay-command', cmd);
  }
}

function loadWindowTarget(win, isOverlay) {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    win.loadURL(isOverlay ? `${devUrl}#overlay` : devUrl);
  } else {
    const fileUrl = pathToFileURL(path.join(__dirname, '../dist/index.html')).href;
    win.loadURL(isOverlay ? `${fileUrl}#overlay` : fileUrl);
  }
}

function createMainWindow() {
  const iconPath = path.join(__dirname, '../build/icon.ico');
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1080,
    minHeight: 680,
    title: 'WuWa Cycle Guide — 명조 사이클 가이드 & 오버레이',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#090c14',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  loadWindowTarget(mainWindow, false);

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.close();
    }
  });
}

let hotkeyRegisterTimer = null;

function scheduleRegisterGlobalHotkeys() {
  if (hotkeyRegisterTimer) {
    clearTimeout(hotkeyRegisterTimer);
  }
  hotkeyRegisterTimer = setTimeout(() => {
    hotkeyRegisterTimer = null;
    try {
      registerGlobalHotkeys();
    } catch {
      // ignore shortcut re-registration error
    }
  }, 40);
}

function createOrShowOverlay() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.showInactive();
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    scheduleRegisterGlobalHotkeys();
    broadcastCommand({ type: 'visibility-changed', visible: true });
    return;
  }

  const saved = loadSavedBounds();
  const safeBounds = clampBoundsToVisibleDisplay({
    x: saved.x,
    y: saved.y,
    width: Math.max(
      currentOverlayMinBounds.minWidth,
      currentOverlaySettings.width || saved.width || 560,
    ),
    height: Math.max(
      currentOverlayMinBounds.minHeight,
      currentOverlaySettings.height || saved.height || 270,
    ),
  });

  overlayWindow = new BrowserWindow({
    x: safeBounds.x,
    y: safeBounds.y,
    width: safeBounds.width,
    height: safeBounds.height,
    minWidth: currentOverlayMinBounds.minWidth,
    minHeight: currentOverlayMinBounds.minHeight,
    frame: false,
    transparent: true,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    hasShadow: false,
    focusable: true,
    title: 'WuWa Cycle Overlay HUD',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  applyOverlayLock(currentOverlayLocked);
  loadWindowTarget(overlayWindow, true);

  overlayWindow.on('resized', () => {
    if (resizeState || !overlayWindow || overlayWindow.isDestroyed()) return;
    const b = overlayWindow.getBounds();
    saveBounds(b);
    currentOverlaySettings.width = b.width;
    currentOverlaySettings.height = b.height;
    broadcastCommand({ type: 'bounds-changed', width: b.width, height: b.height });
  });

  overlayWindow.on('moved', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    saveBounds(overlayWindow.getBounds());
  });

  overlayWindow.on('closed', () => {
    currentTrackerActive = false;
    stopKeyTrackerWorker();
    overlayWindow = null;
    scheduleRegisterGlobalHotkeys();
    broadcastCommand({ type: 'tracker-state-changed', active: false });
    broadcastCommand({ type: 'visibility-changed', visible: false });
  });

  scheduleRegisterGlobalHotkeys();
  broadcastCommand({ type: 'visibility-changed', visible: true });
}

function hideOverlay() {
  currentTrackerActive = false;
  stopKeyTrackerWorker();
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.hide();
  }
  scheduleRegisterGlobalHotkeys();
  broadcastCommand({ type: 'tracker-state-changed', active: false });
  broadcastCommand({ type: 'visibility-changed', visible: false });
}

function applyOverlayLock(locked) {
  currentOverlayLocked = Boolean(locked);
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.setIgnoreMouseEvents(currentOverlayLocked, { forward: true });
    overlayWindow.setResizable(!currentOverlayLocked);
  }
  broadcastCommand({ type: 'lock-changed', locked: currentOverlayLocked });
}

function isOverlayCurrentlyVisible() {
  return Boolean(overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible());
}

function registerGlobalHotkeys() {
  globalShortcut.unregisterAll();
  const hk = currentOverlaySettings.hotkeys || {};
  const failed = [];

  const bind = (acc, fn) => {
    if (!acc || typeof acc !== 'string' || !acc.trim()) return;
    try {
      const ok = globalShortcut.register(acc.trim(), () => {
        try {
          fn();
        } catch {
          // prevent uncaught exception dialog inside global shortcut callback
        }
      });
      if (!ok) failed.push(acc);
    } catch {
      failed.push(acc);
    }
  };

  bind(hk.toggleVisible, () => {
    if (isOverlayCurrentlyVisible()) {
      hideOverlay();
    } else {
      createOrShowOverlay();
    }
  });

  bind(hk.toggleLock, () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      applyOverlayLock(!currentOverlayLocked);
    }
  });

  bind(hk.toggleActionTracker || 'Alt+X', () => {
    if (isOverlayCurrentlyVisible()) {
      const next = !currentTrackerActive;
      currentTrackerActive = next;
      if (next) {
        const kb = currentOverlaySettings.keyBindings || {};
        startKeyTrackerWorker(['1', '2', '3', kb.skill || 'E', kb.liberation || 'R', kb.echo || 'Q', kb.tuneBreak || 'F']);
      } else {
        stopKeyTrackerWorker();
      }
      broadcastCommand({ type: 'tracker-state-changed', active: next });
    }
  });

  bind(hk.nextStep, () => {
    if (isOverlayCurrentlyVisible()) broadcastCommand({ type: 'next-step' });
  });

  bind(hk.prevStep, () => {
    if (isOverlayCurrentlyVisible()) broadcastCommand({ type: 'prev-step' });
  });

  bind(hk.toggleTimer, () => {
    if (isOverlayCurrentlyVisible()) broadcastCommand({ type: 'toggle-timer' });
  });

  bind(hk.resetCycle, () => {
    if (isOverlayCurrentlyVisible()) broadcastCommand({ type: 'reset-cycle' });
  });

  // Register single key (e.g. "5") ONLY while overlay is visible so general typing is never hijacked
  const phaseKey = (hk.togglePhase || '5').trim();
  const isSingleKey = !phaseKey.includes('+');
  if (
    phaseKey &&
    (!isSingleKey ||
      (currentOverlaySettings.enableSingleKeyPhaseHotkey && isOverlayCurrentlyVisible()))
  ) {
    bind(phaseKey, () => {
      if (isOverlayCurrentlyVisible()) {
        broadcastCommand({ type: 'toggle-phase' });
      }
    });
  }

  return { ok: failed.length === 0, failed };
}

// IPC Handlers
ipcMain.handle('wuwa:open-overlay', () => {
  createOrShowOverlay();
});

ipcMain.handle('wuwa:close-overlay', () => {
  hideOverlay();
});

ipcMain.handle('wuwa:set-overlay-locked', (_event, locked) => {
  applyOverlayLock(locked);
});

// 잠금 상태에서도 '잠금' 버튼 위에 마우스를 올리면 클릭해 해제할 수 있도록 일시적으로 클릭 투과만 토글
ipcMain.on('wuwa:set-overlay-passthrough', (_event, ignore) => {
  if (!currentOverlayLocked || !overlayWindow || overlayWindow.isDestroyed()) return;
  overlayWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
});

ipcMain.handle('wuwa:set-overlay-bounds', (_event, width, height) => {
  const clampedW = Math.max(currentOverlayMinBounds.minWidth, Math.round(width));
  const clampedH = Math.max(currentOverlayMinBounds.minHeight, Math.round(height));
  currentOverlaySettings.width = clampedW;
  currentOverlaySettings.height = clampedH;
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    const cur = overlayWindow.getBounds();
    // 좌측 최상단 (cur.x, cur.y)을 고정 기준으로 우측·하단으로만 크기 조절
    const next = { x: cur.x, y: cur.y, width: clampedW, height: clampedH };
    overlayWindow.setBounds(next);
    saveBounds(next);
    broadcastCommand({ type: 'bounds-changed', width: next.width, height: next.height });
  }
});

ipcMain.handle('wuwa:set-overlay-min-size', (_event, minWidth, minHeight, fitHeightToMin = false) => {
  const minW = Math.max(300, Math.round(Number(minWidth) || 440));
  const minH = Math.max(110, Math.min(960, Math.round(Number(minHeight) || 220)));
  currentOverlayMinBounds = { minWidth: minW, minHeight: minH };

  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.setMinimumSize(minW, minH);
    const cur = overlayWindow.getBounds();
    const targetW = Math.max(cur.width, minW);
    const targetH = fitHeightToMin ? minH : Math.max(cur.height, minH);
    if (targetW !== cur.width || targetH !== cur.height) {
      // 좌측 최상단 (cur.x, cur.y)을 고정한 채 잘리지 않도록 최소 크기로 보정
      const next = { x: cur.x, y: cur.y, width: targetW, height: targetH };
      overlayWindow.setBounds(next);
      saveBounds(next);
      currentOverlaySettings.width = next.width;
      currentOverlaySettings.height = next.height;
      broadcastCommand({ type: 'bounds-changed', width: next.width, height: next.height });
    }
  }
  return currentOverlayMinBounds;
});

ipcMain.handle('wuwa:fit-overlay-to-content', () => {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('wuwa:overlay-command', { type: 'fit-to-content' });
  }
});

// 보이는 카드 영역과 1:1 일치하는 포인터 기반 오버레이 드래그 (DPI 독립 DIP 좌표)
ipcMain.on('wuwa:start-overlay-drag', () => {
  if (currentOverlayLocked || !overlayWindow || overlayWindow.isDestroyed()) {
    dragState = null;
    return;
  }
  dragState = {
    startCursor: screen.getCursorScreenPoint(),
    startBounds: overlayWindow.getBounds(),
  };
});

ipcMain.on('wuwa:update-overlay-drag', () => {
  if (!dragState || currentOverlayLocked || !overlayWindow || overlayWindow.isDestroyed()) {
    return;
  }
  const cur = screen.getCursorScreenPoint();
  const nextX = Math.round(dragState.startBounds.x + (cur.x - dragState.startCursor.x));
  const nextY = Math.round(dragState.startBounds.y + (cur.y - dragState.startCursor.y));
  overlayWindow.setBounds({
    x: nextX,
    y: nextY,
    width: dragState.startBounds.width,
    height: dragState.startBounds.height,
  });
});

ipcMain.on('wuwa:end-overlay-drag', () => {
  if (dragState && overlayWindow && !overlayWindow.isDestroyed()) {
    saveBounds(overlayWindow.getBounds());
  }
  dragState = null;
});

function getBaseMinWidthForLayout(layout, scale) {
  const safeScale = Math.max(0.6, Math.min(1.5, Number.isFinite(scale) ? scale : 1));
  const raw = layout === 'horizontal-bar' ? 560 : layout === 'mini-line' ? 360 : 440;
  return Math.max(300, Math.round(raw * safeScale));
}

// 카드 우측·하단·우하단 모서리 포인터 기반 리사이즈 (투명 영역 데드존 없이 가로/세로 모두 자유 조절)
ipcMain.on('wuwa:start-overlay-resize', (_event, payload) => {
  if (currentOverlayLocked || !overlayWindow || overlayWindow.isDestroyed()) {
    resizeState = null;
    return;
  }
  const mode =
    payload && (payload.mode === 'right' || payload.mode === 'bottom' || payload.mode === 'corner')
      ? payload.mode
      : 'corner';
  const startScale = Math.max(0.6, Math.min(1.5, Number(payload?.startScale) || 1));
  const startCardHeight = Math.max(80, Number(payload?.startCardHeight) || 180);
  const layout = typeof payload?.layout === 'string' ? payload.layout : 'slots-321';

  resizeState = {
    mode,
    startCursor: screen.getCursorScreenPoint(),
    startBounds: overlayWindow.getBounds(),
    startScale,
    startCardHeight,
    layout,
  };
});

ipcMain.on('wuwa:update-overlay-resize', () => {
  if (!resizeState || currentOverlayLocked || !overlayWindow || overlayWindow.isDestroyed()) {
    return;
  }
  const cur = screen.getCursorScreenPoint();
  const dx = cur.x - resizeState.startCursor.x;
  const dy = cur.y - resizeState.startCursor.y;
  const { mode, startBounds, startScale, startCardHeight, layout } = resizeState;

  let nextScale = startScale;
  if (mode === 'bottom' || mode === 'corner') {
    const startRenderedH = startCardHeight * startScale;
    const rawScale = (startRenderedH + dy) / startCardHeight;
    nextScale = Number(Math.max(0.6, Math.min(1.5, rawScale)).toFixed(3));
  }

  const minW = getBaseMinWidthForLayout(layout, nextScale);
  let nextWidth;
  if (mode === 'bottom') {
    const ratio = nextScale / startScale;
    nextWidth = Math.max(minW, Math.min(1100, Math.round(startBounds.width * ratio)));
  } else {
    nextWidth = Math.max(minW, Math.min(1100, Math.round(startBounds.width + dx)));
  }

  const nextHeight = Math.max(
    110,
    Math.min(960, Math.ceil(startCardHeight * nextScale) + 12),
  );

  currentOverlayMinBounds = { minWidth: minW, minHeight: nextHeight };
  overlayWindow.setMinimumSize(minW, nextHeight);
  const nextBounds = {
    x: startBounds.x,
    y: startBounds.y,
    width: nextWidth,
    height: nextHeight,
  };
  overlayWindow.setBounds(nextBounds);
  currentOverlaySettings.width = nextWidth;
  currentOverlaySettings.height = nextHeight;
  currentOverlaySettings.scale = nextScale;
  broadcastCommand({
    type: 'resize-updated',
    width: nextWidth,
    height: nextHeight,
    scale: nextScale,
  });
});

ipcMain.on('wuwa:end-overlay-resize', () => {
  if (resizeState && overlayWindow && !overlayWindow.isDestroyed()) {
    saveBounds(overlayWindow.getBounds());
  }
  resizeState = null;
});

ipcMain.on('wuwa:sync-state', (event, snapshot) => {
  latestSnapshot = snapshot;
  if (snapshot && typeof snapshot === 'object') {
    savePersistedUserState(
      snapshot,
      typeof snapshot.savedAt === 'number' ? snapshot.savedAt : Date.now(),
    );
  }
  if (snapshot && snapshot.overlay) {
    currentOverlaySettings = {
      ...currentOverlaySettings,
      ...snapshot.overlay,
      hotkeys: {
        ...currentOverlaySettings.hotkeys,
        ...(snapshot.overlay.hotkeys || {}),
      },
    };
  }
  if (mainWindow && !mainWindow.isDestroyed() && event.sender !== mainWindow.webContents) {
    mainWindow.webContents.send('wuwa:state-updated', snapshot);
  }
  if (overlayWindow && !overlayWindow.isDestroyed() && event.sender !== overlayWindow.webContents) {
    overlayWindow.webContents.send('wuwa:state-updated', snapshot);
  }
});

ipcMain.on('wuwa:load-persisted-state-sync', (event) => {
  event.returnValue = loadPersistedUserState();
});

ipcMain.handle('wuwa:get-state', () => {
  if (latestSnapshot) return latestSnapshot;
  const persisted = loadPersistedUserState();
  return persisted ? persisted.snapshot : null;
});

ipcMain.handle('wuwa:get-app-info', () => {
  const portable = getPortableExeInfo();
  return {
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    isPortableRuntime: portable.isPortableRuntime,
    portableExePath: portable.portableExePath,
    isElevated: isRunningElevated(),
    userDataPath: app.getPath('userData'),
    repoUrl: GITHUB_REPO_URL,
  };
});

ipcMain.handle('wuwa:relaunch-as-admin', async () => {
  try {
    if (latestSnapshot) {
      savePersistedUserState(latestSnapshot, Date.now());
    }
    const portable = getPortableExeInfo();
    const targetExe =
      portable.isPortableRuntime && portable.portableExePath
        ? portable.portableExePath
        : process.execPath;
    const args =
      portable.isPortableRuntime && portable.portableExePath
        ? []
        : app.isPackaged
          ? []
          : [app.getAppPath()];

    const psEscape = (s) => String(s).replace(/'/g, "''");
    const argClause =
      args.length > 0
        ? ` -ArgumentList @(${args.map((a) => `'${psEscape(a)}'`).join(', ')})`
        : '';
    const psScript = `Start-Process -FilePath '${psEscape(targetExe)}'${argClause} -WorkingDirectory '${psEscape(path.dirname(targetExe))}' -Verb RunAs`;
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');

    await new Promise((resolve, reject) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
        { windowsHide: true, timeout: 20000 },
        (err, _out, stderr) => {
          if (err) reject(new Error(stderr || err.message));
          else resolve();
        },
      );
    });

    setTimeout(() => {
      stopKeyTrackerWorker();
      if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.close();
      app.quit();
      setTimeout(() => app.exit(0), 500);
    }, 250);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : '관리자 권한 승격이 취소되었거나 실행에 실패했습니다.',
    };
  }
});

ipcMain.handle('wuwa:open-user-data-folder', async () => {
  const dir = app.getPath('userData');
  fs.mkdirSync(dir, { recursive: true });
  await shell.openPath(dir);
  return true;
});

ipcMain.handle('wuwa:check-update', async () => {
  const currentVersion = app.getVersion();
  const portable = getPortableExeInfo();
  try {
    const data = await fetchJsonWithRedirects(
      `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`,
    );
    const latestTag = String(data.tag_name || '').trim();
    const latestVersion = latestTag.replace(/^v/i, '');
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const exeAssets = assets.filter(
      (a) =>
        typeof a?.name === 'string' &&
        a.name.toLowerCase().endsWith('.exe') &&
        typeof a.browser_download_url === 'string' &&
        a.browser_download_url.startsWith('https://'),
    );
    const picked =
      exeAssets.find((a) => /portable/i.test(a.name)) || exeAssets[0] || null;
    const hasUpdate = Boolean(latestVersion) && compareSemverCjs(latestVersion, currentVersion) > 0;
    return {
      status: hasUpdate ? 'available' : 'up-to-date',
      currentVersion,
      latestVersion: latestVersion || currentVersion,
      releaseName: String(data.name || latestTag || `v${latestVersion}`),
      releaseNotes: String(data.body || ''),
      publishedAt: String(data.published_at || ''),
      releaseUrl: String(data.html_url || `${GITHUB_REPO_URL}/releases`),
      assetName: picked ? String(picked.name) : null,
      assetUrl: picked ? String(picked.browser_download_url) : null,
      assetSize: picked ? Number(picked.size) || 0 : 0,
      isPortableRuntime: portable.isPortableRuntime,
      portableExePath: portable.portableExePath,
    };
  } catch (err) {
    return {
      status: 'error',
      currentVersion,
      latestVersion: currentVersion,
      releaseName: '',
      releaseNotes: '',
      publishedAt: '',
      releaseUrl: `${GITHUB_REPO_URL}/releases`,
      assetName: null,
      assetUrl: null,
      assetSize: 0,
      isPortableRuntime: portable.isPortableRuntime,
      portableExePath: portable.portableExePath,
      error: err instanceof Error ? err.message : '최신 버전 확인에 실패했습니다.',
    };
  }
});

ipcMain.handle('wuwa:download-and-apply-update', async (_event, payload) => {
  if (updateInProgress) {
    return { ok: false, error: '이미 업데이트 다운로드가 진행 중입니다.' };
  }
  const assetUrl = typeof payload?.assetUrl === 'string' ? payload.assetUrl.trim() : '';
  const rawAssetName = typeof payload?.assetName === 'string' ? payload.assetName.trim() : '';
  const latestVersion =
    typeof payload?.latestVersion === 'string' ? payload.latestVersion.trim() : 'latest';
  const snapshot = payload?.snapshot || latestSnapshot;

  if (!assetUrl.startsWith('https://')) {
    return { ok: false, error: '유효한 다운로드 주소가 아닙니다.' };
  }
  const parsedUrl = new URL(assetUrl);
  const allowedHosts = new Set([
    'github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
  ]);
  if (!allowedHosts.has(parsedUrl.hostname.toLowerCase())) {
    return { ok: false, error: '허용되지 않은 다운로드 호스트입니다.' };
  }

  const safeAssetName = path
    .basename(rawAssetName || `WuWa-Cycle-Guide-${latestVersion}-Portable.exe`)
    .replace(/[<>:"/\\|?*]/g, '_');
  if (!safeAssetName.toLowerCase().endsWith('.exe')) {
    return { ok: false, error: 'EXE 실행 파일 자산만 업데이트할 수 있습니다.' };
  }

  updateInProgress = true;
  let stagedPath = '';
  try {
    // 1. 업데이트 직전 사용자 데이터(보유현황·스펙·오버레이 설정) 영구 저장 + 사전 백업 1부 보관
    const nowTs = Date.now();
    if (snapshot && typeof snapshot === 'object') {
      latestSnapshot = snapshot;
      savePersistedUserState(snapshot, nowTs);
      try {
        const preBackupPath = path.join(
          app.getPath('userData'),
          `wuwa-user-state.pre-update-v${app.getVersion()}.json`,
        );
        fs.writeFileSync(
          preBackupPath,
          JSON.stringify({ savedAt: nowTs, snapshot }, null, 2),
          'utf-8',
        );
      } catch {
        // ignore secondary backup failure
      }
    }

    const portable = getPortableExeInfo();
    const targetDir = portable.isPortableRuntime
      ? portable.portableDir
      : app.getPath('downloads');
    fs.mkdirSync(targetDir, { recursive: true });

    stagedPath = path.join(targetDir, `.wuwa-update-${Date.now()}.download.tmp`);
    sendUpdateProgress({
      stage: 'downloading',
      percent: 0,
      downloadedBytes: 0,
      totalBytes: Number(payload?.assetSize) || 0,
      message: `${safeAssetName} 다운로드 시작...`,
    });

    await downloadFileWithProgress(assetUrl, stagedPath, ({ downloadedBytes, totalBytes, percent }) => {
      sendUpdateProgress({
        stage: 'downloading',
        percent,
        downloadedBytes,
        totalBytes,
        message: `다운로드 중... ${percent}%`,
      });
    });

    sendUpdateProgress({
      stage: 'verifying',
      percent: 100,
      downloadedBytes: 0,
      totalBytes: 0,
      message: '다운로드 파일 무결성 확인 완료',
    });

    // 2. 포터블 실행 환경: 기존 EXE를 _backup 폴더로 이동 후 새 버전 배치 및 자동 재실행
    // (PowerShell .ps1 실행 정책 차단을 피하기 위해 순수 Windows UTF-8 .cmd 업데이터 사용)
    if (portable.isPortableRuntime && portable.portableExePath) {
      const currentExe = portable.portableExePath;
      const exeDir = portable.portableDir;
      const backupDir = path.join(exeDir, '_backup');
      const targetExe = path.join(exeDir, safeAssetName);
      const stamp = new Date()
        .toISOString()
        .replace(/[-:T]/g, '')
        .slice(0, 14);

      const currentName = path.basename(currentExe);
      const currentStem = path.basename(currentName, path.extname(currentName));
      const currentExt = path.extname(currentName);
      const targetName = path.basename(targetExe);
      const targetStem = path.basename(targetName, path.extname(targetName));
      const targetExt = path.extname(targetName);

      const updateLogPath = path.join(app.getPath('userData'), 'last-update.log');
      const cmdEscape = (s) => String(s).replace(/%/g, '%%');
      const cmdScript = [
        '@echo off',
        'setlocal EnableExtensions',
        'chcp 65001 >nul',
        `set "LOG_FILE=${cmdEscape(updateLogPath)}"`,
        `set "PARENT_PID=${process.pid}"`,
        `set "CURRENT_EXE=${cmdEscape(currentExe)}"`,
        `set "STAGED_EXE=${cmdEscape(stagedPath)}"`,
        `set "TARGET_EXE=${cmdEscape(targetExe)}"`,
        `set "BACKUP_DIR=${cmdEscape(backupDir)}"`,
        `set "EXE_DIR=${cmdEscape(exeDir)}"`,
        `set "CUR_NAME=${cmdEscape(currentName)}"`,
        `set "CUR_ALT=${cmdEscape(`${currentStem}_${stamp}${currentExt}`)}"`,
        `set "TGT_NAME=${cmdEscape(targetName)}"`,
        `set "TGT_ALT=${cmdEscape(`${targetStem}_${stamp}${targetExt}`)}"`,
        'echo [START] PID=%PARENT_PID% > "%LOG_FILE%"',
        'ping -n 3 127.0.0.1 >nul',
        'echo [WAIT_DONE] >> "%LOG_FILE%"',
        '',
        'if not exist "%BACKUP_DIR%" mkdir "%BACKUP_DIR%"',
        '',
        'if not exist "%CURRENT_EXE%" goto cur_moved',
        'set "CUR_DEST=%BACKUP_DIR%\\%CUR_NAME%"',
        'if exist "%BACKUP_DIR%\\%CUR_NAME%" set "CUR_DEST=%BACKUP_DIR%\\%CUR_ALT%"',
        'set /a TRY_CUR=0',
        ':retry_cur',
        'move /Y "%CURRENT_EXE%" "%CUR_DEST%" >> "%LOG_FILE%" 2>&1',
        'if not errorlevel 1 goto cur_moved',
        'set /a TRY_CUR+=1',
        'if %TRY_CUR% GEQ 30 goto cur_moved',
        'ping -n 2 127.0.0.1 >nul',
        'goto retry_cur',
        ':cur_moved',
        'echo [CUR_MOVED] >> "%LOG_FILE%"',
        '',
        'if not exist "%TARGET_EXE%" goto tgt_clear',
        'set "TGT_DEST=%BACKUP_DIR%\\%TGT_NAME%"',
        'if exist "%BACKUP_DIR%\\%TGT_NAME%" set "TGT_DEST=%BACKUP_DIR%\\%TGT_ALT%"',
        'move /Y "%TARGET_EXE%" "%TGT_DEST%" >> "%LOG_FILE%" 2>&1',
        ':tgt_clear',
        '',
        'set /a TRY_STG=0',
        ':retry_stg',
        'move /Y "%STAGED_EXE%" "%TARGET_EXE%" >> "%LOG_FILE%" 2>&1',
        'if not errorlevel 1 goto stg_moved',
        'set /a TRY_STG+=1',
        'if %TRY_STG% GEQ 20 goto stg_moved',
        'ping -n 2 127.0.0.1 >nul',
        'goto retry_stg',
        ':stg_moved',
        'echo [STG_MOVED] >> "%LOG_FILE%"',
        '',
        'if exist "%TARGET_EXE%" (',
        '  echo [LAUNCH] "%TARGET_EXE%" >> "%LOG_FILE%"',
        '  start "" /D "%EXE_DIR%" "%TARGET_EXE%"',
        ')',
        '(goto) 2>nul & del /f /q "%~f0"',
        '',
      ].join('\r\n');

      const cmdFile = path.join(os.tmpdir(), `wuwa-apply-update-${Date.now()}.cmd`);
      fs.writeFileSync(cmdFile, cmdScript, 'utf-8');

      sendUpdateProgress({
        stage: 'applying',
        percent: 100,
        downloadedBytes: 0,
        totalBytes: 0,
        message: '기존 실행 파일을 _backup으로 이동하고 새 버전을 실행합니다...',
      });

      const comspec = process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe';
      const child = spawn(comspec, ['/d', '/c', cmdFile], {
        cwd: os.tmpdir(),
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();

      setTimeout(() => {
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.close();
        }
        app.quit();
        setTimeout(() => app.exit(0), 600);
      }, 450);

      return {
        ok: true,
        mode: 'auto-relaunch',
        savedPath: targetExe,
        backupDir,
      };
    }

    // 3. 개발/비포터블 환경: Downloads 폴더에 최종 파일 배치 후 사용자 선택 실행
    const finalPath = path.join(targetDir, safeAssetName);
    if (fs.existsSync(finalPath)) {
      const backupDir = path.join(targetDir, '_backup');
      fs.mkdirSync(backupDir, { recursive: true });
      const stem = path.basename(safeAssetName, '.exe');
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      fs.renameSync(finalPath, path.join(backupDir, `${stem}_${stamp}.exe`));
    }
    fs.renameSync(stagedPath, finalPath);
    stagedPath = '';

    sendUpdateProgress({
      stage: 'ready-manual',
      percent: 100,
      downloadedBytes: 0,
      totalBytes: 0,
      message: '다운로드가 완료되었습니다.',
      savedPath: finalPath,
    });

    return {
      ok: true,
      mode: 'manual-launch',
      savedPath: finalPath,
      backupDir: null,
    };
  } catch (err) {
    if (stagedPath && fs.existsSync(stagedPath)) {
      fs.promises.unlink(stagedPath).catch(() => {});
    }
    const msg = err instanceof Error ? err.message : '업데이트 처리 중 오류가 발생했습니다.';
    sendUpdateProgress({
      stage: 'error',
      percent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      message: msg,
    });
    return { ok: false, error: msg };
  } finally {
    updateInProgress = false;
  }
});

ipcMain.handle('wuwa:launch-downloaded-update', async (_event, filePath, openFolderOnly = false) => {
  if (typeof filePath !== 'string' || !filePath || !fs.existsSync(filePath)) {
    return false;
  }
  if (openFolderOnly) {
    shell.showItemInFolder(filePath);
    return true;
  }
  if (!filePath.toLowerCase().endsWith('.exe')) return false;
  const child = spawn(filePath, [], {
    cwd: path.dirname(filePath),
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  setTimeout(() => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.close();
    }
    app.quit();
  }, 350);
  return true;
});

function stopKeyTrackerWorker() {
  keyTrackerWatchedSig = '';
  if (keyTrackerProc) {
    try {
      keyTrackerProc.kill();
    } catch {
      // ignore
    }
    keyTrackerProc = null;
  }
}

function startKeyTrackerWorker(watchedKeys) {
  const safeKeys = Array.from(
    new Set(
      (Array.isArray(watchedKeys) ? watchedKeys : ['1', '2', '3', 'E', 'R', 'Q', 'F'])
        .map((k) => String(k || '').trim().toUpperCase())
        .filter((k) => /^[A-Z0-9]$/.test(k)),
    ),
  );
  for (const base of ['1', '2', '3']) {
    if (!safeKeys.includes(base)) safeKeys.push(base);
  }
  const sig = safeKeys.slice().sort().join(',');
  if (keyTrackerProc && !keyTrackerProc.killed && keyTrackerWatchedSig === sig) {
    return true;
  }
  stopKeyTrackerWorker();
  keyTrackerWatchedSig = sig;

  // Windows 읽기 전용 GetAsyncKeyState 경량 폴링 (후킹·메모리 읽기·입력 가로채기 없음)
  const keyMapEntries = [
    `new object[]{"LMB", 0x01}`,
    `new object[]{"RMB", 0x02}`,
    `new object[]{"SHIFT", 0x10}`,
    `new object[]{"SPACE", 0x20}`,
    ...safeKeys.map((k) => `new object[]{"${k}", ${k.charCodeAt(0)}}`),
  ].join(', ');

  const csSource = `
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
public static class WuWaKeyPoller {
  [DllImport("user32.dll")]
  private static extern short GetAsyncKeyState(int vKey);
  public static void Run() {
    var keys = new object[][] { ${keyMapEntries} };
    bool[] wasDown = new bool[keys.Length];
    bool[] holdSent = new bool[keys.Length];
    long[] downAt = new long[keys.Length];
    long[] lastPressAt = new long[keys.Length];
    var sw = Stopwatch.StartNew();
    for (int i = 0; i < keys.Length; i++) {
      int vk = (int)keys[i][1];
      wasDown[i] = (GetAsyncKeyState(vk) & 0x8000) != 0;
    }
    while (true) {
      long now = sw.ElapsedMilliseconds;
      for (int i = 0; i < keys.Length; i++) {
        string code = (string)keys[i][0];
        int vk = (int)keys[i][1];
        bool isDown = (GetAsyncKeyState(vk) & 0x8000) != 0;
        if (isDown && !wasDown[i]) {
          if (now - lastPressAt[i] >= 55) {
            Console.WriteLine("PRESS:" + code);
            Console.Out.Flush();
            lastPressAt[i] = now;
          }
          downAt[i] = now;
          holdSent[i] = false;
        } else if (isDown && wasDown[i] && !holdSent[i]) {
          if (now - downAt[i] >= 280) {
            Console.WriteLine("HOLD:" + code);
            Console.Out.Flush();
            holdSent[i] = true;
          }
        }
        wasDown[i] = isDown;
      }
      Thread.Sleep(22);
    }
  }
}
`;

  const psCmd = `$code = @'\n${csSource}\n'@\nAdd-Type -TypeDefinition $code -Language CSharp\n[WuWaKeyPoller]::Run()`;
  const encodedPs = Buffer.from(psCmd, 'utf16le').toString('base64');
  try {
    const proc = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encodedPs],
      {
        stdio: ['ignore', 'pipe', 'ignore'],
        windowsHide: true,
      },
    );
    keyTrackerProc = proc;
    let buf = '';
    proc.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf-8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('PRESS:')) {
          broadcastCommand({ type: 'tracker-key', code: trimmed.slice(6), kind: 'press' });
        } else if (trimmed.startsWith('HOLD:')) {
          broadcastCommand({ type: 'tracker-key', code: trimmed.slice(5), kind: 'hold' });
        }
      }
    });
    proc.on('exit', () => {
      if (keyTrackerProc === proc) {
        keyTrackerProc = null;
        keyTrackerWatchedSig = '';
      }
    });
    return true;
  } catch {
    keyTrackerProc = null;
    keyTrackerWatchedSig = '';
    return false;
  }
}

ipcMain.handle('wuwa:set-key-tracker-active', (_event, active, watchedKeys) => {
  const nextActive = Boolean(active);
  const changed = currentTrackerActive !== nextActive;
  currentTrackerActive = nextActive;
  if (changed) {
    broadcastCommand({ type: 'tracker-state-changed', active: currentTrackerActive });
  }
  if (currentTrackerActive) {
    return startKeyTrackerWorker(watchedKeys);
  }
  stopKeyTrackerWorker();
  return true;
});

ipcMain.handle('wuwa:update-hotkeys', (_event, overlaySettings) => {
  if (overlaySettings) {
    currentOverlaySettings = {
      ...currentOverlaySettings,
      ...overlaySettings,
      hotkeys: {
        ...currentOverlaySettings.hotkeys,
        ...(overlaySettings.hotkeys || {}),
      },
    };
  }
  return registerGlobalHotkeys();
});

ipcMain.handle('wuwa:save-profile-dialog', async (_event, jsonText) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'WuWa Cycle Guide 프로필 저장',
    defaultPath: 'wuwa-cycle-profile.json',
    filters: [{ name: 'JSON 프로필', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePath) {
    return { saved: false, filePath: null };
  }
  await fs.promises.writeFile(result.filePath, String(jsonText), 'utf-8');
  return { saved: true, filePath: result.filePath };
});

ipcMain.handle('wuwa:open-profile-dialog', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'WuWa Cycle Guide 프로필 불러오기',
    properties: ['openFile'],
    filters: [{ name: 'JSON 프로필', extensions: ['json'] }],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }
  const filePath = result.filePaths[0];
  const text = await fs.promises.readFile(filePath, 'utf-8');
  return { name: path.basename(filePath), text };
});

ipcMain.handle('wuwa:save-cycle-dialog', async (_event, jsonText, suggestedName) => {
  const defaultPath =
    typeof suggestedName === 'string' && suggestedName.trim()
      ? suggestedName.trim()
      : 'wuwa-cycle.json';
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '사이클 내보내기 (JSON)',
    defaultPath,
    filters: [{ name: '사이클 JSON', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePath) {
    return { saved: false, filePath: null };
  }
  await fs.promises.writeFile(result.filePath, String(jsonText), 'utf-8');
  return { saved: true, filePath: result.filePath };
});

ipcMain.handle('wuwa:open-cycle-dialog', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '사이클 불러오기 (JSON)',
    properties: ['openFile'],
    filters: [{ name: '사이클 JSON', extensions: ['json'] }],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }
  const filePath = result.filePaths[0];
  const text = await fs.promises.readFile(filePath, 'utf-8');
  return { name: path.basename(filePath), text };
});

ipcMain.handle('wuwa:open-external-url', async (_event, url) => {
  if (typeof url === 'string' && /^https:\/\//i.test(url.trim())) {
    await shell.openExternal(url.trim());
    return true;
  }
  return false;
});

// Windows 10/11 내장 한국어 OCR(Windows.Media.Ocr)로 붙여넣은 에코 스크린샷 인식
ipcMain.handle('wuwa:ocr-image-data-url', async (_event, dataUrl) => {
  if (typeof dataUrl !== 'string') {
    return { ok: false, error: '유효한 이미지 데이터가 아닙니다.', lines: [] };
  }
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|bmp);base64,(.+)$/i);
  if (!match) {
    return { ok: false, error: '지원되는 이미지 형식(PNG/JPG/WEBP/BMP)이 아닙니다.', lines: [] };
  }
  const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  const tmpFile = path.join(os.tmpdir(), `wuwa-ocr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`);
  try {
    await fs.promises.writeFile(tmpFile, Buffer.from(match[2], 'base64'));
    const psScript = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
Function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}
[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null
[Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime] | Out-Null

$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:WUWA_OCR_PATH)) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('ko'))
if ($null -eq $engine) {
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
}
$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
$outLines = @()
foreach ($line in $result.Lines) {
  $words = @()
  $minY = 999999
  $minX = 999999
  foreach ($w in $line.Words) {
    $r = $w.BoundingRect
    if ($r.Y -lt $minY) { $minY = $r.Y }
    if ($r.X -lt $minX) { $minX = $r.X }
    $words += [pscustomobject]@{ text = $w.Text; x = [math]::Round($r.X, 1); y = [math]::Round($r.Y, 1); w = [math]::Round($r.Width, 1); h = [math]::Round($r.Height, 1) }
  }
  $outLines += [pscustomobject]@{ text = $line.Text; x = [math]::Round($minX, 1); y = [math]::Round($minY, 1); words = $words }
}
$outLines | ConvertTo-Json -Depth 5 -Compress
`;
    const stdout = await new Promise((resolve, reject) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', psScript],
        {
          env: { ...process.env, WUWA_OCR_PATH: tmpFile },
          maxBuffer: 4 * 1024 * 1024,
          timeout: 15000,
        },
        (err, out, stderr) => {
          if (err) {
            reject(new Error(stderr || err.message));
          } else {
            resolve(out);
          }
        },
      );
    });
    const trimmed = String(stdout || '').trim();
    if (!trimmed) {
      return { ok: true, lines: [] };
    }
    const parsed = JSON.parse(trimmed);
    const lines = Array.isArray(parsed) ? parsed : [parsed];
    return { ok: true, lines };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Windows OCR 실행 중 오류가 발생했습니다.',
      lines: [],
    };
  } finally {
    fs.promises.unlink(tmpFile).catch(() => {});
  }
});

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createMainWindow();
    registerGlobalHotkeys();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });
}

app.on('will-quit', () => {
  stopKeyTrackerWorker();
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
