/* Away in a Wager — the phone's side of Roulette, Higher or Lower, the mystery picture and the real race. Loads after play.js's helpers are defined. */
'use strict';
const RED_N = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const numCls = (n) => (n === 0 ? 'zero' : RED_N.has(n) ? 'red' : 'black');
const silkEl = (r, cls) => { const d = h('div', { class: cls || 'silk' }); d.innerHTML = Silks.svg(r.silk); return d; };

// ---- Roulette: tap five numbers
function roulettePicker(update) {
  if (!Array.isArray(draft.answer)) draft.answer = [];
  const count = h('div', { class: 'eyebrow' }); const cells = {};
  const mark = () => { for (const n of Object.keys(cells)) cells[n].classList.toggle('sel', draft.answer.includes(Number(n))); const left = 5 - draft.answer.length; count.textContent = left ? `Pick ${left} more` : 'That\'s your five'; update(); };
  const cell = (n) => (cells[n] = h('button', { class: `num ${numCls(n)}`, onclick: () => { const at = draft.answer.indexOf(n); if (at >= 0) draft.answer.splice(at, 1); else { if (draft.answer.length >= 5) draft.answer.shift(); draft.answer.push(n); } buzz(10); mark(); } }, n));
  const dip = h('button', { class: 'dip', onclick: () => { const all = Array.from({ length: 37 }, (_, i) => i); draft.answer = []; while (draft.answer.length < 5) draft.answer.push(all.splice(Math.floor(Math.random() * all.length), 1)[0]); buzz([10, 30, 10]); mark(); } }, 'Lucky dip');
  const el = h('div', {}, h('div', { class: 'row', style: 'margin-bottom:8px' }, count, dip), h('div', { class: 'numgrid' }, cell(0), Array.from({ length: 36 }, (_, i) => cell(i + 1))));
  return { el, mark };
}
const balls = (ns, mine) => h('div', { class: 'balls' }, ns.map(n => h('span', { class: `pball ${numCls(n)}${mine && mine.includes(n) ? ' hit' : ''}` }, n)));

function roundBuild(key, me, clip) {
  const b = me && me.bet;
  if (key === 'locked' && clip.kind === 'roulette') return h('div', {}, h('div', { class: 'card center' }, h('span', { class: 'locked-badge' }, 'Chips down'), h('h2', {}, 'Your five'), balls(b.answer), h('div', { class: 'amount-sub mt' }, `${fmt(b.amount)} riding on it. Each hit pays ${fmt(b.amount * V.roulette.pays)}.`), h('p', { class: 'mt', id: 'waitingOn' }, '')));
  if (key.startsWith('spin:')) {
    const v = V.rl; const done = v.spins.filter(x => x.n !== undefined).map(x => x.n); const last = done[done.length - 1]; const landed = v.landed === v.spins.length; const hit = landed && b.answer.includes(last); if (hit) buzz([60, 40, 60, 40, 200]);
    return h('div', {}, h('div', { class: 'card center' }, h('div', { class: 'eyebrow' }, landed ? `Spin ${v.landed} of ${v.of}` : `Spin ${v.spins.length} of ${v.of}, round she goes`), h('h2', {}, hit ? `${last}! That's yours!` : landed ? `${last}. Not yours.` : 'Eyes on the telly'), balls(b.answer, done),
      h('div', { class: v.hits ? 'delta up' : 'amount-sub mt' }, v.hits ? `+${fmt(v.hits * V.roulette.pays * b.amount)}` : `${fmt(b.amount)} riding on it`)), b.auto ? h('p', { class: 'center' }, 'You were too slow, so the croupier picked.') : null);
  }
  if (key === 'result' && V.result.kind === 'roulette' && V.result.mine) { const R = V.result, d = R.mine.delta; if (d > 0) buzz([40, 50, 90]); else buzz(120);
    return h('div', {}, h('div', { class: 'card center' }, h('div', { class: 'big-emoji' }, d > 0 ? '🎉' : '🫥'), h('h2', {}, d > 0 ? `${R.outcome}!` : 'Not a sniff'), h('div', { class: `delta ${d > 0 ? 'up' : 'down'}` }, (d > 0 ? '+' : '−') + fmt(Math.abs(d))), R.spins ? h('p', {}, 'It landed on ', R.spins.join(', ')) : null), standings()); }

  // ---- Higher or Lower
  if (key.startsWith('hl:')) {
    const v = V.hl; const mine = v.hands.find(x => x.me); const card = v.cards[v.cards.length - 1]; const err = h('div', { class: 'err' });
    const move = async (m) => { if (sending) return; sending = true; buzz(15); app.querySelectorAll('.hl-btns button').forEach(x => { x.disabled = true; }); try { await api('hilo', { pid, move: m }); } catch (e) { err.textContent = e.message; app.querySelectorAll('.hl-btns button').forEach(x => { x.disabled = false; }); } sending = false; };
    if (V.phase === 'hl-flip') { if (mine.status === 'out' && mine.pick) buzz(200); else if (mine.pick) buzz([30, 30, 60]); }
    const word = { out: 'Wrong. You\'re out.', banked: 'You took the money', cleared: 'You cleared it!', asleep: 'You nodded off' }[mine.status];
    return h('div', {}, h('div', { class: 'row', style: 'margin-bottom:10px' }, h('div', { class: 'eyebrow' }, `${fmt(mine.bet)} on it, card ${Math.min(v.cards.length, v.pays.length)} of ${v.pays.length}`), V.phase === 'hl-pick' ? h('span', { class: 'clock', id: 'clock' }, '') : null),
      h('div', { class: 'card center' }, h('div', { class: 'mini-hand big one' }, miniCard(card)), word ? h('h2', {}, word) : V.phase === 'hl-flip' ? h('h2', {}, 'Right!') : h('h2', {}, mine.pick ? `You said ${mine.pick}` : 'Higher or lower?'), mine.worth && mine.status !== 'out' ? h('div', { class: 'delta up' }, `+${fmt(mine.worth)}`) : null, mine.status === 'in' && V.phase === 'hl-pick' && !mine.pick ? h('p', {}, `Get this one and it's worth +${fmt(v.next)}. Aces are high.`) : null),
      mine.status === 'in' && V.phase === 'hl-pick' && !mine.pick ? h('div', { class: 'hl-btns' }, h('button', { class: 'btn primary', onclick: () => move('higher') }, '▲ Higher'), h('button', { class: 'btn primary', onclick: () => move('lower') }, '▼ Lower'), mine.right ? h('button', { class: 'btn take', onclick: () => move('bank') }, `Take the +${fmt(mine.worth)} and run`) : null) : h('p', { class: 'center' }, mine.status === 'in' ? 'Waiting for the card…' : 'Eyes on the telly. Heckle the others.'), err);
  }
  if (key === 'result' && V.result.kind === 'hilo') { const R = V.result, x = R.mine; if (!x) return h('div', {}, h('div', { class: 'card center' }, h('div', { class: 'big-emoji' }, '🍿'), h('h2', {}, 'Sat that one out')), standings()); const d = x.delta;
    return h('div', {}, h('div', { class: 'card center' }, h('div', { class: 'big-emoji' }, d > 0 ? '🤑' : d < 0 ? '💸' : '😴'), h('h2', {}, R.outcome), h('div', { class: `delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}` }, (d > 0 ? '+' : d < 0 ? '−' : '±') + fmt(Math.abs(d)))), standings()); }

  // ---- the mystery picture
  if (key === 'result' && V.result.kind === 'blur' && V.result.mine) { const R = V.result, d = R.mine.delta; if (d > 0) buzz([40, 50, 90]); else buzz(120);
    return h('div', {}, h('div', { class: 'card center' }, h('div', { class: 'big-emoji' }, d > 0 ? '🧐' : '👓'), h('h2', {}, d > 0 ? 'Good eye!' : 'Not even close'), h('div', { class: `delta ${d > 0 ? 'up' : 'down'}` }, (d > 0 ? '+' : '−') + fmt(Math.abs(d))), h('p', {}, 'It was: ', h('b', { style: 'color:var(--cream)' }, R.correctText)), R.mine.note ? h('p', {}, R.mine.note) : null), standings()); }

  // ---- the real race
  if (clip && clip.kind === 'race' && clip.real) {
    if (key === 'locked') { const x = clip.runners[b.answer]; return h('div', {}, h('div', { class: 'card center' }, h('span', { class: 'locked-badge' }, 'All yours'), silkEl(x, 'silk big'), bigName(x.name), h('div', { class: 'amount-sub' }, `${fmt(b.amount)} at ${x.price}. Wins ${fmt(winAt(b.amount, x))}.`), h('p', { class: 'mt', id: 'waitingOn' }, ''))); }
    if (key === 'racing') { const x = clip.runners[b.answer]; return h('div', {}, h('div', { class: 'card center' }, h('div', { class: 'eyebrow' }, 'Look for these colours'), silkEl(x, 'silk big'), bigName(x.name), h('div', { class: 'amount-sub' }, `${fmt(b.amount)} on at ${x.price}`)), h('p', { class: 'center' }, b.auto ? 'You didn\'t pick, so the stable lad did.' : 'Eyes on the telly. Shouting helps.')); }
    if (key === 'result' && V.result.mine) { const R = V.result, d = R.mine.delta, x = clip.runners[R.outcome]; if (d > 0) buzz([60, 40, 60, 40, 200]); else if (d < 0) buzz(120);
      return h('div', {}, h('div', { class: 'card center' }, silkEl(x, 'silk big'), bigName(x.name, d > 0 ? `${x.name} won it!` : R.place === 2 ? 'Beaten to it' : `${x.name} came ${Race.ordinal(R.place)}`), h('div', { class: `delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}` }, d ? (d > 0 ? '+' : '−') + fmt(Math.abs(d)) : '±0'), h('p', {}, d > 0 ? `At ${x.price}. Get in.` : R.place === 2 ? 'Second, so you get your stake back.' : `${R.correctText} won.`)), standings()); }
  }
  return null;
}
const bigName = (name, text) => h('h2', { style: name.length > 13 ? `font-size:${Math.floor(400 / name.length)}px` : '' }, text || name); // some horses have very long names
const winAt = (stake, x) => Math.min(V.config.raceMaxWin || 1e9, Math.max(1, Math.round(stake * x.odds)));
