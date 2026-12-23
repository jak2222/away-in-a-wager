/* Away in a Wager — how the race runs.
   The server picks the finishing order before the off. This turns that order into a race, the same one on the telly
   and on every phone, because they all work it out from the same seed. */
'use strict';
(function (root) {
  const LEAD_IN = 7.6;   // loading into the gates and the bugle, before the off
  const SLOW = 0.36;     // the last stride plays in slow motion

  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // a fair draw at the advertised prices: 2/1 wins about three times as often as 8/1
  function draw(runners, rand) {
    const left = runners.map((r, i) => ({ i, w: 1 / (r.odds + 1) })); const order = [];
    while (left.length) { let x = rand() * left.reduce((t, r) => t + r.w, 0); let k = 0; while (k < left.length - 1 && (x -= left[k].w) > 0) k++; order.push(left.splice(k, 1)[0].i); }
    return order;
  }

  function build(seed, order, length = 25) {
    const r = rng(seed); const n = order.length; const T = new Array(n); const wig = new Array(n);
    const close = r() < 0.55, style = r(); let t = length;
    order.forEach((h, place) => {
      if (place === 1) t += close ? 0.05 + r() * 0.12 : 0.22 + r() * 0.45; else if (place > 1) t += 0.18 + r() * 0.75;
      T[h] = t;
      const s = (a) => (r() * 2 - 1) * a;
      // three ways to win: come late from the pack, lead most of the way and hang on, or something messier
      if (place === 0) wig[h] = style < 0.45 ? [-0.012 - r() * 0.016, 0.006 + r() * 0.012, s(0.010), s(0.006)] : style < 0.75 ? [0.016 + r() * 0.012, s(0.008), s(0.006), s(0.005)] : [s(0.016), s(0.014), s(0.010), s(0.006)];
      else if (place === 2 && style < 0.75) wig[h] = [0.022 + r() * 0.014, -0.012 - r() * 0.010, s(0.008), s(0.006)];
      else wig[h] = [s(0.024), s(0.015), s(0.010), s(0.006)];
    });
    const A = 0.028, norm = 1 - A * (1 - Math.exp(-1 / A));
    // how far round horse h is at race time t: 0 at the gates, 1 at the post
    const at = (h, time) => {
      if (time <= 0) return 0; const u = time / T[h];
      if (u >= 1) { const o = time - T[h]; return 1 + (1 - Math.exp(-o * 0.55)) / 0.55 / T[h]; } // easing down past the post
      return (u - A * (1 - Math.exp(-u / A))) / norm + wig[h].reduce((s, a, k) => s + a * Math.sin((k + 1) * Math.PI * u), 0) * (1 - Math.exp(-Math.pow(u / 0.07, 2)));
    };
    const slowFrom = length - 0.95, slowTo = Math.min(length + 0.42, T[order[1]] + 0.12); const slowReal = (slowTo - slowFrom) / SLOW;
    const real = { finish: slowFrom + (length - slowFrom) / SLOW, end: slowFrom + slowReal + (T[order[n - 1]] - slowTo) + 1.6 };
    // seconds since the off on the wall clock -> race time, with the finish slowed down
    const warp = (s) => (s < slowFrom ? s : s < slowFrom + slowReal ? slowFrom + (s - slowFrom) * SLOW : slowTo + (s - slowFrom - slowReal));
    const standing = (time) => order.map((h) => h).sort((a, b) => { const fa = time >= T[a], fb = time >= T[b]; return fa && fb ? T[a] - T[b] : at(b, time) - at(a, time); });
    return { order, T, at, warp, standing, length, finish: real.finish, total: real.end, photo: T[order[1]] - T[order[0]] < 0.18, slowFrom, slowEnd: slowFrom + slowReal };
  }

  const say = {
    off: () => 'And they\'re off!',
    half: () => 'Halfway round, and it\'s anybody\'s.',
    final: () => 'Into the final furlong!',
    photo: () => 'It\'s a photo finish!',
    front: (h) => `${h} hits the front!`,
    going: (h) => `${h} is going backwards!`,
    coming: (h) => `Here comes ${h}!`,
    nose: (h) => `${h}, by a nose!`,
    wins: (h) => `${h} wins it!`,
  };
  // what the commentator shouts and when (wall clock seconds after the off)
  function commentary(race, names) {
    const out = [{ t: 0.1, text: say.off(), who: null }]; let lead = null, last = 0.1; const end = race.slowFrom - 0.4;
    for (let t = 2.6; t < end; t += 0.2) {
      const st = race.standing(t); const u = t / race.length;
      if (u > 0.47 && u < 0.56 && !out.some(x => x.key === 'half') && t - last > 2) { out.push({ t, text: say.half(), key: 'half', who: null }); last = t; lead = st[0]; continue; }
      if (u > 0.79 && !out.some(x => x.key === 'final')) { if (t - last > 1.8) { out.push({ t, text: say.final(), key: 'final', who: null }); last = t; } continue; }
      if (t - last < 3) continue;
      if (st[0] !== lead && race.standing(t + 1.6)[0] === st[0]) { lead = st[0]; // only call it if it sticks
         out.push({ t, text: say.front(names[lead]), who: lead }); last = t; continue; }
      if (t - last > 3.8) { // somebody's moving: who's gained or dropped the most in the last couple of seconds?
        const was = race.standing(t - 2.4); let best = null; for (const h of st) { const d = was.indexOf(h) - st.indexOf(h); if (!best || Math.abs(d) > Math.abs(best.d)) best = { h, d }; }
        if (best && Math.abs(best.d) >= 1 && best.h !== st[0]) { out.push({ t, text: best.d > 0 ? say.coming(names[best.h]) : say.going(names[best.h]), who: best.h }); last = t; }
      }
    }
    const w = names[race.order[0]];
    if (race.photo) out.push({ t: race.finish + 0.25, text: say.photo(), who: null, key: 'photo' }, { t: race.slowEnd + 1.5, text: say.nose(w), who: race.order[0], key: 'win' });
    else out.push({ t: race.finish + 0.1, text: say.wins(w), who: race.order[0], key: 'win' });
    return out;
  }
  const allLines = (names) => [say.off(), say.half(), say.final(), say.photo(), ...names.flatMap(n => [say.front(n), say.coming(n), say.going(n), say.nose(n), say.wins(n)])];
  const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th');

  const api = { LEAD_IN, rng, draw, build, commentary, allLines, ordinal };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Race = api;
})(typeof window !== 'undefined' ? window : this);
