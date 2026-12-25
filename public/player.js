/* Away in a Wager — one remote control for two kinds of clip.
   Files play from a folder on the laptop in a <video>. The rest play in YouTube's own player, which gets built
   a bit taller than its frame so the title bar (usually a spoiler) sits out of sight. */
'use strict';
const Player = (() => {
  const video = document.getElementById('video');
  const ytBox = document.getElementById('yt');
  let src = null, mode = 'none', api = null, yt = null, ytReady = false, ytId = null, ytWarm = false, ytError = null, onBroken = null, len = null, onAdvert = null, advert = false, since = 0;
  const broken = {};

  function loadApi() {
    if (api) return api;
    api = new Promise((res, rej) => {
      if (window.YT && YT.Player) return res();
      window.onYouTubeIframeAPIReady = () => res();
      const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { api = null; rej(new Error('YouTube won\'t load')); }; document.head.append(s);
      setTimeout(() => { if (!(window.YT && YT.Player)) { api = null; rej(new Error('YouTube is taking too long')); } }, 12000);
    });
    return api;
  }
  function makeYt(id, start) {
    ytReady = false; ytWarm = false; ytError = null; ytId = id;
    return loadApi().then(() => new Promise((res) => {
      if (ytId !== id) return res(false);
      if (yt) { // reuse the same player for every clip: quicker, and the browser keeps letting it make noise
        ytReady = true; yt.mute(); yt.loadVideoById({ videoId: id, startSeconds: start }); return res(true);
      }
      ytBox.replaceChildren(Object.assign(document.createElement('div'), { id: 'ytInner' }));
      yt = new YT.Player('ytInner', {
        width: '100%', height: '100%', videoId: id,
        playerVars: { autoplay: 1, mute: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3, cc_load_policy: 0, start: Math.floor(start), origin: location.origin },
        events: {
          onReady: () => { ytReady = true; yt.mute(); res(true); },
          onError: (e) => { ytError = e.data; broken[ytId] = true; if (onBroken) onBroken(ytId, e.data); res(false); },
          onStateChange: () => {},
        },
      });
    }));
  }
  const st = () => { try { return yt && yt.getPlayerState ? yt.getPlayerState() : -1; } catch (e) { return -1; } };
  const until = (fn, ms) => new Promise((res) => { const t0 = performance.now(); (function go() { if (fn()) return res(true); if (performance.now() - t0 > ms) return res(false); setTimeout(go, 30); })(); });

  // YouTube sometimes sneaks an advert in first. The length gives it away: we know how long the real clip is
  const isAdvert = () => { if (mode !== 'yt' || !len || !yt || !yt.getDuration) return false; const d = yt.getDuration() || 0; if (!(d > 0 && Math.abs(d - len) > 2)) { since = 0; return false; } since = since || performance.now(); return performance.now() - since < 90000; }; // a minute and a half is no advert, so believe YouTube after that
  const setAdvert = (on) => { if (on === advert) return; advert = on; if (onAdvert) onAdvert(on); };

  const P = {
    video, broken,
    onBroken(fn) { onBroken = fn; },
    onAdvert(fn) { onAdvert = fn; },
    get advert() { return advert; },
    get mode() { return mode; },
    get src() { return src; },
    isYt: (s) => /^yt:/.test(s || ''),
    // point at a clip. `at` lets YouTube warm up at the right spot while the title card's still on screen
    load(next, at = 0, seconds = null) {
      if (next === src) return; src = next; len = seconds; P.stopWatching();
      if (P.isYt(next)) {
        mode = 'yt'; video.pause(); if (video.src) { video.removeAttribute('src'); video.load(); }
        const id = next.slice(3);
        makeYt(id, at).then(async (ok) => { // buffer it quietly, then park on the first frame
          if (!ok || src !== next || ytWarm) return;
          await until(() => st() === 1 || src !== next, 9000);
          if (src === next && !P.rolling) { yt.pauseVideo(); yt.seekTo(at, true); ytWarm = true; }
        }).catch((e) => { if (src === next) { broken[id] = true; if (onBroken) onBroken(id, e.message); } });
      } else {
        mode = next ? 'file' : 'none'; if (yt && ytReady) { try { yt.stopVideo(); } catch (e) { /* not started */ } } ytId = null;
        if (next) { video.src = next; video.load(); } else if (video.src) { video.removeAttribute('src'); video.load(); }
      }
      document.getElementById('frame').dataset.mode = mode;
    },
    rolling: false,
    time() { return mode === 'yt' ? (yt && yt.getCurrentTime ? yt.getCurrentTime() || 0 : 0) : video.currentTime; },
    duration() { return mode === 'yt' ? (yt && yt.getDuration ? yt.getDuration() || 0 : 0) : video.duration || 0; },
    aspect() { return mode === 'file' && video.videoWidth ? video.videoWidth / video.videoHeight : null; },
    volume(v) { video.volume = v; if (yt && ytReady && yt.setVolume) yt.setVolume(Math.round(v * 100)); },
    async seek(t) {
      if (mode === 'yt') { await until(() => ytReady, 9000); if (yt && ytReady) { yt.seekTo(t, true); await until(() => Math.abs(P.time() - t) < 0.4, 1200); } return; }
      return new Promise((resolve) => {
        const done = () => { clearTimeout(timer); resolve(); }; const timer = setTimeout(resolve, 2500);
        const go = () => { if (Math.abs(video.currentTime - t) < 0.02) return done(); video.addEventListener('seeked', done, { once: true }); video.currentTime = t; };
        if (video.readyState >= 1) go(); else video.addEventListener('loadedmetadata', go, { once: true });
      });
    },
    // resolves true once pictures are actually moving
    async play(loud = 1) {
      P.rolling = true;
      if (mode === 'yt') {
        const id = ytId; if (!await until(() => ytReady || ytId !== id || broken[id], 12000) || ytId !== id || broken[id]) return false;
        yt.unMute(); yt.setVolume(Math.round(loud * 100)); yt.playVideo();
        if (await until(() => st() === 1 || ytId !== id, 5000)) return ytId === id;
        yt.mute(); yt.playVideo(); // the browser won't allow sound yet: silent beats nothing
        return until(() => st() === 1, 4000);
      }
      video.volume = loud;
      try { await video.play(); return true; } catch (e) { return false; }
    },
    pause() { P.rolling = false; if (mode === 'yt') { if (yt && ytReady && [1, 3].includes(st())) yt.pauseVideo(); } else video.pause(); },
    // stop exactly at t (or just before the end, so YouTube never gets to its "more videos" wall)
    watchUntil(t, cb) {
      const token = ++P._token; const finish = () => { if (token !== P._token) return; P._token++; setAdvert(false); P.pause(); cb(); };
      let still = 0, was = -1;
      const tick = () => {
        if (token !== P._token) return;
        const now = P.time(), dur = P.duration();
        if (mode === 'yt') { // don't count an advert as the clip, and if nothing's moved for two seconds let the dealer at it
          if (now !== was) still = performance.now(); was = now; const stuck = P.rolling && performance.now() - still > 2000;
          setAdvert(isAdvert() || stuck); if (isAdvert()) { P._raf = requestAnimationFrame(tick); return; }
        }
        const end = mode === 'yt' && dur ? Math.min(t ?? Infinity, dur - 0.3) : t;
        if (end !== null && end !== undefined && now >= end - 0.012 && now > 0) return finish();
        if (mode === 'file' && video.ended) return finish();
        if (mode === 'yt' && st() === 0) return finish();
        P._raf = requestAnimationFrame(tick);
      };
      still = performance.now(); tick();
    },
    _token: 0, _raf: 0,
    stopWatching() { P._token++; cancelAnimationFrame(P._raf); setAdvert(false); },
    status: () => ({ mode, ytId, ytReady, ytWarm, ytError, state: st(), t: P.time(), dur: P.duration() }),
  };
  return P;
})();
