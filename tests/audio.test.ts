import assert from "node:assert/strict";
import test from "node:test";
import { createAudioClient } from "../src/lib/audio.ts";

test("startup and pending evaluations recover without stale playback or automatic retries", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  let receive: (event: unknown) => void;
  const sent: { type: string; code?: string; request: number }[] = [];
  const frames: HTMLIFrameElement[] = [];
  const mount = { replaceChildren(frame: HTMLIFrameElement) { frames.push(frame); } } as HTMLElement;
  Object.assign(globalThis, {
    location: { href: "atlas://studio/index.html" },
    document: {
      createElement: () => ({ setAttribute() {}, contentWindow: { postMessage: (data: typeof sent[number]) => sent.push(data) } }),
    },
    window: { addEventListener(_name: string, handler: typeof receive) { receive = handler; } },
  });
  t.after(() => {
    for (const name of ["location", "document", "window"]) Reflect.deleteProperty(globalThis, name);
  });
  let status = "", transport = "";
  const client = createAudioClient(mount, {
    muted: () => [], ready() {}, diagnostic() {}, previewError() {}, live() {}, result() {}, beforePlay() {},
    status(message) { status = message; },
    transport(playing, evaluating) { transport = playing ? "stop" : evaluating ? "cancel" : "play"; },
  });
  function emit(type: string, frame = frames.at(-1)!) {
    const channel = new URLSearchParams(new URL(frame.src).hash.slice(1)).get("channel");
    receive({ source: frame.contentWindow, data: { type, channel, playing: true, request: sent.at(-1)?.request } });
  }

  client.evaluate("first", 120, true);
  assert.equal(transport, "cancel");
  emit("error");
  assert.equal(transport, "play");
  assert.match(status, /retry/);
  emit("ready");
  assert.equal(sent.length, 0);

  client.evaluate("second", 120, true);
  assert.equal(frames.length, 2);
  client.stop();
  t.mock.timers.tick(45001);
  assert.equal(transport, "play");
  assert.match(status, /retry/);
  assert.equal(sent.length, 0);

  client.evaluate("third", 120, true);
  emit("ready", frames[1]);
  assert.equal(sent.length, 0);
  emit("ready");
  assert.deepEqual(sent.map(message => message.code), ["third"]);
  client.stop();
  emit("result", frames[2]);
  assert.equal(transport, "play");

  client.evaluate("fourth", 120, true);
  emit("ready");
  emit("ready"); // A duplicate must not cancel the evaluation watchdog.
  t.mock.timers.tick(12001);
  assert.equal(transport, "play");
  assert.match(status, /took too long/);
  emit("result", frames[3]);
  assert.equal(transport, "play");
  emit("ready");
  client.evaluate("corrected", 120, true);
  emit("result");
  t.mock.timers.tick(33);
  assert.equal(transport, "stop");
  const draws = sent.filter(message => message.type === "draw");
  assert.equal(draws.length, 2);
  assert.ok(draws.every(draw => draw.request === sent[2].request));
  client.stop();
  t.mock.timers.tick(45001);
  assert.equal(transport, "play");
  assert.deepEqual(sent.map(message => message.code ?? message.type), ["third", "fourth", "corrected", "draw", "draw", "stop"]);
});
