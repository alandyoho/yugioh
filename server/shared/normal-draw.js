// "... instead of conducting your normal draw": what a player may do in their Draw Phase in place of
// drawing (the duel screen asks, before the draw).
//   drawChoices(board)   [{ card, zone, index, kind, label, ... }]
//     back       that card goes from your graveyard to your hand (card: the one that says so)
//     fetch      1 card named `name` goes from your graveyard to your hand (index: where it is)
//     search     1 `named` card of your Deck goes to your hand, your choice
//     pick       1 card of your Deck that fits `filter` goes to your hand, your choice
//     random     you choose `n` `named` cards of your Deck, and 1 of them at random goes to your hand
//     revive     the card is Special Summoned from your graveyard, and banished when it leaves the field
//     two        2 cards instead of 1
//     excavate   the top card of your Deck: a `race` monster goes to the graveyard, anything else to your hand
const cardIn = (slot) => (slot && slot.card ? slot.card : slot);
const here = (c) => !!(c && c.exists);
const BACK = ["Iron Core of Koa'ki Meiru", 'Magical Blast', 'Spirit Burner', 'Meteor Flare'];
const UP = {
  'Skull Flame': (c, b) => { const index = (b.graveyard || []).findIndex((g) => g && g.name === 'Burning Skull Head'); return index >= 0 ? { kind: 'fetch', name: 'Burning Skull Head', index, label: 'Add "Burning Skull Head" from your graveyard' } : null; },
  "Flying Saucer Muusik'i": () => ({ kind: 'search', named: 'Alien', label: 'Add 1 "Alien" card from your Deck' }),
  'Malefic World': () => ({ kind: 'random', named: 'Malefic', n: 3, label: 'Choose 3 "Malefic" cards from your Deck; 1 at random goes to your hand' }),
  'Mystical Cards of Light': (c, b) => ((b.st || []).map(cardIn).filter((x) => here(x) && !x.set && x.name === c.name).length > 1 ? { kind: 'two', label: 'Draw 2 cards instead of 1' } : null),
  'Freed the Matchless General': () => ({ kind: 'pick', filter: { kind: 'monster', race: 'Warrior', levelMax: 4 }, what: 'Level 4 or lower Warrior monster', label: 'Add 1 Level 4 or lower Warrior monster from your Deck' }),
  'Dark General Freed': () => ({ kind: 'pick', filter: { kind: 'monster', attribute: 'DARK', level: 4 }, what: 'Level 4 DARK monster', label: 'Add 1 Level 4 DARK monster from your Deck' }),
  'Sylvan Waterslide': () => ({ kind: 'excavate', race: 'Plant', label: 'Excavate the top card of your Deck' }),
};
const own = (table, name) => (Object.prototype.hasOwnProperty.call(table, name) ? table[name] : null);
export function drawChoices(board) {
  const b = board || {}, out = [];
  const m1 = (b.m1 || []).map(cardIn), st = (b.st || []).map(cardIn);
  for (const [zone, row] of [['monsters', m1], ['spelltraps', st]]) row.forEach((card) => {
    const rule = here(card) && !card.set && !card.negated && own(UP, card.name);
    const got = rule && rule(card, b);
    if (got && !(got.kind === 'two' && out.some((o) => o.kind === 'two'))) out.push({ card, zone, ...got });
  });
  (b.graveyard || []).forEach((card, index) => {
    if (!card) return;
    if (BACK.includes(card.name)) out.push({ card, zone: 'graveyard', index, kind: 'back', label: `Add ${card.name} from your graveyard` });
    if (card.name === 'Flame Tiger' && !m1.some(here)) out.push({ card, zone: 'graveyard', index, kind: 'revive', label: 'Special Summon Flame Tiger from your graveyard' });
  });
  return out;
}

// For the coverage report: the sentences drawChoices carries out.
const COVERS = {
  'Mystical Cards of Light': [/^During your Draw Phase, if you control another "Mystical Cards of Light"/i],
  'Spirit Burner': [/^If this card is in the Graveyard, you can add it to your hand instead/i],
  'Meteor Flare': [/^If this card is in the Graveyard, you can add it to your hand instead/i],
  'Skull Flame': [/^You can add 1 "Burning Skull Head" from your Graveyard to your hand instead/i],
  "Flying Saucer Muusik'i": [/^While this card is face-up on the field, you can select and add 1 "Alien" card/i],
  'Malefic World': [/^While this card is face-up on the field, you can activate this effect instead/i, /^Choose 3 "Malefic" cards/i, /^Shuffle the rest back/i],
  'Flame Tiger': [/^During your Draw Phase, if this card is in your Graveyard and you control no monsters/i],
  'Freed the Matchless General': [/^During your Draw Phase, instead of conducting your normal draw/i, /^This card must be face-up on the field to activate/i],
  'Dark General Freed': [/^During your Draw Phase, instead of conducting your normal draw/i, /^This card must be face-up on the field to activate/i],
  'Sylvan Waterslide': [/^During your Draw Phase, instead of conducting your normal draw/i, /^Otherwise, add it to your hand/i],
};
export const isDrawSentence = (card, sentence) => (own(COVERS, card && card.name) || []).some((re) => re.test(String(sentence || '').trim()));
