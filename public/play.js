/* Away in a Wager — phone controller. */
'use strict';

const $ = (s) => document.querySelector(s);
const app = $('#app');
const CHIP_COLOURS = ['#d61f3c', '#2a63d4', '#e08a00', '#8a3fd1', '#0e8a5a', '#1c1210', '#d63a8a', '#0c7f94', '#b04a16', '#5b6b1f', '#5a5a72', '#7c1030']; // same as the telly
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
let firstBuild = null;       // the game's version when this page loaded
let shot = null;            // selfie round: the photo you've just taken (data URL), until it's sent

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(3)) {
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
    if (!firstBuild) firstBuild = V.build;
    else if (V.build && V.build !== firstBuild) { location.reload(); return; } // the game's been updated: grab the new version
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
  const me = V.me; const cheese = V.theme === 'cheese';
  if (document.body.dataset.theme !== V.theme) { document.body.dataset.theme = V.theme; document.title = $('.logo').textContent = cheese ? 'Say Cheese' : 'Away in a Wager'; document.querySelector('meta[name=theme-color]').content = cheese ? '#d7263d' : '#fffaf0'; screenKey = ''; }
  document.body.dataset.scene = cheese ? (['lobby', 'finished', 'leaderboard'].includes(V.phase) || !V.segment ? 'gold' : V.segment.scene) : V.phase === 'lobby' ? 'lobby' : V.phase === 'finished' || V.phase === 'leaderboard' ? 'velvet' : (V.segment && V.segment.scene) || 'lobby';
  $('#stack').classList.toggle('hide', !me);
  if (me) { $('#stackNum').textContent = fmt(me.chips); const sh = $('#shame'); if (!!me.peasant !== !!sh.firstChild) sh.replaceChildren(...(me.peasant ? [Peasant.badge()] : [])); }

  const clipKey = `${V.clipNumber}|${V.clip ? V.clip.id : ''}`;
  if (draft.clipKey !== clipKey) { draft = { clipKey, answer: null, text: '', amount: null }; shot = null; }
  const answered = me && me.bet && me.bet.answer !== null && me.bet.answer !== undefined;

  let key;
  if (pid && !me) key = 'lost';      // server doesn't know us (restarted?) — wait for the dealer to restore
  else if (!pid) key = 'join';
  else if (V.phase === 'finished') key = 'finished';
  else if (V.phase === 'results' && V.result) key = 'result';
  else if (V.phase === 'care' && V.care) key = 'care';
  else if (me.chips <= 0 && V.phase !== 'leaderboard' && !cheese) key = 'bust';
  else if (V.phase === 'betting') key = me.bet ? 'locked' : 'bet';
  else if (V.phase === 'asking') key = !me.bet ? 'wait:asking' : answered ? 'answered' : 'answer';
  else if (V.phase === 'snapping') key = me.snapped ? 'snapped' : 'snap';
  else if (V.phase === 'racing' && V.race && (V.race.run || V.race.video) && me.bet) key = 'racing';
  else if ((V.phase === 'bj-play' || V.phase === 'bj-dealer') && V.bj) {
    const mine = V.bj.hands.find(x => x.me);
    key = mine ? `bj:${V.phase}:${mine.cards.length}:${mine.status}:${V.bj.dealer.length}:${V.bj.revealed}` : 'wait:' + V.phase;
  }
  else if (V.phase === 'spinning' && V.rl && me.bet) key = `spin:${V.rl.spins.length}:${V.rl.landed}`;
  else if ((V.phase === 'hl-pick' || V.phase === 'hl-flip') && V.hl && V.hl.hands.some(x => x.me)) { const x = V.hl.hands.find(q => q.me); key = `hl:${V.phase}:${V.hl.cards.length}:${x.status}:${x.pick || ''}`; }
  else key = 'wait:' + V.phase;
  const fullKey = `${key}|${clipKey}`;

  if (fullKey !== screenKey) {
    if (key !== 'snap') stopCamera();
    screenKey = fullKey;
    app.replaceChildren(build(key));
    window.scrollTo(0, 0);
  }
  refresh(key);
}

function build(key) {
  const me = V.me; const clip = V.clip;
  if (V.theme === 'cheese') { const c = cheeseBuild(key, me, clip); if (c) return c; }
  if (key === 'join') return joinScreen();
  if (me) { const r = roundBuild(key, me, clip); if (r) return r; }
  if (key === 'lost') {
    return h('div', { class: 'card center' },
      h('div', { class: 'big-emoji' }, '🎰'),
      h('h2', {}, 'Hang tight'),
      h('p', {}, 'The casino lost track of your seat. If the dealer\'s restoring the game, your chips will pop back in a moment.'),
      h('button', { class: 'btn mt', onclick: () => { pid = ''; store.del('aiaw-pid'); screenKey = ''; render(); } }, 'Join as a new player'));
  }
  if (key === 'bet') return betScreen();

  if (key === 'locked' && ['blackjack', 'hilo'].includes(clip.kind)) {
    const b = me.bet;
    return h('div', {},
      h('div', { class: 'card center' },
        h('span', { class: 'locked-badge' }, b.sitout ? 'Sitting out' : 'You\'re in'),
        b.sitout ? h('h2', {}, 'Watching this one') : [h('div', { class: 'amount' }, fmt(b.amount)), h('div', { class: 'amount-sub' }, 'on the hand')],
        h('p', { class: 'mt', id: 'waitingOn' }, '')),
      h('p', { class: 'center' }, 'Cards come out when everyone\'s in.'));
  }
  if (key === 'racing') return raceScreen();
  if (key === 'result' && V.result.kind === 'race' && V.result.mine) {
    const R = V.result, d = R.mine.delta, mine = clip.runners[R.outcome]; if (d > 0) buzz([60, 40, 60, 40, 200]); else if (d < 0) buzz(120);
    return h('div', {}, h('div', { class: 'card center' }, h('div', { class: 'big-emoji' }, d > 0 ? '🏆' : R.place === 2 ? '🥈' : '🐌'), h('h2', {}, d > 0 ? `${mine.name} won it!` : R.place === 2 ? 'Beaten to it' : `${mine.name} came ${Race.ordinal(R.place)}`),
      h('div', { class: `delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}` }, d ? (d > 0 ? '+' : '−') + fmt(Math.abs(d)) : '±0'), h('p', {}, d > 0 ? `At ${mine.odds}/1. Get in.` : R.place === 2 ? 'Second, so you get your stake back.' : `${R.correctText} won.`), R.mine.auto ? h('p', {}, 'You didn\'t pick, so the stable lad did.') : null), standings());
  }
  if (key === 'locked' && clip.kind === 'race') {
    const b = me.bet, x = clip.runners[b.answer];
    return h('div', {}, h('div', { class: 'card center' }, h('span', { class: 'locked-badge' }, 'All yours'), steed(b.answer, false), h('h2', {}, x.name), h('div', { class: 'amount-sub' }, `${fmt(b.amount)} at ${x.odds}/1. Wins ${fmt(b.amount * x.odds)}.`), h('p', { class: 'mt', id: 'waitingOn' }, '')));
  }
  if (key === 'locked') {
    const b = me.bet;
    return h('div', {},
      h('div', { class: 'card center' },
        h('span', { class: 'locked-badge' }, 'Locked in'),
        h('h2', {}, clip.kind === 'quiz' ? `Riding on ${clip.category}` : clip.kind === 'blur' ? `A blurry ${clip.category.toLowerCase()}` : clip.type === 'choice' ? `${LETTERS[b.answer]}. ${clip.options[b.answer]}` : `“${b.answer}”`),
        h('div', { class: 'amount' }, fmt(b.amount)),
        h('div', { class: 'amount-sub' }, 'chips riding on it'),
        h('p', { class: 'mt', id: 'waitingOn' }, '')),
      h('p', { class: 'center' }, clip.kind === 'quiz' ? 'The question drops when everyone\'s in. Fingers on buzzers.' : clip.kind === 'blur' ? 'It starts the second everyone\'s in. Be quick.' : 'Eyes on the telly.'));
  }

  if (key.startsWith('bj:')) return bjScreen();
  if (key === 'result' && V.result.kind === 'blackjack') {
    const R = V.result; const mine = R.mine;
    if (!mine) return h('div', {}, h('div', { class: 'card center' }, h('div', { class: 'big-emoji' }, '🍿'), h('h2', {}, 'Sat that one out'), h('p', {}, R.correctText)), standings());
    const up = mine.delta > 0, down = mine.delta < 0;
    if (up) buzz([40, 50, 90]); else if (down) buzz(120);
    return h('div', {},
      h('div', { class: 'card center' },
        h('div', { class: 'big-emoji' }, R.outcome === 'Blackjack!' ? '🃏' : up ? '🎉' : down ? '💸' : '🤝'),
        h('h2', {}, R.outcome === 'Win' ? 'You beat the dealer' : R.outcome === 'Lose' ? 'The dealer wins' : R.outcome),
        h('div', { class: `delta ${up ? 'up' : down ? 'down' : ''}` }, (up ? '+' : down ? '−' : '±') + fmt(Math.abs(mine.delta))),
        h('p', {}, R.correctText)),
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('span', {}, 'Your stack'), h('b', { style: 'font-size:22px; color:var(--gold-2)' }, fmt(me.chips))),
        h('p', {}, `You're ${ordinal(me.rank)} of ${V.players.length}.`)));
  }
  if (key === 'answer') return answerScreen();
  if (key === 'answered') {
    const b = me.bet;
    return h('div', {},
      h('div', { class: 'card center' },
        h('span', { class: 'locked-badge' }, 'Answer locked'),
        h('h2', {}, `${LETTERS[b.answer]}. ${clip.options[b.answer] || ''}`),
        h('div', { class: 'amount-sub' }, `${fmt(b.amount)} chips riding on it`),
        h('p', { class: 'mt', id: 'waitingOn' }, '')),
      h('p', { class: 'center' }, 'No changing your mind now.'));
  }
  if (key === 'snap') return snapScreen();
  if (key === 'snapped') {
    return h('div', {},
      h('div', { class: 'card center' },
        h('span', { class: 'locked-badge' }, 'Photo in'),
        shot ? h('img', { class: 'shot', src: shot, alt: '' }) : h('div', { class: 'big-emoji' }, '📸'),
        h('p', { class: 'mt' }, 'Claude judges them all at once. Its word is final.'),
        h('p', { id: 'waitingOn' }, '')));
  }

  if (key === 'result' && V.result.kind === 'selfie') {
    const R = V.result;
    if (R.iWon) buzz([40, 50, 40, 50, 160]);
    return h('div', {},
      h('div', { class: 'card center' },
        h('div', { class: 'big-emoji' }, R.iWon ? '👑' : '📸'),
        h('h2', {}, R.iWon ? 'You won the photo!' : R.correctText),
        R.iWon ? h('div', { class: 'delta up' }, `+${fmt(R.prize)}`) : null,
        R.reason ? h('p', { style: 'font-style:italic; color:var(--gold-2)' }, `Judge: “${R.reason}”`) : null,
        R.iWon ? null : h('p', {}, 'No chips lost. Just your dignity.')),
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('span', {}, 'Your stack'), h('b', { style: 'font-size:22px; color:var(--gold-2)' }, fmt(me.chips))),
        h('p', {}, `You're ${ordinal(me.rank)} of ${V.players.length}.`)));
  }

  if (key === 'result') {
    const R = V.result; const mine = R.mine;
    let headline, cls, emoji;
    if (!mine) { headline = 'Sat that one out'; cls = ''; emoji = '🍿'; }
    else if (mine.correct && mine.delta > 0) { headline = clip && clip.kind === 'quiz' ? 'Nailed it!' : 'Called it!'; cls = 'up'; emoji = '🎉'; buzz([40, 50, 90]); }
    else if (mine.correct) { headline = 'Right, but so was everyone'; cls = ''; emoji = '🙂'; }
    else { headline = mine.auto ? 'No bet, ante gone' : 'Not this time'; cls = 'down'; emoji = '💸'; buzz(120); }
    return h('div', {},
      h('div', { class: 'card center' },
        h('div', { class: 'big-emoji' }, emoji),
        h('h2', {}, headline),
        mine ? h('div', { class: `delta ${cls}` }, (mine.delta > 0 ? '+' : mine.delta < 0 ? '−' : '±') + fmt(Math.abs(mine.delta))) : null,
        h('p', {}, 'Answer: ', h('b', { style: 'color:var(--cream)' }, R.correctText || '—')),
        mine && mine.note ? h('p', { style: 'font-style:italic; color:var(--gold-2)' }, `Judge: “${mine.note}”`) : null,
        R.right > 0 ? h('p', {}, R.wrong > 0 ? `${R.wrong} wrong, ${R.right} right, so it paid ${+R.multiplier.toFixed(2)}×` : `Everyone got it, so it paid ${+R.multiplier.toFixed(2)}×`) : null),
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('span', {}, 'Your stack'), h('b', { style: 'font-size:22px; color:var(--gold-2)' }, fmt(me.chips))),
        h('p', {}, `You're ${ordinal(me.rank)} of ${V.players.length}.`)));
  }

  if (key === 'bust') {
    return h('div', { class: 'card center' }, h('div', { class: 'big-emoji' }, '🪦'), h('h2', {}, 'Out of chips'),
      h('p', {}, 'The bank thanks you for your service. Heckle freely.'));
  }
  if (key === 'care') {
    const C = V.care, mine = C.gifts.find(x => x.me), others = C.gifts.filter(x => !x.me).map(x => x.name); const box = h('div', {}); box.innerHTML = Peasant.parcel; if (mine) buzz([200, 80, 200, 80, 400]);
    const size = C.percent && C.leader ? `That's ${C.percent}% of what ${C.leader}'s got.` : 'Don\'t spend it all at once.';
    if (mine) return h('div', {}, h('div', { class: 'card center care-card' }, box, h('h2', {}, mine.again ? 'You\'re skint. Again.' : 'You\'re skint'), h('div', { class: 'delta up' }, `+${fmt(C.amount)}`), h('p', {}, `The house sent you a care package. ${size}`), Peasant.badge(), h('p', { class: 'mt' }, mine.again ? 'You\'re still The Peasant.' : 'That\'s you till the end of the game.')), standings());
    return h('div', {}, h('div', { class: 'card center care-card' }, box, h('h2', {}, `${listOf(others)} ${others.length > 1 ? 'are' : 'is'} skint`), h('p', {}, `The house is sending ${fmt(C.amount)} chips${others.length > 1 ? ' each' : ''}. Please address ${others.length > 1 ? 'them' : others[0]} properly:`), Peasant.badge()), standings());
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
  if (V.phase === 'round' && V.segment) {
    return h('div', {},
      h('div', { class: 'card center' },
        h('div', { class: 'eyebrow' }, V.segment.interlude ? 'Between rounds' : `Round ${V.segment.roundNo}`),
        h('h1', {}, V.segment.title),
        V.segment.rules && V.segment.rules.length ? h('ul', { class: 'rules' }, V.segment.rules.map(r => h('li', {}, r))) : null),
      standings());
  }
  const kind = clip ? clip.kind : 'clip';
  const msg = {
    lobby: ['You\'re in', 'Waiting for the dealer to start. Have a drink.'],
    intro: kind === 'quiz' ? ['The subject is…', clip.category] : kind === 'selfie' ? ['Selfie time', `“${clip.prompt}”. Your camera opens in a sec.`] : ['Next up', clip ? clip.caption : ''],
    asking: ['You sat this one out', 'Next question\'s yours.'],
    'selfie-judging': ['Claude\'s judging the faces', 'Try to look like a winner.'],
    gallery: ['Eyes on the telly', 'The photos are going up…'],
    racing: ['They\'re off!', 'Eyes on the telly.'],
    spinning: ['Round she goes', 'Eyes on the telly.'],
    'hl-pick': ['You sat this one out', 'Watch them get greedy.'],
    'hl-flip': ['You sat this one out', 'Watch them get greedy.'],
    'bj-play': ['You sat this hand out', 'Watch the dealer sweat.'],
    'bj-dealer': ['Dealer\'s playing', 'Eyes on the telly.'],
    playing: ['Watch closely…', 'Betting opens the moment it freezes.'],
    closed: ['quiz', 'blur'].includes(kind) ? ['Answers are in', 'The answer is…'] : ['Bets are closed', V.autoAt ? 'Reveal in a few seconds…' : 'Here we go…'],
    revealing: ['Here it comes…', 'Eyes on the telly.'],
    judging: V.aiStatus === 'thinking' ? ['Claude\'s reading the guesses', 'Try to look innocent.'] : ['Judging the guesses', 'Try to look innocent.'],
    leaderboard: ['Chip count', 'Check the telly.'],
  }[V.phase] || ['Hang tight', ''];
  const showBet = (V.phase === 'closed' || V.phase === 'revealing' || V.phase === 'judging') && me.bet;
  return h('div', {},
    h('div', { class: 'card center' },
      h('div', { class: 'eyebrow' }, V.phase === 'lobby' ? `Seat taken, ${me.name}` : clip ? clip.of > 1 ? `${clip.round}, ${clip.n} of ${clip.of}` : clip.round : ''),
      h('h2', {}, msg[0]), h('p', {}, msg[1]),
      showBet ? h('p', {}, 'Your bet: ', h('b', { style: 'color:var(--cream)' },
        me.bet.answer === null || me.bet.answer === undefined ? `${me.bet.auto ? 'ante ' : ''}${me.bet.amount}, no answer` : `${clip.type === 'choice' ? LETTERS[me.bet.answer] : '“' + me.bet.answer + '”'} for ${fmt(me.bet.amount)}`)) : null),
    standings());
}

const listOf = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0] || '');
function standings() {
  const sorted = V.players.slice().sort((a, b) => b.chips - a.chips);
  return h('div', { class: 'card' }, h('div', { class: 'eyebrow' }, V.theme === 'cheese' ? 'Cheese so far' : 'The table'),
    h('ul', { class: 'seatlist', id: 'seatlist' }, sorted.map(p => h('li', { class: p.me ? 'me' : '' }, h('span', {}, p.name, p.peasant ? Peasant.badge() : null), h('span', {}, fmt(p.chips))))));
}

// ------------------------------------------------------------------ Say Cheese
function critter(opts) { const d = h('div', { class: 'critter' }); d.innerHTML = Cheese.stand(opts); return d; }
const cheeses = (n) => `${fmt(n)} ${n === 1 ? 'cheese' : 'cheeses'}`;
function refPic(clip) { // the painting to copy, or the "before"
  if (clip.image) return h('img', { src: clip.image.url, alt: clip.image.alt });
  if (clip.toon) { const d = h('div', {}); d.innerHTML = Cheese.toon('before'); return d; }
  return clip.film ? h('img', { src: `/static/cheese/${clip.id}-before.jpg`, alt: '' }) : null;
}
function cheeseBuild(key, me, clip) {
  if (key === 'lost') return h('div', { class: 'card center' }, critter({ eyes: 'wide', mouth: 'o' }), h('h2', {}, 'Hang tight'), h('p', {}, 'We\'ve lost track of which hole you live in. If the game\'s being put back, you\'ll pop up again in a moment.'), h('button', { class: 'btn mt', onclick: () => { pid = ''; store.del('aiaw-pid'); screenKey = ''; render(); } }, 'Join as a new mouse'));
  if (key === 'snapped') return h('div', {}, h('div', { class: 'card center' }, h('span', { class: 'locked-badge' }, 'Photo in'), shot ? h('img', { class: 'shot', src: shot, alt: '' }) : critter({}), h('p', { class: 'mt' }, clip.mode === 'after' ? 'Eyes on the telly. The after\'s coming.' : 'Claude sniffs them all at once. Its word is final.'), h('p', { id: 'waitingOn' }, '')));
  if (key === 'result') {
    const R = V.result; const mine = (R.rows || []).find(x => x.me); if (mine) buzz([40, 50, 40, 50, 160]);
    return h('div', {}, h('div', { class: 'card center' }, critter(R.iWon ? { hat: 'crown', arms: [[-54, -176], [54, -176]] } : mine ? { mouth: 'grin', arms: [[-60, -110], [60, -110]] } : { eyes: 'shut', mouth: 'flat' }),
      h('h2', {}, R.iWon ? 'Best photo!' : mine ? 'You got some cheese' : R.correctText), mine ? h('div', { class: 'delta up' }, `+${mine.delta}`) : null, R.reason ? h('p', { style: 'font-style:italic' }, `“${R.reason}”`) : null,
      (R.rows || []).map(x => h('div', { class: 'got' }, h('span', {}, `${x.me ? 'You' : x.name}: ${x.why.join(', ').toLowerCase()}`), h('b', {}, `+${x.delta}`)))), standings());
  }
  if (key === 'finished') {
    const top = V.players.slice().sort((a, b) => b.chips - a.chips)[0]; const won = top && top.me;
    return h('div', {}, h('div', { class: 'card center' }, critter(won ? { hat: 'crown', arms: [[-54, -176], [54, -176]], front: Cheese.wedge(4, -238, 1.1) } : { mouth: 'smile' }), h('h1', {}, won ? 'You\'re the big cheese!' : `${top ? top.name : 'Nobody'} is the big cheese`), h('p', {}, `You finished ${ordinal(me.rank)} with ${cheeses(me.chips)}.`)), standings());
  }
  if (key === 'wait:intro' || key === 'wait:gallery' || key === 'wait:selfie-judging' || key === 'wait:lobby' || key === 'wait:leaderboard') {
    const hunt = clip && clip.mode === 'hunt';
    const [head, line, art] = { 'wait:lobby': ['You\'re in', 'Get comfy. It starts in a minute.', { mouth: 'grin' }], 'wait:gallery': ['Eyes on the telly', 'The photos are going up…', { eyes: 'wide', mouth: 'o' }],
      'wait:selfie-judging': clip && clip.mode === 'after' ? ['Eyes on the telly', 'Here comes the after…', { eyes: 'wide', mouth: 'o' }] : ['Claude\'s having a sniff', 'Try to look like a winner.', { eyes: 'sly', mouth: 'smile' }], 'wait:leaderboard': ['Cheese count', 'Check the telly.', { mouth: 'smile' }],
      'wait:intro': hunt ? ['On your marks…', 'You\'re about to be told to find something. The clock starts the second you see it.', { eyes: 'wide', mouth: 'smile', tilt: -6 }] : [clip.prompt, 'Your camera opens in a sec.', null] }[key];
    const pic = key === 'wait:intro' ? refPic(clip) : null;
    return h('div', {}, h('div', { class: 'card center' }, art ? critter(art) : null, h('div', { class: 'eyebrow' }, key === 'wait:lobby' ? `Welcome home, ${me.name}` : clip ? `${clip.round}, ${clip.n} of ${clip.of}` : ''), h('h2', {}, head), h('p', {}, line), pic ? h('div', { class: 'ref' }, pic) : null), key === 'wait:intro' ? null : standings());
  }
  return null;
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
  const cheese = V.theme === 'cheese'; if (cheese) go.textContent = 'Move in';
  return h('div', {},
    h('div', { class: 'card' }, cheese ? critter({ hat: 'crown', arms: [[-42, -96], [42, -96]], front: Cheese.camera(0, -98, 0.92) }) : null,
      h('div', { class: 'eyebrow' }, cheese ? 'Daft photos, for cheese' : 'Tonight\'s table'),
      h('h1', {}, cheese ? 'Find a hole' : 'Take a seat'),
      h('p', {}, cheese ? 'You\'ll need your face and your camera. Claude picks the best photo every time.' : 'Everyone starts with 100 chips. Most chips at the end takes the pot.'),
      h('div', { class: 'mt' }, input), go, err));
}

// ---- The Race
const mySilk = () => CHIP_COLOURS[Math.max(0, V.players.findIndex(p => p.me)) % CHIP_COLOURS.length];
function steed(i, run) { // a little live horse, in your colours
  const c = h('canvas', { width: 600, height: 420, class: 'steed' }); const g = c.getContext('2d'); let seen = false;
  (function go() { if (c.isConnected) seen = true; else if (seen) return; const t = performance.now() / 1000; const fast = typeof run === 'function' ? run() : run; g.clearRect(0, 0, 600, 420); g.save(); g.translate(305, 398); g.scale(3, 3); RaceView.horse(g, { run: !!fast, phase: fast ? (t / 0.43) % 1 : 0, coat: RaceView.COATS[i % RaceView.COATS.length], silk: mySilk(), num: i + 1, t }); g.restore(); requestAnimationFrame(go); })();
  return c;
}
function raceScreen() {
  const run = V.race.run, i = V.me.bet.answer, clip = V.clip, x = clip.runners[i]; const race = Race.build(run.seed, run.order, run.length); const pos = h('div', { class: 'racepos' }), sub = h('p', { class: 'center' }); let was = null, off = false;
  const clock = () => (Date.now() + clockOffset - run.offAt) / 1000;
  const root = h('div', {}, h('div', { class: 'card center' }, h('div', { class: 'eyebrow' }, x.name), pos, steed(i, () => clock() > 0 && clock() < race.total), sub), h('p', { class: 'center' }, V.me.bet.auto ? `The stable lad put ${fmt(V.me.bet.amount)} on for you` : `${fmt(V.me.bet.amount)} on at ${x.odds}/1`));
  (function go() { if (was !== null && !root.isConnected) return; const t = clock(); if (t < 0) { pos.textContent = t > -3 ? 'Ready…' : 'In the gates'; sub.textContent = 'Eyes on the telly. Shouting helps.'; was = 0; } else { if (!off) { off = true; if (t < 1) buzz([80, 40, 80]); }
    const p = race.standing(race.warp(t)).indexOf(i) + 1; const done = race.warp(t) >= race.T[i]; if (p !== was) { if (p === 1 && was) buzz(60); was = p; pos.classList.remove('bump'); void pos.offsetWidth; pos.classList.add('bump'); } pos.textContent = Race.ordinal(p); pos.classList.toggle('first', p === 1); sub.textContent = done ? (p === 1 ? 'Get in!' : 'Home safe.') : p === 1 ? 'Go on!' : p === clip.runners.length ? 'Is it walking?' : 'Come on!'; }
    setTimeout(go, 120); })();
  return root;
}

let onRefresh = null; // lets the bet screen react while it's open (someone's just nabbed your horse)
function betScreen() {
  onRefresh = null;
  const clip = V.clip; const lim = V.me.limits;
  if (draft.amount === null) draft.amount = lim.min;
  draft.amount = Math.min(lim.max, Math.max(lim.min, draft.amount));
  const cap = V.config.multiplierCap; const floor = V.config.minMultiplier || 0;

  const err = h('div', { class: 'err' });
  const lockBtn = h('button', { class: 'btn primary mt', id: 'lockBtn' });
  const amountEl = h('div', { class: 'amount' });
  const winEl = h('span', { class: 'up' }); const loseEl = h('span', { class: 'down' });
  // what you'd win depending on how many others call it too
  const n = Math.max(1, V.players.filter(p => p.chips > 0).length);
  const ks = [...new Set([1, 2, 3, n].filter(k => k >= 1 && k <= n))];
  const oddsRows = ks.map(k => {
    const mult = Math.min(cap, Math.max(floor, (n - k) / k));
    const label = k === n ? (n === 1 ? 'Just you playing' : 'Everyone') : k === 1 ? 'Only you' : `${k} of you`;
    const val = h('b', {});
    return { k, mult, val, el: h('div', { class: 'orow' }, h('span', {}, label), val) };
  });
  const oddsEl = h('div', { class: 'odds-table' }, h('div', { class: 'eyebrow', style: 'margin-bottom:6px' }, 'If you\'re right and…'), oddsRows.map(r => r.el));
  const slider = h('input', { type: 'range', min: String(lim.min), max: String(lim.max), step: '1', value: String(draft.amount) });

  const update = () => {
    amountEl.textContent = fmt(draft.amount);
    slider.value = String(draft.amount);
    const best = Math.min(cap, Math.max(floor, n - 1)); // the most you can win with this many players
    winEl.textContent = best > 0 ? `Win up to +${fmt(Math.round(draft.amount * best))}` : 'Solo: stake back';
    for (const r of oddsRows) r.val.textContent = r.mult > 0 ? `+${fmt(Math.round(draft.amount * r.mult))}` : 'stake back';
    loseEl.textContent = `Lose ${fmt(draft.amount)}`;
    const quiz = ['quiz', 'blackjack', 'hilo', 'blur'].includes(clip.kind);
    const ready = clip.kind === 'roulette' ? Array.isArray(draft.answer) && draft.answer.length === 5 : quiz ? true : clip.type === 'choice' ? draft.answer !== null : draft.text.trim().length > 0;
    lockBtn.disabled = !ready || sending;
    const what = ['blackjack', 'hilo', 'roulette'].includes(clip.kind) ? '' : quiz ? ` on ${clip.category}` : clip.type === 'choice' ? (draft.answer !== null ? ` on ${LETTERS[draft.answer]}` : '') : '';
    lockBtn.textContent = ['blackjack', 'hilo'].includes(clip.kind) ? `Deal me in for ${fmt(draft.amount)}` : ready ? `Lock in ${fmt(draft.amount)}${what}` : (clip.type === 'choice' ? 'Pick an answer' : 'Type a guess');
    if (clip.kind === 'race') { oddsEl.classList.add('hide'); const x = draft.answer === null ? null : clip.runners[draft.answer]; winEl.textContent = x ? `Win +${fmt(winAt(draft.amount, x))}` : 'Pick a horse'; lockBtn.textContent = x ? `${fmt(draft.amount)} on ${x.name}` : 'Pick a horse'; }
    if (clip.kind === 'roulette') { oddsEl.classList.add('hide'); winEl.textContent = `+${fmt(draft.amount * V.roulette.pays)} for every hit`; lockBtn.textContent = ready ? `${fmt(draft.amount)} on ${draft.answer.slice().sort((a, b) => a - b).join(', ')}` : `Pick ${5 - (draft.answer || []).length} more`; }
    if (clip.kind === 'hilo') { oddsEl.classList.add('hide'); winEl.textContent = `Win up to +${fmt(Math.round(draft.amount * V.config.hlPays[V.config.hlPays.length - 1]))}`; }
    if (clip.kind === 'blur') { oddsEl.classList.add('hide'); winEl.textContent = `Win up to +${fmt(Math.round(draft.amount * V.config.blurTop))}`; }
    if (clip.kind === 'blackjack') { winEl.textContent = `Win +${fmt(draft.amount)}, blackjack +${fmt(Math.round(draft.amount * 1.5))}`; oddsEl.classList.add('hide'); }
  };
  const setAmount = (n) => { draft.amount = Math.min(lim.max, Math.max(lim.min, Math.round(n))); update(); };
  slider.addEventListener('input', () => setAmount(Number(slider.value)));

  let answerUi; let afterBuild = null; const stake = h('div', { class: 'card' });
  const toStake = () => setTimeout(() => { if (lockBtn.isConnected && stake.getBoundingClientRect().bottom > innerHeight - 80) lockBtn.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, 250); // picked one? Here's where you say how much
  if (clip.kind === 'blackjack') {
    const sit = h('button', { class: 'btn mt', onclick: async () => { try { await api('bet', { pid, sitout: true }); } catch (e) { err.textContent = e.message; } } }, 'Sit this one out');
    answerUi = h('div', { class: 'center' }, h('div', { class: 'subject' }, 'One hand. You vs the dealer.'),
      h('p', {}, 'A win pays evens, blackjack pays 3 to 2. Bet low and you can double down.'), sit);
  } else if (clip.kind === 'roulette') {
    const r = roulettePicker(() => update()); answerUi = r.el; afterBuild = r.mark;
  } else if (clip.kind === 'hilo') {
    answerUi = h('div', { class: 'center' }, h('div', { class: 'subject' }, 'Higher or lower?'), h('p', {}, `Up to ${V.config.hlPays.length} cards. Every right call is worth more, and you can take the money whenever you like. One wrong and it's gone.`),
      h('button', { class: 'btn mt', onclick: async () => { try { await api('bet', { pid, sitout: true }); } catch (e) { err.textContent = e.message; } } }, 'Sit this one out'));
  } else if (clip.kind === 'blur') {
    answerUi = h('div', { class: 'center' }, h('div', { class: 'eyebrow' }, 'You\'re about to see a blurry'), h('div', { class: 'subject' }, clip.category), h('p', {}, `Call it straight away and it pays ${V.config.blurTop} times your bet. Wait till it's clear and it pays evens.`));
  } else if (clip.kind === 'quiz') {
    answerUi = h('div', { class: 'center' }, h('div', { class: 'eyebrow' }, 'The subject is'), h('div', { class: 'subject' }, clip.category),
      h('p', {}, 'How confident are you? You\'ll see the question once everyone\'s bet.'));
  } else if (clip.kind === 'race') {
    const btns = clip.runners.map((x, i) => { const right = h('span', { class: 'price' }, x.price), note = h('small', {}, x.form); return h('button', { class: `opt horse${clip.real ? ' real' : ''}${draft.answer === i ? ' sel' : ''}`, onclick: () => { draft.answer = i; err.textContent = ''; buzz(10); mark(); update(); toStake(); } }, clip.real ? silkEl(x) : h('span', { class: 'L' }, i + 1), h('span', { class: 'hn' }, x.name, note), right); });
    const mark = () => btns.forEach((b, j) => { const o = V.race && !V.race.shared && V.race.owners[j][0]; b.disabled = !!o; b.classList.toggle('sel', draft.answer === j && !o); b.querySelector('small').textContent = o ? `${o.name}'s got this one` : clip.runners[j].form; });
    onRefresh = () => { if (draft.answer !== null && V.race && !V.race.shared && V.race.owners[draft.answer][0]) { err.textContent = `Too slow! ${V.race.owners[draft.answer][0].name} just nabbed ${clip.runners[draft.answer].name}.`; draft.answer = null; buzz(120); update(); } mark(); };
    mark(); answerUi = h('div', { class: 'opts' }, btns);
  } else if (clip.type === 'choice') {
    const btns = clip.options.map((o, i) => h('button', { class: `opt${draft.answer === i ? ' sel' : ''}`, onclick: () => {
      draft.answer = i; btns.forEach((b, j) => b.classList.toggle('sel', j === i)); buzz(10); update(); toStake();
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
      await api('bet', { pid, answer: clip.kind === 'roulette' ? draft.answer : ['quiz', 'blackjack', 'hilo', 'blur'].includes(clip.kind) ? null : clip.type === 'choice' ? draft.answer : draft.text, amount: draft.amount });
      buzz([20, 40, 20]);
    } catch (e) { err.textContent = e.message; }
    sending = false; update();
  });

  update(); if (afterBuild) afterBuild();
  return h('div', {},
    h('div', { class: 'row', style: 'margin-bottom:10px' }, h('div', { class: 'eyebrow' }, clip.kind === 'blackjack' ? 'Fast Blackjack' : clip.kind === 'roulette' ? 'Roulette' : clip.kind === 'hilo' ? 'Higher or Lower' : clip.kind === 'blur' ? `Mystery Picture, ${clip.n} of ${clip.of}` : clip.kind === 'race' ? clip.caption : clip.kind === 'quiz' ? `Quick Fire, ${clip.n} of ${clip.of}` : (clip.banner || 'What happens next?')), h('span', { class: 'clock', id: 'clock' }, '')),
    h('div', { class: 'card' }, clip.kind !== 'clip' ? null : h('p', { style: 'margin-top:0; color:var(--cream)' }, clip.caption), answerUi),
    (stake.append(
      h('div', { class: 'eyebrow center' }, 'Your bet'),
      amountEl, h('div', { class: 'amount-sub' }, clip.kind !== 'clip' ? `Max ${fmt(lim.max)} on this one` : clip.finale ? 'Finale: all in is allowed' : `${V.config.ante} minimum. No all-in till the finale`),
      slider, quick, h('div', { class: 'odds' }, winEl, loseEl), oddsEl), stake),
    lockBtn, err);
}

function miniCard(c) {
  if (c.hidden) return h('div', { class: 'mc back' });
  return h('div', { class: `mc${c.s === '♥' || c.s === '♦' ? ' red' : ''}` }, h('b', {}, c.r), h('span', {}, c.s));
}
function bjScreen() {
  const bj = V.bj; const mine = bj.hands.find(x => x.me); const err = h('div', { class: 'err' });
  const move = async (m) => {
    if (sending) return; sending = true; buzz(15);
    app.querySelectorAll('.bj-btns button').forEach(b => { b.disabled = true; });
    try { await api('bj', { pid, move: m }); } catch (e) { err.textContent = e.message; app.querySelectorAll('.bj-btns button').forEach(b => { b.disabled = false; }); }
    sending = false;
  };
  const canDouble = mine.status === 'playing' && mine.cards.length === 2 && V.me.chips >= mine.bet * 2;
  const statusLine = mine.status === 'bust' ? 'Bust. Unlucky.' : mine.status === 'blackjack' ? 'BLACKJACK!' : mine.status === 'stood' ? `Standing on ${mine.total}` : '';
  if (mine.status === 'blackjack') buzz([40, 50, 40, 50, 120]); else if (mine.status === 'bust') buzz(150);
  return h('div', {},
    h('div', { class: 'row', style: 'margin-bottom:10px' }, h('div', { class: 'eyebrow' }, `${fmt(mine.bet)} on this hand${mine.doubled ? ', doubled' : ''}`), V.phase === 'bj-play' ? h('span', { class: 'clock', id: 'clock' }, '') : null),
    h('div', { class: 'card center' },
      h('div', { class: 'eyebrow' }, 'Dealer'),
      h('div', { class: 'mini-hand' }, bj.dealer.map(miniCard)),
      h('p', { style: 'margin:4px 0 0' }, bj.revealed ? `Dealer has ${bj.dealerTotal}` : `Showing ${bj.dealerTotal}`)),
    h('div', { class: 'card center' },
      h('div', { class: 'eyebrow' }, 'Your hand'),
      h('div', { class: 'mini-hand big' }, mine.cards.map(miniCard)),
      h('div', { class: 'amount', style: `font-size:52px; color:${mine.total > 21 ? 'var(--red-2)' : 'var(--gold-2)'}` }, mine.total),
      mine.soft && mine.total < 21 ? h('div', { class: 'amount-sub' }, 'soft') : null,
      statusLine ? h('h2', {}, statusLine) : null),
    mine.status === 'playing' ? h('div', { class: 'bj-btns' },
      h('button', { class: 'btn primary', onclick: () => move('hit') }, 'Hit'),
      h('button', { class: 'btn primary', onclick: () => move('stand') }, 'Stand'),
      canDouble ? h('button', { class: 'btn', onclick: () => move('double') }, `Double to ${fmt(mine.bet * 2)}`) : null) : h('p', { class: 'center' }, V.phase === 'bj-dealer' ? 'Dealer\'s drawing. Eyes on the telly.' : 'Waiting for the others…'),
    err);
}

function answerScreen() {
  const clip = V.clip; const err = h('div', { class: 'err' });
  const btns = (clip.options || []).map((o, i) => h('button', { class: 'opt big-opt', onclick: async () => {
    if (sending) return;
    sending = true; btns.forEach((b, j) => { b.disabled = true; b.classList.toggle('sel', j === i); }); buzz(25);
    try { await api('answer', { pid, answer: i }); } catch (e) { err.textContent = e.message; btns.forEach(b => { b.disabled = false; }); }
    sending = false;
  } }, h('span', { class: 'L' }, LETTERS[i]), h('span', {}, o)));
  const pays = clip.kind === 'blur' ? h('b', { id: 'paysNow' }, `${V.config.blurTop}×`) : null;
  return h('div', {},
    h('div', { class: 'row', style: 'margin-bottom:10px' }, h('div', { class: 'eyebrow' }, `${clip.category}, ${fmt(V.me.bet.amount)} riding on it`), h('span', { class: 'clock', id: 'clock' }, '')),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, clip.question || ''), pays ? h('p', {}, 'Look at the telly. Right now it pays ', pays) : h('p', {}, 'Tap an answer. No take-backs.')),
    h('div', { class: 'opts' }, btns), err);
}

// ------------------------------------------------------------------ the camera
// The camera runs inside the page (live preview + shutter) rather than handing off to the phone's camera app,
// which can come back black. If the browser won't share the camera, you can pick a photo instead.
let camStream = null;
let camOk = false, camFacing = 'user'; // once the camera's worked, open it straight away next time
function stopCamera() { if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; } }
function toJpeg(source, w, hgt, mirror, portrait) {
  let sx = 0, sy = 0, sw = w, sh = hgt;
  if (portrait) { // crop to the same 3:4 frame as the live preview
    const r = 3 / 4;
    if (w / hgt > r) { sw = hgt * r; sx = (w - sw) / 2; } else { sh = w / r; sy = (hgt - sh) / 2; }
  }
  const scale = Math.min(1, 720 / Math.max(sw, sh));
  const cv = document.createElement('canvas');
  cv.width = Math.round(sw * scale); cv.height = Math.round(sh * scale);
  const ctx = cv.getContext('2d');
  if (mirror) { ctx.translate(cv.width, 0); ctx.scale(-1, 1); } // keep it the way round you saw it
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', 0.82);
}
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Couldn\'t read that photo')); i.src = url; });
    return toJpeg(img, img.naturalWidth, img.naturalHeight, false);
  } finally { URL.revokeObjectURL(url); }
}

function snapScreen() {
  const clip = V.clip; const err = h('div', { class: 'err' });
  const stage = h('div', { class: 'cam-stage' });
  const video = h('video', { class: 'cam', autoplay: true, playsinline: true, muted: true });
  video.muted = true; video.setAttribute('playsinline', '');
  const picker = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
  const shutter = h('button', { class: 'shutter', 'aria-label': 'Take the photo' });
  const timerBtn = h('button', { class: 'mini' }, '5 sec timer'), flipBtn = h('button', { class: 'mini' }, 'Flip camera'); const count = h('div', { class: 'cam-count' }); let counting = 0;
  const cheese = V.theme === 'cheese'; const ref = cheese ? refPic(clip) : null;
  const openBtn = h('button', { class: 'btn primary mt' }, '📸  Open camera');
  const sendBtn = h('button', { class: 'btn primary mt hide' }, 'Send it');
  const retakeBtn = h('button', { class: 'btn mt hide' }, 'Retake');
  const fallback = h('button', { class: 'linkish' }, 'Camera not working? Use a photo instead');

  const show = (mode) => { // 'idle' | 'live' | 'shot'
    stage.replaceChildren();
    if (mode === 'live') stage.append(h('div', { class: 'cam-wrap' }, video, ref ? h('div', { class: 'cam-ref' }, ref) : null, h('div', { class: 'cam-hint' }, clip.prompt), count), h('div', { class: 'cam-row' }, flipBtn, shutter, timerBtn));
    else if (mode === 'shot' && shot) stage.append(h('img', { class: 'shot', src: shot, alt: '' }));
    else stage.append(ref ? h('div', { class: 'ref' }, ref) : cheese ? critter({ eyes: 'wide', arms: [[-42, -96], [42, -96]], front: Cheese.camera(0, -98, 0.92) }) : h('div', { class: 'big-emoji' }, '🤳'));
    openBtn.classList.toggle('hide', mode !== 'idle');
    sendBtn.classList.toggle('hide', mode !== 'shot');
    retakeBtn.classList.toggle('hide', mode !== 'shot');
  };
  const startCamera = async () => {
    err.textContent = '';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { err.textContent = 'This browser won\'t share its camera. Use a photo instead.'; return; }
    openBtn.disabled = true; openBtn.textContent = 'Opening camera…';
    try {
      stopCamera();
      camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: camFacing, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
      if (!stage.isConnected && camOk) { stopCamera(); return; } // the round moved on while it was opening
      video.srcObject = camStream; video.classList.toggle('back', camFacing !== 'user'); camOk = true;
      show('live');
      await video.play().catch(() => {});
      buzz(15);
    } catch (e) {
      stopCamera();
      err.textContent = /NotAllowed|Permission|Security/i.test(e.name + e.message)
        ? 'Your phone said no to the camera. Tap the "aA" or padlock by the web address, allow the camera, then try again. Or use a photo instead.'
        : 'Couldn\'t start the camera. Close any other app using it and try again, or use a photo instead.';
    }
    openBtn.disabled = false; openBtn.textContent = '📸  Open camera';
  };
  const fire = () => {
    if (!video.videoWidth || !camStream) return;
    shot = toJpeg(video, video.videoWidth, video.videoHeight, camFacing === 'user', true);
    stopCamera(); buzz([20, 30, 20]); show('shot');
  };
  const stopCount = () => { clearInterval(counting); counting = 0; count.textContent = ''; timerBtn.textContent = '5 sec timer'; };
  shutter.addEventListener('click', () => { stopCount(); fire(); });
  timerBtn.addEventListener('click', () => { // prop it up, get into position
    if (counting) return stopCount(); let n = 5; count.textContent = n; timerBtn.textContent = 'Stop'; buzz(15);
    counting = setInterval(() => { if (!stage.isConnected) return stopCount(); n -= 1; if (n > 0) { count.textContent = n; buzz(15); } else { stopCount(); fire(); } }, 1000);
  });
  flipBtn.addEventListener('click', () => { stopCount(); camFacing = camFacing === 'user' ? 'environment' : 'user'; startCamera(); });
  openBtn.addEventListener('click', startCamera);
  retakeBtn.addEventListener('click', () => { shot = null; startCamera(); });
  fallback.addEventListener('click', () => picker.click());
  picker.addEventListener('change', async () => {
    const f = picker.files && picker.files[0]; picker.value = '';
    if (!f) return;
    stopCamera(); err.textContent = '';
    try { shot = await shrinkPhoto(f); buzz(20); show('shot'); } catch (e) { err.textContent = e.message; }
  });
  sendBtn.addEventListener('click', async () => {
    if (!shot || sending) return;
    sending = true; sendBtn.disabled = true; sendBtn.textContent = 'Sending…'; err.textContent = '';
    try { await api('selfie', { pid, image: shot }); buzz([20, 40, 20]); }
    catch (e) { err.textContent = e.message; sendBtn.disabled = false; sendBtn.textContent = 'Send it'; }
    sending = false;
  });
  show(shot ? 'shot' : 'idle'); if (cheese && camOk && !shot) setTimeout(startCamera, 60);
  return h('div', {},
    h('div', { class: 'row', style: 'margin-bottom:10px' }, h('div', { class: 'eyebrow' }, cheese ? `${clip.round}, ${clip.n} of ${clip.of}` : `Selfie, ${clip.n} of ${clip.of}`), h('span', { class: 'clock', id: 'clock' }, '')),
    h('div', { class: 'card center snap' }, clip.find ? [h('div', { class: 'eyebrow' }, 'Quick! Find'), h('div', { class: 'find' }, clip.find)] : null, h('div', { class: 'subject' }, clip.prompt), stage, openBtn, sendBtn, retakeBtn, err, picker,
      h('div', { style: 'margin-top:12px' }, fallback)),
    h('p', { class: 'center' }, clip.find ? 'First proper photo in gets extra cheese.' : 'Commit to the bit. Claude is watching.'));
}

// bits that change without rebuilding the screen (so typing and slider aren't interrupted)
function refresh(key) {
  if (onRefresh && V && V.phase === 'betting' && !V.me.bet) onRefresh();
  const clock = $('#clock');
  if (clock) {
    const left = V.betDeadline ? Math.max(0, Math.ceil((V.betDeadline - (Date.now() + clockOffset)) / 1000)) : 0;
    clock.textContent = `0:${String(left).padStart(2, '0')}`;
    clock.classList.toggle('urgent', left <= 5);
  }
  const paysNow = $('#paysNow'); if (paysNow && V.betDeadline) { const left = Math.max(0, Math.min(1, (V.betDeadline - (Date.now() + clockOffset)) / (V.config.blurSeconds * 1000))); paysNow.textContent = `${Math.max(1, 1 + (V.config.blurTop - 1) * left).toFixed(1)}×`; }
  const waiting = $('#waitingOn');
  if (waiting) {
    const left = V.phase === 'asking' ? V.players.filter(p => p.locked && !p.answered).length
      : V.phase === 'snapping' ? V.players.filter(p => !p.snapped && (p.chips > 0 || V.theme === 'cheese')).length
      : V.players.filter(p => !p.locked && p.chips > 0).length;
    waiting.textContent = left ? `Waiting on ${left} more…` : 'Everyone\'s in.';
  }
  const list = $('#seatlist');
  if (list && key !== 'finished') {
    const sorted = V.players.slice().sort((a, b) => b.chips - a.chips);
    list.replaceChildren(...sorted.map(p => h('li', { class: p.me ? 'me' : '' }, h('span', {}, p.name, p.peasant ? Peasant.badge() : null), h('span', {}, fmt(p.chips)))));
  }
}
setInterval(() => { if (V && ['betting', 'asking', 'snapping', 'bj-play', 'hl-pick'].includes(V.phase)) refresh(); }, 250);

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

