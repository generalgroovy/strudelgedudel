import { execFileSync, spawnSync } from 'node:child_process';
import { accessSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const directory = process.argv[2] === '--directory' && process.argv[3] ? resolve(process.argv[3]) : '';
const marker = 'X-strudelgedudel-Launcher=true';
const previousMarker = 'X-Strudel-Atlas-Launcher=true';
// Desktop Entry escaping happens once for the string and again for the Exec argument.
const stringValue = s => s.replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll('\r', '\\r').replaceAll('\t', '\\t');
const execArg = s => stringValue('"' + s.replace(/["$\\\x60]/g, c => '\\' + c).replaceAll('%', '%%') + '"');

try {
  if (process.argv.length > 2 && !(directory && process.argv.length === 4)) throw new Error('Expected --directory PATH or no arguments.');
  if (!['win32', 'linux'].includes(process.platform)) throw new Error('Desktop installation supports Windows and Linux.');
  const windows = process.platform === 'win32';
  const share = process.env.XDG_DATA_HOME && isAbsolute(process.env.XDG_DATA_HOME)
    ? process.env.XDG_DATA_HOME : join(homedir(), '.local', 'share');
  const source = join(root, '.local', 'packages', pkg.productName + '-' + process.platform + '-' + process.arch);
  const exe = pkg.name + (windows ? '.exe' : '');
  accessSync(join(source, exe));
  const digest = createHash('sha256').update(readFileSync(join(source, 'resources', 'app.asar'))).digest('hex').slice(0, 16);
  const base = directory ? join(directory, 'application') : windows
    ? join(process.env.LOCALAPPDATA, 'Programs', pkg.productName) : join(share, pkg.name);
  const installed = join(base, pkg.version + '-' + digest);
  mkdirSync(base, { recursive: true });
  if (!existsSync(installed)) {
    const stage = mkdtempSync(join(base, '.install-'));
    try {
      cpSync(source, stage, { recursive: true, verbatimSymlinks: true });
      try { renameSync(stage, installed); } catch (error) { if (!existsSync(installed)) throw error; }
    } finally {
      if (dirname(resolve(stage)) === resolve(base) && existsSync(stage)) rmSync(stage, { recursive: true });
    }
  }
  const executable = join(installed, exe);
  accessSync(executable);
  if (process.platform === 'win32') {
    // The shell resolves redirected/OneDrive desktops. Keep paths as data, not shell commands.
    const ps = [
      "$ErrorActionPreference = 'Stop'",
      "[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)",
      "$dest = $env:ATLAS_LINK_DIR",
      "if (-not $dest) { $dest = [Environment]::GetFolderPath('DesktopDirectory') }",
      "if (-not $dest) { throw 'No desktop directory was found.' }",
      "[IO.Directory]::CreateDirectory($dest) | Out-Null",
      "$path = Join-Path $dest ($env:STUDIO_PRODUCT + '.lnk')",
      "$shell = New-Object -ComObject WScript.Shell",
      "$link = $shell.CreateShortcut($path)",
      "$description = $env:STUDIO_PRODUCT + ' desktop music studio'",
      "if ((Test-Path -LiteralPath $path) -and $link.Description -ne $description) { throw ('An unrelated shortcut already exists: ' + $path) }",
      "$link.TargetPath = $env:ATLAS_EXE",
      "$link.Arguments = ''",
      "$link.WorkingDirectory = [IO.Path]::GetDirectoryName($env:ATLAS_EXE)",
      "$link.Description = $description",
      "$link.IconLocation = $env:ATLAS_EXE + ',0'",
      "$link.WindowStyle = 1",
      "$link.Save()",
      "$previous = Join-Path $dest 'Strudel Atlas.lnk'",
      "$ownedPrevious = $false",
      "if (Test-Path -LiteralPath $previous -PathType Leaf) {",
      "  $oldDescription = $shell.CreateShortcut($previous).Description",
      "  $ownedPrevious = $oldDescription -in @('Strudel Atlas desktop music studio', 'Open Breakbeat 199 in Strudel Atlas (local desktop launcher)')",
      "}",
      "[pscustomobject]@{ shortcut = $path; target = $shell.CreateShortcut($path).TargetPath; ownedPrevious = $ownedPrevious } | ConvertTo-Json -Compress",
    ].join('\n');
    const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      windowsHide: true, encoding: 'utf8', env: { ...process.env, ATLAS_LINK_DIR: directory,
        ATLAS_EXE: executable, STUDIO_PRODUCT: pkg.productName },
    });
    const { shortcut, target, ownedPrevious } = JSON.parse(output);
    // The shell can expand a short Windows path (such as RUNNER~1) in the saved shortcut.
    if (realpathSync.native(target) !== realpathSync.native(executable)) throw new Error('The saved shortcut points to a different application.');
    if (ownedPrevious) rmSync(join(dirname(shortcut), 'Strudel Atlas.lnk'), { force: true });
    console.log(shortcut);
  } else if (process.platform === 'linux') {
    const resolver = directory ? null : spawnSync('xdg-user-dir', ['DESKTOP'], { encoding: 'utf8' });
    const location = resolver?.status === 0 ? resolver.stdout.trim() : '';
    const desktop = location && isAbsolute(location) ? location : join(homedir(), 'Desktop');
    const dirs = directory ? [directory] : [join(share, 'applications'), ...(desktop === homedir() ? [] : [desktop])];
    const files = [...new Set(dirs)].map(folder => join(folder, pkg.name + '.desktop'));
    const contents = ['[Desktop Entry]', 'Type=Application', 'Version=1.0', 'Name=' + pkg.productName,
      'Comment=Compose and play Strudel patterns', 'Terminal=false',
      'Exec=' + execArg(executable),
      'Icon=' + stringValue(join(installed, 'resources', 'favicon.svg')),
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
    for (const file of files) {
      const previous = join(dirname(file), 'strudel-atlas.desktop');
      if (existsSync(previous) && readFileSync(previous, 'utf8').split(/\r?\n/).includes(previousMarker)) rmSync(previous);
    }
    if (!directory && desktop === homedir()) console.log('XDG desktop icons are disabled. Open ' + pkg.productName + ' from Applications.');
  } else throw new Error('Desktop installation supports Windows and Linux.');
} catch (error) {
  console.error(error.message || error);
  process.exitCode = 1;
}
