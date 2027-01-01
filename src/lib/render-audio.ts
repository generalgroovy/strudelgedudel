import { getAudioContext, initAudio, setAudioContext, setSuperdoughAudioController, superdough } from "@strudel/web";
import { collectOnsets, renderRange, silentWav, stereoWav, WAV_RATE, type Bounce } from "./wav";

type Occurrence = {
  hasOnset(): boolean;
  ensureObjectValue(): void;
  whole: { begin: number };
  duration: number;
  value: unknown;
};

/** Run only in the one-shot export frame. The main engine keeps its original context. */
export async function renderAudio(pattern: { queryArc(a: number, b: number, options: { _cps: number }): Occurrence[] },
    cps: number, settings: Bounce, progress: (message: string) => void) {
  const { begin, end, frames } = renderRange(settings, cps);
  const events = collectOnsets(begin, end, (a, b) => pattern.queryArc(a, b, { _cps: cps }));
  if (!events.length && settings.stems) return silentWav(frames);
  if (!events.length) throw new Error("No notes start in these bars. Check the mix and range.");
  // SuperDough cut groups and voice stealing depend on scheduling order.
  events.sort((a, b) => Number(a.whole.begin) - Number(b.whole.begin));
  await getAudioContext().close();
  const context = new OfflineAudioContext(2, frames, WAV_RATE);
  setAudioContext(context);
  setSuperdoughAudioController(null);
  await initAudio({ multiChannelOrbits: false });
  for (const [i, hap] of events.entries()) {
    if (i % 128 === 0) {
      progress("Scheduling " + i + " / " + events.length + " notes…");
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    const cycle = Number(hap.whole.begin);
    hap.ensureObjectValue();
    await superdough(hap.value, (cycle - begin) / cps, Number(hap.duration) / cps, cps, cycle);
  }
  progress("Rendering audio…");
  const rendered = await context.startRendering();
  const wav = stereoWav(rendered.getChannelData(0), rendered.getChannelData(1));
  if (!settings.stems && wav.peak < 1 / 65536) throw new Error("Silent render. Check the range, sounds and mix.");
  return wav;
}
