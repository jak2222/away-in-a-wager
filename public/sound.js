/* Away in a Wager — sound effects, music and the voiceover. */
'use strict';
const Sound = (() => {
  const FX = ['chip', 'join', 'chips_pay', 'chips_lose', 'card', 'flip', 'wipe', 'curtain', 'sting', 'ministing', 'bell', 'closed', 'freeze', 'drumroll', 'right', 'wrong', 'tick', 'tock', 'shutter', 'match', 'bank', 'fanfare', 'bugle', 'roll', 'sad', 'drop', 'stamp', 'squeak', 'squeak2', 'scamper'];
  const MUSIC = { lobby: { file: 'music_lobby', loop: 60.0, vol: 0.55 }, bed: { file: 'music_bed', loop: 45.6, vol: 0.42 }, cheese: { file: 'music_cheese', loop: 40, vol: 0.5 } };
  const saved = (() => { try { return JSON.parse(localStorage.getItem('aiaw-sound') || '{}'); } catch (e) { return {}; } })();
  const vol = Object.assign({ fx: 0.8, music: 0.5, voice: 1, clips: 1, muted: false }, saved);
  const buffers = {}; const loading = {};
  let ctx = null, busFx, busMusic, busVoice, busShow, duck, hold, master;
  let tune = null, tuneGain = null, tuneTimer = 0, tuneNext = 0, wanted = null;

  function init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ctx = new AC();
    master = ctx.createDynamicsCompressor(); master.threshold.value = -8; master.ratio.value = 6; master.connect(ctx.destination);
    busFx = ctx.createGain(); busMusic = ctx.createGain(); busVoice = ctx.createGain(); duck = ctx.createGain(); hold = ctx.createGain(); busShow = ctx.createGain(); busShow.connect(duck);
    busFx.connect(master); busMusic.connect(hold); hold.connect(duck); duck.connect(master); busVoice.connect(master);
    levels();
    return ctx;
  }
  function levels() {
    if (!ctx) return; const m = vol.muted ? 0 : 1; const t = ctx.currentTime;
    busFx.gain.setTargetAtTime(vol.fx * m, t, 0.05); busMusic.gain.setTargetAtTime(vol.music * m, t, 0.1); busShow.gain.setTargetAtTime(Math.min(1, vol.music * 1.3) * m, t, 0.05); busVoice.gain.setTargetAtTime(vol.voice * m, t, 0.05);
  }
  const persist = () => { try { localStorage.setItem('aiaw-sound', JSON.stringify(vol)); } catch (e) { /* storage off */ } };
  function load(name) {
    if (!init()) return Promise.resolve(null);
    if (!loading[name]) loading[name] = fetch(`/static/media/${name}.mp3`).then(r => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); }).then(b => ctx.decodeAudioData(b)).then(b => { buffers[name] = b; return b; }).catch(() => { delete loading[name]; return null; });
    return loading[name];
  }
  // browsers keep the sound off until someone's clicked something
  function unlock() { if (!init()) return; if (ctx.state === 'suspended') ctx.resume(); FX.forEach(load); if (wanted) music(wanted); }
  ['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, unlock, { passive: true }));

  function play(name, { v = 1, rate = 1, when = 0, stop = 0 } = {}) {
    if (!init() || ctx.state !== 'running') return null;
    const b = buffers[name]; if (!b) { load(name); return null; }
    const s = ctx.createBufferSource(); const g = ctx.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = v;
    s.connect(g).connect(busFx); s.start(ctx.currentTime + when); if (stop) s.stop(ctx.currentTime + when + stop);
    return s;
  }

  // one-off pieces that have to land on the beat of something on screen: starts part way in if we're late
  function cue(name, { bus = 'show', v = 1, late = 0 } = {}) {
    let src = null, dead = false; const g = init() ? ctx.createGain() : null; if (!g) return { stop() {} }; g.gain.value = v; g.connect(bus === 'fx' ? busFx : busShow); const asked = ctx.currentTime;
    load(name).then((b) => { const from = late + (ctx.currentTime - asked); if (!b || dead || ctx.state !== 'running' || from > b.duration - 0.2) return; src = ctx.createBufferSource(); src.buffer = b; src.connect(g); src.start(0, Math.max(0, from)); });
    return { stop(fade = 0.5) { dead = true; if (!src) return; g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3); setTimeout(() => { try { src.stop(); } catch (e) { /* over already */ } }, fade * 1000 + 200); } };
  }

  // ---- music: each loop has a reverb tail, so the next pass starts on the bar while the last one rings out
  async function music(name) {
    wanted = name;
    if (!init() || ctx.state !== 'running') return;
    hold.gain.setTargetAtTime(name ? 1 : 0, ctx.currentTime, name ? 0.5 : 0.18); // null = the band holds, it doesn't start again
    if (!name || tune === name) return;
    stopTune(0.9); tune = name;
    const m = MUSIC[name]; const buf = await load(m.file); if (!buf || tune !== name) return;
    const g = tuneGain = ctx.createGain(); g.gain.value = 0.0001; g.gain.linearRampToValueAtTime(m.vol, ctx.currentTime + 1.4); g.connect(busMusic);
    tuneNext = ctx.currentTime + 0.05;
    const queue = () => {
      if (tune !== name || tuneGain !== g) return;
      while (tuneNext < ctx.currentTime + 4) { const s = ctx.createBufferSource(); s.buffer = buf; s.connect(g); s.start(tuneNext); (g._s = g._s || []).push(s); tuneNext += m.loop; }
      tuneTimer = setTimeout(queue, 1500);
    };
    queue();
  }
  function stopTune(fade) {
    clearTimeout(tuneTimer); const g = tuneGain; tuneGain = null; tune = null; if (!g) return;
    g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setValueAtTime(g.gain.value, ctx.currentTime); g.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + fade);
    setTimeout(() => { (g._s || []).forEach(s => { try { s.stop(); } catch (e) { /* never started */ } }); g.disconnect(); }, fade * 1000 + 100);
  }
  function duckTo(x, t = 0.12) { if (ctx) duck.gain.setTargetAtTime(x, ctx.currentTime, t); }

  // ---- voice: ElevenLabs lines kept on this laptop, so each one's only ever paid for once
  const voice = { mode: 'auto', id: null, available: false, key: '', onError: null, onLength: null };
  try { Object.assign(voice, JSON.parse(localStorage.getItem('aiaw-voice') || '{}')); } catch (e) { /* fresh start */ }
  const saveVoice = () => { try { localStorage.setItem('aiaw-voice', JSON.stringify({ mode: voice.mode, id: voice.id })); } catch (e) { /* storage off */ } };
  const voBuf = {}; let speaking = null, talking = false, sayToken = 0, failedAt = 0;
  const mode = () => (voice.mode === 'auto' ? (voice.available ? 'eleven' : 'off') : voice.mode === 'eleven' && !voice.available ? 'off' : voice.mode);
  async function fetchLine(text) {
    const id = `${voice.id || 'default'}|${text}`; if (voBuf[id]) return voBuf[id];
    const url = '/vo-cache/' + encodeURIComponent(id); let store = null, hit = null;
    try { store = await caches.open('aiaw-vo'); hit = await store.match(url); } catch (e) { store = null; }
    let data;
    if (hit) data = await hit.arrayBuffer();
    else {
      const r = await fetch('/api/host/vo', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Host-Key': voice.key }, body: JSON.stringify({ text, voice: voice.id || undefined }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Voiceover didn\'t answer');
      data = await r.arrayBuffer();
      if (store) store.put(url, new Response(data.slice(0), { headers: { 'Content-Type': 'audio/mpeg' } })).catch(() => {});
    }
    if (!init()) return null;
    voBuf[id] = await ctx.decodeAudioData(data); return voBuf[id];
  }
  function hush() {
    sayToken++; talking = false;
    if (speaking) { try { speaking.stop(); } catch (e) { /* already done */ } speaking = null; }
    if (window.speechSynthesis && speechSynthesis.speaking) speechSynthesis.cancel();
    duckTo(1, 0.3);
  }
  function laptopVoice() {
    const vs = speechSynthesis.getVoices();
    return vs.find(v => /Google UK English Male/i.test(v.name)) || vs.find(v => /en-GB/i.test(v.lang) && /natural/i.test(v.name)) || vs.find(v => /en-GB/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null;
  }
  // say one line, or several back to back. Resolves when it's finished talking.
  async function say(text, opts = {}) {
    const lines = (Array.isArray(text) ? text : [text]).filter(Boolean); const how = mode();
    if (!lines.length || how === 'off' || vol.muted || !vol.voice) return false;
    if (how === 'eleven' && Date.now() - failedAt < 20000) return false; // it just fell over: don't hammer it mid-show
    hush(); talking = true; const token = sayToken; setTimeout(() => { if (token === sayToken) talking = false; }, 25000);
    if (opts.delay) await new Promise(r => setTimeout(r, opts.delay));
    if (token !== sayToken) return false;
    if (how === 'laptop') {
      if (!window.speechSynthesis) return false;
      duckTo(0.28);
      if (voice.onLength) voice.onLength(lines.join(' ').length / 14 + 0.6);
      for (const l of lines) {
        if (token !== sayToken) return false;
        await new Promise((res) => { const u = new SpeechSynthesisUtterance(l); const v = laptopVoice(); if (v) u.voice = v; u.lang = 'en-GB'; u.rate = 1.04; u.volume = Math.min(1, vol.voice); u.onend = u.onerror = res; speechSynthesis.speak(u); setTimeout(res, 20000); });
      }
      if (token === sayToken) { talking = false; duckTo(1, 0.4); }
      return true;
    }
    try {
      const bufs = await Promise.all(lines.map(fetchLine));
      if (token !== sayToken || !ctx || ctx.state !== 'running') return false;
      duckTo(0.28);
      if (voice.onLength) voice.onLength(bufs.reduce((t, b) => t + b.duration + 0.18, 0));
      for (const b of bufs) {
        if (token !== sayToken) return false;
        await new Promise((res) => { const s = ctx.createBufferSource(); s.buffer = b; s.connect(busVoice); s.onended = res; speaking = s; s.start(); setTimeout(res, b.duration * 1000 + 600); });
        await new Promise(r => setTimeout(r, 140));
      }
      if (token === sayToken) { speaking = null; talking = false; duckTo(1, 0.4); }
      return true;
    } catch (e) {
      failedAt = Date.now(); talking = false; duckTo(1, 0.3); if (voice.onError) voice.onError(e.message); return false;
    }
  }
  return {
    play, cue, music, say, hush, load, unlock, vol, voice, mode,
    prepare: (text) => fetchLine(text), // record a line ahead of time
    set(k, v) { vol[k] = v; levels(); persist(); if (k === 'muted' && v) hush(); },
    setVoice(k, v) { voice[k] = v; saveVoice(); if (k === 'mode' && v === 'off') hush(); },
    get ready() { return !!ctx && ctx.state === 'running'; },
    get tune() { return tune; },
    get talking() { return talking; },
  };
})();
