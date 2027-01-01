export const controllerActions = {
  play: "Play / stop",
  record: "Record / finish take",
  takeControl: "Take slider",
  takeMute: "Mute selected part",
  takeSolo: "Solo selected part",
  stop: "Stop",
  apply: "Apply edits",
  slower: "BPM −1",
  faster: "BPM +1",
  previousSection: "Previous section",
  nextSection: "Next section",
  resumeSong: "Cancel jump / return",
} as const;
export type ControllerAction = keyof typeof controllerActions;
export type ControllerInput = { key: string; label: string };
export type SliderCalibration = { low: number; high: number; reverse: boolean };
export type ControllerBinding = ControllerInput & { action: ControllerAction; calibration?: SliderCalibration };
export type ControllerSource = "pad" | "midi" | "x1";

export const fullRange: Readonly<SliderCalibration> = { low: 0, high: 1, reverse: false };

function readCalibration(value: unknown): SliderCalibration | undefined {
  if (!value || typeof value !== "object") return;
  const { low, high, reverse } = value as SliderCalibration;
  if (!Number.isFinite(low) || !Number.isFinite(high) || low < 0 || high > 1 || low >= high ||
      typeof reverse !== "boolean" || (low === 0 && high === 1 && !reverse)) return;
  return { low, high, reverse };
}

/** CC bytes are divided by 127 at the input boundary. Triggers already use 0–1. */
export function sliderPosition(raw: number, { low, high, reverse } = fullRange) {
  const value = Math.max(0, Math.min(1, (raw - low) / (high - low)));
  return reverse ? 1 - value : value;
}

export type CalibrationEdit = "low" | "high" | "reverse" | "reset";
export function calibrateSlider(bindings: ControllerBinding[], key: string, edit: CalibrationEdit, raw?: number) {
  const binding = bindings.find(b => b.key === key && b.action === "takeControl");
  if (!binding) return bindings;
  const next = { ...(binding.calibration ?? fullRange) };
  if (edit === "reverse") next.reverse = !next.reverse;
  else if (edit !== "reset") {
    if (raw === undefined || !Number.isFinite(raw) || raw < 0 || raw > 1) return bindings;
    next[edit] = raw;
    if (next.low >= next.high) return bindings;
  }
  const updated = { ...binding };
  const range = edit !== "reset" && readCalibration(next);
  if (range) updated.calibration = range;
  else delete updated.calibration;
  return bindings.map(b => b === binding ? updated : b);
}

export const defaultControllerBindings: ControllerBinding[] = [
  { action: "play", key: "pad:standard:0", label: "Gamepad A" },
  { action: "takeMute", key: "pad:standard:12", label: "Gamepad D-pad up" },
  { action: "takeSolo", key: "pad:standard:13", label: "Gamepad D-pad down" },
  { action: "takeControl", key: "pad:standard:7", label: "Gamepad RT" },
  { action: "record", key: "pad:standard:8", label: "Gamepad View" },
  { action: "record", key: "x1:Left Play", label: "X1 Left Play" },
  { action: "stop", key: "pad:standard:1", label: "Gamepad B" },
  { action: "apply", key: "pad:standard:2", label: "Gamepad X" },
  { action: "slower", key: "pad:standard:4", label: "Gamepad LB" },
  { action: "faster", key: "pad:standard:5", label: "Gamepad RB" },
  { action: "previousSection", key: "pad:standard:14", label: "Gamepad D-pad left" },
  { action: "nextSection", key: "pad:standard:15", label: "Gamepad D-pad right" },
  { action: "resumeSong", key: "pad:standard:3", label: "Gamepad Y" },
  { action: "previousSection", key: "x1:Left Browse −", label: "X1 Left Browse −" },
  { action: "nextSection", key: "x1:Left Browse +", label: "X1 Left Browse +" },
  { action: "resumeSong", key: "x1:Left Browse", label: "X1 Left Browse" },
  { action: "play", key: "x1:Right Play", label: "X1 Right Play" },
  { action: "stop", key: "x1:Right Cue", label: "X1 Right Cue" },
  { action: "apply", key: "x1:Right Sync", label: "X1 Right Sync" },
  { action: "slower", key: "x1:Right Browse −", label: "X1 Right Browse −" },
  { action: "faster", key: "x1:Right Browse +", label: "X1 Right Browse +" },
];

export function normalizeControllerBindings(value: unknown): ControllerBinding[] {
  if (!Array.isArray(value)) return defaultControllerBindings.slice();
  const keys = new Set<string>();
  const bindings: ControllerBinding[] = [];
  for (const binding of value.slice(0, 60)) {
    if (!binding || typeof binding.key !== "string" || keys.has(binding.key) ||
        !/^(?:pad|midi|x1):.{1,219}$/.test(binding.key) || typeof binding.label !== "string" ||
        typeof binding.action !== "string" || !Object.hasOwn(controllerActions, binding.action)) continue;
    keys.add(binding.key);
    const item: ControllerBinding = { key: binding.key, label: binding.label.slice(0, 160), action: binding.action };
    const range = item.action === "takeControl" && readCalibration(binding.calibration);
    if (range) item.calibration = range;
    bindings.push(item);
  }
  return bindings;
}

export function bindControllerInput(bindings: ControllerBinding[], action: ControllerAction, input: ControllerInput) {
  const source = input.key.split(":", 1)[0] + ":";
  const next: ControllerBinding = { key: input.key, label: input.label, action };
  const range = bindings.find(b => b.key === input.key && b.action === action)?.calibration;
  if (action === "takeControl" && range) next.calibration = range;
  return [...bindings.filter(b => b.key !== input.key && (b.action !== action || !b.key.startsWith(source))),
    next];
}

export function midiButton(data: Uint8Array | undefined) {
  if (!data || data.length !== 3) return;
  const [status, number, value] = data;
  const type = status >> 4;
  if (number > 127 || value > 127 || (type !== 8 && type !== 9 && type !== 11)) return;
  return {
    kind: type === 11 ? "CC" : "Note",
    channel: (status & 15) + 1,
    number,
    pressed: type === 9 ? value > 0 : type === 11 && value >= 64,
  };
}

const x1Buttons = [
  ["Left Play", "Left Cue", "Left Beat +", "Left Out"],
  ["Left FX 2", "Left FX 1", "", "", "Right In", "Right Beat −", "Right Cup", "Right Sync"],
  ["Right Play", "Right Cue", "Right Beat +", "Right Out", "Left In", "Left Beat −", "Left Cup", "Left Sync"],
  ["Left Browse", "Right Browse", "Left Loop", "Right Loop", "FX 1 On", "FX 1 Button 1", "FX 1 Button 2", "FX 1 Button 3"],
  ["FX 2 On", "FX 2 Button 1", "FX 2 Button 2", "FX 2 Button 3", "Shift", "Right FX 2", "Right FX 1", "Hotcue"],
];
const x1Encoders = ["Left Browse", "Right Browse", "Left Loop", "Right Loop"];

/** X1 Mk1 has 24-byte input reports. Only bits 0–1 of the flags announce button/encoder data. */
export function readX1Controls() {
  let previous: DataView | undefined;
  return (data: DataView): ControllerInput[] => {
    if (data.byteLength !== 24 || !(data.getUint8(0) & 3)) return [];
    const before = previous;
    previous = data;
    if (!before) return [];
    const events: ControllerInput[] = [];
    const add = (name: string) => events.push({ key: "x1:" + name, label: "X1 " + name });
    for (const [index, names] of x1Buttons.entries()) {
      const pressed = data.getUint8(index + 1) & ~before.getUint8(index + 1);
      names.forEach((name, bit) => { if (name && (pressed & (1 << bit))) add(name); });
    }
    x1Encoders.forEach((name, index) => {
      const byte = 7 + (index >> 1), shift = 4 * (index % 2);
      const movement = (((data.getUint8(byte) >> shift) - (before.getUint8(byte) >> shift) + 8) & 15) - 8;
      if (movement) add(name + (movement > 0 ? " +" : " −"));
    });
    return events;
  };
}
