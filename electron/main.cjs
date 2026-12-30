const { app, BrowserWindow, dialog, globalShortcut, ipcMain, screen, shell } = require('electron');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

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
    nextStep: 'Alt+D',
    prevStep: 'Alt+A',
    toggleTimer: 'Alt+S',
    resetCycle: 'Alt+R',
  },
};

function getBoundsFilePath() {
  return path.join(app.getPath('userData'), 'overlay-bounds.json');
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

function createOrShowOverlay() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.showInactive();
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    registerGlobalHotkeys();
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
    overlayWindow = null;
    registerGlobalHotkeys();
    broadcastCommand({ type: 'visibility-changed', visible: false });
  });

  registerGlobalHotkeys();
  broadcastCommand({ type: 'visibility-changed', visible: true });
}

function hideOverlay() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.hide();
  }
  registerGlobalHotkeys();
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
      const ok = globalShortcut.register(acc.trim(), fn);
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

ipcMain.handle('wuwa:get-state', () => latestSnapshot);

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
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
