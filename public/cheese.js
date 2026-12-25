/* Say Cheese — the mice, the cheese and the mousetrap. All drawn here, shared by the telly and the phones. */
'use strict';
const Cheese = (() => {
  const INK = '#2e1437', FUR = '#a99ac2', FUR2 = '#8d7dab', BELLY = '#efe6f7', EAR = '#ff9db3', PINK = '#ff8aa5', GOLD = '#ffc928', DEEP = '#ee9a12', PALE = '#ffe07a', WAX = '#d7263d';
  const S = `stroke="${INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;
  const num = (n) => Math.round(n * 10) / 10;

  // a wedge of cheese, sat with its point to the left. s = 1 is about 120 wide
  function wedge(x, y, s = 1, extra = '') {
    return `<g transform="translate(${x} ${y}) scale(${s})" ${extra}><path d="M-60 -4L38 -46Q58 -34 60 -10L60 -6L-60 -4Z" fill="${PALE}" ${S}/><path d="M-60 -4L60 -8V34Q60 38 56 38H-56Q-60 38 -60 34Z" fill="${GOLD}" ${S}/>
      <circle cx="-26" cy="16" r="9" fill="${DEEP}"/><circle cx="14" cy="23" r="6" fill="${DEEP}"/><path d="M60 2A12 12 0 0 0 60 26Z" fill="${DEEP}"/><ellipse cx="22" cy="-24" rx="10" ry="5" fill="${DEEP}" transform="rotate(-14 22 -24)"/><circle cx="-4" cy="4" r="4" fill="${DEEP}"/></g>`;
  }
  const icon = (cls = 'wedge') => `<svg class="${cls}" viewBox="-66 -54 132 98" aria-hidden="true">${wedge(0, 0)}</svg>`;

  // just the head. eyes: open, wide, shut, sly, pop. mouth: grin, o, smile, scream, flat
  function head({ eyes = 'open', mouth = 'grin', fur = FUR, hat = '' } = {}) {
    const eye = (x) => eyes === 'shut' ? `<path d="M${x - 9} -8Q${x} 2 ${x + 9} -8" fill="none" ${S}/>`
      : eyes === 'wide' ? `<circle cx="${x}" cy="-10" r="14" fill="#fff" ${S}/><circle cx="${x}" cy="-9" r="5" fill="${INK}"/>`
      : eyes === 'pop' ? `<ellipse cx="${x * 1.25}" cy="-18" rx="19" ry="23" fill="#fff" ${S}/><circle cx="${x * 1.25}" cy="-16" r="5" fill="${INK}"/>`
      : eyes === 'sly' ? `<circle cx="${x}" cy="-8" r="9" fill="${INK}"/><path d="M${x - 13} -14L${x + 13} -14" ${S}/>`
      : `<g class="blink"><ellipse cx="${x}" cy="-9" rx="8.5" ry="10" fill="${INK}"/><circle cx="${x + 3}" cy="-13" r="3.2" fill="#fff"/></g>`;
    const gob = mouth === 'grin' ? `<path d="M-19 19Q0 44 19 19Q0 26 -19 19Z" fill="#7a1230" ${S}/><path d="M-7 23H7V32Q7 34 5 34H-5Q-7 34 -7 32Z" fill="#fff" stroke="${INK}" stroke-width="3"/><path d="M0 23V34" stroke="${INK}" stroke-width="2.5"/>`
      : mouth === 'o' ? `<ellipse cx="0" cy="28" rx="8" ry="10" fill="#7a1230" ${S}/>` : mouth === 'scream' ? `<path d="M-20 18Q0 10 20 18Q26 60 0 62Q-26 60 -20 18Z" fill="#7a1230" ${S}/><path d="M-7 16H7V26H-7Z" fill="#fff" stroke="${INK}" stroke-width="3"/><path d="M-13 50Q0 40 13 50Q6 60 0 60Q-8 60 -13 50Z" fill="${PINK}"/>`
      : mouth === 'flat' ? `<path d="M-10 26H10" ${S}/>` : `<path d="M-14 20Q0 32 14 20" fill="none" ${S}/>`;
    return `<g class="ears"><circle cx="-44" cy="-44" r="33" fill="${fur}" ${S}/><circle cx="-44" cy="-42" r="20" fill="${EAR}"/><circle cx="44" cy="-44" r="33" fill="${fur}" ${S}/><circle cx="44" cy="-42" r="20" fill="${EAR}"/></g>
      <path d="M0 -48C34 -48 52 -26 50 0C48 26 26 42 0 42C-26 42 -48 26 -50 0C-52 -26 -34 -48 0 -48Z" fill="${fur}" ${S}/><path d="M0 2C18 2 30 10 28 22C26 34 12 38 0 38C-12 38 -26 34 -28 22C-30 10 -18 2 0 2Z" fill="${BELLY}"/>
      ${gob}<g stroke="${INK}" stroke-width="3" stroke-linecap="round"><path d="M-32 12L-62 6M-32 19L-62 22M32 12L62 6M32 19L62 22"/></g><ellipse cx="0" cy="8" rx="10" ry="7.5" fill="${PINK}" ${S}/>${eye(-20)}${eye(20)}${hat}`;
  }
  const HATS = {
    beret: `<path d="M-40 -42Q-52 -74 -4 -78Q50 -80 42 -46Q0 -58 -40 -42Z" fill="${WAX}" ${S}/><path d="M0 -78L4 -90" ${S}/>`,
    cat: `<path d="M-58 -18Q-62 -58 -54 -92L-26 -64Q0 -72 26 -64L54 -92Q62 -58 58 -18Q34 -48 0 -48Q-34 -48 -58 -18Z" fill="#ff9f3f" ${S}/><path d="M-49 -76L-46 -56L-34 -63ZM49 -76L46 -56L34 -63Z" fill="${EAR}"/><path d="M-10 -66V-54M0 -68V-53M10 -66V-54" ${S}/>`,
    trilby: `<path d="M-34 -44Q-34 -84 -8 -80Q0 -74 8 -80Q34 -84 34 -44Z" fill="${INK}"/><path d="M-34 -52H34V-44H-34Z" fill="${WAX}"/><path d="M-60 -40Q0 -56 60 -40Q0 -26 -60 -40Z" fill="${INK}"/>`,
    crown: `<path d="M-32 -44L-38 -84L-17 -66L0 -92L17 -66L38 -84L32 -44Q0 -54 -32 -44Z" fill="${GOLD}" ${S}/><circle cx="0" cy="-62" r="5" fill="${WAX}"/>`,
  };
  // the whole mouse, stood on 0,0. arms = where each paw goes
  function mouse({ arms = [[-58, -40], [58, -40]], eyes, mouth, fur = FUR, hat = '', scarf = WAX, fat = 1, tilt = 0, tail = 1, front = '', behind = '', legs = true } = {}) {
    const arm = ([x, y], side) => { const sx = side * 34 * Math.min(1.25, fat), sy = -72, mx = (sx + x) / 2 + side * 14, my = (sy + y) / 2 + 8; return `<path d="M${num(sx)} ${sy}Q${num(mx)} ${num(my)} ${x} ${y}" fill="none" stroke="${INK}" stroke-width="24" stroke-linecap="round"/><path d="M${num(sx)} ${sy}Q${num(mx)} ${num(my)} ${x} ${y}" fill="none" stroke="${fur}" stroke-width="14" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="10" fill="${PINK}" ${S}/>`; };
    const hatSvg = HATS[hat] || hat;
    return `<g class="mouse">${behind}${tail ? `<path class="tail" d="M20 -12C70 4 96 -16 88 -46C84 -62 104 -72 116 -62" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round"/><path class="tail" d="M20 -12C70 4 96 -16 88 -46C84 -62 104 -72 116 -62" fill="none" stroke="${PINK}" stroke-width="5" stroke-linecap="round"/>` : ''}
      ${legs ? `<ellipse cx="-24" cy="-5" rx="19" ry="9" fill="${PINK}" ${S}/><ellipse cx="24" cy="-5" rx="19" ry="9" fill="${PINK}" ${S}/>` : ''}<path d="M0 -104C${32 * fat} -104 ${48 * fat} -62 ${46 * fat} -34C${44 * fat} -10 ${24 * fat} -4 0 -4C${-24 * fat} -4 ${-44 * fat} -10 ${-46 * fat} -34C${-48 * fat} -62 ${-32 * fat} -104 0 -104Z" fill="${fur}" ${S}/><ellipse cx="0" cy="-42" rx="${28 * fat}" ry="32" fill="${BELLY}"/>
      ${scarf ? `<path d="M-32 -96Q0 -76 32 -96L34 -82Q0 -62 -34 -82Z" fill="${scarf}" ${S}/>` : ''}${arm(arms[0], -1)}${arm(arms[1], 1)}<g transform="translate(0 -132) rotate(${tilt})">${head({ eyes, mouth, fur, hat: hatSvg })}</g>${front}</g>`;
  }
  const camera = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-18 -28L-12 -40H12L18 -28Z" fill="${INK}"/><rect x="-44" y="-28" width="88" height="58" rx="10" fill="${INK}"/><rect x="-44" y="-14" width="88" height="10" fill="${WAX}"/><circle r="21" cy="3" fill="${BELLY}"/><circle r="14" cy="3" fill="${INK}"/><circle cx="-5" cy="-2" r="4" fill="#fff"/><rect x="24" y="-24" width="13" height="7" rx="2" fill="${GOLD}"/></g>`;

  // ---- one little act per round, for the title cards
  const speed = Array.from({ length: 5 }, (_, i) => `<path d="M${-150 - i % 2 * 20} ${-40 - i * 34}H${-96 + i % 3 * 8}" stroke="#fff6dc" stroke-width="8" stroke-linecap="round"/>`).join('');
  const EMBLEM = {
    c1: () => mouse({ hat: 'beret', eyes: 'shut', mouth: 'o', arms: [[-70, -70], [66, -72]], front: `<g transform="translate(66 -86)"><rect x="-6" y="-8" width="92" height="62" rx="5" fill="${INK}"/><g class="clap"><rect x="-6" y="-26" width="92" height="16" rx="4" fill="${INK}"/><path d="M8 -26L0 -10M30 -26L22 -10M52 -26L44 -10M74 -26L66 -10" stroke="#fff6dc" stroke-width="8"/></g><path d="M10 14H70M10 30H52" stroke="#fff6dc" stroke-width="5" stroke-linecap="round"/></g>` }),
    c2: () => `<g class="dash">${speed}</g><g class="scamper">${mouse({ eyes: 'wide', mouth: 'scream', arms: [[-52, -176], [58, -178]], tilt: 5, front: wedge(4, -214, .95) })}</g>`,
    c3: () => mouse({ hat: 'cat', eyes: 'sly', mouth: 'grin', arms: [[-66, -112], [66, -112]], scarf: '#ff9f3f', front: `<path d="M-74 -118V-132M-65 -121V-136M-56 -118V-131M56 -118V-131M65 -121V-136M74 -118V-132" ${S}/>` }),
    c4: () => `<g transform="translate(-104 0) scale(.86)"><rect x="-86" y="-232" width="172" height="236" rx="6" fill="#8a4b12" ${S}/><rect x="-72" y="-218" width="144" height="208" fill="#ffe9a8" ${S}/><g transform="translate(0 -14) scale(.82)">${mouse({ eyes: 'wide', mouth: 'o', arms: [[-46, -150], [46, -150]], fur: '#d9a35a', scarf: '#fff', tail: 0 })}</g><path d="M-86 4L-72 -10M86 4L72 -10M-86 -232L-72 -218M86 -232L72 -218" ${S}/></g><g transform="translate(96 0) scale(.86)">${mouse({ eyes: 'wide', mouth: 'o', arms: [[-46, -150], [46, -150]] })}</g>`,
    c5: () => `<g transform="translate(-108 0) scale(.8)">${mouse({ eyes: 'wide', mouth: 'smile', arms: [[-40, -60], [66, -52]], tail: 0, front: wedge(92, -40, .8) })}</g><path d="M-26 -84H14M2 -100L18 -84L2 -68" fill="none" stroke="#fff6dc" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(108 0) scale(.8)">${mouse({ eyes: 'shut', mouth: 'smile', fat: 1.7, arms: [[-34, -44], [34, -44]] })}</g>`,
  };
  const emblem = (scene) => `<svg viewBox="-200 -250 400 262">${(EMBLEM[scene] || EMBLEM.c1)()}</svg>`;

  // ---- the cartoon before and after
  function toon(which) {
    const bg = `<rect width="480" height="360" fill="#ffd9a0"/><path d="M0 288H480V360H0Z" fill="#c96f3b"/><path d="M0 288H480" ${S}/><path d="M40 0V288M160 0V288M280 0V288M400 0V288" stroke="#ffcb80" stroke-width="16"/>`;
    const board = (bar) => `<path d="M210 306L418 306L444 332L184 332Z" fill="#b98146" ${S}/><path d="M184 332H444V342H184Z" fill="#8a5a28" ${S}/><circle cx="314" cy="312" r="13" fill="none" ${S}/>${bar}`;
    if (which === 'before') return `<svg viewBox="0 0 480 360">${bg}${board(`<path d="M330 312Q400 270 424 308" fill="none" stroke="#6b6b7d" stroke-width="8" stroke-linecap="round"/>`)}${wedge(262, 294, .55)}<g transform="translate(112 326) scale(1.12)">${mouse({ eyes: 'open', mouth: 'grin', arms: [[-30, -94], [96, -66]], tilt: 9 })}</g></svg>`;
    const rays = Array.from({ length: 14 }, (_, i) => `<path d="M0 -150L-15 -250H15Z" transform="translate(200 160) rotate(${i * 360 / 14})" fill="#fff3c4"/>`).join('');
    return `<svg viewBox="0 0 480 360">${bg}${rays}${board(`<path d="M300 318Q268 282 236 318" fill="none" stroke="#6b6b7d" stroke-width="9" stroke-linecap="round"/>`)}<path d="M214 236C250 250 210 280 262 312" fill="none" stroke="${INK}" stroke-width="15"/><path d="M214 236C250 250 210 280 262 312" fill="none" stroke="${PINK}" stroke-width="6"/>
      <g transform="translate(196 246) scale(1.02)">${mouse({ eyes: 'pop', mouth: 'scream', arms: [[-84, -178], [84, -178]], tail: 0, front: wedge(96, -206, .55) })}</g><g transform="translate(386 92) rotate(12)"><path d="M0 -58L16 -28L50 -40L36 -8L66 10L32 20L38 54L8 34L-16 60L-22 26L-58 28L-36 2L-60 -26L-24 -26Z" fill="${WAX}" ${S}/><text text-anchor="middle" y="10" font-family="Bagel, Bricolage, sans-serif" font-size="27" fill="#fff6dc">SNAP!</text></g></svg>`;
  }
  // a mouse peeking out of a hole, wearing somebody's colour
  const peek = (colour, face = {}) => `<svg viewBox="-70 -96 140 132"><g class="popup"><path d="M-40 60Q-40 26 0 26Q40 26 40 60Z" fill="${colour}" ${S}/>${head(face)}</g></svg>`;
  const stand = (opts, view = '-120 -262 240 274') => `<svg viewBox="${view}">${mouse(opts)}</svg>`;

  // ---- the backdrop: a wall of cheese with things living in it. x, y, radius, and whether anybody's home
  const HOLES = [[86, 168, 92, 1], [1512, 214, 112, 1], [262, 44, 44], [1322, 40, 56], [54, 470, 50], [1560, 500, 74, 1], [196, 330, 22], [1398, 372, 26], [150, 640, 66, 1], [1440, 654, 38], [420, 118, 16], [1180, 96, 18], [330, 560, 20], [1290, 560, 22], [700, 30, 26], [930, 640, 24], [560, 640, 34]];
  function wall() {
    return `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><rect width="1600" height="900" fill="var(--cheese)"/><path d="M0 0H1600V900H0Z" fill="url(#cr)"/><path d="M0 0H1600V900H0Z" fill="url(#cg)"/><defs><radialGradient id="cg" cx=".5" cy=".42" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><radialGradient id="cr" cx=".5" cy=".45" r=".78"><stop offset=".6" stop-color="var(--crust)" stop-opacity="0"/><stop offset="1" stop-color="var(--crust)" stop-opacity=".75"/></radialGradient>${HOLES.map(([x, y, r], i) => `<clipPath id="ch${i}"><circle cx="${x}" cy="${y}" r="${r}"/></clipPath>`).join('')}</defs>
      <g class="veins" fill="none" stroke="#5f8f95" stroke-linecap="round"><path d="M-20 300C160 260 180 420 360 380S560 470 700 420" stroke-width="16"/><path d="M1620 120C1500 180 1420 100 1300 190S1120 210 1040 300" stroke-width="20"/><path d="M1620 620C1480 560 1400 700 1250 640S1100 730 980 700" stroke-width="14"/><path d="M260 -20C300 120 420 110 470 230" stroke-width="12"/><path d="M640 920C660 800 780 800 800 700" stroke-width="12"/></g>
      ${HOLES.map(([x, y, r, home], i) => `<g clip-path="url(#ch${i})"><circle cx="${x}" cy="${y}" r="${r}" fill="${home ? 'var(--den)' : 'var(--hole)'}"/><circle cx="${x + r * .16}" cy="${y + r * .2}" r="${r}" fill="${home ? 'var(--den2)' : 'var(--hole2)'}"/>${home ? `<g transform="translate(${x} ${y + r * .34}) scale(${num(r / 78)})"><g class="lodger" style="animation-delay:${-i * 3.7}s">${head({ mouth: i % 2 ? 'smile' : 'grin' })}</g></g>` : ''}</g><path d="M${x - r * .92} ${y + r * .4}A${r} ${r} 0 0 0 ${x + r * .92} ${y + r * .4}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="${num(Math.max(3, r * .07))}" stroke-linecap="round"/>`).join('')}</svg>`;
  }
  // the wipe: a mouse hauling a slab of cheese right across the telly
  function slab() {
    const holes = [[130, 150, 80], [420, 90, 46], [700, 210, 100], [1050, 110, 60], [1330, 250, 90], [260, 420, 54], [560, 520, 110], [900, 460, 64], [1190, 560, 80], [120, 720, 90], [420, 800, 50], [760, 780, 80], [1080, 820, 56], [1380, 700, 60]];
    return `<svg class="cheeseface" viewBox="0 0 1500 900" preserveAspectRatio="none"><path d="M40 0H1470Q1500 60 1476 130T1490 280T1470 420T1494 580T1474 720T1490 900H40Q0 820 26 700T10 520T30 360T8 200T40 0Z" fill="${GOLD}" stroke="${INK}" stroke-width="12"/>${holes.map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r}" fill="${DEEP}"/><ellipse cx="${x + r * .15}" cy="${y + r * .18}" rx="${r * .85}" ry="${r * .82}" fill="#dd8a0b"/>`).join('')}</svg>
      <svg class="tug" viewBox="-190 -240 420 260"><path d="M40 -104Q130 -84 230 -110" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round"/><path d="M40 -104Q130 -84 230 -110" fill="none" stroke="#e9c795" stroke-width="5"/><g class="scamper">${mouse({ eyes: 'shut', mouth: 'grin', tilt: -14, arms: [[-20, -92], [44, -104]] })}</g></svg>`;
  }
  return { slab, wedge, icon, head, mouse, camera, emblem, toon, peek, stand, wall, INK };
})();
