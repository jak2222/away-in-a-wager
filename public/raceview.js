/* Away in a Wager — drawing the race: horses, riders, a snowy course at dusk, and a camera that follows the leaders. */
'use strict';
const RaceView = (() => {
  const COATS = [['#8a4b25', '#5e2f15', '#2a140a'], ['#3b2a26', '#231817', '#0f0a0a'], ['#c98a4a', '#96602c', '#f3e2c0'], ['#d9d5cf', '#a7a29b', '#7d7973'], ['#6b3a22', '#472414', '#1c0e08'], ['#a9552a', '#763718', '#e9c99a']];
  const HOUSE = ['#7b8794', '#8b7d6b', '#6f8578', '#84708b', '#8a8a5c', '#9a7468']; // silks for horses nobody backed
  const TAU = Math.PI * 2;
  const SKEW = 0.55; // the course is seen at a slight angle, so nearer lanes sit further left

  // ------------------------------------------------------------------ a horse, side on, facing right. (0,0) is the ground under its middle; it's about 110 units long
  function leg(g, x, y, ph, fore, far, coat, run) {
    const s = Math.sin(ph * TAU), c = Math.cos(ph * TAU); const lift = Math.max(0, c);
    // fore legs reach out and fold at the knee; hind legs drive back and fold at the hock
    const up = fore ? (run ? 0.10 + 0.78 * s : 0.03) : (run ? -0.12 + 0.70 * s : -0.16);
    const fold = fore ? (run ? 1.75 * Math.pow(lift, 1.15) : 0.02) : (run ? 0.22 + 1.25 * Math.pow(lift, 1.2) : -0.12 + 0.02);
    const lo = fore ? up - fold : up + (run ? 0.42 : 0.22) - fold; const L1 = fore ? 25 : 27, L2 = fore ? 22 : 24;
    const kx = x + Math.sin(up) * L1, ky = y + Math.cos(up) * L1, fx = kx + Math.sin(lo) * L2, fy = ky + Math.cos(lo) * L2; const pa = lo + (run ? 0.5 * s : 0.12);
    const hx = fx + Math.sin(pa) * 6, hy = fy + Math.cos(pa) * 5; const col = far ? coat[1] : coat[0];
    const seg = (x1, y1, w1, x2, y2, w2, f) => { const a = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2, cx = Math.cos(a), sy = Math.sin(a); g.fillStyle = f; g.beginPath(); g.moveTo(x1 + cx * w1, y1 + sy * w1); g.lineTo(x2 + cx * w2, y2 + sy * w2); g.lineTo(x2 - cx * w2, y2 - sy * w2); g.lineTo(x1 - cx * w1, y1 - sy * w1); g.fill(); for (const [x, y, w] of [[x1, y1, w1], [x2, y2, w2]]) { g.beginPath(); g.arc(x, y, w, 0, TAU); g.fill(); } };
    seg(x, y, fore ? 7 : 10, kx, ky, 3.7, col); seg(kx, ky, 3.6, fx, fy, 2.3, col); seg(fx, fy, 2.3, hx, hy, 2.2, coat[2]);
    g.save(); g.translate(hx, hy); g.rotate(-pa * 0.7); g.fillStyle = '#1b1210'; g.beginPath(); g.moveTo(-3.2, -1.5); g.lineTo(2.6, -1.5); g.lineTo(5, 3.6); g.lineTo(-4.4, 3.6); g.fill(); g.restore();
    return [hx, hy + 3.6];
  }
  function horse(g, o) {
    const { phase = 0, coat = COATS[0], silk = '#d61f3c', num = 1, run = true, t = 0 } = o; const ph = phase;
    const bob = run ? -3.5 + 3.8 * Math.sin((ph + 0.30) * TAU) : Math.sin(t * 1.6) * 0.5; const pitch = run ? 0.055 * Math.sin((ph + 0.02) * TAU) : 0; const nod = run ? 0.13 * Math.sin((ph + 0.12) * TAU) : 0.10 + 0.05 * Math.sin(t * 0.9);
    g.save(); g.translate(0, bob); g.rotate(pitch);
    const hip = [-27, -51], sh = [25, -49];
    leg(g, hip[0] + 2, hip[1], ph + 0.13, false, true, coat, run); leg(g, sh[0] + 2, sh[1], ph + 0.62, true, true, coat, run);
    // tail
    const w1 = run ? Math.sin(ph * TAU + 1) * 5 : Math.sin(t * 2.1) * 4; g.fillStyle = coat[2]; g.beginPath(); g.moveTo(-41, -67);
    if (run) { g.bezierCurveTo(-56, -75 + w1, -68, -64 - w1, -86, -62 + w1 * 1.6); g.bezierCurveTo(-72, -56 + w1, -58, -52 - w1 * 0.5, -42, -58); } else { g.bezierCurveTo(-54, -68, -53 + w1, -44, -50 + w1 * 1.5, -20); g.bezierCurveTo(-46 + w1, -32, -44, -48, -41, -58); } g.fill();
    // neck and head, pivoting at the shoulder
    const body = g.createLinearGradient(0, -80, 0, -34); body.addColorStop(0, coat[0]); body.addColorStop(0.55, coat[0]); body.addColorStop(1, coat[1]);
    g.save(); g.translate(26, -62); g.rotate((run ? 0.30 : 0) + nod); const nk = g.createLinearGradient(0, -30, -6, 22); nk.addColorStop(0, coat[0]); nk.addColorStop(1, coat[0]); g.fillStyle = nk; g.beginPath(); g.moveTo(-13, -5); g.bezierCurveTo(-3, -14, 11, -30, 23, -37); g.lineTo(24, -44); g.lineTo(29, -38); g.bezierCurveTo(36, -36, 47, -23, 52, -17); g.bezierCurveTo(55, -12, 52, -8, 47, -9); g.bezierCurveTo(40, -11, 36, -14, 32, -16); g.bezierCurveTo(26, -15, 18, -4, 11, 15); g.lineTo(-12, 16); g.fill();
    g.fillStyle = coat[1]; g.beginPath(); g.ellipse(48.5, -12, 4.6, 3.4, 0.7, 0, TAU); g.fill(); g.fillStyle = '#120b09'; g.beginPath(); g.arc(34.2, -28.5, 1.9, 0, TAU); g.fill(); g.beginPath(); g.arc(50, -14, 1, 0, TAU); g.fill();
    g.fillStyle = coat[2]; g.beginPath(); g.moveTo(27, -41); const mf = run ? 1 : 0.25; for (let i = 0; i <= 6; i++) { const u = i / 6, x = 25 - 38 * u, y = -39 + 34 * u - 3 * Math.sin(u * Math.PI); const fl = Math.sin(ph * TAU * (run ? 1 : 0) + i * 0.9 + t * (run ? 0 : 1.2)); g.lineTo(x - (7 + 3 * fl) * mf - 2, y - 1 + 2 * fl * mf + (run ? 0 : 5)); g.lineTo(x - 1.5, y + 3); } g.lineTo(-10, -4); g.lineTo(24, -36); g.fill();
    g.strokeStyle = '#1b1210'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(29, -37); g.lineTo(33, -17); g.moveTo(38, -31); g.lineTo(43, -12); g.stroke(); g.restore();
    // barrel
    g.fillStyle = body; g.beginPath(); g.moveTo(17, -72); g.bezierCurveTo(6, -66, -8, -67, -20, -71); g.bezierCurveTo(-33, -74, -43, -68, -44, -57); g.bezierCurveTo(-45, -46, -36, -38, -26, -39); g.bezierCurveTo(-14, -39, -8, -33, 6, -33); g.bezierCurveTo(20, -33, 34, -37, 38, -48); g.bezierCurveTo(41, -58, 34, -70, 17, -72); g.fill();
    g.fillStyle = 'rgba(255,240,220,.14)'; g.beginPath(); g.ellipse(-28, -64, 11, 4.5, -0.1, 0, TAU); g.ellipse(8, -62, 16, 4, 0.05, 0, TAU); g.fill();
    // saddlecloth with the number on
    g.fillStyle = '#fffaf0'; g.beginPath(); g.moveTo(-24, -71); g.lineTo(9, -68); g.lineTo(11, -47); g.lineTo(-25, -48); g.fill(); g.fillStyle = silk; g.fillRect(-25, -50.5, 36, 3); g.fillStyle = '#1c1210'; g.font = '800 17px Bricolage, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(num, -14, -59);
    leg(g, hip[0], hip[1], ph, false, false, coat, run); leg(g, sh[0], sh[1], ph + 0.48, true, false, coat, run);
    // rider: crouched low, in a santa hat
    const r2 = run ? Math.sin((ph + 0.45) * TAU) * 2.4 : 0; g.translate(0, r2 * -1);
    g.fillStyle = '#1b1210'; g.beginPath(); g.moveTo(-2, -62); g.lineTo(8, -46); g.lineTo(4, -42); g.lineTo(12, -41); g.lineTo(14, -46); g.lineTo(5, -65); g.fill(); // boot
    g.fillStyle = '#fffaf0'; g.beginPath(); g.moveTo(-14, -84); g.bezierCurveTo(-8, -90, 6, -80, 13, -66); g.lineTo(3, -59); g.bezierCurveTo(-4, -70, -12, -74, -14, -84); g.fill(); // breeches
    g.fillStyle = silk; g.beginPath(); g.moveTo(-17, -82); g.bezierCurveTo(-14, -96, 6, -104, 19, -99); g.bezierCurveTo(25, -96, 22, -88, 14, -87); g.bezierCurveTo(6, -84, -4, -80, -8, -76); g.bezierCurveTo(-13, -75, -18, -77, -17, -82); g.fill();
    g.strokeStyle = silk; g.lineWidth = 6.2; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(14, -94); g.lineTo(19, -82); g.lineTo(30, -80); g.stroke(); g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(31.5, -80, 3, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,250,240,.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-5, -97); g.lineTo(1, -83); g.stroke();
    g.fillStyle = '#eebd92'; g.beginPath(); g.ellipse(25, -104, 6.4, 7, 0.2, 0, TAU); g.fill(); g.fillStyle = '#1c1210'; g.beginPath(); g.arc(28.5, -104.5, 1, 0, TAU); g.fill();
    const fw = run ? Math.sin(ph * TAU + 2) * 4 : 3 + Math.sin(t * 1.7); g.fillStyle = '#c8142f'; g.beginPath(); g.moveTo(17.5, -108); g.bezierCurveTo(18, -119, 27, -121, 31.5, -109); g.fill(); g.beginPath(); g.moveTo(25, -117); g.bezierCurveTo(14, -122, 6, -118 + fw, -5, -113 + fw); g.bezierCurveTo(5, -112 + fw, 14, -110, 19, -108); g.fill();
    g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(-6, -112.5 + fw, 4, 0, TAU); g.fill(); g.strokeStyle = '#fffaf0'; g.lineWidth = 4.4; g.beginPath(); g.moveTo(18, -108); g.lineTo(31.5, -109.5); g.stroke();
    g.restore();
  }

  // ------------------------------------------------------------------ the course. Layers are painted once and slid past at different speeds
  let layers = null, LW = 0, LH = 0;
  function off(w, h, fn) { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); fn(c.getContext('2d'), c.width, c.height); return c; }
  function paint(W, H) {
    if (layers && LW === W && LH === H) return layers; LW = W; LH = H; const R = Race.rng(77); const tile = W * 1.5;
    const sky = off(W, H * 0.5, (g, w, h) => { const a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, '#141b4d'); a.addColorStop(0.45, '#5a3a86'); a.addColorStop(0.8, '#e0708a'); a.addColorStop(1, '#ffc28c'); g.fillStyle = a; g.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + R() * 0.6})`; g.fillRect(R() * w, R() * h * 0.5, 2, 2); } g.fillStyle = '#ffe9c2'; g.beginPath(); g.arc(w * 0.76, h * 0.80, h * 0.13, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,220,170,.16)'; g.beginPath(); g.arc(w * 0.76, h * 0.80, h * 0.22, 0, TAU); g.fill(); });
    const wave = (g, w, h, base, amp, k, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) { const a = (x / w) * TAU; g.lineTo(x, base + amp * (Math.sin(a * k) * 0.6 + Math.sin(a * (k * 2 + 1) + 1) * 0.3)); } g.lineTo(w, h); g.fill(); };
    const hills = off(tile, H * 0.22, (g, w, h) => { wave(g, w, h, h * 0.42, h * 0.26, 2, '#8c5a93'); wave(g, w, h, h * 0.64, h * 0.20, 3, '#5d4583'); for (let i = 0; i < 46; i++) { g.fillStyle = 'rgba(255,214,130,.9)'; g.fillRect(R() * w, h * (0.74 + R() * 0.2), 3, 3); } });
    const stand = off(tile, H * 0.30, (g, w, h) => {
      const roof = h * 0.16, floor = h * 0.98; for (let b = 0; b < 3; b++) { const x0 = w * (b / 3 + 0.02), bw = w * 0.255;
        g.fillStyle = '#241a3f'; g.fillRect(x0, roof, bw, floor - roof); // crowd in tiers
        for (let row = 0; row < 7; row++) { const y = roof + (floor - roof) * (0.22 + row * 0.108); g.fillStyle = `rgba(255,220,170,${0.05 + row * 0.012})`; g.fillRect(x0, y + h * 0.05, bw, h * 0.03); for (let i = 0; i < 40; i++) { const x = x0 + bw * ((i + 0.2 + R() * 0.6) / 40); const c = ['#d61f3c', '#fffaf0', '#1c9a62', '#ffd77a', '#6d9bff', '#e0708a', '#8c5a93', '#3c2c5e'][Math.floor(R() * 8)]; g.fillStyle = c; g.beginPath(); g.ellipse(x, y + h * 0.045, h * 0.016, h * 0.026, 0, 0, TAU); g.fill(); g.fillStyle = ['#eebd92', '#a56a43', '#f6d2b0', '#7a4a2e'][Math.floor(R() * 4)]; g.beginPath(); g.arc(x, y + h * 0.008, h * 0.0125, 0, TAU); g.fill(); } }
        g.fillStyle = '#c8142f'; g.beginPath(); g.moveTo(x0 - bw * 0.03, roof + h * 0.05); g.lineTo(x0 + bw * 0.03, roof - h * 0.10); g.lineTo(x0 + bw * 0.97, roof - h * 0.10); g.lineTo(x0 + bw * 1.03, roof + h * 0.05); g.fill(); g.fillStyle = '#eef3ff'; g.beginPath(); g.moveTo(x0 + bw * 0.02, roof - h * 0.085); g.lineTo(x0 + bw * 0.03, roof - h * 0.135); g.quadraticCurveTo(x0 + bw * 0.5, roof - h * 0.17, x0 + bw * 0.97, roof - h * 0.135); g.lineTo(x0 + bw * 0.98, roof - h * 0.085); g.fill();
        for (let i = 0; i <= 22; i++) { g.fillStyle = ['#ffd77a', '#ff6b7c', '#6fe3a8', '#8db8ff'][i % 4]; g.beginPath(); g.arc(x0 + bw * (i / 22) * 1.04 - bw * 0.02, roof + h * 0.075, h * 0.013, 0, TAU); g.fill(); }
        g.fillStyle = '#3a2a5c'; for (let i = 0; i <= 3; i++) g.fillRect(x0 + bw * i / 3 - 3, roof, 6, floor - roof); }
      for (let i = 0; i < 6; i++) { const x = w * ((i % 3) / 3 + (i < 3 ? 0.29 : 0.315)); const s = h * (0.42 + R() * 0.12); for (let k = 0; k < 3; k++) { g.fillStyle = k % 2 ? '#16553f' : '#0f4433'; g.beginPath(); g.moveTo(x, floor - s + k * s * 0.22); g.lineTo(x - s * (0.17 + k * 0.08), floor - s * 0.45 + k * s * 0.2); g.lineTo(x + s * (0.17 + k * 0.08), floor - s * 0.45 + k * s * 0.2); g.fill(); g.fillStyle = '#eef3ff'; g.beginPath(); g.moveTo(x, floor - s + k * s * 0.22); g.lineTo(x - s * 0.06, floor - s * 0.84 + k * s * 0.22); g.lineTo(x + s * 0.06, floor - s * 0.84 + k * s * 0.22); g.fill(); } }
    });
    const turf = off(tile, H * 0.52, (g, w, h) => { const a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, '#2c7a52'); a.addColorStop(0.5, '#2f8a58'); a.addColorStop(1, '#1f6a45'); g.fillStyle = a; g.fillRect(0, 0, w, h); const n = 12; for (let i = -4; i < n + 4; i += 2) { g.fillStyle = 'rgba(255,255,255,.055)'; g.beginPath(); g.moveTo(w * i / n + h * SKEW / 2, 0); g.lineTo(w * (i + 1) / n + h * SKEW / 2, 0); g.lineTo(w * (i + 1) / n - h * SKEW / 2, h); g.lineTo(w * i / n - h * SKEW / 2, h); g.fill(); } for (let i = 0; i < 260; i++) { const y = Math.pow(R(), 0.8) * h; g.fillStyle = `rgba(240,248,255,${0.10 + R() * 0.24})`; const x = R() * w, rx = (8 + R() * 46) * (0.4 + y / h), ry = (1.4 + R() * 3.4) * (0.4 + y / h); for (const o of [-w, 0, w]) { g.beginPath(); g.ellipse(x + o, y, rx, ry, 0, 0, TAU); g.fill(); } }
      g.fillStyle = '#eaf1ff'; for (const [base, amp, dir] of [[h * 0.075, h * 0.022, -1], [h * 0.93, h * 0.016, 1]]) { g.beginPath(); g.moveTo(0, dir < 0 ? h * 0.02 : h); for (let x = 0; x <= w; x += 8) { const a = x / w * TAU; g.lineTo(x, base + amp * (Math.sin(a * 5) + 0.6 * Math.sin(a * 13 + 1))); } g.lineTo(w, dir < 0 ? h * 0.02 : h); g.fill(); } });
    return (layers = { sky, hills, stand, turf, tile });
  }
  function tiled(g, img, x, y) { const w = img.width; let s = -(((x % w) + w) % w); for (; s < LW; s += w) g.drawImage(img, s, y); }
  function rail(g, cam, y, gap, H, W, near) { const hh = H * (near ? 0.070 : 0.030), th = H * (near ? 0.014 : 0.007); g.fillStyle = near ? '#fffaf0' : '#e9e6ef'; g.fillRect(0, y - hh, W, th); let x = -(((cam % gap) + gap) % gap); for (; x < W + gap; x += gap) { g.fillRect(x - th / 2, y - hh, th, hh); } g.fillStyle = 'rgba(30,20,50,.25)'; g.fillRect(0, y - hh + th, W, th * 0.35); }

  // ------------------------------------------------------------------ one frame. cam is in pixels along the course
  const flakes = Array.from({ length: 90 }, (_, i) => { const r = Race.rng(i + 9); return [r(), r(), 0.5 + r()]; });
  function scene(g, W, H, cam, t, roar) {
    const L = paint(W, H); g.drawImage(L.sky, 0, 0); tiled(g, L.hills, cam * 0.06, H * 0.27); tiled(g, L.stand, cam * 0.32, H * 0.185 + (roar ? Math.abs(Math.sin(t * 9)) * -H * 0.004 : 0)); g.drawImage(L.turf, 0, 0, 1, 1, 0, H * 0.478, W, H); tiled(g, L.turf, cam, H * 0.48); rail(g, cam * 0.92, H * 0.515, W * 0.05, H, W, false);
  }
  function snow(g, W, H, cam, t, k = 1) { g.fillStyle = '#fff'; for (const [a, b, z] of flakes) { const x = (((a * W * 1.2 - cam * 0.25 * z * k + Math.sin(t + a * 20) * 14) % (W * 1.2)) + W * 1.2) % (W * 1.2) - W * 0.1; const y = ((b + t * 0.055 * z) % 1.05) * H; g.globalAlpha = 0.28 + 0.4 * (z - 0.5); g.beginPath(); g.arc(x, y, z * H * 0.0032, 0, TAU); g.fill(); } g.globalAlpha = 1; }
  function post(g, x, H, top, label, tall) { if (x < -200 || x > LW + 200) return; const w = H * 0.012; g.fillStyle = '#fffaf0'; g.fillRect(x - w / 2, top, w, H * tall); for (let i = 0; i < 9; i += 2) { g.fillStyle = '#c8142f'; g.fillRect(x - w / 2, top + i * H * tall / 9, w, H * tall / 9); } g.fillStyle = '#c8142f'; g.beginPath(); g.arc(x, top, H * 0.052, 0, TAU); g.fill(); g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(x, top, H * 0.040, 0, TAU); g.fill(); g.fillStyle = '#c8142f'; g.font = `400 ${H * (label.length > 1 ? 0.032 : 0.042)}px Shrikhand, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, x, top + H * 0.003); }

  function tag(g, x, y, name, owner, colour, s, on) {
    g.font = `700 ${s}px Bricolage, sans-serif`; const a = g.measureText(name).width; g.font = `600 ${s * 0.8}px Bricolage, sans-serif`; const b = owner ? g.measureText(owner).width + s * 1.1 : 0; const w = Math.max(a, b) + s * 1.1, h = owner ? s * 2.35 : s * 1.5;
    g.fillStyle = owner ? '#fffaf0' : 'rgba(20,12,34,.62)'; g.beginPath(); g.roundRect(x - w / 2, y - h, w, h, s * 0.35); g.fill(); if (owner) { g.fillStyle = colour; g.fillRect(x - w / 2 + s * 0.35, y - s * 0.18, w - s * 0.7, s * 0.18); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = owner ? '#1c1210' : 'rgba(255,250,240,.86)'; g.font = `700 ${s}px Bricolage, sans-serif`; g.fillText(name, x, y - h + s * 0.78); if (owner) { g.font = `700 ${s * 0.82}px Bricolage, sans-serif`; g.fillStyle = colour; g.fillText(owner, x, y - h + s * 1.68); }
  }
  const dust = [];
  const COURSE = 46; // horse lengths from gates to post
  // state: { race, runners:[{name}], owners:{index:{name,colour}}, clock: wall seconds since the off (negative = at the gates) }
  function frame(g, W, H, st) {
    const { race, runners, owners, clock } = st; const n = runners.length; const len = H * 0.23; const span = COURSE * len; const rt = clock <= 0 ? 0 : race.warp(clock);
    const pos = runners.map((_, i) => race.at(i, rt) * span); const lead = Math.max(...pos.map(p => Math.min(p, span * 1.2))), avg = pos.reduce((a, b) => a + b, 0) / n;
    // sit a bit ahead of the pack, then stop at the winning post and let them gallop through
    let focus = avg * 0.42 + lead * 0.58; const stop = span - W * 0.06; if (focus > stop - W * 0.25) { const k = (focus - (stop - W * 0.25)) / (W * 0.25); focus = stop - W * 0.25 + W * 0.25 * (1 - Math.exp(-k)); }
    if (st.calm) focus = Math.min(focus, stop); const cam = focus - W * (clock <= 0 ? 0.40 : 0.40 + 0.19 * Math.min(1, rt / 5));
    scene(g, W, H, cam, st.t, clock > race.length * 0.72 && clock < race.total);
    const y0 = H * 0.72; const X = (p, y = y0) => p - cam - (y - y0) * SKEW; const lane = (i) => H * (0.600 + 0.052 * i * (6 / Math.max(6, n))); const sc = (i) => (0.86 + 0.052 * i) * len / 112;
    for (let f = 1; f < 5; f++) post(g, X(span * f / 5, H * 0.52), H, H * 0.30, String(5 - f), 0.225); // furlongs to go
    const nose = len * 0.60; const px = X(span + nose); if (px > -W && px < W * 2) { // the line's drawn where the noses are, not the saddles
      const a = H * 0.515, b = H * 0.985, xa = X(span + nose, a), xb = X(span + nose, b); for (let k = 0; k < 12; k++) for (let c = 0; c < 2; c++) { const u = k / 12, v = (k + 1) / 12, w0 = H * (0.009 + 0.010 * u), w1 = H * (0.009 + 0.010 * v), x0 = xa + (xb - xa) * u, x1 = xa + (xb - xa) * v; g.fillStyle = (k + c) % 2 ? '#1c1210' : '#fffaf0'; g.beginPath(); g.moveTo(x0 + c * w0, a + (b - a) * u); g.lineTo(x0 + (c + 1) * w0, a + (b - a) * u); g.lineTo(x1 + (c + 1) * w1, a + (b - a) * v); g.lineTo(x1 + c * w1, a + (b - a) * v); g.fill(); }
      post(g, xa + H * 0.009, H, H * 0.215, 'Win', 0.31); }
    if (clock < 1.4) gates(g, X, len, lane, n, H, clock);
    for (let i = 0; i < n; i++) { const y = lane(i), x = X(pos[i], y), s = sc(i); if (x < -len * 1.5 || x > W + len * 1.5) continue; const v = rt <= 0 ? 0 : (race.at(i, rt + 0.05) - race.at(i, rt)) / 0.05 * race.length; const moving = clock > 0.02;
      g.fillStyle = 'rgba(14,30,34,.30)'; g.beginPath(); g.ellipse(x - 4 * s, y, 52 * s, 5.5 * s, 0, 0, TAU); g.fill();
      const stride = pos[i] / (len * 1.72) + i * 0.29; g.save(); g.translate(x, y); g.scale(s, s); const o = owners[i]; horse(g, { phase: moving ? stride % 1 : 0, coat: COATS[i % COATS.length], silk: o ? o.colour : HOUSE[i % HOUSE.length], num: i + 1, run: moving && v > 0.03, t: st.t + i }); g.restore();
      if (moving && v > 0.3 && dust.length < 160 && Math.random() < 0.55 * (st.slow ? 0.3 : 1)) dust.push({ x: x + cam - 30 * s, y: y - 2, vx: 60 + Math.random() * 120, vy: -40 - Math.random() * 110, r: (1.5 + Math.random() * 3) * s, a: 1, lane: i }); }
    for (let k = dust.length - 1; k >= 0; k--) { const d = dust[k], q = st.dt * (st.slow ? 0.36 : 1); d.x += d.vx * q; d.y += d.vy * q; d.vy += 420 * q; d.a -= q * 1.7; if (d.a <= 0) { dust.splice(k, 1); continue; } g.globalAlpha = d.a * 0.8; g.fillStyle = '#eef4ff'; g.beginPath(); g.arc(d.x - cam, d.y, d.r, 0, TAU); g.fill(); } g.globalAlpha = 1;
    // name tags on top of everything, nudged apart when horses are neck and neck
    const tags = runners.map((r, i) => ({ i, x: X(pos[i], lane(i)) - len * 0.06, y: lane(i) - 126 * sc(i) })).filter(a => a.x > -len && a.x < W + len);
    for (const a of tags) { const o = owners[a.i]; if (clock > 0 || o || st.t > 0) tag(g, Math.max(len * 0.55, Math.min(W - len * 0.55, a.x)), a.y, runners[a.i].name, o && o.name, o && o.colour, H * 0.0185); }
    rail(g, cam * 1.18, H * 0.985, W * 0.16, H, W, true); snow(g, W, H, cam, st.t);
    return { pos: pos.map(p => p / span), postX: px };
  }
    function gates(g, X, len, lane, n, H, clock) { const open = Math.max(0, Math.min(1, clock * 5)); for (let i = 0; i < n; i++) { const y = lane(i), x = X(0, y) + len * 0.62; g.save(); g.translate(x, y); g.fillStyle = '#17614a'; g.fillRect(-len * 1.22, -len * 0.98, len * 1.3, len * 0.10); g.fillStyle = '#0f4433'; g.fillRect(-len * 1.22, -len * 0.98, len * 0.05, len * 0.98); g.fillStyle = '#fffaf0'; g.globalAlpha = 1 - open; g.beginPath(); g.roundRect(-len * 0.02, -len * 0.74, len * 0.08 * (1 - open) + 2, len * 0.56, 4); g.fill(); g.globalAlpha = 1; g.fillStyle = '#0f4433'; g.fillRect(len * 0.05, -len * 0.98, len * 0.035, len * 0.98); g.restore(); } }

  return { horse, frame, scene, snow, rail, COATS, HOUSE, reset() { dust.length = 0; } };
})();
