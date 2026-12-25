/* Say Cheese — what the telly shows. The shared bits (timer, seats, gallery) live in host.js. */
'use strict';
const Say = (() => {
  const art = (markup, cls) => svg(markup, cls);
  const cheeses = (n) => `${n} ${n === 1 ? 'cheese' : 'cheeses'}`;

  // ---- put the room in its cheese clothes, or take them off again
  let worn = null;
  function dress(s) {
    if (s.theme === worn) return; const was = worn; worn = s.theme; const cheese = s.theme === 'cheese';
    document.body.dataset.theme = s.theme; document.title = cheese ? 'Say Cheese' : 'Away in a Wager'; document.querySelector('.logo').textContent = cheese ? 'Say Cheese' : 'Away in a Wager';
    const wall = document.getElementById('cheese'); if (cheese && !wall.firstChild) wall.innerHTML = Cheese.wall();
    if (was) films = {};
  }

  // ---- the films: real ones, straight from Wikimedia Commons, frozen on the before. If they won't load there's a still.
  let films = {};
  const still = (c, which) => `/static/cheese/${c.id}-${which}.jpg`;
  function film(c, which) {
    const key = `${c.id}|${which}`; if (films[key]) return films[key].el;
    const f = c.film, v = h('video', { playsinline: true, preload: 'auto', src: f.src }); v.muted = true; const pic = h('img', { src: still(c, which), alt: '' }); const el = h('div', { class: 'film', 'data-id': c.id }, pic, v);
    const at = which === 'before' ? f.before : f.from; const it = films[key] = { el, v, ok: false, done: false };
    v.addEventListener('loadedmetadata', () => { v.currentTime = at; }, { once: true }); v.addEventListener('seeked', () => { it.ok = true; el.classList.add('ready'); }, { once: true }); v.addEventListener('error', () => { it.ok = false; el.classList.remove('ready'); });
    it.end = () => { it.done = true; pic.src = still(c, 'after'); v.pause(); if (it.ok) v.currentTime = f.after; };
    it.roll = () => { if (it.done || !it.ok) return it.end(); v.playbackRate = f.rate || 1; v.play().catch(it.end); (function watch() { if (it.done) return; if (v.currentTime >= f.to || v.ended) return it.end(); requestAnimationFrame(watch); })(); setTimeout(() => !it.done && it.end(), (f.to - f.from) / (f.rate || 1) * 1000 + 2500); };
    return el;
  }
  const scene = (c, which) => { if (!c.toon) return film(c, which); const t = art(Cheese.toon(which), 'film toon'); t.firstElementChild.setAttribute('preserveAspectRatio', 'xMidYMid slice'); return t; };

  // ---- what everybody's copying, or guessing
  function painting(c) {
    const p = c.image; const img = h('img', { src: p.url, alt: p.alt });
    const frame = h('figure', { class: 'painting', style: `--ar:${p.aspect}` }, h('div', { class: 'gilt' }, img), h('figcaption', {}, p.credit));
    img.addEventListener('error', () => { const t = h('div', { class: 'lost' }, h('b', {}, 'The painting\'s gone missing. Do this:'), p.alt); img.replaceWith(t); }, { once: true });
    return frame;
  }
  function pair(c, open) {
    const cover = h('div', { class: 'cover' }, art(`<svg viewBox="0 0 480 360" preserveAspectRatio="xMidYMid slice"><rect width="480" height="360" fill="#ffc928"/><circle cx="70" cy="70" r="42" fill="#ee9a12"/><circle cx="420" cy="290" r="56" fill="#ee9a12"/><circle cx="400" cy="60" r="24" fill="#ee9a12"/><circle cx="90" cy="300" r="30" fill="#ee9a12"/><g transform="translate(240 396) scale(1.5)">${Cheese.mouse({ eyes: 'sly', mouth: 'smile', arms: [[-34, -196], [30, -120]], tail: 0 })}</g></svg>`, 'shush'));
    const el = h('div', { class: `pair${open ? ' open' : ''}` }, h('div', { class: 'half' }, scene(c, 'before'), h('b', {}, 'Before')), h('div', { class: 'half' }, h('div', { class: 'after' }, scene(c, 'after'), cover), h('b', {}, 'After')));
    return el;
  }

  // ---- the screens
  const slots = (n) => h('div', { class: 'wall slots', style: `--pw:${Math.min(n, 9)}` }, S.players.map((p, i) => h('div', { class: `polaroid slot${p.snapped ? ' got' : ''}`, style: `--r:${(i % 2 ? 1 : -1) * (2 + (i * 7) % 5)}deg; --c:${colourOf(p.id)}` }, h('div', { class: 'ph' }, p.snapped ? '✓' : ''), h('div', { class: 'cap2' }, p.name))));
  const wallWidth = (n, most = 14) => Math.min(most, (92 - 2.4 * (n - 1)) / Math.max(1, n));
  const twice = (c) => (c.double ? h('div', { class: 'twice' }, 'Last photo. Worth double.') : null);
  function brief(c, small) {
    const cls = `prompt${small ? ' small' : ''}`;
    if (c.mode === 'hunt') return h('div', { class: 'hunt' }, h('div', { class: 'wanted' }, h('span', {}, 'Find'), h('b', {}, c.find)), h('div', { class: `${cls} then` }, c.prompt));
    if (c.mode === 'animal') return [h('p', { class: 'lead' }, 'Your best impression of'), h('div', { class: cls }, c.prompt)];
    return h('div', { class: cls }, c.prompt);
  }
  function screens(c, P, at) {
    const pic = c.image ? () => painting(c) : c.mode === 'after' ? () => pair(c) : null;
    if (P === 'intro') {
      if (viewKey === at) return;
      if (c.mode === 'hunt') return show(at, () => h('div', { class: 'sf' }, art(Cheese.stand({ eyes: 'wide', mouth: 'smile', tilt: -6, arms: [[-62, -58], [62, -58]] }), 'standin'), h('div', { class: 'prompt' }, 'On your marks…'), h('p', { class: 'lead' }, 'The clock starts the second you see what to find. First proper photo in gets ', h('b', {}, `${cheeses(S.config.cheeseFast)} extra`), '.')));
      return show(at, () => h('div', { class: `sf${pic ? ' withpic' : ''}` }, pic ? pic() : null, h('div', {}, twice(c), brief(c))));
    }
    if (P === 'snapping') {
      const got = S.players.map(p => p.snapped ? 1 : 0).join(''); const key = `${at}|${got}|${S.players.length}`; if (viewKey === key) return; const again = viewKey.startsWith(at);
      if (again) { const old = content.querySelector('.wall'); if (old) { old.replaceWith(slots(pic ? 8 : 10)); viewKey = key; return; } } // leave the picture alone, just tick people off
      return show(key, () => [timer(), h('div', { class: `sf snapping${pic ? ' withpic' : ''}` }, pic ? pic() : null, h('div', {}, twice(c), brief(c, !!pic), slots(pic ? 8 : 10)))]);
    }
    if (P === 'selfie-judging') {
      if (viewKey === at) return;
      if (c.mode === 'after') {
        show(at, () => h('div', { class: 'sf reveal' }, h('div', { class: 'prompt small' }, 'So, what really happened?'), pair(c)));
        const el = content.querySelector('.pair'), mine = at; Sound.play('drumroll');
        return void setTimeout(() => { if (viewKey !== mine) return; el.classList.add('open'); Sound.play('ministing'); if (c.toon) Sound.play('squeak', { v: 1, rate: 0.8 }); const f = films[`${c.id}|after`]; if (f) f.roll(); }, 2150);
      }
      return show(at, () => h('div', { class: 'sf' }, h('div', { class: 'prompt small' }, 'Claude\'s having a sniff'), h('div', { class: 'wall', style: `--pw:${wallWidth(S.selfie ? S.selfie.count : 1)}` }, Array.from({ length: (S.selfie && S.selfie.count) || 0 }, (_, i) => h('div', { class: 'polaroid slot shuf', style: `--r:${(i % 2 ? 1 : -1) * 4}deg;animation-delay:${i * 0.15}s` }, h('div', { class: 'ph' }), h('div', { class: 'cap2' }, '?'))))));
    }
    if (P === 'results' && S.lastResult) {
      const R = S.lastResult; if (viewKey === at) return;
      return show(at, () => { const cr = h('div', { class: 'crown' }); cr.innerHTML = CROWN;
        return h('div', { class: 'cheeseboard' }, h('div', { class: 'polaroid shown win', style: '--pw:18; transform:rotate(-2deg)' }, h('img', { class: 'ph', src: selfieSrc(R.winner), alt: '' }), h('div', { class: 'cap2' }, pName(R.winner)), cr),
          h('div', {}, h('div', { class: 'prompt small' }, R.reason || `${pName(R.winner)} takes it`), h('div', { class: 'rows' }, R.rows.map((r, i) => h('div', { class: 'line', style: `animation-delay:${0.3 + i * 0.15}s; --c:${colourOf(r.pid)}` }, h('b', {}, r.name), h('div', { class: 'g' }, r.why.join(', ')), h('span', { class: 'd' }, `+${r.delta}`), art(Cheese.icon(), 'bit'))))));
      });
    }
    content.replaceChildren(); viewKey = '';
  }

  // the gallery's drawn by host.js: these add the thing they were copying, and the medals
  const heading = (c) => h('div', { class: 'prompt small slim' }, c.mode === 'hunt' ? `${c.find}. ${c.prompt}` : c.mode === 'copy' ? 'Who got closest?' : c.mode === 'after' ? 'Who saw it coming?' : c.prompt);
  function dressWall(wall, c, v) {
    const real = c.image || c.mode === 'after'; const n = v.order.length + (real ? 1 : 0); wall.style.setProperty('--pw', wallWidth(n).toFixed(2)); if (!real) return;
    const ph = c.image ? h('img', { class: 'ph', src: c.image.url, alt: c.image.alt }) : h('div', { class: 'ph' }, scene(c, 'after')); const f = films[`${c.id}|after`]; if (f && !f.done) f.end();
    wall.prepend(h('div', { class: 'polaroid shown real', style: '--r:-2deg' }, ph, h('div', { class: 'cap2' }, c.image ? 'The original' : 'The after')));
  }
  function medals(wall, v) {
    const pin = (pid, text) => { const card = pid && [...wall.children].find(x => x.dataset.pid === pid); if (!card) return; let box = card.querySelector('.medals'); if (!box) card.append(box = h('div', { class: 'medals' })); box.append(h('span', {}, text)); };
    const x = S.clip && S.clip.double ? 2 : 1; if (v.second !== v.winner) pin(v.second, `Second +${S.config.cheeseSecond * x}`); pin(v.quick, `Fastest +${S.config.cheeseFast * x}`);
  }

  function lobby() {
    const n = S.segments.length;
    return [restoreBar(), h('div', { class: 'lobby' }, h('div', {}, h('div', { class: 'title' }, h('h1', {}, Theatre.letters('Say', 0.2), Theatre.letters('Cheese!', 0.4)), art(Cheese.stand({ hat: 'crown', arms: [[-42, -96], [42, -96]], front: Cheese.camera(0, -98, .92) }), 'snapper')),
      h('p', {}, `${n} rounds of daft photos. Claude picks the best one every time. Most cheese at the end is the big cheese.`), gamePicker(), S.clipsError ? h('p', { class: 'bad' }, S.clipsError) : null), joinTicket('Scan to find a hole', null))];
  }
  function roundCard(seg) {
    return h('div', { class: 'sign', 'data-scene': seg.scene }, art(Cheese.emblem(seg.scene), 'emblem'), h('div', { class: 'sign-no' }, `Round ${['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'][seg.roundNo - 1] || seg.roundNo}`),
      h('div', { class: 'sign-title', style: `--n:${Math.max(8, seg.title.length)}` }, Theatre.letters(seg.title)), h('ol', { class: 'sign-rules' }, seg.rules.map((r, i) => h('li', { style: `animation-delay:${1.5 + i * 0.9}s` }, r))));
  }
  function finale(top, rest) {
    return h('div', { class: 'finish' }, art(Cheese.stand({ hat: 'crown', eyes: 'open', mouth: 'grin', scarf: colourOf(top.id), arms: [[-54, -176], [54, -176]], front: Cheese.wedge(4, -238, 1.15) }, '-130 -300 260 312'), 'champmouse'), h('p', {}, 'The big cheese is'), h('div', { class: 'champ', style: `--n:${Math.max(6, top.name.length)}` }, Theatre.letters(top.name, 2.2, 0.08)), h('p', { style: 'animation:rise .6s 3.2s both' }, `with ${cheeses(top.chips)}`), h('div', { class: 'others', style: 'animation:rise .6s 4s both' }, rest.map((p, i) => h('span', {}, `${i + 2}. ${p.name}`, h('b', {}, p.chips)))));
  }

  // who says what. True means it's been dealt with here.
  function direct(s, V, lag) {
    const c = s.clip, P = s.phase; if (!c) return false;
    if (P === 'intro') { V(c.mode === 'hunt' ? Lines.marks() : Lines.prompt(c), 150); return true; }
    if (P === 'snapping') { Sound.play('bell', { v: 0.6 }); V(c.mode === 'hunt' ? Lines.hunt(c) : Lines.snapAway(), 200); return true; }
    if (P === 'selfie-judging') { V(c.mode === 'after' ? Lines.theAfter() : Lines.sniffing(), 200); return true; }
    if (P === 'results') { const w = lag / 1000; Sound.play('right', { when: w, v: 0.7 }); Sound.play('squeak', { when: w + 0.5, v: 0.8 }); setTimeout(() => s.lastResult && s.lastResult.rows.forEach(r => Theatre.flyChips(document.querySelector(`.seat[data-pid="${r.pid}"]`), r.delta * 8, colourOf(r.pid), true)), lag); return true; }
    return false;
  }
  return { dress, lobby, roundCard, screens, heading, dressWall, medals, finale, direct, get films() { return films; } };
})();
