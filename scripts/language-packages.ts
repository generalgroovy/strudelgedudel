import { readdirSync } from "node:fs";
import { join } from "node:path";

// webaudio re-exports SuperDough and installs drawing methods on Pattern.
export const languagePackages = ["core", "mini", "tonal", "webaudio", "web", "draw", "superdough"].map(dir => {
  const folder = join("node_modules", dir === "superdough" ? "" : "@strudel", dir);
  const files = readdirSync(folder).filter(file => file.endsWith(".mjs") && file !== "worklets.mjs").sort();
  return { dir, folder, files };
});
