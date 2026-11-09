import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, realpath, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const folder = await mkdtemp(join(tmpdir(), "atlas-shortcut-test-"));
const install = () => execFileSync(process.execPath, [join(root, "scripts", "install-desktop.mjs"), "--directory", folder], { stdio: "inherit" });
try {
  install();
  install();
  const versions = await readdir(join(folder, "application"));
  assert.equal(versions.length, 1);
  const app = join(folder, "application", versions[0]);
  if (process.platform === "win32") {
    const read = "$l=(New-Object -ComObject WScript.Shell).CreateShortcut($env:ATLAS_TEST_LINK);[Console]::WriteLine($l.TargetPath);[Console]::WriteLine($l.Arguments)";
    const result = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", read], { encoding: "utf8", windowsHide: true, env: {
      ...process.env, ATLAS_TEST_LINK: join(folder, "Strudel Atlas.lnk"),
    } });
    assert.equal(await realpath(result.trim()), await realpath(join(app, "Strudel Atlas.exe")));
  } else {
    const entry = await readFile(join(folder, "strudel-atlas.desktop"), "utf8");
    assert.ok(entry.includes('Exec="' + join(app, "strudel-atlas") + '"'));
    assert.ok(entry.includes("Icon=" + join(app, "resources", "favicon.svg")));
    assert.ok(entry.includes("Terminal=false"));
  }
  console.log("Desktop shortcut targets the versioned application executable. Reinstallation reuses the same build.");
} finally {
  if (dirname(resolve(folder)) === resolve(tmpdir()) && basename(folder).startsWith("atlas-shortcut-test-")) await rm(folder, { recursive: true, force: true, maxRetries: 4 });
}
