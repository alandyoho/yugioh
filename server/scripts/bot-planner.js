// How the Normal and Hard practice bot chooses its moves (scripts/duel-bot.js carries them out).
//
// It tries sequences of moves on copies of the boards, with the same rules code as the duel
// screen: Summons, Sets, Flip Summons, position changes, Spells and card effects. For each board
// it reaches it works out the best attacks (planAttacks) and what the other player's monsters
// could do back next turn, then plays the first move of the best sequence and plans again.
//
// It plays fair: your hand is only a number to it, and your face-down cards are unknown (hidden).
import { sameCopy, copyKey, uidOf } from '../shared/copies.js';
import { vacant } from '../shared/blocked-zones.js';
import { currentStats, withCurrentStats } from '../shared/stats.js';
import { inPlay, attackProblems, attacksAllowed, summonProblems, tributeRule, tributeBlock, selfLock } from '../shared/restrictions.js';
import { leavesAfterUse, needsProblem, parseActions, triggerOf } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { positionProblems } from '../shared/position.js';
import { isXyzMonster } from '../shared/extra-summon.js';
import { SLOTS, atk, def, battle, effectsNow, equipTargets, materialSets, optionKey, planEffect, tributesFor } from './bot-brain.js';

const cardIn = (z) => (z && z.card ? z.card : z);
const here = (c) => !!(c && c.exists);
const empty = () => ({ card: { defenseMode: false, exists: false } });
const isMonster = (c) => /Monster/.test((c && c.type) || '');
const inGrave = (c) => ({ ...c, exists: false, set: false, defensePosition: false });
const zonesOf = (board) => SLOTS.map((i) => ({ i, c: cardIn(board.m1 && board.m1[i]) })).filter(({ c }) => here(c));

// What a monster of this ATK is worth: a strong one counts for more than two weak ones.
const power = (n) => 200 + 2600 * (Math.max(0, n) / 3000) ** 1.6;
// A face-down monster of yours could be anything: it counts as 1200 ATK and DEF.
const UNKNOWN = 1200;
const UNKNOWN_WORTH = 700;
export function hidden(board) {
  const mask = (z) => { const c = cardIn(z); return here(c) && c.set ? { ...c, atk: UNKNOWN, def: UNKNOWN, desc: '', hiddenFromBot: true } : z; };
  return { ...board, m1: (board.m1 || []).map(mask), st: (board.st || []).map(mask) };
}

// ---- Battle ----
// Each monster able to attack against each target, with what the battle does. Then the best order
// (over which attackers were used and which targets are gone): `worth` for the board, or `damage`.
//   attackers, targets: [{ i, c }] with current ATK/DEF;  allowed(a, t)
export function planAttacks({ attackers, targets, allowed = () => true, ctx = {}, lifePoints = 8000, ownLife = 8000 }) {
  const A = attackers.slice(0, 5), T = targets.slice(0, 5);
  const outcome = A.map((a) => T.map((t) => {
    if (!allowed(a, t)) return null;
    if (t.c.set && t.c.hiddenFromBot) {
      if (atk(a.c) < 1400) return null;
      return { worth: UNKNOWN_WORTH * (atk(a.c) >= 1900 ? 0.9 : 0.6), damage: 0, kills: true, dies: false, hurt: 0 };
    }
    const r = battle(a.c, t.c, ctx);
    const worth = (r.targetDestroyed ? power(Math.max(atk(t.c), def(t.c) * 0.8)) : 0) - (r.attackerDestroyed ? power(atk(a.c)) : 0)
      + 0.3 * (r.damageToDefender || 0) - 0.35 * (r.damageToAttacker || 0);
    return { worth, damage: r.damageToDefender || 0, kills: !!r.targetDestroyed, dies: !!r.attackerDestroyed, hurt: r.damageToAttacker || 0 };
  }));
  const direct = A.map((a) => ({ open: allowed(a, null), always: !!inPlay(a.c, { own: ctx.attackerBoard, other: ctx.defenderBoard }).canAttackDirectly }));
  const all = (1 << T.length) - 1;
  const solve = (goal) => {
    const memo = new Map();
    const go = (used, gone) => {
      const key = used * 64 + gone;
      if (memo.has(key)) return memo.get(key);
      let best = { v: 0, steps: null };
      A.forEach((a, ai) => {
        if (used & (1 << ai)) return;
        const consider = (gain, nextGone, step) => {
          const rest = go(used | (1 << ai), nextGone);
          if (gain + rest.v > best.v + 1e-6) best = { v: gain + rest.v, steps: { step, rest } };
        };
        T.forEach((t, ti) => {
          const o = outcome[ai][ti];
          if (!o || gone & (1 << ti)) return;
          if (o.hurt >= ownLife) return;
          consider(goal === 'damage' ? o.damage : o.worth, o.kills ? gone | (1 << ti) : gone, { a, t, o });
        });
        if (direct[ai].open && (gone === all || direct[ai].always)) consider(goal === 'damage' ? atk(a.c) : 0.3 * atk(a.c) + 1, gone, { a, t: null, o: { damage: atk(a.c), hurt: 0 } });
      });
      memo.set(key, best);
      return best;
    };
    const out = []; for (let n = go(0, 0); n.steps; n = n.steps.rest) out.push(n.steps.step);
    return out;
  };
  const total = (steps) => steps.reduce((n, s) => n + (s.o.damage || 0), 0);
  // The win, when it's there. (Clearing the way deals no damage itself, so both plans are looked at.)
  const hard = solve('damage'), best = solve('worth');
  if (total(best) >= lifePoints) return { steps: best, lethal: true };
  if (total(hard) >= lifePoints) return { steps: hard, lethal: true };
  return { steps: best, lethal: false };
}

const readyToAttack = (board, room, key, duel) => zonesOf(board)
  .filter(({ i, c }) => !c.set && !c.defensePosition && (duel.attacks || []).filter((x) => x === i).length < attacksAllowed(c, { always: true, turn: duel.turn }))
  .flatMap(({ i, c }) => {
    const left = attacksAllowed(c, { always: true, turn: duel.turn }) - (duel.attacks || []).filter((x) => x === i).length;
    return Array(Math.max(1, Math.min(2, left))).fill({ i, c: withCurrentStats(room, key, i) });
  });

// The bot's attacks from this board. -> { steps: [{ a, t }], lethal }
export function botAttacks({ mine, theirs, duel, bot, host }) {
  const room = { hostBoard: theirs, guestBoard: mine, duel, host, opponent: bot };
  const targets = zonesOf(theirs).map(({ i, c }) => ({ i, c: c.set ? c : withCurrentStats(room, 'hostBoard', i) }));
  const cleared = { ...theirs, m1: (theirs.m1 || []).map(() => empty()) };
  const allowed = (a, t) => !attackProblems({ attacker: a.c, attackerIndex: a.i, target: t ? t.c : null, mine, theirs: t ? theirs : cleared, turn: duel.turn, duel }).length;
  return planAttacks({ attackers: readyToAttack(mine, room, 'guestBoard', duel), targets, allowed, ctx: { attackerBoard: mine, defenderBoard: theirs, turn: duel.turn },
    lifePoints: Number(theirs.lifePoints ?? 8000), ownLife: Number(mine.lifePoints ?? 8000) });
}

// ---- What a board is worth to the bot at the end of its turn ----
const life = (n) => 0.25 * n + 0.35 * Math.min(n, 3000);
function sideValue(monsters, board, own) {
  let v = 0;
  for (const { c } of monsters) {
    if (c.set && c.hiddenFromBot) { v += UNKNOWN_WORTH; continue; }
    v += power(Math.max(atk(c), def(c) * 0.75)) + (/Effect/.test(c.type || '') && !c.negated ? 120 : 0) + (own && c.set && /Flip/.test(c.type || '') ? 350 : 0) + 100 * ((c.xyzMaterials || []).length);
  }
  for (const i of [1, 2, 3, 4, 5, 6]) { const c = cardIn(board.st && board.st[i]); if (here(c) && !c.spent) v += 450; }
  return v + 400 * ((board.hand || []).length) + life(Number(board.lifePoints ?? 8000));
}
// The boards once the turn is over: borrowed monsters go back, and what's destroyed in the End
// Phase is gone. (Boosts "until the end of this turn" end with the turn number.)
function afterTurn({ mine, theirs, ending = [] }) {
  const m1 = [...mine.m1], other = [...theirs.m1];
  for (const i of SLOTS) {
    const c = cardIn(m1[i]);
    if (!here(c)) continue;
    if (c.controlUntil) { m1[i] = empty(); const at = SLOTS.find((k) => !here(cardIn(other[k]))); if (at) other[at] = { ...c, controlUntil: undefined, controlTaken: undefined }; }
    else if (ending.includes(copyKey(c)) || ending.includes(c.id)) m1[i] = empty();
  }
  return { mine: { ...mine, m1 }, theirs: { ...theirs, m1: other } };
}
export function endValue(state) {
  const { bot, host } = state;
  const { mine, theirs } = afterTurn(state);
  const duel = { ...state.duel, turn: state.duel.turn + 1, attacks: [], boosts: [] };
  const room = { hostBoard: theirs, guestBoard: mine, duel, host, opponent: bot };
  const stats = (key, board) => zonesOf(board).map(({ i, c }) => ({ i, c: c.set ? c : withCurrentStats(room, key, i) }));
  const own = stats('guestBoard', mine), foe = stats('hostBoard', theirs);
  let v = sideValue(own, mine, true) - sideValue(foe, theirs, false);
  // Next turn: your face-up monsters attack, and one more from your hand (1800 ATK) when you have one.
  const attackers = foe.filter(({ c }) => !c.set).map(({ i, c }) => ({ i, c: { ...c, defensePosition: false } }));
  if ((theirs.hand || []).length && attackers.length < 5) attackers.push({ i: 9, c: { name: 'a new monster', type: 'Normal Monster', atk: 1800, def: 1000, exists: true } });
  const strike = planAttacks({ attackers, targets: own, lifePoints: Number(mine.lifePoints ?? 8000), ownLife: Number(theirs.lifePoints ?? 8000), ctx: { attackerBoard: theirs, defenderBoard: mine, turn: duel.turn } });
  // Each of the bot's Set Traps makes that less likely.
  const traps = SLOTS.filter((i) => { const c = cardIn(mine.st && mine.st[i]); return here(c) && c.set; }).length + (mine.hand || []).filter((c) => /Trap/.test(c.type || '')).length;
  const likely = 0.65 ** Math.min(2, traps);
  const lost = strike.steps.reduce((n, s) => n + (s.t && s.o.kills ? power(Math.max(atk(s.t.c), def(s.t.c) * 0.75)) : 0) + 0.3 * (s.o.damage || 0), 0);
  v -= likely * (0.55 * lost + (strike.lethal ? 4000 : 0));
  return v;
}

const WIN = 1e6;
export function stateValue(state, { attacks }) {
  const { mine, theirs, duel } = state;
  if (Number(theirs.lifePoints ?? 8000) <= 0) return WIN;
  if (Number(mine.lifePoints ?? 8000) <= 0) return -WIN;
  if (!attacks) return endValue(state);
  const plan = botAttacks(state);
  if (plan.lethal) {
    // Fewer Set cards of yours between the bot and the win is better.
    return WIN - 1000 * SLOTS.filter((i) => here(cardIn(theirs.st && theirs.st[i]))).length - state.actions.length;
  }
  const m = { ...mine, m1: [...mine.m1] }, t = { ...theirs, m1: [...theirs.m1] };
  for (const { a, t: to, o } of plan.steps) {
    t.lifePoints = Number(t.lifePoints ?? 8000) - (o.damage || 0);
    m.lifePoints = Number(m.lifePoints ?? 8000) - (o.hurt || 0);
    if (o.kills && to) t.m1[to.i] = empty();
    if (o.dies) m.m1[a.i] = empty();
  }
  return endValue({ ...state, mine: m, theirs: t, duel });
}

// ---- Moves ----
const freeZone = (board) => SLOTS.find((i) => vacant(board.m1[i]));
const freeSpell = (board) => SLOTS.find((i) => vacant(board.st[i]));
const without = (hand, card) => { const at = hand.findIndex((c) => sameCopy(c, card)); return hand.filter((_, i) => i !== at); };

// A monster's own way out of the hand, as an effect, when its condition is met.
const NO_MONSTERS = /(?:If|while|by) you control(?:ling)? no monsters/i;
const ONLY_THEIRS = /If only your opponent controls (?:a )?monsters?|If your opponent controls (?:a )?monsters? and you (?:control no monsters|do not control any monsters)/i;
function ownSummon(card, { mine, theirs }) {
  const own = parseActions(card).effects.find((e) => (e.from || []).includes('hand') && !e.trigger && e.steps.length
    && e.steps[e.steps.length - 1].to === 'field' && e.steps[e.steps.length - 1].pick && e.steps[e.steps.length - 1].pick.self);
  const text = String(card.desc || '');
  const alone = !zonesOf(mine).length, facing = zonesOf(theirs).length > 0;
  const summons = /Special Summon(?:ed)? (?:this card )?\(from your hand\)[^.]*|[^.]*Special Summon this card(?: \(from your hand\))?/i.exec(text);
  if (summons && ONLY_THEIRS.test(summons[0])) { if (!alone || !facing) return null; }
  else if (summons && NO_MONSTERS.test(summons[0])) { if (!alone) return null; }
  else if (own && !own.steps.some((s) => s.cost) && !own.needs) return null; // a condition the planner can't read
  else if (!own) return null;
  return own || { text: summons[0], from: ['hand'], note: null, steps: [{ do: 'move', pick: { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, to: 'field', position: null }] };
}

// Every move the bot could make from this state: [{ action, next }]. rules (duel-bot.js) says what
// the duel allows: canUse(state, card, effect, self), canSummon(state, card, how), canPlay(state, card).
async function movesFrom(state, rules, tried) {
  const { mine, theirs, duel, bot, host } = state;
  const out = [];
  const add = (key, action, boards, more = {}) => {
    if (tried.has(key)) return;
    out.push({ ...state, ...boards, ...more, actions: [...state.actions, { key, ...action }] });
  };
  const usedSummon = duel.normalSummon && duel.normalSummon.turn === duel.turn && duel.normalSummon.by === bot;

  // Normal Summon or Set.
  if (!usedSummon) {
    const seen = new Set();
    const field = zonesOf(mine).filter(({ i }) => !tributeBlock(mine.m1[i], 'summon', null))
      .map(({ i, c }) => ({ i, v: power(atk(c)) + (c.set ? -100 : 0) })).sort((a, b) => a.v - b.v);
    for (const card of mine.hand || []) {
      if (!card || card.unknown || !isMonster(card) || /Fusion|Synchro|XYZ|Xyz|Ritual/.test(card.type) || seen.has(card.name) || tributeRule(card)) continue;
      seen.add(card.name);
      const n = tributesFor(card);
      if (n > field.length || (!n && !freeZone(mine))) continue;
      const tributes = field.slice(0, n).map((x) => x.i);
      for (const set of [false, true]) {
        if (summonProblems(card, { how: set ? 'set' : 'normal', boards: [mine, theirs] }).length || !rules.canSummon(state, card, set ? 'set' : 'normal')) continue;
        const m1 = [...mine.m1], graveyard = [...(mine.graveyard || [])];
        for (const i of tributes) { graveyard.push(inGrave(cardIn(m1[i]))); m1[i] = empty(); }
        const zone = freeZone({ ...mine, m1 });
        m1[zone] = { ...card, exists: true, set, defensePosition: set, ...(set ? { setTurn: duel.turn } : { summonedTurn: duel.turn }) };
        const after = { ...mine, hand: without(mine.hand, card), m1, graveyard };
        const nextDuel = { ...duel, normalSummon: { turn: duel.turn, by: bot, name: set ? null : card.name } };
        add(`summon:${set}:${card.name}`, { kind: 'summon', card, set, tributes }, { mine: after, duel: nextDuel }, { arrived: !set });
      }
    }
  }

  // Flip Summons and position changes.
  for (const { i, c } of zonesOf(mine)) {
    if (positionProblems(c, i, duel, bot, [mine, theirs]).length) continue;
    const m1 = [...mine.m1];
    m1[i] = { ...c, set: false, defensePosition: c.set ? false : !c.defensePosition, positionTurn: duel.turn, ...(c.set ? { flipSummoned: duel.turn } : {}) };
    add(`position:${copyKey(c)}:${i}`, { kind: 'position', card: c, index: i, flip: !!c.set }, { mine: { ...mine, m1 } }, { arrived: !!c.set });
  }

  // Card effects: Spells from the hand, then cards on the field, in the hand and in the graveyard.
  const uses = [];
  const slot = freeSpell(mine);
  const names = new Set();
  for (const card of mine.hand || []) {
    if (!card || card.unknown || !/Spell/.test(card.type || '') || names.has(card.name) || !slot) continue;
    names.add(card.name);
    if (/Field|Equip|Continuous|Ritual/.test(card.race || '')) continue;
    if (!rules.canPlay(state, card)) continue;
    const st = [...mine.st];
    st[slot] = { ...card, exists: true, set: false, spent: true };
    const placed = { ...mine, hand: without(mine.hand, card), st };
    uses.push({ kind: 'spell', card, mine: placed, self: { card: st[slot], side: 'mine', zone: 'spelltraps', index: slot, id: card.id } });
  }
  for (const { i, c } of zonesOf(mine)) if (!c.set && !c.negated) uses.push({ kind: 'effect', card: c, mine, self: { card: c, side: 'mine', zone: 'monsters', index: i, id: c.id } });
  for (const i of [1, 2, 3, 4, 5, 6]) { const c = cardIn(mine.st[i]); if (here(c) && !c.set && !c.negated && !c.spent) uses.push({ kind: 'effect', card: c, mine, self: { card: c, side: 'mine', zone: 'spelltraps', index: i, id: c.id } }); }
  (mine.hand || []).forEach((c, index) => { if (c && !c.unknown && isMonster(c)) uses.push({ kind: 'effect', card: c, mine, self: { card: c, side: 'mine', zone: 'hand', index, id: c.id } }); });
  (mine.graveyard || []).forEach((c, index) => { if (c) uses.push({ kind: 'effect', card: c, mine, self: { card: c, side: 'mine', zone: 'graveyard', index, id: c.id } }); });
  for (const { kind, card, mine: from, self } of uses) {
    const effects = effectsNow(card, self.zone, { mine: from, theirs, turn: duel.turn });
    // Coming out by its own procedure (Cyber Dragon, Photon Thrasher, Chaos Sorcerer).
    if (self.zone === 'hand' && freeZone(mine)) {
      const own = ownSummon(card, state);
      if (own && !(own.needs && needsProblem(own, mine)) && rules.canSummon(state, card, 'special')) effects.push(own);
    }
    for (const effect of effects) {
      const key = `${kind}:${self.zone}:${card.name}:${['monsters', 'spelltraps'].includes(self.zone) && kind === 'effect' ? self.index : ''}:${String(effect.text).slice(0, 80)}`;
      if (tried.has(key) || state.done.has(key) || !rules.canUse(state, card, effect, self, from)) continue;
      // Its usual targets first, then each other card it could have chosen (the best few).
      const seen = [];
      const use = async (want, notes) => {
        try { return await planEffect({ card, effect, mine: structuredClone(from), theirs: structuredClone(theirs), self, me: bot, opponent: host, mainDeck: state.mainDeck, extraDeck: state.extraDeck, turn: duel.turn, want, seen: notes }); } catch { return null; }
      };
      const plans = [{ want: null, plan: await use(null, seen) }];
      const worth = (o) => (isMonster(o.card) ? Math.max(atk(o.card), def(o.card)) : 500);
      for (const choice of seen.slice(0, 2)) {
        const names = new Set(choice.picked.map((o) => o.card && `${o.side}${o.zone}${o.card.name}`));
        const others = choice.options.filter((o) => { const k = `${o.side}${o.zone}${o.card && o.card.name}`; if (!o.card || names.has(k)) return false; names.add(k); return true; }).sort((a, b) => worth(b) - worth(a));
        for (const o of others.slice(0, 5)) plans.push({ want: [optionKey(o)], plan: await use([optionKey(o)], null) });
      }
      for (const { want, plan } of plans) {
        if (!plan || !plan.after.done || !plan.after.done.length) continue;
        const { after } = plan;
        const m = after.mine;
        if (kind === 'spell') { const c = cardIn(m.st[self.index]); if (here(c) && leavesAfterUse(card) && !c.equippedTo) { m.st[self.index] = empty(); m.graveyard = [...(m.graveyard || []), inGrave(card)]; } }
        // Monsters it brought out arrived this turn: they can't change position.
        for (const i of SLOTS) { const c = cardIn(m.m1[i]), was = cardIn(from.m1[i]); if (here(c) && !(here(was) && sameCopy(was, c)) && c.summonedTurn == null) m.m1[i] = { ...c, summonedTurn: duel.turn, specialSummoned: true }; }
        const nextDuel = after.lockSelf && after.lockSelf.length ? { ...duel, locks: [...(duel.locks || []), ...after.lockSelf.map((st) => selfLock(duel, st, { me: bot, source: card.name }))] } : duel;
        const bonus = (state.bonus || 0) - 400 * (after.drawTheirs || 0) + 60 * (after.millTheirs || 0);
        const ending = [...(state.ending || []), ...(after.atEnd || []).filter((x) => /destroy|banish|graveyard|return/i.test(x.kind || '')).flatMap((x) => x.ids || [])];
        add(key, { kind, card, effect, self, want }, { mine: m, theirs: after.theirs, duel: nextDuel }, { arrived: false, bonus, ending, done: new Set([...state.done, key]) });
      }
    }
  }

  // Field, Continuous and Equip Spells, for what they change while they're face-up.
  for (const card of mine.hand || []) {
    if (!card || card.unknown || !/Spell/.test(card.type || '') || !['Field', 'Continuous', 'Equip'].includes(card.race) || !rules.canKeep(state, card)) continue;
    const at = card.race === 'Field' ? 6 : slot;
    if (!at || (at === 6 && here(cardIn(mine.st[6])))) continue;
    const places = card.race === 'Equip' ? (equipTargets(card, { mine, theirs }) || []).filter((x) => x.side === 'mine') : [null];
    for (const to of places) {
      const st = [...mine.st];
      st[at] = { ...card, exists: true, set: false, spent: true, ...(to ? { equippedTo: { board: 'guestBoard', index: to.index, id: to.card.id, ...uidOf(to.card) } } : {}) };
      add(`passive:${card.name}:${to ? to.index : ''}`, { kind: 'passive', card, slot: at, ...(to ? { equip: to } : {}) }, { mine: { ...mine, hand: without(mine.hand, card), st } }, { arrived: false });
    }
  }

  // Synchro and Xyz Summons.
  const faceUp = zonesOf(mine).filter(({ c }) => !c.set && !isXyzMonster(c)).map(({ i }) => i);
  const extraSeen = new Set();
  if (faceUp.length > 1) for (const card of state.extraDeck) {
    if (extraSeen.has(card.name)) continue;
    extraSeen.add(card.name);
    if (!rules.canSummon(state, card, 'special') || summonProblems(card, { how: 'special', from: 'extraDeck', boards: [mine, theirs] }).length) continue;
    for (const materials of materialSets(card, rules.materials(state, card, faceUp), mine).slice(0, 3)) {
      const m1 = [...mine.m1], graveyard = [...(mine.graveyard || [])];
      const used = materials.map((i) => cardIn(m1[i]));
      for (const i of materials) m1[i] = empty();
      const xyz = isXyzMonster(card);
      if (!xyz) graveyard.push(...used.map(inGrave));
      m1[materials[0]] = { ...card, exists: true, set: false, defensePosition: false, specialSummoned: true, summonedTurn: duel.turn, ...(xyz ? { xyzMaterials: used.map(inGrave) } : {}) };
      add(`extra:${card.name}:${materials.join()}`, { kind: 'extra', card, extra: xyz ? 'xyz' : 'synchro', materials }, { mine: { ...mine, m1, graveyard } }, { arrived: true, extraDeck: state.extraDeck.filter((c) => !sameCopy(c, card)) });
    }
  }
  return out;
}

// What a monster's "When this card is Summoned" effects would do, so the Summon counts for them.
async function withTriggers(before, state, rules) {
  const { bot, host } = state;
  const room = (s) => ({ hostBoard: s.theirs, guestBoard: s.mine, duel: s.duel, host, opponent: bot });
  let found = [];
  try { found = findTriggers(room(before), room(state), { me: bot, board: 'guestBoard' }).filter((x) => x.self && !x.flip); } catch { return state; }
  let now = state;
  for (const { card, effect, self } of found.slice(0, 3)) {
    try {
      if (effect.steps.some((s) => s.do === 'special') || !rules.canUse(now, card, effect, { ...self, card }, now.mine)) continue;
      const plan = await planEffect({ card, effect, mine: structuredClone(now.mine), theirs: structuredClone(now.theirs), self: { ...self, card }, me: bot, opponent: host, mainDeck: now.mainDeck, extraDeck: now.extraDeck, turn: now.duel.turn });
      if (plan && plan.gain > 0) now = { ...now, mine: plan.after.mine, theirs: plan.after.theirs };
    } catch { /* it doesn't count for the effect */ }
  }
  return now;
}

const look = (s) => {
  const side = (b) => `${SLOTS.map((i) => { const c = cardIn(b.m1[i]); return here(c) ? `${c.name}${c.set ? 's' : c.defensePosition ? 'd' : 'a'}${(c.xyzMaterials || []).length || ''}` : ''; }).sort()}|${[1, 2, 3, 4, 5, 6].map((i) => { const c = cardIn(b.st[i]); return here(c) ? c.name : ''; }).sort()}|${b.lifePoints}|${(b.hand || []).map((c) => c && c.name).sort()}`;
  return `${side(s.mine)}#${side(s.theirs)}#${!!(s.duel.normalSummon && s.duel.normalSummon.turn === s.duel.turn)}`;
};

// The bot's next move in this Main Phase, or null when it's better to stop here.
//   attacks: whether a Battle Phase is still to come this turn
//   tried: moves that didn't work this turn (keys)
// -> { action, gain, line: [names] } or null
export async function chooseMove({ mine, theirs, duel, bot, host, mainDeck = [], extraDeck = [], rules, attacks, tried = new Set(), budget = 1200, width = 6, depth = 6, now = Date.now }) {
  const until = now() + budget;
  const start = { mine, theirs: hidden(theirs), duel, bot, host, mainDeck, extraDeck, actions: [], done: new Set(), bonus: 0 };
  const value = (s) => stateValue(s, { attacks }) + (s.bonus || 0) - 15 * s.actions.length;
  const base = value(start);
  if (base >= WIN / 2) return null; // the attacks already win
  let best = null;
  let level = [start];
  const seen = new Set([look(start)]);
  for (let d = 0; d < depth && level.length; d++) {
    const next = [];
    for (const state of level) {
      if (d > 0 && now() > until) break;
      for (let s of await movesFrom(state, rules, tried)) {
        if (s.arrived) s = await withTriggers(state, s, rules);
        const key = look(s);
        if (seen.has(key)) continue;
        seen.add(key);
        s.v = value(s);
        next.push(s);
        if (!best || s.v > best.v) best = s;
      }
    }
    if (best && best.v >= WIN / 2) break;
    if (now() > until) break;
    next.sort((a, b) => b.v - a.v);
    level = next.slice(0, width);
  }
  if (!best || best.v <= base + 40) return null;
  return { action: best.actions[0], gain: best.v - base, line: best.actions.map((a) => `${a.kind} ${a.card.name}`) };
}
