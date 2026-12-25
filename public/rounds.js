/* Away in a Wager — the telly's side of Roulette, Higher or Lower, the mystery picture and the real horse race. */
'use strict';
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const numColour = (n) => (n === 0 ? 'zero' : RED.has(n) ? 'red' : 'black');

// what everyone got, shared by all of these
function payRows(R, middle) {
  return h('div', { class: `rows${R.rows.length > 6 ? ' many' : ''}` }, R.rows.map((r, i) => h('div', { class: `line ${r.delta > 0 ? 'yes' : r.delta < 0 ? 'no' : ''}`, style: `animation-delay:${0.25 + i * 0.1}s` }, h('b', {}, r.name), h('div', { class: 'g' }, middle(r), r.note ? h('small', {}, r.note) : null), h('span', { class: 'st' }, `bet ${fmt(r.amount)}`), h('span', { class: `d ${r.delta > 0 ? 'plus' : r.delta < 0 ? 'minus' : ''}` }, r.delta ? signed(r.delta) : '0'))));
}

// ------------------------------------------------------------------ Roulette
const Roulette = (() => {
  const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]; const STEP = Math.PI * 2 / 37;
  let face = null, live = null, rolled = '';
  function paintFace(px) { // the wheel itself never changes, so it's drawn once and spun
    const c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d'); const R = px / 2; g.translate(R, R);
    const ring = (r, col) => { g.beginPath(); g.arc(0, 0, r * R, 0, 7); g.fillStyle = col; g.fill(); };
    ring(0.86, '#d9a441'); ring(0.845, '#1a120c');
    ORDER.forEach((n, i) => {
      const a = i * STEP - Math.PI / 2; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 0.835 * R, a - STEP / 2, a + STEP / 2); g.closePath(); g.fillStyle = n === 0 ? '#0e8a5a' : RED.has(n) ? '#c01530' : '#17110f'; g.fill(); g.strokeStyle = '#d9a441'; g.lineWidth = R * 0.006; g.stroke();
      g.save(); g.rotate(a + Math.PI / 2); g.fillStyle = '#fffaf0'; g.font = `800 ${R * 0.078}px Bricolage, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 0, -0.765 * R); g.restore();
    });
    ring(0.6, '#d9a441'); ring(0.59, '#3b1d10'); const w = g.createRadialGradient(-R * 0.1, -R * 0.15, 0, 0, 0, R * 0.58); w.addColorStop(0, '#a5633a'); w.addColorStop(1, '#4a2413'); g.beginPath(); g.arc(0, 0, 0.58 * R, 0, 7); g.fillStyle = w; g.fill();
    for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2 + 0.4); g.fillStyle = '#ffd77a'; g.beginPath(); g.roundRect(-0.025 * R, -0.36 * R, 0.05 * R, 0.36 * R, 0.02 * R); g.fill(); g.beginPath(); g.arc(0, -0.36 * R, 0.05 * R, 0, 7); g.fill(); g.restore(); }
    ring(0.12, '#ffd77a'); ring(0.075, '#c98a2b'); return c;
  }
  const bounce = (k) => (k < 0.55 ? 0.93 : k < 0.72 ? 0.93 - 0.24 * Math.pow((k - 0.55) / 0.17, 2) : k < 0.82 ? 0.69 + 0.07 * Math.sin((k - 0.72) / 0.1 * Math.PI) : k < 0.9 ? 0.69 + 0.03 * Math.sin((k - 0.82) / 0.08 * Math.PI) : 0.69);
  function wheel() {
    const px = Math.round(Math.min(820, innerHeight * 0.62)); if (!face || face.width !== px) face = paintFace(px); const c = h('canvas', { width: px, height: px, class: 'wheel' }); const g = c.getContext('2d'); const R = px / 2; let seen = false; const mine = live = {};
    (function go() {
      if (live !== mine) return; if (c.isConnected) seen = true; else if (seen) return; requestAnimationFrame(go); if (!S) return;
      const t = now() / 1000; const turn = (t * 0.42) % (Math.PI * 2); const v = S.rl; const spin = v && S.phase === 'spinning' ? v.spins[v.spins.length - 1] : v && v.spins.length ? v.spins[v.spins.length - 1] : null;
      g.clearRect(0, 0, px, px); g.beginPath(); g.arc(R, R, R * 0.995, 0, 7); g.fillStyle = '#5b2d17'; g.fill(); g.beginPath(); g.arc(R, R, R * 0.96, 0, 7); g.fillStyle = '#7d4526'; g.fill(); g.beginPath(); g.arc(R, R, R * 0.9, 0, 7); g.fillStyle = '#4a2413'; g.fill();
      g.save(); g.translate(R, R); g.rotate(turn); g.drawImage(face, -R, -R); g.restore();
      if (spin) {
        const k = spin.seconds ? Math.min(1, Math.max(0, (now() - spin.at) / (spin.seconds * 1000))) : 1; const home = turn + ORDER.indexOf(spin.n) * STEP - Math.PI / 2; const left = Math.pow(1 - Math.min(1, k / 0.92), 2.1); const a = home - left * Math.PI * 2 * 9; const r = bounce(k) * R;
        const x = R + Math.cos(a) * r, y = R + Math.sin(a) * r, s = R * 0.034; g.beginPath(); g.arc(x + s * 0.3, y + s * 0.5, s, 0, 7); g.fillStyle = 'rgba(0,0,0,.45)'; g.fill(); const b = g.createRadialGradient(x - s * 0.4, y - s * 0.4, 0, x, y, s); b.addColorStop(0, '#fff'); b.addColorStop(1, '#c9c3b6'); g.beginPath(); g.arc(x, y, s, 0, 7); g.fillStyle = b; g.fill();
      }
    })(); return c;
  }
  // the table: everybody's chips sit on their five numbers
  function table(hot) {
    const on = (n) => S.players.filter(p => p.bet && Array.isArray(p.bet.answer) && p.bet.answer.includes(n)); const cell = (n) => { const who = on(n); return h('div', { class: `rn ${numColour(n)}${hot === n ? ' hot' : ''}${who.length ? ' has' : ''}`, 'data-n': n }, h('span', {}, n), who.length ? h('div', { class: 'piles' }, who.map(p => h('i', { style: `--c:${colourOf(p.id)}` }))) : null); };
    return h('div', { class: 'rtable' }, cell(0), h('div', { class: 'rgrid' }, [3, 2, 1].map(row => Array.from({ length: 12 }, (_, i) => cell(i * 3 + row)))));
  }
  function screen(c, P, at) {
    const v = S.rl; const cfg = S.config;
    if (P === 'betting') {
      if (!viewKey.startsWith('rl|')) show('rl|', () => h('div', { class: 'rl' }, h('div', { class: 'rl-left' }, wheel()), h('div', { class: 'rl-right' })));
      const right = $('.rl-right'); const old = right.querySelector('.timer'); right.replaceChildren(h('div', { class: 'side-head' }, h('div', { class: 'shout' }, 'Pick five numbers'), old || timer()), h('div', { class: 'cap' }, `Three spins on the same five. Each hit pays ${cfg.rlPays} times your bet.`), table(null)); return;
    }
    if (P === 'spinning' && v) {
      if (!viewKey.startsWith('rl|')) show('rl|', () => h('div', { class: 'rl' }, h('div', { class: 'rl-left' }, wheel()), h('div', { class: 'rl-right' })));
      const spin = v.spins[v.spins.length - 1]; const landed = v.landed === v.spins.length; const n = spin.n; const hits = landed ? S.players.filter(p => p.bet && p.bet.answer.includes(n)) : [];
      const key = `${S.clipIndex}|${v.spins.length}|${v.landed}`; if (key === rolled && $('.rl-right').children.length) return; const fresh = key !== rolled; rolled = key;
      $('.rl-right').replaceChildren(h('div', { class: 'side-head' }, h('div', { class: `shout${landed ? ' landed' : ''}` }, landed ? [h('span', { class: `ball ${numColour(n)}` }, n), hits.length ? `${hits.map(p => p.name).join(' and ')}!` : 'Nobody\'s got it'] : v.spins.length === v.of ? 'Last spin' : `Spin ${v.spins.length} of ${v.of}`)),
        h('div', { class: 'spun' }, Array.from({ length: v.of }, (_, i) => (i < v.landed ? h('span', { class: `ball ${numColour(v.spins[i].n)}` }, v.spins[i].n) : h('span', { class: 'ball none' })))), table(landed ? n : null));
      if (!fresh) return; if (!landed) { Sound.play('roll', { v: 0.85 }); return; }
      Sound.play(hits.length ? 'right' : 'closed', { v: 0.85 }); if (hits.length) { Sound.play('chips_pay', { when: 0.35, v: 0.8 }); Theatre.confetti(40); } Sound.say(Lines.landed(n, numColour(n), hits.map(p => p.name)), { delay: 150 }); return;
    }
    if (P === 'results' && S.lastResult) { if (viewKey === at) return; const R = S.lastResult; const spins = v ? v.spins : [];
      return show(at, () => h('div', { class: 'verdict' }, h('div', { class: 'spun big' }, spins.map(x => h('span', { class: `ball ${numColour(x.n)}` }, x.n))), payRows(R, r => r.answer))); }
    content.replaceChildren(); viewKey = '';
  }
  return { screen };
})();

// ------------------------------------------------------------------ Higher or Lower
const HiLo = {
  screen(c, P, at) {
    const v = S.hl; const cfg = S.config;
    if (P === 'betting') return show(`hl|${S.clipIndex}|bet`, () => [timer(), h('div', { class: 'bj' }, h('div', { class: 'print big' }, 'Place your bets'), h('div', { class: 'print' }, `Call up to ${cfg.hlPays.length} cards. Get out whenever you like.`),
      h('div', { class: 'ladder' }, cfg.hlPays.map((x, i) => h('div', {}, h('b', {}, `${x}×`), h('span', {}, `${i + 1} right`)))),
      h('div', { class: 'hands' }, S.players.filter(p => p.chips > 0).map(p => h('div', { class: `box${p.bet && !p.bet.sitout ? ' live' : ''}` }, h('div', { class: 'nm' }, p.name), h('div', { class: 'stack' }, !p.bet ? h('span', { class: 'note' }, 'Thinking…') : p.bet.sitout ? h('span', { class: 'note' }, 'Sitting out') : [h('div', { class: 'chip', style: `--c:${colourOf(p.id)}` }), fmt(p.bet.amount)])))))]);
    if (!v) { content.replaceChildren(); viewKey = ''; return; }
    const base = `hl|${S.show}|${S.bootId}|${c.id}`; const R = P === 'results' ? S.lastResult : null;
    if (R) { if (viewKey === at) return; return show(at, () => h('div', { class: 'verdict' }, h('div', { class: 'run small' }, v.cards.map(x => cardEl(x, 0, false))), payRows(R, r => r.answer))); }
    const waiting = P === 'hl-pick'; const seen = dealt[base] || 0; const say = { banked: 'Took the money', cleared: 'Cleared it!', out: 'Wrong! Out', asleep: 'Nodded off' };
    const cards = v.cards.map((x, i) => { const fresh = i >= seen; const el = cardEl(x, 0, fresh && i === 0, fresh && i > 0); if (fresh) Sound.play(i ? 'flip' : 'card'); return el; }); dealt[base] = v.cards.length;
    show(`${base}|table`, () => [waiting ? timer() : null, h('div', { class: 'bj' }, h('div', { class: 'print' }, waiting ? 'Higher or lower? A match counts as right.' : v.hands.some(x => x.status === 'out' && x.pick) ? 'Ooh.' : 'Still in it.'), h('div', { class: 'run' }, cards, waiting ? cardEl({ hidden: true }, 0.15, false) : null),
      h('div', { class: 'hands' }, v.hands.map(x => h('div', { class: `box${x.status === 'in' ? ' live' : ''}${['banked', 'cleared'].includes(x.status) ? ' won' : x.status === 'out' ? ' lost' : ''}` }, h('div', { class: 'nm' }, x.name, h('span', {}, fmt(x.bet))),
        h('div', { class: `call ${x.pick || ''}` }, x.pick ? (x.pick === 'higher' ? '▲' : '▼') : x.called ? '?' : ''), h('div', { class: 'out' }, x.status === 'in' ? (x.right ? `Worth +${fmt(x.worth)}` : waiting ? (x.called ? 'Called it' : 'Thinking…') : '') : `${say[x.status]}${x.worth && x.status !== 'out' ? ` +${fmt(x.worth)}` : ''}`)))))]);
  },
};

// ------------------------------------------------------------------ the mystery picture
const Mystery = {
  screen(c, P, at) {
    const subject = (again) => h('div', { class: 'subject', style: `--n:${Math.max(8, c.category.length)}` }, again ? c.category : Theatre.letters(c.category, 0.1, 0.03));
    if (P === 'betting' && c.image) new Image().src = c.image.url; // have it ready, the clock starts the second it goes up
    if (P === 'betting') return show(`pic|${S.clipIndex}|bet`, () => [timer(), h('div', { class: 'qf' }, h('p', { class: 'lead' }, 'You\'re about to see a blurry'), subject(), h('p', { class: 'lead' }, `Up to ${S.config.blurBetCap} chips. The sooner you call it, the more it pays.`))]);
    if (P === 'asking' || P === 'closed') {
      const key = `pic|${S.clipIndex}|ask`; if (viewKey === key) { const pic = $('.mystery img'); if (P === 'closed' && pic) { pic.classList.add('clear'); const t = $('#content .timer'); if (t) t.remove(); } return; }
      const gone = Math.max(0, (now() - (S.askAt || now())) / 1000);
      return show(key, () => h('div', { class: 'mystery' }, h('div', { class: 'pframe' }, h('img', { src: c.image ? c.image.url : '', alt: '', class: P === 'closed' ? 'clear' : '', style: `object-position:${c.focus || '50% 50%'};animation-duration:${S.config.blurSeconds}s;animation-delay:${-gone}s` })), h('div', { class: 'pside' }, h('div', { class: 'side-head' }, h('div', { class: 'shout' }, c.question), P === 'asking' ? timer() : null), options(c))));
    }
    if (P === 'results' && S.lastResult) { if (viewKey === at) return; const R = S.lastResult;
      show(at, () => h('div', { class: 'mystery' }, h('div', { class: 'pframe' }, h('img', { src: c.image ? c.image.url : '', alt: '', class: 'clear', style: `object-position:${c.focus || '50% 50%'}` }), c.image && c.image.credit ? h('div', { class: 'credit' }, c.image.credit) : null), h('div', { class: 'pside' }, h('div', { class: 'answer' }, R.correctText), c.fact ? h('p', { class: 'fact' }, c.fact) : null, payRows(R, r => (r.answer === null || r.answer === undefined ? 'No answer' : c.options[r.answer]))))); content.classList.remove('pop'); return; }
    content.replaceChildren(); viewKey = '';
  },
};

// ------------------------------------------------------------------ the real race: the card first, then the footage
const RealRace = {
  silk(r, cls) { const d = h('div', { class: cls || 'jacket' }); d.innerHTML = Silks.svg(r.silk); return d; },
  card(c) {
    const own = S.race.owners; const cols = c.runners.length > 4 ? 'two' : 'one';
    return [timer(), h('div', { class: 'paddock' }, h('div', { class: 'side-head' }, h('div', { class: 'shout' }, c.caption, h('span', {}, `${c.about} ${S.race.shared ? '' : 'One owner each, so be quick. '}${S.config.raceBetCap} chips max.`))),
      h('div', { class: `rcard ${cols}` }, c.runners.map((r, i) => { const o = own[i]; return h('div', { class: `runner${o.length ? ' taken' : ''}`, style: o.length ? `--c:${colourOf(o[0].pid)}` : '' }, h('div', { class: 'no' }, r.no), RealRace.silk(r), h('div', { class: 'who' }, h('b', {}, r.name), o.length ? h('div', { class: 'own' }, o.map(x => x.name).join(', ')) : h('small', {}, `${r.jockey}. ${r.form}`)), h('div', { class: 'odds' }, r.price)); })))];
  },
  // who's on what, pinned over the footage so you can find your horse
  mounts() {
    let el = $('#mounts'); const on = S && S.phase === 'racing' && S.clip && S.clip.yt; if (!on) { if (el) el.remove(); return; } const key = String(S.clipIndex); if (el && el.dataset.key === key) return; if (el) el.remove();
    el = h('div', { id: 'mounts', 'data-key': key }, S.players.filter(p => p.bet).map(p => { const r = S.clip.runners[p.bet.answer]; return h('div', { class: 'mount', style: `--c:${colourOf(p.id)}` }, RealRace.silk(r), h('div', {}, h('b', {}, p.name), h('small', {}, `${r.name}, ${r.price}`))); })); document.body.append(el);
  },
  result(c, at) {
    const R = S.lastResult; const w = c.runners[R.order[0]]; const who = R.rows.filter(r => r.place === 1); const lastIn = c.runners.length - (c.faded || 0);
    return show(at, () => h('div', { class: 'racewin' }, h('div', { class: 'steed' }, RealRace.silk(w, 'jacket big'), h('div', { class: 'answer', style: `--n:${w.name.length}` }, w.name), h('p', {}, who.length ? `wins at ${w.price}` : `wins at ${w.price}, and nobody was on it`), c.story ? h('p', { class: 'story' }, c.story) : null),
      h('div', { class: 'rows' }, R.rows.map((r, i) => { const x = c.runners[r.answer]; return h('div', { class: `line ${r.delta > 0 ? 'yes' : r.delta < 0 ? 'no' : ''}`, style: `animation-delay:${0.3 + i * 0.12}s` }, h('i', {}, r.place > lastIn ? '–' : Race.ordinal(r.place)), h('b', {}, r.name), h('div', { class: 'g' }, x.name, r.note ? h('small', {}, r.note) : r.place === 2 ? h('small', {}, 'Second, so the stake comes back') : null), h('span', { class: 'st' }, `bet ${fmt(r.amount)}`), h('span', { class: `d ${r.delta > 0 ? 'plus' : r.delta < 0 ? 'minus' : ''}` }, r.delta ? signed(r.delta) : '0')); }))));
  },
};
