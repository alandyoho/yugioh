// Short ways to write a handler's effects and steps (batch12-top.js and later).
export const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// One or more sentences of the card (by how they start), carried out by these effects; the rest is
// read from its own text.
export const start = (s) => { const at = s.indexOf('('); return (at >= 20 ? s.slice(0, Math.min(at, 60)) : s.replace(/\s*\([^)]*\)/g, '').slice(0, 60)).replace(/\.$/, '').trim(); };
export const some = (samples, effects, text) => ({ keepText: true, replaces: true, sample: [].concat(samples)[0], covers: [].concat(samples).map((s) => new RegExp(`^(?:● )?${esc(start(s))}`, 'i')), ...(text ? { text } : {}), ...(effects ? { effects } : {}) });
// Sentences carried out somewhere else (a response, the draw): read here as no effect to use.
export const elsewhere = (...samples) => ({ ...some(samples, []), elsewhere: true });
export const SELF = { self: true, from: ['monsters'], side: 'mine', filter: {}, n: 1, all: false };
export const pick = (from, side, filter = {}, more = {}) => ({ from: [].concat(from), side, filter, n: 1, all: false, upTo: false, ...more });
export const target = (side, filter = {}, more = {}) => pick('monsters', side, { faceUp: true, kind: 'monster', ...filter }, { target: true, ...more });
export const all = (from, side, filter = {}, more = {}) => pick(from, side, filter, { all: true, ...more });
export const battled = (filter = { kind: 'monster' }) => ({ battled: true, from: ['monsters'], side: 'theirs', filter, n: 1, all: false, upTo: false });
export const move = (p, to, more = {}) => ({ do: 'move', pick: p, to, ...more });
export const summon = (p, position = null, more = {}) => move(p, 'field', { position, ...more });
export const destroy = (p, more = {}) => move(p, 'graveyard', { destroy: true, ...more });
export const stats = (p, atk, def, until = null, more = {}) => ({ do: 'stats', ...(p === 'self' ? { self: true } : { pick: p }), atk, def, until, ...more });
export const lp = (who, amount, more = {}) => ({ do: 'lp', who, amount, ...more });
export const detach = (n = 1) => ({ do: 'detach', n, cost: true });
export const effect = (text, steps, more = {}) => ({ text, steps, note: null, from: ['monsters'], ...more });
export const spell = (text, steps, more = {}) => effect(text, steps, { from: ['spelltraps'], ...more });
export const once = (index = 0, more = {}) => ({ limit: { per: 'turn', index, ...more } });
export const hard = (index = 0) => once(index, { hard: true });
export const DECLARED = '⟦declared⟧';
export const MANY = 60; // "any number of"
export const MOVED_N = 9; // as many as the step before moved (card-actions.js)

