// Counters (Spell Counters, Bushido Counters, Greed Counters...): how many a card on the field has
// is card.counters, a number (a card only ever uses one kind). This file reads what puts
// counters on cards by itself ("Each time a Spell Card is activated, place 1 Spell Counter on this
// card", "(max. 3)") and the server places them as the duel goes (applyCounterRule). Effects that
// place or remove counters themselves ("Place 1 Spell Counter on it", "remove 1 Spell Counter
// from this card") are card-actions.js steps.

import { sameCopy, copyKey, sameAttack } from './copies.js';
import { asWorn } from './worn.js';
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const on = (slot) => { const c = cardIn(slot); return c && c.exists ? c : null; };
const NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 };
const KIND = "([A-Z][\\w'-]*(?:[ -][A-Z][\\w'-]*)?) Counters?";

// The most counters a card can have ("(max. 3)"), or Infinity.
export function maxCounters(card) {
  const m = String((card && card.desc) || '').match(/\(max\.?\s*(\d+)\)/i);
  return m ? Number(m[1]) : Infinity;
}
// The kind of counter a card uses ("Spell"), from its text, or null.
export function counterKind(card) {
  const m = String((card && card.desc) || '').match(new RegExp(`\\b${KIND}`));
  return m && !/^Counter$/.test(m[1]) ? m[1] : null;
}
// The kind of the counters on this card now: one another card gave it (Ice Counters: card.counterOf,
// A-Counters: card.aCounter), or its own.
export const kindOn = (card) => (!card ? null : card.aCounter ? 'A' : card.counterOf || counterKind(card));
// Counters whose kind was never noted (placed before kinds were kept) count as any kind.
export const countersOf = (card, kind = null) => (card && (!kind || (kindOn(card) || kind) === kind) ? Number(card.counters) || 0 : 0);
// The card with these counters placed on it. Its kind is noted when it isn't the card's own.
export function withCounters(card, counters, kind = null) {
  const out = { ...card, counters };
  if (!kind || (Number(card.counters) || 0) > 0) return out;
  delete out.counterOf; delete out.aCounter;
  if (kind === 'A') out.aCounter = true;
  else if (counterKind(card) !== kind) out.counterOf = kind;
  return out;
}

// What puts counters on this card by itself: [{ on, by, named, n, kind }]
//   on: 'spell' (a Spell Card is activated), 'summon' (a monster is Summoned, or Set: rule.set),
//       'normalDraw' (its controller's normal draw), 'draw' (any draw), 'banish' (a monster is
//       banished), 'destroyed' (a face-up monster left the field for the GY), 'attack' (declared)
//   by: 'any' | 'opponent' | 'me' (whose card, move or draw it is, from the counter card's side)
//   named: an archetype or name the card's name must contain; race: its Type
const cache = new Map();
// Vennominaga, Number 88: "When 3 Hyper-Venom Counters are on this card, you win the Duel." The
// number of counters that wins, or null.
export function counterWinAt(card) {
  const m = String((card && card.desc) || '').match(/When (\d+) [\w'-]+(?: [\w'-]+)? Counters are on this card, you win the Duel/i);
  return m ? Number(m[1]) : null;
}

// Who wins by counters on this board pair: [usernames].
export function counterWinners(room) {
  const out = [];
  for (const [board, user] of [['hostBoard', room.host], ['guestBoard', room.opponent]]) {
    const b = room[board] || {};
    for (const row of ['m1', 'st']) for (const slot of b[row] || []) {
      const c = on(slot);
      const need = c && !c.set && counterWinAt(c);
      if (need && Number(c.counters || 0) >= need && !out.includes(user)) out.push(user);
    }
  }
  return out;
}

// [event, by, its words, with the name a card must have (or nothing) in the first group].
//   milled: Realm of Light; turned: Karakuri Anatomy; flipped: Worm Gulse; set: Worm Illidan;
//   graveBanished: Genex Ally Bellflame; crystal: Crystal Tree; battled: Spacegate
const ONCE_EACH = [
  ['milled', 'me', '(?:a|an) cards? (?:is|are) sent from your Deck to the (?:Graveyard|GY)()'],
  ['turned', 'any', '(?:a|an) (?:"([^"]+)" )?monster\'s battle position is changed'],
  ['flipped', 'any', 'a face-down Defense Position monster is flipped face-up()'],
  ['set', 'me', 'a card is Set on your side of the field()'],
  ['graveBanished', 'opponent', "(?:a|an) cards? in your opponent's (?:Graveyard|GY) is banished()"],
  ['crystal', 'any', "(?:a|an) \"([^\"]+)\" monsters? is placed in either player's Spell & Trap Zone"],
  ['battled', 'any', 'a monster your opponent controls attacks or is attacked()'],
];
export function counterRules(card) {
  const desc = String((card && card.desc) || '');
  if (!/counter/i.test(desc)) return [];
  const key = `${card.id}|${desc.length}`;
  if (cache.has(key)) return cache.get(key);
  const rules = [];
  const place = `(?:place|put) (\\d|an?|one|two) (?:${KIND}|(counters?)) on (?:this card|it)`;
  const kindOf = (m, i) => m[i] || '';
  const count = (x) => NUMBERS[String(x).toLowerCase()];
  for (const sentence of desc.split(/(?<=\.)\s+|\n+/)) {
    let m;
    const t = sentence.replace(/\(s\)/g, '').replace(/-Type\b/g, '');
    // Legendary Flame Lord: "Each time you or your opponent activates 1 Spell Card, put 1 Spell Counter on this card."
    if ((m = t.match(new RegExp(`^Each time (?:a|an|your opponent activates (?:a|1)|you activate (?:a|1)|you or your opponent activates (?:a|1)) (?:"([^"]+)" )?Spell Card(?: is activated)?(?: by your opponent)?, (?:immediately after it resolves, )?${place}`, 'i')))) {
      const by = /your opponent activates|by your opponent/i.test(t) ? 'opponent' : /you activate/i.test(t) ? 'me' : 'any';
      rules.push({ on: 'spell', by, named: m[1] || null, n: count(m[2]), kind: kindOf(m, 3) });
    } else if ((m = t.match(new RegExp(`^Each time (?:a|an) (?:face-up )?(?:"([^"]+)" )?([A-Z][a-z]+(?: [A-Z][a-z]+)? )?monsters? (?:is|are) (Normal or Special|Normal|Special)? ?Summoned(?: or Set|\\/Set)?, ${place}`, 'i')))) {
      const how = (m[3] || 'any').toLowerCase();
      rules.push({ on: 'summon', by: 'any', named: m[1] || null, race: m[2] ? m[2].trim() : null, how, set: /or Set|\/Set/i.test(t), n: count(m[4]), kind: kindOf(m, 5) });
    } else if ((m = t.match(/^Place (\d+|a) Counters? on this card each time a monster is Special Summoned from either player's Deck/i))) {
      rules.push({ on: 'summon', by: 'any', how: 'special', from: 'deck', n: count(m[1]), kind: null });
    } else if ((m = t.match(new RegExp(`^Each time your opponent (Normal|Special) Summons a monster, ${place}`, 'i')))) {
      rules.push({ on: 'summon', by: 'opponent', how: m[1].toLowerCase(), n: count(m[2]), kind: kindOf(m, 3) });
    } else if ((m = t.match(new RegExp(`^Each time you draw a card for your normal draw(?: in your Draw Phase)?, ${place}`, 'i')))) {
      rules.push({ on: 'normalDraw', by: 'me', n: count(m[1]), kind: kindOf(m, 2) });
    } else if ((m = t.match(new RegExp(`^Each time (you|your opponent) draws? a card, ${place}`, 'i')))) {
      rules.push({ on: 'draw', by: /opponent/i.test(m[1]) ? 'opponent' : 'me', n: count(m[2]), kind: kindOf(m, 3) });
    } else if ((m = t.match(new RegExp(`^Each time (?:a|an) monsters? (?:is|are) banished, ${place}`, 'i')))) {
      rules.push({ on: 'banish', by: 'any', n: count(m[1]), kind: kindOf(m, 2) });
    } else if ((m = t.match(new RegExp(`^Each time (?:a|an) (?:face-up )?(?:"([^"]+)" )?([A-Z][a-z]+(?: [A-Z][a-z]+)? )?monsters? (?:on the field|(you control))? ?(?:is|are) destroyed(?: by battle or card effect)?, ${place}`, 'i')))) {
      rules.push({ on: 'destroyed', by: m[3] ? 'me' : 'any', named: m[1] || null, race: m[2] ? m[2].trim() : null, n: count(m[4]), kind: kindOf(m, 5) });
    } else if ((m = t.match(new RegExp(`^Each time (?:a|an) monsters? you control (?:is|are) sent to the (?:GY|Graveyard), ${place}`, 'i')))) {
      rules.push({ on: 'destroyed', by: 'me', anyWay: true, n: count(m[1]), kind: kindOf(m, 2) });
    } else if ((m = t.match(new RegExp(`^Each time (?:a|an) monster you control declares an attack, ${place}`, 'i')))) {
      rules.push({ on: 'attack', by: 'me', n: count(m[1]), kind: kindOf(m, 2) });
    } else {
      // Things that happen once however many cards are involved.
      for (const [on, by, words] of ONCE_EACH) {
        if ((m = t.match(new RegExp(`^Each time ${words}, ${place}`, 'i')))) { rules.push({ on, by, named: m[1] || null, n: count(m[2]), kind: kindOf(m, 3) }); break; }
      }
    }
  }
  cache.set(key, rules);
  return rules;
}


// ---- Life Points "each time" ----
// What changes Life Points by itself: [{ on, by, frame, race, who, amount }]
//   who: 'me' (the card's controller), 'opponent', or 'actor' (the player who did it)
//   frame: the kind of card ("Normal" Spell, "Synchro", "Xyz", "Machine" race for monsters)
const lpCache = new Map();
const LP_RULES = [
  [/Each time a Spell Card is activated, gain (\d+) LP/i, (m) => ({ on: 'spell', by: 'any', who: 'me', amount: +m[1] })],
  [/Each time a Normal Spell Card is activated, inflict (\d+) damage to your opponent/i, (m) => ({ on: 'spell', by: 'any', frame: 'Normal', who: 'opponent', amount: -m[1] })],
  // Rapid-Fire Magician, Chain Burst.
  [/Inflict (\d+) damage to your opponent each time you activate a Normal Spell Card/i, (m) => ({ on: 'spell', by: 'me', frame: 'Normal', who: 'opponent', amount: -m[1] })],
  [/Each time a player activates a Trap Card, they take (\d+) damage immediately after it resolves/i, (m) => ({ on: 'trap', by: 'any', who: 'actor', amount: -m[1] })],
  [/Each time a Spell Card is activated, immediately after it resolves, the player that activated it takes (\d+) damage/i, (m) => ({ on: 'spell', by: 'any', who: 'actor', amount: -m[1] })],
  [/Each time a ([A-Z][a-z]+) monster is Special Summoned, while this card is already face-up[^:]*: Inflict (\d+) damage to your opponent/i, (m) => ({ on: 'summon', by: 'any', how: 'special', race: m[1], who: 'opponent', amount: -m[2] })],
  [/Each time you Synchro Summon a Synchro Monster, inflict (\d+) damage to your opponent/i, (m) => ({ on: 'summon', by: 'me', frame: 'Synchro', who: 'opponent', amount: -m[1] })],
  [/Each time a Synchro Monster is Special Summoned: Inflict (\d+) damage to the Summoning player/i, (m) => ({ on: 'summon', by: 'any', frame: 'Synchro', who: 'actor', amount: -m[1] })],
  [/Each time a monster is Xyz Summoned: The Summoning player takes (\d+) damage/i, (m) => ({ on: 'summon', by: 'any', frame: 'Xyz', who: 'actor', amount: -m[1] })],
  // Witch Doctor of Sparta.
  [/Inflict (\d+) damage to your opponent each time a monster(?:\(s\))? is Special Summoned from either player's Deck/i, (m) => ({ on: 'summon', by: 'any', how: 'special', from: 'deck', who: 'opponent', amount: -m[1] })],
  [/Each time you Xyz Summon: Inflict (\d+) damage to your opponent/i, (m) => ({ on: 'summon', by: 'me', frame: 'Xyz', who: 'opponent', amount: -m[1] })],
];
export function lpRules(card) {
  const desc = String((card && card.desc) || '').replace(/\([^)]*\)/g, '');
  if (!/Each time/i.test(desc)) return [];
  const key = `${card.id}|${desc.length}`;
  if (lpCache.has(key)) return lpCache.get(key);
  const rules = [];
  for (const [re, make] of LP_RULES) { const m = desc.match(re); if (m) { const r = make(m); r.amount = Number(r.amount); rules.push(r); } }
  lpCache.set(key, rules);
  return rules;
}
const kindFits = (card, rule) => {
  if (rule.from && card.summonedFrom !== rule.from) return false;
  if (rule.race && card.race !== rule.race) return false;
  if (rule.frame === 'Normal') return card.race === 'Normal';
  if (rule.frame) return new RegExp(rule.frame).test(card.type || '');
  return true;
};

// What happened in one room update that can put counters on cards:
// { spells: [{ by }], summons: [{ by, card, how }], normalDraw: username | null, banished: n }
const BOARDS = [['hostBoard', 'host'], ['guestBoard', 'opponent']];
const isSpell = (c) => /Spell/.test((c && c.type) || '');
export function counterEvents(before, after) {
  const events = { spells: [], traps: [], summons: [], normalDraw: null, banished: 0, draws: [], destroyed: [], attacks: [], each: [] };
  if (!before || !after || !before.duel || !after.duel || before.duel.startedAt !== after.duel.startedAt) return events;
  for (const [board, who] of BOARDS) {
    const was = before[board] || {}, now = after[board] || {};
    const by = after[who];
    const idsOn = (b, row) => new Set((b[row] || []).map(on).filter(Boolean).map(copyKey));
    // A Spell face-up in a Spell & Trap Zone that wasn't there face-up before.
    const shown = new Set();
    (now.st || []).forEach((slot, i) => {
      const c = on(slot);
      // A Trap that was Set and is now face-up: activated (Chain Burst).
      if (c && !c.set && /Trap/.test(c.type || '')) { const o = (was.st || []).map(on).find((x) => x && sameCopy(x, c)); if (o && o.set) events.traps.push({ by, card: c }); }
      if (!c || c.set || !isSpell(c)) return;
      const old = on((was.st || [])[i]);
      if (old && sameCopy(old, c) && !old.set) return;
      if (!old || !sameCopy(old, c)) { if ((was.st || []).some((s) => { const o = on(s); return o && sameCopy(o, c) && !o.set; })) return; }
      shown.add(copyKey(c));
      events.spells.push({ by, card: c });
    });
    // A Spell played straight from the hand to the graveyard.
    const inHand = (b, id) => (b.hand || []).filter((c) => c && c.id === id).length;
    const gyWas = new Map(); for (const c of was.graveyard || []) if (c) gyWas.set(c.id, (gyWas.get(c.id) || 0) + 1);
    const gySeen = new Map();
    for (const c of now.graveyard || []) {
      if (!c) continue;
      const k = (gySeen.get(c.id) || 0) + 1; gySeen.set(c.id, k);
      if (k <= (gyWas.get(c.id) || 0) || !isSpell(c) || shown.has(copyKey(c)) || idsOn(was, 'st').has(copyKey(c))) continue;
      if (inHand(now, c.id) < inHand(was, c.id)) events.spells.push({ by, card: c });
    }
    // A monster Summoned face-up: a card in a Monster Zone that wasn't anywhere in them before.
    const before1 = idsOn(was, 'm1');
    (now.m1 || []).forEach((slot) => {
      const c = on(slot);
      if (!c || c.set || before1.has(copyKey(c)) || c.controlTaken) return;
      const fromHand = inHand(now, c.id) < inHand(was, c.id);
      events.summons.push({ by, card: c, how: !!c.specialSummoned || !fromHand ? 'special' : 'normal' });
    });
    // Set face-down in a Monster Zone (for "Normal Summoned or Set").
    (now.m1 || []).forEach((slot) => {
      const c = on(slot);
      if (c && c.set && !before1.has(copyKey(c)) && inHand(now, c.id) < inHand(was, c.id)) events.summons.push({ by, card: c, how: 'set' });
    });
    // Drawn: the Deck has fewer cards and the hand more.
    const drawn = Math.min(Math.max(0, (Number(was.deckCount) || 0) - (Number(now.deckCount) || 0)), Math.max(0, (now.hand || []).length - (was.hand || []).length));
    if (drawn && was.deckCount != null) events.draws.push({ by, n: drawn });
    // Left the field for the graveyard: face-up monsters no longer in a Monster Zone that arrived in a graveyard.
    const nowIds = idsOn(now, 'm1');
    const arrivedGy = new Map();
    for (const b of [after.hostBoard, after.guestBoard]) for (const c of (b && b.graveyard) || []) if (c) arrivedGy.set(c.id, (arrivedGy.get(c.id) || 0) + 1);
    for (const b of [before.hostBoard, before.guestBoard]) for (const c of (b && b.graveyard) || []) if (c) arrivedGy.set(c.id, (arrivedGy.get(c.id) || 0) - 1);
    (was.m1 || []).forEach((slot) => {
      const c = on(slot);
      if (!c || c.set || nowIds.has(copyKey(c)) || !((arrivedGy.get(c.id) || 0) > 0)) return;
      arrivedGy.set(c.id, arrivedGy.get(c.id) - 1);
      events.destroyed.push({ by, card: c });
    });
    // Once for each of these, however many cards: { on, by, card }.
    const each = (type, card = null) => events.each.push({ on: type, by, card });
    const inPile = (list, c) => (list || []).filter((x) => x && copyKey(x) === copyKey(c)).length;
    const came = (pile) => (now[pile] || []).filter((c) => c && inPile(now[pile], c) > inPile(was[pile], c));
    const wasSeen = (c) => ['hand', 'graveyard', 'banishedZone'].some((p) => inPile(was[p], c) > inPile(now[p], c))
      || [before.hostBoard, before.guestBoard].some((b) => ['m1', 'st'].some((row) => ((b && b[row]) || []).map(on).some((x) => x && (sameCopy(x, c) || (x.xyzMaterials || []).some((k) => k && sameCopy(k, c))))));
    if (Number(now.deckCount) < Number(was.deckCount) && came('graveyard').some((c) => !wasSeen(c))) each('milled');
    const arrivedBanished = [[before.hostBoard, after.hostBoard], [before.guestBoard, after.guestBoard]].flatMap(([a, b]) => ((b && b.banishedZone) || []).filter((c) => c && inPile(b.banishedZone, c) > inPile(a && a.banishedZone, c)));
    if ((was.graveyard || []).some((c) => c && inPile(was.graveyard, c) > inPile(now.graveyard, c) && arrivedBanished.some((x) => sameCopy(x, c)))) each('graveBanished');
    (now.m1 || []).forEach((slot, i) => {
      const c = on(slot), old = on((was.m1 || [])[i]);
      if (!c || !old || !sameCopy(old, c)) { if (c && c.set && !before1.has(copyKey(c))) each('set', c); return; }
      if (!!c.defensePosition !== !!old.defensePosition) each('turned', c);
      if (old.set && !c.set) each('flipped', c);
    });
    (now.st || []).forEach((slot) => {
      const c = on(slot);
      if (!c || (was.st || []).map(on).some((x) => x && sameCopy(x, c))) return;
      if (c.set) each('set', c);
      else if (/Monster/.test(c.type || '') && !c.equippedTo) each('crystal', c);
    });
    const banishedBefore = (was.banishedZone || []).filter((c) => /Monster/.test((c && c.type) || '')).length;
    const banishedNow = (now.banishedZone || []).filter((c) => /Monster/.test((c && c.type) || '')).length;
    events.banished += Math.max(0, banishedNow - banishedBefore);
  }
  if (after.duel.drawnTurn === after.duel.turn && before.duel.drawnTurn !== after.duel.drawnTurn) events.normalDraw = after.duel.turnPlayer;
  const pa = after.duel.pendingAttack, pb = before.duel.pendingAttack;
  if (pa && pa.status === 'declared' && !(pb && pb.status === 'replay') && (!sameAttack(pb, pa) || pb.status !== 'declared' || pb.at !== pa.at)) events.attacks.push({ by: pa.by });
  // An attack that was carried out (not negated): both players' monsters in it.
  if (pb && pb.attackerId != null && pb.status !== 'negated' && !(pa && sameAttack(pb, pa)) && before.duel.turn === after.duel.turn && fought(before, after)) {
    events.each.push({ on: 'battled', by: pb.by });
    if (pb.targetId != null) events.each.push({ on: 'battled', by: pb.by === after.host ? after.opponent : after.host });
  }
  return events;
}

// The attack went through: it wasn't stopped, negated or ended by an effect (which leave an event).
const ENDED_EARLY = /stop|cancel|gone|negat|effect|special|undo/i;
export const fought = (before, after) => {
  const now = JSON.stringify(after.duel.event || null);
  return now === JSON.stringify(before.duel.event || null) || ![].concat(after.duel.event || []).some((e) => e && ENDED_EARLY.test(e.kind || ''));
};
// How many counters these events put on one card, by its rules.
const fits = (card, rule) => (!rule.named || String(card.name).includes(rule.named)) && (!rule.race || card.race === rule.race);
function earned(card, rules, events) {
  let n = 0;
  const owner = card.user;
  const mineOrNot = (by, rule) => rule.by === 'any' || (rule.by === 'opponent' ? by !== owner : by === owner);
  for (const rule of rules) {
    if (rule.on === 'spell') n += rule.n * events.spells.filter((e) => !sameCopy(e.card, card) && mineOrNot(e.by, rule) && fits(e.card, rule)).length;
    if (rule.on === 'summon') {
      n += rule.n * events.summons.filter((e) => mineOrNot(e.by, rule) && fits(e.card, rule)
        && (e.how === 'set' ? rule.set : rule.how === 'any' || rule.how === 'normal or special' || rule.how === e.how)).length;
    }
    if (rule.on === 'normalDraw' && events.normalDraw && events.normalDraw === owner) n += rule.n;
    if (rule.on === 'draw') n += rule.n * events.draws.filter((e) => mineOrNot(e.by, rule)).length;
    if (rule.on === 'banish') n += rule.n * events.banished;
    if (rule.on === 'destroyed') n += rule.n * events.destroyed.filter((e) => mineOrNot(e.by, rule) && fits(e.card, rule)).length;
    if (rule.on === 'attack') n += rule.n * events.attacks.filter((e) => mineOrNot(e.by, rule)).length;
    // Spacegate: a battle counts when one of its monsters is the opponent's.
    if (rule.on === 'battled') n += rule.n * (events.each.some((e) => e.on === 'battled' && e.by !== owner) ? 1 : 0);
    else if (ONCE_EACH.some(([type]) => type === rule.on)) n += rule.n * (events.each.some((e) => e.on === rule.on && mineOrNot(e.by, rule) && (!e.card || !sameCopy(e.card, card)) && (!rule.named || (e.card && String(e.card.name).includes(rule.named)))) ? 1 : 0);
  }
  return n;
}

// A Spell or Trap's own counters (Pitch-Black Power Stone):
//   "Activate this card by placing 3 Spell Counters on it": placed when it's activated (turned
//   face-up in a Spell & Trap Zone, from the hand or from being Set);
//   "When the last Spell Counter(s) is removed from this card, destroy it": sent to the graveyard
//   when its counters go from some to none.
const leaving = (card) => ({ ...card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 });
// Tower of Babel: "If the 4th Spell Counter is placed on this card: Destroy this card, and if you
// do, the player who activated the Spell Card at that time takes 3000 damage". { at, damage } or null.
export function counterLimitRule(card) {
  const m = String((card && card.desc) || '').match(/If the (\d+)(?:st|nd|rd|th) [A-Za-z-]+ Counter is placed on this card: Destroy this card, and if you do, the player who activated the Spell Card at that time takes (\d+) damage/i);
  return m ? { at: Number(m[1]), damage: Number(m[2]) } : null;
}
export function ownCounterRules(card) {
  const desc = String((card && card.desc) || '').replace(/\(s\)/g, '');
  const m = desc.match(new RegExp(`Activate this card by placing (\\d|an?|one|two|three|four) ${KIND} on it`, 'i'));
  return {
    onActivate: m ? NUMBERS[m[1].toLowerCase()] : 0,
    kind: m ? m[2] : counterKind(card),
    destroyWhenEmpty: new RegExp(`When the last ${KIND} (?:is|are) removed from this card, destroy (?:it|this card)`, 'i').test(desc),
  };
}
function applyOwnCounters(previous, next) {
  if (!previous || !previous.duel || previous.duel.startedAt !== next.duel.startedAt) return next;
  let out = next;
  const lines = [];
  for (const [board] of BOARDS) {
    const was = previous[board] || {};
    ((next[board] || {}).st || []).forEach((slot, i) => {
      const c = on(slot);
      if (!c || c.set || !/counter/i.test(c.desc || '')) return;
      const rules = ownCounterRules(c);
      if (!rules.onActivate && !rules.destroyWhenEmpty) return;
      const old = on((was.st || [])[i]);
      const same = old && sameCopy(old, c);
      const have = Number(c.counters) || 0;
      const put = (card) => {
        const b = { ...out[board], st: [...out[board].st] };
        b.st[i] = card ? (slot && slot.card ? { ...slot, card } : card) : { card: { defenseMode: false, exists: false } };
        out = { ...out, [board]: b };
        return b;
      };
      // Activated: face-up now, Set (or not on the field face-up) before.
      const wasFaceUp = (was.st || []).some((s) => { const o = on(s); return o && sameCopy(o, c) && !o.set; });
      if (rules.onActivate && !wasFaceUp && !have) {
        put({ ...c, counters: Math.min(rules.onActivate, maxCounters(c)) });
        lines.push(`${c.name} got ${rules.onActivate} ${rules.kind ? `${rules.kind} ` : ''}Counters (${rules.onActivate}).`);
        return;
      }
      // Its last counter removed: destroyed.
      if (rules.destroyWhenEmpty && same && !old.set && (Number(old.counters) || 0) > 0 && have === 0) {
        const b = put(null);
        out = { ...out, [board]: { ...b, graveyard: [...(b.graveyard || []), leaving(c)] } };
        lines.push(`${c.name} had no counters left and was destroyed.`);
      }
    });
  }
  if (!lines.length) return next;
  const at = Date.now();
  return { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) } };
}

// The server's rule: places the counters these events earn on the face-up cards that were on the
// field before them, up to each card's maximum, and logs it.
// Magical Citadel of Endymion: "If a card with a Spell Counter(s) is destroyed, place its Spell
// Counters on this card." A face-up card with counters that left the field for a graveyard (the
// server can't tell destroyed from sent, so both count) gives them to each Citadel that stayed.
export const PICKS_UP_COUNTERS = /If a card with an? ([A-Z][\w'-]*(?:[ -][A-Z][\w'-]*)?) Counters?(?:\(s\))? is destroyed, place its \1 Counters? on this card/i;
function applyCounterPickup(previous, next) {
  if (!previous || !next || !previous.duel || previous.duel.startedAt !== next.duel.startedAt) return next;
  const inGy = new Map();
  for (const [board] of BOARDS) for (const c of (next[board] && next[board].graveyard) || []) if (c) inGy.set(c.id, (inGy.get(c.id) || 0) + 1);
  for (const [board] of BOARDS) for (const c of (previous[board] && previous[board].graveyard) || []) if (c) inGy.set(c.id, (inGy.get(c.id) || 0) - 1);
  const onField = new Set();
  for (const [board] of BOARDS) for (const row of ['m1', 'st']) for (const slot of (next[board] && next[board][row]) || []) { const c = on(slot); if (c) onField.add(copyKey(c)); }
  const gone = [];
  for (const [board] of BOARDS) for (const row of ['m1', 'st']) for (const slot of (previous[board] && previous[board][row]) || []) {
    const c = on(slot);
    if (!c || c.set || !(Number(c.counters) > 0) || onField.has(copyKey(c)) || !((inGy.get(c.id) || 0) > 0)) continue;
    inGy.set(c.id, inGy.get(c.id) - 1);
    gone.push(c);
  }
  if (!gone.length) return next;
  let out = next;
  const lines = [];
  for (const [board] of BOARDS) {
    (out[board].st || []).forEach((slot, i) => {
      const c = on(slot);
      const m = c && !c.set && !c.negated && String(c.desc || '').match(PICKS_UP_COUNTERS);
      if (!m) return;
      const old = on(((previous[board] || {}).st || [])[i]);
      if (!old || !sameCopy(old, c) || old.set) return;
      const kind = m[1];
      const taken = gone.filter((g) => !sameCopy(g, c) && kindOn(g) === kind);
      const n = taken.reduce((sum, g) => sum + Number(g.counters), 0);
      if (!n) return;
      const have = Number(c.counters) || 0;
      const st = [...out[board].st];
      st[i] = slot && slot.card ? { ...slot, card: { ...c, counters: have + n } } : { ...c, counters: have + n };
      out = { ...out, [board]: { ...out[board], st } };
      lines.push(`${c.name} took the ${n === 1 ? `${kind} Counter` : `${n} ${kind} Counters`} of ${taken.map((g) => g.name).join(', ')} (${have + n}).`);
    });
  }
  if (!lines.length) return out;
  const at = Date.now();
  return { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) } };
}

// Gate Blocker: "Your opponent cannot place counters on cards on the field."
export const counterBlocker = (foe) => ((foe && foe.m1) || []).map(on).find((c) => c && c.name === 'Gate Blocker' && !c.set && !c.negated) || null;
export function applyCounterRule(previous, next) {
  const out = countersBy(previous, next);
  if (out === next || !out) return out;
  let kept = out;
  for (const [board, foe] of [['hostBoard', 'guestBoard'], ['guestBoard', 'hostBoard']]) {
    if (!counterBlocker(next[foe])) continue;
    for (const row of ['m1', 'st']) {
      const slots = (kept[board][row] || []).map((slot, i) => { const c = on(slot), w = on((next[board][row] || [])[i]); return c && w && sameCopy(c, w) && (Number(c.counters) || 0) > (Number(w.counters) || 0) ? w : slot; });
      kept = { ...kept, [board]: { ...kept[board], [row]: slots } };
    }
  }
  return kept;
}
function countersBy(previous, next) {
  if (!next || !next.duel || next.duel.result) return next;
  // Taking back a move puts cards back: nothing new happened.
  const ev = next.duel.event;
  if ((Array.isArray(ev) ? ev : [ev]).some((e) => e && e.kind === 'undo')) return next;
  next = applyOwnCounters(previous, next);
  next = applyCounterPickup(previous, next);
  const events = counterEvents(previous, next);
  if (!events.spells.length && !events.traps.length && !events.summons.length && !events.normalDraw && !events.banished && !events.draws.length && !events.destroyed.length && !events.attacks.length && !events.each.length) return next;
  const out = { ...next };
  const lines = [];
  // Life Points first: who gains or loses what, from the face-up cards already on the field.
  const owners = { [next.host]: 'hostBoard', [next.opponent]: 'guestBoard' };
  for (const [board] of BOARDS) {
    for (const row of ['m1', 'st']) {
      ((next[board] || {})[row] || []).forEach((slot, i) => {
        const c = asWorn(on(slot), row);
        if (!c || c.set) return;
        const rules = lpRules(c);
        if (!rules.length) return;
        const old = on(((previous[board] || {})[row] || [])[i]);
        if (!old || !sameCopy(old, c) || old.set) return;
        const owner = c.user;
        const other = owner === next.host ? next.opponent : next.host;
        for (const rule of rules) {
          const list = rule.on === 'spell' ? events.spells.filter((e) => !sameCopy(e.card, c)) : rule.on === 'trap' ? events.traps.filter((e) => !sameCopy(e.card, c)) : rule.on === 'summon' ? events.summons.filter((e) => e.how !== 'set' && (rule.how !== 'special' || e.how === 'special')) : [];
          for (const e of list) {
            if (rule.by === 'me' && e.by !== owner) continue;
            if (!kindFits(e.card, rule)) continue;
            const whom = rule.who === 'me' ? owner : rule.who === 'opponent' ? other : e.by;
            const b = owners[whom];
            if (!b || !out[b]) continue;
            const lp = Math.max(0, (Number(out[b].lifePoints) || 0) + rule.amount);
            out[b] = { ...out[b], lifePoints: lp };
            lines.push(`${c.name}: ${whom} ${rule.amount > 0 ? `gains ${rule.amount}` : `takes ${-rule.amount} damage`} (${lp} LP).`);
          }
        }
      });
    }
  }
  for (const [board] of BOARDS) {
    const b = out[board];
    if (!b) continue;
    for (const row of ['m1', 'st']) {
      (b[row] || []).forEach((slot, i) => {
        const c = on(slot);
        if (!c || c.set) return;
        const rules = counterRules(c);
        if (!rules.length) return;
        // It was already on the field, face-up, before this update.
        const old = on(((previous[board] || {})[row] || [])[i]);
        if (!old || !sameCopy(old, c) || old.set) return;
        const have = Number(c.counters) || 0;
        const add = Math.min(earned(c, rules, events), maxCounters(c) - have);
        if (add <= 0) return;
        if (out[board] === b) out[board] = { ...b, [row]: [...b[row]] };
        else if (out[board][row] === b[row]) out[board] = { ...out[board], [row]: [...b[row]] };
        const updated = { ...c, counters: have + add };
        out[board][row][i] = slot && slot.card ? { ...slot, card: updated } : updated;
        const kind = rules[0].kind ? `${rules[0].kind} ` : '';
        lines.push(`${c.name} got ${add === 1 ? `a ${kind}Counter` : `${add} ${kind}Counters`} (${have + add}).`);
        // Tower of Babel: its 4th counter destroys it, and the player who activated that Spell takes the damage.
        const limit = counterLimitRule(c);
        if (limit && have < limit.at && have + add >= limit.at) {
          const spell = events.spells.filter((e) => !sameCopy(e.card, c)).at(-1);
          out[board] = { ...out[board], [row]: [...out[board][row]], graveyard: [...(out[board].graveyard || []), leaving(c)] };
          out[board][row][i] = { card: { defenseMode: false, exists: false } };
          lines.push(`${c.name} got its ${limit.at}th counter and was destroyed.`);
          const hit = spell && owners[spell.by];
          if (hit && out[hit]) {
            const lp = Math.max(0, (Number(out[hit].lifePoints) || 0) - limit.damage);
            out[hit] = { ...out[hit], lifePoints: lp };
            lines.push(`${spell.by} activated the Spell Card that placed it and takes ${limit.damage} damage (${lp} LP).`);
          }
        }
      });
    }
  }
  if (lines.length) {
    const at = Date.now();
    out.duel = { ...next.duel, log: [...(next.duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) };
  }
  return out;
}
