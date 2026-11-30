/*
 * The hut's sounds. Every one is made right here in the browser with the
 * Web Audio API (noise, filters and oscillators), so there are no audio
 * files to license or credit. A real clip can replace any of them: drop
 * `<name>.mp3` (or .ogg / .wav) into src/assets/sounds/ and it is used
 * instead.
 */

export type SoundName =
  | "creak"
  | "paper"
  | "hammer"
  | "whoosh"
  | "flicker"
  | "deal"
  | "lock"
  | "thud"
  | "scrape";

const CLIPS = import.meta.glob<string>("../assets/sounds/*.{mp3,ogg,wav}", {
  eager: true,
  query: "?url",
  import: "default",
});

function clipFor(name: SoundName): string | null {
  for (const [path, url] of Object.entries(CLIPS)) {
    const file = path.split("/").pop() ?? "";
    if (file.replace(/\.[a-z0-9]+$/, "") === name) return url;
  }
  return null;
}

let context: AudioContext | null = null;
let master: GainNode | null = null;
let drone: { gain: GainNode; filter: BiquadFilterNode } | null = null;
let muted = false;

/** Starts audio. Browsers only allow it after a click or a key. */
export function unlockSound(): void {
  if (context !== null) {
    if (context.state === "suspended") void context.resume();
    return;
  }
  const Ctor = window.AudioContext;
  if (typeof Ctor !== "function") return;
  context = new Ctor();
  master = context.createGain();
  master.gain.value = muted ? 0 : 0.7;
  master.connect(context.destination);
  startDrone(context, master);
}

export function setMuted(value: boolean): void {
  muted = value;
  if (master !== null && context !== null) {
    master.gain.setTargetAtTime(value ? 0 : 0.7, context.currentTime, 0.05);
  }
}

export function isMuted(): boolean {
  return muted;
}

/** A low hum under everything that grows as the hut gets darker. */
function startDrone(ctx: AudioContext, out: AudioNode): void {
  const gain = ctx.createGain();
  gain.gain.value = 0;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 180;
  for (const [freq, type] of [
    [43.6, "sawtooth"],
    [44.1, "sawtooth"],
    [65.4, "triangle"],
  ] as const) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    osc.connect(filter);
    osc.start();
  }
  filter.connect(gain);
  gain.connect(out);
  drone = { gain, filter };
}

/** 0 (sunny, silent) to 1 (dark, a heavy hum). */
export function setDarkness(darkness: number): void {
  if (context === null || drone === null) return;
  const t = context.currentTime;
  drone.gain.gain.setTargetAtTime(0.11 * darkness ** 1.6, t, 1.2);
  drone.filter.frequency.setTargetAtTime(140 + 320 * darkness, t, 1.2);
}

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const buffer = ctx.createBuffer(
    1,
    Math.ceil(ctx.sampleRate * seconds),
    ctx.sampleRate,
  );
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function noise(
  ctx: AudioContext,
  out: AudioNode,
  at: number,
  length: number,
  filterType: BiquadFilterType,
  freq: number,
  peak: number,
  attack = 0.005,
): BiquadFilterNode {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx, length);
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  source.start(at);
  source.stop(at + length + 0.05);
  return filter;
}

function tone(
  ctx: AudioContext,
  out: AudioNode,
  at: number,
  length: number,
  from: number,
  to: number,
  peak: number,
  type: OscillatorType = "sine",
): void {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), at + length);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain);
  gain.connect(out);
  osc.start(at);
  osc.stop(at + length + 0.05);
}

/** A door hinge: a rasping, wobbling squeal. */
function creak(ctx: AudioContext, out: AudioNode, at: number): void {
  const osc = ctx.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(190, at);
  osc.frequency.linearRampToValueAtTime(320, at + 0.5);
  osc.frequency.linearRampToValueAtTime(240, at + 1.1);
  const wobble = ctx.createOscillator();
  wobble.frequency.value = 23;
  const depth = ctx.createGain();
  depth.gain.value = 40;
  wobble.connect(depth);
  depth.connect(osc.frequency);
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 900;
  band.Q.value = 6;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.25, at + 0.08);
  gain.gain.setValueAtTime(0.25, at + 0.9);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.2);
  osc.connect(band);
  band.connect(gain);
  gain.connect(out);
  osc.start(at);
  wobble.start(at);
  osc.stop(at + 1.3);
  wobble.stop(at + 1.3);
}

const SYNTHS: Record<
  SoundName,
  (ctx: AudioContext, out: AudioNode, at: number) => void
> = {
  creak,
  paper: (ctx, out, at) => {
    const filter = noise(ctx, out, at, 0.35, "bandpass", 2600, 0.22, 0.04);
    filter.frequency.linearRampToValueAtTime(4200, at + 0.35);
  },
  deal: (ctx, out, at) => {
    noise(ctx, out, at, 0.12, "highpass", 3000, 0.25);
    noise(ctx, out, at + 0.09, 0.08, "bandpass", 1200, 0.18);
  },
  thud: (ctx, out, at) => {
    tone(ctx, out, at, 0.4, 90, 38, 0.5);
  },
  hammer: (ctx, out, at) => {
    for (const offset of [0, 0.32]) {
      tone(ctx, out, at + offset, 0.14, 420, 180, 0.35, "triangle");
      noise(ctx, out, at + offset, 0.09, "bandpass", 2400, 0.4);
    }
  },
  whoosh: (ctx, out, at) => {
    const filter = noise(ctx, out, at, 1.4, "bandpass", 300, 0.35, 0.35);
    filter.frequency.exponentialRampToValueAtTime(1600, at + 1.2);
  },
  flicker: (ctx, out, at) => {
    for (const offset of [0, 0.34]) {
      tone(ctx, out, at + offset, 0.16, 120, 118, 0.2, "square");
    }
  },
  // The TV dragged a little closer across the boards. A stand-in until
  // src/assets/sounds/scrape.mp3 is dropped in.
  scrape: (ctx, out, at) => {
    const filter = noise(ctx, out, at, 1.3, "bandpass", 220, 0.4, 0.2);
    filter.frequency.exponentialRampToValueAtTime(120, at + 1.2);
    tone(ctx, out, at + 1.15, 0.3, 80, 40, 0.35);
  },
  lock: (ctx, out, at) => {
    tone(ctx, out, at, 0.05, 2400, 1800, 0.25, "square");
    tone(ctx, out, at + 0.06, 0.08, 1600, 900, 0.25, "square");
  },
};

/** Plays a sound now (or nothing, before the first click). */
export function play(name: SoundName): void {
  if (context === null || master === null || muted) return;
  const clip = clipFor(name);
  if (clip !== null) {
    const audio = new Audio(clip);
    audio.volume = 0.7;
    void audio.play().catch(() => undefined);
    return;
  }
  SYNTHS[name](context, master, context.currentTime + 0.01);
}
