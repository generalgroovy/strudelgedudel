import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";
import { testWav } from "./check-reference.mjs";

// A generated timing fixture with eight uneven attacks. No music, user files
// or network access are required. The decoded two-bar passage starts at .25 s.
function unevenClicks() {
  const wav = testWav(5);
  wav.fill(0, 44);
  const shifts = [0,20,34,48,45,29,18,9];
  for (const [i, ms] of shifts.entries()) {
    const start = 2000 + i * 4000 + ms * 8;
    for (let j = 0; j < 640; j++) {
      const sample = Math.round(2000 * Math.cos(j * .17) * Math.exp(-j / 90));
      wav.writeInt16LE(sample, 44 + (start + j) * 2);
    }
  }
  return wav;
}

export async function exercisePunch(page) {
  await openStudioTool(page, "Transcribe");
  const box = page.getByRole("textbox", { name: "Strudel code" }).first();
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code);
  const old = await draft();
  const write = async source => {
    await box.press("Control+a");
    if (source) await page.keyboard.insertText(source);
    else await box.press("Backspace");
    await page.waitForFunction(value => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code === value, source);
  };
  const doc = page.locator(".transcribe");
  const dock = page.locator("#take-dock");
  const edit = page.locator("#take-editor[open]");
  const field = name => edit.locator("[data-take-" + name + "]");
  const shelf = page.locator(".takes[open]");
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudelgedudel-takes-v1"))[0]);
  const rows = [
    [1,"section",1,"Verse"], [1,"pan","name/pulse",.25],
    [3,"lpf","name/noise",750], [8,"pan","name/pulse",.4],
    [9,"section",9,"Break"], [11,"lpf","name/noise",1850],
    [14,"pan","name/pulse",.1],
  ];
  const code = [
    'const pulse = s("sine*8").gain(.01)',
    'const noise = s("triangle*4").gain(.01)',
    'arrange([2, stack(pulse, noise)], [2, stack(noise, pulse)])',
    "", "// @take 16 beats", ...rows.map(row => "// " + JSON.stringify(row)), "// @end-take",
  ].join("\n");
  const read = text => text.split("// @take 16 beats\n")[1].split("\n").slice(0,-1).map(s => JSON.parse(s.slice(3)));
  const errors = [];
  const pageError = e => errors.push(e.message);
  page.on("pageerror", pageError);
  await write(code);
  await doc.locator('[data-field="reference-file"]').setInputFiles({
    name: "drift-study.wav", mimeType: "audio/wav", buffer: unevenClicks(),
  });
  await doc.locator("canvas[data-waveform]").waitFor();
  await doc.locator('[data-field="loop-start"]').fill(".25");
  await doc.locator('[data-field="loop-end"]').fill("4.25");
  await doc.locator("[data-loop]").click();
  await doc.locator("[data-beats]").fill("8");
  await doc.locator("[data-sync-code]").check();
  await doc.locator("[data-fit-beats]").check();
  await doc.locator('[data-fit-status][data-state="fitted"]').waitFor({ timeout: 5000 });
  assert.equal(await doc.locator("canvas[data-waveform]").getAttribute("data-fitted"), "8");
  await page.evaluate(() => {
    const trace = window.punchTest = { starts: [], anchors: 0 };
    const proto = AudioBufferSourceNode.prototype, start = proto.start;
    proto.start = function (...args) {
      if (this.loop) trace.starts.push([this.buffer.duration, args[1]]);
      return start.apply(this,args);
    };
    const handler = event => {
      if (event.source === document.querySelector("#engine-mount iframe")?.contentWindow && event.data.type === "calibrate")
        trace.anchors++;
    };
    window.addEventListener("message",handler);
    trace.close = () => { proto.start = start; window.removeEventListener("message",handler); delete window.punchTest; };
  });
  try {
    await openStudioTool(page, "Takes");
    await shelf.locator("[data-edit-current]").click();
    const ruler = await field("ruler").boundingBox();
    assert.ok(ruler);
    // Drag from beat 7 to 11, spanning the section boundary. The first
    // audible beat is 3, one bar of lead-in after skipping the earlier beats.
    await page.mouse.move(ruler.x + ruler.width * 6/16, ruler.y + 8);
    await page.mouse.down();
    await page.mouse.move(ruler.x + ruler.width * 10/16, ruler.y + 8, { steps: 6 });
    await page.mouse.up();
    assert.equal(await field("in").inputValue(), "7");
    assert.equal(await field("out").inputValue(), "11");
    await field("out").fill("6");
    await field("out").press("Tab");
    assert.ok(await field("punch").isDisabled());
    await field("out").fill("11");
    await field("out").press("Tab");
    await field("punch").click();
    // Queue both gestures in one renderer turn, independent of how fast
    // the external test driver can click during a short musical lead-in.
    await dock.and(page.locator('[data-mode="lead"]')).evaluate(root => {
      const field = name => root.querySelector("[data-take-" + name + "]");
      const key = field("control"), slider = field("value");
      key.value = "pan";
      key.dispatchEvent(new Event("change"));
      slider.value = slider.max;
      slider.dispatchEvent(new Event("input"));
      root.querySelector('[data-take-mute="name/noise"]').click();
    }, undefined, {timeout: 10000});
    await dock.and(page.locator('[data-mode="punch"]')).waitFor({timeout:8000});
    await edit.waitFor({timeout:12000});
    const result = await saved();
    assert.equal(result.bpm,120);
    assert.deepEqual(result.region, { from:1.5, to:2.5 });
    assert.equal(await draft(), code);
    const out = read(result.code);
    assert.deepEqual(out.filter(r => r[1] === "pan"), [
      rows[1], [7,"pan","name/pulse",1], [11,"pan","name/pulse",.4], rows[6],
    ]);
    assert.deepEqual(out.filter(r => r[1] === "mix"), [[7,"mix",["name/noise"],[]],[11,"mix",[],[]]]);
    assert.deepEqual(out.filter(r => r[1] === "lpf"), [rows[2],rows[5]]);
    assert.ok(!JSON.stringify(result).includes("drift-study"));
    assert.equal(await field("in").inputValue(), "7");
    await field("alternative").selectOption("0");
    await field("comp-lane").selectOption("name/pulse:pan");
    assert.equal(await edit.locator(".take-alternate").count(), 1);
    await field("preview").click();
    await doc.locator('[data-sync-status][data-state="playing"]').waitFor({timeout:10000});
    await doc.locator('[data-sync-status][data-state="ready"]').waitFor({timeout:10000});
    const trace = await page.evaluate(() => [window.punchTest.starts, window.punchTest.anchors]);
    assert.equal(trace[0].length,2);
    for (const [i, [duration, offset]] of trace[0].entries()) {
      assert.ok(Math.abs(duration - 4) < .001);
      assert.ok(Math.abs(offset - (i ? 3 : 1)) < .35, "reference starts in phase with the selected beats");
    }
    assert.ok(trace[1] >= 5);
    await field("comp").click();
    assert.ok(await field("undo").isEnabled());
    await field("undo").click();
    await field("redo").click();
    await field("apply").click();
    const applied = read(await draft());
    const versions = await page.evaluate(() => JSON.parse(localStorage.getItem("strudelgedudel-takes-v1")));
    assert.ok(versions.some(row => row.code === code), "the imported original remains available after Send to Code");
    // The automatic return at Out belongs to the protected part of the take.
    assert.deepEqual(applied.filter(r => r[1] === "pan"), [rows[1],rows[3],[11,"pan","name/pulse",.4],rows[6]]);
    assert.deepEqual(applied.filter(r => r[1] === "mix"), out.filter(r => r[1] === "mix"));
    await page.locator("#undo-load").click();
    assert.equal(await draft(), code);
    await openStudioTool(page, "Takes");
    await shelf.locator("[data-rename]").first().click();
    const input = shelf.locator('input[aria-label="Take name"]');
    await input.fill("Second pass");
    await input.press("Enter");
    assert.equal((await saved()).label, "Second pass");
    await shelf.locator("[data-edit-current]").click();
    await field("region").click();
    assert.match(await field("alternative").textContent(), /Second pass/);
    // Exercise the smallest possible region starting on the first beat.
    await field("out").fill("1.0625");
    await field("out").press("Tab");
    await field("punch").click();
    await dock.and(page.locator('[data-mode="lead"]')).evaluate(root => {
      const key = root.querySelector("[data-take-control]");
      key.value = "pan";
      key.dispatchEvent(new Event("change"));
      const value = root.querySelector("[data-take-value]");
      value.value = value.max;
      value.dispatchEvent(new Event("input"));
    }, undefined, {timeout: 10000});
    await edit.waitFor({timeout:12000});
    const short = await saved();
    assert.deepEqual(short.region, { from: 0, to: 1/64 });
    assert.deepEqual(read(short.code).filter(r => r[1] === "pan").slice(0,2),
      [[1,"pan","name/pulse",1],[1.0625,"pan","name/pulse",.25]]);
    assert.equal(await draft(), code);
    await field("cancel").click();
    assert.deepEqual(errors, []);
  } finally {
    await page.evaluate(() => window.punchTest.close());
    page.off("pageerror", pageError);
  }
  await doc.locator("[data-fit-beats]").uncheck();
  assert.equal(await doc.locator("canvas[data-waveform]").getAttribute("data-fitted"), null);
  await doc.locator("[data-release]").click();
  await write(old);
  console.log("Punch passed ruler drag, beat limits, lead-in, exact In and Out, synced preview, automatic calibration, fitted reference, lane comparison, rename and undo.");
}
