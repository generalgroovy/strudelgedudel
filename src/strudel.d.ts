declare module "@strudel/web";
declare module "@strudel/core";
declare module "@strudel/mini";
declare module "@strudel/tonal";
declare module "@strudel/transpiler";
declare module "*.strudel?raw" { const source: string; export default source; }
