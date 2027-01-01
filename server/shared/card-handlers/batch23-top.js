// Cards about a monster being destroyed or protected (January 2027). The protections that need no
// step are in shared/shields.js.
import { some, SELF, pick, target, all, battled, move, summon, destroy, stats, lp, detach, effect, spell, once, hard, MANY } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const FIELD = ['monsters', 'spelltraps'];
const inGY = (filter, more) => pick('graveyard', 'mine', { ...M, ...filter }, more);
const MINE_GY = { ...SELF, from: ['graveyard'] };
const killed = { ...battled(M), from: ['graveyard'] };
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const token = (name, race, attribute, level, atk, def, more = {}) => ({ do: 'token', n: 1, side: 'mine', token: { name, race, attribute, level, atk, def }, position: null, ...more });
const protect = (p, battle, effects) => ({ do: 'protect', pick: p, battle, effects });
const safe = { do: 'lockSelf', kind: 'battleSafe' }, unhurt = { do: 'lockSelf', kind: 'noBattleDamage' };
const kill = { trigger: 'battleKill' };
const BY_BATTLE = 'when this card is destroyed by battle and sent to the Graveyard';
const DESTROYED = 'when this card is destroyed and sent to the Graveyard';
const dead = (whenText, more = {}) => ({ from: ['graveyard'], whenText, ...more });
const gone = (filter) => pick('graveyard', 'mine', { ...M, ...filter, gained: true }, { all: true });

export default {
  // ---- when monsters are destroyed ----
  'Torrential Reborn': { effects: [spell('When a face-up WATER monster you control is destroyed by battle or by a card effect and sent to the Graveyard: Special Summon the monsters destroyed and sent from the field to your Graveyard at that time, then inflict 500 damage to your opponent for each.', [
    summon(gone({}), null, { say: 'Special Summon the monsters that were just destroyed' }), lp('opponent', -500, { per: { moved: true, text: 'monster Special Summoned' }, ifDone: true })], { ...hard(), whenText: 'when a face-up WATER monster you control is destroyed and sent to your Graveyard, with the others' })] },
  'Destiny Mirage': { effects: [spell('When a "Destiny HERO" monster you control is destroyed and sent to the Graveyard by an opponent\'s card effect: Special Summon, to your side of the field, all "Destiny HERO" monsters that were destroyed and sent to either Graveyard this turn.', [
    summon(all('graveyard', 'either', { ...M, named: 'Destiny HERO', destroyedNow: true }))], { whenText: 'when a face-up "Destiny HERO" monster you control is destroyed by an opponent\'s card effect and sent to your Graveyard, with the others' })] },
  'Change of Hero - Reflector Ray': { effects: [spell('When an "Elemental HERO" Fusion Monster you control is destroyed by battle and sent to the Graveyard: Inflict damage to your opponent equal to its original Level x 300.', [
    choose(killed), lp('opponent', 0, { equalTo: 'level', times: 300, sign: -1 })], { whenText: 'when an "Elemental HERO" Fusion Monster you control is destroyed by battle and sent to the Graveyard' })] },
  'Archfiend Empress': some('When this card is destroyed and sent from the field to the Graveyard', [effect('When this card is destroyed and sent from the field to the Graveyard, you can select 1 Level 6 or higher DARK Fiend-Type monster in your Graveyard, except "Archfiend Empress", and Special Summon it.', [
    summon(inGY({ attribute: 'DARK', race: 'Fiend', levelMin: 6, notNames: ['Archfiend Empress'] }, { target: true }))], dead(DESTROYED))]),
  'Alien Grey': some('After this card has been flipped face-up', [effect('After this card has been flipped face-up, when it is destroyed by battle and sent to the Graveyard, draw 1 card.', [{ do: 'draw', n: 1 }], dead(`when this card is destroyed by battle after being flipped face-up and sent to the Graveyard`))]),
  'Batteryman Micro-Cell': some('After this card has been flipped face-up', [effect('After this card has been flipped face-up, when it is destroyed by battle and sent to the Graveyard, draw 1 card.', [{ do: 'draw', n: 1 }], dead(`when this card is destroyed by battle after being flipped face-up and sent to the Graveyard`))]),
  'Darklord Asmodeus': some('If this card you control is destroyed and sent to your Graveyard', [effect('If this card you control is destroyed and sent to your Graveyard: Special Summon 1 "Asmo Token" and 1 "Deus Token".', [
    token('Asmo Token', 'Fairy', 'DARK', 5, 1800, 1300), token('Deus Token', 'Fairy', 'DARK', 3, 1200, 1200)], dead('if this card you control is destroyed and sent to your Graveyard'))]),
  Mogmole: { effects: [effect('When this card on the field is destroyed and sent to the Graveyard: You can Special Summon it from your Graveyard in face-up Defense Position. Once per Duel.', [
    summon(MINE_GY, 'defense')], dead(DESTROYED, { limit: { per: 'duel', hard: true, index: 0 } }))] },
  'Volcanic Blaster': { effects: [effect('When this card is destroyed and sent to the Graveyard by battle, you can place 1 "Volcanic" monster in your Deck on top of your Deck.', [
    move(pick('deck', 'mine', { ...M, named: 'Volcanic' }), 'deck', { top: true })], dead(BY_BATTLE))] },
  'Jurrac Velo': { effects: [effect('When this face-up Attack Position card attacks or is attacked, and it is destroyed by battle and sent to the Graveyard, you can Special Summon 1 "Jurrac" monster with 1700 or less ATK from your Deck.', [
    summon(pick('deck', 'mine', { ...M, named: 'Jurrac', atkMax: 1700 }))], dead('when this face-up card is destroyed by battle and sent to the Graveyard'))] },
  Elephun: { effects: [effect('When this card is destroyed by battle and sent to the Graveyard, you can add 1 of your banished Level 3 or lower Beast, Beast-Warrior or Winged Beast monsters to your hand.', [
    move(pick('banished', 'mine', { ...M, levelMax: 3, anyOf: ['Beast', 'Beast-Warrior', 'Winged Beast'].map((race) => ({ race })) }, { target: true }), 'hand')], dead(BY_BATTLE))] },
  'Rockstone Warrior': some(['When this attacking card is destroyed by battle', 'These Tokens cannot be Tributed'], [effect('When this attacking card is destroyed by battle and sent to the Graveyard, Special Summon 2 "Rockstone Tokens". They cannot be Tributed for a Tribute Summon.', [
    token('Rockstone Token', 'Rock', 'EARTH', 1, 0, 0, { n: 2, noTributeSummon: true })], dead('when this card is destroyed by battle while attacking a monster and sent to the Graveyard'))]),
  'Doomsday Horror': some('If this card is destroyed and sent to the Graveyard', [effect('If this card is destroyed and sent to the Graveyard: Return all banished DARK monsters to the Graveyards.', [
    move(all('banished', 'either', { ...M, attribute: 'DARK' }), 'graveyard')], dead('if this card is destroyed and sent to the Graveyard'))]),
  'Evilswarm Zahak': { effects: [effect("If this face-up card you control is destroyed by your opponent's card and sent to your Graveyard: Target 1 Special Summoned Level 5 or higher monster on the field; destroy that target.", [
    destroy(target('either', { specialSummoned: true, levelMin: 5 }))], dead("if this face-up card you control is destroyed by your opponent's card and sent to your Graveyard"))] },
  "Miracle's Wake": { effects: [spell('Target 1 monster that was destroyed by battle and sent to your GY this turn; Special Summon it.', [summon(inGY({ killedNow: true }, { target: true }))])] },
  'Black Ptera': { effects: [effect('If this card is sent from the field to the GY, except by being destroyed by battle: Return it to the hand.', [move(MINE_GY, 'hand')], dead('if this card is sent from the field to the Graveyard, except by battle'))] },

  // ---- when this card destroys one by battle ----
  'Winged Sage Falcos': { effects: [effect("When this card destroys an opponent's face-up Attack Position monster by battle and sends it to their Graveyard: You can place that monster on top of their Deck.", [
    move(killed, 'deck', { top: true })], { whenText: "when this card destroys an opponent's face-up Attack Position monster by battle" })] },
  'Mystical Knight of Jackal': { effects: [effect("When this card destroys 1 monster on your opponent's side of the field and sends it to your opponent's Graveyard as a result of battle, you can then return the card to the top of your opponent's Deck.", [
    move(killed, 'deck', { top: true })], kill)] },
  'Amazoness Trainee': some('Monsters destroyed by battle with this card are returned to the bottom', [effect('Monsters destroyed by battle with this card are returned to the bottom of the Deck instead of going to the GY.', [move(killed, 'deck', { bottom: true })], kill)]),
  'Evigishki Merrowgeist': { effects: [effect("After damage calculation, if this card destroys an opponent's monster by battle: You can detach 1 Xyz Material from this card; shuffle the destroyed monster into the Deck instead of sending it to the Graveyard.", [
    detach(), move(killed, 'deck')], kill)] },
  'Karakuri Ninja mdl 919 "Kuick"': some("When this card destroys an opponent's monster by battle", [effect("When this card destroys an opponent's monster by battle and sends it to the Graveyard, select 1 Level 4 or lower \"Karakuri\" monster in your Graveyard, and Special Summon it in face-up Defense Position.", [
    summon(inGY({ named: 'Karakuri', levelMax: 4 }, { target: true }), 'defense')], kill)]),
  'Reptilianne Scylla': { effects: [effect('If this card destroys a monster with 0 ATK by battle, you can Special Summon that monster from the Graveyard to your side of the field in face-up Defense Position. Its effects are negated.', [
    summon({ ...killed, filter: { ...M, atkMax: 0 } }, 'defense', { negateSummoned: true })], kill)] },
  'Ghost Knight of Jackal': { effects: [effect("You can Special Summon an opponent's monster that is destroyed and sent to the Graveyard by this card as a result of battle to your side of the field in face-up Defense Position.", [summon(killed, 'defense')], kill)] },
  'Spyder Spider': { effects: [effect("When this card destroys an opponent's Defense Position monster by battle, you can select and Special Summon 1 Level 4 or lower Insect-Type monster from your Graveyard.", [
    summon(inGY({ race: 'Insect', levelMax: 4 }, { target: true }))], { whenText: "when this card destroys an opponent's Defense Position monster by battle" })] },
  'Maiden of Macabre': some("Each time this card destroys an opponent's monster by battle", [effect("Each time this card destroys an opponent's monster by battle, place 1 Spell Counter on it.", [{ do: 'counter', n: 1, pick: SELF }], kill)]),
  'Mighty Warrior': { effects: [effect("If this card destroys an opponent's monster by battle: Inflict damage to your opponent equal to half the destroyed monster's original ATK.", [
    choose(killed), lp('opponent', 0, { equalTo: 'atk', half: true, sign: -1 })], kill)] },
  'Neos Force': some('When it destroys a monster by battle', [effect('When it destroys a monster by battle and sends it to the Graveyard: Inflict damage to your opponent equal to the original ATK of the destroyed monster in the Graveyard.', [
    choose(killed), lp('opponent', 0, { equalTo: 'atk', sign: -1 })], { from: ['spelltraps'], whenText: 'when the equipped monster destroys a monster by battle and sends it to the Graveyard' })]),
  'Legendary Black Belt': some("When the equipped monster destroys your opponent's monster by battle", [effect("When the equipped monster destroys your opponent's monster by battle and sends it to the Graveyard, inflict damage to your opponent equal to the DEF of the destroyed monster.", [
    choose(killed), lp('opponent', 0, { equalTo: 'def', sign: -1 })], { from: ['spelltraps'], whenText: "when the equipped monster destroys your opponent's monster by battle and sends it to the Graveyard" })]),

  // ---- protected for a turn, or while another card is face-up ----
  'Aegis of the Ocean Dragon Lord': { effects: [spell('Until the End Phase, face-up Level 3 or lower WATER monsters you control cannot be destroyed by battle or by card effects.', [protect(all('monsters', 'mine', { ...UP, attribute: 'WATER', levelMax: 3 }), true, true)])] },
  'Utopian Aura': { effects: [spell('Detach 1 Xyz Material from a monster you control; the face-up Xyz Monsters you currently control cannot be destroyed by card effects until the End Phase.', [
    { do: 'detach', n: 1, cost: true, pick: pick('monsters', 'mine', { ...UP, frame: 'xyz', hasMaterial: true }) }, protect(all('monsters', 'mine', { ...UP, frame: 'xyz' }), false, true)])] },
  'Defensive Tactics': { effects: [spell('If you control a face-up "Gladiator Beast" monster: For the rest of this turn, monsters you control cannot be destroyed by battle, and any Battle Damage you take is reduced to 0. Then put this card on the bottom of your Deck.', [
    safe, unhurt, move({ ...SELF, from: ['spelltraps'] }, 'deck', { bottom: true })], { ownNeeds: { control: { named: 'Gladiator Beast' } } })] },
  'Zero Gardna': { effects: [effect("During either player's turn: You can Tribute this card; monsters you control cannot be destroyed by battle, and you take no Battle Damage, during this turn.", [move(SELF, 'graveyard', { cost: true, tribute: true }), safe, unhurt])] },
  'Bujingi Hare': { effects: [effect('During either player\'s turn: You can banish this card from your Graveyard, then target 1 Beast-Warrior-Type "Bujin" monster you control; once during this turn, it cannot be destroyed by battle or by card effects.', [
    move(MINE_GY, 'banished', { cost: true }), { do: 'mark', pick: target('mine', { named: 'Bujin', race: 'Beast-Warrior' }), set: { protectedOnce: 'turn' }, say: 'Target 1 Beast-Warrior "Bujin" monster you control: once this turn, it can\'t be destroyed' }], { from: ['graveyard'], ...hard() })] },
  "Diamond Core of Koa'ki Meiru": some('You can banish this card from your Graveyard', [effect('You can banish this card from your Graveyard; for the rest of this turn, "Koa\'ki Meiru" monsters you control cannot be destroyed.', [
    move(MINE_GY, 'banished', { cost: true }), protect(all('monsters', 'mine', { ...UP, named: "Koa'ki Meiru" }), true, true)], { from: ['graveyard'] })]),
  'Impenetrable Attack': { effects: [spell('During the Battle Phase: Target 1 monster on the field; it cannot be destroyed by battle or by card effects during this Battle Phase.', [{ do: 'protect', pick: pick('monsters', 'either', M, { target: true }), battle: true, effects: true, battlePhase: true, anyFace: true }], { choice: 'wall', turnNeeds: { phase: 'battle' } }),
    spell('During the Battle Phase: You take no battle damage during this Battle Phase.', [unhurt], { choice: 'wall', turnNeeds: { phase: 'battle' } })] },
  'Number 66: Master Key Beetle': some('Once per turn: You can detach 1 Xyz Material from this card', [effect('Once per turn: You can detach 1 Xyz Material from this card, then target 1 card you control, except this card; while this card is face-up on the field, that card cannot be destroyed by card effects.', [
    detach(), { do: 'mark', pick: pick(FIELD, 'mine', { ...CARD, faceUp: true }, { target: true, notSelf: true }), set: { keyedBy: 'self' }, say: "Target 1 other card you control: card effects can't destroy it while this card is face-up" }], once())]),
  'Safe Zone': { effects: [spell("Target 1 face-up Attack Position monster on the field; it cannot be destroyed by battle or your opponent's card effects, your opponent cannot target it with card effects, also it cannot attack your opponent directly.", [
    choose(target('either', { attackPosition: true }), { tie: true })])] },
  'Ninjitsu Art of Decoy': { effects: [spell('Target 1 face-up "Ninja" monster you control; it cannot be destroyed by battle.', [choose(target('mine', { named: 'Ninja' }), { tie: true })])] },
  'Escape from the Dark Dimension': { effects: [spell('Target 1 of your banished DARK monsters; Special Summon that target. When this card leaves the field, destroy that target, and if you do, banish it. When that target is destroyed, destroy this card.', [
    summon(pick('banished', 'mine', { ...M, attribute: 'DARK' }, { target: true }), null, { bond: true })])] },
  'Release from Stone': { effects: [spell('Select 1 of your removed from play Rock-Type monsters, and Special Summon it. When this card is removed from the field, destroy that monster. When that monster is destroyed, destroy this card.', [
    summon(pick('banished', 'mine', { ...M, race: 'Rock' }, { target: true }), null, { bond: true })])] },
  'Life Stream Dragon': some('When this card is Synchro Summoned: You can make your LP become 4000', [effect('When this card is Synchro Summoned: You can make your LP become 4000.', [lp('me', 0, { become: 4000, say: 'Your LP become 4000' })], { trigger: 'summoned', how: 'synchro' })]),
};
