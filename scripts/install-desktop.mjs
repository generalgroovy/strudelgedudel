import { execFileSync, spawnSync } from 'node:child_process';
import { accessSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const launcher = join(root, 'scripts', 'desktop.mjs');
const directory = process.argv[2] === '--directory' && process.argv[3] ? resolve(process.argv[3]) : '';
const marker = 'X-Strudel-Atlas-Launcher=true';
// Desktop Entry escaping happens once for the string and again for the Exec argument.
const stringValue = s => s.replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll('\r', '\\r').replaceAll('\t', '\\t');
const execArg = s => stringValue('"' + s.replace(/["$\\\x60]/g, c => '\\' + c).replaceAll('%', '%%') + '"');

try {
  if (process.argv.length > 2 && !(directory && process.argv.length === 4)) throw new Error('Expected --directory PATH or no arguments.');
  accessSync(join(root, 'dist', 'index.html'));
  if (process.platform === 'win32') {
    // The shell resolves redirected/OneDrive desktops. Keep paths as data, not shell commands.
    const ps = [
      "$ErrorActionPreference = 'Stop'",
      "$dest = $env:ATLAS_LINK_DIR",
      "if (-not $dest) { $dest = [Environment]::GetFolderPath('DesktopDirectory') }",
      "if (-not $dest) { throw 'No desktop directory was found.' }",
      "[IO.Directory]::CreateDirectory($dest) | Out-Null",
      "$path = Join-Path $dest 'Strudel Atlas.lnk'",
      "$link = (New-Object -ComObject WScript.Shell).CreateShortcut($path)",
      "$description = 'Open Breakbeat 199 in Strudel Atlas (local desktop launcher)'",
      "if ((Test-Path -LiteralPath $path) -and $link.Description -ne $description) { throw ('An unrelated shortcut already exists: ' + $path) }",
      "$link.TargetPath = $env:ATLAS_LINK_NODE",
      "$link.Arguments = '\"' + $env:ATLAS_LINK_SCRIPT + '\"'",
      "$link.WorkingDirectory = $env:ATLAS_LINK_ROOT",
      "$link.Description = $description",
      "$link.IconLocation = (Join-Path $env:ATLAS_LINK_ROOT 'scripts\\strudel-atlas.ico') + ',0'",
      "$link.WindowStyle = 7",
      "$link.Save()",
      "Write-Output $path",
    ].join('\n');
    const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      windowsHide: true, encoding: 'utf8', env: { ...process.env, ATLAS_LINK_DIR: directory,
        ATLAS_LINK_NODE: process.execPath, ATLAS_LINK_SCRIPT: launcher, ATLAS_LINK_ROOT: root },
    });
    console.log(output.trim());
  } else if (process.platform === 'linux') {
    const resolver = directory ? null : spawnSync('xdg-user-dir', ['DESKTOP'], { encoding: 'utf8' });
    const location = resolver?.status === 0 ? resolver.stdout.trim() : '';
    const desktop = location && isAbsolute(location) ? location : join(homedir(), 'Desktop');
    const share = process.env.XDG_DATA_HOME && isAbsolute(process.env.XDG_DATA_HOME)
      ? process.env.XDG_DATA_HOME : join(homedir(), '.local', 'share');
    const dirs = directory ? [directory] : [join(share, 'applications'), ...(desktop === homedir() ? [] : [desktop])];
    const files = [...new Set(dirs)].map(folder => join(folder, 'strudel-atlas.desktop'));
    const contents = ['[Desktop Entry]', 'Type=Application', 'Version=1.0', 'Name=Strudel Atlas',
      'Comment=Open Breakbeat 199 in the local song workspace', 'Terminal=false',
      'Exec=' + execArg(process.execPath) + ' ' + execArg(launcher),
      'Icon=' + stringValue(join(root, 'public', 'favicon.svg')),
      'Categories=AudioVideo;Audio;Education;', marker, ''].join('\n');
    for (const file of files) {
      if (existsSync(file) && !readFileSync(file, 'utf8').split('\n').includes(marker)) {
        throw new Error('An unrelated launcher already exists: ' + file);
      }
    }
    for (const file of files) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, contents, { mode: 0o755 });
      chmodSync(file, 0o755);
      console.log(file);
    }
    if (!directory && desktop === homedir()) console.log('XDG desktop icons are disabled. Open Strudel Atlas from Applications.');
  } else throw new Error('Desktop installation supports Windows and Linux.');
} catch (error) {
  console.error(error.message || error);
  process.exitCode = 1;
}
