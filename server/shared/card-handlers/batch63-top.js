// More cards whose ATK/DEF changes the app used to pass over (coverage status "skipped").
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, detach, effect, spell, once, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const ANY = { timing: { turn: null } };
const battling = { from: ['monsters'], side: 'mine', filter: {}, n: 1, all: false, upTo: false, battling: true };
const attacker = { attacker: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false };
const loser = { ...battled(), from: [GY] };
const equipped = { equipped: true, from: ['monsters'], side: 'either', filter: M, n: 1 };
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const pierce = (p, more = {}) => ({ do: 'mark', pick: p, set: { pierceTurn: 'turn' }, say: 'It inflicts piercing battle damage this turn', ...more });
const XYZ = { ...UP, frame: 'xyz', hasMaterial: true };

// Triangle Power, Thousand Energy.
const surge = (level, n) => {
  const them = all('monsters', 'mine', { ...UP, frame: 'normal', level });
  return { effects: [spell(`All face-up Level ${level} Normal Monsters you control gain ${n} ATK and DEF until the End Phase, then they are destroyed during the End Phase.`, [
    stats(them, n, n, 'turn'), { do: 'later', at: 'end', thisTurn: true, kind: 'destroy', allOf: { kind: 'monster', frame: 'normal', level }, say: `Destroy all your Level ${level} Normal Monsters during the End Phase` }])] };
};
const berserk = (timing) => spell("Once per turn, during your Main Phase or your opponent's Battle Phase: Select 2 face-up Beast monsters; until the end of the turn, the first loses half its ATK and the other gains that much.", [
  stats(pick('monsters', 'either', { ...UP, race: 'Beast' }), 0, 0, 'turn', { set: { atk: 'half' }, say: 'Halve the ATK of 1 Beast monster until the end of this turn' }),
  stats(pick('monsters', 'either', { ...UP, race: 'Beast' }, { notLast: true }), 0, 0, 'turn', { atkOfLastNow: true, say: 'Another Beast monster gains that much ATK until the end of this turn' })], { timing, ...once() });

export default {
  'Mark of the Rose': some('Activate this card by banishing 1 Plant', [spell('Activate this card by banishing 1 Plant monster from your Graveyard, then target 1 face-up monster your opponent controls; equip this card to it.', [
    move(pick(GY, 'mine', { ...M, race: 'Plant' }), 'banished', cost), { do: 'equipSelf', pick: target('theirs') }])]),
  'Triangle Power': surge(1, 2000),
  'Thousand Energy': surge(2, 1000),
  'Half or Nothing': { effects: [spell("During your opponent's Battle Phase: Your opponent chooses 1; halve the ATK of all monsters they control until the end of the Battle Phase, or end the Battle Phase.", [
    { do: 'theyChoose', options: ['Halve the ATK of all your monsters until the end of the Battle Phase', 'End the Battle Phase'], steps: [
      stats(all('monsters', 'theirs', UP), 0, 0, 'battlePhase', { set: { atk: 'half' } }), { do: 'endBattle' }], say: "Your opponent chooses: their monsters' ATK is halved, or the Battle Phase ends" }], { timing: { turn: 'opponent', phases: ['battle'] } })] },
  'Changing Destiny': { effects: [spell("When an opponent's monster declares an attack: Negate the attack, change that monster to Defense Position, and it can't change its battle position. Then your opponent chooses 1; they gain LP equal to half its ATK, or you take damage equal to half its ATK.", [
    { do: 'negateAttack' }, { do: 'position', pick: attacker, to: 'defense' }, { do: 'mark', pick: attacker, set: { noPosition: true }, say: "It can't change its battle position" },
    { do: 'theyChoose', options: ['You gain LP equal to half its ATK', 'Your opponent takes damage equal to half its ATK'], steps: [
      lp('opponent', 0, { equalTo: 'atk', half: true, sign: 1 }), lp('me', 0, { equalTo: 'atk', half: true, sign: -1 })], say: 'Your opponent chooses: they gain half its ATK as LP, or you take it as damage' }], { trigger: 'attackDeclared' })] },
  'Armed Changer': some('Send 1 Equip Spell Card from your hand', [spell('If the equipped monster destroys a monster by battle: You can add 1 monster with ATK less than or equal to its ATK from your Graveyard to your hand.', [
    choose(equipped), move(pick(GY, 'mine', M, { atkOfLast: true }), 'hand')], { trigger: 'equippedKill' }),
    spell('Send 1 Equip Spell Card from your hand to the Graveyard; equip this card to a monster.', [
    move(pick('hand', 'mine', { kind: 'spell', sub: 'Equip' }, { notSelf: true }), GY, cost), { do: 'equipSelf', pick: pick('monsters', 'either', UP) }])]),
  'Gravity Blaster': some('Once per turn: You can activate this effect', [spell('Once per turn: The equipped monster permanently gains 400 ATK.', [stats(equipped, 400, 0)], { ...once(), ...MAIN })]),
  'Temtempo the Percussion Djinn': some("Once per turn, during either player's turn", [effect("Once per turn, during either player's turn: You can detach 1 material, then target 1 Xyz Monster your opponent controls; detach 1 material from it, and if you do, all \"Djinn\" Xyz Monsters you control gain 500 ATK.", [
    detach(), { do: 'detach', n: 1, pick: target('theirs', { frame: 'xyz', hasMaterial: true }) }, stats(all('monsters', 'mine', { ...UP, frame: 'xyz', named: 'Djinn' }), 500, 0, null, { ifDone: true })], { ...ANY, ...once() })]),
  'Blackfeather Darkrage Dragon': some('Once per turn, when you take damage', [effect('Once per turn, when you take damage: You can send up to 5 cards from the top of your Deck to the Graveyard; if any monsters were sent, this card gains 400 ATK.', [
    { do: 'mill', n: 5, choose: true }, stats('self', 400, 0, null, { perLast: { filter: M, any: true } })], { trigger: 'tookDamage', ...once() })]),
  'Bujintei Kagutsuchi': some('When this card is Xyz Summoned', [effect('When this card is Xyz Summoned: Send the top 5 cards of your Deck to the Graveyard; this card gains 100 ATK for each "Bujin" card sent.', [
    { do: 'mill', n: 5 }, stats('self', 100, 0, null, { perLast: { filter: { named: 'Bujin' } } })], { trigger: 'summoned', how: 'xyz', noResponse: true })]),
  'Orb of Yasaka': some(["When it destroys an opponent's monster by battle", 'When the equipped monster you control is returned'], [effect('When the equipped monster you control is returned to the hand and this card is sent to the Graveyard, return this card to your hand.', [move({ ...SELF, from: ['graveyard'] }, 'hand')], { from: ['graveyard'], whenText: 'when the equipped monster you control is returned to the hand and this card is sent to the Graveyard' }), spell("When the equipped monster destroys an opponent's monster by battle and sends it to the Graveyard: Gain LP equal to that monster's original ATK.", [
    choose(loser), lp('me', 0, { equalTo: 'atk', original: true, sign: 1 })], { trigger: 'equippedKill', noResponse: true })]),
  'Union Attack': { effects: [spell("Target 1 face-up monster you control; until the end of this turn's Battle Phase it gains the ATK of all other face-up Attack Position monsters you control, but it inflicts no battle damage, and only it can attack this turn.", [
    choose(target('mine')), stats(target('mine'), 0, 0, 'battlePhase', { sameTarget: true, sumAtk: { attackPosition: true }, sumMine: true }), { do: 'mark', pick: target('mine'), sameTarget: true, set: { harmlessTurn: 'turn' }, say: 'It inflicts no battle damage this turn' },
    { do: 'turnLock', kind: 'onlyAttacker', about: 'last', say: 'Only that monster can attack this turn' }], MAIN)] },
  'Berserk Scales': { effects: [spell("Target 1 face-up monster you control; it gains 1000 ATK, but it can't attack directly this turn. During the End Phase it loses 2000 ATK.", [
    stats(target('mine'), 1000, 0), { do: 'noAttackTurn', direct: true, pick: target('mine'), sameTarget: true, say: "It can't attack directly this turn" }, { do: 'later', at: 'end', thisTurn: true, kind: 'loseAtk', amount: 2000, say: 'It loses 2000 ATK during the End Phase' }])] },
  Berserking: { effects: [berserk({ turn: 'mine', phases: ['main1', 'main2'] }), berserk({ turn: 'opponent', phases: ['battle'] })] },
  'Power Pickaxe': { effects: [spell("Once per turn: You can banish 1 monster in your opponent's Graveyard whose Level is less than or equal to the equipped monster's; the equipped monster gains 500 ATK until the End Phase.", [
    choose(equipped), move(pick(GY, 'theirs', M, { levelMaxOfLast: true }), 'banished'), stats(equipped, 500, 0, 'turn', { ifDone: true })], { ...once(), ...MAIN })] },
  'Scrap Rage': { effects: [spell('During damage calculation, if your Defense Position "Scrap" monster is attacked: It gains 2000 DEF, and is destroyed at the end of the Battle Phase.', [
    stats(battling, 0, 2000), { do: 'later', at: 'battleEnd', thisTurn: true, kind: 'destroy', say: 'Destroy it at the end of the Battle Phase' }], { trigger: 'damageCalc', dcZones: ['spelltraps'], dcRole: 'target', dcMatch: { named: 'Scrap', defensePosition: true }, dcFoeToo: true })] },
  'Prideful Roar': { effects: [spell("During damage calculation, if your monster battles an opponent's monster with higher ATK: Pay LP equal to the difference; your monster gains that much ATK + 300, during damage calculation only.", [
    lp('me', 0, { battleGap: -1, cost: true, say: 'Pay LP equal to the difference in ATK' }), stats(battling, 300, 0, 'attack', { battleGap: 1, say: 'Your monster gains that much ATK + 300' })], { trigger: 'damageCalc', dcZones: ['spelltraps'], foeHigherAtk: true })] },
  'Brotherhood of the Fire Fist - Rhino': { effects: [effect('During damage calculation, if a "Fire Fist" monster you control battles: You can send 1 face-up "Fire Formation" Spell/Trap you control and 1 "Fire Fist" monster from your hand to the Graveyard; your battling monster gains ATK equal to the original ATK of that monster, during damage calculation only.', [
    move(pick('spelltraps', 'mine', { kind: 'spelltrap', faceUp: true, named: 'Fire Formation' }), GY, cost), move(pick('hand', 'mine', { ...M, named: 'Fire Fist' }), GY, cost),
    stats(battling, 0, 0, 'attack', { equal: { of: 'last', stats: ['atk'], from: ['atk'], original: true, half: false, sign: 1, set: false } })], { trigger: 'damageCalc', dcZones: ['monsters'], dcMatch: { named: 'Fire Fist' } })] },
  'Hazy Flame Basiltrice': some('Once per turn: You can detach 1 Xyz Material', [effect("Once per turn: You can detach 1 material, then target 1 monster your opponent controls or in their Graveyard; banish it.", [
    detach(), move(pick(['monsters', GY], 'theirs', M, { target: true }), 'banished')], { ...once(), ...MAIN })]),
  'Venom Swamp': some("During each player's End Phase: Place 1", [spell("During each player's End Phase: Place 1 Venom Counter on each face-up monster, except \"Venom\" monsters.", [
    { do: 'counter', n: 1, kind: 'Venom', pick: all('monsters', 'either', { ...UP, exceptNamed: 'Venom', notNames: ['Vennominon the King of Poisonous Snakes'] }) }], { trigger: 'phase', phase: 'end', turn: 'both', noResponse: true })]),
  'Ghostrick Skeleton': some('When this card is flipped face-up: Banish', [effect("When this card is flipped face-up: Banish cards from the top of your opponent's Deck face-down, up to the number of \"Ghostrick\" monsters you control.", [
    { do: 'millTheirs', n: 1, to: 'banished', per: { filter: { ...UP, named: 'Ghostrick' }, places: [{ zone: 'monsters', side: 'mine' }], text: '"Ghostrick" monster you control' } }], { trigger: 'flip', limit: { hard: true, per: 'turn', index: 0 } })]),
  'Snowdust Giant': some('Once per turn: You can detach 1 Xyz Material', [effect('Once per turn: You can detach 1 material; reveal any number of WATER monsters in your hand, and place that many Ice Counters on face-up monsters on the field.', [
    detach(), choose(pick('hand', 'mine', { ...M, attribute: 'WATER' }, { n: 60, upTo: true }), { reveal: true }), { do: 'distribute', n: 'lastPicked', kind: 'Ice', pick: pick('monsters', 'either', UP), say: 'Place that many Ice Counters on face-up monsters' }], { ...once(), ...MAIN })]),
  // The boost lasts while this card is face-up (stat-rules.js reads the mark on the monster).
  'Iron Chain Coil': some('Once per turn, you can select 1 "Iron Chain"', [effect('Once per turn: You can select 1 "Iron Chain" monster you control; it gains 300 ATK and DEF as long as this card is face-up on the field.', [
    { do: 'mark', pick: pick('monsters', 'mine', { ...UP, named: 'Iron Chain' }), set: { coilBy: 'self', coilTimes: 'more' }, say: 'It gains 300 ATK and DEF while this card is face-up' }], { ...once(), ...MAIN })]),
  'Power Supplier': some(['Once per turn, you can select 1 face-up monster', 'It gains 400 ATK while you control'], [effect('Once per turn: You can select 1 face-up monster you control; it gains 400 ATK while you control this face-up card.', [
    { do: 'mark', pick: pick('monsters', 'mine', UP), set: { supplyBy: 'self' }, say: 'It gains 400 ATK while you control this card' }], { ...once(), ...MAIN })]),
  'Overdoom Line': some('If a Plant-Type monster', [spell('If a Plant monster is Special Summoned from the Graveyard to your side of the field: It gains 1000 ATK while this card is face-up on the field.', [
    { do: 'mark', pick: all('monsters', 'mine', { ...UP, gained: true }), set: { overdoomBy: 'self' }, say: 'It gains 1000 ATK while this card is face-up' }], { whenText: 'when a Plant-Type monster is Special Summoned from your Graveyard', noResponse: true })]),
  'Protective Soul Ailin': some("When equipped to a monster by this card's effect", [spell("Once per turn: You can change the equipped monster's battle position.", [{ do: 'position', pick: equipped, to: 'other' }], { ...once(1), ...MAIN, ownNeeds: { equipped: true } })]),
  'Ancient Gear Gadjiltron Chimera': some(['Red Gadget: If this card inflicts battle damage', "Yellow Gadget: If this card destroys an opponent's"], [
    effect('If this card was Tribute Summoned with "Red Gadget" and inflicts battle damage by a direct attack: Inflict 500 damage to your opponent.', [lp('opponent', -500)], { trigger: 'battleDamage', direct: true, noResponse: true, ownNeeds: { tributedWith: { names: ['Red Gadget'] } } }),
    effect("If this card was Tribute Summoned with \"Yellow Gadget\" and destroys an opponent's monster by battle: Inflict 700 damage to your opponent.", [lp('opponent', -700)], { trigger: 'battleKill', noResponse: true, ownNeeds: { tributedWith: { names: ['Yellow Gadget'] } } })]),
};
