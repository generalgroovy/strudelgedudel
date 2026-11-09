import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const source = join(root, ".local", "packages", "Strudel Atlas-" + process.platform + "-" + process.arch);
const output = join(root, ".local", "release");
await mkdir(output, { recursive: true });
const name = "Strudel-Atlas-" + pkg.version + "-" + process.platform + "-" + process.arch;
const windows = process.platform === "win32";
execFileSync("tar", [windows ? "-acf" : "-czf", join(output, name + (windows ? ".zip" : ".tar.gz")), "-C", dirname(source), basename(source)], { stdio: "inherit" });
if (process.platform === "linux") {
  const stage = await mkdtemp(join(tmpdir(), "atlas-deb-"));
  try {
    const opt = join(stage, "opt", "strudel-atlas");
    const menu = join(stage, "usr", "share", "applications");
    await chmod(stage, 0o755);
    await cp(source, opt, { recursive: true, verbatimSymlinks: true });
    await chmod(join(stage, "opt"), 0o755);
    await chmod(opt, 0o755);
    await chmod(join(opt, "strudel-atlas"), 0o755);
    await chmod(join(opt, "chrome-sandbox"), 0o4755);
    await mkdir(menu, { recursive: true });
    await writeFile(join(menu, "strudel-atlas.desktop"), [
      "[Desktop Entry]", "Type=Application", "Name=Strudel Atlas", "Comment=Compose and play Strudel patterns",
      "Exec=/opt/strudel-atlas/strudel-atlas", "Icon=/opt/strudel-atlas/resources/favicon.svg", "Terminal=false", "Categories=AudioVideo;Audio;Education;", "",
    ].join("\n"));
    await mkdir(join(stage, "DEBIAN"));
    const arch = execFileSync("dpkg", ["--print-architecture"], { encoding: "utf8" }).trim();
    await writeFile(join(stage, "DEBIAN", "control"), [
      "Package: strudel-atlas", "Version: " + pkg.version, "Architecture: " + arch, "Maintainer: Strudel Atlas <41192316+generalgroovy@users.noreply.github.com>",
      "Description: Strudel desktop music studio and interactive pattern editor", "Section: sound", "Priority: optional",
      "Depends: libgtk-3-0 | libgtk-4-1, libnss3, libxss1, libasound2 | libasound2t64, libgbm1, libatk-bridge2.0-0, libxkbcommon0, libdrm2", "",
    ].join("\n"));
    execFileSync("dpkg-deb", ["--root-owner-group", "-Zxz", "-z2", "--build", stage, join(output, name + ".deb")], { stdio: "inherit" });
  } finally {
    if (dirname(resolve(stage)) === resolve(tmpdir()) && basename(stage).startsWith("atlas-deb-")) await rm(stage, { recursive: true, force: true });
  }
}
