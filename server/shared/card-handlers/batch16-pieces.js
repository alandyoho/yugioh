// Cards that needed Chain Links, blocked zones, forced attacks or counters shared out (January 2027).
import { some, SELF, pick, target, all, battled, move, summon, destroy, stats, lp, detach, effect, spell, once } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const FIELD = ['monsters', 'spelltraps'];
const block = (more = {}) => ({ do: 'blockZones', n: 1, side: 'either', rows: ['m1'], until: 'source', say: `Choose ${more.n > 1 ? `${more.n} zones` : 'a zone'} that can't be used`, ...more });
const must = (p, more = {}, say = 'They must attack this turn, if they can') => ({ do: 'mark', pick: p, set: { mustAttackTurn: 'turn', ...more }, say });
const theirsUp = all('monsters', 'theirs', UP);
const toAttack = (p) => ({ do: 'position', pick: p, to: 'attack', noFlip: true });
const chained = (text, first) => ({ effects: [spell(text, [first, move({ ...SELF, from: ['spelltraps'] }, 'deck', { ifLink: [2, 3] }), move({ ...SELF, from: ['spelltraps'] }, 'hand', { ifLink: [4, 99] })])] });
const shift = (p, more = {}) => effect('Once per turn: Move this card to an adjacent unoccupied Monster Zone.', [{ do: 'shiftZone', pick: p, say: 'Move it to the zone beside it' }], { ...once(), ...more });
const embodiment = some("Once per turn, during either player's turn: You can detach 1", [
  effect("Once per turn, during either player's turn: You can detach 1 Xyz Material from this card; change all monsters your opponent controls to face-up Attack Position, also they must attack this card this turn, if able.", [
    detach(), toAttack(all('monsters', 'theirs', M)), must(theirsUp, { mustAttackId: 'self' }, 'They must attack this card this turn, if they can')], once())]);

export default {
  'Chain Strike': { effects: [spell('Inflict 400 damage to your opponent times the Chain Link number of this card.', [lp('opponent', 0, { chainTimes: -400, say: 'Inflict 400 damage to your opponent times the Chain Link number of this card' })])] },
  'Chain Detonation': chained('Inflict 500 damage to your opponent. As Chain Link 2 or 3, this card is shuffled into the Deck; as Chain Link 4 or higher, it returns to the hand.', lp('opponent', -500)),
  'Chain Healing': chained('Gain 500 Life Points. As Chain Link 2 or 3, this card is shuffled into the Deck; as Chain Link 4 or higher, it returns to the hand.', lp('me', 500)),
  'Chain Summoning': { effects: [spell('You can conduct up to 3 Normal Summons/Sets this turn, not just 1.', [{ do: 'bonusNormal', name: '', times: 2, say: 'You can Normal Summon or Set up to 3 times this turn' }])] },
  'Miraculous Rebirth': { effects: [spell("Select 1 monster from either player's Graveyard and Special Summon it.", [summon(pick('graveyard', 'either', M, { target: true }))])] },
  'Ground Collapse': { effects: [spell('Select 2 unoccupied Main Monster Zones on the field: neither player can use them.', [block({ n: 2 })])] },
  'Ghostrick Socuteboss': some('Once per turn: You can detach 1 Xyz Material from this card, then target 1 face-up monster', [
    effect('Once per turn: You can detach 1 Xyz Material from this card, then target 1 face-up monster on the field with ATK less than or equal to the combined ATK of all "Ghostrick" monsters on the field; destroy it, and if you do, that zone cannot be used while you control a "Ghostrick" monster.', [
      detach(), destroy(pick('monsters', 'either', UP, { atkSumOf: 'Ghostrick', target: true })), block({ of: 'last', until: 'named', named: 'Ghostrick', ifDone: true, say: "Its zone can't be used while you control a \"Ghostrick\" monster" })], once())]),
  'Dimensionhole': { effects: [spell('Select 1 monster you control and banish it until your next Standby Phase. While it is banished, its Monster Zone cannot be used.', [
    move(pick('monsters', 'mine', M), 'banished', { comesBack: { when: 'standby', keepPosition: true } }), block({ of: 'last', until: 'banished', ifDone: true, say: "Its zone can't be used while it is banished" })])] },
  'Senet Switch': { effects: [effect('Once per turn, during your Main Phase: You can move 1 monster you control to an adjacent unoccupied Monster Zone.', [{ do: 'shiftZone', pick: pick('monsters', 'mine', M), say: 'Move 1 monster you control to the zone beside it' }], { from: ['spelltraps'], timing: { turn: 'mine', phases: ['main1', 'main2'] }, ...once() })] },
  'Alien Infiltrator': some('Once per turn, this card can move to an adjacent', [shift(SELF)]),
  'Rampaging Rhynos': some('Once per turn, this card can move to an adjacent', [shift(SELF)]),
  'Storm Shooter': { effects: [shift(SELF, { choice: 'storm' }),
    effect("Once per turn: Return 1 Spell, Trap or Monster Card on your opponent's side of the field in the same column as this card to its owner's hand.", [move(pick(FIELD, 'theirs', { kind: 'card' }, { inColumn: true }), 'hand')], { choice: 'storm', ...once() })] },
  'Number 57: Tri-Head Dust Dragon': some('If your opponent controls more cards than you do: You can detach 1 Xyz Material', [
    effect('If your opponent controls more cards than you do: You can detach 1 Xyz Material from this card, then choose 1 unused Main Monster Zone or Spell & Trap Zone; while this card is face-up on the field, that zone cannot be used.', [detach(), block({ rows: ['m1', 'st'] })], { boardNeeds: [{ more: 'theirs', by: 1, cards: true }] })]),
  'Phantom Dragon': { effects: [
    effect('When your opponent Special Summons a monster: You can Special Summon this card from your hand. 2 of your Monster Zones cannot be used.', [summon({ ...SELF, from: ['hand'] })], { from: ['hand'], whenText: 'when your opponent Special Summons a monster' }),
    effect('When this card is Summoned: 2 of your Monster Zones cannot be used while it is face-up.', [block({ n: 2, side: 'mine' })], { trigger: 'summoned', how: 'any', noResponse: true })] },
  'Numbing Grub in the Ice Barrier': { effects: [effect('When this card is Normal Summoned: Select 1 unused Main Monster Zone; it cannot be used while this card is face-up on the field.', [block()], { trigger: 'summoned', how: 'normal', noResponse: true })] },
  'Number 13: Embodiment of Crime': embodiment,
  'Number 31: Embodiment of Punishment': embodiment,
  'Amazoness Archers': { effects: [spell("When an opponent's monster declares an attack, while you control an \"Amazoness\" monster: Change all monsters your opponent controls to face-up Attack Position, they lose 500 ATK, also they must attack this turn, if able.", [
    toAttack(all('monsters', 'theirs', M)), stats(theirsUp, -500, 0), must(theirsUp)], { whenText: "when an opponent's monster declares an attack", boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Amazoness' } }] })] },
  'Volcanic Doomfire': some('When this card destroys a monster and sends it to the Graveyard, destroy all monsters', [
    effect('When this card destroys a monster and sends it to the Graveyard: Destroy all monsters your opponent controls and inflict 500 damage for each.', [destroy(all('monsters', 'theirs', M)), lp('opponent', -500, { per: { moved: true, text: 'monster destroyed' }, ifDone: true })], { trigger: 'battleKill', noResponse: true })]),
  'Toon Defense': { effects: [effect("When an opponent's monster declares an attack targeting a face-up Level 4 or lower Toon Monster you control: You can make the attack a direct attack instead.", [{ do: 'redirectAttack', direct: true }], { from: ['spelltraps'], whenText: 'when a face-up Level 4 or lower Toon monster you control is targeted for an attack' })] },
  'Patrician of Darkness': { effects: [effect("When your opponent declares an attack on a monster: You choose the attack target.", [{ do: 'redirectAttack', pick: pick('monsters', 'mine', M) }], { trigger: 'attackDeclared', onYourMonster: true, noResponse: true })] },
  'Battle Mania': { effects: [spell("Activate only during your opponent's Standby Phase. All face-up monsters your opponent controls are changed to Attack Position, cannot change their battle positions this turn, and must attack this turn, if able.", [
    toAttack(theirsUp), must(theirsUp, { noPositionTurn: 'turn' }, "They can't change position, and must attack this turn if they can")], { timing: { turn: 'opponent', phases: ['standby'] } })] },
  'Staunch Defender': { effects: [spell("When your opponent declares an attack: Select 1 face-up monster you control. This turn, your opponent's face-up monsters must attack it, and can't attack another.", [
    { do: 'choose', pick: pick('monsters', 'mine', UP) }, must(theirsUp, { mustAttackId: 'last' }, 'They must attack that monster this turn')], { whenText: "when an opponent's monster declares an attack" })] },
  'Gravity Warrior': some(["Once per turn, during your opponent's Battle Phase: You can target 1 Defense", 'When this card is Synchro Summoned: It gains 300 ATK', 'When this card is Synchro Summoned: This card gains 300 ATK'], [
    effect('When this card is Synchro Summoned: This card gains 300 ATK for each face-up monster your opponent controls.', [stats('self', 300, 0, null, { per: { places: [{ zone: 'monsters', side: 'theirs' }], filter: UP, text: 'face-up monster your opponent controls' } })], { trigger: 'summoned', how: 'synchro' }),
    effect("Once per turn, during your opponent's Battle Phase: You can target 1 Defense Position monster your opponent controls; change it to face-up Attack Position, also it must attack this turn, if able.", [
      toAttack(pick('monsters', 'theirs', { kind: 'monster', defense: true }, { target: true })), { do: 'mark', pick: pick('monsters', 'theirs', UP), sameTarget: true, set: { mustAttackTurn: 'turn' }, say: 'It must attack this turn, if it can' }], { timing: { turn: 'opponent', phases: ['battle'] }, ...once(4) })]),
  'Terra Firma Gravity': { effects: [spell("During your opponent's Battle Phase, if you control \"Elemental HERO Terra Firma\": This turn, all Level 4 or lower monsters your opponent controls must attack it, if able, and cannot attack another.", [
    { do: 'choose', pick: pick('monsters', 'mine', { ...UP, names: ['Elemental HERO Terra Firma'] }) }, must(all('monsters', 'theirs', { ...UP, levelMin: 1, levelMax: 4 }), { mustAttackId: 'last' }, 'They must attack "Elemental HERO Terra Firma" this turn')], { timing: { turn: 'opponent', phases: ['battle'] } })] },
  'Doble Passe': { effects: [spell("When an opponent's monster declares an attack on a face-up Attack Position monster you control: Make it a direct attack instead, and inflict damage to your opponent equal to the ATK of that monster. It can attack directly during your next turn.", [
    { do: 'choose', pick: battled(UP) }, lp('opponent', 0, { equalTo: 'atk', sign: -1, original: false }), { do: 'mark', pick: battled(UP), set: { directTurn: { plus: 1 } }, say: 'It can attack directly during your next turn' }, { do: 'redirectAttack', direct: true }],
  { whenText: 'when a face-up Attack Position monster you control is targeted for an attack' })] },
  'Dark Spirit of the Silent': { effects: [spell("When an opponent's monster declares an attack: Negate that attack, and select another face-up monster your opponent controls; it attacks instead.", [{ do: 'swapAttacker', pick: pick('monsters', 'theirs', UP), say: "Another face-up monster your opponent controls attacks instead" }], { whenText: "when an opponent's monster declares an attack" })] },
  '"A" Cell Scatter Burst': { effects: [spell('Select 1 face-up "Alien" monster you control. Destroy it and distribute new A-Counters equal to its Level among your opponent\'s face-up monsters.', [
    destroy(pick('monsters', 'mine', { ...UP, named: 'Alien' })), { do: 'distribute', n: 'levelOfLast', kind: 'A', pick: pick('monsters', 'theirs', UP), ifDone: true, say: "Distribute A-Counters equal to its Level among your opponent's face-up monsters" }])] },
  '"A" Cell Incubator': some(['When this card is destroyed: Distribute the A-Counters', 'When this card is destroyed, distribute the A-Counters'], [
    effect('When this card is destroyed: Distribute the A-Counters on this card among face-up monsters.', [{ do: 'distribute', n: 'onSelf', kind: 'A', pick: pick('monsters', 'either', UP), say: 'Distribute its A-Counters among face-up monsters' }], { from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, noResponse: true })]),
  'Cloudian - Ghost Fog': some(['If this card is destroyed by battle: Distribute new Fog Counters', 'If this card is destroyed by battle, distribute new Fog Counters'], [
    effect('If this card is destroyed by battle: Distribute new Fog Counters equal to the Level of the monster that destroyed it among face-up monsters.', [
      { do: 'choose', pick: battled() }, { do: 'distribute', n: 'levelOfLast', pick: pick('monsters', 'either', UP), say: 'Distribute Fog Counters equal to its Level among face-up monsters' }], { from: ['graveyard'], trigger: 'graveyard', fromField: true, cause: 'battle', destroyed: true, noResponse: true })]),
};
