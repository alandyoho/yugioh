// Reactions: when a monster is Summoned, when a card is activated or destroyed, and battle triggers.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, once, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const ST = { kind: 'spelltrap' };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const toss = { cost: true, discard: true };
const tribute = { cost: true, tribute: true };
const has = (side, filter, min = 1) => ({ side, min, filter });
const foeSummons = (how, filter = M) => ({ trigger: 'otherSummoned', watched: { side: 'theirs', how: [].concat(how), filter } });
const lock = (kind, say, more = {}) => ({ do: 'turnLock', kind, say, ...more });
const kills = { trigger: 'battleKill' };

export default {
  // ---- when a monster is Summoned ----
  'Naturia Horneedle': some('When your opponent Special Summons a monster', [effect('When your opponent Special Summons a monster, you can Tribute 1 face-up "Naturia" monster you control, except this card, to destroy the Special Summoned monster.', [
    move(pick('monsters', 'mine', { ...UP, named: 'Naturia' }, { notSelf: true }), GY, tribute), destroy(battled())], foeSummons('special'))]),
  'Naturia Mantis': some('When your opponent Normal Summons a monster', [effect('When your opponent Normal Summons a monster, you can send 1 "Naturia" monster from your hand to the Graveyard to destroy that monster.', [
    move(pick('hand', 'mine', { ...M, named: 'Naturia' }), GY, cost), destroy(battled())], foeSummons('normal'))]),
  'Ground Spider': some('Once per turn, if you control this face-up Defense', [effect('Once per turn, if you control this face-up Defense Position monster when your opponent Normal or Special Summons a monster(s), you can change that monster(s) to Defense Position.', [
    { do: 'position', pick: battled(), to: 'defense' }], { ...once(), ...foeSummons(['normal', 'special']), ownNeeds: { faceUpDefense: true } })]),
  'Mirror of Oaths': { effects: [spell('When your opponent Special Summons a monster(s) from their Main Deck: Destroy that monster(s), and if you do, draw 1 card.', [
    destroy(battled()), { do: 'draw', n: 1, ifDone: true }], { whenText: 'when your opponent Special Summons a monster from their Main Deck' })] },
  'Splash Capture': { effects: [spell('When your opponent Xyz Summons: Banish 2 Fish-Type monsters from your Graveyard to target that face-up Xyz Monster; take control of that target.', [
    move(pick(GY, 'mine', { ...M, race: 'Fish' }, { n: 2 }), 'banished', cost), move(battled(), 'field', { control: true, position: 'keep' })], { whenText: 'when your opponent Xyz Summons a monster' })] },
  'Gladiator Lash': { effects: [spell('Activate only when you Special Summon a "Gladiator Beast" monster. Your opponent discards 1 card of their choice.', [
    move(pick('hand', 'theirs', CARD, { theirChoice: true }), GY, { discard: true })], { whenText: 'when you Special Summon a "Gladiator Beast" monster' })] },
  'Double Tag Team': { effects: [spell('Activate only when you Special Summon a "Gladiator Beast" monster. Special Summon 1 Level 4 or lower "Gladiator Beast" monster from your hand or Deck.', [
    summon(pick(['hand', 'deck'], 'mine', { ...M, named: 'Gladiator Beast', levelMax: 4 }))], { whenText: 'when you Special Summon a "Gladiator Beast" monster' })] },
  "Koa'ki Meiru Beetle": some('If a LIGHT or DARK monster is Special Summoned', [effect('If a LIGHT or DARK monster is Special Summoned in Attack Position: Change that monster to Defense Position.', [
    { do: 'position', pick: battled(), to: 'defense' }], { whenText: 'if a LIGHT or DARK monster is Special Summoned in Attack Position' })]),
  // ---- when a card is activated ----
  'Terrible Deal': { effects: [spell('Activate only by paying 1000 Life Points when your opponent activates a Spell Card. Your opponent discards 1 random card.', [
    lp('me', -1000, cost), move(pick('hand', 'theirs', CARD, { random: true }), GY, { discard: true })], { whenText: 'when your opponent activates a Spell Card' })] },
  'Anti-Magic Prism': { effects: [spell('Activate only when your opponent activates a Quick-Play Spell Card. Select 1 card on the field and destroy it.', [
    destroy(pick(FIELD, 'either', CARD, { target: true, notSelf: true }))], { whenText: 'when your opponent activates a Quick-Play Spell Card' })] },
  // ---- when a monster is destroyed, or destroys one ----
  "Queen's Pawn": { effects: [spell('Activate only when an "Amazoness" monster you control destroys an opponent\'s monster by battle and sends it to the Graveyard. Special Summon 1 Level 4 or lower "Amazoness" monster from your Deck.', [
    summon(pick('deck', 'mine', { ...M, named: 'Amazoness', levelMax: 4 }))], { whenText: 'when an "Amazoness" monster you control destroys an opponent\'s monster by battle and sends it to the Graveyard' })] },
  'Black Thunder': { effects: [spell('Activate only when a "Blackwing" monster you control is destroyed by battle and sent to the Graveyard. Inflict 400 damage to your opponent for each card your opponent controls.', [
    lp('opponent', -400, { per: { places: [{ zone: 'monsters', side: 'theirs' }, { zone: 'spelltraps', side: 'theirs' }], filter: CARD, text: 'card your opponent controls' } })], { whenText: 'when a "Blackwing" monster you control is destroyed by battle and sent to the Graveyard' })] },
  'Blossom Bombardment': { effects: [spell("When a Plant-Type monster you control destroys an opponent's monster by battle and sends it to the Graveyard: Inflict damage to your opponent equal to the destroyed monster's ATK in the Graveyard.", [
    { do: 'choose', pick: { ...battled(), from: [GY] } }, lp('opponent', 0, { equalTo: 'atk', original: true, sign: -1, needsPick: true })], { whenText: "when a Plant-Type monster you control destroys an opponent's monster by battle (choose the destroyed monster)" })] },
  'Karakuri Bushi mdl 6318 "Muzanichiha"': some('If another "Karakuri" monster on the field', [effect('If another "Karakuri" monster on the field is destroyed, this card gains 400 ATK.', [stats('self', 400, 0)], { whenText: 'if another "Karakuri" monster on the field is destroyed' })]),
  'Buster Blaster': some('If the equipped monster destroys an opponent', [effect("If the equipped monster destroys an opponent's monster by battle: Destroy all face-up monsters on the field with the same Monster Type as the destroyed monster.", [
    { do: 'choose', pick: { ...battled(), from: [GY] } }, destroy(all('monsters', 'either', UP, { raceOfLast: true }))], { from: ['spelltraps'], trigger: 'equippedKill' })]),
  Wattcine: some('When a Thunder-Type monster you control inflicts', [effect('When a Thunder-Type monster you control inflicts Battle Damage to your opponent, gain Life Points equal to the damage inflicted.', [lp('me', 0, { ofDamage: 1 })], { from: ['spelltraps'], whenText: 'when a Thunder-Type monster you control inflicts battle damage to your opponent' })]),
  "Hard-sellin' Goblin": some('Each time a monster you control inflicts', [effect("Each time a monster you control inflicts Battle Damage to your opponent, return 1 card in your opponent's Spell & Trap Card Zone to its owner's hand.", [
    move(pick('spelltraps', 'theirs', ST), 'hand')], { from: ['spelltraps'], whenText: 'when a monster you control inflicts battle damage to your opponent' })]),
  "Sebek's Blessing": { effects: [spell('If your monster inflicts battle damage to your opponent by a direct attack: Gain the same amount of LP.', [lp('me', 0, { ofDamage: 1 })], { whenText: 'if your monster inflicts battle damage to your opponent by a direct attack' })] },
  // ---- when a battle position changes ----
  'Karakuri Trick House': { effects: [spell('Activate only when the battle position of a face-up "Karakuri" monster you control is changed. Select 1 card on the field, and destroy it.', [
    destroy(pick(FIELD, 'either', CARD, { target: true, notSelf: true }))], { whenText: 'when the battle position of a face-up "Karakuri" monster you control is changed' })] },
  'Morphtronic Cord': some('Each time the equipped monster', [effect("Each time the equipped monster's battle position is changed, destroy 1 Spell or Trap Card on the field.", [
    destroy(pick('spelltraps', 'either', ST))], { from: ['spelltraps'], whenText: "when the equipped monster's battle position is changed" })]),
  // ---- the monster that brought it out ----
  'Evolsaur Darwino': some('When this card is Special Summoned by the effect of', [effect('When this card is Special Summoned by the effect of an "Evoltile" monster: You can target 1 face-up monster on the field; increase that target\'s Level by 1 or 2.', [
    { do: 'level', pick: target('either', { levelMin: 1 }), by: 1, choose: 2 }], { whenText: 'when this card is Special Summoned by the effect of an "Evoltile" monster' })]),
  // ---- conditions on the field ----
  'Proof of Powerlessness': { effects: [spell('Activate only while you control a face-up Level 7 or higher monster. Destroy all face-up Level 5 or lower monsters your opponent controls. Monsters you control cannot attack this turn.', [
    destroy(all('monsters', 'theirs', { ...UP, levelMax: 5 })), lock('noAttack', "Monsters you control can't attack this turn")], { boardNeeds: [has('mine', { ...UP, levelMin: 7 })] })] },
  'Assault Slash': { effects: [spell('Activate only while you control an "/Assault Mode" monster. Destroy all face-up monsters on the field.', [destroy(all('monsters', 'either', UP))], { boardNeeds: [has('mine', { ...UP, nameHas: '/Assault Mode' })] })] },
  'Rain Storm': { effects: [
    spell('Select 1 "Cloudian" monster you control. Reduce its ATK by 1000 points: Destroy 1 Spell or Trap Card your opponent controls.', [
      stats(target('mine', { named: 'Cloudian', atkMin: 1000 }), -1000, 0), destroy(pick('spelltraps', 'theirs', ST), { ifDone: true })]),
    spell('Select 1 "Cloudian" monster you control. Reduce its ATK by 2000 points: Destroy 2 cards your opponent controls.', [
      stats(target('mine', { named: 'Cloudian', atkMin: 2000 }), -2000, 0), destroy(pick(FIELD, 'theirs', CARD, { n: 2 }), { ifDone: true })])] },
  'Volcanic Eruption': { effects: [spell('During your End Phase, if you control "Jurassic World": Destroy all cards on the field.', [destroy(all(FIELD, 'either', CARD, { notSelf: true }))], { timing: { turn: 'mine', phases: ['end'] }, boardNeeds: [has('mine', { faceUp: true, names: ['Jurassic World'] })] })] },
  // ---- Summons and Xyz ----
  'Card Breaker': some('This card can only be Special Summoned', [effect('This card can only be Special Summoned, in face-up Attack Position, by sending 1 card from your Spell & Trap Card Zone to the Graveyard.', [
    move(pick('spelltraps', 'mine', ST), GY, cost), summon({ ...SELF, from: ['hand'] }, 'attack')], { from: ['hand'], ...MAIN })]),
  Zenmairch: { effects: [spell('Target 1 face-up Level 4 or lower "Wind-Up" monster you control: Return that target to the hand, then Special Summon 1 "Wind-Up" monster from the hand with the same Level as the returned monster\'s.', [
    move(target('mine', { named: 'Wind-Up', levelMax: 4 }), 'hand'), summon(pick('hand', 'mine', { ...M, named: 'Wind-Up' }, { sameLevelAsLast: true }), null, { ifDone: true })])] },
  'Overlay Capture': { effects: [spell("Target 1 face-up Xyz Monster your opponent controls that has Xyz Material and 1 face-up Xyz Monster you control; detach all Xyz Materials from the opponent's monster, and if you do, attach this card to your monster as an Xyz Material.", [
    { do: 'stripMaterials', pick: target('theirs', { frame: 'xyz', hasMaterial: true }) }, { do: 'attach', attachSelf: true, pick: target('mine', { frame: 'xyz' }), ifDone: true }])] },
  "Odin's Eye": some('Once per turn, during each player', [effect("Once per turn, during each player's Standby Phase: You can target 1 \"Aesir\" monster you control; negate its effects until the end of this turn, and if you do, look at all cards in your opponent's hand and all Set cards they control.", [
    { do: 'negate', pick: target('mine', { named: 'Aesir' }), untilEndOfTurn: true }, { do: 'look', ifDone: true }, { do: 'look', setCards: true, setMonsters: true }], { from: ['spelltraps'], ...once(), trigger: 'phase', phase: 'standby', noResponse: true })]),
};
