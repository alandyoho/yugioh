// Effects that happen when something is done to a card ("If this card is sent to the GY:",
// "When this card is Synchro Summoned:", "FLIP:"): what one room update did to a player's own
// cards, so the duel screen can offer each card's effect then. Being Tributed is offered by the
// Tribute itself (the duel screen knows it's a Tribute); everything else is seen here, whoever made
// the move: the player, their opponent or the bot.
//
//   findTriggers(before, after, { me, board }) -> [{ card, effect, self, what }]
//     before, after  the room before and after the update
//     me             the player's username; board: 'hostBoard' or 'guestBoard'
//   self is where the card is now ({ side: 'mine', zone, index, id, card }), and what says what
//   happened ("was sent to the graveyard").

import { vassalHit } from './restrictions.js';
import { grantedOnSummon } from './xyz-grants.js';
import { sameCopy, uidOf, copyKey, isIt, hasIt, byCopy, switchedSides } from './copies.js';
import { triggeredEffects, matchesFilter, asSpellTrap, boardNeedsProblem, handNeedsProblem, ownNeedsProblem, paidLastTurn, isEffectMonster } from './card-actions.js';
import { RESPONSES, firstDirect, firstDirectNow } from './attack-responses.js';
import { currentStats } from './stats.js';
import { findMoments, momentHolds } from './moments.js';
import { followUpEffect, AFTER_BATTLE } from './activation-responses.js';
import { counterRules, lpRules, fought } from './counters.js';
import { upkeepOf } from './upkeep.js';
import { countdownOf } from './countdowns.js';
import { revivalOf, leftFits } from './revivals.js';

// A phase effect the server carries out by itself (Standby Phase payments, LP and counters each
// turn, countdowns, revivals): not offered as well.
const byServer = (card, effect) => {
  // (The server's rules are for cards on the field.)
  if ((effect.from || []).every((z) => z === 'hand')) return false;
  const piece = { ...card, id: `${card.id}#phase`, desc: effect.text || '' };
  return !!(counterRules(piece).length || lpRules(piece).length || upkeepOf(piece) || countdownOf(piece) || revivalOf(piece));
};

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const on = (slot) => { const c = cardIn(slot); return c && c.exists ? c : null; };
const counts = (list) => { const n = new Map(); for (const c of list || []) if (c) n.set(copyKey(c), (n.get(copyKey(c)) || 0) + 1); return n; };
// The cards that arrived in a pile: the last copies of each card id that it has more of now.
function arrivals(beforeList, afterList) {
  const was = counts(beforeList);
  const out = [];
  const seen = new Map();
  (afterList || []).forEach((c, index) => {
    if (!c) return;
    const k = (seen.get(copyKey(c)) || 0) + 1;
    seen.set(copyKey(c), k);
    if (k > (was.get(copyKey(c)) || 0)) out.push({ card: c, index });
  });
  return out;
}
// Missing the timing: an optional "When ... : You can" effect is only offered if the card going
// to the graveyard was the last thing to happen. Not when it was Tributed or used as material for a
// Summon made in the same update (Dupe Frog Tributed for a Tribute Summon), or paid as a cost
// (duel.missedTiming: { ids, at }, written with the cost by the duel screen or the bot). "If ..."
// effects, and ones with no "you can" (Sangan), still go off.
export const optionalWhen = (effect) => /^(?:Once per turn[,:]?\s*)?When\b/i.test(String(effect && effect.text || '').trim())
  && /:\s*You can\b/i.test(String(effect && effect.text || ''));
// Did this update put a monster on the field (a Summon) that wasn't there before?
function summonedInUpdate(before, after) {
  const ids = (room) => { const n = new Map(); for (const b of ['hostBoard', 'guestBoard']) for (const slot of (room[b] && room[b].m1) || []) { const c = on(slot); if (c) n.set(copyKey(c), (n.get(copyKey(c)) || 0) + 1); } return n; };
  const was = ids(before), now = ids(after);
  for (const [id, n] of now) if (n > (was.get(id) || 0)) return true;
  return false;
}
// The cards a cost sent away in this update.
function paidAsCost(before, after) {
  const mark = after.duel && after.duel.missedTiming;
  const old = before.duel && before.duel.missedTiming;
  if (!mark || !Array.isArray(mark.ids) || (old && old.at === mark.at)) return new Set();
  return new Set(Array.isArray(mark.uids) ? mark.uids : mark.ids);
}
const YOURS = /\bthis (?:[\w-]+ )*?card (?:you control|in (?:your|its owner's) possession) (?:is|was) (?:destroyed|sent)|\bsent from your side of the field to (?:your|the) G/i;
const isCost = (costs, card) => costs.has(card.uid) || costs.has(card.id);

const onField = (board, card) => ['m1', 'st'].some((row) => (board && board[row] || []).some((slot) => { const c = on(slot); return c && sameCopy(c, card); }));

// Whether the card was the attacker or the attack target of an attack this update finished.
function inBattle(before, after, card) {
  const a = before.duel && before.duel.pendingAttack;
  if (!a || (after.duel && after.duel.pendingAttack && after.duel.pendingAttack.attackerId === a.attackerId)) return false;
  return isIt(card, a.attackerId) || isIt(card, a.targetId);
}
// Who made this update: the events it records (duel.event) or, failing those, whose turn it is.
function madeBy(after, me) {
  const ev = after.duel && after.duel.event;
  const list = ev ? (Array.isArray(ev) ? ev : [ev]) : [];
  const by = list.map((e) => e && e.by).filter(Boolean);
  if (by.length) return by.some((b) => b !== me) ? 'opponent' : 'me';
  return after.duel && after.duel.turnPlayer && after.duel.turnPlayer !== me ? 'opponent' : 'me';
}

// Meklord Factory: "When a "Meklord" monster on the field is targeted for an attack", so also an opponent's
// monster that you attack. Your Spells and Traps (Set ones too) for that, asked as you declare the attack, while
// it waits (the duel screen: pendingAttack.status 'own'). Returns what findTriggers does.
export function ownAttackTraps(room, { me, board, targetIndex }) {
  const other = board === 'hostBoard' ? 'guestBoard' : 'hostBoard';
  const aimed = targetIndex == null ? null : on((((room || {})[other] || {}).m1 || [])[targetIndex]);
  if (!aimed || aimed.set) return [];
  return ((room[board] || {}).st || []).flatMap((slot, index) => {
    const card = on(slot);
    if (!card || card.negated || (card.user && card.user !== me) || (card.set && card.setTurn != null && card.setTurn === room.duel.turn)) return [];
    return triggeredEffects(card, 'attackDeclared').filter((e) => e.onTheirMonster && matchesFilter(aimed, e.onTheirMonster) && !boardNeedsProblem(e, room[board], room[other], card))
      .map((effect) => ({ card, effect, self: { side: 'mine', zone: 'spelltraps', index, id: card.id, card, battling: { side: 'theirs', zone: 'monsters', index: targetIndex, id: aimed.id, ...uidOf(aimed) } }, what: `saw ${aimed.name} targeted for an attack` }));
  });
}

// Guardian Baou, Dark Lucius LV4, Ancient Gear Beast: "Negate the effects of (your opponent's)
// monsters destroyed by battle with this card"; Dark Ruler Ha Des: "... with Fiend monsters you
// control"; Wicked-Breaking Flamberge: "... with the equipped monster". The card that negates the
// effects of a monster destroyed by battle with `foe` (on `foeBoard`), or null.
export const NEGATE_BATTLED_FLIPS = /Negate the effects of Flip monsters this card destroys by battle/i;
export const NEGATE_BATTLED = /Negate the effects of (?:an opponent's monster|(?:your )?opponent's monsters|monsters|Effect Monsters) destroyed by battle with this card|The effects? of an Effect Monster that this (?:card destroyed|monster destroys) as a result of battle (?:are|is) negated/i;
export const NEGATE_BATTLED_TYPE = /Negate the effects of (?:Effect )?[Mm]onsters destroyed by battle with ([A-Z][\w-]*?)(?:-Type)? monsters you control/i;
const NEGATE_BATTLED_EQUIP = /Negate the effects of (?:your )?opponent's monsters destroyed by battle with the equipped monster/i;
const NEGATE_FLIPS_ALONE = /If you control no other monsters, the effects of Flip monsters destroyed by battle with this card are negated/i;
export function battleNegator(foe, foeBoard, destroyed = null, otherBoard = null) {
  if (!foe) return null;
  // Element Soldier: an Effect Monster's, while an EARTH monster is on the field.
  if (!foe.negated && foe.name === 'Element Soldier' && destroyed && [foeBoard, otherBoard].some((b) => ((b && b.m1) || []).map(on).some((c) => c && !c.set && c.attribute === 'EARTH'))) return foe;
  // Element Saurus: the same, Effect Monsters only. Ultimate Obedient Fiend: any Effect Monster.
  const effectMonster = isEffectMonster(destroyed);
  if (!foe.negated && effectMonster && (foe.name === 'Ultimate Obedient Fiend' || (['Element Saurus', 'Element Doom'].includes(foe.name) && [foeBoard, otherBoard].some((b) => ((b && b.m1) || []).map(on).some((c) => c && !c.set && c.attribute === 'EARTH'))))) return foe;
  // Twin-Headed Wolf, with another Fiend: only a Flip monster's.
  if (!foe.negated && foe.name === 'Twin-Headed Wolf' && destroyed && /Flip/i.test(destroyed.type || '') && ((foeBoard && foeBoard.m1) || []).map(on).some((c) => c && !c.set && c.race === 'Fiend' && !sameCopy(c, foe))) return foe;
  // Blade Knight, alone on its side: only a Flip monster's effects.
  if (!foe.negated && destroyed && /Flip/i.test(destroyed.type || '') && NEGATE_FLIPS_ALONE.test(String(foe.desc || '')) && ((foeBoard && foeBoard.m1) || []).filter(on).length === 1) return foe;
  // Harpie Lady 2: only a Flip monster's.
  if (!foe.negated && destroyed && /Flip/i.test(destroyed.type || '') && NEGATE_BATTLED_FLIPS.test(String(foe.desc || ''))) return foe;
  // Evilswarm Obliviwisp: "(including in the Graveyard)".
  if (!foe.negated && foe.name === 'Evilswarm Obliviwisp') return foe;
  // Dark Lucius LV6: only when LV4's effect Summoned it.
  // Dark Lucius LV8: the same, from LV6.
  if (!foe.negated && foe.name === 'Dark Lucius LV8' && foe.summonedBy && foe.summonedBy.name === 'Dark Lucius LV6') return foe;
  if (!foe.negated && NEGATE_BATTLED.test(String(foe.desc || '')) && !(foe.name === 'Dark Lucius LV6' && !(foe.summonedBy && foe.summonedBy.name === 'Dark Lucius LV4'))) return foe;
  for (const slot of [...((foeBoard && foeBoard.m1) || []), ...((foeBoard && foeBoard.st) || [])]) {
    const c = on(slot);
    if (!c || c.set || c.negated) continue;
    const t = String(c.desc || '').match(NEGATE_BATTLED_TYPE);
    if (t && String(foe.race || '').toLowerCase() === t[1].toLowerCase()) return c;
    if (c.equippedTo && sameCopy(c.equippedTo, foe) && NEGATE_BATTLED_EQUIP.test(String(c.desc || ''))) return c;
  }
  return null;
}
// Where a card is in the room now, for self.battled: a Monster Zone or a graveyard.
function locate(room, id, mineBoard, otherBoard) {
  for (const [side, b] of [['theirs', otherBoard], ['mine', mineBoard]]) {
    const i = ((room[b] && room[b].m1) || []).findIndex((slot) => { const c = on(slot); return isIt(c, id); });
    if (i >= 0) { const c = on(room[b].m1[i]); return { side, zone: 'monsters', index: i, id: c.id, ...uidOf(c) }; }
  }
  for (const [side, b] of [['theirs', otherBoard], ['mine', mineBoard]]) {
    const list = (room[b] && room[b].graveyard) || [];
    for (let i = list.length - 1; i >= 0; i--) if (isIt(list[i], id)) return { side, zone: 'graveyard', index: i, id: list[i].id, ...uidOf(list[i]) };
  }
  return null;
}
// The damage this update did to the player on `board`: { amount, battle } or null. Battle damage: an
// attack finished and their LP went down; effect damage: their LP went down by the opponent's doing
// (LP they paid themselves isn't damage).
export function damageTaken(before, after, { me, board }) {
  if (!before || !after || !before.duel || !after.duel || !before[board] || !after[board]) return null;
  const amount = Number(before[board].lifePoints) - Number(after[board].lifePoints);
  if (!(amount > 0)) return null;
  if (before.duel.pendingAttack && !after.duel.pendingAttack) return { amount, battle: !vassalHit(before, board) };
  return madeBy(after, me) === 'opponent' ? { amount, battle: false } : null;
}
export function findTriggers(before, after, { me, board }) {
  [before, after] = byCopy(before, after);
  if (!before || !after || !before.duel || !after.duel || after.duel.result) return [];
  if ((before.duel.graveSwap || 0) !== (after.duel.graveSwap || 0)) return []; // Exchange of the Spirit
  const was = before[board], now = after[board];
  if (!was || !now) return [];
  const other = board === 'hostBoard' ? 'guestBoard' : 'hostBoard';
  const found = [];
  // Is this card equipped to the monster with this mark? card.equippedTo may hold only the printed id
  // and the zone, while an attack's marks are copies: then by the monster in that zone.
  const worn = (card, mark) => {
    const to = card && card.equippedTo;
    if (!to || mark == null) return false;
    if (to.uid || isIt(to, mark)) return isIt(to, mark);
    return [before, after].some((r) => (to.board ? [to.board] : [board, other]).some((b) => { const c = on(((r[b] && r[b].m1) || [])[to.index]); return c && c.exists && sameCopy(c, to) && isIt(c, mark); }));
  };
  // The boards read are yours: a card there under another name is a monster you took or were given.
  const mine = (card) => !card.user || card.user === me || !!(card.exists && card.controlTaken);
  const add = (card, trigger, self, what, test = () => true) => {
    if (card.muted && self && self.zone === 'graveyard') return; // Evilswarm Obliviwisp
    for (const effect of triggeredEffects(card, trigger)) {
      // A condition in words that isn't so (Justice of Prophecy, The Grand Spellbook Tower).
      if (effect.whenText && momentHolds(effect.whenText, { mine: after[board], theirs: after[other], card, turn: after.duel.turn, duel: after.duel, me }) === false) continue;
      // Artifact Scythe: "... during your opponent's turn:" only then.
      if (effect.theirTurn && after.duel.turnPlayer === me) continue;
      // Gadjiltron Dragon: only if that monster was Tributed for it; Mystletainn: only from the hand.
      if (effect.tributedName && !(card.tributes || []).some((t) => t.name === effect.tributedName)) continue;
      // Steelswarm Caucastag: two such monsters Tributed for it.
      if (effect.tributedNamed && (card.tributes || []).filter((t) => String(t.name || '').includes(effect.tributedNamed.named)).length < effect.tributedNamed.n) continue;
      // Moisture Creature: at least so many monsters Tributed for it.
      if (effect.tributesMin && (card.tributes || []).length < effect.tributesMin) continue;
      // Mental Seeker: only when it was banished before.
      if (effect.summonedFromBanished && !['hostBoard', 'guestBoard'].some((b) => ((before[b] || {}).banishedZone || []).some((c) => c && sameCopy(c, card)))) continue;
      if (effect.summonedFromHand && !((before[board] || {}).hand || []).some((c) => c && sameCopy(c, card))) continue;
      // Elemental HERO Bubbleman: not offered while you have other cards. The same checks stop it when it's used.
      if (ownNeedsProblem(effect, after[board], card, after.duel, after[other]) || boardNeedsProblem(effect, after[board], after[other], card) || handNeedsProblem(effect, after[other])) continue;
      if (test(effect)) found.push({ card, effect, self: { side: 'mine', ...self, id: card.id, card }, what });
    }
  };
  // The attack this update finished, and the monster on the other side of it from a card.
  const finished = before.duel.pendingAttack && !(after.duel.pendingAttack && after.duel.pendingAttack.attackerId === before.duel.pendingAttack.attackerId) ? before.duel.pendingAttack : null;
  const battledWith = (card) => {
    if (!finished) return null;
    const otherId = isIt(card, finished.attackerId) ? finished.targetId : isIt(card, finished.targetId) ? finished.attackerId : null;
    return otherId == null ? null : locate(after, otherId, board, other);
  };

  // "Negate the activation, ... then you can ..." (Judgment of Anubis, Number 74): the rest of a
  // response of yours that just resolved (duel.followUps), from wherever the card is now.
  const seenUps = new Set(((before.duel && before.duel.followUps) || []).map((x) => x && x.at));
  for (const x of after.duel.followUps || []) {
    if (!x || x.user !== me || seenUps.has(x.at)) continue;
    // Desperate Tag: still face-up in your Spell & Trap Zone.
    const stAt = (after[board].st || []).findIndex((slot) => { const c = on(slot); return c && !c.set && isIt(c, x.id); });
    // Clear World: the Field Spell may be the other player's.
    const theirSt = stAt >= 0 ? -1 : (after[other].st || []).findIndex((slot) => { const c = on(slot); return c && !c.set && isIt(c, x.id); });
    const at = stAt >= 0 || theirSt >= 0 ? { side: stAt >= 0 ? 'mine' : 'theirs', zone: 'spelltraps', index: stAt >= 0 ? stAt : theirSt } : locate(after, x.id, board, other);
    // Vicious Claw: back in your hand.
    const held = !at && x.inHand && (after[board].hand || []).find((c) => c && isIt(c, x.id));
    const card = held ? held : at ? (at.zone === 'spelltraps' ? on(after[at.side === 'mine' ? board : other].st[at.index]) : at.zone === 'monsters' ? on(((after[at.side === 'mine' ? board : other]) || {}).m1[at.index]) : after[at.side === 'mine' ? board : other].graveyard[at.index]) : null;
    const effect = card && followUpEffect(x, card);
    // Horseytail: the card is in the other player's graveyard, so there's no place of yours it's used from.
    if (effect && !boardNeedsProblem(effect, after[board], after[other], card)) found.push({ card, effect, self: at && at.side === 'mine' ? { side: 'mine', zone: at.zone, index: at.index, id: card.id, ...uidOf(card), card } : held && x.goesOn ? { side: 'mine', zone: 'hand', index: after[board].hand.indexOf(held), id: card.id, ...uidOf(card), card } : null, what: x.afterBattle ? (AFTER_BATTLE[x.name] || {}).what || 'the battle ended' : x.goesOn ? `answered ${x.target}` : x.stopped ? `stopped the damage from ${x.target}` : `negated ${x.target}` });
  }

  // You took damage: from your hand (Tragoedia, Gorz) and your face-up cards. self.damage is how much
  // (withCount: "equal to the battle damage you took").
  const hurt = damageTaken(before, after, { me, board });
  if (hurt) {
    const fought = before.duel.pendingAttack;
    const byId = (id) => { for (const r of [before, after]) for (const b of [board, other]) for (const slot of (r[b] && r[b].m1) || []) { const c = on(slot); if (isIt(c, id)) return c; } return null; };
    const involved = (card) => !!fought && (isIt(card, fought.attackerId) || isIt(card, fought.targetId));
    // Only when it can be used: Gorz with no other cards on your side of the field.
    const ok = (zone, card) => (e) => (e.from || []).includes(zone) && !(e.damageMin && hurt.amount < e.damageMin) && !(e.damageDirect && !(fought && fought.targetId == null)) && !boardNeedsProblem(e, now, after[other], card)
      // Beelze: an attack involving this card, or an effect; Turbo Synchron: this card was attacking;
      // Damage = Reptile: a battle involving a Reptile monster.
      && (!e.selfBattled || !hurt.battle || involved(card)) && (!e.selfAttacked || (fought && isIt(card, fought.attackerId)))
      && (!e.battleRace || (fought && [fought.attackerId, fought.targetId].some((id) => id != null && (byId(id) || {}).race === e.battleRace))) && (e.damage !== 'battle' || hurt.battle) && (e.damage !== 'effect' || !hurt.battle);
    const what = `can be used: you took ${hurt.amount} ${hurt.battle ? 'battle ' : ''}damage`;
    (now.hand || []).forEach((card, i) => { if (card && mine(card)) add(card, 'tookDamage', { zone: 'hand', index: i, damage: hurt.amount, battleDamage: hurt.battle }, what, ok('hand', card)); });
    for (const [row, zone] of [['m1', 'monsters'], ['st', 'spelltraps']]) (now[row] || []).forEach((slot, i) => {
      const card = on(slot);
      if (card && !card.set && !card.negated && mine(card)) add(card, 'tookDamage', { zone, index: i, damage: hurt.amount, battleDamage: hurt.battle }, what, ok(zone, card));
    });
    // Turbo Synchron, destroyed by the battle it lost: from the graveyard.
    (now.graveyard || []).forEach((card, i) => { if (card && mine(card)) add(card, 'tookDamage', { zone: 'graveyard', index: i, damage: hurt.amount, battleDamage: hurt.battle }, what, ok('graveyard', card)); });
  }

  // Sent to the graveyard: from the field (it left your Monster or Spell & Trap Zones), or from
  // anywhere for "If this card is sent to the GY".
  const summoned = summonedInUpdate(before, after);
  const costs = paidAsCost(before, after);
  for (const { card, index } of arrivals(was.graveyard, now.graveyard)) {
    if (!mine(card)) continue;
    // It left the field: your zones, or your opponent's (a monster of yours they had taken).
    const heldByFoe = onField(before[other], card) && !onField(after[other], card);
    const fromField = (onField(was, card) && !onField(now, card)) || heldByFoe;
    // How: by battle (it was in the attack this update finished), or else by a card effect; and
    // whether it was the opponent's doing (a battle, or a move they made).
    const cause = inBattle(before, after, card) ? 'battle' : 'effect';
    // Discarded (it left your hand), or sent from the Deck (your Deck got smaller, and it came
    // from nowhere else you can see).
    const fromHand = (counts(was.hand).get(copyKey(card)) || 0) > (counts(now.hand).get(copyKey(card)) || 0);
    const fromDeck = !fromField && !fromHand && Number(now.deckCount) < Number(was.deckCount);
    const byOpponent = cause === 'battle' || madeBy(after, me) === 'opponent';
    const battled = cause === 'battle' ? battledWith(card) : null;
    const missed = isCost(costs, card) || (fromField && summoned);
    // Destroyed by battle with Guardian Baou and the like: its effects are negated.
    if (cause === 'battle' && fromField && finished) {
      const foeId = isIt(card, finished.attackerId) ? finished.targetId : finished.attackerId;
      const foeIn = (room) => { for (const b of [other, board]) for (const slot of (room[b] && room[b].m1) || []) { const c = on(slot); if (isIt(c, foeId)) return [c, room[b], room[b === other ? board : other]]; } return null; };
      const found2 = foeIn(after) || foeIn(before);
      // Diffusion Wave-Motion: this turn, what it destroys (card.waveTurn).
      if (found2 && ((found2[0].waveTurn != null && found2[0].waveTurn === (after.duel || {}).turn) || battleNegator(found2[0], found2[1], card, found2[2]))) continue;
    }
    // "If this card is destroyed and sent to the GY": by battle, or marked when a card or rule
    // destroyed it (card.destroyedTurn); sent any other way (Tributed, as a cost) it isn't.
    const destroyed = fromField && (cause === 'battle' || (card.destroyedTurn != null && (card.destroyedTurn === true || card.destroyedTurn === (after.duel && after.duel.turn))));
    // Dragunity Arma Leyvaten: the monsters that were equipped to it (self.wore).
    const wore = fromField ? (was.st || []).map(on).filter((c) => c && c.equipMonster && c.equippedTo && sameCopy(c.equippedTo, card)).map(copyKey) : [];
    add(card, 'graveyard', { zone: 'graveyard', index, ...(battled ? { battled } : {}), ...(wore.length ? { wore } : {}) }, cause === 'battle' && fromField ? 'was destroyed by battle' : 'was sent to the graveyard',
      (e) => (!e.left || leftFits(card, e.left, { turn: after.duel.turn, me, board })) && (!e.fromField || fromField)
        // "this card you control", "in your possession": not one the other player had taken.
        && !(heldByFoe && !e.heldBy && YOURS.test(String(card.desc || '')))
        // heldBy: whose side it was on when it left (the Dustons, Giant Kozaky: about its controller).
        && (!e.heldBy || (e.heldBy === 'theirs') === heldByFoe) && (!e.destroyed || destroyed) && (!e.cause || (e.cause === 'notBattle' ? cause !== 'battle' : fromField ? e.cause === cause : e.cause === 'effect' && !missed && !!card.sentBy && card.sentBy.turn === (after.duel && after.duel.turn))) && (!e.byOpponent || byOpponent)
        // Dark Mimic LV3: Summoned by the effect of "Dark Mimic LV1", or not.
        && (!(e.onlySummonedBy || e.notSummonedBy) || [was, before[other]].some((b) => ((b && b.m1) || []).map(on).some((c) => c && sameCopy(c, card) && (e.onlySummonedBy ? c.summonedBy && c.summonedBy.name === e.onlySummonedBy : !(c.summonedBy && c.summonedBy.name === e.notSummonedBy)))))
        // Vampire Vamp: it had a monster equipped by its effect.
        && (!e.hadEquipCard || [was, before[other]].some((b) => ((b && b.st) || []).some((s) => { const c = on(s); return c && !c.set && c.equippedTo && sameCopy(c.equippedTo, card); })))
        && (!e.hadEquips || (was.st || []).some((s) => { const c = on(s); return c && c.equipMonster && c.equippedTo && sameCopy(c.equippedTo, card); }))
        // Esper Girl: with a card it banished; House Duston: face-up when it was destroyed.
        && (!e.tuckedCard || (now.banishedZone || []).some((c) => c && isIt(card, c.tuckedBy)))
        && (!e.wasUp || (was.m1 || []).some((s) => on(s) && sameCopy(on(s), card) && !on(s).set))
        // A "Scrap" card's effect: another card that is known to have destroyed it this turn isn't one.
        && (!e.causeNamed || !(card.sentBy && card.sentBy.turn === (after.duel && after.duel.turn)) || String(card.sentBy.name || '').includes(e.causeNamed))
        && (!e.wasFlipped || [was, before[other]].some((b) => ((b && b.m1) || []).map(on).some((c) => c && sameCopy(c, card) && (c.flippedTurn != null || c.flipSummoned != null || (c.set && cause === 'battle')))))
        && (!e.wasAttack || [was, before[other]].some((b) => ((b && b.m1) || []).map(on).some((c) => c && sameCopy(c, card) && !c.set && !c.defensePosition)))
        && (!e.leftUp || [was, before[other]].some((b) => ['m1', 'st'].some((row) => ((b && b[row]) || []).some((s) => on(s) && sameCopy(on(s), card) && (!on(s).set || cause === 'battle')))))
        && (!e.fromSet || (was.st || []).some((s) => on(s) && sameCopy(on(s), card) && on(s).set))
        // Dragunity Javelin: from a Monster Zone, face-up.
        && (!e.fromMonsters || (was.m1 || []).some((s) => on(s) && sameCopy(on(s), card) && !on(s).set))
        // Sand Moth: a face-down monster; Kozaky's Self-Destruct Button: destroyed by its own player.
        && (!e.setMonster || (was.m1 || []).some((s) => on(s) && sameCopy(on(s), card) && on(s).set)) && (!e.byMe || !byOpponent)
        && (!e.fromHand || fromHand) && !(e.fromHand && fromHand && card.sentBy && card.sentBy.sent && card.sentBy.turn === after.duel.turn && /discard/i.test(e.text || '')) && (!e.fromDeck || fromDeck) && !(missed && optionalWhen(e)));
    // Face-down and attacked: the attack flipped it face-up before destroying it, so its FLIP
    // effect still activates, from the graveyard (Man-Eater Bug). Destroyed while face-down by a
    // card effect (Trap Hole), it was never flipped.
    // (Artifacts: a card Set in your Spell & Trap Zone, destroyed there: effect.fromSet.)
    const wasSet = (was.m1 || []).some((s) => on(s) && sameCopy(on(s), card) && on(s).set);
    if (cause === 'battle' && fromField && wasSet) add(card, 'flip', { zone: 'graveyard', index }, 'was flipped face-up by the attack and destroyed');
  }
  // Another monster destroyed (trigger otherDestroyed: Torrential Reborn, Verdant Sanctuary): a
  // monster that left either field for its owner's graveyard, by battle or marked destroyed. Offered
  // from your face-up cards on the field (not the destroyed monster itself).
  const destroyedNow = [];
  for (const [side, key] of [['mine', board], ['theirs', other]]) {
    for (const { card, index } of arrivals(before[key].graveyard, after[key].graveyard)) {
      const left = (onField(before[board], card) && !onField(after[board], card)) || (onField(before[other], card) && !onField(after[other], card));
      if (!left || !/Monster/.test(card.type || '')) continue;
      const cause = inBattle(before, after, card) ? 'battle' : 'effect';
      const marked = card.destroyedTurn != null && (card.destroyedTurn === true || card.destroyedTurn === (after.duel && after.duel.turn));
      if (cause === 'battle' || marked) destroyedNow.push({ card, side, index, cause });
    }
  }
  if (destroyedNow.length) {
    const byThem = madeBy(after, me) === 'opponent';
    for (const [row, zone] of [['m1', 'monsters'], ['st', 'spelltraps']]) {
      (now[row] || []).forEach((slot, i) => {
        const card = on(slot);
        if (!card || card.set || !mine(card)) return;
        for (const d of destroyedNow) {
          if (sameCopy(d.card, card)) continue;
          add(card, 'otherDestroyed', { zone, index: i, battled: { side: d.side, zone: 'graveyard', index: d.index, id: d.card.id, ...uidOf(d.card) } }, `saw ${d.card.name} destroyed`, (e) => {
            const w = e.watched || {};
            const { faceUp, ...filter } = w.filter || {};
            return (!w.side || w.side === d.side) && (!w.cause || w.cause === d.cause) && (!w.byOpponent || (d.cause === 'effect' && byThem)) && !(faceUp && d.cause === 'effect' && d.card.left && d.card.left.faceUp === false) && matchesFilter(d.card, filter);
          });
        }
      });
    }
    // Yellow Baboon: from the hand, for an effect used there.
    (now.hand || []).forEach((card, i) => {
      if (!card || !mine(card)) return;
      for (const d of destroyedNow) {
        add(card, 'otherDestroyed', { zone: 'hand', index: i, battled: { side: d.side, zone: 'graveyard', index: d.index, id: d.card.id, ...uidOf(d.card) } }, `saw ${d.card.name} destroyed`, (e) => {
          const w = e.watched || {};
          const { faceUp, ...filter } = w.filter || {};
          return (e.from || []).includes('hand') && (!w.side || w.side === d.side) && (!w.cause || w.cause === d.cause) && matchesFilter(d.card, filter);
        });
      }
    });
  }
  // Dark World Grimoire: monsters you discarded because of the hand size limit.
  const over = arrivals(was.graveyard, now.graveyard).map((a) => a.card).filter((c) => /Monster/.test(c.type || '') && c.limitTurn != null && c.limitTurn === (after.duel || {}).turn);
  if (over.length) (now.st || []).forEach((slot, i) => {
    const card = on(slot);
    if (card && !card.set && mine(card)) add(card, 'limitDiscard', { zone: 'spelltraps', index: i }, `saw ${over.map((c) => c.name).join(', ')} discarded`);
  });
  for (const { card, index } of arrivals(was.banishedZone, now.banishedZone)) {
    if (mine(card)) add(card, 'banished', { zone: 'banished', index }, 'was banished', (e) => (!e.fromGraveyard || (was.graveyard || []).some((c) => c && sameCopy(c, card)))
      // Dragunity Javelin: destroyed face-up in a Monster Zone, and banished instead (Macro Cosmos).
      && (!e.fromMonsters || (was.m1 || []).some((s) => on(s) && sameCopy(on(s), card) && !on(s).set))
      && (!e.destroyed || inBattle(before, after, card) || (card.destroyedTurn != null && (card.destroyedTurn === true || card.destroyedTurn === (after.duel && after.duel.turn)))));
  }

  // Iron Core Specimen Lab, on either side: each such monster's owner is asked.
  if (after.duel.phase === 'end') for (const lab of [board, other].flatMap((b) => ((after[b] || {}).st || []).map(on)).filter((c) => c && !c.set && !c.negated)) {
    for (const effect of triggeredEffects(lab, 'endDestroyed')) for (const [b] of [['graveyard'], ['banishedZone']]) for (const { card } of arrivals(was[b], now[b])) {
      if (!mine(card) || !matchesFilter(card, { named: effect.watchedName }) || !(card.destroyedTurn === true || card.destroyedTurn === after.duel.turn || inBattle(before, after, card))) continue;
      if (![was, before[other]].some((x) => ((x && x.m1) || []).some((s) => { const c = on(s); return c && !c.set && sameCopy(c, card); }))) continue;
      found.push({ card: lab, effect, self: null, what: `saw ${card.name} destroyed` });
    }
  }

  // Summoned or flipped face-up in a Monster Zone.
  const handBefore = counts(was.hand);
  const handNow = counts(now.hand);
  (now.m1 || []).forEach((slot, i) => {
    const card = on(slot);
    if (!card || card.set || !mine(card)) return;
    const old = on((was.m1 || [])[i]);
    if (old && sameCopy(old, card)) {
      if (old.set) {
        // Goblin Fan: "Its effects do not activate at that time" (a Flip Summoned Level 2 or lower monster).
        const fanned = card.flipSummoned != null && (Number(card.level) || 0) >= 1 && Number(card.level) <= 2 && [now, after[other]].some((b) => ((b && b.st) || []).some((s) => { const c = on(s); return c && !c.set && !c.negated && c.name === 'Goblin Fan'; }));
        if (!card.flipSilenced && !fanned) add(card, 'flip', { zone: 'monsters', index: i }, 'was flipped face-up');
        add(card, 'summoned', { zone: 'monsters', index: i }, 'was Flip Summoned', (e) => ['flip', 'normalOrFlip', 'all'].includes(e.how)
          // The Arcana Forces: "When this card is Summoned", in any way.
          || (e.how === 'any' && /^(?:When|If) this card is Summoned\b/i.test(e.text || '')));
      }
      return;
    }
    if (card.controlTaken) return; // its control changed: it wasn't Summoned
    // Only moved from another of your zones: nothing happened to it.
    if ((was.m1 || []).some((s, k) => k !== i && on(s) && sameCopy(on(s), card) && !(sameCopy(on((now.m1 || [])[k]), card)))) return;
    if (switchedSides(before, board, card)) return; // back under your control
    const fromHand = (handBefore.get(copyKey(card)) || 0) > (handNow.get(copyKey(card)) || 0);
    const special = !!card.specialSummoned || !fromHand;
    const frame = String(card.frameType || '').toLowerCase();
    // Brought back (Monster Reborn on Black Rose Dragon): Special Summoned, but not Synchro Summoned.
    const revived = ['graveyard', 'banished'].includes(card.summonedFrom) || [was, before[other]].some((b) => ['graveyard', 'banishedZone'].some((z) => ((b && b[z]) || []).some((c) => c && sameCopy(c, card))));
    const how = revived ? null : { synchro: 'synchro', xyz: 'xyz', fusion: 'fusion', ritual: 'ritual' }[frame];
    const tribute = !special && fromHand && Number(card.level) >= 5;
    // Tiger Dragon: the monsters that left your field with it (its Tributes), by Type.
    const tributeRaces = (was.m1 || []).map(on).filter((c) => c && c.exists && !(now.m1 || []).some((x) => sameCopy(on(x), c))).map((c) => c.race);
    add(card, 'summoned', { zone: 'monsters', index: i }, special ? 'was Special Summoned' : 'was Normal Summoned', (e) => (e.cameBack && !card.cameBack) || (e.noTributes && (card.tributeSummoned || tribute && tributeRaces.length)) || (e.withMaterial && !(card.xyzMaterials || []).some((x) => x && x.name === e.withMaterial)) ? false : e.how === 'any' || e.how === 'all'
      || (e.how === 'special' && special) || (how && e.how === how && special)
      || ((e.how === 'normal' || e.how === 'normalOrFlip') && !special) || (e.how === 'tribute' && tribute && (!e.tributeRace || tributeRaces.includes(e.tributeRace))));
  });

  // Effects an Xyz Monster just Xyz Summoned gained from its materials (xyz-grants.js).
  (now.m1 || []).forEach((slot, i) => {
    const card = on(slot);
    if (!card || card.set || card.negated || !mine(card) || !/xyz/i.test(card.frameType || '') || !(card.xyzMaterials || []).length || onField(was, card) || onField(before[other], card)) return;
    for (const { by, effect } of grantedOnSummon(card)) found.push({ card, effect, self: { side: 'mine', zone: 'monsters', index: i, id: card.id, card }, what: `was Xyz Summoned with ${by}` });
  });

  // (Dark Voltanis: from the hand, after your own.)
  // A Counter Trap that has just resolved (trigger counterTrap: Meltiel, Layard, Synthetic Seraphim): it went
  // from a Spell & Trap Zone to its owner's graveyard, and wasn't destroyed there.
  const countered = [board, other].flatMap((b) => arrivals((before[b] || {}).graveyard, (after[b] || {}).graveyard)).map((x) => x.card)
    .filter((c) => /Trap/.test(c.type || '') && c.race === 'Counter' && c.destroyedTurn == null && [before[board], before[other]].some((b) => ((b && b.st) || []).some((z) => { const o = on(z); return o && sameCopy(o, c); })));
  for (const c of countered) for (const [row, zone] of [['m1', 'monsters'], ['st', 'spelltraps']]) (now[row] || []).forEach((slot, i) => {
    const card = on(slot);
    if (card && !card.set && !card.negated && mine(card) && onField(was, card)) add(card, 'counterTrap', { zone, index: i }, `saw ${c.name} resolve`, (e) => !boardNeedsProblem(e, now, after[other], card));
  });
  for (const c of countered.filter(mine).slice(0, 1)) (now.hand || []).forEach((card, i) => { if (card && mine(card)) add(card, 'counterTrap', { zone: 'hand', index: i }, `saw ${c.name} resolve`, (e) => (e.from || []).includes('hand')); });

  // Another monster Summoned (trigger otherSummoned: King Tiger Wanghu, Future Visions): a monster
  // newly face-up in either player's Monster Zone, offered to your face-up cards on the field.
  const summonedNow = [];
  for (const [side, key] of [['mine', board], ['theirs', other]]) {
    const b0 = before[key] || {}, b1 = after[key] || {};
    const hand0 = counts(b0.hand), hand1 = counts(b1.hand);
    (b1.m1 || []).forEach((slot, i) => {
      const card = on(slot);
      if (!card || card.set) return;
      const old = on((b0.m1 || [])[i]);
      if (old && sameCopy(old, card)) { if (old.set) summonedNow.push({ card, side, index: i, how: 'flip' }); return; }
      if (card.controlTaken || switchedSides(before, key, card)) return;
      if ((b0.m1 || []).some((s) => on(s) && sameCopy(on(s), card))) return; // moved between zones
      const fromHand = (hand0.get(copyKey(card)) || 0) > (hand1.get(copyKey(card)) || 0);
      summonedNow.push({ card, side, index: i, how: card.specialSummoned || !fromHand ? 'special' : 'normal' });
    });
  }
  if (summonedNow.length) {
    // Harpies' Hunting Ground on the other player's field: "The player who conducted the Summon ..." (eitherField).
    for (const slot of (after[other] && after[other].st) || []) {
      const card = on(slot);
      if (!card || card.set || card.negated) continue;
      for (const effect of triggeredEffects(card, 'otherSummoned').filter((e) => e.eitherField)) for (const d of summonedNow) {
        const w = effect.watched || {};
        if (w.side && w.side !== d.side) continue;
        if ((w.how && !w.how.includes(d.how)) || !matchesFilter(d.card, w.filter || {})) continue;
        found.push({ card, effect, self: null, what: `saw ${d.card.name} Summoned` });
      }
    }
    for (const [row, zone] of [['m1', 'monsters'], ['st', 'spelltraps']]) {
      (now[row] || []).forEach((slot, i) => {
        const card = on(slot);
        if (!card || card.set || !mine(card)) return;
        for (const d of summonedNow) {
          if (sameCopy(d.card, card)) continue;
          add(card, 'otherSummoned', { zone, index: i, battled: { side: d.side, zone: 'monsters', index: d.index, id: d.card.id, ...uidOf(d.card) } }, `saw ${d.card.name} Summoned`, (e) => {
            const w = e.watched || {};
            if (w.together || w.ritualBySelf || (w.sameAttribute && d.card.attribute !== card.attribute)) return false;
            const { faceUp, ...filter } = w.filter || {};
            return (!w.side || w.side === d.side) && (!w.how || w.how.includes(d.how)) && matchesFilter(d.card, filter);
          });
        }
        // "monster(s)" (Shining Elf, Dice-nied): used once for every monster Summoned together (self.gained).
        for (const effect of triggeredEffects(card, 'otherSummoned').filter((e) => e.watched && e.watched.together)) {
          const w = effect.watched, fit = summonedNow.filter((d) => !sameCopy(d.card, card) && (!w.side || w.side === d.side) && (!w.how || w.how.includes(d.how)) && matchesFilter(d.card, w.filter || {}));
          if (fit.length) add(card, 'otherSummoned', { zone, index: i, gained: fit.map((d) => copyKey(d.card)) }, `saw ${fit.map((d) => d.card.name).join(' and ')} Summoned`, (e) => e.text === effect.text);
        }
      });
    }
  }

  // Dawn of the Herald: "When "Herald of Perfection" is Ritual Summoned by this card's effect": from
  // your graveyard, on a monster Ritual Summoned with this card (card.ritualBy, the Spell's id).
  for (const d of summonedNow) {
    if (!d.card.ritualBy || d.side !== 'mine') continue;
    (now.graveyard || []).forEach((card, i) => {
      if (!card || !mine(card) || !isIt(card, d.card.ritualBy)) return;
      add(card, 'otherSummoned', { zone: 'graveyard', index: i, battled: { side: d.side, zone: 'monsters', index: d.index, id: d.card.id, ...uidOf(d.card) } }, `Ritual Summoned ${d.card.name}`, (e) => {
        const w = e.watched || {};
        const { faceUp, ...filter } = w.filter || {};
        return !!w.ritualBySelf && (e.from || []).includes('graveyard') && matchesFilter(d.card, filter);
      });
    });
  }

  // From your graveyard, for an effect used there (Rank-Up-Magic Argent Chaos Force).
  for (const d of summonedNow) {
    (now.graveyard || []).forEach((card, i) => {
      if (!card || !mine(card) || sameCopy(card, d.card)) return;
      add(card, 'otherSummoned', { zone: 'graveyard', index: i, battled: { side: d.side, zone: 'monsters', index: d.index, id: d.card.id, ...uidOf(d.card) } }, `saw ${d.card.name} Summoned`, (e) => {
        const w = e.watched || {};
        const { faceUp, ...filter } = w.filter || {};
        return !w.ritualBySelf && (e.from || []).every((z) => z === 'graveyard') && (!w.side || w.side === d.side) && (!w.how || w.how.includes(d.how)) && matchesFilter(d.card, filter);
      });
    });
  }

  // Whether the finished attack's two monsters battled: both were there for it, and it wasn't stopped,
  // ended by the server (saving.js, which only logs it) or turned on another monster (clashBattle).
  const endedIn = (room) => ((room.duel.log || []).filter((l) => l && /^The attack ended/.test(l.text || ''))).map((l) => l.at);
  const clashedNow = (c) => c.clashed != null && (c.clashed === true || c.clashed === finished.at);
  const wereThere = () => { const from = finished.by === me ? board : other, to = finished.by === me ? other : board; return isIt(on(((before[from] || {}).m1 || [])[finished.attackerIndex]), finished.attackerId) && isIt(on(((before[to] || {}).m1 || [])[finished.targetIndex]), finished.targetId); };
  const battleHeld = !!finished && finished.targetId != null && fought(before, after) && wereThere()
    && !endedIn(after).some((at) => !endedIn(before).includes(at))
    && ![board, other].some((b) => arrivals((before[b] || {}).graveyard, (after[b] || {}).graveyard).some((a) => isIt(a.card, finished.attackerId) && clashedNow(a.card)));
  // Red-Eyes Zombie Dragon: only for a monster of its Type (effect.battledRace). Brain Golem: a LIGHT
  // monster; Alien Hunter: one with an A-Counter.
  const killFits = (dead) => (e) => (!e.battledRace || String(dead.race || '').toLowerCase() === e.battledRace.toLowerCase())
    && (!e.battledAttribute || dead.attribute === e.battledAttribute) && (!e.targetFaceDown || !!dead.set || (dead.flippedTurn != null && dead.flippedTurn === after.duel.turn)) && (!e.battledACounter || (!!dead.aCounter && Number(dead.counters) > 0));

  // Destroyed a monster by battle: your attack's target went to its owner's graveyard and your
  // attacker is still on the field.
  const attack = before.duel.pendingAttack;
  if (attack && attack.by === me && attack.targetId != null && !after.duel.pendingAttack) {
    const target = on((before[other].m1 || [])[attack.targetIndex]);
    const stillThere = on((after[other].m1 || [])[attack.targetIndex]);
    // Its owner's: yours, for a monster your opponent had taken from you (Creature Swap).
    const toGraveyard = [other, board].some((b) => arrivals((before[b] || {}).graveyard, (after[b] || {}).graveyard).some((a) => isIt(a.card, attack.targetId)));
    const attacker = on((now.m1 || [])[attack.attackerIndex]);
    if (target && !(stillThere && sameCopy(stillThere, target)) && toGraveyard && isIt(attacker, attack.attackerId)) {
      add(attacker, 'battleKill', { zone: 'monsters', index: attack.attackerIndex, battled: locate(after, attack.targetId, board, other) }, `destroyed ${target.name} by battle`, killFits(target));
    }
  }
  // ... or your monster was attacked, and destroyed the attacker (Nova Master, Volcanic Doomfire). Not
  // what only an attacker can do: attack again ("this attacking card": Nitro Warrior), or "When this
  // card attacks ..." (Ally of Justice Field Marshal).
  if (battleHeld && finished.by !== me) {
    const dead = on(before[other].m1[finished.attackerIndex]), killer = on((now.m1 || [])[finished.targetIndex]);
    const at = locate(after, finished.attackerId, board, other);
    if (killer && !killer.set && isIt(killer, finished.targetId) && at && at.zone === 'graveyard') {
      add(killer, 'battleKill', { zone: 'monsters', index: finished.targetIndex, battled: at }, `destroyed ${dead.name} by battle`,
        (e) => !e.selfAttacked && !(e.steps || []).some((s) => s.do === 'attackTwice') && killFits(dead)(e));
    }
  }
  // Armory Arm: "If that target destroys a monster by battle and sends it to the Graveyard": your card
  // equipped to a monster that just did, in either player's attack.
  if (battleHeld) {
    for (const [killer, dead] of [[finished.attackerId, finished.targetId], [finished.targetId, finished.attackerId]]) {
      const at = locate(after, dead, board, other), by = locate(after, killer, board, other);
      if (!at || at.zone !== 'graveyard' || !by || by.zone !== 'monsters') continue;
      (now.st || []).forEach((slot, i) => {
        const card = on(slot);
        if (card && !card.set && !card.negated && mine(card) && card.equippedTo && worn(card, killer)) add(card, 'equippedKill', { zone: 'spelltraps', index: i, battled: at }, 'saw the monster it is equipped to destroy a monster by battle');
      });
    }
  }
  // An attack your opponent just declared: on the monster it targets ("When this card is targeted
  // for an attack") and your face-up monsters ("When an opponent's monster declares an attack").
  // (One that attacks instead of another isn't declared again: Dark Spirit of the Silent.)
  const declared = after.duel.pendingAttack && !after.duel.pendingAttack.instead ? after.duel.pendingAttack : null;
  const wasAttack = before.duel.pendingAttack;
  if (declared && declared.by !== me && declared.status === 'declared' && !(wasAttack && wasAttack.status !== 'own' && wasAttack.attackerId === declared.attackerId && wasAttack.by === declared.by)) {
    const direct = declared.targetId == null;
    const attacker = locate(after, declared.attackerId, board, other);
    (now.m1 || []).forEach((slot, i) => {
      const card = on(slot);
      // Kiseitai, Blast Sphere: attacked while face-down.
      if (card && card.set && mine(card) && !direct && isIt(card, declared.targetId) && i === declared.targetIndex) add(card, 'attackedFaceDown', { zone: 'monsters', index: i, ...(attacker ? { battled: attacker } : {}) }, 'was attacked face-down');
      if (!card || card.set || !mine(card)) return;
      const self = { zone: 'monsters', index: i, ...(attacker ? { battled: attacker } : {}) };
      if (!direct && isIt(card, declared.targetId)) add(card, 'attackTargeted', self, 'was targeted for an attack');
      add(card, 'attackDeclared', self, `saw ${declared.attackerName || 'a monster'} declare an attack`, (e) => (!e.direct || direct)
        // Crystal Beast Amber Mammoth: "When another face-up "Crystal Beast" monster you control is targeted for an attack".
        && (!e.otherTargeted || (!direct && !isIt(card, declared.targetId) && (now.m1 || []).some((s) => { const t = on(s); return t && !t.set && isIt(t, declared.targetId) && matchesFilter(t, e.otherTargeted); }))));
    });
    // Your face-up Spells and Traps (Jam Defender, Astral Barrier).
    (now.st || []).forEach((slot, i) => {
      const card = on(slot);
      if (!card || card.set || card.negated || !mine(card) || RESPONSES[card.name]) return;
      add(card, 'attackDeclared', { zone: 'spelltraps', index: i, ...(attacker ? { battled: attacker } : {}) }, `saw ${declared.attackerName || 'a monster'} declare an attack`, (e) => (e.from || []).includes('spelltraps') && !!e.onYourMonster && (!e.onYourMonsterFits || (now.m1 || []).some((s) => { const t = on(s); return t && isIt(t, declared.targetUid || declared.targetId) && matchesFilter(t, e.onYourMonsterFits); })) && (!e.direct || direct) && (!direct || e.orDirect));
    });
    // From the hand (Gentlemander, Junk Defender). Battle Fader and the like are answered from the
    // attack response list (RESPONSES), so they aren't offered here as well.
    (now.hand || []).forEach((card, i) => {
      if (!card || !mine(card) || RESPONSES[card.name]) return;
      // Vivid Knight: your monster under attack (self.battling), if it's the kind asked for (otherTargeted).
      // Ogre of the Scarlet Sorrow: the first monster that attacked directly, and its ATK and DEF now.
      const first = direct ? firstDirect(after.duel, declared) : null, there = first && firstDirectNow(after[other], first), like = there && currentStats(after, other, there.index);
      const at = direct ? -1 : (now.m1 || []).findIndex((s) => { const t = on(s); return t && t.exists && isIt(t, declared.targetId); }), aimed = at > 0 ? on(now.m1[at]) : null;
      add(card, 'attackDeclared', { zone: 'hand', index: i, ...(like ? { firstDirect: { atk: like.atk, def: like.def } } : {}), ...(attacker ? { battled: attacker } : {}), ...(aimed ? { battling: { side: 'mine', zone: 'monsters', index: at, id: aimed.id, ...uidOf(aimed) } } : {}) }, `can answer ${declared.attackerName || 'the'} attack`,
        (e) => (e.from || []).includes('hand') && (!e.direct || direct) && (!e.secondDirect || first) && (!e.otherTargeted || (aimed && !aimed.set && matchesFilter(aimed, e.otherTargeted))));
    });
  }
  // Battled (D.D. Warrior Lady): an attack between this card and an opponent's monster finished.
  // This card is where it is now: still in its Monster Zone, or in your graveyard.
  if (finished && finished.targetId != null) {
    for (const id of [finished.attackerId, finished.targetId]) {
      const at = locate(after, id, board, other);
      if (!at || at.side !== 'mine') continue;
      const card = at.zone === 'monsters' ? on(now.m1[at.index]) : now.graveyard[at.index];
      if (!card || !mine(card)) continue;
      const battled = battledWith(card);
      const foe = battled ? (battled.zone === 'monsters' ? on(((after[battled.side === 'mine' ? board : other] || {}).m1 || [])[battled.index]) : ((after[battled.side === 'mine' ? board : other] || {}).graveyard || [])[battled.index]) : null;
      const race = String((foe && foe.race) || '').toLowerCase();
      add(card, 'battled', { zone: at.zone, index: at.index, ...(battled ? { battled } : {}) }, 'battled',
        (e) => (!e.foeDefense || (id === finished.attackerId && !!(on(((before[other] || {}).m1 || [])[finished.targetIndex]) || {}).defensePosition)) && (!e.attacked || id === finished.targetId) && (!e.attacker || id === finished.attackerId) && (!e.races || e.races.some((r) => r.toLowerCase() === race))
          && (!e.defense || (at.zone === 'monsters' ? !!card.defensePosition : (was.m1 || []).some((s) => on(s) && sameCopy(on(s), card) && on(s).defensePosition))) && (!e.foeEffect || isEffectMonster(foe))
          && (!e.survived || (battled && battled.zone === 'monsters')) && (!e.stands || at.zone === 'monsters')
          && (!e.lost || at.zone === 'graveyard') // Ally Salvo: destroyed by that battle
          // Marshmallon: it was face-down when it was attacked.
          && (!e.wasFaceDown || (was.m1 || []).some((s) => on(s) && sameCopy(on(s), card) && on(s).set))
          && (!e.foeHasLevel || (foe && Number(foe.level) > 0 && !/xyz|link/i.test(foe.frameType || foe.type || '')))
          // Garmr: "a Level 4 or lower monster"; Karakuri Spider: "a DARK monster".
          && (!e.foeLevelMax || (foe && Number(foe.level) > 0 && Number(foe.level) <= e.foeLevelMax))
          // Xyz Avenger: by the Rank of the Xyz Monster it battled.
          && (!e.foeRanks || (foe && /xyz/i.test(foe.type || '') && Number(foe.level) >= e.foeRanks[0] && Number(foe.level) <= e.foeRanks[1]))
          && (!e.foeAttribute || (foe && String(foe.attribute || '').toUpperCase() === e.foeAttribute))
          // Thousand Needles: this card's DEF is higher than the attacker's ATK; Driven Daredevil: the
          // attacker had higher ATK than this card.
          && (!e.defAbove || (foe && Number(card.def) > Number(foe.atk)))
          && (!e.foeHigherAtk || (foe && Number(foe.atk) > Number(card.atk))));
    }
  }
  // Amazoness Sage, Cyclone Blade: "if this card attacked", also when it attacked directly.
  if (finished && finished.targetId == null) {
    const at = locate(after, finished.attackerId, board, other), card = at && at.side === 'mine' && at.zone === 'monsters' ? on(now.m1[at.index]) : null;
    if (card && !card.set && !card.negated && mine(card)) add(card, 'battled', { zone: 'monsters', index: at.index }, 'attacked directly', (e) => !!e.orDirect);
    (now.st || []).forEach((slot, i) => {
      const eq = on(slot);
      if (eq && !eq.set && !eq.negated && mine(eq) && eq.equippedTo && worn(eq, finished.attackerId)) add(eq, 'equippedBattled', { zone: 'spelltraps', index: i }, 'saw the monster it is equipped to attack directly', (e) => !!e.orDirect);
    });
  }
  // Amazoness Heirloom: the monster this card is equipped to attacked a monster.
  if (finished && finished.targetId != null) {
    (now.st || []).forEach((slot, i) => {
      const card = on(slot);
      if (!card || !card.exists || card.set || card.negated || !mine(card) || !card.equippedTo) return;
      // Light Laser, Ancient Gear Fist (eitherRole): also when the equipped monster was the one attacked.
      const attacked = !worn(card, finished.attackerId) && worn(card, finished.targetId);
      if (!attacked && !worn(card, finished.attackerId)) return;
      const foeId = attacked ? finished.attackerId : finished.targetId, at = locate(after, foeId, board, other);
      if (at && at.zone !== 'monsters' && !attacked) add(card, 'equippedBattled', { zone: 'spelltraps', index: i }, 'saw the monster it is equipped to attack', (e) => !!e.orDirect); // Cyclone Blade
      if (at && at.zone === 'monsters') add(card, 'equippedBattled', { zone: 'spelltraps', index: i, battled: { side: at.side, zone: at.zone, index: at.index, id: foeId } }, `saw the monster it is equipped to ${attacked ? 'battle' : 'attack'} a monster`, (e) => !attacked || !!e.eitherRole);
    });
  }
  // The monster they attacked was yours and it did the damage (Elemental HERO Voltic, Magna Drago).
  if (attack && attack.by !== me && attack.targetId != null && !after.duel.pendingAttack && !vassalHit(before, other)) {
    const target = on((now.m1 || [])[attack.targetIndex]), stood = on((was.m1 || [])[attack.targetIndex]);
    const lost = Number(before[other].lifePoints) - Number(after[other].lifePoints);
    if (isIt(target, attack.targetId) && isIt(stood, attack.targetId) && !stood.set && !target.negated && lost > 0) {
      const battled = locate(after, attack.attackerId, board, other);
      add(target, 'battleDamage', { zone: 'monsters', index: attack.targetIndex, ...(battled ? { battled } : {}) }, `inflicted ${lost} battle damage`, (e) => !e.direct && !/by attacking|when this (?:card attacks|attacking card)/i.test(e.text || ''));
    }
  }
  // Inflicted battle damage: your attack finished and your opponent's LP went down. A direct
  // attack has no target.
  if (attack && attack.by === me && !after.duel.pendingAttack && !vassalHit(before, other)) {
    const attacker = on((now.m1 || [])[attack.attackerIndex]);
    const lost = Number(before[other].lifePoints) - Number(after[other].lifePoints);
    if (isIt(attacker, attack.attackerId) && lost > 0) {
      const direct = attack.targetId == null;
      const battled = direct ? null : locate(after, attack.targetId, board, other);
      add(attacker, 'battleDamage', { zone: 'monsters', index: attack.attackerIndex, ...(battled ? { battled } : {}) }, `inflicted ${lost} battle damage`, (e) => (!e.direct || direct) && !(e.notDirect && direct));
    }
    // Robbin' Goblin: your face-up cards that happen each time one of your monsters does it.
    const hitter = on((was.m1 || [])[attack.attackerIndex]);
    if (isIt(hitter, attack.attackerId) && lost > 0) {
      for (const [row, zone] of [['st', 'spelltraps'], ['m1', 'monsters']]) {
        (now[row] || []).forEach((slot, i) => {
          const card = on(slot);
          if (!card || card.set || !mine(card)) return;
          add(card, 'anyBattleDamage', { zone, index: i, damage: lost }, `saw ${hitter.name} inflict ${lost} battle damage`, (e) => (!e.race || String(hitter.race || '').toLowerCase() === e.race.toLowerCase()) && (!e.notSelfHitter || !sameCopy(hitter, card)));
        });
      }
    }
  }
  // A phase starting: "During your End Phase:", "During each of your opponent's Standby Phases:",
  // "At the end of the Battle Phase, if this card attacked or was attacked:". From your face-up
  // cards, and from your graveyard for those used there ("if this card is in your GY").
  const phase = (() => {
    const a = before.duel, b = after.duel;
    if (a.phase === 'battle' && b.phase !== 'battle' && a.turn === b.turn) return 'battleEnd';
    if (b.phase !== a.phase || b.turn !== a.turn) return ['draw', 'standby', 'end'].includes(b.phase) ? b.phase : null;
    return null;
  })();
  if (phase) {
    const turnOk = (e) => !e.turn || e.turn === 'both' || (e.turn === 'mine') === (after.duel.turnPlayer === me);
    const record = (phase === 'battleEnd' ? before.duel : after.duel).battled;
    const thisTurn = record && record.turn === (phase === 'battleEnd' ? before.duel.turn : after.duel.turn) ? record : null;
    const killed = (thisTurn && (thisTurn.killUids || thisTurn.kills)) || [];
    const battledIds = (thisTurn && (thisTurn.uids || thisTurn.ids)) || [];
    const nsDuel = phase === 'battleEnd' ? before.duel : after.duel;
    const ns = nsDuel.normalSummon && nsDuel.normalSummon.turn === nsDuel.turn ? nsDuel.normalSummon : null;
    const test = (card, where) => (e) => e.phase === phase && turnOk(e) && (e.left ? e.left.to === where : (e.from || []).includes(where))
      && (!e.killed || hasIt(killed, card)) && (!e.battledThisTurn || hasIt(battledIds, card)) && (!e.selfDefense || (!!card.defensePosition && !card.set)) && !byServer(card, e)
      && (!e.left || leftFits(card, e.left, { turn: after.duel.turn, me, board }))
      && (!e.selfSpecial || card.specialSummoned) && (!e.ownWay || !card.summonedBy)
      // Don Thousand's Throne: only after battle damage this turn.
      && (!e.paidLastTurn || paidLastTurn(card, after.duel.turn) > 0)
      && (!e.wasHit || (!!card.hits && card.hits.turn === after.duel.turn))
      // Ectoplasmer, Unification, Sargasso: only when the turn player controls such a monster.
      && (!e.turnPlayerHas || (after[after.duel.turnPlayer === me ? board : other].m1 || []).map(on).some((c) => c && c.exists && !(e.turnPlayerHas.faceUp && c.set) && matchesFilter(c, e.turnPlayerHas)))
      // Manticore of Darkness: sent to the graveyard this turn; Fear Monger: destroyed by battle since your last Standby Phase.
      && (!e.leftThisTurn || (card.left && card.left.turn === nsDuel.turn && card.left.to === where))
      && (!e.lostInBattle || (card.killedBy && card.killedBy.turn >= nsDuel.turn - 2))
      && !(e.ownNeeds && e.ownNeeds.levelBelow && (Number(card.levelNow || card.level) || 0) >= e.ownNeeds.levelBelow)
      && (!e.marked || !!card[e.marked])
      // Fire King Avatar Barong: destroyed by a card effect since the last Standby Phase.
      && (!e.ruinedLast || (Number(card.destroyedTurn) >= nsDuel.turn - Number(e.ruinedLast) && !(card.killedBy && card.killedBy.turn === card.destroyedTurn)))
      // Sun Dragon Inti: destroyed last turn, in any way. Malice Doll of Demise: sent from the field by such a card's effect since your last Standby Phase.
      && (!e.lostLast || [card.destroyedTurn, card.killedBy && card.killedBy.turn].some((t) => t != null && Number(t) === nsDuel.turn - 1))
      && (!e.sentLast || (!!card.sentBy && !!card.wentToGrave && card.wentToGrave.turn === card.sentBy.turn && card.sentBy.turn >= nsDuel.turn - 2 && new RegExp(e.sentLast.type).test(card.sentBy.type || '') && card.sentBy.race === e.sentLast.race))
      // Skystarray: it hit directly this turn. Dark Lucius: in your next turn after it destroyed a monster by battle.
      && (!e.hitNow || card[e.hitNow === 'any' ? 'hitTurn' : 'hitDirect'] === nsDuel.turn) && (!e.slewLast || (card.slewTurn != null && nsDuel.turn > card.slewTurn && nsDuel.turn <= card.slewTurn + 2))
      // Poison Chain: "if you did not attack" (in your own turn, every battle is one of your attacks).
      && (!e.noAttacksNow || !battledIds.length)
      && (!e.lastTurnSummoned || (card.summonedTurn != null && card.summonedTurn === nsDuel.turn - 1))
      && (!e.destroyedThisTurn || card.destroyedTurn === true || card.destroyedTurn === after.duel.turn)
      && (!e.controlNone || ![].concat(e.controlNone).some((f) => [...(now.m1 || []).map(on), ...(f.anyFace ? (now.st || []).map(on).map(asSpellTrap) : [])].some((c) => c && c.exists && (f.anyFace || !c.set) && matchesFilter(c, f))))
      && (!e.selfNormal || (ns && ns.by === me && (sameCopy(ns, card) || ns.name === card.name))) && (!e.noNormal || !(ns && ns.by === me))
      && (!e.summonedThisTurn || card.summonedTurn === nsDuel.turn) && (!e.flippedThisTurn || [card.flippedTurn, card.flipSummoned].includes(nsDuel.turn))
      && (!e.arrivedThisTurn || (card.summonedTurn === nsDuel.turn && !card.specialSummoned) || [card.flippedTurn, card.flipSummoned].includes(nsDuel.turn))
      && !(e.markedBefore && card[e.marked] === nsDuel.turn)
      // Wind-Up Zenmaines: its "detach 1 material instead" was used this turn (card.savedTurn).
      && (!e.selfSavedThisTurn || card.savedTurn === after.duel.turn)
      && (!e.selfActivatedThisTurn || card.selfActivatedTurn === after.duel.turn);
    const said = { draw: 'Draw Phase', standby: 'Standby Phase', end: 'End Phase', battleEnd: 'end of the Battle Phase' }[phase];
    for (const [row, zone] of [['m1', 'monsters'], ['st', 'spelltraps']]) {
      (now[row] || []).forEach((slot, i) => {
        const card = on(slot);
        if (!card || card.set || !mine(card) || card.negated) return;
        add(card, 'phase', { zone, index: i }, `can use its effect: it's the ${said}`, test(card, zone));
      });
    }
    (now.graveyard || []).forEach((card, i) => {
      if (card && mine(card)) add(card, 'phase', { zone: 'graveyard', index: i }, `is in your graveyard: it's the ${said}`, test(card, 'graveyard'));
    });
    // Ghostrick Doll: flipped face-up this turn (duel.did.dolls); its effect is carried out wherever it is now.
    if (phase === 'end') for (const d of ((after.duel.did && after.duel.did.turn === nsDuel.turn && after.duel.did.dolls) || []).filter((x) => x.by === me)) {
      const places = [board, other].flatMap((b) => [...((after[b] || {}).m1 || []).map((s, index) => ({ c: on(s), zone: 'monsters', index, b })), ...['graveyard', 'banishedZone', 'hand'].flatMap((z) => ((after[b] || {})[z] || []).map((c, index) => ({ c, zone: z === 'banishedZone' ? 'banished' : z, index, b })))]);
      const p = places.find((x) => x.c && copyKey(x.c) === d.key);
      if (!p || (p.b === board && p.zone === 'monsters' && !p.c.set && !p.c.negated)) continue;
      for (const effect of triggeredEffects({ ...p.c, set: false }, 'phase').filter((e) => e.flippedThisTurn)) found.push({ card: { ...p.c, set: false }, effect, self: null, what: 'was flipped face-up this turn: it\'s the End Phase' });
    }
    // Golden Ladybug: from your hand.
    (now.hand || []).forEach((card, i) => {
      if (card && mine(card)) add(card, 'phase', { zone: 'hand', index: i }, `is in your hand: it's the ${said}`, test(card, 'hand'));
    });
    // D.D. Survivor, D.D. Scout Plane: from your banished cards, face-up.
    (now.banishedZone || []).forEach((card, i) => {
      if (card && !card.set && mine(card)) add(card, 'phase', { zone: 'banished', index: i }, `is banished: it's the ${said}`, test(card, 'banished'));
    });
  }
  // "When this card declares an attack:": your attack, just declared.
  if (declared && declared.by === me && declared.status === 'declared' && !(wasAttack && wasAttack.status !== 'own' && wasAttack.attackerId === declared.attackerId && wasAttack.by === declared.by)) {
    // Battlin' Boxer Cheat Commissioner: another monster of yours attacks.
    const striker = (now.m1 || []).map(on).find((c) => isIt(c, declared.attackerId));
    (now.m1 || []).forEach((slot, i) => {
      const card = on(slot);
      if (card && !card.set && !card.negated && mine(card) && striker && !isIt(card, declared.attackerId)) add(card, 'attackDeclared', { zone: 'monsters', index: i }, `saw ${striker.name} declare an attack`, (e) => !!e.otherAttacks && matchesFilter(striker, e.otherAttacks));
    });
    const i = (now.m1 || []).findIndex((slot) => isIt(on(slot), declared.attackerId));
    const card = i >= 0 ? on(now.m1[i]) : null;
    if (card && !card.set && mine(card)) {
      const direct = declared.targetId == null;
      const target = direct ? null : locate(after, declared.targetId, board, other);
      add(card, 'attacks', { zone: 'monsters', index: i, ...(target ? { battled: target } : {}) }, `declared an attack${declared.targetName ? ` on ${declared.targetName}` : ''}`, (e) => (!e.onMonster || !direct) && (!e.theirsMin || (after[other].m1 || []).map(on).filter(Boolean).length >= e.theirsMin) && (!e.foeIs || (target && matchesFilter(on(after[other].m1[declared.targetIndex]), e.foeIs))));
    }
  }
  // The moments the reader keeps as words (effect.whenText): moments.js. One the timing was missed for
  // (Tributed or paid as a cost, "When ... : You can") isn't offered.
  for (const t of findMoments(before, after, { me, board })) {
    if (ownNeedsProblem(t.effect, after[board], t.card, after.duel, after[other])) continue; // the B.E.S. ships
    const gone = t.self.zone === 'graveyard' && onField(was, t.card) && !onField(now, t.card);
    if (gone && optionalWhen(t.effect) && (isCost(costs, t.card) || summoned) && !/Synchro Material|Synchro Summon|to activate/i.test(t.effect.momentText || '')) continue;
    if (!found.some((o) => sameCopy(o.card, t.card) && o.effect.text === t.effect.text && o.self.zone === t.self.zone && o.self.index === t.self.index)) found.push(t);
  }
  return found;
}

// The duel log's note when a card misses the timing: it went from the field to the graveyard in
// this update as a cost, or as a Tribute or material for a Summon made in the same update, and it
// has a "When ... : You can" graveyard effect that's therefore not offered.
//   missedTimingNotes(before, after) -> ['Dupe Frog missed the timing: ...']
export function missedTimingNotes(before, after) {
  [before, after] = byCopy(before, after);
  if (!before || !after || !before.duel || !after.duel || after.duel.result) return [];
  const summoned = summonedInUpdate(before, after);
  const costs = paidAsCost(before, after);
  if (!summoned && !costs.size) return [];
  const notes = [];
  for (const board of ['hostBoard', 'guestBoard']) {
    const other = board === 'hostBoard' ? 'guestBoard' : 'hostBoard';
    const was = before[board], now = after[board];
    if (!was || !now) continue;
    for (const { card } of arrivals(was.graveyard, now.graveyard)) {
      const fromField = (onField(was, card) && !onField(now, card)) || (onField(before[other], card) && !onField(after[other], card));
      if (!fromField) continue;
      const cost = isCost(costs, card);
      if (!cost && !summoned) continue;
      const effects = triggeredEffects(card, 'graveyard').filter((e) => optionalWhen(e) && !e.fromHand && !e.fromDeck && !e.cause && !e.byOpponent);
      if (!effects.length) continue;
      notes.push(`${card.name} missed the timing: it was ${cost ? 'sent as a cost' : 'used for a Summon'}, so its "When" effect can't activate.`);
    }
  }
  return notes;
}
