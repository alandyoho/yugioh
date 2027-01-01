// Cards outside saved Decks that the audit of 1 January 2027 found: missing effects and split ones.
import { SELF, effect, move, pick, some, spell, stats, summon } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard';

export default {
  'Reptilianne Spawn': { effects: [spell('Banish 1 "Reptilianne" monster from your Graveyard; Special Summon 2 "Reptilianne Tokens".', [
    move(pick(GY, 'mine', { ...M, named: 'Reptilianne' }), 'banished', { cost: true }),
    { do: 'token', n: 2, side: 'mine', token: { name: 'Reptilianne Token', race: 'Reptile', attribute: 'EARTH', level: 1, atk: 0, def: 0 }, position: null }])] },
  'Nimble Sunfish': { effects: [effect('When this card is destroyed by battle and sent to the Graveyard: Send 1 Fish monster from your Deck to the Graveyard. Then, you can Special Summon 1 "Nimble Sunfish" from your Deck.', [
    move(pick('deck', 'mine', { ...M, race: 'Fish' }), GY), summon(pick('deck', 'mine', { ...M, names: ['Nimble Sunfish'] }), null, { optional: true })], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'battle' })] },
  'Stygian Sergeants': some("When this card destroys an opponent's monster by battle", [effect("When this card destroys an opponent's monster by battle and sends it to the Graveyard: You can have this card gain 800 ATK until the end of the Battle Phase, and it can make a second attack in a row.", [
    stats('self', 800, 0, 'battlePhase'), { do: 'attackTwice', pick: SELF }], { trigger: 'battleKill' })]),
  'Morphtronic Monitron': { effects: [spell('When a "Morphtronic" monster is Summoned: You can change it to face-up Defense Position.', [
    { do: 'position', pick: { battled: true, from: ['monsters'], side: 'either', filter: M, n: 1, all: false, upTo: false }, to: 'defense' }], { trigger: 'otherSummoned', watched: { how: ['normal', 'flip', 'special'], filter: { ...M, named: 'Morphtronic' } } })] },
};
