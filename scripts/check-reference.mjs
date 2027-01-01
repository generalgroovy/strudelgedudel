import assert from "node:assert/strict";

// Quiet aperiodic PCM for sample-by-sample comparison. No network, microphone or user recording is needed.
export function testWav(seconds) {
  const size = seconds * 8000 * 2;
  const bytes = Buffer.alloc(44 + size);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(36 + size, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24);
  bytes.writeUInt32LE(16000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(size, 40);
  for (let i = 0; i < size / 2; i++) bytes.writeInt16LE((i * 13 + Math.floor(i / 17)) % 101 - 50, 44 + 2 * i);
  return bytes;
}

export async function exerciseReference(page) {
  const pane = page.locator(".transcribe");
  const button = name => pane.getByRole("button", { name, exact: true });
  const player = pane.locator("audio");
  const field = name => pane.locator(`[data-field="${name}"]`);
  const project = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")));
  const before = await project();
  const open = (name, buffer) => field("reference-file").setInputFiles({ name, mimeType: "audio/wav", buffer });

  const wave = pane.locator("canvas[data-waveform]");
  const mark = async (label, steps) => {
    await wave.press("Home");
    for (let i = 0; i < steps; i++) await wave.press("ArrowRight");
    await button("Set " + label).press("Enter");
  };
  await open("practice-fixture.wav", testWav(2));
  await wave.waitFor();
  assert.equal(await field("loop-end").inputValue(), "2");
  const box = await wave.boundingBox();
  const point = ratio => page.mouse.move(box.x + box.width * ratio, box.y + box.height / 2);
  await point(.75);
  await page.mouse.down();
  await point(.25);
  await page.mouse.up();
  for (const [edge, time] of [["start", .5], ["end", 1.5]])
    assert.ok(Math.abs(Number(await field("loop-" + edge).inputValue()) - time) < .02);
  assert.equal(await button("Loop A–B").getAttribute("aria-pressed"), "true");
  await button("Fit A–B").click();
  await pane.locator("[data-wave-overview]").waitFor();
  const overview = pane.locator("[data-wave-overview]");
  const previous = Number(await overview.getAttribute("aria-valuenow"));
  await overview.press("ArrowRight");
  assert.ok(Number(await overview.getAttribute("aria-valuenow")) > previous);
  await button("Zoom in").click();
  await button("All").click();
  const edge = Number(await field("loop-start").inputValue());
  await point(edge / 2);
  await page.mouse.down();
  await point(.3);
  await page.mouse.up();
  assert.ok(Math.abs(Number(await field("loop-start").inputValue()) - .6) < .02);
  assert.ok(Math.abs(Number(await field("loop-end").inputValue()) - 1.5) < .02);
  await wave.press("Home");
  await wave.press("Shift+ArrowRight");
  assert.ok(Math.abs(Number(await wave.getAttribute("aria-valuenow")) - .001) < .00004);
  assert.equal(await button("Loop A–B").getAttribute("aria-pressed"), "false");
  await field("loop-end").fill("3");
  assert.ok(await button("Loop A–B").isDisabled());
  assert.equal(await field("loop-end").getAttribute("aria-invalid"), "true");
  await mark("A", 5);
  await mark("B", 15);
  assert.equal(await field("loop-start").inputValue(), "0.25");
  assert.equal(await field("loop-end").inputValue(), "0.75");
  await field("loop-end").press("Shift+ArrowDown");
  const frame = .75 - Number(await field("loop-end").inputValue());
  assert.ok(frame > 0 && frame < .0001);
  await field("loop-end").press("Shift+ArrowUp");
  assert.equal(await field("loop-end").inputValue(), "0.75");

  // Capture the real source, then render the same loop points in an offline context.
  await page.evaluate(() => {
    const proto = AudioBufferSourceNode.prototype;
    const start = proto.start;
    const sources = [];
    proto.start = function (...args) {
      if (this.loop && this.context instanceof AudioContext) sources.push({ source: this, at: args[0], offset: args[1] });
      return start.apply(this, args);
    };
    window.probeAudio = { sources, restore() { proto.start = start; delete window.probeAudio; } };
  });
  try {
    await button("Loop A–B").click();
    for (const rate of [1, .5]) {
      await pane.getByRole("combobox", { name: "Speed" }).selectOption(String(rate));
      if (rate === 1) await wave.press("Space");
      else await button("Play from A").click();
      const count = rate === 1 ? 1 : 2;
      await page.waitForFunction(count => {
        const node = window.probeAudio.sources[count - 1];
        return node && node.source.context.state === "running" && node.source.context.currentTime - node.at > 1.1;
      }, count);
      assert.ok(await button("Pause audio").isVisible());
      const result = await page.evaluate(async () => {
        const { sources } = window.probeAudio;
        const { source, offset } = sources.at(-1);
        const { buffer, loopStart, loopEnd } = source;
        const sr = buffer.sampleRate, first = Math.round(loopStart * sr), frames = Math.round((loopEnd - loopStart) * sr);
        const offline = new OfflineAudioContext(1, frames * 3, sr);
        const copy = offline.createBufferSource();
        Object.assign(copy, { buffer, loop: true, loopStart, loopEnd });
        copy.playbackRate.value = source.playbackRate.value;
        copy.connect(offline.destination);
        copy.start(0, offset);
        const data = (await offline.startRendering()).getChannelData(0), target = buffer.getChannelData(0);
        let maxError = 0, peak = 0;
        for (let i = 0; i < data.length; i++) {
          maxError = Math.max(maxError, Math.abs(data[i] - target[first + i % frames]));
          peak = Math.max(peak, Math.abs(data[i]));
        }
        return { count: sources.length, maxError, peak, loopStart, loopEnd, frames, sr, offset };
      });
      assert.equal(result.count, count, "the loop must not relaunch a source on every repeat");
      assert.equal(result.loopStart, rate === 1 ? .25 : 0);
      assert.equal(result.loopEnd, rate === 1 ? .75 : 1);
      assert.equal(result.offset, result.loopStart);
      assert.equal(result.frames, result.sr * .5 / rate);
      assert.ok(result.peak > .0001 && result.maxError < 1e-6, JSON.stringify(result));
      console.log("Loop at", rate, "×", result.frames, "frames at", result.sr, "Hz, max error", result.maxError);
      const time = Number(await wave.getAttribute("aria-valuenow"));
      assert.ok(time >= .25 && time < .75);
      await page.keyboard.press("Escape");
      await button("Play audio").waitFor();
    }
  } finally { await page.evaluate(() => window.probeAudio.restore()); }
  assert.deepEqual(await player.evaluate(el => [el.playbackRate, el.preservesPitch]), [.5, true]);
  await button("Play from A").click();
  await button("Pause audio").click();
  await wave.press("]");
  assert.equal(await field("loop-start").inputValue(), "0.75");
  assert.equal(await field("loop-end").inputValue(), "1.25");
  await button("Previous passage").click();
  assert.equal(await field("loop-end").inputValue(), "0.75");
  await pane.locator("[data-beats]").fill("1");
  await button("Use 120 BPM").click();
  assert.equal((await project()).bpm, 120, "beat-count tempo uses the original timeline at half speed");
  await page.locator("#undo-load").click();
  assert.equal((await project()).bpm, before.bpm);
  await open("unreadable.wav", Buffer.from("invalid"));
  await pane.getByText("practice-fixture.wav", { exact: true }).waitFor();
  assert.equal(await field("loop-start").inputValue(), "0.25");
  assert.equal(await button("Loop A–B").getAttribute("aria-pressed"), "true");

  // A valid recording can still stream when Web Audio decoding is unavailable.
  await page.evaluate(() => {
    const proto = BaseAudioContext.prototype, decode = proto.decodeAudioData;
    proto.decodeAudioData = function () {
      proto.decodeAudioData = decode;
      return Promise.reject(Error("simulated decoder error"));
    };
  });
  await open("replacement-fixture.wav", testWav(1));
  await pane.getByText("replacement-fixture.wav", { exact: true }).waitFor();
  assert.equal(await button("Loop A–B").getAttribute("aria-pressed"), "false");
  assert.equal(await field("loop-start").inputValue(), "0");
  assert.equal(await field("loop-end").inputValue(), "1");
  assert.equal(await player.evaluate(el => el.playbackRate), 1);
  await pane.getByText("Streaming · approximate looping").waitFor();
  assert.equal(await wave.count(), 0);
  await field("loop-end").fill(".5");
  await button("Loop A–B").click();
  await button("Play from A").click();
  await page.waitForFunction(() => {
    const media = document.querySelector(".reference-audio");
    return !media.paused && !media.seeking && media.currentTime > .1;
  });
  await player.evaluate(media => {
    media.addEventListener("seeked", () => { media.dataset.returned = String(media.currentTime); }, { once: true });
  });
  await pane.locator("audio[data-returned]").waitFor({ state: "attached" });
  assert.ok(Number(await player.getAttribute("data-returned")) < .15);
  await page.keyboard.press("Escape");
  assert.ok(await player.evaluate(el => el.paused));
  await button("Tap tempo").press("Enter");
  assert.equal(await pane.locator(".tap-result").innerText(), "1 of 4 beats");
  await button("Close audio").click();
  assert.equal(await pane.locator(".reference-beats").isVisible(), false);
  assert.equal(await player.count(), 0);
  // Four deterministic taps at 100 BPM must follow the same undoable path as the header.
  await button("Tap tempo").evaluate(button => {
    let ms = 10000;
    performance.now = () => ms;
    try { for (let i = 0; i < 4; i++, ms += 600) button.click(); }
    finally { delete performance.now; }
  });
  const tapped = await project();
  assert.equal(tapped.bpm, 100);
  assert.equal(tapped.loop.bpm, 100);
  await page.locator("#undo-load").click();
  const after = await project();
  assert.equal(after.code, before.code);
  assert.equal(after.bpm, before.bpm);
  assert.deepEqual(after.song.reference, before.song.reference);
  assert.doesNotMatch(JSON.stringify(after), /fixture\.wav/);
  console.log("Reference passed waveform drag and zoom, keyboard marking, frame trim, rendered loops, streaming fallback, Escape, invalid file recovery and replacement.");
}
