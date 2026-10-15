export interface Lesson {
  id: string;
  title: string;
  subtitle: string;
  level: "Start" | "Explore" | "Deep dive";
  steps: { title: string; body: string; code: string; task: string }[];
}

/** Original guided exercises. See catalog.ts for the corresponding official references. */
export const lessons: Lesson[] = [
  {
    id: "first-loop",
    title: "Cycles and note patterns",
    subtitle: "Hear the cycle, then change one thing.",
    level: "Start",
    steps: [
      {
        title: "One cycle, four notes",
        body: "Strudel describes repeating patterns. These four notes share one cycle equally. The number of beats you assign to that cycle is a musical choice. Start playback, listen twice, and change one note before running the new version.",
        code: 'note("d4 f4 a4 f4")\n  .s("triangle")\n  .gain(0.22)',
        task: "Change the last f4 to c5. Can you predict the new ending before hearing it?",
      },
      {
        title: "Insert rests",
        body: "The tilde is a rest. It takes time while making no sound. A rest changes the gesture without changing the total cycle length. Shortening the notes makes the empty space more obvious.",
        code: 'note("d4 ~ a4 f4")\n  .s("triangle")\n  .clip(0.6)\n  .gain(0.22)',
        task: "Move the rest to each of the four positions and choose the version that feels most complete.",
      },
      {
        title: "Change note durations",
        body: "Numbers can form patterns too. Each note samples the gain pattern, producing strong and soft gestures. This is the beginning of musical phrasing: pitch, space, and emphasis working together.",
        code: 'note("d4 f4 a4 f4")\n  .s("triangle")\n  .clip(0.6)\n  .gain("0.3 0.12 0.2 0.12")',
        task: "Give the third note the strongest accent without changing any pitches.",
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
        body: "Square brackets group a smaller sequence inside one outer slot. Here the second quarter contains two notes while the other quarters contain one each. Nesting lets you mix rhythmic detail with a stable larger pulse.",
        code: 'note("d4 [f4 g4] a4 f4")\n  .s("triangle")\n  .clip(0.7)\n  .gain(0.2)',
        task: "Replace the last f4 with [f4 [e4 d4]] and count the smaller subdivisions.",
      },
      {
        title: "Repeat, then alternate",
        body: "An asterisk speeds up the thing immediately before it. Angle brackets choose the next item on successive cycles. This example alternates the last quarter between a single high note and a two-note ending.",
        code: 'note("d4*2 f4 a4 <c5 [a4 g4]>")\n  .s("triangle")\n  .gain(0.2)',
        task: "Put square brackets around the whole phrase, then add *2 after the closing bracket.",
      },
      {
        title: "Chords and sequences",
        body: "Commas stack notes simultaneously. Spaces arrange notes in time. These symbols can coexist, allowing chord stabs to alternate with individual melody notes. Extra simultaneous voices need a little less gain.",
        code: 'note("[d4,f4,a4] ~ a4 [c4,e4,g4]")\n  .s("triangle")\n  .clip(0.5)\n  .gain(0.12)',
        task: "Turn the final chord into a three-note sequence by replacing its commas with spaces.",
      },
      {
        title: "Give a note more of the cycle",
        body: "The @ symbol changes an item’s relative share of time. A long opening can balance a short answer. Repetition with ! copies an item into the surrounding sequence; it does not behave identically to speeding a single slot with *.",
        code: 'note("d4@2 f4 a4!2")\n  .s("triangle")\n  .clip(0.7)\n  .gain(0.2)',
        task: "Compare a4!2 with a4*2. Listen for what happens to the timing of the earlier notes.",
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
        body: "A very short burst of filtered white noise makes a useful hi-hat. The amplitude envelope determines its length, the high-pass filter thins it, and alternating gain creates a pulse within the subdivisions. No samples are needed.",
        code: 's("white*8")\n  .hpf(6500)\n  .decay(0.035)\n  .sustain(0)\n  .gain("0.14 0.07")',
        task: "Try decay times 0.02 and 0.1. Which leaves more space?",
      },
      {
        title: "Make two rhythms interlock",
        body: "A low sine pulse suggests a kick while the hat supplies subdivisions. Euclidean rhythm distributes a chosen number of pulses on a grid. With three low hits against eight hats, the parts have different rhythmic jobs.",
        code: 'stack(\n  note("d1").euclid(3, 8).s("sine")\n    .decay(0.1).sustain(0).gain(0.45),\n  s("white*8").hpf(6500)\n    .decay(0.035).sustain(0).gain("0.12 0.06")\n)',
        task: "Change the low pulse count to five. Keep the hats unchanged and describe the new groove.",
      },
      {
        title: "A backbeat and a little swing",
        body: "A lower band of noise gives the backbeat a different weight. The hat swing delays alternate subdivisions. Applying the transformation to just that branch preserves the timing of the other instruments.",
        code: 'stack(\n  note("d1*4").s("sine").decay(0.1).sustain(0).gain(0.4),\n  s("~ pink ~ pink").hpf(1300).decay(0.1).sustain(0).gain(0.18),\n  s("white*8").hpf(6500).decay(0.035).sustain(0)\n    .swingBy(0.25, 4).gain("0.1 0.05")\n)',
        task: "Remove one kick and increase the swing slightly. Keep the rhythm easy to follow.",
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
        body: "fast() changes the rate of the pattern while leaving pitch intact. Its argument can alternate across cycles. slow() stretches the same material, making a useful contrast without introducing a new melody.",
        code: 'note("d4 f4 a4 c5")\n  .fast("<1 2 1 0.5>")\n  .s("triangle")\n  .gain(0.2)',
        task: "Use a two-cycle phrase and choose one cycle where the rhythm should intensify.",
      },
      {
        title: "Rotate a phrase",
        body: "iter(4) changes the starting quarter on each cycle. The material is familiar, but its accents land differently against the low pulse. Listen for where the highest note moves.",
        code: 'stack(\n  note("d2*4").s("sine").decay(0.08).sustain(0).gain(0.28),\n  note("d4 f4 a4 c5").iter(4).s("triangle").clip(0.5).gain(0.16)\n)',
        task: "Replace iter(4) with palindrome() and compare the kind of variation.",
      },
      {
        title: "Add a delayed copy",
        body: "off() creates new events after a fraction of a cycle and transforms the copied material. It can harmonize the answer, unlike a plain audio echo. Short plucks keep the two voices legible.",
        code: 'note("d4 ~ a4 ~")\n  .off(1/8, p => p.transpose(7))\n  .s("triangle")\n  .decay(0.12).sustain(0)\n  .gain(0.16)',
        task: "Try a lower answer using transpose(-12), then vary the cycle offset.",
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
        body: "Scale degrees make melody portable. Degree zero is the root, and the scale supplies the interval sizes. A colon separates root and scale name; use D4:minor as one item in the mini notation.",
        code: 'n("0 2 4 6 4 2")\n  .scale("D4:minor")\n  .s("triangle")\n  .gain(0.2)',
        task: "Try D4:dorian and D4:major. Keep the numbers and listen to the changing character.",
      },
      {
        title: "Harmonic rhythm",
        body: "Chord symbols describe a progression, and voicing() supplies its actual notes. The angle brackets change harmony once per cycle. A rhythmic structure can then turn each sustained chord into syncopated stabs.",
        code: 'chord("<Dm7 G7 C^7 A7>")\n  .voicing()\n  .struct("x ~ [~ x] ~")\n  .s("triangle")\n  .clip(0.6)\n  .gain(0.1)',
        task: "Let the first chord last two cycles using Dm7@2 inside the angle brackets.",
      },
      {
        title: "Make each register useful",
        body: "A bass can outline roots while an upper voice explores a chord. Avoid making every part busy at once. Here each branch has its own rhythm, register, and volume, but both follow the same two-chord cycle.",
        code: 'stack(\n  note("<d2 g2>").ply(4).s("sine").clip(0.6).gain(0.27),\n  n("0 2 1 3").chord("<Dm7 G7>").voicing()\n    .s("triangle").gain(0.14)\n)',
        task: "Give the upper part a rest on its first note, so the bass introduces the new chord.",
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
        body: 'The sine signal produces values, whereas s("sine") chooses an audible oscillator. Here the signal moves a filter. The eight note events sample it eight times per cycle. This does not continuously sweep the filter of a single held note.',
        code: 'note("d3*8")\n  .s("sawtooth")\n  .lpf(sine.range(250, 2500).slow(4))\n  .gain(0.15)',
        task: "Change eight notes to two and compare how smooth the apparent movement is.",
      },
      {
        title: "Sample a wave into melody",
        body: "segment() makes discrete events from a continuous signal. range() sets a useful pitch span and scale() gives those numbers harmonic meaning. You can hear the shape of a mathematical wave as a melodic contour.",
        code: 'n(tri.range(0, 14).segment(12))\n  .scale("D4:minor")\n  .s("triangle")\n  .clip(0.5)\n  .gain(0.18)',
        task: "Try saw, sine, and rand in place of tri. Which produces a memorable contour?",
      },
      {
        title: "Movement inside each note",
        body: "A filter envelope unfolds during each sounding note. That differs from sampling a control signal at note starts. With a low base cutoff and quick decay, it creates the bright attack and dark body of a plucked bass.",
        code: 'note("d2 ~ f2 a2")\n  .s("sawtooth")\n  .lpf(220).lpenv(4)\n  .lpattack(0.01).lpdecay(0.18).lpsustain(0)\n  .decay(0.25).sustain(0)\n  .gain(0.17)',
        task: "Lengthen lpdecay while keeping the amplitude decay fixed. Listen to brightness separately from loudness.",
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
        body: "arrange() allocates a number of cycles to each section and then loops the whole form. Begin with a sparse idea and answer with denser material. A listener should hear the section change even without watching the code.",
        code: 'arrange(\n  [2, note("d3 ~ a3 ~")],\n  [4, note("d4 f4 a4 c5")],\n  [2, note("a4 g4 f4 d4").slow(2)]\n).s("triangle").gain(0.2)',
        task: "Make the final section feel conclusive by adding a rest and a longer final note.",
      },
      {
        title: "Bring the rhythm section in later",
        body: "Sections can contain complete stacks of instruments. The first two cycles expose the melody; the next four add a low pulse and hats. Keeping the melody similar makes the entrance of the rhythm section the main event.",
        code: 'arrange(\n  [2, note("d4 f4 a4 f4").s("triangle").gain(0.18)],\n  [4, stack(\n    note("d4 f4 a4 c5").s("triangle").gain(0.16),\n    note("d1*4").s("sine").decay(0.1).sustain(0).gain(0.35),\n    s("white*8").hpf(6500).decay(0.03).sustain(0).gain(0.07)\n  )]\n)',
        task: "Add a two-cycle breakdown after the full section that uses only bass and melody.",
      },
      {
        title: "Add a recurring fill",
        body: "lastOf() provides a predictable variation at the end of a group. A fill is most effective when there is a stable idea to depart from. Change one branch so the remaining instruments still orient the listener.",
        code: 'stack(\n  note("d2 ~ a2 ~").s("sine").gain(0.24),\n  note("d4 f4 a4 c5")\n    .lastOf(4, p => p.rev().ply(2))\n    .s("triangle").decay(0.1).sustain(0).gain(0.16),\n  s("white*8").hpf(6500).decay(0.03).sustain(0).gain(0.06)\n)',
        task: "Write a four-cycle passage where the fill leaves more silence instead of adding notes.",
      },
      {
        title: "Arrange a silent section",
        body: "Delay and reverb share settings within an orbit. Use separate orbits when the lead needs a long tail and the bass needs a tighter room. A mix decision is also an arrangement decision: tails occupy time between notes.",
        code: 'stack(\n  note("d2 ~ a2 ~").s("sine").clip(0.5)\n    .room(0.04).orbit(1).gain(0.25),\n  note("d5 ~ a4 ~").s("triangle").decay(0.1).sustain(0)\n    .room(0.45).roomsize(3).delay(0.2).delaytime(0.3)\n    .delayfeedback(0.35).orbit(2).gain(0.16)\n)',
        task: "Reduce the number of lead notes while increasing its space. Does it still feel like the same phrase?",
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
        body: "Choose a short reference passage you can study. Count its pulse, phrase length, and entrances. First represent only its onsets using one pitch. The example is an original practice skeleton, not a transcription of a recording. Compare your own skeleton with the reference before adding detail.",
        code: 'note("d4 d4 [~ d4] d4 ~ d4 d4 ~")\n  .s("triangle")\n  .slow(2)\n  .decay(0.06).sustain(0)\n  .gain(0.2)',
        task: "Write the rhythm of a two-cycle passage using one pitch and rests. Tap along to check alignment.",
      },
      {
        title: "Recover contour and intervals",
        body: "Identify whether each important note rises, falls, or repeats. Then work out approximate intervals and the tonal center. Start with the bass or main melody. Keep timbre plain so a convincing sound does not hide an incorrect note.",
        code: 'n("0 0 [~ 2] 4 ~ 3 2 ~")\n  .scale("D4:minor")\n  .s("triangle")\n  .slow(2)\n  .gain(0.2)',
        task: "Replace these example degrees with your own contour. Check the first and last pitches before refining the middle.",
      },
      {
        title: "Match roles instead of presets",
        body: "Describe each sound in practical terms: bright or dark, short or sustained, noisy or pitched, dry or spacious. Tune the oscillator, envelope, filter, and effects in that order. An approximation becomes easier to understand when each decision has a listening reason.",
        code: 'n("0 0 [~ 2] 4 ~ 3 2 ~")\n  .scale("D4:minor")\n  .s("sawtooth")\n  .slow(2)\n  .adsr("0.01:0.12:0.15:0.15")\n  .lpf(1400).room(0.2)\n  .gain(0.15)',
        task: "Make one version that matches your reference more closely and one that deliberately changes its character.",
      },
      {
        title: "Keep an honest reconstruction log",
        body: "Record what is measured, what is inferred, and what you still need to hear. Note the source, tempo assumption, section boundaries, and uncertain pitches. This workflow helps you build a useful approximation; it does not automatically transcribe recordings or guarantee a faithful recreation. Check permissions before sharing a recreation or source audio.",
        code: 'stack(\n  n("0 0 [~ 2] 4 ~ 3 2 ~").scale("D4:minor")\n    .s("triangle").slow(2).gain(0.17),\n  note("d2 ~ a2 ~").s("sine").clip(0.5).gain(0.24)\n)',
        task: "Write three observations and one uncertainty about your version. Resolve the uncertainty by listening again.",
      },
    ],
  },
];
