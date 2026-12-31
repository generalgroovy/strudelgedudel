import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";

// Disposable player-test profile only. Exercises real IndexedDB, including an aborted transaction.
export async function exerciseHistory(page) {
  const key = "strudel-atlas-v1";
  const project = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
  const editor = page.locator('.pane[data-view="editor"]').first();
  const box = editor.getByRole("textbox", { name: "Strudel code" });
  const dialog = page.locator("#history[open]");
  const automatic = dialog.locator("footer input:enabled"), rows = dialog.locator(".history-list label");
  const write = async code => {
    await box.press("Control+a");
    await page.keyboard.insertText(code);
  };
  const load = async draft => {
    await page.locator("#project-file").setInputFiles({
      name: "revision.json", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ version: 1, ...draft })),
    });
    await page.waitForFunction(([k, code]) => JSON.parse(localStorage.getItem(k)).code === code, [key, draft.code]);
  };
  const open = async (corrupt = false) => {
    await page.keyboard.press("Control+k");
    const query = page.locator("#navigator input");
    await query.fill(">History");
    await query.press("Enter");
    await (corrupt ? dialog.locator(".history-clear:enabled") : automatic).waitFor();
  };
  const close = async () => {
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  };
  const reload = async () => {
    await page.reload({ waitUntil: "domcontentloaded", timeout: 40000 });
    await page.waitForFunction(() => document.querySelector("#engine-status")?.textContent === "Ready to play.",
      undefined, { timeout: 40000 });
    await box.waitFor();
  };
  const preview = source => page.waitForFunction(s => document.querySelector("#history[open] pre")?.textContent === s, source);

  await openStudioTool(page, "Code");
  const initial = await project();
  await load({
    code: "// Initial revision\nsilence", bpm: 132, song: { reference: { notes: "Count in" } },
    snapshots: [{ name: "Manual", code: "// manual", bpm: 129 }], favorites: ["lesson:first-loop:1"],
  });
  await write("// Revision A <b>safe</b>\nsilence");
  const a = await project();
  await load({ code: "// Revision B\nsilence", bpm: 109, song: {}, favorites: [] });
  const b = await project();
  const tools = editor.locator(".editor-tools");
  if (!(await tools.evaluate(el => el.open))) await tools.locator(":scope > summary").click();
  await tools.locator('[data-action="history"]').click();
  await preview(a.code);
  assert.equal(await dialog.locator("pre b").count(), 0, "source is previewed as plain text");
  assert.equal(await dialog.locator(".history-notes div").textContent(), "Count in");
  assert.match(await dialog.locator(".history-budget").textContent(), /32 MiB/);
  assert.match(await dialog.locator(".history-changes").textContent(), /Tempo.*notes.*Favorites.*Snapshots/);
  assert.deepEqual(await project(), b, "preview never replaces the project");
  const count = await rows.count();
  await close();
  await reload();
  await open();
  await preview(a.code);
  assert.equal(await rows.count(), count, "startup does not duplicate the latest revision");
  await dialog.locator(".history-restore").click();
  assert.deepEqual(await project(), a, "restore includes notes, snapshots and favorites");
  assert.equal(await page.locator("[data-transport-label]").textContent(), "Play");
  await page.locator("#undo-load").click();
  assert.deepEqual(await project(), b, "undo recovers the whole previous project");

  await page.evaluate(() => {
    const uuid = Crypto.prototype.randomUUID;
    Crypto.prototype.randomUUID = () => {
      Crypto.prototype.randomUUID = uuid;
      throw Error("Test capture failure");
    };
  });
  await load({ code: "// Capture unavailable\nsilence", song: {} });
  await page.locator("#undo-load").click();
  assert.deepEqual(await project(), b, "a capture failure cannot block import and undo");

  await page.evaluate(k => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === k) throw new DOMException("Test", "QuotaExceededError");
      return set.call(this, name, value);
    };
  }, key);
  const recovery = "// Recovery after quota failure\nsilence";
  await write(recovery);
  await page.locator("#save-warning").waitFor();
  await open();
  assert.match(await rows.first().textContent(), /Recovery after quota failure.*Unsaved/);
  await close();
  await reload();
  assert.deepEqual(await project(), b, "startup preserves the saved draft");
  await open();
  await preview(recovery);
  await dialog.locator(".history-restore").click();
  assert.deepEqual(await project(), { ...b, code: recovery });
  await page.locator("#undo-load").click();
  assert.deepEqual(await project(), b);

  await open();
  const titles = await rows.allTextContents();
  await close();
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      const result = add.apply(this, args);
      if (this.name === "revisions") this.transaction.abort();
      return result;
    };
  });
  await write("// Transaction failure\nsilence");
  await open();
  await dialog.locator(".history-warning").waitFor();
  assert.deepEqual(await rows.allTextContents(), titles, "failed writes retain the full previous history");
  await automatic.uncheck();
  await automatic.waitFor();
  await dialog.locator(".history-clear").click();
  await dialog.locator(".history-cancel").click();
  assert.equal(await rows.count(), titles.length);
  await dialog.locator(".history-clear").click();
  await dialog.locator(".history-delete").click();
  await automatic.waitFor();
  assert.equal(await rows.count(), 0);
  assert.equal((await project()).code, "// Transaction failure\nsilence");
  await close();
  await reload();
  await load(initial);
  await open();
  assert.equal(await automatic.isChecked(), false, "opt-out persists across restarts");
  assert.equal(await rows.count(), 0, "no startup or replacement checkpoint when disabled");
  await close();

  const indexKeys = corrupt => page.evaluate(damage => new Promise((resolve, reject) => {
    const request = indexedDB.open("strudelgedudel-history");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("revisions", damage ? "readwrite" : "readonly");
      const table = tx.objectStore("revisions");
      if (damage) {
        table.put("stale revision", "orphan");
        table.put({ enabled: "broken", rows: null }, "index");
      }
      const keys = table.getAllKeys();
      tx.oncomplete = () => { db.close(); resolve(keys.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), corrupt);
  await indexKeys(true);
  await open(true);
  assert.match(await dialog.locator(".history-changes").textContent(), /unreadable/);
  await dialog.locator(".history-clear").click();
  await dialog.locator(".history-cancel").click();
  assert.deepEqual(await indexKeys(false), ["index", "orphan"]);
  await dialog.locator(".history-clear").click();
  await dialog.locator(".history-delete").click();
  await automatic.waitFor();
  assert.equal(await automatic.isChecked(), false, "unknown preference defaults to off");
  assert.deepEqual(await indexKeys(false), ["index"], "confirmed reset removes orphaned entries");
  await automatic.check();
  await automatic.waitFor();
  await close();
  assert.deepEqual(await project(), initial);
  console.log("History passed preview, full restore, undo, quota recovery, rollback, corrupt reset and opt-out.");
}
