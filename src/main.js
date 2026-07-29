const {
  app, BrowserWindow, screen, Tray, Menu, ipcMain, clipboard, nativeImage, shell,
  powerMonitor,
} = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { renderPng } = require('./icon');
const windowsApi = require('./windows');

// A non-focusable overlay never steals focus from the app you are working in.
// Flip to true if your window manager refuses to deliver clicks to it.
const FOCUSABLE = false;

const HITTEST_INTERVAL = 40;   // ms - cursor-vs-pet polling
const CLIPBOARD_INTERVAL = 1000; // ms
const TIMER_INTERVAL = 1000;   // ms - pomodoro countdown and reminder checks

const HISTORY_MAX = 10;        // clipboard entries kept
// A reminder that came due while the app was shut is still worth showing, but
// only if it is recent - firing a week of backlog on launch helps nobody.
const REMINDER_GRACE_MS = 12 * 60 * 60 * 1000;

let petWin = null;
let settingsWin = null;
let tray = null;

let hitTimer = null;
let clipTimer = null;
let tickTimer = null;

/** Pet hit box in window-relative CSS px, published by the renderer. */
let petBox = { x: 0, y: 0, w: 0, h: 0 };
/** True while the renderer wants clicks no matter where the cursor is
 *  (dragging, or an open context menu that must catch a click anywhere). */
let grabInput = false;
/** Current setIgnoreMouseEvents state, so we only call it on change. */
let clickThrough = true;
let petVisible = true;

// ---------------------------------------------------------------- debug log

// The renderer's behaviour trace lands here as well as in the DevTools console,
// because a packaged Electron app on Windows has nowhere to print to.
const LOG_FILE = path.join(app.getPath('userData'), 'lymopet-debug.log');
let logStream = null;

function debugLog(line) {
  const stamped = `${new Date().toISOString()} ${line}\n`;
  process.stdout.write(stamped);
  try {
    if (!logStream) {
      fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
      // Truncated per run so the file stays readable.
      logStream = fs.createWriteStream(LOG_FILE, { flags: 'w' });
    }
    logStream.write(stamped);
  } catch { /* logging must never take the pet down */ }
}

// ---------------------------------------------------------------- settings

const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
const DEFAULTS = {
  character: 'lemon',    // see renderer/characters/ for the registry
  scale: 2,              // pixel size multiplier (1-4)
  speed: 1,              // walk speed multiplier (0.5-2)
  sleepAfterMinutes: 2,  // idle time before sleeping
  clipboardEnabled: true,
  climbEnabled: true,
  jumpEnabled: true,
  shadowEnabled: true,

  // chatter
  speechEnabled: true,
  speechEveryMinutes: 3,

  // pomodoro
  workMinutes: 25,
  breakMinutes: 5,
  pomodoroLoop: false,   // start the next work session automatically

  // identity
  petName: 'Lymo',
  birthday: '',          // "MM-DD", blank to disable the birthday theme

  // health nudges
  waterEnabled: true,
  waterEveryMinutes: 60,
  postureEnabled: true,
  postureAfterMinutes: 50,
  postureIdleResetMinutes: 5,

  // incoming notifications from other apps
  notifyServerEnabled: true,
  notifyPort: 47821,

  // walking on real application windows
  windowWalkEnabled: true,

  // cosmetics - see renderer/accessories.js for the ids. Every option is
  // available from the start; nothing here is earned or unlocked.
  accessories: { hat: 'none', glasses: 'none', item: 'none' },

  // persisted state
  reminders: [],         // [{ id, text, at }] - `at` is epoch ms
  gameStats: { wins: 0, losses: 0, draws: 0 },
  mood: { happiness: 60, energy: 80, boredom: 20 },
  moodSavedAt: 0,        // epoch ms, so time away can be accounted for
};
let settings = { ...DEFAULTS };

function loadSettings() {
  let stored = {};
  try {
    stored = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
  } catch {
    stored = {};
  }
  settings = { ...DEFAULTS, ...stored };
  // Nested objects need merging by hand, otherwise a settings file written by
  // an older build drops the keys added since.
  settings.accessories = { ...DEFAULTS.accessories, ...(stored.accessories || {}) };
  settings.gameStats = { ...DEFAULTS.gameStats, ...(stored.gameStats || {}) };
  settings.mood = { ...DEFAULTS.mood, ...(stored.mood || {}) };
  settings.reminders = Array.isArray(stored.reminders) ? stored.reminders : [];
  ageMood();
}

/**
 * Accounts for the time the app was not running. Without this a pet shut down
 * exhausted at midnight wakes up exhausted a week later, which reads as a bug
 * rather than as a mood.
 */
function ageMood() {
  const since = Number(settings.moodSavedAt) || 0;
  if (!since) return;
  const hours = Math.max(0, (Date.now() - since) / 3600000);
  if (hours < 0.05) return;

  const m = settings.mood;
  const clamp = (v) => Math.max(0, Math.min(100, v));
  // Rested while away, and increasingly keen to see you again.
  m.energy = clamp(m.energy + hours * 30);
  m.boredom = clamp(m.boredom + hours * 8);
  m.happiness = clamp(m.happiness + (50 - m.happiness) * Math.min(1, hours / 12));
  debugLog(`mood: aged ${hours.toFixed(1)}h away -> ${JSON.stringify(m)}`);
}

/*
 * Mood changes every frame in the renderer, so it cannot go through the normal
 * write-on-every-change path. This coalesces it into one write a minute.
 */
let saveTimer = null;
function saveSettingsSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    settings.moodSavedAt = Date.now();
    saveSettings();
  }, 60000);
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
  } catch (err) {
    console.error('Could not save settings:', err);
  }
}

// ---------------------------------------------------------------- windows

function displayGeometry() {
  const d = screen.getPrimaryDisplay();
  return {
    bounds: d.bounds,
    // Ground line in window-relative coords: bottom of the work area, so the
    // pet stands on top of the taskbar rather than behind it.
    ground: d.workArea.y + d.workArea.height - d.bounds.y,
  };
}

function createPetWindow() {
  const geo = displayGeometry();

  petWin = new BrowserWindow({
    x: geo.bounds.x,
    y: geo.bounds.y,
    width: geo.bounds.width,
    height: geo.bounds.height,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: FOCUSABLE,
    hasShadow: false,
    alwaysOnTop: true,
    acceptFirstMouse: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  // 'screen-saver' keeps us above fullscreen windows on Windows.
  petWin.setAlwaysOnTop(true, 'screen-saver');
  petWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  petWin.setIgnoreMouseEvents(true, { forward: true });
  clickThrough = true;

  petWin.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Transparent windows do not always emit 'ready-to-show', so hang the reveal
  // off did-finish-load instead.
  petWin.webContents.on('did-finish-load', () => {
    petWin.showInactive();
    petWin.setAlwaysOnTop(true, 'screen-saver');
    sendGeometry();
    sendSettings();
    sendPomodoro();
    sendReminders();
    // Anything sent before this point went nowhere. Clearing the dedupe
    // signature guarantees the next snapshot is delivered even if the windows
    // on screen have not moved since - otherwise a pet that started up next to
    // a still desktop would never hear about it.
    lastWindowSig = '';
  });

  petWin.on('closed', () => { petWin = null; });
}

function sendGeometry() {
  if (!petWin) return;
  const geo = displayGeometry();
  petWin.setBounds(geo.bounds);
  petWin.webContents.send('geometry', {
    width: geo.bounds.width,
    height: geo.bounds.height,
    ground: geo.ground,
  });
}

/** Every live window that cares about a settings change. */
function eachWindow(fn) {
  [petWin, settingsWin, ...Object.values(panels)].forEach((w) => {
    if (w && !w.isDestroyed()) fn(w);
  });
}

function sendSettings() {
  eachWindow((w) => w.webContents.send('settings', settings));
}

function toPet(channel, payload) {
  if (petWin && !petWin.isDestroyed()) petWin.webContents.send(channel, payload);
}

function createSettingsWindow() {
  if (settingsWin) { settingsWin.show(); settingsWin.focus(); return; }
  settingsWin = new BrowserWindow({
    width: 400,
    height: 780,
    title: 'LymoPet Settings',
    resizable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: false,
    autoHideMenuBar: true,
    backgroundColor: '#1d1f21',
    icon: nativeImage.createFromBuffer(renderPng(4)),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
  settingsWin.on('closed', () => { settingsWin = null; });
}

// -------------------------------------------------------------- panels

/*
 * The little frameless tool windows: clipboard history, the reminder composer,
 * the accessory picker and the game. They are ordinary focusable windows
 * (the pet overlay cannot take keyboard input) drawn in the same dark
 * pixel-art style, and kept on top so they do not vanish behind the editor
 * you opened them from.
 */
const PANELS = {
  clipboard: { file: 'panels/clipboard.html', width: 360, height: 460 },
  reminder: { file: 'panels/reminder.html', width: 360, height: 330 },
  accessories: { file: 'panels/accessories.html', width: 400, height: 560 },
  game: { file: 'panels/game.html', width: 360, height: 420 },
  mood: { file: 'panels/mood.html', width: 320, height: 380 },
};
const panels = {};

function openPanel(name) {
  const spec = PANELS[name];
  if (!spec) return;
  if (panels[name] && !panels[name].isDestroyed()) {
    panels[name].show();
    panels[name].focus();
    return;
  }

  const win = new BrowserWindow({
    width: spec.width,
    height: spec.height,
    frame: false,
    resizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: '#16181a',
    icon: nativeImage.createFromBuffer(renderPng(4)),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile(path.join(__dirname, 'renderer', spec.file));
  win.on('closed', () => { delete panels[name]; });
  panels[name] = win;
}

function toPanel(name, channel, payload) {
  const w = panels[name];
  if (w && !w.isDestroyed()) w.webContents.send(channel, payload);
}

// ---------------------------------------------------------------- tray

function petName() {
  return String(settings.petName || '').trim() || 'Lymo';
}

function buildTray() {
  tray = new Tray(nativeImage.createFromBuffer(renderPng(1)));
  refreshTrayMenu();
  tray.on('double-click', togglePet);
}

function refreshTrayMenu() {
  if (!tray) return;
  tray.setToolTip(`LymoPet — ${petName()}`);
  const running = !!pomo;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: petVisible ? `Hide ${petName()}` : `Show ${petName()}`, click: togglePet },
    { type: 'separator' },
    running
      ? { label: `Stop ${pomo.mode === 'work' ? 'Work' : 'Break'} Timer`, click: () => stopPomodoro() }
      : { label: 'Start Pomodoro', click: () => startPomodoro('work') },
    { label: 'Set Reminder…', click: () => openPanel('reminder') },
    { label: 'Clipboard History', click: () => openPanel('clipboard') },
    { label: 'Accessories', click: () => openPanel('accessories') },
    { label: 'Mood', click: () => openPanel('mood') },
    { type: 'separator' },
    { label: 'Settings', click: createSettingsWindow },
    { label: 'Open debug log', click: () => shell.openPath(LOG_FILE) },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.quit(); } },
  ]));
}

function togglePet() {
  if (!petWin) return;
  petVisible = !petVisible;
  if (petVisible) petWin.showInactive(); else petWin.hide();
  refreshTrayMenu();
}

// ---------------------------------------------------------------- hit test

// Clicks pass straight through the overlay except when the cursor is actually
// on top of the pet, which is what makes the rest of the desktop usable.
function startHitTest() {
  hitTimer = setInterval(() => {
    if (!petWin || petWin.isDestroyed() || !petVisible) return;

    let inside = grabInput;
    if (!inside && petBox.w > 0) {
      const c = screen.getCursorScreenPoint();
      const b = petWin.getBounds();
      const x = c.x - b.x;
      const y = c.y - b.y;
      inside = x >= petBox.x && x <= petBox.x + petBox.w
            && y >= petBox.y && y <= petBox.y + petBox.h;
    }

    if (inside === clickThrough) {
      clickThrough = !inside;
      petWin.setIgnoreMouseEvents(clickThrough, { forward: true });
      petWin.webContents.send('hover', inside);
    }
  }, HITTEST_INTERVAL);
}

// ---------------------------------------------------------------- clipboard

let lastClipSignature = null;

function clipboardSignature() {
  const formats = clipboard.availableFormats();
  if (formats.some((f) => f.startsWith('image/'))) {
    const img = clipboard.readImage();
    if (!img.isEmpty()) {
      const size = img.getSize();
      const hash = crypto.createHash('sha1').update(img.toBitmap()).digest('hex');
      return { key: `img:${hash}`, type: 'image', size };
    }
  }
  const text = clipboard.readText();
  if (text) {
    const hash = crypto.createHash('sha1').update(text).digest('hex');
    return { key: `txt:${hash}`, type: 'text', text };
  }
  return null;
}

/*
 * History is deliberately memory-only: it holds whatever you have copied,
 * which is exactly the kind of thing (passwords, tokens) that should not be
 * left on disk. It dies with the app.
 */
const history = [];

function pushHistory(entry) {
  const at = history.findIndex((h) => h.id === entry.id);
  if (at !== -1) history.splice(at, 1);   // re-copying moves it back to the top
  history.unshift(entry);
  history.length = Math.min(history.length, HISTORY_MAX);
  toPanel('clipboard', 'clipboard-history', publicHistory());
}

/** History without the heavyweight payloads, safe to hand to a renderer. */
function publicHistory() {
  return history.map((h) => ({
    id: h.id,
    type: h.type,
    at: h.at,
    preview: h.preview,
    length: h.length,
    width: h.width,
    height: h.height,
  }));
}

function startClipboardWatch() {
  // Prime it so whatever is already on the clipboard does not trigger a catch.
  const initial = clipboardSignature();
  lastClipSignature = initial ? initial.key : null;

  clipTimer = setInterval(() => {
    if (!settings.clipboardEnabled || !petWin || petWin.isDestroyed() || !petVisible) return;
    let sig;
    try {
      sig = clipboardSignature();
    } catch {
      return;
    }
    if (!sig || sig.key === lastClipSignature) return;
    lastClipSignature = sig.key;

    if (sig.type === 'image') {
      const img = clipboard.readImage();
      const thumb = img.resize({ height: Math.min(90, img.getSize().height || 90) });
      const payload = {
        type: 'image',
        width: sig.size.width,
        height: sig.size.height,
        preview: thumb.toDataURL(),
      };
      // The PNG is kept so the entry can be put back on the clipboard later.
      pushHistory({ ...payload, id: sig.key, at: Date.now(), png: img.toPNG() });
      toPet('clipboard', payload);
    } else {
      const t = sig.text;
      const payload = {
        type: 'text',
        length: t.length,
        preview: t.slice(0, 220) + (t.length > 220 ? '…' : ''),
      };
      pushHistory({ ...payload, id: sig.key, at: Date.now(), text: t });
      toPet('clipboard', payload);
    }
  }, CLIPBOARD_INTERVAL);
}

function restoreHistory(id) {
  const entry = history.find((h) => h.id === id);
  if (!entry) return false;

  if (entry.type === 'image' && entry.png) {
    clipboard.writeImage(nativeImage.createFromBuffer(entry.png));
  } else if (entry.type === 'text') {
    clipboard.writeText(entry.text);
  } else {
    return false;
  }

  // Putting it back changes the clipboard, which would otherwise read as a
  // fresh copy and send the pet chasing after its own tail.
  lastClipSignature = entry.id;
  pushHistory(entry);   // reorder to the top
  return true;
}

// ------------------------------------------------------------ notifications

/*
 * Reading the Windows Action Center would mean the WinRT
 * UserNotificationListener, which is not reachable from Electron without a
 * native module and, on desktop Win32, requires a package identity the app
 * does not have. So instead of pretending to scrape system toasts, LymoPet
 * offers somewhere to send them:
 *
 *   1. a loopback HTTP endpoint, for anything that can make a request
 *   2. `LymoPet.exe --notify "Title" "Body"`, which the running instance picks
 *      up through the existing single-instance hook
 *
 * The server binds 127.0.0.1 only and takes no credentials: anything already
 * running as this user could show a notification anyway.
 */
let notifyServer = null;

function deliverNotification(title, body, source) {
  const payload = {
    title: String(title || 'Notification').slice(0, 120),
    body: String(body || '').slice(0, 1000),
    at: Date.now(),
    source: source || 'api',
  };
  if (!payload.title && !payload.body) return false;

  debugLog(`notification (${payload.source}): ${payload.title}`);
  if (!petVisible) togglePet();
  toPet('notification', payload);
  return true;
}

function startNotifyServer() {
  stopNotifyServer();
  if (!settings.notifyServerEnabled) return;

  const port = Number(settings.notifyPort) || DEFAULTS.notifyPort;
  const http = require('http');

  notifyServer = http.createServer((req, res) => {
    const reply = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };

    let url;
    try {
      url = new URL(req.url, `http://127.0.0.1:${port}`);
    } catch {
      reply(400, { ok: false, error: 'bad url' });
      return;
    }

    if (url.pathname !== '/notify') {
      reply(404, { ok: false, error: 'try POST /notify' });
      return;
    }

    if (req.method === 'GET') {
      const ok = deliverNotification(url.searchParams.get('title'),
        url.searchParams.get('body'), 'http');
      reply(ok ? 200 : 400, { ok });
      return;
    }

    if (req.method !== 'POST') {
      reply(405, { ok: false, error: 'GET or POST' });
      return;
    }

    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 16384) req.destroy();   // nobody needs a novel
    });
    req.on('end', () => {
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        reply(400, { ok: false, error: 'body must be json' });
        return;
      }
      const ok = deliverNotification(data.title, data.body || data.message, 'http');
      reply(ok ? 200 : 400, { ok });
    });
  });

  notifyServer.on('error', (err) => {
    debugLog(`notify server error: ${err.message}`);
    notifyServer = null;
  });

  notifyServer.listen(port, '127.0.0.1', () => {
    debugLog(`notify server listening on http://127.0.0.1:${port}/notify`);
  });
}

function stopNotifyServer() {
  if (!notifyServer) return;
  try { notifyServer.close(); } catch { /* already down */ }
  notifyServer = null;
}

/** Pulls a --notify payload out of a command line, if there is one. */
function notificationFromArgv(argv) {
  const at = argv.indexOf('--notify');
  if (at !== -1) {
    return { title: argv[at + 1], body: argv[at + 2] };
  }
  const flag = (name) => {
    const hit = argv.find((a) => a.startsWith(`--notify-${name}=`));
    return hit ? hit.slice(`--notify-${name}=`.length) : undefined;
  };
  const title = flag('title');
  const body = flag('body');
  return title || body ? { title, body } : null;
}

// -------------------------------------------------------- health reminders

/*
 * Water is a plain interval. Posture is not: it counts *active* time, using
 * the system idle timer, so a reminder to take a break can never arrive
 * because you were already having one.
 */
let waterAt = 0;
let activeSeconds = 0;

function resetWaterTimer() {
  const mins = Math.max(1, Number(settings.waterEveryMinutes) || 60);
  waterAt = Date.now() + mins * 60000;
}

function checkHealth() {
  // A nudge nobody can see is a nudge wasted - wait until the pet is back.
  if (!petVisible || !petWin || petWin.isDestroyed()) return;

  if (settings.waterEnabled) {
    if (!waterAt) resetWaterTimer();
    else if (Date.now() >= waterAt) {
      debugLog('health: water reminder');
      toPet('health', { kind: 'water' });
      resetWaterTimer();
    }
  }

  if (!settings.postureEnabled) return;

  let idle = 0;
  try {
    idle = powerMonitor.getSystemIdleTime();
  } catch {
    return;   // not available on this platform; skip posture tracking
  }

  const resetAfter = Math.max(1, Number(settings.postureIdleResetMinutes) || 5) * 60;
  if (idle >= resetAfter) {
    // Long enough away from the keyboard to count as a real break.
    if (activeSeconds > 0) debugLog(`health: idle ${idle}s, activity timer reset`);
    activeSeconds = 0;
    return;
  }

  // Only count seconds the user was actually at the machine. Between "briefly
  // idle" and "on a break" we neither accumulate nor reset.
  if (idle < 60) activeSeconds += TIMER_INTERVAL / 1000;

  const limit = Math.max(5, Number(settings.postureAfterMinutes) || 50) * 60;
  if (activeSeconds >= limit) {
    debugLog(`health: posture reminder after ${Math.round(activeSeconds / 60)} min active`);
    toPet('health', { kind: 'posture' });
    activeSeconds = 0;
  }
}

// ------------------------------------------------------------ window edges

/*
 * Feeds the renderer the top edges of real application windows so the pet can
 * stand on them. Physical pixels come back from user32; Electron works in
 * DIPs, so every rect is converted before it crosses the wire.
 */
let windowWatcher = null;
let lastWindowSig = '';

function startWindowWatch() {
  stopWindowWatch();
  if (!settings.windowWalkEnabled) return;

  windowWatcher = windowsApi.start(sendWindows, (reason) => {
    debugLog(`window tracking unavailable: ${reason} - falling back to screen edges`);
    windowWatcher = null;
    toPet('windows', { supported: false, list: [] });
  });
}

function stopWindowWatch() {
  if (windowWatcher) windowWatcher.stop();
  windowWatcher = null;
  lastWindowSig = '';
}

function toDip(point) {
  if (typeof screen.screenToDipPoint === 'function') {
    try {
      return screen.screenToDipPoint(point);
    } catch { /* fall through to the scale factor */ }
  }
  const s = screen.getPrimaryDisplay().scaleFactor || 1;
  return { x: point.x / s, y: point.y / s };
}

function sendWindows(list) {
  if (!petWin || petWin.isDestroyed()) return;
  const bounds = petWin.getBounds();
  const geo = displayGeometry();

  const platforms = [];
  list.forEach((r) => {
    const topLeft = toDip({ x: r.x, y: r.y });
    const topRight = toDip({ x: r.x + r.w, y: r.y });

    const x = Math.round(topLeft.x - bounds.x);
    const y = Math.round(topLeft.y - bounds.y);
    const w = Math.round(topRight.x - topLeft.x);

    // Keep only edges that are actually on this screen and above the floor -
    // standing "on" a window whose title bar is below the taskbar is silly.
    if (w < 70) return;
    if (y < 6 || y > geo.ground - 24) return;
    if (x + w < 0 || x > bounds.width) return;

    platforms.push({ id: r.id, x, y, w, title: r.title });
  });

  // Highest (smallest y) first, so the renderer's search can stop early.
  platforms.sort((a, b) => a.y - b.y);

  const sig = platforms.map((p) => `${p.id}:${p.x}:${p.y}:${p.w}`).join(',');
  if (sig === lastWindowSig) return;
  lastWindowSig = sig;

  petWin.webContents.send('windows', { supported: true, list: platforms });
}

// ---------------------------------------------------------------- pomodoro

/*
 * The session lives here rather than in the renderer so it keeps counting
 * while the pet is hidden, and so a reload of the overlay cannot lose it.
 * `pomo` is null when nothing is running.
 */
let pomo = null;   // { mode, endsAt, totalMs, paused, leftMs }

function pomodoroMinutes(mode) {
  const raw = mode === 'work' ? settings.workMinutes : settings.breakMinutes;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 180) : (mode === 'work' ? 25 : 5);
}

function pomodoroState() {
  if (!pomo) return { active: false };
  return {
    active: true,
    mode: pomo.mode,
    paused: pomo.paused,
    totalMs: pomo.totalMs,
    leftMs: pomo.paused ? pomo.leftMs : Math.max(0, pomo.endsAt - Date.now()),
  };
}

function sendPomodoro() {
  const state = pomodoroState();
  toPet('pomodoro', state);
  toPanel('game', 'pomodoro', state);
}

function startPomodoro(mode) {
  const totalMs = pomodoroMinutes(mode) * 60 * 1000;
  pomo = { mode, totalMs, endsAt: Date.now() + totalMs, paused: false, leftMs: totalMs };
  debugLog(`pomodoro: ${mode} session started (${totalMs / 60000} min)`);
  toPet('pomodoro-event', { type: 'start', mode });
  sendPomodoro();
  refreshTrayMenu();
}

function pausePomodoro() {
  if (!pomo || pomo.paused) return;
  pomo.leftMs = Math.max(0, pomo.endsAt - Date.now());
  pomo.paused = true;
  sendPomodoro();
}

function resumePomodoro() {
  if (!pomo || !pomo.paused) return;
  pomo.endsAt = Date.now() + pomo.leftMs;
  pomo.paused = false;
  sendPomodoro();
}

function stopPomodoro() {
  if (!pomo) return;
  debugLog('pomodoro: stopped');
  pomo = null;
  toPet('pomodoro-event', { type: 'stop' });
  sendPomodoro();
  refreshTrayMenu();
}

function finishPomodoro() {
  const finished = pomo.mode;
  if (finished === 'work') {
    // Work always rolls into the break; that is the whole point of the cycle.
    toPet('pomodoro-event', { type: 'work-end' });
    startPomodoro('break');
  } else {
    toPet('pomodoro-event', { type: 'break-end' });
    if (settings.pomodoroLoop) {
      startPomodoro('work');
    } else {
      pomo = null;
      sendPomodoro();
      refreshTrayMenu();
    }
  }
}

// ---------------------------------------------------------------- reminders

function sendReminders() {
  const list = settings.reminders.slice().sort((a, b) => a.at - b.at);
  toPet('reminders', list);
  toPanel('reminder', 'reminders', list);
}

function addReminder(text, at) {
  const clean = String(text || '').trim().slice(0, 200) || 'Reminder';
  const when = Number(at);
  if (!Number.isFinite(when)) return null;

  const reminder = { id: crypto.randomUUID(), text: clean, at: when };
  settings.reminders.push(reminder);
  saveSettings();
  sendReminders();
  debugLog(`reminder: "${clean}" set for ${new Date(when).toLocaleString()}`);
  return reminder;
}

function cancelReminder(id) {
  const before = settings.reminders.length;
  settings.reminders = settings.reminders.filter((r) => r.id !== id);
  if (settings.reminders.length === before) return;
  saveSettings();
  sendReminders();
}

function checkReminders() {
  const nowMs = Date.now();
  const due = settings.reminders.filter((r) => r.at <= nowMs);
  if (!due.length) return;

  settings.reminders = settings.reminders.filter((r) => r.at > nowMs);
  saveSettings();

  due.forEach((r) => {
    // Anything long overdue was missed while the app was closed; dropping it
    // beats ambushing the user with last week's notes on launch.
    if (nowMs - r.at > REMINDER_GRACE_MS) {
      debugLog(`reminder: dropped stale "${r.text}"`);
      return;
    }
    debugLog(`reminder: firing "${r.text}"`);
    if (!petVisible) togglePet();
    toPet('reminder-fire', r);
  });
  sendReminders();
}

function startTicker() {
  resetWaterTimer();
  tickTimer = setInterval(() => {
    if (pomo && !pomo.paused) {
      if (Date.now() >= pomo.endsAt) finishPomodoro();
      else sendPomodoro();
    }
    checkReminders();
    checkHealth();
  }, TIMER_INTERVAL);
}

// ---------------------------------------------------------------- ipc

ipcMain.on('debug', (_e, line) => debugLog(line));
ipcMain.on('pet-box', (_e, box) => { petBox = box; });
ipcMain.on('grab-input', (_e, on) => {
  grabInput = !!on;
  if (grabInput && petWin && clickThrough) {
    clickThrough = false;
    petWin.setIgnoreMouseEvents(false);
  }
});

ipcMain.handle('get-settings', () => settings);
ipcMain.on('set-settings', (_e, patch) => {
  // Grab the nested objects first: the spread below replaces them wholesale,
  // so a patch of { accessories: { hat: 'cap' } } would otherwise wipe the
  // glasses and the held item instead of changing one slot.
  const prevAccessories = settings.accessories;
  const before = {
    water: settings.waterEveryMinutes,
    waterOn: settings.waterEnabled,
    port: settings.notifyPort,
    server: settings.notifyServerEnabled,
    walk: settings.windowWalkEnabled,
  };

  settings = { ...settings, ...patch };
  if (patch && patch.accessories) {
    settings.accessories = { ...prevAccessories, ...patch.accessories };
  }
  saveSettings();
  sendSettings();

  // Things that own an OS resource or a schedule have to be restarted when
  // their settings move, rather than picking the change up on their own.
  if (settings.waterEveryMinutes !== before.water || settings.waterEnabled !== before.waterOn) {
    resetWaterTimer();
  }
  if (settings.notifyPort !== before.port || settings.notifyServerEnabled !== before.server) {
    startNotifyServer();
  }
  if (settings.windowWalkEnabled !== before.walk) {
    if (settings.windowWalkEnabled) startWindowWatch();
    else { stopWindowWatch(); toPet('windows', { supported: true, list: [] }); }
  }
  if (patch && patch.petName !== undefined) refreshTrayMenu();
});
ipcMain.on('reset-settings', () => {
  // Reminders are user data, not a preference - a reset of the sliders should
  // not silently bin things the user asked to be reminded about.
  const keep = settings.reminders;
  settings = { ...DEFAULTS, accessories: { ...DEFAULTS.accessories }, reminders: keep };
  saveSettings();
  sendSettings();
});

// panels ------------------------------------------------------------------
ipcMain.on('open-panel', (_e, name) => openPanel(name));
ipcMain.on('close-window', (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w) w.close();
});
ipcMain.on('open-settings', createSettingsWindow);
ipcMain.on('toggle-pet', togglePet);

// clipboard history --------------------------------------------------------
ipcMain.handle('get-clipboard-history', () => publicHistory());
ipcMain.handle('restore-clipboard', (_e, id) => restoreHistory(id));
ipcMain.on('clear-clipboard-history', () => {
  history.length = 0;
  toPanel('clipboard', 'clipboard-history', publicHistory());
});

// pomodoro -----------------------------------------------------------------
ipcMain.handle('get-pomodoro', () => pomodoroState());
ipcMain.on('pomodoro', (_e, action) => {
  switch (action) {
    case 'start-work': startPomodoro('work'); break;
    case 'start-break': startPomodoro('break'); break;
    case 'pause': pausePomodoro(); break;
    case 'resume': resumePomodoro(); break;
    case 'stop': stopPomodoro(); break;
    default: break;
  }
});

// reminders ----------------------------------------------------------------
ipcMain.handle('get-reminders', () => settings.reminders.slice().sort((a, b) => a.at - b.at));
ipcMain.handle('add-reminder', (_e, payload) => addReminder(payload && payload.text, payload && payload.at));
ipcMain.on('cancel-reminder', (_e, id) => cancelReminder(id));

// let any window make the pet say something --------------------------------
ipcMain.on('pet-say', (_e, payload) => toPet('pet-say', payload || {}));

// mood ---------------------------------------------------------------------
// The renderer owns the numbers (they move every frame); main is where they
// are kept for the panel and written to disk, at most once a minute.
ipcMain.on('mood', (_e, mood) => {
  if (!mood) return;
  settings.mood = { ...settings.mood, ...mood };
  toPanel('mood', 'mood', settings.mood);
  saveSettingsSoon();
});
ipcMain.handle('get-mood', () => settings.mood);

// notifications ------------------------------------------------------------
ipcMain.handle('notify', (_e, payload) => deliverNotification(
  payload && payload.title, payload && payload.body, 'ipc',
));

// ---------------------------------------------------------------- lifecycle

// A second launch is not a second pet: it is either someone bringing the pet
// back, or another app delivering a notification through the command line.
if (!app.requestSingleInstanceLock()) {
  const outgoing = notificationFromArgv(process.argv);
  if (!outgoing) process.stdout.write('LymoPet is already running.\n');
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const incoming = notificationFromArgv(argv);
    if (incoming) {
      deliverNotification(incoming.title, incoming.body, 'cli');
      return;
    }
    if (petWin && !petVisible) togglePet();
  });

  app.whenReady().then(() => {
    loadSettings();
    createPetWindow();
    buildTray();
    startHitTest();
    startClipboardWatch();
    startTicker();
    startNotifyServer();
    startWindowWatch();

    // A notification passed on the very first launch still deserves delivery,
    // once there is a pet to deliver it to.
    const first = notificationFromArgv(process.argv);
    if (first) setTimeout(() => deliverNotification(first.title, first.body, 'cli'), 2500);

    screen.on('display-metrics-changed', sendGeometry);
    screen.on('display-added', sendGeometry);
    screen.on('display-removed', sendGeometry);
  });

  // The pet lives in the tray; closing windows must not quit the app.
  app.on('window-all-closed', (e) => { e.preventDefault?.(); });

  app.on('before-quit', () => {
    clearInterval(hitTimer);
    clearInterval(clipTimer);
    clearInterval(tickTimer);
    stopWindowWatch();
    stopNotifyServer();
    // The mood write is debounced by a minute; quitting is the deadline.
    if (saveTimer) clearTimeout(saveTimer);
    settings.moodSavedAt = Date.now();
    saveSettings();
  });
}
