import assert from "node:assert/strict";

// Synthetic mono PCM silence. No network, microphone or user recording is needed.
function silentWav(seconds) {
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

  await open("practice-fixture.wav", silentWav(2));
  await player.waitFor();
  assert.equal(await field("loop-end").inputValue(), "2");
  await field("loop-end").fill("3");
  assert.ok(await button("Loop A–B").isDisabled());
  assert.equal(await field("loop-end").getAttribute("aria-invalid"), "true");
  for (const [name, time] of [["A", .25], ["B", .75]]) {
    await player.evaluate((el, position) => { el.currentTime = position; }, time);
    await page.waitForFunction(() => !document.querySelector(".reference-audio").seeking);
    await button("Set " + name).press("Enter");
  }
  assert.equal(await field("loop-start").inputValue(), "0.25");
  assert.equal(await field("loop-end").inputValue(), "0.75");
  await pane.getByRole("combobox", { name: "Speed" }).selectOption("0.5");
  assert.deepEqual(await player.evaluate(el => [el.playbackRate, el.preservesPitch]), [.5, true]);
  await button("Loop A–B").click();
  await button("Play from A").click();
  // Observe a backward seek after playback actually advances. No fixed wall-clock sleep.
  await page.waitForFunction(() => {
    const media = document.querySelector(".reference-audio");
    return !media.paused && !media.seeking && media.currentTime > .36;
  });
  await player.evaluate(media => {
    media.addEventListener("seeked", () => { media.dataset.returned = String(media.currentTime); }, { once: true });
  });
  await pane.locator("audio[data-returned]").waitFor();
  assert.ok(Math.abs(Number(await player.getAttribute("data-returned")) - .25) < .15);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelector(".reference-audio").paused);
  await open("unreadable.wav", Buffer.from("invalid"));
  await pane.getByText("practice-fixture.wav", { exact: true }).waitFor();
  assert.equal(await field("loop-start").inputValue(), "0.25");
  assert.equal(await button("Loop A–B").getAttribute("aria-pressed"), "true");

  await open("replacement-fixture.wav", silentWav(1));
  await pane.getByText("replacement-fixture.wav", { exact: true }).waitFor();
  assert.equal(await button("Loop A–B").getAttribute("aria-pressed"), "false");
  assert.equal(await field("loop-start").inputValue(), "0");
  assert.equal(await field("loop-end").inputValue(), "1");
  assert.equal(await player.evaluate(el => el.playbackRate), 1);
  await button("Tap tempo").press("Enter");
  assert.equal(await pane.locator(".tap-result").innerText(), "1 of 4 beats");
  await button("Close audio").click();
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
  console.log("Reference passed keyboard marking, rate and pitch settings, real A–B seek, Escape, invalid file recovery and replacement.");
}
