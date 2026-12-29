// Cards that depend on their place in the Chain (Chain Strike, Accumulated Fortune, Chain Healing).
// A Chain is duel.pendingActivation: its top link, with the links below in .chain (activation-responses.js).
const MIN = /Activate (?:this card )?(?:only )?as Chain Link (\d+) or higher/i;
const UNIQUE = /You cannot activate this card if multiple (?:cards\/effects|cards) with the same name/i;
// Those sentences, taken out of the text before its effect is read (old-wordings.js).
export const CHAIN_SENTENCES = [
  [/\bActivate (?:this card )?(?:only )?as Chain Link \d+ or higher(?:\.\s*|[;:]\s*)([A-Za-z])/i, (all, c) => c.toUpperCase()],
  [/\s*You cannot activate this card if multiple (?:cards\/effects|cards) with the same name[^.]*\./i, () => ''],
];
export const chainMin = (card) => { const m = String((card && card.desc) || '').match(MIN); return m ? Number(m[1]) : 1; };
export const linksOf = (pending) => (pending ? [...(pending.chain || []), pending] : []);
// Why it can't be added to this Chain (pending: null outside of one), or null.
export function chainProblem(card, pending) {
  const links = linksOf(pending), min = chainMin(card);
  if (links.length + 1 < min) return `${card.name} can only be activated as Chain Link ${min} or higher.`;
  if (UNIQUE.test(String(card.desc || ''))) {
    const names = [...links.map((l) => l.response || l.name), card.name];
    if (new Set(names).size < names.length) return `${card.name} can't be activated: 2 or more cards with the same name are in this Chain.`;
  }
  return null;
}
// The effect as this link of the Chain: damage times the link (step.chainTimes), and only the steps for
// it (step.ifLink: [from, to]).
export function atLink(effect, link) {
  if (!effect || !effect.steps.some((s) => s.ifLink || s.chainTimes)) return effect;
  return { ...effect, steps: effect.steps.filter((s) => !s.ifLink || (link >= s.ifLink[0] && link <= s.ifLink[1]))
    .map((s) => { if (!s.chainTimes) return s; const { chainTimes, ...rest } = s; return { ...rest, amount: chainTimes * link }; }) };
}
