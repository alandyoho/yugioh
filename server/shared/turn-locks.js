// Restrictions that last for the rest of a turn, adding to restrictions.js's duel.locks
// ([{ by, turn, kind, source }], kinds 'noBattlePhase', 'noSpecialSummon', 'noSummon', which
// summonProblems and phaseProblem already check):
//   - the server now adds them itself when a card is activated (applyTurnRecord below), so cards
//     played by hand (Pot of Duality) and the bot's lock it too; the duel screen still adds them
//     when it carries out an effect (locksFromUsing), and the same lock isn't added twice;
//   - more wordings: "except Machine monsters" (Cyber Dragon Drei), Normal Summons ('noNormalSummon'),
//     "the turn you Special Summon this card" (Lava Golem), "This card cannot attack the turn this
//     effect is activated" (Black Luster Soldier);
//   - "the turn you activate this card" also means you can't have done it already this turn: the
//     server records what each player did (duel.did) and lockProblems says so;
//   - Sangan's "cards with that name" ('name', with names), Droll & Lock Bird ('deckToHand', both
//     players), Thunder King Rai-Oh (while it's face-up) and Maxx "C" ('maxx').
//
//   duel.did  { turn, [username]: { specials: [card], normal, summoned, battle, specialEvents, deckAdds, activated: [id] } }

import { sameCopy, copyKey, hasIt, switchedSides } from './copies.js';
import { simpleLockProblems } from './simple-rules.js';
import { fieldRuleProblems } from './field-rules.js';
import { lastingLockProblems } from './lasting-rules.js';
import { topLockProblems } from './top-rules.js';
import { parseWhich, matchesFilter, parseActions } from './card-actions.js';
import { summonsIn } from './summon-responses.js';
import { newDraw } from './drew.js';

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const on = (slot) => { const c = cardIn(slot); return c && c.exists ? c : null; };
const owners = (room) => ({ hostBoard: room.host, guestBoard: room.opponent });
const BOARDS = ['hostBoard', 'guestBoard'];

// ---- reading a card ----
// [{ kind, when, except }]: when is 'activate' (the turn you activate it: you can't have done it
// already, and can't after), 'after' (for the rest of the turn, once activated), or
// 'normalSummoned' / 'specialSummoned' (the turn you Summon this card that way).
const ACTION = [
  // Red Dragon Vase, Machine King - 3000 B.C.: both kinds ("Special Summon" alone is the next).
  ['noSummon', /Normal or Special Summon(?: other)? monsters\b/i],
  ['noSpecialSummon', /Special Summon(?: any)?(?: monsters?)?(?: from the Extra Deck)?/i],
  ['noNormalSummon', /Normal Summon\/Set(?: monsters?)?/i],
  ['noSummon', /Summon other monsters/i],
  ['noBattlePhase', /conduct your Battle Phase/i],
  // Destiny HERO - Doom Lord, Blaze Accelerator: "You cannot declare an attack the turn you activate
  // this effect" (attackProblems checks it; activating it after attacking is refused here).
  ['noAttack', /declare an attack/i],
  // Chaos Emperor Dragon: "You cannot activate other cards or effects during the turn you activate
  // this card's effect."
  ['noOtherActivations', /activate other cards or effects/i],
];
const WHEN = [
  ['activate', /(?:during )?the turn (?:you activate this (?:card|effect)|this effect is activated|you use this effect)/i],
  ['normalSummoned', /(?:during )?the turn you Normal Summon this card/i],
  ['specialSummoned', /(?:during )?the turn you Special Summon this card/i],
  ['after', /for the rest of this turn|\bthis turn\b/i],
];
const cache = new Map();
export function turnLocksOf(card) {
  if (!card || !card.desc) return [];
  const key = `${card.name}|${card.desc.length}`;
  if (cache.has(key)) return cache.get(key);
  const out = [];
  for (const s0 of card.desc.replace(/\s+/g, ' ').split(/(?<=\.)\s+/)) {
    // Volcanic Queen, Grinder Golem: "If you Special Summon this card, you cannot Normal Summon or
    // Set (a monster) this turn / during the same turn." is "the turn you Special Summon this card".
    const s = s0.replace(/^If you Special Summon this (?:card|monster), you cannot Normal Summon or Set(?: a monster)? (?:this turn|during the same turn)\.?$/i, 'You cannot Normal Summon/Set the turn you Special Summon this card.');
    // "This card cannot attack the turn this effect is activated." (Black Luster Soldier)
    // ("... the turn it is Normal or Special Summoned" is restrictions.js's.)
    if (/^This card cannot attack (?:the turn|during the turn)(?! it is)/i.test(s)) { out.push({ kind: 'selfNoAttack', when: 'activate' }); continue; }
    // Number C107: "also your opponent cannot activate cards or effects on the field" (until the end
    // of this turn): a lock on the other player ('noFieldActivations', theirs).
    if (/\balso your opponent cannot activate cards or effects on the field\b/i.test(s)) out.push({ kind: 'noFieldActivations', when: 'after', theirs: true });
    // Number 61: Volcasaurus: "This card cannot attack your opponent directly during the turn you
    // activate this effect." (card.noDirectTurn, read by attackProblems).
    if (/^This card cannot attack (?:your opponent )?directly (?:the turn|during the turn) you activate this (?:card|effect)\.?$/i.test(s)) { out.push({ kind: 'selfNoDirect', when: 'activate' }); continue; }
    // Chain Material (its own step stops later attacks; this refuses it after one).
    if (/^You cannot attack during the turn this card is activated\.?$/i.test(s)) { out.push({ kind: 'noAttack', when: 'activate' }); continue; }
    // Burst Stream of Destruction: '"Blue-Eyes White Dragon" you control cannot attack the turn you
    // activate this card.': your monsters with that name, that turn.
    // Phantom Skyblaster: '"Skyblaster" monsters you control cannot declare an attack during the turn
    // you activate this effect.'
    const named = s.match(/^"([^"]+)"(?: monsters)? you control cannot (?:declare an )?attack (?:the turn|during the turn) you activate this (?:card|effect)\.?$/i);
    if (named) { out.push({ kind: 'namedNoAttack', when: 'activate', names: [named[1]] }); continue; }
    // Backup Warrior: "You cannot Synchro Summon the turn you Special Summon this card."
    if (/^You cannot Synchro Summon the turn you Special Summon this card\.?$/i.test(s)) { out.push({ kind: 'noSynchro', when: 'specialSummoned' }); continue; }
    // Variety Comes Out.
    if (/^You cannot Synchro Summon the turn you activate this card\.?$/i.test(s)) { out.push({ kind: 'noSynchro', when: 'activate' }); continue; }
    // Gimmick Puppet Nightmare: "If this card is Special Summoned, you cannot ..." however it was; Battlin' Boxer
    // Sparrer: "You can Special Summon this card. If you do, you cannot conduct your Battle Phase".
    if (/^If this card is Special Summoned[,:] you cannot Special Summon any monsters for the rest of this turn, except "([^"]+)" monsters\.?$/i.test(s)) { out.push({ kind: 'noSpecialSummon', when: 'onceSpecial', except: { kind: 'monster', named: s.match(/"([^"]+)"/)[1] } }); continue; }
    if (/^If you do, you cannot conduct your Battle Phase for the rest of this turn\.?$/i.test(s) && /you can Special Summon this card/i.test(card.desc)) { out.push({ kind: 'noBattlePhase', when: 'onceSpecial' }); continue; }
    // Spellbook Library of the Crescent: no Spell Cards that turn but "Spellbook" ones.
    const spells = s.match(/^You cannot activate any Spell Cards the turn you activate this card, except "([^"]+)" Spell Cards\.?$/i);
    if (spells) { out.push({ kind: 'onlyNamedActivations', when: 'activate', named: spells[1], spells: true }); continue; }
    // Masked Chameleon, Gagaga Academy Emergency Network, Parallel World Fusion: "You cannot Special Summon any other
    // monsters, except from the Extra Deck / by Xyz Summon / by this card's effect, during the turn you activate this ...".
    const only = s.match(/^You cannot Special Summon (?:any other )?monsters,? except (from the Extra Deck|by Xyz Summon|by this card's effect), during the turn you activate this (?:card|effect)\.?$/i);
    if (only) {
      const frames = /Extra Deck/i.test(only[1]) ? ['fusion', 'synchro', 'xyz'] : /Xyz/i.test(only[1]) ? ['xyz'] : null;
      out.push({ kind: 'noSpecialSummon', when: 'activate', ...(frames ? { except: { anyOf: frames.map((frame) => ({ kind: 'monster', frame })) } } : {}) });
      continue;
    }
    // Temperance of Prophecy, Prior of the Ice Barrier: lower Levels, and Xyz Monsters (which have none), are allowed.
    const high = s.match(/^You cannot Special Summon (?:another|any)(?: other)? Level (\d+) or higher monsters? (?:during )?the turn you (?:activate|use) this (?:card|effect)\.?$/i);
    if (high) { out.push({ kind: 'noSpecialSummon', when: 'activate', except: { anyOf: [{ kind: 'monster', levelMax: Number(high[1]) - 1 }, { kind: 'monster', frame: 'xyz' }] } }); continue; }
    const m = s.match(/\byou cannot (.+?)(?:\.|$)/i);
    if (!m) continue;
    // The action is what comes before "the turn ..." (Lava Golem: "Normal Summon/Set the turn you Special Summon this card").
    const verb = m[1].split(/\b(?:during the turn|the turn|for the rest of|this turn)\b/i)[0];
    const kind = (ACTION.find(([, re]) => re.test(verb)) || [])[0];
    const when = (WHEN.find(([, re]) => re.test(m[1])) || [])[0];
    if (!kind || !when) continue;
    // "You cannot Special Summon or conduct your Battle Phase the turn you activate this card." (both)
    if (kind === 'noSpecialSummon' && /conduct your Battle Phase/i.test(verb)) out.push({ kind: 'noBattlePhase', when });
    // Harpie Lady Phoenix Formation: other Special Summons stay possible.
    if (kind === 'noSpecialSummon' && /monsters from the Main Deck or Extra Deck/i.test(verb)) { out.push({ kind, when, from: ['deck', 'extraDeck'] }); continue; }
    let except = null;
    const ex = m[1].match(/,? except (?:for )?((?:[^,(]|\([^)]*\))+?)(?:,|$)/i);
    if (ex) {
      const which = parseWhich(ex[1].trim());
      if (!which) continue; // an exception the app can't read: left to the players
      except = which.filter;
    }
    out.push({ kind, when, ...(except ? { except } : {}) });
  }
  cache.set(key, out);
  return out;
}
// "but you cannot activate cards, or the effects of cards, with that name for the rest of this
// turn" (Sangan, Witch of the Black Forest): about the card the effect added.
export const NAME_LOCK = /you cannot (?:activate|use) cards?,? or the effects of cards?,? with (?:that|the same) name/i;

// ---- what's in force ----
// Nature's Reflection: the damage this player's effects would do to the other is theirs this turn.
export const damageTurned = (duel, user) => !!duel && !!user && (duel.locks || []).some((l) => l && l.kind === 'damageTurned' && l.by !== user && l.turn === duel.turn);
export function locksFor(duel, user) {
  if (!duel) return [];
  return (duel.locks || []).filter((l) => l && l.turn === duel.turn && (l.by === user || l.both));
}
// Whether an activation is "on the field": a Spell or Trap Card, or an effect of a card in a
// Monster or Spell & Trap Zone (not one used from the hand or graveyard).
const inGraveNow = (room, card, action) => (action.zone ? action.zone === 'graveyard' : ['hostBoard', 'guestBoard'].some((b) => ((room[b] && room[b].graveyard) || []).some((c) => c && sameCopy(c, card))) && !onFieldNow(room, card, action));
function onFieldNow(room, card, action) {
  if (/Spell|Trap/.test(card.type || '') && !/Monster/.test(card.type || '') && !(action.effect && effectZone(action.effect))) return true;
  if (action.effect && effectZone(action.effect)) return false;
  return BOARDS.some((b) => ['m1', 'st'].some((row) => ((room[b] || {})[row] || []).map(on).some((c) => c && sameCopy(c, card))));
}
const raiOh = (room) => BOARDS.some((b) => ((room[b] || {}).m1 || []).map(on).some((c) => c && !c.set && !c.negated && c.name === 'Thunder King Rai-Oh'));
const didOf = (duel, user) => (duel && duel.did && duel.did.turn === duel.turn && duel.did[user]) || {};

// The Spell Cards among what a player activated this turn (did.activated is card ids), found where they are now.
const playedSpells = (room, did) => ['hostBoard', 'guestBoard'].flatMap((b) => ['graveyard', 'banishedZone', 'st'].flatMap((pile) => (room[b] && room[b][pile]) || []))
  .map((slot) => (slot && slot.card ? slot.card : slot)).filter((c) => c && /Spell/.test(c.type || '') && !/Monster/.test(c.type || '') && (did.activated || []).includes(c.id));

// Everything else a player activated this turn that isn't one of `named` (Bujingi Peacock).
const playedOthers = (room, did, named) => ['hostBoard', 'guestBoard'].flatMap((b) => ['graveyard', 'banishedZone', 'hand', 'st', 'm1'].flatMap((pile) => (room[b] && room[b][pile]) || []))
  .map((slot) => (slot && slot.card ? slot.card : slot)).filter((c) => c && (did.activated || []).includes(c.id) && !matchesFilter(c, { named }));

// What stops this player doing something now, in words (empty when nothing does).
//   action: { kind: 'special' | 'normal' | 'set' | 'battle' | 'activate' | 'search' | 'draw', card }
//   'activate' also checks the card's own "the turn you activate this card" against what you did.
// The phase after this one (null: the turn passes). Locks can take one out (Solomon's Lawbook
// 'skipStandby', Timeater 'skipMain1') or send Main Phase 2 back to a second Battle Phase
// (An Unfortunate Report, Weather Report 'battleAgain'; duel.js uses it up).
const ORDER = ['draw', 'standby', 'main1', 'battle', 'main2', 'end'];
export function phaseAfter(duel) {
  if (!duel || duel.phase === 'end') return null;
  const held = (kind) => (duel.locks || []).some((l) => l && l.kind === kind && l.turn === duel.turn && l.by === duel.turnPlayer);
  if (duel.phase === 'main2' && held('battleAgain')) return 'battle';
  const after = (phase) => (phase === 'main1' && duel.turn === 1 ? 'end' : ORDER[ORDER.indexOf(phase) + 1] || 'end');
  let next = after(duel.phase);
  if (next === 'standby' && held('skipStandby')) next = after(next);
  if (next === 'main1' && held('skipMain1')) next = after(next);
  return next;
}

// Mystical Fairy Elfuria: why this monster can't be used for an Xyz Summon now, or null.
export function xyzLevelLock(duel, user, card) {
  if (!card || /xyz/i.test(card.type || '')) return null;
  const l = locksFor(duel, user).find((x) => x.kind === 'xyzLevel' && x.level !== Number(card.levelNow ?? card.level));
  return l ? `is not Level ${l.level}, and only Level ${l.level} monsters can be used for an Xyz Summon now (${l.source})` : null;
}
export function lockProblems(room, user, action) {
  const duel = room && room.duel;
  if (!duel || duel.result) return [];
  // Rivalry of Warlords, Anti-Spell Fragrance, Summon Limit and the like (shared/field-rules.js).
  const out = fieldRuleProblems(room, user, action);
  // Soul Drain, Necrovalley, Deck Lockdown and other lasting rules (shared/lasting-rules.js).
  out.push(...lastingLockProblems(room, user, action.kind === 'activate' && !action.zone && action.effect ? { ...action, zone: effectZone(action.effect) } : action));
  // Prohibition, Chain Energy, Cold Wave (shared/top-rules.js).
  out.push(...topLockProblems(room, user, action));
  // Mechanical Hound, Naturia Bamboo Shoot, Royal Command (shared/simple-rules.js).
  out.push(...simpleLockProblems(room, user, action));
  const card = action.card || null;
  // Ancient Gear Golem's attack (pendingAttack.lockSpellTraps, set by the server): its opponent
  // can't activate Spells or Traps until the end of the Damage Step.
  const pa = duel.pendingAttack;
  if (action.kind === 'activate' && pa && pa.lockSpellTraps && pa.by !== user && card && /Spell|Trap/.test(card.type || '') && !/Monster/.test(card.type || '')) {
    out.push(`${pa.attackerName || 'The attacking monster'} is attacking: you can't activate Spell or Trap Cards until the end of the Damage Step.`);
  }
  // A Synchro Monster made with Torapart attacking (pendingAttack.lockTraps).
  if (action.kind === 'activate' && pa && pa.lockTraps && !pa.lockSpellTraps && pa.by !== user && card && /Trap/.test(card.type || '')) out.push(`${pa.attackerName || 'The attacking monster'} is attacking: you can't activate Trap Cards until the end of the Damage Step.`);
  if (action.kind === 'activate' && pa && pa.lockAllFor && pa.lockAllFor === user) out.push(`${pa.lockAllBy} is battling: you can't activate cards or effects until the end of the Damage Step.`);
  // Arcana Force VI - The Lovers, tails: "You cannot Tribute Summon "Arcana Force" monsters".
  if (action.kind === 'normal' && card && Number(card.level) >= 5 && String(card.name).includes('Arcana Force')
    && ((room[room.host === user ? 'hostBoard' : 'guestBoard'] || {}).m1 || []).map(on).some((c) => c && !c.set && !c.negated && c.arcana === 'tails' && c.name === 'Arcana Force VI - The Lovers')) {
    out.push('Arcana Force VI - The Lovers came up tails: you can\'t Tribute Summon "Arcana Force" monsters.');
  }
  for (const l of locksFor(duel, user)) {
    // What a card stops for the rest of the turn isn't about its own effect (Scapegoat): action.using.
    if (action.using && l.source === action.using.name) continue;
    const because = l.source ? ` (${l.source})` : '';
    // Bujingi Peacock: nothing but "Bujin" cards; Spellbook Library of the Crescent: no Spells but "Spellbook" ones.
    if (action.kind === 'activate' && l.kind === 'onlyNamedActivations' && card && !matchesFilter(card, { named: l.named }) && (!l.spells || (/Spell/.test(card.type || '') && !/Monster/.test(card.type || '')))) out.push(`You can only activate "${l.named}" ${l.spells ? 'Spell Cards' : 'cards'} for the rest of this turn${because}.`);
    if (action.kind === 'activate' && l.kind === 'noOtherActivations' && card && card.name !== l.source) out.push(`You can't activate other cards or effects for the rest of this turn${because}.`);
    // Number C107: Spells and Traps (activated on the field), and effects of cards on the field.
    // Abyss Dweller: "your opponent cannot activate any card effects in their GY this turn".
    if (action.kind === 'activate' && l.kind === 'noGraveyardActivations' && card && inGraveNow(room, card, action)) out.push(`You can't activate card effects in your graveyard for the rest of this turn${because}.`);
    // Block Golem: "their effects that activate on the field cannot be activated this turn".
    if (action.kind === 'activate' && l.kind === 'thatCard' && card && hasIt(l.uids, card) && (!l.onField || onFieldNow(room, card, action))) out.push(`You can't activate ${card.name}${l.onField ? "'s effects on the field" : ''} for the rest of this turn${because}.`);
    // Ghost Fairy Elfobia: monsters with a higher Level (an Xyz Monster has none).
    if (action.kind === 'activate' && l.kind === 'levelEffects' && card && /Monster/.test(card.type || '') && !/xyz/i.test(card.type) && (Number(card.levelNow ?? card.level) || 0) > l.level
      && !(l.untilMain1 && duel.turn > l.from && !['draw', 'standby', 'main1'].includes(duel.phase))) out.push(`Monsters with a Level higher than ${l.level} can't activate their effects${because}.`);
    if (action.kind === 'activate' && l.kind === 'noFieldActivations' && card && onFieldNow(room, card, action)) out.push(`You can't activate cards or effects on the field for the rest of this turn${because}.`);
    // (A plain noSpecialSummon, noSummon or noBattlePhase is restrictions.js summonProblems' and phaseProblem's.)
    if (action.kind === 'special' && l.kind === 'noSpecialSummon' && l.except && !(card && matchesFilter(card, l.except))) out.push(`You activated ${l.source} this turn, so you can only Special Summon some monsters, and not this one.`);
    if ((action.kind === 'normal' || action.kind === 'set') && l.kind === 'noNormalSummon') out.push(`You can't Normal Summon or Set for the rest of this turn${because}.`);
    if (action.kind === 'activate' && l.kind === 'name' && card && (l.names || []).includes(card.name)) out.push(`You can't activate cards or effects named "${card.name}" for the rest of this turn${because}.`);
    if (action.kind === 'special' && l.kind === 'noSynchro' && action.from === 'extraDeck' && /Synchro/.test((card && card.type) || '')) out.push(`You can't Synchro Summon this turn${because}.`);
    // Brotherhood of the Fire Fist - Lion Emperor: not the monster it returned, or another with its name.
    // Single Purchase: only monsters with the name it added.
    if (['special', 'normal'].includes(action.kind) && l.kind === 'onlySummonNamed' && card && !(l.names || []).includes(card.name)) out.push(`You can only Normal or Special Summon "${(l.names || [])[0]}" for the rest of this turn${because}.`);
    if (['special', 'normal'].includes(action.kind) && l.kind === 'noSummonNamed' && card && (l.names || []).includes(card.name)) out.push(`You can't Normal or Special Summon "${card.name}" for the rest of this turn${because}.`);
    if ((action.kind === 'search' || action.kind === 'draw') && l.kind === 'deckToHand') out.push(`Cards can't be added from the Deck to the hand for the rest of this turn${because}.`);
  }
  if (action.kind === 'search' && raiOh(room)) out.push('Thunder King Rai-Oh is face-up: neither player can add cards from their Deck to their hand except by drawing them.');
  if (action.kind === 'activate' && card) {
    const did = didOf(duel, user);
    // Bujingi Peacock: "You cannot activate cards or effects the turn you activate this effect, except "Bujin" cards".
    const only = String(card.desc || '').match(/You cannot activate cards or effects the turn you activate this (?:effect|card), except "([^"]+)" cards/i);
    if (only && playedOthers(room, did, only[1]).length) out.push(`${card.name}'s effect can't be activated the turn you activate other cards or effects that aren't "${only[1]}" ones, and you already have.`);
    for (const l of turnLocksOf(card)) {
      if (l.when !== 'activate') continue;
      // World of Prophecy: "You cannot Special Summon other monsters": its own Summon doesn't count.
      const others = /cannot Special Summon other monsters/i.test(card.desc || '');
      const own = others ? (did.specials || []).findIndex((c) => c.name === card.name) : -1;
      const specials = (did.specials || []).filter((c, i) => !(l.except && matchesFilter(c, l.except)) && i !== own);
      if (l.kind === 'noSpecialSummon' && (l.from ? specials.some((s) => s.ofDeck) : specials.length)) out.push(`${card.name} can't be activated the turn you Special Summon${l.except || others ? ' other monsters' : ''}, and you already have.`);
      if (l.kind === 'noSynchro' && (did.specials || []).some((c) => /Synchro/.test(c.type || ''))) out.push(`${card.name} can't be activated the turn you Synchro Summon, and you already have.`);
      if (l.kind === 'noNormalSummon' && did.normal) out.push(`${card.name} can't be activated the turn you Normal Summon or Set, and you already have.`);
      if (l.kind === 'noSummon' && (did.summoned || specials.length)) out.push(`${card.name} can't be activated the turn you Summon another monster, and you already have.`);
      if (l.kind === 'noAttack' && (duel.attacks || []).length && duel.turnPlayer === user) out.push(`${card.name} can't be activated the turn you declare an attack, and you already have.`);
      if (l.kind === 'noBattlePhase' && did.battle) out.push(`${card.name} can't be activated the turn you conduct your Battle Phase, and you already have.`);
      if (l.kind === 'onlyNamedActivations' && l.spells && playedSpells(room, did).some((c) => !matchesFilter(c, { named: l.named }))) out.push(`${card.name} can't be activated the turn you activate a Spell Card that isn't a "${l.named}" one, and you already have.`);
      if (l.kind === 'noOtherActivations' && (did.activated || []).some((id) => id !== card.id)) out.push(`${card.name}'s effect can't be activated the turn you activate other cards or effects, and you already have.`);
    }
  }
  if ((action.kind === 'special' || action.kind === 'normal' || action.kind === 'set') && card) {
    const did = didOf(duel, user);
    const how = action.kind === 'special' ? 'specialSummoned' : 'normalSummoned';
    for (const l of turnLocksOf(card)) {
      if (l.when !== how) continue;
      if (l.kind === 'noSpecialSummon' && (did.specials || []).length) out.push(`You can't Special Summon the turn you Normal Summon ${card.name}, and you already have.`);
      if (l.kind === 'noNormalSummon' && did.normal) out.push(`You can't Normal Summon or Set the turn you Special Summon ${card.name}, and you already have.`);
    }
  }
  return [...new Set(out)];
}

// Where an effect is used from, when its text says only the graveyard or only banished: for
// Soul Drain. Otherwise null (the card's own zone decides).
export function effectZone(effect) {
  const from = (effect && effect.from) || [];
  if (from.length && from.every((z) => z === 'graveyard')) return 'graveyard';
  if (from.length && from.every((z) => z === 'banished')) return 'banished';
  if (from.length && from.every((z) => z === 'monsters')) return 'monsters';
  return null;
}

// Whether an effect's steps add from the Deck to the hand ('search'), draw ('draw') or Special
// Summon ('special'), move a card out of a graveyard ('fromGrave') or
// Special Summon from the Deck ('deckSpecial'): what lockProblems is asked about before carrying it out.
export function effectActions(effect) {
  const kinds = new Set();
  for (const st of (effect && effect.steps) || []) {
    if (st.do === 'draw') kinds.add('draw');
    if (st.do === 'move' && st.to === 'hand' && st.pick && (st.pick.from || []).some((z) => z === 'deck' || z === 'extraDeck')) kinds.add('search');
    if ((st.do === 'move' && st.to === 'field' && !st.control) || st.do === 'token' || st.do === 'fusion') kinds.add('special');
    // A card moved out of a graveyard by the effect itself, not its cost (Necrovalley), and a
    // monster Special Summoned from the Main Deck (Deck Lockdown).
    const from = (st.pick && st.pick.from) || [];
    if (st.do === 'move' && !st.cost && st.to !== 'graveyard' && (from.includes('graveyard') || (st.pick && st.pick.self && (effect.from || []).length && effect.from.every((z) => z === 'graveyard')))) kinds.add('fromGrave');
    if (st.do === 'move' && st.to === 'field' && from.includes('deck')) kinds.add('deckSpecial');
    // The End of Anubis: it targets a card in a graveyard, and nowhere else.
    if (st.pick && st.pick.target && from.length && from.every((z) => z === 'graveyard')) kinds.add('aimGrave');
    if (st.do === 'special' && ['Morphing Jar', 'Dekoichi the Battlechanted Locomotive', 'Magical Merchant'].includes(st.name)) kinds.add('draw');
  }
  return [...kinds];
}

// ---- the server rule ----
const snap = (c) => ({ name: c.name, type: c.type, attribute: c.attribute, race: c.race, level: c.level, frameType: c.frameType });
function findCard(room, id) {
  for (const b of BOARDS) {
    const board = room[b] || {};
    for (const list of [board.m1, board.st, board.hand, board.graveyard, board.banishedZone]) {
      for (const slot of list || []) { const c = cardIn(slot); if (c && c.id === id) return c; }
    }
  }
  return null;
}
export function applyTurnRecord(previous, next) {
  if (!next || !next.duel || !previous || !previous.duel) return next;
  const duel = next.duel;
  const turn = duel.turn;
  const who = owners(next);
  const fresh = !duel.did || duel.did.turn !== turn;
  const did = fresh ? { turn } : structuredClone(duel.did);
  let locks = Array.isArray(duel.locks) ? duel.locks : [];
  const added = [];
  const mine = (u) => (did[u] = did[u] || { specials: [], normal: false, summoned: false, battle: false, specialEvents: 0, deckAdds: 0, activated: [] });
  const lockFrom = (card, user, when) => {
    for (const l of turnLocksOf(card)) {
      if (l.when !== when && !(when === 'activate' && l.when === 'after')) continue;
      if (l.kind === 'selfNoAttack' || l.kind === 'namedNoAttack' || l.kind === 'selfNoDirect') continue;
      const foe = l.theirs ? BOARDS.map((b) => who[b]).find((u) => u && u !== user) : null;
      if (l.theirs && !foe) continue;
      const lock = { by: foe || user, turn, kind: l.kind, source: card.name, ...(l.except ? { except: l.except } : {}), ...(l.from ? { from: l.from } : {}), ...(l.named ? { named: l.named } : {}), ...(l.spells ? { spells: true } : {}) };
      const same = (x) => x && x.by === lock.by && x.turn === turn && x.kind === lock.kind && x.source === lock.source;
      if (!locks.some(same) && !added.some(same)) added.push(lock);
    }
  };
  // A card activated: a Spell or Trap put face-up, or an effect announced (pendingActivation).
  const activated = (card, user, board, mayAttack = false) => {
    const d = mine(user);
    if (!card || d.activated.includes(card.id)) return;
    d.activated.push(card.id);
    if (/Spell/.test(card.type || '') && String(card.name || '').includes('Chronomaly')) d.chronomalySpell = true; // Chronomaly Aztec Mask Golem
    if (/Spell/.test(card.type || '') && String(card.name || '').includes('Spellbook')) d.spellbookSpell = true; // Temperance of Prophecy
    lockFrom(card, user, 'activate');
    for (const [kind, key] of [['selfNoAttack', 'noAttackTurn'], ['selfNoDirect', 'noDirectTurn']]) {
      if (!turnLocksOf(card).some((l) => l.kind === kind) || !board || (mayAttack && kind === 'selfNoAttack')) continue;
      const m1 = (next[board].m1 || []).map((slot) => { const c = cardIn(slot); return c && c.exists && sameCopy(c, card) ? { ...c, [key]: turn } : slot; });
      next = { ...next, [board]: { ...next[board], m1 } };
    }
    const names = turnLocksOf(card).filter((l) => l.kind === 'namedNoAttack').flatMap((l) => l.names);
    if (names.length && board) {
      const m1 = (next[board].m1 || []).map((slot) => { const c = cardIn(slot); return c && c.exists && names.includes(c.name) ? { ...c, noAttackTurn: turn } : slot; });
      next = { ...next, [board]: { ...next[board], m1 } };
    }
  };
  for (const b of BOARDS) {
    const user = who[b];
    if (!user) continue;
    const before = previous[b] || {}, after = next[b] || {};
    // Special Summons: monsters new to this Monster Zone, Special Summoned.
    const was = new Set((before.m1 || []).map(on).filter(Boolean).map(copyKey));
    const specials = (after.m1 || []).map(on).filter((c) => c && c.specialSummoned && !was.has(copyKey(c)) && !switchedSides(previous, b, c));
    if (specials.length) {
      const d = mine(user);
      // ofDeck: not seen in the hand, Graveyard or banished cards before, so from a Deck.
      const seenIn = new Set(BOARDS.flatMap((x) => ['hand', 'graveyard', 'banishedZone'].flatMap((z) => (previous[x] && previous[x][z]) || [])).filter(Boolean).map(copyKey));
      d.specials.push(...specials.map((c) => ({ ...snap(c), ...(c.isToken || seenIn.has(copyKey(c)) ? {} : { ofDeck: true }) })));
      d.specialEvents += 1;
      for (const c of specials) { lockFrom(c, user, 'specialSummoned'); lockFrom(c, user, 'onceSpecial'); }
      // A Ritual Spell goes from the hand to the graveyard in the write that Summons its monster
      // (card.ritualBy): it was activated too (Forbidden Arts of the Gishki: no Battle Phase that turn).
      for (const c of specials.filter((x) => x.ritualBy)) activated((after.graveyard || []).find((g) => copyKey(g) === c.ritualBy), user, b);
    }
    // Flip Summons (the duel screen marks the monster card.flipSummoned = the turn): Summon Limit counts them.
    const flippedBefore = new Set((before.m1 || []).map(on).filter((c) => c && c.flipSummoned === turn).map(copyKey));
    const flips = (after.m1 || []).map(on).filter((c) => c && c.exists && c.flipSummoned === turn && !flippedBefore.has(copyKey(c)));
    if (flips.length) mine(user).flips = (Number(mine(user).flips) || 0) + flips.length;
    // Cards added from the Deck to the hand outside the Draw Phase (what Droll & Lock Bird answers).
    const drew = (Number(before.deckCount) || 0) - (Number(after.deckCount) || 0);
    if (duel.phase !== 'draw' && drew > 0 && (after.hand || []).length > (before.hand || []).length && previous.duel.turn === turn) mine(user).deckAdds += 1;
    // Spells and Traps turned face-up.
    const up = new Set((before.st || []).map(on).filter((c) => c && !c.set).map(copyKey));
    for (const c of (after.st || []).map(on)) if (c && !c.set && !up.has(copyKey(c)) && /Spell|Trap/.test(c.type || '')) activated(c, user, null);
  }
  // The turn's Normal Summon or Set.
  const ns = duel.normalSummon;
  if (ns && ns.turn === turn && JSON.stringify(ns) !== JSON.stringify(previous.duel.normalSummon)) {
    const d = mine(ns.by);
    d.normal = true;
    if (ns.name) {
      d.summoned = true;
      const board = BOARDS.find((b) => who[b] === ns.by);
      const c = board && (next[board].m1 || []).map(on).find((x) => x && x.name === ns.name);
      if (c) lockFrom(c, ns.by, 'normalSummoned');
    }
  }
  if (duel.phase === 'battle' && duel.turnPlayer) mine(duel.turnPlayer).battle = true;
  // Tualatin: the defending player's monsters as the Battle Phase begins.
  if (duel.phase === 'battle' && (previous.duel.phase !== 'battle' || previous.duel.turn !== turn)) {
    for (const b of BOARDS) if (who[b] && who[b] !== duel.turnPlayer) did.battleStart = { [who[b]]: ((next[b] && next[b].m1) || []).map(on).filter(Boolean).map(copyKey) };
  }
  // Rank-Up-Magic - The Seventh One: what was drawn for the normal draw.
  const draw = newDraw(previous.duel, duel);
  if (draw && draw.how === 'normal' && draw.turn === turn && draw.by) mine(draw.by).normalDraw = draw.uids || draw.ids || [];
  // The other player couldn't answer it: the server has let it resolve already (duel.reveal).
  const shown = duel.reveal && (!previous.duel.reveal || previous.duel.reveal.at !== duel.reveal.at) ? duel.reveal : null;
  const pa = duel.pendingActivation || shown;
  if (pa && (!previous.duel.pendingActivation || previous.duel.pendingActivation.at !== pa.at) && pa.by && !pa.aimed) {
    const board = BOARDS.find((b) => who[b] === pa.by);
    // Naturia Hydrangea: the effect of a "Naturia" monster on its player's field.
    if (pa.kind === 'monster' && pa.zone === 'monsters' && String(pa.name || '').includes('Naturia')) mine(pa.by).naturiaEffect = true;
    activated(findCard(next, pa.id) || { name: pa.name, id: pa.id }, pa.by, board, !!pa.mayAttack);
    // Scrap Shark, Spellstone Sorcerer Karood (top-rules.js): the last activation, only while one is face-up.
    if (BOARDS.some((b) => (next[b].m1 || []).map(on).some((c) => c && !c.set && ['Scrap Shark', 'Spellstone Sorcerer Karood'].includes(c.name)) || (next[b].st || []).map(on).some((c) => c && !c.set && ['Powersink Stone', 'Doppelganger'].includes(c.name)))) did.lastUse = { by: pa.by, at: pa.at, kind: pa.kind, id: pa.uid || pa.id };
  }
  // Ghostrick Doll: flipped face-up this turn, and by whom; its End Phase effect waits wherever it goes next.
  for (const b of BOARDS) for (const c of ((next[b] && next[b].m1) || []).map(on)) {
    if (!c || c.set || c.name !== 'Ghostrick Doll' || ![c.flippedTurn, c.flipSummoned].includes(turn) || (did.dolls || []).some((d) => d.key === copyKey(c))) continue;
    did.dolls = [...(did.dolls || []), { key: copyKey(c), by: who[b] }];
  }
  // Summon Breaker: how many times the turn player Summoned (monsters Summoned together count once).
  const user = duel.turnPlayer;
  if (user && previous.duel.turn === turn && summonsIn(previous, next).some((s) => s.by === user)) mine(user).times = (Number(mine(user).times) || 0) + 1;
  // "At the start of Main Phase 1": the cards on the field that changed during it, either player's.
  if (duel.phase === 'main1' && previous.duel.phase === 'main1' && previous.duel.turn === turn) {
    const seen = (r) => new Map(BOARDS.flatMap((b) => ['m1', 'st'].flatMap((z) => ((r[b] && r[b][z]) || []).map(on).filter((c) => c && c.exists).map((c) => [copyKey(c), `${!!c.set}${!!c.defensePosition}`]))));
    const a = seen(previous), z = seen(next);
    const moved = [...new Set([...a.keys(), ...z.keys()])].filter((k) => a.get(k) !== z.get(k));
    if (moved.length) did.main1 = [...new Set([...(did.main1 || []), ...moved])].slice(0, 12);
  }
  const didChanged = fresh || JSON.stringify(did) !== JSON.stringify(duel.did);
  if (!didChanged && !added.length) return next;
  return { ...next, duel: { ...next.duel, did, ...(added.length ? { locks: [...locks, ...added] } : {}) } };
}

// "This card cannot attack during the turn you activate this effect." is about the effect it follows:
// true for the card's other effects (Mecha Phantom Beast Dracossack making Tokens).
export function attackStaysFree(card, effect) {
  const flat = (t) => String(t || '').replace(/\s+/g, ' ');
  const desc = flat(card && card.desc);
  const at = desc.search(/This card cannot attack (?:during )?the turn (?:you activate this effect|this effect is activated)/i);
  if (at < 0 || !effect) return false;
  const end = (t) => t.trim().replace(/[.\s]+$/, '').slice(-25).toLowerCase();
  const owns = (e) => end(flat(e.text).replace(/This card cannot attack (?:during )?the turn .*$/i, '')) === end(desc.slice(0, at));
  return !owns(effect) && parseActions(card).effects.some(owns);
}
