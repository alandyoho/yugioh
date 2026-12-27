// Handlers written with the Round 2 rules (Trap monsters, Xyz on Xyz). Keyed by exact name.
export default {
  'Zoma the Spirit': {
    // "If this card Summoned this way is destroyed by battle": it's a monster only when Summoned
    // this way, so "this card" is the same card.
    text: 'Special Summon this card in Defense Position as an Effect Monster (Zombie/DARK/Level 4/ATK 1800/DEF 500). (This card is also still a Trap.) If this card is destroyed by battle: Inflict damage to your opponent equal to the ATK of the monster that destroyed it.',
    type: 'Trap Card',
  },
};
