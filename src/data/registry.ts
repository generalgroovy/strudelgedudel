import metadata from "../../songs/breakbeat-199.json";
import source from "../../songs/breakbeat-199.strudel?raw";
import { normalizeRecord } from "../lib/registry";

export const bundledSongs = [normalizeRecord({ ...metadata, code: source })];
