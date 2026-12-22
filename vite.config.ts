import { defineConfig } from "vite";
import { languageNotes } from "./scripts/language-notes.ts";
import { languageSource } from "./scripts/language-source.ts";
const notes = "virtual:language-notes";
const source = "virtual:language-source";
export default defineConfig({
  base: "./",
  plugins: [{
    name: "strudel-language-notes",
    resolveId(id) { if (id === notes || id === source) return "\0" + id; },
    load(id) {
      if (id === "\0" + notes) return "export default " + JSON.stringify(languageNotes());
      if (id === "\0" + source) return "export default " + JSON.stringify(languageSource());
    },
  }],
});
