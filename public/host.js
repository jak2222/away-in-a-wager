/* Away in a Wager — host screen (the telly). */
'use strict';

const KEY = new URLSearchParams(location.search).get('key') || '';
const $ = (s) => document.querySelector(s);
const video = $('#video');
const LETTERS = 'ABCDEF';
const CHIP_COLOURS = ['#c8102e', '#1f5fbf', '#d9a21b', '#7b2cbf', '#1d1d1d', '#13804f', '#e36414', '#0f7c86'];

let S = null;                 // latest state from the server
let clockOffset = 0;          // serverNow - Date.now()
let lastPhaseKey = '';
let loadedSrc = null;
let drawerOpen = false;
let qrIndex = 0;              // which LAN address the QR shows
const dropped = {};           // clipId -> object URL for files dragged onto the screen
const localFiles = {};        // lower-case file name -> object URL, from "Load clips folder"
const confirmArm = {};
const IS_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
let restoreOffer = null;      // a saved game to offer back after a server restart
let backupChecked = false;
let lastBootId = null;

// ------------------------------------------------------------------ tiny DOM helper (text is always text)
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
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
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + fmt(Math.abs(n));

// ------------------------------------------------------------------ server comms
function connect() {
  const es = new EventSource('/events?role=host' + (KEY ? '&key=' + encodeURIComponent(KEY) : ''));
  es.addEventListener('state', (e) => {
    $('#conn').classList.remove('show');
    const next = JSON.parse(e.data);
    clockOffset = next.serverNow - Date.now();
    const prev = S;
    S = next;
    handleBackup();
    sounds(prev, next);
    render();
  });
  es.onerror = async () => {
    $('#conn').classList.add('show');
    try { // a locked host screen sends you back to the dealer's entrance
      const r = await fetch('/api/state?role=host' + (KEY ? '&key=' + encodeURIComponent(KEY) : ''));
      if (r.status === 403) location.href = '/host';
    } catch (e) { /* server is down; EventSource keeps retrying */ }
  };
}

// keep the cloud server awake while the host screen is open
setInterval(() => { fetch('/api/ping', { method: 'POST', headers: { 'X-Host-Key': KEY } }).catch(() => {}); }, 60000);

// the host browser keeps a copy of the game so a server restart can't wipe anyone's chips
function handleBackup() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('aiaw-backup') || 'null'); } catch (e) { saved = null; }
  if (S.bootId !== lastBootId) { lastBootId = S.bootId; backupChecked = false; } // server (re)started
  if (!backupChecked) {
    backupChecked = true;
    const serverEmpty = Object.keys(S.backup.players).length === 0;
    if (serverEmpty && saved && saved.game && Object.keys(saved.game.players || {}).length) restoreOffer = saved;
  }
  if (restoreOffer) return; // don't overwrite the backup until the dealer decides
  try { localStorage.setItem('aiaw-backup', JSON.stringify({ savedAt: Date.now(), game: S.backup })); } catch (e) { /* storage off */ }
}

async function post(action, body) {
  try {
    const r = await fetch('/api/host/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Host-Key': KEY }, body: JSON.stringify(body || {}),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) toast(j.error || 'That didn\'t work');
    return r.ok;
  } catch (e) {
    toast('Lost the server. Is the black window still open?');
    return false;
  }
}

function toast(msg, good) {
  const t = h('div', { class: 'toast', style: good ? 'border-color: var(--gold)' : '' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
}

// ------------------------------------------------------------------ sound (tiny synth, no files)
let actx = null;
function beep(freq, dur, type = 'sine', vol = 0.06, when = 0) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = actx.currentTime + when;
    const o = actx.createOscillator(); const g = actx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  } catch (e) { /* no audio, no drama */ }
}
function sounds(prev, next) {
  if (!prev) return;
  const locked = (s) => s.players.filter(p => p.locked).length;
  if (next.phase === 'betting' && prev.phase === 'betting' && locked(next) > locked(prev)) { beep(1320, 0.08, 'triangle'); beep(1760, 0.08, 'triangle', 0.05, 0.07); }
  if (next.players.length > prev.players.length) { beep(660, 0.1, 'triangle'); beep(990, 0.14, 'triangle', 0.05, 0.08); }
  if (next.phase === 'closed' && prev.phase === 'betting') beep(110, 0.35, 'sine', 0.12);
  if (next.phase === 'results' && prev.phase !== 'results') [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.22, 'triangle', 0.06, i * 0.09));
}

// ------------------------------------------------------------------ video control
function localFor(clip) {
  if (!clip) return null;
  const want = String(clip.file || '').toLowerCase();
  if (want && localFiles[want]) return localFiles[want];
  const id = String(clip.id).toLowerCase();
  const k = Object.keys(localFiles).find(n => n === id || ['.', ' ', '_'].some(sep => n.startsWith(id + sep)));
  return k ? localFiles[k] : null;
}
function srcFor(clip) {
  if (!clip) return null;
  return dropped[clip.id] || localFor(clip) || (clip.available ? clip.url : null);
}
function clipsReady() { return S.clips.filter(c => dropped[c.id] || localFor(c) || c.available).length; }

// "Load clips folder": the videos play straight off this laptop, nothing gets uploaded
const folderInput = h('input', { type: 'file', multiple: true, style: 'display:none' });
folderInput.setAttribute('webkitdirectory', '');
document.body.append(folderInput);
folderInput.addEventListener('change', () => {
  let n = 0;
  for (const f of folderInput.files) {
    if (!/\.(mp4|webm|mov|m4v)$/i.test(f.name)) continue;
    const key = f.name.toLowerCase();
    if (localFiles[key]) URL.revokeObjectURL(localFiles[key]);
    localFiles[key] = URL.createObjectURL(f);
    n++;
  }
  folderInput.value = '';
  toast(n ? `Loaded ${n} video${n === 1 ? '' : 's'} · ${clipsReady()} of ${S.clips.length} clips ready` : 'No videos found in that folder', !!n);
  lastPhaseKey = '';
  render();
});
function pickFolder() { folderInput.click(); }
function ensureSrc(clip) {
  const src = srcFor(clip);
  if (src !== loadedSrc) {
    loadedSrc = src;
    if (src) { video.src = src; video.load(); } else { video.removeAttribute('src'); video.load(); }
  }
  return src;
}
function seek(t) {
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); resolve(); };
    const timer = setTimeout(resolve, 2500);
    const go = () => {
      if (Math.abs(video.currentTime - t) < 0.02) return done();
      video.addEventListener('seeked', done, { once: true });
      video.currentTime = t;
    };
    if (video.readyState >= 1) go(); else video.addEventListener('loadedmetadata', go, { once: true });
  });
}
let watchRaf = 0; let watchToken = 0;
function watchUntil(t, cb) {
  const token = ++watchToken;
  cancelAnimationFrame(watchRaf);
  const finish = () => {
    if (token !== watchToken) return;
    watchToken++;
    cancelAnimationFrame(watchRaf);
    video.removeEventListener('ended', finish);
    cb();
  };
  video.addEventListener('ended', finish);
  const tick = () => {
    if (token !== watchToken) return;
    if (t !== null && t !== undefined && video.currentTime >= t) { video.pause(); finish(); return; }
    watchRaf = requestAnimationFrame(tick);
  };
  tick();
}
function stopWatching() { watchToken++; cancelAnimationFrame(watchRaf); }
async function safePlay() {
  try { await video.play(); hideResume(); return true; } catch (e) { showResume(); return false; }
}
function showResume() {
  if ($('#resume')) return;
  $('#vidWrap').append(h('div', { class: 'resume', id: 'resume' },
    h('button', { class: 'btn primary', onclick: () => safePlay() }, '▶  Tap to roll the clip')));
}
function hideResume() { const r = $('#resume'); if (r) r.remove(); }

async function enterPhase() {
  const clip = S.clip;
  const src = ensureSrc(clip);
  stopWatching();
  hideResume();
  if (!clip) return;
  if (!src) { // no video for this clip: keep the game moving
    if (S.phase === 'playing') post('open-bets');
    if (S.phase === 'revealing') post('revealed');
    return;
  }
  const pause = clip.pause ?? null;
  switch (S.phase) {
    case 'intro':
      video.pause(); await seek(clip.in || 0); break;
    case 'playing':
      await seek(clip.in || 0);
      watchUntil(pause, async () => {
        if (pause !== null) await seek(pause);
        if (S.phase === 'playing') post('open-bets');
      });
      safePlay();
      break;
    case 'betting': case 'closed':
      video.pause();
      if (pause !== null && Math.abs(video.currentTime - pause) > 0.25) await seek(pause);
      break;
    case 'revealing':
      if (pause !== null && (video.currentTime < pause - 0.25 || video.currentTime > pause + 0.5)) await seek(pause);
      watchUntil(clip.out ?? null, () => { if (S.phase === 'revealing') post('revealed'); });
      safePlay();
      break;
    default:
      video.pause();
  }
}

// drag a video file onto the stage to use it for the current clip (until the page reloads)
const vidWrap = $('#vidWrap');
vidWrap.addEventListener('dragover', (e) => { e.preventDefault(); vidWrap.classList.add('drop-hot'); });
vidWrap.addEventListener('dragleave', () => vidWrap.classList.remove('drop-hot'));
vidWrap.addEventListener('drop', (e) => {
  e.preventDefault(); vidWrap.classList.remove('drop-hot');
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (!f || !S || !S.clip) return;
  if (!/^video\//.test(f.type) && !/\.(mp4|webm|mov|m4v)$/i.test(f.name)) return toast('That\'s not a video file');
  dropped[S.clip.id] = URL.createObjectURL(f);
  lastPhaseKey = '';
  render();
});

// ------------------------------------------------------------------ render
function render() {
  if (!S) return;
  const clip = S.clip;
  const phaseKey = `${S.phase}|${S.clipIndex}|${clip ? clip.id : ''}|${srcFor(clip) || ''}`;

  // header
  $('#pot').textContent = '£' + fmt(S.pot);
  const where = {
    lobby: 'Doors open', finished: 'Cashing out', leaderboard: 'Chip count',
  }[S.phase] || (clip ? `Clip ${S.clipIndex + 1} of ${S.clipCount} · ${clip.round}${clip.finale ? ' · FINALE' : ''}` : '');
  $('#where').textContent = where;

  renderRail();

  const videoPhases = ['intro', 'playing', 'betting', 'closed', 'revealing'];
  const onStage = videoPhases.includes(S.phase);
  $('#stage').classList.toggle('hide', !onStage);
  $('#content').classList.toggle('hide', onStage);
  $('#vidWrap').classList.toggle('frozen', ['betting', 'closed', 'intro'].includes(S.phase));

  if (phaseKey !== lastPhaseKey) { lastPhaseKey = phaseKey; enterPhase(); }

  if (onStage) renderOverlay(); else renderContent();
  renderControls();
  if (drawerOpen) renderDrawer();
}

function renderRail() {
  const rail = $('#rail');
  rail.replaceChildren(h('div', { class: 'rail-title' }, `At the table · ${S.players.length}`));
  if (!S.players.length) { rail.append(h('div', { class: 'empty-rail' }, 'Nobody yet. Scan the code to sit down.')); return; }
  S.players.forEach((p, i) => {
    let sub = p.online ? 'At the table' : 'Phone asleep';
    let tag = '', tagYes = false;
    if (p.chips <= 0) sub = 'Bust';
    if (S.phase === 'betting') { tag = p.locked ? 'Locked in' : 'Thinking…'; tagYes = p.locked; }
    if (S.phase === 'closed' || S.phase === 'revealing') { tag = p.bet ? `Stake ${fmt(p.bet.amount)}` : ''; tagYes = true; }
    const seat = h('div', { class: `seat${p.locked && S.phase === 'betting' ? ' locked' : ''}${p.online ? '' : ' offline'}${p.chips <= 0 ? ' bust' : ''}`, 'data-pid': p.id },
      h('div', { class: 'chip', style: `--c:${CHIP_COLOURS[i % CHIP_COLOURS.length]}` }),
      h('div', { style: 'min-width:0' }, h('div', { class: 'nm' }, p.name), h('div', { class: 'sub' }, sub)),
      h('div', {}, h('div', { class: 'chips', 'data-chips': p.chips }, fmt(tweenFrom(p.id, p.chips))), tag ? h('div', { class: `tag${tagYes ? ' yes' : ''}` }, tag) : null));
    if (!seenPlayers.has(p.id)) { seenPlayers.add(p.id); seat.classList.add('pop'); }
    rail.append(seat);
  });
  runTweens();
}

// chip counts count up/down when they change
const shownChips = {}; const seenPlayers = new Set(); let tweenRaf = 0;
function tweenFrom(pid, target) {
  if (!(pid in shownChips)) shownChips[pid] = { from: target, to: target, start: 0 };
  const t = shownChips[pid];
  if (t.to !== target) { t.from = currentShown(pid); t.to = target; t.start = performance.now(); }
  return Math.round(currentShown(pid));
}
function currentShown(pid) {
  const t = shownChips[pid]; if (!t.start) return t.to;
  const k = Math.min(1, (performance.now() - t.start) / 1100);
  const e = 1 - Math.pow(1 - k, 3);
  return t.from + (t.to - t.from) * e;
}
function runTweens() {
  cancelAnimationFrame(tweenRaf);
  const step = () => {
    let busy = false;
    document.querySelectorAll('#rail .seat').forEach((seat) => {
      const pid = seat.dataset.pid; const t = shownChips[pid]; if (!t) return;
      const v = Math.round(currentShown(pid));
      seat.querySelector('.chips').textContent = fmt(v);
      if (v !== t.to) busy = true;
    });
    if (busy) tweenRaf = requestAnimationFrame(step);
  };
  tweenRaf = requestAnimationFrame(step);
}

function optionsGrid(clip, mark) {
  return h('div', { class: 'options' }, clip.options.map((o, i) =>
    h('div', { class: `opt${mark !== undefined && mark !== null ? (i === mark ? ' right' : ' wrong') : ''}` },
      h('span', { class: 'L' }, LETTERS[i]), h('span', {}, o))));
}

function renderOverlay() {
  const clip = S.clip; const ov = $('#overlay');
  ov.replaceChildren();
  const vw = $('#vidWrap');
  vw.querySelectorAll('.missing').forEach(n => n.remove());
  if (!clip) return;
  const noVideo = !srcFor(clip);
  if (noVideo) vw.insertBefore(h('div', { class: 'missing' }), ov); // striped placeholder where the video would be
  if (S.phase === 'intro') {
    ov.style.justifyContent = 'center';
    ov.append(h('div', { style: 'text-align:center' },
      h('div', { class: 'eyebrow' }, `${clip.round} · Clip ${S.clipIndex + 1}`),
      h('div', { class: 'big' }, clip.caption || 'What happens next?'),
      clip.hint ? h('div', { class: 'hint' }, h('small', {}, 'The internet called it'), `“${clip.hint}”`) : null,
      clip.finale ? h('div', { class: 'eyebrow', style: 'margin-top:2vh; color:var(--red-2)' }, 'Finale · all-in allowed') : null,
      S.autoAt && !noVideo ? h('div', { class: 'eyebrow', style: 'margin-top:2.4vh' }, 'Rolling in ', h('span', { 'data-count': '1' }, autoLeft()), '…') : null,
      noVideo ? h('div', { class: 'novideo' },
        h('div', {}, 'No video loaded for ', h('b', {}, clip.id), '. Load your clips folder (it needs ', h('b', {}, clip.file || clip.id + '.mp4'), ') or drag the video onto this box.'),
        h('button', { class: 'btn primary', style: 'margin-top:1.4vh', onclick: pickFolder }, 'Load clips folder')) : null));
    return;
  }
  ov.style.justifyContent = 'flex-end';

  if (S.phase === 'betting') {
    ov.append(h('div', { class: 'freeze-banner' }, 'What happens next?'));
    ov.append(timerEl());
    const locked = S.players.filter(p => p.locked).length;
    const active = S.players.filter(p => p.chips > 0).length;
    if (clip.type === 'choice') ov.append(optionsGrid(clip));
    else ov.append(h('div', { class: 'open-prompt' }, 'Type your guess on your phone and lock in a bet'));
    ov.append(h('div', { style: 'text-align:center; margin-top:1.6vh; font-size:clamp(14px,1.2vw,22px); color:var(--muted)' }, `${locked} of ${active} locked in`));
  }
  if (S.phase === 'closed') {
    ov.append(h('div', { class: 'freeze-banner' }, 'Bets are in'));
    if (S.autoAt) ov.append(h('div', { class: 'countdown', 'data-count': '1' }, autoLeft()));
    ov.append(h('div', { class: 'stakes' }, S.players.filter(p => p.bet).map(p =>
      h('div', { class: `stake${p.bet.auto ? ' auto' : ''}` }, h('div', { class: 'n' }, p.name), h('div', { class: 'a' }, fmt(p.bet.amount)), p.bet.auto ? h('div', { class: 'n' }, 'ante, no answer') : null))));
  }
}

function timerEl() {
  const wrap = h('div', { class: 'timer', id: 'timer' });
  wrap.innerHTML = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="rgba(4,23,15,.85)" stroke="rgba(233,196,106,.25)" stroke-width="8"/><circle id="timerArc" cx="50" cy="50" r="44" fill="none" stroke="#e9c46a" stroke-width="8" stroke-linecap="round" stroke-dasharray="276.5" stroke-dashoffset="0"/></svg><div class="num" id="timerNum"></div>';
  updateTimer(wrap);
  return wrap;
}
let lastTickSecond = null;
function updateTimer(root) {
  const el = root || $('#timer'); if (!el || !S || !S.betDeadline) return;
  const left = Math.max(0, (S.betDeadline - (Date.now() + clockOffset)) / 1000);
  const total = S.config.betSeconds;
  el.querySelector('#timerNum').textContent = Math.ceil(left);
  el.querySelector('#timerArc').setAttribute('stroke-dashoffset', String(276.5 * (1 - left / total)));
  el.classList.toggle('urgent', left <= 5);
  const sec = Math.ceil(left);
  if (sec <= 5 && sec > 0 && sec !== lastTickSecond && root === undefined) beep(660, 0.05, 'square', 0.03);
  lastTickSecond = sec;
}
setInterval(() => { if (S && S.phase === 'betting') updateTimer(); }, 200);

function autoLeft() { return S && S.autoAt ? Math.max(0, Math.ceil((S.autoAt - (Date.now() + clockOffset)) / 1000)) : 0; }
let lastAutoSecond = null;
setInterval(() => {
  if (!S || !S.autoAt) return;
  const n = autoLeft();
  document.querySelectorAll('[data-count]').forEach(el => { el.textContent = n; });
  if (S.phase === 'closed' && n !== lastAutoSecond && n > 0) beep(n === 1 ? 990 : 660, 0.08, 'triangle', 0.05);
  lastAutoSecond = n;
}, 250);

function answerLabel(clip, answer) {
  if (answer === null || answer === undefined || answer === '') return 'No answer (ante)';
  if (clip.type === 'choice') return `${LETTERS[answer]} · ${clip.options[answer] || ''}`;
  return `“${answer}”`;
}

let contentKey = '';
function renderContent() {
  const c = $('#content');
  const clip = S.clip;
  if (S.phase === 'leaderboard' || S.phase === 'finished') {
    const key = `${S.phase}|${S.clipIndex}|${S.players.map(p => p.id + ':' + p.chips + ':' + p.name).join(',')}`;
    if (key === contentKey) return; // don't replay the animation for an unrelated update
    contentKey = key;
  } else contentKey = '';
  c.replaceChildren();

  if (S.phase === 'lobby') {
    const onWeb = S.inCloud || !IS_LOCAL; // in the cloud the QR uses this page's own web address
    const urls = onWeb ? [{ name: 'web', url: location.origin + '/play' }] : S.join.urls;
    const pick = urls[qrIndex] || urls[0];
    const card = h('div', { class: 'qr-card' }, h('div', { class: 'scan' }, 'Scan to take a seat'));
    if (pick) {
      const q = h('div', { class: 'qr' });
      try { const qr = qrcode(0, 'M'); qr.addData(pick.url); qr.make(); q.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }); } catch (e) { q.textContent = 'QR failed — type the address below'; }
      card.append(q, h('div', { class: 'url' }, pick.url.replace(/^https?:\/\//, '')));
      if (urls.length > 1) {
        card.append(h('div', { class: 'alt' }, 'Not working? Try ',
          urls.map((u, i) => i === qrIndex ? null : h('button', { onclick: () => { qrIndex = i; render(); } }, u.url.replace(/^http:\/\//, '').replace(/\/play$/, '')))));
      }
      card.append(h('div', { class: 'alt' }, onWeb ? 'Works on Wi-Fi or mobile data.' : 'Phones need to be on the same Wi-Fi as this computer.'));
    } else {
      card.append(h('div', { class: 'url' }, 'No Wi-Fi network found on this computer.'));
    }
    if (restoreOffer) {
      const g = restoreOffer.game; const names = Object.values(g.players).map(p => p.name);
      c.append(h('div', { class: 'panel', style: 'margin-bottom:2.4vh; border-color:var(--gold)' },
        h('div', { class: 'eyebrow' }, 'The server restarted'),
        h('div', { class: 'lead', style: 'margin:1vh 0 1.6vh' }, `Bring back the last game? ${names.length} player${names.length === 1 ? '' : 's'} (${names.join(', ')}) on clip ${(g.clipIndex || 0) + 1}. Phones reconnect by themselves.`),
        h('div', { style: 'display:flex; gap:1vw' },
          h('button', { class: 'btn primary', onclick: async () => { if (await post('restore', { game: g })) { restoreOffer = null; toast('Game restored', true); } } }, 'Restore the game'),
          h('button', { class: 'btn', onclick: () => { restoreOffer = null; handleBackup(); render(); } }, 'Start fresh'))));
    }
    c.append(h('div', { class: 'lobby' },
      h('div', {},
        h('div', { class: 'eyebrow' }, 'Tonight\'s table'),
        h('h1', { class: 'title-xl' }, 'Away in a ', h('em', {}, 'Wager')),
        h('p', { class: 'lead' }, `Grab your phone, scan the code, take a seat. £${S.config.buyInPounds} in, most chips at the end takes the pot.`),
        h('div', { class: 'rules' },
          h('div', { class: 'rule' }, h('b', {}, fmt(S.config.startingChips)), h('span', {}, 'chips each')),
          h('div', { class: 'rule' }, h('b', {}, fmt(S.config.ante)), h('span', {}, 'chip ante every clip')),
          h('div', { class: 'rule' }, h('b', {}, `${S.config.multiplierCap}×`), h('span', {}, 'max payout · no all-in till the finale'))),
        h('div', { style: 'margin-top:2.4vh; display:flex; align-items:center; gap:1vw; color:var(--muted); font-size:clamp(13px,1vw,18px)' },
          h('span', {}, `Clips ready: ${clipsReady()} of ${S.clips.length}`),
          h('button', { class: 'btn', onclick: pickFolder }, 'Load clips folder'))),
      card));
    if (S.clipsError) c.append(h('div', { class: 'toast', style: 'position:static; transform:none; margin-top:2vh' }, S.clipsError));
    return;
  }

  if (S.phase === 'judging') {
    const rows = S.players.filter(p => p.bet);
    const notes = S.judgeNotes || {};
    let status = null;
    if (S.aiStatus === 'thinking') status = h('div', { class: 'ai-status thinking' }, h('span', { class: 'dots' }), 'Claude is reading the guesses…');
    else if (S.aiStatus === 'done') status = h('div', { class: 'ai-status' }, 'Claude has judged. Tap ✓ or ✗ to overrule.');
    else if (S.aiStatus === 'failed') status = h('div', { class: 'ai-status bad' }, 'The AI judge didn\'t answer. Tick them yourself, or ', h('button', { class: 'btn small', onclick: () => post('ai-judge') }, 'try again'));
    else if (!S.aiAvailable) status = h('div', { class: 'ai-status' }, 'Tick each guess right or wrong. (Add ANTHROPIC_API_KEY on Render and Claude judges these.)');
    else status = h('div', { class: 'ai-status' }, 'You\'re judging this one.');
    c.append(h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, 'Judging the guesses'),
      h('div', { class: 'answer-line' }, clip.answerText || 'What actually happened'),
      status,
      rows.map(p => h('div', { class: `judge-row${S.aiStatus === 'thinking' ? ' pending' : ''}` },
        h('div', { style: 'font-weight:700' }, p.name),
        h('div', {},
          h('div', { class: `typed${p.bet.answer ? '' : ' none'}` }, p.bet.answer ? `“${p.bet.answer}”` : 'No answer (ante)'),
          notes[p.id] ? h('div', { class: 'note' }, notes[p.id]) : null),
        h('button', { class: `tick y${p.judged === true ? ' on' : ''}`, title: 'Right', onclick: () => post('judge', { pid: p.id, correct: true }), disabled: !p.bet.answer }, '✓'),
        h('button', { class: `tick n${p.judged === false || (!p.bet.answer) ? ' on' : ''}`, title: 'Wrong', onclick: () => post('judge', { pid: p.id, correct: false }) }, '✗'))),
      clip.judging ? h('div', { class: 'guide' }, clip.judging) : null));
    return;
  }

  if (S.phase === 'results' && S.lastResult) {
    const R = S.lastResult;
    let maths;
    if (R.right === 0) maths = h('div', { class: 'maths' }, 'Nobody called it. ', h('b', {}, 'The bank keeps every stake.'));
    else if (R.wrong === 0) maths = h('div', { class: 'maths' }, 'Everybody called it, so ', h('b', {}, 'stakes back and no winnings.'));
    else maths = h('div', { class: 'maths' }, `${R.wrong} wrong ÷ ${R.right} right = `, h('b', {}, `${+R.multiplier.toFixed(2)}× your stake`), R.capped ? ` (capped at ${S.config.multiplierCap}×)` : '');
    c.append(h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, 'What actually happened'),
      h('div', { class: 'answer-line' }, clip.type === 'choice' && R.correctIndex !== null ? `${LETTERS[R.correctIndex]} · ${R.correctText}` : R.correctText),
      maths,
      h('table', { class: 'res' }, h('tbody', {}, R.rows.map(r => h('tr', {},
        h('td', { class: 'nm' }, r.correct ? '✓ ' : '✗ ', r.name),
        h('td', { class: 'ans' }, answerLabel(clip, r.answer), r.note ? h('div', { class: 'note' }, r.note) : null),
        h('td', { class: 'num flat' }, `${fmt(r.amount)} in`),
        h('td', { class: `num ${r.delta > 0 ? 'up' : r.delta < 0 ? 'down' : 'flat'}` }, signed(r.delta)),
        h('td', { class: 'num' }, fmt(r.after))))))));
    return;
  }

  if (S.phase === 'leaderboard' || S.phase === 'finished') {
    const sorted = S.players.slice().sort((a, b) => b.chips - a.chips);
    const R = S.phase === 'leaderboard' ? S.lastResult : null;
    const before = (R && R.beforeChips) || {};
    const prev = (p) => (p.id in before ? before[p.id] : p.chips);
    const prevOrder = S.players.slice().sort((a, b) => prev(b) - prev(a));
    const prevIndex = Object.fromEntries(prevOrder.map((p, i) => [p.id, i]));
    const max = Math.max(1, ...S.players.map(p => Math.max(p.chips, prev(p))));
    const ROW = Math.max(44, Math.round(innerHeight * 0.068));

    if (S.phase === 'finished' && sorted[0]) {
      c.append(h('div', { style: 'text-align:center; margin-bottom:3vh' },
        h('div', { class: 'crown' }, '👑'),
        h('div', { class: 'big', style: 'color:var(--gold-2)' }, sorted[0].name),
        h('div', { class: 'lead', style: 'margin:0 auto' }, `takes the £${fmt(S.pot)} pot with ${fmt(sorted[0].chips)} chips`)));
    } else {
      c.append(h('div', { class: 'eyebrow', style: 'margin-bottom:2vh' }, `Chip count after clip ${S.clipIndex + 1}`));
      if (R && R.highlights && R.highlights.length) {
        c.append(h('div', { class: 'cards' }, R.highlights.map((card, i) =>
          h('div', { class: `hcard ${card.kind}`, style: `animation-delay:${1.6 + i * 0.7}s` }, card.text))));
      }
    }

    const board = h('div', { class: 'board2', style: `height:${sorted.length * ROW}px` });
    sorted.forEach((p, i) => board.append(h('div', { class: 'rank', style: `top:${i * ROW}px; height:${ROW - 10}px` }, i + 1)));
    sorted.forEach((p, i) => {
      const from = prevIndex[p.id] ?? i;
      const d = p.chips - prev(p);
      const bar = h('div', { class: 'bar2', style: `width:${Math.max(1.5, (prev(p) / max) * 100)}%` });
      const num = h('div', { class: 'bc' }, fmt(prev(p)));
      const badge = h('div', { class: `dbadge ${d > 0 ? 'up' : d < 0 ? 'down' : 'flat'}` }, d ? signed(d) : '');
      const move = h('span', { class: 'move' });
      const row = h('div', { class: `brow2${i === 0 ? ' top' : ''}`, style: `top:${from * ROW}px; height:${ROW - 10}px` },
        h('div', { class: 'bn' }, p.name, move), h('div', {}, bar), num, badge);
      board.append(row);
      setTimeout(() => { // slide everyone into their new places
        row.style.top = `${i * ROW}px`;
        bar.style.width = `${Math.max(1.5, (p.chips / max) * 100)}%`;
        countUp(num, prev(p), p.chips);
        badge.classList.add('show');
        if (from !== i) move.textContent = from > i ? ` ▲${from - i}` : ` ▼${i - from}`, move.classList.add(from > i ? 'up' : 'down');
      }, R ? 900 : 50);
    });
    c.append(board);
  }
}

function countUp(el, from, to) {
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 1100); const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ------------------------------------------------------------------ controls
let primaryAction = null;
function renderControls() {
  const ctl = $('#controls');
  ctl.replaceChildren();
  primaryAction = null;
  const clip = S.clip;
  const btn = (label, fn, opts = {}) => {
    const b = h('button', { class: `btn${opts.primary ? ' primary' : ''}${opts.danger ? ' danger' : ''}`, onclick: fn, disabled: !!opts.disabled }, label);
    if (opts.primary && !opts.disabled) primaryAction = fn;
    ctl.append(b);
  };
  const last = S.clipIndex + 1 >= S.clipCount;
  if (S.autoAt) {
    ctl.append(h('div', { class: 'auto-chip' }, `${S.autoLabel} in `, h('b', { 'data-count': '1' }, autoLeft()), 's'),
      h('button', { class: 'btn', onclick: () => post('hold') }, 'Hold'));
  }
  switch (S.phase) {
    case 'lobby': btn(S.clipCount ? 'Deal them in  →' : 'No clips in clips.json', () => post('start'), { primary: true, disabled: !S.clipCount }); break;
    case 'intro':
      btn(S.autoAt ? '▶  Play now' : '▶  Play clip', () => post('play'), { primary: true, disabled: !srcFor(clip) });
      btn('Open bets without video', () => post('open-bets'));
      btn('Skip clip', () => post('next'));
      break;
    case 'playing':
      btn('Freeze here & open bets', () => { video.pause(); stopWatching(); post('open-bets'); });
      btn('Restart clip', () => { lastPhaseKey = ''; render(); });
      break;
    case 'betting': btn('Close bets', () => post('close-bets'), { primary: true }); break;
    case 'closed': btn(S.autoAt ? 'Reveal now  ▶' : 'Reveal  ▶', () => post('reveal'), { primary: true }); break;
    case 'revealing': btn('Skip to the result', () => { video.pause(); stopWatching(); post('revealed'); }); break;
    case 'judging': {
      const todo = S.players.filter(p => p.bet && p.bet.answer && p.judged === undefined).length;
      btn(todo ? `Pay out (${todo} unjudged = wrong)` : (S.autoAt ? 'Pay out now' : 'Pay out'), () => post('settle'), { primary: true, disabled: S.aiStatus === 'thinking' });
      break;
    }
    case 'results':
      btn('Chip count', () => post('leaderboard'), { primary: true });
      btn('Undo payout', () => post('undo'), { disabled: !S.canUndo });
      break;
    case 'leaderboard':
      btn(last ? 'Finish & crown the winner' : 'Next clip  →', () => post(last ? 'finish' : 'next'), { primary: true });
      if (!last) btn('Finish game now', () => post('finish'));
      break;
    case 'finished':
      btn('New game, same players', () => post('new-game', { keepPlayers: true }), { primary: true });
      btn('Back to the lobby', () => post('lobby'));
      break;
  }
}

// ------------------------------------------------------------------ dealer drawer
function armed(key, label, fn) {
  return h('button', { class: 'btn small danger', onclick: () => {
    if (confirmArm[key]) { delete confirmArm[key]; fn(); } else { confirmArm[key] = true; setTimeout(() => { delete confirmArm[key]; if (drawerOpen) renderDrawer(); }, 3000); renderDrawer(); }
  } }, confirmArm[key] ? 'Sure?' : label);
}
function renderDrawer() {
  const d = $('#drawer');
  d.replaceChildren(
    h('div', { style: 'display:flex; justify-content:space-between; align-items:center' },
      h('h3', { style: 'margin:0' }, 'Dealer settings'), h('button', { class: 'icon-btn', onclick: toggleDrawer }, '✕')),
    h('h3', {}, 'Clips'),
    S.clips.map((c, i) => h('div', { class: 'row' },
      h('span', { class: 'grow' }, `${i + 1}. ${c.id}`, c.finale ? ' · finale' : '', ' · ', c.type === 'choice' ? 'buttons' : 'typed'),
      h('span', { style: `color:${c.available || dropped[c.id] || localFor(c) ? 'var(--green)' : 'var(--red-2)'}` }, localFor(c) || dropped[c.id] ? 'on this laptop' : c.available ? 'on server' : 'no file'),
      h('button', { class: 'btn small', onclick: () => post('goto', { index: i }) }, i === S.clipIndex ? 'Restart' : 'Go'))),
    h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Videos play from a folder on this laptop'), h('button', { class: 'btn small', onclick: pickFolder }, 'Load clips folder')),
    h('h3', {}, 'Players'),
    S.players.length ? S.players.map(p => h('div', { class: 'row' },
      h('span', { class: 'grow' }, p.name, ' · ', fmt(p.chips)),
      h('button', { class: 'btn small', onclick: () => post('adjust', { pid: p.id, delta: -10 }) }, '−10'),
      h('button', { class: 'btn small', onclick: () => post('adjust', { pid: p.id, delta: 10 }) }, '+10'),
      armed('kick' + p.id, 'Kick', () => post('kick', { pid: p.id })))) : h('div', { class: 'row' }, 'Nobody yet'),
    h('h3', {}, 'Game'),
    h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Show the join code again'), h('button', { class: 'btn small', onclick: () => post('lobby') }, 'Lobby')),
    h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Restart, same players, chips reset'), armed('ng1', 'Restart', () => post('new-game', { keepPlayers: true }))),
    h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Wipe everything, players too'), armed('ng0', 'Wipe', () => post('new-game', { keepPlayers: false }))),
    h('div', { class: 'row', style: 'color:var(--muted); font-size:13px' }, 'Rules live in config.json, clips in clips.json.'));
}
function toggleDrawer() { drawerOpen = !drawerOpen; $('#drawer').classList.toggle('open', drawerOpen); if (drawerOpen) renderDrawer(); }
$('#gear').addEventListener('click', toggleDrawer);

document.addEventListener('keydown', (e) => {
  if (e.target && /input|textarea/i.test(e.target.tagName)) return;
  if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (primaryAction) primaryAction(); }
  else if (e.key === 'f' || e.key === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
  else if (e.key === 's' || e.key === 'S') toggleDrawer();
  else if (e.key === 'Escape' && drawerOpen) toggleDrawer();
});

// ------------------------------------------------------------------ a little snow
(function snow() {
  const cv = $('#snow'); const ctx = cv.getContext('2d');
  let flakes = [];
  const size = () => { cv.width = innerWidth; cv.height = innerHeight; flakes = Array.from({ length: 70 }, () => ({ x: Math.random() * cv.width, y: Math.random() * cv.height, r: Math.random() * 2 + 0.6, v: Math.random() * 0.5 + 0.2, d: Math.random() * 1.2 })); };
  size(); addEventListener('resize', size);
  (function loop() {
    ctx.clearRect(0, 0, cv.width, cv.height); ctx.fillStyle = 'rgba(255,255,255,.35)';
    for (const f of flakes) { f.y += f.v; f.x += Math.sin(f.y / 50 + f.d) * 0.3; if (f.y > cv.height) { f.y = -4; f.x = Math.random() * cv.width; } ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill(); }
    requestAnimationFrame(loop);
  })();
})();

connect();
