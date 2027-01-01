import {
  bindControllerInput, controllerActions, defaultControllerBindings, midiButton, normalizeControllerBindings,
  readX1Controls, type ControllerAction, type ControllerBinding, type ControllerInput, type ControllerSource,
} from "../lib/controllers";

const sources = { pad: "Gamepad", midi: "MIDI", x1: "X1 USB" } as const;
const sourceKeys = Object.keys(sources) as ControllerSource[];
const actions = Object.keys(controllerActions) as ControllerAction[];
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

  // A continuous binding consumes CC changes on either side of the button
  // threshold. Never send a sample while learning or in a background window.
  function continuous(input: ControllerInput, value: number) {
    if (learning && learning !== "takeControl") return false;
    if (learning !== "takeControl" && !bindings.some(b => b.key === input.key && b.action === "takeControl")) return false;
    if (!document.hasFocus() || document.visibilityState !== "visible") return true;
    const labelChanged = lastInput !== input.label;
    lastInput = input.label;
    if (learning) {
      bindings = bindControllerInput(bindings, learning, input);
      learning = undefined;
      persist(bindings);
      changed();
    } else {
      run("takeControl", value);
      if (labelChanged) changed();
    }
    return true;
  }
  function receive(input: ControllerInput) {
    if (learning === "takeControl") return;
    lastInput = input.label;
    if (document.hasFocus() && document.visibilityState === "visible") {
      if (learning) {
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
      previousPads = next;
      const message = pads.map(pad => pad.id).join(", ") || "Press a gamepad button";
      if (message !== state.pad.message) { state.pad.message = message; changed(); }
      padFrame = requestAnimationFrame(scanPads);
    } catch {
      Object.assign(state.pad, { enabled: false, message: "Gamepad access is unavailable" });
      changed();
    }
  }

  const midiHandlers = new Map<MIDIInput, (event: MIDIMessageEvent) => void>();
  function syncMidiPorts() {
    const inputs = new Set(Array.from(midiAccess?.inputs.values() ?? []).filter(port => port.state === "connected"));
    for (const [port, handler] of midiHandlers) if (!inputs.has(port)) {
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
        state.pad.message = "Off";
        changed();
      }
    },
    learn(action: ControllerAction) {
      learning = learning === action ? undefined : action;
      changed();
    },
    clear(action: ControllerAction) {
      bindings = bindings.filter(b => b.action !== action);
      if (learning === action) learning = undefined;
      persist(bindings);
      changed();
    },
    reset() {
      bindings = defaultControllerBindings.slice();
      learning = undefined;
      persist(bindings);
      changed();
    },
    paint(root: HTMLElement) {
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
    </div>`).join("")}</div>
    <button data-action="reset-controllers">Reset assignments</button>
    <details><summary>Connect a Traktor controller</summary>
      <p>Use MIDI mode for an F1 or a MIDI-enabled X1. F1: Shift + Browse. X1 Mk1: Shift + Hotcue. For a Mk1 using WinUSB, choose X1 USB.</p>
      <a href="https://support.native-instruments.com/support/solutions/articles/69000880031-native-instruments-switching-your-controller-to-midi-mode" target="_blank" rel="noreferrer">MIDI mode by model ↗</a>
    </details>
  </div>`;
}
