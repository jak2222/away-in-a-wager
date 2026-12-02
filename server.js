// Away in a Wager — local game server.
// Zero dependencies: run `node server.js` (or double-click START.bat on Windows).
// The telly/laptop opens http://localhost:7777 (host screen); phones scan the QR and land on /play.

'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { exec } = require('child_process');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const CLIPS_DIR = path.join(ROOT, 'clips');
const STATE_FILE = path.join(ROOT, 'game-state.json');
const args = process.argv.slice(2);
const FRESH = args.includes('--fresh');
const IN_CLOUD = !!(process.env.RENDER || process.env.CLOUD);
const NO_OPEN = args.includes('--no-open') || IN_CLOUD;
const MAX_PLAYERS = 12;

const DEFAULTS = { port: 7777, buyInPounds: 5, startingChips: 100, ante: 5, multiplierCap: 3, betSeconds: 45 };
const config = Object.assign({}, DEFAULTS, readJSON(path.join(ROOT, 'config.json'), {}));
const HOST_KEY = crypto.randomBytes(4).toString('hex');
const BOOT_ID = crypto.randomBytes(4).toString('hex'); // changes every time the server starts
// Dealer password for running the host screen from anywhere (set HOST_PASSWORD on the cloud server).
const HOST_PASSWORD = process.env.HOST_PASSWORD || config.hostPassword || '';
const hostToken = (pw) => crypto.createHash('sha256').update('away-in-a-wager:' + pw).digest('hex');
const HOST_TOKEN = HOST_PASSWORD ? hostToken(HOST_PASSWORD) : null;

// ---------------------------------------------------------------- helpers
function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

function parseTime(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  const s = String(v).trim().replace(/^'/, '');
  if (/^end$/i.test(s)) return null;
  const parts = s.split(':').map(Number);
  if (parts.some(Number.isNaN)) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function cleanName(raw) {
  return String(raw || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
}

function newId() { return crypto.randomBytes(6).toString('hex'); }

// ---------------------------------------------------------------- clips
let clips = [];
let clipsError = null;
function loadClips() {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'clips.json'), 'utf8'));
    if (!Array.isArray(raw)) throw new Error('clips.json must be a list');
    clips = raw.map((c, i) => ({
      id: String(c.id || `CLIP-${i + 1}`),
      round: String(c.round || 'What Happens Next'),
      file: String(c.file || ''),
      source: c.source || '',
      in: parseTime(c.in) || 0,
      pause: parseTime(c.pause),
      out: parseTime(c.out),
      hint: String(c.hint || ''),
      caption: String(c.caption || ''),
      type: c.type === 'open' ? 'open' : 'choice',
      options: Array.isArray(c.options) ? c.options.map(String).slice(0, 6) : [],
      answer: Number.isInteger(c.answer) ? c.answer : null,
      answerText: String(c.answerText || ''),
      judging: String(c.judging || ''),
      finale: !!c.finale,
    }));
    clipsError = null;
  } catch (e) {
    clipsError = `clips.json problem: ${e.message}`;
    console.error(clipsError);
  }
}
function clipFileExists(clip) {
  if (!clip || !clip.file) return false;
  const p = path.resolve(CLIPS_DIR, clip.file);
  return p.startsWith(CLIPS_DIR + path.sep) && fs.existsSync(p);
}
function currentClip() { return clips[game.clipIndex] || null; }

// ---------------------------------------------------------------- game state
function freshGame(keepPlayers) {
  const players = {};
  if (keepPlayers && game) {
    for (const p of Object.values(game.players)) players[p.id] = Object.assign({}, p, { chips: config.startingChips });
  }
  return {
    phase: 'lobby',
    clipIndex: 0,
    players,          // id -> { id, name, chips, joinedAt }
    bets: {},         // id -> { answer, amount, auto }
    judgements: {},   // id -> true | false   (open answers)
    betDeadline: null,
    lastResult: null,
    undo: null,       // chip snapshot from before the last payout
    roundsPlayed: 0,
  };
}

let game = null;
game = (!FRESH && readJSON(STATE_FILE, null)) || freshGame(false);
if (!game.players) game = freshGame(false);
// If the server restarted mid-clip, park the game on that clip's intro so the host can replay it.
if (['playing', 'betting', 'closed', 'revealing'].includes(game.phase)) {
  game.phase = 'intro'; game.bets = {}; game.judgements = {}; game.betDeadline = null;
}
loadClips();

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.writeFile(STATE_FILE, JSON.stringify(game, null, 2), () => {});
  }, 150);
}

function playersInOrder() {
  return Object.values(game.players).sort((a, b) => a.joinedAt - b.joinedAt);
}
function activePlayers() { return playersInOrder().filter(p => p.chips > 0); }

function betLimits(chips, clip) {
  if (chips <= 0) return { min: 0, max: 0 };
  const min = Math.min(config.ante, chips);
  let max = clip && clip.finale ? chips : chips - 1; // no all-in until the finale
  if (max < min) max = min;
  return { min, max };
}

// ---------------------------------------------------------------- scoring
// You win stake × (wrong ÷ right), capped. Wrong answers lose their stake. The bank covers the rest.
function settle() {
  const clip = currentClip();
  const rows = [];
  for (const [pid, bet] of Object.entries(game.bets)) {
    const p = game.players[pid];
    if (!p) continue;
    let correct;
    if (bet.answer === null || bet.answer === undefined || bet.answer === '') correct = false;
    else if (clip.type === 'choice') correct = bet.answer === clip.answer;
    else correct = game.judgements[pid] === true;
    rows.push({ pid, name: p.name, answer: bet.answer, amount: bet.amount, auto: !!bet.auto, correct, before: p.chips });
  }
  const right = rows.filter(r => r.correct).length;
  const wrong = rows.length - right;
  const raw = right ? wrong / right : 0;
  const multiplier = Math.min(raw, config.multiplierCap);
  game.undo = { players: Object.fromEntries(Object.values(game.players).map(p => [p.id, p.chips])) };
  for (const r of rows) {
    r.delta = r.correct ? Math.round(r.amount * multiplier) : -r.amount;
    game.players[r.pid].chips = Math.max(0, r.before + r.delta);
    r.after = game.players[r.pid].chips;
  }
  rows.sort((a, b) => b.delta - a.delta);
  game.lastResult = {
    clipId: clip.id, right, wrong, raw, multiplier, capped: raw > config.multiplierCap,
    correctText: clip.type === 'choice' ? (clip.options[clip.answer] || '') : clip.answerText,
    correctIndex: clip.type === 'choice' ? clip.answer : null,
    rows,
  };
  game.roundsPlayed += 1;
  game.phase = 'results';
}

// ---------------------------------------------------------------- phase changes
let betTimer = null;
function openBets() {
  game.bets = {}; game.judgements = {}; game.lastResult = null;
  game.betDeadline = Date.now() + config.betSeconds * 1000;
  game.phase = 'betting';
  clearTimeout(betTimer);
  betTimer = setTimeout(() => { if (game.phase === 'betting') { closeBets(); broadcast(); } }, config.betSeconds * 1000 + 300);
}
function closeBets() {
  clearTimeout(betTimer);
  const clip = currentClip();
  for (const p of activePlayers()) {       // anyone who didn't lock in pays the ante with no answer
    if (!game.bets[p.id]) game.bets[p.id] = { answer: null, amount: betLimits(p.chips, clip).min, auto: true };
  }
  game.betDeadline = null;
  game.phase = 'closed';
}
function allLockedIn() {
  const act = activePlayers();
  return act.length > 0 && act.every(p => game.bets[p.id]);
}

const hostActions = {
  start() { loadClips(); game.clipIndex = Math.min(game.clipIndex, Math.max(0, clips.length - 1)); game.phase = 'intro'; },
  play() { if (!['intro', 'playing'].includes(game.phase)) throw new Error('Not on a clip intro'); game.phase = 'playing'; game.lastResult = null; },
  'open-bets'() { if (!['intro', 'playing'].includes(game.phase)) throw new Error('Bets can only open from the clip'); openBets(); },
  'close-bets'() { if (game.phase !== 'betting') throw new Error('Bets are not open'); closeBets(); },
  reveal() { if (game.phase !== 'closed') throw new Error('Close bets first'); game.phase = 'revealing'; },
  revealed() {
    if (game.phase !== 'revealing') throw new Error('Not revealing');
    const clip = currentClip();
    if (clip.type === 'choice') settle(); else game.phase = 'judging';
  },
  judge(body) {
    if (game.phase !== 'judging') throw new Error('Not judging');
    if (!game.players[body.pid]) throw new Error('Unknown player');
    game.judgements[body.pid] = !!body.correct;
  },
  settle() { if (game.phase !== 'judging') throw new Error('Not judging'); settle(); },
  undo() {
    if (game.phase !== 'results' || !game.undo) throw new Error('Nothing to undo');
    for (const [pid, chips] of Object.entries(game.undo.players)) if (game.players[pid]) game.players[pid].chips = chips;
    game.undo = null; game.lastResult = null; game.roundsPlayed = Math.max(0, game.roundsPlayed - 1);
    game.phase = currentClip().type === 'open' ? 'judging' : 'closed';
  },
  leaderboard() { game.phase = 'leaderboard'; },
  next() {
    loadClips();
    game.bets = {}; game.judgements = {}; game.lastResult = null; game.undo = null;
    if (game.clipIndex + 1 >= clips.length) { game.phase = 'finished'; return; }
    game.clipIndex += 1; game.phase = 'intro';
  },
  goto(body) {
    loadClips();
    const i = Number(body.index);
    if (!Number.isInteger(i) || i < 0 || i >= clips.length) throw new Error('No such clip');
    clearTimeout(betTimer);
    game.clipIndex = i; game.phase = 'intro'; game.bets = {}; game.judgements = {}; game.lastResult = null; game.undo = null;
  },
  finish() { clearTimeout(betTimer); game.phase = 'finished'; },
  lobby() { clearTimeout(betTimer); game.phase = 'lobby'; },
  adjust(body) {
    const p = game.players[body.pid];
    if (!p) throw new Error('Unknown player');
    p.chips = Math.max(0, p.chips + Math.round(Number(body.delta) || 0));
  },
  kick(body) { delete game.players[body.pid]; delete game.bets[body.pid]; },
  'new-game'(body) { clearTimeout(betTimer); game = freshGame(!!body.keepPlayers); loadClips(); },
  // the host screen keeps a copy of the game; after a server restart it can put it back
  restore(body) {
    const g = body && body.game;
    if (!g || typeof g !== 'object' || !g.players || typeof g.players !== 'object') throw new Error('That backup looks broken');
    const players = {};
    for (const [id, p] of Object.entries(g.players)) {
      if (!p || typeof p !== 'object' || !/^[a-f0-9]{6,32}$/.test(id)) continue;
      players[id] = { id, name: cleanName(p.name) || 'Player', chips: Math.max(0, Math.round(Number(p.chips) || 0)), joinedAt: Number(p.joinedAt) || Date.now() };
    }
    clearTimeout(betTimer);
    loadClips();
    const fresh = freshGame(false);
    fresh.players = players;
    fresh.clipIndex = Math.min(Math.max(0, Number(g.clipIndex) || 0), Math.max(0, clips.length - 1));
    fresh.roundsPlayed = Number(g.roundsPlayed) || 0;
    fresh.phase = ['lobby', 'finished'].includes(g.phase) ? g.phase : (g.phase === 'leaderboard' || g.phase === 'results' ? 'leaderboard' : 'intro');
    game = fresh;
  },
};

// ---------------------------------------------------------------- views (what each screen is allowed to see)
function publicClip(clip, withAnswer) {
  if (!clip) return null;
  const c = {
    id: clip.id, round: clip.round, hint: clip.hint, caption: clip.caption, type: clip.type,
    options: clip.options, finale: clip.finale,
  };
  if (withAnswer) Object.assign(c, {
    file: clip.file, url: clip.file ? `/clips/${encodeURIComponent(clip.file)}` : '', available: clipFileExists(clip),
    in: clip.in, pause: clip.pause, out: clip.out, answer: clip.answer, answerText: clip.answerText,
    judging: clip.judging, source: clip.source,
  });
  return c;
}

function hostView() {
  const clip = currentClip();
  return {
    role: 'host',
    serverNow: Date.now(),
    phase: game.phase,
    config,
    clipIndex: game.clipIndex,
    clipCount: clips.length,
    clips: clips.map(c => ({ id: c.id, file: c.file, type: c.type, available: clipFileExists(c), finale: c.finale })),
    clipsError,
    clip: publicClip(clip, true),
    players: playersInOrder().map(p => ({
      id: p.id, name: p.name, chips: p.chips, online: onlineIds().has(p.id),
      locked: !!game.bets[p.id], bet: game.bets[p.id] || null, judged: game.judgements[p.id],
    })),
    betDeadline: game.betDeadline,
    lastResult: game.lastResult,
    canUndo: !!game.undo,
    pot: config.buyInPounds * Object.keys(game.players).length,
    join: joinInfo(),
    inCloud: IN_CLOUD,
    bootId: BOOT_ID,
    backup: { clipIndex: game.clipIndex, phase: game.phase, roundsPlayed: game.roundsPlayed, players: game.players },
  };
}

function playerView(pid) {
  const me = game.players[pid];
  const clip = currentClip();
  const view = {
    role: 'player',
    serverNow: Date.now(),
    phase: game.phase,
    known: !!me,
    config: { ante: config.ante, multiplierCap: config.multiplierCap, buyInPounds: config.buyInPounds },
    clip: publicClip(clip, false),
    clipNumber: game.clipIndex + 1,
    clipCount: clips.length,
    betDeadline: game.betDeadline,
    players: playersInOrder().map(p => ({ name: p.name, chips: p.chips, locked: !!game.bets[p.id], me: p.id === pid })),
  };
  if (me) {
    view.me = { name: me.name, chips: me.chips, bet: game.bets[pid] || null, limits: betLimits(me.chips, clip) };
    const sorted = playersInOrder().slice().sort((a, b) => b.chips - a.chips);
    view.me.rank = sorted.findIndex(p => p.id === pid) + 1;
    if (game.lastResult && ['results', 'leaderboard'].includes(game.phase)) {
      const row = game.lastResult.rows.find(r => r.pid === pid);
      view.result = {
        mine: row ? { correct: row.correct, delta: row.delta, amount: row.amount, auto: row.auto } : null,
        correctText: game.lastResult.correctText, multiplier: game.lastResult.multiplier,
        right: game.lastResult.right, wrong: game.lastResult.wrong,
      };
    }
  }
  return view;
}

// ---------------------------------------------------------------- live updates (server-sent events)
const clients = new Set();
function onlineIds() { const s = new Set(); for (const c of clients) if (c.pid) s.add(c.pid); return s; }
function sendTo(c) {
  const data = c.role === 'host' ? hostView() : playerView(c.pid);
  c.res.write(`event: state\ndata: ${JSON.stringify(data)}\n\n`);
}
function broadcast() { save(); for (const c of clients) sendTo(c); }
setInterval(() => { for (const c of clients) c.res.write(': keep-alive\n\n'); }, 15000);

// ---------------------------------------------------------------- network info
let PORT = Number(process.env.PORT) || config.port;
function lanAddresses() {
  const out = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if ((a.family !== 'IPv4' && a.family !== 4) || a.internal) continue;
      let score = 0;
      if (/^192\.168\./.test(a.address)) score += 3;
      else if (/^10\./.test(a.address)) score += 2;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(a.address)) score += 1;
      if (/wi-?fi|wlan|wireless|ethernet|^en\d|^eth\d|^wl/i.test(name)) score += 2;
      if (/vethernet|virtual|vmware|vbox|hyper-v|docker|wsl|tailscale|zerotier|vpn|bluetooth|loopback/i.test(name)) score -= 6;
      if (/^169\.254\./.test(a.address)) score -= 10;
      out.push({ name, address: a.address, score });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}
function joinInfo() {
  if (IN_CLOUD) return { port: PORT, urls: [] }; // the host screen uses its own web address instead
  const addrs = lanAddresses();
  return {
    port: PORT,
    urls: addrs.map(a => ({ name: a.name, url: `http://${a.address}:${PORT}/play` })),
  };
}

// ---------------------------------------------------------------- http
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
  '.m4v': 'video/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2',
};

function isLocal(req) {
  if (IN_CLOUD || req.headers['x-forwarded-for']) return false; // behind a proxy nothing counts as local
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}
function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function isHost(req, url) {
  if (isLocal(req)) return true;
  if (url.searchParams.get('key') === HOST_KEY || req.headers['x-host-key'] === HOST_KEY) return true;
  return !!HOST_TOKEN && cookies(req).aiaw_host === HOST_TOKEN;
}

function sendJSON(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function serveFile(req, res, baseDir, rel) {
  let filePath;
  try { filePath = path.resolve(baseDir, decodeURIComponent(rel)); } catch (e) { return sendJSON(res, 400, { error: 'Bad path' }); }
  if (!filePath.startsWith(baseDir + path.sep)) return sendJSON(res, 403, { error: 'Nope' });
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) return sendJSON(res, 404, { error: 'Not found' });
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      let start, end;
      if (m && m[1] !== '') { start = parseInt(m[1], 10); end = m[2] !== '' ? Math.min(parseInt(m[2], 10), st.size - 1) : st.size - 1; }
      else if (m && m[2] !== '') { start = Math.max(0, st.size - parseInt(m[2], 10)); end = st.size - 1; }
      if (!m || start > end || start >= st.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        return res.end();
      }
      res.writeHead(206, Object.assign(headers, { 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 }));
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(filePath, { start, end }).pipe(res);
    }
    res.writeHead(200, Object.assign(headers, { 'Content-Length': st.size }));
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 16 * 1024) { reject(new Error('Too big')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(new Error('Bad JSON')); }
    });
    req.on('error', reject);
  });
}

async function handleApi(req, res, url) {
  const route = url.pathname.replace(/^\/api\//, '');
  let body;
  try { body = req.method === 'POST' ? await readBody(req) : {}; } catch (e) { return sendJSON(res, 400, { error: e.message }); }

  if (route === 'ping') { res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end(); }

  if (route === 'host-login' && req.method === 'POST') {
    if (!HOST_TOKEN) return sendJSON(res, 400, { error: 'No dealer password is set on this server' });
    if (String(body.password || '') !== HOST_PASSWORD) {
      await new Promise(r => setTimeout(r, 800));
      return sendJSON(res, 401, { error: 'Wrong password' });
    }
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Set-Cookie': `aiaw_host=${HOST_TOKEN}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${secure}`,
    });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (route === 'join' && req.method === 'POST') {
    if (body.pid && game.players[body.pid]) return sendJSON(res, 200, { pid: body.pid, name: game.players[body.pid].name });
    let name = cleanName(body.name);
    if (!name) return sendJSON(res, 400, { error: 'Pop a name in first' });
    if (Object.keys(game.players).length >= MAX_PLAYERS) return sendJSON(res, 409, { error: 'The table is full' });
    const taken = new Set(Object.values(game.players).map(p => p.name.toLowerCase()));
    if (taken.has(name.toLowerCase())) {
      let n = 2; while (taken.has(`${name} ${n}`.toLowerCase())) n++;
      name = `${name.slice(0, 13)} ${n}`;
    }
    const pid = newId();
    game.players[pid] = { id: pid, name, chips: config.startingChips, joinedAt: Date.now() };
    broadcast();
    return sendJSON(res, 200, { pid, name });
  }

  if (route === 'bet' && req.method === 'POST') {
    const p = game.players[body.pid];
    if (!p) return sendJSON(res, 404, { error: 'You are not in this game — rejoin' });
    if (game.phase !== 'betting') return sendJSON(res, 409, { error: 'Bets are closed' });
    if (game.bets[p.id]) return sendJSON(res, 409, { error: 'Already locked in' });
    if (p.chips <= 0) return sendJSON(res, 409, { error: 'You are out of chips' });
    const clip = currentClip();
    const { min, max } = betLimits(p.chips, clip);
    const amount = Math.round(Number(body.amount));
    if (!Number.isFinite(amount) || amount < min || amount > max) return sendJSON(res, 400, { error: `Bet between ${min} and ${max}` });
    let answer;
    if (clip.type === 'choice') {
      answer = Number(body.answer);
      if (!Number.isInteger(answer) || answer < 0 || answer >= clip.options.length) return sendJSON(res, 400, { error: 'Pick an option' });
    } else {
      answer = String(body.answer || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120);
      if (!answer) return sendJSON(res, 400, { error: 'Type your guess first' });
    }
    game.bets[p.id] = { answer, amount, auto: false };
    if (allLockedIn()) closeBets();
    broadcast();
    return sendJSON(res, 200, { ok: true });
  }

  if (route === 'state' && req.method === 'GET') {
    if (url.searchParams.get('role') === 'host') {
      if (!isHost(req, url)) return sendJSON(res, 403, { error: 'Host screen only' });
      return sendJSON(res, 200, hostView());
    }
    return sendJSON(res, 200, playerView(url.searchParams.get('pid') || ''));
  }

  if (route.startsWith('host/') && req.method === 'POST') {
    if (!isHost(req, url)) return sendJSON(res, 403, { error: 'Host screen only' });
    const action = hostActions[route.slice(5)];
    if (!action) return sendJSON(res, 404, { error: 'Unknown action' });
    try { action(body); } catch (e) { return sendJSON(res, 409, { error: e.message }); }
    broadcast();
    return sendJSON(res, 200, { ok: true });
  }

  sendJSON(res, 404, { error: 'Unknown route' });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  if (p === '/events') {
    const role = url.searchParams.get('role') === 'host' ? 'host' : 'player';
    if (role === 'host' && !isHost(req, url)) return sendJSON(res, 403, { error: 'Host screen only' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 1500\n\n');
    const client = { res, role, pid: role === 'player' ? (url.searchParams.get('pid') || '') : null };
    clients.add(client);
    sendTo(client);
    if (client.pid && game.players[client.pid]) broadcast(); // host sees them come online
    req.on('close', () => { clients.delete(client); if (client.pid) broadcast(); });
    return;
  }
  if (p.startsWith('/api/')) return handleApi(req, res, url);
  if (p.startsWith('/clips/')) return serveFile(req, res, CLIPS_DIR, p.slice('/clips/'.length));
  if (p.startsWith('/static/')) return serveFile(req, res, PUBLIC_DIR, p.slice('/static/'.length));
  if (p === '/play' || p === '/play/') return serveFile(req, res, PUBLIC_DIR, 'play.html');
  if (p === '/healthz') return sendJSON(res, 200, { ok: true });
  if (p === '/host' || p === '/host/') {
    if (isHost(req, url)) return serveFile(req, res, PUBLIC_DIR, 'host.html');
    return serveFile(req, res, PUBLIC_DIR, 'host-login.html');
  }
  if (p === '/') {
    if (isHost(req, url)) return serveFile(req, res, PUBLIC_DIR, 'host.html');
    res.writeHead(302, { Location: '/play' });
    return res.end();
  }
  if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
  sendJSON(res, 404, { error: 'Not found' });
});

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

let attempts = 0;
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && attempts < 10) { attempts++; PORT++; setTimeout(() => server.listen(PORT, '0.0.0.0'), 50); return; }
  console.error('Could not start the server:', e.message);
  process.exit(1);
});
server.listen(PORT, '0.0.0.0', () => {
  const join = joinInfo();
  console.log('');
  console.log('  AWAY IN A WAGER is open for business');
  console.log('');
  if (IN_CLOUD) {
    console.log(`  Running in the cloud on port ${PORT}. Host screen: <your address>/host`);
    console.log(HOST_PASSWORD ? '  Dealer password is set.' : '  WARNING: no HOST_PASSWORD set, the host screen is locked.');
    return;
  }
  console.log(`  Host screen (this computer):  http://localhost:${PORT}`);
  console.log(`  Phones join at:               ${join.urls[0] ? join.urls[0].url : '(no network found — check your Wi-Fi)'}`);
  if (join.urls.length > 1) console.log(`  Other addresses:              ${join.urls.slice(1).map(u => u.url).join('  ')}`);
  console.log(`  Host key (for a second host screen): ${HOST_KEY}`);
  console.log('');
  console.log('  Leave this window open while you play. Close it to shut the casino.');
  console.log('');
  if (!NO_OPEN) openBrowser(`http://localhost:${PORT}`);
});
