import { prepareMix } from "./mix";
import { readSong } from "./parts";
import { readTake, takeLanesMatch } from "./take";
import { takePattern } from "./take-pattern";

const data = (value: unknown) => JSON.stringify(value).replaceAll("/", "\\u002f")
  .replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");

/** The desktop reads an editable table. A standalone .strudel file gets
 * executable pattern routing instead, including live registration via all(). */
export function portableTake(code: string, bpm?: number) {
  const saved = readTake(code);
  if (!saved) return code;
  const { source, take } = saved;
  const mix = prepareMix(source);
  if (!takeLanesMatch(take, mix.lanes)) throw Error("Check part names in Edit take before export.");
  const output = readSong(mix.code).output;
  const at = output?.start ?? mix.code.length;
  const ids = data(mix.lanes.map(lane => lane.id));
  const tag = "const " + mix.helper + " = (i, p) => p?._Pattern ? p.withHaps(xs => " +
    "xs.map(h => h.setContext({ ...h.context, sgVoice: " + ids + "[i] }))) : p;";
  // Install after user all() or hush(). Keep JS data outside mini-notation.
  const tempo = saved.projectTempo && bpm && Number.isFinite(bpm) ? "setcps(" + bpm + " / 240);\n" : "";
  const transform = tempo + "all(p => (" + takePattern.toString() + ")(p, " + data(take) + "));";
  return "/* mini-off */\n" + tag + "\n/* mini-on */\n" + mix.code.slice(0, at) +
    "\n;/* mini-off */\n" + transform + "\n/* mini-on */\n" + mix.code.slice(at);
}
