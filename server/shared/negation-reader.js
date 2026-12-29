// Reading a negating card from its text: the entry it would have in ACTIVATION_RESPONSES
// (activation-responses.js) or SUMMON_RESPONSES (summon-responses.js), for cards not in those
// lists. The lists stay first: they hold the cards whose wording this doesn't read, or reads
// differently.
//
//   "When your opponent activates a Spell Card: Discard 1 card; negate the activation, and if you
//    do, destroy it."                          -> { kinds: ['spell'], opponentsOnly, discard: 'any' }
//   "Negate the activation of a Trap Card and destroy it."      -> { kinds: ['trap'] }
//   "When a monster(s) would be Summoned: Tribute 1 monster; negate the Summon, and if you do,
//    destroy that monster(s)."                 -> { how: [...], negate, destroy: 'summoned', tribute }
//
// What this adds to an entry (beyond the fields the lists already use):
//   tribute: { filter }   another monster you control is Tributed as the cost
//   banishFilter          the cards banished from your graveyard must fit it (with banishFromGY)
//   discardFilter         a Summon response's discard must fit it (Watt monsters)
//   banishIt / toDeck / toHand   where the negated card goes instead of the graveyard
//   zones                 an activation response only against effects activated there
//   minLevel / attributes a Summon response only against those monsters
//   judged                a condition the app doesn't check: the player answers whether it holds
//   readEntry (on Chain links)  the entry, so the server can resolve a card not in the lists

import { parseWhich } from './card-actions.js';

const clean = (s) => String(s || '').replace(/\r/g, '').replace(/\s*\(Quick Effect\)/gi, '').replace(/\s+/g, ' ').trim();
// The sentence that negates; the other sentences are the card's other text.
const SENTENCE_SPLIT = /(?<=\.)\s+(?=[A-Z●"])/;
const sentencesOf = (text, card) => clean(/Fusion|Synchro|XYZ|Xyz|Link/.test((card && card.type) || '') ? String(text || '').replace(/^[^\n]*\n/, '') : text).replace(/"[^"]*"/g, (q) => q.replace(/\. /g, '\u2024 ')).split(SENTENCE_SPLIT).map((s) => s.replace(/\u2024/g, '.').replace(/^●\s*/, '').trim()).filter(Boolean);
// Sentences that don't change what the response does here.
const HARMLESS = /^(?:You can only activate 1 "[^"]+" per turn\.?|This card's activation cannot be negated\.?)$/i;

// What happens to the negated card: [entry fields, the text it ends with].
const RESULTS = [
  [/,? and (?:if you do, )?(?:destroy|destroys) (?:it|that card|that monster\(s\)|that monster|the card|the targeting card|that Effect Monster|them)\.?$/i, { destroy: true }],
  [/,? and (?:if you do, )?(?:banish (?:it|that card|that monster\(s\)|that monster|them)|remove (?:it|that card|them) from play)\.?$/i, { banishIt: true }],
  [/,? and (?:if you do, )?(?:shuffle (?:it|that card) into the Deck|return it to the Deck)\.?$/i, { toDeck: true }],
  [/,? and (?:if you do, )?return (?:it|that monster|that card) to (?:its owner's|the owner's|the|their owner's) hand\.?$/i, { toHand: true }],
];

// What an activation it answers is: kinds, and whose. Null: not a wording this reads.
function kindsOf(raw) {
  let w = ` ${raw.trim().replace(/^(?:a|an|the) /i, '')} `;
  const out = {};
  if (/\b(?:your )?opponent(?:'s)? /i.test(w) || /^ (?:an )?opponent's /i.test(w)) { out.opponentsOnly = true; w = w.replace(/\b(?:your opponent's|an opponent's|opponent's|your opponent) /i, ''); }
  const table = [
    [/^\s*(?:card or effect|card or card effect)\b/i, ['spell', 'trap', 'monster']],
    [/^\s*Spell Card, Trap Card,? or (?:monster effect|Effect Monster's effect)\b|^\s*Spell(?:\/| or )Trap Card(?:\(s\))?,? or (?:Effect Monster's effect|monster effect)\b,?/i, ['spell', 'trap', 'monster']],
    [/^\s*Spell Card or Trap Card\b/i, ['spell', 'trap']],
    [/^\s*Trap Card or Effect Monster's effect\b/i, ['trap', 'monster']],
    [/^\s*Spell(?:\/| or | and )Trap Card(?:s|\(s\))?\b/i, ['spell', 'trap']],
    [/^\s*Spell Card\b/i, ['spell']],
    [/^\s*Trap Card\b/i, ['trap']],
    [/^\s*(?:monster effect|Effect Monster's effect|effect of an Effect Monster|monster's effect)\b/i, ['monster']],
  ];
  // "a Counter Trap Card", "an Equip Spell Card": the app doesn't keep the activation's card type, so the player judges it.
  const sub = w.match(/^\s*(Normal|Counter|Continuous|Equip|Field|Quick-Play|Ritual) (Spell|Trap) Card\b/i);
  if (sub) return { ...out, kinds: [sub[2].toLowerCase()], rest: `${w.slice(sub.index + sub[0].length).trim()}`, sub: `${sub[1]} ${sub[2]}` };
  for (const [re, kinds] of table) {
    const m = w.match(re);
    if (!m) continue;
    out.kinds = kinds;
    out.rest = w.slice(m.index + m[0].length).trim();
    return out;
  }
  return null;
}

// What a qualifier left over means: a few the app checks, the rest the player judges.
function qualifier(rest, entry) {
  let r = rest.replace(/^,?\s*(?:is activated|activated|activates)\b\s*/i, '').replace(/^,\s*/, '').replace(/\s*,$/, '').replace(/,?\s+is activated$/i, '').trim();
  if (/^and\b/i.test(r)) return false; // "and return it to its original position": a result this doesn't read
  r = r.replace(/^(?:your opponent )?controls?\b\s*/i, (x) => { entry.opponentsOnly = true; return ''; }).trim();
  if (/^(?:in the hand or (?:GY|Graveyard))$/i.test(r)) { entry.zones = ['hand', 'graveyard']; return true; }
  if (/^(?:in the (?:GY|Graveyard))$/i.test(r)) { entry.zones = ['graveyard']; return true; }
  if (/^on your opponent's side of the field$/i.test(r)) { entry.opponentsOnly = true; entry.onField = true; return true; }
  if (r) entry.judged = r.replace(/^,\s*/, '');
  return true;
}

// The costs before "negate": the entry's cost fields. False: a cost the app can't pay for you.
function costsOf(text, entry, card) {
  const parts = text.split(/,? and (?=(?:pay|discard|send|tribute|detach|banish)\b)|; /i).map((s) => s.trim().replace(/[.;,]$/, '')).filter(Boolean);
  for (const p of parts) {
    let m;
    if ((m = p.match(/^pay (\d+) (?:LP|Life Points)$/i))) entry.pay = Number(m[1]);
    else if (/^pay half (?:of )?your (?:LP|Life Points)$/i.test(p)) entry.pay = 'half';
    else if (/^(?:discard 1 card|send 1 card from your hand to the (?:GY|Graveyard))$/i.test(p)) entry.discard = 'any';
    else if (/^(?:discard 1 Spell(?: Card)?|send 1 Spell Card from your hand to the (?:GY|Graveyard))$/i.test(p)) entry.discard = 'Spell';
    else if ((m = p.match(/^discard (1 .+)$/i)) && parseWhich(m[1])) { entry.discard = 'any'; entry.discardFilter = parseWhich(m[1]).filter; }
    else if (/^Tribute this (?:face-up )?card$/i.test(p)) entry.tributeSelf = true;
    // Naturia Sunflower, Naturia Vein: "Tribute this card and 1 "Naturia" monster".
    else if ((m = p.match(/^Tribute this (?:face-up )?card and (1 (?:face-up )?.+?)(?: you control)?$/i)) && parseWhich(m[1]) && !parseWhich(m[1]).all) { entry.tributeSelf = true; entry.tribute = { filter: { ...parseWhich(m[1]).filter, kind: 'monster' } }; }
    else if (/^(?:send this card from your hand to the (?:GY|Graveyard)|discard this card)$/i.test(p)) entry.from = 'hand';
    else if ((m = p.match(/^detach (\d+|1) (?:Xyz )?Materials? from this card$/i))) entry.detach = Number(m[1]);
    // Xyz Block: "Detach 1 Xyz Material from a monster you control".
    else if (/^detach 1 (?:Xyz )?Materials? from a monster you control$/i.test(p)) entry.detachAny = 1;
    else if ((m = p.match(/^Tribute (1 (?:face-up )?.+?)(?: you control)?$/i)) && parseWhich(m[1]) && !parseWhich(m[1]).all) entry.tribute = { filter: { ...parseWhich(m[1]).filter, kind: 'monster' } };
    else if ((m = p.match(/^banish (\d+|1) (.+?) from your (?:GY|Graveyard)$/i))) {
      const which = parseWhich(`1 ${m[2].replace(/\bmonsters\b/, 'monster').replace(/\bcards\b/, 'card')}`);
      if (!which) return false;
      entry.banishFromGY = Number(m[1]);
      if (Object.keys(which.filter).some((k) => k !== 'kind') || which.filter.kind === 'monster') entry.banishFilter = which.filter;
    } else return false;
  }
  if (/Monster/.test(card.type || '') && !entry.from) entry.from = 'm1';
  if (entry.from === 'm1' && entry.detach == null) entry.detach = 0;
  if (entry.from !== 'm1' && (entry.tributeSelf || entry.detach)) return false;
  return true;
}

// Before the "when": "Once per turn, during either player's turn, ...".
function frame(pre, entry) {
  let p = ` ${pre} `.replace(/\s+/g, ' ');
  const take = (re, fn) => { if (re.test(p)) { p = p.replace(re, ' '); fn(); } };
  take(/\bOnce per (?:turn|chain)\b,?/i, () => { entry.oncePerTurn = true; });
  take(/\bOnce during each of your turns\b,?/i, () => { entry.oncePerTurn = true; entry.myTurn = true; });
  take(/\b[Dd]uring either player's turn\b,?/, () => { entry.anyTurn = true; });
  take(/\b[Dd]uring your opponent's turn\b,?/, () => { entry.theirTurn = true; });
  take(/\bWhile this card is face-up on the field\b,?/i, () => {});
  const rest = p.trim().replace(/,$/, '');
  if (/^If (.+)$/i.test(rest)) entry.judged = rest.replace(/^If /i, 'while ');
  else if (rest) return false;
  return true;
}

// The negate sentence, split: { pre, head, cost, object, result, summon, activation }.
function split(sentence) {
  let s = sentence.replace(/\.$/, '');
  let result = {};
  for (const [re, fields] of RESULTS) if (re.test(s)) { result = fields; s = s.replace(re, ''); break; }
  // "negate the Summon or activation", "negate the activation", "negate its activation and effect"
  // Ryu Senshi, Blue-Eyes Shining Dragon: "negate that effect" (the activated effect: the same here).
  s = s.replace(/\b([Nn])egate (?:that|the) effect$/, '$1egate the activation');
  const NEG = /\b[Nn]egate (?:the|its) ((?:Normal |Special |Flip )?Summon(?: or (?:Normal |Special |Flip )?Summon)?(?: or activation)?|activation)(?: and (?:the )?effects?)?(?: of (.+))?$/;
  const m = s.match(NEG);
  if (!m) return null;
  const before = s.slice(0, m.index).trim();
  const what = m[1];
  const object = m[2] ? m[2].trim().replace(/,$/, '') : null;
  const summon = /Summon/i.test(what) ? what : null;
  const activation = /activation/i.test(what);
  // "...: [You can ]cost; negate", "..., you can cost to negate", "cost, and negate", or nothing.
  let pre = '', head = '', cost = '';
  let c;
  if ((c = before.match(/^(.*?)(?:,\s*|^)when (.+?):\s*(?:You can |you can )?(.*?);?\s*(?:and (?:you )?)?$/i))) { pre = c[1]; head = c[2]; cost = c[3].replace(/;$/, ''); }
  else if ((c = before.match(/^(?:(.*?)(?:,\s*|^)when (.+?),\s*)?(?:You can |you can )?(.+?) to$/i))) { pre = c[1] || ''; head = c[2] || ''; cost = c[3]; }
  else if ((c = before.match(/^(?:You can )?(.+?),? and$/i))) cost = c[1];
  else if (before) return null;
  cost = cost.trim().replace(/^(?:You|you) can$/, '');
  return { pre, head, cost, object, result, summon, activation };
}

const cache = new Map();
const memo = (key, card, fn) => {
  const k = `${key}|${card.name}|${card.desc}`;
  if (!cache.has(k)) cache.set(k, fn());
  return cache.get(k);
};

// The negate sentence of the card, and its other sentences.
function negateSentence(card) {
  const all = sentencesOf(card.desc, card);
  const i = all.findIndex((s) => (/\bnegate (?:the|its) (?:activation|(?:Normal |Special |Flip )?Summon)/i.test(s) || /\bnegate (?:that|the) effect\.?$/i.test(s)) && !/^If you negate/i.test(s));
  if (i < 0) return null;
  // Monsters' material lines are not sentences of their own here.
  const others = all.filter((s, k) => k !== i && !HARMLESS.test(s) && !(k === 0 && /Monster/.test(card.type || '') && !/\.$/.test(s)));
  // "Activate only while you control a face-up "X-Saber" monster.": a condition the player judges.
  const conditions = [];
  let eitherTurn = false;
  const rest = others.filter((x) => {
    const m = x.match(/^Activate (?:this card )?only (while|if|when) (.+?)\.?$/i);
    if (m && !/\bactivat|Summon/i.test(m[2])) { conditions.push(`${m[1].toLowerCase() === 'when' ? 'if' : m[1].toLowerCase()} ${m[2]}`); return false; }
    if (/^This effect can be (?:used|activated) during either player's turn\.?$/i.test(x)) { eitherTurn = true; return false; }
    return true;
  });
  return { sentence: all[i], others: rest, conditions, eitherTurn };
}

// Only Normal and Counter Traps, Quick-Play Spells and monsters answer this way: a Continuous or
// Field card's "negate" is a lasting rule of its own.
const answersThisWay = (card) => (/Trap/.test(card.type || '') ? ['Normal', 'Counter'].includes(card.race) : /Spell/.test(card.type || '') ? card.race === 'Quick-Play' : /Monster/.test(card.type || ''));

export function readActivationResponse(card) {
  if (!card || !card.desc || !answersThisWay(card)) return null;
  return memo('act', card, () => {
    const found = negateSentence(card);
    if (!found) return null;
    const p = split(found.sentence);
    if (!p || !p.activation) return null;
    const entry = {};
    // What it answers: from the "when", or from "the activation of X".
    let headKinds = null;
    if (p.head) {
      // "When a monster would be Summoned OR a Spell/Trap Card is activated": the activation part.
      // Superancient Deepsea King Coelacanth: "when this face-up card on the field is targeted by a
      // card effect": an activation that targets this card (the player judges that).
      const h = p.head.replace(/^(?:[Aa] |[Aa]n )?monsters?(?:\(s\))? would be [^:]*?,? OR (?:a |an )?/, '')
        .replace(/^this (?:face-up )?card(?: on the field)? is targeted by (?:a|an) (card effect|Spell Card|Trap Card|Spell\/Trap Card|monster effect)$/i, (x, k) => `${/^card/i.test(k) ? 'card or effect' : k} that targets this card`);
      const hm = h.match(/^(?:(your opponent|an opponent|a player) activates? (?:a |an )?|(?:a |an )?)(.+)$/i);
      if (!hm) return null;
      headKinds = kindsOf(`${hm[1] && /opponent/i.test(hm[1]) ? "opponent's " : ''}${hm[2]}`);
      if (!headKinds) return null;
      if (headKinds.opponentsOnly) entry.opponentsOnly = true;
      entry.kinds = headKinds.kinds;
      if (!qualifier(headKinds.rest, entry)) return null;
      if (headKinds.sub) entry.judged = [`of a${/^[AEIOU]/.test(headKinds.sub) ? 'n' : ''} ${headKinds.sub} Card`, entry.judged].filter(Boolean).join(' ');
    } else if (p.object) {
      const k = kindsOf(p.object);
      if (!k) return null;
      entry.kinds = k.kinds;
      if (k.opponentsOnly) entry.opponentsOnly = true;
      if (!qualifier(k.rest, entry)) return null;
      if (k.sub) entry.judged = [`of a${/^[AEIOU]/.test(k.sub) ? 'n' : ''} ${k.sub} Card`, entry.judged].filter(Boolean).join(' ');
    } else return null;
    if (!frame(p.pre, entry)) return null;
    if (p.cost && !costsOf(p.cost, entry, card)) return null;
    if (!p.cost && /Monster/.test(card.type || '')) { entry.from = 'm1'; entry.detach = 0; }
    if (p.result.destroy && entry.kinds.includes('monster')) entry.destroyMonster = true;
    if (p.result.banishIt) entry.banishIt = true;
    if (p.result.toDeck) entry.toDeck = true;
    if (p.result.toHand) entry.toHand = true;
    if (!p.result.destroy && !p.result.banishIt && !p.result.toDeck && !p.result.toHand) entry.negateOnly = true;
    if (/You can only activate 1 "[^"]+" per turn/i.test(card.desc)) entry.oncePerTurn = entry.oncePerTurnByName = true;
    // Monsters from the hand answer in either player's turn when the text says so.
    if (entry.from === 'hand' && !entry.anyTurn) entry.anyTurn = /either player's turn/i.test(card.desc);
    return withConditions(entry, found);
  });
}

export function readSummonResponse(card) {
  if (!card || !card.desc || !answersThisWay(card)) return null;
  return memo('sum', card, () => {
    const found = negateSentence(card);
    if (!found) return null;
    const p = split(found.sentence);
    if (!p || !p.summon) return null;
    const entry = { negate: true };
    const howOf = (w) => {
      const kinds = [...w.matchAll(/(Normal|Special|Flip) Summon/gi)].map((x) => x[1].toLowerCase());
      return kinds.length ? [...new Set(kinds)] : ['normal', 'special', 'flip'];
    };
    entry.how = howOf(p.summon);
    // "When a LIGHT or DARK monster(s) would be Summoned", "When your opponent would Normal or Special Summon a monster"
    let who = null;
    if (p.head) {
      const h = p.head.replace(/,?\s+OR\s+.*$/, ''); // "OR" in capitals: not the "or" of "Normal or Special"
      const hm = h.match(/^(?:a |an )?(.*?)monsters?(?:\(s\))? would be ((?:(?:Normal|Special|Flip|Tribute)(?: or (?:Normal|Special|Flip))? )?)Summoned(.*)$/i)
        || h.match(/^your opponent would ((?:(?:Normal|Special|Flip)(?: or (?:Normal|Special|Flip))? )?)Summon (?:a |an )?(.*?)monsters?(?:\(s\))?(.*)$/i);
      if (!hm) return null;
      const [quality, how, rest] = /^your opponent/i.test(h) ? [hm[2], hm[1], hm[3]] : [hm[1], hm[2], hm[3]];
      if (how.trim()) entry.how = howOf(`${how.trim().replace(/ or /g, ' Summon or ')} Summon`);
      who = quality.trim();
      if (rest && rest.trim()) entry.judged = rest.trim().replace(/^,\s*/, '');
    } else if (p.object) {
      const o = p.object.match(/^(?:a |an )?(.*?)monsters?(?:\(s\))?(.*)$/i);
      if (!o) return null;
      who = o[1].trim();
      if (o[2] && o[2].trim()) entry.judged = o[2].trim().replace(/^,\s*/, '');
    }
    if (who) {
      let m;
      if ((m = who.match(/^Level (\d+) or higher$/i))) entry.minLevel = Number(m[1]);
      else if (/^exactly 1$/i.test(who)) entry.exactlyOne = true;
      else if ((m = who.match(/^(LIGHT|DARK|EARTH|WATER|FIRE|WIND)(?: or (LIGHT|DARK|EARTH|WATER|FIRE|WIND))?$/))) entry.attributes = [m[1], m[2]].filter(Boolean);
      else entry.judged = [entry.judged, `against a ${who} monster`].filter(Boolean).join(', ');
    }
    if (!frame(p.pre, entry)) return null;
    if (p.cost) {
      const cost = {};
      if (!costsOf(p.cost, cost, card)) return null;
      if (cost.banishFromGY || cost.from === 'hand') return null;
      if (cost.pay) entry.pay = cost.pay;
      if (cost.discard) { entry.discard = cost.discard; if (cost.discardFilter) entry.discardFilter = cost.discardFilter; }
      if (cost.tribute) entry.tribute = cost.tribute;
      if (cost.from === 'm1') { entry.monster = true; if (cost.detach) entry.detach = cost.detach; if (!cost.detach && !cost.tributeSelf) entry.stays = true; }
    } else if (/Monster/.test(card.type || '')) { entry.monster = true; entry.stays = true; }
    if (p.result.destroy || (!p.result.banishIt && !p.result.toHand)) entry.destroy = 'summoned';
    if (p.result.banishIt) { entry.destroy = 'summoned'; entry.banish = true; }
    if (p.result.toHand) entry.toHand = true;
    if (entry.monster && (entry.oncePerTurn || /Once per turn/i.test(p.pre))) entry.oncePerTurn = true;
    return withConditions(entry, found);
  });
}
// The other sentences' conditions join the entry's.
function withConditions(entry, found) {
  if (found.conditions.length) entry.judged = [entry.judged, ...found.conditions].filter(Boolean).join(', and ');
  if (found.eitherTurn) entry.anyTurn = true;
  return { ...entry, others: found.others };
}

// The entry the app uses for a card: its list's, or the one read from its text.
// A Spell or Trap with other sentences ("Discard 2 cards from your hand.") isn't used from its
// reading: they're likely part of how it's activated, so its player carries it out by hand. A
// monster's other sentences are effects of their own.
const usable = (card, entry) => (entry && (!entry.others.length || /Monster/.test(card.type || '')) ? entry : null);
export const activationEntryOf = (card, LIST) => (card && LIST[card.name]) || (card ? usable(card, readActivationResponse(card)) : null);
export const summonEntryOf = (card, LIST) => (card && LIST[card.name]) || (card ? usable(card, readSummonResponse(card)) : null);
