/**
 * The holiday card's sound. Several versions to choose from (SOUNDS); all
 * open on one gong as the letter appears, then stay quiet and simple.
 *
 * Recordings (public/heads-in-harmony/sound/), cut and looped by us:
 * - gong.m4a: "Gong or bell vibrant", Wikimedia Commons, public domain.
 * - bowl.m4a: "Sound recording of a hand-forged Nepalese Full Moon singing
 *   bowl (346.3 Hz, F4)", Wikimedia Commons, CC BY 4.0.
 * - koshi.m4a: "Windglockenspiel.Koshi", Wikimedia Commons, CC0.
 */

export const SOUNDS = [
  { id: "bowls", label: "Gong and singing bowls" },
  { id: "chimes", label: "Gong and wind chimes" },
  { id: "chimes-hum", label: "Wind chimes, bowls and hum" },
  { id: "musicbox", label: "Music box and gong" },
  { id: "synth", label: "Synthesised (first version)" },
] as const;
export type SoundId = (typeof SOUNDS)[number]["id"];

const PENTA = [440, 587.33, 659.26, 739.99, 880, 987.77, 1174.66];
const GONG_HZ = 73.42; // D2
const GONG_EVERY_S = 26;

// The recorded gong rings on G, so the bowl and the music box play in G pentatonic.
const BOWL_HZ = 346.3;
const G_PENTA = [293.66, 392, 440, 493.88, 587.33, 659.26];

// An original little tune for the music box (G pentatonic), one note per beat; 0 = rest.
// prettier-ignore
const TUNE = [
  587.33, 0, 493.88, 0,  659.26, 587.33, 493.88, 0,  440, 0, 392, 0,  493.88, 0, 0, 0,
  587.33, 0, 659.26, 0,  783.99, 659.26, 587.33, 0,  493.88, 440, 493.88, 0,  392, 0, 0, 0,
];
const BEAT_S = 0.72;

const SAMPLE_URL = (name: string) => `/heads-in-harmony/sound/${name}.m4a`;

export class HolidaySound {
  readonly ctx: AudioContext;
  readonly style: SoundId;
  private master: GainNode;
  private bus: GainNode;
  private timer = 0;
  private started = false;
  private nextGong = 0;
  private lastNote = -1;
  private samples: Record<string, Promise<AudioBuffer | null>> = {};
  private loops: AudioBufferSourceNode[] = [];

  constructor(style: SoundId = "bowls") {
    this.style = style;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    const ctx = this.ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(comp);

    // Everything plays into one bus: dry, plus a long, soft hall.
    this.bus = ctx.createGain();
    this.bus.connect(this.master);
    const verb = ctx.createConvolver();
    verb.buffer = this.hall(5);
    const wet = ctx.createGain();
    wet.gain.value = style === "synth" ? 0.55 : 0.3;
    this.bus.connect(verb);
    verb.connect(wet);
    wet.connect(this.master);

    // Start fetching the recordings this version needs.
    const need = style === "synth" ? [] : style === "musicbox" ? ["gong"] : style === "bowls" ? ["gong", "bowl"] : style === "chimes" ? ["gong", "koshi"] : ["gong", "koshi", "bowl"];
    for (const n of need) this.sample(n);
  }

  get running() {
    return this.started;
  }

  private sample(name: string) {
    return (this.samples[name] ??= fetch(SAMPLE_URL(name))
      .then((r) => r.arrayBuffer())
      .then((b) => this.ctx.decodeAudioData(b))
      .catch(() => null));
  }

  /** Play a recording at a time, pitch (rate), level and pan. */
  private async play(name: string, at: number, { rate = 1, gain = 1, pan = 0, loop = false } = {}) {
    const buf = await this.sample(name);
    if (!buf) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.loop = loop;
    const g = ctx.createGain();
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    const when = Math.max(at, ctx.currentTime + 0.02);
    if (loop) {
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(gain, when + 5);
      this.loops.push(src);
    } else g.gain.value = gain;
    src.connect(g);
    g.connect(p);
    p.connect(this.bus);
    src.start(when);
  }

  /** Start on a user gesture (or straight away if the browser already allows sound). */
  start() {
    if (this.started) return;
    this.started = true;
    void this.ctx.resume();
    const t = this.ctx.currentTime + 0.08;
    const s = this.style;

    if (s === "synth") {
      this.gong(t, 1);
      this.hum(t + 0.5);
      this.nextGong = t + GONG_EVERY_S;
      let next = t + 3.2;
      this.every(() => {
        const now = this.ctx.currentTime;
        while (next < now + 1) {
          this.chime(next);
          if (Math.random() < 0.3) this.chime(next + 0.45 + Math.random() * 0.4, 0.6);
          next += 2.6 + Math.random() * 2.6;
        }
        if (this.nextGong < now + 1) {
          this.gong(this.nextGong, 0.45);
          this.nextGong += GONG_EVERY_S;
        }
      });
      return;
    }

    // Every recorded version opens on the real gong.
    void this.play("gong", t, { gain: 0.9 });

    if (s === "chimes" || s === "chimes-hum") {
      void this.play("koshi", t + 1.5, { gain: s === "chimes" ? 0.75 : 0.55, loop: true });
      if (s === "chimes-hum") this.hum(t + 2);
    }

    let nextBowl = t + (s === "bowls" ? 3.5 : 9);
    let nextGong = t + (s === "chimes" ? 48 : 32);
    let beat = 0;
    let nextBeat = t + 2.6;
    this.every(() => {
      const now = this.ctx.currentTime;
      if (s === "bowls" || s === "chimes-hum") {
        while (nextBowl < now + 1) {
          this.bowl(nextBowl, s === "bowls" ? 0.55 : 0.35);
          if (s === "bowls" && Math.random() < 0.25) this.bowl(nextBowl + 0.6 + Math.random() * 0.5, 0.3);
          nextBowl += s === "bowls" ? 3.6 + Math.random() * 3.2 : 9 + Math.random() * 7;
        }
      }
      if (s === "musicbox") {
        while (nextBeat < now + 1) {
          const f = TUNE[beat % TUNE.length];
          if (f) this.tine(nextBeat, f, 0.9 + Math.random() * 0.2);
          // A soft low note at the start of each bar.
          if (beat % 4 === 0) this.tine(nextBeat, beat % 8 === 0 ? 196 : 146.83, 0.5);
          beat++;
          nextBeat += BEAT_S;
        }
      }
      if (nextGong < now + 1) {
        void this.play("gong", nextGong, { gain: 0.45 });
        nextGong += s === "chimes" ? 48 : 32;
      }
    });
  }

  private every(fn: () => void) {
    fn();
    this.timer = window.setInterval(fn, 250);
  }

  /** One strike of the recorded bowl, retuned to a note of G pentatonic. */
  private bowl(at: number, gain: number) {
    let i = Math.floor(Math.random() * G_PENTA.length);
    if (i === this.lastNote) i = (i + 2) % G_PENTA.length;
    this.lastNote = i;
    void this.play("bowl", at, { rate: G_PENTA[i] / BOWL_HZ, gain: gain * (0.8 + Math.random() * 0.4), pan: Math.random() * 1.2 - 0.6 });
  }

  /** A music-box tine: a bright pluck with a short, sweet ring. */
  private tine(at: number, f: number, vel: number) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.07 * vel;
    out.connect(this.bus);
    const parts: [number, number, number][] = [
      [1, 1, 2.2],
      [2, 0.18, 0.9],
      [5.4, 0.22, 0.25],
      [8.9, 0.08, 0.12],
    ];
    for (const [ratio, amp, decay] of parts) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f * ratio;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(amp, at + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
      o.connect(g);
      g.connect(out);
      o.start(at);
      o.stop(at + decay + 0.05);
    }
  }

  setMuted(muted: boolean) {
    const g = this.master.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(muted ? 0 : 0.9, now + 0.4);
  }

  dispose() {
    window.clearInterval(this.timer);
    for (const l of this.loops) {
      try {
        l.stop();
      } catch {}
    }
    void this.ctx.close().catch(() => {});
  }

  /** A struck gong: inharmonic partials that bloom and fade slowly, with a soft mallet. */
  private gong(at: number, vel: number) {
    const ctx = this.ctx;
    const partials: [number, number, number, number][] = [
      // ratio, level, decay (s), attack (s): the upper partials swell a little after the strike.
      [1, 1, 11, 0.02],
      [1.52, 0.55, 8, 0.05],
      [2.01, 0.6, 7, 0.08],
      [2.47, 0.35, 6, 0.3],
      [2.94, 0.3, 5, 0.5],
      [3.56, 0.22, 4.2, 0.7],
      [4.21, 0.16, 3.6, 0.8],
      [5.03, 0.1, 3, 0.9],
    ];
    const out = ctx.createGain();
    out.gain.value = 0.16 * vel;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(900 + 1600 * vel, at);
    lp.frequency.exponentialRampToValueAtTime(500, at + 6);
    out.connect(lp);
    lp.connect(this.bus);
    for (const [ratio, level, decay, attack] of partials) {
      for (const detune of [-0.35, 0.35]) {
        const o = ctx.createOscillator();
        o.type = "sine";
        const f = GONG_HZ * ratio + detune;
        o.frequency.setValueAtTime(f * 1.006, at);
        o.frequency.exponentialRampToValueAtTime(f, at + 1.5);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(level * 0.5, at + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
        o.connect(g);
        g.connect(out);
        o.start(at);
        o.stop(at + attack + decay + 0.1);
      }
    }
    // The mallet: a short, low thump of noise.
    const n = ctx.createBufferSource();
    n.buffer = this.noise(0.2);
    const nf = ctx.createBiquadFilter();
    nf.type = "lowpass";
    nf.frequency.value = 260;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.5 * vel, at);
    ng.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
    n.connect(nf);
    nf.connect(ng);
    ng.connect(out);
    n.start(at);
  }

  /** A small singing-bowl chime on one note of the pentatonic scale. */
  private chime(at: number, vel = 1) {
    const ctx = this.ctx;
    let i = Math.floor(Math.random() * PENTA.length);
    if (i === this.lastNote) i = (i + 2) % PENTA.length;
    this.lastNote = i;
    const f0 = PENTA[i];
    const level = (0.05 + Math.random() * 0.03) * vel;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.2 - 0.6;
    pan.connect(this.bus);
    const parts: [number, number, number][] = [
      [1, 1, 6],
      [2.76, 0.3, 2.6],
      [5.4, 0.1, 1.1],
    ];
    for (const [ratio, amp, decay] of parts) {
      for (const beat of [0, 0.6]) {
        const o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.value = f0 * ratio + beat;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(level * amp * 0.5, at + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
        o.connect(g);
        g.connect(pan);
        o.start(at);
        o.stop(at + decay + 0.05);
      }
    }
  }

  /** A low, warm hum (D and A) that breathes slowly under everything. */
  private hum(at: number) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.03, at + 6);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 420;
    lp.connect(g);
    g.connect(this.bus);
    for (const f of [146.83, 220, 293.66]) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = f > 250 ? 0.4 : 1;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + Math.random() * 0.06;
      const depth = ctx.createGain();
      depth.gain.value = og.gain.value * 0.45;
      lfo.connect(depth);
      depth.connect(og.gain);
      o.connect(og);
      og.connect(lp);
      o.start(at);
      lfo.start(at);
    }
  }

  private noise(seconds: number) {
    const len = Math.round(this.ctx.sampleRate * seconds);
    const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  /** A generated hall: stereo noise that dies away, darker as it fades. */
  private hall(seconds: number) {
    const rate = this.ctx.sampleRate;
    const len = Math.round(rate * seconds);
    const b = this.ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let prev = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // A one-pole low-pass that closes over time darkens the tail.
        const k = 0.6 - 0.5 * t;
        prev = prev + k * (Math.random() * 2 - 1 - prev);
        d[i] = prev * Math.pow(1 - t, 2.4);
      }
    }
    return b;
  }
}

/**
 * iPhones mute Web Audio when the ring/silent switch is on silent. Playing a
 * silent <audio> loop from the tap, and asking for a "playback" audio session
 * where Safari supports it, moves the page into the media channel.
 */
let silentLoop: HTMLAudioElement | null = null;
export function unlockAudioOutput() {
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = "playback";
  } catch {}
  if (silentLoop) return;
  const n = 800;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + n, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, "data"); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  const a = new Audio(URL.createObjectURL(new Blob([buf], { type: "audio/wav" })));
  a.loop = true;
  a.setAttribute("playsinline", "");
  a.play().catch(() => {});
  silentLoop = a;
}
