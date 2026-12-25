/* Away in a Wager — jockeys' silks, drawn from a few words so they match what the horse is wearing in the footage.
   { b: body, p: pattern, c: pattern colour, s: sleeves, sp: sleeve pattern, sc: its colour, k: cap, kp: cap pattern, kc: its colour } */
'use strict';
(function (root) {
  let n = 0;
  const star = (x, y, r, c) => `<path fill="${c}" d="${Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.42 : r; return `${i ? 'L' : 'M'}${(x + q * Math.cos(a)).toFixed(1)} ${(y + q * Math.sin(a)).toFixed(1)}`; }).join('')}Z"/>`;
  function fill(kind, c, x, y, w, h) {
    if (!kind || kind === 'plain') return '';
    if (kind === 'stripes') return Array.from({ length: 4 }, (_, i) => `<rect x="${x + w * (i * 2 + 1) / 9}" y="${y}" width="${w / 9}" height="${h}" fill="${c}"/>`).join('');
    if (kind === 'hoops') return Array.from({ length: 4 }, (_, i) => `<rect x="${x}" y="${y + h * (i * 2 + 1) / 9}" width="${w}" height="${h / 9}" fill="${c}"/>`).join('');
    if (kind === 'chevrons') return Array.from({ length: 4 }, (_, i) => `<path d="M${x} ${y + h * (0.02 + i * 0.27)}L${x + w / 2} ${y + h * (0.2 + i * 0.27)}L${x + w} ${y + h * (0.02 + i * 0.27)}V${y + h * (0.14 + i * 0.27)}L${x + w / 2} ${y + h * (0.32 + i * 0.27)}L${x} ${y + h * (0.14 + i * 0.27)}Z" fill="${c}"/>`).join('');
    if (kind === 'belt') return `<rect x="${x}" y="${y + h * 0.36}" width="${w}" height="${h * 0.24}" fill="${c}"/>`;
    const spots = kind === 'stars' ? [[.24, .2], [.72, .14], [.5, .42], [.2, .66], [.8, .6], [.5, .84]] : [[.22, .16], [.62, .12], [.42, .36], [.82, .34], [.2, .56], [.6, .58], [.86, .74], [.38, .8]];
    return spots.map(([a, b]) => (kind === 'stars' ? star(x + a * w, y + b * h, w * 0.15, c) : `<circle cx="${x + a * w}" cy="${y + b * h}" r="${w * 0.075}" fill="${c}"/>`)).join('');
  }
  function svg(o, cls) {
    const s = Object.assign({ b: '#c01530', s: '#fffaf0', k: '#c01530' }, o || {}); const id = `slk${++n}`; const line = 'stroke="#1c1210" stroke-width="3" stroke-linejoin="round"';
    const body = 'M42 62Q60 72 78 62L92 74L88 142Q60 150 32 142L28 74Z', left = 'M42 62L28 74L8 118L24 128L34 104Z', right = 'M78 62L92 74L112 118L96 128L86 104Z', cap = 'M36 42Q36 12 60 12Q84 12 84 42Q60 34 36 42Z';
    const cp = s.kp === 'quartered' ? `<path d="M60 8H90V44H60Z" fill="${s.kc}"/>` : s.kp === 'spots' ? `<circle cx="48" cy="26" r="4" fill="${s.kc}"/><circle cx="62" cy="20" r="4" fill="${s.kc}"/><circle cx="74" cy="29" r="4" fill="${s.kc}"/><circle cx="60" cy="33" r="4" fill="${s.kc}"/>` : s.kp === 'stripes' ? `<path d="M45 8H53V44H45ZM67 8H75V44H67Z" fill="${s.kc}"/>` : '';
    return `<svg class="${cls || 'silk'}" viewBox="0 0 120 152" aria-hidden="true"><defs><clipPath id="${id}b"><path d="${body}"/></clipPath><clipPath id="${id}l"><path d="${left}"/></clipPath><clipPath id="${id}r"><path d="${right}"/></clipPath><clipPath id="${id}k"><path d="${cap}"/></clipPath></defs>
      <path d="${left}" fill="${s.s}"/><g clip-path="url(#${id}l)">${fill(s.sp, s.sc, 6, 60, 36, 70)}</g><path d="${left}" fill="none" ${line}/><path d="${right}" fill="${s.s}"/><g clip-path="url(#${id}r)">${fill(s.sp, s.sc, 78, 60, 36, 70)}</g><path d="${right}" fill="none" ${line}/>
      <path d="${body}" fill="${s.b}"/><g clip-path="url(#${id}b)">${fill(s.p, s.c, 28, 60, 64, 86)}</g><path d="${body}" fill="none" ${line}/>
      <path d="${cap}" fill="${s.k}"/><g clip-path="url(#${id}k)">${cp}</g><path d="${cap}" fill="none" ${line}/><path d="M34 42Q60 32 86 42Q92 48 84 49Q60 40 36 49Q28 48 34 42Z" fill="${s.k}" ${line}/><circle cx="60" cy="11" r="4.5" fill="${s.k}" ${line}/></svg>`;
  }
  root.Silks = { svg };
})(window);
