// The Djinns of Rituals: "When you Ritual Summon a monster, you can banish this card from your Graveyard
// as 1 of the monsters required for the Ritual Summon", and what the monster Summoned with one gains.
// The Ritual Monster keeps their names while it's on the field (card.ritualWith, set by the Ritual Summon):
//   Releaser        the other player can't Special Summon (top-rules.js)
//   Disserere       it's unaffected by Trap effects (restrictions.js isUnaffected)
//   Cursenchanter   Synchro Monsters' effects are negated (lockdown.js)
//   Presider, Prognosticator   effects when it destroys a monster or inflicts damage (triggeredEffects)
const name = (x) => `Djinn ${x} of Rituals`;
export const RELEASER = name('Releaser');
export const PRESIDER = name('Presider');
export const DISSERERE = name('Disserere');
export const PROGNOSTICATOR = name('Prognosticator');
export const CURSENCHANTER = name('Cursenchanter');
export const DJINNS = [RELEASER, PRESIDER, DISSERERE, PROGNOSTICATOR, CURSENCHANTER];

export const isDjinn = (card) => !!card && DJINNS.includes(card.name);
// The Djinns in a graveyard that can be banished for a Ritual Summon: [{ card, index }].
export const djinnsIn = (graveyard) => (graveyard || []).map((card, index) => ({ card, index })).filter((x) => isDjinn(x.card));
// What the Ritual Monster remembers of the cards used for it: { ritualWith } or nothing.
export const ritualWith = (cards) => { const names = [...new Set((cards || []).filter(isDjinn).map((c) => c.name))]; return names.length ? { ritualWith: names } : {}; };
export const madeWithDjinn = (card, djinn) => !!(card && card.exists && !card.set && (card.ritualWith || []).includes(djinn));

const granted = (by, text, steps, trigger) => ({ by, trigger, effect: { text, steps, note: null, from: ['monsters'], trigger, noResponse: true } });
const GRANTED = [
  granted(PRESIDER, `When it destroys a monster by battle: Draw 1 card (${PRESIDER}).`, [{ do: 'draw', n: 1 }], 'battleKill'),
  granted(PROGNOSTICATOR, `When it inflicts battle damage to your opponent: They discard 1 card (${PROGNOSTICATOR}).`, [
    { do: 'move', pick: { from: ['hand'], side: 'theirs', filter: { kind: 'card' }, n: 1, all: false, upTo: false, theirChoice: true }, to: 'graveyard', discard: true }], 'battleDamage'),
];
export const ritualGrants = (card, trigger) => GRANTED.filter((g) => g.trigger === trigger && madeWithDjinn(card, g.by)).map((g) => g.effect);
export const isDjinnSentence = (card, s) => isDjinn(card) && /^When you Ritual Summon a monster, you can banish this card|Ritual Summon(?:s|ed)? using this card/i.test(s);
