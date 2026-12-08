/**
 * Heads in Harmony: the choir engine.
 *
 * Six parts, all recordings (ElevenLabs takes), played with the Web Audio API
 * off one clock: 8 bars of 4/4 at 80 BPM in D major, round and round.
 *
 *   Apollo  — angelic choir takes. He leads: the song's chords are his take's.
 *   Ceres   — three sung voices holding a harmony under Apollo's chords,
 *             gliding from chord to chord (takes: ooh, aah, men's ooh)
 *   Mercury — vocal percussion from around the world (konnakol, kecak, darbuka…)
 *   Minerva — a deep, natural "Om", one breath every two bars; or (take 2)
 *             Hildegard of Bingen's O virtus Sapientie, sung over the song
 *   Bacchus — a cappella operatic tenor takes, sung in D over the song
 *   Diana   — a spoken blessing, far off in the cathedral
 *
 * And two extras outside the six: the wreath's sleigh bells (a soft loop) and
 * the heavenly horns (a horn section holding one long, powerful D major chord).
 *
 * Takes and samples are loaded by ./voices (from page load). Until a part's
 * recording has arrived, that part is silent.
 */

import {
  MANIFESTS,
  loadBuffer,
  loadManifest,
  type HornsInfo,
  type NarrationInfo,
  type SampleInfo,
  type TakeInfo,
  type VoiceSet,
} from "./voices";

export const BPM = 80;
export const STEPS_PER_BAR = 16;
export const BARS = 8;
export const LOOP_STEPS = STEPS_PER_BAR * BARS;
const STEP = 60 / BPM / 4;
const BEAT = STEP * 4;
const BAR = STEP * STEPS_PER_BAR;

export type PartId = "apollo" | "ceres" | "mercury" | "minerva" | "bacchus" | "diana";
export const PART_IDS: PartId[] = ["apollo", "ceres", "mercury", "minerva", "bacchus", "diana"];

/** Minerva's takes: her Om, or Hildegard's antiphon. */
const MINERVA_TAKES = ["Om", "Hildegard"];

/** Heads whose takes can be cycled. */
const TAKE_PARTS = ["apollo", "mercury", "bacchus"] as const;
type TakePart = (typeof TAKE_PARTS)[number];



// ---------------------------------------------------------------------------
// Hildegard
// ---------------------------------------------------------------------------

/**
 * O virtus Sapientie (Hildegard of Bingen, R 466), one score line at a time,
 * from Beverly R. Lomer's transcription for the International Society of
 * Hildegard von Bingen Studies (2014, CC BY-NC 4.0). Her melody is modal, on
 * E; here every note moves down one step of the scale into D major, so the
 * contour is hers and it sits in the song's key.
 */
const HILDEGARD_LINES = [
  "E4 B4 A4 B4 E5 D5 C5 B4 A4 G4 G4 G4 G4 C5 B4 A4 G4 F4 E4",
  "E4 F4 E4 D4 E4 E4 E4 G4 B4 C5 D5 C5 B4 E5 D5 C5 B4 A4 G4 A4 B4 C5 C5 B4",
  "C5 A4 G4 A4 A4 G4 F4 E4 D4 G4 A4 C5 B4 A4 B4",
  "B4 D5 E5 E5 E5 D5 C5 B4 A4 B4",
  "B4 A4 B4 C5 A4 G4 F4 E4 D4 E4 F4 G4 F4 E4 E4",
  "B4 A4 B4 C5 A4 G4 A4 C5 C5 B4 B4",
  "E4 D4 G4 G4 G4 B4 B4 D5 E5 E5 D5 G5 E5 D5 C5 C5 B4 A4 G4 A4 B4",
  "D4 C4 G4 A4 B4 C5 B4 A4 G4 F4 E4 D4 E4",
  "E4 B4 B4 A4 B4 B4 B4 D5 E5 D5 C5 B4 A4 B4",
  "B4 C5 A4 G4 A4 B4 B4 B4 D5 C5 B4 A4 G4 A4 G4 F4 E4 D4",
  "F4 F4 F4 A4 G4 F4 E4 D4 C4 D4 E4 F4 F4 E4 E4",
].map((line) =>
  line.split(" ").map((n) => {
    // Down one letter, then D major's sharps (F#, C#).
    const letters = "CDEFGAB";
    const d = Number(n[1]) * 7 + letters.indexOf(n[0]) - 1;
    const letter = letters[((d % 7) + 7) % 7];
    const natural = 12 * (Math.floor(d / 7) + 1) + [0, 2, 4, 5, 7, 9, 11][letters.indexOf(letter)];
    return natural + (letter === "F" || letter === "C" ? 1 : 0);
  }),
);

/** Each score line fills four bars: a note every eighth, the last one held to a breath before the next line. */
/** Recorded choir samples for Hildegard: two soundfonts' "aah" choirs, one recording per white note. */
const HILDEGARD_SETS = ["musyng-aahs", "fluid-aahs"];
const HILDEGARD_SAMPLES = ["A3", "B3", "C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5", "D5", "E5", "F5", "G5"];
const midiName = (m: number) => ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][m % 12] + (Math.floor(m / 12) - 1);

// ---------------------------------------------------------------------------
// Chords
// ---------------------------------------------------------------------------

/** A bar's harmony: its pitch classes (root first) and a close three-note voicing. */
type Chord = { root: number; tones: number[]; pad: number[] };

// Pitch classes, root first.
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
  return { root, tones, pad };
}

const pc = (m: number) => ((m % 12) + 12) % 12;

/**
 * Ceres' three voices through the progression: each chord takes the voicing
 * closest to the last one, so voices hold common notes and step to the rest,
 * the way a real choir sings it.
 */
function voiceLead(chords: Chord[], lo = 58, centreAt = 66): number[][] {
  const out: number[][] = [];
  let prev: number[] | null = null;
  for (const c of chords) {
    const t = c.tones;
    const sets = t.length > 3 ? [[t[1], t[2], t[3]], [t[0], t[1], t[3]]] : [t.slice(0, 3)];
    let best = c.pad;
    let bestCost = Infinity;
    for (const set of sets) {
      const opts = set.map((p) => Array.from({ length: 18 }, (_, k) => lo + k).filter((m) => pc(m) === p));
      for (const a of opts[0])
        for (const b of opts[1])
          for (const d of opts[2]) {
            const v = [a, b, d].sort((x, y) => x - y);
            if (v[2] - v[0] > 12 || v[1] - v[0] < 2 || v[2] - v[1] < 2) continue;
            const centre = (v[0] + v[2]) / 2;
            const move = prev ? v.reduce((sum, m, i) => sum + Math.abs(m - prev![i]), 0) : 0;
            const cost = move + Math.abs(centre - centreAt) * (prev ? 0.3 : 2);
            if (cost < bestCost) {
              bestCost = cost;
              best = v;
            }
          }
    }
    out.push(best);
    prev = best;
  }
  return out;
}

type Arrangement = { voicings: number[][] };
type Held = { midi: number; end: number; voice: Voice } | undefined;
type Extra = "bells" | "horns";

/** Used only until Apollo's first take's chords arrive. */
const DEFAULT_CHORDS = ["D", "Bm7", "Gmaj7", "A7", "D", "Em7", "G6", "A7"].map(chordFromName);

// ---------------------------------------------------------------------------

type Take = TakeInfo & { buf?: AudioBuffer };
type Sample = SampleInfo & { buf: AudioBuffer };
type SungSet = VoiceSet & { loaded?: Sample[] };
type Narration = NarrationInfo & { buf?: AudioBuffer };
type Part = { gain: GainNode; analyser: AnalyserNode; on: boolean; level: number };
type Voice = { src: AudioBufferSourceNode; g: GainNode; start: number; end: number };

export class Choir {
  readonly ctx: AudioContext;
  private master: GainNode;
  private reverb: ConvolverNode;
  private cathedral: ConvolverNode;
  private parts = {} as Record<PartId, Part>;
  private droneBus: GainNode;

  private samples: Record<string, Sample> = {};
  private takeLists: Partial<Record<TakePart, Take[]>> = {};
  private variant: Record<TakePart, number> = { apollo: 0, mercury: 0, bacchus: 0 };
  private voices: Record<TakePart, Voice[]> = { apollo: [], mercury: [], bacchus: [] };

  /** Ceres' voice takes and Diana's narrations. */
  private harmony: SungSet[] = [];
  private narrations: Narration[] = [];
  private alt = { ceres: 0, diana: 0, minerva: 0 };
  /** Which score line Minerva sings next in the Hildegard take, and what she is holding. */
  private hildLine = 0;
  /** What each of Ceres' three voices is holding. */
  private ceresHeld: Held[] = [];
  private dianaNext: number | null = null;
  private dianaVoice: Voice | null = null;
  private arrangements = new WeakMap<Chord[], Arrangement>();

  /** The song's chords, bar by bar. They follow Apollo's choir take. */
  private chords: Chord[] = DEFAULT_CHORDS;
  private pendingChords: { at: number; chords: Chord[] } | null = null;

  private timer: number | null = null;
  private step = 0;
  private nextTime = 0;
  private startTime = 0;
  private running = false;
  private stopAt = 0;

  /** The extras: the wreath's sleigh bells and the heavenly horns. */
  private extras = {} as Record<Extra, { gain: GainNode; on: boolean; level: number }>;
  private hornChord: (HornsInfo["chord"] & { buf: AudioBuffer }) | null = null;
  private hornSrc: AudioBufferSourceNode | null = null;

  /** Called when a head's takes change (a list arrives). */
  onTakes?: () => void;

  constructor(initialTakes: Partial<Record<PartId, number>> = {}) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC({ latencyHint: "interactive" });
    const ctx = this.ctx;
    for (const id of TAKE_PARTS) this.variant[id] = initialTakes[id] ?? 0;
    this.alt.ceres = initialTakes.ceres ?? 0;
    this.alt.diana = initialTakes.diana ?? 0;
    this.alt.minerva = initialTakes.minerva ?? 0;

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
    this.reverb.buffer = this.roomImpulse(3.4, 2.6);
    const wet = ctx.createGain();
    wet.gain.value = 0.34;
    this.reverb.connect(wet).connect(this.master);

    // A cathedral for the choir: long, dark stone tail.
    this.cathedral = ctx.createConvolver();
    this.cathedral.buffer = this.cathedralImpulse();
    const nave = ctx.createGain();
    nave.gain.value = 0.55;
    this.cathedral.connect(nave).connect(this.master);

    const levels: Record<PartId, number> = { apollo: 0.78, ceres: 0.5, mercury: 1, minerva: 0.4, bacchus: 0.7, diana: 0.95 };
    const sends: Record<PartId, number> = { apollo: 0.15, ceres: 0.6, mercury: 0.12, minerva: 1, bacchus: 0.3, diana: 0.8 };
    // Diana speaks from far down the nave: the most cathedral of anyone.
    const cathedralSends: Partial<Record<PartId, number>> = { apollo: 0.85, ceres: 0.5, minerva: 0.3, bacchus: 0.45, diana: 1.2 };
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

    this.droneBus = ctx.createGain();
    this.droneBus.connect(this.parts.minerva.gain);

    // Extras: [level, room send, cathedral send]. The horns ring down the nave.
    const extraMix: Record<Extra, [number, number, number]> = { bells: [0.8, 0.5, 0], horns: [0.5, 0.2, 0.35] };
    for (const id of Object.keys(extraMix) as Extra[]) {
      const [level, room, nave] = extraMix[id];
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.master);
      const r = ctx.createGain();
      r.gain.value = room;
      gain.connect(r).connect(this.reverb);
      if (nave) {
        const c = ctx.createGain();
        c.gain.value = nave;
        gain.connect(c).connect(this.cathedral);
      }
      this.extras[id] = { gain, on: false, level };
    }

    void this.loadSamples();
    void this.loadTakes("apollo", MANIFESTS.apollo);
    void this.loadTakes("mercury", MANIFESTS.mercury);
    void this.loadTakes("bacchus", MANIFESTS.bacchus);
    void this.loadSung();
    void this.loadHorns();
  }

  private async loadHorns() {
    try {
      const m = await loadManifest<HornsInfo>(MANIFESTS.horns);
      this.hornChord = { ...m.chord, buf: await loadBuffer(m.chord.file) };
      // Turned on before the recording arrived: swell in now.
      if (this.extras.horns.on && !this.hornSrc) this.soundHorns(true, this.ctx.currentTime + 0.05);
    } catch {
      // No horns: they stay silent.
    }
  }

  // ---- loading -----------------------------------------------------------

  private async loadSamples() {
    try {
      const man = await loadManifest<Record<string, SampleInfo | string>>(MANIFESTS.samples);
      await Promise.all(
        Object.entries(man).map(async ([name, info]) => {
          if (typeof info !== "object") return;
          this.samples[name] = { ...info, buf: await loadBuffer(info.file) };
        }),
      );
    } catch {
      // Parts whose samples are missing stay silent.
    }
  }

  private async loadSung() {
    await Promise.allSettled([
      loadManifest<VoiceSet[]>(MANIFESTS.ceres).then(async (sets) => {
        this.harmony = sets.map((v) => ({ ...v }));
        if (this.alt.ceres >= sets.length) this.alt.ceres = 0;
        this.onTakes?.();
        await this.fetchHarmony(this.alt.ceres);
      }),
      loadManifest<NarrationInfo[]>(MANIFESTS.diana).then(async (list) => {
        this.narrations = list.map((n) => ({ ...n }));
        if (this.alt.diana >= list.length) this.alt.diana = 0;
        this.onTakes?.();
        await this.fetchNarration(this.alt.diana);
      }),
    ]);
  }

  private async fetchHarmony(i: number) {
    const set = this.harmony[i];
    if (!set || set.loaded) return;
    const loaded = await Promise.all(set.samples.map(async (info) => ({ ...info, buf: await loadBuffer(info.file) }) as Sample));
    set.loaded = loaded;
  }

  private async fetchNarration(i: number) {
    const n = this.narrations[i];
    if (n && !n.buf) n.buf = await loadBuffer(n.file);
  }

  private async loadTakes(id: TakePart, manifest: string) {
    try {
      const list = (await loadManifest<TakeInfo[]>(manifest)).map((t) => ({ ...t }) as Take);
      this.takeLists[id] = list;
      if (this.variant[id] >= list.length) this.variant[id] = 0;
      const current = list[this.variant[id]];
      if (id === "apollo") this.followChords(current, 0);
      this.onTakes?.();
      if (current) await this.fetchTake(current);
    } catch {
      this.takeLists[id] = [];
    }
  }

  private async fetchTake(take: Take) {
    if (take.buf) return;
    const buf = await loadBuffer(take.file);
    if (!take.buf) {
      take.buf = buf;
      this.joinMidBar(take);
    }
  }

  // ---- takes -------------------------------------------------------------

  /** Take labels for a head; one entry means there is nothing to cycle. */
  takes(id: PartId): string[] {
    if (id === "apollo") return (this.takeLists.apollo ?? []).map((t) => `Choir ${t.take}`);
    if (id === "mercury") return (this.takeLists.mercury ?? []).map((t) => t.label ?? `Loop ${t.take}`);
    if (id === "bacchus") return (this.takeLists.bacchus ?? []).map((t) => t.label ?? `Tenor ${t.take}`);
    if (id === "ceres") return this.harmony.map((h) => h.label);
    if (id === "diana") return this.narrations.map((n) => n.label);
    if (id === "minerva") return MINERVA_TAKES;
    return [];
  }

  takeIndex(id: PartId) {
    if (id === "ceres" || id === "diana" || id === "minerva") return this.alt[id];
    return id === "apollo" || id === "mercury" || id === "bacchus" ? this.variant[id] : 0;
  }

  /** Choose a take. Loads it if needed; it comes in at the next bar line. */
  async setTake(id: PartId, index: number) {
    if (id === "minerva") {
      this.alt.minerva = ((index % MINERVA_TAKES.length) + MINERVA_TAKES.length) % MINERVA_TAKES.length;
      if (this.alt.minerva === 1) await this.loadHildegard();
      this.hildLine = 0;
      return;
    }
    if (id === "ceres" || id === "diana") return this.setAlt(id, index);
    if (id !== "apollo" && id !== "mercury" && id !== "bacchus") return;
    const list = this.takeLists[id];
    const n = list?.length ?? 0;
    if (!n) {
      this.variant[id] = index;
      return;
    }
    this.variant[id] = ((index % n) + n) % n;
    const take = list![this.variant[id]];
    await this.fetchTake(take);
    if (list![this.variant[id]] !== take) return; // changed again while loading
    const at = this.swapAtNextBar(id);
    if (id === "apollo") this.followChords(take, at);
  }

  /** Ceres' voice or Diana's reader: Ceres changes at the next bar line, Diana at the next beat. */
  private async setAlt(id: "ceres" | "diana", index: number) {
    const n = id === "ceres" ? this.harmony.length : this.narrations.length;
    const i = n ? ((index % n) + n) % n : index;
    this.alt[id] = i;
    if (id === "ceres") {
      await this.fetchHarmony(i);
      if (this.alt.ceres !== i || !this.running) return;
      const at = this.nextLine(BAR);
      for (const h of this.ceresHeld) {
        if (!h) continue;
        h.voice.g.gain.cancelScheduledValues(at);
        h.voice.g.gain.setTargetAtTime(0, at, 0.12);
        h.end = 0;
      }
      this.ceresHeld = [];
    } else {
      await this.fetchNarration(i);
      if (this.alt.diana !== i) return;
      this.stopNarration();
      if (this.parts.diana.on) this.dianaNext = this.nextLine(BEAT);
    }
  }

  /** The next bar line (or beat) from now, in audio time. */
  private nextLine(unit: number) {
    const now = this.ctx.currentTime;
    if (now <= this.startTime) return this.startTime;
    return this.startTime + Math.ceil((now - this.startTime + 0.001) / unit) * unit;
  }

  private stopNarration() {
    const v = this.dianaVoice;
    if (!v) return;
    const now = this.ctx.currentTime;
    v.g.gain.cancelScheduledValues(now);
    v.g.gain.setTargetAtTime(0, now, 0.15);
    try {
      v.src.stop(now + 0.8);
    } catch {}
    this.dianaVoice = null;
  }

  /** Ceres' voicings for a set of chords, worked out once. */
  private arrangement(chords: Chord[]) {
    let a = this.arrangements.get(chords);
    if (!a) {
      a = { voicings: voiceLead(chords) };
      this.arrangements.set(chords, a);
    }
    return a;
  }

  /**
   * Apollo leads: the other parts follow the chords his choir take sings,
   * from bar line `at` (audio time) onwards.
   */
  private followChords(take: Take | undefined, at: number) {
    if (!take?.chords) return;
    const next = take.chords.map(chordFromName);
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

  private currentTake(id: TakePart): (Take & { buf: AudioBuffer }) | undefined {
    const take = this.takeLists[id]?.[this.variant[id]];
    return take?.buf ? (take as Take & { buf: AudioBuffer }) : undefined;
  }

  /** Play one bar of a take, its slice chosen by the song's bar. */
  private playBar(id: TakePart, take: Take & { buf: AudioBuffer }, t: number, bar: number) {
    const slot = bar % take.bars;
    const offset = slot * BAR;
    const fade = 0.006;
    // The take's last bar rings on into the next pass with its tail.
    const tail = slot === take.bars - 1 ? take.tail ?? 0 : 0;
    const dur = Math.min(BAR + fade * 2 + tail, take.buf.duration - offset);
    const src = this.ctx.createBufferSource();
    src.buffer = take.buf;
    const g = this.ctx.createGain();
    const level = take.gain ?? 1;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + fade);
    if (!tail) {
      g.gain.setValueAtTime(level, t + BAR);
      g.gain.linearRampToValueAtTime(0, t + BAR + fade);
    }
    src.connect(g).connect(this.parts[id].gain);
    src.start(t, offset, dur);
    this.voices[id] = this.voices[id].filter((v) => v.end > this.ctx.currentTime);
    this.voices[id].push({ src, g, start: t, end: t + dur });
  }

  /** A take that arrives mid-bar starts at once, at the matching point in the bar. */
  private joinMidBar(take: Take) {
    if (!this.running || !take.buf) return;
    const id = TAKE_PARTS.find((k) => this.takeLists[k]?.[this.variant[k]] === take);
    if (!id) return;
    const at = this.ctx.currentTime + 0.05;
    const since = at - this.startTime;
    if (since < 0) return;
    const barIndex = Math.floor(since / BAR);
    const into = since - barIndex * BAR;
    const barStart = this.startTime + barIndex * BAR;
    if (this.voices[id].some((v) => v.start <= at && v.end > at)) return;
    if (BAR - into < 0.25) return;
    const slot = (barIndex % BARS) % take.bars;
    const src = this.ctx.createBufferSource();
    src.buffer = take.buf;
    const g = this.ctx.createGain();
    const level = take.gain ?? 1;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + 0.08);
    g.gain.setValueAtTime(level, barStart + BAR);
    g.gain.linearRampToValueAtTime(0, barStart + BAR + 0.006);
    src.connect(g).connect(this.parts[id].gain);
    src.start(at, slot * BAR + into, BAR - into + 0.012);
    this.voices[id].push({ src, g, start: at, end: barStart + BAR + 0.012 });
  }

  /** Swap takes at the next bar line. Returns that bar line's time. */
  private swapAtNextBar(id: TakePart) {
    const now = this.ctx.currentTime;
    if (!this.running) return 0;
    const since = Math.max(0, now - this.startTime);
    const nextBar = this.startTime + Math.ceil((since + 0.001) / BAR) * BAR;
    // Bars already scheduled from the next bar line on belong to the old take.
    for (const v of this.voices[id]) {
      if (v.end <= now || v.start < nextBar - 0.001) continue;
      v.g.gain.cancelScheduledValues(now);
      v.g.gain.setValueAtTime(0, now);
      try {
        v.src.stop(now + 0.01);
      } catch {}
    }
    // If the next bar was already scheduled, schedule it again with the new take.
    const take = this.currentTake(id);
    if (take && this.nextTime > nextBar + 0.001) {
      const bar = Math.round((nextBar - this.startTime) / BAR) % BARS;
      this.playBar(id, take, nextBar, bar);
    }
    return nextBar;
  }

  // ---- samples -----------------------------------------------------------

  /** Play a sample retuned to `midi` (0 = as recorded), looping its steady part if it has one. */
  private sample(name: string, t: number, dur: number, midi: number, out: AudioNode, level: number, attack = 0.005, release = 0.08, rate = 1, natural = false) {
    const sm = this.samples[name];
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
   * Sing a note from a voice recorded at a few pitches: the nearest recording,
   * retuned, its steady stretch looped. `glideFrom` slides in from the last
   * note like a singer's legato; `natural` keeps the singer's own onset.
   */
  private sing(set: Sample[], t: number, dur: number, midi: number, out: AudioNode, level: number, attack: number, release: number, glideFrom?: number, natural = false): Voice | undefined {
    if (!set.length) return;
    const sm = set.reduce((a, b) => (Math.abs((b.midi ?? 0) - midi) < Math.abs((a.midi ?? 0) - midi) ? b : a));
    const src = this.ctx.createBufferSource();
    src.buffer = sm.buf;
    if (sm.loopStart !== undefined && sm.loopEnd !== undefined) {
      src.loop = true;
      src.loopStart = sm.loopStart;
      src.loopEnd = sm.loopEnd;
    }
    const rate = (m: number) => Math.pow(2, (m - (sm.midi ?? m)) / 12);
    src.playbackRate.setValueAtTime(rate(glideFrom ?? midi), t);
    if (glideFrom !== undefined && glideFrom !== midi) src.playbackRate.exponentialRampToValueAtTime(rate(midi), t + 0.14);
    const g = this.ctx.createGain();
    const peak = level * (sm.gain ?? 1);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + dur);
    g.gain.setTargetAtTime(0, t + dur, release / 3);
    src.connect(g).connect(out);
    src.start(t, natural ? 0 : Math.max(0, (sm.loopStart ?? 0) - 0.05));
    src.stop(t + dur + release * 2);
    return { src, g, start: t, end: t + dur + release * 2 };
  }

  // ---- reverbs -----------------------------------------------------------

  /**
   * Stone-cathedral impulse: 25 ms pre-delay, sparse early reflections, then a
   * dense stereo tail whose highs die faster than its lows (about 6.5 s RT60).
   */
  private cathedralImpulse() {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * 7);
    const buf = this.ctx.createBuffer(2, len, rate);
    const pre = Math.floor(rate * 0.025);
    const rt60 = 6.5;
    for (let c = 0; c < 2; c++) {
      const ch = buf.getChannelData(c);
      for (let k = 0; k < 14; k++) {
        const at = pre + Math.floor(rate * (0.008 + Math.random() * 0.09));
        ch[at] += (Math.random() < 0.5 ? -1 : 1) * (0.5 - k * 0.025);
      }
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

  private roomImpulse(seconds: number, decay: number) {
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
    return PART_IDS.filter((id) => this.parts[id].on).length + (Object.values(this.extras).filter((e) => e.on).length);
  }

  isExtraOn(id: Extra) {
    return this.extras[id].on;
  }

  /** Ring the sleigh bells or sound the horns (or quiet them); they come in on the next beat. */
  async setExtra(id: Extra, on: boolean) {
    if (this.ctx.state !== "running") await this.ctx.resume();
    const e = this.extras[id];
    if (e.on === on) return;
    e.on = on;
    const at = this.fade(e.gain, on, e.level, id === "horns" ? 0.7 : 0.18);
    if (id === "horns") this.soundHorns(on, at);
  }

  /**
   * The horns swell in on the beat and hold their chord for as long as they're
   * on: the recording's own swell, then its steady middle, looped. Quieting
   * them lets the chord die away down the nave.
   */
  private soundHorns(on: boolean, at: number) {
    const old = this.hornSrc;
    this.hornSrc = null;
    if (old) {
      try {
        old.stop(on ? at + 0.05 : at + 4);
      } catch {}
    }
    const chord = this.hornChord;
    if (!on || !chord) return;
    const src = this.ctx.createBufferSource();
    src.buffer = chord.buf;
    src.loop = true;
    src.loopStart = chord.loopStart;
    src.loopEnd = chord.loopEnd;
    const g = this.ctx.createGain();
    g.gain.value = chord.gain ?? 1;
    src.connect(g).connect(this.extras.horns.gain);
    src.start(at);
    this.hornSrc = src;
  }

  /** Bring a channel in on the next beat, or let it go now; stop the clock when all are quiet. */
  private fade(g: GainNode, on: boolean, level: number, release = 0.18): number {
    const now = this.ctx.currentTime;
    if (on && !this.running) this.start();
    const beat = STEP * 4;
    const sinceStart = Math.max(0, now - this.startTime);
    const at = on ? Math.max(now + 0.02, this.startTime + Math.ceil(sinceStart / beat) * beat) : now;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.setTargetAtTime(on ? level : 0, at, on ? 0.05 : release);
    if (!on && this.activeCount === 0) this.stopAt = now + Math.max(1.5, release * 5);
    if (on) this.stopAt = 0;
    return at;
  }

  /** Bring the whole mix up from silence over a few seconds (the opening). */
  swell(seconds: number) {
    const t = this.ctx.currentTime;
    const g = this.master.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(0.45, t + seconds);
  }

  /** Position in the loop, 0..1, for the playhead. */
  progress() {
    if (!this.running) return -1;
    const t = this.ctx.currentTime - this.startTime;
    if (t < 0) return 0;
    return (t / (STEP * LOOP_STEPS)) % 1;
  }

  /** Loudness of a part, roughly 0..1, for the animation. */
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
    // Enter on the next beat so a new voice lands in time.
    this.fade(p.gain, on, p.level);
    if (id === "diana") {
      // Diana begins her blessing on the next beat, and from the top when woken again.
      this.stopNarration();
      this.dianaNext = on ? this.nextLine(BEAT) : null;
    }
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

  // ---- the parts ---------------------------------------------------------

  private schedule(step: number, t: number) {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const s = step % STEPS_PER_BAR;
    const chords = this.chordsAt(t);

    // Apollo, Mercury and Bacchus: their takes, one bar at a time, in step with the song.
    if (s === 0) {
      for (const id of TAKE_PARTS) {
        const take = this.currentTake(id);
        if (take) this.playBar(id, take, t, bar);
      }
    }

    const arr = this.arrangement(chords);

    // The wreath's sleigh bells: a four-bar loop, one bar at a time.
    const sleigh = this.samples.sleigh;
    if (s === 0 && sleigh) {
      const offset = (bar % 4) * BAR;
      const src = this.ctx.createBufferSource();
      src.buffer = sleigh.buf;
      const g = this.ctx.createGain();
      const level = sleigh.gain ?? 1;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + 0.006);
      g.gain.setValueAtTime(level, t + BAR);
      g.gain.linearRampToValueAtTime(0, t + BAR + 0.006);
      src.connect(g).connect(this.extras.bells.gain);
      src.start(t, offset, Math.min(BAR + 0.012, sleigh.buf.duration - offset));
    }

    // Ceres: three voices hold Apollo's harmony. A voice whose note carries on
    // into the next chord keeps singing; the others glide to their new notes.
    const set = this.harmony[this.alt.ceres]?.loaded;
    if (s === 0 && set) {
      const octave = this.harmony[this.alt.ceres].octave;
      this.holdChord(this.ceresHeld, set, arr.voicings, bar, t, this.parts.ceres.gain, 0.55, 0.25, 0.6, octave);
    }

    // Minerva: one whole recorded "Om" every two bars, tuned to D. Each breath
    // rings out under the start of the next, like monks chanting in turn.
    if (this.alt.minerva === 1) {
      this.hildegard(step, t);
    } else if (s === 0 && bar % 2 === 0 && this.samples.om) {
      this.sample("om", t, this.samples.om.buf.duration, 38, this.droneBus, 1, 0.03, 0.5, 1, true);
    }

    // Diana: her blessing, from the beat she was woken on, then every time round.
    if (s % 4 === 0 && this.parts.diana.on && this.dianaNext !== null && t >= this.dianaNext - 0.001) {
      const n = this.narrations[this.alt.diana];
      if (n?.buf) {
        const src = this.ctx.createBufferSource();
        src.buffer = n.buf;
        const g = this.ctx.createGain();
        src.connect(g).connect(this.parts.diana.gain);
        src.start(t);
        this.dianaVoice = { src, g, start: t, end: t + n.buf.duration };
        this.dianaNext = t + BARS * BAR;
      }
    }
  }

  /**
   * Minerva's Hildegard: one score line each time round the song, a note on
   * every beat and the last held to a breath before the next line. Sung by a
   * real recorded choir (two soundfonts layered, each note its own recording,
   * so almost nothing is retuned), with no glides between notes: the notes
   * overlap a little instead, as singers' do. Small random drifts in timing,
   * tuning and loudness keep it from sounding machine-made; each line swells
   * and falls.
   */
  private hildegard(step: number, t: number) {
    if (step === 0) {
      if (!this.parts.minerva.on) this.hildLine = 0;
      else if (this.hildStarted) this.hildLine = (this.hildLine + 1) % HILDEGARD_LINES.length;
      this.hildStarted = true;
    }
    if (step % 4 !== 0) return;
    if (!this.hildBufs) {
      void this.loadHildegard();
      return;
    }
    const line = HILDEGARD_LINES[this.hildLine];
    const i = step / 4;
    if (i >= line.length) return;
    const last = i === line.length - 1;
    const beat = STEP * 4;
    // The last note holds until two beats before the loop comes round.
    const dur = last ? (LOOP_STEPS - 8 - step) * STEP : beat;
    const arc = 0.78 + 0.22 * Math.sin((Math.PI * (i + 0.5)) / line.length);
    for (const [layer, set] of HILDEGARD_SETS.entries()) {
      const jitter = Math.random() * 0.025 + layer * 0.012;
      const cents = (Math.random() - 0.5) * 10 + (layer ? 4 : -4);
      const level = arc * (0.85 + Math.random() * 0.15) * (layer ? 0.75 : 1);
      this.hildNote(set, t + jitter, dur, line[i], cents, level, i === 0 ? 0.25 : 0.07, last ? 1.6 : 0.35);
    }
  }
  private hildStarted = false;
  private hildBufs: Record<string, AudioBuffer> | null = null;
  private hildLoading: Promise<void> | null = null;

  private loadHildegard() {
    this.hildLoading ??= (async () => {
      const bufs: Record<string, AudioBuffer> = {};
      await Promise.all(
        HILDEGARD_SETS.flatMap((set) =>
          HILDEGARD_SAMPLES.map(async (n) => {
            bufs[`${set}/${n}`] = await loadBuffer(`hildegard/${set}/${n}.mp3`);
          }),
        ),
      );
      this.hildBufs = bufs;
    })().catch(() => {
      this.hildLoading = null;
    });
    return this.hildLoading;
  }

  /** One sung note from the recorded choir; long notes are relayed between overlapping takes. */
  private hildNote(set: string, t: number, dur: number, midi: number, cents: number, level: number, attack: number, release: number) {
    const bufs = this.hildBufs;
    if (!bufs) return;
    // The nearest recorded note at or below, raised by at most a semitone.
    let base = midi;
    while (!HILDEGARD_SAMPLES.includes(midiName(base)) && base > midi - 2) base--;
    const buf = bufs[`${set}/${midiName(base)}`];
    if (!buf) return;
    const rate = Math.pow(2, (midi - base + cents / 100) / 12);
    const usable = (buf.duration - 0.5) / rate; // before the recording's own fade
    const seg = Math.min(dur + 0.12, usable);
    const g = this.ctx.createGain();
    g.connect(this.droneBus);
    for (let at = 0; at < dur + 0.12; at += seg - 0.6) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const sg = this.ctx.createGain();
      const s0 = t + at;
      const a = at === 0 ? attack : 0.6;
      const end = Math.min(s0 + seg, t + dur + 0.12);
      sg.gain.setValueAtTime(0, s0);
      sg.gain.linearRampToValueAtTime(1, s0 + a);
      sg.gain.setValueAtTime(1, Math.max(s0 + a, end - 0.6));
      sg.gain.linearRampToValueAtTime(end >= t + dur + 0.1 ? 1 : 0, end);
      src.connect(sg).connect(g);
      src.start(s0, 0.05);
      src.stop(end + release * 2);
      if (seg <= 0.7) break;
    }
    g.gain.setValueAtTime(level * 4, t);
    g.gain.setValueAtTime(level * 4, t + dur + 0.1);
    g.gain.setTargetAtTime(0, t + dur + 0.1, release / 3);
  }

  /**
   * Sing a voiced chord with sustained voices: a voice whose note carries on
   * into the next chord keeps sounding; the others glide to their new notes.
   */
  private holdChord(held: Held[], set: Sample[], voicings: number[][], bar: number, t: number, out: AudioNode, level: number, attack: number, release: number, shift = 0) {
    voicings[bar].forEach((m0, i) => {
      const m = m0 + shift;
      const h = held[i];
      if (h && h.midi === m && h.end > t + 0.2) return;
      let bars = 1;
      if (!this.pendingChords) while (bars < 4 && voicings[(bar + bars) % BARS][i] === m0) bars++;
      const from = h && h.end > t - 0.01 ? h.midi : undefined;
      const voice = this.sing(set, t + i * 0.02, bars * BAR, m, out, level, attack, release, from);
      if (voice) held[i] = { midi: m, end: t + bars * BAR, voice };
    });
  }

  dispose() {
    this.halt();
    void this.ctx.close();
  }
}
