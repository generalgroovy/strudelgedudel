import { packager } from "@electron/packager";
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const stage = await mkdtemp(join(tmpdir(), "atlas-package-"));
const out = resolve(root, ".local", "packages");
const icon = join(root, "scripts", "strudel-atlas.ico");
try {
  await cp(join(root, "dist"), join(stage, "dist"), { recursive: true });
  await cp(join(root, "desktop"), join(stage, "desktop"), { recursive: true });
  await cp(icon, join(stage, "desktop", "strudel-atlas.ico"));
  await mkdir(join(stage, "licenses"));
  for (const file of ["LICENSE", "THIRD_PARTY_NOTICES.md"]) await cp(join(root, file), join(stage, "licenses", file));
  for (const name of ["electron", "@codemirror/state", "@codemirror/view", "@codemirror/language", "@codemirror/commands",
    "@codemirror/lang-javascript", "@codemirror/autocomplete", "@codemirror/lint", "@codemirror/search", "@lezer/common", "@lezer/highlight",
    "@lezer/javascript", "@lezer/lr", "crelt", "style-mod", "w3c-keyname", "@marijn/find-cluster-break"]) {
    await cp(join(root, "node_modules", name, "LICENSE"), join(stage, "licenses", name.replaceAll("/", "-") + ".txt"));
  }
  await writeFile(join(stage, "package.json"), JSON.stringify({ name: pkg.name, productName: "Strudel Atlas",
    version: pkg.version, license: pkg.license, main: "desktop/main.cjs" }));
  const [folder] = await packager({ dir: stage, out, name: "Strudel Atlas", executableName: process.platform === "linux" ? "strudel-atlas" : "Strudel Atlas",
    electronVersion: pkg.devDependencies.electron, appVersion: pkg.version, icon, extraResource: [join(root, "public", "favicon.svg")], asar: true, prune: false, overwrite: true,
    win32metadata: { CompanyName: "Strudel Atlas", FileDescription: "Strudel Atlas music studio", ProductName: "Strudel Atlas" } });
  if (process.platform === "linux") {
    await chmod(folder, 0o755);
    await chmod(join(folder, "strudel-atlas"), 0o755);
  }
  console.log(folder);
} finally {
  if (dirname(resolve(stage)) === resolve(tmpdir()) && basename(stage).startsWith("atlas-package-")) await rm(stage, { recursive: true, force: true });
}
