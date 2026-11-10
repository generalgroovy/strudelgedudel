# Shape a sound

Append a dot and the effect to the part you want to change. Load a comparison and press Play. Bar 1 plays the plain bass. Bar 2 plays the same notes with your chosen effect.

## Compare an effect

Replace the effect on the changed line to compare a different sound.

```javascript
setcpm(120 / 4)

const plain = note("c3 ~ g3 ~").s('sawtooth').gain(0.16)
const changed = plain.lpf(550)

// One bar each. Listen for the change on the second bar.
cat(plain, changed)
```

## Level and stereo position

### Turn a part down

```javascript
.gain(0.08)
```

Gain controls level. The plain bass uses 0.16. Setting it to 0.08 halves the signal level and leaves more room for the drums.

### Move a part left or right

```javascript
.pan(0.15)
```

On stereo speakers or headphones, 0 is left, 0.5 is center and 1 is right. Try 0.85 to hear the same part on the other side.

## Brightness and texture

### Soften a bright sound

```javascript
.lpf(550)
```

The low-pass filter reduces frequencies above its cutoff in hertz. Try 250 for a darker bass or 2500 to bring its brightness back.

### Thin out the low end

```javascript
.hpf(700)
```

The high-pass filter reduces frequencies below its cutoff in hertz. Raise the number to take more body out of the note.

### Change the filter each hit

```javascript
.lpf("350 350 2200 2200")
```

Effect values can have a rhythm too. The first bass note is dark at 350 Hz. The next sounding note, on beat 3, is brighter at 2200 Hz.

### Add a grainy digital edge

```javascript
.crush(4)
```

Crush lowers the bit depth. Compare 4 bits with 12. Fewer bits make the steps in the waveform easier to hear.

### Roughen the tone

```javascript
.distort(1.5).postgain(0.5)
```

Distortion adds harmonics. Postgain trims the level afterward so you can compare the change in tone.

## How a note begins and ends

### Make a short pluck

```javascript
.attack(0.005).decay(0.09).sustain(0)
```

Attack takes 0.005 seconds to reach the peak. Decay then takes 0.09 seconds to reach the sustain level of zero. The note dies away even while its slot continues.

### Soften the start and let go slowly

```javascript
.attack(0.18).release(0.35)
```

Attack fades the note in. Release gives it a tail after its slot ends. Both times are in seconds. Shorten attack to hear a sharper start.

## Echo and space

### Hear distinct echoes

```javascript
.delay(0.3).delaytime(0.25).delayfeedback(0.35)
```

Delay sets the send level. Delaytime spaces echoes 0.25 seconds apart, half a beat at 120 BPM. Feedback sends some echo back for more repeats.

### Give the part a room sound

```javascript
.room(0.35).roomsize(3)
```

Room sends the sound into reverb. Roomsize changes the sense of space. Listen in the rests for the wash behind the note.

## Strudel documentation

- [Audio effects](https://strudel.cc/learn/effects/)
- [First effects workshop](https://strudel.cc/workshop/first-effects/)
