/**
 * The soundscape, rendered offline: the same Biome graph (oscillators, LFOs,
 * filters, reverb, compressor) built in an OfflineAudioContext and rendered
 * as fast as the CPU allows, for the video export.
 *
 * It replaces recording the live soundscape while the frames rendered. Real
 * time capture shared the machine with the GPU render and the H.264 encoder,
 * and however the samples were collected (ScriptProcessor, then an
 * AudioWorklet), the opening seconds, when the encoder starts up, came out
 * cutting in and out. Rendered offline there is no clock to miss: every sample
 * is computed, the sound starts with the clip at 0 s, and it is the same
 * soundscape, from the same settings, as the one playing.
 *
 * The Biome class (instruments/biomeEngine.ts) is Frond's, verbatim, and only
 * builds on the shared live context. This drives its graph-building methods
 * on an offline context instead, replaying the body of Biome.start() with the
 * page-only parts (the analyser, the visibility listener) left out. If
 * Biome.start() changes upstream, change this to match.
 */
import { Biome, NSTRANDS, randomConfig, type Strand, type MasterState } from "@/components/projects/instruments/engine/instruments/biomeEngine";
import { rng } from "./v3/physarum";

export interface SoundConfig {
  strands: Strand[];
  master: MasterState;
  palette: number[];
  /** Autonomous growth on: strands bloom, wither and drift on the grow timer. */
  grow: boolean;
}

/** The live soundscape's exact current state. */
export function soundConfigOf(b: Biome, grow: boolean): SoundConfig {
  const s = b.snapshot();
  return { strands: s.strands, master: s.master, palette: [...b.palette], grow };
}

/** A soundscape change partway through: at `at` seconds, fade to these voices. */
export interface SoundChange { at: number; strands: Partial<Strand>[]; master: Partial<MasterState>; palette: number[]; }

/**
 * A new soundscape for metronome bar `bar`, the same every time for the same
 * seed: Frond's randomConfig() (biomeEngine.ts, verbatim) run with Math.random
 * swapped for a seeded generator for the length of the call. The volume stays
 * yours.
 */
export function soundForBar(seed: number, bar: number, volume: number): Omit<SoundChange, "at"> {
  const orig = Math.random;
  Math.random = rng((seed ^ Math.imul(bar + 1, 0x9e3779b1) ^ 0x5bd1e995) >>> 0);
  try {
    const c = randomConfig();
    return { strands: c.strands, master: { ...c.master, volume }, palette: c.palette };
  } finally {
    Math.random = orig;
  }
}

/**
 * One voice on the offline context: Biome.start()'s graph, replayed with the
 * page-only parts left out, ending in its own fader so two voices can
 * crossfade. `fadeIn` is the clip's opening: the master gain rises from silence.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function voiceOn(ctx: OfflineAudioContext, cfg: Omit<SoundChange, "at">, brown: AudioBuffer, faderStart: number, fadeIn: boolean): { b: any; fader: GainNode } {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const b = new Biome() as any; // private members are reached on purpose; see the header
  b.apply(cfg.strands, cfg.master); // before "start": the strands are set, not rebuilt
  b.setPalette(cfg.palette);
  b.ctx = ctx;
  b.brown = brown;
  const fader = ctx.createGain(); fader.gain.value = faderStart; fader.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(fader);
  b.comp = comp;
  b.masterGain = ctx.createGain(); b.masterGain.gain.value = fadeIn ? 0 : b.master.volume * 0.4;
  b.masterGain.connect(comp);
  b.masterBreathLfo = ctx.createOscillator(); b.masterBreathLfo.type = "sine"; b.masterBreathLfo.frequency.value = b.master.breathRate;
  b.masterBreathGain = ctx.createGain(); b.masterBreathGain.gain.value = 0;
  b.masterBreathLfo.connect(b.masterBreathGain); b.masterBreathGain.connect(b.masterGain.gain);
  b.masterBreathLfo.start();
  const conv = ctx.createConvolver(); conv.buffer = b.hallIR(ctx, 4.5);
  b.reverbWet = ctx.createGain(); b.reverbWet.gain.value = b.master.reverb;
  const dry = ctx.createGain(); dry.gain.value = 1;
  b.bus = ctx.createGain(); b.bus.gain.value = 0.9;
  b.bus.connect(dry); dry.connect(b.masterGain);
  b.bus.connect(conv); conv.connect(b.reverbWet); b.reverbWet.connect(b.masterGain);
  b.nodes = [];
  for (let i = 0; i < NSTRANDS; i++) b.nodes.push(b.buildStrand(b.strands[i]));
  b.started = true;
  b.muted = false;
  b.applyMaster();
  for (let i = 0; i < NSTRANDS; i++) b.applyStrand(i);
  return { b, fader };
}

/** Equal-power fader ramp, the same curve the live studio uses. */
function ramp(g: GainNode, dir: "in" | "out", at: number, dur: number) {
  if (dur < 0.02) { g.gain.setValueAtTime(dir === "in" ? 1 : 0, at); return; }
  const n = 64, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * Math.PI / 2; c[i] = dir === "in" ? Math.sin(x) : Math.cos(x); }
  g.gain.setValueCurveAtTime(c, at, dur);
}

/** Stop a voice's sources at `when` (it has faded out by then). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function stopVoiceAt(b: any, when: number) {
  for (const st of b.nodes) {
    for (const n of st.sources) (n as OscillatorNode).stop?.(when);
    st.breathLfo.stop(when);
  }
  b.masterBreathLfo.stop(when);
}

/**
 * The soundtrack for `seconds`. `changes` are metronome soundscape changes;
 * each crossfades from the voice before it over `glide` seconds (the live
 * studio's crossfade: the metronome's glide × bar length).
 */
export async function renderSoundOffline(cfg: SoundConfig, seconds: number, sampleRate = 48000, changes: SoundChange[] = [], glide = 0): Promise<AudioBuffer> {
  const frames = Math.max(1, Math.round(seconds * sampleRate));
  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const noise: AudioBuffer = (new Biome() as any).brownNoise(ctx, 4);
  // the clip opens from silence, as before
  let cur = voiceOn(ctx, cfg, noise, 1, true);

  // Growth runs on a window timer live. Offline, the same tick runs at the
  // same interval of AUDIO time, by pausing the render at each tick, on
  // whichever voice is playing then.
  if (cfg.grow) {
    const every = cur.b.growIntervalMs() / 1000;
    for (let t = every; t < seconds; t += every) {
      const at = Math.round(t * sampleRate) / sampleRate; // suspend() wants a render-quantum boundary; it rounds
      ctx.suspend(at).then(() => { cur.b.growTick(); ctx.resume(); }).catch(() => { /* past the end */ });
    }
  }
  // Metronome soundscape changes: a new voice crossfades in over `glide`, and
  // never under 30 ms (the live studio's de-click at glide 0).
  glide = Math.max(0.03, glide);
  // Metronome soundscape changes: a new voice crossfades in over `glide`.
  for (const ch of changes) {
    if (ch.at <= 0 || ch.at >= seconds) continue;
    ctx.suspend(Math.round(ch.at * sampleRate) / sampleRate)
      .then(() => {
        const t = ctx.currentTime;
        const old = cur;
        const nv = voiceOn(ctx, ch, noise, glide < 0.02 ? 1 : 0, false);
        // hold where the previous crossfade has got to (a full-bar glide ends right on this bar)
        old.fader.gain.cancelAndHoldAtTime(t);
        ramp(old.fader, "out", t, glide);
        if (glide >= 0.02) ramp(nv.fader, "in", t, glide);
        stopVoiceAt(old.b, t + glide + 0.05);
        cur = nv;
        ctx.resume();
      })
      .catch(() => { /* two suspends in one render quantum: skip the later */ });
  }
  return ctx.startRendering();
}
