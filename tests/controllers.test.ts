import assert from "node:assert/strict";
import test from "node:test";
import {
  bindControllerInput, calibrateSlider, defaultControllerBindings, midiButton, normalizeControllerBindings,
  readX1Controls, sliderPosition,
} from "../src/lib/controllers.ts";

test("controller learning replaces the binding for its source and keeps the other device assignments", () => {
  const learned = bindControllerInput(defaultControllerBindings, "play", { key: "pad:standard:2", label: "Gamepad X" });
  assert.deepEqual(learned.filter(b => b.action === "play").map(b => b.key), ["x1:Right Play", "pad:standard:2"]);
  assert.equal(learned.some(b => b.action === "apply" && b.key === "pad:standard:2"), false);
  assert.deepEqual(normalizeControllerBindings(JSON.parse(JSON.stringify(learned))), learned);
  assert.deepEqual(normalizeControllerBindings([{ key: "midi:port:Note:1:60", action: "missing", label: "Test" }]), []);
});
test("MIDI notes and button CCs parse both press and release on the correct channel", () => {
  assert.deepEqual(midiButton(Uint8Array.of(0x92, 48, 100)), { kind: "Note", channel: 3, number: 48, pressed: true });
  assert.equal(midiButton(Uint8Array.of(0x82, 48, 90))?.pressed, false);
  assert.equal(midiButton(Uint8Array.of(0x92, 48, 0))?.pressed, false);
  assert.equal(midiButton(Uint8Array.of(0xb0, 20, 127))?.pressed, true);
  assert.equal(midiButton(Uint8Array.of(0xb0, 20, 63))?.pressed, false);
  assert.equal(midiButton(Uint8Array.of(0xb0, 20, 128)), undefined);
  assert.equal(midiButton(Uint8Array.of(0xb0, 255, 0)), undefined);
  assert.equal(midiButton(Uint8Array.of(0xf8)), undefined);
});

const trigger = "pad:standard:7";
const knob = { key: "midi:knobs:CC:1:29", label: "Knobs · CC 29 · Ch 1" };

test("Slider calibration scales between physical endpoints and clips before reversing", () => {
  const bindings = bindControllerInput(defaultControllerBindings, "takeControl", knob);
  const low = calibrateSlider(bindings, knob.key, "low", 7 / 127);
  const calibrated = calibrateSlider(low, knob.key, "high", 107 / 127);
  const original = bindings.find(b => b.key === knob.key)!;
  assert.equal(original.calibration, undefined);
  assert.equal(sliderPosition(.6), .6);
  const scale = calibrated.find(b => b.key === knob.key)!.calibration!;
  const flipped = calibrateSlider(calibrated, knob.key, "reverse");
  const reverse = flipped.find(b => b.key === knob.key)!.calibration!;
  for (const [cc, expected] of [[0, 0], [7, 0], [32, .25], [57, .5], [107, 1], [127, 1]]) {
    assert.ok(Math.abs(sliderPosition(cc / 127, scale) - expected) < 1e-10);
    assert.ok(Math.abs(sliderPosition(cc / 127, reverse) - (1 - expected)) < 1e-10);
  }
  assert.deepEqual(calibrateSlider(flipped, knob.key, "reset"), bindings);
});

test("Calibration follows the same binding across reload and relearn, independently for each input", () => {
  const pad = calibrateSlider(defaultControllerBindings, trigger, "low", .2);
  const learned = bindControllerInput(pad, "takeControl", knob);
  const reversed = calibrateSlider(learned, knob.key, "reverse");
  const restored = normalizeControllerBindings(JSON.parse(JSON.stringify(reversed)));
  assert.deepEqual(restored, reversed);
  assert.equal(sliderPosition(.2, restored.find(b => b.key === trigger)?.calibration), 0);
  assert.equal(sliderPosition(.2, restored.find(b => b.key === knob.key)?.calibration), .8);
  assert.deepEqual(bindControllerInput(restored, "takeControl", knob), restored);
  const replaced = bindControllerInput(restored, "takeControl", { ...knob, key: "midi:knobs:CC:1:30" });
  assert.equal(replaced.at(-1)?.calibration, undefined);
  assert.equal(replaced.some(b => b.key === knob.key), false);
  assert.equal(bindControllerInput(restored, "play", knob).at(-1)?.calibration, undefined);
  assert.deepEqual(calibrateSlider(restored, knob.key, "reverse"), learned);
  assert.equal(defaultControllerBindings.find(b => b.key === trigger)?.calibration, undefined);
});

test("Corrupt calibration cannot break a binding or invert its range", () => {
  const slider = defaultControllerBindings.find(b => b.key === trigger)!;
  const valid = { low: .2, high: .8, reverse: false };
  for (const patch of [{ low: NaN }, { high: Infinity }, { low: -.1 }, { high: 1.1 },
    { low: .8 }, { low: .95 }, { low: "0" }, { reverse: 1 }]) {
    const saved = [{ ...slider, calibration: { ...valid, ...patch } }];
    assert.deepEqual(normalizeControllerBindings(saved), [slider]);
  }
  const button = defaultControllerBindings[0];
  assert.deepEqual(normalizeControllerBindings([{ ...button, calibration: valid }]), [button]);
  const current = [{ ...slider, calibration: valid }];
  for (const bad of [undefined, NaN, Infinity, -.1, .8, .9]) {
    assert.equal(calibrateSlider(current, trigger, "low", bad), current);
  }
  assert.equal(calibrateSlider(current, trigger, "high", .2), current);
  assert.equal(calibrateSlider(current, "missing", "reverse"), current);
  assert.equal(calibrateSlider(defaultControllerBindings, button.key, "low", .3), defaultControllerBindings);
});
test("X1 reports ignore inactive groups, detect button edges and handle nibble wrap on both browses", () => {
  const decode = readX1Controls();
  const report = (flags: number, buttons = 0, browse = 0) => {
    const data = new DataView(new ArrayBuffer(24));
    data.setUint8(0, flags);
    data.setUint8(3, buttons);
    data.setUint8(7, browse);
    return data;
  };
  assert.deepEqual(decode(report(1, 0, 0xf0)), []);
  assert.deepEqual(decode(report(4, 255, 0xaa)), []);
  assert.deepEqual(decode(new DataView(new ArrayBuffer(4))), []);
  assert.deepEqual(decode(report(1, 1, 0x0f)).map(input => input.key),
    ["x1:Right Play", "x1:Left Browse −", "x1:Right Browse +"]);
  assert.deepEqual(decode(report(1, 1, 0x0f)), []);
  assert.deepEqual(decode(report(1, 0, 0x0f)), []);
  assert.equal(decode(report(2, 1, 0x0f))[0]?.key, "x1:Right Play");
});
