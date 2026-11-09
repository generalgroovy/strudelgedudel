// Launch the built app on its usual browser origin. No shell, port fallback or PID killing.
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, unwatchFile, watchFile, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const entry = fileURLToPath(import.meta.url);
const root = dirname(dirname(entry));
const state = join(root, '.local', 'desktop');
const lease = join(state, 'running');
const log = join(state, 'preview.log');
const url = 'http://127.0.0.1:4173/';
const song = url + '#song=breakbeat-199';
const mode = process.argv[2] || 'open';
const conflict = 'Port 4173 is in use by a different server. Stop that server and reopen Strudel Atlas.';
const owner = () => { try { return readFileSync(lease, 'utf8'); } catch { return null; } };

async function serve() {
  const { preview } = await import('vite');
  const server = await preview({ root, configFile: false, logLevel: 'error',
    preview: { host: '127.0.0.1', port: 4173, strictPort: true, open: false } });
  const token = randomUUID();
  try { writeFileSync(lease, token, { mode: 0o600 }); }
  catch (error) { await server.close(); throw error; }
  watchFile(lease, { interval: 500 }, () => {
    if (owner() !== token) { unwatchFile(lease); void server.close(); }
  });
  server.httpServer.once('close', () => {
    unwatchFile(lease);
    if (owner() === token) rmSync(lease, { force: true });
  });
}

async function matches(index) {
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(1500), redirect: 'manual' });
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return false;
    throw new Error(conflict, { cause: error });
  }
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html') ||
      Number(response.headers.get('content-length') || 0) > 65536 ||
      (await response.text()) !== index) throw new Error(conflict);
  return true;
}

async function start() {
  let index;
  try { index = readFileSync(join(root, 'dist', 'index.html'), 'utf8'); }
  catch { throw new Error('The app is not built. Run npm run desktop:install from this checkout.'); }
  if (await matches(index)) return;
  const output = openSync(log, 'a');
  let child;
  try {
    child = spawn(process.execPath, [entry, 'serve'], { cwd: root, detached: true,
      windowsHide: true, stdio: ['ignore', output, output] });
  } finally { closeSync(output); }
  let spawnError;
  child.on('error', e => { spawnError = e; });
  child.unref();
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    if (await matches(index)) return;
    if (spawnError) throw spawnError;
    if (child.exitCode !== null) break;
    await delay(150);
  }
  throw new Error('Strudel Atlas could not start. See ' + log);
}

function openBrowser() {
  const win = process.platform === 'win32';
  const result = spawnSync(win ? 'rundll32.exe' : 'xdg-open',
    win ? ['url.dll,FileProtocolHandler', song] : [song], { windowsHide: true, stdio: 'ignore' });
  if (result.error || result.status !== 0) throw new Error('The app is ready. Open ' + song + ' in your browser.');
}

try {
  mkdirSync(state, { recursive: true, mode: 0o700 });
  if (mode === 'serve') await serve();
  else if (mode === 'stop') {
    if (owner() === null) console.log('No desktop preview managed by this checkout.');
    else { rmSync(lease, { force: true }); console.log('Requested stop for this checkout’s desktop preview.'); }
  } else if (mode === 'open' || mode === 'start') {
    await start();
    console.log(song);
    if (mode === 'open') openBrowser();
  } else throw new Error('Expected open, start, serve, or stop.');
} catch (error) {
  const message = error.message || String(error);
  console.error(message);
  if (mode === 'open') {
    try { writeFileSync(join(state, 'last-error.txt'), message + '\n'); } catch {}
    if (process.platform === 'win32') {
      spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        "(New-Object -ComObject WScript.Shell).Popup($env:ATLAS_LAUNCH_ERROR,0,'Strudel Atlas',48) | Out-Null"],
        { windowsHide: true, env: { ...process.env, ATLAS_LAUNCH_ERROR: message } });
    } else {
      const notice = spawnSync('zenity', ['--error', '--title=Strudel Atlas', '--text=' + message]);
      if (notice.error) spawnSync('notify-send', ['Strudel Atlas', message]);
    }
  }
  process.exitCode = 1;
}
