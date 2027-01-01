import {
  bindControllerInput, controllerActions, defaultControllerBindings, midiButton, normalizeControllerBindings,
  calibrateSlider, fullRange, sliderPosition, type CalibrationEdit,
  readX1Controls, type ControllerAction, type ControllerBinding, type ControllerInput, type ControllerSource,
} from "../lib/controllers";
import "./controllers.css";

const sources = { pad: "Gamepad", midi: "MIDI", x1: "X1 USB" } as const;
const sourceKeys = Object.keys(sources) as ControllerSource[];
const actions = Object.keys(controllerActions) as ControllerAction[];
const sliderSources = ["pad", "midi"] as const;
const buttonNames = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "L stick", "R stick", "Up", "Down", "Left", "Right"];

// The pinned TypeScript DOM includes MIDI and gamepad, but lacks WebUSB types.
type X1Device = {
  configuration: { configurationValue: number } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(value: number): Promise<void>;
  claimInterface(value: number): Promise<void>;
  transferIn(endpoint: number, length: number): Promise<{ status: string; data?: DataView }>;
};
type USBHost = { requestDevice(options: { filters: { vendorId: number; productId: number }[] }): Promise<X1Device> };

function sliderCalibration() {
  return `<details class="controller-calibration" hidden>
    <summary>Calibrate slider</summary>
    ${sliderSources.map(source => `<div data-controller-range="${source}" role="group" hidden>
      <div class="controller-limits-name"><strong data-slider-name></strong><span data-slider-range title="Input range"></span></div>
      <div class="controller-signal">Raw <b data-slider-raw>—</b> → <b data-slider-mapped>—</b>
        <meter min="0" max="1" value="0" aria-label="Mapped slider position"></meter>
      </div>
      <div class="controller-limits">
        <button data-calibrate="low">Set low</button>
        <button data-calibrate="high">Set high</button>
        <button data-calibrate="reverse" aria-pressed="false">Reverse</button>
        <button data-calibrate="reset">Reset</button>
      </div>
    </div>`).join("")}
  </details>`;
}

function rawLabel(key: string, value: number) {
  return key.startsWith("midi:") ? String(Math.round(value * 127)) : String(+value.toFixed(3));
}

function paintSample(row: HTMLElement, binding: ControllerBinding, raw?: number) {
  const { low, high } = binding.calibration ?? fullRange;
  const mapped = raw === undefined ? undefined : sliderPosition(raw, binding.calibration);
  row.querySelector("[data-slider-raw]")!.textContent = raw === undefined ? "—" : rawLabel(binding.key, raw);
  row.querySelector("[data-slider-mapped]")!.textContent = mapped === undefined ? "—" : Math.round(mapped * 100) + "%";
  row.querySelector("meter")!.value = mapped ?? 0;
  row.querySelector<HTMLButtonElement>('[data-calibrate="low"]')!.disabled = raw === undefined || raw >= high;
  row.querySelector<HTMLButtonElement>('[data-calibrate="high"]')!.disabled = raw === undefined || raw <= low;
}

export function createControllers(
  saved: unknown, persist: (bindings: ControllerBinding[]) => void, changed: () => void,
  run: (action: ControllerAction, value?: number) => void,
) {
  let bindings = normalizeControllerBindings(saved);
  let learning: ControllerAction | undefined;
  let lastInput = "";
  let padFrame = 0;
  let midiAccess: MIDIAccess | undefined;
  let x1Device: X1Device | undefined;
  const state = {
    pad: { enabled: false, pending: false, message: "Off" },
    midi: { enabled: false, pending: false, message: "Off" },
    x1: { enabled: false, pending: false, message: "Off" },
  };

  // Only calibration belongs in the saved bindings. A sample is valid for this connection alone.
  const samples = new Map<string, number>();
  function forget(prefix: string) {
    for (const key of samples.keys()) if (key.startsWith(prefix)) samples.delete(key);
  }
  function paintCalibration(panel: HTMLDetailsElement) {
    let active = false;
    for (const source of sliderSources) {
      const row = panel.querySelector<HTMLElement>(`[data-controller-range="${source}"]`)!;
      const binding = bindings.find(b => b.action === "takeControl" && b.key.startsWith(source + ":"));
      row.hidden = !binding;
      if (!binding) continue;
      active = true;
      const { key, label } = binding;
      const range = binding.calibration ?? fullRange;
      row.setAttribute("aria-label", label);
      row.querySelector("[data-slider-name]")!.textContent = label;
      row.querySelector("[data-slider-range]")!.textContent = rawLabel(key, range.low) + "–" + rawLabel(key, range.high);
      for (const button of row.querySelectorAll<HTMLButtonElement>("[data-calibrate]")) {
        const edit = button.dataset.calibrate as CalibrationEdit;
        if (edit === "low" || edit === "high") {
          button.title = "Move the control, then set the " + edit + " end";
        } else if (edit === "reverse") button.setAttribute("aria-pressed", String(range.reverse));
        else button.disabled = !binding.calibration;
        button.onclick = () => {
          const next = calibrateSlider(bindings, key, edit, samples.get(key));
          if (next === bindings) return;
          bindings = next;
          persist(bindings);
          changed();
        };
      }
      paintSample(row, binding, samples.get(key));
    }
    panel.hidden = !active;
  }

  // A continuous binding consumes CC changes on either side of the button
  // threshold. Never send a sample while learning or in a background window.
  function continuous(input: ControllerInput, value: number) {
    if (learning && learning !== "takeControl") return false;
    const binding = bindings.find(b => b.key === input.key && b.action === "takeControl");
    if (!learning && !binding) return false;
    if (!document.hasFocus() || document.visibilityState !== "visible") return true;
    if (!Number.isFinite(value) || value < 0 || value > 1) return true;
    const source = input.key.startsWith("midi:") ? "midi" : "pad";
    if (learning) forget(source + ":");
    samples.set(input.key, value);
    const labelChanged = lastInput !== input.label;
    lastInput = input.label;
    if (learning) {
      bindings = bindControllerInput(bindings, learning, input);
      learning = undefined;
      persist(bindings);
      changed();
    } else if (binding) {
      run("takeControl", sliderPosition(value, binding.calibration));
      if (labelChanged) changed();
      // Avoid repainting the full bindings table or its live region on every CC or trigger movement.
      else for (const row of document.querySelectorAll<HTMLElement>(
        `.controller-calibration[open] [data-controller-range="${source}"]`)) paintSample(row, binding, value);
    }
    return true;
  }
  function receive(input: ControllerInput) {
    if (learning === "takeControl") return;
    lastInput = input.label;
    if (document.hasFocus() && document.visibilityState === "visible") {
      if (learning) {
        samples.delete(input.key);
        bindings = bindControllerInput(bindings, learning, input);
        learning = undefined;
        persist(bindings);
      } else {
        const command = bindings.find(b => b.key === input.key)?.action;
        if (command) run(command);
      }
    }
    changed();
  }

  type Pad = { id: string; buttons: boolean[]; triggers: number[] };
  let previousPads = new Map<number, Pad>();
  function scanPads() {
    if (!state.pad.enabled) return;
    try {
      const pads = navigator.getGamepads().filter(p => p !== null);
      const next = new Map<number, Pad>();
      for (const pad of pads) {
        const standard = pad.mapping === "standard";
        const buttons = pad.buttons.map(b => b.pressed);
        const triggers = standard ? [pad.buttons[6]?.value, pad.buttons[7]?.value] : [];
        const old = previousPads.get(pad.index);
        if (old?.id === pad.id) buttons.forEach((pressed, index) => {
          const trigger = standard && (index === 6 || index === 7) && Number.isFinite(triggers[index - 6]);
          const moved = trigger && triggers[index - 6] !== old.triggers[index - 6];
          if (!moved && (!pressed || old.buttons[index])) return;
          const input = {
            key: `pad:${standard ? "standard" : pad.id.slice(0, 160)}:${index}`,
            label: standard && buttonNames[index] ? "Gamepad " + buttonNames[index] : `${pad.id} · Button ${index + 1}`,
          };
          if (moved && continuous(input, triggers[index - 6])) return;
          if (pressed && !old.buttons[index]) receive(input);
        });
        next.set(pad.index, { id: pad.id, buttons, triggers });
      }
      for (const [index, pad] of previousPads) if (next.get(index)?.id !== pad.id) forget("pad:");
      previousPads = next;
      const message = pads.map(pad => pad.id).join(", ") || "Press a gamepad button";
      if (message !== state.pad.message) { state.pad.message = message; changed(); }
      padFrame = requestAnimationFrame(scanPads);
    } catch {
      forget("pad:");
      Object.assign(state.pad, { enabled: false, message: "Gamepad access is unavailable" });
      changed();
    }
  }

  const midiHandlers = new Map<MIDIInput, (event: MIDIMessageEvent) => void>();
  function syncMidiPorts() {
    const inputs = new Set(Array.from(midiAccess?.inputs.values() ?? []).filter(port => port.state === "connected"));
    for (const [port, handler] of midiHandlers) if (!inputs.has(port)) {
      forget("midi:" + port.id.slice(0, 145) + ":");
      port.removeEventListener("midimessage", handler);
      midiHandlers.delete(port);
      void port.close().catch(() => {});
    }
    for (const port of inputs) if (!midiHandlers.has(port)) {
      const down = new Set<string>();
      const handler = ({ data }: MIDIMessageEvent) => {
        const signal = midiButton(data ?? undefined);
        if (!signal) return;
        const { kind, channel, number, pressed } = signal;
        const key = `midi:${port.id.slice(0, 145)}:${kind}:${channel}:${number}`;
        const input = { key, label: `${port.name ?? "MIDI"} · ${kind} ${number} · Ch ${channel}` };
        if (kind === "CC" && continuous(input, data![2] / 127)) { down.delete(key); return; }
        if (pressed && !down.has(key)) receive(input);
        if (pressed) down.add(key); else down.delete(key);
      };
      midiHandlers.set(port, handler);
      port.addEventListener("midimessage", handler);
      void port.open().catch(() => {
        if (!midiHandlers.has(port)) return;
        state.midi.message = "Cannot open " + (port.name || "MIDI input");
        changed();
      });
    }
    state.midi.message = !midiAccess ? "Off" :
      [...inputs].map(port => port.name || "MIDI input").join(", ") || "No MIDI inputs detected";
    changed();
  }

  async function toggleMidi() {
    if (midiAccess) {
      midiAccess.removeEventListener("statechange", syncMidiPorts);
      midiAccess = undefined;
      state.midi.enabled = false;
      syncMidiPorts();
      return;
    }
    if (state.midi.pending) return;
    Object.assign(state.midi, { pending: true, message: "Connecting…" });
    changed();
    try {
      midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      midiAccess.addEventListener("statechange", syncMidiPorts);
      state.midi.enabled = true;
      syncMidiPorts();
    } catch (error) {
      state.midi.message = "MIDI access failed · " + (error as Error).message;
    } finally { state.midi.pending = false; changed(); }
  }

  async function disconnectX1(message: string) {
    const device = x1Device;
    x1Device = undefined;
    Object.assign(state.x1, { enabled: false, pending: !!device, message });
    changed();
    try { await device?.close(); } catch { /* The device may be unplugged. */ }
    state.x1.pending = false;
    changed();
  }

  async function readX1(device: X1Device) {
    const decode = readX1Controls();
    try {
      while (x1Device === device) {
        const result = await device.transferIn(4, 24);
        if (x1Device !== device) return;
        if (result.status !== "ok") throw new Error("USB read " + result.status);
        if (result.data) for (const input of decode(result.data)) receive(input);
      }
    } catch (error) {
      if (x1Device === device) await disconnectX1("X1 connection lost · " + (error as Error).message);
    }
  }
  async function toggleX1() {
    if (state.x1.pending) return;
    if (x1Device) { await disconnectX1("Off"); return; }
    const usb = (navigator as Navigator & { usb?: USBHost }).usb;
    if (!usb) {
      state.x1.message = "USB access is unavailable";
      changed();
      return;
    }
    let device: X1Device | undefined;
    Object.assign(state.x1, { pending: true, message: "Connecting…" });
    changed();
    try {
      device = await usb.requestDevice({ filters: [{ vendorId: 0x17cc, productId: 0x2305 }] });
      await device.open();
      if (device.configuration?.configurationValue !== 1) await device.selectConfiguration(1);
      await device.claimInterface(0);
      x1Device = device;
      Object.assign(state.x1, { enabled: true, message: "Traktor Kontrol X1 Mk1" });
      void readX1(device);
    } catch (error) {
      try { await device?.close(); } catch { /* The device may be unplugged. */ }
      state.x1.message = (error as Error).name === "NotFoundError" ? "No X1 Mk1 selected"
        : (error as Error).message.includes("claim interface")
          ? "X1 could not be opened. Close other X1 apps and retry."
          : "X1 connection failed · " + (error as Error).message;
    } finally { state.x1.pending = false; changed(); }
  }

  return {
    async toggle(source: ControllerSource) {
      if (source === "midi") { await toggleMidi(); return; }
      if (source === "x1") { await toggleX1(); return; }
      state.pad.enabled = !state.pad.enabled;
      if (state.pad.enabled) scanPads();
      else {
        cancelAnimationFrame(padFrame);
        previousPads.clear();
        forget("pad:");
        state.pad.message = "Off";
        changed();
      }
    },
    learn(action: ControllerAction) {
      learning = learning === action ? undefined : action;
      changed();
    },
    clear(action: ControllerAction) {
      if (action === "takeControl") samples.clear();
      bindings = bindings.filter(b => b.action !== action);
      if (learning === action) learning = undefined;
      persist(bindings);
      changed();
    },
    reset() {
      samples.clear();
      bindings = defaultControllerBindings.slice();
      learning = undefined;
      persist(bindings);
      changed();
    },
    paint(root: HTMLElement) {
      const panel = root.querySelector<HTMLDetailsElement>(".controller-calibration")!;
      panel.ontoggle = () => { if (panel.open) paintCalibration(panel); };
      paintCalibration(panel);
      for (const source of sourceKeys) {
        const button = root.querySelector<HTMLButtonElement>(`[data-controller-source="${source}"]`)!;
        button.disabled = state[source].pending;
        button.setAttribute("aria-pressed", String(state[source].enabled));
        root.querySelector(`[data-device-status="${source}"]`)!.textContent = state[source].message;
      }
      for (const action of actions) {
        root.querySelector(`[data-binding-for="${action}"]`)!.textContent =
          bindings.filter(b => b.action === action).map(b => b.label).join(" · ") || "Unassigned";
        const button = root.querySelector(`[data-learn-controller="${action}"]`)!;
        button.textContent = learning === action ? "Cancel" : "Learn";
        button.setAttribute("aria-pressed", String(learning === action));
      }
      root.querySelector("[data-controller-input]")!.textContent = learning === "takeControl" ? "Move a MIDI knob or gamepad trigger" : learning ? "Press the control to assign" : lastInput || "No input received";
    },
  };
}

export function controllersView() {
  return `<div class="controller-panel">
    <div class="controller-sources">${sourceKeys.map(source =>
      `<button data-action="toggle-controller" data-controller-source="${source}" aria-pressed="false">${sources[source]}</button>
      <span data-device-status="${source}">Off</span>`).join("")}</div>
    <p class="controller-monitor">Last input <strong data-controller-input aria-live="polite"></strong></p>
    <div class="controller-bindings">${actions.map(action => `<div class="controller-binding">
      <div><strong>${controllerActions[action]}</strong><span data-binding-for="${action}"></span></div>
      <button data-action="learn-controller" data-learn-controller="${action}" aria-pressed="false" aria-label="Learn ${controllerActions[action]}">Learn</button>
      <button data-action="clear-controller" data-clear-controller="${action}" aria-label="Clear ${controllerActions[action]}">Clear</button>
      ${action === "takeControl" ? sliderCalibration() : ""}
    </div>`).join("")}</div>
    <button data-action="reset-controllers">Reset assignments</button>
    <details><summary>Connect a Traktor controller</summary>
      <p>Use MIDI mode for an F1 or a MIDI-enabled X1. F1: Shift + Browse. X1 Mk1: Shift + Hotcue. For a Mk1 using WinUSB, choose X1 USB.</p>
      <a href="https://support.native-instruments.com/support/solutions/articles/69000880031-native-instruments-switching-your-controller-to-midi-mode" target="_blank" rel="noreferrer">MIDI mode by model ↗</a>
    </details>
  </div>`;
}
