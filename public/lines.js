/* Away in a Wager — what the voiceover says.
   Shared by the server (to prepare lines before the night) and the host screen (to say them). */
'use strict';
(function (root) {
  const Race = typeof module !== 'undefined' && module.exports ? require('./race.js') : root.Race;
  const L = 'ABCDEF'; const WORD = ['', 'evens', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  const pick = (list, seed) => { let n = 0; for (const c of String(seed)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return list[n % list.length]; };
  const tidy = (s) => String(s || '').replace(/[“”]/g, '"').replace(/[‘’]/g, '\'').replace(/…/g, '...').replace(/\s+/g, ' ').trim();
  const stop = (s) => { const t = tidy(s); return /[.!?]$/.test(t) ? t : t + '.'; };

  const NO_MORE = ['No more bets!', 'That\'s it. No more bets!', 'Hands off your chips. No more bets.'];
  const OPEN = ['Your guess, please. Be specific.', 'Type it in, and be specific.', 'Bets are open. Tell me exactly what happens.'];
  const BANK = ['Nobody saw that coming. The bank says thank you very much.', 'Not one of you. The bank takes the lot.', 'Nobody called it. Straight to the bank.'];
  const EASY = ['Everybody got it. Too easy.', 'All of you? Fine. Half your stake back on top.', 'Everyone called it, so don\'t spend it all at once.'];

  const lines = {
    round: (seg) => tidy(seg.vo || `${seg.interlude ? '' : 'Next round. '}${seg.title}!`),
    clipIntro: (c) => stop(c.caption),
    clipBets: (c) => c.type === 'choice' && c.options.length > 2
      ? tidy('Is it... ' + c.options.map((o, i) => `${L[i]}, ${tidy(o).replace(/[.!?]$/, '')}`).join('... ') + '?')
      : c.type === 'choice' ? tidy(`${c.options.map((o, i) => `${L[i]}, ${tidy(o).replace(/[.!?]$/, '')}`).join('... or ')}?`) : pick(OPEN, c.id),
    noMore: (c) => pick(NO_MORE, c.id),
    clipAnswer: (c) => c.type === 'choice' ? `It's ${L[c.answer]}. ${stop(c.options[c.answer])}` : stop(c.answerText),
    subject: (q) => `The subject is... ${stop(q.category)}`,
    question: (q) => tidy(q.question),
    quizAnswer: (q) => `It's ${L[q.answer]}. ${stop(q.options[q.answer])}`,
    fact: (q) => (q.fact ? stop(q.fact) : ''),
    prompt: (s) => s.mode === 'animal' ? `Your best impression of... ${stop(s.prompt)}` : s.mode === 'copy' ? 'Match this. Face, hands, the lot.' : s.mode === 'after' ? `Here's the before. ${stop(s.prompt)}` : s.mode ? stop(s.prompt) : `Your prompt. ${stop(s.prompt)}`,
    marks: () => 'On your marks...',
    hunt: (s) => `Find... ${tidy(s.find).toLowerCase()}! ${stop(s.prompt)}`,
    theAfter: () => 'So, what really happened?',
    snapAway: () => 'Go on, then. Say cheese.',
    sniffing: () => 'Claude is having a sniff of your photos.',
    welcomeCheese: () => 'Welcome to Say Cheese. Phones out, scan the code, and find yourself a hole.',
    cameras: () => 'Cameras out. Commit to the bit.',
    faces: () => 'Claude is studying your faces.',
    winnerIs: () => 'And the winner is...',
    bjBets: () => 'Place your bets.',
    bank: (id) => pick(BANK, id),
    easy: (id) => pick(EASY, id),
    dealerBust: () => 'The dealer\'s bust! Everybody still in gets paid.',
    house: () => 'The house wins. It always does.',
    raceBets: (c) => c.real || c.yt ? tidy(`This one really happened. ${c.runners.length} runners. Pick your horse.`) : tidy(`Pick your horse! ${c.runners.map(x => `${x.name}, ${WORD[x.odds] || x.odds} to one`).join('. ')}.`),
    raceOrders: () => 'They\'re going into the gates. They\'re under starter\'s orders.',
    raceNobody: () => 'And nobody was on it. The bank sends its love.',
    rlBets: () => 'Five numbers each, please. Three spins on the same five.',
    rlSpin: () => 'No more bets. Round she goes.',
    landed: (n, colour, who) => tidy(`${n}${n ? `, ${colour}` : '. Zero'}. ${who.length ? `${who.join(' and ')}!` : ''}`),
    hlCall: () => 'Higher, or lower?',
    blurry: (c) => tidy(`Here's a blurry... ${stop(c.category)} The sooner you call it, the more it pays.`),
    reveal: (c) => `It's ${stop(c.options[c.answer])}`,
    care: (gifts, amount) => { const n = gifts.map(g => g.name); const who = n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]} are` : `${n[0]} is`; const again = gifts.every(g => g.again); return tidy(`${who} skint${again ? '. Again' : ''}. The house has sent a care package. ${amount} chips${n.length > 1 ? ' each' : ''}. ${again ? 'Still' : 'All hail'}... The Peasant${n.length > 1 ? 's' : ''}.`); },
    lobby: () => 'Good evening, and welcome to Away in a Wager. Phones out, scan the code, take a seat.',
    finale: () => 'That\'s it. Hands off the chips. Let\'s see who\'s won.',
  };

  // everything that can be recorded before anyone's sat down
  function script(items, segments) {
    const cheese = items.some(c => c.mode);
    const out = cheese ? [lines.welcomeCheese(), lines.marks(), lines.theAfter(), lines.snapAway(), lines.sniffing(), lines.winnerIs()] : [lines.lobby(), lines.finale(), lines.cameras(), lines.faces(), lines.winnerIs(), lines.bjBets(), lines.dealerBust(), lines.house(), ...BANK, ...EASY, lines.rlBets(), lines.rlSpin(), lines.hlCall()];
    for (const s of segments) out.push(lines.round(s));
    for (const c of items) {
      if (c.kind === 'clip') out.push(lines.clipIntro(c), lines.clipBets(c), lines.noMore(c), lines.clipAnswer(c));
      else if (c.kind === 'quiz') out.push(lines.subject(c), lines.question(c), lines.quizAnswer(c), lines.fact(c));
      else if (c.kind === 'selfie') out.push(c.mode === 'hunt' ? lines.hunt(c) : lines.prompt(c));
      else if (c.kind === 'blur') out.push(lines.blurry(c), tidy(c.question), lines.reveal(c));
      else if (c.kind === 'race' && c.yt) out.push(lines.raceBets(c), lines.raceNobody());
      else if (c.kind === 'race') out.push(lines.raceBets(c), lines.raceOrders(), lines.raceNobody(), ...Race.allLines(c.runners.map(x => x.name)));
    }
    return [...new Set(out.filter(Boolean))];
  }
  const api = Object.assign({ script }, lines);
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Lines = api;
})(typeof window !== 'undefined' ? window : this);
