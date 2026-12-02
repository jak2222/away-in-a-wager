/* Away in a Wager — phone controller. */
'use strict';

const $ = (s) => document.querySelector(s);
const app = $('#app');
const LETTERS = 'ABCDEF';
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
};

let pid = store.get('aiaw-pid') || '';
let V = null;               // latest view from the server
let clockOffset = 0;
let es = null;
let screenKey = '';
let draft = { clipKey: '', answer: null, text: '', amount: null };
let sending = false;

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const fmt = (n) => Number(n || 0).toLocaleString('en-GB');
const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* iPhones don't buzz */ } };

// ------------------------------------------------------------------ connection
function connect() {
  if (es) es.close();
  es = new EventSource('/events?role=player&pid=' + encodeURIComponent(pid));
  es.addEventListener('state', (e) => {
    $('#conn').classList.remove('show');
    V = JSON.parse(e.data);
    clockOffset = V.serverNow - Date.now();
    render();
  });
  es.onerror = () => $('#conn').classList.add('show');
}

async function api(route, body) {
  const r = await fetch('/api/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong');
  return j;
}

// ------------------------------------------------------------------ screens
function render() {
  if (!V) return;
  const me = V.me;
  $('#stack').classList.toggle('hide', !me);
  if (me) $('#stackNum').textContent = fmt(me.chips);

  const clipKey = `${V.clipNumber}|${V.clip ? V.clip.id : ''}`;
  if (draft.clipKey !== clipKey) draft = { clipKey, answer: null, text: '', amount: null };

  let key;
  if (pid && !me) key = 'lost';      // server doesn't know us (restarted?) — wait for the dealer to restore
  else if (!pid) key = 'join';
  else if (V.phase === 'finished') key = 'finished';
  else if (V.phase === 'results' && V.result) key = 'result';
  else if (me.chips <= 0 && V.phase !== 'leaderboard') key = 'bust';
  else if (V.phase === 'betting') key = me.bet ? 'locked' : 'bet';
  else key = 'wait:' + V.phase;
  const fullKey = `${key}|${clipKey}`;

  if (fullKey !== screenKey) {
    screenKey = fullKey;
    app.replaceChildren(build(key));
    window.scrollTo(0, 0);
  }
  refresh(key);
}

function build(key) {
  const me = V.me; const clip = V.clip;
  if (key === 'join') return joinScreen();
  if (key === 'lost') {
    return h('div', { class: 'card center' },
      h('div', { class: 'big-emoji' }, '🎰'),
      h('h2', {}, 'Hang tight'),
      h('p', {}, 'The casino lost track of your seat. If the dealer\'s restoring the game, your chips will pop back in a moment.'),
      h('button', { class: 'btn mt', onclick: () => { pid = ''; store.del('aiaw-pid'); screenKey = ''; render(); } }, 'Join as a new player'));
  }
  if (key === 'bet') return betScreen();

  if (key === 'locked') {
    const b = me.bet;
    return h('div', {},
      h('div', { class: 'card center' },
        h('span', { class: 'locked-badge' }, 'Locked in'),
        h('h2', {}, clip.type === 'choice' ? `${LETTERS[b.answer]} · ${clip.options[b.answer]}` : `“${b.answer}”`),
        h('div', { class: 'amount' }, fmt(b.amount)),
        h('div', { class: 'amount-sub' }, 'chips riding on it'),
        h('p', { class: 'mt', id: 'waitingOn' }, '')),
      h('p', { class: 'center' }, 'Eyes on the telly.'));
  }

  if (key === 'result') {
    const R = V.result; const mine = R.mine;
    let headline, cls, emoji;
    if (!mine) { headline = 'Sat that one out'; cls = ''; emoji = '🍿'; }
    else if (mine.correct && mine.delta > 0) { headline = 'Called it!'; cls = 'up'; emoji = '🎉'; buzz([40, 50, 90]); }
    else if (mine.correct) { headline = 'Right, but so was everyone'; cls = ''; emoji = '😐'; }
    else { headline = mine.auto ? 'No bet, ante gone' : 'Not this time'; cls = 'down'; emoji = '💸'; buzz(120); }
    return h('div', {},
      h('div', { class: 'card center' },
        h('div', { class: 'big-emoji' }, emoji),
        h('h2', {}, headline),
        mine ? h('div', { class: `delta ${cls}` }, (mine.delta > 0 ? '+' : mine.delta < 0 ? '−' : '±') + fmt(Math.abs(mine.delta))) : null,
        h('p', {}, 'Answer: ', h('b', { style: 'color:var(--cream)' }, R.correctText || '—')),
        mine && mine.note ? h('p', { style: 'font-style:italic; color:var(--gold-2)' }, `Judge: “${mine.note}”`) : null,
        R.right > 0 && R.wrong > 0 ? h('p', {}, `${R.wrong} wrong ÷ ${R.right} right paid ${+R.multiplier.toFixed(2)}×`) : null),
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('span', {}, 'Your stack'), h('b', { style: 'font-size:22px; color:var(--gold-2)' }, fmt(me.chips))),
        h('p', {}, `You're ${ordinal(me.rank)} of ${V.players.length}.`)));
  }

  if (key === 'bust') {
    return h('div', { class: 'card center' }, h('div', { class: 'big-emoji' }, '🪦'), h('h2', {}, 'Out of chips'),
      h('p', {}, 'The bank thanks you for your service. Heckle freely.'));
  }

  if (key === 'finished') {
    const sorted = V.players.slice().sort((a, b) => b.chips - a.chips);
    const won = sorted[0] && sorted[0].me;
    return h('div', {},
      h('div', { class: 'card center' }, h('div', { class: 'big-emoji' }, won ? '👑' : '🎄'),
        h('h2', {}, won ? 'You take the pot!' : `${sorted[0] ? sorted[0].name : 'Nobody'} takes the pot`),
        h('p', {}, `You finished ${ordinal(me.rank)} with ${fmt(me.chips)} chips.`)),
      standings());
  }

  // waiting screens
  const msg = {
    lobby: ['You\'re in', 'Waiting for the dealer to start. Have a drink.'],
    intro: ['Next up', clip ? clip.caption : ''],
    playing: ['Watch closely…', 'Betting opens the moment it freezes.'],
    closed: ['Bets are closed', V.autoAt ? 'Reveal in a few seconds…' : 'Here we go…'],
    revealing: ['Here it comes…', 'Eyes on the telly.'],
    judging: V.aiStatus === 'thinking' ? ['Claude\'s reading the guesses', 'Try to look innocent.'] : ['Judging the guesses', 'Try to look innocent.'],
    leaderboard: ['Chip count', 'Check the telly.'],
  }[V.phase] || ['Hang tight', ''];
  const showBet = (V.phase === 'closed' || V.phase === 'revealing' || V.phase === 'judging') && me.bet;
  return h('div', {},
    h('div', { class: 'card center' },
      h('div', { class: 'eyebrow' }, V.phase === 'lobby' ? `Seat taken, ${me.name}` : clip ? `${clip.round} · clip ${V.clipNumber}` : ''),
      h('h2', {}, msg[0]), h('p', {}, msg[1]),
      showBet ? h('p', {}, 'Your bet: ', h('b', { style: 'color:var(--cream)' },
        me.bet.answer === null || me.bet.answer === undefined ? `ante ${me.bet.amount}, no answer` : `${clip.type === 'choice' ? LETTERS[me.bet.answer] : '“' + me.bet.answer + '”'} for ${fmt(me.bet.amount)}`)) : null),
    standings());
}

function standings() {
  const sorted = V.players.slice().sort((a, b) => b.chips - a.chips);
  return h('div', { class: 'card' }, h('div', { class: 'eyebrow' }, 'The table'),
    h('ul', { class: 'seatlist', id: 'seatlist' }, sorted.map(p => h('li', { class: p.me ? 'me' : '' }, h('span', {}, p.name), h('span', {}, fmt(p.chips))))));
}

function joinScreen() {
  const input = h('input', { type: 'text', maxlength: '16', placeholder: 'Your name', autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'go', value: store.get('aiaw-name') || '' });
  const err = h('div', { class: 'err' });
  const go = h('button', { class: 'btn primary mt' }, 'Take a seat');
  const submit = async () => {
    const name = input.value.trim();
    if (!name) { err.textContent = 'Pop a name in first'; return; }
    go.disabled = true; err.textContent = '';
    try {
      const j = await api('join', { name });
      pid = j.pid; store.set('aiaw-pid', pid); store.set('aiaw-name', name);
      buzz(30);
      connect();
    } catch (e) { err.textContent = e.message; go.disabled = false; }
  };
  go.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  return h('div', {},
    h('div', { class: 'card' },
      h('div', { class: 'eyebrow' }, 'Tonight\'s table'),
      h('h1', {}, 'Take a seat'),
      h('p', {}, 'Everyone starts with 100 chips. Most chips at the end takes the pot.'),
      h('div', { class: 'mt' }, input), go, err));
}

function betScreen() {
  const clip = V.clip; const lim = V.me.limits;
  if (draft.amount === null) draft.amount = lim.min;
  draft.amount = Math.min(lim.max, Math.max(lim.min, draft.amount));
  const cap = V.config.multiplierCap;

  const err = h('div', { class: 'err' });
  const lockBtn = h('button', { class: 'btn primary mt', id: 'lockBtn' });
  const amountEl = h('div', { class: 'amount' });
  const winEl = h('span', { class: 'up' }); const loseEl = h('span', { class: 'down' });
  // what you'd win depending on how many others call it too
  const n = Math.max(1, V.players.filter(p => p.chips > 0).length);
  const ks = [...new Set([1, 2, 3, n].filter(k => k >= 1 && k <= n))];
  const oddsRows = ks.map(k => {
    const mult = Math.min(cap, (n - k) / k);
    const label = k === n ? (n === 1 ? 'Just you playing' : 'Everyone') : k === 1 ? 'Only you' : `${k} of you`;
    const val = h('b', {});
    return { k, mult, val, el: h('div', { class: 'orow' }, h('span', {}, label), val) };
  });
  const oddsEl = h('div', { class: 'odds-table' }, h('div', { class: 'eyebrow', style: 'margin-bottom:6px' }, 'If you\'re right and…'), oddsRows.map(r => r.el));
  const slider = h('input', { type: 'range', min: String(lim.min), max: String(lim.max), step: '1', value: String(draft.amount) });

  const update = () => {
    amountEl.textContent = fmt(draft.amount);
    slider.value = String(draft.amount);
    const best = Math.min(cap, n - 1); // the most you can win with this many players
    winEl.textContent = best > 0 ? `Win up to +${fmt(Math.round(draft.amount * best))}` : 'Solo: stake back';
    for (const r of oddsRows) r.val.textContent = r.mult > 0 ? `+${fmt(Math.round(draft.amount * r.mult))}` : 'stake back';
    loseEl.textContent = `Lose ${fmt(draft.amount)}`;
    const ready = clip.type === 'choice' ? draft.answer !== null : draft.text.trim().length > 0;
    lockBtn.disabled = !ready || sending;
    const what = clip.type === 'choice' ? (draft.answer !== null ? ` on ${LETTERS[draft.answer]}` : '') : '';
    lockBtn.textContent = ready ? `Lock in ${fmt(draft.amount)}${what}` : (clip.type === 'choice' ? 'Pick an answer' : 'Type a guess');
  };
  const setAmount = (n) => { draft.amount = Math.min(lim.max, Math.max(lim.min, Math.round(n))); update(); };
  slider.addEventListener('input', () => setAmount(Number(slider.value)));

  let answerUi;
  if (clip.type === 'choice') {
    const btns = clip.options.map((o, i) => h('button', { class: `opt${draft.answer === i ? ' sel' : ''}`, onclick: () => {
      draft.answer = i; btns.forEach((b, j) => b.classList.toggle('sel', j === i)); buzz(10); update();
    } }, h('span', { class: 'L' }, LETTERS[i]), h('span', {}, o)));
    answerUi = h('div', { class: 'opts' }, btns);
  } else {
    const ta = h('textarea', { maxlength: '120', placeholder: 'What happens next? Be specific.' });
    ta.value = draft.text;
    ta.addEventListener('input', () => { draft.text = ta.value; update(); });
    answerUi = ta;
  }

  const allInLabel = clip.finale ? 'All in' : 'Max';
  const quick = h('div', { class: 'quick' },
    h('button', { onclick: () => setAmount(lim.min) }, 'Min'),
    h('button', { onclick: () => setAmount(draft.amount + 5) }, '+5'),
    h('button', { onclick: () => setAmount(draft.amount + 10) }, '+10'),
    h('button', { onclick: () => setAmount(V.me.chips / 2) }, 'Half'),
    h('button', { onclick: () => setAmount(lim.max) }, allInLabel));

  lockBtn.addEventListener('click', async () => {
    sending = true; update(); err.textContent = '';
    try {
      await api('bet', { pid, answer: clip.type === 'choice' ? draft.answer : draft.text, amount: draft.amount });
      buzz([20, 40, 20]);
    } catch (e) { err.textContent = e.message; }
    sending = false; update();
  });

  update();
  return h('div', {},
    h('div', { class: 'row', style: 'margin-bottom:10px' }, h('div', { class: 'eyebrow' }, 'What happens next?'), h('span', { class: 'clock', id: 'clock' }, '')),
    h('div', { class: 'card' }, h('p', { style: 'margin-top:0; color:var(--cream)' }, clip.caption), answerUi),
    h('div', { class: 'card' },
      h('div', { class: 'eyebrow center' }, 'Your bet'),
      amountEl, h('div', { class: 'amount-sub' }, clip.finale ? 'Finale: all in is allowed' : `Ante ${V.config.ante} · you can't go all in till the finale`),
      slider, quick, h('div', { class: 'odds' }, winEl, loseEl), oddsEl),
    lockBtn, err);
}

// bits that change without rebuilding the screen (so typing and slider aren't interrupted)
function refresh(key) {
  const clock = $('#clock');
  if (clock) {
    const left = V.betDeadline ? Math.max(0, Math.ceil((V.betDeadline - (Date.now() + clockOffset)) / 1000)) : 0;
    clock.textContent = `0:${String(left).padStart(2, '0')}`;
    clock.classList.toggle('urgent', left <= 5);
  }
  const waiting = $('#waitingOn');
  if (waiting) {
    const left = V.players.filter(p => !p.locked && p.chips > 0).length;
    waiting.textContent = left ? `Waiting on ${left} more…` : 'Everyone\'s in.';
  }
  const list = $('#seatlist');
  if (list && key !== 'finished') {
    const sorted = V.players.slice().sort((a, b) => b.chips - a.chips);
    list.replaceChildren(...sorted.map(p => h('li', { class: p.me ? 'me' : '' }, h('span', {}, p.name), h('span', {}, fmt(p.chips)))));
  }
}
setInterval(() => { if (V && V.phase === 'betting') refresh(); }, 250);

// keep the phone screen awake during the game (needs https, so the cloud version only)
let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) { /* not allowed here */ }
}
document.addEventListener('click', keepAwake, { once: true });

// phones that wake from sleep sometimes leave a dead connection behind
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { connect(); keepAwake(); } });
keepAwake();

connect();
