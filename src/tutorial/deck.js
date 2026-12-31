// The sums behind the Deck Building lessons. An opening hand is 5 cards.
const choose = (n, k) => { let ways = 1; for (let i = 0; i < k; i += 1) ways *= (n - i) / (i + 1); return ways; };
const HAND = 5;

// How often an opening hand has at least one of `copies` cards, in a Deck of `size`.
export const oddsOf = (copies, size = 40) => 1 - choose(size - copies, HAND) / choose(size, HAND);
// How often it has both a monster and a Spell or Trap, in a 40-card Deck.
export const mixOdds = (monsters) => 1 - (choose(40 - monsters, HAND) + choose(monsters, HAND)) / choose(40, HAND);

const MONSTERS = ['raider', 'gemini', 'ox', 'celtic', 'doll', 'soldier', 'elf', 'skull'];
const OTHERS = ['fissure', 'typhoon', 'armor', 'hole', 'rush', 'nuzzler', 'smashing', 'taker'];
// An opening hand from a Deck with that many monsters.
export function dealHand(monsters, random = Math.random) {
  const pools = [[...MONSTERS], [...OTHERS]], left = [monsters, 40 - monsters];
  return Array.from({ length: HAND }, () => {
    const which = random() * (left[0] + left[1]) < left[0] ? 0 : 1;
    left[which] -= 1;
    return pools[which].splice(Math.floor(random() * pools[which].length), 1)[0];
  });
}
