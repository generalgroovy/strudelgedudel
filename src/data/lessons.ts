import { course } from "./course";

type LessonStep = { title: string; body: string; code: string; task: string };

export interface Lesson {
  id: string;
  title: string;
  subtitle: string;
  level: "Start" | "Explore" | "Deep dive";
  steps: LessonStep[];
  reading?: LessonStep[];
  sources?: [label: string, url: string][];
}

/** Original guided exercises. See catalog.ts for the corresponding official references. */
const originalLessons: Lesson[] = [
  {
    id: "first-loop",
    title: "Cycles and note patterns",
    subtitle: "Hear the cycle, then change one thing.",
    level: "Start",
    steps: [
      {
        title: "One cycle, four notes",
        body: "Read this top to bottom. note(...) gives the pitches: d4 is D in octave 4. Spaces split the repeating cycle into equal slots. Here that gives you one note per beat. .s(...) chooses the sound and .gain(...) sets its level.",
        code: 'note("d4 f4 a4 f4")\n  .s("triangle")\n  .gain(0.22)',
        task: "Change the last f4 to c5.",
      },
      {
        title: "Insert rests",
        body: "A tilde (~) leaves a slot silent. clip(0.6) shortens each note to 60% of its slot.",
        code: 'note("d4 ~ a4 f4")\n  .s("triangle")\n  .clip(0.6)\n  .gain(0.22)',
        task: "Move the rest to another beat.",
      },
      {
        title: "Accents",
        body: "Gain sets each note's level. A pattern of gain values makes some notes louder than others.",
        code: 'note("d4 f4 a4 f4")\n  .s("triangle")\n  .clip(0.6)\n  .gain("0.3 0.12 0.2 0.12")',
        task: "Give the third note the highest gain.",
      },
    ],
  },
  {
    id: "mini-notation",
    title: "Mini-notation",
    subtitle: "Read brackets, repetition, alternation, and chords.",
    level: "Start",
    steps: [
      {
        title: "Subdivide one space",
        body: "Square brackets fit a sequence into one slot. Here F and G share beat 2.",
        code: 'note("d4 [f4 g4] a4 f4")\n  .s("triangle")\n  .clip(0.7)\n  .gain(0.2)',
        task: "Replace the last f4 with [f4 [e4 d4]].",
      },
      {
        title: "Repeat, then alternate",
        body: "*2 repeats an item twice in its slot. Angle brackets alternate items on each cycle.",
        code: 'note("d4*2 f4 a4 <c5 [a4 g4]>")\n  .s("triangle")\n  .gain(0.2)',
        task: "Put the whole phrase in square brackets and add *2.",
      },
      {
        title: "Chords and sequences",
        body: "Commas play notes together. Spaces play them in sequence. Lower the gain when layering notes.",
        code: 'note("[d4,f4,a4] ~ a4 [c4,e4,g4]")\n  .s("triangle")\n  .clip(0.5)\n  .gain(0.12)',
        task: "Replace the last chord's commas with spaces.",
      },
      {
        title: "Give a note more of the cycle",
        body: "@2 gives a note twice the time of a normal slot. !2 copies it into two slots.",
        code: 'note("d4@2 f4 a4!2")\n  .s("triangle")\n  .clip(0.7)\n  .gain(0.2)',
        task: "Compare a4!2 with a4*2.",
      },
    ],
  },
  {
    id: "rhythm-workshop",
    title: "Rhythm and percussion",
    subtitle: "Synthesize percussion and discover interlocking rhythms.",
    level: "Explore",
    steps: [
      {
        title: "Noise becomes a hi-hat",
        body: "Short bursts of noise make hi-hats. hpf removes low frequencies. decay sets their length.",
        code: 's("white*8")\n  .hpf(6500)\n  .decay(0.035)\n  .sustain(0)\n  .gain("0.14 0.07")',
        task: "Compare decay(0.02) with decay(0.1).",
      },
      {
        title: "Make two rhythms interlock",
        body: "euclid(3, 8) spreads three hits across eight slots. stack plays the kick and hats together.",
        code: 'stack(\n  note("d1").euclid(3, 8).s("sine")\n    .decay(0.1).sustain(0).gain(0.45),\n  s("white*8").hpf(6500)\n    .decay(0.035).sustain(0).gain("0.12 0.06")\n)',
        task: "Change the kick to euclid(5, 8).",
      },
      {
        title: "A backbeat and a little swing",
        body: "Pink noise makes the snare. swingBy delays alternate hat subdivisions.",
        code: 'stack(\n  note("d1*4").s("sine").decay(0.1).sustain(0).gain(0.4),\n  s("~ pink ~ pink").hpf(1300).decay(0.1).sustain(0).gain(0.18),\n  s("white*8").hpf(6500).decay(0.035).sustain(0)\n    .swingBy(0.25, 4).gain("0.1 0.05")\n)',
        task: "Remove one kick and increase the hat swing.",
      },
    ],
  },
  {
    id: "time-and-variation",
    title: "Time transformations",
    subtitle: "Reuse a motif through speed, rotation, and delayed copies.",
    level: "Explore",
    steps: [
      {
        title: "One idea, different densities",
        body: "fast(2) repeats a pattern twice per cycle. slow(2) stretches it over two cycles. Pitch stays the same.",
        code: 'note("d4 f4 a4 c5")\n  .fast("<1 2 1 0.5>")\n  .s("triangle")\n  .gain(0.2)',
        task: "Replace the speed pattern with <1 2>.",
      },
      {
        title: "Rotate a phrase",
        body: "iter(4) moves the starting point by a quarter-cycle each time.",
        code: 'stack(\n  note("d2*4").s("sine").decay(0.08).sustain(0).gain(0.28),\n  note("d4 f4 a4 c5").iter(4).s("triangle").clip(0.5).gain(0.16)\n)',
        task: "Replace iter(4) with palindrome().",
      },
      {
        title: "Add a delayed copy",
        body: "off adds a delayed copy of the pattern. Its function changes the copied notes.",
        code: 'note("d4 ~ a4 ~")\n  .off(1/8, p => p.transpose(7))\n  .s("triangle")\n  .decay(0.12).sustain(0)\n  .gain(0.16)',
        task: "Try transpose(-12) for a lower answer.",
      },
    ],
  },
  {
    id: "pitch-and-harmony",
    title: "Pitch and harmony",
    subtitle: "Move from scale degrees to chords and supporting bass.",
    level: "Explore",
    steps: [
      {
        title: "Write a contour instead of note names",
        body: "n supplies scale degrees, starting at 0 for the root. scale turns them into pitches.",
        code: 'n("0 2 4 6 4 2")\n  .scale("D4:minor")\n  .s("triangle")\n  .gain(0.2)',
        task: "Compare D4:minor, D4:dorian and D4:major.",
      },
      {
        title: "Harmonic rhythm",
        body: "chord names the harmony. voicing chooses notes. Angle brackets change the chord each cycle.",
        code: 'chord("<Dm7 G7 C^7 A7>")\n  .voicing()\n  .struct("x ~ [~ x] ~")\n  .s("triangle")\n  .clip(0.6)\n  .gain(0.1)',
        task: "Use Dm7@2 to hold the first chord for two cycles.",
      },
      {
        title: "Make each register useful",
        body: "The low part follows chord roots. The upper part plays chord tones with its own rhythm.",
        code: 'stack(\n  note("<d2 g2>").ply(4).s("sine").clip(0.6).gain(0.27),\n  n("0 2 1 3").chord("<Dm7 G7>").voicing()\n    .s("triangle").gain(0.14)\n)',
        task: "Start the upper part with a rest.",
      },
    ],
  },
  {
    id: "signals-and-sound",
    title: "Signals and envelopes",
    subtitle: "Separate control signals, event sampling, and envelopes.",
    level: "Explore",
    steps: [
      {
        title: "A wave as a control",
        body: "sine supplies a changing number. Each note samples it to set the filter cutoff. s('sine') selects a sound.",
        code: 'note("d3*8")\n  .s("sawtooth")\n  .lpf(sine.range(250, 2500).slow(4))\n  .gain(0.15)',
        task: "Change d3*8 to d3*2 and listen to the filter.",
      },
      {
        title: "Sample a wave into melody",
        body: "segment(12) samples the signal 12 times per cycle. range sets the numbers and scale turns them into pitches.",
        code: 'n(tri.range(0, 14).segment(12))\n  .scale("D4:minor")\n  .s("triangle")\n  .clip(0.5)\n  .gain(0.18)',
        task: "Replace tri with saw, sine or rand.",
      },
      {
        title: "Movement inside each note",
        body: "A filter envelope changes brightness during a note. This quick decay makes a plucked bass.",
        code: 'note("d2 ~ f2 a2")\n  .s("sawtooth")\n  .lpf(220).lpenv(4)\n  .lpattack(0.01).lpdecay(0.18).lpsustain(0)\n  .decay(0.25).sustain(0)\n  .gain(0.17)',
        task: "Increase lpdecay to hear a longer bright attack.",
      },
    ],
  },
  {
    id: "song-form",
    title: "Song sections and arrangement",
    subtitle: "Create contrast, recurring sections, and deliberate fills.",
    level: "Deep dive",
    steps: [
      {
        title: "Write a clear section contrast",
        body: "arrange plays sections for the given number of cycles, then repeats the whole song.",
        code: 'arrange(\n  [2, note("d3 ~ a3 ~")],\n  [4, note("d4 f4 a4 c5")],\n  [2, note("a4 g4 f4 d4").slow(2)]\n).s("triangle").gain(0.2)',
        task: "Add a rest to the final section.",
      },
      {
        title: "Bring the rhythm section in later",
        body: "The melody plays for two cycles. The next four add kick and hats.",
        code: 'arrange(\n  [2, note("d4 f4 a4 f4").s("triangle").gain(0.18)],\n  [4, stack(\n    note("d4 f4 a4 c5").s("triangle").gain(0.16),\n    note("d1*4").s("sine").decay(0.1).sustain(0).gain(0.35),\n    s("white*8").hpf(6500).decay(0.03).sustain(0).gain(0.07)\n  )]\n)',
        task: "Add a two-cycle section with just bass and melody.",
      },
      {
        title: "Add a recurring fill",
        body: "lastOf(4, ...) changes every fourth cycle. Here the melody reverses and repeats each note.",
        code: 'stack(\n  note("d2 ~ a2 ~").s("sine").gain(0.24),\n  note("d4 f4 a4 c5")\n    .lastOf(4, p => p.rev().ply(2))\n    .s("triangle").decay(0.1).sustain(0).gain(0.16),\n  s("white*8").hpf(6500).decay(0.03).sustain(0).gain(0.06)\n)',
        task: "Make the fourth cycle quieter with p.gain(0.08).",
      },
      {
        title: "Separate effects",
        body: "Delay and reverb share settings within an orbit. Separate orbit numbers give parts their own effects.",
        code: 'stack(\n  note("d2 ~ a2 ~").s("sine").clip(0.5)\n    .room(0.04).orbit(1).gain(0.25),\n  note("d5 ~ a4 ~").s("triangle").decay(0.1).sustain(0)\n    .room(0.45).roomsize(3).delay(0.2).delaytime(0.3)\n    .delayfeedback(0.35).orbit(2).gain(0.16)\n)',
        task: "Increase the lead's room value.",
      },
    ],
  },
  {
    id: "reconstruction",
    title: "Rebuild a reference by ear",
    subtitle:
      "A deliberate listening workflow, from rhythm skeleton to a personal version.",
    level: "Deep dive",
    steps: [
      {
        title: "Map the pulse before the timbre",
        body: "Loop a short recording in Reference audio. Copy its rhythm using one pitch and rests.",
        code: 'note("d4 d4 [~ d4] d4 ~ d4 d4 ~")\n  .s("triangle")\n  .slow(2)\n  .decay(0.06).sustain(0)\n  .gain(0.2)',
        task: "Write two bars and tap along.",
      },
      {
        title: "Recover contour and intervals",
        body: "Find the melody's first note, then follow which notes rise, fall or repeat. Use a plain sound while checking pitches.",
        code: 'n("0 0 [~ 2] 4 ~ 3 2 ~")\n  .scale("D4:minor")\n  .s("triangle")\n  .slow(2)\n  .gain(0.2)',
        task: "Replace these scale degrees with the melody you hear.",
      },
      {
        title: "Match the sound",
        body: "First match the waveform, then the note length, filter and effects.",
        code: 'n("0 0 [~ 2] 4 ~ 3 2 ~")\n  .scale("D4:minor")\n  .s("sawtooth")\n  .slow(2)\n  .adsr("0.01:0.12:0.15:0.15")\n  .lpf(1400).room(0.2)\n  .gain(0.15)',
        task: "Change one setting and compare it with the recording.",
      },
      {
        title: "Listening notes",
        body: "Keep the source, estimated tempo and uncertain notes in Reference audio's notes.",
        code: 'stack(\n  n("0 0 [~ 2] 4 ~ 3 2 ~").scale("D4:minor")\n    .s("triangle").slow(2).gain(0.17),\n  note("d2 ~ a2 ~").s("sine").clip(0.5).gain(0.24)\n)',
        task: "Write down one uncertain note and listen again.",
      },
    ],
  },
];

export const lessonLevels = { Start: "Start", Explore: "Build", "Deep dive": "Master" } as const;

export const lessons = (Object.keys(lessonLevels) as Lesson["level"][]).flatMap(level =>
  [...originalLessons, ...course].filter(lesson => lesson.level === level));
