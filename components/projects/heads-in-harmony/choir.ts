/**
 * Heads in Harmony: the choir engine.
 *
 * Six parts, synthesised live with the Web Audio API (no samples). Every part
 * runs off one clock and one 8-bar progression in D major, so any mix of heads
 * harmonises. Sung parts are formant voices: two detuned saws with vibrato,
 * filtered through three vowel formants. Beatbox and bells are shaped noise.
 *
 *   Apollo  — lead melody ("loo", "lah")
 *   Ceres   — three-part "ooh-wah" pad (barbershop close harmony)
 *   Mercury — beatbox (kick "b", snare "k", hats "ts")
 *   Minerva — ancient chant: an "Om" drone on D and A with an overtone whistle
 *   Bacchus — barbershop bass ("bom bom ba-dom")
 *   Diana   — sleigh bells and star-bright glockenspiel
 */

export const BPM = 80;
export const STEPS_PER_BAR = 16;
export const BARS = 8;
export const LOOP_STEPS = STEPS_PER_BAR * BARS;
const STEP = 60 / BPM / 4;

export type PartId = "apollo" | "ceres" | "mercury" | "minerva" | "bacchus" | "diana";
export const PART_IDS: PartId[] = ["apollo", "ceres", "mercury", "minerva", "bacchus", "diana"];

export type Syllable = { time: number; part: PartId; text: string };

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// ---------------------------------------------------------------------------
// The song
// ---------------------------------------------------------------------------

// Chord per bar. Each lists bass root (MIDI) and Ceres' three-note voicing;
// bar 4 moves from sus4 to dominant at its midpoint.
type Chord = { root: number; pad: number[]; pad2?: number[] };
const CHORDS: Chord[] = [
  { root: 38, pad: [62, 66, 69] }, // D
  { root: 47, pad: [62, 66, 71] }, // Bm7
  { root: 43, pad: [62, 66, 71] }, // Gmaj7
  { root: 45, pad: [62, 64, 69], pad2: [61, 64, 67] }, // A7sus4 → A7
  { root: 42, pad: [62, 66, 69] }, // D/F#
  { root: 40, pad: [62, 67, 71] }, // Em7
  { root: 43, pad: [64, 67, 71] }, // G6
  { root: 45, pad: [61, 64, 67] }, // A7
];

// Chords by name, for following Apollo's choir takes. Pitch classes, root first.
const CHORD_TONES: Record<string, number[]> = {
  D: [2, 6, 9], Dmaj7: [2, 6, 9, 1], D6: [2, 6, 9, 11],
  Em: [4, 7, 11], Em7: [4, 7, 11, 2],
  "F#m": [6, 9, 1], "F#m7": [6, 9, 1, 4],
  G: [7, 11, 2], Gmaj7: [7, 11, 2, 6], G6: [7, 11, 2, 4],
  A: [9, 1, 4], A7: [9, 1, 4, 7], Asus4: [9, 2, 4],
  Bm: [11, 2, 6], Bm7: [11, 2, 6, 9],
};

/** Bass root in C2–B2, and a close three-note voicing for Ceres in C#4–C5. */
function chordFromName(name: string): Chord {
  const tones = CHORD_TONES[name] ?? CHORD_TONES.D;
  const root = 36 + tones[0];
  // Colour tones first (3rd, 7th/6th), then the 5th, then the root.
  const order = tones.length > 3 ? [1, 3, 2, 0] : [1, 2, 0];
  const pad = order
    .slice(0, 3)
    .map((i) => 61 + ((tones[i] - 61 + 120) % 12))
    .sort((a, b) => a - b);
  return { root, pad };
}

// Apollo's tune: [bar, step, duration in steps, MIDI, vowel, syllable].
// Written an octave up; sung an octave down (LEAD_OCTAVE), in tenor range.
const LEAD_OCTAVE = -12;
type Note = [number, number, number, number, Vowel, string];
const MELODY: Note[] = [
  [0, 0, 4, 66, "u", "loo"], [0, 4, 4, 69, "a", "la"], [0, 8, 6, 74, "a", "lah"], [0, 14, 2, 73, "u", "loo"],
  [1, 0, 6, 71, "a", "lah"], [1, 6, 2, 69, "u", "loo"], [1, 8, 8, 66, "a", "aah"],
  [2, 0, 4, 67, "u", "loo"], [2, 4, 4, 71, "a", "la"], [2, 8, 4, 74, "a", "lah"], [2, 12, 4, 76, "o", "oh"],
  [3, 0, 6, 74, "a", "aah"], [3, 6, 6, 73, "o", "oh"], [3, 12, 4, 69, "u", "loo"],
  [4, 0, 4, 66, "u", "loo"], [4, 4, 2, 69, "a", "la"], [4, 6, 2, 71, "a", "la"], [4, 8, 8, 69, "a", "lah"],
  [5, 0, 4, 67, "u", "loo"], [5, 4, 4, 71, "a", "la"], [5, 8, 4, 74, "a", "lah"], [5, 12, 4, 71, "u", "loo"],
  [6, 0, 6, 76, "a", "aah"], [6, 6, 2, 74, "u", "loo"], [6, 8, 4, 71, "a", "la"], [6, 12, 4, 67, "u", "loo"],
  [7, 0, 4, 69, "a", "lah"], [7, 4, 4, 73, "a", "la"], [7, 8, 2, 76, "o", "oh"], [7, 10, 6, 73, "u", "ooh"],
];

// Mercury's groove, per bar: k = kick, s = snare, h = hat, o = open hat
const GROOVE = "k.h.s.hkh.k.s.ho";
const FILL = "k.h.s.hkh.kssss.";

// ---------------------------------------------------------------------------
// Formant voice
// ---------------------------------------------------------------------------

type Vowel = "a" | "e" | "i" | "o" | "u" | "m";
const FORMANTS: Record<Vowel, [number[], number[]]> = {
  a: [[800, 1150, 2900], [1, 0.5, 0.25]],
  e: [[400, 1700, 2600], [1, 0.35, 0.3]],
  i: [[300, 2200, 3000], [1, 0.25, 0.2]],
  o: [[450, 800, 2830], [1, 0.6, 0.1]],
  u: [[325, 700, 2530], [1, 0.3, 0.05]],
  m: [[260, 1000, 2500], [1, 0.05, 0.02]],
};
const QS = [9, 12, 15];

class FormantVoice {
  private oscs: OscillatorNode[] = [];
  private filters: BiquadFilterNode[] = [];
  private fgains: GainNode[] = [];
  readonly env: GainNode;

  constructor(
    private ctx: AudioContext,
    out: AudioNode,
    private shift = 1,
    vibratoCents = 16,
    makeup = 5,
  ) {
    const src = ctx.createGain();
    src.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 4.6 + Math.random() * 1.2;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = vibratoCents;
    lfo.connect(lfoAmt);
    lfo.start();
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.detune.value = det;
      lfoAmt.connect(o.detune);
      o.connect(src);
      o.start();
      this.oscs.push(o);
    }
    this.env = ctx.createGain();
    this.env.gain.value = 0;
    const sum = ctx.createGain();
    sum.gain.value = makeup;
    for (let i = 0; i < 3; i++) {
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = QS[i];
      const g = ctx.createGain();
      src.connect(f).connect(g).connect(sum);
      this.filters.push(f);
      this.fgains.push(g);
    }
    this.vowel(ctx.currentTime, "m", 0);
    sum.connect(this.env).connect(out);
  }

  pitch(t: number, midi: number, glide = 0.03) {
    const f = mtof(midi);
    for (const o of this.oscs) {
      o.frequency.cancelScheduledValues(t);
      o.frequency.setTargetAtTime(f, t, glide);
    }
  }

  vowel(t: number, v: Vowel, ramp = 0.05) {
    const [fr, gs] = FORMANTS[v];
    for (let i = 0; i < 3; i++) {
      const fp = this.filters[i].frequency;
      const gp = this.fgains[i].gain;
      if (ramp <= 0) {
        fp.setValueAtTime(fr[i] * this.shift, t);
        gp.setValueAtTime(gs[i], t);
      } else {
        fp.setTargetAtTime(fr[i] * this.shift, t, ramp / 3);
        gp.setTargetAtTime(gs[i], t, ramp / 3);
      }
    }
  }

  /** Attack to `level`, hold, release. */
  note(t: number, dur: number, level: number, attack = 0.04, release = 0.12) {
    const g = this.env.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(level, t, attack / 3);
    g.setTargetAtTime(0, t + Math.max(attack, dur - release), release / 3);
  }

  stop() {
    for (const o of this.oscs) o.stop();
  }
}

// ---------------------------------------------------------------------------
// The engine
// ---------------------------------------------------------------------------

type LoopTake = {
  file: string;
  bars: number;
  take: number;
  gain?: number;
  /** Seconds of ring-out after the last bar. */
  tail?: number;
  /** Chord names per bar (Apollo's choir takes). */
  chords?: string[];
  buf?: AudioBuffer;
  loading?: Promise<void>;
  hits?: { time: number; text: string }[];
};

/** Find the beatbox hits in a loop, so their syllables float on time. */
function findHits(buf: AudioBuffer) {
  const x = buf.getChannelData(0);
  const sr = buf.sampleRate;
  const hop = Math.round(sr * 0.01);
  const energy: number[] = [];
  const zcr: number[] = [];
  for (let i = 0; i + hop * 2 < x.length; i += hop) {
    let e = 0;
    let z = 0;
    for (let j = i; j < i + hop * 2; j++) {
      e += x[j] * x[j];
      if (j > i && x[j] >= 0 !== x[j - 1] >= 0) z++;
    }
    energy.push(Math.sqrt(e / (hop * 2)));
    zcr.push(z / (hop * 2));
  }
  const max = Math.max(...energy);
  const hits: { time: number; text: string }[] = [];
  let last = -1;
  for (let k = 3; k < energy.length; k++) {
    const prev = Math.max(energy[k - 1], energy[k - 2], energy[k - 3]) + 1e-4;
    if (energy[k] > max * 0.3 && energy[k] / prev > 1.8 && k - last > 14) {
      const z = zcr[k] * sr;
      hits.push({ time: k * 0.01, text: z > 4000 ? "ts" : z > 1500 ? "k" : "b" });
      last = k;
    }
  }
  return hits;
}

type SampleInfo = { file: string; midi?: number; loopStart?: number; loopEnd?: number };
type Sample = SampleInfo & { buf: AudioBuffer };

type Part = { gain: GainNode; analyser: AnalyserNode; on: boolean; level: number };

export class Choir {
  readonly ctx: AudioContext;
  private master: GainNode;
  private reverb: ConvolverNode;
  private cathedral: ConvolverNode;
  private parts = {} as Record<PartId, Part>;
  private noise: AudioBuffer;

  private lead!: FormantVoice;
  private pad: FormantVoice[] = [];
  private drone: FormantVoice[] = [];
  private whistle!: BiquadFilterNode;
  private bass!: FormantVoice;
  private droneBus!: GainNode;
  /** ElevenLabs voice samples, once loaded. Until then the synth voices sing. */
  private samples: Record<string, Sample> | null = null;

  private timer: number | null = null;
  private step = 0;
  private nextTime = 0;
  private startTime = 0;
  private running = false;
  private stopAt = 0;

  /** Syllables to float from each head, in audio time. Drained by the UI. */
  readonly syllables: Syllable[] = [];

  /** Mercury's takes: ElevenLabs loops, then the one-shot kit. */
  private loopTakes: Partial<Record<PartId, LoopTake[]>> = {};
  /** The song's chords, bar by bar. They follow Apollo's choir take. */
  private chords: Chord[] = CHORDS;
  private pendingChords: { at: number; chords: Chord[] } | null = null;
  private variant: Record<PartId, number> = { apollo: 0, ceres: 0, mercury: 0, minerva: 0, bacchus: 0, diana: 0 };

  constructor() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC({ latencyHint: "interactive" });
    const ctx = this.ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;
    comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = 0.45;
    this.master.connect(comp);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(3.4, 2.6);
    const wet = ctx.createGain();
    wet.gain.value = 0.34;
    this.reverb.connect(wet).connect(this.master);

    // A cathedral for the choir: long, dark stone tail.
    this.cathedral = ctx.createConvolver();
    this.cathedral.buffer = this.cathedralImpulse();
    const nave = ctx.createGain();
    nave.gain.value = 0.55;
    this.cathedral.connect(nave).connect(this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const levels: Record<PartId, number> = { apollo: 0.78, ceres: 0.45, mercury: 0.9, minerva: 0.4, bacchus: 0.55, diana: 0.8 };
    const sends: Record<PartId, number> = { apollo: 0.15, ceres: 0.8, mercury: 0.12, minerva: 1, bacchus: 0.35, diana: 0.7 };
    const cathedralSends: Partial<Record<PartId, number>> = { apollo: 0.85, ceres: 0.25, minerva: 0.3 };
    for (const id of PART_IDS) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.5;
      const send = ctx.createGain();
      send.gain.value = sends[id];
      gain.connect(analyser);
      gain.connect(this.master);
      gain.connect(send).connect(this.reverb);
      if (cathedralSends[id]) {
        const c = ctx.createGain();
        c.gain.value = cathedralSends[id];
        gain.connect(c).connect(this.cathedral);
      }
      this.parts[id] = { gain, analyser, on: false, level: levels[id] };
    }

    this.lead = new FormantVoice(ctx, this.parts.apollo.gain, 1.05, 22, 5);
    for (let i = 0; i < 3; i++) this.pad.push(new FormantVoice(ctx, this.parts.ceres.gain, 1.18, 12, 4));
    // Minerva: low drone voices, plus a narrow resonance that sweeps the
    // harmonics like overtone singing.
    const droneBus = (this.droneBus = ctx.createGain());
    droneBus.connect(this.parts.minerva.gain);
    this.whistle = ctx.createBiquadFilter();
    this.whistle.type = "bandpass";
    this.whistle.Q.value = 38;
    this.whistle.frequency.value = 880;
    const whistleGain = ctx.createGain();
    whistleGain.gain.value = 3.2;
    droneBus.connect(this.whistle).connect(whistleGain).connect(this.parts.minerva.gain);
    for (let i = 0; i < 2; i++) this.drone.push(new FormantVoice(ctx, droneBus, 0.92, 7, 5));
    this.drone[0].pitch(ctx.currentTime, 38, 0);
    this.drone[1].pitch(ctx.currentTime, 45, 0);
    this.bass = new FormantVoice(ctx, this.parts.bacchus.gain, 0.9, 6, 6);
    void this.loadSamples();
    void this.loadLoops("mercury", "/heads-in-harmony/voices/mercury/loops.json");
    void this.loadLoops("apollo", "/heads-in-harmony/voices/apollo/choirs.json");
  }

  // ---- takes -------------------------------------------------------------

  /** Take labels for a head; one entry means there is nothing to cycle. */
  takes(id: PartId): string[] {
    const loops = this.loopTakes[id] ?? [];
    if (id === "mercury") return [...loops.map((l) => `Loop ${l.take}`), "Kit"];
    if (id === "apollo" && loops.length) return loops.map((l) => `Choir ${l.take}`);
    return ["Take 1"];
  }

  takeIndex(id: PartId) {
    return this.variant[id];
  }

  /** Choose a take. Loads it if needed; it comes in at the next bar. */
  async setTake(id: PartId, index: number) {
    const n = this.takes(id).length;
    this.variant[id] = ((index % n) + n) % n;
    const loop = this.loopTakes[id]?.[this.variant[id]];
    if (loop && !loop.buf) await this.fetchLoop(loop);
    const at = this.cutLoopAtNextBar(id);
    if (id === "apollo") this.followChords(loop, at);
  }

  private async loadLoops(id: PartId, url: string) {
    try {
      const list = (await (await fetch(url)).json()) as LoopTake[];
      this.loopTakes[id] = list;
      if (this.variant[id] >= this.takes(id).length) this.variant[id] = 0;
      const first = list[this.variant[id]];
      if (id === "apollo") this.followChords(first, 0);
      if (first) await this.fetchLoop(first);
      this.onTakes?.();
    } catch {
      this.loopTakes[id] = [];
    }
  }

  /** Called when a head's list of takes changes (the loops arrive). */
  onTakes?: () => void;

  private async fetchLoop(loop: LoopTake) {
    if (loop.buf || loop.loading) return loop.loading;
    loop.loading = (async () => {
      const data = await (await fetch("/heads-in-harmony/voices/" + loop.file)).arrayBuffer();
      loop.buf = await this.ctx.decodeAudioData(data);
      if (!loop.chords) loop.hits = findHits(loop.buf);
    })();
    return loop.loading;
  }

  /**
   * Apollo leads: the other parts follow the chords his choir take sings,
   * from bar line `at` (audio time) onwards.
   */
  private followChords(loop: LoopTake | undefined, at: number) {
    if (!loop?.chords) return;
    const next = loop.chords.map(chordFromName);
    if (at <= this.ctx.currentTime || !this.running) {
      this.chords = next;
      this.pendingChords = null;
    } else this.pendingChords = { at, chords: next };
  }

  private chordsAt(t: number) {
    if (this.pendingChords && t >= this.pendingChords.at - 0.001) {
      this.chords = this.pendingChords.chords;
      this.pendingChords = null;
    }
    return this.chords;
  }

  private loopVoices: Record<string, { src: AudioBufferSourceNode; g: GainNode; start: number; end: number }[]> = {};

  /** Play one bar of a loop, its slice chosen by the song's bar. */
  private loopBar(id: PartId, loop: LoopTake & { buf: AudioBuffer }, t: number, bar: number) {
    const barLen = STEP * STEPS_PER_BAR;
    const slot = bar % loop.bars;
    const offset = slot * barLen;
    const fade = 0.006;
    // The loop's last bar rings on into the next pass with the take's tail.
    const tail = slot === loop.bars - 1 ? loop.tail ?? 0 : 0;
    const dur = Math.min(barLen + fade * 2 + tail, loop.buf.duration - offset);
    const src = this.ctx.createBufferSource();
    src.buffer = loop.buf;
    const g = this.ctx.createGain();
    const level = loop.gain ?? 1;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + fade);
    if (!tail) {
      g.gain.setValueAtTime(level, t + barLen);
      g.gain.linearRampToValueAtTime(0, t + barLen + fade);
    }
    src.connect(g).connect(this.parts[id].gain);
    src.start(t, offset, dur);
    const list = (this.loopVoices[id] ?? []).filter((v) => v.end > this.ctx.currentTime);
    list.push({ src, g, start: t, end: t + dur });
    this.loopVoices[id] = list;
    for (const h of loop.hits ?? []) {
      if (h.time >= offset && h.time < offset + barLen) this.say(t + h.time - offset, id, h.text);
    }
    if (id === "apollo") {
      this.say(t + 0.05, id, slot % 2 ? "ooh" : "ahh");
    }
  }

  /** Swap takes at the next bar line. Returns that bar line's time. */
  private cutLoopAtNextBar(id: PartId) {
    const now = this.ctx.currentTime;
    if (!this.running) return 0;
    const barLen = STEP * STEPS_PER_BAR;
    const since = Math.max(0, now - this.startTime);
    const nextBar = this.startTime + Math.ceil((since + 0.001) / barLen) * barLen;
    // Bars already scheduled to start at or after the next bar line belong to the old take.
    for (const v of this.loopVoices[id] ?? []) {
      if (v.end <= now || v.start < nextBar - 0.001) continue;
      v.g.gain.cancelScheduledValues(now);
      v.g.gain.setValueAtTime(0, now);
      try {
        v.src.stop(now + 0.01);
      } catch {}
    }
    // If the next bar was already scheduled, schedule it again with the new take.
    const loop = this.loopTakes[id]?.[this.variant[id]];
    if (loop?.buf && this.nextTime > nextBar + 0.001) {
      const bar = Math.round((nextBar - this.startTime) / barLen) % BARS;
      this.loopBar(id, loop as LoopTake & { buf: AudioBuffer }, nextBar, bar);
    }
    return nextBar;
  }

  private async loadSamples() {
    try {
      const base = "/heads-in-harmony/voices/";
      const man = (await (await fetch(base + "voices.json")).json()) as Record<string, SampleInfo | string>;
      const entries = Object.entries(man).filter((e): e is [string, SampleInfo] => typeof e[1] === "object");
      const loaded = await Promise.all(
        entries.map(async ([name, info]) => {
          const data = await (await fetch(base + info.file)).arrayBuffer();
          const buf = await this.ctx.decodeAudioData(data);
          return [name, { ...info, buf }] as const;
        }),
      );
      // Synth notes already scheduled finish on their own; new notes use samples.
      this.samples = Object.fromEntries(loaded);
    } catch {
      // Keep the synth voices.
    }
  }

  /** Play a sample retuned to `midi` (0 = as recorded), looping its steady part if it has one. */
  private sample(name: string, t: number, dur: number, midi: number, out: AudioNode, level: number, attack = 0.005, release = 0.08, rate = 1, natural = false) {
    const sm = this.samples?.[name];
    if (!sm) return;
    const src = this.ctx.createBufferSource();
    src.buffer = sm.buf;
    src.playbackRate.value = midi && sm.midi ? Math.pow(2, (midi - sm.midi) / 12) : rate;
    if (sm.loopStart !== undefined && sm.loopEnd !== undefined) {
      src.loop = true;
      src.loopStart = sm.loopStart;
      src.loopEnd = sm.loopEnd;
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    const end = t + Math.max(attack, dur - release * 0.5);
    g.gain.setValueAtTime(level, end);
    g.gain.setTargetAtTime(0, end, release / 3);
    src.connect(g).connect(out);
    // Sung takes slide onto their pitch, so short notes start just before the
    // steady stretch; `natural` keeps the take's own onset.
    const offset = !natural && sm.loopStart !== undefined ? Math.max(0, sm.loopStart - 0.1) : 0;
    src.start(t, offset);
    src.stop(end + release * 2);
  }

  /**
   * Stone-cathedral impulse: 25 ms pre-delay, sparse early reflections, then a
   * dense stereo tail whose highs die faster than its lows (about 6.5 s RT60).
   */
  private cathedralImpulse() {
    const rate = this.ctx.sampleRate;
    const seconds = 7;
    const len = Math.floor(rate * seconds);
    const buf = this.ctx.createBuffer(2, len, rate);
    const pre = Math.floor(rate * 0.025);
    const rt60 = 6.5;
    for (let c = 0; c < 2; c++) {
      const ch = buf.getChannelData(c);
      // Early reflections off the nave walls.
      for (let k = 0; k < 14; k++) {
        const at = pre + Math.floor(rate * (0.008 + Math.random() * 0.09));
        ch[at] += (Math.random() < 0.5 ? -1 : 1) * (0.5 - k * 0.025);
      }
      // Tail: bright noise decaying fast, dark (smoothed) noise decaying slowly.
      let dark = 0;
      for (let i = pre; i < len; i++) {
        const t = (i - pre) / rate;
        const n = Math.random() * 2 - 1;
        dark += (n - dark) * 0.08;
        const fadeIn = Math.min(1, t / 0.08);
        const bright = n * Math.pow(10, (-3 * t) / (rt60 * 0.45));
        const low = dark * 3.2 * Math.pow(10, (-3 * t) / rt60);
        ch[i] += (bright * 0.35 + low) * fadeIn * 0.5;
      }
    }
    return buf;
  }

  private impulse(seconds: number, decay: number) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const ch = buf.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  // ---- transport ---------------------------------------------------------

  isOn(id: PartId) {
    return this.parts[id].on;
  }

  get activeCount() {
    return PART_IDS.filter((id) => this.parts[id].on).length;
  }

  /** Position in the loop, 0..1, for the playhead. */
  progress() {
    if (!this.running) return -1;
    const t = this.ctx.currentTime - this.startTime;
    if (t < 0) return 0;
    return (t / (STEP * LOOP_STEPS)) % 1;
  }

  /** Smoothed loudness of a part, roughly 0..1, for the animation. */
  level(id: PartId, buf: Float32Array<ArrayBuffer>) {
    const a = this.parts[id].analyser;
    a.getFloatTimeDomainData(buf);
    let s = 0;
    for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    return Math.min(1, Math.sqrt(s / buf.length) * 4.5);
  }

  async set(id: PartId, on: boolean) {
    if (this.ctx.state !== "running") await this.ctx.resume();
    const p = this.parts[id];
    if (p.on === on) return;
    p.on = on;
    const now = this.ctx.currentTime;
    if (on && !this.running) this.start();
    // Enter on the next beat so a new voice lands in time.
    const beat = STEP * 4;
    const sinceStart = Math.max(0, now - this.startTime);
    const at = on ? Math.max(now + 0.02, this.startTime + Math.ceil(sinceStart / beat) * beat) : now;
    p.gain.gain.cancelScheduledValues(now);
    p.gain.gain.setValueAtTime(p.gain.gain.value, now);
    p.gain.gain.setTargetAtTime(on ? p.level : 0, at, on ? 0.05 : 0.18);
    if (!on && this.activeCount === 0) this.stopAt = now + 1.5;
    if (on) this.stopAt = 0;
  }

  private start() {
    this.running = true;
    this.step = 0;
    this.startTime = this.nextTime = this.ctx.currentTime + 0.08;
    this.timer = window.setInterval(() => this.tick(), 25);
  }

  private halt() {
    this.running = false;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    const t = this.ctx.currentTime;
    for (const v of [this.lead, this.bass, ...this.pad, ...this.drone]) v.note(t, 0.01, 0, 0.01, 0.1);
  }

  private tick() {
    if (this.stopAt && this.ctx.currentTime > this.stopAt) {
      this.stopAt = 0;
      this.halt();
      return;
    }
    while (this.nextTime < this.ctx.currentTime + 0.14) {
      this.schedule(this.step, this.nextTime);
      this.step = (this.step + 1) % LOOP_STEPS;
      this.nextTime += STEP;
    }
  }

  private say(time: number, part: PartId, text: string) {
    if (!this.parts[part].on) return;
    this.syllables.push({ time, part, text });
    if (this.syllables.length > 60) this.syllables.splice(0, this.syllables.length - 60);
  }

  // ---- the parts ---------------------------------------------------------

  private schedule(step: number, t: number) {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const s = step % STEPS_PER_BAR;
    const chord = this.chordsAt(t)[bar];

    // Apollo: a choir take, bar by bar; the written melody until one loads.
    const choir = this.loopTakes.apollo?.[this.variant.apollo];
    if (choir?.buf) {
      if (s === 0) this.loopBar("apollo", choir as LoopTake & { buf: AudioBuffer }, t, bar);
    } else for (const [b, st, dur, midi, v, syl] of MELODY) {
      if (b !== bar || st !== s) continue;
      const len = dur * STEP;
      this.lead.vowel(t, "u", 0);
      this.lead.vowel(t + 0.05, v, 0.08);
      this.say(t, "apollo", syl);
      if (this.samples) {
        this.sample(v === "a" ? "lead_lah" : "lead_loo", t, len, midi + LEAD_OCTAVE, this.parts.apollo.gain, 0.9, 0.03, 0.12);
        continue;
      }
      this.lead.pitch(t, midi + LEAD_OCTAVE, 0.025);
      this.lead.note(t, len, 0.9, 0.05, 0.1);
    }

    // Ceres: "ooh" swelling to "wah" mid-bar
    if (s === 0 || (s === 8 && chord.pad2)) {
      const notes = s === 8 && chord.pad2 ? chord.pad2 : chord.pad;
      const len = (s === 0 && !chord.pad2 ? 16 : 8) * STEP;
      if (this.samples) {
        // "ooh" opening to "wah" mid-bar: a lowpass that opens and closes.
        const lp = this.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.Q.value = 3;
        lp.frequency.setValueAtTime(800, t);
        if (!chord.pad2) {
          lp.frequency.setTargetAtTime(3400, t + 8 * STEP, 0.05);
          lp.frequency.setTargetAtTime(900, t + 12 * STEP, 0.25);
        }
        lp.connect(this.parts.ceres.gain);
        notes.forEach((m, i) => this.sample("pad", t + i * 0.012, len, m, lp, 0.42, 0.14, 0.3));
        this.say(t, "ceres", "ooh");
        return this.scheduleRest(step, t, bar, s, chord);
      }
      this.pad.forEach((v, i) => {
        v.pitch(t, notes[i], 0.06);
        v.vowel(t, "u", 0.05);
        v.note(t, len, 0.75, 0.18, 0.25);
      });
      this.say(t, "ceres", "ooh");
    }
    if (s === 8 && !chord.pad2) {
      if (this.samples) this.say(t, "ceres", "wah");
      else this.pad.forEach((v) => {
        v.vowel(t, "a", 0.12);
        v.vowel(t + 4 * STEP, "u", 0.3);
      });
      if (!this.samples) this.say(t, "ceres", "wah");
    }
    this.scheduleRest(step, t, bar, s, chord);
  }

  private scheduleRest(step: number, t: number, bar: number, s: number, chord: Chord) {
    void step;
    const sm = this.samples;

    // Mercury: an ElevenLabs loop, played one bar at a time in step with the
    // song, or the one-shot kit (the last take).
    const loop = this.loopTakes.mercury?.[this.variant.mercury];
    if (loop) {
      if (s === 0 && loop.buf) this.loopBar("mercury", loop as LoopTake & { buf: AudioBuffer }, t, bar);
    } else if (this.parts.mercury.on) {
      const ch = (bar === BARS - 1 ? FILL : GROOVE)[s];
      if (sm) {
        if (ch === "k") {
          this.sample("kick", t, 0.3, 0, this.parts.mercury.gain, 1);
          this.kick(t, 0.45);
        } else if (ch === "s") this.sample("snare", t, 0.25, 0, this.parts.mercury.gain, 0.8);
        else if (ch === "h") this.sample("hat", t, 0.12, 0, this.parts.mercury.gain, 0.42 + Math.random() * 0.1);
        else if (ch === "o") this.sample("hat_open", t, 0.3, 0, this.parts.mercury.gain, 0.45);
      }
      if (ch === "k") {
        if (!sm) this.kick(t);
        if (s === 0 || s === 10) this.say(t, "mercury", "b");
      } else if (ch === "s") {
        if (!sm) this.snare(t);
        if (s === 4 || s === 12) this.say(t, "mercury", "k");
      } else if (ch === "h") {
        if (!sm) this.hat(t, 0.035);
      } else if (ch === "o") {
        if (!sm) this.hat(t, 0.16);
        this.say(t, "mercury", "tss");
      }
    }

    // Minerva: "Om" every two bars, "ah" in between, whistle sweeping overtones
    if (s === 0 && bar % 2 === 0) {
      const len = 32 * STEP;
      if (sm) {
        this.sample("chant", t, len, 38, this.droneBus, 0.85, 0.25, 0.7, 1, true);
        this.sample("chant", t + 0.06, len, 45, this.droneBus, 0.38, 0.4, 0.7, 1, true);
      } else this.drone.forEach((v, i) => {
        v.vowel(t, "o", 0.2);
        v.vowel(t + 12 * STEP, "a", 1.2);
        v.vowel(t + 24 * STEP, "m", 0.8);
        v.note(t + i * 0.05, len, 0.9, 0.5, 0.6);
      });
      // overtone melody: harmonics 6, 8, 9, 10, 12 of D2
      const harmonics = [8, 9, 10, 12, 10, 9, 8, 6];
      const f = this.whistle.frequency;
      harmonics.forEach((h, i) => f.setTargetAtTime(mtof(38) * h, t + i * 4 * STEP, 0.25));
      this.say(t, "minerva", "Om");
    }
    if (s === 0 && bar % 2 === 1) this.say(t + 4 * STEP, "minerva", "aah");

    // Bacchus: root, fifth, then a "ba-dom" pickup
    const fifth = chord.root + 7 > 52 ? chord.root - 5 : chord.root + 7;
    const bassLine: [number, number, number, string][] = [
      [0, 6, chord.root, "bom"],
      [8, 3, fifth, "bom"],
      [12, 2, chord.root, "ba"],
      [14, 2, fifth, "dom"],
    ];
    for (const [st, dur, midi, syl] of bassLine) {
      if (st !== s) continue;
      const len = dur * STEP;
      if (sm) {
        this.sample("bass", t, len, midi, this.parts.bacchus.gain, 1, 0.005, 0.07);
        this.say(t, "bacchus", syl);
        continue;
      }
      this.bass.vowel(t, "m", 0);
      this.bass.vowel(t + 0.03, "o", 0.06);
      this.bass.vowel(t + len * 0.7, "m", 0.08);
      this.bass.pitch(t, midi, 0.012);
      this.bass.note(t, len, 1, 0.015, 0.1);
      this.say(t, "bacchus", syl);
    }

    // Diana: sleigh bells on the eighths, glockenspiel stars on chord tones
    if (this.parts.diana.on) {
      if (s % 2 === 0) {
        const acc = s % 4 === 0 ? 1 : 0.55;
        if (sm) this.sample("bells", t, 0.5, 0, this.parts.diana.gain, 0.7 * acc, 0.002, 0.05, 0.96 + Math.random() * 0.08);
        else this.bells(t, acc);
      }
      if (s === 6) this.say(t, "diana", "jingle");
      const sparkle = [0, 3, 6, 10];
      const k = sparkle.indexOf(s);
      if (k >= 0 && (bar % 2 === 0 || k < 2)) {
        const tones = [...chord.pad, chord.pad[0] + 12];
        const m = tones[(k + bar) % tones.length] + 12;
        if (sm) this.sample("glock", t, 1.6, m, this.parts.diana.gain, 0.5, 0.002, 0.1);
        else this.glock(t, m + 12);
        if (k === 0) this.say(t, "diana", "✶");
      }
    }
  }

  // ---- percussion --------------------------------------------------------

  private noiseBurst(t: number, dur: number, out: AudioNode, level: number, offset = Math.random()) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(g).connect(out);
    src.start(t, offset, dur + 0.02);
    return g;
  }

  private kick(t: number, level = 1) {
    const ctx = this.ctx;
    const out = this.parts.mercury.gain;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.3);
    // lips: a short low "b" puff
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    lp.connect(out);
    if (level >= 1) this.noiseBurst(t, 0.03, lp, 0.35);
  }

  private snare(t: number) {
    const ctx = this.ctx;
    const out = this.parts.mercury.gain;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2100;
    bp.Q.value = 0.9;
    bp.connect(out);
    this.noiseBurst(t, 0.16, bp, 0.9);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 4500;
    hp.connect(out);
    this.noiseBurst(t + 0.01, 0.09, hp, 0.35);
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(240, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.06);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.1);
  }

  private hat(t: number, dur: number) {
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7200;
    hp.connect(this.parts.mercury.gain);
    this.noiseBurst(t, dur, hp, 0.32);
  }

  private bells(t: number, accent: number) {
    const ctx = this.ctx;
    const out = this.parts.diana.gain;
    const filters = [5200, 6900, 8800, 10600].map((f) => {
      const b = ctx.createBiquadFilter();
      b.type = "bandpass";
      b.frequency.value = f * (0.98 + Math.random() * 0.04);
      b.Q.value = 22;
      b.connect(out);
      return b;
    });
    const hits = 5;
    for (let i = 0; i < hits; i++) {
      const at = t + i * 0.011 + Math.random() * 0.008;
      this.noiseBurst(at, 0.09 + Math.random() * 0.06, filters[i % filters.length], 1.6 * accent * (1 - i / (hits + 2)));
    }
  }

  private glock(t: number, midi: number) {
    const ctx = this.ctx;
    const out = this.parts.diana.gain;
    const f = mtof(midi);
    for (const [ratio, amp, dec] of [[1, 0.5, 1.4], [2.76, 0.18, 0.5], [5.4, 0.07, 0.25]] as const) {
      const o = ctx.createOscillator();
      o.frequency.value = f * ratio;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0005, t + dec);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dec + 0.05);
    }
  }

  dispose() {
    this.halt();
    for (const v of [this.lead, this.bass, ...this.pad, ...this.drone]) v.stop();
    void this.ctx.close();
  }
}
