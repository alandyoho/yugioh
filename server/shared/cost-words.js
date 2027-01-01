// Costs and effects told apart by where they stand in the card's text: what comes before the ";" is
// paid when the card is activated (and stays paid if it's negated); what comes after it happens as the
// effect. A card discarded by an effect is "discarded by a card effect" (the Dark World monsters),
// which a cost isn't. The readers mark every "discard 1 card" as a cost; these are the other ones.

// Effects, not costs. then: the next step only happens if this one did ("and if you do", "then").
// needs: what has to be in your hand to use it at all.
const M = { kind: 'monster' };
const EFFECTS = {
  'Brron, Mad King of Dark World': {},
  'Bujin Hirume': {},
  'The Gates of Dark World': { then: true, needs: { ...M, race: 'Fiend' } },
  'Dragunity Knight - Gae Dearg': {},
  'Fire Formation - Yoko': { needs: { ...M, race: 'Beast-Warrior' } },
  'Evilswarm Bahamut': { needs: { ...M, named: 'lswarm' } },
  'The Cheerful Coffin': {},
  'Dark Smog': { needs: { ...M, race: 'Fiend' } },
  'Spiral Spear Strike': {},
  'The Fabled Nozoochee': { needs: { ...M, named: 'Fabled' }, min: 2, notSelf: true }, // (itself and another)
  'Transforming Sphere': { then: true, needs: { kind: 'card' } },
  'Graceful Charity': {},
  Fine: {},
  'Full Salvo': {},
  'Dark World Lightning': {},
  'Trance Archfiend': { needs: { ...M, race: 'Fiend' } },
};
// "Target 1 ... you control; Tribute it, and if you do, ...".
const TRIBUTES = ['Order to Charge', 'Order to Smash', 'Summoner of Illusions'];
// Costs nothing marked: how many of the effect's first steps are paid (and which effect, by its text).
const PAID = {
  'Cyber Valley': [1, /targeted for an attack/i],
  'Wonder Wand': [2],
  'Rainbow Neos': [1, /top card of your Deck/i],
  Shutendoji: [1, /Banish 2 Zombie/i],
  'The First Monarch': [1, /discard 1 card/i],
  ...Object.fromEntries(['Onomatopaira', 'Laval Blaster', 'Lightsworn Barrier', 'Gadget Hauler', 'Armageddon Designator', 'Maniacal Servant', 'Dimensional Alchemist',
    "Battlin' Boxing Spirits", 'Card Blocker', 'Fabled Raven', 'Hidden Armory', 'Blackfeather Darkrage Dragon', 'Single Purchase', 'Tricky Spell 4', 'NEX', 'Lady Assailant of Flames',
    'Celestia, Lightsworn Angel', 'Charge of the Light Brigade', 'Battle Tuned', 'Card Rotator'].map((n) => [n, [1]])),
};
const has = (o, name) => Object.prototype.hasOwnProperty.call(o, name);
const fromHand = (s) => s.do === 'move' && s.to === 'graveyard' && s.cost && s.pick && s.pick.side === 'mine' && !s.pick.self && (s.pick.from || []).join() === 'hand';

export function costWords(card, e) {
  const name = card && card.name;
  if (has(PAID, name)) {
    const [n, which] = PAID[name];
    const first = e.steps.slice(0, n);
    const pays = (s) => s.do === 'mill' || (s.do === 'move' && ['graveyard', 'banished'].includes(s.to));
    if ((which && !which.test(e.text || '')) || !first.every(pays) || first.every((s) => s.cost)) return e;
    return { ...e, steps: e.steps.map((s, i) => (i < n ? { ...s, cost: true } : s)) };
  }
  const tribute = TRIBUTES.includes(name);
  if (!tribute && !has(EFFECTS, name)) return e;
  const at = e.steps.findIndex((s) => (tribute ? s.do === 'move' && s.cost && s.tribute : fromHand(s)));
  if (at < 0) return e;
  const how = tribute ? { then: true } : EFFECTS[name];
  const steps = e.steps.map((s, i) => {
    if (i === at) { const { cost, ...rest } = s; return { ...rest, ...(tribute ? {} : s.sends ? {} : { discard: true }), pick: { ...s.pick, ...(how.notSelf ? { notSelf: true } : {}), ...(tribute && name !== 'Summoner of Illusions' ? { target: true } : {}) } }; }
    return i === at + 1 && how.then ? { ...s, ifDone: true } : s;
  });
  return { ...e, steps, ...(how.needs ? { boardNeeds: [...(e.boardNeeds || []), { pile: 'hand', min: how.min || 1, filter: how.needs }] } : {}) };
}
