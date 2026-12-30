// Effects an Xyz Monster gains from the monsters it was Xyz Summoned with ("An Xyz Monster that was
// Summoned using this card as Xyz Material gains this effect"). They are the Xyz Monster's own effects:
//   grantedOnSummon(xyz)     those used when it's Xyz Summoned (triggers.js offers them)
//   grantedPiercing(xyz)     the material that gives it piercing damage, or null (lasting-rules.js)
//   isGrantSentence(card, s) for the coverage report
// The materials still attached decide it: it is Xyz Summoned with all of them on.
import { matchesFilter } from './card-actions.js';

const stats = (atk) => ({ do: 'stats', self: true, atk, def: 0, until: null });
const pick = (from, side, filter) => ({ from: [from], side, filter: { kind: 'monster', ...filter }, n: 1, all: false, upTo: false, target: true });
const effect = (text, steps) => ({ text, steps, note: null, from: ['monsters'], trigger: 'summoned', how: 'xyz' });
const GRANTS = {
  'Express Train Trolley Olley': { effect: effect('If it is Xyz Summoned: It gains 800 ATK.', [stats(800)]) },
  'Heroic Challenger - Extra Sword': { effect: effect('When it is Xyz Summoned: It gains 1000 ATK.', [stats(1000)]) },
  // Only with "Gagaga" monsters.
  'Gagaga Girl': { only: 'Gagaga', effect: effect('When it is Xyz Summoned: You can target 1 Special Summoned monster your opponent controls; its ATK becomes 0.', [
    { do: 'stats', pick: pick('monsters', 'theirs', { faceUp: true, specialSummoned: true }), atk: 0, def: 0, until: null, set: { atk: 0 } }]) },
  'Hazy Flame Hydra': { effect: effect('When it is Xyz Summoned: You can target 1 "Hazy Flame" monster in your Graveyard; attach that target to this card as an Xyz Material.', [
    { do: 'attach', pick: pick('graveyard', 'mine', { named: 'Hazy Flame' }) }]) },
  'Star Drawing': { effect: effect('If it is Xyz Summoned: Draw 1 card.', [{ do: 'draw', n: 1 }]) },
  Bachibachibachi: { piercing: true },
};
const of = (name) => (Object.prototype.hasOwnProperty.call(GRANTS, name) ? GRANTS[name] : null);
const given = (xyz) => {
  const all = ((xyz && xyz.xyzMaterials) || []).filter(Boolean);
  return all.map((m) => ({ by: m.name, grant: of(m.name) })).filter((x) => x.grant && (!x.grant.only || all.every((m) => matchesFilter(m, { named: x.grant.only }))));
};
export const grantedOnSummon = (xyz) => given(xyz).filter((x) => x.grant.effect).map((x) => ({ by: x.by, effect: x.grant.effect }));
export function grantedPiercing(xyz) {
  if (!xyz || xyz.negated) return null;
  const x = given(xyz).find((y) => y.grant.piercing);
  return x ? x.by : null;
}
export const isGrantSentence = (card, s) => !!(card && of(card.name)) && (/^An Xyz Monster that was Summoned using .* gains this effect/i.test(s)
  || /^● (?:(?:When|If) it is Xyz Summoned: |If this card attacks a Defense Position monster)/i.test(s));
