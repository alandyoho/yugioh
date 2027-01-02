// "If this card would be destroyed, ... instead": what a card does in place of being destroyed.
//
// Two kinds, read from the card's text:
//   - an equip that is destroyed in place of the monster it's equipped to (Unions, Machina
//     Gearframe, Fighting Spirit, Gwenhwyfar), equipSubstitute(card);
//   - a monster that saves itself (selfSubstitute(card)): by destroying the monster it has
//     equipped (Relinquished, Thousand-Eyes Restrict, the Cyberdark Dragons), by detaching 1 Xyz
//     material (Number 101: Silent Honor ARK, Number 49: Fortune Tune), or by removing 1 of its
//     counters (Magical Citadel of Endymion).
// Each says whether it works against destruction by battle, by a card effect, or both.
//
// Destruction by battle: applyBattleSubstitutes (unions.js) puts the monster back afterwards.
// Destruction by a card effect: applyStep (card-actions.js) asks replaceDestruction before it
// takes a card off the field. "You can ... instead" is always taken: the player would want to. Where
// they also choose which card goes (choose: Sea Lancer, Power Tool Dragon), they're asked (saving.js).
//
// Also here, the sentences the server carries out when a card leaves the field
// (applyBanishOnLeaveRule in src/rules.js): "If this face-up card would leave the field, banish
// it instead" (Dark Magician of Chaos) and "If this face-up card would be sent from the field to
// the GY, place it on top of the Deck, instead" (Archlord Kristya).
import { sameCopy, uidOf, copyKey } from './copies.js';
import { parseWhich, matchesFilter } from './card-actions.js';
import { swapFor, applySwap } from './shields.js';

const cardIn = (slot) => (slot && slot.card ? slot.card : slot);
const exists = (c) => !!(c && c.exists);
const text = (card) => String((card && card.desc) || '').replace(/\s+/g, ' ');

const CAUSE = '(?: by battle)?(?: (?:or (?:by )?|by )(?:a )?card effects?)?';
// "If the equipped monster would be destroyed (by battle)(or card effect), (you can) destroy this card instead"
// "If it would be destroyed by battle, you can destroy this card instead" (Fighting Spirit)
// "● LIGHT: If the equipped monster would be destroyed by a card effect, you can destroy this card instead" (Gwenhwyfar)
const EQUIP = new RegExp(`(?:If|if) (?:the (?:equipped monster|monster that this card is equipped to)|a monster equipped with this card|it) (would be destroyed(?: as a result of battle|${CAUSE})|is destroyed as a result of battle), (?:(?:you can )?destroy this (?:card|Equip Card)|this card is destroyed),? instead`);
const SELF = [
  { kind: 'equipMonster', test: new RegExp(`If this card would be destroyed${CAUSE}, destroy (?:that|the) (?:equipped monster|monster equipped to it(?: by its effect)?),? instead`, 'i') },
  // Mermaid Archer; Dark Blade the Captain of the Evil World.
  { kind: 'equipMonster', test: /If this card would be destroyed, you can destroy the monster equipped to it with this effect,? instead/i },
  { kind: 'equipMonster', test: /If this card on the field would be destroyed, the monster equipped to it with this effect is destroyed,? instead/i },
  // Underground Arachnid.
  { kind: 'equipMonster', test: /If this card would be destroyed by battle, you can destroy the monster equipped to this card by its effect instead/i },
  // The Allure Queens.
  { kind: 'equipMonster', test: /If this card would be destroyed by battle, the equipped monster is destroyed instead/i },
  // Sea Lancer: "If this face-up card on the field would be destroyed, you can destroy 1 of those cards, instead"
  { kind: 'equipMonster', choose: true, test: /If this face-up card on the field would be destroyed, you can destroy 1 of those cards,? instead/i },
  // Power Tool Dragon: "... while equipped with an Equip Spell Card(s), you can send 1 of those cards to the Graveyard instead".
  { kind: 'equipSpell', choose: true, test: /If this card would be destroyed while equipped with an Equip Spell Card(?:\(s\))?, you can send 1 of those cards to the (?:GY|Graveyard) instead/i },
  { kind: 'detach', test: new RegExp(`If this (?:face-up )?card(?: on the field)? would be destroyed${CAUSE}, you can detach 1 (?:Xyz )?material from this card,? instead`, 'i') },
  // Number C102: "you can detach 2 Xyz Materials from this card instead"; Number 102: "detach all of its Xyz Materials".
  { kind: 'detach', test: new RegExp(`If this (?:face-up )?card(?: on the field)? would be destroyed${CAUSE}, you can detach (2|3|all of its) (?:Xyz )?materials(?: from this card)?,? instead`, 'i'), n: (m) => (/all/i.test(m[1]) ? 'all' : Number(m[1])) },
  // The Six Samurai: "you can destroy another face-up "Six Samurai" monster you control instead";
  // Great Shogun Shien, Nettles, Armed Sea Hunter: "... destroy a / 1 face-up ... monster you control instead".
  { kind: 'destroyOther', test: new RegExp(`If this (?:face-up )?card(?: on the field)? would be destroyed${CAUSE}, you can destroy (?:another|a|1) (face-up [^.]+? monster) you control,? instead`, 'i'),
    filter: (m) => { const w = parseWhich(`1 ${m[1]}`); return w && w.filter && w.filter.kind === 'monster' ? w.filter : null; } },
  { kind: 'counter', test: new RegExp(`If this (?:face-up )?card(?: on the field)? would be destroyed${CAUSE}, you can remove 1 [A-Za-z-]+ Counters? from this card,? instead`, 'i') },
];
// Defender, the Magical Knight: "Once per turn, if a Spellcaster monster(s) on the field would be
// destroyed, you can remove 1 Spell Counter from your field for each of those monsters instead."
const GUARD = /Once per turn, if (?:a|an) ([A-Z][\w-]*?)(?:-Type)? monster(?:\(s\))? on the field would be destroyed, you can remove 1 Spell Counter from your field for each of those monsters instead/i;
const LEAVE_BANISH = /If this face-up card would leave the field, banish it instead/i;
const TO_DECK_TOP = /If this face-up card would be sent from the field to the (?:GY|Graveyard), place it on top of the Deck,? instead/i;

// Which destruction a matched sentence covers.
const causes = (sentence) => {
  if (/as a result of battle/i.test(sentence)) return { battle: true, effect: false };
  const battle = /by battle/i.test(sentence);
  const effect = /card effect/i.test(sentence);
  return battle || effect ? { battle, effect } : { battle: true, effect: true };
};

export function equipSubstitute(card) {
  const m = EQUIP.exec(text(card));
  return m ? causes(m[0]) : null;
}
export function selfSubstitute(card) {
  const t = text(card);
  for (const s of SELF) {
    const m = s.test.exec(t);
    if (!m) continue;
    const filter = s.filter ? s.filter(m) : null;
    if (s.filter && !filter) continue;
    return { kind: s.kind, ...causes(m[0]), ...(s.choose ? { choose: true } : {}), ...(s.n ? { n: s.n(m) } : {}), ...(filter ? { filter } : {}) };
  }
  return null;
}
export const banishesOnLeave = (card) => LEAVE_BANISH.test(text(card));
export const goesToDeckTop = (card) => TO_DECK_TOP.test(text(card));

// The sentences above, taken out of a card's text before its effects are read: the rules carry
// them out, so they aren't left for the player.
export const SUBSTITUTE_SENTENCES = [GUARD, EQUIP, ...SELF.map((s) => s.test), LEAVE_BANISH, TO_DECK_TOP];
export function withoutSubstitutes(desc) {
  let out = String(desc || '');
  for (const re of SUBSTITUTE_SENTENCES) {
    out = out.replace(new RegExp(`(?:^|(?<=[.)]\\s*)|(?<=●\\s*[A-Z]+:\\s*))${re.source}[^.]*\\.\\)?\\s*`, re.flags.includes('i') ? 'gi' : 'g'), ' ');
  }
  return out.replace(/\s+/g, ' ').trim();
}

// What saves a monster (or a card in the Spell & Trap Zone, for counters) about to be destroyed:
// { kind, board, index, card } for an equip, or { kind } for the card itself; null if nothing.
// boards: { [name]: board } (both players); at: { board, zone: 'monsters'|'spelltraps', index }.
// Defender's guard: { board, index (its zone), from: { row, index } (the card losing the counter) }.
// ctx: { turn, guards: a Set of the guards already used for this same destruction }.
function guardFor(boards, card, { turn, guards } = {}) {
  for (const [name, b] of Object.entries(boards)) {
    for (let i = 1; i < ((b && b.m1) || []).length; i++) {
      const g = cardIn(b.m1[i]);
      const m = exists(g) && !g.set && !g.negated ? GUARD.exec(text(g)) : null;
      if (!m || String(card.race || '').toLowerCase() !== m[1].toLowerCase()) continue;
      if (turn != null && g.guardTurn === turn && !(guards && guards.has(copyKey(g)))) continue;
      let from = null;
      for (const row of ['st', 'm1']) (b[row] || []).forEach((slot, k) => { const c = cardIn(slot); if (exists(c) && !c.set && !c.aCounter && (Number(c.counters) || 0) > (from ? from.n : 0)) from = { row, index: k, n: Number(c.counters) }; });
      if (from) return { kind: 'guard', board: name, index: i, id: g.id, ...uidOf(g), name: g.name, from };
    }
  }
  return null;
}
// The guard's board after it saved a monster: the counter gone, and the use recorded.
export function payGuard(b, sub, turn) {
  const row = [...b[sub.from.row]];
  row[sub.from.index] = { ...cardIn(row[sub.from.index]), counters: sub.from.n - 1 };
  const next = { ...b, [sub.from.row]: row };
  const m1 = [...next.m1];
  if (exists(cardIn(m1[sub.index]))) m1[sub.index] = { ...cardIn(m1[sub.index]), ...(turn != null ? { guardTurn: turn } : {}) };
  return { ...next, m1 };
}
export function substituteFor(boards, at, card, cause, ctx = {}) {
  if (!exists(card) || card.set || card.negated) return null;
  const own = selfSubstitute(card);
  const works = (c) => c && c[cause];
  if (at.zone === 'monsters') {
    for (const [name, b] of Object.entries(boards)) {
      const st = (b && b.st) || [];
      for (let i = 0; i < st.length; i++) {
        const c = cardIn(st[i]);
        // By zone too: copies of a card share its id.
        if (!exists(c) || !c.equippedTo || !sameCopy(c.equippedTo, card) || (c.equippedTo.index != null && c.equippedTo.index !== at.index)) continue;
        // The monster equipped to Relinquished; an equip that saves its monster.
        const byOwn = own && works(own) && ((own.kind === 'equipSpell' && !c.set && c.race === 'Equip' && /Spell/.test(c.type || '')) || (own.kind === 'equipMonster' && c.equipMonster));
        // (A second destruction while the first choice is still open takes the first card.)
        if (byOwn || (!c.set && works(equipSubstitute(c)))) return { kind: 'equip', board: name, index: i, card: c, ...(byOwn && own.choose && !card.saving ? { choose: true } : {}) };
      }
    }
  }
  if (own && works(own) && own.kind === 'detach' && ((card.xyzMaterials || []).length >= (typeof own.n === 'number' ? own.n : 1))) return { kind: 'detach', n: own.n === 'all' ? card.xyzMaterials.length : own.n || 1 };
  if (own && works(own) && own.kind === 'destroyOther' && at.zone === 'monsters') {
    const m1 = (boards[at.board] && boards[at.board].m1) || [];
    for (let i = 1; i < m1.length; i++) {
      const c = cardIn(m1[i]);
      if (i === at.index || !exists(c) || c.set || sameCopy(c, card) || !matchesFilter(c, own.filter)) continue;
      return { kind: 'destroyOther', board: at.board, index: i, card: c };
    }
  }
  if (own && works(own) && own.kind === 'counter' && Number(card.counters) > 0) return { kind: 'counter' };
  // A counter another card placed on it to protect it (Card Guard, Magic Reflector), whatever destroys it.
  if (card.counterShield && Number(card.counters) > 0) return { kind: 'counter' };
  // Paying something else instead, written on a card or two (shields.js).
  const swap = swapFor(boards, at, card, cause, ctx);
  if (swap) return { kind: 'swap', ...swap };
  if (at.zone === 'monsters') return guardFor(boards, card, ctx);
  return null;
}

// Destruction by a card effect: carries out the substitute in boards (changed in place) and
// returns the log line, or null when the card is destroyed as usual. owners(card, boardName) is
// the board of the graveyard a card goes to.
export function replaceDestruction(boards, at, owners, leaving, ctx = {}) {
  const row = at.zone === 'monsters' ? 'm1' : 'st';
  const card = cardIn(boards[at.board][row][at.index]);
  const sub = substituteFor(boards, at, card, 'effect', ctx);
  if (!sub) return null;
  if (sub.kind === 'swap') { applySwap(boards, sub.ops, { owners, leaving, turn: ctx.turn }); return sub.line; }
  if (sub.kind === 'guard') {
    boards[sub.board] = payGuard(boards[sub.board], sub, ctx.turn);
    if (ctx.guards) ctx.guards.add(copyKey(sub));
    return `${sub.name} removed a Spell Counter instead of ${card.name} being destroyed.`;
  }
  if (sub.choose) {
    boards[at.board][row][at.index] = { ...card, saving: { at: Date.now(), turn: ctx.turn } };
    return `${card.name} would be destroyed: its controller chooses what goes instead.`;
  }
  if (sub.kind === 'equip') {
    boards[sub.board].st[sub.index] = { card: { defenseMode: false, exists: false } };
    for (const mat of sub.card.xyzMaterials || []) boards[owners(mat, sub.board)].graveyard.push(leaving(mat));
    boards[owners(sub.card, sub.board)].graveyard.push(leaving(sub.card));
    return `${sub.card.name} was destroyed instead of ${card.name}.`;
  }
  if (sub.kind === 'detach') {
    const gone = card.xyzMaterials.slice(0, sub.n || 1);
    boards[at.board][row][at.index] = { ...card, xyzMaterials: card.xyzMaterials.slice(sub.n || 1), ...(ctx.turn ? { savedTurn: ctx.turn } : {}) };
    for (const mat of gone) boards[owners(mat, at.board)].graveyard.push(leaving(mat));
    return `${card.name} detached ${gone.map((m) => m.name).join(' and ')} instead of being destroyed.`;
  }
  if (sub.kind === 'destroyOther') {
    boards[sub.board].m1[sub.index] = { card: { defenseMode: false, exists: false } };
    for (const mat of sub.card.xyzMaterials || []) boards[owners(mat, sub.board)].graveyard.push(leaving(mat));
    boards[owners(sub.card, sub.board)].graveyard.push(leaving(sub.card));
    return `${sub.card.name} was destroyed instead of ${card.name}.`;
  }
  boards[at.board][row][at.index] = { ...card, counters: Number(card.counters) - 1 };
  return `${card.name} removed a counter instead of being destroyed.`;
}
