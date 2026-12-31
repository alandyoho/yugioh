// The rules the tutorial's boards play by. A real duel only warns about most illegal moves; a
// lesson has to stop them, so these are strict. Everything here is plain data in, plain data out:
// lessons.js holds the lessons, LessonPage.js draws them, server/test/tutorial.test.js plays them.
//
// A board: { you, vex, mine, foe, back, foeBack, hand, summoned, positions, spells, turns, turn, plays }
//   mine, foe: five zones, each null or a monster (see below); pos is 'atk', 'def' or 'set'
//   back, foeBack: five Spell & Trap Zones, each null or { k, fresh, on }. on: the zone of the monster
//     it's equipped to; without it the card is face-down
//   plays: the monsters Vex Summons on his next turns. A plain key is Summoned instead of attacking;
//     { k, tribute, attacks } can Tribute his monster for it, and attack in the same turn; or: what he Summons
//     when he has no monster left to Tribute. { cast } is a Spell he uses first, before the next one in the list
//   phase: null, or where you are in your turn (PHASES). deck: what you draw next. drawn: whether you
//     drew this turn. first: you go first, so there's no draw and no Battle Phase on turn 1
//   foeStep: how far Vex is in his turn: undefined, 'attack' (Summoned, attacks next) or 'done'
//   chains: cards can be answered with cards (chain.js). foeHand: how many cards Vex holds. foeTurn: it's his turn.
//     A Spell & Trap Zone can then also hold { k, up } (face-up) and { k, seen } (Set, but you know what it is)
//   extra: your Extra Deck (extra.js). swarm: each of Vex's monsters attacks on his turn, not only the first
//   foeDeck: monsters Vex can still Special Summon from his Deck. A monster's effect: see `use` in CARDS and sentAway().
//   tricks: you can use cards in the middle of your own attack (tricksFor). foeGrave: monsters his Call of the Haunted
//     can bring back. replay: the zone of your monster that has to choose its attack again
//   hand: card keys. summoned: whether this turn's Normal Summon or Set is used.

import { fuse, fusionsFor, materialsWrong, specialMoves, specialSummon, offersFor, offerWrong, ritualSummon } from './extra.js';
import { allReplies, runChain } from './chain.js';

export const CARDS = {
  ox: { id: 5053103, name: 'Battle Ox', level: 4, atk: 1700, def: 1000, kind: 'Beast-Warrior', desc: 'A monster with tremendous power, it destroys enemies with a swing of its axe.' },
  celtic: { id: 91152256, name: 'Celtic Guardian', level: 4, atk: 1400, def: 1200, kind: 'Warrior', desc: 'An elf who learned to wield a sword, he baffles enemies with lightning-swift attacks.' },
  soldier: { id: 13039848, name: 'Giant Soldier of Stone', level: 3, atk: 1300, def: 2000, kind: 'Rock', desc: 'A giant warrior made of stone. A punch from this creature has earth-shaking results.' },
  raider: { id: 14898066, name: 'Vorse Raider', level: 4, atk: 1900, def: 1200, kind: 'Beast-Warrior', desc: 'This wicked Beast-Warrior does every horrid thing imaginable, and loves it! His axe bears the marks of his countless victims.' },
  fang: { id: 90357090, name: 'Silver Fang', level: 3, atk: 1200, def: 800, kind: 'Beast', desc: "A snow wolf that's beautiful to the eye, but absolutely vicious in battle." },
  gemini: { id: 69140098, name: 'Gemini Elf', level: 4, atk: 1900, def: 900, kind: 'Spellcaster', desc: 'Elf twins that alternate their attacks.' },
  doll: { id: 91939608, name: 'Rogue Doll', light: true, level: 4, atk: 1600, def: 1000, kind: 'Spellcaster', desc: 'A deadly doll gifted with mystical power, it is particularly powerful when attacking against dark forces.' },
  elf: { id: 15025844, name: 'Mystical Elf', level: 4, atk: 800, def: 2000, kind: 'Spellcaster', desc: 'A delicate elf that lacks offense, but has a terrific defense backed by mystical power.' },
  skull: { id: 70781052, name: 'Summoned Skull', level: 6, atk: 2500, def: 1200, kind: 'Fiend', desc: 'A fiend with dark powers for confusing the enemy. Among the Fiend-Type monsters, this monster boasts considerable force.' },
  magician: { id: 46986414, name: 'Dark Magician', level: 7, atk: 2500, def: 2100, kind: 'Spellcaster', desc: 'The ultimate wizard in terms of attack and defense.' },
  dragon: { id: 89631139, name: 'Blue-Eyes White Dragon', light: true, level: 8, atk: 3000, def: 2500, kind: 'Dragon', desc: 'This legendary dragon is a powerful engine of destruction. Virtually invincible, very few have faced this awesome creature and lived to tell the tale.' },
  kuriboh: { id: 40640057, name: 'Kuriboh', level: 1, atk: 300, def: 200, kind: 'Fiend', effect: true, desc: "During damage calculation, if your opponent's monster attacks (Quick Effect): You can discard this card; you take no battle damage from that battle." },
  // sort: 'Normal', 'Equip', 'Quick-Play' or 'Trap'.
  fissure: { id: 66788016, name: 'Fissure', sort: 'Normal', kind: 'Normal Spell', desc: 'Destroy the 1 face-up monster your opponent controls that has the lowest ATK (your choice, if tied).' },
  hinotama: { id: 46130346, name: 'Hinotama', sort: 'Normal', kind: 'Normal Spell', desc: 'Inflict 500 damage to your opponent.' },
  ookazi: { id: 19523799, name: 'Ookazi', sort: 'Normal', kind: 'Normal Spell', desc: 'Inflict 800 damage to your opponent.' },
  nuzzler: { id: 99597615, name: 'Malevolent Nuzzler', sort: 'Equip', kind: 'Equip Spell', desc: 'The equipped monster gains 700 ATK. When this card is sent from the field to the Graveyard: You can pay 500 LP; place this card on the top of your Deck.' },
  typhoon: { id: 5318639, name: 'Mystical Space Typhoon', sort: 'Quick-Play', kind: 'Quick-Play Spell', desc: 'Target 1 Spell/Trap on the field; destroy that target.' },
  rush: { id: 70046172, name: 'Rush Recklessly', trick: true, sort: 'Quick-Play', kind: 'Quick-Play Spell', desc: 'Target 1 face-up monster on the field; it gains 700 ATK until the end of this turn.' },
  armor: { id: 56120475, name: 'Sakuretsu Armor', sort: 'Trap', kind: 'Normal Trap', desc: "When an opponent's monster declares an attack: Target the attacking monster; destroy that target." },
  darkhole: { id: 53129443, name: 'Dark Hole', sort: 'Normal', kind: 'Normal Spell', desc: 'Destroy all monsters on the field.' },
  hole: { id: 4206964, name: 'Trap Hole', sort: 'Trap', kind: 'Normal Trap', desc: 'When your opponent Normal or Flip Summons 1 monster with 1000 or more ATK: Target that monster; destroy that target.' },
  desserts: { id: 24068492, name: 'Just Desserts', sort: 'Trap', kind: 'Normal Trap', desc: 'Inflict 500 damage to your opponent for each monster they control.' },
  book: { id: 14087893, name: 'Book of Moon', sort: 'Quick-Play', kind: 'Quick-Play Spell', desc: 'Target 1 face-up monster on the field; change that target to face-down Defense Position.' },
  jammer: { id: 77414722, name: 'Magic Jammer', sort: 'Trap', kind: 'Counter Trap', desc: 'When a Spell Card is activated: Discard 1 card; negate the activation, and if you do, destroy it.' },
  tools: { id: 3819470, name: 'Seven Tools of the Bandit', sort: 'Trap', kind: 'Counter Trap', desc: 'When a Trap Card is activated: Pay 1000 LP; negate the activation, and if you do, destroy it.' },
  gravity: { id: 85742772, name: 'Gravity Bind', sort: 'Trap', kind: 'Continuous Trap', desc: 'Level 4 or higher monsters cannot attack.' },
  // Unit 6. tuner: a Tuner. from: it's in the Extra Deck, see extra.js. fuse: the two monsters it's made of.
  tune: { id: 74093656, name: 'Tune Warrior', level: 3, atk: 1600, def: 200, kind: 'Warrior', tuner: true, desc: "The Warrior's antenna can attune it to any energy wave." },
  redeyes: { id: 74677422, name: 'Red-Eyes Black Dragon', level: 7, atk: 2400, def: 2000, kind: 'Dragon', desc: 'A ferocious dragon with a deadly attack.' },
  poly: { id: 24094653, name: 'Polymerization', sort: 'Normal', kind: 'Normal Spell', desc: 'Fusion Summon 1 Fusion Monster from your Extra Deck, using monsters from your hand or field as Fusion Material.' },
  pearl: { id: 71594310, name: 'Gem-Knight Pearl', rank: 4, atk: 2600, def: 1900, kind: 'Rock', from: 'xyz', desc: '2 Level 4 monsters' },
  utopia: { id: 84013237, name: 'Number 39: Utopia', rank: 4, atk: 2500, def: 2000, kind: 'Warrior', from: 'xyz', desc: '2 Level 4 monsters. When a monster declares an attack: You can detach 1 material from this card; negate the attack. If this card is targeted for an attack, while it has no material: Destroy this card.' },
  gaia: { id: 97204936, name: 'Gaia Knight, the Force of Earth', level: 6, atk: 2600, def: 800, kind: 'Warrior', from: 'synchro', desc: '1 Tuner + 1 or more non-Tuner monsters' },
  archfiend: { id: 45815891, name: 'Scrap Archfiend', level: 7, atk: 2700, def: 1800, kind: 'Fiend', from: 'synchro', desc: '1 Tuner + 1 or more non-Tuner monsters' },
  blackskull: { id: 11901678, name: 'Black Skull Dragon', level: 9, atk: 3200, def: 2500, kind: 'Dragon', from: 'fusion', fuse: ['skull', 'redeyes'], desc: 'Summoned Skull + Red-Eyes Black Dragon' },
  // Unit 7. effect: a monster whose text matters. use: an effect you use yourself, 'once' a turn or by a 'tribute'.
  vortex: { id: 69162969, name: 'Lightning Vortex', sort: 'Normal', kind: 'Normal Spell', desc: 'Discard 1 card; destroy all face-up monsters your opponent controls.' },
  taker: { id: 81510157, name: 'Soul Taker', sort: 'Normal', kind: 'Normal Spell', desc: 'Target 1 face-up monster your opponent controls; destroy that target, then your opponent gains 1000 LP.' },
  smashing: { id: 97169186, name: 'Smashing Ground', sort: 'Normal', kind: 'Normal Spell', desc: 'Destroy the 1 face-up monster your opponent controls that has the highest DEF (your choice, if tied).' },
  lord: { id: 17985575, name: 'Lord of D.', level: 4, atk: 1200, def: 1100, kind: 'Spellcaster', effect: true, desc: 'Neither player can target Dragon monsters on the field with card effects.' },
  rat: { id: 97017120, name: 'Giant Rat', level: 4, atk: 1400, def: 1450, kind: 'Beast', effect: true, desc: 'When this card is destroyed by battle and sent to the Graveyard: You can Special Summon 1 EARTH monster with 1500 or less ATK from your Deck, in Attack Position.' },
  slicer: { id: 17415895, name: 'Volcanic Slicer', level: 4, atk: 1800, def: 1200, kind: 'Pyro', effect: true, use: 'once', desc: 'Once per turn, you can inflict 500 damage to your opponent. If you activate this effect, this card cannot attack during this turn.' },
  cannon: { id: 11384280, name: 'Cannon Soldier', level: 4, atk: 1400, def: 1300, kind: 'Machine', effect: true, use: 'tribute', desc: 'You can Tribute 1 monster; inflict 500 damage to your opponent.' },
  dandy: { id: 15341821, name: 'Dandylion', level: 3, atk: 300, def: 300, kind: 'Plant', effect: true, desc: 'If this card is sent to the Graveyard: Special Summon 2 "Fluff Tokens" (Plant-Type/WIND/Level 1/ATK 0/DEF 0) in Defense Position. These Tokens cannot be Tributed for a Tribute Summon during the turn they are Special Summoned.' },
  peten: { id: 52624755, name: 'Peten the Dark Clown', level: 3, atk: 500, def: 1200, kind: 'Spellcaster', effect: true, desc: 'When this card is sent to your Graveyard: You can banish this card from your Graveyard; Special Summon 1 "Peten the Dark Clown" from your hand or Deck.' },
  // Unit 8. pierce: extra damage goes through a defender. trick: it can be used in the middle of your attack.
  swordbeast: { id: 79870141, name: 'Mad Sword Beast', level: 4, atk: 1400, def: 1200, kind: 'Dinosaur', effect: true, pierce: true, desc: 'If this card attacks a Defense Position monster, inflict piercing battle damage.' },
  shrink: { id: 55713623, name: 'Shrink', sort: 'Quick-Play', kind: 'Quick-Play Spell', trick: true, desc: 'Target 1 face-up monster on the field; its original ATK becomes halved until the end of this turn.' },
  honest: { id: 37742478, name: 'Honest', level: 4, atk: 1100, def: 1900, kind: 'Fairy', light: true, effect: true, trick: true, desc: "During your Main Phase: You can return this face-up card from the field to the hand. During the Damage Step, when a LIGHT monster you control battles (Quick Effect): You can send this card from your hand to the GY; that monster gains ATK equal to the ATK of the opponent's monster it is battling, until the end of this turn." },
  call: { id: 97077563, name: 'Call of the Haunted', sort: 'Trap', kind: 'Continuous Trap', desc: 'Activate this card by targeting 1 monster in your GY; Special Summon that target in Attack Position. When this card leaves the field, destroy that monster. When that monster is destroyed, destroy this card.' },
  // Unit 10.
  rota: { id: 32807846, name: 'Reinforcement of the Army', sort: 'Normal', kind: 'Normal Spell', desc: 'Add 1 Level 4 or lower Warrior monster from your Deck to your hand.' },
  captain: { id: 2460565, name: 'Marauding Captain', level: 3, atk: 1200, def: 400, kind: 'Warrior', effect: true, desc: 'Your opponent cannot target Warrior monsters for attacks, except this one. When this card is Normal Summoned: You can Special Summon 1 Level 4 or lower monster from your hand.' },
  // Unit 11.
  dupe: { id: 46239604, name: 'Dupe Frog', level: 2, atk: 100, def: 2000, kind: 'Aqua', effect: true, desc: 'This card\'s name becomes "Des Frog" while it is on the field. Monsters your opponent controls cannot target monsters for attacks, except this one. When this card is sent from the field to the Graveyard: You can add 1 "Frog" monster from your Deck or Graveyard to your hand, except "Dupe Frog".' },
  avian: { id: 21844576, name: 'Elemental HERO Avian', level: 3, atk: 1000, def: 1000, kind: 'Warrior', desc: 'A winged Elemental HERO who wheels through the sky and manipulates the wind. His signature move, Featherbreak, gives villainy a blow from sky-high.' },
  burst: { id: 58932615, name: 'Elemental HERO Burstinatrix', level: 3, atk: 1200, def: 800, kind: 'Warrior', desc: 'A flame manipulator who was the first Elemental HERO woman. Her Burstfire burns away villainy.' },
  sparkman: { id: 20721928, name: 'Elemental HERO Sparkman', light: true, level: 4, atk: 1600, def: 1400, kind: 'Warrior', desc: "An Elemental HERO and a warrior of light who proficiently wields many kinds of armaments. His Static Shockwave cuts off the path of villainy." },
  wingman: { id: 35809262, name: 'Elemental HERO Flame Wingman', level: 6, atk: 2100, def: 1200, kind: 'Warrior', effect: true, from: 'fusion', fuse: ['avian', 'burst'], desc: '"Elemental HERO Avian" + "Elemental HERO Burstinatrix"\nMust be Fusion Summoned and cannot be Special Summoned by other ways. When this card destroys a monster by battle and sends it to the Graveyard: Inflict damage to your opponent equal to the ATK of the destroyed monster in the Graveyard.' },
  ecall: { id: 213326, name: 'E - Emergency Call', sort: 'Normal', kind: 'Normal Spell', desc: 'Add 1 "Elemental HERO" monster from your Deck to your hand.' },
  zaborg: { id: 51945556, name: 'Zaborg the Thunder Monarch', level: 5, atk: 2400, def: 1000, kind: 'Thunder', effect: true, desc: 'If this card is Tribute Summoned: Target 1 monster on the field; destroy that target.' },
  // Unit 12. ritual: it's Summoned by the Ritual Spell with that key. makes: the monster a Ritual Spell Summons.
  luster: { id: 5405694, name: 'Black Luster Soldier', level: 8, atk: 3000, def: 2500, kind: 'Warrior', ritual: 'lusterRitual', desc: 'You can Ritual Summon this card with "Black Luster Ritual".' },
  lusterRitual: { id: 55761792, name: 'Black Luster Ritual', sort: 'Normal', kind: 'Ritual Spell', makes: 'luster', desc: 'This card is used to Ritual Summon "Black Luster Soldier". You must also Tribute monsters from your hand or field whose total Levels equal 8 or more.' },
  // Not a real card: it has no number, and its picture comes with the app.
  token: { name: 'Fluff Token', token: true, level: 1, atk: 0, def: 0, kind: 'Plant', effect: true, desc: 'Special Summoned by the effect of "Dandylion".' },
};
export const PHASES = ['draw', 'standby', 'main1', 'battle', 'main2', 'end'];
export const HAND_LIMIT = 6;
export const isSpell = (k) => !!CARDS[k].sort;

// A monster: its key for face-up attack, or { k, pos } for one that starts turned or face-down.
//   fresh: Summoned or Set this turn. moved: its position already changed this turn. hit: it attacked.
//   boost: ATK from Equip Spells. rush: ATK until the end of the turn. half: Shrink halved its original ATK.
const monster = (m) => ({ pos: 'atk', hit: false, fresh: false, moved: false, boost: 0, rush: 0, ...(typeof m === 'string' ? { k: m } : m) });
const row = (cards = {}) => [0, 1, 2, 3, 4].map((z) => (cards[z] ? monster(cards[z]) : null));

const backRow = (cards = {}) => [0, 1, 2, 3, 4].map((z) => (cards[z] ? { fresh: false, ...(typeof cards[z] === 'string' ? { k: cards[z] } : cards[z]) } : null));
export const atkOf = (m) => (m.half ? CARDS[m.k].atk / 2 : CARDS[m.k].atk) + m.boost + m.rush;

// { mine: { 2: 'ox' }, foe: {}, hand: ['fang'], vex: 1700 } -> a board.
// positions: monsters can be turned and flipped. spells: Spell & Trap Zones are in play. turns: how many turns there are, with Vex attacking after each.
export const makeBoard = ({ you = 8000, vex = 8000, mine, foe, back, foeBack, hand = [], positions = false, spells = false, turns = 0, plays = [], phase = null, deck = [], first = false, chains = false, foeHand = 0, foeTurn = false, extra = null, swarm = false, foeDeck = null, tricks = false, foeGrave = null } = {}) =>
  ({ you, vex, mine: row(mine), foe: row(foe), back: backRow(back), foeBack: backRow(foeBack), hand: [...hand], summoned: false, positions, spells, turns, turn: 1, plays, phase, deck: [...deck], drawn: false, first, ...(extra && { extra: [...extra] }), ...(swarm && { swarm }), ...(foeDeck && { foeDeck: [...foeDeck] }), ...(tricks && { tricks }), ...(foeGrave && { foeGrave: [...foeGrave] }), ...(chains && { chains, foeHand, foeTurn }) });

export const zoneOf = (zones, k) => zones.findIndex((m) => m && m.k === k);
const has = (zones) => zones.some(Boolean);
const howMany = (zones) => zones.filter(Boolean).length;

// Tributes a monster needs: Levels 5 and 6 cost one, Level 7 and up costs two.
export const tributesFor = (k) => (CARDS[k].level > 6 ? 2 : CARDS[k].level > 4 ? 1 : 0);
// Fluff Tokens can't be Tributed for a Tribute Summon the turn they arrive.
const canTribute = (m) => !!m && !(m.k === 'token' && m.fresh);
// The zones they come from: the one it's played in first, then from the left.
export function tributeZones(board, k, zone) {
  const zones = [0, 1, 2, 3, 4].filter((z) => canTribute(board.mine[z])).sort((a, b) => (b === zone) - (a === zone) || a - b);
  return zones.slice(0, tributesFor(k));
}

// Lord of D. keeps Dragons from being targeted, on both sides.
const shielded = (board, k) => CARDS[k].kind === 'Dragon' && [...board.mine, ...board.foe].some((m) => m && m.k === 'lord' && m.pos !== 'set');
// What you could try to target with it, protected or not.
export const aimsFor = (board, k) => (k === 'taker' ? board.foe.map((m, zone) => (m && m.pos !== 'set' ? { side: 'foe', zone } : null)).filter(Boolean) : targetsFor(board, k));
// What could be discarded for a card's cost, or null when it has none.
export const paysFor = (board, k) => (k === 'vortex' ? board.hand.filter((h) => h !== k) : null);

// What a card can add from your Deck, or null when it doesn't search.
export const findsFor = (board, k) => (k === 'rota' ? board.deck.filter((d) => CARDS[d].kind === 'Warrior' && CARDS[d].level <= 4)
  : k === 'ecall' ? board.deck.filter((d) => CARDS[d].name.startsWith('Elemental HERO') && !isSpell(d)) : null);
// What Zaborg can destroy when it's Tribute Summoned, as { side, zone }. With none of his monsters there, it has to be one of yours.
export function hitsFor(board, k, zone) {
  if (k !== 'zaborg') return [];
  const his = board.foe.map((m, z) => (m ? { side: 'foe', zone: z } : null)).filter(Boolean);
  if (his.length) return his;
  const gone = tributeZones(board, k, zone);
  return [0, 1, 2, 3, 4].filter((z) => z === zone || (board.mine[z] && !gone.includes(z))).map((z) => ({ side: 'mine', zone: z }));
}
// What Marauding Captain can bring along when it's Normal Summoned.
export const callsFor = (board, k) => (k === 'captain' && howMany(board.mine) < 4 ? board.hand.filter((h) => h !== k && !isSpell(h) && CARDS[h].level <= 4) : []);

// What a card can be used on, as { side, zone }. null: it doesn't need a target. A lesson only offers
// the side it helps on: nobody learns anything from equipping his monster.
export function targetsFor(board, k) {
  const on = (side, ok) => board[side].map((m, zone) => (m && ok(m) ? { side, zone } : null)).filter(Boolean);
  if (k === 'nuzzler' || k === 'rush') return on('mine', (m) => m.pos !== 'set');
  if (k === 'typhoon') return on('foeBack', () => true);
  if (k === 'book') return on('foe', (m) => m.pos !== 'set');
  if (k === 'taker' || k === 'shrink') return on('foe', (m) => m.pos !== 'set' && !shielded(board, m.k));
  if (k === 'smashing') {
    const up = on('foe', (m) => m.pos !== 'set');
    const high = Math.max(...up.map((t) => CARDS[board.foe[t.zone].k].def));
    return up.filter((t) => CARDS[board.foe[t.zone].k].def === high);
  }
  if (k === 'fissure') {
    const up = on('foe', (m) => m.pos !== 'set');
    const low = Math.min(...up.map((t) => atkOf(board.foe[t.zone])));
    return up.filter((t) => atkOf(board.foe[t.zone]) === low);
  }
  return null;
}
// His Set card that answers your attack in a lesson: Sakuretsu Armor, or Call of the Haunted on a direct attack.
const answerTo = (board, move) => board.foeBack.findIndex((m) => m && !m.up && (m.k === 'armor' || (m.k === 'call' && move.to === null && board.foeGrave?.length)));
// The cards you can use in the middle of this attack, before damage is worked out.
export function tricksFor(board, move) {
  if (!board.tricks || answerTo(board, move) >= 0) return [];
  const his = move.to === null ? null : board.foe[move.to];
  const fits = (k) => CARDS[k].trick && (k === 'rush' || (his && (k === 'shrink' ? !his.half && !shielded(board, his.k) : CARDS[board.mine[move.from].k].light)));
  return [...board.hand, ...board.back.filter((m) => m && m.on === undefined && !m.fresh).map((m) => m.k)].filter(fits);
}
// The board once one of them was used in that attack.
export function withTrick(board, move, k) {
  const next = copy(board), at = next.hand.indexOf(k);
  if (at >= 0) next.hand.splice(at, 1);
  else next.back[zoneOf(next.back, k)] = null;
  // What he hid was turned over as the fight began.
  if (next.foe[move.to]?.pos === 'set') next.foe[move.to] = { ...next.foe[move.to], pos: 'def' };
  if (k === 'shrink') next.foe[move.to] = { ...next.foe[move.to], half: true };
  else next.mine[move.from] = { ...next.mine[move.from], rush: next.mine[move.from].rush + (k === 'rush' ? 700 : atkOf(next.foe[move.to])) };
  return next;
}
const noTarget = (board, k) => targetsFor(board, k)?.length === 0;
const cantUse = (board, k, target, offer) => {
  if (CARDS[k].makes) return !board.hand.includes(CARDS[k].makes) ? 'noRitual' : offerWrong(board, k, offer) ? 'offer' : null;
  if (k === 'poly' && !fusionsFor(board).length) return 'noFusion';
  if (paysFor(board, k)?.length === 0) return 'noCost';
  if (findsFor(board, k)?.length === 0) return 'noFind';
  if (noTarget(board, k) || (k === 'vortex' && !board.foe.some((m) => m && m.pos !== 'set'))) return 'noTarget';
  return k === 'taker' && target && !targetsFor(board, k).some((t) => t.zone === target.zone) ? 'protected' : null;
};

// Why a move isn't allowed, or null.
//   { type: 'cast', card, zone, target, pay, find }  use a Spell from the hand; pay: the card discarded for it; find: the card it adds   { type: 'place', card, zone }  Set a Spell or Trap
//     offer: { zones, hand }  what a Ritual Spell Tributes: monsters on your field (zones) and in your hand (keys)
//   { type: 'activate', zone, target }      use a Set one on your turn
//   { type: 'summon', card, zone, how: 'atk' | 'set', call, hit }  (call: what Marauding Captain brings along; hit: what Zaborg destroys)   { type: 'attack', from, to }  (to: null for a direct attack)
//   { type: 'special', card, zones, zone }   from the Extra Deck, with the monsters in zones
//   { type: 'effect', zone, target }   use a monster's effect; target: the monster it Tributes
//   { type: 'turn', zone }  change position or flip      { type: 'end' }  end the turn
//   { type: 'attack', from, to, tricks }   tricks: the cards used in the middle of it, in order
//   { type: 'calloff' }  in a replay: don't attack after all
//   { type: 'draw' }   { type: 'next' }  go to the next phase   { type: 'discard', card }  down to the hand limit
const goingFirst = (board) => board.first && board.turn === 1;
// The phase after this one, or null when the turn ends.
export const nextPhase = (board) => (goingFirst(board) && board.phase === 'main1' ? 'end' : PHASES[PHASES.indexOf(board.phase) + 1] || null);

// Why it's the wrong phase for a move, or null.
function wrongPhase(board, move) {
  const { phase } = board;
  if (!phase) return ['draw', 'next', 'discard'].includes(move.type) ? 'gone' : null;
  const main = phase === 'main1' || phase === 'main2';
  if (move.type === 'draw') return goingFirst(board) ? 'firstDraw' : phase !== 'draw' || board.drawn || !board.deck.length ? 'drawn' : null;
  if (move.type === 'next') return phase === 'end' ? 'gone' : phase === 'draw' && !board.drawn && !goingFirst(board) && board.deck.length ? 'mustDraw' : null;
  if (move.type === 'discard') return phase === 'end' && board.hand.length > HAND_LIMIT && board.hand.includes(move.card) ? null : 'gone';
  if (move.type === 'end') return phase !== 'end' ? 'notEnd' : board.hand.length > HAND_LIMIT ? 'handLimit' : null;
  if (move.type === 'attack') return goingFirst(board) ? 'firstAttack' : phase !== 'battle' ? 'phaseAttack' : null;
  const k = move.type === 'activate' ? board.back[move.zone]?.k : move.card;
  const quick = (move.type === 'cast' || move.type === 'activate') && k && CARDS[k].sort !== 'Normal' && CARDS[k].sort !== 'Equip';
  return main || quick ? null : 'phaseMain';
}

export function refuse(board, move) {
  const phase = wrongPhase(board, move);
  if (phase || ['draw', 'next', 'discard'].includes(move.type)) return phase;
  if (board.replay !== undefined && move.type !== 'calloff' && (move.type !== 'attack' || move.from !== board.replay)) return 'replay';
  if (move.type === 'calloff') return board.replay === undefined ? 'gone' : null;
  if (move.type === 'end') return board.turns ? null : 'gone';
  if (move.type === 'summon') {
    if (!board.hand.includes(move.card)) return 'gone';
    if (CARDS[move.card].ritual) return 'ritual';
    if (board.summoned) return 'summoned';
    if (tributesFor(move.card) > board.mine.filter(canTribute).length) return 'tributes';
    if (move.hit && !hitsFor(board, move.card, move.zone).some((t) => t.side === move.hit.side && t.zone === move.hit.zone)) return 'gone';
    if (move.call && (move.how !== 'atk' || !callsFor(board, move.card).includes(move.call))) return 'gone';
    return board.mine[move.zone] && !tributeZones(board, move.card, move.zone).includes(move.zone) ? 'taken' : null;
  }
  if (move.type === 'special') {
    if (!board.extra?.includes(move.card)) return 'gone';
    if (materialsWrong(board, move.card, move.zones)) return 'materials';
    return board.mine[move.zone] && !move.zones.includes(move.zone) ? 'taken' : null;
  }
  if (move.type === 'cast' || move.type === 'place') {
    if (!board.hand.includes(move.card) || !isSpell(move.card)) return 'gone';
    if (board.back[move.zone]) return 'taken';
    if (move.type === 'place') return null;
    if (CARDS[move.card].sort === 'Trap') return 'trapFromHand';
    if (move.find && !findsFor(board, move.card)?.includes(move.find)) return 'gone';
    return cantUse(board, move.card, move.target, move.offer);
  }
  if (move.type === 'activate') {
    const m = board.back[move.zone];
    if (!m || m.on !== undefined) return 'gone';
    const { sort } = CARDS[m.k];
    if (m.fresh && sort === 'Trap') return 'freshTrap';
    if (m.fresh && sort === 'Quick-Play') return 'freshQuick';
    if (sort === 'Trap' && !(board.chains && m.k === 'desserts' && has(board.foe))) return 'notYet';
    return cantUse(board, m.k, move.target, move.offer);
  }
  if (move.type === 'effect') {
    const m = board.mine[move.zone], use = m && m.pos !== 'set' && CARDS[m.k].use;
    if (!use || (move.target && !board.mine[move.target.zone])) return 'gone';
    if (use === 'once' && m.used) return 'once';
    return m.k === 'slicer' && m.hit ? 'burnLate' : null;
  }
  if (move.type === 'turn') {
    const m = board.mine[move.zone];
    if (!m || !board.positions) return 'gone';
    if (m.fresh) return m.pos === 'set' ? 'freshSet' : 'fresh';
    if (m.hit) return 'attacked';
    return m.moved ? 'moved' : null;
  }
  const me = board.mine[move.from];
  if (!me) return 'gone';
  if (me.pos === 'set') return 'faceDown';
  if (me.pos === 'def') return 'defending';
  if (me.hit) return 'hit';
  if (me.k === 'slicer' && me.used) return 'burned';
  if (CARDS[me.k].level >= 4 && board.foeBack.some((m) => m && m.up && m.k === 'gravity')) return 'bound';
  if (move.to === null) return has(board.foe) ? 'guarded' : (move.tricks || []).every((k) => tricksFor(board, move).includes(k)) ? null : 'gone';
  if (!board.foe[move.to]) return 'gone';
  let now = board;
  for (const k of move.tricks || []) { if (!tricksFor(now, move).includes(k)) return 'gone'; now = withTrick(now, move, k); }
  return null;
}

const REASONS = {
  summoned: 'You get one Normal Summon or Set each turn, and you’ve used it.',
  taken: 'That zone is taken. Choose an empty one.',
  faceDown: 'A face-down monster can’t attack.',
  defending: 'A monster in Defense Position can’t attack.',
  hit: 'Each monster normally attacks once per turn, and that one already has.',
  guarded: 'He has a monster in the way. You have to attack that first.',
  bound: 'Gravity Bind stops monsters of Level 4 or higher from attacking.',
  fresh: 'You can’t change its position the turn you Summoned it.',
  freshSet: 'You can’t flip a monster the turn you Set it.',
  attacked: 'It attacked this turn, so its position has to stay.',
  moved: 'Its position already changed this turn.',
  trapFromHand: 'A Trap can’t be used from your hand. Set it first.',
  freshTrap: 'You can’t use a Trap the turn you Set it.',
  freshQuick: 'You can’t use a Quick-Play Spell the turn you Set it.',
  notYet: 'A Trap waits for its moment. Read when it can be used.',
  ritual: 'A Ritual Monster can’t be Normal Summoned or Set. It needs its Ritual Spell.',
  noRitual: 'The Ritual Monster it Summons has to be in your hand.',
  noFusion: 'You don’t have the monsters your Fusion Monster needs.',
  noFind: 'There’s nothing in your Deck for it to add.',
  noCost: 'You have nothing to discard, so you can’t pay for that.',
  protected: 'Lord of D. protects it: Dragons can’t be targeted.',
  once: 'Once per turn, and you’ve used it.',
  burned: 'Volcanic Slicer used its effect, so it can’t attack this turn.',
  burnLate: 'Volcanic Slicer attacked, so it can’t use its effect this turn.',
  replay: 'Choose your attack again first, or tap your monster to call it off.',
  noTarget: 'There’s nothing for that card to work on right now.',
  mustDraw: 'Draw your card first. Tap your Deck.',
  drawn: 'You draw once, in your Draw Phase.',
  firstDraw: 'Whoever goes first doesn’t draw on that turn.',
  firstAttack: 'Whoever goes first can’t attack on that turn.',
  phaseAttack: 'You can only attack in your Battle Phase.',
  phaseMain: 'You can only do that in Main Phase 1 or 2.',
  notEnd: 'Go to your End Phase first.',
  handLimit: 'You can only keep 6 cards. Discard down to 6 first.',
  gone: 'That card can’t do that.',
};
export function reasonFor(board, move, no) {
  if (no === 'materials') return materialsWrong(board, move.card, move.zones);
  if (no === 'offer') return offerWrong(board, move.card || board.back[move.zone].k, move.offer);
  if (no !== 'tributes') return REASONS[no];
  const { name, level } = CARDS[move.card], cost = tributesFor(move.card), have = board.mine.filter(canTribute).length;
  return `${name} is Level ${level}. It needs ${cost === 1 ? '1 Tribute' : `${cost} Tributes`}, and you have ${have || 'none'}.`;
}

// Who attacks whom, face-up. ATK against ATK: the lower one is destroyed and its owner takes the
// difference; a tie destroys both. ATK against DEF: only the defender can be destroyed, nobody on its
// side is hurt (unless the attacker pierces), and an attack that's too weak hurts the attacker's owner.
function battle(attacker, defender) {
  const atk = atkOf(attacker);
  if (!defender) return { damage: atk, hurts: 'defender', attackerLost: false, defenderLost: false };
  const up = defender.pos === 'atk';
  const through = up || !!CARDS[attacker.k].pierce;
  const against = up ? atkOf(defender) : CARDS[defender.k].def;
  return {
    damage: atk > against && !through ? 0 : Math.abs(atk - against),
    hurts: atk > against ? (through ? 'defender' : null) : atk < against ? 'attacker' : null,
    attackerLost: up && atk <= against,
    defenderLost: up ? atk >= against : atk > against,
  };
}

const NOTHING = { damage: 0, hurt: null, lost: false, beat: false };

const copy = (board) => ({ ...board, mine: [...board.mine], foe: [...board.foe], back: [...board.back], foeBack: [...board.foeBack], hand: [...board.hand], deck: [...board.deck], ...(board.foeDeck && { foeDeck: [...board.foeDeck] }), ...(board.foeGrave && { foeGrave: [...board.foeGrave] }), ...(board.extra && { extra: [...board.extra] }) });
// Your monster leaves, and what it was equipped with goes too.
export const lose = (board, zone) => {
  board.mine[zone] = null;
  board.back = board.back.map((m) => (m && m.on === zone ? null : m));
};

// Cards that just went to the Graveyard. last: nothing has happened since. "When... you can" needs that; "if" doesn't.
function sentAway(next, side, k, last) {
  const free = next[side].map((m, z) => (m ? -1 : z)).filter((z) => z >= 0);
  const pals = side === 'mine' ? next.deck : next.foeDeck || [];
  if (k === 'dandy' && free.length > 1) for (const z of free.slice(0, 2)) next[side][z] = monster({ k: 'token', pos: 'def', fresh: true });
  const pal = !last || !free.length ? -1 : k === 'peten' ? pals.indexOf('peten') : k === 'rat' ? pals.indexOf('fang') : -1;
  if (pal >= 0) next[side][free[0]] = monster({ k: pals.splice(pal, 1)[0], fresh: true });
}

// A Spell does its work. It has already left the hand or its zone.
function cast(next, k, zone, target, which, offer) {
  if (CARDS[k].makes) {
    ritualSummon(next, CARDS[k].makes, offer, monster, lose);
    return NOTHING;
  }
  if (k === 'poly') {
    fuse(next, which || fusionsFor(next)[0], monster, lose);
    return NOTHING;
  }
  if (k === 'hinotama' || k === 'ookazi') {
    const damage = k === 'ookazi' ? 800 : 500;
    next.vex = Math.max(0, next.vex - damage);
    return { ...NOTHING, damage, hurt: 'vex' };
  }
  if (k === 'darkhole') {
    const both = { lost: has(next.mine), beat: has(next.foe) };
    next.mine.forEach((m, z) => m && lose(next, z));
    next.foe = next.foe.map(() => null);
    return { ...NOTHING, ...both };
  }
  if (k === 'vortex') {
    next.foe = next.foe.map((m) => (m && m.pos === 'set' ? m : null));
    return { ...NOTHING, beat: true };
  }
  const at = target || targetsFor(next, k)[0];
  if (k === 'taker') next.vex += 1000;
  if (k === 'nuzzler') {
    next.mine[at.zone] = { ...next.mine[at.zone], boost: next.mine[at.zone].boost + 700 };
    next.back[zone] = { k, fresh: false, on: at.zone };
  }
  if (k === 'rush') next.mine[at.zone] = { ...next.mine[at.zone], rush: next.mine[at.zone].rush + 700 };
  if (k === 'shrink') next.foe[at.zone] = { ...next.foe[at.zone], half: true };
  if (['typhoon', 'fissure', 'taker', 'smashing'].includes(k)) next[at.side][at.zone] = null;
  return { ...NOTHING, beat: ['fissure', 'taker', 'smashing'].includes(k) };
}

// The cost first, then the Spell, then what the discarded card does.
function paid(next, move, k) {
  const pay = paysFor(next, k) && (move.pay || paysFor(next, k)[0]);
  if (pay) next.hand.splice(next.hand.indexOf(pay), 1);
  const finds = findsFor(next, k);
  if (finds) {
    const found = move.find || finds[0];
    next.deck.splice(next.deck.indexOf(found), 1);
    next.hand.push(found);
    return NOTHING;
  }
  const did = cast(next, k, move.zone, move.target, move.fuse, move.offer);
  if (pay) sentAway(next, 'mine', pay, false);
  return did;
}

// The board after a legal move, and what happened: { damage, hurt: 'you' | 'vex' | null, lost, beat }.
// lost: your monster was destroyed. beat: his was. trapped: the zone of the Trap Vex used on your attack.
export function play(board, move) {
  if (board.chains && ['cast', 'activate', 'attack', 'answer'].includes(move.type) && !move.settled) return playChain(board, move);
  if (move.type === 'end') return endTurn(board, move.answers || [move.answer ?? null]);
  const next = copy(board);
  if (move.type === 'next') { next.phase = nextPhase(board); return { board: next, ...NOTHING }; }
  if (move.type === 'draw') { next.hand.push(next.deck.shift()); next.drawn = true; return { board: next, ...NOTHING }; }
  if (move.type === 'discard') { next.hand.splice(next.hand.indexOf(move.card), 1); return { board: next, ...NOTHING }; }
  if (move.type === 'cast' || move.type === 'place') {
    next.hand.splice(next.hand.indexOf(move.card), 1);
    if (move.type === 'cast') return { board: next, ...paid(next, move, move.card) };
    next.back[move.zone] = { k: move.card, fresh: true };
    return { board: next, ...NOTHING };
  }
  if (move.type === 'activate') {
    const { k } = next.back[move.zone];
    next.back[move.zone] = null;
    return { board: next, ...paid(next, move, k) };
  }
  if (move.type === 'effect') {
    const { k } = next.mine[move.zone];
    const gone = CARDS[k].use === 'tribute' ? next.mine[(move.target || move).zone].k : null;
    if (gone) lose(next, (move.target || move).zone);
    else next.mine[move.zone] = { ...next.mine[move.zone], used: true };
    next.vex = Math.max(0, next.vex - 500);
    // The damage came after the Tribute, so a "when" is too late.
    if (gone) sentAway(next, 'mine', gone, false);
    return { board: next, ...NOTHING, damage: 500, hurt: 'vex' };
  }
  if (move.type === 'summon') {
    const hit = move.how === 'atk' && (move.hit || hitsFor(board, move.card, move.zone)[0]);
    const tributed = tributeZones(board, move.card, move.zone).map((z) => { const { k } = next.mine[z]; lose(next, z); return k; });
    next.hand.splice(next.hand.indexOf(move.card), 1);
    next.mine[move.zone] = monster({ k: move.card, pos: move.how, fresh: true });
    next.summoned = true;
    // His Trap Hole catches a Normal Summon of 1000 ATK or more, never a Special Summon. (duel.js settles its own.)
    const pit = move.settled ? -1 : next.foeBack.findIndex((m) => m && m.k === 'hole');
    if (pit >= 0 && move.how === 'atk' && CARDS[move.card].atk >= 1000) {
      next.foeBack[pit] = null;
      lose(next, move.zone);
      return { board: next, ...NOTHING, lost: true, trapped: pit };
    }
    // The Summon came after the Tribute, so a "when" is too late here too.
    for (const k of tributed) sentAway(next, 'mine', k, false);
    if (hit) {
      const { k } = next[hit.side][hit.zone];
      if (hit.side === 'mine') lose(next, hit.zone); else next.foe[hit.zone] = null;
      sentAway(next, hit.side, k, true);
      return { board: next, ...NOTHING, lost: hit.side === 'mine', beat: hit.side === 'foe' };
    }
    if (move.call) {
      next.hand.splice(next.hand.indexOf(move.call), 1);
      next.mine[next.mine.findIndex((m) => !m)] = monster({ k: move.call, fresh: true });
    }
    return { board: next, ...NOTHING };
  }
  if (move.type === 'special') {
    specialSummon(next, move, monster, lose);
    return { board: next, ...NOTHING };
  }
  if (move.type === 'turn') {
    const m = next.mine[move.zone];
    next.mine[move.zone] = { ...m, pos: m.pos === 'atk' ? 'def' : 'atk', moved: true };
    return { board: next, ...NOTHING };
  }
  delete next.replay;
  if (move.type === 'calloff') {
    next.mine[board.replay] = { ...next.mine[board.replay], hit: true };
    return { board: next, ...NOTHING };
  }
  // In a lesson his Trap always springs. In a duel, duel.js has already settled any answer (settled).
  const trap = move.settled ? -1 : answerTo(next, move);
  if (trap >= 0 && next.foeBack[trap].k === 'call') {
    // A monster arrives in the middle of a direct attack, so there's a replay: choose again.
    next.foeBack[trap] = { ...next.foeBack[trap], up: true };
    next.foe[2] = monster({ k: next.foeGrave.shift(), called: trap });
    next.replay = move.from;
    return { board: next, ...NOTHING, trapped: trap, replay: true };
  }
  if (trap >= 0) {
    next.foeBack[trap] = null;
    lose(next, move.from);
    return { board: next, ...NOTHING, lost: true, trapped: trap };
  }
  for (const k of move.tricks || []) Object.assign(next, withTrick(next, move, k));
  const mine = next.mine[move.from];
  next.mine[move.from] = { ...mine, hit: true };
  const r = battle(mine, move.to === null ? null : next.foe[move.to]);
  if (r.defenderLost && next.foe[move.to].called !== undefined) next.foeBack[next.foe[move.to].called] = null;
  if (r.attackerLost) lose(next, move.from);
  if (r.defenderLost) next.foe[move.to] = null;
  else if (move.to !== null && next.foe[move.to].pos === 'set') next.foe[move.to] = { ...next.foe[move.to], pos: 'def' };
  const hurt = r.hurts && (r.hurts === 'defender' ? 'vex' : 'you');
  if (hurt) next[hurt] = Math.max(0, next[hurt] - r.damage);
  // Flame Wingman burns him for the ATK of what it destroyed.
  if (r.defenderLost && !r.attackerLost && mine.k === 'wingman' && next.you) {
    const burn = CARDS[board.foe[move.to].k].atk;
    next.vex = Math.max(0, next.vex - burn);
    sentAway(next, 'foe', board.foe[move.to].k, true);
    return { board: next, damage: (hurt ? r.damage : 0) + burn, hurt: 'vex', lost: false, beat: true };
  }
  if (r.attackerLost) sentAway(next, 'mine', mine.k, true);
  if (r.defenderLost) sentAway(next, 'foe', board.foe[move.to].k, true);
  return { board: next, damage: r.damage, hurt, lost: r.attackerLost, beat: r.defenderLost };
}

// The same, where cards can be answered. replies: your answers, in order. An attack goes on after the
// Chain if its monster is still there. chain, steps: see chain.js. fought: the board just before the fight.
function playChain(board, move) {
  const { board: after, chain, steps, asked } = runChain(board, move, move.replies);
  const done = { board: after, ...NOTHING, chain, steps, asked };
  if (move.type !== 'attack' || !after.you || !after.vex) return done;
  if (after.mine[move.from]?.pos !== 'atk') return { ...done, lost: !after.mine[move.from] };
  return { ...done, ...play(after, { ...move, settled: true }), fought: after };
}

// What Vex's monster attacks: your weakest monster in Attack Position that it can beat or tie, else the
// newest face-down one, else the softest defender. null: nothing's in the way. -1: he holds back.
function aim(board, from) {
  const atk = atkOf(board.foe[from]);
  let mine = board.mine.map((m, z) => m && { ...m, z }).filter(Boolean);
  if (!mine.length) return null;
  // Dupe Frog: he can't attack anything else. With two of them, each protects the other.
  const frogs = mine.filter((m) => m.k === 'dupe' && m.pos !== 'set');
  if (frogs.length > 1) return -1;
  if (frogs.length) mine = frogs;
  const up = mine.filter((m) => m.pos === 'atk' && atkOf(m) <= atk).sort((a, b) => atkOf(a) - atkOf(b));
  const down = mine.filter((m) => m.pos === 'set').sort((a, b) => b.fresh - a.fresh);
  const def = mine.filter((m) => m.pos === 'def').sort((a, b) => CARDS[a.k].def - CARDS[b.k].def);
  const target = up[0] || down[0] || def[0];
  return target ? target.z : -1;
}

// What Vex does next on his turn: { type: 'cast', card }, { type: 'summon', card, zone, tribute }, { type: 'attack', from, to, flipped },
// or null when he's finished. tribute: the monster he Tributes, whose zone it takes.
export function vexEvent(board) {
  if (board.foeStep === 'done') return null;
  const plan = !board.foeStep && board.plays[0];
  if (plan && plan.cast) return { type: 'cast', card: plan.cast };
  if (plan) {
    const old = plan.tribute ? board.foe.findIndex(Boolean) : -1;
    const zone = old >= 0 ? old : board.foe[2] ? board.foe.findIndex((m) => !m) : 2;
    return { type: 'summon', card: old < 0 && plan.or ? plan.or : plan.k || plan, zone, ...(old >= 0 && { tribute: board.foe[old].k }) };
  }
  const from = board.foe.findIndex((m) => m && m.pos === 'atk' && !m.hit);
  const to = from < 0 ? -1 : aim(board, from);
  return to === -1 ? null : { type: 'attack', from, to, flipped: to !== null && board.mine[to].pos === 'set' };
}

// What can answer it: the zone of a Set card, or 5 + the zone of a monster with an effect for it.
export const answerCard = (board, answer) => (answer > 4 ? board.mine[answer - 5].k : board.back[answer].k);
export function answersTo(board, event) {
  const can = {
    armor: () => event.type === 'attack',
    hole: () => event.type === 'summon' && CARDS[event.card].atk >= 1000,
    rush: () => event.type === 'attack' && event.to !== null && !event.flipped,
  };
  if (!event) return [];
  const set = board.back.map((m, z) => (m && m.on === undefined && can[m.k]?.() ? z : -1));
  const up = board.mine.map((m, z) => (event.type === 'attack' && m && m.k === 'utopia' && m.pos !== 'set' && m.under?.length ? z + 5 : -1));
  return [...set, ...up].filter((z) => z >= 0);
}

// The board while his move is shown: what he Summoned has arrived, what he attacks is face-up, and the
// ATK from your answer counts.
export function during(board, event, answer = null) {
  const next = copy(board);
  if (event.type === 'summon') next.foe[event.zone] = monster(event.card);
  if (event.flipped) next.mine[event.to] = { ...next.mine[event.to], pos: 'def' };
  if (answer > 4) {
    const m = next.mine[answer - 5];
    next.mine[answer - 5] = { ...m, under: m.under.slice(1) };
  } else if (answer !== null) {
    if (next.back[answer].k === 'rush') next.mine[event.to] = { ...next.mine[event.to], rush: 700 };
    else next.foe[event.type === 'summon' ? event.zone : event.from] = null;
    next.back[answer] = null;
  }
  return next;
}

// One thing Vex does, with your answer to it (a zone, or null). attack: { from, to, flipped }, or null.
export function vexPlay(board, event, answer = null) {
  const next = during(board, event, answer);
  let result = { ...NOTHING, attack: null };
  if (event.type === 'cast') {
    // Dark Hole is the only one he uses. The rest of his turn is still to come.
    next.plays = board.plays.slice(1);
    return { board: next, ...result, ...cast(next, event.card) };
  }
  // The monster he settles for, with nothing to Tribute, doesn't attack.
  next.foeStep = event.type === 'summon' && board.plays[0].attacks && event.card !== board.plays[0].or ? 'attack' : 'done';
  if (event.type === 'summon') {
    next.plays = board.plays.slice(1);
    result.beat = !next.foe[event.zone];
  } else {
    const { from, to, flipped } = event;
    result.attack = { from, to, flipped };
    if (board.swarm && next.foe[from]) {
      next.foe[from] = { ...next.foe[from], hit: true };
      if (next.foe.some((m) => m && m.pos === 'atk' && !m.hit)) next.foeStep = 'attack';
    }
    const target = to === null ? null : next.mine[to];
    if (!next.foe[from]) result.beat = true;
    else if (answer > 4) result.negated = true;
    // Utopia, attacked with nothing underneath, is gone before the fight.
    else if (target && target.k === 'utopia' && !target.under?.length) { lose(next, to); result.lost = true; }
    else {
      const r = battle(next.foe[from], to === null ? null : next.mine[to]);
      if (r.attackerLost) next.foe[from] = null;
      if (r.defenderLost) lose(next, to);
      const hurt = r.hurts && (r.hurts === 'defender' ? 'you' : 'vex');
      if (hurt) next[hurt] = Math.max(0, next[hurt] - r.damage);
      result = { ...result, damage: r.damage, hurt, lost: r.defenderLost, beat: r.attackerLost };
    }
  }
  return { board: next, ...result };
}

// Vex's whole turn, with your answer to each thing he does, then it's your next turn.
function endTurn(board, answers) {
  let next = copy(board), result = { ...NOTHING, attack: null };
  for (let i = 0, event = vexEvent(next); event && next.you && next.vex; event = vexEvent(next)) {
    const { board: after, ...did } = vexPlay(next, event, answers[i] ?? null);
    next = after;
    result = { ...did, beat: did.beat || result.beat };
    i += 1;
  }
  delete next.foeStep;
  if (next.phase) { next.phase = 'draw'; next.drawn = false; }
  if (next.swarm) next.foe = next.foe.map((m) => m && { ...m, hit: false });
  if (next.tricks) next.foe = next.foe.map((m) => m && { ...m, half: false });
  next.mine = next.mine.map((m) => m && { ...m, hit: false, fresh: false, moved: false, rush: 0, ...(m.used && { used: false }) });
  next.back = next.back.map((m) => m && { ...m, fresh: false });
  next.summoned = false;
  next.turn += 1;
  return { board: next, ...result };
}

// An attack with every set of cards you could use in it, in every order.
function withTricks(board, move) {
  if (!board.tricks) return [move];
  const used = move.tricks || [];
  return [move, ...tricksFor(board, move).flatMap((k) => withTricks(withTrick(board, move, k), { ...move, tricks: [...used, k] }))];
}

// Every legal move, for "nothing left to do" and for the tests that try them all.
export function movesOn(board) {
  const moves = [];
  const free = board.mine.findIndex((m) => !m);
  const room = board.back.findIndex((m) => !m);
  const on = (k) => targetsFor(board, k) || [null];
  for (const card of board.hand.filter(isSpell)) {
    moves.push({ type: 'place', card, zone: room });
    if (CARDS[card].makes) { for (const offer of offersFor(board, card)) moves.push({ type: 'cast', card, zone: room, offer }); continue; }
    for (const target of on(card)) for (const pay of paysFor(board, card) || [null]) for (const find of findsFor(board, card) || [null]) moves.push({ type: 'cast', card, zone: room, target, ...(pay && { pay }), ...(find && { find }) });
  }
  board.back.forEach((m, zone) => { if (m && CARDS[m.k].makes) for (const offer of offersFor(board, m.k)) moves.push({ type: 'activate', zone, offer }); });
  board.back.forEach((m, zone) => { if (m && !CARDS[m.k].makes) for (const target of on(m.k)) for (const pay of paysFor(board, m.k) || [null]) for (const find of findsFor(board, m.k) || [null]) moves.push({ type: 'activate', zone, target, ...(pay && { pay }), ...(find && { find }) }); });
  for (const card of board.hand.filter((k) => !isSpell(k))) {
    const zones = tributesFor(card) ? [0, 1, 2, 3, 4].filter((z) => canTribute(board.mine[z])) : [free];
    for (const zone of zones) for (const how of ['atk', 'set']) {
      const hits = how === 'atk' ? hitsFor(board, card, zone) : [];
      for (const hit of hits.length ? hits : [null]) moves.push({ type: 'summon', card, zone, how, ...(hit && { hit }) });
    }
    for (const call of callsFor(board, card)) moves.push({ type: 'summon', card, zone: free, how: 'atk', call });
  }
  moves.push(...specialMoves(board));
  board.mine.forEach((m, from) => {
    if (!m) return;
    moves.push({ type: 'turn', zone: from });
    if (CARDS[m.k].use === 'once') moves.push({ type: 'effect', zone: from });
    if (CARDS[m.k].use === 'tribute') board.mine.forEach((t, zone) => t && moves.push({ type: 'effect', zone: from, target: { side: 'mine', zone } }));
    if (!has(board.foe)) moves.push(...withTricks(board, { type: 'attack', from, to: null }));
    board.foe.forEach((f, to) => f && moves.push(...withTricks(board, { type: 'attack', from, to })));
  });
  moves.push({ type: 'draw' }, { type: 'next' }, { type: 'end' }, { type: 'calloff' });
  const legal = moves.filter((move) => !(move.type === 'summon' && move.zone < 0) && !refuse(board, move));
  if (!board.chains) return legal;
  return legal.flatMap((move) => (['cast', 'activate', 'attack'].includes(move.type) ? allReplies(board, move).map((replies) => ({ ...move, replies })) : [move]));
}

// Setting a Spell or Trap wins nothing on its own, so it doesn't count as something left to do.
// Nor does going to the next phase, unless there's something to win with there.
export function isLost(board) {
  if (!board.you || (board.turns > 0 && board.turn > board.turns)) return true;
  if (movesOn(board).some((move) => move.type !== 'place' && move.type !== 'next')) return false;
  return !board.phase || (!board.turns && !canWin(board));
}

// Whether there's still a way to win this turn.
function canWin(board, seen = new Set()) {
  if (!board.vex) return true;
  const key = JSON.stringify(board);
  if (seen.has(key)) return false;
  seen.add(key);
  return movesOn(board).some((move) => move.type !== 'end' && canWin(play(board, move).board, seen));
}

// What a move means for the step of the lesson it was made in:
//   { ok: true, ...play() }        it's what the step asked for
//   { ok: false, say }             not this move: say why, and nothing changes
//   { ok: null, ...play() }        a free move in a "solve" step, which goes on
//   { ok: false, stuck: true, ...} a "solve" board that can't be won any more
export function judge(step, board, move) {
  const verdict = judgeMove(step, board, move);
  // A step can also ask for certain answers during the Chain: card keys, or null for none.
  if (verdict.ok && step.respond && String(verdict.asked.map((_, i) => move.replies?.[i] ?? null)) !== String(step.respond)) return { ok: false, say: step.wrongReply };
  return verdict;
}
// Whether it's the Extra Deck Summon a step asks for: that monster, and those materials.
const offered = (step, board, { offer }) => String([...offer.zones.map((z) => board.mine[z]?.k), ...offer.hand].sort()) === String([...step.with].sort());
const made = (step, board, move) => move.card === step.card && String(move.zones.map((z) => board.mine[z]?.k).sort()) === String([...step.with].sort());
function judgeMove(step, board, move) {
  if (step.act === 'answer' && move.type === 'answer') return { ok: true, ...play(board, move) };
  const no = refuse(board, move);
  const { act } = step;
  if (act === 'refused') return no === step.why && (move.type !== 'special' || made(step, board, move)) && (!move.offer || offered(step, board, move)) && (move.type !== 'effect' || board.mine[move.zone].k === step.card) ? { ok: true, refused: true, board } : { ok: false, say: step.wrong };
  if (no) return { ok: false, say: reasonFor(board, move, no) };
  if (act === 'solve') {
    const after = play(board, move);
    if (!after.board.vex) return { ok: true, ...after };
    // Once an attack can't win any more, playing out the rest of the hand would only be confusing.
    const spent = (['attack', 'calloff', 'next', 'effect'].includes(move.type) || after.trapped !== undefined) && board.spells && !board.turns && !canWin(after.board);
    if (isLost(after.board) || spent) return { ok: false, stuck: true, ...after };
    return { ok: null, ...after };
  }
  // Get through Vex's next turn. safe: without losing Life Points or a monster either.
  if (act === 'survive') {
    const after = play(board, move);
    if (!after.board.vex) return { ok: true, ...after };
    if (move.type !== 'end' && after.board.you) return { ok: null, ...after };
    return !after.board.you || (step.safe && (after.lost || after.board.you < board.you)) ? { ok: false, stuck: true, ...after } : { ok: true, ...after };
  }
  if (act === 'draw' && move.type === 'draw') return { ok: true, ...play(board, move) };
  if (act === 'discard' && move.type === 'discard') return { ok: true, ...play(board, move) };
  if ((act === 'phase' || act === 'end') && move.type === 'next') {
    const after = play(board, move);
    return { ok: act === 'phase' && after.board.phase === step.to ? true : null, ...after };
  }
  if (act === 'summon' && move.type === 'summon') {
    if (move.card !== step.card) return { ok: false, say: step.wrong };
    if (move.how !== (step.how || 'atk')) return { ok: false, say: step.wrongHow };
    if (step.call && move.call !== step.call) return { ok: false, say: step.wrongCall };
    return { ok: true, ...play(board, move) };
  }
  if (act === 'special' && move.type === 'special' && made(step, board, move)) return { ok: true, ...play(board, move) };
  if (act === 'attack' && move.type === 'attack' && board.mine[move.from].k === step.card && String([...(move.tricks || [])].sort()) !== String([...(step.use || [])].sort())) return { ok: false, say: step.wrongUse };
  if (act === 'attack' && move.type === 'attack' && board.mine[move.from].k === step.card) return { ok: true, ...play(board, move) };
  if (act === 'effect' && move.type === 'effect' && board.mine[move.zone].k === step.card) {
    if (step.target && board.mine[move.target.zone].k !== step.target) return { ok: false, say: step.wrongTarget };
    return { ok: true, ...play(board, move) };
  }
  if (act === 'turn' && move.type === 'turn' && board.mine[move.zone].k === step.card) return { ok: true, ...play(board, move) };
  if (act === 'place' && move.type === 'place' && move.card === step.card) return { ok: true, ...play(board, move) };
  if (act === 'cast' && (move.type === 'cast' || move.type === 'place') && move.card === step.card) {
    if (move.type === 'place') return { ok: false, say: step.wrongHow };
    if (step.target && board.mine[move.target.zone].k !== step.target) return { ok: false, say: step.wrongTarget };
    if (step.with && !offered(step, board, move)) return { ok: false, say: step.wrongTarget };
    return { ok: true, ...play(board, move) };
  }
  if (act === 'end' && move.type === 'end') return { ok: true, ...play(board, move) };
  return { ok: false, say: step.wrong };
}
