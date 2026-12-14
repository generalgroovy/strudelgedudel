import type { Lesson } from "./lessons";

// Keep these examples self-contained. catalog.test.ts evaluates them in the pinned interpreter.
export const course: Lesson[] = [
  {
    id: "pulse-and-grid", title: "Pulse, tempo and subdivisions", level: "Start",
    subtitle: "Count the pulse first. Then decide how events fit inside it.",
    steps: [
      {
        title: "Count four beats",
        body: "Count 1, 2, 3, 4 alongside the four equal slots. BPM sets how long each beat lasts. It does not change how many events are in the pattern.",
        code: `note("c3 g3 g3 g3").s('triangle').gain("0.3 0.13 0.13 0.13")`,
        task: "Play the pattern at two BPM settings. Keep counting four beats at each speed.",
      },
      {
        title: "Count eighths and sixteenths",
        body: "Brackets divide just one slot. The two notes in the second slot are eighths. The four notes in the fourth slot are sixteenths.",
        code: `note("c4 [d4 e4] g4 [f4 e4 d4 c4]").s('triangle').gain(0.19)`,
        task: "Replace the fourth slot with a rest. Keep beat three in the same place.",
      },
      {
        title: "Hold a note across a beat",
        body: "A rest schedules no new note. A weight like @2 makes a slot take twice as much of the cycle as a plain slot. Those are different ways to make space.",
        code: `note("<[c4 ~ e4 g4] [c4@2 e4 g4]>").s('triangle').gain(0.19)`,
        task: "Listen to two cycles. Identify the version where C lasts longer and the next pitch enters later.",
      },
    ],
  },
  {
    id: "first-production", title: "Make and save your first beat", level: "Start",
    subtitle: "Build a drum, add a pitched part, and save something you can come back to.",
    steps: [
      {
        title: "A kick without a sample",
        body: "Use a low sine note with a quick decay and zero sustain. The rests leave beat two and beat four open.",
        code: `note("c2 ~ c2 ~").s('sine').decay(0.13).sustain(0).gain(0.65)`,
        task: "Put a kick on beat four. Undo the edit and listen again.",
      },
      {
        title: "Layer kick and backbeat",
        body: "Name the two patterns with const. stack plays them together. The snare is filtered white noise, with a shorter envelope than the kick.",
        code: `const kick = note("c2 ~ c2 ~").s('sine').decay(0.13).sustain(0).gain(0.65);
const snare = s("~ white ~ white").hpf(900).decay(0.075).sustain(0).gain(0.19);
stack(kick, snare)`,
        task: "Listen to just snare by replacing the final stack with snare. Then put both parts back.",
      },
      {
        title: "Add a hook and save it",
        body: "The hook is shorter than the beat and leaves gaps. Give each layer one job. Save makes a named copy in Songs so you can keep experimenting.",
        code: `const kick = note("c2 ~ c2 ~").s('sine').decay(0.13).sustain(0).gain(0.6);
const snare = s("~ white ~ white").hpf(900).decay(0.075).sustain(0).gain(0.18);
const hook = note("a3 ~ c4 [e4 c4]").s('triangle').clip(0.55).gain(0.18);
stack(kick, snare, hook)`,
        task: "Change the hook, save it with a name, then find that version in Songs.",
      },
    ],
  },
  {
    id: "groove-and-accent", title: "Groove, swing and Euclidean rhythm", level: "Explore",
    subtitle: "Keep one part steady while you change the timing or weight of another.",
    steps: [
      {
        title: "Accents make a rhythm feel different",
        body: "The hats hit the same slots at the same speed. The gain pattern brings out the offbeats. Compare that with a constant gain.",
        code: `s("pink*8").hpf(6400).decay(0.04).sustain(0).gain("[0.07 0.18]*4")`,
        task: "Reverse the two gain values so the downbeats become louder.",
      },
      {
        title: "Shuffle the hats against a straight kick",
        body: "Swing delays alternating subdivisions. Applying it to only the hats keeps the low pulse regular.",
        code: `stack(
  note("c2*4").s('sine').decay(0.13).sustain(0).gain(0.55),
  s("pink*8").hpf(6500).decay(0.04).sustain(0).gain(0.14).swing(4)
)`,
        task: "Remove .swing(4), apply the edit, and compare the feel at the same BPM.",
      },
      {
        title: "Spread three hits over eight slots",
        body: "Euclidean notation (3,8) distributes three events as evenly as possible in eight steps. The third number rotates the distribution.",
        code: `stack(
  note("c2 ~ c2 ~").s('sine').decay(0.13).sustain(0).gain(0.55),
  s("pink(3,8,1)").hpf(5000).decay(0.06).sustain(0).gain(0.17)
)`,
        task: "Change the rotation to 0, then to 2. Keep the event count at three.",
      },
    ],
    sources: [["Rhythm and Euclidean notation", "https://strudel.cc/learn/mini-notation/"], ["Swing", "https://strudel.cc/learn/time-modifiers/#swing"]],
  },
  {
    id: "sound-design", title: "Sound design from a plain synth", level: "Explore",
    subtitle: "Shape the brightness, loudness and movement of one voice at a time.",
    steps: [
      {
        title: "Hear the oscillator",
        body: "The notes stay fixed while the sound alternates. A sine has little brightness to take away. A sawtooth gives the filter more to work with.",
        code: `note("[a2 a3]*2").s("<sine sawtooth>").lpf(1100).gain(0.17)`,
        task: "Raise the cutoff and compare the two sounds again.",
      },
      {
        title: "Make a pluck and a pad",
        body: "Attack is the time to rise. Decay moves toward the sustain level. Release is the tail after the note ends. Long attacks and releases can soften the rhythm.",
        code: `note("<[a3 c4 e4 c4] [a3,c4,e4]>").s('triangle')
  .attack("<0.005 0.22>").decay(0.16).sustain("<0 0.6>").release("<0.06 0.35>").gain(0.15)`,
        task: "Change just the pad's release. Listen across the loop boundary.",
      },
      {
        title: "Move the tone without adding notes",
        body: "The bass has eight note events per cycle. The low-pass cutoff changes using a slow wave. Modulation changes a parameter over time.",
        code: `note("[a2 e3]*4").s('sawtooth')
  .lpf(sine.range(350, 1900).slow(4)).clip(0.7).gain(0.16)`,
        task: "Narrow the range so the movement becomes subtle.",
      },
    ],
    sources: [["Synths", "https://strudel.cc/learn/synths/"], ["Envelopes and filters", "https://strudel.cc/learn/effects/"]],
  },
  {
    id: "write-the-parts", title: "Write bass, chords and a lead", level: "Explore",
    subtitle: "Make parts that leave space for each other in time and pitch.",
    steps: [
      {
        title: "Bass roots establish the form",
        body: "Each bracketed group in angle brackets takes one cycle. The A, F, C and G roots make a four-cycle phrase you can reuse under chords.",
        code: `note("<[a2 ~ a2 e3] [f2 ~ f2 c3] [c3 ~ c3 g2] [g2 ~ g2 d3]>")
  .s('triangle').clip(0.65).gain(0.22)`,
        task: "Use one bass note per cycle, then add a single pickup back into the first chord.",
      },
      {
        title: "Change chord shape without changing roots",
        body: "Comma-separated notes inside brackets sound together. Raise one chord tone by an octave to change the voicing.",
        code: `note("<[a3,c4,e4] [a3,c4,f4] [g3,c4,e4] [g3,b3,d4]>")
  .s('triangle').attack(0.08).release(0.25).gain(0.12)`,
        task: "Move one note up an octave. Listen to the top note as a melody across the changes.",
      },
      {
        title: "Answer a chord with a short motif",
        body: "The lead enters after the chord. A narrow register and a regular rest make it easier to hear where the phrase begins.",
        code: `const chords = note("<[a3,c4,e4] [a3,c4,f4] [g3,c4,e4] [g3,b3,d4]>").s('triangle').gain(0.11);
const lead = note("<[~ e5 c5 ~] [~ f5 e5 ~] [~ e5 g5 ~] [~ d5 b4 ~]>").s('sine').gain(0.19);
stack(chords, lead)`,
        task: "Reuse the first lead phrase over all four chords. Decide which note you would change to fit the last chord.",
      },
    ],
  },
  {
    id: "balance-and-space", title: "Mix levels, frequency and space", level: "Explore",
    subtitle: "Make each part audible before reaching for more effects.",
    steps: [
      {
        title: "Balance kick and bass",
        body: "The kick occupies the low register. Put the bass entry after it and compare with both starting together. Timing changes masking as much as level can.",
        code: `stack(
  note("c2 ~ c2 ~").s('sine').decay(0.14).sustain(0).gain(0.6),
  note("~ a2 ~ g2").s('triangle').clip(0.65).gain(0.22)
)`,
        task: "Move the bass to beats one and three. Then restore the gap and compare at the same volume.",
      },
      {
        title: "Separate dry and wet parts",
        body: "A dry kick stays clear. A quieter high-passed hook leaves room for bass, with reverb added only to the hook.",
        code: `stack(
  note("c2*4").s('sine').decay(0.12).sustain(0).gain(0.55),
  note("~ a4 [c5 e5] ~").s('triangle').hpf(480).room(0.35).gain(0.17)
)`,
        task: "Move room outside stack to hear it affect both layers, then choose which mix you prefer.",
      },
      {
        title: "Give echoes time to clear",
        body: "Delay repeats a sound after its onset. Feedback determines how much of each repeat comes back. A small delay send is easier to balance than a dense wall of repeats.",
        code: `note("~ e4 ~ a4").s('triangle').clip(0.35)
  .delay(0.24).delaytime(0.25).delayfeedback(0.28).gain(0.2)`,
        task: "Halve the feedback. Check whether the end of one cycle still smears into the start of the next.",
      },
    ],
    sources: [["Audio effects and signal order", "https://strudel.cc/learn/effects/"]],
  },
  {
    id: "pattern-composition", title: "Compose with pattern transformations", level: "Deep dive",
    subtitle: "Make a phrase develop without writing every variation by hand.",
    steps: [
      {
        title: "A fill on the last cycle",
        body: "lastOf transforms just the final cycle in each group. rev changes event order within that cycle. The remaining cycles keep the original phrase.",
        code: `note("e3 ~ a3 b3").s('triangle').clip(0.65).gain(0.23)
  .lastOf(4, phrase => phrase.rev())`,
        task: "Replace rev with fast(2) inside the callback, then keep the fill to the last of four cycles.",
      },
      {
        title: "A delayed answer in another register",
        body: "off adds a transformed copy. Here it starts a quarter cycle later. That is one beat at four beats per cycle.",
        code: `note("a3 ~ c4 ~").s('triangle').clip(0.35).gain(0.19)
  .off(0.25, reply => reply.transpose(12).gain(0.11))`,
        task: "Change just the reply's interval. Make the two parts less alike by changing its pan or filter.",
      },
      {
        title: "Design a reusable variation",
        body: "A JavaScript function can accept and return a pattern. This one adds a quiet high answer. Reuse it on a second phrase without duplicating its settings.",
        code: `const answer = phrase => phrase.off(0.125, p => p.transpose(7).gain(0.09));
const motif = note("<[a3 ~ c4 e4] [g3 ~ b3 d4]>").s('triangle').clip(0.42).gain(0.2);
answer(motif)`,
        task: "Apply answer to only every fourth cycle. Keep the earlier cycles simple.",
      },
    ],
    sources: [["Conditional modifiers", "https://strudel.cc/learn/conditional-modifiers/"], ["Pattern factories", "https://strudel.cc/learn/factories/"]],
  },
  {
    id: "random-with-intent", title: "Generative patterns with boundaries", level: "Deep dive",
    subtitle: "Give randomness a role, and keep enough fixed material to hear the form.",
    steps: [
      {
        title: "Keep a fixed anchor",
        body: "degradeBy removes a proportion of events probabilistically. Use it on the movable part. The regular kick makes missing hats feel intentional.",
        code: `stack(
  note("c2*4").s('sine').decay(0.13).sustain(0).gain(0.55),
  s("pink*16").degradeBy(0.38).hpf(6500).decay(0.04).sustain(0).gain(0.11)
)`,
        task: "Make the hats twice as sparse without touching the kick.",
      },
      {
        title: "Separate note choice from timing",
        body: "The integer signal chooses scale degrees. struct supplies the event positions. The rhythm stays fixed while pitch changes.",
        code: `n(irand(6)).struct("x ~ [x x] ~").scale('A3:minor')
  .s('triangle').clip(0.55).gain(0.19)`,
        task: "Limit the pitch choices to three. Leave the rhythm fixed and listen for a stronger motif.",
      },
      {
        title: "Keep a lucky phrase",
        body: "ribbon repeats a slice of a pattern. Move the starting cycle to audition a different passage, then keep one you like.",
        code: `n(irand(7)).struct("x x ~ [x x]").scale('D4:minor')
  .s('triangle').ribbon(19, 2).clip(0.6).gain(0.17)`,
        task: "Try three starting points, choose one two-cycle motif, and write down its start and length.",
      },
    ],
    sources: [["Random modifiers", "https://strudel.cc/learn/random-modifiers/"], ["Signals", "https://strudel.cc/learn/signals/"], ["Ribbon", "https://strudel.cc/learn/time-modifiers/#ribbon"]],
  },
  {
    id: "alignment-and-meter", title: "Pattern alignment and polymeter", level: "Deep dive",
    subtitle: "Work out which pattern supplies the events before changing the time scale.",
    steps: [
      {
        title: "Different numbers of events in one cycle",
        body: "Three equal slots can occupy the same cycle as four equal slots. This is a 3-against-4 relationship. Both lines still meet at the next cycle boundary.",
        code: `stack(
  note("a3 c4 e4").s('triangle').pan(0.3).gain(0.19),
  note("a2*4").s('sine').pan(0.7).clip(0.5).gain(0.2)
)`,
        task: "Remove one beat from the four-slot line by writing a rest rather than deleting the slot.",
      },
      {
        title: "Keep a step grid and let phrases drift",
        body: "Curly braces make the lanes share a step duration. The three-step lane wraps against a four-step lane, with both back at their start after twelve steps.",
        code: `note("{a2 ~ a2 ~, e4 ~ g4}").s('triangle').clip(0.55).gain(0.18)`,
        task: "Listen for three cycles. Replace the braces with square brackets and explain what changed.",
      },
      {
        title: "Choose the event structure explicitly",
        body: "struct keeps the slots marked x. Here the pitch pattern lasts two cycles, and a separate rhythm determines which events you hear.",
        code: `note("<a3 e4>").struct("x ~ [x x] ~").s('triangle').clip(0.6).gain(0.18)`,
        task: "Inspect the events. Change the pitch pattern and then the structure separately. Identify which edit changed the onset count.",
      },
    ],
    sources: [["Pattern alignment", "https://strudel.cc/technical-manual/alignment/"], ["Mini-notation", "https://strudel.cc/learn/mini-notation/"]],
  },
  {
    id: "voicing-and-tuning", title: "Voicing, arpeggios and tuning", level: "Deep dive",
    subtitle: "Control which chord tones you hear and how far the voices move.",
    steps: [
      {
        title: "Keep chords in a register",
        body: "Chord symbols give a harmonic progression. voicing chooses notes from the chord dictionary. anchor sets a pitch around which the voices are arranged. Listen for movement in the top voice.",
        code: `chord("<Am7 Fmaj7 Cmaj7 G7>").anchor('e4').voicing()
  .s('triangle').attack(0.06).release(0.24).gain(0.11)`,
        task: "Move the anchor up to a4. Find two adjacent chords where a note stays the same.",
      },
      {
        title: "Turn a chord into a moving line",
        body: "With voicing, n picks chord tones by index. The index pattern can stay in place while the chord changes underneath it.",
        code: `n("0 2 [1 2] 3").chord("<Am7 Fmaj7 Cmaj7 G7>").anchor('e4').voicing()
  .s('triangle').clip(0.6).gain(0.16)`,
        task: "Write a falling arpeggio over the same progression. Add a rest before the next chord.",
      },
      {
        title: "Hear a pitch between semitones",
        body: "Numeric note values can use fractional MIDI pitches with a synth. Here 60 is middle C, and 60.5 is halfway from C to C sharp.",
        code: `note("60 60.5 61 60.5").s('sine').clip(0.8).gain(0.22)`,
        task: "Alternate 60 and 60.1. Compare that small interval with a semitone.",
      },
    ],
    sources: [["Chord voicing", "https://strudel.cc/understand/voicings/"], ["Pitch and frequency", "https://strudel.cc/understand/pitch/"]],
  },
  {
    id: "rhythm-recipes", title: "Production recipes by feel", level: "Explore",
    subtitle: "Write a steady dance groove, a breakbeat and a contrasting half-time part.",
    steps: [
      {
        title: "A straight dance groove",
        body: "Four kicks give a steady pulse. Short hats answer on the eighth-note offbeats. The bass alternates between a root and octave so it has a shape without demanding much attention.",
        code: `stack(
  note("c2*4").s('sine').decay(0.12).sustain(0).gain(0.56),
  s("[~ pink]*4").hpf(6200).decay(0.055).sustain(0).gain(0.14),
  note("[~ a2] [~ a3] [~ a2] [~ e3]").s('triangle').clip(0.6).gain(0.16)
)`,
        task: "Try it near 124 BPM. Remove only the bass on beat four to give the next downbeat extra weight.",
      },
      {
        title: "A two-cycle breakbeat",
        body: "The kicks vary across two cycles while the snare keeps a recognizable backbeat. A quieter extra snare acts as a ghost hit.",
        code: `const kick = note("<[c2 ~ [~ c2] ~] [c2 [~ c2] ~ c2]>")
  .s('sine').decay(0.13).sustain(0).gain(0.58);
const snare = s("~ white ~ [white white]").hpf(900).decay(0.07).sustain(0).gain("0 0.21 0 [0.21 0.07]");
const hats = s("pink*8").hpf(6400).decay(0.035).sustain(0).gain("[0.06 0.13]*4");
stack(kick, snare, hats)`,
        task: "Try it near 165 BPM. Move one kick without losing the snare landmarks, then compare with Breakbeat 199.",
      },
      {
        title: "Half-time contrast inside the same track",
        body: "With a single snare on the third beat, the same BPM can feel slower. Keep a faster texture in the hats so the original grid remains audible.",
        code: `stack(
  note("c2 [~ c2] ~ ~").s('sine').decay(0.14).sustain(0).gain(0.55),
  s("~ ~ white ~").hpf(850).decay(0.09).sustain(0).gain(0.22),
  s("pink*8").hpf(6500).decay(0.035).sustain(0).gain("[0.08 0.13]*4")
)`,
        task: "Switch between this and the breakbeat at the same BPM. Explain what makes the pulse feel slower.",
      },
    ],
  },
  {
    id: "live-and-debug", title: "Live coding and debugging", level: "Deep dive",
    subtitle: "Hear one change at a time and use the inspector when your ears run out of clues.",
    steps: [
      {
        title: "Use independent live parts",
        body: "A $: line adds a voice. Keep each voice on its own line so you can comment out a part and hear what is left. Save a version before trying a large edit.",
        code: `$: note("c2*4").s('sine').decay(0.14).sustain(0).gain(0.55);
$: note("<[a3 ~ c4 e4] [g3 ~ b3 d4]>").s('triangle').clip(0.55).gain(0.18);`,
        task: "While playing, comment out the second line and Apply edits. Bring it back with a less busy rhythm.",
      },
      {
        title: "Find the timing with Inspect events",
        body: "Inspect evaluates the current code and shows cycles 0–4. A number like 0.5 means half a cycle. Check onsets before trying to fix the sound or effects.",
        code: `note("a3 [c4 e4] ~ g4").s('triangle').clip(0.55).gain(0.2)`,
        task: "Predict four onsets, then inspect the pattern. Look for the two events in the second beat.",
      },
      {
        title: "Isolate a silent layer",
        body: "An event can exist and still be inaudible. Here the second voice has gain 0. Start with one voice and a known synth, check its notes and gain, then add layers back.",
        code: `stack(
  note("a2 ~ a2 ~").s('sine').gain(0.25),
  note("e4 ~ g4 ~").s('triangle').gain(0)
)`,
        task: "Use Inspect to find the silent notes. Restore the second voice quietly and compare.",
      },
    ],
  },
  {
    id: "finish-a-track", title: "Capstone: finish a track or live set", level: "Deep dive",
    subtitle: "Make intentional choices about form, space, variation and how you will perform it.",
    steps: [
      {
        title: "Plan an intro, main part and return",
        body: "Each arrange pair has a length in cycles and a pattern. The same bass appears more than once, which helps the return feel familiar.",
        code: `const drums = note("c2*4").s('sine').decay(0.13).sustain(0).gain(0.55);
const bass = note("<[a2 ~ a2 e3] [g2 ~ g2 d3]>").s('triangle').clip(0.62).gain(0.22);
const lead = note("<[~ e4 c4 a3] [~ d4 b3 g3]>").s('triangle').clip(0.45).gain(0.16);
const full = stack(drums, bass, lead);
arrange([2, bass], [4, full], [2, lead], [4, full])`,
        task: "Replace the melody with your own. Make the breakdown obviously different before the return.",
      },
      {
        title: "Add a deliberate ending",
        body: "A repeating pattern can serve a live set. For a finite track, filter out events that start at cycle four or later. Existing release tails can still ring out.",
        code: `const groove = note("<[a2 a3 e3 ~] [g2 g3 d3 ~]>").s('triangle').gain(0.19);
groove.filterHaps(event => Number(event.whole.begin) < 4)`,
        task: "Listen past four cycles. Change the cutoff to eight and verify where the last phrase ends.",
      },
      {
        title: "Rehearse, version, export",
        body: "Save a version before trying live changes. Export .strudel for the source and song or project JSON for app state. To render audio, open the pattern in the official REPL and use its Export tab, or capture your audio output.",
        code: `const riff = note("a3 ~ c4 [e4 g4]").s('triangle').clip(0.5).gain(0.2);
arrange([2, riff], [2, riff.lastOf(2, p => p.rev())], [2, riff.lpf(700)])`,
        task: "Make a safe copy, practice two live edits, export the result, and reopen it as a separate version.",
      },
    ],
    sources: [["Exporting audio", "https://strudel.cc/learn/faq/#how-to-record-or-export-audio"]],
  },
  {
    id: "samples-and-outputs", title: "Samples, MIDI and other outputs", level: "Deep dive",
    subtitle: "The desktop lessons use built-in synths. Try these setups in the official REPL when you have the files or hardware.",
    steps: [],
    reading: [
      {
        title: "Choose a sample and an index",
        body: "In the official REPL, s picks a sound slot. A suffix such as :1 selects the second sample within that sound. A bank selects a set of related sounds. Start with one known bank so you hear which part of the name is doing the work.",
        code: `s("bd ~ sd [~ bd]").bank("RolandTR808")`,
        task: "Try the groove in the official REPL. Swap banks and listen to how the same timing changes character.",
      },
      {
        title: "Bring your own files and slice a recording",
        body: "Use samples with a sample map you control. Remote sources need a reachable host that allows browser access. begin and end read a fraction of the source file. To play a drum break, divide it into slices and sequence their indexes. speed changes playback rate and pitch together.",
        code: `// After loading your own sound named mybreak:
s("mybreak").slice(8, "0 2 4 [6 7]")`,
        task: "With a recording you can use, map the original hits, then reorder the last two slices to create a fill.",
      },
      {
        title: "Send notes or controls out of Strudel",
        body: "MIDI notes can trigger a synth on an output port and channel. Control changes target synth parameters. MIDI needs a compatible host and device permissions. OSC and MQTT need a compatible bridge or endpoint. Test routing with one quiet repeating pattern before sending an arrangement.",
        code: `// In a compatible REPL with a configured MIDI output:
note("a3 ~ c4 e4").midichan(1).midi()`,
        task: "Pick the intended output and channel. Confirm both note-on and note-off before layering parts.",
      },
    ],
    sources: [["Samples and slicing", "https://strudel.cc/learn/samples/"], ["MIDI, OSC and MQTT", "https://strudel.cc/learn/input-output/"], ["Full Strudel reference", "https://strudel.cc/reference/"]],
  },
];
