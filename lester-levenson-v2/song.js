// NOTE: the shipped film uses music.sh (generated acoustic track). This synthesized score is the unused alternative; running it overwrites out/music.wav.
// THE SONG v2 — low felt piano + warm strings. Nothing shrill: no birds, no high melody, no constant wind.
//   node song.js → out/music.wav + the volume table
const path = require('path');
const fs = require('fs');
const { SR, Bus, reverb, OnePole, rng } = require('./engine/audio/dsp');
const I = require('./engine/audio/instruments');
const MIX = require('./engine/audio/mix');
const sc = require('./score');
const { DURATION, BEAT } = sc;

const N = Math.ceil(DURATION * SR);
const bus = () => new Bus(N);
const piano = bus(), lead = bus(), strings = bus(), fx = bus(), verb = bus();

const LEVEL_DB = {
  piano: -12, //    피아노 반주
  lead: -10, //     멜로디
  strings: -14, //  따뜻한 현악
  verb: -14, //     잔향
  fx: -24, //      바람 (장면이 바뀔 때만)
  voice: 0,
};
const DUCK = 0.5;
const mtof = (n) => 440 * Math.pow(2, (n - 69) / 12);

// felt piano: the tone starts round and gets rounder (the low-pass closes as the note rings)
function feltPiano(midi, dur, vel, seed) {
  const f = mtof(midi), ring = dur + 1.4, len = Math.ceil((ring + 0.8) * SR), out = new Float32Array(len);
  const l1 = new OnePole(), l2 = new OnePole(), r = rng(seed), ph = [0, 1, 2].map(() => r() * 3);
  const tau = 2.6 * Math.pow(220 / f, 0.4), att = 0.028;
  const P = [1, 0.42, 0.16, 0.07, 0.025];
  for (let i = 0; i < len; i++) {
    const t = i / SR; let x = 0;
    for (let k = 1; k <= P.length; k++) {
      const fk = f * k * Math.sqrt(1 + 0.0003 * k * k), e = Math.exp(-t * (1 + 0.6 * (k - 1)) / tau);
      x += P[k - 1] * e * (Math.sin(2 * Math.PI * fk * t + ph[0]) + 0.5 * Math.sin(2 * Math.PI * fk * 1.0009 * t + ph[1]));
    }
    const a = t < att ? 0.5 - 0.5 * Math.cos(Math.PI * t / att) : 1, rel = t < ring ? 1 : Math.max(0, 1 - (t - ring) / 0.8);
    const cut = 500 + 900 * vel * Math.exp(-t * 2.2);
    out[i] = l2.lp(l1.lp(x * a * rel * vel * 0.35, cut * 1.4), cut * 2);
  }
  return out;
}
// strings: three slightly detuned players, slow bow, gentle vibrato, only low partials
function warmStrings(midi, dur, seed) {
  const f = mtof(midi), rel = 1.6, len = Math.ceil((dur + rel) * SR), L = new Float32Array(len), R = new Float32Array(len), r = rng(seed);
  for (let v = 0; v < 3; v++) {
    const det = 1 + (v - 1) * 0.0022, vr = 4.4 + r() * 0.5, ph0 = r() * 6; let ph = ph0;
    const gl = [0.8, 0.5, 0.25][v], gr = [0.25, 0.5, 0.8][v];
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      ph += 2 * Math.PI * f * det * (1 + 0.0025 * Math.min(1, t) * Math.sin(2 * Math.PI * vr * t + ph0)) / SR;
      const e = Math.min(1, t / 0.9), en = t < dur ? e * e * (3 - 2 * e) : Math.pow(Math.max(0, 1 - (t - dur) / rel), 2);
      const x = (Math.sin(ph) + 0.4 * Math.sin(2 * ph) + 0.2 * Math.sin(3 * ph) + 0.08 * Math.sin(4 * ph)) * en * (0.85 + 0.15 * Math.sin(t * 1.3 + v)) * 0.12;
      L[i] += x * gl; R[i] += x * gr;
    }
  }
  return { L, R };
}

const hum = rng(77);
for (const n of sc.arp) {
  const x = feltPiano(n.midi, BEAT * 1.6, n.vel, Math.round(n.t * 100)), t = Math.max(0, n.t + hum() * 0.008), pan = (n.midi - 58) / 40;
  piano.addMono(x, t, 0.5, pan); verb.addMono(x, t, 0.3, pan);
}
sc.chords.forEach((c, i) => {
  const d = c.t1 - c.t0, b = feltPiano(c.bass + 12, d, 0.55, 5 + i);
  piano.addMono(b, c.t0, 0.5, -0.1); verb.addMono(b, c.t0, 0.15);
  for (const [k, n] of [c.bass + 12, c.notes[1], c.notes[2], c.notes[3]].entries()) {
    const s = warmStrings(n, d, 40 + i * 7 + k); strings.addStereo(s.L, s.R, Math.max(0, c.t0 - 0.12), k ? 0.7 : 0.9); verb.addStereo(s.L, s.R, Math.max(0, c.t0 - 0.12), 0.35);
  }
});
for (const n of sc.MEL) {
  const x = feltPiano(n.midi, n.dur, 0.62, Math.round(n.t * 10) + 3);
  lead.addMono(x, n.t + 0.015, 0.7, 0.1); verb.addMono(x, n.t + 0.015, 0.45, 0.1);
}

// wind: one soft breath per scene change, dark (never above 700 Hz)
const breath = (t, len, g, a, b) => { if (t > 0 && t < DURATION) fx.addMono(I.noiseSweep(len, a, b, { q: 0.7, pink: true, shape: (x) => Math.sin(Math.PI * x) ** 2 }), t, g); };
sc.starts.slice(1).forEach((t) => breath(t - 0.45, 1.1, 0.2, 220, 650));
for (const t of sc.sfx.drift) breath(t, 1.1, 0.1, 600, 260);

// ---------- narration (voice mode) ----------
const stems = { piano, lead, strings, fx };
if (sc.VT && sc.VT.file) {
  const v = MIX.loadAudio(path.join(__dirname, sc.VT.file), { length: DURATION });
  const hp = [new OnePole(), new OnePole()];
  for (let i = 0; i < N; i++) { v.L[i] -= hp[0].lp(v.L[i], 80); v.R[i] -= hp[1].lp(v.R[i], 80); } // gentle high-pass
  const voice = bus(); voice.L.set(v.L.subarray(0, N)); voice.R.set(v.R.subarray(0, N));
  stems.voice = voice;
}
stems.verb = reverb(verb, { room: 0.88, damp: 0.45, predelay: 0.02 });
if (stems.voice) MIX.duck([stems.piano, stems.lead, stems.strings, stems.verb], stems.voice, { depth: DUCK, release: 0.6 });

// ---------- mix ----------
const GAIN = Object.fromEntries(Object.keys(stems).map((k) => [k, Math.pow(10, LEVEL_DB[k] / 20)]));
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const mix = MIX.mixdown(stems, GAIN, { stemDir: process.env.STEMS ? out : null });
MIX.highpass(mix, 30);
MIX.fadeOut(mix, DURATION - 2.2, DURATION);
const M = MIX.master(mix, parseFloat(process.env.DRIVE || '0.6'), undefined, { lufs: process.env.LUFS ? parseFloat(process.env.LUFS) : null });
MIX.writeWav(path.join(out, 'music.wav'), mix);

// ---------- the sound table — shown as VOLUME (like a phone): bigger number = louder, 1 step = 1 dB ----------
// volume = 100 + measured dB (100 = the loudest a file can hold). The user steers with these numbers; the knobs above stay in dB.
const NAMES = { piano: '피아노 반주', lead: '멜로디', verb: '잔향(울림)', strings: '따뜻한 현악', fx: '바람', voice: '내레이션' };
function level(b, g) { // the average while the sound is actually playing: 50 ms windows within 40 dB of its loudest moment
  const w = Math.round(0.05 * SR), E = [];
  for (let i0 = 0; i0 + w <= b.n; i0 += w) { let ws = 0; for (let i = i0; i < i0 + w; i++) { const x = (b.L[i] + b.R[i]) * 0.5; ws += x * x; } E.push(ws / w); }
  const mx = Math.max(0, ...E), on = E.filter((e) => e > mx * 1e-4 && e > 1e-14);
  return on.length ? 20 * Math.log10(Math.sqrt(on.reduce((a, e) => a + e, 0) / on.length) * g) : -Infinity; // scales exactly with the knob
}
const vol = (db) => (Number.isFinite(db) ? Math.max(0, Math.round(100 + db)) : 0);
const now = Object.fromEntries(Object.keys(stems).map((k) => [k, vol(level(stems[k], GAIN[k]))]));
now.total = vol(MIX.lufs(mix));
const prevFile = path.join(out, 'sound-levels.json');
let prev = null;
try { prev = JSON.parse(fs.readFileSync(prevFile, 'utf8')); } catch (e) { prev = null; }
const bar = (v) => '█'.repeat(Math.max(0, Math.round(v / 2)));
const change = (k) => { if (!prev || prev[k] === undefined || prev[k] === now[k]) return ''; const d = now[k] - prev[k]; return `${prev[k]} → ${now[k]} (${d > 0 ? '+' : ''}${d})`; };
const order = Object.keys(stems).sort((a, b) => now[b] - now[a]);
const table = [
  `소리 볼륨 표 (${DURATION.toFixed(1)}초) — 숫자가 클수록 큰 소리 · 1칸 = 살짝 차이`,
  '',
  '| 소리 | 볼륨 | 느낌 | 바뀐 것 |',
  '|---|---|---|---|',
  ...order.map((k) => `| ${NAMES[k]} | **${now[k]}** | ${bar(now[k])} | ${change(k)} |`),
  `| **전체 음량** | **${now.total}** | (유튜브 보통 영상 ≈ 86) | ${change('total')} |`,
  '',
  '체감: 3칸 = 살짝 · 6칸 = 절반 느낌 · 10칸 = 확 작게.  예) "바람 3 낮춰", "피아노 반주 62로", "전체 80으로"',
  '',
  '유튜브 기준 (전체 음량, 대략):',
  '  · 86 = 유튜브 보통 영상. 유튜브는 86보다 큰 영상은 86으로 줄이고, 작은 영상은 키워 주지 않아요.',
  '  · 76~80 = 명상·수면·잔잔한 음악 채널에서 흔한 크기',
  `  · ${now.total} = 지금 이 영상${now.total < 80 ? ' (다른 영상 뒤에 나오면 작게 느껴질 수 있어요)' : ''}`,
  '  · 내레이션이 있으면: 배경 음악은 목소리보다 15~20칸 아래가 보통 (목소리가 또렷하게 들림)',
].join('\n');
fs.writeFileSync(prevFile, JSON.stringify(now));
fs.writeFileSync(path.join(out, 'sound-levels.md'), table + '\n');
console.log(`wrote out/music.wav (${DURATION.toFixed(2)}s)\n`);
console.log(table);
