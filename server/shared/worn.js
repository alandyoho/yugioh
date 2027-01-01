// A monster equipped to another monster (Sea Lancer's frogs, Relinquished, a Union Monster) is in the
// Spell & Trap Zone as an Equip Spell Card: its own monster effects don't apply there. Only what its
// text says about being equipped does ("The equipped monster gains 500 ATK").
//
//   isWorn(card, row)   whether this card of that row ('m1' | 'st') is such a monster
//   asWorn(card, row)   the card as the field's lasting rules should read it: a worn monster with only
//                       the sentences about equipping, any other card as it is
export const isWorn = (card, row) => row === 'st' && !!card && !card.set && /Monster/.test(card.type || '')
  && !!(card.equippedTo || card.equipMonster || card.unionEquip);

const memo = new Map();
function equipText(desc) {
  const text = String(desc || '');
  if (!memo.has(text)) {
    let kept = false;
    // "... equip this monster to that target. It gains 1200 ATK.": the sentence after it counts too.
    memo.set(text, text.split(/(?<=\.\)?)\s+|\r?\n/).filter((s) => { kept = /equip/i.test(s) || (kept && /^(?:It|That target|That monster)\b/.test(s)); return kept; }).join(' '));
  }
  return memo.get(text);
}
export const asWorn = (card, row) => (isWorn(card, row) ? { ...card, desc: equipText(card.desc) } : card);
