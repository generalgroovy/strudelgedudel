import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";

export async function exerciseWav(page) {
  await openStudioTool(page, "Code");
  const box = page.getByRole("textbox", { name: "Strudel code" }).first();
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code);
  const old = await draft();
  const write = async source => {
    await box.press("Control+a");
    await page.keyboard.insertText(source);
    await page.waitForFunction(value => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code === value, source);
  };
  const dialog = page.locator("#wav-export[open]");
  const open = async () => {
    await openStudioTool(page, "Export WAV…");
    await dialog.waitFor();
  };
  const render = () => dialog.getByRole("button", { name: "Render WAV" }).click();
  const zip = () => dialog.getByRole("button", { name: "Render ZIP" }).click();
  const result = async () => {
    await page.waitForFunction(() => window.readRender.result ||
      document.querySelector("#wav-export[open] [type=submit]:enabled"), undefined, { timeout: 60000 });
    if (await dialog.isVisible()) throw Error(await dialog.locator('[role="status"]').innerText());
    return page.evaluate(() => {
      const { result } = window.readRender;
      delete window.readRender.result;
      return result;
    });
  };
  // Read the generated Blob in the test profile. Keep test downloads out of the user's Downloads directory.
  await page.evaluate(() => {
    const proto = HTMLAnchorElement.prototype;
    const original = proto.click;
    const create = URL.createObjectURL;
    let file;
    URL.createObjectURL = (data) => {
      if (["audio/wav", "application/zip"].includes(data.type)) file = data;
      return create.call(URL, data);
    };
    window.readRender = { restore() { URL.createObjectURL = create; proto.click = original; delete window.readRender; } };
    const read = header => {
      let first = 0, later = 0;
      for (let i = 44; i < header.byteLength; i += 2) {
        const level = Math.abs(header.getInt16(i, true));
        if (i < 44 + 44100 * 4 * 2) first = Math.max(first, level);
        else later = Math.max(later, level);
      }
      return { peak: Math.max(first, later), first, later, frames: (header.byteLength - 44) / 4, sr: header.getUint32(24, true),
        channels: header.getUint16(22, true), format: header.getUint16(20, true) };
    };
    proto.click = async function () {
      if (!/\.(wav|zip)$/.test(this.download)) return original.call(this);
      const data = await file.arrayBuffer();
      const view = new DataView(data);
      if (this.download.endsWith(".wav")) {
        window.readRender.result = read(view);
        return;
      }
      const entries = [];
      let at = 0;
      while (view.getUint32(at, true) === 0x04034b50) {
        const bytes = view.getUint32(at + 18, true);
        const n = view.getUint16(at + 26, true);
        const name = new TextDecoder().decode(new Uint8Array(data, at + 30, n));
        at += 30 + n;
        entries.push({ name, ...read(new DataView(data, at, bytes)) });
        at += bytes;
      }
      window.readRender.result = entries;
    };
  });
  try {
    const source = 'setcps(0.5)\nnote("a4").s("sine").gain(.05)';
    await write(source);
    await open();
    await dialog.getByLabel("Start bar").fill("3");
    await dialog.getByLabel("Bars", { exact: true }).fill("1");
    await dialog.getByLabel("Effect tail").selectOption("1");
    await render();
    const { peak, first, later, ...header } = await result();
    assert.ok(peak > 10);
    assert.deepEqual(header, { frames: 132300, sr: 44100, channels: 2, format: 1 });
    assert.equal(await draft(), source);
    const arranged = [
      'setcps(0.5)',
      'const pulse = note("a3").s("sine").gain(.05).release(.1)',
      'const bell = note("c4").s("sine").gain(.05)',
      'const pad = note("a4").s("sine").gain(.05)',
      'arrange([1, pulse], [1, bell], [1, pad])',
    ].join("\n");
    const shortTake = arranged + '\n\n// @take 5 beats\n// [1,"section",1,"Start"]\n// [1,"mix",["name/pulse"],[]]\n// @end-take';
    await write(shortTake);
    await open();
    assert.equal(await dialog.getByLabel("Bars", { exact: true }).inputValue(), "1.25");
    await render();
    const recorded = await result();
    assert.equal(recorded.frames, 110250);
    assert.equal(recorded.first, 0, "Take mutes the first voice");
    assert.ok(recorded.later > 10, "The second voice begins in the final beat");
    assert.equal(await draft(), shortTake);
    await write(arranged);
    await open();
    await dialog.getByLabel("Bars", { exact: true }).fill("2");
    await dialog.getByLabel("Effect tail").selectOption("1");
    await dialog.getByLabel("Separate voices (ZIP)").check();
    await dialog.getByRole("button", { name: "None", exact: true }).click();
    assert.ok(await dialog.getByRole("button", { name: "Render ZIP" }).isDisabled());
    await dialog.getByRole("button", { name: "All", exact: true }).click();
    await zip();
    const files = await result();
    assert.deepEqual(files.map(e => e.name), ["01 - pulse.wav", "02 - bell.wav", "03 - pad.wav"]);
    assert.ok(files.every(e => e.frames === 220500 && e.sr === 44100 && e.channels === 2));
    assert.ok(files[0].first > 10 && files[1].first === 0 && files[1].later > 10);
    assert.equal(files[2].peak, 0);
    assert.equal(await draft(), arranged);
    await open();
    await dialog.getByLabel("Separate voices (ZIP)").check();
    await dialog.getByLabel("pad", { exact: true }).uncheck();
    // Cancel after the first voice has been archived. The next frame is never retained.
    await dialog.evaluate(element => {
      const status = element.querySelector('[role="status"]');
      const watch = new MutationObserver(() => {
        if (!status.textContent.startsWith("2/2")) return;
        watch.disconnect();
        element.querySelector("footer [type=button]").click();
      });
      watch.observe(status, { childList: true });
    });
    await zip();
    await dialog.waitFor({ state: "hidden", timeout: 45000 });
    assert.equal(await page.evaluate(() => window.readRender.result), undefined);
    assert.equal(await page.locator('#wav-export iframe').count(), 0);
    assert.equal(await draft(), arranged);
    await write("silence");
    await open();
    await render();
    await dialog.getByText(/No notes start/).waitFor({ timeout: 30000 });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await open();
    await render();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await draft(), "silence");
    assert.equal(await page.locator('#engine-mount iframe').count(), 1);
    console.log("WAV passed range, fractional take, tempo, tail, stereo signal, aligned ZIP stems, silent voice, empty mix and cancellation across passes.");
  } finally {
    await page.evaluate(() => window.readRender.restore());
    if (await dialog.isVisible()) await page.keyboard.press("Escape");
    await write(old);
  }
}
