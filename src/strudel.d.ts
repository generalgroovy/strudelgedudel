declare module "@strudel/web";
declare module "@strudel/core";
declare module "@strudel/mini";
declare module "@strudel/tonal";
declare module "@strudel/transpiler";
declare module "*.strudel?raw" { const source: string; export default source; }
declare module "virtual:language-notes" {
  const notes: ReturnType<typeof import("../scripts/language-notes.ts").languageNotes>;
  export default notes;
}
declare module "virtual:language-source" {
  const definitions: ReturnType<typeof import("../scripts/language-source.ts").languageSource>;
  export default definitions;
}
