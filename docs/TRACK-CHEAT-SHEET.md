# Build a basic track

Start with one repeating bar. In the example the kick plays on beats 1 and 3, the snare answers on 2 and 4, and two bass notes share beat 3.

## Play the example track

```javascript
setcpm(120 / 4)

const kick = note("c2 ~ c2 ~").s('sine')
  .decay(0.12).sustain(0).gain(0.55)
const snare = s("~ white ~ white")
  .hpf(1000).decay(0.08).sustain(0).gain(0.18)
const bass = note("c3 ~ [eb3 g3] ~").s('triangle').gain(0.22)

stack(kick, snare, bass)
```

## Choose a speed and a sound

### Set the tempo

```javascript
setcpm(120 / 4)
```

A cycle is one trip through a pattern. Count four beats per cycle here. At 120 beats per minute, the bar repeats 30 times a minute.

### Give a note a pitch and a voice

```javascript
note("c3 eb3 g3 ~").s('triangle')
```

Read left to right. C, E-flat and G play in octave 3, then the voice rests. Change c3 to c4 to hear it one octave higher.

### Make a snare from noise

```javascript
s("~ white ~ white").decay(0.08).sustain(0)
```

The two white-noise hits fall on beats 2 and 4. The short decay and zero sustain turn each hit into a burst. Add .gain(0.18) to balance it with the kick.

## Write the rhythm inside double quotes

### Leave a beat quiet

```javascript
note("c4 ~ g4 ~")
```

Spaces divide the cycle into equal slots. A tilde (~) takes up one slot. Here you hear C on beat 1 and G on beat 3.

### Fit two notes into one beat

```javascript
note("c4 [e4 g4] ~ c4")
```

Square brackets share one slot between their contents. E lands on beat 2 and G halfway to beat 3.

### Repeat evenly

```javascript
s("pink*8").hpf(6000).decay(0.04).sustain(0).gain(0.12)
```

The asterisk repeats the sound. Eight short bursts of filtered pink noise give two hi-hat pulses per beat. Use *4 for one per beat.

### Change a note each bar

```javascript
note("<c3 a2> ~ g3 ~")
```

Angle brackets choose one item each cycle. Beat 1 alternates between C and A while beat 3 stays on G.

### Play pitches together

```javascript
note("[c4,e4,g4] ~ ~ ~")
```

Commas inside this group make a chord. C, E and G start together on beat 1.

## Combine parts into a track

### Give a part a name

```javascript
const bass = note("c3 ~ g3 ~").s('triangle')
```

Use const to name a pattern. Write bass on the last line to play it. A line beginning with // is a comment for the reader.

### Play parts at the same time

```javascript
stack(kick, snare, bass)
```

Use the names defined in the example track. Each part keeps its own rhythm. Remove bass from the list to hear the two drums alone.

### Switch parts each bar

```javascript
cat(kick, stack(kick, bass))
```

Use this as the last line of the track. Bar 1 plays kick alone. Bar 2 adds bass. The two-bar sequence repeats.

### Give sections a length

```javascript
arrange([2, kick], [4, stack(kick, snare, bass)])
```

Use this as the last line for a six-bar form. The first number in each pair is its length in cycles. The full band enters on bar 3.

### Change the speed of one part

```javascript
stack(kick, bass.fast(2))
```

A dot applies a function to the pattern on its left. Here the bass runs through its phrase twice per bar while the kick keeps time. Try .slow(2) for one phrase over two bars.

## Strudel documentation

- [Mini-notation](https://strudel.cc/learn/mini-notation/)
- [Pattern functions](https://strudel.cc/learn/factories/)
- [Time modifiers](https://strudel.cc/learn/time-modifiers/)
