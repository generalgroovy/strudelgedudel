// Run after the production build, with port 4173 free. Only stop the preview started here.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const launcher = join(root, 'scripts', 'desktop.mjs');
const lease = join(root, '.local', 'desktop', 'running');
const url = 'http://127.0.0.1:4173/';
const song = url + '#song=breakbeat-199';
const run = arg => exec(process.execPath, [launcher, arg], { cwd: root, windowsHide: true, timeout: 20000 });
async function until(check) {
  const end = Date.now() + 10000;
  do { if (await check()) return; await delay(100); } while (Date.now() < end);
  throw new Error('Timed out waiting for desktop launcher state.');
}
assert.ok(!existsSync(lease), 'Stop the desktop preview before testing (npm run desktop:stop).');
const foreign = createServer((_req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<title>Unrelated application</title>');
});
await new Promise((ok, fail) => foreign.once('error', fail).listen(4173, '127.0.0.1', ok));
try {
  await assert.rejects(run('start'), e => e.code === 1 && e.stderr.includes('different server'));
  assert.match(await (await fetch(url)).text(), /Unrelated application/);
  assert.ok(!existsSync(lease));
} finally { await new Promise(ok => foreign.close(ok)); }

const folder = await mkdtemp(join(tmpdir(), 'Atlas desktop check '));
const linux = process.platform === 'linux';
const shortcut = join(folder, linux ? 'strudel-atlas.desktop' : 'Strudel Atlas.lnk');
const opener = join(folder, 'xdg-open');
const receipt = join(folder, 'opened-url');
let ownedToken;
try {
  await exec(process.execPath, [join(root, 'scripts', 'install-desktop.mjs'), '--directory', folder], { cwd: root });
  assert.ok(existsSync(shortcut));
  if (linux) {
    // Execute the actual .desktop entry using the desktop framework. Record the URL instead of opening a CI browser.
    await writeFile(opener, '#!/bin/sh\nprintf "%s\\n" "$1" > "$ATLAS_OPEN_RECEIPT"\n');
    await chmod(opener, 0o755);
    await exec('gio', ['launch', shortcut], { timeout: 20000,
      env: { ...process.env, PATH: folder + ':' + process.env.PATH, ATLAS_OPEN_RECEIPT: receipt } });
    await until(() => existsSync(receipt));
    assert.equal((await readFile(receipt, 'utf8')).trim(), song);
  } else {
    const { stdout } = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:ATLAS_CHECK_SHORTCUT); @($s.TargetPath,$s.Arguments,$s.WorkingDirectory) | ConvertTo-Json -Compress'],
      { windowsHide: true, env: { ...process.env, ATLAS_CHECK_SHORTCUT: shortcut } });
    const [target, args, cwd] = JSON.parse(stdout);
    assert.equal(target.toLowerCase(), process.execPath.toLowerCase());
    assert.equal(args, '"' + launcher + '"'); assert.equal(cwd.toLowerCase(), root.toLowerCase());
    assert.equal((await run('start')).stdout.trim(), song);
  }
  await until(() => existsSync(lease));
  ownedToken = await readFile(lease, 'utf8');
  assert.equal(await (await fetch(url)).text(), await readFile(join(root, 'dist', 'index.html'), 'utf8'));
  assert.deepEqual(Buffer.from(await (await fetch(url + 'engine.js')).arrayBuffer()), await readFile(join(root, 'dist', 'engine.js')));
  assert.equal((await run('start')).stdout.trim(), song);
  assert.equal(await readFile(lease, 'utf8'), ownedToken, 'repeat launch must reuse the running preview');
} finally {
  if (ownedToken && existsSync(lease) && (await readFile(lease, 'utf8')) === ownedToken) {
    await run('stop');
    await until(async () => { try { await fetch(url); return false; } catch { return true; } });
  }
  for (const file of [shortcut, opener, receipt]) await rm(file, { force: true });
  await rmdir(folder);
}
console.log('Desktop checks passed: install, correct URL/build, reuse, stop and busy-port handling.');
