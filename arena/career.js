/* Career: three journeys of ten Commander fights each.
   Cloud's journey runs across Final Fantasy to Sephiroth; Frodo's runs across Middle-earth, from Bag End to Mount Doom;
   Captain America's runs from a hijacked ship to Thanos.
   Cloud and Frodo start with a plain deck and their keepsake (the Buster Sword, the One Ring); each win earns a pack of new
   cards from their world that replace their weakest ones, and on Frodo's road friends give him gifts as well.
   Captain America plays Wizards' own Avengers Assemble deck card for card the whole way (journey.fixed): no packs, no swaps,
   so his villains start stronger and climb further (tutor-career-redesign.md). The villains get tougher as they go:
   better cards, the hard AI (from the third stage for Cloud and Cap, the fourth for Frodo), and more life.
   On both roads each villain also changes one rule of the fight (stage.rule), and three camps between fights each offer
   a choice of two blessings that last the rest of the journey (journey.camps); both are fight rules defined in rules.js.
   Data and rules only: functions take the engine (A) and the compiled card pool, so the page and Node tests share them. */
(function (root, factory) {
  const C = factory();
  if (typeof module === 'object' && module.exports) module.exports = C;
  else root.ARENA_CAREER = C;
})(typeof self !== 'undefined' ? self : this, function () {
  // q: how good their cards are (the share of the cards in their colours they may use, weakest first)
  const CLOUD_STAGES = [
    { id: 'turks', rule: 'pyramid', cmd: 'Reno and Rude', title: 'The Turks', deck: 'The Turks', where: 'Sector 7 slums', ai: 'normal', q: 0.3, life: 24, arch: 'aggro',
      text: 'Shinra’s enforcers corner you in the slums. They are paid to bring you in, and they mean to earn it.' },
    { id: 'shinra', rule: 'payroll', cmd: 'Rufus Shinra', title: 'The President', deck: 'Shinra Electric', where: 'Shinra Tower', ai: 'normal', q: 0.36, life: 28, arch: 'midrange',
      text: 'Midgar’s new president rules by fear, with a loyal hound at his side. He wants the Promised Land, and you out of his way.' },
    { id: 'gilgamesh', rule: 'collector', cmd: 'Gilgamesh, Master-at-Arms', title: 'The Sword Collector', deck: 'Gilgamesh’s Armory', where: 'The Big Bridge', ai: 'hard', q: 0.42, life: 32, arch: 'aggro',
      text: 'A swordsman tumbles out of a rift between worlds, eyes fixed on your blade. He collects legendary weapons. Yours is next.' },
    { id: 'emperor', rule: 'conscripts', cmd: 'The Emperor of Palamecia', title: 'The Emperor', deck: 'Palamecian Legion', where: 'Pandaemonium', ai: 'hard', q: 0.47, life: 36, arch: 'control',
      text: 'A tyrant from another world has raised a hellish army in the wastes. Break his legions before they reach the cities.' },
    { id: 'ultimecia', rule: 'compression', cmd: 'Ultimecia, Time Sorceress', title: 'The Sorceress', deck: 'Ultimecia’s Castle', where: 'The edge of time', ai: 'hard', q: 0.52, life: 40, arch: 'control',
      text: 'Time is folding in on itself. The sorceress means to crush every moment into her own. Hold on to yours.' },
    { id: 'kuja', rule: 'trance', cmd: 'Kuja, Genome Sorcerer', title: 'The Angel of Death', deck: 'Kuja’s Theater', where: 'Memoria', ai: 'hard', q: 0.56, life: 40, arch: 'midrange',
      text: 'Kuja plays the villain like a starring role and wants a grand finale. Steal the show before his last act.' },
    { id: 'sin', rule: 'rebuild', cmd: 'Sin, Spira’s Punishment', title: 'The Punishment', deck: 'Spira’s Punishment', where: 'The Calm Lands', ai: 'hard', q: 0.6, life: 40, arch: 'midrange',
      text: 'A colossal beast rises from the sea and rebuilds itself from everything it has destroyed. It never stays down for long.' },
    { id: 'kefka', rule: 'poison', cmd: 'Kefka, Court Mage', title: 'The Mad Mage', deck: 'Kefka’s Tower', where: 'The World of Ruin', ai: 'hard', q: 0.58, life: 32, arch: 'control',
      text: 'Kefka has poisoned rivers and toppled kingdoms for his own amusement. He is laughing. Make him stop.' },
    { id: 'jenova', rule: 'cells', cmd: 'Jenova, Ancient Calamity', title: 'The Calamity', deck: 'Reunion', where: 'The Northern Crater', ai: 'hard', q: 0.68, life: 40, arch: 'midrange',
      text: 'The calamity from the skies stirs beneath the ice, twisting everything it touches and calling her son home.' },
    { id: 'sephiroth', rule: 'supernova', cmd: 'Sephiroth, Fabled SOLDIER', title: 'The One-Winged Angel', deck: 'The One-Winged Angel', where: 'The Lifestream', ai: 'hard', q: 0.8, life: 44, lifeWas: 50, arch: 'midrange', boss: true,
      include: ['Sephiroth’s Intervention'],
      text: 'The legend of SOLDIER waits where the Planet’s memories flow. He has seen how this ends. Prove him wrong.' },
  ];
  // Frodo's road: the villains of The Lord of the Rings, in the order he meets them. A gift comes with the reward for
  // clearing a stage (Bilbo's in Rivendell, the elves' in Lothlórien) and stays in the deck for good. Each villain brings a
  // rule to the fight (rules.js); lifeWas and qWas are how a villain was before the rules came, for resuming a fight saved then.
  const FRODO_STAGES = [
    { id: 'lobelia', rule: 'umbrella', cmd: 'Lobelia Sackville-Baggins', title: 'The Sackville-Bagginses', deck: 'Sackville-Baggins Spoons', where: 'Bag End', ai: 'normal', q: 0.3, life: 24, arch: 'midrange',
      text: 'Bilbo has gone, and his cousin Lobelia has come for Bag End and every spoon in it. Show her the door before you set out.' },
    { id: 'ferny', rule: 'prices', cmd: 'Bill Ferny, Bree Swindler', title: 'The Swindler', deck: 'Bree-land Crooks', where: 'Bree', ai: 'normal', q: 0.36, life: 28, arch: 'aggro',
      text: 'A sly man in Bree watches the road and sells what he sees. Get past him before the riders in black hear about you.' },
    { id: 'riders', rule: 'night', cmd: 'Lord of the Nazgûl', title: 'The Black Riders', deck: 'The Nine Riders', where: 'Weathertop', ai: 'normal', q: 0.3, life: 24, arch: 'control',
      include: ['Nazgûl', 'Ringwraiths'],
      gift: { cards: ['Sting, the Glinting Dagger', 'Mithril Coat'], from: 'Bilbo’s gifts', text: 'In Rivendell, Bilbo gives you his old sword Sting and a shirt of mithril rings.' },
      text: 'Dark shapes climb the hill by moonlight, and they are looking for you. Hold the summit until morning.' },
    { id: 'watcher', rule: 'grip', cmd: 'The Watcher in the Water', title: 'The Watcher', deck: 'The Doors of Durin', where: 'The West-gate of Moria', ai: 'hard', q: 0.54, life: 40, lifeWas: 36, arch: 'control',
      text: 'Something in the still, dark lake by the gate has been waiting a very long time, and it reaches for whoever comes near the doors.' },
    { id: 'balrog', rule: 'udun', cmd: 'The Balrog, Durin\'s Bane', title: 'Durin’s Bane', deck: 'The Deeps of Moria', where: 'The Bridge of Khazad-dûm', ai: 'hard', q: 0.3, life: 20, lifeWas: 28, arch: 'midrange',
      include: ['Swarming of Moria', 'Moria Marauder'],
      gift: { cards: ['Phial of Galadriel', 'Lembas'], from: 'Gifts of Lothlórien', text: 'In Lothlórien the elves send you on with waybread and a phial of starlight.' },
      text: 'Something old woke in the dark under the mountains, wrapped in shadow and flame. The bridge is narrow and the drums are getting closer.' },
    { id: 'saruman', rule: 'forges', cmd: 'Saruman, the White Hand', title: 'The White Hand', deck: 'Uruk-hai of Isengard', where: 'Amon Hen', ai: 'hard', q: 0.32, qWas: 0.45, life: 36, arch: 'midrange',
      include: ['Fire of Orthanc', 'Treason of Isengard'],
      text: 'The wizard of Isengard wants the Ring for himself, and his Uruk-hai have caught the Fellowship by the river. Break away before they surround you.' },
    { id: 'gollum', rule: 'precious', cmd: 'Gollum, Obsessed Stalker', title: 'The Stalker', deck: 'Precious', where: 'The Dead Marshes', ai: 'hard', q: 0.62, life: 40, arch: 'aggro',
      include: ['Gollum\'s Bite', 'The Torment of Gollum'],
      text: 'Something has followed you since Moria, padding along behind and whispering about its precious. Tonight it stops following.' },
    { id: 'witchking', rule: 'terror', cmd: 'Witch-king of Angmar', title: 'The Witch-king', deck: 'Host of Minas Morgul', where: 'Minas Morgul', ai: 'hard', q: 0.45, life: 32, arch: 'aggro',
      include: ['Mordor Muster', 'Nazgûl'],
      text: 'The gates of the dead city swing open and an army marches out under a pale light, its captain riding at the front. He has sensed the Ring.' },
    { id: 'shelob', rule: 'webs', cmd: 'Shelob, Child of Ungoliant', title: 'Shelob’s Lair', deck: 'Webs of Cirith Ungol', where: 'Cirith Ungol', ai: 'hard', q: 0.5, life: 40, arch: 'midrange',
      include: ['Shelob\'s Ambush', 'Mineshaft Spider'],
      text: 'Your guide has led you into a tunnel thick with webs and old bones, and something enormous is waiting in the dark.' },
    { id: 'sauron', rule: 'eye', cmd: 'Sauron, the Dark Lord', title: 'The Dark Lord', deck: 'The Fires of Mount Doom', where: 'Mount Doom', ai: 'hard', q: 0.62, life: 38, lifeWas: 45, arch: 'midrange', boss: true,
      include: ['Relic of Sauron', 'Sauron\'s Ransom', 'Lidless Gaze'],
      text: 'You stand at the edge of the fire with the Ring heavy around your neck, and the Dark Lord knows where you are. Finish what you started.' },
  ];
  // Captain America's road: Marvel's villains, from mercenaries to the Mad Titan. Cap's deck never changes, so the ramp is
  // all in the villains: they start where Cloud's middle stages are and end above Sephiroth.
  const CAP_STAGES = [
    { id: 'batroc', rule: 'savate', cmd: 'Batroc the Leaper', title: 'The Leaper', deck: 'Batroc’s Brigade', where: 'The Lemurian Star', ai: 'normal', q: 0.45, life: 32, arch: 'aggro',
      text: 'Mercenaries have taken a ship at sea, and their leader fights with his feet. Take the ship back before anyone gets hurt.' },
    { id: 'crossbones', rule: 'rigged', cmd: 'Crossbones, Malicious Mercenary', title: 'The Mercenary', deck: 'Rumlow’s Strike Team', where: 'Lagos', ai: 'normal', q: 0.65, life: 38, arch: 'aggro',
      text: 'An old enemy is raiding a lab in a crowded city, and he has wired his crew to go out with a bang. Keep the fight away from the market.' },
    { id: 'hydra', rule: 'heads', cmd: 'Madame Hydra', title: 'HYDRA', deck: 'Hail HYDRA', where: 'The Triskelion', ai: 'hard', q: 0.8, life: 42, arch: 'midrange',
      text: 'HYDRA has been hiding inside S.H.I.E.L.D. all along, and Madame Hydra is ready to launch. Cut off one head and two more take its place.' },
    { id: 'zemo', rule: 'civilwar', cmd: 'Baron Helmut Zemo', title: 'The Baron', deck: 'Masters of Evil', where: 'Siberia', ai: 'hard', q: 0.6, life: 38, arch: 'control',
      text: 'A patient man has set the Avengers against each other and waits in the snow to watch the end. Fight him, not your friends.' },
    { id: 'abomination', rule: 'gamma', cmd: 'Abomination, Terrifying Titan', title: 'The Abomination', deck: 'Gamma Rampage', where: 'Harlem', ai: 'hard', q: 0.64, life: 40, arch: 'aggro',
      text: 'A soldier who wanted more power than the Hulk got it, and lost himself. He is tearing up the street. Stop him before the block comes down.' },
    { id: 'loki', rule: 'scepter', cmd: 'Loki, the Deceiver', title: 'The Trickster', deck: 'Loki’s Army', where: 'Stuttgart', ai: 'hard', q: 0.65, life: 36, arch: 'control',
      text: 'The god of mischief wants a world to kneel to him, and his scepter turns the minds of whoever it touches. Keep your friends out of its reach.' },
    { id: 'ultron', rule: 'sentries', cmd: 'Ultron the Annihilator', title: 'The Machine', deck: 'Age of Ultron', where: 'Sokovia', ai: 'hard', q: 0.72, life: 44, arch: 'midrange',
      text: 'A machine built to protect the world has decided the world needs ending, and he builds more of himself every hour.' },
    { id: 'kang', rule: 'foresight', cmd: 'Kang Prime', title: 'The Conqueror', deck: 'Council of Kangs', where: 'The Timestream', ai: 'hard', q: 1, life: 54, arch: 'control',
      text: 'A conqueror from the far future has seen every way this fight can go. Find the one he missed.' },
    { id: 'doom', rule: 'doombots', cmd: 'Doctor Doom', title: 'The Iron Monarch', deck: 'Doom’s Legion', where: 'Latveria', ai: 'hard', q: 1, life: 58, arch: 'midrange',
      text: 'The monarch of Latveria rules from a castle full of machines, and he never fights in person if a Doombot can do it for him. Find the man inside the armour.' },
    { id: 'thanos', rule: 'stones', cmd: 'Thanos, the Mad Titan', title: 'The Mad Titan', deck: 'The Black Order', where: 'Wakanda', ai: 'hard', q: 1, life: 44, arch: 'midrange', boss: true,
      text: 'The Mad Titan is gathering the Infinity Stones, and with all six he can wipe out half of all life with a snap. Whatever it takes: stop him before he has them all.' },
  ];
  const JOURNEYS = {
    cloud: {
      id: 'cloud', set: 'FIN', hero: 'Cloud', his: 'his', title: 'Cloud’s Journey', world: 'Final Fantasy',
      start: 'Cloud, Midgar Mercenary', sword: 'Buster Sword', deck: 'Cloud’s Party', seed: 9001, stages: CLOUD_STAGES,
      kinds: ['Weapons', 'Allies', 'Magic'],
      intro: 'Ten Commander fights across the worlds of Final Fantasy, from the Midgar slums to Sephiroth. Cloud starts with a plain deck; every win earns a pack of new cards, each villain changes one rule of the fight, and three camps on the way offer blessings that last.',
      begin: ['Cloud begins with ', 'Cloud, Midgar Mercenary', ' as his commander, the Buster Sword and a deck of plain white cards. Losing costs nothing: you can fight a stage as often as it takes.'],
      road: 'The road to Sephiroth', beaten: 'Sephiroth is defeated',
      doneTitle: 'The Planet is safe', doneText: 'Sephiroth falls, and the Lifestream runs quiet again.',
      blurb: 'Cloud and the cards he has picked up on the way',
      camps: [
        { id: 'cosmo', after: 2, name: 'Cosmo Canyon', title: 'The Cosmo Candle', options: ['cure', 'limit'],
          text: 'A village on the red cliffs, where the elders keep a fire burning that has never gone out. Rest by it, and listen to the Planet.' },
        { id: 'saucer', after: 4, name: 'The Gold Saucer', title: 'A night off', options: ['chocobo', 'lucky'],
          text: 'An amusement park in the sky, all lights and music. For one night nobody is chasing anybody. Try the races, or the slots.' },
        { id: 'mideel', after: 6, name: 'Mideel', title: 'Out of the Lifestream', options: ['lifestream', 'materia'],
          text: 'A quiet island village where the Lifestream wells up under the ground. You come back from it remembering who you are.' },
      ],
    },
    frodo: {
      id: 'frodo', set: 'LTR', hero: 'Frodo', his: 'his', title: 'Frodo’s Journey', world: 'Middle-earth',
      start: 'Frodo, Sauron\'s Bane', sword: 'The One Ring', deck: 'The Ring-bearer', seed: 7001, stages: FRODO_STAGES, plain: 'core',
      kinds: ['Heirlooms', 'Companions', 'Lore'],
      intro: 'Ten Commander fights across Middle-earth, from Bag End to the fires of Mount Doom. Frodo starts with a plain deck and the One Ring; every win earns a pack of new cards, each villain changes one rule of the fight, and three camps on the road offer blessings that last.',
      begin: ['Frodo begins with ', 'Frodo, Sauron’s Bane', ' as his commander, the One Ring and a deck of plain white and black cards. Pay to make him a Scout, then a Rogue: once the Ring has tempted you four times, a Rogue Frodo who hits a player wins the game. Losing costs nothing: you can fight a stage as often as it takes.'],
      road: 'The road to Mount Doom', beaten: 'The Ring is destroyed',
      doneTitle: 'The Ring is destroyed', doneText: 'The Ring falls into the fire, and the Dark Lord’s tower comes down.',
      blurb: 'Frodo, the One Ring and the cards he has picked up on the road',
      // Safe places on the road: after the fight at index `after`, Frodo rests and takes one of two blessings (rules.js) for good
      camps: [
        { id: 'rivendell', after: 2, name: 'Rivendell', title: 'The Last Homely House', options: ['healing', 'counsel'],
          text: 'Elrond’s house in the hidden valley. His healing draws the Morgul splinter out of your shoulder, and his council sends you south.' },
        { id: 'lorien', after: 4, name: 'Lothlórien', title: 'The Golden Wood', options: ['mirror', 'cloak'],
          text: 'The elves of the Golden Wood take you in after Moria. The Lady Galadriel shows you her mirror, and her people weave grey cloaks.' },
        { id: 'ithilien', after: 6, name: 'Henneth Annûn', title: 'The Window on the West', options: ['rangers', 'staves'],
          text: 'Faramir’s rangers shelter you for a night in their hidden cave behind a waterfall, then send you on with staves for the climb.' },
      ],
    },
    // Wizards' own deck, the whole way (fixed: its id in official.json); his deck never changes, so there's no keepsake to keep
    cap: {
      id: 'cap', set: 'MSH', hero: 'Cap', his: 'his', title: 'Captain America’s Journey', world: 'Marvel',
      start: 'Captain America, Team Leader', sword: null, deck: 'Avengers Assemble', seed: 6001, stages: CAP_STAGES,
      fixed: 'msc-commander-avengers-assemble', arch: 'midrange',
      intro: 'Ten Commander fights across the Marvel Universe, from a hijacked ship to the Mad Titan and his Infinity Stones. Cap plays Wizards’ own Avengers Assemble deck, card for card, the whole way: no packs, no swaps. Each villain is tougher than the last and changes one rule of the fight, and three camps on the way offer blessings that last.',
      begin: ['Cap begins with ', 'Captain America, Team Leader', ' as his commander and the Avengers Assemble Commander deck exactly as Wizards printed it. Every Hero who joins him gets vigilance, haste and a +1/+1 counter. The deck never changes; only the camps make him stronger. Losing costs nothing: you can fight a stage as often as it takes.'],
      road: 'The road to Thanos', beaten: 'Thanos is defeated',
      doneTitle: 'The Avengers stand', doneText: 'Thanos falls in Wakanda, and the stones go quiet.',
      blurb: 'Wizards’ Avengers Assemble deck, card for card',
      camps: [
        { id: 'tower', after: 2, name: 'Avengers Tower', title: 'Stark’s workshop', options: ['shield', 'jarvis'],
          text: 'The tower over Manhattan, with a workshop on every floor. Tony has been tinkering with your gear, and his butler has been running the numbers.' },
        { id: 'helicarrier', after: 4, name: 'The Helicarrier', title: 'S.H.I.E.L.D. on the wing', options: ['medbay', 'agents'],
          text: 'A flying fortress far above the clouds. Nick Fury has a bed in the medical bay for you, and a couple of agents who want to help.' },
        { id: 'wakanda', after: 6, name: 'Wakanda', title: 'The Golden City', options: ['herb', 'weave'],
          text: 'The hidden kingdom opens its gates to you. Its king offers the heart-shaped herb, and its scientists a suit of vibranium weave.' },
      ],
    },
  };
  const IDS = ['cloud', 'frodo', 'cap'];
  // Old saved runs (and old journal games) were all Cloud's
  const journey = (x) => JOURNEYS[typeof x === 'string' ? x : (x && x.j) || 'cloud'] || JOURNEYS.cloud;
  const STAGES = CLOUD_STAGES;
  const CLOUD = { start: JOURNEYS.cloud.start, sword: JOURNEYS.cloud.sword, deck: JOURNEYS.cloud.deck };
  const PACK = 4; // cards in a reward pack
  const KIND_OF = [
    { id: 'gear', of: (d) => d.types.includes('Artifact') },
    { id: 'allies', of: (d) => d.types.includes('Creature') && !d.types.includes('Artifact') },
    { id: 'magic', of: (d) => !d.types.includes('Creature') && !d.types.includes('Artifact') },
  ];
  const KINDS = KIND_OF.map((k, i) => ({ id: k.id, name: JOURNEYS.cloud.kinds[i], of: k.of }));

  // Card names in the data use straight apostrophes; the stage list is written with curly ones
  const norm = (s) => s.replace(/’/g, "'");
  const named = (pool, n) => pool.find((d) => d.name === norm(n));
  const isLand = (d) => d.types.includes('Land');
  const quantile = (xs, q) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.round(q * (s.length - 1))] : 0; };
  const rngOf = (A, seed) => A.makeRng(seed >>> 0 || 1);
  const inIdentity = (A, cmd) => { const id = A.colorIdentity(cmd); return (d) => A.colorIdentity(d).every((c) => id.includes(c)); };
  // Cards that never leave the hero's deck: the keepsake and every gift
  const keepsakes = (J) => [J.sword].filter(Boolean).concat(...J.stages.map((st) => (st.gift ? st.gift.cards : [])));

  // A villain's deck: their colours, cards up to the stage's quality, built the way every commander deck is built.
  // legacy: the villain as they were before fights had rules (qWas, lifeWas), so a fight saved back then resumes as it was played
  function stageDeck(A, pool, k, j, legacy) {
    const J = journey(j), st = J.stages[k];
    const cmd = named(pool, st.cmd);
    const ok = inIdentity(A, cmd);
    const cands = pool.filter((d) => !isLand(d) && d.name !== cmd.name && ok(d));
    const cap = quantile(cands.map((d) => d.value), legacy && st.qWas != null ? st.qWas : st.q);
    const keep = new Set((st.include || []).map(norm));
    const sub = pool.filter((d) => isLand(d) || (d.name !== cmd.name && ok(d) && (d.value <= cap || keep.has(d.name))));
    const deck = A.buildCommanderDeck(sub, { commander: cmd, archetype: st.arch, seed: J.seed + k * 37, name: norm(st.deck), include: [...keep].filter((n) => sub.some((d) => d.name === n)) });
    const life = legacy && st.lifeWas ? st.lifeWas : st.life;
    if (life) deck.life = life;
    deck.rules = st.rule && !legacy ? [st.rule] : []; // the villain's twist on the fight (rules.js)
    return deck;
  }

  // The hero's first deck: the keepsake and plain cards in their colours from outside their world, nothing special.
  // Frodo's plain cards come from the classic core sets (plain: the names the page passes), so nothing from another world.
  // A fixed journey takes Wizards' deck instead (off: its entry in official.json): all 99 cards, lands and all, as printed
  function newRun(A, pool, world, seed, j, plain, off) {
    const J = journey(j);
    if (J.fixed) return fixedRun(J, seed, off);
    const cmd = named(pool, J.start);
    const ok = inIdentity(A, cmd);
    const cands = pool.filter((d) => !isLand(d) && ok(d) && !world.has(d.name) && (!J.plain || !plain || plain.has(d.name)) && d.name !== cmd.name && !d.supertypes.includes('Legendary'));
    const vals = cands.map((d) => d.value);
    const lo = quantile(vals, 0.15), hi = quantile(vals, 0.5);
    const sub = pool.filter((d) => isLand(d) || d.name === J.sword || (cands.includes(d) && d.value >= lo && d.value <= hi));
    const deck = A.buildCommanderDeck(sub, { commander: cmd, archetype: 'midrange', seed, name: J.deck, include: [J.sword] });
    const spells = deck.list.filter((x) => !isLand(x.def)).map((x) => x.def.name);
    const lands = deck.list.filter((x) => isLand(x.def)).reduce((t, x) => t + x.n, 0);
    const run = { v: 1, seed, stage: 0, cmd: cmd.name, cards: spells, lands, starter: spells.slice(), got: [], fights: [], started: Date.now() };
    if (J.id !== 'cloud') run.j = J.id;
    return run;
  }

  function fixedRun(J, seed, off) {
    if (!off || off.id !== J.fixed) throw new Error(`${J.title} needs the deck ${J.fixed}`);
    const cards = [].concat(...off.cards.map(([n, name]) => Array(n).fill(name)));
    return { v: 1, j: J.id, seed, stage: 0, cmd: off.cmdr[0], cards, lands: 0, starter: [], got: [], fights: [], started: Date.now() };
  }

  // The hero's deck as it stands: their cards, and basic lands split by the mana symbols they need.
  // A fixed deck is played as printed: every card, with its own lands
  function heroDeck(A, pool, run) {
    const J = journey(run);
    const cmd = named(pool, run.cmd);
    if (J.fixed) {
      const n = new Map();
      for (const x of run.cards) n.set(x, (n.get(x) || 0) + 1);
      const list = [...n].map(([x, k]) => ({ def: named(pool, x), n: k })).filter((x) => x.def);
      const deck = A.deckFromList(J.deck, A.colorIdentity(cmd), J.arch || 'midrange', list, { commander: cmd, format: 'commander' });
      deck.rules = blessingsOf(run);
      return deck;
    }
    const id = A.colorIdentity(cmd);
    const spells = run.cards.map((n) => named(pool, n)).filter(Boolean);
    const pips = Object.fromEntries(id.map((c) => [c, 0]));
    for (const d of spells) for (const c of id) pips[c] += d.cost[c] || 0;
    for (const c of id) pips[c] += (cmd.cost[c] || 0) * 3;
    // Hybrid symbols count for both colours, so a hybrid commander still gets lands of each
    for (const c of id) if (!pips[c] && cmd.text && cmd.text.includes(`{${c}}`)) pips[c] += 2;
    const total = Object.values(pips).reduce((t, n) => t + n, 0) || 1;
    const BASIC = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
    // Every colour the deck uses gets at least six sources; the rest follow the mana symbols
    const count = run.lands + Math.max(0, 99 - run.lands - spells.length);
    const want = id.map((c) => (pips[c] ? Math.max(6, (count * pips[c]) / total) : 0));
    const sum = want.reduce((t, n) => t + n, 0) || 1;
    const n = want.map((w) => Math.round((w * count) / sum));
    const big = n.indexOf(Math.max(...n));
    n[big] += count - n.reduce((t, x) => t + x, 0);
    const lands = id.map((c, k) => ({ def: named(pool, BASIC[c]), n: n[k] })).filter((x) => x.def && x.n > 0);
    const list = spells.map((def) => ({ def, n: 1 })).concat(lands);
    const deck = A.deckFromList(J.deck, id, 'midrange', list, { commander: cmd, format: 'commander' });
    deck.rules = blessingsOf(run); // what the camps on the road have given
    return deck;
  }

  // Camps: the blessings taken so far (rule ids, in the order of the road), and the camp waiting to be visited.
  // A camp comes once the fight before it is won and its reward chosen; a run from before camps existed meets them as it carries on.
  const campsOf = (run) => journey(run).camps || [];
  const blessingsOf = (run) => campsOf(run).map((cp) => run.camps && run.camps[cp.id]).filter(Boolean);
  function campDue(run) {
    if (!run || run.done || run.reward) return null;
    return campsOf(run).find((cp) => cp.after < run.stage && !(run.camps && run.camps[cp.id])) || null;
  }
  function takeBlessing(run, campId, rule) {
    const cp = campsOf(run).find((x) => x.id === campId);
    if (!cp || !cp.options.includes(rule) || (run.camps && run.camps[campId])) return run;
    return Object.assign({}, run, { camps: Object.assign({}, run.camps, { [campId]: rule }) });
  }

  // Three packs of four cards from the hero's world to choose from after a win, better the further they have come
  function packsFor(A, pool, world, run, k, seed) {
    const J = journey(run);
    if (J.fixed) return []; // a fixed deck never changes
    const cmd = named(pool, run.cmd);
    const ok = inIdentity(A, cmd);
    const have = new Set(run.cards);
    const gifts = new Set(keepsakes(J));
    const cands = pool.filter((d) => world.has(d.name) && !isLand(d) && ok(d) && !have.has(d.name) && !gifts.has(d.name) && d.name !== cmd.name);
    const vals = cands.map((d) => d.value);
    const lo = quantile(vals, Math.min(0.6, 0.1 * k)), hi = quantile(vals, Math.min(1, 0.55 + 0.08 * k));
    const r = rngOf(A, seed);
    const taken = new Set();
    const packs = KIND_OF.map((kind, i) => {
      let list = cands.filter((d) => kind.of(d) && !taken.has(d.name));
      const band = list.filter((d) => d.value >= lo && d.value <= hi);
      if (band.length >= PACK) list = band;
      else list = list.sort((a, b) => Math.abs(a.value - (lo + hi) / 2) - Math.abs(b.value - (lo + hi) / 2)).slice(0, PACK * 2);
      const cards = r.shuffle(list.slice()).slice(0, PACK);
      // Top up from anything left if a kind runs short
      for (const d of r.shuffle(cands.filter((x) => !taken.has(x.name) && !cards.includes(x)))) { if (cards.length >= PACK) break; cards.push(d); }
      cards.forEach((d) => taken.add(d.name));
      return { kind: kind.id, name: J.kinds[i], cards: cards.map((d) => d.name) };
    });
    return packs;
  }

  // The gift that comes with the reward for clearing stage k, if there is one (cards already in the deck are left out)
  function giftFor(run, k) {
    const st = journey(run).stages[k], g = st && st.gift;
    if (!g || journey(run).fixed) return null;
    const cards = g.cards.map(norm).filter((n) => !run.cards.includes(n));
    return cards.length ? { from: g.from, text: g.text, cards } : null;
  }

  // The worst card goes for each new one: by the engine's own measure of a card; the keepsake and gifts always stay
  function addCards(pool, run, names) {
    const keepers = keepsakes(journey(run)).map(norm);
    const cards = run.cards.slice(), out = [];
    // Cards they started with go first, then the weakest of what they have earned; never a keepsake or this pack
    const keep = (x) => !keepers.includes(x) && !names.includes(x);
    const weakest = (xs) => xs.map((x) => named(pool, x)).filter(Boolean).sort((a, b) => a.value - b.value)[0];
    for (const n of names) {
      if (cards.includes(n)) continue;
      const worst = weakest(cards.filter((x) => keep(x) && !run.got.includes(x))) || weakest(cards.filter(keep));
      if (worst) { cards.splice(cards.indexOf(worst.name), 1); out.push(worst.name); }
      cards.push(n);
    }
    return { run: Object.assign({}, run, { cards, got: run.got.concat(names) }), out };
  }

  // Whether a win earns a reward to choose (packs): not on a journey whose deck is fixed
  const rewards = (run) => !journey(run).fixed;

  // A fight's result: a win opens the next stage, and the last one ends the journey
  function afterFight(run, k, won, info) {
    const fights = run.fights.concat([Object.assign({ k, won, at: Date.now() }, info || {})]);
    const next = Object.assign({}, run, { fights });
    if (won && k === run.stage) {
      next.stage = k + 1;
      if (next.stage >= journey(run).stages.length) next.done = next.done || Date.now();
    }
    return next;
  }

  return { JOURNEYS, IDS, journey, STAGES, CLOUD, PACK, KINDS, norm, stageDeck, newRun, heroDeck, cloudDeck: heroDeck, packsFor, giftFor, addCards, rewards, afterFight, campsOf, blessingsOf, campDue, takeBlessing };
});
