// Restrictions: what a card says can't (or can) happen, read from its text, and checks the duel
// screen and the server use with them.
//
// Read strictly, as card-actions.js is: a sentence counts only when the whole of it matches a
// known wording, so "While you control a Token, this card cannot be destroyed by battle" (which
// depends on the board) or "Once per turn, this card cannot be destroyed by battle" (which needs
// counting) stays the player's call.
//
// Light checking, like the rest of the app: a move a restriction forbids is explained and asked
// about, not refused, since another card can change what's allowed. Battle outcomes (a monster
// that can't be destroyed by battle, piercing damage, no battle damage) are applied as worked out.
//
// Kinds of restriction a card can have (restrictionsOf):
//   cannotAttack                 This card cannot attack.
//   cannotAttackTurnSummoned     Cannot attack the turn it is (Normal/Special) Summoned.
//   cannotAttackAfterEffect      This card cannot attack the turn you activate this effect.
//   cannotAttackDirectly         This card cannot attack your opponent directly.
//   canAttackDirectly            This card can attack your opponent directly.
//   othersCannotAttack           Other monsters you control cannot declare an attack.
//   cannotBeAttacked             Your opponent cannot target this card for attacks.
//   indestructibleByBattle       This card cannot be destroyed by battle.
//   piercing                     If this card attacks a Defense Position monster, inflict piercing battle damage.
//   noBattleDamage               You take no battle damage from battles involving this card.
//   cannotNormalSummon           Cannot be Normal Summoned/Set. (A Special Summon is the only way.)
//   cannotNormalSet              Requires 3 Tributes to Normal Summon (cannot be Normal Set).
//   cannotSpecialSummon          Cannot be Special Summoned.
//   cannotSpecialSummonFrom      Cannot be Special Summoned from the Deck / Graveyard: ['deck'] or ['graveyard'].
//   untargetable                 Neither player (or: your opponent) can target this card with card effects: 'both' or 'opponent'.
//   neitherPlayerSpecialSummons  Neither player can Special Summon monsters (while it's face-up).
//   locksWhenUsed                Using this card (or its effect) stops you, for the rest of the turn:
//                                ['noBattlePhase'] and/or ['noSpecialSummon'].

const clean = (s) => s.trim().replace(/\s+/g, ' ').replace(/\.\)?$/, '').replace(/^\(/, '');

// Sentences of a card's text (an Xyz, Fusion or Synchro Monster's material line is left out).
function sentencesOf(card) {
  const text = String((card && card.desc) || '');
  const lines = text.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
  const isExtra = /Fusion|Synchro|XYZ|Xyz/.test((card && card.type) || '');
  const body = isExtra && lines.length > 1 ? lines.slice(1) : lines;
  // Split on ". " outside quotes.
  const out = [];
  for (const line of body) {
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      cur += ch;
      if (ch === '"') quoted = !quoted;
      if (!quoted && ch === '.' && (line[i + 1] === ' ' || i === line.length - 1)) {
        out.push(cur);
        cur = '';
      }
    }
    if (cur.trim()) out.push(cur);
  }
  return out.map(clean).filter(Boolean);
}

// [kind, wording, value]: value is true unless given.
const WORDINGS = [
  ['cannotAttack', /^(?:This (?:face-up )?card|This monster) cannot (?:declare an )?attack$/i],
  ['cannotAttackTurnSummoned', /^(?:This card )?(?:cannot|can't) attack (?:during )?the turn (?:it is|it was|this card is|this card was) (?:Normal |Special |Flip )?Summoned$/i],
  ['cannotAttackAfterEffect', /^(?:This card cannot (?:declare an )?attack (?:during )?the turn (?:you activate this effect|this effect is activated|you activate this card's effect)|If you activate this effect, this card cannot (?:declare an )?attack (?:during )?this turn)$/i],
  ['cannotAttackDirectly', /^This card cannot attack (?:your opponent )?directly$/i],
  ['canAttackDirectly', /^(?:This card )?can attack (?:your opponent )?directly$/i],
  ['othersCannotAttack', /^Other monsters you control cannot (?:declare an )?attack$/i],
  ['cannotBeAttacked', /^(?:Your opponent cannot target this card for attacks|Your opponent cannot select this card as an attack target|This card cannot be (?:targeted for|selected as an) attack(?: target)?)$/i],
  ['indestructibleByBattle', /^(?:This card )?(?:cannot|can't) be destroyed by battle$/i],
  ['piercing', /^(?:If this card attacks a Defense Position monster, inflict (?:piercing )?battle damage(?: to your opponent)?|During battle between this attacking card and a Defense Position monster whose DEF is lower than the ATK of this card, inflict the difference as Battle Damage to your opponent|This card inflicts piercing battle damage(?: to your opponent)?)$/i],
  ['noBattleDamage', /^(?:You take no battle damage from battles involving this card|Battle damage to you from battles involving this card is 0|Any battle damage you take from battles involving this card becomes 0)$/i],
  ['cannotNormalSummon', /^(?:This card )?(?:cannot|can't) be Normal Summoned(?:\/| or )Set$/i],
  ['cannotNormalSet', /^Requires \d+ Tributes? to Normal Summon \(cannot be Normal Set\)?$|^(?:This card )?cannot be Normal Set$/i],
  ['cannotSpecialSummon', /^(?:This card )?(?:cannot|can't) be Special Summoned$/i],
  ['cannotSpecialSummonFrom', /^(?:This card )?cannot be Special Summoned from the (Deck|Graveyard|GY)$/i, (m) => [/deck/i.test(m[1]) ? 'deck' : 'graveyard']],
  ['untargetable', /^(?:Neither player can|Your opponent (?:cannot|can't)) target this card with card effects$|^This card cannot be targeted by (?:your opponent's )?card effects$/i, (m) => (/opponent/i.test(m[0]) ? 'opponent' : 'both')],
  ['neitherPlayerSpecialSummons', /^Neither player can Special Summon(?: monsters)?$/i],
  ['locksWhenUsed', /^You cannot conduct your Battle Phase (?:during )?the turn you activate this (?:card|effect)$/i, () => ['noBattlePhase']],
  ['locksWhenUsed', /^You cannot Special Summon(?: monsters)? (?:during )?the turn you activate this (?:card|effect)$/i, () => ['noSpecialSummon']],
];

const cache = new Map();

// The restrictions a card's own text gives it: { kind: true | value }.
export function restrictionsOf(card) {
  if (!card || !card.desc) return {};
  const key = `${card.id}|${card.desc}`;
  if (cache.has(key)) return cache.get(key);
  const found = {};
  for (const sentence of sentencesOf(card)) {
    // "Cannot be Normal Summoned/Set. Must be Special Summoned ..." and the like.
    const pieces = sentence.split(/(?<=Set)\.\s+/);
    for (const piece of pieces) {
      for (const [kind, re, value] of WORDINGS) {
        const m = clean(piece).match(re);
        if (!m) continue;
        const v = value ? value(m) : true;
        found[kind] = Array.isArray(v) && Array.isArray(found[kind]) ? [...new Set([...found[kind], ...v])] : v;
      }
    }
  }
  // How it has to be Summoned instead, for the message: "Must be Special Summoned by ..."
  const how = sentencesOf(card).find((s) => /^Must (?:first )?be Special Summoned\b/i.test(s));
  if (found.cannotNormalSummon && how) found.summonedBy = how;
  cache.set(key, found);
  return found;
}

const faceUp = (card) => !!(card && card.exists && !card.set);
const monstersOf = (board) => [1, 2, 3, 4, 5].map((i) => board && board.m1 && board.m1[i]).map((z) => (z && z.card ? z.card : z)).filter((c) => c && c.exists);
const faceUpCardsOf = (board) => [...((board && board.m1) || []), ...((board && board.st) || [])].map((z) => (z && z.card ? z.card : z)).filter(faceUp);

// Restrictions that last for the rest of a turn: duel.locks, [{ by, turn, kind, source }].
export const activeLocks = (duel, username) => ((duel && duel.locks) || []).filter((l) => l && l.turn === duel.turn && (!username || l.by === username));

// The locks using this card's effect puts on its player, as duel.locks entries.
export function locksFromUsing(card, { by, turn }) {
  const kinds = restrictionsOf(card).locksWhenUsed || [];
  return kinds.map((kind) => ({ by, turn, kind, source: card.name }));
}

// Why this monster may not attack this target (null for a direct attack), as sentences.
//   attacker, target  the cards (with current stats); attackerIndex is its Monster Zone
//   mine, theirs      the two boards; turn is duel.turn
export function attackProblems({ attacker, attackerIndex, target, mine, theirs, turn }) {
  const problems = [];
  if (!attacker) return problems;
  const r = restrictionsOf(attacker);
  if (r.cannotAttack) problems.push(`${attacker.name} can't attack.`);
  if (r.cannotAttackTurnSummoned && attacker.summonedTurn === turn) problems.push(`${attacker.name} can't attack the turn it's Summoned.`);
  if (attacker.noAttackTurn === turn) problems.push(`${attacker.name} can't attack this turn.`);
  const other = [1, 2, 3, 4, 5].map((i) => i !== attackerIndex && mine && mine.m1 && mine.m1[i]).find((c) => faceUp(c) && restrictionsOf(c).othersCannotAttack);
  if (other) problems.push(`${other.name} stops your other monsters attacking.`);
  if (!target) {
    if (r.cannotAttackDirectly) problems.push(`${attacker.name} can't attack directly.`);
  } else if (restrictionsOf(target).cannotBeAttacked && !target.set) {
    problems.push(`${target.name} can't be attacked.`);
  }
  return problems;
}

// May this monster attack directly although the opponent controls monsters?
export const attacksDirectly = (attacker) => !!restrictionsOf(attacker).canAttackDirectly;

// Adjusts a battle result (src/utils/battle.js resolveBattle) for the two monsters' restrictions.
// Also returns notes: what changed, in plain words.
export function applyRestrictions(result, attacker, target) {
  const r = { ...result, notes: [...(result.notes || [])] };
  const a = restrictionsOf(attacker);
  const t = target ? restrictionsOf(target) : {};
  if (target && r.targetDestroyed && t.indestructibleByBattle) {
    r.targetDestroyed = false;
    r.notes.push(`${target.name} can't be destroyed by battle.`);
  }
  if (r.attackerDestroyed && a.indestructibleByBattle) {
    r.attackerDestroyed = false;
    r.notes.push(`${attacker.name} can't be destroyed by battle.`);
  }
  if (target && r.defending && a.piercing) {
    const atk = Number(attacker.atk) || 0;
    const def = Number(target.def) || 0;
    if (atk > def) {
      r.damageToDefender = (r.damageToDefender || 0) + atk - def;
      r.notes.push(`${attacker.name} inflicts piercing damage.`);
    }
  }
  if (target && r.damageToDefender && t.noBattleDamage) {
    r.damageToDefender = 0;
    r.notes.push(`${target.name}: its controller takes no battle damage.`);
  }
  if (r.damageToAttacker && a.noBattleDamage) {
    r.damageToAttacker = 0;
    r.notes.push(`${attacker.name}: its controller takes no battle damage.`);
  }
  return r;
}

// Why the turn player may not go to this phase, as a sentence, or null.
export function phaseProblem(phase, duel, username) {
  if (phase !== 'battle') return null;
  const lock = activeLocks(duel, username).find((l) => l.kind === 'noBattlePhase');
  return lock ? `You activated ${lock.source} this turn, so you can't conduct your Battle Phase.` : null;
}

// Why this monster may not be Summoned this way, as sentences.
//   how    'normal' (Normal Summon), 'set' (Normal Set) or 'special'
//   from   for a Special Summon: 'hand', 'deck', 'graveyard', 'banished' or 'extraDeck'
//   boards the two boards, for cards that stop Special Summons; duel and username for locks
export function summonProblems(card, { how, from, boards = [], duel, username } = {}) {
  const problems = [];
  if (!card) return problems;
  const r = restrictionsOf(card);
  if ((how === 'normal' || how === 'set') && r.cannotNormalSummon) {
    problems.push(`${card.name} can't be Normal Summoned or Set${r.summonedBy ? `: ${r.summonedBy.replace(/\.$/, '')}` : ''}.`);
  }
  if (how === 'set' && r.cannotNormalSet && !r.cannotNormalSummon) problems.push(`${card.name} can't be Normal Set.`);
  if (how === 'special') {
    if (r.cannotSpecialSummon) problems.push(`${card.name} can't be Special Summoned.`);
    if ((r.cannotSpecialSummonFrom || []).includes(from)) problems.push(`${card.name} can't be Special Summoned from the ${from === 'deck' ? 'Deck' : 'Graveyard'}.`);
    const stopper = boards.flatMap(faceUpCardsOf).find((c) => restrictionsOf(c).neitherPlayerSpecialSummons);
    if (stopper) problems.push(`${stopper.name} stops both players Special Summoning.`);
    const lock = activeLocks(duel, username).find((l) => l.kind === 'noSpecialSummon');
    if (lock) problems.push(`You activated ${lock.source} this turn, so you can't Special Summon.`);
  }
  return problems;
}

// May a card effect of this player target this card? byOwner: the effect is its owner's.
export function canBeTargeted(card, { byOwner }) {
  const u = restrictionsOf(card).untargetable;
  if (!u || card.set) return true;
  return u === 'opponent' ? !!byOwner : false;
}

// A card's restrictions in plain sentences, for Examine. turn: duel.turn, for this turn's ones.
export function describeRestrictions(card, turn) {
  if (!card) return [];
  const r = restrictionsOf(card);
  const out = [];
  if (r.cannotAttack) out.push("Can't attack.");
  if (r.cannotAttackTurnSummoned) out.push(card.summonedTurn === turn ? "Can't attack this turn: it was Summoned this turn." : "Can't attack the turn it's Summoned.");
  if (card.noAttackTurn === turn) out.push("Can't attack this turn.");
  if (r.cannotAttackDirectly) out.push("Can't attack directly.");
  if (r.canAttackDirectly) out.push('Can attack directly.');
  if (r.othersCannotAttack) out.push("Your other monsters can't attack.");
  if (r.cannotBeAttacked) out.push("Can't be attacked.");
  if (r.indestructibleByBattle) out.push("Can't be destroyed by battle.");
  if (r.piercing) out.push('Inflicts piercing damage.');
  if (r.noBattleDamage) out.push('Its controller takes no battle damage from its battles.');
  if (r.untargetable) out.push(r.untargetable === 'both' ? "Card effects can't target it." : "Your opponent's card effects can't target it.");
  if (r.neitherPlayerSpecialSummons) out.push("Neither player can Special Summon while it's face-up.");
  if (r.cannotNormalSummon) out.push("Can't be Normal Summoned or Set.");
  if (r.cannotNormalSet && !r.cannotNormalSummon) out.push("Can't be Normal Set.");
  if (r.cannotSpecialSummon) out.push("Can't be Special Summoned.");
  return out;
}

// Short labels for a card's restrictions, for showing on it ("Can't attack", "Piercing").
export function restrictionLabels(card, turn) {
  const r = restrictionsOf(card);
  const out = [];
  if (r.cannotAttack || card.noAttackTurn === turn || (r.cannotAttackTurnSummoned && card.summonedTurn === turn)) out.push("Can't attack");
  if (r.indestructibleByBattle) out.push('Battle-proof');
  if (r.piercing) out.push('Piercing');
  if (r.canAttackDirectly) out.push('Direct attack');
  if (r.cannotBeAttacked) out.push('Unattackable');
  if (r.untargetable && !card.set) out.push('No target');
  return out;
}

export { monstersOf };
