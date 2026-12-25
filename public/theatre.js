/* Away in a Wager — the showbiz: marquee title cards, wipes, confetti and flying chips. */
'use strict';
function h(tag, attrs, ...kids) { // tiny DOM helper: text is always text
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(3)) { if (kid === null || kid === undefined || kid === false) continue; el.append(kid instanceof Node ? kid : document.createTextNode(String(kid))); }
  return el;
}
const svg = (markup, cls) => { const d = h('div', { class: cls }); d.innerHTML = markup; return d; };

const Theatre = (() => {
  // ------------------------------------------------------------------ bulbs round a sign, chasing
  function bulbs(across, down) {
    const out = []; let i = 0; const add = (x, y) => { out.push(h('i', { style: `left:${x}%;top:${y}%;animation-delay:${-(i++ % 3) * 0.4}s` })); };
    for (let k = 0; k < across; k++) add((k + 0.5) / across * 100, 0);
    for (let k = 0; k < down; k++) add(100, (k + 0.5) / down * 100);
    for (let k = across - 1; k >= 0; k--) add((k + 0.5) / across * 100, 100);
    for (let k = down - 1; k >= 0; k--) add(0, (k + 0.5) / down * 100);
    return h('div', { class: 'bulbs' }, out);
  }
  // each letter drops onto its hook
  function letters(text, from = 0.35, step = 0.045) {
    let n = 0;
    return h('span', { class: 'letters', 'aria-label': text }, text.split(' ').map((w) => h('span', { class: 'word', 'aria-hidden': 'true' },
      [...w].map((c) => h('span', { style: `animation-delay:${(from + step * n++).toFixed(3)}s; --tilt:${((n * 37) % 11) - 5}deg` }, c)))));
  }

  // ------------------------------------------------------------------ one little scene per round
  const EMBLEM = {
    // a match strikes and catches
    fire: `<svg viewBox="0 0 240 200"><rect x="22" y="150" width="196" height="26" rx="5" fill="#5b2a1a"/><rect x="22" y="150" width="196" height="8" rx="4" fill="#7d3d25"/>
      <g class="sparks">${Array.from({ length: 9 }, (_, i) => `<line x1="150" y1="138" x2="${150 + Math.cos(i * 0.62 - 2.9) * (46 + i % 3 * 14)}" y2="${138 + Math.sin(i * 0.62 - 2.9) * (46 + i % 3 * 12)}" stroke="#ffd77a" stroke-width="5" stroke-linecap="round"/>`).join('')}</g>
      <g class="match"><rect x="-6" y="0" width="12" height="104" rx="3" fill="#e9c795"/><rect x="-6" y="0" width="5" height="104" rx="2.5" fill="#f6dfb8"/><ellipse cx="0" cy="104" rx="11" ry="15" fill="#c01530"/><ellipse cx="-3" cy="100" rx="4" ry="6" fill="#ee5a6b"/>
      <g transform="translate(0 106)"><g class="flame"><path d="M0 -8C-30 -14 -28 28 0 74C28 28 30 -14 0 -8Z" fill="#ff7a1f"/><path d="M0 -5C-19 -8 -18 18 0 52C18 18 19 -8 0 -5Z" fill="#ffc845"/><path d="M0 -2C-9 -3 -9 9 0 27C9 9 9 -3 0 -2Z" fill="#fff6d8"/></g></g></g></svg>`,
    // a bauble rolls along the mantelpiece and stops right at the edge
    cinema: `<svg viewBox="0 0 240 200"><path d="M8 148H172L164 172H8Z" fill="#6d3420"/><rect x="0" y="136" width="180" height="14" rx="4" fill="#a4573a"/><rect x="0" y="136" width="180" height="5" rx="2.5" fill="#c97a57"/>
      <g class="holly"><ellipse cx="22" cy="126" rx="20" ry="9" fill="#157a4d" transform="rotate(-18 22 126)"/><ellipse cx="46" cy="126" rx="20" ry="9" fill="#0f5f3b" transform="rotate(16 46 126)"/><circle cx="34" cy="122" r="6.5" fill="#d61f3c"/><circle cx="25" cy="117" r="5.5" fill="#ee4a5f"/></g>
      <g class="roll"><g class="spin"><rect x="-9" y="-50" width="18" height="14" rx="3" fill="#ffd77a"/><path d="M-6 -50a6 7 0 1 1 12 0" fill="none" stroke="#ffd77a" stroke-width="4"/><circle r="38" fill="#c01530"/><path d="M-37 -8L-22 6L-8 -8L7 6L22 -8L37 6" fill="none" stroke="#ffd77a" stroke-width="6" stroke-linejoin="round"/><circle cx="-20" cy="20" r="4" fill="#fffaf0"/><circle cx="0" cy="24" r="4" fill="#fffaf0"/><circle cx="20" cy="20" r="4" fill="#fffaf0"/></g><ellipse cx="-14" cy="-17" rx="9" ry="6" fill="#fff" opacity=".55" transform="rotate(-35 -14 -17)"/></g></svg>`,
    // a gingerbread man on a tightrope
    aurora: `<svg viewBox="0 0 240 200"><rect x="6" y="120" width="10" height="80" fill="#8a4a2d"/><rect x="224" y="120" width="10" height="80" fill="#8a4a2d"/><path class="rope" d="M11 126Q120 160 229 126" fill="none" stroke="#fff1cf" stroke-width="5" stroke-linecap="round"/>
      <g class="ginger"><rect class="pole" x="-88" y="-46" width="176" height="6" rx="3" fill="#ffd77a"/><path d="M-15 -34Q-20 -12 -19 4A9 9 0 0 0 -2 5L0 -8L2 5A9 9 0 0 0 19 4Q20 -12 15 -34Z" fill="#b8692f"/><circle cy="-72" r="23" fill="#b8692f"/><path d="M-14 -50Q-42 -58 -46 -42A8 8 0 0 0 -34 -34Q-26 -40 -13 -32Z" fill="#b8692f"/><path d="M14 -50Q42 -58 46 -42A8 8 0 0 1 34 -34Q26 -40 13 -32Z" fill="#b8692f"/>
      <circle cx="-8" cy="-76" r="3.4" fill="#3a1c0c"/><circle cx="8" cy="-76" r="3.4" fill="#3a1c0c"/><ellipse class="gob" cy="-62" rx="6" ry="5" fill="#3a1c0c"/><path d="M-18 -86Q-9 -96 0 -93T18 -86" fill="none" stroke="#fffaf0" stroke-width="4" stroke-linecap="round"/><circle cy="-40" r="3.6" fill="#d61f3c"/><circle cy="-26" r="3.6" fill="#157a4d"/><path d="M-19 0h15M4 0h15" stroke="#fffaf0" stroke-width="3.6" stroke-linecap="round"/></g></svg>`,
    // the flash goes off
    booth: `<svg viewBox="0 0 240 200"><g class="burst">${Array.from({ length: 12 }, (_, i) => `<path d="M-7 -52L0 -112L7 -52Z" transform="translate(120 98) rotate(${i * 30}) scale(1 ${i % 2 ? 0.78 : 1})" fill="#fff4c9"/>`).join('')}</g>
      <g class="cam"><path d="M84 62L94 40H146L156 62Z" fill="#fffaf0"/><rect x="42" y="58" width="156" height="104" rx="16" fill="#fffaf0"/><rect x="42" y="84" width="156" height="18" fill="#c01530"/><circle cx="120" cy="112" r="39" fill="#0c1a3a"/><circle cx="120" cy="112" r="28" fill="#27407c"/><circle cx="120" cy="112" r="15" fill="#0c1a3a"/><circle cx="108" cy="100" r="8" fill="#fff" opacity=".7"/><rect x="164" y="67" width="22" height="11" rx="3" fill="#ffd77a"/><rect x="58" y="50" width="24" height="9" rx="4" fill="#c01530"/></g></svg>`,
    // ace and jack, twenty-one
    felt: `<svg viewBox="0 0 240 200"><g class="c1"><rect x="-44" y="-62" width="88" height="124" rx="10" fill="#fffaf0"/><text x="-32" y="-30" font-size="30" font-family="Bricolage" font-weight="800" fill="#c01530">J</text><path d="M0 30C-40 4 -30 -26 -12 -22C-4 -20 0 -12 0 -8C0 -12 4 -20 12 -22C30 -26 40 4 0 30Z" fill="#c01530"/></g>
      <g class="c2"><rect x="-44" y="-62" width="88" height="124" rx="10" fill="#fffaf0"/><text x="-32" y="-30" font-size="30" font-family="Bricolage" font-weight="800" fill="#14110d">A</text><path d="M0 -26C10 -8 32 2 28 18C25 30 10 28 4 20L10 34H-10L-4 20C-10 28 -25 30 -28 18C-32 2 -10 -8 0 -26Z" fill="#14110d"/></g></svg>`,
  };
  // a little wheel, spinning, with the ball going the other way
  EMBLEM.roulette = `<svg viewBox="0 0 240 200"><circle cx="120" cy="104" r="88" fill="#5b2d17"/><circle cx="120" cy="104" r="80" fill="#d9a441"/><g class="wheely">${Array.from({ length: 18 }, (_, i) => { const a = i * 20 * Math.PI / 180, b = (i + 1) * 20 * Math.PI / 180; return `<path d="M120 104L${(120 + 76 * Math.cos(a)).toFixed(1)} ${(104 + 76 * Math.sin(a)).toFixed(1)}A76 76 0 0 1 ${(120 + 76 * Math.cos(b)).toFixed(1)} ${(104 + 76 * Math.sin(b)).toFixed(1)}Z" fill="${i === 0 ? '#0e8a5a' : i % 2 ? '#c01530' : '#17110f'}"/>`; }).join('')}<circle cx="120" cy="104" r="46" fill="#4a2413"/><path d="M120 64V144M80 104H160" stroke="#ffd77a" stroke-width="7" stroke-linecap="round"/><circle cx="120" cy="104" r="11" fill="#ffd77a"/></g><g class="bally"><circle cx="120" cy="34" r="8" fill="#fffaf0"/></g></svg>`;
  // a card on its way up and one on its way down
  EMBLEM.hilo = `<svg viewBox="0 0 240 200"><g class="upc"><rect x="34" y="40" width="80" height="114" rx="10" fill="#fffaf0"/><path d="M74 62L98 98H84V130H64V98H50Z" fill="#157a4d"/></g><g class="downc"><rect x="126" y="40" width="80" height="114" rx="10" fill="#fffaf0"/><path d="M166 132L190 96H176V64H156V96H142Z" fill="#c01530"/></g></svg>`;
  // a picture frame that can't quite focus
  EMBLEM.blur = `<svg viewBox="0 0 240 200"><rect x="30" y="18" width="180" height="150" rx="6" fill="#d9a441"/><rect x="42" y="30" width="156" height="126" fill="#1b3a86"/><g class="fuzz"><circle cx="120" cy="84" r="30" fill="#f2c9a0"/><path d="M66 156Q70 112 120 112Q170 112 174 156Z" fill="#c01530"/><path d="M88 78Q92 44 120 46Q150 44 152 78Q140 62 120 62Q100 62 88 78Z" fill="#3a1c0c"/></g></svg>`;
  const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

  // the race's emblem is one of the runners, flat out
  function gallop(opts = {}, cls = 'emblem e-race') {
    const c = h('canvas', { width: 520, height: 360 }); const g = c.getContext('2d'); const box = h('div', { class: cls }, c); let was = 0;
    (function go(t) { if (was && !box.isConnected) return; if (box.isConnected) was = 1; else if (t > 4000 && !was) { /* waiting to go on screen */ } g.clearRect(0, 0, 520, 360); g.save(); g.translate(268, 338); g.scale(2.55, 2.55); RaceView.horse(g, Object.assign({ phase: (performance.now() / (opts.run === false ? 1e9 : 430)) % 1, coat: RaceView.COATS[0], silk: '#d61f3c', num: 1, t: performance.now() / 1000 }, opts)); g.restore(); requestAnimationFrame(go); })(0);
    return box;
  }

  function roundCard(seg) {
    return h('div', { class: `sign${seg.interlude ? ' small' : ''}`, 'data-scene': seg.scene },
      bulbs(seg.interlude ? 21 : 27, seg.interlude ? 7 : 11),
      seg.scene === 'race' ? gallop({ coat: RaceView.COATS[2], num: 7 }) : svg(EMBLEM[seg.type] || EMBLEM[seg.scene] || EMBLEM.cinema, `emblem e-${EMBLEM[seg.type] ? seg.type : seg.scene}`),
      h('div', { class: 'sign-no' }, seg.interlude ? 'Quick hand' : `Round ${WORDS[(seg.roundNo || 1) - 1] || seg.roundNo}`),
      h('div', { class: 'sign-title', style: `--n:${Math.max(7, seg.title.length)}` }, letters(seg.title)),
      seg.rules && seg.rules.length ? h('ol', { class: 'sign-rules' }, seg.rules.map((r, i) => h('li', { style: `animation-delay:${1.5 + i * 0.9}s` }, r))) : null);
  }

  // ------------------------------------------------------------------ wipes: cover the screen, swap what's underneath, uncover
  const layer = document.getElementById('wipe');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let covering = false, busy = false, token = 0;
  const MAKE = {
    curtain: () => [h('div', { class: 'drape l' }), h('div', { class: 'drape r' })],
    gift: () => ['red', 'dots', 'green', 'stripe', 'red'].map((c, i) => h('div', { class: `ribbon ${c}`, style: `--i:${i}` })),
    slab: () => { const s = h('div', { class: 'slab' }); s.innerHTML = Cheese.slab(); return [s]; }, // a mouse drags a slab of cheese across
    cards: () => Array.from({ length: 18 }, (_, i) => h('div', { class: 'wcard', style: `--x:${i % 6};--y:${Math.floor(i / 6)};--d:${(i % 6) * 0.045 + Math.floor(i / 6) * 0.07}s` })),
  };
  const TIME = { curtain: [620, 160], slab: [720, 90], gift: [520, 60], cards: [560, 60] };
  function wipe(kind, mid) {
    const my = ++token;
    if (calm || document.hidden || !MAKE[kind]) { covering = busy = false; layer.className = ''; layer.replaceChildren(); mid(); return; }
    covering = busy = true;
    layer.replaceChildren(...MAKE[kind]()); layer.className = `on ${kind}`; void layer.offsetWidth; layer.classList.add('in');
    const [cover, hold] = TIME[kind];
    setTimeout(() => {
      if (my !== token) return; covering = false;
      try { mid(); } finally {
        setTimeout(() => { if (my !== token) return; layer.classList.add('out'); setTimeout(() => { if (my !== token) return; busy = false; layer.className = ''; layer.replaceChildren(); }, cover + 380); }, hold);
      }
    }, cover + (kind === 'cards' ? 330 : kind === 'gift' ? 210 : 30));
  }

  // ------------------------------------------------------------------ confetti and chips in the air
  const fx = document.getElementById('fxLayer');
  function confetti(n = 110) {
    if (calm) return; const cols = document.body.dataset.theme === 'cheese' ? ['#fff3c4', '#ffb01f', '#d7263d', '#ffe07a', '#8d7dab', '#fff6dc'] : ['#ffd77a', '#fffaf0', '#d61f3c', '#1c9a62', '#ff4f79', '#6d9bff'];
    const box = h('div', { class: 'confetti' }, Array.from({ length: n }, (_, i) => h('i', { style: `left:${Math.random() * 100}%;background:${cols[i % cols.length]};animation-delay:${(Math.random() * 0.8).toFixed(2)}s;animation-duration:${(2.4 + Math.random() * 2).toFixed(2)}s;--x:${((Math.random() - 0.5) * 30).toFixed(1)}vw;--spin:${Math.round(Math.random() * 1200 - 600)}deg;width:${(0.5 + Math.random() * 0.6).toFixed(2)}vw` })));
    fx.append(box); setTimeout(() => box.remove(), 5600);
  }
  // chips hop between the middle of the table and a player's seat
  function flyChips(seat, amount, colour, inward) {
    if (calm || !seat) return; const b = seat.getBoundingClientRect(); const n = Math.min(9, 2 + Math.round(Math.abs(amount) / 8));
    const home = [b.left + b.width / 2, b.top + b.height * 0.35], mid = [innerWidth / 2, innerHeight * 0.42];
    for (let i = 0; i < n; i++) {
      const c = h('div', { class: 'chip fly', style: `--c:${inward ? '#ffd77a' : colour}` }); fx.append(c);
      const [a, z] = inward ? [mid, home] : [home, mid]; const jx = (Math.random() - 0.5) * innerWidth * 0.08;
      const an = c.animate([{ transform: `translate(${a[0] + jx}px,${a[1]}px) scale(.5)`, opacity: 0 }, { opacity: 1, offset: 0.15 },
        { transform: `translate(${(a[0] + z[0]) / 2 + jx}px,${Math.min(a[1], z[1]) - innerHeight * 0.12}px) scale(1.1) rotate(200deg)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${z[0]}px,${z[1]}px) scale(.55) rotate(420deg)`, opacity: 0.9 }], { duration: 760, delay: 420 + i * 70, easing: 'cubic-bezier(.4,.1,.5,1)', fill: 'both' });
      an.onfinish = () => c.remove();
    }
  }
  return { bulbs, letters, roundCard, gallop, wipe, confetti, flyChips, EMBLEM, get covering() { return covering; }, get busy() { return busy; } };
})();
