// Handlers for Spell and Trap Cards, batch 7 (see index.js). Written by a helper agent: only cards
// whose every unread sentence the reader can say the same way. Most of the group is left out
// (lasting rules, "same name as", "less ATK than that monster", "with different names" picks,
// "until the end of the Battle Phase", opponent-chooses discards, hand reveals and exchanges,
// activating a card from the Deck, Equip costs that send the equipped monster).
export default {
  Onomatopaira: {
    // "add up to 2 of these monsters ... (you cannot add 2 from the same category)": each choice is
    // one pair of different categories (6), or 1 monster alone (4, the "up to"). A monster in two
    // categories can be added for either. The once-per-turn activation is shared by all choices.
    text: 'You can only activate 1 "Onomatopaira" per turn. Send 1 card from your hand to the GY; apply 1 of these effects. ● Add 1 "Zubaba" monster from your Deck to your hand, then add 1 "Gagaga" monster from your Deck to your hand. ● Add 1 "Zubaba" monster from your Deck to your hand, then add 1 "Gogogo" monster from your Deck to your hand. ● Add 1 "Zubaba" monster from your Deck to your hand, then add 1 "Dododo" monster from your Deck to your hand. ● Add 1 "Gagaga" monster from your Deck to your hand, then add 1 "Gogogo" monster from your Deck to your hand. ● Add 1 "Gagaga" monster from your Deck to your hand, then add 1 "Dododo" monster from your Deck to your hand. ● Add 1 "Gogogo" monster from your Deck to your hand, then add 1 "Dododo" monster from your Deck to your hand. ● Add 1 "Zubaba" monster from your Deck to your hand. ● Add 1 "Gagaga" monster from your Deck to your hand. ● Add 1 "Gogogo" monster from your Deck to your hand. ● Add 1 "Dododo" monster from your Deck to your hand.',
  },
};
