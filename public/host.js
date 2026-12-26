/* Away in a Wager — the telly. The server runs the game; this draws it. */
'use strict';
const KEY = new URLSearchParams(location.search).get('key') || '';
const $ = (s) => document.querySelector(s);
const LETTERS = 'ABCDEF';
const CHIP_COLOURS = ['#d61f3c', '#2a63d4', '#e08a00', '#8a3fd1', '#0e8a5a', '#1c1210', '#d63a8a', '#0c7f94', '#b04a16', '#5b6b1f', '#5a5a72', '#7c1030'];
const IS_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const frame = $('#frame'); const side = $('#side'); const content = $('#content');

let S = null;                 // latest state from the server
let clockOffset = 0;          // serverNow - Date.now()
let drawerOpen = false, qrIndex = 0;
let restoreOffer = null, backupChecked = false, lastBootId = null, firstBuild = null, updateNoticed = false;
const dropped = {};           // clipId -> object URL for a file dragged onto the screen
const localFiles = {};        // lower-case file name -> object URL, from the clips folder
const confirmArm = {};

const fmt = (n) => Number(n || 0).toLocaleString('en-GB');
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + fmt(Math.abs(n));
const colourOf = (pid) => CHIP_COLOURS[Math.max(0, S.players.findIndex(p => p.id === pid)) % CHIP_COLOURS.length];
const pName = (pid) => (S.players.find(x => x.id === pid) || { name: '?' }).name;
const now = () => Date.now() + clockOffset;

// ------------------------------------------------------------------ talking to the server
function connect() {
  const es = new EventSource('/events?role=host' + (KEY ? '&key=' + encodeURIComponent(KEY) : ''));
  es.addEventListener('state', (e) => { $('#conn').classList.remove('show'); receive(JSON.parse(e.data)); });
  es.onerror = async () => {
    $('#conn').classList.add('show');
    try { // a locked telly sends you back to the dealer's entrance
      const r = await fetch('/api/state?role=host' + (KEY ? '&key=' + encodeURIComponent(KEY) : ''));
      if (r.status === 403) location.href = '/host';
    } catch (e) { /* server's down; EventSource keeps trying */ }
  };
}
function receive(next) {
  if (!firstBuild) firstBuild = next.build;
  else if (next.build && next.build !== firstBuild && !updateNoticed) { updateNoticed = true; toast('The game\'s been updated. Refresh this page when there\'s a gap.'); }
  clockOffset = next.serverNow - Date.now();
  const prev = S; S = next;
  Sound.voice.key = KEY; Sound.voice.available = next.voAvailable; Scenes.videos(next.sceneVideos);
  handleBackup();
  const kind = wipeFor(prev, next);
  if (kind) { Theatre.wipe(kind, () => { render(); }); Sound.play(kind === 'slab' ? 'scamper' : kind === 'curtain' ? 'curtain' : kind === 'cards' ? 'flip' : 'wipe', { v: 0.7 }); }
  else if (!Theatre.covering) render(); // mid-wipe, the newest state gets drawn when it's covered
  direct(prev, next, !!kind);
}
async function post(action, body) {
  try {
    const r = await fetch('/api/host/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Host-Key': KEY }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) toast(j.error || 'That didn\'t work', true);
    return r.ok ? (j || true) : false;
  } catch (e) { toast('Lost the server. Trying again…', true); return false; }
}
setInterval(() => { fetch('/api/ping', { method: 'POST', headers: { 'X-Host-Key': KEY } }).catch(() => {}); }, 60000); // stops the free server nodding off
function toast(msg, bad) { document.querySelectorAll('.toast').forEach(t => t.remove()); const t = h('div', { class: `toast${bad ? ' bad' : ''}` }, msg); document.body.append(t); setTimeout(() => t.remove(), 4200); }

// this laptop keeps a copy of the game, so a server restart can't wipe anyone's chips
function handleBackup() {
  let saved = null; try { saved = JSON.parse(localStorage.getItem('aiaw-backup') || 'null'); } catch (e) { saved = null; }
  if (S.bootId !== lastBootId) { lastBootId = S.bootId; backupChecked = false; }
  if (!backupChecked) {
    backupChecked = true;
    const empty = Object.keys(S.backup.players).length === 0;
    if (empty && saved && saved.game && Object.keys(saved.game.players || {}).length && Date.now() - (saved.savedAt || 0) < 12 * 3600e3) restoreOffer = saved;
  }
  if (restoreOffer) return;
  try { localStorage.setItem('aiaw-backup', JSON.stringify({ savedAt: Date.now(), game: S.backup })); } catch (e) { /* storage off */ }
}

// ------------------------------------------------------------------ the clips folder
// Reddit clips play straight off this laptop. The browser remembers the folder, so after a refresh it loads itself (or takes one tap).
const db = (mode, fn) => new Promise((res, rej) => { const o = indexedDB.open('aiaw', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => rej(o.error); o.onsuccess = () => { const q = fn(o.result.transaction('kv', mode).objectStore('kv')); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }; });
let savedDir = null;
function addFile(name, file) { const k = name.toLowerCase(); if (!/\.(mp4|webm|mov|m4v)$/.test(k)) return 0; if (localFiles[k]) URL.revokeObjectURL(localFiles[k]); localFiles[k] = URL.createObjectURL(file); return 1; }
async function readDir(dir, depth = 0) { let n = 0; for await (const [name, hd] of dir.entries()) { if (hd.kind === 'file') { if (/\.(mp4|webm|mov|m4v)$/i.test(name)) n += addFile(name, await hd.getFile()); } else if (depth < 1) n += await readDir(hd, depth + 1); } return n; }
function folderDone(n, quiet) {
  const need = S ? S.clips.filter(c => c.kind === 'clip' && !c.yt) : []; const have = need.filter(c => srcFor(c)).length;
  if (!n) { if (!quiet) toast('No videos in that folder', true); return; }
  toast(have >= need.length ? `Clips loaded. All ${need.length} ready to go` : `Loaded ${n} videos. ${need.length - have} still missing`); lastFrameKey = ''; if (S) render();
}
async function pickFolder(fresh) {
  if (window.showDirectoryPicker) {
    try {
      let dir = fresh === true ? null : savedDir;
      if (dir && (await dir.requestPermission({ mode: 'read' })) !== 'granted') dir = null;
      if (!dir) dir = await showDirectoryPicker({ id: 'aiaw-clips', mode: 'read' });
      savedDir = dir; db('readwrite', s => s.put(dir, 'clips')).catch(() => {});
      return folderDone(await readDir(dir));
    } catch (e) { if (e.name === 'AbortError') return; if (e.name === 'NotFoundError') { savedDir = null; return pickFolder(true); } }
  }
  folderInput.click();
}
const folderInput = h('input', { type: 'file', multiple: true, webkitdirectory: true, class: 'hide' }); document.body.append(folderInput);
folderInput.addEventListener('change', () => { let n = 0; for (const f of folderInput.files) n += addFile(f.name, f); folderInput.value = ''; folderDone(n); });
(async () => { try { savedDir = await db('readonly', s => s.get('clips')) || null; if (savedDir && (await savedDir.queryPermission({ mode: 'read' })) === 'granted') folderDone(await readDir(savedDir), true); } catch (e) { savedDir = null; } })();

function localFor(clip) {
  const want = String(clip.file || '').toLowerCase(); if (want && localFiles[want]) return localFiles[want];
  const id = String(clip.id).toLowerCase(); const k = Object.keys(localFiles).find(n => ['.', ' ', '_'].some(x => n.startsWith(id + x))); return k ? localFiles[k] : null;
}
function srcFor(clip) {
  if (!clip || (clip.kind !== 'clip' && !clip.yt)) return null;
  if (dropped[clip.id]) return dropped[clip.id];
  if (clip.yt) return Player.broken[clip.yt] ? localFor(clip) : 'yt:' + clip.yt;
  return localFor(clip) || (clip.available ? clip.url || '/clips/' + encodeURIComponent(clip.file) : null);
}
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drop-hot'); });
addEventListener('dragleave', () => document.body.classList.remove('drop-hot'));
addEventListener('drop', (e) => { // drop a video anywhere to use it for the clip on screen
  e.preventDefault(); document.body.classList.remove('drop-hot'); const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (!f || !S || !S.clip || S.clip.kind !== 'clip') return; if (!/\.(mp4|webm|mov|m4v)$/i.test(f.name)) return toast('That\'s not a video file', true);
  dropped[S.clip.id] = URL.createObjectURL(f); lastFrameKey = ''; render();
});

const isFilm = (c) => !!c && (c.kind === 'clip' || (c.kind === 'race' && !!c.yt)); // anything that plays on the clip's screen
// ------------------------------------------------------------------ the clip's screen: lights down to play it, then dock it beside the bets
let frameState = 'away', lastFrameKey = '', runToken = 0;
function setFrame(state) {
  frameState = state; frame.classList.toggle('away', state === 'away'); frame.classList.toggle('dock', state === 'dock');
  document.body.classList.toggle('cinema', state === 'cinema'); layoutFrame();
}
function layoutFrame() {
  const clip = S && S.clip; if (!isFilm(clip)) return;
  const ar = clip.aspect && Player.isYt(srcFor(clip)) ? clip.aspect : Player.aspect() || clip.aspect || 16 / 9; const u = Math.min(innerWidth / 100, innerHeight / 56.25);
  let H = innerHeight * 0.93, W = H * ar; if (W > innerWidth * 0.95) { W = innerWidth * 0.95; H = W / ar; }
  frame.style.width = W + 'px'; frame.style.height = H + 'px';
  const box = $('#screen').getBoundingClientRect(); const tall = ar < 1;
  const dh = tall ? box.height * 0.93 : Math.min(box.height * 0.8, 47 * u / ar); const dw = dh * ar; const gap = 4.4 * u; const pw = Math.min(tall ? 54 * u : 42 * u, innerWidth - dw - gap - 5 * u);
  const x0 = (innerWidth - dw - gap - pw) / 2;
  Object.assign(side.style, { left: x0 + dw + gap + 'px', width: pw + 'px', top: box.top + 'px', height: box.height + 'px' });
  frame.style.transform = frameState === 'dock' ? `translate(-50%,-50%) translate(${x0 + dw / 2 - innerWidth / 2}px, ${box.top + box.height / 2 - innerHeight / 2}px) scale(${dh / H})` : 'translate(-50%,-50%)';
}
addEventListener('resize', layoutFrame); Player.video.addEventListener('loadedmetadata', layoutFrame);
const loud = () => (Sound.vol.muted ? 0 : Sound.vol.clips);

let clipFx = null; // our own noise over a silent clip
async function enterPhase() {
  const clip = S.clip; const token = ++runToken; Player.stopWatching(); hideResume(); if (clipFx) { clipFx.stop(1.2); clipFx = null; }
  if (!isFilm(clip)) { Player.pause(); if (frameState !== 'away') setFrame('away'); return; }
  if (clip.kind === 'race') return raceFilm(clip, token);
  const src = srcFor(clip); const pause = clip.pause ?? null; const phase = S.phase; const live = () => token === runToken;
  if (!src && clip.yt && Player.broken[clip.yt] && ['intro', 'playing'].includes(phase)) { // it died while the title card was up, so nobody's waiting on it yet
    setFrame('away'); toast('That clip\'s been taken off YouTube. Skipping it.', true); setTimeout(() => { if (live()) post('next'); }, 1800); return;
  }
  if (!src) { setFrame('away'); if (phase === 'playing') post('open-bets'); if (phase === 'revealing') post('revealed'); return; }
  const parked = ['betting', 'closed'].includes(phase) && pause !== null;
  Player.load(src, parked ? pause : clip.in || 0, clip.len);
  if (clip.sound) Sound.load(clip.sound.name);
  if (phase === 'intro') { Player.pause(); setFrame('away'); if (Player.mode === 'file') await Player.seek(clip.in || 0); return; }
  if (phase === 'playing') {
    await Player.seek(clip.in || 0); if (!live()) return;
    const ok = await Player.play(loud()); if (!live()) return;
    if (!ok) { if (!Player.broken[clip.yt]) showResume(); return; }
    setFrame('cinema');
    const t0 = performance.now(); while (live() && pause !== null && Player.time() > pause + 0.1 && performance.now() - t0 < 1500) await new Promise(r => setTimeout(r, 30));
    if (live()) Player.watchUntil(pause, () => { if (S.phase === 'playing' && live()) { Sound.play('freeze', { v: 0.9 }); post('open-bets'); } });
    return;
  }
  if (phase === 'betting' || phase === 'closed') { Player.pause(); if (pause !== null && Math.abs(Player.time() - pause) > 0.35 && Player.status().ytWarm !== true) await Player.seek(pause); if (live()) setFrame('dock'); return; }
  if (phase === 'revealing') {
    if (pause !== null && (Player.time() < pause - 0.35 || Player.time() > pause + 0.6)) await Player.seek(pause); if (!live()) return;
    setFrame('cinema'); const ok = await Player.play(loud()); if (!live()) return;
    if (!ok) { showResume(); return; }
    Player.watchUntil(clip.out ?? null, () => { if (S.phase === 'revealing' && live()) post('revealed'); });
    if (clip.sound) (function due() { if (!live()) return; const t = Player.time(); if (Player.advert || t < clip.sound.at) return setTimeout(due, 25); if (!Sound.vol.muted) clipFx = Sound.cue(clip.sound.name, { bus: 'fx', late: Math.max(0, t - clip.sound.at) }); })();
    return;
  }
  Player.pause(); setFrame('away');
}
// the real race: buffer it while everyone's betting, roll it once they're in, then the result
async function raceFilm(clip, token) {
  const src = srcFor(clip); const live = () => token === runToken; if (['round', 'betting'].includes(S.phase)) { if (src) Player.load(src, clip.in || 0, clip.len); if (frameState !== 'away') setFrame('away'); return; }
  if (S.phase !== 'racing') { Player.pause(); setFrame('away'); return; }
  if (!src) { toast('The footage won\'t load, so here\'s how it finished', true); setTimeout(() => { if (live()) post('race-result'); }, 2500); return; }
  Player.load(src, clip.in || 0, clip.len); await Player.seek(clip.in || 0); if (!live()) return; const ok = await Player.play(loud()); if (!live()) return; if (!ok) { if (Player.broken[clip.yt]) post('race-result'); else showResume(); return; }
  setFrame('cinema'); Player.watchUntil(clip.out ?? null, () => { if (S.phase === 'racing' && live()) post('race-result'); });
}
// an advert, or YouTube having a think: show the whole player and let the dealer click it
Player.onAdvert((on) => { document.body.classList.toggle('advert', on); let n = $('#adnote'); if (on && !n) { n = h('div', { id: 'adnote' }, Player.duration() && S.clip && S.clip.len && Math.abs(Player.duration() - S.clip.len) > 2 ? 'YouTube\'s put an advert on. Click Skip when it lets you.' : 'YouTube\'s having a think. Give the video a click if it\'s stuck.'); document.body.append(n); } else if (!on && n) n.remove(); });
function showResume() { hideResume(); document.body.append(h('button', { class: 'btn primary resume', id: 'resume', onclick: () => { Sound.unlock(); lastFrameKey = ''; render(); } }, 'Roll the clip')); }
function hideResume() { const r = $('#resume'); if (r) r.remove(); }
Player.onBroken((id, why) => {
  if (!S || !S.clip || S.clip.yt !== id) return; const at = S.clipIndex;
  if (typeof why === 'number') { toast(S.clip.kind === 'race' ? 'That race has been taken off YouTube. You\'ll get the result, not the film.' : 'That clip\'s been taken off YouTube. Skipping it.', true); setTimeout(() => { if (S.clipIndex === at && ['intro', 'playing'].includes(S.phase)) post('next'); else if (S.clipIndex === at && S.phase === 'racing') post('race-result'); }, 2600); } // gone for good
  else { delete Player.broken[id]; post('hold'); toast('YouTube isn\'t loading. Check the internet, then press the gold button.', true); lastFrameKey = ''; }
});

// ------------------------------------------------------------------ the director: which wipe, which sound, who talks when
function wipeFor(prev, next) { const k = wipeKind(prev, next); return k && next.theme === 'cheese' ? 'slab' : k; }
function wipeKind(prev, next) {
  if (!prev) return null; const moved = prev.clipIndex !== next.clipIndex || prev.show !== next.show;
  if (prev.phase === next.phase && !moved) return null; const c = next.clip;
  if (next.phase === 'round') return c && c.interlude ? 'cards' : 'curtain';
  if (next.phase === 'finished' || next.phase === 'lobby') return 'curtain';
  if (next.phase === 'intro' && prev.phase !== 'betting') return 'gift';
  if (prev.phase === 'revealing' || (prev.phase === 'racing' && next.phase === 'results')) return 'gift';
  if (next.phase === 'selfie-judging') return 'gift';
  if (next.phase === 'betting' && c && c.kind === 'blackjack') return prev.phase === 'round' ? null : 'cards';
  if (next.phase === 'betting' && moved && prev.phase !== 'round') return 'gift'; // next question, next picture
  return null;
}
const TUNE = { lobby: 'lobby', finished: 'lobby', intro: 'bed', betting: 'bed', asking: 'bed', judging: 'bed', results: 'bed', leaderboard: 'bed', snapping: 'bed', 'selfie-judging': 'bed', 'bj-play': 'bed', 'bj-dealer': 'bed', spinning: 'bed', 'hl-pick': 'bed', 'hl-flip': 'bed' }; // no tune for the care package: the trombone's got it
const lastSceneFor = { lobby: 'lobby', leaderboard: 'velvet', finished: 'velvet', care: 'cinema' };
function sceneFor(s) { if (s.theme === 'cheese') { const g = s.clip && s.segments[s.clip.seg]; return lastSceneFor[s.phase] ? 'gold' : (g && g.scene) || 'gold'; } if (lastSceneFor[s.phase]) return lastSceneFor[s.phase]; const seg = s.clip && s.segments[s.clip.seg]; return (seg && seg.scene) || 'lobby'; }

const tuneFor = (s) => (TUNE[s.phase] && s.theme === 'cheese' ? 'cheese' : TUNE[s.phase] || null);
function direct(prev, next, wiped) {
  const c = next.clip; const P = next.phase; const seg = c && next.segments[c.seg]; const fresh = !prev || prev.phase !== P || prev.clipIndex !== next.clipIndex;
  const lag = wiped ? 650 : 0; const count = (s, k) => s.players.filter(p => p[k]).length;
  if (prev) { // little noises as people do things
    if (next.players.length > prev.players.length) Sound.play(next.theme === 'cheese' ? 'squeak' : 'join', { v: 0.7 });
    if (!fresh && P === 'betting' && count(next, 'locked') > count(prev, 'locked')) Sound.play('chip', { rate: 0.94 + Math.random() * 0.14 });
    if (!fresh && P === 'asking' && count(next, 'answered') > count(prev, 'answered')) Sound.play('chip', { rate: 1.15 });
    if (!fresh && P === 'snapping' && next.selfiesIn > prev.selfiesIn) { Sound.play('shutter'); if (next.theme === 'cheese') Sound.play('squeak2', { when: 0.18, v: 0.7, rate: 0.9 + Math.random() * 0.3 }); }
  }
  if (!fresh) return;
  Sound.music(tuneFor(next));
  if (!prev) return; // just opened the page: no fanfare for things that already happened
  const V = (t, d = 0) => Sound.say(t, { delay: d + lag });
  if (P === 'round') {
    if (seg.interlude) { Sound.play('ministing', { when: 0.7 }); Sound.play('card', { when: 1.15 }); Sound.play('card', { when: 1.4 }); }
    else { if (seg.scene === 'race') { Sound.load('music_race'); Sound.load('race_crowd'); } Sound.play('sting', { when: 0.75, v: 0.9 }); if (seg.scene === 'fire') Sound.play('match', { when: 1.55, v: 0.8 }); if (seg.scene === 'booth') Sound.play('shutter', { when: 1.6 }); }
    return V(Lines.round(seg), seg.interlude ? 500 : 1100);
  }
  if (next.theme === 'cheese' && Say.direct(next, V, lag)) return;
  if (P === 'intro') return V(c.kind === 'quiz' ? Lines.subject(c) : c.kind === 'selfie' ? Lines.prompt(c) : Lines.clipIntro(c), 150);
  if (P === 'playing' || P === 'revealing') return Sound.hush();
  if (P === 'betting') { Sound.play('bell', { v: 0.6, when: c.kind === 'clip' ? 0.35 : 0 }); const say = { clip: [Lines.clipBets, 900], blackjack: [Lines.bjBets, 300], hilo: [Lines.bjBets, 300], race: [Lines.raceBets, 500], roulette: [Lines.rlBets, 400], quiz: [Lines.subject, 200], blur: [Lines.blurry, 200] }[c.kind]; if (say) V(say[0](c), say[1]); return; }
  if (P === 'asking') { Sound.play('ministing', { v: 0.6 }); return V(c.kind === 'blur' ? tidyQ(c) : Lines.question(c), 350); }
  if (P === 'closed') { Sound.play('closed', { v: 0.8 }); return c.kind === 'clip' ? V(Lines.noMore(c), 100) : Sound.hush(); }
  if (P === 'racing') { if (c.yt) Sound.hush(); return; } // the course runs its own sound, on the race clock. Real footage brings its own
  if (P === 'spinning') return V(Lines.rlSpin(), 100); // Roulette calls the numbers itself
  if (P === 'hl-pick') { if (next.hl && next.hl.cards.length === 1) V(Lines.hlCall(), 500); return; }
  if (P === 'hl-flip') { const x = next.hl && next.hl.hands; if (x) Sound.play(x.some(q => q.pick && q.status === 'out') ? 'wrong' : 'right', { when: 0.55, v: 0.7 }); return; }
  if (P === 'snapping') { Sound.play('shutter'); return V(Lines.cameras(), 200); }
  if (P === 'selfie-judging') return V(Lines.faces(), 200);
  if (P === 'results' && next.lastResult) {
    const R = next.lastResult; if (R.kind === 'selfie') return; const up = R.rows.some(r => r.delta > 0); const w = lag / 1000;
    Sound.play(up ? 'right' : 'wrong', { when: w, v: 0.8 }); Sound.play(up ? 'chips_pay' : R.rows.some(r => r.delta < 0) ? 'bank' : 'chip', { when: w + 0.55, v: 0.8 });
    setTimeout(() => R.rows.forEach(r => r.delta && Theatre.flyChips(document.querySelector(`.seat[data-pid="${r.pid}"]`), r.delta, colourOf(r.pid), r.delta > 0)), lag);
    if (R.kind === 'race') { const w1 = R.rows.filter(x => x.delta > 0); if (w1.length) { setTimeout(() => Theatre.confetti(), lag + 200); return V(`${w1.map(x => x.name).join(' and ')} had it! Plus ${w1[0].delta} chips.`, 300); } return V(Lines.raceNobody(), 300); }
    if (['roulette', 'hilo'].includes(R.kind)) { const top = R.rows[0]; if (top && top.delta >= 40) setTimeout(() => Theatre.confetti(), lag + 200); return V(top && top.delta > 0 ? `${top.name} takes ${top.delta}.` : Lines.house(), 300); }
    if (R.kind === 'blur') { const top = R.rows.filter(r => r.delta > 0).sort((a, b) => a.at - b.at)[0]; return V([Lines.reveal(c), top ? `${top.name} got there first.` : Lines.bank(c.id)], 250); }
    if (R.kind === 'blackjack') return V(/bust/i.test(R.correctText) ? Lines.dealerBust() : R.rows.length && R.rows.every(r => r.delta < 0) ? Lines.house() : null, 300);
    const tail = !R.rows.length ? null : R.right === 0 ? Lines.bank(c.id) : R.wrong === 0 && R.rows.length > 1 ? Lines.easy(c.id) : c.kind === 'quiz' ? Lines.fact(c) : null;
    return V([c.kind === 'quiz' ? Lines.quizAnswer(c) : prev.phase === 'judging' ? null : Lines.clipAnswer(c), tail], 250);
  }
  if (P === 'judging') return V(Lines.clipAnswer(c), 250);
  if (P === 'care' && next.care) return Care.direct(next.care, V);
  if (P === 'leaderboard') { Sound.play('ministing', { v: 0.5 }); const lead = next.lastResult && (next.lastResult.highlights || []).find(x => x.kind === 'lead' || x.kind === 'bust'); return lead ? V(lead.text + '.', 900) : null; }
  if (P === 'finished') {
    const top = next.players.slice().sort((a, b) => b.chips - a.chips)[0]; if (!top) return;
    Sound.play('drumroll', { when: 0.7 }); Sound.play('fanfare', { when: 2.9 }); setTimeout(() => { Theatre.confetti(160); setTimeout(() => Theatre.confetti(120), 1700); }, 2900);
    if (next.theme === 'cheese') return V(`${top.name} is the big cheese! With ${top.chips} cheeses. Everybody else, back in your holes.`, 3600);
    return V(`${top.name} takes it! ${next.pot ? `${next.pot} pounds, and` : 'And'} bragging rights until next Christmas.`, 3600);
  }
  if (P === 'lobby') Sound.hush();
}
Sound.voice.onLength = (secs) => { // still talking when the countdown runs out? hold it back a touch
  if (!S || !S.autoAt || !['round', 'intro', 'results', 'leaderboard', 'care'].includes(S.phase)) return;
  if (secs + 0.5 > (S.autoAt - now()) / 1000) post('extend', { seconds: secs + 0.5, phase: S.phase });
};
const tidyQ = (c) => c.question;
let voMoan = 0; Sound.voice.onError = (m) => { if (Date.now() - voMoan > 60000) { voMoan = Date.now(); toast(`Voiceover: ${m}`, true); } };
let welcomed = false;
function welcome() { if (welcomed || !S) return; welcomed = true; Sound.music(tuneFor(S)); if (S.phase === 'lobby') setTimeout(() => { if (S.phase === 'lobby') Sound.say(S.theme === 'cheese' ? Lines.welcomeCheese() : Lines.lobby()); }, 500); }
['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, welcome, { once: true }));

// ------------------------------------------------------------------ drawing
let viewKey = '';
function show(key, build) { // only rebuild (and re-animate) when it's actually a different screen
  const isNew = key !== viewKey; viewKey = key; content.classList.toggle('pop', isNew); content.replaceChildren(...[build()].flat().filter(Boolean)); if (isNew) content.scrollTop = 0;
}
function render() {
  if (!S) return; const clip = S.clip; const P = S.phase; Say.dress(S);
  document.body.dataset.phase = P; const sc = sceneFor(S); const cheese = S.theme === 'cheese'; if (cheese) document.body.dataset.scene = sc; else if (sc === 'race') document.body.dataset.scene = 'race'; else { if (document.body.dataset.scene !== Scenes.name) document.body.dataset.scene = Scenes.name || 'lobby'; Scenes.set(sc); } const footage = sc === 'race' && !!clip && !!clip.yt; document.body.classList.toggle('footage', footage); if (footage) Scenes.set('fire'); Course.sync(sc === 'race' && !footage); RealRace.mounts();
  $('.pot span').textContent = cheese ? (P === 'lobby' ? '' : 'Photo') : 'In the pot'; $('#pot').textContent = cheese ? (P === 'lobby' ? `${S.clipCount} photos` : `${Math.min(S.clipIndex + 1, S.clipCount)} of ${S.clipCount}`) : '£' + fmt(S.pot);
  const where = $('#where');
  if (P === 'lobby') where.replaceChildren(cheese ? '' : S.shows.length > 1 ? S.shows[S.show] : 'Doors open'); else if (P === 'finished') where.replaceChildren(cheese ? 'That\'s a wrap' : 'Cashing out');
  else where.replaceChildren(clip ? clip.round : '', clip && !clip.interlude && P !== 'round' && clip.of > 1 ? h('span', {}, `${clip.n} of ${clip.of}`) : '');
  renderPodium();
  const frameKey = `${P}|${S.show}|${S.clipIndex}|${srcFor(clip) || ''}`; if (frameKey !== lastFrameKey) { lastFrameKey = frameKey; enterPhase(); }
  Scenes.pause(document.body.classList.contains('cinema') || (sc === 'race' && !footage) || cheese);
  const bets = clip && clip.kind === 'clip' && (P === 'betting' || P === 'closed');
  if (bets) { content.replaceChildren(); viewKey = ''; renderSide(); } else { side.replaceChildren(); sideKey = ''; renderContent(); }
  renderControls(); if (drawerOpen) renderDrawer();
}
new MutationObserver(() => Scenes.pause(document.body.classList.contains('cinema') || (document.body.dataset.scene === 'race' && !document.body.classList.contains('footage')) || document.body.dataset.theme === 'cheese')).observe(document.body, { attributes: true, attributeFilter: ['class'] });

// ---- the players
const seats = {}; const shown = {};
function status(p) {
  const P = S.phase; const c = S.clip; const kind = c && c.kind;
  if (P === 'care' && S.care) return S.care.gifts.some(g => g.pid === p.id) ? [`Gets ${fmt(S.care.amount)}`, true] : ['Laughing'];
  if (P === 'bj-play' || P === 'bj-dealer') { const x = S.bj && S.bj.hands.find(q => q.pid === p.id); return !x ? ['Sitting out'] : x.status === 'playing' ? ['Thinking…'] : [x.status === 'bust' ? 'Bust' : x.status === 'blackjack' ? 'Blackjack!' : `Stands on ${x.total}`, true]; }
  if (P === 'spinning') { const n = (S.rl && S.rl.hits[p.id]) || 0; return p.bet ? [n ? `${n} hit${n > 1 ? 's' : ''}!` : `${fmt(p.bet.amount)} on it`, n > 0] : ['Sitting out']; }
  if (P === 'hl-pick' || P === 'hl-flip') { const x = S.hl && S.hl.hands.find(q => q.pid === p.id); return !x ? ['Sitting out'] : x.status === 'in' ? (P === 'hl-pick' ? (x.called ? ['Called it', true] : ['Thinking…']) : ['Still in', true]) : [x.status === 'out' ? 'Out' : x.worth ? `Took +${fmt(x.worth)}` : 'Out of it', x.status !== 'out']; }
  if (P === 'racing' && p.bet && c.yt) return [`On ${c.runners[p.bet.answer].name}`];
  if (P === 'betting' && kind === 'race' && p.locked) return [c.yt ? `${fmt(p.bet.amount)} on No. ${c.runners[p.bet.answer].no}` : `${fmt(p.bet.amount)} on ${c.runners[p.bet.answer].name}`, true];
  if (P === 'betting' && p.chips > 0) return p.locked ? [['blackjack', 'quiz', 'hilo', 'blur'].includes(kind) ? (p.bet && p.bet.sitout ? 'Sitting out' : `In for ${fmt(p.bet.amount)}`) : 'Locked in', true] : ['Thinking…'];
  if (P === 'asking') return p.answered ? ['Answered', true] : p.bet ? [`${fmt(p.bet.amount)} on it`] : ['Sitting out'];
  if (P === 'snapping') return p.snapped ? ['Photo in', true] : [c && c.mode === 'hunt' ? 'Hunting…' : 'Posing…'];
  if (['closed', 'judging'].includes(P) && p.bet) return [`${fmt(p.bet.amount)} on it`];
  if (P === 'results' && S.lastResult) { const r = S.lastResult.rows.find(x => x.pid === p.id); if (r && r.delta) return [signed(r.delta), false, r.delta > 0 ? 'up' : 'down']; }
  if (p.chips <= 0 && S.theme !== 'cheese') return ['Out of chips']; return [p.online ? (S.theme === 'cheese' ? 'At home' : 'At the table') : 'Phone\'s asleep'];
}
function renderPodium() {
  const pod = $('#podium'); if (!S.players.length) { Object.keys(seats).forEach(k => { delete seats[k]; }); pod.replaceChildren(h('div', { class: 'empty-seats' }, S.phase === 'lobby' ? (S.theme === 'cheese' ? 'No mice in yet' : 'Nobody\'s sat down yet') : '')); return; }
  const have = new Set(S.players.map(p => p.id)); for (const id of Object.keys(seats)) if (!have.has(id)) { seats[id].remove(); delete seats[id]; delete shown[id]; } pod.querySelectorAll('.empty-seats').forEach(n => n.remove());
  S.players.forEach((p, i) => {
    let el = seats[p.id]; const c = CHIP_COLOURS[i % CHIP_COLOURS.length];
    if (!el) { el = seats[p.id] = h('div', { class: 'seat new', 'data-pid': p.id }, h('div', { class: 'chip' }), h('div', { class: 'nm' }), h('div', { class: 'ct' }), h('div', { class: 'st' })); setTimeout(() => el.classList.remove('new'), 800); }
    if (S.theme === 'cheese' && el.dataset.hole !== c) { el.dataset.hole = c; let hole = el.querySelector('.hole'); if (!hole) { hole = h('div', { class: 'hole' }); el.prepend(hole); } hole.innerHTML = Cheese.peek(c, { mouth: i % 2 ? 'smile' : 'grin' }); }
    const [text, yes, dir] = status(p); el.style.setProperty('--c', c);
    el.classList.toggle('in', !!yes); el.classList.toggle('off', !p.online); el.classList.toggle('bust', p.chips <= 0 && S.theme !== 'cheese'); el.classList.toggle('up', dir === 'up'); el.classList.toggle('down', dir === 'down');
    el.querySelector('.nm').textContent = p.name; el.style.setProperty('--fs', Math.min(1.35, 12 / Math.max(1, p.name.length)).toFixed(2)); el.querySelector('.st').textContent = text;
    let tag = el.querySelector(':scope > .shame'); if (p.peasant && !tag) { tag = Peasant.badge(S.phase === 'care' ? 'fresh' : ''); el.append(tag); } else if (!p.peasant && tag) tag.remove();
    if (pod.children[i] !== el) pod.insertBefore(el, pod.children[i] || null);
    if (!(p.id in shown)) { shown[p.id] = p.chips; el.querySelector('.ct').textContent = fmt(p.chips); }
    else if (shown[p.id] !== p.chips) { countUp(el.querySelector('.ct'), shown[p.id], p.chips, 1200, S.phase === 'care' ? 3100 : 500); shown[p.id] = p.chips; }
  });
}
function countUp(el, from, to, ms = 1100, wait = 0) {
  const run = (el._run = (el._run || 0) + 1); const t0 = performance.now() + wait;
  (function step(t) { if (el._run !== run) return; const k = Math.max(0, Math.min(1, ((t || performance.now()) - t0) / ms)); el.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); })();
}

// ---- countdowns
function timer() {
  const n = 20; const el = h('div', { class: 'timer' });
  el.innerHTML = `<svg viewBox="0 0 100 100">${Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI - Math.PI / 2; return `<circle class="b" cx="${(50 + 43 * Math.cos(a)).toFixed(1)}" cy="${(50 + 43 * Math.sin(a)).toFixed(1)}" r="4.6"/>`; }).join('')}</svg><div class="num"></div>`;
  tickTimer(el, true); return el;
}
let lastSec = null;
function tickTimer(el, silent) {
  if (!el || !S || !S.betDeadline) return; const left = Math.max(0, (S.betDeadline - now()) / 1000); const sec = Math.ceil(left);
  el.querySelector('.num').textContent = sec; el.style.setProperty('--left', (left / (S.betTotal || 45)).toFixed(4)); const lit = Math.ceil(left / (S.betTotal || 45) * 20); el.querySelectorAll('circle').forEach((b, i) => b.classList.toggle('on', i < lit)); el.classList.toggle('hurry', left <= 5.5);
  if (!silent && sec !== lastSec) { if (sec > 0 && sec <= 5) Sound.play(sec === 1 ? 'tock' : 'tick', { v: 0.9 }); lastSec = sec; }
}
const autoLeft = () => (S && S.autoAt ? Math.max(0, Math.ceil((S.autoAt - now()) / 1000)) : 0); const counter = () => h('b', { 'data-count': '1' }, autoLeft());
let lastAuto = null;
setInterval(() => {
  if (!S) return; if (S.betDeadline) tickTimer($('.timer')); if (!S.autoAt) return; const n = autoLeft();
  document.querySelectorAll('[data-count]').forEach(el => { if (el.textContent !== String(n)) el.textContent = n; }); if (S.phase === 'closed' && n !== lastAuto && n > 0 && n <= 3) Sound.play(n === 1 ? 'tock' : 'tick'); lastAuto = n;
}, 120);

const options = (clip, { mark = null, picks = null, cls = '' } = {}) => h('div', { class: `opts ${cls}` }, clip.options.map((o, i) => {
  const who = picks ? picks.filter(x => x.answer === i).map(x => x.name) : [];
  return h('div', { class: `opt${mark === null ? '' : i === mark ? ' right' : ' wrong'}` }, h('span', { class: 'L' }, LETTERS[i]), h('span', {}, o), who.length ? h('span', { class: 'who' }, who.join(', ')) : null);
}));

// ---- betting on a clip: the frozen picture on the left, this on the right
let sideKey = '';
const capOf = (c) => (/^what happens next/i.test(c.banner) ? c.caption.replace(/\s*What happens next\?$/i, '') : c.caption); // the banner's already asking
function renderSide() {
  const c = S.clip; const key = `${S.phase}|${S.clipIndex}`; side.classList.toggle('pop', key !== sideKey); sideKey = key;
  const noVideo = !srcFor(c); if (noVideo) { layoutFrame(); }
  const credit = c.yt && c.credit ? h('div', { class: 'note' }, `Clip: ${c.credit} on YouTube`) : null;
  if (S.phase === 'betting') {
    side.replaceChildren(...[h('div', { class: 'side-head' }, h('div', { class: 'shout' }, c.banner || 'What happens next?'), timer()), capOf(c) ? h('div', { class: 'cap' }, capOf(c)) : null,
      c.type === 'choice' ? options(c) : h('div', { class: 'opts' }, h('div', { class: 'opt', style: 'grid-template-columns:1fr' }, h('span', {}, 'Type your guess on your phone. The more exact, the better.'))),
      c.finale ? h('div', { class: 'note' }, h('b', { style: 'color:var(--bulb)' }, 'Last one, so all in is allowed. '), credit ? credit.textContent : '') : credit].filter(Boolean));
  } else {
    const bets = S.players.filter(p => p.bet);
    side.replaceChildren(h('div', { class: 'side-head' }, h('div', { class: 'shout' }, 'No more bets'), S.autoAt ? h('div', { class: 'count', 'data-count': '1' }, autoLeft()) : ''),
      c.type === 'choice' ? options(c, { picks: bets.map(p => ({ name: `${p.name} (${fmt(p.bet.amount)})`, answer: p.bet.answer })) })
        : h('div', { class: 'guesses' }, bets.map(p => h('div', { class: 'guess' }, h('b', {}, p.name), p.bet.answer ? h('q', {}, p.bet.answer) : h('i', {}, 'didn\'t say a word'), h('span', { class: 'st' }, fmt(p.bet.amount))))));
  }
}

function payLine(R) {
  const x = `${+R.multiplier.toFixed(2)}×`; if (!R.rows.length) return null;
  if (R.right === 0) return ['Nobody got it. ', h('b', {}, 'The bank keeps every chip.')];
  if (R.wrong === 0) return ['Everybody got it, so it only pays ', h('b', {}, `${x} your stake.`)];
  return [`${R.wrong} wrong, ${R.right} right, so it pays `, h('b', {}, `${x} your stake`), R.capped ? ' (that\'s the most it can)' : R.raw < R.multiplier ? ' (that\'s the least it can)' : ''];
}
const said = (c, a) => (a === null || a === undefined || a === '' ? 'No answer, so just the ante' : c.type === 'choice' ? `${LETTERS[a]}. ${c.options[a] || ''}` : `“${a}”`);
const selfieSrc = (pid) => `/selfie/${encodeURIComponent(pid)}.jpg?t=${encodeURIComponent(S.clip ? S.clip.id : '')}${KEY ? '&key=' + encodeURIComponent(KEY) : ''}`;
const CROWN = '<svg viewBox="0 0 120 80"><path d="M8 70L2 20L34 42L60 4L86 42L118 20L112 70Z" fill="#ffd77a" stroke="#a8691a" stroke-width="4" stroke-linejoin="round"/><circle cx="60" cy="54" r="7" fill="#c01530"/><circle cx="32" cy="58" r="5" fill="#1c9a62"/><circle cx="88" cy="58" r="5" fill="#1c9a62"/></svg>';
let gallery = []; const clearGallery = () => { gallery.forEach(clearTimeout); gallery = []; };

function renderContent() {
  const c = S.clip; const P = S.phase; const at = `${P}|${S.show}|${S.clipIndex}`; const kind = c ? c.kind : null;
  if (!viewKey.startsWith('gallery') || P !== 'gallery') clearGallery();
  if (['playing', 'revealing'].includes(P) && kind === 'clip') { // the title card stays up until pictures are moving
    if (P === 'playing') show(`clip|${S.clipIndex}`, () => clipCard(c, true)); else { content.replaceChildren(); viewKey = ''; } return;
  }
  if (P === 'lobby') return show(`lobby|${S.theme}`, S.theme === 'cheese' ? Say.lobby : lobby);
  if (P === 'round' && c) { if (viewKey === at) return; return show(at, () => (S.theme === 'cheese' ? Say : Theatre).roundCard(S.segments[c.seg])); }
  if (P === 'care' && S.care) return Care.screen(at);
  if (P === 'leaderboard') return chipCount(c, at);
  if (P === 'finished') return finale(at);
  if (kind === 'blackjack') return show(`bj|${S.clipIndex}|${P === 'betting' ? 'bet' : 'table'}`, () => blackjack(c));
  if (kind === 'race') return raceScreens(c, P, at);
  if (kind === 'roulette') return Roulette.screen(c, P, at);
  if (kind === 'hilo') return HiLo.screen(c, P, at);
  if (kind === 'blur') return Mystery.screen(c, P, at);
  if (kind === 'quiz') return quiz(c, P, at);
  if (kind === 'selfie') return selfie(c, P, at);
  if (P === 'intro') return show(`clip|${S.clipIndex}`, () => clipCard(c, false));
  if (P === 'judging') return show(at, () => judging(c));
  if (P === 'results' && S.lastResult) {
    if (viewKey === at) return; const R = S.lastResult;
    return show(at, () => h('div', { class: 'verdict' }, h('div', { class: 'answer' }, c.type === 'choice' ? `${LETTERS[R.correctIndex]}. ${R.correctText}` : R.correctText), h('p', { class: 'maths' }, payLine(R)),
      h('div', { class: 'rows' }, R.rows.map((r, i) => h('div', { class: `line ${r.correct ? 'yes' : 'no'}`, style: `animation-delay:${0.25 + i * 0.12}s` }, h('b', {}, r.name), h('div', { class: 'g' }, said(c, r.answer), r.note ? h('small', {}, r.note) : null), h('span', { class: 'st' }, `bet ${fmt(r.amount)}`), h('span', { class: `d ${r.delta > 0 ? 'plus' : 'minus'}` }, signed(r.delta)))))));
  }
  content.replaceChildren(); viewKey = '';
}

function joinTicket(title, bulbs) {
  const web = S.inCloud || !IS_LOCAL; const urls = web ? [{ url: location.origin + '/play' }] : S.join.urls; const pick = urls[qrIndex] || urls[0];
  const ticket = h('div', { class: 'ticket' }, bulbs, h('h2', {}, title));
  if (pick) {
    const q = h('div', {}); try { const qr = qrcode(0, 'M'); qr.addData(pick.url); qr.make(); q.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 1, scalable: true }); } catch (e) { q.textContent = 'Type the address below into your phone'; }
    ticket.append(q, h('div', { class: 'url' }, pick.url.replace(/^https?:\/\//, '')), h('div', { class: 'alt' }, web ? 'Works on Wi-Fi or mobile data' : 'Phones need to be on this Wi-Fi', urls.length > 1 ? [' or try ', urls.map((u, i) => i === qrIndex ? null : h('button', { onclick: () => { qrIndex = i; viewKey = ''; render(); } }, u.url.replace(/^http:\/\/|\/play$/g, '')))] : null));
  } else ticket.append(h('p', {}, 'No network found on this computer.'));
  return ticket;
}
// which game are we playing? Always there in the lobby, so nobody has to go hunting in the settings
const gamePicker = () => (S.shows.length > 1 ? h('div', { class: 'games' }, S.shows.map((n, i) => h('button', { class: `btn${i === S.show ? ' primary' : ''}`, onclick: () => i !== S.show && post('show', { index: i }) }, n))) : null);
function restoreBar() {
  const g = restoreOffer && restoreOffer.game;
  return g ? h('div', { class: 'offer' }, h('span', {}, `The server restarted. Bring back the last game with ${Object.values(g.players).map(p => p.name).join(', ')}?`),
    h('button', { class: 'btn primary', onclick: async () => { if (await post('restore', { game: g })) { restoreOffer = null; toast('Game restored'); } } }, 'Bring it back'), h('button', { class: 'btn', onclick: () => { restoreOffer = null; handleBackup(); render(); } }, 'Start fresh')) : null;
}
function lobby() {
  const need = S.clips.filter(c => c.kind === 'clip' && !c.yt); const have = need.filter(c => srcFor(c)).length; const ticket = joinTicket('Scan to take a seat', Theatre.bulbs(9, 11));
  return [restoreBar(),
  h('div', { class: 'lobby' }, h('div', {}, h('h1', {}, Theatre.letters('Away in', 0.2), Theatre.letters('a Wager', 0.5)),
    h('p', {}, `£${S.config.buyInPounds} in. ${fmt(S.config.startingChips)} chips each. Most chips at the end takes the pot.`), gamePicker(),
    need.length ? h('div', { class: 'ready' }, h('span', {}, have === need.length ? 'All clips ready' : `${need.length - have} clips need your folder`), have === need.length ? null : h('button', { class: 'btn', onclick: () => pickFolder() }, savedDir ? 'Load clips again' : 'Load clips folder')) : null,
    S.clipsError ? h('p', { class: 'bad' }, S.clipsError) : null), ticket)];
}
function clipCard(c, rolling) {
  const missing = !srcFor(c);
  return h('div', { class: 'clipcard' }, h('div', { class: 'chip chipno' }, h('span', {}, c.n)), h('h2', {}, c.caption || c.banner), c.finale ? h('div', { class: 'note' }, 'Last one. All in is allowed.') : null,
    missing ? h('div', { class: 'novideo' }, 'This one plays from your clips folder.', h('div', {}, h('button', { class: 'btn primary', onclick: () => pickFolder() }, savedDir ? 'Load clips again' : 'Load clips folder'))) : rolling ? h('div', { class: 'rolling', 'aria-label': 'Loading' }, h('i'), h('i'), h('i')) : null);
}
function judging(c) {
  const st = S.aiStatus; const notes = S.judgeNotes || {};
  const line = st === 'thinking' ? h('div', { class: 'status' }, 'Claude\'s reading the guesses', h('span', { class: 'rolling', style: 'margin:0' }, h('i'), h('i'), h('i'))) : st === 'done' ? h('div', { class: 'status' }, 'Claude has spoken. Dealer can overrule.')
    : st === 'failed' ? h('div', { class: 'status bad' }, 'Claude didn\'t answer. Tick them yourself or', h('button', { class: 'btn', onclick: () => post('ai-judge') }, 'try again')) : h('div', { class: 'status' }, 'Dealer, you\'re judging this one.');
  return h('div', { class: 'verdict' }, h('div', { class: 'answer' }, c.answerText || 'What actually happened'), line,
    h('div', { class: 'rows' }, S.players.filter(p => p.bet).map(p => h('div', { class: `line judge${st === 'thinking' ? ' wait' : p.judged === true ? ' yes' : p.judged === false || !p.bet.answer ? ' no' : ''}` }, h('b', {}, p.name), h('div', { class: 'g' }, said(c, p.bet.answer), notes[p.id] ? h('small', {}, notes[p.id]) : null),
      h('button', { class: `tick y${p.judged === true ? ' on' : ''}`, title: 'Right', disabled: !p.bet.answer, onclick: () => post('judge', { pid: p.id, correct: true }) }, '✓'), h('button', { class: `tick n${p.judged === false || !p.bet.answer ? ' on' : ''}`, title: 'Wrong', onclick: () => post('judge', { pid: p.id, correct: false }) }, '✗')))));
}

// ---- Quick Fire
function quiz(c, P, at) {
  const subject = () => h('div', { class: 'subject', style: `--n:${Math.max(8, c.category.length)}` }, Theatre.letters(c.category, 0.1, 0.03));
  if (P === 'intro' || P === 'betting') {
    if (viewKey === `subj|${S.clipIndex}|${P}`) return;
    const again = viewKey.startsWith(`subj|${S.clipIndex}|`); show(`subj|${S.clipIndex}|${P}`, () => [P === 'betting' ? timer() : null, h('div', { class: 'qf' }, h('p', { class: 'lead' }, 'The subject is'), again ? h('div', { class: 'subject', style: `--n:${Math.max(8, c.category.length)}` }, c.category) : subject(), h('p', { class: 'lead' }, P === 'intro' ? `How sure are you? Up to ${S.config.quizBetCap} chips.` : 'Place your bets. The question drops when everyone\'s in.'))]);
    if (again) content.classList.remove('pop'); return;
  }
  if (P === 'asking' || P === 'closed') { const key = `ask|${S.clipIndex}|${P}`; if (viewKey === key) return; const again = viewKey.startsWith(`ask|${S.clipIndex}`); show(key, () => [P === 'asking' ? timer() : null, h('div', { class: 'qf' }, h('div', { class: 'question' }, c.question || ''), options(c, { cls: 'quiz' }))]); if (again) content.classList.remove('pop'); return; }
  if (P === 'results' && S.lastResult) {
    if (viewKey === at) return; const R = S.lastResult;
    show(at, () => h('div', { class: 'qf' }, h('div', { class: 'question small' }, c.question || ''), options(c, { mark: R.correctIndex, cls: 'quiz', picks: R.rows.filter(r => r.answer !== null && r.answer !== undefined) }), c.fact ? h('p', { class: 'fact' }, c.fact) : null, h('p', { class: 'maths', style: 'margin-top:1em' }, payLine(R)))); content.classList.remove('pop'); return;
  }
  content.replaceChildren(); viewKey = '';
}

// ---- Selfie
function selfie(c, P, at) {
  const cheese = S.theme === 'cheese'; if (cheese && P !== 'gallery') return Say.screens(c, P, at);
  const tilt = (i) => `--r:${(i % 2 ? 1 : -1) * (2 + (i * 7) % 5)}deg`;
  if (P === 'intro') return show(at, () => h('div', { class: 'sf' }, h('p', { class: 'lead' }, 'Phones out. Your face, please:'), h('div', { class: 'prompt' }, c.prompt)));
  if (P === 'snapping') return show(at, () => [timer(), h('div', { class: 'sf' }, h('div', { class: 'prompt small' }, c.prompt), h('div', { class: 'wall' }, S.players.filter(p => p.chips > 0 || p.snapped).map((p, i) => h('div', { class: `polaroid slot${p.snapped ? ' got' : ''}`, style: tilt(i) }, h('div', { class: 'ph' }, p.snapped ? '✓' : ''), h('div', { class: 'cap2' }, p.name)))))]);
  if (P === 'selfie-judging') { if (viewKey === at) return; return show(at, () => h('div', { class: 'sf' }, h('div', { class: 'prompt small' }, 'Claude\'s studying your faces'), h('div', { class: 'wall' }, Array.from({ length: (S.selfie && S.selfie.count) || 0 }, (_, i) => h('div', { class: 'polaroid slot shuf', style: tilt(i) + `;animation-delay:${i * 0.15}s` }, h('div', { class: 'ph' }), h('div', { class: 'cap2' }, '?')))))); }
  if (P === 'gallery' && S.selfie) {
    const v = S.selfie; const key = `gallery|${S.clipIndex}|${v.status}|${v.why || ''}|${v.winner || ''}|${v.order.join()}`; if (key === viewKey) return; clearGallery();
    if (!v.entries.length) return show(key, () => h('div', { class: 'sf' }, h('div', { class: 'prompt' }, 'Nobody sent a photo'), h('p', { class: 'lead' }, 'Cowards, the lot of you.')));
    const manual = !v.winner; const wall = h('div', { class: 'wall' }); const verdict = h('div', { class: 'winner' });
    show(key, () => h('div', { class: 'sf' }, cheese ? Say.heading(c) : h('div', { class: 'prompt small' }, c.prompt), wall, verdict)); if (cheese) Say.dressWall(wall, c, v);
    const gap = v.revealSeconds * 1000;
    v.order.forEach((pid, i) => {
      const win = pid === v.winner; const card = h('div', { class: `polaroid${manual ? ' shown pickme' : ''}`, style: tilt(i), onclick: manual ? () => post('crown', { pid }) : null }, h('img', { class: 'ph', src: selfieSrc(pid), alt: '' }), h('div', { class: 'cap2' }, pName(pid)), v.roasts[pid] ? h('div', { class: 'roast' }, v.roasts[pid]) : null);
      card.dataset.pid = pid; wall.append(card); if (manual) return; const t = win ? v.order.length * gap + 1800 : i * gap + 300;
      if (win) gallery.push(setTimeout(() => { Sound.play('drumroll'); Sound.say(Lines.winnerIs()); verdict.replaceChildren(h('p', {}, 'And the winner is…')); }, t - 2100));
      gallery.push(setTimeout(() => { card.classList.add('shown'); if (!win) return Sound.play('shutter'); card.classList.add('win'); const cr = h('div', { class: 'crown' }); cr.innerHTML = CROWN; card.append(cr); wall.classList.add('done'); if (cheese) Say.medals(wall, v); const ro = card.querySelector('.roast'); if (ro) ro.remove(); verdict.replaceChildren(h('div', { class: 'nm' }, pName(pid)), v.reason ? h('p', {}, v.reason) : ''); Sound.play('fanfare'); Theatre.confetti(); Sound.say(`${pName(pid)}! ${v.reason || ''}`, { delay: 700 }); }, t));
    });
    if (manual) verdict.replaceChildren(h('p', {}, `Claude's gone quiet${v.why ? `: ${v.why}` : ''}. Dealer, tap the winning photo${v.status === 'failed' ? ', or' : '.'}`), v.status === 'failed' ? h('button', { class: 'btn', onclick: (e) => { e.stopPropagation(); post('selfie-judge'); } }, 'Ask Claude again') : ''); return;
  }
  if (P === 'results' && S.lastResult) { const R = S.lastResult; if (viewKey === at) return; return show(at, () => { const cr = h('div', { class: 'crown' }); cr.innerHTML = CROWN; return h('div', { class: 'sf' }, h('div', { class: 'polaroid shown win', style: 'margin:4vh auto 0; transform:rotate(-2deg)' }, h('img', { class: 'ph', src: selfieSrc(R.winner), alt: '' }), h('div', { class: 'cap2' }, pName(R.winner)), cr), h('div', { class: 'winner', style: 'margin-top:3vh' }, h('div', { class: 'nm' }, `${signed(R.prize)} chips`), R.reason ? h('p', {}, R.reason) : null)); }); }
  content.replaceChildren(); viewKey = '';
}

// ---- Fast Blackjack
const dealt = {}; // cards already on the table, so only new ones fly in
function cardEl(c, delay, fresh, turn) {
  if (c.hidden) return h('div', { class: `pcard back${fresh ? ' deal' : ''}`, style: `animation-delay:${delay}s` });
  return h('div', { class: `pcard${/[♥♦]/.test(c.s) ? ' red' : ''}${turn ? ' turn' : fresh ? ' deal' : ''}`, style: `animation-delay:${delay}s` }, h('div', { class: 'tl' }, c.r, h('span', {}, c.s)), h('div', { class: 'mid' }, c.s));
}
function handEl(key, cards, from, turnHole) {
  const seen = dealt[key] || 0; let d = from; const els = cards.map((c, i) => { const fresh = i >= seen, turn = turnHole && i === 1; const el = cardEl(c, fresh ? d : 0, fresh, turn); if (fresh) { Sound.play('card', { when: d, v: 0.7, rate: 0.95 + Math.random() * 0.12 }); d += 0.22; } return el; });
  if (turnHole) Sound.play('flip'); dealt[key] = cards.length; return [h('div', { class: 'hand' }, els), d];
}
function blackjack(c) {
  const id = `${S.show}|${S.bootId}|${c.id}|${S.backup.roundsPlayed}`;
  if (S.phase === 'betting') return [timer(), h('div', { class: 'bj' }, h('div', { class: 'print big' }, 'Place your bets'), h('div', { class: 'print' }, `Blackjack pays 3 to 2. ${S.config.bjBetCap} chips max.`),
    h('div', { class: 'hands', style: 'margin-top:2vh' }, S.players.filter(p => p.chips > 0).map(p => h('div', { class: `box${p.bet && !p.bet.sitout ? ' live' : ''}` }, h('div', { class: 'nm' }, p.name), h('div', { class: 'stack' }, !p.bet ? h('span', { class: 'note' }, 'Thinking…') : p.bet.sitout ? h('span', { class: 'note' }, 'Sitting out') : [h('div', { class: 'chip', style: `--c:${colourOf(p.id)}` }), fmt(p.bet.amount)])))))];
  const bj = S.bj; if (!bj) return h('div', {}); const base = S.phase === 'results' ? `${S.show}|${S.bootId}|${c.id}|${S.backup.roundsPlayed - 1}` : id;
  const turn = bj.revealed && !dealt[base + '|rev'] && (dealt[base + '|d'] || 0) >= 2; if (bj.revealed) dealt[base + '|rev'] = 1;
  const [dh, next] = handEl(base + '|d', bj.dealer, 0, turn); let wait = next; const bust = bj.revealed && bj.dealerTotal > 21; const R = S.phase === 'results' ? S.lastResult : null;
  return [S.phase === 'bj-play' ? timer() : null, h('div', { class: 'bj' }, h('div', { class: 'dealer' }, h('div', { class: 'who' }, 'Dealer'), dh, h('div', { class: 'tot' }, bust ? `Bust! ${bj.dealerTotal}` : bj.dealerTotal)), h('div', { class: 'print' }, R ? R.correctText : 'Blackjack pays 3 to 2. Dealer stands on 17.'),
    bj.hands.length ? h('div', { class: 'hands' }, bj.hands.map((x) => { const [el, n] = handEl(`${base}|${x.pid}`, x.cards, wait); wait = Math.max(wait, n - 0.3);
      const out = x.outcome ? `${x.outcome === 'Lose' ? 'Dealer wins' : x.outcome}${x.delta ? ' ' + signed(x.delta) : ''}` : x.status === 'bust' ? 'Bust' : x.status === 'blackjack' ? 'Blackjack!' : x.status === 'stood' ? 'Stands' : 'Thinking…';
      return h('div', { class: `box${x.status === 'playing' ? ' live' : ''}${x.delta > 0 ? ' won' : x.delta < 0 || x.status === 'bust' ? ' lost' : ''}` }, h('div', { class: 'nm' }, x.name, h('span', {}, `${fmt(x.bet)}${x.doubled ? ' doubled' : ''}`)), el, h('div', { class: 'tot' }, x.total), h('div', { class: 'out' }, out)); })) : h('p', { class: 'cap' }, 'Everybody sat this one out. The dealer shuffles, alone.'))];
}

// ---- The Race
let paddockDraw = [];
function raceScreens(c, P, at) {
  if (c.yt && P === 'betting') { paddockDraw = []; return show(`paddock|${S.clipIndex}`, () => RealRace.card(c)); }
  if (c.yt && P === 'results' && S.lastResult) { if (viewKey === at) return; return RealRace.result(c, at); }
  if (P === 'betting') { // the paddock: every horse stood in its stall, going quickly
    const own = S.race.owners; const stall = (r, i) => { const o = own[i]; const el = h('div', { class: `stall${o.length ? ' taken' : ''}`, style: o.length ? `--c:${colourOf(o[0].pid)}` : '' }); const cv = h('canvas', { width: 300, height: 250, style: 'width:100%' });
      paddockDraw.push((t) => { const g = cv.getContext('2d'); g.clearRect(0, 0, 300, 250); g.save(); g.translate(140, 238); g.scale(1.82, 1.82); RaceView.horse(g, { run: false, coat: RaceView.COATS[i % 6], silk: o.length ? colourOf(o[0].pid) : RaceView.HOUSE[i % 6], num: i + 1, t: t + i * 1.7 }); g.restore(); });
      el.append(cv, h('div', {}, h('b', {}, r.name), o.length ? h('div', { class: 'own' }, o.map(x => x.name).join(', ')) : h('small', {}, r.form)), h('div', { class: 'odds' }, `${r.odds}/1`)); return el; };
    paddockDraw = []; return show(`paddock|${S.clipIndex}`, () => [timer(), h('div', { class: 'paddock' }, h('div', { class: 'side-head' }, h('div', { class: 'shout' }, 'Pick your horse', h('span', {}, `${c.caption}. One owner each, so be quick. ${S.config.raceBetCap} chips max.`))), h('div', { class: 'stalls' }, c.runners.map(stall)))]);
  }
  paddockDraw = [];
  if (P === 'racing') { content.replaceChildren(); viewKey = ''; return; }
  if (P === 'results' && S.lastResult) {
    if (viewKey === at) return; const R = S.lastResult; const wi = R.order[0], w = c.runners[wi]; const who = R.rows.filter(r => r.place === 1);
    return show(at, () => h('div', { class: 'racewin' }, h('div', {}, Theatre.gallop({ coat: RaceView.COATS[wi % 6], num: wi + 1, silk: who.length ? colourOf(who[0].pid) : RaceView.HOUSE[wi % 6] }, 'steed'), h('div', { class: 'steed' }, h('div', { class: 'answer' }, w.name), h('p', {}, who.length ? `wins at ${w.odds}/1` : `wins at ${w.odds}/1, and nobody was on it`))),
      h('div', { class: 'rows' }, R.rows.map((r, i) => h('div', { class: `line ${r.delta > 0 ? 'yes' : r.delta < 0 ? 'no' : ''}`, style: `animation-delay:${0.3 + i * 0.12}s` }, h('i', {}, Race.ordinal(r.place)), h('b', {}, r.name), h('div', { class: 'g' }, c.runners[r.answer].name, r.note ? h('small', {}, r.note) : r.place === 2 ? h('small', {}, 'Second, so the stake comes back') : null), h('span', { class: 'st' }, `bet ${fmt(r.amount)}`), h('span', { class: `d ${r.delta > 0 ? 'plus' : r.delta < 0 ? 'minus' : ''}` }, r.delta ? signed(r.delta) : '0'))))));
  }
  content.replaceChildren(); viewKey = '';
}
// the course itself: idles behind the title card and the paddock, then runs the race off the server's clock
const Course = (() => {
  const cv = $('#course'), g = cv.getContext('2d'), hud = $('#hud'); let on = false, raf = 0, last = 0, key = '', race = null, lines = [], cues = [], started = false, crossed = false, said = -1, order = '';
  const slots = {}; const line = h('div', { class: 'shoutline' }); const places = h('div', { class: 'places' });
  const size = () => { const k = Math.min(1, 1600 / innerWidth); cv.width = Math.round(innerWidth * k); cv.height = Math.round(innerHeight * k); }; size(); addEventListener('resize', size);
  let fade = 0; const shout = (t, big) => { clearTimeout(fade); if (!big) fade = setTimeout(() => { line.textContent = ''; }, 2900); line.textContent = t; line.classList.toggle('big', !!big); line.classList.remove('pop'); void line.offsetWidth; line.classList.add('pop'); };
  function quiet(fade) { cues.forEach(c => c.stop(fade)); cues = []; }
  function setup() {
    const run = S.race.run, c = S.clip; key = `${run.seed}|${run.offAt}`; race = Race.build(run.seed, run.order, run.length); lines = Race.commentary(race, c.runners.map(r => r.name)); started = crossed = false; said = -1; order = ''; quiet(0.2); RaceView.reset(); places.replaceChildren(); line.textContent = '';
    c.runners.forEach((r, i) => { const o = S.race.owners[i][0]; slots[i] = h('div', { class: 'place', style: `--c:${o ? colourOf(o.pid) : 'rgba(255,250,240,.25)'}; width:${97 / c.runners.length}%` }, h('i', {}, i + 1), h('div', {}, h('b', {}, r.name), h('small', {}, S.race.owners[i].map(x => x.name).join(', ')))); places.append(slots[i]); });
    hud.replaceChildren(places, line); const clock = (now() - run.offAt) / 1000;
    if (clock < -4) { Sound.play('bugle', { v: 0.9 }); shout('To the gates'); setTimeout(() => { if (race && !started && S.phase === 'racing') { shout('Under starter\'s orders'); Sound.say(Lines.raceOrders()); } }, Math.max(0, (-4.6 - clock) * 1000)); }
  }
  function draw(ts) {
    if (!on) { raf = 0; return; } raf = requestAnimationFrame(draw); const running = S.phase === 'racing' && S.race && S.race.run; const gap = ts - last; if (!running && gap < 40) return; const dt = Math.min(0.1, gap / 1000); last = ts; const t = ts / 1000, W = cv.width, H = cv.height;
    if (!running) { RaceView.scene(g, W, H, t * H * 0.035, t); RaceView.rail(g, t * H * 0.041, H * 0.985, W * 0.16, H, W, true); RaceView.snow(g, W, H, t * 20, t); for (const f of paddockDraw) f(t); return; }
    if (key !== `${S.race.run.seed}|${S.race.run.offAt}`) setup(); const c = S.clip, clock = (now() - S.race.run.offAt) / 1000; const owners = {}; S.race.owners.forEach((o, i) => { if (o.length) owners[i] = { name: o.map(x => x.name).join(', '), colour: colourOf(o[0].pid) }; });
    RaceView.frame(g, W, H, { race, runners: c.runners, owners, clock: Math.min(clock, race.total + 2), t, dt, slow: clock > race.slowFrom && clock < race.slowEnd });
    if (clock >= 0 && !started) { started = true; const late = clock > 0.4 ? clock : 0; cues = [Sound.cue('music_race', { late, v: 0.95 }), Sound.cue('race_crowd', { bus: 'fx', late, v: 0.9 })]; if (late) said = lines.findIndex(l => l.t > clock) - 1; }
    if (clock >= race.finish && !crossed) { crossed = true; if (clock < race.finish + 1) { hud.append(h('div', { class: 'flash' })); Sound.play('shutter', { v: 0.8 }); } }
    while (said + 1 < lines.length && lines[said + 1].t <= clock) { const l = lines[++said]; if (clock - l.t > 1.5) continue; shout(l.text, l.key === 'photo' || l.key === 'win'); if (l.key || said === 0 || !Sound.talking) Sound.say(l.text); }
    const st = race.standing(clock <= 0 ? 0 : race.warp(clock)); const o2 = clock < 1 ? c.runners.map((_, i) => i) : st; const ok = o2.join(); if (ok !== order) { order = ok; o2.forEach((hs, i) => { slots[hs].style.left = `${i * (100 / o2.length)}%`; slots[hs].firstChild.textContent = clock < 1 ? hs + 1 : i + 1; slots[hs].classList.toggle('p1', clock >= 1 && i === 0); }); }
  }
  return { sync(yes) { document.body.classList.toggle('atrace', S.phase === 'racing'); if (S.phase !== 'racing' && cues.length) quiet(1.2); if (S.phase !== 'racing') key = ''; if (yes === on) return; on = yes; if (on && !raf) raf = requestAnimationFrame(draw); }, get race() { return race; } };
})();

// ---- chip count and the finish
function chipCount(c, at) {
  const key = `${at}|${S.players.map(p => p.id + p.chips + p.name).join()}`; if (key === viewKey) return;
  const R = S.lastResult; const before = (R && R.beforeChips) || {}; const was = (p) => (p.id in before ? before[p.id] : p.chips); const sorted = S.players.slice().sort((a, b) => b.chips - a.chips); const old = S.players.slice().sort((a, b) => was(b) - was(a)).map(p => p.id);
  const max = Math.max(1, ...S.players.map(p => Math.max(p.chips, was(p)))); const u = Math.min(innerWidth / 100, innerHeight / 56.25); const rowH = Math.min(5.6 * u, ($('#screen').clientHeight - 13 * u) / Math.max(1, sorted.length)); const race = h('div', { class: `race${S.players.some(p => p.peasant) ? ' shamed' : ''}`, style: `height:${rowH * sorted.length}px` });
  sorted.forEach((p, i) => {
    const from = Math.max(0, old.indexOf(p.id)); const d = p.chips - was(p); const bar = h('div', { class: 'bar', style: `width:${was(p) / max * 100}%` }); const ct = h('div', { class: 'ct' }, fmt(was(p))); const pos = h('div', { class: 'pos' }, from + 1); const df = h('div', { class: `df ${d > 0 ? 'plus' : 'minus'}` }, d ? signed(d) : '');
    const row = h('div', { class: 'rk', style: `transform:translateY(${from * rowH}px); height:${rowH - 0.6 * u}px; --c:${colourOf(p.id)}` }, pos, h('b', {}, p.name, p.peasant ? Peasant.badge() : null), h('div', {}, bar), ct, df); race.append(row);
    setTimeout(() => { row.style.transform = `translateY(${i * rowH}px)`; row.classList.toggle('first', i === 0); bar.style.width = `${p.chips / max * 100}%`; countUp(ct, was(p), p.chips); df.classList.add('on'); pos.textContent = i + 1; }, R ? 800 : 30);
  });
  show(key, () => h('div', { class: 'board' }, h('h2', {}, S.theme === 'cheese' ? 'Cheese count' : 'Chip count'), race, R && R.highlights && R.highlights.length ? h('div', { class: 'news' }, R.highlights.map((x, i) => h('div', { style: `animation-delay:${1.6 + i * 0.6}s` }, x.text))) : null)); content.classList.remove('pop');
}
function finale(at) {
  const key = `${at}|${S.players.map(p => p.id + p.chips).join()}`; if (key === viewKey) return; const [top, ...rest] = S.players.slice().sort((a, b) => b.chips - a.chips);
  show(key, () => { if (!top) return h('div', { class: 'finish' }, h('h2', {}, 'Nobody\'s here')); if (S.theme === 'cheese') return Say.finale(top, rest); const cr = h('div', { class: 'crown' }); cr.innerHTML = CROWN;
    return h('div', { class: 'finish' }, cr, h('div', { class: 'champ', style: `--n:${Math.max(6, top.name.length)}` }, Theatre.letters(top.name, 2.2, 0.08)), h('p', { style: 'animation:rise .6s 3.2s both' }, top.peasant ? Peasant.badge() : null, `${top.peasant ? ' ' : ''}takes the £${fmt(S.pot)} with ${fmt(top.chips)} chips`), h('div', { class: 'others', style: 'animation:rise .6s 4s both' }, rest.map((p, i) => h('span', {}, `${i + 2}. ${p.name}`, p.peasant ? Peasant.badge() : null, h('b', {}, fmt(p.chips)))))); });
  content.classList.remove('pop');
}

// ------------------------------------------------------------------ the dealer's buttons
let primary = null;
function renderControls() {
  const box = $('#controls'); box.replaceChildren(); primary = null; const c = S.clip; const kind = c ? c.kind : null; const P = S.phase; const last = S.clipIndex + 1 >= S.clipCount; const waiting = !S.autoAt && !S.betDeadline && !['playing', 'revealing', 'selfie-judging', 'bj-dealer', 'racing', 'spinning', 'hl-flip'].includes(P);
  const btn = (label, fn, { main = false, off = false } = {}) => { box.append(h('button', { class: `btn${main ? ' primary' : ''}${main && waiting ? ' wait' : ''}`, onclick: fn, disabled: off }, label)); if (main && !off) primary = fn; };
  const newRound = !last && c && S.clips[S.clipIndex + 1].seg !== c.seg; const nextLabel = newRound ? 'Next round' : kind === 'quiz' ? 'Next question' : kind === 'blur' ? 'Next picture' : kind === 'selfie' ? (S.theme === 'cheese' ? 'Next photo' : 'Next prompt') : 'Next clip'; const next = () => post(last ? 'finish' : 'next');
  if (S.autoAt) box.append(h('span', { class: 'auto' }, `${S.autoLabel} in `, counter()), h('button', { class: 'btn', onclick: () => post('hold') }, 'Hold'));
  switch (P) {
    case 'lobby': btn(S.theme === 'cheese' ? 'Start snapping' : 'Deal them in', () => post('start'), { main: true, off: !S.clipCount }); break;
    case 'round': btn('Start the round', () => post('start-round'), { main: true }); btn('Skip this round', () => post('segment', { index: c.seg + 1 }), { off: !S.segments[c.seg + 1] }); break;
    case 'intro': if (kind === 'quiz') btn('Open bets', () => post('open-bets'), { main: true }); else if (kind === 'selfie') btn('Cameras out', () => post('open-bets'), { main: true }); else btn('Play clip', () => post('play'), { main: true, off: !srcFor(c) }); btn('Skip', next); break;
    case 'playing': btn('Freeze it here', () => { Player.pause(); Player.stopWatching(); post('open-bets'); }); btn('Play it again', () => { lastFrameKey = ''; render(); }); break;
    case 'betting': btn(['blackjack', 'hilo'].includes(kind) ? 'Deal' : kind === 'race' ? 'Start the race' : kind === 'roulette' ? 'Spin it' : 'Close bets', () => post('close-bets'), { main: true }); break;
    case 'asking': btn('Close answers', () => post('close-answers'), { main: true }); break;
    case 'snapping': btn(`Close cameras (${S.selfiesIn} in)`, () => post('close-snaps'), { main: true }); break;
    case 'selfie-judging': btn(S.theme === 'cheese' ? 'Skip photo' : 'Skip prompt', next); break;
    case 'gallery': if (S.selfie && S.selfie.winner) btn(S.theme === 'cheese' ? 'Hand over the cheese' : 'Pay the winner', () => post('crown'), { main: true }); btn(nextLabel, next, { main: !(S.selfie && S.selfie.entries.length) }); break;
    case 'bj-play': btn('Stand everyone', () => post('bj-stand-all'), { main: true }); break;
    case 'bj-dealer': btn('Skip to the payout', () => post('bj-settle')); break;
    case 'racing': btn('Skip to the result', () => post('race-result')); break;
    case 'spinning': btn('Skip to the payout', () => post('rl-settle')); break;
    case 'hl-pick': btn('Turn the card', () => post('hl-flip'), { main: true }); break;
    case 'closed': btn(['quiz', 'blur'].includes(kind) ? 'Show the answer' : 'Reveal', () => post('reveal'), { main: true }); break;
    case 'revealing': btn('Skip to the result', () => { Player.pause(); Player.stopWatching(); post('revealed'); }); break;
    case 'judging': btn('Pay out', () => post('settle'), { main: true, off: S.aiStatus === 'thinking' }); break;
    case 'results': if (c.n < c.of || (kind === 'blackjack' && !last)) btn(nextLabel, next, { main: true }); else btn(S.theme === 'cheese' ? 'Cheese count' : 'Chip count', () => post('leaderboard'), { main: true }); btn('Undo payout', () => post('undo'), { off: !S.canUndo }); break;
    case 'care': btn('Carry on', next, { main: true }); break;
    case 'leaderboard': btn(last ? 'Crown the winner' : nextLabel, next, { main: true }); if (!last) btn('Finish here', () => post('finish')); break;
    case 'finished': btn('New game, same players', () => post('new-game', { keepPlayers: true }), { main: true }); S.shows.forEach((n, i) => i !== S.show && btn(`Play ${n}`, () => post('show', { index: i }))); btn('Back to the lobby', () => post('lobby')); break;
    default:
  }
}
let stillTimer = 0;
function stir() { document.body.classList.remove('still'); document.body.style.cursor = ''; clearTimeout(stillTimer); stillTimer = setTimeout(() => { if (drawerOpen) return; document.body.classList.add('still'); document.body.style.cursor = 'none'; }, 2600); }
['pointermove', 'pointerdown', 'keydown'].forEach(ev => addEventListener(ev, stir, { passive: true })); stir();

// ------------------------------------------------------------------ dealer settings
let voices = null, prep = null;
const armed = (key, label, fn) => h('button', { class: 'btn danger', onclick: () => { if (confirmArm[key]) { delete confirmArm[key]; fn(); } else { confirmArm[key] = true; setTimeout(() => { delete confirmArm[key]; if (drawerOpen) renderDrawer(); }, 3000); renderDrawer(); } } }, confirmArm[key] ? 'Sure?' : label);
async function prepare() { // record every line that's known already, so nothing has to wait on the night
  if (prep && prep.on) { prep.on = false; return; } const r = await post('script'); if (!r) return; prep = { on: true, done: 0, of: r.lines.length }; renderDrawer();
  for (const l of r.lines) { if (!prep.on) break; try { await Sound.prepare(l); prep.done++; } catch (e) { toast(`Voiceover: ${e.message}`, true); break; } const el = $('#prep'); if (el) el.textContent = `${prep.done} of ${prep.of} recorded`; }
  const all = prep.done === prep.of; prep.on = false; if (all) toast('Voiceover\'s ready. Every line\'s on this laptop'); if (drawerOpen) renderDrawer();
}
function renderDrawer() {
  const d = $('#drawer'); const top = d.scrollTop; const slider = (label, key) => h('label', { class: 'row' }, h('span', { class: 'grow' }, label), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: Sound.vol[key], oninput: (e) => { Sound.set(key, Number(e.target.value)); if (key === 'clips') Player.volume(loud()); }, onchange: () => { if (key === 'fx') Sound.play('chip'); } }));
  const how = Sound.voice.mode; const vsel = h('select', { onchange: (e) => { Sound.setVoice('id', e.target.value); Sound.say('Good evening, and welcome to Away in a Wager.'); } }, (voices || []).map(v => h('option', { value: v.id, selected: v.id === (Sound.voice.id || S.voVoice) }, `${v.name}${v.about ? ` (${v.about})` : ''}`)));
  d.replaceChildren(...[h('div', { class: 'row', style: 'border:0' }, h('h3', { class: 'grow', style: 'margin:0' }, 'Dealer settings'), h('button', { class: 'btn', onclick: toggleDrawer }, 'Close')),
    S.shows.length > 1 ? h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Tonight we\'re playing'), S.shows.map((n, i) => i === S.show ? h('button', { class: 'btn primary' }, n) : armed('show' + i, n, () => post('show', { index: i })))) : null,
    h('h3', {}, 'Sound'), slider('Voice', 'voice'), slider('Sound effects', 'fx'), slider('Music', 'music'), slider('Clips', 'clips'),
    h('h3', {}, 'Voiceover'), h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Who reads it out'), h('select', { onchange: (e) => { Sound.setVoice('mode', e.target.value); renderDrawer(); if (e.target.value !== 'off') Sound.say('Good evening, and welcome to Away in a Wager.'); } }, [['auto', S.voAvailable ? 'ElevenLabs' : 'Nobody yet'], ['laptop', 'This laptop\'s voice'], ['off', 'Nobody']].map(([v, l]) => h('option', { value: v, selected: how === v }, l)))),
    S.voAvailable && how === 'auto' ? [h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Voice'), voices ? vsel : h('button', { class: 'btn', onclick: async () => { const r = await post('voices'); voices = r ? r.voices : []; renderDrawer(); } }, 'Choose a voice')), h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Record tonight\'s lines now', h('div', { class: 'sub', id: 'prep' }, prep ? `${prep.done} of ${prep.of} recorded` : 'Takes a few minutes, only needed once')), h('button', { class: 'btn', onclick: prepare }, prep && prep.on ? 'Stop' : 'Record'))]
      : !S.voAvailable ? h('div', { class: 'row sub' }, 'Add ELEVENLABS_API_KEY on Render and the proper voice turns up here.') : null,
    h('h3', {}, 'Running order'), S.clips.some(c => c.kind === 'clip' && !c.yt) ? h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Your clips folder'), h('button', { class: 'btn', onclick: () => pickFolder(true) }, savedDir ? 'Change folder' : 'Choose folder')) : null,
    S.segments.map(g => [h('div', { class: 'row head' }, h('span', { class: 'grow' }, g.title), h('button', { class: 'btn', onclick: () => post('segment', { index: g.index }) }, 'Play round')),
      S.clips.map((c, i) => c.seg !== g.index || ['blackjack', 'roulette', 'hilo', 'race'].includes(c.kind) ? null : h('div', { class: 'row' }, h('span', { class: 'grow' }, c.title || `${g.title} ${i - g.from + 1}`), c.kind === 'clip' ? h('span', { class: `sub ${srcFor(c) ? '' : 'bad'}` }, srcFor(c) ? (c.yt ? 'YouTube' : 'Ready') : 'Not loaded') : null, h('button', { class: 'btn', onclick: () => post('goto', { index: i }) }, i === S.clipIndex ? 'Restart' : 'Go')))]),
    h('h3', {}, 'Players'), S.players.length ? S.players.map(p => h('div', { class: 'row' }, h('span', { class: 'grow' }, p.name, ' ', h('b', {}, fmt(p.chips))), h('button', { class: 'btn', onclick: () => post('adjust', { pid: p.id, delta: S.theme === 'cheese' ? -1 : -10 }) }, S.theme === 'cheese' ? '−1' : '−10'), h('button', { class: 'btn', onclick: () => post('adjust', { pid: p.id, delta: S.theme === 'cheese' ? 1 : 10 }) }, S.theme === 'cheese' ? '+1' : '+10'), armed('kick' + p.id, 'Kick', () => post('kick', { pid: p.id })))) : h('div', { class: 'row sub' }, 'Nobody yet'),
    h('h3', {}, 'Game'), h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Show the join code again'), h('button', { class: 'btn', onclick: () => post('lobby') }, 'Lobby')), h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Start again, same players'), armed('ng1', 'Restart', () => post('new-game', { keepPlayers: true }))), h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Wipe everything'), armed('ng0', 'Wipe', () => post('new-game', { keepPlayers: false }))),
    h('div', { class: 'row sub' }, 'Space: next step. H: hold. M: mute. F: full screen. S: these settings.')].flat(4).filter(Boolean)); d.scrollTop = top;
}
function toggleDrawer() { drawerOpen = !drawerOpen; $('#drawer').classList.toggle('open', drawerOpen); if (drawerOpen) renderDrawer(); stir(); }
function toggleMute() { Sound.set('muted', !Sound.vol.muted); $('#mute').textContent = Sound.vol.muted ? 'Sound off' : 'Sound on'; Player.volume(loud()); }
$('#gear').addEventListener('click', toggleDrawer); $('#mute').addEventListener('click', toggleMute); $('#mute').textContent = Sound.vol.muted ? 'Sound off' : 'Sound on';
addEventListener('keydown', (e) => {
  if (/^(input|textarea|select)$/i.test(e.target.tagName || '') || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase();
  if (e.code === 'Space' || e.code === 'Enter') { if (e.target.tagName === 'BUTTON' && e.code === 'Enter') return; e.preventDefault(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); if (primary && !e.repeat) primary(); }
  else if (k === 'f') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
  else if (k === 'h') { if (S && S.autoAt) { post('hold'); toast('Holding. Press Space to carry on'); } } else if (k === 'm') toggleMute(); else if (k === 's') toggleDrawer(); else if (e.key === 'Escape' && drawerOpen) toggleDrawer();
});
// keep the telly awake
async function awake() { try { if (navigator.wakeLock && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch (e) { /* not allowed, not a problem */ } }
document.addEventListener('visibilitychange', awake); addEventListener('pointerdown', awake, { once: true }); awake();

connect();
