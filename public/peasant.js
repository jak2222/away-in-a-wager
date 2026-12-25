/* Away in a Wager — The Peasant: the badge you wear for the rest of the game once the house has had to bail you out.
   Used by the telly and the phones. Everything's sized in ems, so it fits wherever it's pinned. */
'use strict';
const Peasant = {
  turnip: '<svg viewBox="0 0 40 46" aria-hidden="true"><g stroke="#2a160c" stroke-width="2.4" stroke-linejoin="round"><path d="M19 15C16 8 11 6 6 5C8 11 12 15 19 16Z" fill="#5fae45"/><path d="M21 15C24 8 29 6 34 5C32 11 28 15 21 16Z" fill="#5fae45"/><path d="M20 15C16 9 18 4 20 1C22 4 24 9 20 15Z" fill="#7cc95c"/><path d="M5 23C5 15 13 13 20 13C27 13 35 15 35 23C35 32 27 35 22.5 38.5C21 40 20 45 20 45C20 45 19 40 17.5 38.5C13 35 5 32 5 23Z" fill="#fbf3e2"/><path d="M5 23C5 15 13 13 20 13C27 13 35 15 35 23C29 28 25 24 20 27C15 24 11 28 5 23Z" fill="#a9448f"/></g></svg>',
  badge(cls = '') { const d = document.createElement('span'); d.className = `shame ${cls}`.trim(); d.innerHTML = `${Peasant.turnip}<span>The Peasant</span>`; return d; },
  // brown paper, string, and a few chips poking out of the top
  parcel: `<svg viewBox="0 0 240 210" aria-hidden="true"><g stroke="#2a160c" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${[[70, 52, '#c01530', -14], [118, 40, '#2456c7', 4], [164, 54, '#1c9a62', 16]].map(([x, y, c, r]) => `<g transform="rotate(${r} ${x} ${y})"><circle cx="${x}" cy="${y}" r="27" fill="${c}"/><circle cx="${x}" cy="${y}" r="19" fill="none" stroke="#fffaf0" stroke-width="6" stroke-dasharray="9 11"/><circle cx="${x}" cy="${y}" r="10" fill="#fffaf0" stroke-width="3"/></g>`).join('')}<path d="M22 66L218 66L210 200L30 200Z" fill="#c08a52"/><path d="M22 66L48 50L192 50L218 66Z" fill="#dba96d"/><path d="M22 66L218 66L216 96L24 96Z" fill="#a9743f" stroke="none" opacity=".45"/></g><g fill="none" stroke="#fbf3e2" stroke-width="7" stroke-linecap="round"><path d="M120 66L120 199M28 136L213 136"/><path d="M120 134C98 104 76 116 84 130C90 140 110 138 120 134C142 104 164 116 156 130C150 140 130 138 120 134M120 136L100 164M120 136L142 162"/></g><g transform="rotate(-7 74 172)"><rect x="42" y="158" width="62" height="27" rx="3" fill="#fbf3e2" stroke="#2a160c" stroke-width="3"/><text x="73" y="177" text-anchor="middle" font-family="Bricolage, sans-serif" font-weight="800" font-size="15" fill="#c01530">PITY</text></g></svg>`,
};

// ---- the telly's bit: a sad trombone, a parcel off the back of a lorry, and the stamp. Only the host page draws this
const Care = {
  LAND: 2.7, STAMP: 4.5,
  direct(C, V) {
    Sound.hush(); Sound.play('sad', { when: 0.1, v: 0.9 }); Sound.play('drop', { when: Care.LAND - 0.85, v: 0.9 }); Sound.play('chips_pay', { when: Care.LAND + 0.2, v: 0.7 });
    setTimeout(() => C.gifts.forEach(g => { const seat = document.querySelector(`.seat[data-pid="${g.pid}"]`); if (seat && S.phase === 'care') Theatre.flyChips(seat, C.amount, colourOf(g.pid), true); }), Care.LAND * 1000);
    Sound.play('stamp', { when: Care.STAMP, v: 1 }); return V(Lines.care(C.gifts, C.amount), Sound.mode && Sound.mode() === 'off' ? 0 : 2300);
  },
  screen(at) {
    if (viewKey === at) return; const C = S.care; const n = C.gifts.map(g => g.name); const many = n.length > 1; const again = C.gifts.every(g => g.again); const who = many ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0];
    show(at, () => { const box = h('div', { class: 'cbox' }); box.innerHTML = Peasant.parcel; const title = `${who} ${many ? 'are' : 'is'} skint${again ? '. Again' : ''}`;
      return h('div', { class: 'care' }, h('div', { class: 'cdrop' }, box, h('i', { class: 'puff' })), h('div', { class: 'cside' },
        h('div', { class: 'ctitle', style: `--n:${Math.max(10, title.length)}` }, title),
        h('p', { class: 'cnum' }, h('b', {}, `+${fmt(C.amount)}`), h('span', {}, `A care package from the house${many ? ', for each of them' : ''}.`, C.percent && C.leader ? h('br', {}) : null, C.percent && C.leader ? `That's ${C.percent}% of what ${C.leader}'s got.` : '')),
        h('div', { class: 'cstamp' }, Peasant.badge(), again ? h('small', {}, 'Still.') : null))); });
    content.classList.remove('pop');
  },
};
