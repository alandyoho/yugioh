// Responding to an attack: which of the defender's cards might be used, and what the common
// ones do. Shared by the duel screen (src/DuelingRoomPageComponents/AttackResponse.js) and the
// duel bot (server/scripts/duel-bot.js), so both play these cards the same way.
//
// Two parts:
//   findResponses  - a wide net, by card text and where the card is: set Traps and Quick-Play
//                    Spells, hand monsters, graveyard and banished cards, face-up monsters.
//                    Light checking: it can't check every condition (a "Blackwing" monster, say),
//                    so it suggests and the player decides.
//   RESPONSES      - about 20 popular cards whose effect the app carries out itself.
//
// Boards are the room's hostBoard/guestBoard: m1 and st hold card objects, or an empty slot
// ({ card: { exists: false } }); graveyard, banishedZone and hand are lists of cards.

import { parseActions, applyStep } from './card-actions.js';
import { sameCopy, isIt } from './copies.js';
import { isUnaffected } from './restrictions.js';
import { materialsOf, detach } from './xyz.js';
import { withHandCards, placeFromHand } from './from-hand.js';
import { vacant } from './blocked-zones.js';

// ---- the cards the app carries out itself ----
// from: where the card is used from. after: where the card goes afterwards ("graveyard" if not
// given). The rest says what it does:
//   stop          the attack is negated (or can't happen)
//   endBattle     the Battle Phase ends
//   destroy       "attacker" | "attackPosition" (all the attacker's side's) | "highestAtk"
//   banishAttacker, returnAttacker (to its owner's hand), attackerLoses (ATK)
//   damageByAtk   the attacking player takes damage equal to the attacker's ATK
//   gainByAtk     the defender gains LP equal to the attacker's ATK
//   modifiers     applied when the attack resolves: noBattleDamage, noDestroy, nutrientZ
//   draw          the defender draws this many cards
//   directOnly    only against a direct attack
export const RESPONSES = {
  'Mirror Force': { from: 'st', destroy: 'attackPosition' },
  'Sakuretsu Armor': { from: 'st', destroy: 'attacker' },
  'Dimensional Prison': { from: 'st', banishAttacker: true },
  'Negate Attack': { from: 'st', stop: true, endBattle: true },
  'Magic Cylinder': { from: 'st', stop: true, damageByAtk: true },
  'Draining Shield': { from: 'st', stop: true, gainByAtk: true },
  'Scrap-Iron Scarecrow': { from: 'st', stop: true, after: 'setAgain' },
  'Widespread Ruin': { from: 'st', destroy: 'highestAtk' },
  'Compulsory Evacuation Device': { from: 'st', returnAttacker: true },
  // This attack goes on; no more attacks are declared this turn.
  'Threatening Roar': { from: 'st', then: { do: 'lockOpponent', kind: 'noAttack', when: 'thisTurn', say: 'Your opponent cannot declare an attack this turn' } },
  'Waboku': { from: 'st', modifiers: { noBattleDamage: true, noDestroy: true } },
  'Defense Draw': { from: 'st', modifiers: { noBattleDamage: true }, draw: 1 },
  // The monster comes back with a normal effect step, once the response is written (result.after).
  'Spirit Force': { from: 'st', modifiers: { noBattleDamage: true }, then: { do: 'move', to: 'hand', optional: true, pick: { from: ['graveyard'], side: 'mine', filter: { kind: 'monster', race: 'Warrior', sub: 'Tuner', defMax: 1500 }, n: 1, all: false, upTo: false }, say: 'Add 1 Warrior Tuner with 1500 or less DEF from your graveyard to your hand' } },
  'Fake Explosion': { from: 'st', modifiers: { noDestroy: true, noDestroyAny: true, afterBattle: 'Fake Explosion' } },
  'Nutrient Z': { from: 'st', modifiers: { nutrientZ: true } },
  // "Instead of you, your opponent takes the Battle Damage you would have taken from this battle."
  'Dimension Wall': { from: 'st', modifiers: { reflectDefender: true } },
  'Enchanted Javelin': { from: 'st', gainByAtk: true },
  // tie: the attacker can't attack or change its position while the card stays (as Nightmare Wheel).
  'Spellbinding Circle': { from: 'st', stop: true, after: 'stay', tie: true },
  'Shadow Spell': { from: 'st', stop: true, losesWhile: 700, after: 'stay', tie: true },
  // The attacked "Inzektor" becomes an Equip Card on the attacker, whose control it takes (control-equips.js).
  'Zekt Conversion': { from: 'st', stop: true, equipTarget: true },
  'Kuriboh': { from: 'hand', modifiers: { noBattleDamage: true } },
  'Swift Scarecrow': { from: 'hand', stop: true, endBattle: true, directOnly: true },
  'Battle Fader': { from: 'hand', stop: true, endBattle: true, directOnly: true, after: 'summonDefense' },
  'Necro Gardna': { from: 'graveyard', stop: true, after: 'banish' },
  // Face-up Xyz Monsters that detach materials (shared/xyz.js) and stay.
  'Number 39: Utopia': { from: 'm1', stop: true, after: 'detach', detach: 1 },
};

// The cards that do something to "the attacking monster" (or use its ATK): once the attack is
// over before they resolve (Book of Moon chained to Sakuretsu Armor turned the attacker
// face-down), they do nothing. Mirror Force and the like still resolve.
export const aimsAtAttacker = (entry) => !!(entry && (entry.destroy === 'attacker' || entry.banishAttacker || entry.returnAttacker || entry.attackerLoses || entry.damageByAtk || entry.gainByAtk || entry.stop));
// How the activation reads to the attacking player.
export const aimOf = (entry, attackerName) => (aimsAtAttacker(entry) ? `targeting ${attackerName}` : `against the attack of ${attackerName}`);

// A short plain-language summary of what an automated card will do.
export function describeResponse(entry) {
  const parts = [];
  if (entry.destroy === 'attacker') parts.push('destroys the attacker');
  if (entry.destroy === 'attackPosition') parts.push("destroys all their Attack Position monsters");
  if (entry.destroy === 'highestAtk') parts.push('destroys their highest-ATK Attack Position monster');
  if (entry.banishAttacker) parts.push('banishes the attacker');
  if (entry.returnAttacker) parts.push("returns the attacker to its owner's hand");
  if (entry.losesWhile) parts.push(`the attacker loses ${entry.losesWhile} ATK`);
  if (entry.attackerLoses) parts.push(`the attacker loses ${entry.attackerLoses} ATK and can't attack`);
  else if (entry.after === 'stay' && entry.stop) parts.push("the attacker can't attack");
  if (entry.stop && entry.after !== 'stay') parts.push('negates the attack');
  if (entry.damageByAtk) parts.push("deals them damage equal to the attacker's ATK");
  if (entry.gainByAtk) parts.push("you gain LP equal to the attacker's ATK");
  if (entry.endBattle) parts.push('ends the Battle Phase');
  if (entry.modifiers?.noBattleDamage) parts.push('you take no battle damage');
  if (entry.modifiers?.reflectDefender) parts.push('your opponent takes the battle damage you would have taken');
  if (entry.modifiers?.noDestroy) parts.push("your monsters aren't destroyed by battle");
  if (entry.modifiers?.afterBattle) parts.push('neither is the attacker, and after the battle you Special Summon 1 "Summon Reactor SK" from your hand or graveyard');
  if (entry.modifiers?.nutrientZ) parts.push('you gain 4000 LP first if you would take 2000 or more');
  if (entry.then && entry.then.do === 'lockOpponent') parts.push('the attacker can\'t declare another attack this turn');
  else if (entry.then) parts.push('then you can add 1 Warrior Tuner with 1500 or less DEF from your graveyard to your hand');
  if (entry.equipTarget) parts.push('equips your attacked monster to the attacker, and you take control of it while it stays equipped');
  if (entry.draw) parts.push(`you draw ${entry.draw} card${entry.draw === 1 ? '' : 's'}`);
  if (entry.after === 'setAgain') parts.push('then it is set again');
  if (entry.detach) parts.unshift(`detach ${entry.detach} material${entry.detach === 1 ? '' : 's'}`);
  if (entry.after === 'summonDefense') parts.push('it is Special Summoned');
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1) + '.';
}

// ---- finding cards that might be used ----
const exists = (slot) => !!(slot && slot.exists);
const SLOTS = [1, 2, 3, 4, 5];
export const isTrap = (card) => /Trap/.test(card?.type || '') && !/Monster/.test(card?.type || '');
export const isQuickPlay = (card) => /Spell/.test(card?.type || '') && card?.race === 'Quick-Play';
const isMonster = (card) => /Monster/.test(card?.type || '');
const BATTLE = /(declares? an attack|attack declaration|is attacked|targeted for an attack|attacking monster|direct attack|damage calculation|battle damage|destroyed by battle|Battle Phase|negate (the|an|that|its) attack)/i;
const FROM_HAND = /(discard this card|this card from your hand|from your hand[^.]*this card)/i;
const FROM_GRAVE = /(banish this card from your (Graveyard|GY)|this card is in your (Graveyard|GY)|this card from your (Graveyard|GY))/i;
const WHILE_BANISHED = /(this card is banished|while this card is banished|this banished card)/i;
const QUICK = /(When (an|your) opponent's monster declares an attack|When this card is (targeted for an attack|attacked)|Quick Effect|during either player's turn|During damage calculation)/i;

// Archfiend Interceptor, Gentlemander: a face-up monster whose answers to an attack are all effects
// the app asks about by itself when the attack is declared (triggers.js). Offering them here as well
// would let them be used twice.
const ASKED = ['attackDeclared', 'attackTargeted'];
export function promptedAlready(card) {
  const effects = parseActions(card).effects || [];
  return effects.some((e) => ASKED.includes(e.trigger))
    && !effects.some((e) => !e.trigger && (e.from || []).includes('monsters') && (e.whenText || QUICK.test(e.text || '')));
}

// Gorz, Tragoedia, Bujingi Pavo, Junk Defender: a monster in the hand whose effects there are all
// ones the app asks about when they happen (you took damage, a monster was destroyed, the attack was
// declared). In this list it could be used at the wrong time: Gorz before the damage, with no Token.
const ASKED_FROM_HAND = [...ASKED, 'tookDamage', 'otherDestroyed'];
export function askedFromHand(card) {
  const effects = (parseActions(card).effects || []).filter((e) => (e.from || []).includes('hand'));
  return effects.length > 0 && effects.every((e) => ASKED_FROM_HAND.includes(e.trigger));
}

// The defender's options. Each: { key, card, from, index, entry (automated) or null, note }.
// from is st | hand | graveyard | banishedZone | m1; index is the slot or list position.
// Set cards that answer only some attacks: (the attacked monster, or null for a direct attack; that player's field).
const ANSWERS_ONLY = {
  'Mirror Gate': (target) => exists(target) && !target.set && String(target.name || '').includes('Elemental HERO'),
  'Zekt Conversion': (target) => exists(target) && !target.set && String(target.name || '').includes('Inzektor'),
  'Magical Arm Shield': (target, board) => SLOTS.some((i) => exists(board.m1 && board.m1[i])),
  'Reanimation Wave': (target) => !target,
  'Super Junior Confrontation': (target, board) => SLOTS.some((i) => { const c = board.m1 && board.m1[i]; return exists(c) && !c.set && c.defensePosition; }),
};
export function findResponses({ board: own, duel, pending, me = null }) {
  const board = own && pending ? withHandCards(own, { ...duel, pendingAttack: pending }, me || 'defender') : own;
  // Gladiator Beast Nerokius attacking: nothing answers it.
  if (!board || (pending && pending.lockAllFor && pending.lockAllFor !== pending.by)) return [];
  const direct = pending && pending.targetIndex == null;
  const out = [];
  // Ancient Gear Golem attacking (pendingAttack.lockSpellTraps): no Spell or Trap answers it.
  const locked = !!(pending && pending.lockSpellTraps);
  const add = (card, from, index, note) => {
    if (locked && /Spell|Trap/.test(card.type || '') && !/Monster/.test(card.type || '')) return;
    if (pending && pending.lockTraps && isTrap(card)) return; // Torapart
    const entry = RESPONSES[card.name] || null;
    if (entry && entry.from !== from) return;
    if (entry && entry.directOnly && !direct) return;
    if (ANSWERS_ONLY[card.name] && !ANSWERS_ONLY[card.name](direct ? null : board.m1 && board.m1[pending.targetIndex], board)) return;
    if (card.name === 'Confusion Chaff' && !firstDirect(duel, pending)) return;
    if (entry && entry.detach && materialsOf(card) < entry.detach) return;
    out.push({ key: `${from}:${index}:${card.id}`, card, from, index, entry, note });
  };
  for (const i of SLOTS) {
    const card = board.st && board.st[i];
    if (!exists(card) || !card.set || !(isTrap(card) || isQuickPlay(card))) continue;
    if (duel && card.setTurn != null && card.setTurn === duel.turn) continue; // set this turn
    add(card, 'st', i, card.fromHand ? 'In your hand' : BATTLE.test(card.desc || '') ? 'Set card' : 'Set card (no attack wording)');
  }
  (board.hand || []).forEach((card, i) => {
    if (RESPONSES[card.name]?.from === 'hand' || (isMonster(card) && FROM_HAND.test(card.desc || '') && BATTLE.test(card.desc || '') && !askedFromHand(card))) add(card, 'hand', i, 'In your hand');
  });
  (board.graveyard || []).forEach((card, i) => {
    if (RESPONSES[card.name]?.from === 'graveyard' || (FROM_GRAVE.test(card.desc || '') && BATTLE.test(card.desc || ''))) add(card, 'graveyard', i, 'In your graveyard');
  });
  (board.banishedZone || []).forEach((card, i) => {
    if (WHILE_BANISHED.test(card.desc || '') && BATTLE.test(card.desc || '')) add(card, 'banishedZone', i, 'Banished');
  });
  for (const i of SLOTS) {
    const card = board.m1 && board.m1[i];
    if (exists(card) && !RESPONSES[card.name] && promptedAlready(card)) continue;
    if (exists(card) && !card.set && (RESPONSES[card.name]?.from === 'm1' || (QUICK.test(card.desc || '') && BATTLE.test(card.desc || '')))) add(card, 'm1', i, 'On your field');
  }
  // Automated cards first, then attack-related set cards, then the rest.
  const rank = (o) => (o.entry ? 0 : o.note === 'Set card (no attack wording)' ? 2 : 1);
  return out.sort((a, b) => rank(a) - rank(b));
}

// ---- carrying out a response ----
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
const leaving = (card) => { const { destroyedTurn, ...rest } = card; return { ...rest, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 }; };
const atk = (card) => (Number.isFinite(Number(card?.atk)) ? Number(card.atk) : 0);
const lp = (board) => (typeof board.lifePoints === 'number' ? board.lifePoints : 8000);
const copy = (board) => ({
  ...board,
  m1: [...(board.m1 || [])], st: [...(board.st || [])], hand: [...(board.hand || [])],
  graveyard: [...(board.graveyard || [])], banishedZone: [...(board.banishedZone || [])],
});

// Uses one of the defender's options. Returns the new boards and what follows:
//   { defender, attacker, stop, endBattle, modifiers, draw, attackerGone, usedFrom, replaced }
// replaced: log lines for monsters that weren't destroyed, or what was destroyed instead.
// defenderName/attackerName are usernames: a card goes to its owner's pile (card.user).
// For an option without an entry this only does the visible part (flip the set card, discard
// or summon the hand monster, banish the graveyard card); the player carries out the rest.
export function applyResponse({ option, defender, attacker, pending, defenderName, attackerName, turn, attackerBoardName = null }) {
  let d = copy(placeFromHand(defender, option.card, option.index));
  let a = copy(attacker);
  const owner = (card) => (card.user === defenderName ? d : card.user === attackerName ? a : d);
  const entry = option.entry;
  const result = { stop: false, endBattle: false, modifiers: {}, draw: 0, attackerGone: false, usedFrom: option.from, replaced: [] };
  const { fromHand, ...card } = option.card;

  // 1. Move the card itself.
  const after = entry ? entry.after || 'graveyard' : null;
  if (option.from === 'st') {
    if (!entry || after === 'stay') d.st[option.index] = { ...card, set: false };
    else if (after === 'setAgain') d.st[option.index] = { ...card, set: true, setTurn: turn ?? card.setTurn };
    else { d.st[option.index] = emptySlot(); owner(card).graveyard.push(leaving(card)); }
  } else if (option.from === 'hand') {
    const handIndex = d.hand.findIndex((c) => sameCopy(c, card));
    const discard = entry ? after === 'graveyard' : /discard this card/i.test(card.desc || '');
    const summon = entry ? after === 'summonDefense' : /Special Summon this card/i.test(card.desc || '');
    const zone = SLOTS.find((i) => !exists(d.m1[i]));
    if (handIndex >= 0 && (discard || (summon && zone))) d.hand.splice(handIndex, 1);
    if (handIndex >= 0 && discard) owner(card).graveyard.push(leaving(card));
    else if (handIndex >= 0 && summon && zone) d.m1[zone] = { ...card, exists: true, set: false, defensePosition: option.position !== 'attack', user: card.user || defenderName, banishWhenLeaves: true };
  } else if (option.from === 'm1' && entry && entry.detach) {
    detach({ board: d, other: a, index: option.index, n: entry.detach, owner: defenderName });
  } else if (option.from === 'graveyard') {
    const banish = entry ? after === 'banish' : /banish this card from your (Graveyard|GY)/i.test(card.desc || '');
    const i = d.graveyard.findIndex((c) => sameCopy(c, card));
    if (banish && i >= 0) { d.graveyard.splice(i, 1); d.banishedZone.push(leaving(card)); }
  }
  if (!entry) return { defender: d, attacker: a, ...result };

  // 2. The effect.
  const ai = pending.attackerIndex;
  const attackerCard = exists(a.m1[ai]) && isIt(a.m1[ai], pending.attackerUid ?? pending.attackerId) ? a.m1[ai] : null;
  // A monster unaffected by this card (Tyrant's Temper and Traps, Horus the Black Flame Dragon LV6 and Spells) stays.
  const shielded = (c) => isUnaffected(c, { by: card, own: attacker, other: defender });
  const removeAttackerTo = (pile) => {
    if (!attackerCard || shielded(attackerCard)) return;
    a.m1[ai] = emptySlot();
    const home = owner(attackerCard);
    if (pile === 'hand') home.hand.push(leaving(attackerCard));
    else home[pile].push(leaving(attackerCard));
    result.attackerGone = true;
  };
  // Destroyed like by any other card effect (card-actions.js), so what protects a monster counts here
  // too: "destroy 1 of those cards instead" (Sea Lancer), "cannot be destroyed by card effects". A
  // monster that stays goes on with its attack.
  const destroyAt = (...places) => {
    const picks = places.filter((i) => exists(a.m1[i]) && !shielded(a.m1[i])).map((i) => ({ key: `theirs:monsters:${i}`, card: a.m1[i], side: 'theirs', zone: 'monsters', index: i }));
    if (!picks.length) return;
    const step = { do: 'move', destroy: true, to: 'graveyard', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: picks.length, all: entry.destroy === 'attackPosition', upTo: false, ...(entry.destroy === 'attacker' ? { target: true } : {}) } };
    const out = applyStep({ mine: d, theirs: a, step, picks, me: defenderName, opponent: attackerName, turn, self: { card, id: card.id, uid: card.uid, zone: 'spelltraps', index: option.index }, phase: 'battle' });
    d = out.mine;
    a = out.theirs;
    result.replaced.push(...(out.replaced || []));
    if (attackerCard && !(exists(a.m1[ai]) && sameCopy(a.m1[ai], attackerCard))) result.attackerGone = true;
  };
  const attackPosition = SLOTS.filter((i) => exists(a.m1[i]) && !a.m1[i].set && !a.m1[i].defensePosition);
  if (entry.destroy === 'attacker' && attackerCard) destroyAt(ai);
  if (entry.destroy === 'attackPosition') destroyAt(...attackPosition);
  if (entry.destroy === 'highestAtk' && attackPosition.length) {
    // Ties go to the attacking monster, since that's the usual choice.
    const best = Math.max(...attackPosition.map((i) => atk(a.m1[i])));
    destroyAt(attackPosition.includes(ai) && atk(a.m1[ai]) === best ? ai : attackPosition.find((i) => atk(a.m1[i]) === best));
  }
  if (entry.banishAttacker) removeAttackerTo('banishedZone');
  if (entry.returnAttacker) removeAttackerTo('hand');
  if (entry.tie && attackerCard && exists(a.m1[ai]) && !shielded(attackerCard) && d.st[option.index] && d.st[option.index].exists) {
    a.m1[ai] = { ...a.m1[ai], chainedNoAttack: card.name };
    if (attackerBoardName) d.st[option.index] = { ...d.st[option.index], equippedTo: { board: attackerBoardName, index: ai, id: attackerCard.id, ...(attackerCard.uid ? { uid: attackerCard.uid } : {}) } };
  }
  const attacked = entry.equipTarget && pending.targetIndex != null ? d.m1[pending.targetIndex] : null;
  if (exists(attacked) && attackerCard && !shielded(attackerCard) && attackerBoardName) {
    const zone = SLOTS.find((i) => !exists(d.st[i]));
    if (zone) {
      const { xyzMaterials, equippedTo, controlTaken, controlUntil, controlBy, ...kept } = attacked;
      d.m1[pending.targetIndex] = emptySlot();
      for (const mat of xyzMaterials || []) owner(mat).graveyard.push(leaving(mat));
      d.st[zone] = { ...kept, exists: true, set: false, defensePosition: false, equipMonster: true, takesControl: true, user: attacked.user || defenderName,
        equippedTo: { board: attackerBoardName, index: ai, id: attackerCard.id, ...(attackerCard.uid ? { uid: attackerCard.uid } : {}) } };
    }
  }
  if (entry.attackerLoses && attackerCard && exists(a.m1[ai]) && !shielded(attackerCard)) a.m1[ai] = { ...a.m1[ai], atk: Math.max(0, atk(a.m1[ai]) - entry.attackerLoses) };
  const power = atk(attackerCard || { atk: pending.attackerAtk });
  if (entry.damageByAtk) a.lifePoints = Math.max(0, lp(a) - power);
  if (entry.gainByAtk) d.lifePoints = lp(d) + power;
  result.stop = !!entry.stop;
  result.endBattle = !!entry.endBattle;
  result.modifiers = { ...(entry.modifiers || {}), ...(entry.modifiers && entry.modifiers.afterBattle ? { afterBattle: { name: card.name, id: card.id, user: defenderName } } : {}) };
  result.draw = entry.draw || 0;
  if (entry.then) result.then = entry.then;
  return { defender: d, attacker: a, ...result };
}

// Adjusts a battle result (src/utils/battle.js resolveBattle) for the modifiers in play.
// Effects used during damage calculation (battleModWrite) add, for the attacker's or the
// defender's side: reflect<Side> (the other player takes the battle damage that side would take:
// Number 54), noDamage<Side> (Arcana Force XIV - Temperance), safe<Side> (that side's monster isn't
// destroyed by this battle: Shield Warrior, Hedge Guard).
export function applyModifiers(battle, modifiers = {}) {
  const r = { ...battle, gainToDefender: 0 };
  if (modifiers.noDestroy || modifiers.safeDefender) r.targetDestroyed = false;
  if (modifiers.safeAttacker || modifiers.noDestroyAny) r.attackerDestroyed = false;
  if (modifiers.nutrientZ && r.damageToDefender >= 2000) r.gainToDefender = 4000;
  if (modifiers.reflectDefender && r.damageToDefender) { r.damageToAttacker = (r.damageToAttacker || 0) + r.damageToDefender; r.damageToDefender = 0; }
  if (modifiers.reflectAttacker && r.damageToAttacker) { r.damageToDefender = (r.damageToDefender || 0) + r.damageToAttacker; r.damageToAttacker = 0; }
  if (modifiers.noBattleDamage || modifiers.noDamageDefender) r.damageToDefender = 0;
  // Reanimation Wave: half of what's left.
  if (modifiers.halfDefender) r.damageToDefender = Math.floor((r.damageToDefender || 0) / 2);
  // Cross Counter: twice the damage to the attacker's player, and their monster is destroyed.
  if (modifiers.crossCounterDefender) { r.damageToAttacker = 2 * (r.damageToAttacker || 0); r.attackerDestroyed = true; }
  if (modifiers.noDamageAttacker) r.damageToAttacker = 0;
  return r;
}
// The attack in progress with another target (to: { card, index } on the attacked player's field), or a
// direct attack (null).
export const redirectWrite = (pending, to) => ({ 'duel.pendingAttack': { ...pending, targetIndex: to ? to.index : null, targetId: to ? to.card.id : null, targetName: to ? (to.card.set ? 'a face-down monster' : to.card.name) : null } });
// Cards on the field as places the other player's screen can find (duel.pendingChoice kind 'field').
export const fieldChoices = (options, mineBoard, theirBoard) => options.map((o) => ({ board: o.side === 'mine' ? mineBoard : theirBoard, zone: o.zone, index: o.index, id: o.card.id }));

// An attack whose monsters change sides (step tradeAttack), used by the attacked player.
//   'take'  Magical Arm Shield: `picked` ({ index, card } on the other field) comes over until the
//           Battle Phase ends, and is attacked instead.
//   'swap'  Mirror Gate: the attacker and its target change places until the End Phase; the attacked
//           player's old monster now attacks the monster that was attacking.
// Gives both fields and the attack as they are then, or { problem }.
export function tradeForAttack({ mine, theirs, pending, how, picked = null, turn, me, opponent }) {
  const at = (b, i) => { const z = i == null ? null : (b.m1 || [])[i], c = z && z.card && typeof z.card === 'object' ? z.card : z; return exists(c) ? c : null; };
  const attacker = at(theirs, pending.attackerIndex);
  if (!attacker || !isIt(attacker, pending.attackerUid ?? pending.attackerId)) return { problem: 'The attacking monster is no longer there.' };
  const { attackerUid, targetUid, ...rest } = pending;
  const m1 = [...mine.m1], t1 = [...theirs.m1];
  const over = (c, owner) => { const { controlTaken, controlUntil, controlUntilBattle, ...kept } = c; const home = c.user || owner; return { kept, home }; };
  if (how === 'take') {
    const card = picked && at(theirs, picked.index), free = SLOTS.find((i) => vacant(m1[i]));
    if (!card || !sameCopy(card, picked.card) || picked.index === pending.attackerIndex) return { problem: 'That monster is no longer there.' };
    if (!free) return { problem: 'You have no free Monster Zone.' };
    const { kept, home } = over(card, opponent);
    m1[free] = { ...kept, user: home, ...(home !== me ? { controlTaken: true, controlUntil: turn, controlUntilBattle: turn } : {}) };
    t1[picked.index] = emptySlot();
    return { mine: { ...mine, m1 }, theirs: { ...theirs, m1: t1 }, pending: { ...rest, targetIndex: free, targetId: card.id, targetName: card.name } };
  }
  const target = at(mine, pending.targetIndex);
  if (!target || !isIt(target, pending.targetUid ?? pending.targetId)) return { problem: 'The attacked monster is no longer there.' };
  const a = over(attacker, opponent), b = over(target, me);
  m1[pending.targetIndex] = { ...a.kept, user: a.home, ...(a.home !== me ? { controlTaken: true, controlUntil: turn } : {}) };
  t1[pending.attackerIndex] = { ...b.kept, user: b.home, ...(b.home !== opponent ? { controlTaken: true, controlUntil: turn } : {}) };
  return { mine: { ...mine, m1 }, theirs: { ...theirs, m1: t1 }, pending: { ...rest, instead: true, attackerId: target.id, attackerName: target.name, attackerAtk: target.atk, targetId: attacker.id, targetName: attacker.name } };
}
// Mutant Mindmaster, used by the attacking player: `picked` ({ index, card } on the other field) comes
// over until the Battle Phase ends and attacks `next`, another monster there, instead.
export function lendForAttack({ mine, theirs, pending, picked, next, turn, me, opponent }) {
  const at = (b, i) => { const z = i == null ? null : (b.m1 || [])[i], c = z && z.card && typeof z.card === 'object' ? z.card : z; return exists(c) ? c : null; };
  const by = at(mine, pending.attackerIndex), card = picked && at(theirs, picked.index), to = next && at(theirs, next.index);
  if (!by || !isIt(by, pending.attackerUid ?? pending.attackerId)) return { problem: 'The attacking monster is no longer there.' };
  if (!card || !sameCopy(card, picked.card)) return { problem: 'That monster is no longer there.' };
  if (!to || !sameCopy(to, next.card) || next.index === picked.index) return { problem: 'It needs another monster to attack.' };
  const free = SLOTS.find((i) => vacant(mine.m1[i]));
  if (!free) return { problem: 'You have no free Monster Zone.' };
  const { controlTaken, controlUntil, controlUntilBattle, ...kept } = card, home = card.user || opponent;
  const m1 = [...mine.m1], t1 = [...theirs.m1];
  m1[free] = { ...kept, user: home, ...(home !== me ? { controlTaken: true, controlUntil: turn, controlUntilBattle: turn } : {}) };
  t1[picked.index] = emptySlot();
  const { attackerUid, targetUid, ...rest } = pending;
  return { mine: { ...mine, m1 }, theirs: { ...theirs, m1: t1 }, pending: { ...rest, instead: true, attackerIndex: free, attackerId: card.id, attackerName: card.name, attackerAtk: card.atk, targetIndex: next.index, targetId: to.id, targetName: to.set ? 'a face-down monster' : to.name } };
}
// "a second direct attack during the same Battle Phase": the monster that attacked directly first this
// turn (duel.directs, top-rules.js), if another one is attacking directly now. null: this is the first.
export function firstDirect(duel, pending) {
  const d = duel && duel.directs, p = pending || (duel && duel.pendingAttack);
  if (!d || d.turn !== duel.turn || !p || p.targetIndex != null || d.by !== p.by || d.n < 2) return null;
  return d.first;
}
const slotCard = (b, i) => { const z = i == null ? null : ((b && b.m1) || [])[i], c = z && z.card && typeof z.card === 'object' ? z.card : z; return exists(c) ? c : null; };
// Where that monster is now, on its player's board, or null once it's gone or face-down.
export function firstDirectNow(board, first) {
  const index = first ? ((board && board.m1) || []).findIndex((z, i) => { const c = slotCard(board, i); return c && !c.set && isIt(c, first.uid ?? first.id); }) : -1;
  return index > 0 ? { index, card: slotCard(board, index) } : null;
}
// Confusion Chaff: the attacking monster battles the first one that attacked directly; both are theirs, so
// is the damage. `stat(index)` gives a monster of theirs its ATK and DEF now.
// Ancient Lamp: another monster of theirs, `chosen` (its index), is attacked instead; a face-down one is flipped.
export function clashBattle({ mine, theirs, duel, stat, me, chosen = null }) {
  const pending = duel && duel.pendingAttack, a = pending && slotCard(theirs, pending.attackerIndex);
  const to = !pending ? null : chosen == null ? firstDirectNow(theirs, firstDirect(duel, pending)) : slotCard(theirs, chosen) && { index: chosen, card: slotCard(theirs, chosen) };
  if (!a || !isIt(a, pending.attackerUid ?? pending.attackerId)) return { problem: 'The attacking monster is no longer there.' };
  if (!to || to.index === pending.attackerIndex) return { problem: chosen == null ? 'The first monster that attacked directly is no longer there.' : 'That monster is no longer there.' };
  const x = stat(pending.attackerIndex), y = stat(to.index), down = !!to.card.defensePosition, against = down ? y.def : y.atk;
  const dead = [...(x.atk > against || (!down && x.atk === against && x.atk > 0) ? [to.index] : []), ...(!down && x.atk <= against && against > 0 ? [pending.attackerIndex] : [])];
  const hurt = down && x.atk > against ? 0 : Math.abs(x.atk - against);
  const t = copy(theirs), m = copy(mine), names = [];
  if (to.card.set) t.m1[to.index] = { ...to.card, set: false };
  // The attacked monster was flipped as the Damage Step began.
  const lamp = chosen == null ? null : slotCard(m, pending.targetIndex);
  if (lamp && lamp.set) m.m1[pending.targetIndex] = { ...lamp, set: false };
  for (const i of dead) {
    const c = slotCard(t, i), home = c.user === me ? m : t;
    t.m1[i] = emptySlot(); names.push(c.name);
    const { xyzMaterials, ...body } = c;
    for (const k of xyzMaterials || []) (k.user === me ? m : t).graveyard.push(leaving(k));
    // clashed: this attack's target didn't destroy it (triggers.js).
    if (!c.isToken) home.graveyard.push({ ...leaving(body), destroyedTurn: duel.turn, clashed: pending.at || true });
  }
  t.lifePoints = Math.max(0, lp(t) - hurt);
  return { mine: m, theirs: t, names, hurt, against: to.card.name, by: a.name };
}
// Equip Shot: my monster and theirs, both in Attack Position, battle right away. `stat(side, index)` gives a
// monster its ATK now (after the Equip Card moved).
export function shotBattle({ mine, theirs, at, to, stat, me, turn }) {
  const a = stat('mine', at).atk, b = stat('theirs', to).atk, boards = { mine: copy(mine), theirs: copy(theirs) }, names = [];
  const dead = [...(a > b || (a === b && a > 0) ? [['theirs', to]] : []), ...(a <= b && b > 0 ? [['mine', at]] : [])];
  for (const [side, i] of dead) {
    const { xyzMaterials, ...body } = slotCard(boards[side], i);
    const home = (c) => (c.user ? (c.user === me ? boards.mine : boards.theirs) : boards[side]);
    boards[side].m1[i] = emptySlot(); names.push(body.name);
    for (const k of xyzMaterials || []) home(k).graveyard.push(leaving(k));
    if (!body.isToken) home(body).graveyard.push({ ...leaving(body), destroyedTurn: turn });
  }
  const hurt = Math.abs(a - b), side = a > b ? 'theirs' : 'mine';
  if (hurt) boards[side].lifePoints = Math.max(0, lp(boards[side]) - hurt);
  return { ...boards, names, hurt, side };
}
// Last Counter: which of my other "Battlin' Boxer" monsters could battle (in Attack Position if I attacked),
// and the battle itself. `stat(side, index)` gives a monster its ATK and DEF now (the ATK already gained).
export function lastCounterAt({ mine, theirs, pending, me }) {
  if (!pending || pending.targetIndex == null) return { problem: "There's no attack on a monster right now." };
  const attacking = pending.by === me;
  const own = attacking ? pending.attackerIndex : pending.targetIndex, foe = attacking ? pending.targetIndex : pending.attackerIndex;
  const boxer = slotCard(mine, own), other = slotCard(theirs, foe);
  if (!boxer || !other || boxer.set || !/Battlin' Boxer/.test(boxer.name || '')) return { problem: "None of your \"Battlin' Boxer\" monsters is in this battle." };
  return { own, foe, attacking, options: SLOTS.filter((i) => { const c = slotCard(mine, i); return i !== own && c && !c.set && /Battlin' Boxer/.test(c.name || '') && !(attacking && c.defensePosition); }) };
}
export function lastCounterBattle({ mine, theirs, at, to, attacking, stat, me, turn }) {
  const t = { ...theirs, m1: [...theirs.m1] }, foe = slotCard(t, to);
  if (foe.set) t.m1[to] = { ...foe, set: false };
  const own = slotCard(mine, at), down = attacking ? foe.defensePosition : own.defensePosition;
  if (!down) return shotBattle({ mine, theirs: t, at, to, stat, me, turn });
  // Against a Defense Position monster: only it can be destroyed, and only the attacking player takes damage.
  const atk = attacking ? stat('mine', at).atk : stat('theirs', to).atk, def = attacking ? stat('theirs', to).def : stat('mine', at).def;
  const boards = { mine: copy(mine), theirs: copy(t) }, side = attacking ? 'theirs' : 'mine', i = attacking ? to : at, names = [];
  if (atk > def) {
    const { xyzMaterials, ...body } = slotCard(boards[side], i);
    const home = (c) => (c.user ? (c.user === me ? boards.mine : boards.theirs) : boards[side]);
    boards[side].m1[i] = emptySlot(); names.push(body.name);
    for (const k of xyzMaterials || []) home(k).graveyard.push(leaving(k));
    if (!body.isToken) home(body).graveyard.push({ ...leaving(body), destroyedTurn: turn });
  }
  const hurt = atk < def ? def - atk : 0, loser = attacking ? 'mine' : 'theirs';
  if (hurt) boards[loser].lifePoints = Math.max(0, lp(boards[loser]) - hurt);
  return { ...boards, names, hurt, side: loser };
}
// Super Junior Confrontation: their Attack Position monster with the lowest ATK attacks my Defense Position
// monster with the lowest DEF instead. `stat(side, index)` gives a monster its ATK and DEF now.
export function juniorBattle({ mine, theirs, pending, stat }) {
  const lowest = (b, side, fits, key) => SLOTS.map((i) => ({ i, c: slotCard(b, i) })).filter((x) => x.c && !x.c.set && fits(x.c)).map((x) => ({ ...x, v: stat(side, x.i)[key] })).sort((p, q) => p.v - q.v)[0];
  const by = lowest(theirs, 'theirs', (c) => !c.defensePosition, 'atk'), to = lowest(mine, 'mine', (c) => c.defensePosition, 'def');
  if (!pending) return { problem: "There's no attack to change right now." };
  if (!by) return { problem: 'Your opponent has no face-up Attack Position monster.' };
  if (!to) return { problem: 'You have no face-up Defense Position monster.' };
  const { attackerUid, targetUid, ...rest } = pending;
  return { pending: { ...rest, instead: true, attackerIndex: by.i, attackerId: by.c.id, attackerName: by.c.name, attackerAtk: by.c.atk, targetIndex: to.i, targetId: to.c.id, targetName: to.c.name, modifiers: { ...(pending.modifiers || {}), endsPhase: true } } };
}
// The write for a battleMod step ("you take no battle damage from that battle"), for the player
// whose effect it is.
export function battleModWrite(duel, mod, me, more = {}) {
  const pending = duel && duel.pendingAttack;
  if (!pending) return null;
  const side = pending.by === me ? 'Attacker' : 'Defender';
  return { 'duel.pendingAttack.modifiers': { ...(pending.modifiers || {}), ...more, ...(mod === 'bothSafe' ? { safeAttacker: true, safeDefender: true } : mod === 'safeReflect' ? { [`safe${side}`]: true, [`reflect${side}`]: true } : { [`${mod}${side}`]: true }) } }; // (bothSafe: Heroic Advance)
}
