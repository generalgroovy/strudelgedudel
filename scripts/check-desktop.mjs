import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { access, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const folder = await mkdtemp(join(tmpdir(), "atlas-shortcut-test-"));
const install = () => execFileSync(process.execPath, [join(root, "scripts", "install-desktop.mjs"), "--directory", folder], { stdio: "inherit" });
const windows = process.platform === "win32";
const previous = join(folder, windows ? "Strudel Atlas.lnk" : "strudel-atlas.desktop");
async function previousLauncher(managed) {
  if (windows) {
    const script = "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:STUDIO_TEST_LINK);$s.TargetPath=$env:STUDIO_TEST_EXE;$s.Description=$env:STUDIO_TEST_DESCRIPTION;$s.Save()";
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, env: {
      ...process.env, STUDIO_TEST_LINK: previous, STUDIO_TEST_EXE: process.execPath,
      STUDIO_TEST_DESCRIPTION: managed ? "Strudel Atlas desktop music studio" : "Personal shortcut",
    } });
  } else {
    await writeFile(previous, "[Desktop Entry]\nType=Application\nName=Strudel Atlas\nExec=true\n" + (managed ? "X-Strudel-Atlas-Launcher=true\n" : ""));
  }
}
try {
  await previousLauncher(true);
  install();
  await assert.rejects(access(previous), { code: "ENOENT" });
  await previousLauncher(false);
  install();
  await access(previous);
  const versions = await readdir(join(folder, "application"));
  assert.equal(versions.length, 1);
  const app = join(folder, "application", versions[0]);
  if (process.platform === "win32") {
    const read = "$l=(New-Object -ComObject WScript.Shell).CreateShortcut($env:ATLAS_TEST_LINK);[Console]::WriteLine($l.TargetPath);[Console]::WriteLine($l.Arguments)";
    const result = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", read], { encoding: "utf8", windowsHide: true, env: {
      ...process.env, ATLAS_TEST_LINK: join(folder, "strudelgedudel.lnk"),
    } });
    assert.equal(await realpath(result.trim()), await realpath(join(app, "strudelgedudel.exe")));
  } else {
    const entry = await readFile(join(folder, "strudelgedudel.desktop"), "utf8");
    assert.ok(entry.includes("\nName=strudelgedudel\n"));
    assert.ok(entry.includes('Exec="' + join(app, "strudelgedudel") + '"'));
    assert.ok(entry.includes("Icon=" + join(app, "resources", "favicon.svg")));
    assert.ok(entry.includes("Terminal=false"));
  }
  console.log("Renamed shortcut targets strudelgedudel. Upgrade replaced the managed old launcher, retained an unrelated shortcut and reused the build.");
} finally {
  if (dirname(resolve(folder)) === resolve(tmpdir()) && basename(folder).startsWith("atlas-shortcut-test-")) await rm(folder, { recursive: true, force: true, maxRetries: 4 });
}
