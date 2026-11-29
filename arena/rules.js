/* Fight rules: the twist each villain on Frodo's road brings to the fight, and the blessings Frodo can take at the camps
   between fights. Each rule is an emblem its player starts the game with (the engine's registerRules and deck.rules):
   it's announced as the game begins and then works like any triggered or static ability. The text is what the page
   shows, so it says exactly what the code does. Villain rules belong to the villain ("you" is the hero); blessings
   belong to the hero. */
(function (root, factory) {
  const A = typeof module === 'object' && module.exports ? require('./engine.js') : root.Arena;
  if (typeof module === 'object' && module.exports) require('./msh.js');
  const R = factory(A);
  A.registerRules(R);
  if (typeof module === 'object' && module.exports) module.exports = R;
})(typeof self !== 'undefined' ? self : this, function (A) {
'use strict';
const L = A.lib;
const { isCreature, pow, tou, emit, dirty, makeTokens, tempt, amass, damageCreature, drawCards, scryChoice, noteLoss } = L;
const { T } = L.mshKit;
const R = {};

// The rule's owner's opponent: for a villain's rule, the hero
const foeOf = (G, em) => G.players[1 - em.owner];
// Which of their own turns a player is on (1 for their first)
const turnOf = (G, P) => Math.floor((G.turn + (G.first === P.i ? 1 : 0)) / 2);
// Upkeep triggers for the rule's owner (mine) or the other player (theirs)
const atMyUpkeep = (run, label) => T('upkeep', { you: true, label, run });
const atTheirUpkeep = (run, label, cond) => T('upkeep', { opp: true, label, run, cond });
const loseLife = (G, P, n) => { P.life -= n; noteLoss(G, P, n); emit(G, 'life', `${P.name} loses ${n} life.`, { who: P.i, target: `p${P.i}`, amount: n }); };

/* ============================================================ Frodo's road: one rule per villain */

// 1. Bag End: Lobelia defends the house she means to have with her umbrella
const WHACK = 1;
R.umbrella = {
  name: 'Lobelia’s umbrella', short: 'Umbrella', whack: WHACK,
  text: `Whenever you attack, Lobelia whacks your strongest attacker with her umbrella: it gets -${WHACK}/-0 until end of turn.`,
  trig: [T('attacks', { opp: true, label: 'Lobelia’s umbrella', run: (G, X) => {
    const c = X.O.bf.filter((x) => isCreature(x) && x.attacking).sort((a, b) => pow(b) - pow(a) || tou(b) - tou(a))[0];
    if (!c) return;
    const n = R.umbrella.whack;
    c.tp -= n;
    dirty(G);
    emit(G, 'pump', `${X.P.name} whacks ${c.def.name} with her umbrella: it gets -${n}/-0 until end of turn.`, { who: X.P.i, cards: [c.id] });
  } })],
};

// 2. Bree: everything costs more at the Prancing Pony when Bill Ferny is about
R.prices = {
  name: 'Bree prices', short: 'Bree prices',
  text: 'The first spell you cast each turn costs 1 more mana.',
  tax: (G, em, P, card) => (P.i !== em.owner && !P.cast ? 1 : 0),
};

// 3. Weathertop: a night attack on a hilltop, with only the hobbits and Strider to hold it, and the Riders flee at sunrise
const DAWN = 10, NIGHT_LOSS = 20;
R.night = {
  name: 'Night on Weathertop', short: 'Nightfall', dawn: DAWN, loss: NIGHT_LOSS,
  text: `You start with ${40 - NIGHT_LOSS} life instead of 40, and the Riders’ creatures get +1/+0. Hold out until your ${['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'][DAWN]} turn: then the sun rises, the Riders flee and you win.`,
  start: (G, P, em) => { const H = foeOf(G, em), n = R.night.loss; H.life -= n; H.life0 = (H.life0 || 0) - n; emit(G, 'life', `${H.name} starts with ${H.life} life on Weathertop.`, { who: H.i, target: `p${H.i}`, amount: n }); },
  statics: [{ who: 'all', f: { side: 'you' }, p: 1 }],
  trig: [atTheirUpkeep((G, X) => {
    emit(G, 'info', 'The sun rises over Weathertop, and the Riders flee.', { who: X.O.i });
    X.P.loseNow = true;
    X.P.loseWhy = 'the sun rises over Weathertop and the Riders flee';
  }, 'Sunrise', (G, src, ev) => turnOf(G, ev.P) >= R.night.dawn)],
};

// 4. The West-gate of Moria: the Watcher reaches out of the lake
R.grip = {
  name: 'The Watcher’s grip', short: 'Tentacles',
  text: 'At the start of each of the Watcher’s turns, it seizes your biggest untapped creature and taps it.',
  trig: [atMyUpkeep((G, X) => {
    const c = X.O.bf.filter((x) => isCreature(x) && !x.tapped).sort((a, b) => pow(b) - pow(a) || tou(b) - tou(a) || b.def.value - a.def.value)[0];
    if (!c) return;
    c.tapped = true;
    dirty(G);
    emit(G, 'tapfx', `A tentacle seizes ${c.def.name}: it's tapped.`, { who: X.P.i, cards: [c.id] });
  }, 'The Watcher’s grip')],
};

// 5. The Bridge of Khazad-dûm: whatever goes at the Balrog comes back burned
R.udun = {
  name: 'Flame of Udûn', short: 'Flame of Udûn',
  text: 'At the end of each of your turns, the Balrog deals 1 damage to each creature you control that attacked this turn.',
  trig: [T('endStep', { opp: true, label: 'Flame of Udûn', cond: (G, src, ev) => ev.nth === 1, run: (G, X) => {
    const O = X.O, cs = (O.atkTurn === G.turn ? O.atkLog || [] : []).filter((c, k, a) => a.indexOf(c) === k && O.bf.includes(c) && isCreature(c));
    if (!cs.length) return;
    emit(G, 'info', 'The Balrog’s flame deals 1 damage to each creature that attacked it this turn.', { who: X.P.i, cards: cs.map((c) => c.id) });
    for (const c of cs) damageCreature(G, c, 1, X.src, { noncombat: true });
  } })],
};

// 6. Amon Hen: the Uruk-hai keep coming while Saruman is left in peace
R.forges = {
  name: 'The forges of Isengard', short: 'Isengard',
  text: 'At the start of each of Saruman’s turns he amasses Orcs 1 (his Orc Army gets a +1/+1 counter, or he makes one), unless you attacked him on your last turn.',
  trig: [atMyUpkeep((G, X) => {
    if (X.O.atkTurn === G.turn - 1 && (X.O.atkLog || []).length) { emit(G, 'info', `${X.O.name} kept Saruman busy: no Orcs from the forges this turn.`, { who: X.P.i }); return; }
    amass(G, X.P, 1);
  }, 'The forges of Isengard')],
};

// 7. The Dead Marshes: the more the Ring works on Frodo, the hungrier Gollum gets
R.precious = {
  name: 'Precious', short: 'Precious',
  text: 'Gollum’s creatures get +1/+0 for each time the Ring has tempted you, up to +3.',
  statics: [{ who: 'all', f: { side: 'you' }, pFn: (G, src) => Math.min(3, (foeOf(G, src).ring && foeOf(G, src).ring.n) || 0) }],
};

// 8. Minas Morgul: the Nine bring terror with them
R.terror = {
  name: 'Terror of the Nine', short: 'Terror',
  text: 'The Witch-king’s creatures have fear: only black creatures and artifact creatures can block them.',
  statics: [{ who: 'all', f: { side: 'you' }, kw: ['fear'] }],
};

// 9. Cirith Ungol: tunnels full of webs, and her sting
R.webs = {
  name: 'Webs and poison', short: 'Webs',
  text: 'Your creatures enter the battlefield tapped, and Shelob’s creatures have deathtouch.',
  oppCreaturesTapped: true,
  statics: [{ who: 'all', f: { side: 'you' }, kw: ['deathtouch'] }],
};

// 10. Mount Doom: the Ring grows heavier with every step
R.eye = {
  name: 'The weight of the Ring', short: 'The Ring’s weight',
  text: 'At the start of each of your turns, the Ring tempts you, then you lose life equal to the number of times it has tempted you this game.',
  trig: [atTheirUpkeep((G, X) => { tempt(G, X.O); if (!G.over) loseLife(G, X.O, X.O.ring.n); }, 'The weight of the Ring')],
};

/* ============================================================ Blessings from the camps (the hero's own) */

// Rivendell
R.healing = {
  name: 'Elrond’s healing', short: 'Healing', blessing: true,
  text: 'You start every fight with 5 more life.',
  start: (G, P) => { P.life += 5; P.life0 = (P.life0 || 0) + 5; emit(G, 'life', `${P.name} starts with 5 more life (Elrond’s healing).`, { who: P.i, target: `p${P.i}`, amount: 5 }); },
};
R.counsel = {
  name: 'The Council of Elrond', short: 'Council', blessing: true,
  text: 'You start every fight with an extra card in hand.',
  start: (G, P) => { drawCards(G, P, 1); emit(G, 'draw', `${P.name} draws an extra card (the Council of Elrond).`, { who: P.i }); },
};
// Lothlórien
R.mirror = {
  name: 'The Mirror of Galadriel', short: 'Mirror', blessing: true,
  text: 'At the start of each of your turns, scry 1.',
  trig: [atMyUpkeep((G, X) => { scryChoice(G, X.P, 1); }, 'The Mirror of Galadriel')],
};
R.cloak = {
  name: 'Elven cloak', short: 'Cloak', blessing: true,
  text: 'Your commander has hexproof: spells and abilities your enemies control can’t target it.',
  statics: [{ who: 'all', f: { side: 'you', fn: (G, c) => !!c.cmdr }, kw: ['hexproof'] }],
};
// Henneth Annûn
const RANGER = { id: 'rule-ranger-of-ithilien-1-1', name: 'Ranger of Ithilien', p: 1, t: 1, colors: ['W'], sub: ['Human', 'Ranger'], kw: [] };
R.rangers = {
  name: 'Rangers of Ithilien', short: 'Rangers', blessing: true,
  text: 'You start every fight with two 1/1 white Human Ranger creature tokens.',
  start: (G, P) => { const t = makeTokens(G, P, RANGER, 2); emit(G, 'token', `Two Rangers of Ithilien join ${P.name}.`, { who: P.i, cards: t.map((c) => c.id) }); },
};
R.staves = {
  name: 'Faramir’s staves', short: 'Staves', blessing: true,
  text: 'Your Halflings get +1/+1.',
  statics: [{ who: 'all', f: { side: 'you', sub: 'Halfling' }, p: 1, t: 1 }],
};

return R;
});
