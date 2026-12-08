/* eslint-disable @typescript-eslint/no-explicit-any -- ported from Frond Studio’s SMA Config engine, whose loose typing is kept as is */
/**
 * SMA Config V2 video export: an offline render, not a screen capture.
 *
 * V1's recorder (engine/recorder.ts) points MediaRecorder at the live canvas,
 * so the clip is whatever the screen managed in real time: dropped frames,
 * wall-clock timing, and a 10 s clip takes 10 s. Here the live loop is held,
 * the sequence is restarted, and every frame is produced on purpose: frame n
 * is the simulation after exactly n frames' worth of steps, with the auto
 * drift evaluated at time n/fps, drawn at the export size and handed to a
 * WebCodecs encoder (muxed to MP4 by mediabunny, as Specimens does). It takes
 * as long as it takes, and the file plays at the speed the studio runs at.
 *
 * The simulation's clock is the studio's: one step batch per 60 Hz display
 * frame. A 30 fps export therefore advances two batches per frame and a 24 fps
 * one two or three, so every frame rate shows the same growth in the same time.
 */

/** Display rate the live studio runs at; one `tick` = one live frame. */
export const SIM_HZ = 60;

export interface RenderSpec {
  width: number;
  height: number;
  fps: number;
  seconds: number;
  /** Compression quality, 1 (smallest file) to 100 (largest, cleanest). */
  quality: number;
}

/**
 * Quality → bits per pixel per frame, on a log scale: 1 is 0.02 (heavy
 * compression, visible blocking in the fine trails), 60 about 0.12 (what V1's
 * recorder used), 100 is 0.5 (near-transparent). Fine filaments on black are
 * hard for an encoder, which is why the top end is generous.
 */
export function bitrateFor(spec: Omit<RenderSpec, "seconds">): number {
  const q = Math.max(1, Math.min(100, spec.quality));
  const bpp = 0.02 * Math.pow(25, (q - 1) / 99);
  const W = Math.round(spec.width) & ~1, H = Math.round(spec.height) & ~1;
  return Math.min(200_000_000, Math.max(500_000, Math.round(W * H * spec.fps * bpp)));
}

/**
 * The largest frame that still PLAYS. H.264 level 5.2 allows 8,912,896 pixels
 * a frame (36,864 macroblocks), and that is where QuickTime, phones, hardware
 * decoders and most players stop; above it an encoder may still write a file
 * that nothing opens. Hardware decoders also cap a side at 4096. So: 3840×2160
 * and 4096×2160 fit, a square tops out at 2984×2984, 4096×4096 does not.
 */
export const MAX_SIDE = 4096;
export const MAX_PIXELS = 8_912_896;

/** The nearest playable size with the same shape: even sides, inside both limits. */
export function fitPlayable(w: number, h: number): { width: number; height: number; clamped: boolean } {
  const W = Math.max(2, Math.round(w)), H = Math.max(2, Math.round(h));
  let k = Math.min(1, MAX_SIDE / W, MAX_SIDE / H, Math.sqrt(MAX_PIXELS / (W * H)));
  const out = () => ({ width: Math.floor((W * k) / 2) * 2, height: Math.floor((H * k) / 2) * 2 });
  let r = out();
  while (r.width * r.height > MAX_PIXELS) { k *= 0.999; r = out(); }
  return { ...r, clamped: r.width !== (Math.round(w) & ~1) || r.height !== (Math.round(h) & ~1) };
}

export interface RenderHooks {
  /** The canvas the simulation draws into. */
  source: HTMLCanvasElement;
  /** Put the sequence back to frame 0. */
  restart: () => void;
  /** Advance one live frame at sequence time `t` seconds and draw it. */
  tick: (t: number) => void;
  /** Draw the source once the frame's ticks are done, when `tick` only steps (V4). */
  present?: () => void;
  /** The soundtrack, when there is one: rendered offline (../biomeOffline.ts) for `seconds`. */
  audio?: ((seconds: number) => Promise<AudioBuffer>) | null;
  onProgress?: (done: number, total: number) => void;
  /** Called after each frame with how long it took (ms); may wait, to leave the GPU idle part of the time. */
  pace?: (frameMs: number) => Promise<void>;
  /** Awaited before each frame: resolves at once, or when a paused render is resumed. */
  hold?: () => Promise<void>;
  signal?: AbortSignal;
}

export async function renderSequence(spec: RenderSpec, hooks: RenderHooks): Promise<{ blob: Blob; ext: string; codec: string }> {
  const mb = await import("mediabunny");
  if (typeof VideoEncoder === "undefined") {
    throw new Error("This browser has no WebCodecs video encoder. Chrome, Edge and Safari 17+ have one.");
  }
  const { width: W, height: H } = fitPlayable(spec.width, spec.height); // even, playable
  const total = Math.max(1, Math.round(spec.seconds * spec.fps));
  const bitrate = bitrateFor(spec);
  // Always H.264 in an MP4: it is the one that plays everywhere. No fallback to
  // HEVC/VP9/AV1, which is how a 4096×4096 VP9 file that would not open got made.
  const codec = await mb.getFirstEncodableVideoCodec(["avc"], { width: W, height: H, bitrate });
  if (!codec) throw new Error(`This browser cannot encode ${W}×${H} H.264. Try a smaller size.`);

  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d")!;
  const draw = () => {
    const s = hooks.source;
    const sw = s.width || 1, sh = s.height || 1;
    const scale = Math.max(W / sw, H / sh);
    const dw = sw * scale, dh = sh * scale;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(s, (W - dw) / 2, (H - dh) / 2, dw, dh);
  };

  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
  const video = new mb.CanvasSource(out, { codec, bitrate, bitrateMode: "variable", latencyMode: "quality", keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: spec.fps });

  // The soundtrack is rendered offline alongside the frames (not recorded
  // live: see biomeOffline.ts for why) and laid under them from 0 s.
  let audioSrc: InstanceType<typeof mb.AudioBufferSource> | null = null;
  let audioDone: Promise<AudioBuffer | null> = Promise.resolve(null);
  if (hooks.audio) {
    const ac = await mb.getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: 2, sampleRate: 48000 });
    if (ac) {
      audioSrc = new mb.AudioBufferSource({ codec: ac, bitrate: 192_000 });
      output.addAudioTrack(audioSrc);
      audioDone = hooks.audio(spec.seconds);
    }
  }

  try {
    await output.start();
    hooks.restart();
    let ticks = 0;
    for (let i = 0; i < total; i++) {
      if (hooks.hold) await hooks.hold();
      const f0 = performance.now();
      if (hooks.signal?.aborted) throw new DOMException("Render cancelled", "AbortError");
      // run the live frames that fall inside this output frame
      const until = Math.round(((i + 1) * SIM_HZ) / spec.fps);
      while (ticks < until) { hooks.tick(ticks / SIM_HZ); ticks++; }
      hooks.present?.();
      draw();
      await video.add(i / spec.fps, 1 / spec.fps);
      hooks.onProgress?.(i + 1, total);
      if (hooks.pace) await hooks.pace(performance.now() - f0);
      // let the page breathe so the progress label and the canvas repaint
      else if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
    }
    video.close();
    const pcm = await audioDone;
    if (audioSrc) {
      if (pcm) await audioSrc.add(pcm);
      audioSrc.close();
    }
    await output.finalize();
    const buf = (output.target as InstanceType<typeof mb.BufferTarget>).buffer;
    if (!buf) throw new Error("The encoder produced no file.");
    return { blob: new Blob([buf], { type: "video/mp4" }), ext: "mp4", codec };
  } catch (e) {
    if (output.state === "started") await output.cancel().catch(() => undefined);
    throw e;
  }
}
