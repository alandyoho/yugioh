// Attach Material (the card's menu): cards put under an Xyz Monster that is already on the field, for
// effects the app doesn't carry out itself. Only your own: your other face-up monsters, your hand and
// your graveyard. A Token can't be one.
import { applyStep, candidates } from './card-actions.js';
import { sameCopy } from './copies.js';
import { isXyzMonster } from './extra-summon.js';

const ATTACH = { do: "attach", pick: { from: ["monsters", "hand", "graveyard"], side: "mine", filter: { kind: "card" }, n: 1, all: false, upTo: true } };
const hostAt = (board, index, card) => { const z = board && board.m1 && board.m1[index], c = z && z.card ? z.card : z; return c && c.exists && !c.set && isXyzMonster(c) && sameCopy(c, card) ? c : null; };
export function attachOptions(board, index, card) {
  if (!hostAt(board, index, card)) return [];
  return candidates({ mine: board, theirs: {}, step: ATTACH, self: { side: "mine", zone: "monsters", index, card } })
    .filter((o) => !(o.zone === "monsters" && (o.index === index || o.card.set)) && !o.card.isToken);
}
// { mine, names } with the chosen cards attached, or null when one of them, or the Xyz Monster, isn't
// where it was any more.
export function attachMaterials(board, index, card, chosen, { me, opponent } = {}) {
  const now = attachOptions(board, index, card);
  const picks = chosen.map((c) => now.find((o) => sameCopy(o.card, c)));
  if (!picks.length || picks.some((p) => !p)) return null;
  const r = applyStep({ mine: board, theirs: {}, step: { ...ATTACH, pick: { ...ATTACH.pick, n: picks.length } }, picks, me, opponent, self: { side: "mine", zone: "monsters", index, card } });
  return r.moved === picks.length ? { mine: r.mine, names: picks.map((p) => p.card.name) } : null;
}
