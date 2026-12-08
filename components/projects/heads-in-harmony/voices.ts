/**
 * Heads in Harmony: voice loading.
 *
 * Everything the choir sings is a recording (ElevenLabs takes). They start
 * loading when the page opens, decoded with an OfflineAudioContext (which
 * needs no user gesture), so the first tap sings at once. Buffers are shared
 * with the live AudioContext the choir creates on that tap.
 */

export const VOICE_BASE = "/heads-in-harmony/voices/";

export type SampleInfo = { file: string; midi?: number; loopStart?: number; loopEnd?: number; gain?: number };

/** A sung voice recorded at a few pitches; each note uses the nearest one. */
export type VoiceSet = { take: number; label: string; octave: number; samples: SampleInfo[] };

/** The heavenly horns: a horn section, deep to high, holding one long D major chord (looped between loopStart and loopEnd). */
export type HornsInfo = { chord: { file: string; loopStart: number; loopEnd: number; gain?: number } };

/** Diana's narration takes, with when each word is spoken. */
export type NarrationInfo = { take: number; label: string; file: string; words: [number, string][] };

export type TakeInfo = {
  file: string;
  bars: number;
  take: number;
  /** Shown under the head (Mercury's percussion styles); otherwise "Loop n". */
  label?: string;
  gain?: number;
  /** Seconds of ring-out after the last bar. */
  tail?: number;
  /** Chord names per bar (Apollo's choir takes). */
  chords?: string[];
};

export const MANIFESTS = {
  samples: "voices.json",
  mercury: "mercury/loops.json",
  apollo: "apollo/choirs.json",
  ceres: "ceres/harmony.json",
  bacchus: "bacchus/tenors.json",
  diana: "diana/narration.json",
  horns: "horns/horns.json",
} as const;

let decoder: BaseAudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer>>();
const manifests = new Map<string, Promise<unknown>>();

function decodeContext() {
  if (!decoder) {
    const OAC =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    decoder = new OAC(2, 1, 44100);
  }
  return decoder;
}

export function loadManifest<T>(path: string): Promise<T> {
  let p = manifests.get(path);
  if (!p) {
    p = fetch(VOICE_BASE + path).then((r) => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.json();
    });
    manifests.set(path, p);
    p.catch(() => manifests.delete(path));
  }
  return p as Promise<T>;
}

export function loadBuffer(file: string): Promise<AudioBuffer> {
  let p = buffers.get(file);
  if (!p) {
    p = fetch(VOICE_BASE + file)
      .then((r) => {
        if (!r.ok) throw new Error(`${file}: ${r.status}`);
        return r.arrayBuffer();
      })
      .then((data) => decodeContext().decodeAudioData(data));
    buffers.set(file, p);
    p.catch(() => buffers.delete(file));
  }
  return p;
}

let preloading: Promise<void> | null = null;

/**
 * Load every voice: first the one-shot samples and each head's first take,
 * then the other takes one by one in the background.
 */
export function preloadVoices() {
  if (preloading) return preloading;
  preloading = (async () => {
    const [samples, mercury, apollo, ceres, bacchus, diana, horns] = await Promise.all([
      loadManifest<Record<string, SampleInfo | string>>(MANIFESTS.samples),
      loadManifest<TakeInfo[]>(MANIFESTS.mercury),
      loadManifest<TakeInfo[]>(MANIFESTS.apollo),
      loadManifest<VoiceSet[]>(MANIFESTS.ceres),
      loadManifest<TakeInfo[]>(MANIFESTS.bacchus),
      loadManifest<NarrationInfo[]>(MANIFESTS.diana),
      loadManifest<HornsInfo>(MANIFESTS.horns),
    ]);
    const oneShots = Object.values(samples).filter((v): v is SampleInfo => typeof v === "object");
    // First what every head sings by default...
    await Promise.all(
      [
        ...oneShots,
        ...(ceres[0]?.samples ?? []),
        apollo[0],
        mercury[0],
        bacchus[0],
        diana[0],
      ].map((s) => s && loadBuffer(s.file)),
    );
    // ...then the other takes, one at a time.
    const rest = [
      ...apollo.slice(1),
      ...bacchus.slice(1),
      horns.chord,
      ...ceres.slice(1).flatMap((c) => c.samples),
      ...diana.slice(1),
      ...mercury.slice(1),
    ];
    for (const t of rest) await loadBuffer(t.file).catch(() => {});
  })();
  preloading.catch(() => (preloading = null));
  return preloading;
}
