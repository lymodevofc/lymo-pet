/*
 * windows.js - where the real application windows are.
 *
 * Electron can tell you about *your* windows and nothing about anybody else's,
 * and there is no cross-platform API for enumerating other processes' windows.
 * Rather than take on a native module (and the toolchain that comes with it),
 * this shells out once to a long-lived PowerShell process that P/Invokes
 * user32's EnumWindows and prints one line per snapshot. Spawning PowerShell
 * per poll would be far too expensive; spawning it once and letting it loop
 * costs a few hundred microseconds a second.
 *
 * The interop lives in the C# rather than in PowerShell callbacks, because
 * delegate marshalling from a PowerShell script block into EnumWindows is
 * fragile across PowerShell versions. Here PowerShell only calls one static
 * method and prints the result.
 *
 * Everything about this is Windows-only and best-effort: if PowerShell is
 * missing, blocked, or returns junk, the watcher reports failure once and the
 * pet falls back to the screen edges it has always used.
 */
const { spawn } = require('child_process');
const os = require('os');

// One snapshot per this many ms. EnumWindows over a typical desktop is cheap,
// but the pet only needs to notice a window move at human speed.
const POLL_MS = 700;

const CSHARP = `
using System;
using System.Text;
using System.Runtime.InteropServices;

public class LymoW {
  public delegate bool EnumProc(IntPtr h, IntPtr l);

  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextLengthW(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int GetWindowLongW(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int s);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT v, int s);

  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }

  // GetWindowRect includes the invisible resize border DWM keeps around a
  // window - about 8px a side, and 9px on a maximized one. Standing on that
  // would put the pet next to the window rather than on it, so prefer the
  // extended frame bounds, which are what the user actually sees.
  static bool Bounds(IntPtr h, out RECT r) {
    if (DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(RECT))) == 0
        && r.R > r.L && r.B > r.T) return true;
    return GetWindowRect(h, out r);
  }

  public static void Init() { try { SetProcessDPIAware(); } catch {} }

  public static string Snapshot(int selfPid) {
    StringBuilder sb = new StringBuilder();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      try {
        if (!IsWindowVisible(h)) return true;
        if (IsIconic(h)) return true;

        int len = GetWindowTextLengthW(h);
        if (len <= 0) return true;

        uint pid;
        GetWindowThreadProcessId(h, out pid);
        if ((int)pid == selfPid) return true;

        // Skip palettes and toolbars - they are not things you can sit on.
        int ex = GetWindowLongW(h, -20);
        if ((ex & 0x00000080) != 0) return true;

        // Skip DWM-cloaked windows: suspended UWP apps and virtual-desktop
        // strays report perfectly good bounds while being invisible.
        int cloaked = 0;
        DwmGetWindowAttribute(h, 14, out cloaked, sizeof(int));
        if (cloaked != 0) return true;

        RECT r;
        if (!Bounds(h, out r)) return true;
        int w = r.R - r.L;
        int ht = r.B - r.T;
        if (w < 80 || ht < 40) return true;

        StringBuilder t = new StringBuilder(len + 1);
        GetWindowTextW(h, t, len + 1);
        string title = t.ToString().Replace("|", " ").Replace(";", " ").Replace("\\n", " ");

        sb.Append(h.ToInt64()).Append('|').Append(r.L).Append('|').Append(r.T)
          .Append('|').Append(w).Append('|').Append(ht).Append('|').Append(title)
          .Append(';');
      } catch {}
      return true;
    }, IntPtr.Zero);
    return sb.ToString();
  }
}
`;

function buildScript(pid) {
  return `
$ErrorActionPreference = 'Stop'
$OutputEncoding = [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
${CSHARP}
'@
[LymoW]::Init()
while ($true) {
  try {
    $s = [LymoW]::Snapshot(${pid})
    [Console]::Out.WriteLine('W ' + $s)
    [Console]::Out.Flush()
  } catch {
    [Console]::Out.WriteLine('E ' + $_.Exception.Message)
    [Console]::Out.Flush()
  }
  Start-Sleep -Milliseconds ${POLL_MS}
}
`;
}

/**
 * Starts the watcher.
 *
 * onSnapshot(list) gets an array of { id, x, y, w, h, title } in *physical*
 * screen pixels - the caller converts to whatever space it needs.
 * onFail(reason) fires once if the watcher cannot run at all.
 */
function start(onSnapshot, onFail) {
  if (os.platform() !== 'win32') {
    onFail('window tracking is only implemented on Windows');
    return { stop() {} };
  }

  let child = null;
  let failed = false;
  let buffer = '';
  let gotSnapshot = false;
  let stderrText = '';
  let startupTimer = null;

  const fail = (reason) => {
    if (failed) return;
    failed = true;
    clearTimeout(startupTimer);
    onFail(reason);
  };

  try {
    // -EncodedCommand sidesteps every layer of quoting between here and
    // PowerShell, and works from inside an asar archive where a .ps1 on disk
    // would not exist.
    const encoded = Buffer.from(buildScript(process.pid), 'utf16le').toString('base64');
    child = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-EncodedCommand', encoded,
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    fail(`could not start powershell: ${err.message}`);
    return { stop() {} };
  }

  child.on('error', (err) => fail(`powershell failed: ${err.message}`));
  child.on('exit', (code) => {
    if (code !== 0) fail(`powershell exited with code ${code}`);
  });

  /*
   * stderr is NOT a failure signal here. PowerShell emits a "#< CLIXML"
   * serialization preamble on stderr as a matter of course, so treating any
   * stderr output as fatal disables window tracking on a perfectly healthy
   * run. It is kept only to explain a real failure if one happens.
   */
  child.stderr.on('data', (chunk) => {
    stderrText = (stderrText + chunk).slice(-2000);
  });

  // The real health check: a working helper produces a snapshot promptly.
  startupTimer = setTimeout(() => {
    if (!gotSnapshot) {
      const hint = stderrText.replace(/#< CLIXML[\s\S]*?<Objs[^>]*>/g, '').trim();
      fail(`no window data after 20s${hint ? `: ${hint.slice(0, 200)}` : ''}`);
    }
  }, 20000);

  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let nl = buffer.indexOf('\n');
    while (nl !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      nl = buffer.indexOf('\n');

      if (line.startsWith('E ')) { fail(line.slice(2)); continue; }
      if (!line.startsWith('W ')) continue;

      const list = [];
      line.slice(2).split(';').forEach((entry) => {
        if (!entry) return;
        const parts = entry.split('|');
        if (parts.length < 5) return;
        const rect = {
          id: parts[0],
          x: Number(parts[1]),
          y: Number(parts[2]),
          w: Number(parts[3]),
          h: Number(parts[4]),
          title: parts[5] || '',
        };
        if ([rect.x, rect.y, rect.w, rect.h].every(Number.isFinite)) list.push(rect);
      });

      gotSnapshot = true;
      clearTimeout(startupTimer);
      onSnapshot(list);
    }

    // A runaway buffer means we are not seeing newlines; do not grow forever.
    if (buffer.length > 1 << 16) buffer = '';
  });

  return {
    stop() {
      clearTimeout(startupTimer);
      if (child && !child.killed) {
        try { child.kill(); } catch { /* already gone */ }
      }
      child = null;
    },
  };
}

module.exports = { start, buildScript, POLL_MS };
