import assert from "node:assert/strict";
import test from "node:test";
import { bindControllerInput, defaultControllerBindings, midiButton, normalizeControllerBindings, readX1Controls } from "../src/lib/controllers.ts";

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
  assert.equal(midiButton(Uint8Array.of(0xf8)), undefined);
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
