import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";

export async function exerciseControllers(page) {
  await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const gamepad = { id: "Test Xbox", index: 0, mapping: "standard", buttons };
    const port = Object.assign(new EventTarget(), {
      state: "connected", name: "Test MIDI", id: "input-test",
      open: async () => {}, close: async () => {},
    });
    const access = Object.assign(new EventTarget(), { inputs: new Map([[port.id, port]]) });
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [gamepad] });
    Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true, value: async ({ sysex }) => {
      if (sysex) throw new Error("Requested system exclusive access");
      return access;
    } });
    const usbReports = [];
    let usbRead;
    Object.defineProperty(navigator, "usb", { configurable: true, value: {
      requestDevice: async ({ filters }) => {
        if (filters.length !== 1 || filters[0].vendorId !== 0x17cc || filters[0].productId !== 0x2305)
          throw new Error("Unexpected USB filter");
        return {
          configuration: { configurationValue: 1 },
          open: async () => {},
          close: async () => { usbRead?.({ status: "closed" }); usbRead = undefined; },
          claimInterface: async index => { if (index !== 0) throw new Error("Unexpected X1 interface"); },
          transferIn: (endpoint, size) => {
            if (endpoint !== 4 || size !== 24) throw new Error("Unexpected X1 report request");
            return usbReports.length ? Promise.resolve(usbReports.shift()) : new Promise(resolve => { usbRead = resolve; });
          },
        };
      },
    } });
    window.testControllers = {
      pad(index, pressed) { buttons[index].pressed = pressed; },
      trigger(value) { buttons[7].value = value; buttons[7].pressed = value >= .5; },
      cc(value) {
        const event = new Event("midimessage");
        event.data = Uint8Array.of(0xb0, 29, value);
        port.dispatchEvent(event);
      },
      note(pressed) {
        const event = new Event("midimessage");
        event.data = Uint8Array.of(0x90, 60, pressed ? 100 : 0);
        port.dispatchEvent(event);
      },
      x1(pressed) {
        const data = new DataView(new ArrayBuffer(24));
        data.setUint8(0, 1);
        data.setUint8(3, pressed ? 1 : 0);
        const report = { status: "ok", data };
        if (usbRead) { const resolve = usbRead; usbRead = undefined; resolve(report); }
        else usbReports.push(report);
      },
    };
  });
  await openStudioTool(page, "Controllers");
  const tool = page.getByRole("region", { name: "Controllers pane", exact: true });
  const gamepad = tool.getByRole("button", { name: "Gamepad", exact: true });
  const midi = tool.getByRole("button", { name: "MIDI", exact: true });
  await gamepad.click();
  await tool.getByText("Test Xbox", { exact: true }).waitFor();
  const bpm = page.getByLabel("Tempo (BPM)", { exact: true }).first();
  const before = Number(await bpm.inputValue());
  await page.evaluate(() => window.testControllers.pad(5, true));
  await page.waitForFunction(value => Number(document.querySelector(".global-tempo input").value) === value, before + 1);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(Number(await bpm.inputValue()), before + 1);
  // The packaged sequence leaves the bundled full arrangement open.
  await page.evaluate(() => {
    window.testControllers.track = event => {
      if (event.source === document.querySelector("#engine-mount iframe")?.contentWindow && event.data.type === "live")
        window.testControllers.frame = event.data.frame;
    };
    window.addEventListener("message", window.testControllers.track);
  });
  const pad = async index => page.evaluate(async i => {
    window.testControllers.pad(i, true);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.testControllers.pad(i, false);
  }, index);
  await pad(0);
  await page.waitForFunction(() => window.testControllers.frame?.bar);
  await pad(15);
  await page.waitForFunction(() => window.testControllers.frame?.jump?.shifted);
  await pad(3);
  await page.waitForFunction(() => window.testControllers.frame && !window.testControllers.frame.jump);
  await pad(8);
  const dock = page.locator("#take-dock");
  await dock.waitFor();
  await dock.locator("[data-take-control]").selectOption("pan");
  const calibration = tool.locator(".controller-calibration");
  const rt = calibration.locator('[data-controller-range="pad"]');
  const cc = calibration.locator('[data-controller-range="midi"]');
  const savedRange = key => page.evaluate(id =>
    JSON.parse(localStorage.getItem("strudelgedudel-controller-bindings")).find(b => b.key === id)?.calibration, key);
  const trigger = async (value, expected = value) => {
    await page.evaluate(raw => window.testControllers.trigger(raw), value);
    await page.waitForFunction(n => document.querySelector("#take-dock [data-take-value]")?.valueAsNumber === n, expected);
  };
  await trigger(.6);
  await calibration.locator("summary").click();
  await rt.locator("[data-slider-raw]").filter({ hasText: /^0\.6$/ }).waitFor();
  assert.equal(await rt.locator("[data-slider-name]").innerText(), "Gamepad RT");
  await trigger(.2);
  await rt.locator('[data-calibrate="low"]').click();
  await trigger(.8, .75);
  await rt.locator('[data-calibrate="high"]').click();
  assert.equal(await rt.locator("[data-slider-range]").textContent(), "0.2–0.8");
  await rt.locator('[data-calibrate="reverse"]').click();
  assert.equal(await rt.locator("[data-slider-mapped]").textContent(), "0%");
  assert.equal(await dock.locator("[data-take-value]").inputValue(), "0.75", "A setting change is not a recorded gesture");
  assert.deepEqual(await savedRange("pad:standard:7"), { low: .2, high: .8, reverse: true });
  await trigger(.65, .25);
  await trigger(.9, 0);
  await rt.locator('[data-calibrate="reset"]').click();
  assert.equal(await savedRange("pad:standard:7"), undefined);
  await trigger(.4);
  await pad(12);
  await dock.locator('[data-take-mute][aria-pressed=true]').first().waitFor();
  await pad(13);
  await dock.locator('[data-take-solo][aria-pressed=true]').first().waitFor();
  await dock.locator("[data-take-reset]").click();
  await pad(1);
  await page.locator("#take-editor [data-take-cancel]").click();
  await page.waitForFunction(() => document.querySelector("[data-transport-label]").textContent === "Play");
  await page.evaluate(() => window.removeEventListener("message", window.testControllers.track));
  await gamepad.click();
  await midi.click();
  await tool.getByText("Test MIDI", { exact: true }).waitFor();
  await tool.getByRole("button", { name: "Learn Take slider", exact: true }).click();
  await page.evaluate(() => window.testControllers.cc(7));
  assert.match(await tool.locator('[data-binding-for="takeControl"]').innerText(), /Test MIDI · CC 29/);
  assert.match(await cc.locator("[data-slider-name]").textContent(), /Test MIDI · CC 29/);
  assert.equal(await cc.locator("[data-slider-raw]").textContent(), "7");
  assert.ok(await rt.locator('[data-calibrate="low"]').isDisabled(), "Disconnect invalidates the last sample");
  await page.keyboard.press("Control+Shift+r");
  await dock.waitFor();
  await dock.locator("[data-take-control]").selectOption("pan");
  await page.evaluate(() => window.testControllers.cc(0));
  assert.equal(await dock.locator("[data-take-value]").inputValue(), "0");
  await page.evaluate(() => window.testControllers.cc(127));
  assert.equal(await dock.locator("[data-take-value]").inputValue(), "1");
  await page.evaluate(() => window.testControllers.cc(7));
  await cc.locator('[data-calibrate="low"]').click();
  await page.evaluate(() => window.testControllers.cc(107));
  await cc.locator('[data-calibrate="high"]').click();
  assert.equal(await cc.locator("[data-slider-range]").textContent(), "7–107");
  assert.ok(await cc.locator('[data-calibrate="low"]').isDisabled(), "A zero-width range cannot be set");
  await page.evaluate(() => window.testControllers.cc(32));
  assert.equal(await dock.locator("[data-take-value]").inputValue(), "0.25");
  assert.equal(await cc.locator("[data-slider-mapped]").textContent(), "25%");
  await cc.locator('[data-calibrate="reverse"]').click();
  await page.evaluate(() => window.testControllers.cc(0));
  assert.equal(await dock.locator("[data-take-value]").inputValue(), "1");
  assert.deepEqual(await savedRange("midi:input-test:CC:1:29"), { low: 7 / 127, high: 107 / 127, reverse: true });
  await cc.locator('[data-calibrate="reset"]').click();
  await page.evaluate(() => window.testControllers.cc(0));
  assert.equal(await dock.locator("[data-take-value]").inputValue(), "0");
  await calibration.locator("summary").click();
  await page.keyboard.press("Control+Shift+r");
  await page.locator("#take-editor [data-take-cancel]").click();
  await tool.getByRole("button", { name: "Learn Play / stop", exact: true }).click();
  await page.evaluate(() => window.testControllers.note(true));
  assert.match(await tool.locator('[data-binding-for="play"]').innerText(), /Test MIDI · Note 60/);
  assert.equal(await page.locator("#main-transport [data-transport-label]").innerText(), "Play");
  await page.evaluate(() => { window.testControllers.note(false); window.testControllers.note(true); });
  await page.waitForFunction(() => document.querySelector("[data-transport-label]").textContent === "Stop");
  await page.evaluate(() => window.testControllers.note(true));
  assert.equal(await page.locator("#main-transport [data-transport-label]").innerText(), "Stop");
  await page.evaluate(() => { window.testControllers.note(false); window.testControllers.note(true); });
  await page.waitForFunction(() => document.querySelector("[data-transport-label]").textContent === "Play");
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("strudelgedudel-controller-bindings"))
    .some(binding => binding.key === "midi:input-test:Note:1:60" && binding.action === "play")));
  await midi.click();
  assert.equal(await midi.getAttribute("aria-pressed"), "false");
  const x1 = tool.getByRole("button", { name: "X1 USB", exact: true });
  await x1.click();
  await tool.getByText("Traktor Kontrol X1 Mk1", { exact: true }).waitFor();
  await page.evaluate(() => { window.testControllers.x1(false); window.testControllers.x1(true); });
  await page.waitForFunction(() => document.querySelector("[data-transport-label]").textContent === "Stop");
  assert.equal(await tool.locator("[data-controller-input]").textContent(), "X1 Right Play");
  await page.evaluate(() => { window.testControllers.x1(false); window.testControllers.x1(true); });
  await page.waitForFunction(() => document.querySelector("[data-transport-label]").textContent === "Play");
  await x1.click();
  console.log("Simulated gamepad, MIDI and X1 inputs passed learning, calibration, Take slider mapping, holds and persistence.");
}
