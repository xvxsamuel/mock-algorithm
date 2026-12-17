/*
 * The hut's diegetic sounds. Synthesized in the browser with Web Audio API
 * plus StereoPannerNode spatial positioning (window left = -0.55, TV right =
 * +0.50, door right = +0.65, scale right = +0.55). Drop a real clip into
 * src/assets/sounds/<name>.mp3 to override any synth.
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
  | "scrape"
  | "servo"
  | "clink"
  | "scratch"
  | "ember";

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

/** Starts audio. Browsers only allow it after a click or a key (e.g. PICK UP PHONE). */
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
  scrape: (ctx, out, at) => {
    const filter = noise(ctx, out, at, 1.3, "bandpass", 220, 0.4, 0.2);
    filter.frequency.exponentialRampToValueAtTime(120, at + 1.2);
    tone(ctx, out, at + 1.15, 0.3, 80, 40, 0.35);
  },
  lock: (ctx, out, at) => {
    tone(ctx, out, at, 0.05, 2400, 1800, 0.25, "square");
    tone(ctx, out, at + 0.06, 0.08, 1600, 900, 0.25, "square");
  },
  /** Window surveillance camera servo whir + tiny lens focus click. */
  servo: (ctx, out, at) => {
    tone(ctx, out, at, 0.24, 340, 520, 0.14, "sawtooth");
    tone(ctx, out, at + 0.24, 0.04, 1800, 1100, 0.16, "square");
  },
  /** Brass balance scale tilt clink. */
  clink: (ctx, out, at) => {
    tone(ctx, out, at, 0.28, 1680, 1640, 0.18, "sine");
    tone(ctx, out, at + 0.04, 0.22, 2420, 2390, 0.1, "triangle");
  },
  /** Wall tally mark scratched into wood. */
  scratch: (ctx, out, at) => {
    const filter = noise(ctx, out, at, 0.16, "bandpass", 3200, 0.2, 0.015);
    filter.frequency.exponentialRampToValueAtTime(1400, at + 0.15);
  },
  /** Soft dying fireplace ember pop. */
  ember: (ctx, out, at) => {
    noise(ctx, out, at, 0.06, "highpass", 2200, 0.15, 0.004);
    tone(ctx, out, at + 0.02, 0.14, 180, 75, 0.16, "sine");
  },
};

/** Plays a sound with optional stereo pan (-1 left .. +1 right). */
export function play(name: SoundName, pan = 0): void {
  if (context === null || master === null || muted) return;
  const clip = clipFor(name);
  if (clip !== null) {
    const audio = new Audio(clip);
    audio.volume = 0.7;
    void audio.play().catch(() => undefined);
    return;
  }
  let target: AudioNode = master;
  if (
    Math.abs(pan) > 0.01 &&
    typeof context.createStereoPanner === "function"
  ) {
    const panner = context.createStereoPanner();
    panner.pan.value = Math.min(Math.max(pan, -1), 1);
    panner.connect(master);
    target = panner;
  }
  SYNTHS[name](context, target, context.currentTime + 0.01);
}
