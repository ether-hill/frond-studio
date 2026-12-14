// Kitchen Score soundscapes: the styles and the one set of rules that turns the data into notes.
// Used by the soundscapes page (soundscapes/index.html) and by the main page (index.html).
window.KS = (() => {
const BASE = new URL('.', document.currentScript.src).href;

// ---------- pitch
const MAJ = [0,2,4,5,7,9,11], MIN = [0,2,3,5,7,8,10], PMAJ = [0,2,4,7,9], PMIN = [0,3,5,7,10];
const TIZ_MIN = [0,2,3,7,8], SALENDRO = [0,2.4,4.8,7.2,9.6], DEGUNG = [0,1,5,7,8];
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
function sm(root, scale, deg){ const n = scale.length, o = Math.floor(deg / n); return root + 12 * o + scale[deg - o * n]; }
function near(reg, root, scale, deg){ const m = sm(root, scale, deg); return m + 12 * Math.round((reg - m) / 12); }

// ---------- samples (the instrument recordings the main page already uses)
const SF = {}; let SF2 = new Set(), HAVE = null, decoder = null;
// sf2/index.json is a list of instruments, or (on the published site) each instrument with just the notes kept for it
const sf2Ready = fetch(BASE + 'sf2/index.json').then(r => r.ok ? r.json() : []).catch(() => []).then(l => { if (Array.isArray(l)) SF2 = new Set(l); else { HAVE = l; SF2 = new Set(Object.keys(l)); } });
const SF_NOTES = []; for (let o = 1; o <= 7; o++) for (const n of ['C','Eb','Gb','A']) SF_NOTES.push(n + o);
const noteMidi = n => ({C:0, Eb:3, Gb:6, A:9})[n.replace(/\d/, '')] + 12 * (+n.slice(-1) + 1);
function onsetOf(b){
  const d = b.getChannelData(0); let peak = 0; for (let i = 0; i < d.length; i += 16) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i]) > peak * .3) return Math.max(0, i / b.sampleRate - .012);
  return 0;
}
function loadIns(ins){
  if (SF[ins]) return SF[ins].ready;
  decoder = decoder || new OfflineAudioContext(1, 1, 44100);
  const o = SF[ins] = { buf:{}, on:{} }, dir = SF2.has(ins) ? 'sf2' : 'sf';
  o.ready = Promise.all(((HAVE && HAVE[ins]) || SF_NOTES).map(n => fetch(`${BASE}${dir}/${ins}/${n}.mp3`).then(r => r.arrayBuffer()).then(a => decoder.decodeAudioData(a))
    .then(b => { o.buf[noteMidi(n)] = b; o.on[noteMidi(n)] = onsetOf(b); }).catch(() => {}))).then(() => { o.done = true; });
  return o.ready;
}

// ---------- voices. Every voice is (engine, destination, time, midi, loudness, length, extra)
function smp(ins, o = {}){
  const f = (E, dest, t, m, vel, dur, x = {}) => {
    const S = SF[ins]; if (!S) return;
    let best = null; for (const k in S.buf) if (best == null || Math.abs(k - m) < Math.abs(best - m)) best = +k;
    if (best == null) return;
    const c = E.ctx, src = c.createBufferSource(), g = c.createGain(); src.buffer = S.buf[best];
    src.playbackRate.value = Math.pow(2, (m - best) / 12);
    const a = o.atk || .005, r = o.rel || .14, d = Math.max(a + .02, dur), lv = vel * (o.gain || 1) * 3;
    if (o.glide && x.from != null && x.from !== m){ src.detune.setValueAtTime((x.from - m) * 100, t); src.detune.linearRampToValueAtTime(0, t + o.glide); }
    else if (o.scoop){ src.detune.setValueAtTime((x.trend < 0 ? 1 : -1) * o.scoop * 100, t); src.detune.linearRampToValueAtTime(0, t + .09); }
    if (o.vib){ const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.rate || 5.4; lg.gain.setValueAtTime(0, t + .12); lg.gain.linearRampToValueAtTime(o.vib, t + .4); l.connect(lg); lg.connect(src.detune); l.start(t); l.stop(t + d + r + .05); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lv, t + a); g.gain.setValueAtTime(lv, t + d); g.gain.linearRampToValueAtTime(0, t + d + r);
    src.connect(g); g.connect(dest); src.start(t, a < .04 ? (S.on[best] || 0) : 0); src.stop(t + d + r + .05);
  };
  f.ins = ins; return f;
}
function tone(E, dest, t, o){
  const c = E.ctx, os = c.createOscillator(), g = c.createGain(), a = o.atk || .001; os.type = o.type || 'sine';
  os.frequency.setValueAtTime(o.f0, t); if (o.f1) os.frequency.exponentialRampToValueAtTime(o.f1, t + (o.sweep || .05));
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.vel, t + a); g.gain.exponentialRampToValueAtTime(.0005, t + a + o.dec);
  os.connect(g); g.connect(dest); os.start(t); os.stop(t + a + o.dec + .03);
}
function burst(E, dest, t, o){
  const c = E.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), a = o.atk || .001; s.buffer = E.noise;
  f.type = o.type || 'highpass'; f.frequency.value = o.f; f.Q.value = o.q || .7;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.vel, t + a); g.gain.exponentialRampToValueAtTime(.0005, t + a + o.dec);
  s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + a + o.dec + .03);
}
// drums, all synthesised
const DR = {
  kick808: (E, d, t, v = 1) => tone(E, d, t, { f0:125, f1:46, sweep:.1, dec:.3, vel:v }),
  kick909: (E, d, t, v = 1) => { tone(E, d, t, { f0:200, f1:50, sweep:.045, dec:.24, vel:v }); burst(E, d, t, { f:3500, dec:.012, vel:v * .22 }); },
  kickSoft: (E, d, t, v = 1) => tone(E, d, t, { f0:105, f1:48, sweep:.06, dec:.2, vel:v * .8 }),
  snare: (E, d, t, v = 1) => { tone(E, d, t, { type:'triangle', f0:215, f1:170, dec:.1, vel:v * .4 }); burst(E, d, t, { f:1800, dec:.15, vel:v * .5 }); },
  snareE: (E, d, t, v = 1) => { burst(E, d, t, { type:'bandpass', f:2200, q:.8, dec:.11, vel:v * .8 }); tone(E, d, t, { f0:330, f1:180, sweep:.04, dec:.06, vel:v * .3 }); },
  clap: (E, d, t, v = 1) => { for (let i = 0; i < 3; i++) burst(E, d, t + i * .011, { type:'bandpass', f:1300, q:1.2, dec:i < 2 ? .02 : .16, vel:v * .7 }); },
  hat: (E, d, t, v = 1) => burst(E, d, t, { f:7500, dec:.035, vel:v * .32 }),
  tick: (E, d, t, v = 1) => burst(E, d, t, { f:9000, dec:.018, vel:v * .3 }),
  shaker: (E, d, t, v = 1) => burst(E, d, t, { type:'bandpass', f:5200, q:1.5, atk:.012, dec:.05, vel:v * .5 }),
  cowbell: (E, d, t, v = 1) => { tone(E, d, t, { type:'square', f0:540, dec:.2, vel:v * .16 }); tone(E, d, t, { type:'square', f0:800, dec:.2, vel:v * .16 }); },
  rim: (E, d, t, v = 1) => { tone(E, d, t, { type:'triangle', f0:1750, dec:.025, vel:v * .5 }); burst(E, d, t, { type:'bandpass', f:3000, q:2, dec:.012, vel:v * .5 }); },
  tom: f => (E, d, t, v = 1) => tone(E, d, t, { f0:f * 1.6, f1:f, sweep:.05, dec:.2, vel:v * .7 }),
  zap: (E, d, t, v = 1) => tone(E, d, t, { f0:2400, f1:90, sweep:.09, dec:.1, vel:v * .45 }),
  click: (E, d, t, v = 1) => burst(E, d, t, { f:5000, dec:.005, vel:v * .7 }),
  blip: f => (E, d, t, v = 1) => tone(E, d, t, { f0:f, dec:.05, vel:v * .35 }),
  brush: (E, d, t, v = 1) => burst(E, d, t, { type:'bandpass', f:2600, q:.7, atk:.03, dec:.12, vel:v * .4 }),
  kdLo: (E, d, t, v = 1) => { tone(E, d, t, { f0:150, f1:78, sweep:.06, dec:.3, vel:v * .45 }); burst(E, d, t, { type:'bandpass', f:500, q:2, dec:.02, vel:v * .4 }); },
  kdHi: (E, d, t, v = 1) => { tone(E, d, t, { type:'triangle', f0:430, f1:380, dec:.05, vel:v * .3 }); burst(E, d, t, { type:'bandpass', f:2200, q:3, dec:.03, vel:v * .5 }); },
  kecrek: (E, d, t, v = 1) => { burst(E, d, t, { type:'bandpass', f:6500, q:3, dec:.03, vel:v * .5 }); burst(E, d, t, { f:9000, dec:.015, vel:v * .2 }); },
  gong: f => (E, d, t, v = 1) => { [[1, .3, 4.5], [1.006, .2, 4.5], [2.02, .12, 3], [2.71, .06, 2], [3.4, .04, 1.2]].forEach(([r, a, dec]) => tone(E, d, t, { f0:f * r * 1.02, f1:f * r, sweep:.5, atk:.006, dec, vel:v * a })); },
  crash: (E, d, t, v = 1) => { burst(E, d, t, { f:5000, dec:1.3, vel:v * .22 }); burst(E, d, t, { type:'bandpass', f:8500, q:1, dec:.8, vel:v * .16 }); },
};
const perc = fn => (E, d, t, m, vel) => fn(E, d, t, vel);
// synth voices
const V = {
  sub808: (long = 1) => (E, dest, t, m, vel, dur) => {
    const c = E.ctx, g = c.createGain(), f = hz(m), len = Math.max(.25, dur * long);
    for (const [type, a] of [['sine', 1], ['triangle', .22]]){ const o = c.createOscillator(), og = c.createGain(); o.type = type; og.gain.value = a;
      o.frequency.setValueAtTime(f * 2, t); o.frequency.exponentialRampToValueAtTime(f, t + .04); o.connect(og); og.connect(g); o.start(t); o.stop(t + len + .3); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * .3, t + .004); g.gain.exponentialRampToValueAtTime(vel * .16, t + len); g.gain.linearRampToValueAtTime(0, t + len + .25); g.connect(dest);
  },
  moog: (cut = 700) => (E, dest, t, m, vel, dur) => {
    const c = E.ctx, lp = c.createBiquadFilter(), g = c.createGain(); lp.type = 'lowpass'; lp.Q.value = 5;
    lp.frequency.setValueAtTime(cut * 4, t); lp.frequency.exponentialRampToValueAtTime(cut, t + .14);
    for (const [type, mul, a] of [['sawtooth', 1, .5], ['square', .5, .35]]){ const o = c.createOscillator(), og = c.createGain(); o.type = type; o.frequency.value = hz(m) * mul; og.gain.value = a; o.connect(og); og.connect(lp); o.start(t); o.stop(t + dur + .1); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + .005); g.gain.setValueAtTime(vel, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur + .05); lp.connect(g); g.connect(dest);
  },
  // a pair of detuned oscillators through a filter that opens as the ingredient gets more common
  lead: (type, dec = .22) => (E, dest, t, m, vel, dur, x = {}) => {
    const c = E.ctx, lp = c.createBiquadFilter(), g = c.createGain(), p = x.p == null ? .6 : x.p, cut = 900 + 4600 * p; lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(cut * 1.8, t); lp.frequency.exponentialRampToValueAtTime(cut, t + .1);
    for (const det of [-5, 5]){ const o = c.createOscillator(); o.type = type; o.frequency.value = hz(m); o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dur + dec + .05); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * .17, t + .004); g.gain.exponentialRampToValueAtTime(vel * .09, t + dur); g.gain.exponentialRampToValueAtTime(.0005, t + dur + dec); lp.connect(g); g.connect(dest);
  },
  // the 303: the filter opens and squelches harder the more common the ingredient is
  acid: () => (E, dest, t, m, vel, dur, x = {}) => {
    const c = E.ctx, o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain(), p = x.p || 0, acc = x.acc ? 1.5 : 1, base = 240 + 2600 * Math.pow(p, 1.3);
    o.type = 'sawtooth'; if (x.from != null && x.k % 2){ o.frequency.setValueAtTime(hz(x.from), t); o.frequency.exponentialRampToValueAtTime(hz(m), t + .05); } else o.frequency.setValueAtTime(hz(m), t);
    lp.type = 'lowpass'; lp.Q.value = 6 + 9 * p; lp.frequency.setValueAtTime(Math.min(11000, base * 3 * acc), t); lp.frequency.exponentialRampToValueAtTime(base, t + .17);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * .3 * acc, t + .004); g.gain.setValueAtTime(vel * .3 * acc, t + dur * .75); g.gain.linearRampToValueAtTime(0, t + dur + .02);
    o.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + .06);
  },
  // a steel guitar in the manner of Rudi Wairata: a plucked recording for the attack over a sung body that slides.
  // It glides from the note before, or scoops into the first one (up while the curve rises, down while it falls);
  // the note swells in, a slow wide vibrato blooms late, and it sighs away downwards at the end
  steel: (ins, o = {}) => {
    const pluck = smp(ins, { atk:.03, rel:.5, glide:o.glide, scoop:o.scoop, vib:o.vib, rate:o.rate, gain:o.pluck == null ? .55 : o.pluck });
    const f = (E, dest, t, m, vel, dur, x = {}) => {
      pluck(E, dest, t, m, vel, dur, x);
      const c = E.ctx, g = c.createGain(), lp = c.createBiquadFilter(), a = o.swell || .12, d = Math.max(a + .08, dur), rel = o.rel || .6, gl = Math.min((o.glide || .2) * (x.slow || 1), d * .8);
      const from = x.from != null && x.from !== m ? x.from : m - (x.trend < 0 ? -1 : 1) * (o.scoop || 2), end = t + d + rel + .05;
      lp.type = 'lowpass'; lp.Q.value = .7; lp.frequency.value = 1500 + 1700 * (x.p == null ? .5 : x.p);
      const oscs = [['triangle', 1, .5], ['sine', 2, .16], ['sawtooth', 1, .06]].map(([type, mul, amp]) => { const os = c.createOscillator(), og = c.createGain(); os.type = type; og.gain.value = amp;
        os.frequency.setValueAtTime(hz(from) * mul, t); os.frequency.exponentialRampToValueAtTime(hz(m) * mul, t + gl);
        if (o.fall){ os.frequency.setValueAtTime(hz(m) * mul, t + d); os.frequency.exponentialRampToValueAtTime(hz(m - o.fall) * mul, t + d + rel); }
        os.connect(og); og.connect(lp); os.start(t); os.stop(end); return os; });
      const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.rate || 4.6; lg.gain.setValueAtTime(0, t + gl); lg.gain.linearRampToValueAtTime(o.vib || 22, t + gl + .5);
      l.connect(lg); oscs.forEach(os => lg.connect(os.detune)); l.start(t); l.stop(end);
      const lv = vel * (o.body || .2);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lv, t + a); g.gain.linearRampToValueAtTime(lv * .7, t + d); g.gain.linearRampToValueAtTime(0, t + d + rel); lp.connect(g); g.connect(dest);
    };
    f.ins = ins; return f;
  },
  bleep: () => (E, dest, t, m, vel, dur) => { tone(E, dest, t, { f0:hz(m) * 1.01, f1:hz(m), sweep:.03, atk:.004, dec:.28 + dur * .5, vel:vel * .5 }); tone(E, dest, t, { f0:hz(m) * 2, atk:.002, dec:.08, vel:vel * .12 }); },
};
const ON16 = [0,8,4,12,2,10,6,14,3,11,7,15,1,9,5,13], OFF16 = [2,6,10,14,0,4,8,12,3,7,11,15,1,5,9,13];

// ---------- the soundscapes. In every one the same rules turn the data into notes (see plan and schedStep)
// a wave on the shore, to mark a new decade in the island styles: one of six recorded waves (see waves/README.txt),
// never the same one twice running, each a little slower or faster and louder or softer than the last
const WAVES = []; let wavesReady = null, lastWave = -1;
const loadWaves = () => wavesReady = wavesReady || Promise.all([1, 2, 3, 4, 5, 6].map(i => { decoder = decoder || new OfflineAudioContext(1, 1, 44100);
  return fetch(`${BASE}waves/wave${i}.m4a`).then(r => r.arrayBuffer()).then(a => decoder.decodeAudioData(a)).then(b => { WAVES.push(b); }).catch(() => {}); }));
const WAVE = (E, d, t, v) => {
  if (!WAVES.length){ burst(E, d, t, { type:'lowpass', f:1100, q:.4, atk:.8, dec:1.8, vel:v * .5 }); burst(E, d, t + .5, { f:5000, atk:.5, dec:1.2, vel:v * .06 }); return; } // not loaded: a synthetic wash
  let i = Math.floor(Math.random() * WAVES.length); if (i === lastWave && WAVES.length > 1) i = (i + 1) % WAVES.length; lastWave = i;
  const c = E.ctx, src = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
  src.buffer = WAVES[i]; src.playbackRate.value = .85 + Math.random() * .3; g.gain.value = v * (.5 + Math.random() * .35); p.pan.value = Math.random() * .8 - .4;
  src.connect(g); g.connect(p); p.connect(d); src.start(t);
};
// ---- v3: a written tune, played more or less fully. The pitch no longer follows the curve. The ingredient decides how
// much of the tune is heard: when it is rare only the main note of each bar sounds, softly; as it gets more common the
// rest of the phrase fills in and it plays louder; above half its peak a second voice joins in harmony, and near the peak
// a third doubles it an octave up. The band follows the same rules as before.
// A tune is written bar by bar as [step, note, length]; the notes most worth keeping come first when notes are dropped
const CHROM = [0,1,2,3,4,5,6,7,8,9,10,11];
const tune = bars => bars.map(b => { const ev = b.map(e => [...e]); [...ev].sort((x, y) => (x[0] ? 1 : 0) - (y[0] ? 1 : 0) || (x[0] % 8 ? 1 : 0) - (y[0] % 8 ? 1 : 0) || y[2] - x[2] || x[0] - y[0]).forEach((e, r) => { e[3] = r; }); return ev; });
const ALL16 = [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15];
// the low drums of a hula
const PAHU = DR.tom(88), PAHU2 = DR.tom(132);
const STYLES0 = {
  hula3: { name:'Hula ballad v3', short:'A written steel tune, sixteen bars', bpm:98, steps:16, div:4, bars:2, swing:.14, close:true, root:53, scale:CHROM,
    // F | F | C7 | C7 | C7 | C7 | F | F7 | Bb | Bbm | F | D7 | G7 | C7 | F | C7: the old Hawaiian song form, with its turnaround
    chords:[[0,4,7],[0,4,7],[7,11,5,2],[7,11,5,2],[7,11,5,2],[7,11,5,2],[0,4,7],[0,4,10,7],[5,9,0],[5,8,0],[0,4,7],[9,1,7,4],[2,6,0,9],[7,11,5,2],[0,4,7],[7,11,5,2]],
    blurb:'A slow Hawaiian song with a real tune, in the manner of Rudi Wairata. The steel guitar plays more of the tune, and more strongly, the more common the ingredient is; a second steel joins in harmony above half its peak.',
    clock:[{ v:DR.kickSoft, steps:[0,8], vel:.6 }, { v:DR.brush, steps:[4,12], vel:.6 }], marker:WAVE,
    hat:{ name:'Shaker', v:DR.shaker, order:[2,6,10,14,0,4,8,12] },
    lead:{ name:'Steel guitar', v:V.steel('electric_guitar_clean', { glide:.26, scoop:3, vib:26, rate:4.4, swell:.12, fall:1 }), hv:V.steel('electric_guitar_clean', { glide:.26, scoop:3, vib:20, rate:4.4, swell:.18, pluck:.3 }),
      scale:CHROM, base:65, span:9, max:4, order:[0,8,4,12], motif:[0], legato:true, harm:true, gain:1.6, rev:.55, dly:.18,
      tune:tune([[[0,4,6],[6,7,2],[8,9,8]], [[0,7,6],[6,4,2],[8,0,8]], [[0,2,6],[6,4,2],[8,7,6],[14,4,2]], [[0,2,12],[12,0,2],[14,2,2]],
        [[0,4,6],[6,7,2],[8,11,4],[12,9,4]], [[0,7,6],[6,5,2],[8,4,8]], [[0,0,6],[6,2,2],[8,4,6],[14,7,2]], [[0,9,6],[6,7,2],[8,10,8]],
        [[0,14,8],[8,12,4],[12,9,4]], [[0,13,12],[12,12,4]], [[0,12,6],[6,9,2],[8,7,8]], [[0,13,8],[8,9,4],[12,7,4]],
        [[0,14,8],[8,12,4],[12,9,4]], [[0,11,6],[6,9,2],[8,7,4],[12,5,4]], [[0,4,6],[6,7,2],[8,12,8]], [[0,9,4],[4,7,4],[8,4,4],[12,2,4]]]) },
    comps:[
      { name:'Double bass', v:smp('acoustic_bass'), mode:'bass', alt:'fifth', reg:41, order:[0,8,4,12,6,14], len:3, gain:.85 },
      { name:'Ukulele', v:smp('acoustic_guitar_nylon'), mode:'chord', strum:true, reg:69, order:[4,12,6,14,2,10,0,8], len:1, gain:.4, pan:-.3 },
      { name:'Vibraphone', v:smp('vibraphone'), mode:'arp', reg:72, order:[2,6,10,14,0,4,8,12], len:3, gain:.3, pan:.35, rev:.3 },
      { name:'Choir', v:smp('choir_aahs', { atk:.12, rel:.5 }), mode:'chord', reg:62, order:[0,8,4,12], len:7, gain:.16, rev:.5 },
      { name:'Rhythm guitar', v:smp('acoustic_guitar_steel'), mode:'arp', reg:57, order:[0,3,6,8,11,14,4,12], len:2, gain:.32, pan:.45 },
      { name:'Harp', v:smp('orchestral_harp'), mode:'arp', reg:74, order:[14,6,10,2,12,4,8,0], len:2, gain:.42, pan:-.4, rev:.35 } ] },
  calung3: { name:'Calung v3', short:'A written bamboo tune, eight bars', bpm:126, steps:16, div:4, bars:2, close:true, root:62, scale:SALENDRO,
    chords:[[0,2,3],[0,2,3],[1,3,4],[0,2,3],[2,3,5],[1,3,4],[0,2,3],[0,2,3]],
    blurb:'Sundanese calung after Darso, with a real tune in salendro. The bamboo plays more of the tune, rolling its notes, the more common the ingredient is; a second calung joins in harmony above half its peak. Kendang keep time and a gong marks each decade.',
    clock:[{ v:DR.kdLo, steps:[0,6,10] }, { v:DR.kdHi, steps:[4,12,14,15], vel:.8 }], marker:DR.gong(hz(38)),
    hat:{ name:'Kecrek', v:DR.kecrek, order:OFF16 },
    lead:{ name:'Calung (xylophone)', v:smp('xylophone'), base:62, span:9, max:8, order:[0,8,4,12,2,10,6,14], motif:[0], len:1.6, roll:true, harm:true, gain:2.2, rev:.2,
      tune:tune([[[0,5,2],[2,5,2],[4,6,2],[6,5,2],[8,3,2],[10,3,2],[12,2,2],[14,3,2]], [[0,5,2],[2,5,2],[4,6,2],[6,7,2],[8,6,2],[10,5,2],[12,3,2],[14,5,2]],
        [[0,6,2],[2,6,2],[4,7,2],[6,6,2],[8,5,2],[10,5,2],[12,3,2],[14,5,2]], [[0,3,2],[2,2,2],[4,3,2],[6,5,2],[8,3,2],[10,2,2],[12,0,2],[14,2,2]],
        [[0,5,2],[2,6,2],[4,7,2],[6,7,2],[8,8,2],[10,7,2],[12,6,2],[14,5,2]], [[0,6,2],[2,5,2],[4,3,2],[6,5,2],[8,6,2],[10,5,2],[12,3,2],[14,2,2]],
        [[0,3,2],[2,3,2],[4,5,2],[6,3,2],[8,2,2],[10,2,2],[12,0,2],[14,2,2]], [[0,3,2],[2,5,2],[4,3,2],[6,2,2],[8,0,8]]]) },
    comps:[
      { name:'Bass guitar', v:smp('electric_bass_finger'), mode:'bass', alt:'fifth', reg:40, order:[0,6,8,14,4,12,10,2], len:1.5, gain:.5 },
      { name:'Low calung (marimba)', v:smp('marimba'), mode:'arp', reg:57, order:[1,3,5,7,9,11,13,15,2,6,10,14,0,4,8,12], len:1, gain:.25, pan:-.35 },
      { name:'Kacapi (zither)', v:smp('koto'), mode:'arp', reg:69, order:ON16, len:1.5, gain:.3, pan:.35 },
      { name:'Suling (flute)', v:smp('shakuhachi', { atk:.04, rel:.3, vib:14, scoop:1 }), mode:'mel', reg:76, order:[0,8,4,12], len:6, gain:.22, pan:.2, rev:.4 },
      { name:'Woodblock', v:smp('woodblock'), mode:'fixed', midi:76, order:[3,7,11,15,1,5,9,13], len:.5, gain:.8, pan:-.45 },
      { name:'Kalimba', v:smp('kalimba'), mode:'chord', reg:74, order:[0,8,4,12,6,14,2,10], len:1.5, gain:.55, pan:.45, rev:.2 } ] },
  electro3: { name:'Electro v3', short:'A written synth tune, eight bars', bpm:118, steps:16, div:4, bars:2, close:true, root:57, scale:MIN,
    chords:[[0,2,4],[5,7,9],[2,4,6],[6,8,10],[0,2,4],[5,7,9],[2,4,6],[6,8,10]],
    blurb:'Machine pop with a real tune. A square-wave synth plays more of the tune, and more strongly, the more common the ingredient is; a second synth joins in harmony above half its peak. Octave bass, string machine and a steady kick behind.',
    clock:[{ v:DR.kick909, steps:[0,4,8,12] }, { v:DR.snareE, steps:[4,12], vel:.55 }], marker:DR.crash,
    hat:{ name:'Hi-hat', v:DR.tick, order:OFF16 },
    lead:{ name:'Square synth', v:V.lead('square', .16), scale:PMIN, base:69, span:9, max:6, order:[0,8,4,12,2,10], motif:[0], len:1.4, harm:true, gain:1.5, dly:.28, rev:.14,
      tune:tune([[[0,0,2],[2,2,2],[4,3,4],[8,2,2],[10,3,2],[12,4,4]], [[0,3,4],[4,2,2],[6,3,2],[8,5,8]], [[0,4,2],[2,3,2],[4,2,4],[8,3,2],[10,2,2],[12,1,4]], [[0,2,6],[6,1,2],[8,0,8]],
        [[0,2,2],[2,3,2],[4,5,4],[8,3,2],[10,5,2],[12,6,4]], [[0,5,4],[4,3,2],[6,5,2],[8,7,8]], [[0,6,2],[2,5,2],[4,3,4],[8,5,2],[10,3,2],[12,2,4]], [[0,3,6],[6,2,2],[8,0,8]]]) },
    comps:[
      { name:'Octave bass', v:V.moog(520), mode:'bass', alt:'oct', reg:38, order:[0,8,4,12,2,10,6,14], len:.9, gain:.5 },
      { name:'String machine', v:smp('synth_strings_1', { atk:.03, rel:.25 }), mode:'chord', reg:62, order:[0,8,4,12,6,14,2,10], len:3, gain:.26, rev:.3 },
      { name:'Square arpeggio', v:V.lead('square', .1), mode:'arp', reg:69, order:ON16, len:.7, gain:.4, pan:.35 },
      { name:'Vocoder voice', v:smp('lead_6_voice'), mode:'mel', reg:65, order:[0,8,6,14,4,12,2,10], len:2, gain:.45, pan:-.3 },
      { name:'Zap', v:perc(DR.zap), mode:'perc', order:[6,14,3,11,7,15,2,10], gain:.45, pan:.4 },
      { name:'Glockenspiel', v:smp('glockenspiel'), mode:'mel', reg:84, order:[0,12,8,4,14,6,10,2], len:2, gain:.45, pan:-.25, rev:.3 } ] },
  e808: { name:'808 low and slow', short:'Half-time 808 with bell keys', bpm:74, steps:16, div:4, bars:2, root:53, scale:MIN, chords:[[0,2,4],[5,7,9],[2,4,6],[6,8,10]],
    blurb:'A slow, heavy 808 beat. Bell keys play the tune through an echo, and the top companion is the booming 808 bass.',
    clock:[{ v:DR.kick808, steps:[0,10] }, { v:DR.clap, steps:[8], vel:.8 }], marker:DR.crash,
    hat:{ name:'Hi-hat', v:DR.hat, order:[0,4,8,12,2,6,10,14,3,11,7,15,1,9,5,13] },
    lead:{ name:'Bell keys', v:smp('electric_piano_2'), scale:PMIN, base:65, span:9, max:9, order:[0,6,10,3,12,8,14,4,2], motif:[0,0,1,-1, 0,0,1,0, 0,0,-1,0, 1,0,2,0], len:3, gain:2, dly:.35, rev:.25 },
    comps:[
      { name:'808 bass', v:V.sub808(1), mode:'bass', reg:38, order:[0,10,6,3,14,8,12,7], len:3, gain:.85 },
      { name:'Warm pad', v:smp('pad_2_warm', { atk:.05, rel:.4 }), mode:'chord', reg:60, order:[0,8,4,12,6,14,2,10], len:4, gain:.3, rev:.4 },
      { name:'Vibraphone', v:smp('vibraphone'), mode:'arp', reg:67, order:ON16, len:2, gain:.4, pan:.35, dly:.2 },
      { name:'Crystal', v:smp('fx_3_crystal'), mode:'mel', reg:79, order:[2,10,6,14,4,12,0,8], len:2, gain:.55, pan:-.35, rev:.4 },
      { name:'Cowbell', v:perc(DR.cowbell), mode:'perc', order:[2,7,10,15,4,12,0,8], gain:1.2, pan:.4 },
      { name:'Rimshot', v:perc(DR.rim), mode:'perc', order:[4,12,7,15,10,2,14,6], gain:1.2, pan:-.4 } ] },
  electro: { name:'808 electro', short:'Fast electro-funk, saw lead', bpm:122, steps:16, div:4, bars:2, root:52, scale:MIN, chords:[[0,2,4],[0,2,4],[5,7,9],[6,8,10]],
    blurb:'Early-eighties electro on an 808: a syncopated kick, a buzzing saw synth for the tune, robot voice, cowbell and zaps.',
    clock:[{ v:DR.kick808, steps:[0,6,10] }, { v:DR.snareE, steps:[4,12], vel:.8 }], marker:DR.crash,
    hat:{ name:'Hi-hat', v:DR.hat, order:OFF16 },
    lead:{ name:'Saw synth', v:V.lead('sawtooth', .18), scale:PMIN, base:64, span:9, max:12, order:[0,3,6,8,11,14,2,10,4,12,5,13], motif:[0,0,1,0, 2,0,1,0, 0,-1,0,1, 0,2,1,0], len:.9, gain:2.2, dly:.3, rev:.15 },
    comps:[
      { name:'808 bass', v:V.sub808(.8), mode:'bass', reg:40, order:[0,3,6,10,8,14,11,4], len:1.5, gain:.85 },
      { name:'String machine', v:smp('synth_strings_1', { atk:.02, rel:.2 }), mode:'chord', reg:62, order:[0,6,12,3,10,8,14,4], len:2, gain:.3, rev:.3 },
      { name:'Robot voice', v:smp('lead_6_voice'), mode:'mel', reg:67, order:[4,12,0,8,6,14,2,10], len:2, gain:.4, pan:.3, dly:.2 },
      { name:'Calliope', v:smp('lead_3_calliope'), mode:'arp', reg:74, order:[2,5,8,11,14,1,4,7,10,13,0,3,6,9,12,15], len:.8, gain:.24, pan:-.35 },
      { name:'Cowbell', v:perc(DR.cowbell), mode:'perc', order:[0,3,6,8,11,14,4,12], gain:1, pan:.4 },
      { name:'Zap', v:perc(DR.zap), mode:'perc', order:[7,15,3,11,5,13,1,9], gain:.5, pan:-.4 } ] },
  autobahn: { name:'Motorway', short:'Sequenced square-wave arpeggio', bpm:118, steps:16, div:4, bars:2, root:62, scale:MAJ, chords:[[0,2,4],[0,2,4],[3,5,7],[4,6,8]],
    blurb:'In the spirit of Kraftwerk: a strict sequencer. The tune is an arpeggio that gains notes as the ingredient spreads, over an octave bass and a string machine.',
    clock:[{ v:DR.kick909, steps:[0,4,8,12] }, { v:DR.snareE, steps:[4,12], vel:.55 }], marker:DR.crash,
    hat:{ name:'Hi-hat', v:DR.tick, order:OFF16 },
    lead:{ name:'Square sequencer', v:V.lead('square', .14), scale:PMAJ, base:62, span:8, max:16, order:[0,4,8,12,2,6,10,14,3,7,11,15,1,5,9,13], motif:[0,1,2,1, 0,2,3,2, 0,1,2,1, 0,2,4,2], len:.8, gain:1.4, dly:.28, rev:.12 },
    comps:[
      { name:'Octave bass', v:V.moog(520), mode:'bass', alt:'oct', reg:38, order:[0,8,4,12,2,10,6,14], len:.9, gain:.5 },
      { name:'String machine', v:smp('synth_strings_1', { atk:.03, rel:.25 }), mode:'chord', reg:62, order:[0,8,4,12,6,14,2,10], len:3, gain:.26, rev:.3 },
      { name:'Vocoder voice', v:smp('lead_6_voice'), mode:'mel', reg:65, order:[0,8,6,14,4,12,2,10], len:2, gain:.5, pan:.3 },
      { name:'Crystal', v:smp('fx_3_crystal'), mode:'arp', reg:76, order:[2,6,10,14,0,4,8,12,1,5,9,13,3,7,11,15], len:1, gain:.2, pan:-.35, dly:.2 },
      { name:'Zap', v:perc(DR.zap), mode:'perc', order:[6,14,3,11,7,15,2,10], gain:.45, pan:.4 },
      { name:'Glockenspiel', v:smp('glockenspiel'), mode:'mel', reg:84, order:[0,12,8,4,14,6,10,2], len:2, gain:.45, pan:-.25, rev:.3 } ] },
  computer: { name:'Pocket calculator', short:'Slower, melodic, chiming', bpm:104, steps:16, div:4, bars:2, root:57, scale:MIN, chords:[[0,2,4],[5,7,9],[6,8,10],[0,2,4]],
    blurb:'The tender side of Kraftwerk: a chiming celesta tune through an echo, soft polysynth chords, a synth bass and small electronic blips.',
    clock:[{ v:DR.kick909, steps:[0,8,10], vel:.85 }, { v:DR.snareE, steps:[4,12], vel:.6 }], marker:DR.crash,
    hat:{ name:'Hi-hat', v:DR.tick, order:ON16 },
    lead:{ name:'Celesta', v:smp('celesta'), scale:PMIN, base:69, span:9, max:10, order:[0,3,6,8,11,14,4,12,2,10], motif:[0,0,1,1, 0,0,2,0, 0,-1,0,1, 0,0,1,0], len:2, gain:1.1, dly:.4, rev:.3 },
    comps:[
      { name:'Synth bass', v:V.moog(600), mode:'bass', reg:40, order:[0,3,6,8,11,14,10,4], len:1.3, gain:.5 },
      { name:'Polysynth', v:smp('pad_3_polysynth', { atk:.03, rel:.3 }), mode:'chord', reg:62, order:[0,8,4,12,6,14,3,11], len:3, gain:.24, rev:.3 },
      { name:'Square arpeggio', v:V.lead('square', .1), mode:'arp', reg:69, order:ON16, len:.7, gain:.5, pan:.35 },
      { name:'Synth strings', v:smp('synth_strings_1', { atk:.08, rel:.4 }), mode:'mel', reg:72, order:[0,8,4,12], len:6, gain:.24, pan:-.3, rev:.4 },
      { name:'Calliope', v:smp('lead_3_calliope'), mode:'mel', reg:76, order:[6,14,2,10,4,12,0,8], len:1.2, gain:.4, pan:.25, dly:.25 },
      { name:'Blip', v:perc(DR.blip(1800)), mode:'perc', order:[3,7,11,15,1,5,9,13], gain:.5, pan:-.4 } ] },
  plastik: { name:'Acid minimal', short:'303 line, 909 kick, clicks', bpm:127, steps:16, div:4, bars:2, root:45, scale:PMIN, chords:[[0,1,3]],
    blurb:'In the spirit of Richie Hawtin as Plastikman: the tune is a 303 acid line whose filter opens as the ingredient spreads. Every companion is one drum or blip.',
    clock:[{ v:DR.kick909, steps:[0,4,8,12] }], marker:DR.crash,
    hat:{ name:'Hi-hat', v:DR.hat, order:[2,6,10,14,3,11,7,15,0,4,8,12,1,5,9,13] },
    lead:{ name:'Acid line', v:V.acid(), base:45, span:7, max:14, order:[0,3,6,10,12,14,7,2,9,4,11,13,1,5], motif:[0,0,1,5, 0,0,2,0, 0,5,1,0, 0,3,0,1], len:.6, gain:1.5, dly:.3, rev:.1 },
    comps:[
      { name:'Sub bass', v:V.sub808(.5), mode:'bass', reg:33, order:[2,6,10,14,3,11,7,15], len:1, gain:.8 },
      { name:'Clap', v:perc(DR.clap), mode:'perc', order:[4,12,7,15,10,2,14,6], gain:.5, rev:.3 },
      { name:'Rimshot', v:perc(DR.rim), mode:'perc', order:[3,6,11,14,1,9,5,13], gain:.6, pan:.4, dly:.2 },
      { name:'Tom', v:perc(DR.tom(110)), mode:'perc', order:[7,10,15,13,2,5,11,3], gain:.3, pan:-.3 },
      { name:'Blip', v:V.bleep(), mode:'arp', reg:81, order:[1,4,7,9,12,15,3,6,11,14,0,2,5,8,10,13], len:.3, gain:.4, pan:.3, dly:.4 },
      { name:'Woodblock', v:smp('woodblock'), mode:'fixed', midi:74, order:[5,13,2,10,8,0,14,6], len:.5, gain:.5, pan:-.45 } ] },
  minus: { name:'Deep minimal', short:'Sparse, dark, long echoes', bpm:122, steps:16, div:4, bars:2, root:50, scale:MIN, chords:[[0,2,4],[0,2,4],[0,2,4],[5,7,9]],
    blurb:'Hawtin at his emptiest: a soft kick, a sine bleep for the tune thrown into long echoes, dub chord stabs, kalimba and a low sub.',
    clock:[{ v:DR.kickSoft, steps:[0,4,8,12], vel:1.15 }], marker:(E, d, t, v) => burst(E, d, t, { type:'bandpass', f:900, q:.6, atk:.25, dec:.9, vel:v * .3 }),
    hat:{ name:'Shaker', v:DR.shaker, order:[2,6,10,14,1,5,9,13,3,7,11,15,0,4,8,12] },
    lead:{ name:'Sine bleep', v:V.bleep(), scale:PMIN, base:62, span:9, max:8, order:[0,6,10,3,13,8,4,14], motif:[0,0,1,0, 0,0,-1,0, 0,0,2,0, 1,0,1,0], len:1.2, gain:1.3, dly:.55, rev:.4 },
    comps:[
      { name:'Sub bass', v:V.sub808(.8), mode:'bass', reg:38, order:[3,6,11,14,0,8,10,2], len:1.5, gain:.8 },
      { name:'Atmosphere', v:smp('fx_4_atmosphere', { atk:.08, rel:.6 }), mode:'chord', reg:60, order:[0,8,4,12], len:6, gain:.22, rev:.6 },
      { name:'Halo pad', v:smp('pad_7_halo', { atk:.1, rel:.6 }), mode:'mel', reg:72, order:[0,8,4,12], len:6, gain:.26, pan:.3, rev:.6 },
      { name:'Kalimba', v:smp('kalimba'), mode:'arp', reg:72, order:[3,7,11,15,1,5,9,13,2,6,10,14,0,4,8,12], len:1, gain:.4, pan:-.35, dly:.45 },
      { name:'Click', v:perc(DR.click), mode:'perc', order:[1,5,9,13,3,7,11,15], gain:1, pan:.45 },
      { name:'Chord stab', v:smp('synth_brass_2', { rel:.1 }), mode:'chord', reg:57, order:[2,10,6,14,5,13,7,15], len:.8, gain:.4, pan:-.2, dly:.5, rev:.3 } ] },
  steel: { name:'Pedal steel waltz', short:'Sliding steel in three-four', bpm:92, steps:12, div:4, bars:2, root:60, scale:MAJ, chords:[[0,2,4],[3,5,7],[0,2,4],[4,6,8]],
    blurb:'A slow country waltz. The pedal steel slides from note to note, so you hear the curve bend. Double bass, strummed guitar, fiddle, banjo and harmonica behind.',
    clock:[{ v:DR.kickSoft, steps:[0] }, { v:DR.brush, steps:[4,8] }], marker:(E, d, t, v) => burst(E, d, t, { f:6000, atk:.02, dec:.9, vel:v * .12 }),
    hat:{ name:'Shaker', v:DR.shaker, order:[2,6,10,0,4,8] },
    lead:{ name:'Pedal steel', v:smp('electric_guitar_clean', { atk:.05, rel:.5, glide:.16, scoop:2, vib:13 }), scale:PMAJ, base:60, span:9, max:6, order:[0,4,8,6,10,2], motif:[0,0,1,0, 0,0,1,0, 0,0,-1,0], legato:true, harm:true, gain:2.4, rev:.5, dly:.15 },
    comps:[
      { name:'Double bass', v:smp('acoustic_bass'), mode:'bass', alt:'fifth', reg:40, order:[0,8,4,6,10,2], len:3, gain:.85 },
      { name:'Acoustic guitar', v:smp('acoustic_guitar_steel'), mode:'chord', strum:true, reg:57, order:[4,8,0,6,10,2], len:2.5, gain:.28, pan:-.3 },
      { name:'Fiddle', v:smp('fiddle', { atk:.06, rel:.3, vib:8 }), mode:'mel', reg:69, order:[0,4,8,6], len:4, gain:.3, pan:.35, rev:.3 },
      { name:'Banjo', v:smp('banjo'), mode:'arp', reg:64, order:[2,6,10,1,5,9,3,7,11,0,4,8], len:1, gain:.45, pan:.4 },
      { name:'Harmonica', v:smp('harmonica', { atk:.04, rel:.2 }), mode:'mel', reg:72, order:[8,4,0,10], len:3, gain:.2, pan:-.4, rev:.3 },
      { name:'Piano', v:smp('acoustic_grand_piano'), mode:'arp', reg:76, order:[10,6,2,11,7,3], len:2, gain:.5, pan:.15, rev:.25 } ] },
  hawaii: { name:'Lap steel shuffle', short:'Island swing, steel in sixths', bpm:96, steps:12, div:3, bars:2, root:53, scale:MAJ, chords:[[0,2,4],[5,7,9],[1,3,5],[4,6,8]],
    blurb:'A lazy Hawaiian shuffle. The lap steel glides between notes in harmony with itself, over ukulele-style strums, double bass, vibraphone and harp.',
    clock:[{ v:DR.kickSoft, steps:[0,6], vel:.8 }, { v:DR.brush, steps:[3,9] }], marker:WAVE,
    hat:{ name:'Shaker', v:DR.shaker, order:[2,5,8,11,0,3,6,9] },
    lead:{ name:'Lap steel', v:smp('electric_guitar_jazz', { atk:.04, rel:.5, glide:.22, scoop:3, vib:16, rate:4.8 }), scale:PMAJ, base:65, span:9, max:7, order:[0,6,3,9,5,11,2], motif:[0,0,1, 0,0,-1, 0,0,1, 0,0,2], legato:true, harm:true, gain:1.4, rev:.45, dly:.18 },
    comps:[
      { name:'Double bass', v:smp('acoustic_bass'), mode:'bass', alt:'fifth', reg:41, order:[0,6,3,9,5,11], len:2, gain:.85 },
      { name:'Ukulele', v:smp('acoustic_guitar_nylon'), mode:'chord', strum:true, reg:67, order:[3,9,5,11,2,8,0,6], len:1, gain:.42, pan:-.3 },
      { name:'Vibraphone', v:smp('vibraphone'), mode:'arp', reg:72, order:[2,5,8,11,0,3,6,9,1,4,7,10], len:2, gain:.3, pan:.35, rev:.3 },
      { name:'Marimba', v:smp('marimba'), mode:'mel', reg:64, order:[0,6,3,9,2,8], len:1, gain:.2, pan:-.4 },
      { name:'Harp', v:smp('orchestral_harp'), mode:'arp', reg:76, order:[2,5,8,11,1,4,7,10], len:2, gain:.5, pan:.2, rev:.35 },
      { name:'Slack guitar', v:smp('acoustic_guitar_steel'), mode:'mel', reg:60, order:[6,0,9,3], len:3, gain:.3, pan:.45 } ] },
  // ---- island styles: Rudi Wairata's krontjong and Moluccan Hawaiian records, and Haruomi Hosono's Pacific
  kroncong: { name:'Kroncong moon', short:'Steel guitar over cak and cuk', bpm:84, steps:16, div:4, bars:2, root:62, scale:MAJ, chords:[[0,2,4],[0,2,4],[3,5,7],[4,6,8]],
    blurb:'A slow krontjong in the manner of Rudi Wairata. The steel guitar glides through the tune over two small ukuleles that interlock, a plucked cello, flute and violin.',
    clock:[{ v:DR.kickSoft, steps:[0,8], vel:.6 }, { v:DR.brush, steps:[4,12], vel:.7 }], marker:WAVE,
    hat:{ name:'Shaker', v:DR.shaker, order:[2,6,10,14,0,4,8,12,3,7,11,15,1,5,9,13] },
    lead:{ name:'Steel guitar', v:smp('electric_guitar_jazz', { atk:.04, rel:.55, glide:.24, scoop:3, vib:18, rate:5 }), scale:PMAJ, base:62, span:9, max:8, order:[0,8,4,12,6,14,10,3], motif:[0,0,1,0, 0,1,2,0, 0,0,-1,0, 0,1,0,1], legato:true, harm:true, gain:1.4, rev:.5, dly:.14 },
    comps:[
      { name:'Double bass', v:smp('acoustic_bass'), mode:'bass', alt:'fifth', reg:38, order:[0,8,4,12,6,14,10,2], len:3, gain:.85 },
      { name:'Cuk (ukulele)', v:smp('acoustic_guitar_nylon'), mode:'arp', reg:74, order:[2,6,10,14,0,4,8,12,3,7,11,15,1,5,9,13], len:1, gain:.5, pan:-.35 },
      { name:'Cak (banjo ukulele)', v:smp('banjo'), mode:'chord', strum:true, reg:69, order:[1,5,9,13,3,7,11,15], len:.6, gain:.7, pan:.35 },
      { name:'Plucked cello', v:smp('pizzicato_strings'), mode:'arp', reg:50, order:[3,6,11,14,0,8,10,2], len:1.5, gain:.6, pan:.2 },
      { name:'Flute', v:smp('flute', { atk:.04, rel:.25, vib:12 }), mode:'mel', reg:79, order:[4,12,0,8], len:5, gain:.3, pan:-.2, rev:.4 },
      { name:'Violin', v:smp('violin', { atk:.07, rel:.3, vib:10 }), mode:'mel', reg:67, order:[8,0,12,4], len:6, gain:.5, pan:.4, rev:.35 } ] },
  ambon: { name:'Ambon serenade', short:'Two-step hula, singers behind', bpm:76, steps:16, div:4, bars:2, swing:.16, root:53, scale:MAJ, chords:[[0,2,4],[5,7,9],[1,3,5],[4,6,8]],
    blurb:'A swaying Moluccan Hawaiian serenade. The steel guitar sings the tune in sixths over strummed ukulele and double bass, with a soft choir, vibraphone and a second guitar.',
    clock:[{ v:DR.kickSoft, steps:[0,8], vel:.7 }, { v:DR.rim, steps:[4,12], vel:.35 }], marker:WAVE,
    hat:{ name:'Shaker', v:DR.shaker, order:[2,6,10,14,0,4,8,12] },
    lead:{ name:'Steel guitar', v:smp('electric_guitar_clean', { atk:.05, rel:.6, glide:.3, scoop:4, vib:20, rate:4.6 }), scale:PMAJ, base:65, span:9, max:6, order:[0,8,6,12,3,14], motif:[0,0,1,0, 0,0,2,1, 0,0,-1,0, 0,0,1,0], legato:true, harm:true, gain:2.4, rev:.55, dly:.2 },
    comps:[
      { name:'Double bass', v:smp('acoustic_bass'), mode:'bass', alt:'fifth', reg:41, order:[0,8,4,12,6,14], len:3, gain:.85 },
      { name:'Ukulele', v:smp('acoustic_guitar_nylon'), mode:'chord', strum:true, reg:69, order:[4,12,6,14,2,10,0,8], len:1, gain:.42, pan:-.3 },
      { name:'Choir', v:smp('choir_aahs', { atk:.12, rel:.5 }), mode:'chord', reg:62, order:[0,8,4,12], len:7, gain:.2, rev:.5 },
      { name:'Vibraphone', v:smp('vibraphone'), mode:'arp', reg:74, order:[2,6,10,14,0,4,8,12], len:3, gain:.3, pan:.35, rev:.3 },
      { name:'Rhythm guitar', v:smp('acoustic_guitar_steel'), mode:'arp', reg:57, order:[0,3,6,8,11,14,4,12], len:2, gain:.32, pan:.45 },
      { name:'Whistle', v:smp('whistle', { atk:.04, rel:.2, vib:10 }), mode:'mel', reg:84, order:[8,0,12,4], len:4, gain:.14, pan:-.4, rev:.4 } ] },
  pacific: { name:'Pacific exotica', short:'Steel pan, Rhodes, fretless bass', bpm:104, steps:16, div:4, bars:2, root:55, scale:MAJ, chords:[[0,2,4,6],[3,5,7,9],[2,4,6,8],[5,7,9,11]],
    blurb:'Seventies island fusion after Haruomi Hosono’s Pacific. Steel pan plays the tune over a soft bossa beat, with Rhodes chords, fretless bass, marimba, vibraphone and pan pipes.',
    clock:[{ v:DR.kickSoft, steps:[0,6,8,14], vel:.75 }, { v:DR.rim, steps:[3,6,10,12], vel:.3 }], marker:WAVE,
    hat:{ name:'Shaker', v:DR.shaker, order:[2,6,10,14,0,4,8,12,3,7,11,15,1,5,9,13] },
    lead:{ name:'Steel pan', v:smp('steel_drums'), scale:PMAJ, base:67, span:9, max:11, order:[0,3,6,8,11,14,4,12,10,2,13], motif:[0,0,1,2, 0,0,1,0, 0,-1,0,1, 0,2,1,0], len:1.6, roll:true, gain:3.4, rev:.3, dly:.22 },
    comps:[
      { name:'Fretless bass', v:smp('fretless_bass'), mode:'bass', alt:'fifth', reg:40, order:[0,6,8,14,3,11,4,12], len:2.5, gain:.9 },
      { name:'Rhodes', v:smp('electric_piano_1'), mode:'chord', reg:62, order:[3,10,0,6,14,8,12,4], len:3, gain:.26, pan:-.25, rev:.25 },
      { name:'Marimba', v:smp('marimba'), mode:'arp', reg:67, order:[2,5,8,11,14,0,6,12,3,9,15,4,10,1,7,13], len:1, gain:.36, pan:.35 },
      { name:'Vibraphone', v:smp('vibraphone'), mode:'mel', reg:76, order:[0,6,12,3,10,14,8,4], len:3, gain:.28, pan:-.4, rev:.35, dly:.15 },
      { name:'Pan pipes', v:smp('pan_flute', { atk:.04, rel:.3, vib:10 }), mode:'mel', reg:79, order:[8,0,12,4], len:5, gain:.5, pan:.25, rev:.45 },
      { name:'Conga', v:perc(DR.tom(190)), mode:'perc', order:[4,7,12,15,10,2,14,6], gain:.6, pan:.4 } ] },
  cosmic: { name:'Cosmic surf', short:'Synth surf, sequenced bass', bpm:138, steps:16, div:4, bars:2, root:57, scale:MAJ, chords:[[0,2,4],[0,2,4],[3,5,7],[4,6,8]],
    blurb:'Surf music played by machines, after Hosono’s Cosmic Surfin’. A bright synth plays the tune over a sequenced octave bass and a surf beat, with twangy guitar, brass stabs and zaps.',
    clock:[{ v:DR.kick909, steps:[0,8,10] }, { v:DR.snareE, steps:[4,12], vel:.6 }], marker:DR.crash,
    hat:{ name:'Hi-hat', v:DR.hat, order:[2,6,10,14,0,4,8,12,3,7,11,15,1,5,9,13] },
    lead:{ name:'Square synth', v:V.lead('square', .16), scale:PMAJ, base:69, span:8, max:12, order:[0,4,8,12,2,6,10,14,3,11,7,15], motif:[0,0,1,2, 0,1,2,1, 0,0,-1,0, 0,2,1,0], len:.9, gain:1.4, dly:.25, rev:.15 },
    comps:[
      { name:'Sequenced bass', v:V.moog(600), mode:'bass', alt:'oct', reg:40, order:[0,2,4,6,8,10,12,14], len:.8, gain:.5 },
      { name:'Surf guitar', v:smp('electric_guitar_clean', { scoop:1 }), mode:'arp', reg:64, order:[0,3,6,8,11,14,4,12,2,10,7,15], len:1, gain:.5, pan:-.35, rev:.4, dly:.2 },
      { name:'Synth brass', v:smp('synth_brass_1', { atk:.01, rel:.1 }), mode:'chord', reg:62, order:[6,14,3,11,0,8,4,12], len:1, gain:.3, pan:.3 },
      { name:'Calliope', v:smp('lead_3_calliope'), mode:'mel', reg:76, order:[0,8,4,12,6,14,2,10], len:2, gain:.4, pan:.4, dly:.2 },
      { name:'Electronic toms', v:perc(DR.tom(140)), mode:'perc', order:[13,14,15,7,6,11,3,10], gain:.6, pan:-.3 },
      { name:'Zap', v:perc(DR.zap), mode:'perc', order:[6,14,2,10,7,15,3,11], gain:.45, pan:.45 } ] },
  lagoon: { name:'Slack-key lagoon', short:'Slow, pan pipes over open guitar', bpm:66, steps:12, div:3, bars:2, root:55, scale:MAJ, chords:[[0,2,4,6],[3,5,7,9],[0,2,4,6],[4,6,8]],
    blurb:'The slowest one: a lagoon at dusk. Pan pipes carry the tune over rolling slack-key guitar, with double bass, kalimba, harp and marimba, and a wave at each new decade.',
    clock:[{ v:DR.kickSoft, steps:[0], vel:.6 }, { v:DR.brush, steps:[6], vel:.6 }], marker:WAVE,
    hat:{ name:'Shaker', v:DR.shaker, order:[3,9,0,6,2,5,8,11] },
    lead:{ name:'Pan pipes', v:smp('pan_flute', { atk:.05, rel:.4, glide:.08, vib:14 }), scale:PMAJ, base:67, span:9, max:6, order:[0,6,3,9,8,2], motif:[0,0,1, 0,0,-1, 0,1,2, 0,0,1], legato:true, grace:true, gain:1.1, rev:.55, dly:.2 },
    comps:[
      { name:'Double bass', v:smp('acoustic_bass'), mode:'bass', alt:'fifth', reg:38, order:[0,6,3,9,8,11], len:3, gain:.85 },
      { name:'Slack-key guitar', v:smp('acoustic_guitar_steel'), mode:'arp', reg:57, order:[0,2,4,6,8,10,1,3,5,7,9,11], len:3, gain:.4, pan:-.3, rev:.3 },
      { name:'Ukulele', v:smp('acoustic_guitar_nylon'), mode:'chord', strum:true, reg:69, order:[3,9,5,11,2,8], len:1, gain:.36, pan:.3 },
      { name:'Kalimba', v:smp('kalimba'), mode:'arp', reg:76, order:[2,5,8,11,1,4,7,10], len:1.5, gain:.4, pan:.4, dly:.25 },
      { name:'Harp', v:smp('orchestral_harp'), mode:'arp', reg:72, order:[0,6,3,9,1,7,4,10], len:3, gain:.45, pan:-.4, rev:.4 },
      { name:'Marimba', v:smp('marimba'), mode:'mel', reg:62, order:[6,0,9,3], len:1.5, gain:.24, pan:.15 } ] },
  // ---- four more in the manner of Rudi Wairata. In these the steel follows the data closely: it slides from note to
  // note along the curve, plays low and soft when the ingredient is rare, high and loud at its peak, and the band
  // behind gets much louder or softer with each companion's share (close:true)
  serenade: { name:'Steel serenade', short:'Slow, swooping steel ballad', bpm:70, steps:16, div:4, bars:2, swing:.12, close:true, root:57, scale:MAJ, chords:[[0,2,4],[5,7,9],[3,5,7],[4,6,8]],
    blurb:'A slow ballad for steel guitar. It swoops up into each note and melts into the next, so you hear the curve itself: low and quiet when the ingredient is rare, high and full at its peak. Ukulele, bass, strings and vibraphone behind.',
    clock:[{ v:DR.kickSoft, steps:[0,8], vel:.6 }, { v:DR.brush, steps:[4,12], vel:.6 }], marker:WAVE,
    hat:{ name:'Shaker', v:DR.shaker, order:[2,6,10,14,0,4,8,12] },
    lead:{ name:'Steel guitar', v:V.steel('electric_guitar_clean', { glide:.3, scoop:3, vib:26, rate:4.4, swell:.14, fall:1 }), hv:V.steel('electric_guitar_clean', { glide:.3, scoop:3, vib:20, rate:4.4, swell:.2, pluck:.3 }),
      scale:PMAJ, base:57, span:12, max:7, order:[0,8,4,12,6,14,10], motif:[0,0,0,0, 0,0,1,0, 0,0,0,0, 0,0,-1,0], legato:true, harm:true, gain:1.6, rev:.55, dly:.18 },
    comps:[
      { name:'Double bass', v:smp('acoustic_bass'), mode:'bass', alt:'fifth', reg:40, order:[0,8,4,12,6,14], len:3, gain:.85 },
      { name:'Ukulele', v:smp('acoustic_guitar_nylon'), mode:'chord', strum:true, reg:69, order:[4,12,6,14,2,10,0,8], len:1, gain:.45, pan:-.3 },
      { name:'Vibraphone', v:smp('vibraphone'), mode:'arp', reg:74, order:[2,6,10,14,0,4,8,12], len:3, gain:.32, pan:.35, rev:.3 },
      { name:'Strings', v:smp('string_ensemble_1', { atk:.15, rel:.5 }), mode:'chord', reg:62, order:[0,8,4,12], len:7, gain:.16, rev:.4 },
      { name:'Rhythm guitar', v:smp('acoustic_guitar_steel'), mode:'arp', reg:57, order:[0,3,6,8,11,14,4,12], len:2, gain:.34, pan:.45 },
      { name:'Celesta', v:smp('celesta'), mode:'mel', reg:84, order:[8,0,12,4,14,6], len:2, gain:.3, pan:-.4, rev:.35 } ] },
  waltz: { name:'Moluccan waltz', short:'Steel in three-four, choir', bpm:96, steps:12, div:4, bars:2, close:true, root:60, scale:MAJ, chords:[[0,2,4],[3,5,7],[4,6,8],[0,2,4]],
    blurb:'A waltz from the Moluccas by way of Hawaii. The steel guitar glides along the curve in long, bending notes, over strummed guitar, double bass, flute, a soft choir, accordion and harp.',
    clock:[{ v:DR.kickSoft, steps:[0], vel:.7 }, { v:DR.brush, steps:[4,8], vel:.6 }], marker:WAVE,
    hat:{ name:'Shaker', v:DR.shaker, order:[2,6,10,0,4,8] },
    lead:{ name:'Steel guitar', v:V.steel('electric_guitar_jazz', { glide:.26, scoop:3, vib:24, rate:4.8, swell:.12, fall:1 }), hv:V.steel('electric_guitar_jazz', { glide:.26, scoop:3, vib:18, rate:4.8, swell:.18, pluck:.3 }),
      scale:PMAJ, base:60, span:12, max:6, order:[0,4,8,6,10,2], motif:[0,0,0,0, 0,0,1,0, 0,0,0,0], legato:true, harm:true, gain:1.5, rev:.5, dly:.15 },
    comps:[
      { name:'Double bass', v:smp('acoustic_bass'), mode:'bass', alt:'fifth', reg:40, order:[0,8,4,6,10,2], len:3, gain:.85 },
      { name:'Guitar', v:smp('acoustic_guitar_nylon'), mode:'chord', strum:true, reg:62, order:[4,8,0,6,10,2], len:2, gain:.4, pan:-.3 },
      { name:'Flute', v:smp('flute', { atk:.04, rel:.25, vib:12 }), mode:'mel', reg:79, order:[0,4,8,6], len:4, gain:.3, pan:.35, rev:.35 },
      { name:'Choir', v:smp('choir_aahs', { atk:.12, rel:.5 }), mode:'chord', reg:62, order:[0,6,4,8], len:6, gain:.2, rev:.5 },
      { name:'Accordion', v:smp('accordion', { atk:.03, rel:.15, vib:6 }), mode:'mel', reg:67, order:[8,4,0,10], len:3, gain:.22, pan:-.4 },
      { name:'Harp', v:smp('orchestral_harp'), mode:'arp', reg:72, order:[2,6,10,1,5,9], len:2, gain:.5, pan:.2, rev:.3 } ] },
  stomp: { name:'Hula stomp', short:'Fast steel riffs, hula drums', bpm:128, steps:16, div:4, bars:2, close:true, root:53, scale:MAJ, chords:[[0,2,4],[0,2,4],[4,6,8],[0,2,4]],
    blurb:'The fast one: a hula dance number driven by low drums. The steel guitar plays quick sliding riffs that climb as the ingredient gets more common, over a busy ukulele, bass, marimba and bamboo sticks.',
    clock:[{ v:PAHU, steps:[0,6,8], vel:.9 }, { v:PAHU2, steps:[3,11,14], vel:.6 }], marker:WAVE,
    hat:{ name:'Gourd rattle', v:DR.shaker, order:[2,6,10,14,0,4,8,12,3,7,11,15,1,5,9,13] },
    lead:{ name:'Steel guitar', v:V.steel('electric_guitar_clean', { glide:.11, scoop:2, vib:18, rate:5.4, swell:.03, pluck:.8, rel:.3 }), hv:V.steel('electric_guitar_clean', { glide:.11, scoop:2, vib:14, rate:5.4, swell:.05, pluck:.4, rel:.3 }),
      scale:PMAJ, base:53, span:12, max:10, order:[0,3,6,8,11,14,4,12,2,10], motif:[0,0,0,1, 0,0,0,0, 0,0,0,-1, 0,0,1,0], len:1.6, harm:true, gain:2, rev:.35, dly:.12 },
    comps:[
      { name:'Double bass', v:smp('acoustic_bass'), mode:'bass', alt:'fifth', reg:41, order:[0,8,4,12,6,14,2,10], len:1.6, gain:.85 },
      { name:'Ukulele', v:smp('acoustic_guitar_nylon'), mode:'chord', strum:true, reg:69, order:[2,6,10,14,4,12,0,8,3,7,11,15,1,5,9,13], len:.8, gain:.4, pan:-.3 },
      { name:'Rhythm guitar', v:smp('acoustic_guitar_steel'), mode:'arp', reg:57, order:[0,3,6,8,11,14,4,12], len:1, gain:.34, pan:.4 },
      { name:'Marimba', v:smp('marimba'), mode:'arp', reg:67, order:[2,5,8,11,14,0,6,12,3,9,15,4,10,1,7,13], len:1, gain:.36, pan:.3 },
      { name:'Bamboo sticks', v:smp('woodblock'), mode:'fixed', midi:76, order:[4,12,7,15,2,10,14,6], len:.5, gain:.7, pan:-.45 },
      { name:'Whistle', v:smp('whistle', { atk:.03, rel:.15, vib:8 }), mode:'mel', reg:84, order:[0,8,4,12], len:3, gain:.14, pan:.2, rev:.35 } ] },
  twin: { name:'Twin steel swing', short:'Two steels in harmony, shuffle', bpm:112, steps:12, div:3, bars:2, close:true, root:58, scale:MAJ, chords:[[0,2,4],[5,7,9],[1,3,5],[4,6,8]],
    blurb:'A relaxed swing for two steel guitars. They slide together in harmony, the lower one always a little behind, over a walking bass, strummed guitar, vibraphone, clarinet, piano and muted trumpet.',
    clock:[{ v:DR.kickSoft, steps:[0,6], vel:.7 }, { v:DR.brush, steps:[3,9] }], marker:(E, d, t, v) => burst(E, d, t, { f:6000, atk:.02, dec:.9, vel:v * .12 }),
    hat:{ name:'Shaker', v:DR.shaker, order:[2,5,8,11,0,3,6,9] },
    lead:{ name:'Two steel guitars', v:V.steel('electric_guitar_jazz', { glide:.18, scoop:2, vib:22, rate:5, swell:.07, fall:1 }), hv:V.steel('electric_guitar_clean', { glide:.18, scoop:2, vib:22, rate:4.6, swell:.1, body:.3 }),
      scale:PMAJ, base:58, span:12, max:8, order:[0,6,3,9,5,11,2,8], motif:[0,0,0, 0,0,1, 0,0,0, 0,0,-1], legato:true, harm:true, gain:1.5, rev:.4, dly:.15 },
    comps:[
      { name:'Walking bass', v:smp('acoustic_bass'), mode:'bass', alt:'fifth', reg:41, order:[0,3,6,9,5,11], len:2, gain:.85 },
      { name:'Guitar', v:smp('acoustic_guitar_steel'), mode:'chord', strum:true, reg:60, order:[3,9,0,6,5,11], len:1, gain:.3, pan:-.3 },
      { name:'Vibraphone', v:smp('vibraphone'), mode:'arp', reg:74, order:[2,5,8,11,0,3,6,9], len:2, gain:.3, pan:.35, rev:.3 },
      { name:'Clarinet', v:smp('clarinet', { atk:.04, rel:.2, vib:6 }), mode:'mel', reg:67, order:[0,6,3,9], len:3, gain:.24, pan:-.4, rev:.25 },
      { name:'Piano', v:smp('acoustic_grand_piano'), mode:'arp', reg:72, order:[2,5,8,11,1,4,7,10], len:1.5, gain:.36, pan:.2 },
      { name:'Muted trumpet', v:smp('muted_trumpet', { atk:.02, rel:.12 }), mode:'mel', reg:70, order:[9,3,6,0], len:2, gain:.22, pan:.45, rev:.25 } ] },
  calung: { name:'Calung', short:'Fast bamboo, salendro tuning', bpm:126, steps:16, div:4, bars:2, root:62, scale:SALENDRO, chords:[[0,2,3],[0,2,3],[1,3,4],[2,3,5]],
    blurb:'After Darso and Sundanese calung: struck bamboo rolling in fast interlocking patterns, tuned to the five equal steps of salendro. Kendang drums keep time and a gong marks each decade.',
    clock:[{ v:DR.kdLo, steps:[0,6,10] }, { v:DR.kdHi, steps:[4,12,14,15], vel:.8 }], marker:DR.gong(hz(38)),
    hat:{ name:'Kecrek', v:DR.kecrek, order:OFF16 },
    lead:{ name:'Calung (xylophone)', v:smp('xylophone'), base:62, span:9, max:16, order:[0,4,8,12,2,6,10,14,3,7,11,15,1,5,9,13], motif:[0,1,0,-1, 0,1,2,1, 0,1,0,-1, 0,2,1,0], len:1, roll:true, gain:1.4, rev:.2 },
    comps:[
      { name:'Bass guitar', v:smp('electric_bass_finger'), mode:'bass', alt:'fifth', reg:40, order:[0,6,8,14,4,12,10,2], len:1.5, gain:.5 },
      { name:'Low calung (marimba)', v:smp('marimba'), mode:'arp', reg:57, order:[1,3,5,7,9,11,13,15,2,6,10,14,0,4,8,12], len:1, gain:.25, pan:-.35 },
      { name:'Kacapi (zither)', v:smp('koto'), mode:'arp', reg:69, order:ON16, len:1.5, gain:.3, pan:.35 },
      { name:'Suling (flute)', v:smp('shakuhachi', { atk:.04, rel:.3, vib:14, scoop:1 }), mode:'mel', reg:76, order:[0,8,4,12], len:6, gain:.22, pan:.2, rev:.4 },
      { name:'Woodblock', v:smp('woodblock'), mode:'fixed', midi:76, order:[3,7,11,15,1,5,9,13], len:.5, gain:.8, pan:-.45 },
      { name:'Kalimba', v:smp('kalimba'), mode:'chord', reg:74, order:[0,8,4,12,6,14,2,10], len:1.5, gain:.55, pan:.45, rev:.2 } ] },
};
// ---- more v3 soundscapes: each has a written tune of its own and borrows the band of an earlier soundscape
const STEEL3 = () => ({ name:'Steel guitar', v:V.steel('electric_guitar_clean', { glide:.22, scoop:3, vib:24, rate:4.6, swell:.1, fall:1 }), hv:V.steel('electric_guitar_clean', { glide:.22, scoop:3, vib:18, rate:4.6, swell:.16, pluck:.3 }),
  scale:CHROM, span:9, max:4, order:[0,8,4,12], motif:[0], legato:true, harm:true, gain:1.6, rev:.5, dly:.16 });
const MORE3 = {
  kron3: { name:'Krontjong v3', short:'A written krontjong tune, sixteen bars', bpm:96, steps:16, div:4, bars:2, close:true, root:55, scale:CHROM,
    // G | G | D7 | D7 | G | G7 | C | C | C | Cm | G | E7 | A7 | D7 | G | D7
    chords:[[0,4,7],[0,4,7],[7,11,5,2],[7,11,5,2],[0,4,7],[0,4,10,7],[5,9,0],[5,9,0],[5,9,0],[5,8,0],[0,4,7],[9,1,7,4],[2,6,0,9],[7,11,5,2],[0,4,7],[7,11,5,2]],
    blurb:'A krontjong with a real tune. The steel guitar sings it over the two interlocking ukuleles, plucked cello, flute and violin; it plays more of the tune, and more strongly, the more common the ingredient is.',
    clock:STYLES0.kroncong.clock, marker:WAVE, hat:STYLES0.kroncong.hat, comps:STYLES0.kroncong.comps,
    lead:{ ...STEEL3(), base:67, tune:tune([[[0,7,4],[4,4,4],[8,7,4],[12,9,4]], [[0,7,8],[8,4,4],[12,2,4]], [[0,2,4],[4,5,4],[8,9,4],[12,11,4]], [[0,9,12],[12,7,4]],
      [[0,7,4],[4,4,4],[8,7,4],[12,12,4]], [[0,14,6],[6,12,2],[8,10,8]], [[0,5,4],[4,9,4],[8,12,8]], [[0,12,6],[6,9,2],[8,5,8]],
      [[0,9,4],[4,12,4],[8,14,4],[12,12,4]], [[0,8,12],[12,7,4]], [[0,7,4],[4,4,4],[8,0,8]], [[0,4,4],[4,9,4],[8,13,8]],
      [[0,14,6],[6,12,2],[8,9,4],[12,6,4]], [[0,7,4],[4,5,4],[8,2,4],[12,-1,4]], [[0,0,6],[6,2,2],[8,4,4],[12,7,4]], [[0,9,4],[4,7,4],[8,5,4],[12,2,4]]]) } },
  stomp3: { name:'Hula stomp v3', short:'A written steel riff, fast', bpm:132, steps:16, div:4, bars:2, close:true, root:53, scale:CHROM,
    // F | F | C7 | F | Bb | F | C7 | F
    chords:[[0,4,7],[0,4,7],[7,11,5,2],[0,4,7],[5,9,0],[0,4,7],[7,11,5,2],[0,4,7]],
    blurb:'The fast one with a real tune: a hula dance number over low drums. The steel plays more of its riff, and harder, the more common the ingredient is, with busy ukulele, bass, marimba and bamboo sticks behind.',
    clock:STYLES0.stomp.clock, marker:WAVE, hat:STYLES0.stomp.hat, comps:STYLES0.stomp.comps,
    lead:{ name:'Steel guitar', v:V.steel('electric_guitar_clean', { glide:.1, scoop:2, vib:18, rate:5.4, swell:.03, pluck:.8, rel:.3 }), hv:V.steel('electric_guitar_clean', { glide:.1, scoop:2, vib:14, rate:5.4, swell:.05, pluck:.4, rel:.3 }),
      scale:CHROM, base:65, span:9, max:6, order:[0,8,4,12,2,10], motif:[0], len:1.8, harm:true, gain:2, rev:.35, dly:.12,
      tune:tune([[[0,0,2],[2,4,2],[4,7,2],[6,9,2],[8,7,4],[12,4,4]], [[0,7,2],[2,9,2],[4,12,4],[8,9,2],[10,7,2],[12,4,4]], [[0,2,2],[2,5,2],[4,7,2],[6,11,2],[8,14,4],[12,11,4]], [[0,12,4],[4,9,2],[6,7,2],[8,4,8]],
        [[0,5,2],[2,9,2],[4,12,2],[6,14,2],[8,12,4],[12,9,4]], [[0,7,2],[2,9,2],[4,7,2],[6,4,2],[8,0,8]], [[0,2,2],[2,4,2],[4,5,2],[6,7,2],[8,11,4],[12,7,4]], [[0,4,4],[4,2,2],[6,4,2],[8,0,8]]]) } },
  waltz3: { name:'Island waltz v3', short:'A written waltz for steel guitar', bpm:104, steps:12, div:4, bars:2, close:true, root:60, scale:CHROM,
    // C | C | G7 | G7 | G7 | G7 | C | C7 | F | Fm | C | A7 | D7 | G7 | C | G7
    chords:[[0,4,7],[0,4,7],[7,11,5,2],[7,11,5,2],[7,11,5,2],[7,11,5,2],[0,4,7],[0,4,10,7],[5,9,0],[5,8,0],[0,4,7],[9,1,7,4],[2,6,0,9],[7,11,5,2],[0,4,7],[7,11,5,2]],
    blurb:'A waltz with a real tune. The steel guitar plays more of it, and more strongly, the more common the ingredient is, over strummed guitar, double bass, flute, a soft choir, accordion and harp.',
    clock:STYLES0.waltz.clock, marker:WAVE, hat:STYLES0.waltz.hat, comps:STYLES0.waltz.comps,
    lead:{ ...STEEL3(), base:60, max:3, order:[0,8,4], tune:tune([[[0,7,4],[4,12,4],[8,16,4]], [[0,14,8],[8,12,4]], [[0,11,4],[4,14,4],[8,17,4]], [[0,14,12]],
      [[0,17,4],[4,14,4],[8,11,4]], [[0,14,8],[8,7,4]], [[0,12,4],[4,7,4],[8,4,4]], [[0,10,8],[8,12,4]],
      [[0,9,4],[4,12,4],[8,17,4]], [[0,20,8],[8,17,4]], [[0,16,4],[4,12,4],[8,7,4]], [[0,13,8],[8,16,4]],
      [[0,14,4],[4,18,4],[8,21,4]], [[0,19,8],[8,17,4]], [[0,16,4],[4,14,4],[8,12,4]], [[0,7,4],[4,11,4],[8,14,4]]]) } },
  pacific3: { name:'Pacific v3', short:'A written steel pan tune, bossa', bpm:108, steps:16, div:4, bars:2, close:true, root:55, scale:MAJ,
    // Gmaj7 | Gmaj7 | Cmaj7 | Cmaj7 | Bm7 | Em7 | Am7 | D7
    chords:[[0,2,4,6],[0,2,4,6],[3,5,7,9],[3,5,7,9],[2,4,6,8],[5,7,9,11],[1,3,5,7],[4,6,8,10]],
    blurb:'Seventies island fusion with a real tune. The steel pan plays more of it, and more strongly, the more common the ingredient is, over a soft bossa beat, Rhodes chords, fretless bass, marimba and vibraphone.',
    clock:STYLES0.pacific.clock, marker:WAVE, hat:STYLES0.pacific.hat, comps:STYLES0.pacific.comps,
    lead:{ name:'Steel pan', v:smp('steel_drums'), scale:MAJ, base:67, span:9, max:5, order:[0,8,4,12,6], motif:[0], len:2, roll:true, harm:true, gain:3.4, rev:.3, dly:.22,
      tune:tune([[[0,4,3],[3,5,3],[6,4,2],[8,2,6],[14,4,2]], [[0,6,6],[6,4,2],[8,2,8]], [[0,5,3],[3,7,3],[6,5,2],[8,4,6],[14,5,2]], [[0,7,6],[6,5,2],[8,4,8]],
        [[0,6,3],[3,8,3],[6,6,2],[8,4,4],[12,3,4]], [[0,4,6],[6,7,2],[8,5,8]], [[0,5,3],[3,7,3],[6,8,2],[8,7,4],[12,5,4]], [[0,4,4],[4,6,4],[8,8,4],[12,6,4]]]) } },
  motor3: { name:'Motorway v3', short:'A written sequencer tune', bpm:122, steps:16, div:4, bars:2, close:true, root:62, scale:MAJ,
    chords:[[0,2,4],[0,2,4],[3,5,7],[4,6,8],[5,7,9],[3,5,7],[0,2,4],[4,6,8]],
    blurb:'A driving machine tune in a major key. The square-wave synth plays more of it, and more strongly, the more common the ingredient is, over octave bass, a string machine and a steady kick.',
    clock:STYLES0.autobahn.clock, marker:DR.crash, hat:STYLES0.autobahn.hat, comps:STYLES0.autobahn.comps,
    lead:{ name:'Square synth', v:V.lead('square', .14), scale:PMAJ, base:62, span:8, max:4, order:[0,8,4,12], motif:[0], len:1.6, harm:true, gain:1.5, dly:.28, rev:.12,
      tune:tune([[[0,0,4],[4,2,4],[8,3,4],[12,2,4]], [[0,3,8],[8,2,4],[12,1,4]], [[0,4,4],[4,3,4],[8,5,4],[12,4,4]], [[0,3,8],[8,1,8]],
        [[0,4,4],[4,5,4],[8,6,4],[12,5,4]], [[0,5,6],[6,4,2],[8,3,8]], [[0,2,4],[4,3,4],[8,5,4],[12,3,4]], [[0,1,8],[8,3,4],[12,1,4]]]) } },
  e8083: { name:'808 v3', short:'A written bell tune, slow and heavy', bpm:80, steps:16, div:4, bars:2, close:true, root:53, scale:MIN,
    chords:[[0,2,4],[5,7,9],[2,4,6],[6,8,10],[0,2,4],[5,7,9],[2,4,6],[6,8,10]],
    blurb:'A slow, heavy 808 beat with a real tune on bell keys. The keys play more of it, and more strongly, the more common the ingredient is; the top companion is the booming 808 bass.',
    clock:STYLES0.e808.clock, marker:DR.crash, hat:STYLES0.e808.hat, comps:STYLES0.e808.comps,
    lead:{ name:'Bell keys', v:smp('electric_piano_2'), scale:PMIN, base:65, span:9, max:4, order:[0,8,4,12], motif:[0], len:4, harm:true, gain:2.6, dly:.35, rev:.25,
      tune:tune([[[0,4,6],[6,3,2],[8,2,8]], [[0,3,4],[4,2,4],[8,0,8]], [[0,2,6],[6,3,2],[8,4,4],[12,5,4]], [[0,4,8],[8,3,8]],
        [[0,5,6],[6,4,2],[8,3,8]], [[0,4,4],[4,3,4],[8,2,8]], [[0,3,6],[6,2,2],[8,1,4],[12,2,4]], [[0,0,16]]]) } },
  reggae3: { name:'Island reggae v3', short:'One-drop, steel guitar tune', bpm:76, steps:16, div:4, bars:2, close:true, root:55, scale:MAJ,
    // G | G | C | C | G | D | C | G
    chords:[[0,2,4],[0,2,4],[3,5,7],[3,5,7],[0,2,4],[4,6,8],[3,5,7],[0,2,4]],
    blurb:'Island reggae with a real tune. The drums drop on the second and fourth beats, guitar and organ chop on the off-beats, and the steel guitar plays more of its tune, and more strongly, the more common the ingredient is.',
    clock:[{ v:DR.kick909, steps:[4,12], vel:.9 }, { v:DR.rim, steps:[4,12], vel:.5 }], marker:WAVE,
    hat:{ name:'Hi-hat', v:DR.hat, order:[2,6,10,14,0,4,8,12] },
    lead:{ ...STEEL3(), scale:MAJ, base:67, max:5, order:[8,4,12,2,6], legato:false, len:2.4, gain:1.9,
      tune:tune([[[2,4,2],[4,4,2],[6,5,2],[8,4,4],[12,2,4]], [[2,2,2],[4,1,2],[6,0,2],[8,1,8]], [[2,5,2],[4,5,2],[6,7,2],[8,5,4],[12,3,4]], [[2,3,2],[4,2,2],[6,3,2],[8,5,8]],
        [[2,4,2],[4,4,2],[6,5,2],[8,7,4],[12,4,4]], [[2,6,2],[4,6,2],[6,8,2],[8,6,4],[12,4,4]], [[2,7,2],[4,5,2],[6,3,2],[8,5,8]], [[2,4,2],[4,2,2],[6,1,2],[8,0,8]]]) },
    comps:[
      { name:'Bass guitar', v:smp('electric_bass_finger'), mode:'bass', alt:'fifth', reg:38, order:[0,3,6,8,11,14,10,4], len:2, gain:.6 },
      { name:'Skank guitar', v:smp('electric_guitar_muted'), mode:'chord', strum:true, reg:64, order:[2,6,10,14,3,7,11,15], len:.5, gain:1, pan:-.35 },
      { name:'Organ', v:smp('percussive_organ', { atk:.005, rel:.06 }), mode:'chord', reg:60, order:[3,7,11,15,1,5,9,13], len:.4, gain:1.1, pan:.35 },
      { name:'Piano', v:smp('acoustic_grand_piano'), mode:'chord', reg:67, order:[2,10,6,14,4,12,0,8], len:.6, gain:.5, pan:.2 },
      { name:'Horns', v:smp('brass_section', { atk:.02, rel:.15 }), mode:'mel', reg:62, order:[0,8,6,14], len:3, gain:.6, pan:-.2, rev:.25 },
      { name:'Ukulele', v:smp('acoustic_guitar_nylon'), mode:'arp', reg:72, order:[0,4,8,12,2,6,10,14], len:1, gain:.8, pan:.45 } ] },
  dub3: { name:'Island dub v3', short:'Slow, deep bass, melodica in echo', bpm:70, steps:16, div:4, bars:2, close:true, root:57, scale:MIN,
    // Am | Am | G | G | Am | Am | F | G
    chords:[[0,2,4],[0,2,4],[6,8,10],[6,8,10],[0,2,4],[0,2,4],[5,7,9],[6,8,10]],
    blurb:'Dub: slow, with a deep bass and everything else in echo. A melodica plays more of its tune, and more strongly, the more common the ingredient is, over off-beat organ and guitar chops and a one-drop drum.',
    clock:[{ v:DR.kick909, steps:[8], vel:1 }, { v:DR.rim, steps:[8], vel:.6 }], marker:WAVE,
    hat:{ name:'Hi-hat', v:DR.hat, order:[2,6,10,14,0,4,12,8] },
    lead:{ name:'Melodica', v:smp('harmonica', { atk:.03, rel:.25, vib:8 }), scale:PMIN, base:69, span:9, max:4, order:[0,8,4,12], motif:[0], len:3, harm:true, gain:1.3, rev:.45, dly:.5,
      tune:tune([[[0,2,4],[4,3,4],[8,4,8]], [[0,3,2],[2,2,2],[4,0,12]], [[0,4,6],[6,2,2],[8,4,8]], [[0,2,4],[4,1,4],[8,2,8]],
        [[0,5,4],[4,4,4],[8,3,8]], [[0,3,2],[2,4,2],[4,5,12]], [[0,5,6],[6,6,2],[8,5,8]], [[0,4,4],[4,2,4],[8,1,4],[12,2,4]]]) },
    comps:[
      { name:'Bass guitar', v:smp('electric_bass_finger'), mode:'bass', alt:'fifth', reg:36, order:[0,3,6,10,8,14], len:3, gain:.7 },
      { name:'Organ', v:smp('percussive_organ', { atk:.005, rel:.06 }), mode:'chord', reg:60, order:[2,6,10,14,3,7,11,15], len:.4, gain:1.2, pan:.3, dly:.25 },
      { name:'Guitar chop', v:smp('electric_guitar_muted'), mode:'chord', strum:true, reg:64, order:[2,10,6,14], len:.5, gain:.5, pan:-.35, dly:.45 },
      { name:'Trombone', v:smp('trombone', { atk:.03, rel:.2 }), mode:'mel', reg:55, order:[0,8,4,12], len:4, gain:.24, pan:-.2, rev:.4, dly:.4 },
      { name:'Rimshot', v:perc(DR.rim), mode:'perc', order:[6,14,3,11,10,2], gain:.9, pan:.4, dly:.5 },
      { name:'Piano', v:smp('acoustic_grand_piano'), mode:'chord', reg:69, order:[6,14,2,10], len:.6, gain:.9, pan:.15, dly:.3 } ] },
};
// the v3s come first in every list, then the earlier soundscapes
const STYLES = {};
for (const k of ['hula3', 'kron3', 'stomp3', 'waltz3', 'pacific3', 'reggae3', 'dub3', 'calung3', 'electro3', 'motor3', 'e8083']) STYLES[k] = STYLES0[k] || MORE3[k];
for (const k in STYLES0) if (!(k in STYLES) && k !== 'steel' && k !== 'e808') STYLES[k] = STYLES0[k]; // 808 low and slow is not offered either (808 v3 still borrows its band); // Pedal steel waltz is no longer offered (Island waltz v3 still borrows its band)
const insOf = st => [st.lead, ...st.comps].map(v => v.v.ins).filter(Boolean);
const load = st => sf2Ready.then(() => Promise.all([...insOf(st).map(loadIns), st.marker === WAVE ? loadWaves() : null]));
const loaded = st => insOf(st).every(k => SF[k] && SF[k].done);

// ---------- the data, turned into a plan: how many notes each part gets in each decade
// six companions: the four it is cooked with most, and the two whose share changes most over the years
// (pool, when given, limits the choice to the companions a page already shows)
function pickLanes(D, f, pool, n = 6){
  const ds = D.decades[f], skip = new Set([f, f === 'jello' ? 'gelatine' : '', ...((D.focus && D.focus[f] && D.focus[f].same) || [])]); // never the ingredient itself under another name
  const stat = (pool || Object.keys(D.companions)).filter(c => !skip.has(c)).map(c => { const v = ds.map(d => d.comp[c] || 0); return { c, mean:v.reduce((a, b) => a + b, 0) / v.length, range:Math.max(...v) - Math.min(...v) }; });
  const top = [...stat].sort((a, b) => b.mean - a.mean).slice(0, 4);
  const movers = stat.filter(x => !top.includes(x)).sort((a, b) => b.range - a.range).slice(0, 2);
  const six = [...top, ...movers], rest = stat.filter(x => !six.includes(x)).sort((a, b) => b.mean - a.mean); // any further players: the next most used
  return [...six, ...rest].slice(0, Math.max(6, n)).map(x => x.c);
}
// o.pool: companions to choose from. o.P: the curve as 16 values from 0 to 1, when the page shows a curve of its own
function plan(D, f, st, o = {}){
  const ds = D.decades[f], mx = Math.max(...ds.map(d => d.per10k)), P = o.P || ds.map(d => d.per10k / mx), lanes = pickLanes(D, f, o.pool, st.comps.length);
  const share = st.comps.map((v, j) => ds.map(d => (lanes[j] && d.comp[lanes[j]]) || 0)), books = ds.map(d => d.books_with / d.books);
  const pick = (order, k) => order.slice(0, k).sort((a, b) => a - b);
  const sets = ds.map((d, i) => { const n = (o.P ? P[i] > 0 : d.mentions) ? Math.max(1, Math.round(P[i] * st.lead.max)) : 0; return {
    lead: pick(st.lead.order, n),                                                               // notes in the tune = how common it is
    lead2: pick([...st.lead.order.slice(1), st.lead.order[0]], n),                              // same count, answering rhythm on every second bar
    comps: st.comps.map((v, j) => pick(v.order, Math.round(share[j][i] * v.order.length))),     // share of recipes = share of slots
    hat: pick(st.hat.order, Math.round(books[i] * st.hat.order.length)),                        // share of cookbooks = share of slots
  }; });
  return { ds, mx, P, lanes, share, books, sets };
}
const tuneBar = (st, s) => st.lead.tune[Math.floor(s / st.steps) % st.lead.tune.length];
const leadSet = (st, pl, s) => { const dd = Math.min(15, Math.floor(s / (st.steps * st.bars))), z = pl.sets[dd];
  if (st.lead.tune){ const ev = tuneBar(st, s), n = z.lead.length ? Math.max(1, Math.round(pl.P[dd] * ev.length)) : 0; return ev.filter(e => e[3] < n).map(e => e[0]); } // how much of the written bar is played = how common it is
  return Math.floor(s / st.steps) % 2 ? z.lead2 : z.lead; };
const pAt = (P, u) => { const x = Math.max(0, Math.min(P.length - 1, u)), i = Math.min(P.length - 2, Math.floor(x)); return P[i] + (P[i + 1] - P[i]) * (x - i); };
// where the tune sits at a step: the curve's height at that moment, as a step of the scale
function leadAt(st, pl, s){
  const spd = st.steps * st.bars, p = pAt(pl.P, (s + .5) / spd - .5), home = Math.round(p * st.lead.span);
  let deg = home + st.lead.motif[(s % st.steps) % st.lead.motif.length]; if (deg < 0) deg = home;
  return { p, home, deg };
}

// ---------- engine: a mixer for one audio context. o.dest: where it plays into. o.muted: a Set of part ids
function makeEngine(ctx, st, sd, o = {}){
  const muted = o.muted || new Set();
  const out = ctx.createGain(), comp = ctx.createDynamicsCompressor(); out.gain.value = .7;
  comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .004; comp.release.value = .16; out.connect(comp); comp.connect(o.dest || ctx.destination);
  const n = Math.floor(ctx.sampleRate * 2.3), ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++){ const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.8); }
  const rev = ctx.createConvolver(), revG = ctx.createGain(); rev.buffer = ir; revG.gain.value = .5; rev.connect(revG); revG.connect(out);
  const dly = ctx.createDelay(2), fb = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3000; fb.gain.value = .42;
  dly.delayTime.value = sd * (st.div === 3 ? 2 : 3); dly.connect(lp); lp.connect(fb); fb.connect(dly); lp.connect(out);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const parts = {};
  const part = (id, o = {}) => {
    const g = ctx.createGain(), m = ctx.createGain(), p = ctx.createStereoPanner(); g.gain.value = o.gain == null ? 1 : o.gain; m.gain.value = muted.has(id) ? 0 : 1; p.pan.value = o.pan || 0;
    g.connect(m); m.connect(p); p.connect(out);
    if (o.rev){ const s = ctx.createGain(); s.gain.value = o.rev; m.connect(s); s.connect(rev); }
    if (o.dly){ const s = ctx.createGain(); s.gain.value = o.dly; m.connect(s); s.connect(dly); }
    parts[id] = { in:g, mute:m };
  };
  part('lead', { gain:(st.lead.gain || 1) * .9, rev:st.lead.rev, dly:st.lead.dly });
  st.comps.forEach((v, j) => part('c' + j, v));
  part('hat', { gain:1.2, pan:.15 }); part('clock', { gain:.85, rev:.06 });
  return { ctx, out, dly, rev, revG, noise, parts };
}
// one step of the bar: everything that sounds at this moment
function schedStep(E, st, pl, s, t0, sd, S){
  const spb = st.steps, spd = spb * st.bars, d = Math.min(15, Math.floor(s / spd)), k = s % spb, bar = Math.floor(s / spb);
  const t = t0 + (st.swing && k % 2 ? st.swing * sd : 0), chord = st.chords[bar % st.chords.length], Pt = E.parts, set = pl.sets[d];
  const nr = (reg, deg) => near(reg, st.root, st.scale, deg), beat = k % st.div === 0;
  if (s % spd === 0 && !S.closing) st.marker(E, Pt.clock.in, t, .8);
  for (const c of st.clock) if (c.steps.includes(k)) c.v(E, Pt.clock.in, t, c.vel || 1);
  if (set.hat.includes(k)) st.hat.v(E, Pt.hat.in, t, beat ? 1 : .6);
  st.comps.forEach((v, j) => {
    const hit = set.comps[j].indexOf(k); if (hit < 0) return;
    const vel = (st.close ? .2 + .8 * Math.min(1, pl.share[j][d] / .6) : .5 + .5 * Math.min(1, pl.share[j][d] / .7)) * (beat ? 1 : .82), dur = (v.len || 1.5) * sd, dest = Pt['c' + j].in, n = chord.length;
    if (v.mode === 'perc') v.v(E, dest, t, 0, vel);
    else if (v.mode === 'fixed') v.v(E, dest, t, v.midi, vel, dur);
    else if (v.mode === 'bass'){ let m = nr(v.reg, chord[0]); if (v.alt === 'oct' && k % st.div >= st.div / 2) m += 12; if (v.alt === 'fifth' && hit % 3 === 2) m = nr(v.reg + 4, chord[n - 1]); v.v(E, dest, t, m, vel, dur); }
    else if (v.mode === 'chord') chord.forEach((dg, i) => v.v(E, dest, t + (v.strum ? i * .02 : 0), nr(v.reg, dg), vel * .75, dur));
    else if (v.mode === 'arp'){ const i = hit % (n * 2); v.v(E, dest, t, nr(v.reg, chord[i % n]) + (i >= n ? 12 : 0), vel, dur); }
    else v.v(E, dest, t, nr(v.reg, chord[(bar + hit) % n]), vel, dur);
  });
  if (leadSet(st, pl, s).includes(k)){
    const L = st.lead, sc = L.scale || st.scale, a = leadAt(st, pl, s), m = sm(L.base, sc, L.tune ? tuneBar(st, s).find(e => e[0] === k)[1] : a.deg), dest = Pt.lead.in, vel = (st.close ? .25 + .75 * a.p : .5 + .5 * a.p) * (beat ? 1 : .85); // close: soft when rare, loud at the peak
    let dur = (L.len || 1) * sd;
    if (L.legato){ let g = 1; for (; g < spb * 2; g++){ const s2 = s + g; if (s2 >= 16 * spd || leadSet(st, pl, s2).includes(s2 % spb)) break; } dur = Math.min(g, spb) * sd * .96; }
    const u = (s + .5) / spd - .5, x = { p:a.p, from:S.last, k, acc:beat, trend:pAt(pl.P, u + .3) - pAt(pl.P, u - .3) }; // trend: is the curve rising or falling here
    if (L.grace && beat && S.last != null) L.v(E, dest, Math.max(E.ctx.currentTime, t - .075), sm(L.base, sc, a.deg + 1), vel * .55, .06, { p:a.p });
    L.v(E, dest, t, m, vel, dur, x);
    if (L.roll) L.v(E, dest, t + sd / 2, m, vel * .55, dur, x);
    // the harmony note slides more slowly than the tune: a slant of the bar
    if (L.tune && a.p > .8){ L.v(E, dest, t, m + 12, vel * .28, dur, { from:S.lastO, p:a.p }); S.lastO = m + 12; }
    if (L.harm && (!L.tune || a.p > .45)){ let h = null; for (const dg of chord){ const c = nr(m - 8, dg); if (m - c >= 3 && (h == null || Math.abs(m - c - 8) < Math.abs(m - h - 8))) h = c; } if (h != null){ (L.hv || L.v)(E, dest, t, h, vel * .5, dur, { from:S.lastH, slow:1.8, p:a.p, trend:x.trend }); S.lastH = h; } }
    S.last = m;
  }
}

// ---------- more players, for a page that shows more than six companions: every one of them gets an instrument
const XO = { 16:[[6,14,2,10,4,12,0,8],[3,11,7,15,1,9,5,13],[0,8,12,4,10,2,14,6],[5,13,1,9,7,15,3,11]], 12:[[4,10,1,7,2,8],[5,11,2,8,1,7],[0,6,9,3,10,4],[1,7,4,10,5,11]] };
const EXTRA = {
  island: [
    { name:'Kalimba', v:smp('kalimba'), mode:'arp', reg:76, len:1.5, gain:.35, dly:.15 },
    { name:'Clarinet', v:smp('clarinet', { atk:.04, rel:.2, vib:6 }), mode:'mel', reg:64, len:4, gain:.22, rev:.3 },
    { name:'Glockenspiel', v:smp('glockenspiel'), mode:'mel', reg:84, len:2, gain:.6, rev:.3 },
    { name:'Cello', v:smp('cello', { atk:.06, rel:.3, vib:6 }), mode:'mel', reg:50, len:5, gain:.25, rev:.3 },
    { name:'Accordion', v:smp('accordion', { atk:.03, rel:.15 }), mode:'chord', reg:62, len:2, gain:.25 },
    { name:'Woodblock', v:smp('woodblock'), mode:'fixed', midi:76, len:.5, gain:.6 },
    { name:'Music box', v:smp('music_box'), mode:'arp', reg:79, len:2, gain:.35 } ],
  synth: [
    { name:'Polysynth', v:smp('pad_3_polysynth', { atk:.02, rel:.2 }), mode:'chord', reg:62, len:2, gain:.16 },
    { name:'Breathy synth', v:smp('lead_4_chiff'), mode:'mel', reg:72, len:2, gain:.25, dly:.15 },
    { name:'Music box', v:smp('music_box'), mode:'arp', reg:84, len:2, gain:.35, dly:.2 },
    { name:'Blip', v:perc(DR.blip(1320)), mode:'perc', gain:.9 },
    { name:'Click', v:perc(DR.click), mode:'perc', gain:.5 },
    { name:'Atmosphere', v:smp('fx_4_atmosphere', { atk:.08, rel:.5 }), mode:'mel', reg:67, len:6, gain:.25, rev:.5 },
    { name:'Halo pad', v:smp('pad_7_halo', { atk:.1, rel:.5 }), mode:'mel', reg:60, len:6, gain:.2, rev:.4 } ],
  addis: [
    { name:'Tenor sax', v:smp('tenor_sax', { atk:.03, rel:.15, vib:6 }), mode:'mel', reg:58, len:3, gain:.25, rev:.25 },
    { name:'Muted trumpet', v:smp('muted_trumpet', { atk:.02, rel:.12 }), mode:'mel', reg:67, len:2, gain:.25, rev:.25 },
    { name:'Muted guitar', v:smp('electric_guitar_muted'), mode:'arp', reg:60, len:1, gain:.4 },
    { name:'Flute', v:smp('flute', { atk:.04, rel:.2, vib:10 }), mode:'mel', reg:79, len:3, gain:.25, rev:.3 },
    { name:'Agogo bells', v:smp('agogo'), mode:'fixed', midi:72, len:.5, gain:.5 },
    { name:'Piano', v:smp('acoustic_grand_piano'), mode:'arp', reg:72, len:2, gain:.35 },
    { name:'Kalimba', v:smp('kalimba'), mode:'arp', reg:76, len:1.5, gain:.35 } ],
  sunda: [
    { name:'Saron (glockenspiel)', v:smp('glockenspiel'), mode:'arp', reg:79, len:2, gain:.3, rev:.25 },
    { name:'Kenong (agogo bell)', v:smp('agogo'), mode:'fixed', midi:69, len:1, gain:.5 },
    { name:'Bonang (steel pan)', v:smp('steel_drums'), mode:'arp', reg:67, len:1.5, gain:.35 },
    { name:'Kalimba', v:smp('kalimba'), mode:'arp', reg:76, len:1.5, gain:.35 },
    { name:'Pan pipes', v:smp('pan_flute', { atk:.04, rel:.3, vib:10 }), mode:'mel', reg:76, len:4, gain:.22, rev:.4 },
    { name:'Tubular bells', v:smp('tubular_bells'), mode:'mel', reg:60, len:6, gain:.25, rev:.4 },
    { name:'Music box', v:smp('music_box'), mode:'arp', reg:84, len:2, gain:.35 } ],
};
const KIND = { e808:'synth', electro:'synth', autobahn:'synth', computer:'synth', plastik:'synth', minus:'synth', cosmic:'synth', electro3:'synth', motor3:'synth', e8083:'synth', calung3:'sunda', addis:'addis', walias:'addis', calung:'sunda', sunda:'sunda' }; // the rest: island
// the style with n backing players: its own six, then as many more as are needed, none of them a sound it already has
function withPlayers(id, n){
  const b = STYLES[id]; if (n <= b.comps.length) return b;
  const names = new Set([b.lead.name, ...b.comps.map(c => c.name)]), ins = new Set(insOf(b));
  const more = EXTRA[KIND[id] || 'island'].filter(x => !names.has(x.name) && !(x.v.ins && ins.has(x.v.ins))).slice(0, n - b.comps.length)
    .map((x, i) => ({ ...x, order: XO[b.steps][i % 4], pan: [-.5, .5, -.15, .15][i % 4] }));
  return Object.assign(Object.create(b), { comps: [...b.comps, ...more] });
}

// the close of a song: nothing is played past the last year, because there is no data there. The notes already
// sounding from the last bar are simply left to ring: the room is opened up a little under them, and they die away
function ending(E, st, pl, t, sd, S){
  const fade = 2; // seconds
  if (E.revG){ E.revG.gain.setValueAtTime(E.revG.gain.value, t); E.revG.gain.linearRampToValueAtTime(1.1, t + .5); }
  E.out.gain.setValueAtTime(E.out.gain.value, t + .25); E.out.gain.linearRampToValueAtTime(0, t + fade);
}

// what the timekeeping parts are called: the drums of the beat, and the sound that marks each new decade
const DRN = new Map([[DR.kick808, 'kick'], [DR.kick909, 'kick'], [DR.kickSoft, 'soft kick'], [DR.snare, 'snare'], [DR.snareE, 'snare'], [DR.clap, 'clap'], [DR.brush, 'brushes'], [DR.rim, 'rimshot'], [DR.kdLo, 'kendang'], [DR.kdHi, 'kendang'], [DR.crash, 'crash'], [WAVE, 'wave'], [PAHU, 'hula drums'], [PAHU2, 'hula drums']]);
const clockName = st => [...new Set(st.clock.map(c => DRN.get(c.v) || 'drum'))].join(' and ');
const markerName = st => DRN.get(st.marker) || (String(st.marker).includes('burst') ? 'soft cymbal' : 'gong');

return { withPlayers, clockName, markerName, tuneBar, ending, STYLES, insOf, sf2Ready, loadIns, load, loaded, pickLanes, plan, leadSet, leadAt, makeEngine, schedStep };
})();
