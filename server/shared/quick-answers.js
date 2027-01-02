// Effects used "when a card or effect is activated ..." that do something of their own instead of
// negating it (Maiden with Eyes of Blue, Evilswarm Thunderbird, Inmato): from the field, the hand or a Set
// card. They are links of the Chain like any other, carried out by their player's screen.
//
// Some wait for what the activation targets. That is known only once its player has picked the targets,
// so they are asked about then (pending.aimed), and only when one of them could be used:
//   aimed: [{ key, zone, board }]   the cards it targets; aimedHand: it returns them to the hand
import { matchesFilter } from './card-actions.js';

const bare = (t) => String(t || '').trim().replace(/^(?:if|when)\s+/i, '').replace(/\s+/g, ' ').replace(/\s*[,.]?$/, '');
const atSelf = (p, x) => p.aimed.some((a) => a.key === x.key);
// The cards on my field it targets, as the cards they are: x.cards has them by key.
const at = (p, x, zone, test) => p.aimed.filter((a) => a.zone === zone).map((a) => ({ a, c: x.cardOf(a) })).filter(({ a, c }) => c && test(c, a));
const WORDS = [
  // Known as it's activated.
  [/^(?:your opponent activates a card or effect|a card or effect is activated)$/i, { test: () => true }],
  [/^a card or effect is activated on the field$/i, { test: (p) => ['monsters', 'spelltraps'].includes(p.zone) }],
  [/^a monster effect is activated on your opponent's field$/i, { test: (p) => p.kind === 'monster' && p.zone === 'monsters' }],
  // Known once it has its targets.
  [/^an opponent's monster effect targets this card$/i, { aimed: true, test: (p, x) => p.kind === 'monster' && atSelf(p, x) }],
  [/^(?:this card is targeted by an opponent's card effect|this face-up card is targeted by a Spell, Trap or card effect|a card or effect is activated that targets this card)$/i, { aimed: true, test: atSelf }],
  [/^your opponent activates a Spell or Trap Card that targets another Plant monster$/i, { aimed: true, test: (p, x) => p.kind !== 'monster' && at(p, x, 'monsters', (c, a) => !c.set && c.race === 'Plant' && a.key !== x.key).length > 0 }],
  [/^your opponent targets exactly 1 LIGHT Beast-Warrior monster you control, and no other cards, with a card effect$/i, { aimed: true, only: true, test: (p, x) => p.aimed.length === 1 && at(p, x, 'monsters', (c, a) => a.board === x.board && !c.set && matchesFilter(c, { kind: 'monster', attribute: 'LIGHT', race: 'Beast-Warrior' })).length === 1 }],
  [/^your opponent activates a card or effect that targets an "Amazoness" monster$/i, { aimed: true, only: true, test: (p, x) => at(p, x, 'monsters', (c, a) => a.board === x.board && !c.set && matchesFilter(c, { kind: 'monster', named: 'Amazoness' })).length > 0 }],
  [/^your opponent activates a card that targets a monster in the Graveyard$/i, { aimed: true, test: (p, x) => at(p, x, 'graveyard', (c) => /Monster/.test(c.type || '')).length > 0 }],
  [/^an effect is activated that would return this card to the hand$/i, { aimed: true, test: (p, x) => !!p.aimedHand && atSelf(p, x) }],
];
// What an effect waits for, or null: { test(pending, x), aimed?, only? }. only: it is about the targeted
// card, so its first step can take no other.
export function answerOf(effect) {
  if (!effect || !effect.whenText) return null;
  const t = bare(effect.whenText);
  const hit = WORDS.find(([re]) => re.test(t));
  return hit ? hit[1] : null;
}
// The effect as it's carried out from its link: one about the targeted monster takes that one.
export function aimedEffect(effect, aimed) {
  const a = answerOf(effect);
  if (!a || !a.only || !Array.isArray(aimed) || !aimed.length) return effect;
  const ids = aimed.map((x) => x.key);
  return { ...effect, steps: effect.steps.map((st, i) => (i || !st.pick ? st : { ...st, pick: { ...st.pick, filter: { ...st.pick.filter, ids } } })) };
}
