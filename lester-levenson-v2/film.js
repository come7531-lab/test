// THE FILM — 레스터 레븐슨의 지혜. Crayon colours, hand-drawn lines, hand-written words.
// Every frame is a pure function of t.
(function () {
  const U = globalThis.U, G = globalThis.G, S = globalThis.SCORE, Studio = globalThis.Studio;
  const { T, ev } = S;
  const { clamp, lerp, ease } = U;
  const W = G.W, H = G.H;
  const H1 = (...a) => U.hash(...a);

  // ======================= STYLE TOOLKIT — keep as is (palette, crayon fill/line, words, arrows, person) =======================
  // ---------- palette (crayon box) ----------
  const C = {
    paper: '#F7F0E1', ink: '#4A3B33', inkSoft: '#6B5A4E',
    sky: '#AFC8DA', skyWarm: '#F6C9A8', hill: '#9DBF7E', hill2: '#7FA868', lake: '#7FB0C9',
    coral: '#EE8C78', purple: '#A98BC9', teal: '#6CB9A9', yellow: '#F7CF5B', orange: '#F2A15B',
    pink: '#F2A7B5', red: '#E46F6A', skin: '#F4CFAE', shirt: '#7FA7D6', sack: '#A9825E', cream: '#FBF3E3', lilac: '#D9CFE6',
  };
  const FONT = '"Gaegu", "NanumPen", sans-serif';
  let grain = null; // wax texture: little specks of paper showing through the crayon
  let jk = 1; // line wobble (smaller when the pen is scaled up)
  let fBoil = 0; // crayon strokes re-drawn 4x a second, like real animation cels
  let tBoil = 0; // slow line boil (4 fps): alive but calm

  const pr = (t, t0, d) => clamp((t - t0) / d);
  const sm = (x) => x * x * (3 - 2 * x);

  // ---------- crayon toolkit ----------
  function blobPts(cx, cy, rx, ry, seed, n = 44, amp = 0.04) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = 1 + amp * (0.6 * Math.sin(a * 2 + seed * 1.7) + 0.4 * Math.sin(a * 3 + seed * 0.9)) + (H1(seed, i) - 0.5) * 0.008;
      pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    return pts;
  }
  function rrPts(x, y, w, h, r) {
    const pts = [], n = 6;
    const arc = (cx, cy, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
    arc(x + w - r, y + r, -Math.PI / 2); arc(x + w - r, y + h - r, 0); arc(x + r, y + h - r, Math.PI / 2); arc(x + r, y + r, Math.PI);
    return pts;
  }
  function trace(ctx, pts, closed = true) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (closed) ctx.closePath();
  }
  function bbox(pts) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return [x0 - 6, y0 - 6, x1 - x0 + 12, y1 - y0 + 12];
  }

  // colour a closed shape in with crayon strokes; p = how much is coloured in so far (0..1)
  function crayonFill(ctx, pts, color, { p = 1, seed = 1, angle = -0.55, gap = 8, lw = 9, tint = 0.32, alpha = 0.85 } = {}) {
    if (p <= 0) return;
    const [bx, by, bw, bh] = bbox(pts);
    ctx.save();
    trace(ctx, pts); ctx.clip();
    ctx.globalAlpha = tint * Math.min(1, p * 1.4);
    ctx.fillStyle = color; ctx.fillRect(bx, by, bw, bh);
    const cx = bx + bw / 2, cy = by + bh / 2, R = Math.hypot(bw, bh) / 2 + 10;
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const n = Math.ceil((2 * R) / gap), shown = Math.floor(n * p);
    ctx.strokeStyle = color; ctx.lineCap = 'round';
    for (let i = 0; i < shown; i++) {
      const off = -R + i * gap + (H1(seed, i, 1) - 0.5) * gap * 0.8;
      ctx.globalAlpha = alpha * (0.55 + 0.45 * H1(seed, i, 2));
      ctx.lineWidth = lw * (0.7 + 0.5 * H1(seed, i, 3));
      ctx.beginPath();
      const steps = Math.max(3, Math.ceil((2 * R) / 46));
      for (let k = 0; k <= steps; k++) {
        const along = -R + (k / steps) * 2 * R;
        const jit = (H1(seed, i, k + 10) - 0.5) * gap * 0.9;
        const x = cx + ca * along - sa * (off + jit), y = cy + sa * along + ca * (off + jit);
        k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (grain) { ctx.fillStyle = grain; ctx.fillRect(bx, by, bw, bh); }
    ctx.restore();
  }

  // a crayon line that draws itself on as p goes 0 → 1
  function crayonLine(ctx, pts, { color = C.ink, lw = 6, p = 1, seed = 3, alpha = 0.92, closed = false } = {}) {
    if (p <= 0 || pts.length < 2) return;
    const P = closed ? [...pts, pts[0]] : pts;
    // resample + jitter
    const res = [];
    for (let i = 0; i < P.length - 1; i++) {
      const [x0, y0] = P[i], [x1, y1] = P[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 14));
      for (let k = 0; k < n; k++) res.push([lerp(x0, x1, k / n), lerp(y0, y1, k / n)]);
    }
    res.push(P[P.length - 1]);
    let L = 0; const acc = [0];
    for (let i = 1; i < res.length; i++) { L += Math.hypot(res[i][0] - res[i - 1][0], res[i][1] - res[i - 1][1]); acc.push(L); }
    const stop = L * p;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = color;
    for (let pass = 0; pass < 2; pass++) {
      ctx.globalAlpha = pass ? alpha * 0.45 : alpha;
      ctx.lineWidth = pass ? lw * 0.55 : lw;
      ctx.beginPath();
      for (let i = 0; i < res.length && acc[i] <= stop; i++) {
        const a = (pass ? 1.6 : 0.8) * jk;
        const x = res[i][0] + (H1(seed, i, pass, tBoil) - 0.5) * a * 2 + (pass ? 1.4 * jk : 0);
        const y = res[i][1] + (H1(seed + 5, i, pass, tBoil) - 0.5) * a * 2 + (pass ? -jk : 0);
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  const shape = (ctx, pts, color, o = {}) => {
    if (o.under !== false && (o.fill ?? 1) > 0) { ctx.save(); trace(ctx, pts); ctx.globalAlpha *= Math.min(1, (o.fill ?? 1) * 2); ctx.fillStyle = C.paper; ctx.fill(); ctx.restore(); }
    crayonFill(ctx, pts, color, { p: o.fill ?? 1, seed: (o.seed || 1) + (o.still ? 0 : fBoil * 1000), gap: o.gap, lw: o.flw, angle: o.angle, tint: o.tint });
    if (o.line !== false) crayonLine(ctx, pts, { color: o.stroke || C.ink, lw: o.lw || 5, p: o.p ?? 1, seed: (o.seed || 1) + 50, closed: true });
  };
  function curve(a, b, bend = 0.25, n = 24) {
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
    const c = [mx - dy * bend, my + dx * bend];
    const pts = [];
    for (let i = 0; i <= n; i++) { const u = i / n; pts.push([(1 - u) * (1 - u) * a[0] + 2 * u * (1 - u) * c[0] + u * u * b[0], (1 - u) * (1 - u) * a[1] + 2 * u * (1 - u) * c[1] + u * u * b[1]]); }
    return pts;
  }
  // hand-drawn arrow along a curve; the head appears when the line arrives
  function arrow(ctx, a, b, { bend = 0.25, color = C.ink, lw = 6, p = 1, seed = 9, head = 30 } = {}) {
    if (p <= 0) return;
    const pts = curve(a, b, bend);
    crayonLine(ctx, pts, { color, lw, p: Math.min(1, p / 0.85), seed });
    const hp = pr(p, 0.85, 0.15);
    if (hp > 0) {
      const e = pts[pts.length - 1], q = pts[pts.length - 4];
      const ang = Math.atan2(e[1] - q[1], e[0] - q[0]);
      for (const s of [-1, 1]) {
        const h = [e[0] - Math.cos(ang + s * 0.5) * head, e[1] - Math.sin(ang + s * 0.5) * head];
        crayonLine(ctx, [e, h], { color, lw, p: hp, seed: seed + s * 3 });
      }
    }
  }
  // hand-written word: writes on left → right, pops in with a little zoom
  function word(ctx, str, x, y, { size = 80, color = C.ink, t = 0, t0 = 0, d = 0.5, rot = 0, weight = 700, align = 'center', pop = true, fam = FONT, shadow = true } = {}) {
    const p = pr(t, t0, d);
    if (p <= 0) return;
    ctx.save();
    ctx.font = `${weight} ${size}px ${fam}`;
    const w = ctx.measureText(str).width;
    const sc = pop ? lerp(0.55, 1, ease.outBack(pr(t, t0, 0.42), 2.2)) * (1 + 0.025 * Math.sin((t - t0) * 1.2)) : 1;
    ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sc, sc);
    const x0 = align === 'center' ? -w / 2 : align === 'right' ? -w : 0;
    ctx.beginPath(); ctx.rect(x0 - 12, -size * 1.2, (w + 24) * p, size * 1.8); ctx.clip();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    if (shadow) { ctx.globalAlpha = 0.85; ctx.fillStyle = C.paper; ctx.lineWidth = size * 0.16; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(251,243,227,0.9)'; ctx.strokeText(str, x0, 0); }
    ctx.globalAlpha = 1; ctx.fillStyle = color; ctx.fillText(str, x0, 0);
    ctx.globalAlpha = 0.35; ctx.fillText(str, x0 + 1.5, -1.5); // crayon double-pass
    ctx.restore();
  }
  // hand-drawn loop around something (a circle that overshoots)
  function loop(ctx, cx, cy, rx, ry, { color = C.coral, lw = 5, p = 1, seed = 4 } = {}) {
    const pts = [];
    for (let i = 0; i <= 50; i++) { const a = -2.2 + (i / 50) * Math.PI * 2.25; const k = 1 + 0.05 * Math.sin(i * 0.7 + seed); pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]); }
    crayonLine(ctx, pts, { color, lw, p, seed });
  }
  function sparkle(ctx, x, y, r, t, t0, color = C.yellow) {
    const p = pr(t, t0, 0.35);
    if (p <= 0) return;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.3;
      crayonLine(ctx, [[x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45], [x + Math.cos(a) * r, y + Math.sin(a) * r]], { color, lw: 5, p, seed: i + x });
    }
  }
  function birdV(ctx, x, y, s, t, seed) {
    const f = Math.sin(t * 3.5 + seed) * 0.35;
    crayonLine(ctx, [[x - 22 * s, y - (8 + f * 14) * s], [x - 9 * s, y - 2 * s], [x, y + 3 * s], [x + 9 * s, y - 2 * s], [x + 22 * s, y - (8 + f * 14) * s]], { color: C.ink, lw: 4, seed });
  }
  function cloud(ctx, cx, cy, s, color, seed, o = {}) {
    const pts = [];
    const bumps = [[-1, 0.15, 0.55], [-0.45, -0.35, 0.65], [0.25, -0.45, 0.7], [0.9, -0.05, 0.6], [0.45, 0.35, 0.55], [-0.35, 0.4, 0.55]];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a) * 0.62;
      let best = 0;
      for (const [bx, by, br] of bumps) { const px = bx * 0.75, py = by * 0.75; const dd = dx * px + dy * py; const r = dd + Math.sqrt(Math.max(0, br * br - (px * px + py * py - dd * dd))); best = Math.max(best, r); }
      pts.push([cx + dx * best * s, cy + dy * best * s]);
    }
    shape(ctx, pts, color, { seed, ...o });
  }

  // dark hair on the top of a round head
  function hairCap(ctx, cx, cy, r, seed) {
    const pts = [];
    for (let i = 0; i <= 20; i++) { const a = Math.PI * 1.08 + (i / 20) * Math.PI * 0.84; pts.push([cx + Math.cos(a) * r * 1.04, cy + Math.sin(a) * r * 1.04]); }
    for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push([lerp(cx + r * 0.9, cx - r * 0.9, u), cy - r * 0.42 - Math.sin(u * Math.PI) * r * 0.12 + Math.sin(u * 18) * r * 0.03]); }
    shape(ctx, pts, '#5A4335', { seed, lw: 4, tint: 0.7, gap: 6, flw: 8 });
  }

  // ---------- a little person ----------
  // feet at (x, y). arms: 'down' | 'up' | 'hold' (right hand up) ; face: 'tired' | 'calm' | 'smile'
  function person(ctx, x, y, s, { bend = 0, arms = 'down', face = 'calm', shirt = C.shirt, sit = false, seed = 20, fill = 1 } = {}) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    if (sit) {
      shape(ctx, blobPts(0, -22, 78, 26, seed + 1), '#8C7A6B', { seed: seed + 1, fill });
    } else {
      crayonLine(ctx, [[-16, -92], [-20, -4]], { lw: 11, seed: seed + 2 });
      crayonLine(ctx, [[16, -92], [22, -4]], { lw: 11, seed: seed + 3 });
      crayonLine(ctx, [[-30, -2], [-12, -2]], { lw: 10, seed: seed + 4 });
      crayonLine(ctx, [[12, -2], [32, -2]], { lw: 10, seed: seed + 5 });
    }
    ctx.translate(0, sit ? -40 : -88); ctx.rotate(bend);
    const hands = {
      down: [[-50, -18], [50, -18]], up: [[-84, -210], [84, -210]], hold: [[-50, -18], [70, -222]],
      lap: [[-30, -8], [30, -8]],
    }[arms];
    const sh = [[-34, -102], [34, -102]];
    // arms behind the body
    for (let i = 0; i < 2; i++) {
      const el = [lerp(sh[i][0], hands[i][0], 0.5) + (i ? 12 : -12), lerp(sh[i][1], hands[i][1], 0.5) + 6];
      crayonLine(ctx, [sh[i], el, hands[i]], { lw: 11, seed: seed + 10 + i });
      shape(ctx, blobPts(hands[i][0], hands[i][1], 11, 11, seed + 12 + i, 16), C.skin, { seed: seed + 12 + i, lw: 4, fill });
    }
    shape(ctx, rrPts(-44, -122, 88, 124, 34), shirt, { seed: seed + 6, fill, lw: 6 });
    shape(ctx, blobPts(0, -164, 42, 44, seed + 7, 36, 0.03), C.skin, { seed: seed + 7, fill, lw: 6 });
    hairCap(ctx, 0, -164, 42, seed + 8);
    // face
    if (face === 'tired') {
      crayonLine(ctx, [[-20, -160], [-8, -158]], { lw: 5, seed: seed + 20 });
      crayonLine(ctx, [[8, -158], [20, -160]], { lw: 5, seed: seed + 21 });
      crayonLine(ctx, curve([-12, -136], [12, -136], -0.25), { lw: 4, seed: seed + 22 }); // frown
      shape(ctx, blobPts(34, -184, 6, 10, seed + 23, 14), '#8EC7E8', { seed: seed + 23, lw: 3 });
    } else {
      crayonLine(ctx, curve([-22, -160], [-8, -160], 0.4), { lw: 4.5, seed: seed + 20 });
      crayonLine(ctx, curve([8, -160], [22, -160], 0.4), { lw: 4.5, seed: seed + 21 });
      crayonLine(ctx, curve([-14, -140], [14, -140], face === 'smile' ? 0.45 : 0.25), { lw: 4.5, seed: seed + 22 });
      ctx.globalAlpha = 0.35; ctx.fillStyle = C.pink;
      ctx.beginPath(); ctx.arc(-26, -146, 8, 0, 7); ctx.arc(26, -146, 8, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    }
    ctx.restore();
    // world position of the right hand (for balloon strings), only exact when bend = 0
    return { handR: [x + hands[1][0] * s, y + ((sit ? -40 : -88) + hands[1][1]) * s], chest: [x, y + ((sit ? -40 : -88) - 64) * s] };
  }

  // ======================= PER-FILM PART (v2: everything moves) =======================
  const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos;
  const vgrad = (ctx, stops) => { const g = ctx.createLinearGradient(0, 0, 0, H); for (const [y, c] of stops) g.addColorStop(clamp(y / H), c); return g; };
  const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

  // ---------- parallax layers: wide cached pictures that slide at their own depth ----------
  const OX = 560, OY = 200, layerCache = new Map();
  function plate(ctx, key, draw, dx = 0, dy = 0) {
    const s = G.scale || 1, k = key + s;
    let c = layerCache.get(k);
    if (!c) {
      c = G.makeCanvas(Math.round((W + 2 * OX) * s), Math.round((H + 2 * OY) * s));
      const x = c.getContext('2d'); x.setTransform(s, 0, 0, s, OX * s, OY * s);
      const a = tBoil, b = fBoil; tBoil = fBoil = 0; draw(x); tBoil = a; fBoil = b;
      layerCache.set(k, c);
    }
    ctx.drawImage(c, dx - OX, dy - OY, W + 2 * OX, H + 2 * OY);
  }
  // camera with depth: 0 = painted on the sky, 1 = where the story happens, >1 = right in front of the lens
  function depth(ctx, c, d, fn) {
    const z = 1 + (c.z - 1) * (0.35 + 0.65 * d);
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate((c.rot || 0) * d); ctx.scale(z, z);
    ctx.translate(-W / 2 - (c.x - W / 2) * d, -H / 2 - (c.y - H / 2) * d);
    fn(); ctx.restore();
  }
  const ridge = (base, amp, seed, f = 1) => { const p = []; for (let i = 0; i <= 60; i++) { const x = -OX + (i / 60) * (W + 2 * OX); p.push([x, ridgeY(x, base, amp, seed, f)]); } return p; };
  const ridgeY = (x, base, amp, seed, f = 1) => base - amp * (0.6 * sin(x * 0.0021 * f + seed) + 0.4 * sin(x * 0.0047 * f + seed * 2.3));
  function land(ctx, pts, color, edge, seed) {
    const poly = [...pts, [W + OX, H + OY], [-OX, H + OY]];
    trace(ctx, poly); ctx.fillStyle = C.paper; ctx.fill();
    crayonFill(ctx, poly, color, { seed, gap: 8, lw: 11, tint: 0.5 });
    crayonLine(ctx, pts, { lw: 5, seed: seed + 1, color: edge });
  }
  const sky = (stops, seed) => (ctx) => { ctx.fillStyle = C.paper; ctx.fillRect(-OX, -OY, W + 2 * OX, H + 2 * OY); crayonFill(ctx, box(-OX, -OY, W + OX, H + OY), vgrad(ctx, stops), { seed, gap: 9, lw: 12, tint: 0.45, alpha: 0.55 }); };

  // ---------- things that live in the wind ----------
  function grass(ctx, x, y, s, t, wind = 1, col = '#5E7F4A') {
    for (let i = -1; i <= 1; i++) { const b = i * 7 + wind * (5 + 3.5 * sin(t * 1.5 + x * 0.013 + i)); crayonLine(ctx, [[x + i * 5, y], [x + i * 5 + b * 0.4 * s, y - 14 * s], [x + i * 5 + b * s, y - 27 * s]], { color: col, lw: 4, seed: i + 5 }); }
  }
  function tree(ctx, x, y, s, t, seed, col = C.hill2, wind = 1) {
    const w = wind * (4 * sin(t * 0.9 + seed)) * s;
    crayonLine(ctx, [[x, y], [x + w * 0.2, y - 70 * s], [x + w * 0.6, y - 140 * s]], { lw: 20 * s, seed, color: '#8A6A50' });
    [[-46, -165, 58], [44, -175, 60], [0, -222, 66]].forEach(([dx, dy, r], i) => shape(ctx, blobPts(x + dx * s + w * (0.8 + i * 0.25), y + dy * s + 1.5 * sin(t * 1.1 + i + seed), r * s, r * 0.9 * s, seed + i, 30, 0.05), i === 2 ? (col === C.hill2 ? C.hill : '#E3A9B8') : col, { seed: seed + i, lw: 5, gap: 7, flw: 9 }));
  }
  function flower(ctx, x, y, s, g, t, color, seed) {
    if (g <= 0) return;
    const e = ease.outBack(Math.min(1, g), 1.6), sw = 4 * sin(t * 1.2 + seed) * s, h = 58 * s * e;
    crayonLine(ctx, [[x, y], [x + sw * 0.3, y - h * 0.5], [x + sw, y - h]], { color: '#5E8F4F', lw: 5 * s + 1, seed });
    ctx.save(); ctx.translate(x + sw, y - h); ctx.rotate(sw * 0.03 + (1 - e) * 2); bloom(ctx, 0, 0, 15 * s * e, color, seed); ctx.restore();
  }
  function bloom(ctx, x, y, r, color, seed) {
    if (r < 1) return;
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; shape(ctx, blobPts(x + cos(a) * r, y + sin(a) * r, r * 0.72, r * 0.72, seed + i, 14), color, { seed: seed + i, lw: 3, gap: 5, flw: 6 }); }
    shape(ctx, blobPts(x, y, r * 0.55, r * 0.55, seed + 9, 12), C.yellow, { seed: seed + 9, lw: 3, gap: 4, flw: 5 });
  }
  function petals(ctx, t, n, { seed = 1, cols = [C.pink, C.coral, C.yellow], speed = 170, a = 1, up = 0 } = {}) {
    for (let i = 0; i < n; i++) {
      const v = speed * (0.6 + 0.8 * H1(seed, i, 1)), span = W + 300;
      const x = ((H1(seed, i, 2) * span + t * v) % span) - 150;
      const y = (((H1(seed, i, 3) * 1200 + (up ? -1 : 1) * t * (28 + 40 * H1(seed, i, 4))) % 1200) + 1200) % 1200 - 60 + 34 * sin(t * 0.9 + i * 1.7);
      const r = 8 + 9 * H1(seed, i, 5), f = Math.abs(cos(t * 1.1 + i)) * 0.8 + 0.2;
      ctx.save(); ctx.translate(x, y); ctx.rotate(t * 0.6 + i); ctx.scale(1, f); ctx.globalAlpha = 0.85 * a;
      ctx.fillStyle = cols[i % cols.length]; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.55, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.globalAlpha = 0.5 * a; ctx.stroke(); ctx.restore();
    }
  }
  function puff(ctx, x, y, s, seed) { // a soft cumulus
    ctx.save(); ctx.translate(x, y);
    const pts = []; const B = [[-70, 8, 38], [-28, -22, 48], [28, -26, 52], [74, 4, 40]];
    for (let i = 0; i <= 40; i++) { const px = -108 + (i / 40) * 222; let top = 24; for (const [bx, by, r] of B) { const d = r * r - (px - bx) ** 2; if (d > 0) top = Math.min(top, by - Math.sqrt(d)); } pts.push([px * s, top * s]); }
    pts.push([112 * s, 32 * s], [-106 * s, 32 * s]);
    shape(ctx, pts, '#FFFFFF', { seed, lw: 4, stroke: '#8FA3B0', still: true }); ctx.restore();
  }
  function sunUp(ctx, x, y, r, t, seed = 5, rays = 14) {
    for (let i = 0; i < rays; i++) { const a = (i / rays) * TAU + t * 0.06, q = r * (1.28 + 0.02 * sin(t * 1.4 + i * 2)), l = r * (i % 2 ? 0.34 : 0.52) * (1 + 0.07 * sin(t * 1.3 + i)); crayonLine(ctx, [[x + cos(a) * q, y + sin(a) * q], [x + cos(a) * (q + l), y + sin(a) * (q + l)]], { color: i % 2 ? C.orange : C.yellow, lw: 9, seed: seed + i, alpha: 0.85 }); }
    shape(ctx, blobPts(x, y, r, r, seed, 44, 0.015), C.yellow, { seed, lw: 5, stroke: C.orange });
  }

  // ---------- the little person: round, calm, one consistent body ----------
  // turn: 0 = facing us, 1 = facing right (body, face, elbows, knees and feet ALL point the same way)
  function smooth(p, closed, n = 7) { // Catmull-Rom through hand-placed points
    const o = [], N = p.length, g = (i) => closed ? p[(i + N) % N] : p[Math.max(0, Math.min(N - 1, i))];
    for (let i = 0; i < (closed ? N : N - 1); i++) for (let k = 0; k < n; k++) { const t = k / n, [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)]; o.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3))); }
    if (!closed) o.push(p[N - 1]); return o;
  }
  const PANTS = '#F6F1E6', PANTS2 = '#DDD3C4', SCARF = '#E9857A', HAIR = '#7D5746';
  const step = (ph, L, lift) => { ph = ((ph % 1) + 1) % 1; return ph < 0.5 ? [lerp(L, -L, ph * 2), 0] : [lerp(-L, L, sm(ph * 2 - 1)), -lift * sin((ph * 2 - 1) * Math.PI)]; };
  function tube(ctx, a, b, c, col, w, sd) { const p = smooth([a, b, c], false, 8); crayonLine(ctx, p, { color: C.ink, lw: w + 7, seed: sd, alpha: 1 }); crayonLine(ctx, p, { color: col, lw: w, seed: sd + 1, alpha: 1 }); }
  // two-bone joint; `side` says which way the elbow/knee must point
  function joint(a, b, l, side) { const dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1, d = Math.min(m, 2 * l - 0.3), h = Math.sqrt(l * l - d * d / 4), ex = [a[0] + dx / m * d, a[1] + dy / m * d]; let n = [-dy / m, dx / m]; if (n[0] * side[0] + n[1] * side[1] < 0) n = [-n[0], -n[1]]; return [[(a[0] + ex[0]) / 2 + n[0] * h, (a[1] + ex[1]) / 2 + n[1] * h], ex]; }
  function hairShape(ctx, p, lw) { trace(ctx, p); ctx.fillStyle = HAIR; ctx.fill(); const g = grain; grain = null; crayonFill(ctx, p, '#6C493A', { seed: 73, gap: 7, lw: 5, tint: 0.1, alpha: 0.35, angle: 1.35 }); grain = g; crayonLine(ctx, p, { lw, seed: 74, closed: true }); }
  function hairBack(ctx, t, turn, lw, sway = 1) { // long hair falling behind the shoulders
    const w = 2.5 * sin(t * 1.4) * sway, b = turn, j = jk; jk *= 0.35;
    hairShape(ctx, smooth([[-52, -10], [-59 - 3 * b, 30], [-60 - 7 * b + w, 66], [-46 - 6 * b + w, 86], [-18 - 6 * b + w, 80], [18 - 14 * b + w, 80 - 6 * b], [46 - 26 * b + w, 86 - 18 * b], [60 - 24 * b + w, 66 - 16 * b], [59 - 14 * b, 30], [52, -10], [0, -40]], true, 6), lw); jk = j;
  }
  function head(ctx, t, { face = 'calm', turn = 0, lit = 1, lw = 5.5, blinkOn = true } = {}) {
    const sd = { still: true }, jk0 = jk; jk *= 0.35;
    shape(ctx, smooth([[0, -48], [34, -36], [51, -4], [45, 27], [22, 45], [0, 48], [-22, 45], [-45, 27], [-51, -4], [-34, -36]], true), C.skin, { seed: 70, lw, gap: 6, flw: 8, ...sd });
    const X = 13 * turn, sp = 20 - 3 * turn; // features slide together toward where he is going
    ctx.save(); ctx.globalAlpha *= 0.5 * lit; ctx.fillStyle = '#F49BA0'; ctx.beginPath(); ctx.ellipse(X - sp - 11 + 5 * turn, 22, 9, 6, 0, 0, TAU); ctx.ellipse(X + sp + 11 - 5 * turn, 22, 9 - 2 * turn, 6, 0, 0, TAU); ctx.fill(); ctx.restore();
    const blink = blinkOn && (t * 0.3 + 0.35) % 1 < 0.03;
    for (const q of [-1, 1]) {
      const x = X + q * sp;
      if (face === 'calm' || blink) crayonLine(ctx, curve([x - 7, 9], [x + 7, 9], 0.42, 8), { lw: lw * 0.75, seed: 80 });
      else if (face === 'bliss') crayonLine(ctx, curve([x - 7, 12], [x + 7, 12], -0.5, 8), { lw: lw * 0.75, seed: 80 });
      else { ctx.fillStyle = '#4A3B33'; ctx.beginPath(); ctx.ellipse(x, 9, 4.6, 5.8, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + 1.5, 6.8, 1.8, 0, TAU); ctx.fill(); crayonLine(ctx, [[x + q * 3.8, 6.5], [x + q * 7.2, 6.2]], { lw: lw * 0.42, seed: 81 }); }
      if (face === 'tired') crayonLine(ctx, [[x - 6, -5 - (q < 0 ? -2.5 : 2.5)], [x + 6, -5 + (q < 0 ? -2.5 : 2.5)]], { lw: lw * 0.6, seed: 84 });
    }
    if (face === 'tired') crayonLine(ctx, curve([X - 7, 27], [X + 7, 27], -0.35, 12), { lw: lw * 0.75, seed: 86 });
    else if (face === 'joy') shape(ctx, smooth([[X - 9, 20], [X, 21.5], [X + 9, 20], [X + 6, 28], [X, 31], [X - 6, 28]], true, 4), C.red, { seed: 87, lw: lw * 0.6, ...sd });
    else crayonLine(ctx, curve([X - 8, 22], [X + 8, 22], 0.38, 10), { lw: lw * 0.75, seed: 88 });
    // soft fringe and side locks frame the face (they cover the ears)
    const b = turn, m = (p) => smooth(p, true, 6);
    hairShape(ctx, m([[-48 - 2 * b, 52], [-57, 14], [-53, -22], [-34, -49], [0, -59], [34, -49], [53, -22], [56 - 2 * b, 12 - 4 * b], [48 + 2 * b, 50 - 26 * b], [41 + 6 * b, 34 - 18 * b], [42 + 5 * b, 6], [31 + 9 * b, -8], [14 + 11 * b, -11], [2 + 11 * b, -17], [-10 + 11 * b, -10], [-28 + 10 * b, -7], [-41 + 11 * b, 8], [-39 + 9 * b, 36]]), lw);
    for (const [p, q, k] of [[[4 + 8 * b, -50], [-32 + 9 * b, -14], 0.16], [[6 + 8 * b, -50], [34 + 5 * b, -16], -0.16], [[-46, -14], [-46 + 2 * b, 36], 0.06]]) crayonLine(ctx, curve(p, q, k, 12), { color: '#A87C64', lw: lw * 0.55, seed: 75, alpha: 0.75 });
    ctx.save(); ctx.translate(-36 + 6 * b, -27); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; shape(ctx, blobPts(cos(a) * 7, sin(a) * 7, 5.6, 5.6, 1, 12, 0.01), '#F7B9C0', { seed: 1, lw: lw * 0.45, ...sd }); } shape(ctx, blobPts(0, 0, 4.4, 4.4, 1, 12, 0.01), C.yellow, { seed: 2, lw: lw * 0.4, ...sd }); ctx.restore();
    jk = jk0;
  }
  // o.turn, o.walk (phase or null), o.stride, o.carry, o.handL/handR (front view targets), o.sit
  // raise an arm the way a person does: the hand travels in an arc around the shoulder, out to the side and up,
  // almost straight half-way (so the elbow can never fold through the body)
  function armArc(sh, a, b, u) {
    const pol = (p) => [Math.atan2(Math.abs(p[0] - sh[0]), p[1] - sh[1]), Math.hypot(p[0] - sh[0], p[1] - sh[1])], [a0, r0] = pol(a), [a1, r1] = pol(b), q = Math.sign(sh[0]);
    const an = lerp(a0, a1, u), r = lerp(lerp(r0, r1, u), 47.6, Math.pow(sin(u * Math.PI), 0.5));
    return [sh[0] + q * r * sin(an), sh[1] + r * cos(an)];
  }
  function hero(ctx, x, y, s, t, o = {}) {
    const { turn = 0, walk = null, stride = 17, lean = 0, tilt = 0, face = 'calm', wind = 0.6, shirt = C.shirt, carry = false, sit = false, hop = 0 } = o;
    ctx.save(); ctx.translate(x, y - hop); ctx.scale(s, s);
    const W0 = walk !== null, br = sin(t * 1.8) * 0.8, bob = W0 ? 1.8 * Math.abs(sin(walk * TAU)) : 0, hy = (sit ? -20 : -46) - bob;
    const at = (u, v) => [sin(lean) * u + cos(lean) * v, hy - cos(lean) * u + sin(lean) * v];
    const neck = at(56 + br, 0), F = [1, 0];
    const leg = (hx, f, col, sd) => { const h = at(6, hx), tgt = [f[0], f[1] - 8], [k, e] = joint(h, tgt, turn ? 19.5 : 17, turn ? F : [Math.sign(hx), 0]); tube(ctx, h, k, e, col, 15, sd); shape(ctx, blobPts(e[0] + (turn ? 6 : Math.sign(hx) * 3), e[1] + 4, turn ? 15 : 13, 8.5, 5, 18, 0.01), '#D98078', { seed: 5, lw: 4.5, still: true }); };
    const hand = (e) => shape(ctx, blobPts(e[0], e[1], 8.5, 8.5, 6, 14, 0.01), C.skin, { seed: 6, lw: 4.5, still: true });
    const arm = (sh, tgt, side, col, sd) => { const [k, e] = joint(sh, tgt, 24, side); tube(ctx, sh, k, e, col, 12.5, sd); hand(e); return e; };
    // walking arm: hangs from the shoulder, swings opposite its leg; the elbow always folds FORWARD (hand in front of elbow)
    const swing = (sh, a, col, sd) => { const k = [sh[0] + 22 * sin(a), sh[1] + 22 * cos(a)], f = a + 0.45 + 0.2 * Math.max(0, a), e = [k[0] + 21 * sin(f), k[1] + 21 * cos(f)]; tube(ctx, sh, k, e, col, 12.5, sd); hand(e); };
    const tails = () => { for (let q = 0; q < 2; q++) { const p = []; for (let i = 0; i <= 7; i++) { const u = i / 7; p.push([neck[0] - 10 - wind * u * (44 - q * 10), neck[1] + 6 + q * 8 + u * (1 - wind) * 34 + u * 5 * sin(t * 2.4 - i * 0.6 + q)]); } crayonLine(ctx, p, { color: C.ink, lw: 17, seed: 61, alpha: 1 }); crayonLine(ctx, p, { color: q ? '#D9756B' : SCARF, lw: 10.5, seed: 63, alpha: 1 }); } };
    const body = () => { const P = [[0, 60], [16, 55], [22, 36], [29, 12], [37, -10], [18, -14], [0, -15], [-18, -14], [-37, -10], [-29, 12], [-22, 36], [-16, 55]].map(([v, u]) => at(u + (u > 40 ? br : 0), v * (1 - 0.12 * turn))); shape(ctx, smooth(P, true), shirt, { seed: 30, lw: 5.5, gap: 6, flw: 8, still: true }); };
    const DARK = '#6C93C2';
    const hx = neck[0] + sin(lean) * 30 + turn * 3, hyy = neck[1] - 41;
    const jj = jk; jk *= 0.45; ctx.save(); ctx.translate(hx, hyy); ctx.rotate(lean * 0.35 + tilt); hairBack(ctx, t, turn, 5.5); ctx.restore();
    if (sit) {
      body();
      for (const q of [-1, 1]) shape(ctx, blobPts(q * 15, 1, 14, 8, 5, 18, 0.01), '#D98078', { seed: 5, lw: 5, still: true }); // shoe tips under the skirt
      shape(ctx, smooth([[-20, -34], [0, -37], [20, -34], [44, -22], [57, -8], [46, 0], [22, -5], [0, -2], [-22, -5], [-46, 0], [-57, -8], [-44, -22]], true), shirt, { seed: 31, lw: 5.5, gap: 6, flw: 8, still: true });
      crayonLine(ctx, curve([-24, -20], [-34, -8], 0.1, 6), { lw: 3.5, seed: 32, color: '#5E86B5' }); crayonLine(ctx, curve([24, -20], [34, -8], -0.1, 6), { lw: 3.5, seed: 33, color: '#5E86B5' });
      for (const q of [-1, 1]) arm(at(46, q * 19), [q * 34, -25], [q, 0], shirt, 40 + q);
    } else if (turn) {
      const fN = W0 ? step(walk, stride, 9) : [7, 0], fF = W0 ? step(walk + 0.5, stride, 9) : [-8, 0], sw = W0 ? 0.5 * cos(walk * TAU) : 0.1;
      if (carry) arm(at(45, 8), at(43, 27), [0, 1], DARK, 40); else swing(at(47, 7), sw, DARK, 40); // far arm goes with the near leg
      leg(6, fF, PANTS2, 50); leg(-5, fN, PANTS, 54); body();
    } else { leg(-11, [-13, 0], PANTS, 50); leg(11, [13, 0], PANTS, 54); body(); }
    shape(ctx, smooth([[-24, -3], [0, 2], [24, -3], [26, 6], [0, 13], [-26, 6]].map(([a, b]) => [neck[0] + a, neck[1] + b]), true, 5), SCARF, { seed: 66, lw: 5, still: true });
    ctx.save(); ctx.translate(neck[0] + sin(lean) * 30 + turn * 3, neck[1] - 41); ctx.rotate(lean * 0.35 + tilt); head(ctx, t, { face, turn }); ctx.restore();
    let hR = [0, 0];
    if (!sit) {
      if (turn) { const sw = W0 ? -0.5 * cos(walk * TAU) : 0; if (carry) hR = arm(at(44, -7), at(38, 19), [0, 1], shirt, 44); else swing(at(46, -5), sw, shirt, 44); }
      else { const L = o.handL || [-33, -42], R = o.handR || [33, -42]; arm(at(47, -19), L, [-1, 0.2], shirt, 42); hR = arm(at(47, 19), R, [1, 0.2], shirt, 44); }
    }
    jk = jj; ctx.restore();
    return [x + hR[0] * s, y - hop + hR[1] * s];
  }
  function balloon(ctx, x, y, s, tilt, col, w, tail, seed, t) { // tail = where the string ends
    const base = [x + sin(-tilt) * 98 * s, y + cos(tilt) * 98 * s], pts = [];
    for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push([lerp(base[0], tail[0], u) + sin(u * 4 + t * 1.5 + seed) * 7 * u * (1.25 - u), lerp(base[1], tail[1], u)]); }
    crayonLine(ctx, pts, { lw: 3.5, seed, color: C.inkSoft });
    ctx.save(); ctx.translate(x, y); ctx.rotate(tilt); ctx.scale(s, s);
    shape(ctx, [[-10, 104], [0, 90], [10, 104]], col, { seed: seed + 1, lw: 4 });
    const b = []; for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU; b.push([sin(a) * 78 * (1 - 0.1 * -cos(a) * -1), -cos(a) * (cos(a) < 0 ? 96 : 88)]); }
    shape(ctx, b, col, { seed, lw: 5, gap: 7, flw: 9 });
    crayonLine(ctx, curve([-46, -28], [-14, -66], 0.25), { color: '#FFFFFF', lw: 8, seed: seed + 2, alpha: 0.75 });
    ctx.restore(); word(ctx, w, x, y + 20 * s, { size: 58 * s, t: 9, t0: 0, d: 0.01, pop: false, rot: tilt });
  }

  // ---------- 1. 원함의 무게: walking uphill while every want jumps into the sack ----------
  const WANTS = [{ w: '인정', c: C.coral, x: 330, y: 235 }, { w: '통제', c: C.purple, x: 800, y: 165 }, { w: '안전', c: C.teal, x: 1290, y: 215 }];
  const CATCH = 0.95; // seconds from pop to landing in the sack
  function sceneWant(ctx, t) {
    const [t0] = S.S.want, u = t - t0;
    let load = 0, bump = 0; ev.wants.forEach((e) => { const a = t - e - CATCH; if (a > 0) { load += Math.min(1, a / 0.2); bump += Math.exp(-a * 5) * sin(a * 11) * 0.45; } });
    const c = { z: lerp(1.0, 1.13, sm(pr(t, t0, 3.6))) + bump * 0.012, x: 930, y: 580 + bump * 10, rot: 0 };
    const sp = 62 * u;
    depth(ctx, c, 0.05, () => plate(ctx, 'w-sky', sky([[0, '#9FC0DA'], [500, '#C5DBE4'], [900, '#EBDCC4']], 101)));
    depth(ctx, c, 0.15, () => { for (let i = 0; i < 4; i++) puff(ctx, 180 + i * 560 - u * (22 + i * 5), 360 + (i % 2) * 90, 1 - i * 0.1, 110 + i); });
    depth(ctx, c, 0.35, () => plate(ctx, 'w-far', (x) => land(x, ridge(700, 90, 1.2), '#A9C6B4', '#7FA08E', 120), -sp * 0.25));
    depth(ctx, c, 0.65, () => { plate(ctx, 'w-mid', (x) => land(x, ridge(790, 60, 3.1), '#B4CF93', '#7E9C62', 130), -sp * 0.55); for (const [tx, s] of [[250, 0.75], [1620, 0.6], [2250, 0.85]]) tree(ctx, tx - sp * 0.55, ridgeY(tx, 790, 60, 3.1) + 14, s, t, tx); });
    const gy = 868;
    depth(ctx, c, 1, () => {
      plate(ctx, 'w-near', (x) => land(x, ridge(gy, 14, 0.5, 2), C.hill, '#5E7F4A', 140), -sp);
      for (let i = 0; i < 16; i++) grass(ctx, 40 + i * 160 + H1(i, 9) * 70 - sp, 905 + H1(i, 8) * 110, 1.1, t);
      for (let i = 0; i < 5; i++) flower(ctx, 260 + i * 430 - sp, 900 + (i % 2) * 60, 0.85, 1, t, [C.pink, C.yellow, C.coral][i % 3], 150 + i);
      const ph = u * 0.72, bob = Math.abs(sin(ph * TAU)) * 3, X = 1060, Y = gy + 14;
      const R = 88 + load * 32, sx = X - 118 - load * 24, sy = Y - 236 - load * 8 + bob * 0.8 + bump * 16;
      
      // the sack swings with every step, squashes when something lands in it
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(0.025 * sin(ph * TAU) - 0.1); ctx.scale(1 + bump * 0.1, 1 - bump * 0.1);
      shape(ctx, [[-26, -R * 0.93], [-44, -R - 34], [-8, -R - 22], [20, -R - 42], [30, -R * 0.93]], '#B98F6B', { seed: 12, lw: 6 });
      shape(ctx, blobPts(0, 0, R * 1.08, R, 11, 50, 0.03), C.sack, { seed: 11, lw: 7 });
      crayonLine(ctx, curve([-34, -R * 0.92], [38, -R * 0.92], 0.2), { lw: 9, seed: 13, color: C.red });
      WANTS.forEach((w, i) => { const a = t - ev.wants[i] - CATCH; if (a > 0) word(ctx, w.w, [-52, 48, -6][i] * R / 150, [-32, 22, 88][i] * R / 150, { size: 58, t, t0: ev.wants[i] + CATCH, d: 0.12, color: C.ink, rot: [-0.16, 0.12, -0.04][i] }); });
      ctx.restore();
      crayonLine(ctx, curve([sx + R * 0.35, sy - R * 0.86], [X + 24, Y - 150], -0.12), { lw: 8, seed: 14, color: '#7A5B40' });
      hero(ctx, X, Y, 1.75, t, { turn: 1, walk: ph, stride: 15, lean: 0.16 + load * 0.05, face: 'tired', carry: true, wind: 0.5 });
      // the wants: pop, hang for a moment, then fly in along their own arrow
      WANTS.forEach((w, i) => {
        const a = t - ev.wants[i]; if (a <= 0 || a > CATCH + 0.02) return;
        const f = ease.inQuad(pr(a, 0.55, CATCH - 0.55)), tx = sx, ty = sy - R * 0.8, px = lerp(w.x, tx, f), py = lerp(w.y + 4 * sin(t * 2 + i), ty, f) - 130 * sin(f * Math.PI) * (i === 1 ? 0.2 : 0.6), k = ease.outBack(pr(a, 0, 0.4), 2.4) * lerp(1, 0.4, f);
        ctx.save(); ctx.translate(px, py); ctx.rotate(f * 0.25); ctx.scale(k, k * (1 + 0.15 * f)); cloud(ctx, 0, 0, 150, w.c, 70 + i, { fill: pr(a, 0, 0.4) }); word(ctx, w.w, 0, 28, { size: 92, t: a, t0: 0.06, d: 0.25, pop: false }); ctx.restore();
        if (f < 0.3) arrow(ctx, [w.x + (tx - w.x) * 0.24, w.y + 112], [tx + (w.x - tx) * 0.12, ty - 40], { bend: i === 2 ? -0.18 : 0.18, p: pr(a, 0.22, 0.33), seed: 80 + i, lw: 7 });
      });
      word(ctx, '무거워…', 1420, 520, { size: 92, t, t0: ev.wants[1] + CATCH, d: 0.4, rot: 0.08, color: C.inkSoft });
    });
    depth(ctx, c, 1.35, () => { for (let i = 0; i < 6; i++) grass(ctx, 60 + i * 420 - sp * 1.5, 1085, 2.6, t, 1.2, '#4F7340'); });
    
  }

  // ---------- 2. the wheel: wanting → lacking → hurting → wanting… he runs and never arrives ----------
  function sceneLack(ctx, t) {
    const [t0] = S.S.lack, u = t - t0, k = sm(pr(t, t0, 3.2));
    const c = { z: lerp(1.18, 1.0, k), x: 960, y: lerp(520, 540, k), rot: 0 };
    const spin = -u * 0.2, cx = 960, cy = 462, R = 318;
    depth(ctx, c, 0.05, () => plate(ctx, 'l-sky', sky([[0, '#C3B6DA'], [560, '#DCD2E8'], [1080, '#C9BBDD']], 201)));
    depth(ctx, c, 0.4, () => { // a hypnotic crayon spiral
      for (let a = 0; a < 3; a++) { const pts = []; for (let i = 0; i < 70; i++) { const r = 90 + i * 17, q = i * 0.13 + a * TAU / 3 + spin * 0.55; pts.push([cx + cos(q) * r, cy + sin(q) * r * 0.86]); } crayonLine(ctx, pts, { color: '#B3A3CF', lw: 34, seed: 205 + a, alpha: 0.26 }); }
      for (let i = 0; i < 14; i++) { const q = i * 2.4 + spin * 0.4, r = 480 + H1(i, 3) * 480; sparkle(ctx, cx + cos(q) * r, cy + sin(q) * r * 0.7, 14 + 2 * sin(t * 2 + i), t, 0, '#FFFFFF'); }
    });
    depth(ctx, c, 1, () => {
      const N = [{ w: '원함', c: C.pink }, { w: '부족함', c: '#A9C9DB' }, { w: '괴로움', c: '#A3A9C4' }];
      shape(ctx, blobPts(cx, cy, R * 0.8, R * 0.8, 210, 60, 0.008), '#EFE6F2', { seed: 210, lw: 6, stroke: '#9A86BA', still: true });
      for (let i = 0; i < 18; i++) { const a = spin * 1.6 + (i / 18) * TAU; crayonLine(ctx, [[cx + cos(a) * R * 0.74, cy + sin(a) * R * 0.74], [cx + cos(a) * R * 0.8, cy + sin(a) * R * 0.8]], { color: '#9A86BA', lw: 7, seed: 212 + i }); }
      hero(ctx, cx, cy + R * 0.72, 1.62, t, { turn: 1, walk: u * 0.85, stride: 16, lean: 0.06, face: 'tired', wind: 0.45 });
      N.forEach((n, i) => {
        const on = ev.lackNodes[i], a = -Math.PI * 0.72 + (i / 3) * TAU + spin, nx = cx + cos(a) * R * 1.12, ny = cy + sin(a) * R * 1.02;
        const p = pr(t, on + 0.3, 0.4); // arc arrow to the next station
        if (p > 0) { const pts = []; for (let q = 0; q <= 16; q++) { const b = a + 0.42 + (q / 16) * (TAU / 3 - 0.86); pts.push([cx + cos(b) * R * 1.12, cy + sin(b) * R * 1.02]); } crayonLine(ctx, pts, { color: C.red, lw: 11, p, seed: 220 + i }); if (p > 0.9) { const e = pts[16], q = pts[14], g = Math.atan2(e[1] - q[1], e[0] - q[0]); for (const z of [-1, 1]) crayonLine(ctx, [e, [e[0] - cos(g + z * 0.6) * 38, e[1] - sin(g + z * 0.6) * 38]], { color: C.red, lw: 11, seed: 226 + i }); } }
        const s = ease.outBack(pr(t, on, 0.4), 2.4); if (s <= 0) return;
        ctx.save(); ctx.translate(nx, ny); ctx.scale(s, s); cloud(ctx, 0, 0, 128, n.c, 230 + i, { fill: pr(t, on, 0.4) }); word(ctx, n.w, 0, 24, { size: i ? 72 : 84, t, t0: on + 0.05, d: 0.25, pop: false });
        if (i === 2) for (let q = 0; q < 5; q++) { const f = (t * 1.2 + q * 0.37) % 1; ctx.globalAlpha = 1 - f; crayonLine(ctx, [[-70 + q * 35, 64 + f * 60], [-75 + q * 35, 84 + f * 60]], { color: '#6E9CC0', lw: 6, seed: q }); ctx.globalAlpha = 1; }
        ctx.restore();
      });
      word(ctx, '빙글', 1540, 330, { size: 92, t, t0: ev.lackNodes[2] + 0.3, d: 0.25, rot: 0.1, color: C.purple });
      word(ctx, '빙글…', 1610, 450, { size: 92, t, t0: ev.lackNodes[2] + 0.6, d: 0.3, rot: -0.06, color: C.purple });
    });
  }

  // ---------- 3. letting go: the wants become balloons, he opens his hand ----------
  function sceneRelease(ctx, t) {
    const [t0, t1] = S.S.release, u = t - t0, HX = 760, HY = 868;
    const rel = ev.letGo.map((e) => Math.max(0, t - e)), last = rel[2], dive = sm(pr(t, t1 - 0.6, 1.3));
    const k = sm(pr(t, t0, 1.6)), tilt = sm(pr(t, ev.letGo[0], 1.4)) * (1 - dive);
    const c = { z: lerp(lerp(1.28, 1.0, k), 2.3, dive), x: lerp(lerp(840, 960, k), HX, dive), y: lerp(lerp(600, 540, k) - 12 * tilt, HY - 170, dive), rot: 0 };
    const warm = sm(pr(t, ev.letGo[0], 1.8));
    depth(ctx, c, 0.05, () => { plate(ctx, 'r-sky', sky([[0, '#8FBBDD'], [420, '#BFDCE8'], [820, '#F6DDBD']], 301)); ctx.globalAlpha = warm * 0.8; plate(ctx, 'r-sky2', sky([[0, '#A6CBE4'], [380, '#F7DDB4'], [820, '#F8C39A']], 302)); ctx.globalAlpha = 1; });
    depth(ctx, c, 0.12, () => { sunUp(ctx, 1690, lerp(330, 190, warm), 92, t, 310); });
    depth(ctx, c, 0.2, () => { for (let i = 0; i < 4; i++) puff(ctx, -40 + i * 600 + u * (34 + i * 9), 230 + (i % 2) * 170, 1.1 - i * 0.1, 320 + i); });
    depth(ctx, c, 0.4, () => { plate(ctx, 'r-far', (x) => land(x, ridge(740, 80, 4.2), '#A5CBB2', '#7FA08E', 330)); });
    depth(ctx, c, 0.7, () => { plate(ctx, 'r-mid', (x) => land(x, ridge(810, 46, 2.2), '#B4CF93', '#7E9C62', 340)); tree(ctx, 1640, ridgeY(1640, 810, 46, 2.2) + 14, 1.15, t, 7, C.hill2, 1.5); tree(ctx, 1370, ridgeY(1370, 810, 46, 2.2) + 12, 0.75, t, 3, C.hill2, 1.5); tree(ctx, 180, ridgeY(180, 810, 46, 2.2) + 12, 0.95, t, 5, C.hill2, 1.5); });
    depth(ctx, c, 1, () => {
      plate(ctx, 'r-near', (x) => land(x, ridge(HY - 12, 18, 1.1, 1.6), C.hill, '#5E7F4A', 350));
      for (let i = 0; i < 13; i++) grass(ctx, 30 + i * 155 + H1(i, 4) * 60, 905 + H1(i, 5) * 110, 1.1, t, 1.5);
      for (let i = 0; i < 7; i++) flower(ctx, 130 + i * 285, 915 + (i % 3) * 38, 1, pr(t, ev.letGo[0] + i * 0.12, 0.5), t, [C.pink, C.coral, C.yellow][i % 3], 360 + i);
      // a light little jump once everything is gone
      const up = sm(pr(t, ev.letGo[2] - 0.05, 0.95)), gone = rel.filter((r) => r > 0).length;
      const hand = hero(ctx, HX, HY, 1.95, t, { tilt: 0.03 * sin(t * 1.3), handR: [lerp(43, 58, up), lerp(-128, -118, up)], handL: armArc([-19, -93], [-33, -42], [-58, -118], up), face: gone > 2 ? 'joy' : gone ? 'smile' : 'calm', wind: 0.6 });
      [1, 0, 2].forEach((i) => {
        const r = rel[i], gust = r * r;
        const x = hand[0] + (i - 1) * 172 + 8 * sin(t * 1.1 + i * 2) + r * 70 + gust * 20 * (i - 0.4), y = hand[1] - 250 - (i === 1 ? 60 : 0) - r * 90 - gust * 60 + 5 * sin(t * 1.3 + i);
        const tl = r > 0 ? [x - 34 - 10 * sin(t * 2 + i), y + 230] : hand;
        balloon(ctx, x, y, 1.02, 0.06 * sin(t * 1.1 + i) + Math.min(0.14, r * 0.15), WANTS[i].c, WANTS[i].w, tl, 370 + i * 5, t);
      });
      word(ctx, '놓아버리기!', 1420, 520, { size: 128, t, t0: ev.letGo[0] + 0.2, d: 0.5, rot: -0.06 + 0, color: C.red });
      crayonLine(ctx, curve([1130, 566], [1710, 540], 0.06), { color: C.red, lw: 9, p: pr(t, ev.letGo[0] + 0.7, 0.35), seed: 385 });
      for (let i = 0; i < 3; i++) birdV(ctx, 130 + i * 90 + u * 60, 430 - i * 34 - u * 20 + 5 * sin(t + i), 1.4, t, 390 + i);
    });
    petals(ctx, t, 7, { seed: 9, speed: 90, a: warm });
  }

  // ---------- 4. inside: a sun has been in the heart all along, and the garden grows out of it ----------
  const HEART = (k) => { const p = []; for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU; p.push([16 * sin(a) ** 3 * k, -(13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a)) * k]); } return p; };
  function sceneWithin(ctx, t) {
    const [t0, t1] = S.S.within, u = t - t0, k = ease.outCubic(pr(t, t0, 1.8)), out = ease.inCubic(pr(t, t1 - 0.4, 0.8));
    const c = { z: lerp(lerp(1.4, 1.0, k), 1.06, out), x: 960, y: lerp(640, 540, k), rot: 0 };
    const lit = sm(pr(t, ev.sunOn, 0.9)), br = sin(u * 1.5), hx = 960, hy = 772 - br * 5;
    depth(ctx, c, 0.05, () => { plate(ctx, 'i-sky', sky([[0, '#E9C9B4'], [600, '#F0D6BE'], [1080, '#E8C3AA']], 401)); ctx.globalAlpha = lit; plate(ctx, 'i-sky2', sky([[0, '#FBDDA0'], [600, '#FBE8BE'], [1080, '#F8CFA0']], 402)); ctx.globalAlpha = 1; });
    depth(ctx, c, 0.6, () => { // light pulsing outward from the heart
      for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU + u * 0.05, l = lit * (i % 2 ? 900 : 1150) * (0.95 + 0.05 * sin(t * 1.5 + i * 1.7)); if (l > 270) crayonLine(ctx, [[hx + cos(a) * 250, hy + sin(a) * 250], [hx + cos(a) * l, hy + sin(a) * l]], { color: i % 2 ? '#F6BE74' : C.yellow, lw: i % 2 ? 18 : 30, seed: 410 + i, alpha: 0.5 }); }
      for (let i = 0; i < 3; i++) { const q = (u * 0.3 + i / 3) % 1; crayonLine(ctx, blobPts(hx, hy, 230 + q * 760, 230 + q * 700, 440 + i, 60, 0.01), { color: '#FFF3C9', lw: 12, seed: 440 + i, alpha: lit * 0.8 * (1 - q), closed: true }); }
    });
    depth(ctx, c, 1, () => {
      const by = -br * 5;
      const bd = []; for (let i = 0; i <= 50; i++) { const a = Math.PI + (i / 50) * Math.PI; bd.push([960 + 440 * Math.sign(cos(a)) * Math.pow(Math.abs(cos(a)), 0.62), H + 60 + (H + 60 - 578 - by) * -Math.pow(Math.abs(sin(a)), 0.5)]); }
      ctx.save(); ctx.translate(960, 350 + by * 1.2); ctx.rotate(0.012 * sin(u * 1.2)); ctx.scale(4.5, 4.5); jk = 0.4; hairBack(ctx, t, 0, 1.7, 0.6); jk = 1; ctx.restore();
      shape(ctx, bd, C.shirt, { seed: 420, lw: 8, gap: 9, flw: 12 });
      ctx.save(); ctx.translate(960, 350 + by * 1.2); ctx.rotate(0.012 * sin(u * 1.2)); ctx.scale(4.5, 4.5); jk = 0.25; head(ctx, t, { face: 'calm', lw: 1.7, lit: 0.6 + 0.4 * lit, blinkOn: false }); jk = 1; ctx.restore();
      shape(ctx, smooth([[770, 548], [960, 578], [1150, 548], [1172, 596], [960, 652], [748, 596]].map(([a, b]) => [a, b + by]), true), SCARF, { seed: 66, lw: 8, gap: 8, flw: 11, still: true });
      // vines grow out of the heart and bloom
      const V = [[[960, 770], [760, 670], [560, 700], [420, 560]], [[960, 770], [1160, 670], [1360, 700], [1500, 560]], [[960, 760], [800, 860], [620, 830], [470, 900]], [[960, 760], [1120, 860], [1300, 830], [1450, 900]]];
      V.forEach((q, i) => {
        const g = ease.inOutQuad(pr(t, ev.sunOn + 0.35 + i * 0.1, 1.2)), pts = [];
        for (let j = 0; j <= 26; j++) { const f = j / 26, m = 1 - f; pts.push([0, 1].map((d) => m ** 3 * q[0][d] + 3 * m * m * f * q[1][d] + 3 * m * f * f * q[2][d] + f ** 3 * q[3][d] + (d ? 3 * sin(t * 1.1 + j * 0.3 + i) * f : 0))); }
        crayonLine(ctx, pts, { color: '#6FA05E', lw: 10, p: g, seed: 450 + i });
        [9, 15, 21, 26].forEach((j, n) => { const b = ease.outBack(pr(g, j / 26, 0.2), 2); if (b > 0) { const [x, y] = pts[j]; if (n % 2 === 0) shape(ctx, blobPts(x + 16, y - 18, 20 * b, 10 * b, n, 14), C.hill, { seed: 460 + n, lw: 4 }); else { ctx.save(); ctx.translate(x, y); ctx.rotate(0.07 * sin(t + n + i)); bloom(ctx, 0, 0, 25 * b, [C.pink, C.yellow, C.coral, '#C9B3E0'][(i + n) % 4], 470 + i * 5 + n); ctx.restore(); } } });
      });
      const beat = 1 + 0.035 * Math.max(0, sin(u * 3.6)) ** 2;
      ctx.save(); ctx.translate(hx, hy); ctx.scale(beat, beat); shape(ctx, HEART(8.6 * ease.outBack(pr(t, t0, 0.5), 1.4) + 0.01), C.red, { seed: 480, lw: 8 }); ctx.restore();
      if (lit > 0) { ctx.save(); ctx.translate(hx, hy - 8); const z = ease.outBack(pr(t, ev.sunOn, 0.5), 2.2) * beat; ctx.scale(z, z); sunUp(ctx, 0, 0, 42, t, 485, 10); for (const q of [-1, 1]) crayonLine(ctx, curve([q * 14 - 6, -4], [q * 14 + 6, -4], 0.5, 8), { lw: 4, seed: 497 }); crayonLine(ctx, curve([-10, 9], [10, 9], 0.45, 8), { lw: 4, seed: 498 }); ctx.restore(); }
      // looking outside… crossed out, and it drops away
      const oa = t - (t0 + 0.55); if (oa > 0) {
        const fall = Math.max(0, oa - 1.35), oy = 330 + fall * fall * 900, w1 = 3 * sin(t * 1.5);
        ctx.save(); ctx.translate(290, oy); ctx.rotate(-fall * 0.6); const z = ease.outBack(pr(oa, 0, 0.35), 2); ctx.scale(z, z);
        shape(ctx, blobPts(-62, 12 + w1, 56, 56, 440, 30, 0.01), C.yellow, { seed: 440, lw: 6 }); word(ctx, '₩', -62, 36 + w1, { size: 72, t: 9, t0: 0, d: 0.1, pop: false });
        shape(ctx, [[18, 62 - w1], [18, -8 - w1], [72, -58 - w1], [126, -8 - w1], [126, 62 - w1]], C.coral, { seed: 441, lw: 6 });
        word(ctx, '밖에서?', 20, -104, { size: 88, t: oa, t0: 0.1, d: 0.3, color: C.inkSoft });
        crayonLine(ctx, [[-150, -70], [160, 100]], { color: C.red, lw: 14, p: pr(oa, 0.75, 0.2), seed: 442 }); crayonLine(ctx, [[160, -70], [-150, 100]], { color: C.red, lw: 14, p: pr(oa, 0.95, 0.2), seed: 443 }); ctx.restore();
      }
      word(ctx, '이미 여기에!', 1560, 270, { size: 118, t, t0: ev.sunOn + 0.5, d: 0.45, rot: 0.05, color: C.red });
      arrow(ctx, [1590, 320], [1130, 760], { bend: 0.3, p: pr(t, ev.sunOn + 0.9, 0.45), seed: 455, color: C.red, lw: 10, head: 40 });
    });
    for (let i = 0; i < 14; i++) { const q = (u * (0.12 + 0.08 * H1(i, 2)) + H1(i, 1)) % 1, a = H1(i, 3) * TAU, r = 150 + q * 900; ctx.globalAlpha = lit * sin(q * Math.PI) * 0.9; ctx.fillStyle = i % 3 ? '#FFF1B8' : C.yellow; ctx.beginPath(); ctx.arc(hx + cos(a) * r + 20 * sin(t * 2 + i), hy - 30 + sin(a) * r * 0.8, 5 + 6 * H1(i, 4), 0, TAU); ctx.fill(); } ctx.globalAlpha = 1;
  }

  // ---------- 5. the graph is a landscape: he climbs the peace line while the sack rolls away, shrinking ----------
  function sceneGraph(ctx, t) {
    const [t0] = S.S.graph, d = ev.graphDraw, X0 = 330, X1 = 1580, Y0 = 812;
    const g = ease.inOutQuad(pr(t, d, 2.5));
    const py = (u) => lerp(Y0 - 70, 330, ease.inOutCubic(u)) + 7 * sin(u * 9), wy = (u) => lerp(250, Y0 - 34, ease.inOutQuad(u)) + 7 * sin(u * 8), X = (u) => lerp(X0 + 60, X1, u);
    const c = { z: lerp(1.22, 1.04, sm(pr(t, t0, 3))), x: lerp(720, 1010, g), y: lerp(590, 530, g), rot: 0 };
    depth(ctx, c, 0.05, () => plate(ctx, 'g-sky', sky([[0, '#CFE6E4'], [560, '#E6F0DA'], [1080, '#CFE2BE']], 501)));
    depth(ctx, c, 0.15, () => sunUp(ctx, 1640, lerp(560, 190, g), 74, t, 505));
    depth(ctx, c, 0.25, () => { for (let i = 0; i < 4; i++) puff(ctx, 200 + i * 520 + (t - t0) * (22 + i * 8), 150 + (i % 2) * 120, 0.8, 510 + i); });
    depth(ctx, c, 1, () => {
      const N = 60, P = [], Q = []; for (let i = 0; i <= N; i++) { P.push([X(i / N), py(i / N)]); Q.push([X(i / N), wy(i / N)]); }
      // the ground under the peace line colours itself in as he walks
      const n = Math.max(2, Math.floor(g * N) + 1), hill = [...P.slice(0, n), [X(g), py(g)], [X(g), Y0], [X0 + 60, Y0]];
      if (g > 0.02) shape(ctx, hill, '#A9D3B4', { seed: 520, line: false, still: true, gap: 9, flw: 12 });
      arrow(ctx, [X0, Y0], [X1 + 110, Y0], { bend: 0, p: pr(t, t0 + 0.05, 0.45), seed: 500, lw: 8, head: 34 });
      arrow(ctx, [X0, Y0], [X0, 150], { bend: 0, p: pr(t, t0 + 0.05, 0.45), seed: 501, lw: 8, head: 34 });
      crayonLine(ctx, Q, { color: C.coral, lw: 15, p: 1, seed: 511, alpha: g > 0 ? 0.95 : 0, p: Math.min(1, g * 1.35) });
      crayonLine(ctx, [...P.slice(0, n), [X(g), py(g)]], { color: C.teal, lw: 17, seed: 512, alpha: g > 0 ? 1 : 0 });
      for (let i = 0; i < 8; i++) { const f = (i + 0.4) / 8.4; flower(ctx, X(f), py(f), 0.95 + 0.4 * f, pr(g, f + 0.03, 0.12), t, [C.pink, C.yellow, C.coral, '#C9B3E0'][i % 4], 530 + i); }
      const rs = lerp(82, 15, Math.min(1, g * 1.35)), sg = Math.min(1, g * 1.35), sx = X(sg), sy = wy(sg) - rs;
      ctx.save(); ctx.translate(sx, sy - 0); ctx.rotate(0.18 + 0.1 * sin(g * 12)); ctx.scale(rs / 82, rs / 82); shape(ctx, blobPts(0, 0, 84, 78, 11, 36, 0.04), C.sack, { seed: 11, lw: 7 }); shape(ctx, [[-20, -74], [-34, -108], [0, -92], [26, -112], [22, -74]], '#B98F6B', { seed: 12, lw: 6 }); word(ctx, '원함', 0, 20, { size: 62, t: 9, t0: 0, d: 0.1, pop: false }); ctx.restore();
      const mv = g > 0.005 && g < 0.985;
      hero(ctx, X(g) - 4, py(g) - 3, 1.2, t, g < 0.985 ? { turn: 1, walk: mv ? g * 5.5 : null, stride: 16, lean: 0.05, face: 'smile', wind: 0.6 } : { face: 'bliss', wind: 0.5 });
      word(ctx, '평화', X0 + 160, Y0 - 215, { size: 92, t, t0: d, d: 0.3, color: '#4C9C8C' });
      word(ctx, '원함 ↓', 1390, 640, { size: 88, t, t0: d + 1.5, d: 0.35, color: '#DB6F5B', rot: 0.05 });
      word(ctx, '평화 ↑', 1190, 270, { size: 116, t, t0: d + 1.8, d: 0.35, color: '#4C9C8C', rot: -0.05 });
      if (g > 0.96) sparkle(ctx, X(1), py(1) - 130, 120, t, d + 2.45);
    });
    
  }

  // ---------- 6. free ----------
  function sceneFree(ctx, t) {
    const [t0] = S.S.free, u = t - t0, k = sm(pr(t, t0, 3.0));
    const c = { z: lerp(1.16, 1.0, k), x: lerp(1160, 960, k), y: lerp(590, 540, k), rot: 0 }, hz = 640, sx = 730, sy = 600;
    depth(ctx, c, 0.05, () => plate(ctx, 'f-sky', sky([[0, '#E99AA4'], [240, '#F3B394'], [450, '#F8CF8C'], [640, '#FBE7AB']], 601)));
    depth(ctx, c, 0.1, () => sunUp(ctx, sx, sy - 30, 150, t * 0.8, 604, 18));
    depth(ctx, c, 0.2, () => { for (let i = 0; i < 4; i++) { ctx.save(); ctx.globalAlpha = 0.75; puff(ctx, [60, 1080, 1560, 2050][i] + u * (16 + i * 4), 440 + (i % 2) * 60, 0.8, 610 + i); ctx.restore(); } WANTS.forEach((w, i) => { const x = 1330 + i * 88 + u * 14, y = 330 - i * 56 - u * 22; crayonLine(ctx, [[x, y + 26], [x - 6 + 4 * sin(t * 3 + i), y + 66]], { lw: 3, seed: i }); shape(ctx, blobPts(x, y, 21, 26, i, 20), w.c, { seed: 616 + i, lw: 4 }); }); });
    depth(ctx, c, 0.3, () => plate(ctx, 'f-far', (x) => land(x, ridge(hz - 34, 34, 2.4, 1.3), '#C39DB4', '#9D7A95', 620)));
    depth(ctx, c, 0.45, () => {
      plate(ctx, 'f-lake', (x) => { const b = box(-OX, hz, W + OX, H + OY); trace(x, b); x.fillStyle = C.paper; x.fill(); crayonFill(x, b, vgrad(x, [[hz, '#F3C596'], [760, '#9FBFCB'], [1080, '#6FA3BE']]), { seed: 605, gap: 8, lw: 11, tint: 0.55, angle: -0.08 }); crayonLine(x, [[-OX, hz], [W + OX, hz]], { lw: 5, color: '#8E8FA0', seed: 607 }); });
      for (let i = 0; i < 12; i++) { const y = hz + 20 + i * 27, w = (170 - i * 7) * (0.7 + 0.12 * sin(t * 1.3 + i * 1.3)), o = 7 * sin(t * 0.9 + i * 0.9); crayonLine(ctx, [[sx - w + o, y], [sx + w + o, y]], { color: i % 2 ? '#FFE9A8' : '#FBD07A', lw: 11, seed: 630 + i, alpha: 0.85 }); }
      for (let i = 0; i < 16; i++) { const q = (t * 0.22 + H1(i, 7)) % 1, x = H1(i, 8) * 2100 - 100 + q * 90, y = hz + 40 + H1(i, 9) * 380; crayonLine(ctx, curve([x - 46, y], [x + 46, y], 0.1, 8), { color: '#F2F8FA', lw: 5, seed: 650 + i, alpha: 0.8 * sin(q * Math.PI) }); }
    });
    depth(ctx, c, 1, () => {
      const isle = [...curve([930, H + 40], [1290, 742], -0.22), ...curve([1290, 742], [W + 220, 706], -0.05).slice(1)];
      ctx.save(); trace(ctx, [...isle, [W + 220, H + 120], [930, H + 120]]); ctx.fillStyle = C.paper; ctx.fill(); ctx.restore();
      crayonFill(ctx, [...isle, [W + 220, H + 120], [930, H + 120]], C.hill2, { seed: 640, gap: 8, lw: 11, tint: 0.55 }); crayonLine(ctx, isle, { lw: 6, color: '#4F7340', seed: 641 });
      tree(ctx, 1770, 742, 1.55, t, 9, '#C98BA0', 0.9);
      for (let i = 0; i < 9; i++) grass(ctx, 1190 + i * 88, 800 + (i % 3) * 62, 1.2, t, 0.8, '#4F7340');
      for (let i = 0; i < 6; i++) flower(ctx, [1255, 1330, 1640, 1715, 1810, 1880][i], 850 + (i % 2) * 48, 1, pr(t, t0 + 0.3 + i * 0.12, 0.5), t, [C.pink, C.yellow, '#C9B3E0'][i % 3], 660 + i);
      hero(ctx, 1480, 764, 1.9, t, { sit: true, face: 'bliss', tilt: 0.015 * sin(t * 0.9), wind: 0.25 });
      for (let i = 0; i < 3; i++) birdV(ctx, 150 + i * 84 + u * 40, 540 - (i % 2) * 28 + 4 * sin(t + i), 1.25, t, 670 + i);
      word(ctx, '내려놓음 = 자유', 810, 290, { size: 168, t, t0: ev.title, d: 0.75, rot: -0.03 });
      crayonLine(ctx, curve([290, 340], [1330, 312], 0.05), { color: C.red, lw: 12, p: pr(t, ev.title + 0.7, 0.4), seed: 680 });
      word(ctx, '레스터 레븐슨의 지혜', 820, 430, { size: 72, t, t0: ev.title + 1.0, d: 0.5, color: C.inkSoft, pop: false });
      sparkle(ctx, 1400, 205, 62, t, ev.title + 0.9);
    });
    petals(ctx, t, 7, { seed: 12, cols: [C.pink, '#F7C6CF', '#FBE3B0'], speed: -55 });
  }

  const SCENES = [['want', sceneWant], ['lack', sceneLack], ['release', sceneRelease], ['within', sceneWithin], ['graph', sceneGraph], ['free', sceneFree]];
  // how each scene arrives: a crayon scribbles it in, light opens it, or it melts (after the dive)
  const ARRIVE = {}; // v3: every scene melts softly into the next

  // ======================= STYLE TOOLKIT again — subtitles + scene cross-fade runner: keep as is =======================
  // ---------- subtitles (outside the camera, bottom centre) ----------
  function subtitle(ctx, t) {
    const size = 56, lh = 64;
    for (const s of S.subtitles) {
      if (t < s.t - 0.01 || t > s.end + 0.3) continue;
      const a = Math.min(pr(t, s.t, 0.3), 1 - pr(t, s.end, 0.3));
      if (a <= 0) continue;
      ctx.save();
      ctx.font = `700 ${size}px ${FONT}`;
      // wrap into two lines when the sentence is wider than 86% of the frame (always on 9:16)
      let rows = [s.text];
      if (ctx.measureText(s.text).width > W * 0.86) {
        const ws = s.text.split(' '); let best = 1, bd = Infinity;
        for (let k = 1; k < ws.length; k++) { const d = Math.abs(ctx.measureText(ws.slice(0, k).join(' ')).width - ctx.measureText(ws.slice(k).join(' ')).width); if (d < bd) { bd = d; best = k; } }
        rows = [ws.slice(0, best).join(' '), ws.slice(best).join(' ')];
      }
      const w = Math.max(...rows.map((r) => ctx.measureText(r).width));
      const bottom = Math.min(H - 108, S.SAFE.y + S.SAFE.h - 50); // above the platform UI on 9:16
      const cx = W / 2, cy = bottom - (rows.length - 1) * lh + (1 - ease.outCubic(pr(t, s.t, 0.35))) * 14;
      ctx.globalAlpha = a;
      const box = rrPts(cx - w / 2 - 38, cy - 50, w + 76, 86 + (rows.length - 1) * lh, 30);
      ctx.fillStyle = 'rgba(251,245,232,0.88)'; trace(ctx, box); ctx.fill();
      crayonLine(ctx, box, { color: 'rgba(74,59,51,0.55)', lw: 3, seed: 900 + Math.round(s.t * 10), closed: true, alpha: a });
      ctx.globalAlpha = a;
      rows.forEach((r, i) => G.text(ctx, r, cx, cy + 14 + i * lh, { size, fam: FONT, weight: 700, color: C.ink, align: 'center', boil: 0 }));
      ctx.restore();
    }
  }

  Studio.film({
    async init() {
      await Studio.loadFont('Gaegu', 'fonts/Gaegu-Bold.ttf', '700');
      // wax grain: tiny diagonal flecks of paper
      const c = G.makeCanvas(256, 256), x = c.getContext('2d');
      const r = U.mulberry32(42);
      x.strokeStyle = 'rgba(247,240,225,0.55)'; x.lineCap = 'round';
      for (let i = 0; i < 1400; i++) { const px = r() * 256, py = r() * 256, l = 1 + r() * 4; x.lineWidth = 0.6 + r() * 1.4; x.beginPath(); x.moveTo(px, py); x.lineTo(px + l, py - l * 0.6); x.stroke(); }
      grain = x.createPattern(c, 'repeat');
    },
    draw(ctx, t) {
      tBoil = Math.floor(t * 3) % 3; fBoil = 0; // a barely breathing line
      ctx.fillStyle = C.paper; ctx.fillRect(0, 0, W, H);
      // current scene + a soft cross-fade into the next one (0.45s after each bar line)
      const XF = 0.75;
      for (let i = 0; i < SCENES.length; i++) {
        const [key, fn] = SCENES[i];
        const [a, b] = S.S[key];
        if (t < a || t >= b + XF) continue;
        // through the paper: the old picture fades to blank paper, then the new one appears (two faces never overlap)
        if (i > 0 && t < a + XF) { ctx.save(); ctx.globalAlpha = sm(pr(t, a, XF * 0.45)); ctx.fillStyle = C.paper; ctx.fillRect(0, 0, W, H); ctx.restore(); }
        const alpha = i === 0 ? 1 : sm(pr(t, a + XF * 0.4, XF * 0.6));
        if (alpha <= 0) continue;
        ctx.save(); ctx.globalAlpha = 1;
        if (alpha < 1) sceneWithLayer(ctx, fn, t, alpha, ARRIVE[key], pr(t, a, XF)); // the whole scene fades in as one picture
        else fn(ctx, t);
        ctx.restore();
      }
      subtitle(ctx, t);
      const end = pr(t, S.DURATION - 0.7, 0.7); // settle into paper, not black
      if (end > 0) { ctx.fillStyle = `rgba(247,240,225,${0.85 * sm(end)})`; ctx.fillRect(0, 0, W, H); }
    },
    post: { paper: 0.55, vignette: 0.22, grain: 0.04 },
    fadeOut: 0,
  });

  let layer = null;
  function sceneWithLayer(ctx, fn, t, alpha, how, p) {
    const s = G.scale || 1;
    const cw = Math.round(W * s), ch = Math.round(H * s);
    if (!layer || layer.width !== cw) layer = G.makeCanvas(cw, ch);
    const lx = layer.getContext('2d');
    lx.setTransform(1, 0, 0, 1, 0, 0); lx.clearRect(0, 0, cw, ch);
    lx.setTransform(s, 0, 0, s, 0, 0);
    lx.save(); fn(lx, t); lx.restore();
    if (how === 'scribble') { // a fat crayon rubs the next picture in, corner to corner
      lx.save(); lx.globalCompositeOperation = 'destination-in'; lx.globalAlpha = 1; lx.strokeStyle = '#000'; lx.lineWidth = 330; lx.lineCap = lx.lineJoin = 'round'; lx.beginPath();
      const n = 9, q = sm(p) * (n + 0.02), P = (i) => (i % 2 ? [W + 260 - (n - i) * 0, -420 + i * 230 - 330] : [-260, -420 + i * 230 + 130]);
      lx.moveTo(...P(0)); for (let i = 0; i < q; i++) { const f = Math.min(1, q - i), a = P(i), b = P(i + 1); lx.lineTo(lerp(a[0], b[0], f), lerp(a[1], b[1], f)); }
      lx.stroke(); lx.restore(); alpha = 1;
    } else if (how === 'iris') { // light opens from the heart
      lx.save(); lx.globalCompositeOperation = 'destination-in'; lx.fillStyle = '#000'; trace(lx, blobPts(960, 700, 1380 * ease.inQuad(p) + 1, 1380 * ease.inQuad(p) + 1, 3, 60, 0.03)); lx.fill(); lx.restore(); alpha = 1;
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = alpha; ctx.drawImage(layer, 0, 0); ctx.restore();
    if (how === 'iris' && p < 1) crayonLine(ctx, blobPts(960, 700, 1380 * ease.inQuad(p) + 1, 1380 * ease.inQuad(p) + 1, 3, 60, 0.03), { color: C.yellow, lw: 34, seed: 3, closed: true });
  }
})();
