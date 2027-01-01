import assert from "node:assert/strict";
import test from "node:test";
import { checkPunch } from "../src/lib/take-comp.ts";
import type { Take } from "../src/lib/take.ts";
import { defaultPunch, rulerPunch } from "../src/ui/take-region.ts";

test("region defaults use the selected launch on the take clock or the cursor's bar", () => {
  const take: Take = { length: 5.25, events: [
    { type: "section", at: 0, name: "Return", start: 17 },
    { type: "mix", at: 1.75, mute: [], solo: [] },
    { type: "section", at: 3.5, name: "Intro", start: 0 },
  ] };
  assert.deepEqual(defaultPunch({ take, selected: 0, at: 0 }), { from: 0, to: 3.5 });
  assert.deepEqual(defaultPunch({ take, selected: 1, at: 1.75 }), { from: 1, to: 2 });
  assert.deepEqual(defaultPunch({ take, selected: 2, at: 3.5 }), { from: 3.5, to: 5.25 });
  assert.deepEqual(defaultPunch({ take, selected: -1, at: 5.125 }), { from: 5, to: 5.25 });
});

test("ruler drags snap in either direction and preserve a short final cell", () => {
  assert.deepEqual(rulerPunch(.26, .88, 2, .25), { from: .25, to: 1 });
  assert.deepEqual(rulerPunch(.88, .26, 2, .25), { from: .25, to: 1 });
  assert.deepEqual(rulerPunch(.31, .33, 2, .25), { from: .25, to: .5 });
  assert.deepEqual(rulerPunch(2.01, 2.2, 2.125, .25), { from: 2, to: 2.125 });
  assert.deepEqual(rulerPunch(-3, 10, 1 / 64, 1), { from: 0, to: 1 / 64 });
});

test("a region always fits the take and every preset Step, even outside the ruler during pointer capture", () => {
  for (const length of [1 / 64, 5 / 64, .25, 1, 2.125, 512]) {
    for (const step of [1, .25, 1 / 16, 1 / 64]) {
      for (let i = -2; i <= 20; i++) {
        const area = rulerPunch(i * length / 18, (18 - i) * length / 18, length, step);
        assert.deepEqual(checkPunch(area, length), area);
        assert.equal(area.from % step, 0);
        assert.ok(area.to === length || area.to % step === 0);
      }
    }
  }
});
