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
const Race = require('./public/race.js');   // how a race runs, shared with the telly and the phones
const Lines = require('./public/lines.js'); // what the voiceover says, shared with the host screen

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const CLIPS_DIR = path.join(ROOT, 'clips');
const STATE_FILE = path.join(ROOT, 'game-state.json');
const args = process.argv.slice(2);
const FRESH = args.includes('--fresh');
const IN_CLOUD = !!(process.env.RENDER || process.env.CLOUD);
const NO_OPEN = args.includes('--no-open') || IN_CLOUD;
const MAX_PLAYERS = 12;

const DEFAULTS = {
  port: 7777, buyInPounds: 5, startingChips: 100, ante: 5, multiplierCap: 3, betSeconds: 30,
  minMultiplier: 0.5,         // being right always pays at least half your stake, even when everyone called it
  autoFlow: true,             // the game runs itself from start to finish; the dealer can still hold it or skip on
  introSeconds: 3.5,          // clip title card before the video rolls
  revealCountdownSeconds: 3,  // "Bets are in" countdown before the reveal
  judgeReviewSeconds: 10,     // time to veto the AI judge before it pays out
  resultsSeconds: 6,          // results on screen before it moves on
  countSeconds: 7,            // the chip count at the end of each round
  roundCardSeconds: 7,        // "Round 2: What Happens Next" title card
  quizBetSeconds: 15,         // Quick Fire: bet on the subject before you see the question
  quizAnswerSeconds: 15,      // Quick Fire: answer time once the question drops
  quizResultsSeconds: 6,      // Quick Fire: answer on screen, then straight to the next question
  quizBetCap: 20,             // Quick Fire: most you can bet on one question
  selfieSeconds: 75,          // Selfie: time to take and send the photo
  selfiePrize: 25,            // Selfie: the bank pays the winner this much
  selfieRevealSeconds: 4,     // Selfie: time each photo gets on the telly before the next
  bjBetSeconds: 15,           // Fast Blackjack: time to bet (or sit out)
  bjPlaySeconds: 25,          // Fast Blackjack: time to hit or stand
  bjBetCap: 25,               // Fast Blackjack: most you can bet on the hand
  bjCardSeconds: 5,           // Fast Blackjack: the quick title card
  raceBetSeconds: 45,         // The Race: time to read the card, pick a horse and back it
  raceBetCap: 20,             // The Race: most you can put on a horse
  carePackage: 0.15,          // run out of chips and the house sends you this much of what the leader's got (0 = you're out)
  carePackageMin: 10,         // ...but never less than this, so there's always something to bet with
  careSeconds: 8,             // how long the care package gets on the telly
  raceMaxWin: 100,            // The Race: the house limit, so one outsider can't end the night
  raceSeconds: 25,            // The Race: how long the winner takes to get round
  rlBetSeconds: 40,           // Roulette: time to pick your five numbers
  rlBetCap: 20,               // Roulette: most you can bet
  rlSpins: 3,                 // Roulette: spins on the same five numbers
  rlPays: 3,                  // Roulette: what one hit pays, times your stake
  rlSpinSeconds: 7,           // Roulette: how long the ball rolls
  rlShowSeconds: 2.6,         // Roulette: time to enjoy where it landed
  hlBetSeconds: 15,           // Higher or Lower: time to bet
  hlBetCap: 20,               // Higher or Lower: most you can bet
  hlTurnSeconds: 10,          // Higher or Lower: time to call each card
  hlFlipSeconds: 2.8,         // Higher or Lower: the card turns over
  hlPays: [0.5, 1, 2, 3, 5],  // Higher or Lower: winnings after 1, 2, 3, 4 and 5 right, times your stake
  blurSeconds: 20,            // Mystery picture: how long it takes to come into focus
  blurBetCap: 20,             // Mystery picture: most you can bet
  blurTop: 3,                 // Mystery picture: what an instant answer pays, sliding down to 1 as it clears
  cheeseWin: 3,               // Say Cheese: cheeses for the best photo
  cheeseSecond: 1,            // Say Cheese: cheeses for the runner-up
  cheeseFast: 2,              // Say Cheese: bonus for the first proper photo in, on the timed round
  aiModel: 'claude-haiku-5-5',
  aiMaxCalls: 100,            // hard cap per server run, so a bug can't burn API credit
  voModel: 'eleven_v3',       // voiceover: ElevenLabs model, falls back to eleven_multilingual_v2 if the account can't use it
  voVoice: 'onwK4e9ZLuTAKqWW03F9', // voiceover: default ElevenLabs voice (Daniel, a British broadcaster); pick another in dealer settings
  voMaxChars: 30000,          // voiceover: hard cap on characters sent to ElevenLabs per server run
};
const config = Object.assign({}, DEFAULTS, readJSON(path.join(ROOT, 'config.json'), {}));
const HOST_KEY = crypto.randomBytes(4).toString('hex');
const BOOT_ID = crypto.randomBytes(4).toString('hex'); // changes every time the server starts
// fingerprint of the screens' code: when it changes, phones reload themselves so nobody's stuck on an old version
const BUILD = crypto.createHash('sha1').update(fs.readdirSync(PUBLIC_DIR).filter(f => /\.(js|css|html)$/.test(f)).sort()
  .map(f => fs.readFileSync(path.join(PUBLIC_DIR, f), 'utf8')).join('|')).digest('hex').slice(0, 10);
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

// ---------------------------------------------------------------- the running order
// show.json lists the rounds in order. Each round is a segment: a run of clips, Quick Fire questions or selfie prompts.
// Everything gets flattened into one list (`clips`, the name stuck) so the game just walks through it.
let clips = [];
let segments = [];
let clipsError = null;
const SHOWS = ['show.json', 'show-2.json', 'show-3.json', 'show-cheese.json'].filter(f => fs.existsSync(path.join(ROOT, f)));
let showNames = [];
let theme = 'casino';                // 'casino', or 'cheese' for Say Cheese: no betting, just photos and wedges of cheese
const themeOf = (i) => { const t = (readJSON(path.join(ROOT, SHOWS[i] || SHOWS[0]), null) || {}).theme; return t === 'cheese' ? 'cheese' : 'casino'; };
const startingScore = (t) => (t === 'cheese' ? 0 : config.startingChips);
const pad2 = (n) => String(n).padStart(2, '0');
function readList(name) {
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, name), 'utf8'));
  if (!Array.isArray(raw)) throw new Error(`${name} must be a list`);
  return raw;
}
function normClip(c, i) {
  return {
    kind: 'clip',
    id: String(c.id || `CLIP-${i + 1}`),
    round: String(c.round || 'What Happens Next'),
    file: String(c.file || ''),
    yt: /^[\w-]{11}$/.test(c.yt || '') ? c.yt : '', // plays through YouTube's own player instead of a file
    credit: String(c.credit || ''),
    aspect: Number(c.aspect) || null, len: Number(c.len) || null,
    title: String(c.title || c.hint || c.id || ''),
    source: c.source || '',
    in: parseTime(c.in) || 0,
    pause: parseTime(c.pause),
    out: parseTime(c.out),
    sound: c.sound && /^[a-z_]+$/.test(c.sound.name || '') ? { name: c.sound.name, at: Number(c.sound.at) || 0 } : null, // for silent footage: one of ours, `at` seconds into the clip
    hint: String(c.hint || ''),
    caption: String(c.caption || ''),
    type: c.type === 'open' ? 'open' : 'choice',
    options: Array.isArray(c.options) ? c.options.map(String).slice(0, 6) : [],
    answer: Number.isInteger(c.answer) ? c.answer : null,
    answerText: String(c.answerText || ''),
    judging: String(c.judging || ''),
    finale: !!c.finale,
  };
}
function normQuestion(q, i) {
  const options = Array.isArray(q.options) ? q.options.map(String).slice(0, 4) : [];
  return {
    kind: 'quiz', type: 'choice',
    id: String(q.id || `QF-${pad2(i + 1)}`),
    category: String(q.category || 'General knowledge'), title: String(q.category || ''),
    caption: String(q.category || 'General knowledge'),
    question: String(q.question || ''),
    options, answer: Number.isInteger(q.answer) ? q.answer : 0,
    fact: String(q.fact || ''),
    finale: false,
  };
}
function normPicture(x, i) { // a blurred picture that comes into focus
  return {
    kind: 'blur', type: 'choice',
    id: String(x.id || `PIC-${pad2(i + 1)}`),
    category: String(x.category || 'Mystery picture'), title: String(x.answerText || x.category || ''), caption: String(x.category || 'Mystery picture'),
    question: String(x.question || 'What are you looking at?'),
    options: Array.isArray(x.options) ? x.options.map(String).slice(0, 4) : [], answer: Number.isInteger(x.answer) ? x.answer : 0,
    fact: String(x.fact || ''), focus: String(x.focus || '50% 50%'),
    image: x.image && x.image.file ? { file: String(x.image.file), aspect: Number(x.image.aspect) || 1, credit: String(x.image.credit || ''), alt: '' } : null,
    finale: false,
  };
}
function normRace(raw, id) { // the cartoon race makes up its own result; a real one has footage and a result that's already in the books
  const video = raw.video && /^[\w-]{11}$/.test(raw.video.yt || '') ? raw.video : null;
  const runners = (Array.isArray(raw.runners) ? raw.runners : []).slice(0, 12).map((x, i) => ({
    name: String(x.name || `Horse ${i + 1}`), odds: Math.max(0.1, Math.min(100, Number(x.odds) || 3)), form: String(x.form || ''),
    price: String(x.price || `${Number(x.odds) || 3}/1`), no: Number(x.no) || i + 1, jockey: String(x.jockey || ''), silk: x.silk && typeof x.silk === 'object' ? x.silk : null,
  }));
  if (runners.length < 2) return null;
  const item = { kind: 'race', type: 'choice', id, title: String(raw.race || 'The Race'), caption: String(raw.race || 'The Race'), about: String(raw.about || ''), story: String(raw.story || ''), runners, options: runners.map(x => x.name), finale: false };
  if (video) {
    const order = (Array.isArray(raw.result) ? raw.result : []).map(no => runners.findIndex(r => r.no === no)).filter(i => i >= 0);
    for (let i = 0; i < runners.length; i++) if (!order.includes(i)) order.push(i);
    Object.assign(item, { yt: video.yt, in: parseTime(video.in) || 0, out: parseTime(video.out), aspect: Number(video.aspect) || 16 / 9, len: Number(video.len) || null, credit: String(video.credit || ''), result: order, faded: Math.max(0, Number(raw.faded) || 0) });
  }
  return item;
}
function normSelfie(x, i) {
  return {
    kind: 'selfie', type: 'selfie',
    id: String(x.id || `SELFIE-${i + 1}`),
    prompt: String(x.prompt || 'Pull your best face'), title: String(x.prompt || ''),
    caption: String(x.prompt || 'Pull your best face'),
    brief: String(x.brief || ''),
    find: String(x.find || ''), double: !!x.double,       // Say Cheese extras: something to grab, a picture to copy, a before and after
    image: x.image && x.image.file ? { file: String(x.image.file), aspect: Number(x.image.aspect) || 1, credit: String(x.image.credit || ''), alt: String(x.image.alt || '') } : null,
    film: x.film && /^https:\/\/upload\.wikimedia\.org\//.test(x.film.src || '') ? x.film : null,
    toon: String(x.toon || ''), before: String(x.before || ''), after: String(x.after || ''),
    finale: false,
  };
}
function loadClips() {
  try {
    const allClips = readList('clips.json').map(normClip);
    const show = readJSON(path.join(ROOT, SHOWS[(game && game.show) || 0] || SHOWS[0]), null);
    showNames = SHOWS.map((f, i) => (readJSON(path.join(ROOT, f), null) || {}).name || `Game ${i + 1}`);
    const segs = show && Array.isArray(show.segments) && show.segments.length ? show.segments : [{ type: 'clips', title: 'What Happens Next' }];
    const items = []; const segList = []; theme = show && show.theme === 'cheese' ? 'cheese' : 'casino';
    for (const raw of segs) {
      const type = ['clips', 'quickfire', 'selfie', 'blackjack', 'race', 'roulette', 'hilo', 'blur'].includes(raw.type) ? raw.type : 'clips';
      let list = [];
      if (type === 'clips') {
        const exclude = new Set(raw.exclude || []);
        if (Array.isArray(raw.ids)) list = raw.ids.map(id => allClips.find(c => c.id === id)).filter(Boolean);
        else list = allClips.filter(c => !raw.round || c.round === raw.round);
        list = list.filter(c => !exclude.has(c.id)).map(c => Object.assign({}, c));
      } else if (type === 'quickfire') { list = readList(raw.file || 'quickfire.json').map(normQuestion); if (Array.isArray(raw.ids)) list = raw.ids.map(id => list.find(q => q.id === id)).filter(Boolean); }
      else if (type === 'blackjack') list = Array.from({ length: Math.max(1, Math.min(5, Number(raw.hands) || 1)) }, (_, i) => ({ kind: 'blackjack', type: 'blackjack', id: `BJ-${segList.length + 1}-${i + 1}`, caption: 'Fast Blackjack', finale: false }));
      else if (type === 'race') { const it = normRace(raw, `RACE-${segList.length + 1}`); if (it) list = [it]; }
      else if (type === 'roulette') list = [{ kind: 'roulette', type: 'roulette', id: `RL-${segList.length + 1}`, title: 'Roulette', caption: 'Roulette', finale: false }];
      else if (type === 'hilo') list = [{ kind: 'hilo', type: 'hilo', id: `HL-${segList.length + 1}`, title: 'Higher or Lower', caption: 'Higher or Lower', finale: false }];
      else if (type === 'blur') list = (Array.isArray(raw.pictures) ? raw.pictures : readList(raw.file || 'pictures.json')).map(normPicture).filter(x => !raw.ids || raw.ids.includes(x.id));
      else list = (Array.isArray(raw.photos) ? raw.photos : readList(raw.file || 'selfies.json')).map(normSelfie);
      if (Number.isInteger(raw.skip) && raw.skip > 0) list = list.slice(raw.skip);
      if (Number.isInteger(raw.take) && raw.take > 0) list = list.slice(0, raw.take);
      if (!list.length) continue;
      const segIndex = segList.length;
      const title = String(raw.title || (type === 'quickfire' ? 'Quick Fire' : type === 'selfie' ? 'Selfie' : type === 'blackjack' ? 'Fast Blackjack' : type === 'race' ? 'The Race' : type === 'roulette' ? 'Roulette' : type === 'hilo' ? 'Higher or Lower' : type === 'blur' ? 'Mystery Picture' : list[0].round));
      const interlude = type === 'blackjack';
      const roundNo = interlude ? null : segList.filter(x => !x.interlude).length + 1;
      segList.push({
        index: segIndex, type, title, interlude, roundNo, vo: String(raw.vo || ''),
        mode: String(raw.mode || ''), seconds: Math.max(0, Number(raw.seconds) || 0),
        scene: theme === 'cheese' ? `c${(roundNo - 1) % 5 + 1}` : { clips: /fail/i.test(title) ? 'aurora' : 'cinema', quickfire: 'fire', selfie: 'booth', blackjack: 'felt', race: 'race', roulette: 'felt', hilo: 'felt', blur: 'velvet' }[type],
        banner: String(raw.banner || (type === 'clips' ? 'What happens next?' : '')),
        rules: Array.isArray(raw.rules) ? raw.rules.map(String).slice(0, 4) : interlude ? ['One hand each, all against the dealer', 'Blackjack pays 3 to 2', `Max ${config.bjBetCap} chips`] : [],
        from: items.length, count: list.length,
      });
      list.forEach((it, k) => {
        it.seg = segIndex; it.n = k + 1; it.of = list.length; it.round = title; it.roundNo = roundNo; it.interlude = interlude; it.mode = String(raw.mode || '');
        items.push(it);
      });
    }
    clips = items; segments = segList;
    clipsError = null;
  } catch (e) {
    clipsError = `Running order problem: ${e.message}`;
    console.error(clipsError);
  }
}
function clipFileExists(clip) {
  if (clip && clip.kind === 'clip' && clip.yt) return true;
  if (!clip || clip.kind !== 'clip' || !clip.file) return false;
  const p = path.resolve(CLIPS_DIR, clip.file);
  return p.startsWith(CLIPS_DIR + path.sep) && fs.existsSync(p);
}
function currentClip() { return clips[game.clipIndex] || null; }
function currentSeg() { const c = currentClip(); return c ? segments[c.seg] || null : null; }
function lastOfSegment() { const c = currentClip(); return !c || c.n >= c.of; }

// ---------------------------------------------------------------- game state
function freshGame(keepPlayers) {
  const players = {};
  if (keepPlayers && game) {
    for (const p of Object.values(game.players)) players[p.id] = Object.assign({}, p, { chips: startingScore(themeOf(game.show)), peasant: false });
  }
  return {
    phase: 'lobby',
    show: (game && game.show) || 0, // which running order: 0 = show.json, 1 = show-2.json
    clipIndex: 0,
    players,          // id -> { id, name, chips, joinedAt }
    bets: {},         // id -> { answer, amount, auto }
    judgements: {},   // id -> true | false   (open answers)
    judgeNotes: {},   // id -> the AI judge's one-liner
    aiStatus: null,   // null | 'thinking' | 'done' | 'failed' | 'off'
    betDeadline: null,
    autoAt: null,     // when the game will move itself on, and to what
    autoLabel: null,
    lastResult: null,
    undo: null,       // chip snapshot from before the last payout
    roundsPlayed: 0,
    betTotal: 0,      // length of the current countdown, for the timer rings
    roundCardFor: null, // which round's title card has been shown
    snapped: {},      // selfie round: who's sent a photo
    selfie: null,     // selfie round: the judge's verdict
    bj: null,         // blackjack: the shoe, the dealer and everyone's hand
    care: null,       // who's just been sent a care package, and how much
    race: null,       // the race: seed, finishing order and when it's off
    rl: null,         // roulette: the spins
    hl: null,         // higher or lower: the cards and who's still in
    askAt: 0,         // when the question or the picture went up, for paying out on speed
  };
}

let game = null;
game = (!FRESH && readJSON(STATE_FILE, null)) || freshGame(false);
if (!game.players) game = freshGame(false);
// If the server restarted mid-clip, park the game on that clip's intro so the host can replay it.
if (['playing', 'betting', 'closed', 'revealing', 'judging', 'asking', 'snapping', 'selfie-judging', 'gallery', 'round', 'bj-play', 'bj-dealer', 'racing', 'spinning', 'hl-pick', 'hl-flip'].includes(game.phase)) {
  game.phase = 'intro'; game.bets = {}; game.judgements = {}; game.judgeNotes = {}; game.aiStatus = null; game.betDeadline = null;
}
if (game.phase === 'care') game.phase = 'leaderboard'; // they've already had the chips
game.care = null; game.snapped = {}; game.selfie = null; game.bj = null; game.race = null; game.rl = null; game.hl = null;
game.autoAt = null; game.autoLabel = null;
if (!game.judgeNotes) game.judgeNotes = {};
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
function activePlayers() { return playersInOrder().filter(p => p.chips > 0 || theme === 'cheese'); }

function betLimits(chips, clip) {
  if (chips <= 0) return { min: 0, max: 0 };
  const min = Math.min(config.ante, chips);
  let max = clip && clip.finale ? chips : chips - 1; // no all-in until the finale
  if (clip && clip.kind === 'quiz') max = Math.min(max, config.quizBetCap);
  if (clip && clip.kind === 'blackjack') max = Math.min(max, config.bjBetCap, Math.floor(chips / 2) || 1); // room to double
  if (clip && clip.kind === 'race') max = Math.min(max, config.raceBetCap);
  if (clip && clip.kind === 'roulette') max = Math.min(max, config.rlBetCap);
  if (clip && clip.kind === 'hilo') max = Math.min(max, config.hlBetCap);
  if (clip && clip.kind === 'blur') max = Math.min(max, config.blurBetCap);
  if (max < min) max = min;
  return { min, max };
}

// ---------------------------------------------------------------- scoring
// You win stake × (wrong ÷ right), capped, and never less than the minimum. Wrong answers lose their stake. The bank covers the rest.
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
  const multiplier = right ? Math.min(Math.max(raw, config.minMultiplier), config.multiplierCap) : 0;
  const beforeChips = Object.fromEntries(Object.values(game.players).map(p => [p.id, p.chips]));
  game.undo = { players: beforeChips };
  for (const r of rows) {
    r.delta = r.correct ? Math.round(r.amount * multiplier) : -r.amount;
    game.players[r.pid].chips = Math.max(0, r.before + r.delta);
    r.after = game.players[r.pid].chips;
  }
  rows.sort((a, b) => b.delta - a.delta);
  for (const r of rows) r.note = game.judgeNotes[r.pid] || '';
  game.lastResult = {
    clipId: clip.id, right, wrong, raw, multiplier, capped: raw > config.multiplierCap,
    correctText: clip.type === 'choice' ? (clip.options[clip.answer] || '') : clip.answerText,
    correctIndex: clip.type === 'choice' ? clip.answer : null,
    rows, beforeChips, highlights: highlights(rows, beforeChips, right, wrong),
  };
  game.lastResult.kind = clip.kind;
  game.roundsPlayed += 1;
  game.phase = 'results';
  afterResults(clip.kind === 'quiz' ? config.quizResultsSeconds : config.resultsSeconds);
}
// where to go once everyone's seen the result: the next clip or question if there's more of this round, otherwise the chip count
function afterResults(seconds) {
  if (lastOfSegment()) scheduleAuto(seconds, theme === 'cheese' ? 'Cheese count' : 'Chip count', () => { if (game.phase === 'results') toCountVia(); });
  else scheduleAuto(seconds, { quiz: 'Next question', selfie: theme === 'cheese' ? 'Next photo' : 'Next prompt', blur: 'Next picture' }[currentClip().kind] || 'Next clip', () => { if (game.phase === 'results') nextItemVia(); });
}
// Nobody sits out the rest of the night. Lose your last chip and the house sends a care package, sized off whatever the leader's got.
// The leader doesn't pay for it. You do: you're The Peasant until the game's over.
function careFor(after) {
  if (theme === 'cheese' || !(config.carePackage > 0) || game.clipIndex + 1 >= clips.length) return false; // no handouts once it's all over
  const all = playersInOrder(); const skint = all.filter(p => p.chips <= 0); if (!skint.length) return false;
  const pot = Math.max(...all.map(p => p.chips)); const share = Math.round(pot * config.carePackage); const amount = Math.max(config.carePackageMin, share); const leader = all.find(p => p.chips === pot);
  const R = game.lastResult; if (R) R.highlights = (R.highlights || []).filter(x => x.kind !== 'bust');
  const gifts = skint.map(p => { const again = !!p.peasant; p.chips = amount; p.peasant = true; if (R && R.beforeChips) R.beforeChips[p.id] = 0; return { pid: p.id, name: p.name, again }; });
  game.care = { gifts, amount, percent: pot > 0 && amount === share ? Math.round(config.carePackage * 100) : null, leader: pot > 0 ? leader.name : '', at: Date.now(), after };
  game.undo = null; game.phase = 'care';
  scheduleAuto(config.careSeconds, after === 'count' ? 'Chip count' : 'Carry on', () => { if (game.phase === 'care') careDone(); });
  return true;
}
function careDone() { const after = game.care && game.care.after; game.care = null; if (after === 'count') toCount(); else nextItem(); }
// the two ways out of a result, by way of the poorhouse if anyone needs it
function toCountVia() { if (!careFor('count')) toCount(); }
function nextItemVia() { if (!careFor('next')) nextItem(); }
function toCount() {
  game.phase = 'leaderboard';
  const last = game.clipIndex + 1 >= clips.length;
  scheduleAuto(config.countSeconds + (last ? 1 : 0), last ? 'The winner' : 'Next round', () => { if (game.phase === 'leaderboard') nextItemVia(); });
}

// pop-up cards for the chip count: who's leading, who called it, who's in trouble
function highlights(rows, beforeChips, right, wrong) {
  const cards = [];
  const name = (id) => (game.players[id] ? game.players[id].name : 'Someone');
  const leader = (chips) => {
    const sorted = Object.entries(chips).sort((a, b) => b[1] - a[1]);
    if (!sorted.length || (sorted[1] && sorted[1][1] === sorted[0][1])) return null; // tied at the top
    return sorted[0][0];
  };
  const afterChips = Object.fromEntries(Object.values(game.players).map(p => [p.id, p.chips]));
  const was = leader(beforeChips), now = leader(afterChips);
  if (now && now !== was) cards.push({ kind: 'lead', text: `${name(now)} takes the lead` });
  if (right === 1 && wrong >= 2) {
    const r = rows.find(x => x.correct);
    cards.push({ kind: 'lone', text: `${r.name} was the only one who called it (+${r.delta})` });
  } else {
    const best = rows.filter(r => r.delta > 0).sort((a, b) => b.delta - a.delta)[0];
    if (best) cards.push({ kind: 'win', text: `Biggest win: ${best.name} +${best.delta}` });
  }
  if (right === 0 && rows.length) cards.push({ kind: 'bank', text: `Nobody saw that coming. The bank takes ${rows.reduce((t, r) => t + r.amount, 0)} chips` });
  if (wrong === 0 && rows.length > 1) cards.push({ kind: 'easy', text: 'Everyone called it. Too easy' });
  for (const r of rows) {
    if (r.after === 0) cards.push({ kind: 'bust', text: `${r.name} is bust` });
    else if (r.after <= 20 && r.before > 20) cards.push({ kind: 'low', text: `${r.name}'s down to their last ${r.after}` });
  }
  return cards.slice(0, 3);
}

// ---------------------------------------------------------------- the game moving itself along
let autoTimer = null; let autoFn = null;
// the voiceover's still talking: push the countdown back a touch so it isn't cut off
function extendAuto(untilMs, phaseWas) {
  if (!autoTimer || !game.autoAt || game.phase !== phaseWas) return false;
  const at = Math.min(Date.now() + 25000, Math.max(game.autoAt, untilMs));
  if (at <= game.autoAt + 50) return false;
  clearTimeout(autoTimer); game.autoAt = at;
  autoTimer = setTimeout(autoFn, at - Date.now());
  return true;
}
function cancelAuto() { clearTimeout(autoTimer); autoTimer = null; game.autoAt = null; game.autoLabel = null; }
function scheduleAuto(seconds, label, fn) {
  cancelAuto();
  if (!config.autoFlow) return;
  game.autoAt = Date.now() + seconds * 1000; game.autoLabel = label;
  autoFn = () => {
    autoTimer = null; game.autoAt = null; game.autoLabel = null;
    try { fn(); } catch (e) { console.error('auto step failed:', e.message); }
    broadcast();
  };
  autoTimer = setTimeout(autoFn, seconds * 1000);
}

// ---------------------------------------------------------------- AI judge (typed answers)
const AI_BASE = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
const AI_MODEL = process.env.AI_MODEL || config.aiModel;
let aiCalls = 0; let aiToken = 0;
function aiAvailable() { return !!process.env.ANTHROPIC_API_KEY && aiCalls < config.aiMaxCalls; }

let aiLast = null; // how the last call went, in words the dealer can use
function aiTrouble(status, text) {
  if (/credit balance|billing/i.test(text)) return 'the API credit\'s run out';
  if (status === 401 || status === 403) return 'the API key isn\'t working';
  if (/usage limit|spend/i.test(text)) return 'the API spending limit\'s been hit';
  if (status === 404) return 'the API doesn\'t know that model';
  if (status === 429) return 'too many requests at once';
  if (status >= 500) return 'Claude\'s servers are busy';
  return `API error ${status}`;
}
// Asks, then hands the text to read(), which throws if it isn't a proper answer. One more go if it's the sort of thing that might work second time.
async function askClaude(system, user, read, timeoutMs = 25000) {
  // Claude thinks before it answers and the thinking comes out of max_tokens, so leave it plenty of room and ask for less of it
  let extra = { output_config: { effort: 'low' } };
  for (let go = 1; ; go++) {
    let again = true; let why = 'it didn\'t answer';
    try {
      aiCalls += 1;
      const send = (headers) => fetch(`${AI_BASE}/v1/messages`, {
        method: 'POST', body: JSON.stringify({ model: AI_MODEL, max_tokens: 8000, ...extra, system, messages: [{ role: 'user', content: user }] }), signal: AbortSignal.timeout(timeoutMs),
        headers: Object.assign({ 'content-type': 'application/json', 'anthropic-version': '2023-06-01' }, headers),
      });
      const key = { 'x-api-key': process.env.ANTHROPIC_API_KEY };
      let r = await send(key);
      if (r.status === 401) r = await send({ authorization: `Bearer ${process.env.ANTHROPIC_API_KEY}` });
      if (r.status === 400 && extra) { // an older model set with AI_MODEL might not know about effort
        const t = await r.text();
        if (!/output_config|effort/i.test(t)) { why = aiTrouble(400, t); again = false; throw new Error(`Claude API 400: ${t.slice(0, 200)}`); }
        extra = null; r = await send(key);
      }
      if (!r.ok) { const t = await r.text(); why = aiTrouble(r.status, t); again = r.status === 408 || r.status === 429 || r.status >= 500; throw new Error(`Claude API ${r.status}: ${t.slice(0, 200)}`); }
      const j = await r.json();
      why = j.stop_reason === 'max_tokens' ? 'it ran out of room to answer' : j.stop_reason === 'refusal' ? 'it wouldn\'t judge these' : 'its answer made no sense';
      const out = read((j.content || []).filter(c => c.type === 'text').map(c => c.text).join(''));
      aiLast = 'ok';
      return out;
    } catch (e) {
      if (e.name === 'TimeoutError' || e.name === 'AbortError') why = 'it took too long';
      aiLast = why; e.why = why;
      if (!again || go >= 2 || !aiAvailable()) throw e;
      console.error('Claude, first go:', e.message);
      await new Promise(done => setTimeout(done, 700));
    }
  }
}

function parseVerdicts(text) {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('No JSON in the judge\'s answer');
  const j = JSON.parse(m[0]);
  if (!Array.isArray(j.verdicts)) throw new Error('Judge answer had no verdicts');
  return j.verdicts;
}

async function runAiJudge() {
  const clip = currentClip();
  const entries = Object.entries(game.bets).filter(([, b]) => b.answer).map(([pid, b], i) => ({ ref: `g${i + 1}`, pid, answer: b.answer }));
  if (!entries.length) { game.aiStatus = 'done'; return afterJudging(); }
  if (!aiAvailable()) { game.aiStatus = 'off'; return; }
  const token = ++aiToken;
  game.aiStatus = 'thinking';
  broadcast();
  const system = 'You judge a party betting game called Away in a Wager. Players watched a video that froze just before the key moment, then typed what they think happens next. '
    + 'Judge each guess against what actually happened, using the judging guide. A guess wins only if it clearly describes the key event; hedged guesses that list several outcomes do not win. '
    + 'Spelling and slang do not matter. Apply the guide\'s "if nobody nails it" rule only when no guess wins outright, and then pick the single closest guess. '
    + 'For each guess write a cheeky one-line reason for the telly, at most 12 words, British English, no swearing. '
    + 'Reply with JSON only, exactly: {"verdicts":[{"ref":"g1","correct":true,"reason":"..."}]}';
  const user = [
    `Caption shown before the freeze: ${clip.caption}`,
    clip.hint ? `Video title (may be a red herring): ${clip.hint}` : '',
    `What actually happens: ${clip.answerText}`,
    clip.judging ? `Judging guide:\n${clip.judging}` : '',
    'Guesses:',
    ...entries.map(e => `${e.ref}: ${JSON.stringify(e.answer)}`),
  ].filter(Boolean).join('\n');
  try {
    const verdicts = await askClaude(system, user, parseVerdicts);
    if (token !== aiToken || game.phase !== 'judging') return; // the host moved on without it
    for (const v of verdicts) {
      const e = entries.find(x => x.ref === v.ref);
      if (!e) continue;
      game.judgements[e.pid] = !!v.correct;
      game.judgeNotes[e.pid] = String(v.reason || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 120);
    }
    game.aiStatus = 'done';
    afterJudging();
  } catch (e) {
    console.error('AI judge failed:', e.message);
    if (token !== aiToken || game.phase !== 'judging') return;
    game.aiStatus = 'failed';
  }
  broadcast();
}
function afterJudging() {
  scheduleAuto(config.judgeReviewSeconds, 'Pay out', () => { if (game.phase === 'judging') settle(); });
}

// ---------------------------------------------------------------- voiceover (ElevenLabs)
// The key lives on the server only (ELEVENLABS_API_KEY). The host screen asks for a line, gets an mp3 back and keeps its own copy,
// so each line is only ever paid for once per laptop.
const VO_BASE = (process.env.ELEVENLABS_BASE_URL || 'https://api.elevenlabs.io').replace(/\/$/, '');
const VO_CACHE = new Map(); // hash -> mp3 buffer
let voChars = 0; let voModel = config.voModel;
function voAvailable() { return !!process.env.ELEVENLABS_API_KEY && voChars < config.voMaxChars; }
async function speakLine(text, voice) {
  const key = crypto.createHash('sha1').update(`${voice}|${text}`).digest('hex');
  if (VO_CACHE.has(key)) return VO_CACHE.get(key);
  if (!voAvailable()) throw new Error(process.env.ELEVENLABS_API_KEY ? 'Voiceover has hit its limit for tonight' : 'No ElevenLabs key on this server');
  const ask = (model) => fetch(`${VO_BASE}/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, {
    method: 'POST', signal: AbortSignal.timeout(30000),
    headers: { 'content-type': 'application/json', 'xi-api-key': process.env.ELEVENLABS_API_KEY },
    body: JSON.stringify({ text, model_id: model }),
  });
  let r = await ask(voModel);
  if ((r.status === 400 || r.status === 403 || r.status === 422) && voModel !== 'eleven_multilingual_v2') {
    const why = (await r.text()).slice(0, 200);
    if (/model/i.test(why)) { console.error(`Voiceover: ${voModel} refused, using eleven_multilingual_v2`); voModel = 'eleven_multilingual_v2'; r = await ask(voModel); }
    else throw new Error(`ElevenLabs ${r.status}: ${why}`);
  }
  if (!r.ok) {
    const why = (await r.text()).slice(0, 200);
    throw new Error(r.status === 401 ? 'ElevenLabs didn\'t accept the key' : /quota/i.test(why) ? 'ElevenLabs is out of credit' : `ElevenLabs ${r.status}: ${why}`);
  }
  const buf = Buffer.from(await r.arrayBuffer());
  voChars += text.length;
  if (VO_CACHE.size > 400) VO_CACHE.delete(VO_CACHE.keys().next().value);
  VO_CACHE.set(key, buf);
  return buf;
}
async function listVoices() {
  if (!process.env.ELEVENLABS_API_KEY) return [];
  const r = await fetch(`${VO_BASE}/v1/voices`, { headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(r.status === 401 ? 'The key can\'t list voices, but it may still speak' : `ElevenLabs ${r.status}`);
  const j = await r.json();
  return (j.voices || []).map(v => ({ id: v.voice_id, name: v.name, about: [v.labels && v.labels.accent, v.labels && (v.labels.descriptive || v.labels.description), v.labels && v.labels.use_case].filter(Boolean).join(', ') }));
}
// real footage loops can replace the drawn backgrounds: drop lobby.mp4, fire.mp4 and so on into public/scenes
function sceneVideos() { try { return fs.readdirSync(path.join(PUBLIC_DIR, 'scenes')).filter(f => /\.mp4$/i.test(f)).map(f => f.replace(/\.mp4$/i, '')); } catch (e) { return []; } }

// ---------------------------------------------------------------- selfie round
// Photos live in memory only, never on disk, and get binned when the prompt's done.
let selfies = {}; // pid -> { buf, at }
function binSelfies() { selfies = {}; game.snapped = {}; }
function openSnaps() {
  cancelAuto();
  binSelfies();
  game.selfie = null; game.lastResult = null;
  const secs = (currentSeg() && currentSeg().seconds) || config.selfieSeconds;
  game.betTotal = secs;
  game.betDeadline = Date.now() + secs * 1000;
  game.phase = 'snapping';
  clearTimeout(betTimer);
  betTimer = setTimeout(() => { if (game.phase === 'snapping') { closeSnaps(); broadcast(); } }, secs * 1000 + 300);
}
function closeSnaps() {
  clearTimeout(betTimer);
  game.betDeadline = null;
  const entries = playersInOrder().filter(p => selfies[p.id]).map(p => p.id);
  game.selfie = { times: Object.fromEntries(entries.map(id => [id, selfies[id].at])), entries, order: entries.slice(), roasts: {}, winner: null, second: null, skipped: [], reason: '', status: 'thinking' };
  // a before and after: the after gets shown while Claude judges, so don't cut it off
  const item = currentClip(); const f = item.film;
  game.selfie.holdUntil = Date.now() + (item.mode !== 'after' ? 0 : f ? (f.to - f.from) / (f.rate || 1) * 1000 + 6500 : 7500);
  game.phase = 'selfie-judging';
  runSelfieJudge();
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function toGallery() {
  const sv = game.selfie; const wait = (sv.holdUntil || 0) - Date.now();
  if (wait > 0) { // the after's still on screen
    sv.holdUntil = 0; clearTimeout(betTimer);
    betTimer = setTimeout(() => { if (game.phase === 'selfie-judging' && game.selfie === sv) { toGallery(); broadcast(); } }, wait);
    return;
  }
  if (sv.winner) sv.order = shuffle(sv.entries.filter(id => id !== sv.winner)).concat([sv.winner]); // winner revealed last
  game.phase = 'gallery';
  if (sv.winner) scheduleAuto(sv.order.length * config.selfieRevealSeconds + 9, theme === 'cheese' ? 'Handing over the cheese' : 'Pay the winner', () => { if (game.phase === 'gallery') crown(game.selfie.winner); });
}
async function runSelfieJudge() {
  const item = currentClip(); const sv = game.selfie;
  if (!sv.entries.length) { sv.status = 'empty'; return toGallery(); }
  if (sv.entries.length === 1) { sv.winner = sv.entries[0]; sv.reason = 'Uncontested. A walkover. Still counts.'; sv.status = 'done'; return toGallery(); }
  if (!aiAvailable()) { sv.status = 'off'; sv.why = process.env.ANTHROPIC_API_KEY ? 'it\'s had all its goes for tonight' : 'there\'s no API key'; return toGallery(); }
  const token = ++aiToken;
  broadcast();
  const refs = sv.entries.map((pid, i) => ({ ref: `p${i + 1}`, pid }));
  const cheese = theme === 'cheese';
  const system = cheese ? cheeseJudge(item) : 'You are the judge of the Selfie round in Away in a Wager, a Christmas party betting game. Everyone took a photo for the same prompt. '
    + 'Pick exactly ONE winner using the judging brief. Your decision is final and you deliver it with total, ridiculous authority. '
    + 'Write a roast for every photo: at most 14 words, cheeky, British English, no swearing. '
    + 'Roast the performance only: the expression, the commitment, the pose, the props, the chaos in the background. '
    + 'Never comment on anyone\'s looks, body, weight, age, skin, hair, gender, or anything else they cannot change. Never guess who anyone is. '
    + 'A photo with no attempt at the prompt (blank, a ceiling, a thumb) cannot win, and its roast can say so. '
    + 'The winner reason is one line, at most 18 words, as if announcing a prestigious award. '
    + 'Reply with JSON only, exactly: {"winner":"p1","reason":"...","roasts":[{"ref":"p1","roast":"..."}]}';
  const content = [];
  if (item.image) { // show Claude the painting everyone's copying
    const pic = await refImage(item);
    content.push({ type: 'text', text: `The picture everyone is copying (${item.image.credit}). What is in it: ${item.image.alt}` });
    if (pic) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: pic.toString('base64') } });
    if (token !== aiToken || game.phase !== 'selfie-judging') return;
  }
  if (item.after) content.push({ type: 'text', text: `The BEFORE everyone was shown: ${item.before}\nThe real AFTER, which they had to guess: ${item.after}` });
  content.push({ type: 'text', text: `Prompt: ${item.find ? `Grab this: ${item.find}. Then: ` : ''}${item.prompt}` + (item.brief ? `\nJudging brief: ${item.brief}` : '') + `\n${refs.length} photos follow.` });
  for (const r of refs) {
    content.push({ type: 'text', text: `Photo ${r.ref}:` });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: selfies[r.pid].buf.toString('base64') } });
  }
  content.push({ type: 'text', text: 'Judge them now. JSON only.' });
  try {
    const j = await askClaude(system, content, (text) => {
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) throw new Error('No JSON in the selfie verdict');
      const v = JSON.parse(m[0]);
      if (!refs.some(x => x.ref === v.winner)) throw new Error('The judge picked nobody');
      return v;
    }, 35000);
    if (token !== aiToken || game.phase !== 'selfie-judging') return;
    const clean = (t, n) => String(t || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
    for (const r of (Array.isArray(j.roasts) ? j.roasts : [])) {
      const hit = refs.find(x => x.ref === r.ref);
      if (hit) sv.roasts[hit.pid] = clean(r.roast, 140);
    }
    const win = refs.find(x => x.ref === j.winner);
    if (cheese) {
      sv.skipped = (Array.isArray(j.skipped) ? j.skipped : []).map(x => refs.find(y => y.ref === x)).filter(x => x && x !== win).map(x => x.pid);
      const two = refs.find(x => x.ref === j.second); if (two && two !== win && !sv.skipped.includes(two.pid)) sv.second = two.pid;
    }
    sv.winner = win.pid; sv.reason = clean(j.reason, 160); sv.status = 'done';
    toGallery();
  } catch (e) {
    console.error('Selfie judge failed:', e.message);
    if (token !== aiToken || game.phase !== 'selfie-judging') return;
    sv.status = 'failed'; sv.why = e.why || '';
    toGallery();
  }
  broadcast();
}
// what Claude's told when it's judging Say Cheese
function cheeseJudge(item) {
  const job = { hunt: 'Everyone raced to find an object and then acted out a film scene with it.', animal: 'Everyone did their best impression of an animal.', copy: 'Everyone tried to match the pose and expression in a famous painting.', after: 'Everyone saw a BEFORE picture and posed what they thought the AFTER would be.' }[item.mode] || 'Everyone acted out the same situation.';
  return 'You are the judge of Say Cheese, a silly Christmas photo game played by friends and family. ' + job + ' '
    + 'Pick exactly ONE winner and, if there are three or more photos, ONE runner-up, using the judging brief. Your decision is final and you deliver it with total, ridiculous authority. '
    + 'Write a roast for every photo: at most 14 words, cheeky, British English, no swearing. An occasional cheese or mouse pun is welcome, never forced. '
    + 'Roast the performance only: the expression, the commitment, the pose, the props, the chaos in the background. '
    + 'Never comment on anyone\'s looks, body, weight, age, skin, hair, gender, or anything else they cannot change. Never guess who anyone is. '
    + 'List in "skipped" any photo with no attempt at the prompt (blank, a ceiling, a thumb' + (item.find ? ', or no object in the shot' : '') + '). A skipped photo cannot win or come second, unless every photo is one. '
    + 'The winner reason is one line, at most 18 words, as if announcing a prestigious award. '
    + 'Reply with JSON only, exactly: {"winner":"p1","second":"p2","skipped":[],"reason":"...","roasts":[{"ref":"p1","roast":"..."}]}';
}
// Say Cheese scoring: best photo, runner-up, and a bonus for the first proper photo in on the timed round
function crownCheese(pid) {
  const item = currentClip(); const sv = game.selfie; const p = game.players[pid]; if (!p) throw new Error('Pick a winner first');
  if (sv.winner !== pid) { sv.winner = pid; if (sv.second === pid) sv.second = null; }
  const x = item.double ? 2 : 1; const beforeChips = Object.fromEntries(Object.values(game.players).map(q => [q.id, q.chips])); game.undo = { players: beforeChips };
  const got = {}; const give = (id, n, why) => { if (!id || !game.players[id]) return; (got[id] = got[id] || []).push({ n, why }); game.players[id].chips += n; };
  give(pid, config.cheeseWin * x, 'Best photo'); give(sv.second, config.cheeseSecond * x, 'Runner-up');
  const quick = item.mode === 'hunt' ? sv.entries.filter(id => !sv.skipped.includes(id)).sort((a, b) => (sv.times[a] || 0) - (sv.times[b] || 0))[0] : null; give(quick, config.cheeseFast * x, 'Fastest');
  const rows = Object.entries(got).map(([id, w]) => ({ pid: id, name: game.players[id].name, answer: null, amount: 0, auto: false, correct: id === pid, before: beforeChips[id], delta: w.reduce((t, y) => t + y.n, 0), after: game.players[id].chips, why: w.map(y => y.why), note: id === pid ? sv.reason : '' })).sort((a, b) => b.delta - a.delta);
  const cards = highlights(rows, beforeChips, 1, 0).filter(c => c.kind === 'lead');
  if (quick && quick !== pid) cards.push({ kind: 'win', text: `${game.players[quick].name} was quickest off the mark` });
  game.lastResult = { kind: 'selfie', clipId: item.id, right: 1, wrong: Math.max(0, sv.entries.length - 1), raw: 0, multiplier: 0, capped: false, correctText: `${p.name} wins it`, correctIndex: null, reason: sv.reason, winner: pid, prize: config.cheeseWin * x, rows, beforeChips, highlights: cards };
  game.roundsPlayed += 1; game.phase = 'results';
  afterResults(config.resultsSeconds + 2);
}
// the paintings: out of copyright, fetched from Wikimedia Commons once and kept in memory. A copy in public/cheese/ wins if there is one.
const COMMONS = (process.env.COMMONS_BASE_URL || 'https://commons.wikimedia.org').replace(/\/$/, '');
const refUrl = (item) => `${COMMONS}/wiki/Special:FilePath/${encodeURIComponent(item.image.file)}?width=960`;
const refCache = {};
function refImage(item) {
  for (const dir of ['cheese', 'pictures']) { const own = path.join(PUBLIC_DIR, dir, `${item.id}.jpg`); if (fs.existsSync(own)) return Promise.resolve(fs.readFileSync(own)); }
  if (!refCache[item.id]) refCache[item.id] = fetch(refUrl(item), { headers: { 'User-Agent': 'AwayInAWager/1.0 (https://github.com/jak2222/away-in-a-wager)' }, signal: AbortSignal.timeout(15000) })
    .then(async (r) => { if (!r.ok || !/jpeg/.test(r.headers.get('content-type') || '')) throw new Error(`Commons ${r.status}`); return Buffer.from(await r.arrayBuffer()); })
    .catch((e) => { console.error('Painting didn\'t load:', e.message); delete refCache[item.id]; return null; });
  return refCache[item.id];
}
function fetchRefs() { for (const c of clips) if (c.image) refImage(c); }
function crown(pid) {
  if (theme === 'cheese') return crownCheese(pid);
  const item = currentClip(); const sv = game.selfie;
  const p = game.players[pid];
  if (!p) throw new Error('Pick a winner first');
  sv.winner = pid;
  const beforeChips = Object.fromEntries(Object.values(game.players).map(x => [x.id, x.chips]));
  game.undo = { players: beforeChips };
  const prize = config.selfiePrize;
  p.chips += prize;
  game.lastResult = {
    kind: 'selfie', clipId: item.id, right: 1, wrong: Math.max(0, sv.entries.length - 1), raw: 0, multiplier: 0, capped: false,
    correctText: `${p.name} wins “${item.prompt}”`, correctIndex: null, reason: sv.reason, winner: pid, prize,
    rows: [{ pid, name: p.name, answer: null, amount: 0, auto: false, correct: true, before: beforeChips[pid], delta: prize, after: p.chips, note: sv.reason }],
    beforeChips, highlights: [{ kind: 'win', text: `${p.name} wins “${item.prompt}” (+${prize})` }],
  };
  game.roundsPlayed += 1;
  game.phase = 'results';
  afterResults(config.resultsSeconds);
}

// ---------------------------------------------------------------- Fast Blackjack
// Everyone plays one hand against the dealer at the same time. Four decks, fresh shoe every hand.
// Dealer stands on all 17s. Blackjack pays 3:2, a win 1:1, a push gets your stake back. You can double on your first two cards.
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];
function newShoe(decks = 4) {
  const shoe = [];
  for (let d = 0; d < decks; d++) for (const s of SUITS) for (const r of RANKS) shoe.push({ r, s });
  for (let i = shoe.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [shoe[i], shoe[j]] = [shoe[j], shoe[i]]; }
  return shoe;
}
function handValue(cards) {
  let total = 0; let aces = 0;
  for (const c of cards) { if (c.r === 'A') { aces++; total += 11; } else total += ['J', 'Q', 'K'].includes(c.r) ? 10 : Number(c.r); }
  while (total > 21 && aces) { total -= 10; aces--; }
  return { total, soft: aces > 0 };
}
let bjTimer = null; let bjToken = 0;
function bjStop() { clearTimeout(bjTimer); bjTimer = null; bjToken++; }
function bjDeal() {
  const shoe = newShoe();
  const hands = {};
  for (const p of playersInOrder()) {
    const bet = game.bets[p.id];
    if (!bet || bet.sitout || !bet.amount) continue;
    hands[p.id] = { cards: [], status: 'playing', doubled: false };
  }
  const order = Object.keys(hands);
  const dealer = [];
  for (let round = 0; round < 2; round++) { for (const id of order) hands[id].cards.push(shoe.pop()); dealer.push(shoe.pop()); }
  for (const id of order) if (handValue(hands[id].cards).total === 21) hands[id].status = 'blackjack';
  game.bj = { shoe, dealer, hands, order, revealed: false };
  if (!order.length) { game.bj.revealed = true; return bjSettle(); }
  if (order.every(id => hands[id].status !== 'playing')) return bjDealerPlay();
  game.phase = 'bj-play';
  game.betTotal = config.bjPlaySeconds;
  game.betDeadline = Date.now() + config.bjPlaySeconds * 1000;
  clearTimeout(betTimer);
  betTimer = setTimeout(() => { if (game.phase === 'bj-play') { bjStandAll(); broadcast(); } }, config.bjPlaySeconds * 1000 + 300);
}
function bjStandAll() {
  for (const id of game.bj.order) if (game.bj.hands[id].status === 'playing') game.bj.hands[id].status = 'stood';
  bjDealerPlay();
}
function bjMove(pid, move) {
  const bj = game.bj; const hand = bj && bj.hands[pid];
  if (!hand) throw new Error('You\'re not in this hand');
  if (hand.status !== 'playing') throw new Error('Your hand\'s done');
  if (move === 'double') {
    const bet = game.bets[pid]; const p = game.players[pid];
    if (hand.cards.length !== 2) throw new Error('You can only double on your first two cards');
    if (p.chips < bet.amount * 2) throw new Error('Not enough chips to double');
    bet.amount *= 2; hand.doubled = true;
    hand.cards.push(bj.shoe.pop());
    hand.status = handValue(hand.cards).total > 21 ? 'bust' : 'stood';
  } else if (move === 'hit') {
    hand.cards.push(bj.shoe.pop());
    const v = handValue(hand.cards).total;
    if (v > 21) hand.status = 'bust'; else if (v === 21) hand.status = 'stood';
  } else if (move === 'stand') hand.status = 'stood';
  else throw new Error('Hit, stand or double');
  if (bj.order.every(id => bj.hands[id].status !== 'playing')) { clearTimeout(betTimer); bjDealerPlay(); }
}
function bjDealerPlay() {
  const bj = game.bj;
  game.betDeadline = null;
  game.phase = 'bj-dealer';
  bj.revealed = true;
  const token = ++bjToken;
  const live = bj.order.some(id => bj.hands[id].status === 'stood'); // only draw if someone's still in it
  const step = () => {
    if (token !== bjToken || game.phase !== 'bj-dealer') return;
    if (live && handValue(bj.dealer).total < 17) {
      bj.dealer.push(bj.shoe.pop());
      broadcast();
      bjTimer = setTimeout(step, 1300);
    } else bjTimer = setTimeout(() => { if (token === bjToken && game.phase === 'bj-dealer') { bjSettle(); broadcast(); } }, 1600);
  };
  bjTimer = setTimeout(step, 1500); // let the hole card flip first
}
function bjSettle() {
  const bj = game.bj; const clip = currentClip();
  const d = handValue(bj.dealer); const dealerBJ = d.total === 21 && bj.dealer.length === 2;
  const beforeChips = Object.fromEntries(Object.values(game.players).map(p => [p.id, p.chips]));
  game.undo = { players: beforeChips };
  const rows = [];
  for (const id of bj.order) {
    const hand = bj.hands[id]; const p = game.players[id]; const bet = game.bets[id];
    if (!p || !bet) continue;
    const v = handValue(hand.cards).total;
    let outcome, delta;
    if (hand.status === 'bust') { outcome = 'Bust'; delta = -bet.amount; }
    else if (hand.status === 'blackjack') { outcome = dealerBJ ? 'Push' : 'Blackjack!'; delta = dealerBJ ? 0 : Math.round(bet.amount * 1.5); }
    else if (dealerBJ) { outcome = 'Dealer blackjack'; delta = -bet.amount; }
    else if (d.total > 21 || v > d.total) { outcome = 'Win'; delta = bet.amount; }
    else if (v === d.total) { outcome = 'Push'; delta = 0; }
    else { outcome = 'Lose'; delta = -bet.amount; }
    hand.outcome = outcome; hand.delta = delta;
    p.chips = Math.max(0, p.chips + delta);
    rows.push({ pid: id, name: p.name, answer: outcome, amount: bet.amount, auto: false, correct: delta > 0, before: beforeChips[id], delta, after: p.chips, note: '' });
  }
  rows.sort((a, b) => b.delta - a.delta);
  const cards = [];
  const bjWinner = rows.find(r => r.answer === 'Blackjack!');
  if (bjWinner) cards.push({ kind: 'win', text: `${bjWinner.name} hit blackjack (+${bjWinner.delta})` });
  if (d.total > 21 && rows.length) cards.push({ kind: 'win', text: 'The dealer bust. Drinks are on the house' });
  else if (rows.length && rows.every(r => r.delta < 0)) cards.push({ kind: 'bank', text: 'The house wins. It always does' });
  game.lastResult = {
    kind: 'blackjack', clipId: clip.id, right: rows.filter(r => r.delta > 0).length, wrong: rows.filter(r => r.delta < 0).length,
    raw: 0, multiplier: 0, capped: false, correctIndex: null,
    correctText: d.total > 21 ? `Dealer bust on ${d.total}` : dealerBJ ? 'Dealer blackjack' : `Dealer stands on ${d.total}`,
    rows, beforeChips, highlights: cards,
  };
  game.roundsPlayed += 1;
  game.phase = 'results';
  const last = game.clipIndex + 1 >= clips.length;
  scheduleAuto(config.resultsSeconds + 2, last ? 'Chip count' : 'Next round', () => { if (game.phase === 'results') { if (last) toCountVia(); else nextItemVia(); } });
}
function bjView(viewerPid) {
  const bj = game.bj; if (!bj) return null;
  const dealer = bj.revealed ? bj.dealer : [bj.dealer[0], { hidden: true }];
  const dv = handValue(bj.revealed ? bj.dealer : [bj.dealer[0]]);
  return {
    revealed: bj.revealed, dealer, dealerTotal: dv.total, dealerSoft: dv.soft,
    hands: bj.order.map(id => {
      const hand = bj.hands[id]; const v = handValue(hand.cards); const bet = game.bets[id];
      return { pid: viewerPid === undefined ? id : undefined, me: id === viewerPid, name: game.players[id] ? game.players[id].name : '?', cards: hand.cards, total: v.total, soft: v.soft,
        status: hand.status, doubled: hand.doubled, bet: bet ? bet.amount : 0, outcome: hand.outcome || null, delta: hand.delta };
    }),
  };
}

// ---------------------------------------------------------------- the race
// Everybody backs a horse. While there are enough to go round it's one owner per horse, first come first served.
// The finishing order's drawn at the advertised prices before the off; race.js turns it into the race everyone watches.
let raceTimer = null;
function raceStop() { clearTimeout(raceTimer); raceTimer = null; }
function horsesShared() { const c = currentClip(); return activePlayers().length > c.runners.length; }
function horseOwner(i) { const e = Object.entries(game.bets).find(([, b]) => b.answer === i); return e ? e[0] : null; }
function raceOff() {
  const clip = currentClip();
  for (const p of activePlayers()) { // too slow to pick? the stable lad puts the minimum on whatever's left
    if (game.bets[p.id]) continue;
    const spare = clip.runners.map((_, i) => i).filter(i => horseOwner(i) === null);
    const pool = spare.length ? spare : clip.runners.map((_, i) => i);
    game.bets[p.id] = { answer: pool[crypto.randomInt(pool.length)], amount: betLimits(p.chips, clip).min, auto: true };
  }
  if (clip.yt) { // real footage: the telly plays it and says when it's over. This is only here in case the video never turns up
    game.race = { video: true, order: clip.result, offAt: Date.now() }; game.phase = 'racing';
    raceStop(); raceTimer = setTimeout(() => { if (game.phase === 'racing' && game.race) { settleRace(); broadcast(); } }, ((clip.out || clip.in + 120) - clip.in + 45) * 1000);
    return;
  }
  const seed = crypto.randomBytes(4).readUInt32LE(0);
  const order = Race.draw(clip.runners, () => crypto.randomInt(2 ** 32) / 2 ** 32);
  const run = Race.build(seed, order, config.raceSeconds);
  game.race = { seed, order, length: config.raceSeconds, offAt: Date.now() + Race.LEAD_IN * 1000, endsAt: Date.now() + (Race.LEAD_IN + run.total) * 1000 };
  game.phase = 'racing';
  raceStop();
  raceTimer = setTimeout(() => { if (game.phase === 'racing' && game.race) { settleRace(); broadcast(); } }, (Race.LEAD_IN + run.total) * 1000);
}
function settleRace() {
  raceStop();
  const clip = currentClip(); const { order } = game.race; const place = (i) => order.indexOf(i) + 1;
  const beforeChips = Object.fromEntries(Object.values(game.players).map(p => [p.id, p.chips]));
  game.undo = { players: beforeChips };
  const rows = [];
  for (const p of playersInOrder()) {
    const bet = game.bets[p.id]; if (!bet) continue;
    const pos = place(bet.answer); const delta = pos === 1 ? Math.min(config.raceMaxWin, Math.max(1, Math.round(bet.amount * clip.runners[bet.answer].odds))) : pos === 2 ? 0 : -bet.amount;
    p.chips = Math.max(0, p.chips + delta);
    rows.push({ pid: p.id, name: p.name, answer: bet.answer, amount: bet.amount, auto: !!bet.auto, correct: pos === 1, place: pos, before: beforeChips[p.id], delta, after: p.chips, note: bet.auto ? 'Picked by the stable lad' : '' });
  }
  rows.sort((a, b) => a.place - b.place);
  const wins = rows.filter(x => x.delta > 0); const winner = clip.runners[order[0]];
  const cards = highlights(rows, beforeChips, wins.length, rows.filter(x => x.delta < 0).length).filter(x => ['lead', 'bust', 'low'].includes(x.kind));
  cards.unshift(wins.length ? { kind: 'win', text: `${wins.map(x => x.name).join(' and ')} had ${winner.name} at ${winner.price} (+${wins[0].delta})` } : { kind: 'bank', text: `${winner.name} won and nobody was on it` });
  game.lastResult = {
    kind: 'race', clipId: clip.id, right: wins.length, wrong: rows.filter(x => x.delta < 0).length, raw: 0, multiplier: winner.odds, capped: false,
    correctText: winner.name, correctIndex: order[0], order, rows, beforeChips, highlights: cards.slice(0, 3),
  };
  game.roundsPlayed += 1;
  game.phase = 'results';
  afterResults(config.resultsSeconds + 3);
}
function raceView(pid) {
  const clip = currentClip(); if (!clip || clip.kind !== 'race') return null;
  const shared = horsesShared();
  return {
    video: !!clip.yt,
    shared, owners: clip.runners.map((_, i) => Object.entries(game.bets).filter(([, b]) => b.answer === i).map(([id]) => ({ pid: id === pid || !pid ? id : undefined, me: id === pid, name: (game.players[id] || { name: '?' }).name }))),
    run: game.race && !game.race.video && ['racing', 'results'].includes(game.phase) ? { seed: game.race.seed, order: game.race.order, length: game.race.length, offAt: game.race.offAt } : null,
  };
}

// ---------------------------------------------------------------- Roulette
// One stake, five numbers each, and the wheel spins three times on the same five. Every hit pays; no hits at all and the stake's gone.
// A single zero, like any decent table. Nobody has to have numbers to themselves.
const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
let rlTimer = null;
function rlStop() { clearTimeout(rlTimer); rlTimer = null; }
function fiveNumbers() { return shuffle(WHEEL.slice()).slice(0, 5).sort((a, b) => a - b); }
function rlOpen() {
  const clip = currentClip();
  for (const p of activePlayers()) if (!game.bets[p.id]) game.bets[p.id] = { answer: fiveNumbers(), amount: betLimits(p.chips, clip).min, auto: true }; // the croupier picks for the slow ones
  game.rl = { spins: [], landed: 0, hits: Object.fromEntries(Object.keys(game.bets).map(id => [id, 0])) };
  game.phase = 'spinning';
  rlSpin();
}
function rlSpin() {
  const rl = game.rl; rlStop();
  rl.spins.push({ n: crypto.randomInt(37), at: Date.now(), seconds: config.rlSpinSeconds });
  rlTimer = setTimeout(() => {
    if (game.phase !== 'spinning' || game.rl !== rl) return;
    const n = rl.spins[rl.spins.length - 1].n; rl.landed = rl.spins.length;
    for (const [id, b] of Object.entries(game.bets)) if (b.answer.includes(n)) rl.hits[id] = (rl.hits[id] || 0) + 1;
    broadcast();
    rlTimer = setTimeout(() => { if (game.phase !== 'spinning' || game.rl !== rl) return; if (rl.landed < config.rlSpins) rlSpin(); else rlSettle(); broadcast(); }, config.rlShowSeconds * 1000);
  }, config.rlSpinSeconds * 1000);
}
function rlSettle() { // also the "skip to the payout" button, so make sure every spin's been spun
  rlStop(); const rl = game.rl;
  if (rl.landed < rl.spins.length) { const n = rl.spins[rl.spins.length - 1].n; rl.landed = rl.spins.length; for (const [id, b] of Object.entries(game.bets)) if (b.answer.includes(n)) rl.hits[id]++; }
  while (rl.spins.length < config.rlSpins) { const n = crypto.randomInt(37); rl.spins.push({ n, at: Date.now(), seconds: 0 }); rl.landed++; for (const [id, b] of Object.entries(game.bets)) if (b.answer.includes(n)) rl.hits[id]++; }
  payTable('roulette', (id, bet) => { const n = rl.hits[id] || 0; return { delta: n ? n * config.rlPays * bet.amount : -bet.amount, answer: n ? `${n} hit${n > 1 ? 's' : ''}` : 'No hits', note: bet.auto ? 'The croupier picked for them' : '' }; },
    (rows) => { const top = rows.filter(r => r.delta > 0); return top.length ? { kind: 'win', text: `${top[0].name} hit ${rl.hits[top[0].pid] === 1 ? 'one' : rl.hits[top[0].pid] === 2 ? 'two' : 'all three'} (+${top[0].delta})` } : { kind: 'bank', text: 'Three spins and not one hit. The house loves you' }; },
    rl.spins.map(x => x.n).join(', '));
}
function rlView(pid) {
  const rl = game.rl; if (!rl) return null; const host = pid === undefined;
  return {
    of: config.rlSpins, landed: rl.landed, wheel: host ? WHEEL : undefined,
    spins: rl.spins.map((x, i) => (host || i < rl.landed ? { n: x.n, at: x.at, seconds: x.seconds } : { at: x.at, seconds: x.seconds })),
    hits: host ? rl.hits : rl.hits[pid] || 0,
  };
}

// ---------------------------------------------------------------- Higher or Lower
// Everybody calls the same run of cards. Each right call bumps up what you'd win, and you can take the money any time after the first.
// Get one wrong and the stake's gone. The same number twice counts as right, whichever way you called it. Aces are high.
let hlTimer = null;
function hlStop() { clearTimeout(hlTimer); hlTimer = null; }
const hlRank = (c) => (c.r === 'A' ? 14 : RANKS.indexOf(c.r) + 1);
function hlOpen() {
  const inPlay = playersInOrder().filter(p => game.bets[p.id] && !game.bets[p.id].sitout && game.bets[p.id].amount);
  const shoe = newShoe(1); let i = shoe.findIndex(c => hlRank(c) >= 4 && hlRank(c) <= 11); if (i < 0) i = 0; // never open on something with an obvious answer
  game.hl = { shoe, cards: shoe.splice(i, 1), hands: Object.fromEntries(inPlay.map(p => [p.id, { status: 'in', right: 0, pick: null }])), order: inPlay.map(p => p.id) };
  if (!inPlay.length) return hlSettle();
  hlTurn();
}
const hlIn = () => game.hl.order.filter(id => game.players[id] && game.hl.hands[id].status === 'in');
function hlTurn() {
  hlStop(); for (const id of game.hl.order) game.hl.hands[id].pick = null;
  game.phase = 'hl-pick'; game.betTotal = config.hlTurnSeconds; game.betDeadline = Date.now() + config.hlTurnSeconds * 1000;
  hlTimer = setTimeout(() => { if (game.phase === 'hl-pick') { hlFlip(); broadcast(); } }, config.hlTurnSeconds * 1000 + 300);
}
function hlMove(pid, move) {
  const hand = game.hl && game.hl.hands[pid]; if (!hand) throw new Error('You\'re not in this one'); if (hand.status !== 'in') throw new Error('You\'re done for this round'); if (hand.pick) throw new Error('Already called');
  if (move === 'bank') { if (!hand.right) throw new Error('Get one right first'); hand.status = 'banked'; }
  else if (move === 'higher' || move === 'lower') hand.pick = move; else throw new Error('Higher or lower?');
  if (hlIn().every(id => game.hl.hands[id].pick)) hlFlip();
}
function hlFlip() {
  hlStop(); const hl = game.hl; game.betDeadline = null;
  for (const id of hlIn()) if (!hl.hands[id].pick) hl.hands[id].status = hl.hands[id].right ? 'banked' : 'asleep'; // nodded off: keep what you've won, or have your stake back
  const live = hlIn(); if (!live.length) return hlSettle();
  const was = hl.cards[hl.cards.length - 1], card = hl.shoe.pop(); hl.cards.push(card); const d = hlRank(card) - hlRank(was);
  for (const id of live) { const x = hl.hands[id]; if (d === 0 || (d > 0) === (x.pick === 'higher')) { x.right++; if (x.right >= config.hlPays.length) x.status = 'cleared'; } else x.status = 'out'; }
  game.phase = 'hl-flip';
  hlTimer = setTimeout(() => { if (game.phase !== 'hl-flip' || game.hl !== hl) return; if (hlIn().length) hlTurn(); else hlSettle(); broadcast(); }, config.hlFlipSeconds * 1000);
}
const hlWorth = (right, stake) => (right ? Math.max(1, Math.round(config.hlPays[Math.min(right, config.hlPays.length) - 1] * stake)) : 0);
function hlSettle() {
  hlStop(); game.betDeadline = null; const hl = game.hl;
  payTable('hilo', (id, bet) => { const x = hl.hands[id]; if (!x) return null; if (x.status === 'in') x.status = x.right ? 'banked' : 'asleep';
    return { delta: x.status === 'out' ? -bet.amount : hlWorth(x.right, bet.amount), answer: x.status === 'out' ? `Out on card ${x.right + 1}` : x.status === 'asleep' ? 'Didn\'t call it' : x.status === 'cleared' ? 'Cleared the table' : `Took the money after ${x.right}`, note: '' }; },
    (rows) => { const c = rows.find(r => hl.hands[r.pid].status === 'cleared'); if (c) return { kind: 'win', text: `${c.name} called all ${config.hlPays.length} (+${c.delta})` }; const w = rows.filter(r => r.delta > 0)[0]; return w ? { kind: 'win', text: `${w.name} got out with +${w.delta}` } : rows.length ? { kind: 'bank', text: 'Greedy, the lot of you. The bank takes it' } : null; }, '');
}
function hlView(pid) {
  const hl = game.hl; if (!hl) return null; const me = pid !== undefined ? hl.hands[pid] : null; const stake = (id) => (game.bets[id] ? game.bets[id].amount : 0);
  return {
    cards: hl.cards, pays: config.hlPays,
    hands: hl.order.filter(id => game.players[id]).map(id => { const x = hl.hands[id]; return { pid: pid === undefined ? id : undefined, me: id === pid, name: game.players[id].name, status: x.status, right: x.right, called: !!x.pick, pick: game.phase === 'hl-flip' || id === pid ? x.pick : null, bet: stake(id), worth: hlWorth(x.right, stake(id)) }; }),
    next: me ? hlWorth(me.right + 1, stake(pid)) : 0,
  };
}

// ---------------------------------------------------------------- the mystery picture: right answers pay by how early you got it
function settleBlur() {
  const clip = currentClip(); const total = config.blurSeconds * 1000;
  payTable('blur', (id, bet) => {
    const right = bet.answer === clip.answer; const at = Math.max(0, Math.min(total, (bet.at || total) )); const mult = Math.max(1, Math.round((config.blurTop - (config.blurTop - 1) * (at / total)) * 10) / 10);
    return { delta: right ? Math.round(bet.amount * mult) : -bet.amount, answer: bet.answer, note: right ? `${(at / 1000).toFixed(1)} seconds, so it pays ${mult}×` : bet.answer === null || bet.answer === undefined ? 'Never answered' : '', at };
  }, (rows) => { const w = rows.filter(r => r.delta > 0).sort((a, b) => a.at - b.at)[0]; return w ? { kind: 'win', text: `${w.name} got it in ${(w.at / 1000).toFixed(1)} seconds` } : { kind: 'bank', text: 'Not one of you. Eyes tested, please' }; }, clip.options[clip.answer], clip.answer);
}

// pays everyone at the table in one go and puts the results up. `pay` works out one player, `news` picks the headline
function payTable(kind, pay, news, correctText, correctIndex = null) {
  const clip = currentClip(); const beforeChips = Object.fromEntries(Object.values(game.players).map(p => [p.id, p.chips])); game.undo = { players: beforeChips }; const rows = [];
  for (const p of playersInOrder()) {
    const bet = game.bets[p.id]; if (!bet || bet.sitout) continue; const r = pay(p.id, bet); if (!r) continue;
    p.chips = Math.max(0, p.chips + r.delta);
    rows.push(Object.assign({ pid: p.id, name: p.name, amount: bet.amount, auto: !!bet.auto, correct: r.delta > 0, before: beforeChips[p.id], after: p.chips }, r));
  }
  rows.sort((a, b) => b.delta - a.delta);
  const cards = highlights(rows, beforeChips, rows.filter(r => r.delta > 0).length, rows.filter(r => r.delta < 0).length).filter(x => ['lead', 'bust', 'low'].includes(x.kind)); const top = news(rows); if (top) cards.unshift(top);
  game.lastResult = { kind, clipId: clip.id, right: rows.filter(r => r.delta > 0).length, wrong: rows.filter(r => r.delta < 0).length, raw: 0, multiplier: 0, capped: false, correctText, correctIndex, rows, beforeChips, highlights: cards.slice(0, 3) };
  game.roundsPlayed += 1; game.phase = 'results';
  afterResults(config.resultsSeconds + (kind === 'blur' ? 0 : 1));
}

// ---------------------------------------------------------------- phase changes
let betTimer = null;
function openBets() {
  cancelAuto();
  const clip = currentClip();
  const secs = { quiz: config.quizBetSeconds, blur: config.quizBetSeconds, blackjack: config.bjBetSeconds, race: config.raceBetSeconds, roulette: config.rlBetSeconds, hilo: config.hlBetSeconds }[clip && clip.kind] || config.betSeconds;
  game.bets = {}; game.judgements = {}; game.judgeNotes = {}; game.aiStatus = null; game.lastResult = null;
  game.betTotal = secs;
  game.betDeadline = Date.now() + secs * 1000;
  game.phase = 'betting';
  clearTimeout(betTimer);
  betTimer = setTimeout(() => { if (game.phase === 'betting') { closeBets(); broadcast(); } }, secs * 1000 + 300);
}
function closeBets() {
  clearTimeout(betTimer);
  const clip = currentClip();
  game.betDeadline = null;
  if (clip && clip.kind === 'blackjack') return bjDeal(); // no bet, no hand
  if (clip && clip.kind === 'race') return raceOff();
  if (clip && clip.kind === 'roulette') return rlOpen();
  if (clip && clip.kind === 'hilo') return hlOpen(); // no bet, no cards
  for (const p of activePlayers()) {       // anyone who didn't lock in pays the ante with no answer
    if (!game.bets[p.id]) game.bets[p.id] = { answer: null, amount: betLimits(p.chips, clip).min, auto: true };
  }
  if (clip && ['quiz', 'blur'].includes(clip.kind)) return openAsking();
  game.phase = 'closed';
  // typed guesses go up on the telly for a laugh, so leave time to read them
  scheduleAuto(config.revealCountdownSeconds + (clip && clip.type === 'open' ? 3 : 0), 'Reveal', () => { if (game.phase === 'closed') game.phase = 'revealing'; });
}
// Quick Fire: the question drops once the money's down
function openAsking() {
  const secs = currentClip().kind === 'blur' ? config.blurSeconds : config.quizAnswerSeconds;
  game.betTotal = secs; game.askAt = Date.now();
  game.betDeadline = Date.now() + secs * 1000;
  game.phase = 'asking';
  clearTimeout(betTimer);
  betTimer = setTimeout(() => { if (game.phase === 'asking') { closeAsking(); broadcast(); } }, secs * 1000 + 300);
}
function closeAsking() {
  clearTimeout(betTimer);
  game.betDeadline = null;
  game.phase = 'closed';
  scheduleAuto(2, 'The answer', () => { if (game.phase === 'closed') payAnswers(); });
}
function payAnswers() { if (currentClip().kind === 'blur') settleBlur(); else settle(); }
function allAnswered() {
  const act = activePlayers();
  return act.length > 0 && act.every(p => game.bets[p.id] && game.bets[p.id].answer !== null && game.bets[p.id].answer !== undefined);
}
function toIntro() {
  const clip = currentClip();
  if (clip && clip.n === 1 && game.roundCardFor !== clip.seg) { // new round: title card first
    game.roundCardFor = clip.seg;
    game.phase = 'round';
    scheduleAuto(clip.interlude ? config.bjCardSeconds : config.roundCardSeconds, ['blackjack', 'hilo'].includes(clip.kind) ? 'Place your bets' : clip.kind === 'race' ? 'Meet the horses' : clip.kind === 'roulette' ? 'Pick your numbers' : 'Start the round', () => { if (game.phase === 'round') toIntro(); });
    return;
  }
  if (clip && ['blackjack', 'race', 'roulette', 'hilo', 'blur', 'quiz'].includes(clip.kind)) return openBets(); // straight to the bets
  game.phase = 'intro';
  if (clip && clip.kind === 'selfie') scheduleAuto(config.introSeconds + 3.5, 'Cameras out', () => { if (game.phase === 'intro') openSnaps(); });
  else scheduleAuto(config.introSeconds, 'Roll the clip', () => { if (game.phase === 'intro') { game.phase = 'playing'; game.lastResult = null; } });
}
function nextItem() {
  loadClips();
  resetClipState();
  if (game.clipIndex + 1 >= clips.length) { game.phase = 'finished'; return; }
  game.clipIndex += 1; toIntro();
}
function resetClipState() {
  game.bets = {}; game.judgements = {}; game.judgeNotes = {}; game.aiStatus = null; game.lastResult = null; game.undo = null;
  binSelfies(); game.selfie = null;
  bjStop(); game.bj = null;
  raceStop(); game.race = null;
  rlStop(); game.rl = null; hlStop(); game.hl = null;
}
function allLockedIn() {
  const act = activePlayers();
  return act.length > 0 && act.every(p => game.bets[p.id]);
}

const hostActions = {
  start() { loadClips(); game.clipIndex = Math.min(game.clipIndex, Math.max(0, clips.length - 1)); resetClipState(); game.roundCardFor = null; toIntro(); },
  'start-round'() { if (game.phase !== 'round') throw new Error('Not on a round card'); toIntro(); },
  hold() { /* stops the countdown; cancelAuto runs before every host action */ },
  play() {
    if (!['intro', 'playing'].includes(game.phase) || currentClip().kind !== 'clip') throw new Error('Not on a clip intro');
    game.phase = 'playing'; game.lastResult = null;
  },
  'open-bets'() {
    if (!['intro', 'playing'].includes(game.phase)) throw new Error('Bets can only open from the intro');
    if (currentClip().kind === 'selfie') return openSnaps();
    openBets();
  },
  'close-bets'() { if (game.phase !== 'betting') throw new Error('Bets are not open'); closeBets(); },
  'bj-settle'() { if (game.phase !== 'bj-dealer') throw new Error('The dealer isn\'t done'); bjStop(); bjSettle(); },
  'bj-stand-all'() { if (game.phase !== 'bj-play') throw new Error('Nobody\'s playing a hand'); clearTimeout(betTimer); bjStandAll(); },
  'race-result'() { if (game.phase !== 'racing') throw new Error('They\'re not running'); settleRace(); },
  'rl-settle'() { if (game.phase !== 'spinning') throw new Error('The wheel isn\'t spinning'); rlSettle(); },
  'hl-flip'() { if (game.phase !== 'hl-pick') throw new Error('Nobody\'s calling a card'); hlFlip(); },
  'close-answers'() { if (game.phase !== 'asking') throw new Error('Not taking answers'); closeAsking(); },
  'close-snaps'() { if (game.phase !== 'snapping') throw new Error('Cameras are not out'); closeSnaps(); },
  'selfie-judge'() { // the judge went quiet: ask it again
    if (game.phase !== 'gallery' || !game.selfie || game.selfie.winner || !game.selfie.entries.length) throw new Error('Nothing to judge');
    game.selfie.status = 'thinking'; game.selfie.why = ''; game.phase = 'selfie-judging'; runSelfieJudge();
  },
  crown(body) {
    if (!['gallery', 'selfie-judging'].includes(game.phase)) throw new Error('Not on the photos');
    aiToken++;
    crown(body && body.pid ? body.pid : game.selfie && game.selfie.winner);
  },
  reveal() {
    if (game.phase !== 'closed') throw new Error('Close bets first');
    if (['quiz', 'blur'].includes(currentClip().kind)) return payAnswers();
    game.phase = 'revealing';
  },
  revealed() {
    if (game.phase !== 'revealing') throw new Error('Not revealing');
    const clip = currentClip();
    if (clip.type === 'choice') settle();
    else { game.phase = 'judging'; game.judgements = {}; game.judgeNotes = {}; runAiJudge(); }
  },
  judge(body) {
    if (game.phase !== 'judging') throw new Error('Not judging');
    if (!game.players[body.pid]) throw new Error('Unknown player');
    game.judgements[body.pid] = !!body.correct;
    if (game.aiStatus === 'thinking') { aiToken++; game.aiStatus = 'off'; } // the dealer's taking over
  },
  'ai-judge'() { if (game.phase !== 'judging') throw new Error('Not judging'); runAiJudge(); },
  settle() { if (game.phase !== 'judging') throw new Error('Not judging'); settle(); },
  undo() {
    if (game.phase !== 'results' || !game.undo) throw new Error('Nothing to undo');
    for (const [pid, chips] of Object.entries(game.undo.players)) if (game.players[pid]) game.players[pid].chips = chips;
    game.undo = null; game.lastResult = null; game.roundsPlayed = Math.max(0, game.roundsPlayed - 1);
    const kind = currentClip().kind;
    if (kind === 'selfie') { game.phase = 'gallery'; return; }
    if (kind === 'blackjack') { // put the hand back as it was before the payout
      for (const h of Object.values(game.bj.hands)) { delete h.outcome; delete h.delta; }
      game.phase = 'bj-dealer'; return;
    }
    if (kind === 'race' && !currentClip().yt) { game.phase = 'racing'; return; } // the race stands, the dealer pays out again when ready
    if (['race', 'roulette', 'hilo', 'blur'].includes(kind)) { game.phase = 'leaderboard'; return; } // everyone's chips go back and that's that
    game.phase = currentClip().type === 'open' ? 'judging' : 'closed';
    if (game.phase === 'judging' && game.aiStatus === 'thinking') game.aiStatus = 'done';
  },
  leaderboard() { if (game.phase === 'care') careDone(); else toCountVia(); },
  next() { clearTimeout(betTimer); if (game.phase === 'care') careDone(); else nextItemVia(); },
  goto(body) {
    loadClips();
    const i = Number(body.index);
    if (!Number.isInteger(i) || i < 0 || i >= clips.length) throw new Error('No such clip');
    clearTimeout(betTimer);
    game.clipIndex = i; resetClipState(); game.roundCardFor = null; game.betDeadline = null;
    if (clips[i].n !== 1) game.roundCardFor = clips[i].seg; // only the first one in a round gets the title card
    toIntro();
  },
  // jump straight to a round, so each one can be played on its own
  segment(body) {
    loadClips();
    const seg = segments[Number(body.index)];
    if (!seg) throw new Error('No such round');
    clearTimeout(betTimer);
    game.clipIndex = seg.from; resetClipState(); game.betDeadline = null; game.roundCardFor = null;
    toIntro();
  },
  // Game One or Game Two: a different running order, everyone keeps their chips and seats
  show(body) {
    const i = Number(body.index);
    if (!Number.isInteger(i) || !SHOWS[i]) throw new Error('No such game');
    clearTimeout(betTimer);
    const from = themeOf(game.show), to = themeOf(i);
    if (i !== game.show && from === to) for (const p of Object.values(game.players)) p.peasant = false; // new game, clean slate
    if (from !== to) for (const p of Object.values(game.players)) { // chips and cheese are kept apart, so swapping games never touches the other score
      p.saved = Object.assign({}, p.saved, { [from]: p.chips }); p.chips = Number.isFinite(p.saved[to]) ? p.saved[to] : startingScore(to);
    }
    game.show = i; loadClips(); resetClipState(); game.clipIndex = 0; if (to === 'cheese') fetchRefs(); game.roundCardFor = null; game.betDeadline = null; game.phase = 'lobby';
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
      players[id] = { id, name: cleanName(p.name) || 'Player', chips: Math.max(0, Math.round(Number(p.chips) || 0)), joinedAt: Number(p.joinedAt) || Date.now(), peasant: p.peasant === true };
      if (p.saved && typeof p.saved === 'object') for (const t of ['casino', 'cheese']) if (Number.isFinite(p.saved[t])) players[id].saved = Object.assign({}, players[id].saved, { [t]: Math.max(0, Math.round(p.saved[t])) });
    }
    clearTimeout(betTimer);
    loadClips();
    const fresh = freshGame(false);
    fresh.players = players;
    const named = showNames.indexOf(g.showName); // the list of games can grow between one night and the next, so go by name
    fresh.show = named >= 0 ? named : SHOWS[Number(g.show)] ? Number(g.show) : 0;
    if (fresh.show !== game.show) { game.show = fresh.show; loadClips(); }
    fresh.clipIndex = Math.min(Math.max(0, Number(g.clipIndex) || 0), Math.max(0, clips.length - 1));
    fresh.roundsPlayed = Number(g.roundsPlayed) || 0;
    fresh.phase = ['lobby', 'finished'].includes(g.phase) ? g.phase : (['leaderboard', 'results', 'care'].includes(g.phase) ? 'leaderboard' : 'intro');
    game = fresh;
  },
};

// ---------------------------------------------------------------- views (what each screen is allowed to see)
const QUESTION_SHOWN = ['asking', 'closed', 'results', 'leaderboard', 'finished'];
function publicClip(clip, withAnswer) {
  if (!clip) return null;
  const seg = segments[clip.seg] || {};
  const base = { kind: clip.kind, id: clip.id, round: clip.round, caption: clip.caption, type: clip.type, finale: clip.finale, n: clip.n, of: clip.of, seg: clip.seg, banner: seg.banner || '', roundNo: clip.roundNo, interlude: !!clip.interlude };
  if (clip.kind === 'quiz') {
    Object.assign(base, { category: clip.category });
    if (withAnswer || QUESTION_SHOWN.includes(game.phase)) Object.assign(base, { question: clip.question, options: clip.options });
    if (withAnswer) Object.assign(base, { answer: clip.answer, fact: clip.fact });
    return base;
  }
  if (clip.kind === 'blur') {
    Object.assign(base, { category: clip.category });
    if (withAnswer || QUESTION_SHOWN.includes(game.phase)) Object.assign(base, { question: clip.question, options: clip.options });
    if (withAnswer) Object.assign(base, { answer: clip.answer, fact: clip.fact, focus: clip.focus, image: clip.image ? { url: `/ref/${clip.id}.jpg`, aspect: clip.image.aspect, credit: clip.image.credit } : null });
    return base;
  }
  if (['roulette', 'hilo'].includes(clip.kind)) return base;
  if (clip.kind === 'selfie') {
    Object.assign(base, { prompt: clip.prompt, mode: clip.mode, double: clip.double });
    if (clip.mode === 'hunt' && !withAnswer && ['round', 'intro'].includes(game.phase)) return Object.assign(base, { prompt: 'Get ready to run', caption: '' }); // no head starts
    if (clip.find) base.find = clip.find;
    if (clip.image) base.image = { url: `/ref/${clip.id}.jpg`, aspect: clip.image.aspect, credit: clip.image.credit, alt: clip.image.alt };
    if (clip.film) base.film = withAnswer ? clip.film : { still: true };
    if (clip.toon) base.toon = clip.toon;
    if (withAnswer && clip.after) base.after = clip.after;
    return base;
  }
  if (clip.kind === 'blackjack') return Object.assign(base, { interlude: true });
  if (clip.kind === 'race') {
    Object.assign(base, { runners: clip.runners, options: clip.options, about: clip.about, real: !!clip.yt });
    if (withAnswer && clip.yt) Object.assign(base, { yt: clip.yt, in: clip.in, out: clip.out, pause: null, aspect: clip.aspect, len: clip.len, credit: clip.credit, story: clip.story, faded: clip.faded });
    return base;
  }
  base.roundNo = clip.roundNo;
  Object.assign(base, { hint: clip.hint, options: clip.options });
  if (withAnswer) Object.assign(base, {
    file: clip.file, url: clip.file ? `/clips/${encodeURIComponent(clip.file)}` : '', available: clipFileExists(clip),
    yt: clip.yt, credit: clip.credit, aspect: clip.aspect, len: clip.len,
    in: clip.in, pause: clip.pause, out: clip.out, sound: clip.sound, answer: clip.answer, answerText: clip.answerText,
    judging: clip.judging, source: clip.source,
  });
  return base;
}
const clip0 = () => currentClip();
function selfieView(forHost) {
  const sv = game.selfie;
  if (!sv) return null;
  const name = (id) => (game.players[id] ? game.players[id].name : '?');
  const v = { status: sv.status, count: sv.entries.length };
  const quick = clip0() && clip0().mode === 'hunt' ? sv.entries.filter(id => !(sv.skipped || []).includes(id)).sort((a, b) => sv.times[a] - sv.times[b])[0] : null;
  if (forHost) Object.assign(v, {
    entries: sv.entries.map(id => ({ pid: id, name: name(id) })),
    order: sv.order, roasts: sv.roasts, winner: sv.winner, reason: sv.reason, why: sv.why || '', second: sv.second || null, quick: quick || null,
    revealSeconds: config.selfieRevealSeconds,
  });
  return v;
}

function hostView() {
  const clip = currentClip();
  return {
    role: 'host',
    build: BUILD,
    serverNow: Date.now(),
    phase: game.phase,
    config,
    clipIndex: game.clipIndex,
    clipCount: clips.length,
    clips: clips.map(c => ({ id: c.id, kind: c.kind, seg: c.seg, file: c.file, yt: c.yt, title: c.title || '', type: c.type, available: clipFileExists(c), finale: c.finale })),
    segments,
    theme, show: game.show || 0, shows: showNames,
    sceneVideos: sceneVideos(),
    voAvailable: voAvailable(), voVoice: config.voVoice,
    betTotal: game.betTotal,
    selfie: selfieView(true),
    selfiesIn: Object.keys(selfies).length,
    bj: bjView(), race: raceView(), rl: rlView(), hl: hlView(), askAt: game.askAt,
    clipsError,
    clip: publicClip(clip, true),
    players: playersInOrder().map(p => ({
      id: p.id, name: p.name, chips: p.chips, peasant: !!p.peasant && theme !== 'cheese', online: onlineIds().has(p.id),
      locked: !!game.bets[p.id], bet: game.bets[p.id] || null, judged: game.judgements[p.id],
      answered: !!game.bets[p.id] && game.bets[p.id].answer !== null && game.bets[p.id].answer !== undefined,
      snapped: !!game.snapped[p.id],
    })),
    betDeadline: game.betDeadline,
    lastResult: game.lastResult, care: game.phase === 'care' ? game.care : null,
    canUndo: !!game.undo,
    autoAt: game.autoAt, autoLabel: game.autoLabel,
    aiStatus: game.aiStatus, aiAvailable: aiAvailable(), judgeNotes: game.judgeNotes,
    pot: config.buyInPounds * Object.keys(game.players).length,
    join: joinInfo(),
    inCloud: IN_CLOUD,
    bootId: BOOT_ID,
    backup: { show: game.show || 0, showName: showNames[game.show || 0], clipIndex: game.clipIndex, phase: game.phase, roundsPlayed: game.roundsPlayed, players: game.players },
  };
}

function playerView(pid) {
  const me = game.players[pid];
  const clip = currentClip();
  const view = {
    role: 'player',
    build: BUILD, theme,
    serverNow: Date.now(),
    phase: game.phase,
    known: !!me,
    config: { raceMaxWin: config.raceMaxWin, blurTop: config.blurTop, blurSeconds: config.blurSeconds, hlPays: config.hlPays, ante: config.ante, multiplierCap: config.multiplierCap, minMultiplier: config.minMultiplier, buyInPounds: config.buyInPounds },
    clip: publicClip(clip, false),
    clipNumber: game.clipIndex + 1,
    clipCount: clips.length,
    segment: currentSeg() ? { title: currentSeg().title, rules: currentSeg().rules, index: currentSeg().index, scene: currentSeg().scene, roundNo: currentSeg().roundNo, interlude: currentSeg().interlude } : null,
    betDeadline: game.betDeadline,
    betTotal: game.betTotal,
    selfie: selfieView(false),
    bj: bjView(pid), race: raceView(pid), rl: rlView(pid), hl: hlView(pid),
    spare: game.phase === 'betting' && clip && clip.kind === 'roulette' ? fiveNumbers() : undefined,
    roulette: clip && clip.kind === 'roulette' ? { pays: config.rlPays, spins: config.rlSpins } : undefined,
    autoAt: game.autoAt, autoLabel: game.autoLabel, aiStatus: game.aiStatus,
    care: game.phase === 'care' && game.care ? { amount: game.care.amount, percent: game.care.percent, leader: game.care.leader, gifts: game.care.gifts.map(g => ({ name: g.name, again: g.again, me: g.pid === pid })) } : undefined,
    players: playersInOrder().map(p => ({
      name: p.name, chips: p.chips, peasant: !!p.peasant && theme !== 'cheese', locked: !!game.bets[p.id], me: p.id === pid, snapped: !!game.snapped[p.id],
      answered: !!game.bets[p.id] && game.bets[p.id].answer !== null && game.bets[p.id].answer !== undefined,
    })),
  };
  if (me) {
    view.me = { name: me.name, chips: me.chips, peasant: !!me.peasant && theme !== 'cheese', bet: game.bets[pid] || null, limits: betLimits(me.chips, clip), snapped: !!game.snapped[pid] };
    const sorted = playersInOrder().slice().sort((a, b) => b.chips - a.chips);
    view.me.rank = sorted.findIndex(p => p.id === pid) + 1;
    if (game.lastResult && ['results', 'leaderboard'].includes(game.phase)) {
      const row = game.lastResult.rows.find(r => r.pid === pid);
      view.result = {
        mine: row ? { correct: row.correct, delta: row.delta, amount: row.amount, auto: row.auto, note: row.note } : null,
        correctText: game.lastResult.correctText, multiplier: game.lastResult.multiplier,
        right: game.lastResult.right, wrong: game.lastResult.wrong,
        rows: theme === 'cheese' ? game.lastResult.rows.map(x => ({ name: x.name, delta: x.delta, why: x.why, me: x.pid === pid })) : undefined,
        kind: game.lastResult.kind, reason: game.lastResult.reason || '', prize: game.lastResult.prize || 0,
        outcome: row ? row.answer : null, place: row ? row.place || null : null, spins: game.rl ? game.rl.spins.map(x => x.n) : undefined,
        iWon: game.lastResult.winner === pid,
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
    const keep = /[\\/](fonts|media|scenes|cheese|pictures)[\\/]/.test(filePath); // fonts, sounds and loops don't change mid-game
    const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': keep ? 'public, max-age=86400' : 'no-cache' };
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

function readBody(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('Too big')); req.destroy(); } else chunks.push(c); });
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
  try { body = req.method === 'POST' ? await readBody(req, route === 'selfie' ? 3 * 1024 * 1024 : 16 * 1024) : {}; } catch (e) { return sendJSON(res, 400, { error: e.message === 'Too big' ? 'That photo is too big' : e.message }); }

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
    game.players[pid] = { id: pid, name, chips: startingScore(theme), joinedAt: Date.now() };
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
    if (['blackjack', 'hilo'].includes(clip.kind) && body.sitout) {
      game.bets[p.id] = { answer: null, amount: 0, auto: false, sitout: true };
      if (allLockedIn()) closeBets();
      broadcast();
      return sendJSON(res, 200, { ok: true });
    }
    const { min, max } = betLimits(p.chips, clip);
    const amount = Math.round(Number(body.amount));
    if (!Number.isFinite(amount) || amount < min || amount > max) return sendJSON(res, 400, { error: `Bet between ${min} and ${max}` });
    let answer;
    if (['quiz', 'blackjack', 'hilo', 'blur'].includes(clip.kind)) answer = null; // you bet first, the question or the cards come after
    else if (clip.kind === 'roulette') {
      answer = [...new Set((Array.isArray(body.answer) ? body.answer : []).map(Number))].filter(n => Number.isInteger(n) && n >= 0 && n <= 36).sort((a, b) => a - b);
      if (answer.length !== 5) return sendJSON(res, 400, { error: 'Pick five numbers' });
    }
    else if (clip.type === 'choice') {
      answer = Number(body.answer);
      if (!Number.isInteger(answer) || answer < 0 || answer >= clip.options.length) return sendJSON(res, 400, { error: 'Pick an option' });
      if (clip.kind === 'race' && !horsesShared()) { const o = horseOwner(answer); if (o) return sendJSON(res, 409, { error: `Too slow! ${(game.players[o] || { name: 'Someone' }).name} just nabbed that one` }); }
    } else {
      answer = String(body.answer || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120);
      if (!answer) return sendJSON(res, 400, { error: 'Type your guess first' });
    }
    game.bets[p.id] = { answer, amount, auto: false };
    if (allLockedIn()) closeBets();
    broadcast();
    return sendJSON(res, 200, { ok: true });
  }

  if (route === 'bj' && req.method === 'POST') { // blackjack: hit, stand or double
    const p = game.players[body.pid];
    if (!p) return sendJSON(res, 404, { error: 'You are not in this game — rejoin' });
    if (game.phase !== 'bj-play') return sendJSON(res, 409, { error: 'Too late, the dealer\'s playing' });
    try { bjMove(p.id, String(body.move || '')); } catch (e) { return sendJSON(res, 409, { error: e.message }); }
    broadcast();
    return sendJSON(res, 200, { ok: true });
  }

  if (route === 'hilo' && req.method === 'POST') { // higher, lower, or take the money
    const p = game.players[body.pid];
    if (!p) return sendJSON(res, 404, { error: 'You are not in this game — rejoin' });
    if (game.phase !== 'hl-pick') return sendJSON(res, 409, { error: 'Too late, the card\'s turning' });
    try { hlMove(p.id, String(body.move || '')); } catch (e) { return sendJSON(res, 409, { error: e.message }); }
    broadcast();
    return sendJSON(res, 200, { ok: true });
  }

  if (route === 'answer' && req.method === 'POST') { // Quick Fire and mystery picture answers
    const p = game.players[body.pid];
    if (!p) return sendJSON(res, 404, { error: 'You are not in this game — rejoin' });
    if (game.phase !== 'asking') return sendJSON(res, 409, { error: 'Too late!' });
    const bet = game.bets[p.id];
    if (!bet) return sendJSON(res, 409, { error: 'You didn\'t bet on this one' });
    if (bet.answer !== null && bet.answer !== undefined) return sendJSON(res, 409, { error: 'Already answered' });
    const clip = currentClip();
    const answer = Number(body.answer);
    if (!Number.isInteger(answer) || answer < 0 || answer >= clip.options.length) return sendJSON(res, 400, { error: 'Pick an option' });
    bet.answer = answer; bet.at = Date.now() - game.askAt;
    if (allAnswered()) closeAsking();
    broadcast();
    return sendJSON(res, 200, { ok: true });
  }

  if (route === 'selfie' && req.method === 'POST') {
    const p = game.players[body.pid];
    if (!p) return sendJSON(res, 404, { error: 'You are not in this game — rejoin' });
    if (game.phase !== 'snapping') return sendJSON(res, 409, { error: 'Cameras are away' });
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(body.image || ''));
    if (!m) return sendJSON(res, 400, { error: 'That photo didn\'t come through' });
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length < 1000 || buf.length > 2 * 1024 * 1024 || buf[0] !== 0xff || buf[1] !== 0xd8) return sendJSON(res, 400, { error: 'That photo didn\'t come through' });
    selfies[p.id] = { buf, at: Date.now() };
    game.snapped[p.id] = true;
    if (activePlayers().every(x => game.snapped[x.id]) && activePlayers().length) closeSnaps();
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
    // voiceover requests don't touch the game or its countdown
    if (route === 'host/vo') {
      const text = String(body.text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
      const voice = /^[A-Za-z0-9]{10,40}$/.test(body.voice || '') ? body.voice : config.voVoice;
      if (!text || text.length > 420) return sendJSON(res, 400, { error: 'Bad voiceover line' });
      try {
        const mp3 = await speakLine(text, voice);
        res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': mp3.length, 'Cache-Control': 'no-store' });
        return res.end(mp3);
      } catch (e) { console.error('Voiceover failed:', e.message); return sendJSON(res, 502, { error: e.message }); }
    }
    if (route === 'host/voices') {
      try { return sendJSON(res, 200, { voices: await listVoices(), current: config.voVoice }); } catch (e) { return sendJSON(res, 502, { error: e.message }); }
    }
    if (route === 'host/script') { // every line that's known before the night, for the "Prepare voiceover" button
      loadClips();
      return sendJSON(res, 200, { lines: Lines.script(clips, segments) });
    }
    if (route === 'host/extend') {
      const secs = Math.min(25, Math.max(0, Number(body.seconds) || 0));
      if (extendAuto(Date.now() + secs * 1000, String(body.phase || ''))) broadcast();
      return sendJSON(res, 200, { ok: true });
    }
    const action = hostActions[route.slice(5)];
    if (!action) return sendJSON(res, 404, { error: 'Unknown action' });
    const prevAuto = [game.autoAt, game.autoLabel];
    cancelAuto(); // the dealer pressing anything takes over from the countdown
    try { action(body); } catch (e) {
      if (prevAuto[0] && prevAuto[0] > Date.now()) { [game.autoAt, game.autoLabel] = prevAuto; } // nothing happened: keep the display honest
      return sendJSON(res, 409, { error: e.message });
    }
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
  if (p.startsWith('/selfie/')) {
    if (!isHost(req, url)) return sendJSON(res, 403, { error: 'Host screen only' });
    const shot = selfies[p.slice('/selfie/'.length).replace(/\.jpg$/, '')];
    if (!shot) return sendJSON(res, 404, { error: 'Gone' });
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'Content-Length': shot.buf.length });
    return res.end(shot.buf);
  }
  if (p.startsWith('/ref/')) { // a painting for the Copycat round
    const item = clips.find(c => c.image && `${c.id}.jpg` === decodeURIComponent(p.slice(5))); if (!item) return sendJSON(res, 404, { error: 'No such picture' });
    return void refImage(item).then((buf) => {
      if (!buf) { res.writeHead(302, { Location: refUrl(item), 'Cache-Control': 'no-store' }); return res.end(); } // let the browser try for itself
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600', 'Content-Length': buf.length }); res.end(buf);
    });
  }
  if (p.startsWith('/static/')) return serveFile(req, res, PUBLIC_DIR, p.slice('/static/'.length));
  if (p === '/play' || p === '/play/') return serveFile(req, res, PUBLIC_DIR, 'play.html');
  if (p === '/healthz') return sendJSON(res, 200, { ok: true, aiJudge: aiAvailable(), aiLast }); // says whether a key is set, never the key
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
