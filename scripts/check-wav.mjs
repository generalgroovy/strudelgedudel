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
  // Read the generated Blob in the test profile. Keep test downloads out of the user's Downloads directory.
  await page.evaluate(() => {
    const proto = HTMLAnchorElement.prototype;
    const original = proto.click;
    const create = URL.createObjectURL;
    let wav;
    URL.createObjectURL = (data) => {
      if (data.type === "audio/wav") wav = data;
      return create.call(URL, data);
    };
    window.readRender = { restore() { URL.createObjectURL = create; proto.click = original; delete window.readRender; } };
    proto.click = async function () {
      if (!this.download.endsWith(".wav")) return original.call(this);
      const data = await wav.arrayBuffer();
      const header = new DataView(data);
      let peak = 0;
      for (let i = 44; i < data.byteLength; i += 2) peak = Math.max(peak, Math.abs(header.getInt16(i, true)));
      window.readRender.result = { peak, frames: (data.byteLength - 44) / 4, sr: header.getUint32(24, true),
        channels: header.getUint16(22, true), format: header.getUint16(20, true) };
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
    await page.waitForFunction(() => window.readRender.result ||
      document.querySelector("#wav-export[open] [type=submit]:enabled"), undefined, { timeout: 45000 });
    if (await dialog.isVisible()) throw Error(await dialog.locator('[role="status"]').innerText());
    const { peak, ...header } = await page.evaluate(() => window.readRender.result);
    assert.ok(peak > 10);
    assert.deepEqual(header, { frames: 132300, sr: 44100, channels: 2, format: 1 });
    assert.equal(await draft(), source);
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
    console.log("WAV passed ranged stereo PCM, source tempo, tail length, signal, empty mix and cancellation.");
  } finally {
    await page.evaluate(() => window.readRender.restore());
    if (await dialog.isVisible()) await page.keyboard.press("Escape");
    await write(old);
  }
}
