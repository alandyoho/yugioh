// What the app's readers make of every card, kept in test/fixtures/card-steps.jsonl (one line per
// card) so a change to a reader shows exactly which cards it changed.
//
// The card texts aren't kept: a sentence, or any phrase over LONG characters, is replaced by a short
// hash of itself, which still shows that it changed. `card` is a hash of the printed card, so a card whose text differs in
// a newer library is reported as that, not as a change in the reader.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseActions, fusionMaterials } from '../../shared/card-actions.js';
import { parseStatEffects, parseTemporaryBoosts, parseBattleEffects } from '../../shared/stats.js';
import { statRuleOf, battleRuleOf } from '../../shared/stat-rules.js';
import { rulesOf } from '../../shared/restrictions.js';
import { lastingRulesOf } from '../../shared/lasting-rules.js';
import { fieldRulesOf } from '../../shared/field-rules.js';
import { turnLocksOf } from '../../shared/turn-locks.js';
import { countdownOf } from '../../shared/countdowns.js';
import { upkeepOf } from '../../shared/upkeep.js';
import { counterRules, lpRules } from '../../shared/counters.js';
import { readActivationResponse, readSummonResponse } from '../../shared/negation-reader.js';

export const FILE = fileURLToPath(new URL('../fixtures/card-steps.jsonl', import.meta.url));

const READERS = {
  effects: (c) => parseActions(c).effects,
  left: (c) => parseActions(c).left,
  stats: parseStatEffects, boosts: parseTemporaryBoosts, battle: parseBattleEffects,
  statRule: statRuleOf, battleRule: battleRuleOf,
  rules: rulesOf, lasting: lastingRulesOf, field: fieldRulesOf, locks: turnLocksOf,
  countdown: countdownOf, upkeep: upkeepOf, counters: counterRules, lp: lpRules,
  answersActivation: readActivationResponse, answersSummon: readSummonResponse, fusion: (c) => (/Fusion/.test(c.type || '') ? fusionMaterials(c) : null),
};

const hash = (text) => crypto.createHash('sha256').update(String(text)).digest('hex').slice(0, 8);
const QUOTES = new Set(['text', 'note', 'whenText', 'sentence', 'desc']);
const LONG = 60;

// Plain data without card text. Nothing empty is kept.
function tidy(value, key) {
  if (value instanceof RegExp) return `/${hash(value.source + value.flags)}/`;
  if (typeof value === 'function') return `fn#${hash(value.toString())}`;
  if (typeof value === 'string') return value && (QUOTES.has(key) || value.length > LONG) ? `#${hash(value)}` : value;
  if (value instanceof Set) return tidy([...value], key);
  if (Array.isArray(value)) return value.map((v) => tidy(v, key));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, tidy(v, k)]));
  }
  return value;
}
const isEmpty = (v) => v == null || v === false || (typeof v === 'object' && Object.values(v).every(isEmpty));

export function readCard(card) {
  const out = {};
  for (const [name, read] of Object.entries(READERS)) {
    const value = tidy(read(card), name === 'left' ? 'text' : name);
    if (!isEmpty(value)) out[name] = value;
  }
  return out;
}
export const printed = (c) => hash(JSON.stringify([c.name, c.desc, c.type, c.race, c.attribute, c.level, c.atk, c.def]));

// Every card something is read from, in id order: { id, name, card, ...what was read }.
export function readAll(library) {
  return [...library].sort((a, b) => a.id - b.id)
    .map((c) => ({ id: c.id, name: c.name, card: printed(c), ...readCard(c) }))
    .filter((r) => Object.keys(r).length > 3);
}

export const load = () => fs.readFileSync(FILE, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
export const save = (rows) => fs.writeFileSync(FILE, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);

const show = (v) => { const s = v === undefined ? '(nothing)' : JSON.stringify(v); return s.length > 90 ? `${s.slice(0, 87)}...` : s; };
// Where two plain values differ: ["effects.0.steps.1.n: 1 -> 2", ...]
export function differences(a, b, path = '') {
  if (a === b) return [];
  const nested = a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b);
  if (!nested) return [`${path || 'value'}: ${show(a)} -> ${show(b)}`];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .flatMap((k) => differences(a[k], b[k], path ? `${path}.${k}` : k));
}

// The cards that read differently now: [{ id, name, reworded, changes }]. `reworded` means the card
// itself is printed differently in this library, so the readers aren't to blame.
export function compare(saved, now, library) {
  const before = new Map(saved.map((r) => [r.id, r]));
  const after = new Map(now.map((r) => [r.id, r]));
  const cards = new Map(library.map((c) => [c.id, c]));
  const out = [];
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    if (!cards.has(id)) continue; // not in this library
    const { card: was, ...a } = before.get(id) || {};
    const { card: is, ...b } = after.get(id) || {};
    const plain = ({ id: _, name: __, ...rest }) => rest;
    const changes = differences(plain(a), JSON.parse(JSON.stringify(plain(b))));
    if (changes.length) out.push({ id, name: cards.get(id).name, reworded: !!was && was !== printed(cards.get(id)), changes });
  }
  return out;
}

export function report(changed, limit = 40) {
  const lines = changed.slice(0, limit).map((c) => `  ${c.name} (${c.id})${c.reworded ? ' [the card text changed]' : ''}\n${c.changes.slice(0, 6).map((x) => `      ${x}`).join('\n')}${c.changes.length > 6 ? `\n      and ${c.changes.length - 6} more` : ''}`);
  return `${changed.length} card${changed.length === 1 ? '' : 's'} read differently:\n${lines.join('\n')}${changed.length > limit ? `\n  and ${changed.length - limit} more cards` : ''}`;
}
