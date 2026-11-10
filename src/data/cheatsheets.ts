export type SheetId = "track" | "effects";
export interface SheetEntry { id: string; title: string; code: string; explanation: string }
interface Group { title: string; entries: SheetEntry[] }
interface Sheet { title: string; intro: string; groups: Group[]; sources: [string, string][] }

const entry = (id: string, title: string, code: string, explanation: string): SheetEntry => ({ id, title, code, explanation });
export const trackParts = `const kick = note("c2 ~ c2 ~").s('sine')
  .decay(0.12).sustain(0).gain(0.55)
const snare = s("~ white ~ white")
  .hpf(1000).decay(0.08).sustain(0).gain(0.18)
const bass = note("c3 ~ [eb3 g3] ~").s('triangle').gain(0.22)`;
export const exampleTrack = "setcpm(120 / 4)\n\n" + trackParts + "\n\nstack(kick, snare, bass)";
export const plainBass = `note("c3 ~ g3 ~").s('sawtooth').gain(0.16)`;
export function effectComparison(effect: SheetEntry) {
  return `setcpm(120 / 4)\n\nconst plain = ${plainBass}\nconst changed = plain${effect.code}\n\n// One bar each. Listen for the change on the second bar.\ncat(plain, changed)`;
}

export const sheets: Record<SheetId, Sheet> = {
  track: {
    title: "Build a basic track",
    intro: "Start with one repeating bar. In the example the kick plays on beats 1 and 3, the snare answers on 2 and 4, and two bass notes share beat 3.",
    groups: [
      { title: "Choose a speed and a sound", entries: [
        entry("tempo", "Set the tempo", "setcpm(120 / 4)", "A cycle is one trip through a pattern. Count four beats per cycle here. At 120 beats per minute, the bar repeats 30 times a minute."),
        entry("pitch", "Give a note a pitch and a voice", `note("c3 eb3 g3 ~").s('triangle')`, "Read left to right. C, E-flat and G play in octave 3, then the voice rests. Change c3 to c4 to hear it one octave higher."),
        entry("noise", "Make a snare from noise", `s("~ white ~ white").decay(0.08).sustain(0)`, "The two white-noise hits fall on beats 2 and 4. The short decay and zero sustain turn each hit into a burst. Add .gain(0.18) to balance it with the kick."),
      ] },
      { title: "Write the rhythm inside double quotes", entries: [
        entry("rests", "Leave a beat quiet", `note("c4 ~ g4 ~")`, "Spaces divide the cycle into equal slots. A tilde (~) takes up one slot. Here you hear C on beat 1 and G on beat 3."),
        entry("group", "Fit two notes into one beat", `note("c4 [e4 g4] ~ c4")`, "Square brackets share one slot between their contents. E lands on beat 2 and G halfway to beat 3."),
        entry("repeat", "Repeat evenly", `s("pink*8").hpf(6000).decay(0.04).sustain(0).gain(0.12)`, "The asterisk repeats the sound. Eight short bursts of filtered pink noise give two hi-hat pulses per beat. Use *4 for one per beat."),
        entry("alternate", "Change a note each bar", `note("<c3 a2> ~ g3 ~")`, "Angle brackets choose one item each cycle. Beat 1 alternates between C and A while beat 3 stays on G."),
        entry("chord", "Play pitches together", `note("[c4,e4,g4] ~ ~ ~")`, "Commas inside this group make a chord. C, E and G start together on beat 1."),
      ] },
      { title: "Combine parts into a track", entries: [
        entry("name", "Give a part a name", `const bass = note("c3 ~ g3 ~").s('triangle')`, "Use const to name a pattern. Write bass on the last line to play it. A line beginning with // is a comment for the reader."),
        entry("layer", "Play parts at the same time", "stack(kick, snare, bass)", "Use the names defined in the example track. Each part keeps its own rhythm. Remove bass from the list to hear the two drums alone."),
        entry("sequence", "Switch parts each bar", "cat(kick, stack(kick, bass))", "Use this as the last line of the track. Bar 1 plays kick alone. Bar 2 adds bass. The two-bar sequence repeats."),
        entry("form", "Give sections a length", "arrange([2, kick], [4, stack(kick, snare, bass)])", "Use this as the last line for a six-bar form. The first number in each pair is its length in cycles. The full band enters on bar 3."),
        entry("speed", "Change the speed of one part", "stack(kick, bass.fast(2))", "A dot applies a function to the pattern on its left. Here the bass runs through its phrase twice per bar while the kick keeps time. Try .slow(2) for one phrase over two bars."),
      ] },
    ],
    sources: [["Mini-notation", "https://strudel.cc/learn/mini-notation/"], ["Pattern functions", "https://strudel.cc/learn/factories/"], ["Time modifiers", "https://strudel.cc/learn/time-modifiers/"]],
  },
  effects: {
    title: "Shape a sound",
    intro: "Append a dot and the effect to the part you want to change. Load a comparison and press Play. Bar 1 plays the plain bass. Bar 2 plays the same notes with your chosen effect.",
    groups: [
      { title: "Level and stereo position", entries: [
        entry("gain", "Turn a part down", ".gain(0.08)", "Gain controls level. The plain bass uses 0.16. Setting it to 0.08 halves the signal level and leaves more room for the drums."),
        entry("pan", "Move a part left or right", ".pan(0.15)", "On stereo speakers or headphones, 0 is left, 0.5 is center and 1 is right. Try 0.85 to hear the same part on the other side."),
      ] },
      { title: "Brightness and texture", entries: [
        entry("lpf", "Soften a bright sound", ".lpf(550)", "The low-pass filter reduces frequencies above its cutoff in hertz. Try 250 for a darker bass or 2500 to bring its brightness back."),
        entry("hpf", "Thin out the low end", ".hpf(700)", "The high-pass filter reduces frequencies below its cutoff in hertz. Raise the number to take more body out of the note."),
        entry("motion", "Change the filter each hit", `.lpf("350 350 2200 2200")`, "Effect values can have a rhythm too. The first bass note is dark at 350 Hz. The next sounding note, on beat 3, is brighter at 2200 Hz."),
        entry("crush", "Add a grainy digital edge", ".crush(4)", "Crush lowers the bit depth. Compare 4 bits with 12. Fewer bits make the steps in the waveform easier to hear."),
        entry("distort", "Roughen the tone", ".distort(1.5).postgain(0.5)", "Distortion adds harmonics. Postgain trims the level afterward so you can compare the change in tone."),
      ] },
      { title: "How a note begins and ends", entries: [
        entry("pluck", "Make a short pluck", ".attack(0.005).decay(0.09).sustain(0)", "Attack takes 0.005 seconds to reach the peak. Decay then takes 0.09 seconds to reach the sustain level of zero. The note dies away even while its slot continues."),
        entry("swell", "Soften the start and let go slowly", ".attack(0.18).release(0.35)", "Attack fades the note in. Release gives it a tail after its slot ends. Both times are in seconds. Shorten attack to hear a sharper start."),
      ] },
      { title: "Echo and space", entries: [
        entry("delay", "Hear distinct echoes", ".delay(0.3).delaytime(0.25).delayfeedback(0.35)", "Delay sets the send level. Delaytime spaces echoes 0.25 seconds apart, half a beat at 120 BPM. Feedback sends some echo back for more repeats."),
        entry("room", "Give the part a room sound", ".room(0.35).roomsize(3)", "Room sends the sound into reverb. Roomsize changes the sense of space. Listen in the rests for the wash behind the note."),
      ] },
    ],
    sources: [["Audio effects", "https://strudel.cc/learn/effects/"], ["First effects workshop", "https://strudel.cc/workshop/first-effects/"]],
  },
};

export function sheetMarkdown(id: SheetId): string {
  const sheet = sheets[id];
  const block = (source: string) => "```javascript\n" + source + "\n```";
  const steps = sheet.groups.flatMap(group => ["## " + group.title,
    ...group.entries.flatMap(row => ["### " + row.title, block(row.code), row.explanation])]);
  return ["# " + sheet.title, sheet.intro,
    ...(id === "track" ? ["## Play the example track", block(exampleTrack)] :
      ["## Compare an effect", "Replace the effect on the changed line to compare a different sound.", block(effectComparison(sheet.groups[1].entries[0]))]),
    ...steps, "## Strudel documentation", sheet.sources.map(([title, url]) => `- [${title}](${url})`).join("\n")].join("\n\n") + "\n";
}
