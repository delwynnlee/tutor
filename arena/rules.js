/* Fight rules: the twist each villain on Frodo's, Cloud's and Captain America's roads brings to the fight, and the blessings the hero can
   take at the camps between fights. Each rule is an emblem its player starts the game with (the engine's registerRules and deck.rules):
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
const { isCreature, pow, tou, emit, dirty, makeTokens, tempt, amass, damageCreature, drawCards, scryChoice, noteLoss, gainLife, addCounters, hasSub, gainControl } = L;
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

/* ============================================================ Cloud's road: one rule per villain */

// 1. Sector 7 slums: Reno traps whatever comes at the Turks first
R.pyramid = {
  name: 'Reno’s pyramid', short: 'Pyramid',
  text: 'Each turn, the first creature other than a token to enter the battlefield under your control enters tapped, caught in Reno’s pyramid.',
  oppCreaturesTapped: (G, em, P, card) => { if (!card || em.mem.turn === G.turn) return false; em.mem.turn = G.turn; return true; },
};
// 2. Shinra Tower: the president has the company's money behind him
R.payroll = {
  name: 'Shinra’s payroll', short: 'Payroll',
  text: 'At the start of each of Rufus’s turns, he gains 2 life.',
  trig: [atMyUpkeep((G, X) => { gainLife(G, X.P, 2); emit(G, 'life', `${X.P.name} gains 2 life (Shinra’s payroll).`, { who: X.P.i, target: `p${X.P.i}`, amount: 2 }); }, 'Shinra’s payroll')],
};
// 3. The Big Bridge: the sight of your blades makes Gilgamesh fight harder
R.collector = {
  name: 'The sword collector', short: 'Collector',
  text: 'Gilgamesh’s creatures get +1/+0 for each Equipment you control, up to +2.',
  statics: [{ who: 'all', f: { side: 'you' }, pFn: (G, src) => Math.min(2, foeOf(G, src).bf.filter((c) => hasSub(c, 'Equipment')).length) }],
};
// 4. Pandaemonium: the Emperor conscripts more soldiers whenever he's outnumbered
const SOLDIER = { id: 'rule-palamecian-soldier-2-2', name: 'Palamecian Soldier', p: 2, t: 2, colors: ['B'], sub: ['Human', 'Soldier'], kw: [] };
R.conscripts = {
  name: 'Imperial conscription', short: 'Conscription',
  text: 'At the start of each of the Emperor’s turns, if you control more creatures than he does, he creates a 2/2 black Soldier.',
  trig: [atMyUpkeep((G, X) => {
    if (X.O.bf.filter(isCreature).length <= X.P.bf.filter(isCreature).length) return;
    const t = makeTokens(G, X.P, SOLDIER, 1); emit(G, 'token', `The Emperor conscripts a Palamecian Soldier.`, { who: X.P.i, cards: t.map((c) => c.id) });
  }, 'Imperial conscription')],
};
// 5. The edge of time: time compression lets Ultimecia's creatures act at once
R.compression = {
  name: 'Time compression', short: 'Compression',
  text: 'Ultimecia’s creatures have haste.',
  statics: [{ who: 'all', f: { side: 'you' }, kw: ['haste'] }],
};
// 6. Memoria: pushed to the edge, Kuja goes into Trance
R.trance = {
  name: 'Trance', short: 'Trance',
  text: 'While Kuja has 20 or less life, his creatures get +1/+1.',
  statics: [{ who: 'all', f: { side: 'you' }, cond: (G, em, P) => P.life <= 20, p: 1, t: 1 }],
};
// 7. The Calm Lands: Sin rebuilds itself from what it destroys
R.rebuild = {
  name: 'Sin rebuilds', short: 'Rebuild',
  text: 'Whenever a creature you control dies, Sin gains 2 life.',
  trig: [T('die', { opp: true, label: 'Sin rebuilds', run: (G, X) => { gainLife(G, X.P, 2); emit(G, 'life', `${X.P.name} gains 2 life (Sin rebuilds).`, { who: X.P.i, target: `p${X.P.i}`, amount: 2 }); } })],
};
// 8. The World of Ruin: Kefka poisoned the river
R.poison = {
  name: 'The poisoned river', short: 'Poison',
  text: 'You can’t gain life, and at the start of each of your turns you lose 1 life.',
  oppNoGain: true,
  trig: [atTheirUpkeep((G, X) => { loseLife(G, X.O, 1); }, 'The poisoned river')],
};
// 9. The Northern Crater: Jenova's cells grow in her creatures
R.cells = {
  name: 'Jenova’s cells', short: 'Cells',
  text: 'At the start of each of Jenova’s turns, her strongest creature gets a +1/+1 counter.',
  trig: [atMyUpkeep((G, X) => {
    const c = X.P.bf.filter(isCreature).sort((a, b) => pow(b) - pow(a) || tou(b) - tou(a))[0];
    if (c) addCounters(G, c, 1);
  }, 'Jenova’s cells')],
};
// 10. The Lifestream: every fourth turn, Supernova
const NOVA = 4;
R.supernova = {
  name: 'Supernova', short: 'Supernova', every: NOVA,
  text: 'At the start of every fourth turn of Sephiroth’s, Supernova: you lose half your life, rounded down.',
  trig: [atMyUpkeep((G, X) => {
    if (turnOf(G, X.P) % R.supernova.every) return;
    const n = Math.floor(X.O.life / 2);
    emit(G, 'info', 'Sephiroth casts Supernova.', { who: X.P.i });
    if (n > 0) loseLife(G, X.O, n);
  }, 'Supernova')],
};

/* ============================================================ Blessings from Cloud's camps */

// Cosmo Canyon
R.cure = {
  name: 'Cure materia', short: 'Cure', blessing: true,
  text: 'At the start of each of your turns, you gain 1 life.',
  trig: [atMyUpkeep((G, X) => { gainLife(G, X.P, 1); emit(G, 'life', `${X.P.name} gains 1 life (Cure).`, { who: X.P.i, target: `p${X.P.i}`, amount: 1 }); }, 'Cure materia')],
};
R.limit = {
  name: 'Limit Break', short: 'Limit Break', blessing: true,
  text: 'Your commander gets +2/+0.',
  statics: [{ who: 'all', f: { side: 'you', fn: (G, c) => !!c.cmdr }, p: 2 }],
};
// The Gold Saucer
const CHOCOBO = { id: 'rule-chocobo-2-2', name: 'Chocobo', p: 2, t: 2, colors: ['G'], sub: ['Bird'], kw: [] };
R.chocobo = {
  name: 'A chocobo of your own', short: 'Chocobo', blessing: true,
  text: 'You start every fight with a 2/2 green Bird creature token named Chocobo.',
  start: (G, P) => { const t = makeTokens(G, P, CHOCOBO, 1); emit(G, 'token', `A Chocobo joins ${P.name}.`, { who: P.i, cards: t.map((c) => c.id) }); },
};
R.lucky = {
  name: 'Lucky sevens', short: 'Lucky', blessing: true,
  text: 'You start every fight with an extra card in hand.',
  start: (G, P) => { drawCards(G, P, 1); emit(G, 'draw', `${P.name} draws an extra card (lucky sevens).`, { who: P.i }); },
};
// Mideel
R.lifestream = {
  name: 'The Lifestream', short: 'Lifestream', blessing: true,
  text: 'Your creatures get +0/+1.',
  statics: [{ who: 'all', f: { side: 'you' }, t: 1 }],
};
R.materia = {
  name: 'Mastered materia', short: 'Materia', blessing: true,
  text: 'Your creatures get +1/+0.',
  statics: [{ who: 'all', f: { side: 'you' }, p: 1 }],
};

/* ============================================================ Captain America's road: one rule per villain */

// 1. The Lemurian Star: Batroc leads with his feet
const KICK = 2;
R.savate = {
  name: 'Savate', short: 'Savate', kick: KICK,
  text: `Whenever Batroc attacks, his strongest attacker gets +${KICK}/+0 until end of turn.`,
  trig: [T('attacks', { you: true, label: 'Savate', run: (G, X) => {
    const c = X.P.bf.filter((x) => isCreature(x) && x.attacking).sort((a, b) => pow(b) - pow(a) || tou(b) - tou(a))[0];
    if (!c) return;
    c.tp += R.savate.kick;
    dirty(G);
    emit(G, 'pump', `${c.def.name} leads with a savate kick: it gets +${R.savate.kick}/+0 until end of turn.`, { who: X.P.i, cards: [c.id] });
  } })],
};
// 2. Lagos: Crossbones' crew are rigged to go out with a bang
R.rigged = {
  name: 'Rigged to blow', short: 'Rigged',
  text: 'Whenever a creature Crossbones controls dies, you lose 1 life.',
  trig: [T('die', { you: true, label: 'Rigged to blow', run: (G, X) => { loseLife(G, foeOf(G, X.src), 1); } })],
};
// 3. The Triskelion: cut off one head and two more take its place
const AGENT = { id: 'rule-hydra-agent-1-1', name: 'HYDRA Agent', p: 1, t: 1, colors: ['B'], sub: ['Human', 'Soldier'], kw: [] };
R.heads = {
  name: 'Hail HYDRA', short: 'Hail HYDRA',
  text: 'Whenever a creature other than a token that Madame Hydra controls dies, she creates a 1/1 black Human Soldier token named HYDRA Agent.',
  trig: [T('die', { you: true, label: 'Hail HYDRA', cond: (G, src, ev) => !ev.token, run: (G, X) => {
    const t = makeTokens(G, X.P, AGENT, 1); emit(G, 'token', 'Another head grows back: a HYDRA Agent.', { who: X.P.i, cards: t.map((c) => c.id) });
  } })],
};
// 4. Siberia: Zemo turns the heroes against each other
const SPLIT = 2;
R.civilwar = {
  name: 'Civil war', short: 'Civil war', more: SPLIT,
  text: `Zemo has set the Avengers against each other: your commander costs ${SPLIT} more to cast.`,
  tax: (G, em, P, card) => (P.i !== em.owner && P.command.includes(card) ? R.civilwar.more : 0),
};
// 5. Harlem: gamma rage
R.gamma = {
  name: 'Gamma rage', short: 'Gamma',
  text: 'Abomination’s creatures get +1/+0 and have trample.',
  statics: [{ who: 'all', f: { side: 'you' }, p: 1, kw: ['trample'] }],
};
// 6. Stuttgart: the scepter turns heroes against their friends
const SCEPTER = 4;
R.scepter = {
  name: 'The scepter', short: 'Scepter', every: SCEPTER,
  text: `At the start of every ${['', '', 'second', 'third', 'fourth'][SCEPTER]} turn of Loki’s, he touches your strongest creature other than your commander with his scepter and gains control of it for the rest of the fight.`,
  trig: [atMyUpkeep((G, X) => {
    if (turnOf(G, X.P) % R.scepter.every) return;
    const c = X.O.bf.filter((x) => isCreature(x) && !x.cmdr).sort((a, b) => pow(b) - pow(a) || tou(b) - tou(a) || b.def.value - a.def.value)[0];
    if (!c) return;
    emit(G, 'info', `Loki touches ${c.def.name} with his scepter. It fights for him now.`, { who: X.P.i, cards: [c.id] });
    gainControl(G, X.P, c, 'perm');
    dirty(G);
  }, 'The scepter')],
};
// 7. Sokovia: Ultron builds more of himself every turn
const SENTRY = { id: 'rule-ultron-sentry-1-1', name: 'Ultron Sentry', p: 1, t: 1, colors: [], sub: ['Robot'], kw: [], artifact: true };
R.sentries = {
  name: 'Ultron Sentries', short: 'Sentries',
  text: 'At the start of each of Ultron’s turns, he creates a 1/1 colorless Robot artifact creature token named Ultron Sentry.',
  trig: [atMyUpkeep((G, X) => { const t = makeTokens(G, X.P, SENTRY, 1); emit(G, 'token', 'Another Ultron Sentry comes off the line.', { who: X.P.i, cards: t.map((c) => c.id) }); }, 'Ultron Sentries')],
};
// 8. The Timestream: Kang has seen how this fight goes
const FORESEE = 2;
R.foresight = {
  name: 'The Conqueror’s foresight', short: 'Foresight', every: FORESEE,
  text: 'At the start of every second turn of Kang’s, he draws a card.',
  trig: [atMyUpkeep((G, X) => {
    if (turnOf(G, X.P) % R.foresight.every) return;
    drawCards(G, X.P, 1); emit(G, 'draw', `${X.P.name} draws a card (the Conqueror’s foresight).`, { who: X.P.i });
  }, 'The Conqueror’s foresight')],
};
// 9. Latveria: Doom is never without a Doombot to stand in for him
const DOOMBOT = { id: 'rule-doombot-3-3', name: 'Doombot', p: 3, t: 3, colors: [], sub: ['Robot', 'Villain'], kw: [], artifact: true };
R.doombots = {
  name: 'Doombots', short: 'Doombots',
  text: 'At the start of each of Doom’s turns, if he controls no Doombot, he creates a 3/3 colorless Robot Villain artifact creature token named Doombot.',
  trig: [atMyUpkeep((G, X) => {
    if (X.P.bf.some((c) => c.def.name === 'Doombot')) return;
    const t = makeTokens(G, X.P, DOOMBOT, 1); emit(G, 'token', 'A Doombot steps out to stand in for its master.', { who: X.P.i, cards: t.map((c) => c.id) });
  }, 'Doombots')],
};
// 10. Wakanda: the Infinity Stones. Thanos takes one every second turn of his, and with all six he snaps his fingers
const STONES = ['Space', 'Mind', 'Reality', 'Power', 'Time', 'Soul'], STONE_EVERY = 2, STONES_HELD = 2;
const count = (n) => ['no', 'one', 'two', 'three', 'four', 'five', 'six'][n] || String(n);
R.stones = {
  name: 'The Infinity Stones', short: 'Stones', every: STONE_EVERY, has: STONES_HELD, need: STONES.length,
  text: `Thanos starts the fight with ${count(STONES_HELD)} Infinity Stone${STONES_HELD === 1 ? '' : 's'} and takes another at the start of every second turn of his. When he has all ${count(STONES.length)}, he snaps his fingers and you lose the fight. Beat him before then.`,
  start: (G, P, em) => { em.mem.stones = R.stones.has; if (R.stones.has) emit(G, 'info', `Thanos already holds the ${STONES.slice(0, R.stones.has).join(' and ')} Stone${R.stones.has === 1 ? '' : 's'}.`, { who: P.i }); },
  trig: [atMyUpkeep((G, X) => {
    if (turnOf(G, X.P) % R.stones.every) return;
    const n = X.src.mem.stones = (X.src.mem.stones || 0) + 1;
    emit(G, 'info', `Thanos takes the ${STONES[Math.min(n, STONES.length) - 1]} Stone (${n} of ${R.stones.need}).`, { who: X.P.i });
    if (n < R.stones.need) return;
    emit(G, 'info', 'Thanos has every stone. He snaps his fingers.', { who: X.P.i });
    X.O.loseNow = true;
    X.O.loseWhy = 'Thanos gathers all six Infinity Stones and snaps his fingers';
  }, 'The Infinity Stones')],
};

/* ============================================================ Blessings from Captain America's camps */

// Avengers Tower
R.shield = {
  name: 'The vibranium shield', short: 'Shield', blessing: true,
  text: 'Your commander has indestructible.',
  statics: [{ who: 'all', f: { side: 'you', fn: (G, c) => !!c.cmdr }, kw: ['indestructible'] }],
};
R.jarvis = {
  name: 'J.A.R.V.I.S.', short: 'J.A.R.V.I.S.', blessing: true,
  text: 'At the start of each of your turns, scry 1.',
  trig: [atMyUpkeep((G, X) => { scryChoice(G, X.P, 1); }, 'J.A.R.V.I.S.')],
};
// The Helicarrier
R.medbay = {
  name: 'The medical bay', short: 'Med bay', blessing: true,
  text: 'You start every fight with 5 more life.',
  start: (G, P) => { P.life += 5; P.life0 = (P.life0 || 0) + 5; emit(G, 'life', `${P.name} starts with 5 more life (the medical bay).`, { who: P.i, target: `p${P.i}`, amount: 5 }); },
};
const SHIELD_AGENT = { id: 'rule-shield-agent-1-1', name: 'S.H.I.E.L.D. Agent', p: 1, t: 1, colors: ['W'], sub: ['Human', 'Soldier', 'Hero'], kw: [] };
R.agents = {
  name: 'S.H.I.E.L.D. agents', short: 'Agents', blessing: true,
  text: 'You start every fight with two 1/1 white Human Soldier Hero creature tokens named S.H.I.E.L.D. Agent.',
  start: (G, P) => { const t = makeTokens(G, P, SHIELD_AGENT, 2); emit(G, 'token', `Two S.H.I.E.L.D. Agents join ${P.name}.`, { who: P.i, cards: t.map((c) => c.id) }); },
};
// Wakanda
R.herb = {
  name: 'The heart-shaped herb', short: 'Herb', blessing: true,
  text: 'Your commander gets +2/+2.',
  statics: [{ who: 'all', f: { side: 'you', fn: (G, c) => !!c.cmdr }, p: 2, t: 2 }],
};
R.weave = {
  name: 'Vibranium weave', short: 'Weave', blessing: true,
  text: 'Your creatures get +0/+2.',
  statics: [{ who: 'all', f: { side: 'you' }, t: 2 }],
};

return R;
});
