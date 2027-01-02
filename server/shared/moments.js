// "When ..." and "If ..." moments of effects the reader keeps as words (effect.whenText): what one room
// update did, matched against those words, so the effect is offered by itself instead of the player
// having to say it happened.
//
//   findMoments(before, after, { me, board, facts }) -> [{ card, effect, self, what, flip? }]
//       flip: a Set Spell or Trap of yours that has to be turned face-up first
//   momentHolds(whenText, { mine, theirs, card, turn, duel, me }) -> true | false | null
//       words that describe the board ("if "Harpie Lady" is on the field") rather than something
//       happening; null when they aren't that
//   knowsMoment(effect)  whether the app recognises the words at all (tests, and the report)
//
// What isn't written on the boards themselves is marked on the cards as it happens:
//   card.byOwnEffect (turn), card.summonedBy { name, type, race }, card.summonedFrom, card.tributes
//   [{ name, race, attribute, type }], card.materialFor { name, attribute, race }, card.sentBy
//   { name, type, race, turn }, card.addedFrom { zone, turn } (card-actions.js, the duel screen), and
//   card.left (revivals.js).
import { vassalHit } from './restrictions.js';
import { sameCopy, uidOf, copyKey, isIt, hasIt, byCopy } from './copies.js';
import { boardNeedsProblem, parseActions, parseWhich, matchesFilter, isEffectMonster } from './card-actions.js';
import { revivalOf } from './revivals.js';
import { answerOf } from './quick-answers.js';
import { newDraw } from './drew.js';
import { currentStats } from './stats.js';
import { RESPONSES } from './attack-responses.js';

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const on = (slot) => { const c = cardIn(slot); return c && c.exists ? c : null; };
const other = (b) => (b === 'hostBoard' ? 'guestBoard' : 'hostBoard');
const isMonster = (c) => /Monster/.test((c && c.type) || '') || !!(c && c.isToken);
const frame = (c) => String((c && c.frameType) || '').toLowerCase();
const counts = (list) => { const n = new Map(); for (const c of list || []) if (c) n.set(copyKey(c), (n.get(copyKey(c)) || 0) + 1); return n; };
const fieldCards = (b) => ['m1', 'st'].flatMap((row) => ((b && b[row]) || []).map((slot, index) => ({ c: on(slot), row, index })).filter((x) => x.c));
const arrivals = (was, now) => { const n = counts(was), seen = new Map(), out = []; (now || []).forEach((card, index) => { if (!card) return; const k = (seen.get(copyKey(card)) || 0) + 1; seen.set(copyKey(card), k); if (k > (n.get(copyKey(card)) || 0)) out.push({ card, index }); }); return out; };

// ---- what happened ----
// A Chain of 2 or more links that has just resolved (activation-responses.js duel.longChain), or null.
export const chainResolved = (before, after) => { const c = after && after.duel && after.duel.longChain; const was = before && before.duel && before.duel.longChain; return c && !(was && was.at === c.at) ? c : null; };
// The activations whose answers are over: the links of a Chain that just resolved, or the one the other
// player couldn't answer (duel.reveal). [{ by, name, id, uid?, kind, zone }]
function activationsIn(before, after) {
  const was = before.duel.pendingActivation, now = after.duel.pendingActivation, shown = after.duel.reveal;
  const base = (p) => (p.chain && p.chain.length ? p.chain[0] : p);
  const over = was && !(now && base(now).at === base(was).at) ? [...(was.chain || []), was].filter((l) => !l.aimed && !l.summon) : [];
  const fresh = shown && !(before.duel.reveal && before.duel.reveal.at === shown.at) && !over.some((l) => l.at === shown.at) && !(now && now.at === shown.at) ? [shown] : [];
  return [...over, ...fresh];
}
export function factsOf(before, after, { me, board }) {
  [before, after] = byCopy(before, after);
  const them = other(board), turn = after.duel.turn;
  const was = { mine: before[board] || {}, theirs: before[them] || {} }, now = { mine: after[board] || {}, theirs: after[them] || {} };
  const pa = after.duel.pendingAttack, pb = before.duel.pendingAttack;
  const declared = pa && pa.status === 'declared' && !pa.instead && !(pb && pb.status !== 'own' && pb.attackerId === pa.attackerId && pb.by === pa.by) ? pa : null;
  const finished = pb && !(pa && pa.attackerId === pb.attackerId && pa.by === pb.by) ? pb : null;
  const summons = [], turned = [], left = [], added = [];
  const m1Counts = (r) => counts([...((r[board] || {}).m1 || []), ...((r[them] || {}).m1 || [])].map(on).filter(Boolean));
  const zoned0 = m1Counts(before), zoned1 = m1Counts(after);
  for (const side of ['mine', 'theirs']) {
    const h0 = counts(was[side].hand), h1 = counts(now[side].hand), g0 = counts(was[side].graveyard), g1 = counts(now[side].graveyard);
    (now[side].m1 || []).forEach((slot, index) => {
      const c = on(slot), old = on((was[side].m1 || [])[index]);
      if (!c) return;
      if (old && sameCopy(old, c)) {
        if (old.set && !c.set) summons.push({ card: c, side, index, how: 'flip' });
        else if (!c.set && !old.set && !!old.defensePosition !== !!c.defensePosition) turned.push({ card: c, side, index, to: c.defensePosition ? 'defense' : 'attack' });
        return;
      }
      if (c.controlTaken || (zoned1.get(copyKey(c)) || 0) <= (zoned0.get(copyKey(c)) || 0)) return; // moved, or its control changed
      const fromHand = (h0.get(copyKey(c)) || 0) > (h1.get(copyKey(c)) || 0), fromGrave = (g0.get(copyKey(c)) || 0) > (g1.get(copyKey(c)) || 0);
      const how = c.set ? 'set' : c.specialSummoned || !fromHand ? 'special' : 'normal';
      summons.push({ card: c, side, index, how, from: c.summonedFrom || (fromHand ? 'hand' : fromGrave ? 'graveyard' : /Fusion|Synchro|XYZ|Link/i.test(c.type || '') ? 'extraDeck' : 'deck'), token: !!c.isToken });
    });
    // Cards that reached a graveyard, the banished cards or a hand.
    for (const [pile, zone] of [['graveyard', 'graveyard'], ['banishedZone', 'banished'], ['hand', 'hand']]) {
      for (const { card, index } of arrivals(was[side][pile], now[side][pile])) {
        const field = ['mine', 'theirs'].flatMap((s) => fieldCards(was[s]).filter((x) => sameCopy(x.c, card) && !fieldCards(now[s]).some((y) => y.row === x.row && y.index === x.index && sameCopy(y.c, card))).map((x) => ({ ...x, s })))[0] || null;
        const fromHand = !field && zone !== 'hand' && (h0.get(copyKey(card)) || 0) > (h1.get(copyKey(card)) || 0);
        const fromGrave = !field && zone !== 'graveyard' && (g0.get(copyKey(card)) || 0) > (g1.get(copyKey(card)) || 0);
        const fromDeck = !field && !fromHand && !fromGrave;
        const battle = !!(field && finished && hasIt([finished.attackerId, finished.targetId], card));
        const by = (card.left && card.left.turn === turn && card.left.by) || (card.wentToGrave && card.wentToGrave.turn === turn && card.wentToGrave.by) || null;
        const row = { card, side, zone, index, field, fromHand, fromDeck, fromGrave, battle, by,
          byOpponent: battle || (by ? by !== me : after.duel.turnPlayer !== me), destroyed: battle || (card.destroyedTurn != null && (card.destroyedTurn === true || card.destroyedTurn === turn)),
          sentBy: card.sentBy && card.sentBy.turn === turn ? card.sentBy : null, foe: null };
        if (battle) { const id = isIt(card, finished.attackerId) ? finished.targetId : finished.attackerId; row.foe = ['mine', 'theirs'].flatMap((s) => fieldCards(was[s])).map((x) => x.c).find((c) => isIt(c, id)) || null; row.attacked = isIt(card, finished.targetId); row.attacking = isIt(card, finished.attackerId); }
        if (zone === 'hand') added.push(row);
        if (field || zone !== 'hand') left.push(row);
      }
    }
  }
  const lp = (s) => (Number(now[s].lifePoints) || 0) - (Number(was[s].lifePoints) || 0);
  const at = (s, i) => (i == null ? null : on(((s === 'mine' ? now.mine : now.theirs).m1 || [])[i]));
  const attackOf = (p) => { if (!p) return null; const mineAtk = p.by === me; return { mine: mineAtk, direct: p.targetId == null, attacker: at(mineAtk ? 'mine' : 'theirs', p.attackerIndex), attackerIndex: p.attackerIndex, attackerId: p.attackerId, target: at(mineAtk ? 'theirs' : 'mine', p.targetIndex), targetIndex: p.targetIndex, targetId: p.targetId }; };
  // Spells and Traps turned face-up, and an attack stopped before its damage (the log says so).
  const ups = [];
  for (const side of ['mine', 'theirs']) (now[side].st || []).forEach((slot, index) => { const c = on(slot), old = on((was[side].st || [])[index]); if (c && !c.set && !(old && sameCopy(old, c) && !old.set) && /Spell|Trap/.test(c.type || '') && !/Monster/.test(c.type || '')) ups.push({ card: c, side, index }); });
  const fresh = (after.duel.log || []).slice(-6).filter((l) => l && !(before.duel.log || []).some((o) => o && o.at === l.at && o.text === l.text));
  const stopped = !!finished && fresh.some((l) => /attack (?:was|is) (?:stopped|negated)|(?:stopped|negated) the attack/i.test(l.text || ''));
  const d = newDraw(before.duel, after.duel);
  const drew = d ? { ...d, ids: d.uids || d.ids, side: d.by === me ? 'mine' : 'theirs' } : null;
  const acts = activationsIn(before, after);
  const neg = after.duel.lastNegated, negations = neg && !(before.duel.lastNegated && before.duel.lastNegated.at === neg.at) ? neg.links || [] : [];
  const paid = after.duel.missedTiming, cost = paid && !(before.duel.missedTiming && before.duel.missedTiming.at === paid.at) ? paid : null;
  return { chain: chainResolved(before, after), acts, negations, cost, drew, ups, stopped, me, turn, was, now, summons, turned, left, added, declared: attackOf(declared), finished: attackOf(finished), lp: { mine: lp('mine'), theirs: finished && vassalHit(before, them) ? 0 : lp('theirs') }, duel: after.duel, duelWas: before.duel };
}

// ---- which cards the words mean ----
const WORDS = new Map();
// "face-up "Blackwing"", "Level 5 or higher Zombie-Type", "Warrior" -> a filter, or null.
function filterOf(words) {
  const w = String(words || '').trim().replace(/^(?:an?|another|1|your|any)\s+/i, '');
  if (WORDS.has(w)) return WORDS.get(w);
  let f = null;
  if (!w || /^face-up$/i.test(w)) f = { kind: 'monster', ...(w ? { faceUp: true } : {}) };
  else { const got = parseWhich(`1 ${w} monster`); if (got && got.filter && got.filter.kind === 'monster' && !got.all) f = got.filter; }
  WORDS.set(w, f);
  return f;
}
const fits = (c, f) => { if (!c || !f) return false; const { faceUp, faceDown, ...rest } = f; return !(faceUp && c.set) && matchesFilter({ ...c }, rest); };
// The card an effect came from: '"Gladiator Beast" monster', 'Beast-Type monster', '"Dark World" card'.
function sourceFits(by, words) {
  if (!by) return false;
  return words.split(/ or (?:an? )?/i).some((part) => {
    const m = part.trim().match(/^(?:an? )?(?:"([^"]+)"|([A-Z][\w-]*?)(?:-Type)?)(?: (monster|card|Spell Card|Trap Card))?$/);
    if (!m) return false;
    if (m[1] && !String(by.name || '').includes(m[1])) return false;
    if (m[2] && by.race !== m[2]) return false;
    return !(m[3] === 'monster' && !/Monster/.test(by.type || '')) && !(m[3] === 'Spell Card' && !/Spell/.test(by.type || ''));
  });
}
const NAME = '"([^"]+)"';

// ---- moments about the card itself ----
// Each: [words, (match, ctx) => where the card now is ({ zone, index }) or null]. ctx: { card, zone, index, f, set }.
const arrived = (x, hows) => (x.zone === 'monsters' && x.f.summons.find((s) => s.side === 'mine' && s.index === x.index && sameCopy(s.card, x.card) && hows.includes(s.how))) || null;
// Attacked while Set: flipped face-up by the attack, then destroyed by it, all in one update (Dark Dust Spirit).
const flippedByBattle = (x) => (x.zone === 'graveyard' && x.f.left.some((l) => l.battle && lostMonster(l) && l.field.c.set && sameCopy(l.field.c, x.card)) ? x : null);
const others = (x, filter = () => true) => fieldCards(x.f.now.mine).filter((y) => !(y.row === 'm1' && y.index === x.index) && filter(y));
const monstersOf = (b) => fieldCards(b).filter((y) => y.row === 'm1');
const thisWay = (x) => { const a = arrived(x, ['special', 'normal']); return a && (x.card.byOwnEffect === x.f.turn || (a.how === 'normal' && (x.card.tributes || []).length >= 3)) ? a : null; };
const materialsBefore = (x) => { const old = x.zone === 'monsters' && monstersOf(x.f.was.mine).find((y) => sameCopy(y.c, x.card)); return old ? (old.c.xyzMaterials || []).length : 0; };
const SELF = [
  [/^this card is flipped face-up$/i, (m, x) => arrived(x, ['flip']) || flippedByBattle(x)],
  // Battlin' Boxer Lead Yoke; Number C102, once none are left.
  [/^(?:an Xyz Material is detached from this card|the last Xyz Material is detached from this card)$/i, (m, x) => { const n = (x.card.xyzMaterials || []).length; return materialsBefore(x) > n && (!/last/i.test(m[0]) || !n) ? x : null; }],
  [/^the battle position of this card is changed$/i, (m, x) => (x.zone === 'monsters' && (x.f.turned.some((t) => t.side === 'mine' && t.index === x.index && sameCopy(t.card, x.card)) || arrived(x, ['flip'])) ? x : null)],
  // Shore Knight; Tanngnjostr.
  [/^the battle position of this face-up card on the field is changed$/i, (m, x) => (x.zone === 'monsters' && x.f.turned.some((t) => t.side === 'mine' && t.index === x.index && sameCopy(t.card, x.card)) ? x : null)],
  [/^this Defense Position card on the field is changed to face-up Attack Position$/i, (m, x) => (x.zone === 'monsters' && (x.f.turned.some((t) => t.side === 'mine' && t.index === x.index && t.to === 'attack' && sameCopy(t.card, x.card)) || (arrived(x, ['flip']) && !x.card.defensePosition)) ? x : null)],
  [/^(?:this card|it) is Normal Summoned or flipped face-up$/i, (m, x) => arrived(x, ['normal', 'flip']) || flippedByBattle(x)],
  [/^this face-up card on the field returns to the hand$/i, (m, x) => (x.zone === 'hand' && x.f.added.some((a) => a.side === 'mine' && a.index === x.index && sameCopy(a.card, x.card) && a.field && !(a.field.c || {}).set) ? x : null)],
  [/^this card is Flip or Special Summoned$/i, (m, x) => arrived(x, ['flip', 'special'])],
  [/^(?:this card is )?(?:Special )?Summoned this way$|^you do(?:, after damage calculation)?$/i, (m, x) => (revivalOf(x.card) ? null : thisWay(x))],
  [/^this card is Special Summoned from the hand$/i, (m, x) => { const a = arrived(x, ['special']); return a && a.from === 'hand' ? a : null; }],
  [/^this card is Special Summoned from (?:the|your) (?:GY|Graveyard)(?: by the effect of an? (.+))?$/i, (m, x) => { const a = arrived(x, ['special']); return a && a.from === 'graveyard' && (!m[1] || sourceFits(x.card.summonedBy, m[1])) ? a : null; }],
  [/^this card is Special Summoned (in Attack Position )?by the effect of an? (.+)$/i, (m, x) => { const a = arrived(x, ['special']); return a && sourceFits(x.card.summonedBy, m[2]) && !(m[1] && x.card.defensePosition) ? a : null; }],
  [new RegExp(`^this card is Normal Summoned while you control ${NAME}$`, 'i'), (m, x) => (arrived(x, ['normal']) && others(x, (y) => !y.c.set && matchesFilter(y.c, { names: [m[1]] })).length ? x : null)],
  [/^this card is Normal Summoned while you control no other monsters$/i, (m, x) => (arrived(x, ['normal']) && monstersOf(x.f.now.mine).length === 1 ? x : null)],
  [/^this card is Normal Summoned, if your opponent controls a monster and you control no other (cards|monsters)$/i, (m, x) => (arrived(x, ['normal']) && monstersOf(x.f.now.theirs).length && !others(x, (y) => /cards/i.test(m[1]) || y.row === 'm1').length ? x : null)],
  [new RegExp(`^this card is Special Summoned while you control an? ${NAME} monster(?:,? except ${NAME})?$`, 'i'), (m, x) => (arrived(x, ['special']) && others(x, (y) => y.row === 'm1' && !y.c.set && matchesFilter(y.c, { named: m[1], ...(m[2] ? { except: m[2] } : {}) })).length ? x : null)],
  [new RegExp(`^(?:you Tribute Summon this card|this card is Tribute Summoned) by Tributing (?:at least 1|an?) ${NAME} monster$`, 'i'), (m, x) => (arrived(x, ['normal']) && (x.card.tributes || []).some((t) => String(t.name || '').includes(m[1])) ? x : null)],
  // Strong Wind Dragon: by its Type.
  [/^this card is Tribute Summoned by Tributing an? ([A-Z][A-Za-z-]*?)-Type monster$/, (m, x) => (arrived(x, ['normal']) && (x.card.tributes || []).some((t) => t.race === m[1]) ? x : null)],
  [/^this (?:face-up )?(?:Attack Position |Defense Position )?card is changed from (?:face-up )?(Attack|Defense) Position to (?:face-up )?(?:Attack|Defense) Position$|^this face-up (Attack|Defense) Position card is changed to face-up (?:Attack|Defense) Position$/i,
    (m, x) => (x.zone === 'monsters' && x.f.turned.some((t) => t.side === 'mine' && t.index === x.index && t.to !== (m[1] || m[2]).toLowerCase()) ? x : null)],
  [/^this (Attack Position |Defense Position |face-up )?card is targeted for an attack(?:,? while it has no (?:Xyz )?materials?)?$/i, (m, x) => {
    const a = x.f.declared;
    return x.zone === 'monsters' && a && !a.mine && a.targetIndex === x.index && isIt(x.card, a.targetId) && !x.card.set && !(/no/i.test(m[0]) && (x.card.xyzMaterials || []).length) && !(/Attack/i.test(m[1] || '') && x.card.defensePosition) && !(/Defense/i.test(m[1] || '') && !x.card.defensePosition) ? x : null;
  }],
  [new RegExp(`^this card declares an attack while ${NAME} is on the field$`, 'i'), (m, x) => { const a = x.f.declared; return x.zone === 'monsters' && a && a.mine && a.attackerIndex === x.index && upNamed(x.f, m[1]) ? x : null; }],
  [/^this card attacked or was attacked, after damage calculation$/i, (m, x) => { const a = x.f.finished; return x.zone === 'monsters' && a && (a.mine ? a.attackerIndex === x.index && isIt(x.card, a.attackerId) : a.targetIndex === x.index && isIt(x.card, a.targetId)) ? x : null; }],
  [/^this card destroys an opponent's face-up Attack Position monster by battle$/i, (m, x) => { const l = x.zone === 'monsters' && killedBy(x.f, x.card, x.index); return l && !l.field.c.defensePosition && !l.field.c.set ? { killed: goneAbout(l) } : null; }],
  [/^this card destroys an opponent's Defense Position monster by battle$/i, (m, x) => { const l = x.zone === 'monsters' && killedBy(x.f, x.card, x.index); return l && l.field.c.defensePosition ? { killed: goneAbout(l) } : null; }],
  [/^this card was Special Summoned by the effect of an? (.+?)(?:,? and it|, each time this card) destroys an opponent's monster by battle(?: and sends it to the (?:GY|Graveyard))?$/i, (m, x) => (x.zone === 'monsters' && sourceFits(x.card.summonedBy, m[1]) && killedBy(x.f, x.card, x.index) ? x : null)],
  [/^you draw this card, if you have no other cards in your hand$/i, (m, x) => (x.zone === 'hand' && (x.f.now.mine.hand || []).filter(Boolean).length === 1 && drew(x.f).some((a) => a.index === x.index) ? x : null)],
  [/^this card destroys an opponent's monster by battle(?: while it has (?:Xyz )?Material| and remains on the field)$/i, (m, x) => (x.zone === 'monsters' && killedBy(x.f, x.card, x.index) && !(/material/i.test(m[0]) && !(x.card.xyzMaterials || []).length) ? x : null)],
  [/^(?:this card is added from (?:the|your) Deck( or (?:Graveyard|GY))? to your hand)(?:, except by drawing it| by a card effect)?$/i, (m, x) => (x.zone === 'hand' && x.f.added.some((a) => a.side === 'mine' && a.index === x.index && sameCopy(a.card, x.card) && !a.field && x.card.addedFrom && x.card.addedFrom.turn === x.f.turn && (x.card.addedFrom.zone === 'deck' || (m[1] && x.card.addedFrom.zone === 'graveyard'))) ? x : null)],
  // R-Genex Oracle: which card's effect added it (card.addedFrom.by).
  [/^this card is added from (?:the|your) Deck to your hand by the effect of an? (.+)$/i, (m, x) => (x.zone === 'hand' && x.f.added.some((a) => a.side === 'mine' && a.index === x.index && sameCopy(a.card, x.card)) && x.card.addedFrom && x.card.addedFrom.turn === x.f.turn && x.card.addedFrom.zone === 'deck' && sourceFits(x.card.addedFrom.by, m[1]) ? x : null)],
];
// Cards drawn: they went from the Deck to the hand in one update, and no effect added them.
const drew = (f) => f.added.filter((a) => a.side === 'mine' && a.fromDeck && Number(f.now.mine.deckCount) < Number(f.was.mine.deckCount) && !(a.card.addedFrom && a.card.addedFrom.turn === f.turn));
const upNamed = (f, name) => ['mine', 'theirs'].some((s) => fieldCards(f.now[s]).some((y) => !y.c.set && matchesFilter(y.c, { names: [name] })));
// My monster in this zone destroyed the other by battle: the other reached a graveyard and it's still there.
const killedBy = (f, card, index) => { const a = f.finished; if (!a || a.direct) return null; const attacking = a.mine; if (!isIt(card, attacking ? a.attackerId : a.targetId) || (attacking ? a.attackerIndex : a.targetIndex) !== index) return null; return f.left.find((l) => l.battle && isIt(l.card, attacking ? a.targetId : a.attackerId)) || null; };

// "this card [in your possession | you control] is destroyed [by ...] [and sent to your GY] ...": the
// ways of leaving, phrase by phrase; null when a phrase isn't one of these.
const LEAVE = new Map();
function leaveSpec(t) {
  if (LEAVE.has(t)) return LEAVE.get(t);
  let s = ` ${t.replace(/ \(either by battle or by card effect\)/i, '').replace(/^it is destroyed and this card is sent/i, 'this card is destroyed and sent')} `;
  // Core Blaster, Telekinetic Charging Cell: the monster goes, and this card with it.
  const withIt = s.match(/^ the equipped monster is (?:destroyed|removed from the field) and this card is sent to (?:the|your) (?:GY|Graveyard) $/i);
  if (withIt) { const out = { withHost: /destroyed/i.test(s) ? 'destroyed' : 'gone', fromField: true, zone: 'graveyard' }; LEAVE.set(t, out); return out; }
  // Orb of Yasaka, Sword of Kusanagi, Spirit Burner (hand); Battle Halberd (Deck); Sword of Dark Rites (Tributed).
  const away = s.match(/^ the equipped monster(?: you control)? is (?:(Tributed)|returned (?:from the field |from your side of the field )?to the (hand|Deck)) and this card is sent to (?:the|your) (?:GY|Graveyard) $/i);
  if (away) { const out = { withHost: away[1] ? 'tributed' : away[2].toLowerCase(), hostMine: !/from the field to/i.test(s), fromField: true, zone: 'graveyard' }; LEAVE.set(t, out); return out; }
  // The Sylvans: marked when an effect excavates them (card.excavated). Big Belly Knight: an Xyz Material used up.
  if (/^ this card is excavated from the Deck and sent to the (?:GY|Graveyard) by a card effect $/i.test(s)) { const out = { excavated: true, zone: 'graveyard' }; LEAVE.set(t, out); return out; }
  if (/^ this card is detached from an Xyz Monster and sent to the (?:GY|Graveyard) to activate that monster's effect $/i.test(s)) { const out = { detached: true, zone: 'graveyard' }; LEAVE.set(t, out); return out; }
  // Clock Tower Prison, Infernal Flame Vixen: what the card had when it was destroyed. Gagagarevenge, Battle Archfiend Shield: how its monster left.
  const had = s.match(/^ this card with (\d+) or more (Clock Counters|ATK) is destroyed(?: and sent to the (?:GY|Graveyard))? $/i);
  if (had) { const out = { destroyed: true, fromField: true, [/ATK/.test(had[2]) ? 'atkMin' : 'countersMin']: Number(had[1]), ...(/sent/.test(s) ? { zone: 'graveyard' } : {}) }; LEAVE.set(t, out); return out; }
  const because = s.match(/^ this card is sent to (?:the|your) Graveyard because the equipped monster(?: you controlled)? was (used as an Xyz Material|shuffled into your Deck) $/i);
  if (because) { const out = { withHost: /Xyz/.test(because[1]) ? 'xyz' : 'deck', hostMine: true, fromField: true, zone: 'graveyard' }; LEAVE.set(t, out); return out; }
  if (/^ the equipped monster leaves the field $/i.test(s)) { const out = { withHost: 'gone', fromField: true, zone: 'graveyard' }; LEAVE.set(t, out); return out; }
  const wearing = s.match(/^ this card is sent to the Graveyard while equipped with an? "([^"]+)" Equip Spell Card $/i);
  if (wearing) { const out = { wearing: wearing[1], fromField: true, zone: 'graveyard' }; LEAVE.set(t, out); return out; }
  const bornOf = s.match(/^ this card was Special Summoned by the effect of an? ("[^"]+" monster), then is destroyed by battle $/i);
  if (bornOf) { const out = { bornOf: bornOf[1], destroyed: true, cause: 'battle', fromField: true }; LEAVE.set(t, out); return out; }
  const spec = {};
  const take = (re, set) => { const m = s.match(re); if (!m) return false; s = s.replace(re, ' '); if (set) set(m); return true; };
  const head = take(/^ this (Tribute Summoned |Set |face-down |face-up (?:Attack Position )?)?card(?: (?:in (?:your|its owner's) possession|you control|on the field))* /i, (m) => { const w = (m[1] || '').trim().toLowerCase(); if (w === 'set' || w === 'face-down') spec.set = true; if (w.startsWith('face-up')) spec.faceUp = true; if (/attack/.test(w)) spec.attackPosition = true; if (w === 'tribute summoned') spec.tributeSummoned = true; });
  // "This card you control": it has to leave your side of the field (Card Trooper taken by the opponent).
  if (head && /^ this (?:[\w-]+ )*?card (?:you control|in (?:your|its owner's) possession) /i.test(` ${t} `)) spec.yours = true;
  let ok = head;
  if (ok) {
    if (take(/ leaves the field(?=[ ,])/i, () => { spec.fromField = true; })) {
      take(/,? except by its own effect /i, () => { spec.notOwn = true; });
      take(/ by card effect /i, () => { spec.cause = 'effect'; });
      take(/ and is still in your possession /i);
    } else if (take(/ is (?:removed from play|banished) /i, () => { spec.zone = 'banished'; })) { /* anywhere */ } else {
      ok = take(/ is destroyed /i, () => { spec.destroyed = true; spec.fromField = true; }) || / is (?:sent|Tributed) /i.test(s);
      take(/ is Tributed (?:by a card effect )?/i, () => { spec.tributed = true; });
      take(/ with 2500 or more ATK /i, () => { ok = false; });
      take(/,? except by its own effect /i, () => { spec.notOwn = true; });
      take(/ by card effect, or by being destroyed by battle /i, () => { spec.cause = 'destroyedOrEffect'; });
      take(/ by battle or (?:by )?card effect /i);
      take(/ by your opponent's attack or card effect /i, () => { spec.byOpponent = true; });
      take(/ by battle with an opponent's attacking monster /i, () => { spec.cause = 'battle'; spec.attacked = true; });
      take(/ by battle with an? ([A-Z][\w-]*?)(?:-Type)? monster /, (m) => { spec.cause = 'battle'; spec.foeRace = m[1]; });
      // Black Ptera, Sand Moth: "..., except by battle".
      take(/,? except by (?:being destroyed by )?battle /i, () => { spec.cause = 'notBattle'; });
      take(/ by battle /i, () => { spec.cause = 'battle'; });
      take(/ by (?:an|your) opponent's (?:Spell\/Trap |card )effect /i, () => { spec.byOpponent = true; spec.cause = 'effect'; });
      take(/ by (?:an|your) opponent's card /i, () => { spec.byOpponent = true; });
      take(/ by a card effect | by card effect,? /i, () => { spec.cause = 'effect'; });
      take(/,? ?(?:or by being destroyed by battle) /i, () => { spec.cause = 'destroyedOrEffect'; });
      take(/,? because the equipped monster (?:is|was) destroyed(?: by your opponent's card)? /i, () => { spec.withHost = true; });
      take(/ after being flipped face-up this turn /i, () => { spec.flipped = 'now'; }); // Worm Jetelikpse
      take(/ after being flipped face-up /i, () => { spec.flipped = true; });
      take(/ with Spell Counter /i, () => { spec.hadCounter = true; });
      take(/,?\s+and /i);
      take(/ (?:is )?sent /i, () => { if (!spec.destroyed) spec.sent = true; });
      take(/ directly /i);
      take(/ from (?:the|your) hand or Deck /i, () => { spec.places = ['hand', 'deck']; });
      take(/ from the hand or field /i, () => { spec.places = ['hand', 'field']; });
      take(/ from (?:the|your) hand /i, () => { spec.places = ['hand']; });
      take(/ from the Monster (?:Card )?Zone /i, () => { spec.places = ['field']; spec.monsterZone = true; });
      take(/ from (?:the field|your side of the field) /i, () => { spec.places = ['field']; });
      take(/ to (?:the|your) (?:GY|Graveyard)(?=[ ,])/i, () => { spec.zone = 'graveyard'; });
      take(/ by (?:an|your) opponent's card effect /i, () => { spec.byOpponent = true; spec.cause = 'effect'; });
      take(/ by (?:an|your) opponent's card /i, () => { spec.byOpponent = true; });
      take(/ by a card effect | by card effect /i, () => { spec.cause = 'effect'; });
      take(/ by the effect of an? ("[^"]+" card) /i, (m) => { spec.source = m[1]; });
      take(/ by the effect of "([^"]+)" /i, (m) => { spec.source = `"${m[1]}" card`; });
      take(/ as an? (Synchro|Xyz) Material | for an? (Synchro|Xyz) Summon /i, (m) => { spec.material = (m[1] || m[2]).toLowerCase(); });
      take(/ for the Synchro Summon of an? (?:"([^"]+)" |(LIGHT|DARK|WATER|FIRE|EARTH|WIND) |([A-Z][A-Za-z-]*?)-Type )?(?:Synchro )?monster /i, (m) => { spec.material = 'synchro'; spec.materialFor = { name: m[1], attribute: m[2], race: m[3] }; });
      take(/ to activate an? (LIGHT|DARK|WATER|FIRE|EARTH|WIND) monster's effect /i, (m) => { spec.costOf = m[1]; });
      take(/,? while equipped (?:to a monster )?/i, () => { spec.equipped = true; });
      take(/,? while it has Xyz Material /i, () => { spec.hadMaterial = true; });
      take(/,? if it was face-up at the start of the Damage Step /i, () => { spec.faceUp = true; });
      take(/ while attacking a monster /i, () => { spec.attacking = true; });
    }
  }
  const out = ok && !s.replace(/[\s,]/g, '') ? spec : null;
  LEAVE.set(t, out);
  return out;
}
// How the monster this Equip Card was on left: back to a hand, into a Deck (in no pile now), or Tributed (for
// a Summon, or as the cost of an effect).
function hostWent(spec, x, to) {
  const side = ['mine', 'theirs'].find((s) => { const c = on(((x.f.was[s] || {}).m1 || [])[to.index]); return c && sameCopy(c, to); });
  if (!side || (spec.hostMine && side !== 'mine')) return false;
  const host = on(x.f.was[side].m1[to.index]);
  const rows = x.f.left.concat(x.f.added).filter((y) => lostMonster(y) && sameCopy(y.field.c, to));
  if (spec.withHost === 'hand') return rows.some((y) => y.zone === 'hand');
  const still = ['mine', 'theirs'].some((s) => fieldCards(x.f.now[s]).some((y) => sameCopy(y.c, to) || (y.c.xyzMaterials || []).some((m) => sameCopy(m, to))));
  if (spec.withHost === 'xyz') return monstersOf(x.f.now.mine).some((y) => (y.c.xyzMaterials || []).some((c) => sameCopy(c, to)));
  if (spec.withHost === 'deck') return !rows.length && !still && !host.isToken;
  const mt = x.f.duel.missedTiming;
  return !still && (['mine', 'theirs'].some((s) => fieldCards(x.f.now[s]).some((y) => (y.c.tributes || []).some((t) => t && sameCopy(t, to)))) || !!(mt && mt.source && hasIt(mt.uids || mt.ids, host)));
}
function leftBy(spec, x) {
  // Where it went: your graveyard, banished cards or hand.
  const l = x.backInExtra || x.f.left.find((y) => y.side === 'mine' && y.zone === x.zone && y.index === x.index && sameCopy(y.card, x.card));
  if (!l) return null;
  const old = l.field && l.field.c;
  if (spec.zone ? l.zone !== spec.zone : !['graveyard', 'banished', 'hand', 'deck'].includes(l.zone)) return null;
  if (spec.fromField && !l.field) return null;
  if (spec.places && !((spec.places.includes('field') && l.field) || (spec.places.includes('hand') && l.fromHand) || (spec.places.includes('deck') && l.fromDeck))) return null;
  if (spec.monsterZone && !(l.field && l.field.row === 'm1')) return null;
  if (spec.destroyed && !l.destroyed && !spec.withHost) return null;
  if (spec.byOpponent && !l.byOpponent) return null;
  if (spec.cause === 'battle' && !l.battle) return null;
  if ((spec.cause === 'effect' || spec.cause === 'notBattle') && l.battle) return null;
  if (spec.cause === 'destroyedOrEffect' && !(l.battle || l.destroyed || l.sentBy)) return null;
  if (spec.notOwn && l.sentBy && l.sentBy.name === x.card.name) return null;
  if (spec.source && !sourceFits(l.sentBy, spec.source)) return null;
  if (spec.set && !(old && old.set)) return null;
  if (spec.yours && !(l.field && l.field.s === 'mine')) return null;
  if (spec.excavated && x.card.excavated !== x.f.turn) return null;
  if (spec.detached && !['mine', 'theirs'].some((s) => monstersOf(x.f.was[s]).some((y) => (y.c.xyzMaterials || []).some((c) => sameCopy(c, x.card)) && monstersOf(x.f.now[s]).some((z) => sameCopy(z.c, y.c))))) return null;
  if (spec.countersMin && !(old && Number(old.counters) >= spec.countersMin)) return null;
  if (spec.atkMin && !(old && currentStats({ hostBoard: x.f.was.mine, guestBoard: x.f.was.theirs, duel: { turn: x.f.turn } }, l.field.s === 'mine' ? 'hostBoard' : 'guestBoard', l.field.index).atk >= spec.atkMin)) return null;
  if (spec.attackPosition && !(old && !old.defensePosition)) return null;
  if (spec.wearing && !(old && ['mine', 'theirs'].some((s) => fieldCards(x.f.was[s]).some((y) => y.row === 'st' && !y.c.set && String(y.c.name).includes(spec.wearing) && y.c.equippedTo && isIt(old, copyKey(y.c.equippedTo)))))) return null;
  if (spec.bornOf && !(old && sourceFits(old.summonedBy, spec.bornOf))) return null;
  if (spec.faceUp && !(old && (!old.set || l.battle))) return null; // (an attack flips a Set card face-up)
  if (spec.tributeSummoned && !(old && old.tributeSummoned)) return null;
  if (spec.attacked && !l.attacked) return null;
  if (spec.attacking && !l.attacking) return null;
  if (spec.foeRace && !(l.foe && l.foe.race === spec.foeRace)) return null;
  if (spec.equipped && !(old && old.equippedTo)) return null;
  if (['hand', 'deck', 'tributed', 'xyz'].includes(spec.withHost)) {
    const to = old && old.equippedTo;
    if (!to || !hostWent(spec, x, to)) return null;
  } else if (spec.withHost) { const to = old && old.equippedTo; const host = to && x.f.left.find((y) => lostMonster(y) && sameCopy(y.field.c, to) && y.field.index === to.index); if (!host || (spec.withHost !== 'gone' && !host.destroyed)) return null; }
  if (spec.flipped && !(old && old.set && l.battle) && !(old && old.flippedTurn != null && (spec.flipped !== 'now' || old.flippedTurn === x.f.turn))) return null;
  if (spec.hadCounter && !(old && Number(old.counters) > 0)) return null;
  if (spec.hadMaterial && !(old && (old.xyzMaterials || []).length)) return null;
  if (spec.material && x.card.usedAsMaterial !== spec.material) return null;
  if (spec.materialFor && ((spec.materialFor.name && !String((x.card.materialFor || {}).name || '').includes(spec.materialFor.name)) || (spec.materialFor.attribute && (x.card.materialFor || {}).attribute !== spec.materialFor.attribute) || (spec.materialFor.race && (x.card.materialFor || {}).race !== spec.materialFor.race))) return null;
  if (spec.costOf) { const mt = x.f.duel.missedTiming; if (!(mt && hasIt(mt.uids || mt.ids, x.card) && mt.source && mt.source.attribute === spec.costOf && /Monster/.test(mt.source.type || ''))) return null; }
  if (spec.tributed) return null; // being Tributed is offered by the Tribute itself
  // Inzektor Earwig: about the monster it was equipped to, if that is still there.
  if (spec.equipped) for (const s of ['mine', 'theirs']) { const i = (x.f.now[s].m1 || []).findIndex((slot) => { const c = on(slot); return c && sameCopy(c, old.equippedTo); }); if (i >= 0) return { ...l, host: { side: s, zone: 'monsters', index: i, card: on(x.f.now[s].m1[i]) } }; }
  return l;
}

// ---- moments about other cards ----
// Each: [words, (match, ctx) => the card it's about ({ side, zone, index, card }) or true, or null].
const HOW = { normal: ['normal'], flip: ['flip'], special: ['special'], 'normal or flip': ['normal', 'flip'], 'normal or special': ['normal', 'special'], '': ['normal', 'flip', 'special'] };
const EXTRA = { synchro: 'synchro', xyz: 'xyz', fusion: 'fusion', ritual: 'ritual' };
const summonFits = (s, how) => (EXTRA[how] ? s.how === 'special' && frame(s.card) === EXTRA[how] && s.from !== 'graveyard' && s.from !== 'banished' : how === 'tribute' ? s.how === 'normal' && !!(s.card.tributeSummoned || (s.card.tributes || []).length) : (HOW[how] || []).includes(s.how));
const about = (s) => ({ side: s.side, zone: 'monsters', index: s.index, card: s.card });
const lostMonster = (l) => l.field && l.field.row === 'm1' && isMonster(l.field.c);
// The monster this Equip Card was on, when it has just left the field (applyEquipRule clears the mark).
const equippedWas = (x) => { const l = x.f.left.find((y) => y.field && sameCopy(y.card, x.card)); return (l && l.field.c.equippedTo) || null; };
// (materials: what a Fusion or Synchro Monster was made with, which its card forgets once it leaves.)
const goneAbout = (l) => ({ side: l.side, zone: l.zone, index: l.index, card: l.card, ...(l.field && l.field.c && l.field.c.materialsUsed ? { materials: l.field.c.materialsUsed } : {}) });
// The cards just drawn that fit: { cards: their ids }, for a step that's about them (pick.filter.gained).
const drawnBy = (x, side, test = () => true, filter = null) => {
  const d = x.f.drew;
  if (!d || d.side !== side || !test(d)) return null;
  const hand = (x.f.now[side].hand || []).filter(Boolean);
  const ids = d.ids.filter((id) => hand.some((c) => isIt(c, id) && (!filter || fits(c, filter))));
  return ids.length ? { cards: ids } : null;
};
const searchedBy = (x, side) => {
  const drawn = new Set((x.f.drew && x.f.drew.side === side && x.f.drew.ids) || []);
  const ids = x.f.added.filter((a) => a.side === side && a.card.addedFrom && a.card.addedFrom.zone === 'deck' && a.card.addedFrom.turn === x.f.turn && !hasIt([...drawn], a.card)).map((a) => copyKey(a.card));
  return ids.length ? { cards: ids } : null;
};
// Piercing damage one of your monsters of that kind just did (Roaring Earth, Drill Synchron, Spiral Spear Strike).
const pierced = (x, filter) => {
  const a = x.f.finished;
  if (!a || !a.mine || a.direct || x.f.stopped || x.f.lp.theirs >= 0) return null;
  const by = monstersOf(x.f.was.mine).find((y) => isIt(y.c, a.attackerId)), to = monstersOf(x.f.was.theirs).find((y) => isIt(y.c, a.targetId));
  return by && to && (to.c.set || to.c.defensePosition) && matchesFilter(by.c, filter) ? { damage: -x.f.lp.theirs } : null;
};
const PIERCERS = { 'Roaring Earth': { race: 'Beast' }, 'Drill Synchron': { race: 'Warrior' } };
// Face-up monsters that left the field for a Deck, where nobody sees them: no longer on any board.
const grewOf = (f, side) => (Number((f.now[side] || {}).deckCount) || 0) > (Number((f.was[side] || {}).deckCount) || 0);
const deckGrew = (f) => grewOf(f, 'mine') || grewOf(f, 'theirs');
const intoDecks = (x, side) => {
  if (!grewOf(x.f, side)) return [];
  const seen = ['mine', 'theirs'].flatMap((s) => { const b = x.f.now[s] || {}; return [...fieldCards(b).map((y) => y.c), ...['graveyard', 'banishedZone', 'hand'].flatMap((z) => b[z] || [])]; }).filter(Boolean);
  return monstersOf(x.f.was[side]).filter((y) => !y.c.isToken && !/Fusion|Synchro|XYZ/i.test(y.c.type || '') && !seen.some((c) => sameCopy(c, y.c) || (c.xyzMaterials || []).some((k) => sameCopy(k, y.c))));
};
const windUp = (x, name, except) => x.f.acts.some((a) => a.kind === 'monster' && String(a.name || '').includes(name) && a.name !== except);
const outsideDamage = (x) => !(x.f.duel.pendingAttack && x.f.duel.pendingAttack.damageStep);
const OTHERS = [
  // Before the general wordings below, which would match them first: the Reactors, Trojan Blast, Lancer Archfiend.
  [/^your opponent activates a (Spell|Trap) Card, which this card can destroy$/i, (m, x) => { const u = x.f.ups.find((y) => y.side === 'theirs' && (y.card.type || '').includes(m[1])); return u ? { cards: [copyKey(u.card)] } : null; }],
  [/^your opponent gains control of a monster you controlled$/i, (m, x) => { const old = monstersOf(x.f.was.mine), s = monstersOf(x.f.now.theirs).find((y) => old.some((o) => sameCopy(o.c, y.c))); return s ? { side: 'theirs', zone: 'monsters', index: s.index, card: s.c } : null; }],
  [/^(?:another "([^"]+)"|a) monster you control declares an attack on a Defense Position monster$/i, (m, x) => { const a = x.f.declared; return a && a.mine && a.attacker && a.target && (a.target.defensePosition || a.target.set) && (!m[1] || (!sameCopy(a.attacker, x.card) && matchesFilter(a.attacker, { named: m[1] }))) ? { side: 'mine', zone: 'monsters', index: a.attackerIndex, card: a.attacker } : null; }],
  // Wattcastle: about the attacker, on either side. Swift Samurai Storm!: a battle between two monsters.
  [/^a monster has finished attacking a "([^"]+)" monster$/i, (m, x) => { const a = x.f.finished; if (!a || a.direct || x.f.stopped || !a.target || !matchesFilter(a.target, { named: m[1] })) return null; const side = a.mine ? 'mine' : 'theirs', h = monstersOf(x.f.now[side]).find((y) => isIt(y.c, a.attackerId)); return h ? { side, zone: 'monsters', index: h.index, card: h.c } : null; }],
  [/^a "([^"]+)" monster you control has battled$/i, (m, x) => { const a = x.f.finished, own = a && (a.mine ? a.attacker : a.target); return a && !x.f.stopped && own && matchesFilter(own, { named: m[1] }) ? true : null; }],
  // Gigantic Cephalotus, Sea Dragon Lord Gishilnodon: any monster of a kind going from the field to a graveyard.
  [/^an? face-up (or face-down )?(.*?)monster is sent from the field to the (?:GY|Graveyard)$/i, (m, x) => { const f = filterOf(m[2]); const l = f && x.f.left.find((y) => lostMonster(y) && y.zone === 'graveyard' && !y.card.isToken && (m[1] || !y.field.c.set) && fits(y.field.c, f) && !sameCopy(y.card, x.card)); return l ? goneAbout(l) : null; }],
  // Hermit of Prophecy; Naturia Tulip.
  [/^an? "([^"]+)" (Spell|Trap) Card is activated by either player$/i, (m, x) => (x.f.ups.some((u) => (u.card.type || '').includes(m[2]) && matchesFilter(u.card, { named: m[1] })) ? true : null)],
  [/^your opponent activates a Spell or Trap Card$/i, (m, x) => (x.f.ups.some((u) => u.side === 'theirs') ? true : null)],
  // Morpho Butterspy.
  [/^the battle position of an opponent's monster is changed$/i, (m, x) => { const t = outsideDamage(x) && x.f.turned.find((y) => y.side === 'theirs' && !y.card.set); return t ? about(t) : null; }],
  // Telepathic Power: about the attacking monster.
  // Broken Blocker.
  [/^a Defense Position monster you control, whose DEF is higher than its ATK, is destroyed by battle$/i, (m, x) => { const l = x.f.left.find((y) => lostMonster(y) && y.battle && y.side === 'mine' && (y.field.c.defensePosition || y.field.c.set) && (Number(y.card.def) || 0) > (Number(y.card.atk) || 0)); return l ? goneAbout(l) : null; }],
  [/^an? (.*?)monster you control is destroyed by battle with an opponent's attacking monster$/i, (m, x) => { const f = filterOf(m[1]), a = x.f.finished; const l = f && a && !a.mine && x.f.left.find((y) => lostMonster(y) && y.battle && y.field.s === 'mine' && fits(y.field.c, f)); const h = l && monstersOf(x.f.now.theirs).find((y) => isIt(y.c, a.attackerId)); return h ? { side: 'theirs', zone: 'monsters', index: h.index, card: h.c } : null; }],
  // The B.E.S. ships, Satellite Cannon: at the end of the Damage Step of its attack (a direct one too) or of one on it.
  // Destruction Punch.
  [/^an opponent's monster attacked a Defense Position monster you control whose DEF is higher than its ATK, after damage calculation$/i, (m, x) => {
    const a = x.f.finished;
    if (!a || a.mine || x.f.stopped || a.targetId == null) return null;
    const own = monstersOf(x.f.was.mine).find((y) => isIt(y.c, a.targetId)), h = monstersOf(x.f.now.theirs).find((y) => isIt(y.c, a.attackerId)), w = monstersOf(x.f.was.theirs).find((y) => isIt(y.c, a.attackerId));
    if (!own || !h || !w || !own.c.defensePosition) return null;
    const then = { hostBoard: x.f.was.mine, guestBoard: x.f.was.theirs, duel: { turn: x.f.turn } };
    return currentStats(then, 'guestBoard', w.index).atk < currentStats(then, 'hostBoard', own.index).def ? { side: 'theirs', zone: 'monsters', index: h.index, card: h.c } : null;
  }],
  [/^this card has finished (attacking|attacking or being attacked)$/i, (m, x) => { const a = x.f.finished; if (!a || x.zone !== 'monsters' || x.f.stopped) return null; const did = isIt(x.card, a.attackerId) && a.attackerIndex === x.index && a.mine; const was = !a.mine && a.targetId != null && isIt(x.card, a.targetId); return did || (/being/i.test(m[1]) && was) ? true : null; }],
  // Gemini Trap Hole: gone to the graveyard, it isn't an Effect Monster any more.
  [/^a Gemini monster that is treated as an Effect Monster is destroyed by battle$/i, (m, x) => (x.f.left.some((y) => lostMonster(y) && y.battle && y.field.c.geminiActive && !y.field.c.set) ? true : null)],
  // Draws and searches (drew.js).
  [/^a monster is Special Summoned from your Graveyard$/i, (m, x) => (x.f.summons.some((s) => s.how === 'special' && s.from === 'graveyard' && (x.f.was.mine.graveyard || []).some((c) => c && sameCopy(c, s.card))) ? true : null)],
  // Power Frame, Cross Counter: by the ATK and DEF they have now (gap: how far below the attacker it is).
  [/^(?:a face-up monster you control is targeted for an attack by a monster with a higher ATK|(an opponent's monster attacks a Defense Position monster you control with higher DEF))$/i, (m, x) => {
    const a = x.f.declared;
    if (!a || a.mine || !a.target) return null;
    const now = { hostBoard: x.f.now.mine, guestBoard: x.f.now.theirs, duel: { turn: x.f.turn } }, own = currentStats(now, 'hostBoard', a.targetIndex), foe = currentStats(now, 'guestBoard', a.attackerIndex);
    if (!own || !foe || (m[1] ? !(a.target.defensePosition || a.target.set) || own.def <= foe.atk : a.target.set || own.atk >= foe.atk)) return null;
    return { side: 'mine', zone: 'monsters', index: a.targetIndex, card: a.target, gap: foe.atk - own.atk };
  }],
  // Counterforce.
  [/^a monster's attack is negated that targeted a face-up Attack Position monster$/i, (m, x) => {
    const a = x.f.finished, t = a && a.target;
    if (!t || a.direct || !x.f.stopped || x.f.lp.mine || x.f.lp.theirs || t.set || t.defensePosition || !a.attacker) return null;
    const now = { hostBoard: x.f.now.mine, guestBoard: x.f.now.theirs, duel: { turn: x.f.turn } }, sides = a.mine ? ['hostBoard', 'guestBoard'] : ['guestBoard', 'hostBoard'];
    const by = currentStats(now, sides[0], a.attackerIndex), on = currentStats(now, sides[1], a.targetIndex);
    return by && on ? { side: a.mine ? 'mine' : 'theirs', zone: 'monsters', index: a.attackerIndex, card: a.attacker, gap: Math.abs(by.atk - on.atk) } : null;
  }],
  // Morphtronic Staplen.
  [/^this card was attacked, after damage calculation$/i, (m, x) => { const a = x.f.finished; return x.zone === 'monsters' && a && !a.mine && !x.f.stopped && a.targetIndex === x.index && isIt(x.card, a.targetId) ? true : null; }],
  // Last Counter: about the opponent's monster, whoever attacks.
  [/^an attack is declared involving a "([^"]+)" monster you control and an opponent's monster$/i, (m, x) => {
    const a = x.f.declared;
    if (!a || a.targetId == null) return null;
    const own = a.mine ? a.attacker : a.target, foe = a.mine ? a.target : a.attacker;
    return own && foe && !own.set && matchesFilter(own, { named: m[1] }) ? { side: 'theirs', zone: 'monsters', index: a.mine ? a.targetIndex : a.attackerIndex, card: foe } : null;
  }],
  [/^a face-up monster you control is selected as an attack target$/i, (m, x) => { const a = x.f.declared; return a && !a.mine && a.target && !a.target.set ? { side: 'mine', zone: 'monsters', index: a.targetIndex, card: a.target } : null; }],
  // Lightning Punisher, Iris, the Earth Mother.
  [/^a Chain with 3 or more Links, with no 2 cards with the same name, resolves$/i, (m, x) => (x.f.chain && x.f.chain.n >= 3 && x.f.chain.distinct ? true : null)],
  // Man Beast of Ares.
  [/^a Chain with (\d+) or more Links resolves$/i, (m, x) => (x.f.chain && x.f.chain.n >= Number(m[1]) ? true : null)],
  [/^you draw for your normal draw in your Draw Phase$/i, (m, x) => drawnBy(x, 'mine', (d) => d.how === 'normal')],
  [/^your opponent draws for their normal draw in their Draw Phase$/i, (m, x) => drawnBy(x, 'theirs', (d) => d.how === 'normal')],
  [/^your opponent draws for their normal draw in their Draw Phase, and any is a Spell\/Trap Card$/i, (m, x) => (drawnBy(x, 'theirs', (d) => d.how === 'normal', { kind: 'spelltrap' }) ? drawnBy(x, 'theirs') : null)],
  // Returned from the field to a hand.
  [/^this face-up card is returned from the field to your Deck$/i, (m, x) => (x.zone === 'deck' ? true : null)],
  // Major Riot; Don Thousand's Throne.
  [/^a monster you control is returned to your hand by your opponent's effect$/i, (m, x) => (x.f.added.some((a) => a.side === 'mine' && a.field && a.field.row === 'm1' && a.field.s === 'mine' && a.byOpponent) ? true : null)],
  [/^a "Number" monster you control, except a "Number C" monster, is targeted for an attack$/i, (m, x) => { const a = x.f.declared, t = a && !a.mine && a.target; return t && !t.set && matchesFilter(t, { named: 'Number' }) && !matchesFilter(t, { named: 'Number C' }) ? { side: 'mine', zone: 'monsters', index: a.targetIndex, card: t } : null; }],
  [/^a monster is returned from the field to (your|your opponent's) hand$/i, (m, x) => (x.f.added.some((a) => a.side === (/opponent/i.test(m[1]) ? 'theirs' : 'mine') && a.field && a.field.row === 'm1') ? true : null)],
  // Ambulanceroid.
  [/^a "([^"]+)" monster is added from your (?:GY|Graveyard) to your hand$/i, (m, x) => { const s = x.f.added.filter((a) => a.side === 'mine' && a.fromGrave && matchesFilter(a.card, { kind: 'monster', named: m[1] })); return s.length ? { cards: s.map((a) => copyKey(a.card)) } : null; }],
  [/^your Spirit monster returns to your hand$/i, (m, x) => (x.f.added.some((a) => a.side === 'mine' && a.field && a.field.row === 'm1' && /Spirit/.test(a.card.type || '')) ? true : null)],
  [/^your opponent draws a card\(s\), except during the Draw Phase$/i, (m, x) => drawnBy(x, 'theirs', (d) => d.phase !== 'draw')],
  [/^your opponent adds a card\(s\) from their Deck to their hand, including drawing$/i, (m, x) => drawnBy(x, 'theirs') || searchedBy(x, 'theirs')],
  [/^your opponent adds a card\(s\) from their Deck to their hand, except by drawing them$/i, (m, x) => (outsideDamage(x) ? searchedBy(x, 'theirs') : null)],
  [/^you draw an? (.*?)monster\(s\)( during your Draw Phase)?$/i, (m, x) => { const f = filterOf(m[1]); return f && outsideDamage(x) ? drawnBy(x, 'mine', (d) => !m[2] || (d.phase === 'draw' && x.f.duel.turnPlayer === x.f.me), f) : null; }],
  [/^you draw "([^"]+)" during your Draw Phase$/i, (m, x) => drawnBy(x, 'mine', (d) => d.phase === 'draw' && x.f.duel.turnPlayer === x.f.me, { names: [m[1]] })],
  // Summons.
  // Automatic Laser.
  // Forced Requisition: monsters, Spells and Traps that went from your hand to the graveyard.
  [/^you discard from your hand$/i, (m, x) => { const n = x.f.left.filter((y) => y.side === 'mine' && y.zone === 'graveyard' && y.fromHand && !(y.sentBy && y.sentBy.sent)).length; return n ? { discarded: n } : null; }],
  [/^your opponent Normal or Special Summons a monster with (\d+) or more ATK$/i, (m, x) => { const s = x.f.summons.filter((y) => y.side === 'theirs' && ['normal', 'special'].includes(y.how) && !y.card.set && Number(y.card.atk) >= Number(m[1])); return s.length ? { cards: s.map((y) => copyKey(y.card)) } : null; }],
  [/^(your opponent|you) (Normal or Flip|Normal or Special|Normal|Flip|Special|Tribute|Synchro|Xyz|Fusion)? ?Summons? (?:an? )?(.*?)(?:monsters?|Monsters?|"([^"]+)")( from their hand| from the Extra Deck| from their Main Deck)?$/i, (m, x) => {
    const side = /opponent/i.test(m[1]) ? 'theirs' : 'mine', how = (m[2] || '').toLowerCase();
    const f = m[4] ? { kind: 'monster', names: [m[4]] } : filterOf(m[3]);
    const from = /hand/.test(m[5] || '') ? 'hand' : /Extra/.test(m[5] || '') ? 'extraDeck' : /Main/.test(m[5] || '') ? 'deck' : null;
    const s = f && x.f.summons.find((y) => y.side === side && summonFits(y, how) && fits(y.card, f) && (!from || y.from === from) && !(y.side === 'mine' && y.index === x.index && x.zone === 'monsters'));
    return s ? about(s) : null;
  }],
  // Alien Kid: every monster of that Summon; D.D. Trap Hole: the one just Set, with no Spell or Trap Set beside it.
  [/^monsters are Special Summoned to your opponent's side of the field$/i, (m, x) => { const s = x.f.summons.filter((y) => y.side === 'theirs' && y.how === 'special' && !y.card.set); return s.length ? { cards: s.map((y) => copyKey(y.card)) } : null; }],
  [/^2 or more monsters are Special Summoned to your opponent's side of the field at the same time$/i, (m, x) => { const s = x.f.summons.filter((y) => y.side === 'theirs' && y.how === 'special' && !y.card.set); return s.length > 1 ? { cards: s.map((y) => copyKey(y.card)) } : null; }],
  [/^a Fusion Monster you control battles an opponent's Fusion Monster$/i, (m, x) => { const a = x.f.declared, both = a && [a.attacker, a.target]; return both && both.every((c) => c && !c.set && /Fusion/i.test(c.type || '')) ? { cards: both.map(copyKey) } : null; }],
  [/^your opponent Sets exactly 1 monster and no other cards$/i, (m, x) => {
    const s = x.f.summons.filter((y) => y.side === 'theirs' && y.how === 'set');
    const sets = (b) => ((b && b.st) || []).map(on).filter((c) => c && c.set).length;
    return s.length === 1 && sets(x.f.now.theirs) <= sets(x.f.was.theirs) ? { cards: [copyKey(s[0].card)] } : null;
  }],
  [/^your opponent Normal Summons or Sets a monster$/i, (m, x) => { const s = x.f.summons.find((y) => y.side === 'theirs' && ['normal', 'set'].includes(y.how)); return s ? about(s) : null; }],
  [/^you Tribute Summon a monster using 2 or more Tributes$/i, (m, x) => { const s = x.f.summons.find((y) => y.side === 'mine' && (y.card.tributes || []).length >= 2); return s ? about(s) : null; }],
  [/^(exactly 1|2 or more|an?|another) (?!Token)(.*?)monsters?(?: with a different name)? (?:is|are) (Normal or Special|Normal|Special|Synchro|Tribute|Xyz)? ?Summoned( from your (?:GY|Graveyard)| from your opponent's (?:GY|Graveyard))?( to your (?:side of the )?field)?( at the same time| while this monster is on the field)?(?: by the effect of an? (.+?))?( while this card is in your (?:GY|Graveyard))?$/i, (m, x) => {
    const f = filterOf(m[2]);
    if (!f) return null;
    const hits = x.f.summons.filter((y) => summonFits(y, (m[3] || '').toLowerCase()) && fits(y.card, f) && (!m[4] || y.from === 'graveyard') && (!m[5] || y.side === 'mine') && (!m[7] || sourceFits(y.card.summonedBy, m[7])) && !(y.side === 'mine' && y.index === x.index && x.zone === 'monsters') && !(/different name/i.test(m[0]) && y.card.name === x.card.name));
    if (/^exactly 1/i.test(m[1]) ? hits.length !== 1 : /^2 or more/i.test(m[1]) ? hits.length < 2 : !hits.length) return null;
    return about(hits[0]);
  }],
  [/^a Token is Special Summoned( to your side of the field)?$/i, (m, x) => { const s = x.f.summons.find((y) => y.token && (!m[1] || y.side === 'mine')); return s ? about(s) : null; }],
  // Marina, Princess of Sunflowers: that Plant, and no other card with it.
  [/^exactly 1 other Plant-Type monster you control is destroyed by battle or by card effect and sent to the (?:GY|Graveyard)$/i, (m, x) => { const all = x.f.left.filter((y) => y.destroyed || y.battle), l = all[0]; return all.length === 1 && l.field && l.field.s === 'mine' && lostMonster(l) && l.card.race === 'Plant' && l.zone === 'graveyard' ? goneAbout(l) : null; }],
  // Destroyed, or sent to a graveyard.
  [/^(?:an?|another|exactly 1|your) (.*?)monster(?:,? except "([^"]+)",?)?( you control| on the field)?(?:,? except "([^"]+)",?)? (?:is|was) destroyed( by battle(?! or)| by (?:a )?card effect| by battle or (?:by )?(?:a )?card effect|,? except by battle)?( by an opponent's card effect)?( and sent to (?:the|your) (?:GY|Graveyard))?( while this card is (?:face-up on the field|in the (?:GY|Graveyard)))?$/i, (m, x) => {
    const f = filterOf(m[1]);
    if (!f) return null;
    const cause = m[5] || '', except = m[2] || m[4];
    const hits = x.f.left.filter((l) => lostMonster(l) && l.destroyed && l.zone === 'graveyard' && fits({ ...l.field.c }, f) && (!except || l.card.name !== except) && (!/you control/i.test(m[3] || '') || l.field.s === 'mine') && !sameCopy(l.card, x.card)
      && (/battle or/i.test(cause) || !cause || (/except by battle|card effect/i.test(cause) ? !l.battle : l.battle)) && (!m[6] || (l.byOpponent && !l.battle)));
    return (/^exactly/i.test(m[0]) ? hits.length === 1 : hits.length) ? goneAbout(hits[0]) : null;
  }],
  // Torrential Reborn, Destiny Mirage: every monster that went then.
  [/^a face-up (.*?)monster you control is destroyed( by an opponent's card effect)? and sent to your (?:GY|Graveyard), with the others$/i, (m, x) => {
    const f = filterOf(m[1]);
    const gone = x.f.left.filter((y) => lostMonster(y) && y.destroyed && y.side === 'mine' && y.zone === 'graveyard' && !y.card.isToken);
    return f && gone.some((y) => y.field.s === 'mine' && !y.field.c.set && fits(y.field.c, f) && (!m[2] || (y.byOpponent && !y.battle))) ? { cards: gone.map((y) => copyKey(y.card)) } : null;
  }],
  [/^the equipped monster is destroyed by battle and sent to the (?:GY|Graveyard)$/i, (m, x) => { const to = equippedWas(x) || x.card.equippedTo; const l = to && x.f.left.find((y) => lostMonster(y) && y.battle && y.zone === 'graveyard' && sameCopy(y.card, to)); return l ? goneAbout(l) : null; }],
  // An Equip Card in the graveyard, about the monster it was equipped to: by battle or not, by whose card, and
  // back to the Deck (Cyclone Boomerang, Cursed Bill, Bound Wand, Gladiator Beast's Battle Gladius).
  [/^the monster this card was equipped to (is destroyed(?: by (a card effect|your opponent's card))?(?: and sent to the Graveyard)?|returns to the Deck)$/i, (m, x) => {
    const to = equippedWas(x);
    if (!to) return null;
    // Back to the Deck: it was yours on the field, and now it's nowhere that can be seen.
    if (/Deck/i.test(m[1])) {
      const seen = ['mine', 'theirs'].some((s) => { const b = x.f.now[s] || {}; return [...fieldCards(b).map((y) => y.c), ...['graveyard', 'banishedZone', 'hand'].flatMap((p) => b[p] || [])].some((c) => c && (sameCopy(c, to) || (c.xyzMaterials || []).some((k) => sameCopy(k, to)))); });
      const host = fieldCards((x.f.was || {}).mine).find((y) => y.row === 'm1' && sameCopy(y.c, to));
      return host && !host.c.isToken && !seen ? true : null;
    }
    const l = x.f.left.find((y) => lostMonster(y) && sameCopy(y.field.c, to));
    if (!l) return null;
    if (!l.destroyed || l.zone !== 'graveyard' || (/card effect/i.test(m[2] || '') && l.battle) || (/opponent/i.test(m[2] || '') && !l.byOpponent)) return null;
    return goneAbout(l);
  }],
  [/^a "([^"]+)" is destroyed by battle or card effect and sent to your (?:GY|Graveyard)$/i, (m, x) => { const l = x.f.left.find((y) => lostMonster(y) && y.destroyed && y.side === 'mine' && y.zone === 'graveyard' && y.card.name === m[1]); return l ? goneAbout(l) : null; }],
  // Brotherhood of the Fire Fist - Snake.
  [/^a "([^"]+)" Spell\/Trap Card is sent to your Graveyard$/i, (m, x) => { const l = x.f.left.find((y) => y.side === 'mine' && y.zone === 'graveyard' && !isMonster(y.card) && matchesFilter(y.card, { named: m[1] })); return l && outsideDamage(x) ? true : null; }],
  [/^an "Artifact" card is destroyed and sent to your (?:GY|Graveyard)$/i, (m, x) => { const l = x.f.left.find((y) => y.field && y.destroyed && y.side === 'mine' && y.zone === 'graveyard' && /Artifact/.test(y.card.name) && !sameCopy(y.card, x.card)); return l ? goneAbout(l) : null; }],
  [/^a monster is sent from the field to your (?:GY|Graveyard)(?:, even during the Damage Step)?$|^a monster was destroyed by battle and sent to your (?:GY|graveyard)(?: \(choose that monster\))?$/i, (m, x) => { const l = x.f.left.find((y) => lostMonster(y) && y.side === 'mine' && y.zone === 'graveyard' && !y.card.isToken && (!/by battle/i.test(m[0]) || y.battle)); return l ? goneAbout(l) : null; }],
  [/^a "([^"]+)" monster is sent to the (?:GY|Graveyard)$/i, (m, x) => { const l = x.f.left.find((y) => y.zone === 'graveyard' && isMonster(y.card) && matchesFilter(y.card, { named: m[1] }) && !sameCopy(y.card, x.card)); return l ? goneAbout(l) : null; }],
  // D - Time: any way of leaving (its Level is read from the monster that left).
  // Parallel Selection.
  [/^an? (.*?)monster you control is destroyed by your opponent's card and sent to the Graveyard$/i, (m, x) => { const f = filterOf(m[1]); const l = f && x.f.left.find((y) => lostMonster(y) && y.destroyed && y.byOpponent && y.zone === 'graveyard' && y.field.s === 'mine' && fits(y.card, f)); return l ? goneAbout(l) : null; }],
  // Genex Solar.
  [/^a face-up "([^"]+)" monster you control is sent to the Graveyard$/i, (m, x) => { const l = x.f.left.find((y) => lostMonster(y) && y.zone === 'graveyard' && y.field.s === 'mine' && !y.field.c.set && matchesFilter(y.card, { named: m[1] })); return l ? goneAbout(l) : null; }],
  // Evilswarm Coppelia: it was on your field, and their battle or their change took it off.
  [/^this card leaves the field because of your opponent's card$/i, (m, x) => { if (x.backInExtra) return x.backInExtra.byOpponent ? x.backInExtra : null; const l = x.f.left.find((y) => y.field && y.field.s === 'mine' && y.field.row === 'm1' && sameCopy(y.card, x.card)), w = l && l.card.left; return w && (w.battle || (w.by && w.by !== x.f.me)) ? goneAbout(l) : null; }],
  // Summon Breaker.
  [/^the turn player conducts their third Summon of a monster this turn$/i, (m, x) => { const n = (r) => { const d = r.did, u = r.turnPlayer; return d && d.turn === r.turn && d[u] ? Number(d[u].times) || 0 : 0; }; return x.f.duel.phase === 'main1' && n(x.f.duel) === 3 && n(x.f.duelWas) === 2 ? true : null; }],
  // Resonant Destruction.
  [/^a "([^"]+)" monster is sent to the (?:Graveyard|GY) as a Synchro Material$/i, (m, x) => (x.f.left.some((y) => y.zone === 'graveyard' && matchesFilter(y.card, { kind: 'monster', named: m[1], usedAsMaterial: 'synchro' })) ? true : null)],
  [/^a face-up (.*?)monster you control leaves the field$/i, (m, x) => { const f = filterOf(m[1]); const l = f && x.f.left.find((y) => lostMonster(y) && y.side === 'mine' && !y.field.c.set && fits({ ...y.field.c }, f)); return l ? goneAbout(l) : null; }],
  [/^a face-up (.*?)monster (you control|on the field) (?:is|was) (?:banished|removed from play)$/i, (m, x) => { const f = filterOf(m[1]); const l = f && x.f.left.find((y) => lostMonster(y) && y.zone === 'banished' && (y.field.s === 'mine' || /on the field/i.test(m[2])) && !y.field.c.set && fits(y.card, f)); return l ? goneAbout(l) : null; }],
  [/^exactly 1 monster you control is destroyed and sent to the (?:GY|Graveyard) by an opponent's card effect$/i, (m, x) => { const l = x.f.left.filter((y) => lostMonster(y) && y.destroyed && y.field.s === 'mine' && y.zone === 'graveyard'); return l.length === 1 && l[0].byOpponent && !l[0].battle ? goneAbout(l[0]) : null; }],
  // Paralyzing Chain.
  [/^a card is sent from your opponent's Deck to the (?:GY|Graveyard) by a card effect$/i, (m, x) => (x.f.left.some((y) => y.side === 'theirs' && y.zone === 'graveyard' && y.fromDeck) ? true : null)],
  [/^a card is sent from your Deck to the (?:GY|Graveyard) by a card effect$/i, (m, x) => { const l = x.f.left.find((y) => y.side === 'mine' && y.zone === 'graveyard' && y.fromDeck); return l ? goneAbout(l) : null; }],
  [/^a monster\(s\) is Set on your opponent's field$/i, (m, x) => (x.f.summons.some((y) => y.side === 'theirs' && y.how === 'set') ? true : null)],
  [/^a card is sent from the Deck or the field to your (?:GY|Graveyard)$/i, (m, x) => { const l = x.f.left.find((y) => y.side === 'mine' && y.zone === 'graveyard' && (y.field || y.fromDeck)); return l ? goneAbout(l) : null; }],
  [/^a card was sent from your Deck to the (?:GY|graveyard) by the effect of another "([^"]+)" monster you control$/i, (m, x) => { const l = x.f.left.find((y) => y.side === 'mine' && y.zone === 'graveyard' && y.fromDeck && y.sentBy && /Monster/.test(y.sentBy.type || '') && String(y.sentBy.name).includes(m[1]) && y.sentBy.name !== x.card.name); return l ? goneAbout(l) : null; }],
  [/^a "([^"]+)" card is returned from your side of the field or (?:GY|Graveyard) to your hand or Main Deck by a card effect$/i, (m, x) => (x.f.added.some((a) => a.side === 'mine' && (a.field || a.fromGrave) && matchesFilter(a.card, { named: m[1] })) ? true : null)],
  [/^a face-up Spell Card in your opponent's Spell & Trap Card Zones is sent to the (?:GY|Graveyard)$/i, (m, x) => { const l = x.f.left.find((y) => y.field && y.field.row === 'st' && y.field.s === 'theirs' && !y.field.c.set && y.zone === 'graveyard' && /Spell/.test(y.card.type || '')); return l ? goneAbout(l) : null; }],
  // Tributed for that Summon: from the graveyard it went to.
  [/^an? (.*?)monster is Tribute Summoned (?:face-up )?by Tributing this card$/i, (m, x) => { const f = filterOf(m[1]); const s = f && x.f.summons.find((y) => y.how === 'normal' && fits(y.card, f) && (y.card.tributes || []).some((t) => t.name === x.card.name)); return s && x.f.left.some((l) => l.side === 'mine' && l.zone === x.zone && l.index === x.index && l.field) ? about(s) : null; }],
  // Mystic Probe, Metal Detector, World Suppression, Armored Glass: one kind of Spell or Trap was just activated.
  [/^an? (Continuous|Field|Equip|Quick-Play|Counter|Ritual) (Spell|Trap) Card is activated$/i, (m, x) => (x.f.ups.some((u) => new RegExp(m[2]).test(u.card.type || '') && u.card.race === m[1] && !sameCopy(u.card, x.card)) ? true : null)],
  [/^your opponent activates an? (Continuous|Field|Equip|Quick-Play|Counter|Ritual) (Spell|Trap) Card$/i, (m, x) => (x.f.ups.some((u) => u.side === 'theirs' && new RegExp(m[2]).test(u.card.type || '') && u.card.race === m[1]) ? true : null)],
  // Traptrix Nepenthes.
  // Brotherhood of the Fire Fist - Dragon.
  [/^you activate a "([^"]+)" Spell\/Trap Card$/i, (m, x) => (outsideDamage(x) && x.f.ups.some((u) => u.side === 'mine' && /Spell|Trap/.test(u.card.type || '') && matchesFilter(u.card, { named: m[1] })) ? true : null)],
  [/^you activate a "([^"]+)" Normal Trap Card$/i, (m, x) => (outsideDamage(x) && x.f.ups.some((u) => u.side === 'mine' && /Trap/.test(u.card.type || '') && u.card.race === 'Normal' && matchesFilter(u.card, { named: m[1] })) ? true : null)],
  [/^a monster is equipped with an Equip Card$/i, (m, x) => (x.f.ups.some((u) => /Spell/.test(u.card.type || '') && u.card.race === 'Equip' && !sameCopy(u.card, x.card)) ? true : null)],
  // A Spell or Trap just activated: turned face-up on that player's side.
  [/^(?:a|your opponent activates a) (Spell|Trap) Card(?: is activated)?$/i, (m, x) => (x.f.ups.some((u) => new RegExp(m[1]).test(u.card.type || '') && (!/opponent/i.test(m[0]) || u.side === 'theirs') && !sameCopy(u.card, x.card)) ? true : null)],
  [/^a monster's attack is negated$/i, (m, x) => { const a = x.f.finished; return a && a.attacker && isIt(a.attacker, a.attackerId) && !x.f.lp.mine && !x.f.lp.theirs && !x.f.left.length && x.f.stopped ? { side: a.mine ? 'mine' : 'theirs', zone: 'monsters', index: a.attackerIndex, card: a.attacker } : null; }],
  [/^a face-(?:up|down) (?:Defense Position )?"([^"]+)" monster(?: you control)?(?:, except "([^"]+)",)? is selected as an attack target$/i, (m, x) => { const d = x.f.declared, t = d && d.targetId != null && monstersOf(x.f.now.mine).find((y) => isIt(y.c, d.targetId)); return t && String(t.c.name).includes(m[1]) && t.c.name !== m[2] && /^a face-up/i.test(m[0]) === !t.c.set && (!/Defense Position/i.test(m[0]) || t.c.defensePosition) ? { side: 'mine', zone: 'monsters', index: d.targetIndex, card: t.c } : null; }],
  [/^you draw a Normal Monster in your Draw Phase$/i, (m, x) => (x.f.duel.phase === 'draw' && x.f.duel.turnPlayer === x.f.me && drew(x.f).some((a) => /Normal/.test(a.card.type || '')) ? true : null)],
  [/^you draw a monster in your Draw Phase$/i, (m, x) => { const got = x.f.duel.phase === 'draw' && x.f.duel.turnPlayer === x.f.me ? drew(x.f).filter((a) => isMonster(a.card)) : []; return got.length ? { cards: got.map((a) => copyKey(a.card)) } : null; }],
  // Attacks.
  [/^(an opponent's|an?|your opponent's?|your opponent) (.*?)(?:monster )?declares an? (direct )?attack(?: on an? (.+?) monster you control)?(?:,? while (.+))?$/i, (m, x) => {
    const a = x.f.declared;
    if (!a || !a.attacker || (/opponent/i.test(m[1]) && a.mine) || (m[3] && !a.direct)) return null;
    const f = filterOf(m[2]);
    if (!f || !fits(a.attacker, f)) return null;
    if (m[4]) { const g = filterOf(m[4]); if (!g || !a.target || !fits(a.target, g)) return null; }
    if (m[5] && !whileHolds(m[5], x)) return null;
    return { side: a.mine ? 'mine' : 'theirs', zone: 'monsters', index: a.attackerIndex, card: a.attacker };
  }],
  // Vylon Element: every "Vylon" card that was an Equip Card then (Equip Spells, and monsters equipped to others).
  [/^a face-up "([^"]+)" Equip Card you control is destroyed, except during the Damage Step$/i, (m, x) => {
    if (x.f.finished) return null;
    const hits = x.f.left.filter((l) => l.field && l.field.row === 'st' && l.field.s === 'mine' && !l.field.c.set && l.destroyed && matchesFilter({ ...l.card, set: false }, { named: m[1] }) && (l.field.c.equippedTo || (/Spell/.test(l.card.type || '') && l.card.race === 'Equip')));
    return hits.length ? { cards: hits.map((l) => copyKey(l.card)) } : null;
  }],
  // Karakuri Showdown Castle; Call of the Reaper.
  [/^a face-up "([^"]+)" monster you control selects an opponent's face-up monster as an attack target$/i, (m, x) => { const a = x.f.declared; return a && a.mine && a.target && !a.target.set && matchesFilter(a.attacker, { named: m[1] }) ? { side: 'theirs', zone: 'monsters', index: a.targetIndex, card: a.target } : null; }],
  [/^an? (.*?)monster you control is (?:targeted for an attack|selected as an attack target)(?: \(choose that monster\))?$/i, (m, x) => { const a = x.f.declared, f = filterOf(m[1]); return a && !a.mine && a.target && f && fits(a.target, f) ? { side: 'mine', zone: 'monsters', index: a.targetIndex, card: a.target } : null; }],
  // Des Volstgalph.
  [/^a Normal or Quick-Play Spell Card resolves$/i, (m, x) => (x.f.ups.some((u) => /Spell/.test(u.card.type || '') && ['Normal', 'Quick-Play'].includes(u.card.race)) ? true : null)],
  // Inzektor Earwig: about the monster it was equipped to.
  [/^this card is sent to the (?:GY|Graveyard) while equipped to a monster$/i, (m, x) => { const to = equippedWas(x); const h = to && ['mine', 'theirs'].flatMap((side) => monstersOf(x.f.now[side]).map((y) => ({ side, ...y }))).find((y) => sameCopy(y.c, to)); return h && x.zone === 'graveyard' ? { side: h.side, zone: 'monsters', index: h.index, card: h.c } : null; }],
  // Sword Master.
  [/^a (.+?) monster you control attacks your opponent's monster, and it is not destroyed by battle$/i, (m, x) => { const a = x.f.finished, f = filterOf(m[1]); return a && a.mine && f && a.targetId != null && a.attacker && fits(a.attacker, f) && monstersOf(x.f.now.theirs).some((y) => isIt(y.c, a.targetId)) ? true : null; }],
  // Worm Solid.
  [/^your opponent takes Battle Damage from attacking this card$/i, (m, x) => { const a = x.f.finished; return x.zone === 'monsters' && a && !a.mine && a.targetId != null && isIt(x.card, a.targetId) && x.f.lp.theirs < 0 ? true : null; }],
  [/^this card is destroyed while equipped and sent to the (?:GY|Graveyard)$/i, (m, x) => { const l = equippedWas(x) && x.zone === 'graveyard' && x.f.left.find((y) => sameCopy(y.card, x.card)); return l && l.destroyed ? goneAbout(l) : null; }],
  // The monster this card is equipped to.
  [/^(?:the equipped monster|it) destroys (?:an opponent's|your opponent's|a) monster(?: your opponent controls)? by battle(?: and sends it to the (?:GY|Graveyard))?$/i, (m, x) => { const to = x.card.equippedTo, i = to && to.index; const l = to && killedBy(x.f, to, i); return l ? goneAbout(l) : null; }],
  // Seven Swords Warrior (not during the Damage Step).
  [/^an Equip Card equipped to this card is sent to the (?:GY|Graveyard)$/i, (m, x) => (x.zone === 'monsters' && !x.f.finished && x.f.left.some((y) => y.zone === 'graveyard' && y.field && y.field.row === 'st' && y.field.c.equippedTo && sameCopy(y.field.c.equippedTo, x.card)) ? x : null)],
  [/^the equipped monster (?:attacks or is attacked, after damage calculation)$/i, (m, x) => { const to = x.card.equippedTo, a = x.f.finished; return to && a && hasIt([a.attackerId, a.targetId], to) ? true : null; }],
  [/^a face-up (Level 4 or lower Toon|Attack Position) monster you control is targeted for an attack$/i, (m, x) => { const d = x.f.declared, t = d && !d.mine && d.targetId != null && monstersOf(x.f.now.mine).find((y) => isIt(y.c, d.targetId) && !y.c.set); return t && (/Toon/.test(m[1]) ? /Toon/.test(t.c.type || '') && Number(t.c.level) <= 4 : !t.c.defensePosition) ? { side: 'mine', zone: 'monsters', index: d.targetIndex, card: t.c } : null; }],
  [/^1 or more of your (Spell|Trap) Cards are destroyed and sent from the field to the (?:GY|Graveyard) by a card effect your opponent controls$/i, (m, x) => { const l = x.f.left.find((y) => y.side === 'mine' && y.zone === 'graveyard' && y.field && y.field.row === 'st' && y.byOpponent && new RegExp(m[1]).test(y.card.type || '')); return l ? true : null; }],
  [/^an? (?!Machine)(.*?)monster you control is destroyed by battle and sent to your (?:GY|Graveyard) \(choose that monster\)$/i, (m, x) => { const f = filterOf(m[1]), l = f && x.f.left.find((y) => lostMonster(y) && y.battle && y.side === 'mine' && y.zone === 'graveyard' && !y.card.isToken && fits(y.card, f)); return l ? goneAbout(l) : null; }],
  [/^a Machine monster you control is destroyed by battle and sent to your (?:GY|Graveyard)$/i, (m, x) => { const l = x.f.left.find((y) => lostMonster(y) && y.battle && y.side === 'mine' && y.zone === 'graveyard' && y.card.race === 'Machine'); return l ? goneAbout(l) : null; }],
  [/^an opponent's Xyz Monster declares a direct attack$/i, (m, x) => { const a = x.f.declared; return a && !a.mine && a.direct && a.attacker && !a.attacker.set && /XYZ/i.test(a.attacker.type || '') ? true : null; }],
  // Raging Cloudian: destroyed for being in Defense Position (card.ownDeath, server/src/rules.js).
  [/^a "([^"]+)" monster you control is destroyed by its own effect and sent to the Graveyard$/i, (m, x) => { const l = x.f.left.filter((y) => y.field && y.field.s === 'mine' && y.zone === 'graveyard' && y.side === 'mine' && y.card.ownDeath === x.f.turn && matchesFilter(y.card, { kind: 'monster', named: m[1] })); return l.length ? { cards: l.map((y) => copyKey(y.card)) } : null; }],
  // Seismic Shockwave: destroyed by its own 3rd Standby Phase (card.ownDeath, later.js).
  [/^a face-up Dinosaur-Type monster you control is destroyed and sent to the Graveyard$/i, (m, x) => { const l = x.f.left.find((y) => lostMonster(y) && y.destroyed && y.zone === 'graveyard' && y.field.s === 'mine' && !y.field.c.set && y.card.race === 'Dinosaur'); return l ? goneAbout(l) : null; }],
  [/^this card destroys itself$/i, (m, x) => (x.zone === 'graveyard' && x.f.left.some((y) => y.field && y.zone === 'graveyard' && sameCopy(y.card, x.card) && y.card.ownDeath === x.f.turn) ? true : null)],
  // Particle Fusion: just gone to the graveyard, after the monster it Summoned (card.particled).
  [/^you Fusion Summon a monster with this card$/i, (m, x) => {
    if (x.zone !== 'graveyard' || !x.f.left.some((y) => y.field && y.zone === 'graveyard' && sameCopy(y.card, x.card))) return null;
    const made = monstersOf(x.f.now.mine).map((y) => y.c).find((c) => c.particled && isIt(x.card, c.particled));
    return made ? { cards: [copyKey(made)] } : null;
  }],
  [/^the equipped monster declares an attack$/i, (m, x) => { const to = x.card.equippedTo, a = x.f.declared; return to && a && isIt(to, a.attackerId) ? true : null; }],
  // "when a Level 2 or lower monster you control destroys an opponent's monster by battle ..."
  // Blossom Bombardment: about the monster it destroyed.
  [/^an? (.*?)monster you control destroys an opponent's monster by battle \(choose the destroyed monster\)$/i, (m, x) => { const f = filterOf(m[1]); const by = f && monstersOf(x.f.now.mine).find((y) => !y.c.set && fits(y.c, f) && killedBy(x.f, y.c, y.index)); const l = by && killedBy(x.f, by.c, by.index); return l ? goneAbout(l) : null; }],
  [/^an? (.*?)monster you control destroys an opponent's monster by battle(?: and sends it to the (?:GY|graveyard))?$/i, (m, x) => { const f = filterOf(m[1]); const mon = f && monstersOf(x.f.now.mine).find((y) => !y.c.set && fits(y.c, f) && killedBy(x.f, y.c, y.index)); return mon ? { side: 'mine', zone: 'monsters', index: mon.index, card: mon.c } : null; }],
  [/^(?:you|your monster) (?:inflicts?|inflict) battle damage to your opponent$/i, (m, x) => (x.f.finished && x.f.finished.mine && x.f.lp.theirs < 0 ? true : null)],
  // Wattcine, Hard-sellin' Goblin, Sebek's Blessing: a monster of yours did the damage (hit.damage: how much).
  [/^(?:an? (.*?)monster you control|your monster) inflicts battle damage to your opponent(?: by (a direct attack))$|^an? (.*?)monster you control inflicts battle damage to your opponent$/i, (m, x) => {
    const a = x.f.finished, by = a && (a.mine ? a.attacker : a.target), f = filterOf(m[1] || m[3] || '');
    return by && f && x.f.lp.theirs < 0 && (!m[2] || (a.mine && a.direct)) && fits(by, f) ? { damage: -x.f.lp.theirs } : null;
  }],
  // Berserker Soul.
  [/^a monster you control inflicts (\d+) or less battle damage to your opponent by a direct attack$/i, (m, x) => { const a = x.f.finished; return a && a.mine && a.direct && a.attacker && x.f.lp.theirs < 0 && -x.f.lp.theirs <= Number(m[1]) ? { damage: -x.f.lp.theirs } : null; }],
  [/^the battle position of an? (?:face-up )?(.*?)monster you control is changed$/i, (m, x) => { const f = filterOf(m[1]); const t = f && x.f.turned.concat(x.f.summons.filter((y) => y.how === 'flip')).find((y) => y.side === 'mine' && fits(y.card, f)); return t ? about(t) : null; }],
  // Chain Whirlwind: any card on the field, by an effect.
  // Shiba-Warrior Taro.
  [/^a card on the field is destroyed by battle or by a card effect$/i, (m, x) => (x.f.left.some((l) => l.field && l.destroyed && !sameCopy(l.card, x.card)) ? true : null)],
  [/^a card on the field is destroyed by a card effect$/i, (m, x) => (x.f.left.some((l) => l.field && l.destroyed && !l.battle && !sameCopy(l.card, x.card)) ? true : null)],
  [/^the equipped monster's battle position is changed$/i, (m, x) => { const to = x.card.equippedTo; const flips = to && [...x.f.turned, ...x.f.summons.filter((y) => y.how === 'flip')].find((y) => sameCopy(y.card, to)); return flips ? true : null; }],
  [/^an? (LIGHT or DARK) monster is Special Summoned in Attack Position$/i, (m, x) => { const s = x.f.summons.find((y) => y.how === 'special' && !y.card.set && !y.card.defensePosition && m[1].split(' or ').includes(y.card.attribute)); return s ? about(s) : null; }],
  // Freezing Beast, Burning Beast: the monster this card is equipped to did the damage.
  [/^the equipped monster inflicts battle damage to your opponent$/i, (m, x) => {
    const to = x.card.equippedTo, a = x.f.finished;
    return to && a && x.f.lp.theirs < 0 && hasIt([a.attackerId, a.targetId], to) ? true : null;
  }],
  // The Secret of the Bandit, Secrets of the Gallant: the monster it chose (card.watchedBy) did the damage.
  [/^the monster selected by this card inflicts battle damage to your opponent this turn$/i, (m, x) => {
    const a = x.f.finished, key = copyKey(x.card);
    if (!a || x.f.lp.theirs >= 0) return null;
    const rows = [x.f.was.mine, x.f.was.theirs, x.f.now.mine, x.f.now.theirs].flatMap((b) => ((b && b.m1) || []).map(on));
    return rows.some((c) => c && c.watchedBy === key && c.watchedTurn === x.f.turn && hasIt([a.attackerId, a.targetId], c)) ? true : null;
  }],
  // Rise of the Snake Deity; Byroad Sacrifice; Koa'ki Meiru Prototype; Dimension Wanderer.
  [/^a face-up "([^"]+)" you control is destroyed, except by battle$/i, (m, x) => (x.f.left.some((y) => y.field && y.field.s === 'mine' && !y.field.c.set && y.destroyed && !y.battle && matchesFilter(y.card, { names: [m[1]] })) ? true : null)],
  // Xyz Xtreme !!.
  [/^an Xyz Monster you control is destroyed by battle$/i, (m, x) => { const l = x.f.left.find((y) => lostMonster(y) && y.battle && y.field.s === 'mine' && /xyz/i.test(`${y.field.c.frameType || ''} ${y.field.c.type || ''}`)); return l ? goneAbout(l) : null; }],
  [/^a monster on your side of the field is destroyed by battle$/i, (m, x) => (x.f.left.some((y) => y.battle && y.field && y.field.s === 'mine') ? true : null)],
  [/^a face-up "([^"]+)" monster on the field is destroyed during the End Phase$/i, (m, x) => (x.f.duel.phase === 'end' && x.f.left.some((y) => lostMonster(y) && y.destroyed && !y.field.c.set && matchesFilter(y.card, { named: m[1] })) ? true : null)],
  // Only the last of them in the graveyard, as many as were used this turn.
  [/^a card (in your hand|you control|in your Graveyard) is removed from play by an opponent's Effect Monster while "([^"]+)" applies$/i, (m, x) => {
    const used = (x.f.duel.locks || []).filter((l) => l && l.source === m[2] && l.by === x.f.me && l.turn === x.f.turn).length;
    const mine = (x.f.now.mine.graveyard || []).map((c, i) => (c && c.name === m[2] ? i : -1)).filter((i) => i >= 0);
    if (!used || !mine.slice(-used).includes(x.index)) return null;
    const from = (y) => (/hand/i.test(m[1]) ? y.fromHand : /control/i.test(m[1]) ? !!y.field && y.field.s === 'mine' : y.fromGrave);
    return x.f.left.some((y) => y.side === 'mine' && y.zone === 'banished' && from(y) && y.byOpponent && !y.battle && y.sentBy && /Monster/.test(y.sentBy.type || '')) ? true : null;
  }],
  // Theinen the Great Sphinx (carried out by Andro Sphinx).
  [/^this card and "([^"]+)" you control are destroyed at the same time$/i, (m, x) => {
    const fell = (y) => lostMonster(y) && y.field.s === 'mine' && y.destroyed;
    return x.f.left.some((y) => fell(y) && y.zone === x.zone && sameCopy(y.card, x.card)) && x.f.left.some((y) => fell(y) && y.card.name === m[1]) ? true : null;
  }],
  [/^a monster is banished by the effect of "([^"]+)"$/i, (m, x) => (x.f.left.some((y) => y.zone === 'banished' && isMonster(y.card) && y.sentBy && y.sentBy.name === m[1]) ? true : null)],
  // Bujin Arasuda.
  [/^a "([^"]+)" monster in your Graveyard or face-up on your side of the field is banished$/i, (m, x) => (x.f.left.some((y) => y.zone === 'banished' && y.side === 'mine' && (y.fromGrave || (lostMonster(y) && !y.field.c.set)) && matchesFilter(y.card, { named: m[1], kind: 'monster' })) ? true : null)],
  // Clay Charge; Koa'ki Meiru Shield; Gimmick Puppet Shadow Feeler.
  // Gamushara: face-down ones too.
  [/^a face-up Defense Position monster you control is targeted for an attack$/i, (m, x) => { const a = x.f.declared; return a && !a.mine && a.target && !a.target.set && a.target.defensePosition ? { side: 'mine', zone: 'monsters', index: a.targetIndex, card: a.target } : null; }],
  [/^a Defense Position monster you control is targeted for an attack$/i, (m, x) => { const a = x.f.declared; return a && !a.mine && a.target && (a.target.set || a.target.defensePosition) ? { side: 'mine', zone: 'monsters', index: a.targetIndex } : null; }],
  [/^an "([^"]+)" you control is targeted for an attack$/i, (m, x) => { const a = x.f.declared; return a && !a.mine && a.target && a.target.name === m[1] ? { side: 'mine', zone: 'monsters', index: a.targetIndex, card: a.target } : null; }],
  [/^your opponent's monster declares an attack if you have (\d+) or more "([^"]+)" in your Graveyard$/i, (m, x) => { const a = x.f.declared; return a && !a.mine && (x.f.now.mine.graveyard || []).filter((c) => c && c.name === m[2]).length >= Number(m[1]) ? true : null; }],
  [/^you take battle damage from an opponent's direct attack while this card is in your Graveyard$/i, (m, x) => { const a = x.f.finished; return a && !a.mine && a.direct && x.f.lp.mine < 0 ? true : null; }],
  // Blackwing - Etesian of Two Swords.
  [/^a "([^"]+)" monster you control battles an opponent's monster, and your opponent still controls that monster at the end of the Damage Step$/i, (m, x) => {
    const p = x.f.finished; if (!p || p.direct || x.f.stopped) return null;
    const own = p.mine ? p.attackerId : p.targetId, foe = p.mine ? p.targetId : p.attackerId;
    return monstersOf(x.f.was.mine).some((y) => isIt(y.c, own) && matchesFilter(y.c, { named: m[1] })) && monstersOf(x.f.now.theirs).some((y) => isIt(y.c, foe)) ? true : null;
  }],
  // Fire Princess, Coffin Seller, Blood Mefist, Gearfried the Swordmaster (card-handlers/prompts.js).
  [/^you gain Life Points$/i, (m, x) => (x.f.lp.mine > 0 ? { damage: x.f.lp.mine } : null)],
  [/^a monster you control is banished during the Battle Phase$/i, (m, x) => { const gone = x.f.duel.phase === 'battle' ? x.f.left.filter((y) => y.side === 'mine' && y.zone === 'banished' && !y.fromGrave && isMonster(y.card) && lostMonster(y)) : []; return gone.length ? { cards: gone.map((y) => copyKey(y.card)) } : null; }],
  [/^a monster is sent to your opponent's Graveyard$/i, (m, x) => (x.f.left.some((y) => y.side === 'theirs' && y.zone === 'graveyard' && isMonster(y.card) && !y.card.isToken) ? true : null)],
  // Flying Fortress SKY FIRE.
  [/^your opponent Sets a card$/i, (m, x) => (setByThem(x.f.was, x.f.now) || x.f.summons.some((y) => y.side === 'theirs' && y.how === 'set') ? true : null)],
  [/^your opponent Sets a Spell or Trap Card$/i, (m, x) => (setByThem(x.f.was, x.f.now) ? true : null)],
  [/^an Equip Card is equipped to this card$/i, (m, x) => { const held = (b) => ['mine', 'theirs'].flatMap((s) => ((b[s] && b[s].st) || []).map(on)).filter((c) => c && !c.set && c.equippedTo && isIt(x.card, copyKey(c.equippedTo))); const old = held(x.f.was); return held(x.f.now).some((c) => !old.some((o) => sameCopy(o, c))) ? true : null; }],
  [/^your opponent gains Life Points$/i, (m, x) => (x.f.lp.theirs > 0 ? true : null)],
  [/^you take (\d+) or more damage from your opponent's card effect$/i, (m, x) => (-x.f.lp.mine >= Number(m[1]) && !x.f.finished ? { damage: -x.f.lp.mine } : null)],
  [/^you take damage$/i, (m, x) => (x.f.lp.mine < 0 && (x.f.finished || x.f.duel.turnPlayer !== x.f.me) ? { damage: -x.f.lp.mine } : null)],
  // Jewels of the Valiant.
  [/^exactly 1 monster is banished from your Graveyard \(and no other cards\)$/i, (m, x) => { const gone = x.f.left.filter((y) => y.zone === 'banished'), l = gone[0]; return gone.length === 1 && l.side === 'mine' && l.fromGrave && matchesFilter(l.card, { kind: 'monster' }) ? goneAbout(l) : null; }],
  // Heartfelt Appeal.
  // Inferno Tempest.
  [/^you take (\d+) or more battle damage from 1 attack$/i, (m, x) => (x.f.finished && x.f.lp.mine <= -Number(m[1]) ? true : null)],
  [/^you take battle damage from your opponent's direct attack$/i, (m, x) => { const a = x.f.finished; return a && !a.mine && a.direct && !x.f.stopped && x.f.lp.mine < 0 ? true : null; }],
  // R-Genex Accelerator.
  [/^a "([^"]+)" monster is added from your Deck to your hand$/i, (m, x) => { const s = x.f.added.filter((a) => a.side === 'mine' && a.card.addedFrom && a.card.addedFrom.zone === 'deck' && a.card.addedFrom.turn === x.f.turn && matchesFilter(a.card, { kind: 'monster', named: m[1] })); return s.length ? { cards: s.map((a) => copyKey(a.card)) } : null; }],
  // Batch 70: Intercept, Fabled Dyf, Cracking, Dimensional Inversion, Puzzle Reborn, Return, Attack Pheromones, Puppet King.
  [/^your opponent Tribute Summons a monster with 1 Tribute$/i, (m, x) => { const s = x.f.summons.find((y) => y.side === 'theirs' && y.how === 'normal' && (y.card.tributes || []).length === 1); return s ? about(s) : null; }],
  [/^a "([^"]+)" monster is sent from your hand to your Graveyard(?: \(choose that monster\))?$/i, (m, x) => { const l = x.f.finished ? null : x.f.left.find((y) => y.side === 'mine' && y.zone === 'graveyard' && y.fromHand && matchesFilter(y.card, { kind: 'monster', named: m[1] })); return l ? goneAbout(l) : null; }],
  [/^a monster is sent from the field to (your opponent's|your) Graveyard by a card effect$/i, (m, x) => (x.f.left.some((y) => y.side === (/opponent/i.test(m[1]) ? 'theirs' : 'mine') && y.zone === 'graveyard' && y.field && y.field.row === 'm1' && !y.battle && y.destroyed && !y.card.isToken) ? true : null)],
  [/^a monster you own is banished by your opponent's card effect$/i, (m, x) => { const l = x.f.left.find((y) => y.side === 'mine' && y.zone === 'banished' && y.byOpponent && !y.battle && matchesFilter(y.card, { kind: 'monster' })); return l ? goneAbout(l) : null; }],
  [/^exactly 1 monster you control \(and no other card\) is destroyed by a card effect$/i, (m, x) => { const all = x.f.left.filter((y) => y.field && y.destroyed && !y.battle), l = all[0]; return all.length === 1 && l.field.s === 'mine' && l.field.row === 'm1' && l.side === 'mine' && l.zone === 'graveyard' ? goneAbout(l) : null; }],
  [/^your opponent adds a card from the Graveyard to their hand$/i, (m, x) => { const got = x.f.added.filter((y) => y.side === 'theirs' && y.fromGrave); return got.length ? { cards: got.map((y) => copyKey(y.card)) } : null; }],
  [/^your opponent adds a Monster Card to their hand, except by drawing it$/i, (m, x) => { const drawn = (x.f.drew && x.f.drew.side === 'theirs' && x.f.drew.ids) || []; return x.f.added.some((y) => y.side === 'theirs' && !y.field && !hasIt([...drawn], y.card) && (y.fromGrave || (y.card.addedFrom && y.card.addedFrom.turn === x.f.turn)) && matchesFilter(y.card, { kind: 'monster' })) ? true : null; }],
  [/^a ([A-Z][a-z]+) monster you control has attacked a Defense Position monster(?: \(choose that monster\))?$/i, (m, x) => { const a = x.f.finished; return a && a.mine && !x.f.stopped && a.attacker && a.attacker.race === m[1] && a.target && a.target.defensePosition && !a.target.set ? { side: 'theirs', zone: 'monsters', index: a.targetIndex, card: a.target } : null; }],
  // Meklord Army of Wisel.
  // Des Counterblow: either player's monster, once its damage is done.
  [/^a monster inflicts battle damage to a player by attacking directly$/i, (m, x) => { const a = x.f.finished; return a && a.direct && a.attacker && x.f.lp[a.mine ? 'theirs' : 'mine'] < 0 ? { side: a.mine ? 'mine' : 'theirs', zone: 'monsters', index: a.attackerIndex, card: a.attacker } : null; }],
  [/^a monster your opponent controls has made a direct attack$/i, (m, x) => { const a = x.f.finished; return a && !a.mine && a.direct && a.attacker && !x.f.stopped && x.f.lp.mine < 0 ? true : null; }],
  // Tragedy, and Raigeki-like changes.
  [/^a face-up Attack Position monster your opponent controls is changed to face-up Defense Position$/i, (m, x) => { const t = x.f.turned.find((y) => y.side === 'theirs' && y.to === 'defense'); return t ? about(t) : null; }],
  [/^an Equip Card(?: equipped to this card)? is sent to (?:your|the) (?:GY|Graveyard)(?: while equipped to this card)?$/i, (m, x) => { const l = x.f.left.find((y) => y.field && y.field.row === 'st' && y.zone === 'graveyard' && y.side === 'mine' && y.field.c.equippedTo && sameCopy(y.field.c.equippedTo, x.card)); return l ? goneAbout(l) : null; }],
  // Divine Wind of Mist Valley; Altitude Knight.
  [/^an? ([A-Z]+) monster you control returns to the hand$/, (m, x) => (x.f.added.some((a) => a.field && a.field.row === 'm1' && a.field.s === 'mine' && !a.field.c.set && a.field.c.attribute === m[1]) ? true : null)],
  [/^another monster on the field returns to the hand or Main Deck$/i, (m, x) => (x.f.added.some((a) => a.field && a.field.row === 'm1' && !sameCopy(a.card, x.card)) || ['mine', 'theirs'].some((s) => intoDecks(x, s).length) ? true : null)],
  // Vampire Kingdom; Chain Ignition.
  [/^a card is sent from your opponent's Deck to the (?:GY|Graveyard)$/i, (m, x) => (x.f.left.some((y) => y.side === 'theirs' && y.zone === 'graveyard' && y.fromDeck) ? true : null)],
  [/^a monster your opponent controls is destroyed by your opponent's card effect$/i, (m, x) => (x.f.left.some((y) => lostMonster(y) && y.destroyed && !y.battle && y.field.s === 'theirs' && y.byOpponent) ? true : null)],
  [/^you inflict battle damage to your opponent with this effect$/i, (m, x) => (PIERCERS[x.card.name] ? pierced(x, PIERCERS[x.card.name]) : null)],
  [/^"([^"]+)" inflicts battle damage with this effect$/i, (m, x) => pierced(x, { names: [m[1]] })],
  // Mecha Phantom Beast Harrliard: a cost of something else (duel.missedTiming, written with the cost).
  [/^a monster you control is Tributed to activate a card or effect other than this card's$/i, (m, x) => { const c = x.f.cost; return c && (c.tributed || []).length && !(c.source && isIt(x.card, c.source.uid ?? c.source.id)) && monstersOf(x.f.was.mine).some((y) => hasIt(c.tributed, y.c)) ? true : null; }],
  // Tatakawa Knight; Van'Dalgyon; Naturia Forest, Genex Ally Reliever (duel.lastNegated).
  [/^the activation of your Spell\/Trap Card is negated by your opponent's card effect$/i, (m, x) => (x.f.negations.some((n) => n.of === x.f.me && n.by !== x.f.me && n.kind !== 'monster') ? true : null)],
  [/^you negated? the activation of (?:an opponent's Spell\/Trap Card ?, or opponent's monster effect ?, with a (Counter Trap) Card|a card your opponent controls|your opponent's card or effect)$/i, (m, x) => (x.f.negations.some((n) => n.by === x.f.me && n.of !== x.f.me && (!m[1] || n.counterTrap)) ? true : null)],
  // Wind-Up Magician, Wind-Up Factory: either player's.
  [/^(?:the|an) effect of an? "([^"]+)" monster is activated(?:, except "([^"]+)")?$/i, (m, x) => (windUp(x, m[1], m[2]) ? true : null)],
  // Tualatin: the monsters there when the Battle Phase began (duel.did.battleStart), all destroyed by battle.
  [/^it is your opponent's Battle Phase, a monster you controlled at the start of this Battle Phase was just destroyed, and all monsters you controlled at the start of this Battle Phase have now been destroyed by battle and sent to the GY$/i, (m, x) => {
    const d = x.f.duel, keys = ((d.did && d.did.turn === d.turn && d.did.battleStart) || {})[x.f.me] || [];
    if (d.phase !== 'battle' || d.turnPlayer === x.f.me || keys.length < 2 || !x.f.left.some((y) => y.battle && y.zone === 'graveyard' && hasIt(keys, y.card))) return null;
    const dead = ['mine', 'theirs'].flatMap((s) => (x.f.now[s] || {}).graveyard || []).filter((c) => c && (x.f.left.some((y) => y.battle && sameCopy(y.card, c)) || (c.left && c.left.turn === d.turn && c.left.battle)));
    return keys.every((k) => dead.some((c) => isIt(c, k))) ? true : null;
  }],
];
// "while they control 3 or more Attack Position monsters", "while you have no cards in your hand and
// this card is in your Graveyard": conditions on the board as it is now.
function whileHolds(words, x) {
  return String(words).split(/,? and (?=this card|you |they )/i).every((p) => {
    if (/^this card is in (?:the|your) (?:GY|Graveyard)$/i.test(p)) return x.zone === 'graveyard';
    if (/^you have no cards in your hand$/i.test(p)) return !(x.f.now.mine.hand || []).filter(Boolean).length;
    let m = p.match(/^you have (\d+) or more (.+?) monsters in your (?:GY|Graveyard)$/i);
    if (m) { const f = filterOf(m[2]); return !!f && (x.f.now.mine.graveyard || []).filter((c) => fits(c, f)).length >= Number(m[1]); }
    m = p.match(/^they control (\d+) or more Attack Position monsters$/i);
    if (m) return monstersOf(x.f.now.theirs).filter((y) => !y.c.set && !y.c.defensePosition).length >= Number(m[1]);
    m = p.match(/^the only monsters you control are (?:Machine-Type )?"([^"]+)" monsters$/i);
    if (m) { const own = monstersOf(x.f.now.mine); return own.length > 0 && own.every((y) => !y.c.set && String(y.c.name).includes(m[1])); }
    return false;
  });
}

// ---- conditions on the board, not moments ----
const HOLDS = [
  [/^(?:an? )?(?:"([^"]+)"(?: or "([^"]+)")?|(.+?)) is on the field$/i, (m, b) => { const all = [b.mine, b.theirs].flatMap(fieldCards); if (m[1] && !/monster$/i.test(m[0])) return all.some((y) => !y.c.set && matchesFilter(y.c, { names: [m[1], m[2]].filter(Boolean) })); const w = (m[3] || '').match(/^(?:face-up )?(.*?)\s*monster$/i); const f = w && filterOf(w[1] ? `face-up ${w[1]}` : 'face-up'); return f ? all.some((y) => y.row === 'm1' && !y.c.set && fits(y.c, f)) : null; }],
  [/^a face-down Defense Position monster or an Effect Monster is on the field$/i, (m, b) => [b.mine, b.theirs].flatMap(monstersOf).some((y) => y.c.set || isEffectMonster(y.c))],
  [/^there are (\d+) or more monsters on the field$/i, (m, b) => [b.mine, b.theirs].flatMap(monstersOf).length >= Number(m[1])],
  [/^your opponent's Life Points are (?:higher than (\d+)|at least (\d+) higher than yours)$/i, (m, b) => (m[1] ? Number(b.theirs.lifePoints) > Number(m[1]) : Number(b.theirs.lifePoints) - Number(b.mine.lifePoints) >= Number(m[2]))],
  [/^you have (\d+) or less cards in your hand$/i, (m, b) => (b.mine.hand || []).filter(Boolean).length <= Number(m[1])],
  [/^your opponent's Life Points are (\d+) or less$/i, (m, b) => Number(b.theirs.lifePoints) <= Number(m[1])],
  [/^the difference between both players' Life Points is (\d+) or more$/i, (m, b) => Math.abs(Number(b.theirs.lifePoints) - Number(b.mine.lifePoints)) >= Number(m[1])],
  [/^(\d+) or more of your cards are currently removed from play( and there are no cards in your (?:GY|Graveyard))?$/i, (m, b) => (b.mine.banishedZone || []).filter(Boolean).length >= Number(m[1]) && (!m[2] || !(b.mine.graveyard || []).some(Boolean))],
  [/^your opponent has (\d+) or (more|less) cards in their hand$/i, (m, b) => { const n = (b.theirs.hand || []).filter(Boolean).length; return /more/i.test(m[2]) ? n >= Number(m[1]) : n <= Number(m[1]); }],
  [/^all of your opponent's Monster Card Zones are occupied by monsters$/i, (m, b) => monstersOf(b.theirs).length >= 5],
  [/^((?:"[^"]+"(?:, | and |, and )?)+) are (?:face-up )?on your side of the field$/i, (m, b) => { const own = fieldCards(b.mine).filter((y) => !y.c.set).map((y) => y.c.name); return [...m[1].matchAll(/"([^"]+)"/g)].every((x) => own.includes(x[1])); }],
  [/^a monster on your side of the field was sent to your (?:GY|Graveyard) this turn$/i, (m, b) => (b.mine.graveyard || []).some((c) => c && isMonster(c) && c.left && c.left.turn === b.turn && c.left.from === 'field')],
  [/^this is the only card in your hand$/i, (m, b) => (b.mine.hand || []).filter(Boolean).length === 1],
  [/^the only (?:face-up )?monster you control is (?:1 )?"([^"]+)"(?: monster)?(?: other than "([^"]+)")?(?: in face-up Attack Position)?$/i, (m, b) => { const own = monstersOf(b.mine); return own.length === 1 && !own[0].c.set && String(own[0].c.name).includes(m[1]) && own[0].c.name !== m[2] && !(/Attack Position/i.test(m[0]) && own[0].c.defensePosition); }],
  [/^the only face-up monsters on the field are 2 "([^"]+)" monsters$/i, (m, b) => { const up = [b.mine, b.theirs].flatMap(monstersOf).filter((y) => !y.c.set); return up.length === 2 && up.every((y) => String(y.c.name).includes(m[1])); }],
  [/^a "([^"]+)" Equip Spell Card is equipped to this card$/i, (m, b) => [b.mine, b.theirs].flatMap(fieldCards).some((y) => y.row === 'st' && !y.c.set && String(y.c.name).includes(m[1]) && y.c.equippedTo && b.card && sameCopy(y.c.equippedTo, b.card))],
  [/^this card is in the (?:GY|Graveyard) and your opponent has 5 or more cards in their Extra Deck than you do$/i, (m, b) => (Number(b.theirs.extraDeckCount) || 0) - (Number(b.mine.extraDeckCount) || 0) >= 5],
  [/^a Level (\d+) or higher monster under your control was sent to the (?:GY|Graveyard) this turn$/i, (m, b) => (b.mine.graveyard || []).some((c) => c && isMonster(c) && Number(c.level) >= Number(m[1]) && c.left && c.left.turn === b.turn && c.left.from === 'field')],
  [/^this card's current ATK is higher than its original ATK$/i, (m, b) => { const i = ((b.mine && b.mine.m1) || []).findIndex((z) => on(z) && b.card && sameCopy(on(z), b.card)); if (i < 0) return false; const st = currentStats({ hostBoard: b.mine, guestBoard: b.theirs, duel: { turn: b.turn } }, 'hostBoard', i); return st.atk > st.baseAtk; }],
  [/^this card is in the (?:GY|Graveyard)$/i, (m, b) => !!b.card && (b.mine.graveyard || []).some((c) => c && sameCopy(c, b.card))],
  [/^3 or more of your LIGHT monsters are banished$/i, (m, b) => (b.mine.banishedZone || []).filter((c) => c && c.attribute === 'LIGHT' && isMonster(c)).length >= 3],
  // Frozen Soul; Rainbow Gravity; Blackwing - Brisote the Tailwind.
  [/^your Life Points are at least (\d+) lower than your opponent's$/i, (m, b) => Number(b.theirs.lifePoints) - Number(b.mine.lifePoints) >= Number(m[1])],
  [/^you have (\d+) "([^"]+)" cards with different names on the field or in your graveyard$/i, (m, b) => new Set([...fieldCards(b.mine).filter((y) => !y.c.set).map((y) => y.c), ...(b.mine.graveyard || [])].filter((c) => c && String(c.name).includes(m[2])).map((c) => c.name)).size >= Number(m[1])],
  [/^(\d+) or more face-up "([^"]+)" monsters you control were destroyed this turn$/i, (m, b) => ['graveyard', 'banishedZone', 'hand'].flatMap((z) => b.mine[z] || []).filter((c) => c && String(c.name).includes(m[2]) && c.left && c.left.turn === b.turn && c.left.from === 'field' && c.left.faceUp && (c.left.battle || c.destroyedTurn === b.turn)).length >= Number(m[1])],
  // Greed Grado: by battle, or by a card of yours.
  [/^you destroyed a face-up Synchro Monster controlled by your opponent this turn, either by battle or by a card effect$/i, (m, b) => ['theirs', 'mine'].flatMap((s) => [...(b[s].graveyard || []), ...(b[s].banishedZone || [])]).some((c) => c && /Synchro/i.test(c.type || '') && c.left && c.left.turn === b.turn && c.left.from === 'field' && c.left.faceUp && (!c.user || !b.me || c.user !== b.me)
    && (c.left.battle || ((c.destroyedTurn === true || c.destroyedTurn === b.turn) && (!b.me || c.left.by === b.me))))],
  // What you did this turn (duel.did): Justice of Prophecy; Naturia Hydrangea; The Seventh One.
  [/^you have activated a "Spellbook" Spell Card this turn$/i, (m, b) => (didNow(b) ? !!didNow(b).spellbookSpell : null)],
  [/^the effect of a "Naturia" monster you control was activated during this turn$/i, (m, b) => (didNow(b) ? !!didNow(b).naturiaEffect : null)],
  [/^you drew it for your normal draw this turn and kept it revealed$/i, (m, b) => (didNow(b) && b.card ? (didNow(b).normalDraw || []).some((k) => isIt(b.card, k)) : null)],
  [/^you have a Spellcaster monster on your field or in your graveyard$/i, (m, b) => monstersOf(b.mine).some((y) => !y.c.set && y.c.race === 'Spellcaster') || (b.mine.graveyard || []).some((c) => c && isMonster(c) && c.race === 'Spellcaster')],
  // Steelswarm Longhorn; Pyrotech Mech - Shiryu; Majiosheldon; Brotherhood of the Fire Fist - Caribou.
  [/^this card was Tribute Summoned by Tributing a "([^"]+)" monster$/i, (m, b) => !!b.card && (b.card.tributes || []).some((t) => String((t && t.name) || '').includes(m[1]))],
  [/^this card was Tribute Summoned with 1 Tribute$/i, (m, b) => !!b.card && !b.card.specialSummoned && (b.card.tributes || []).length === 1],
  [/^this card was Tributed for a Tribute Summon, and this is your next Standby Phase$/i, (m, b) => { const l = b.card && b.card.tributedTurn; return l != null && b.turn > l && b.turn <= l + 2; }],
  [/^this card was sent to the Graveyard for the Synchro Summon of a "([^"]+)" monster$/i, (m, b) => !!b.card && b.card.usedAsMaterial === 'synchro' && String((b.card.materialFor || {}).name || '').includes(m[1])],
  // "When this card is activated": it's being used because it just was.
  [/^this card (?:is activated|resolves)$/i, () => true],
];
// What this player did this turn, or null when the caller didn't say who is asking.
const didNow = (b) => (b.duel && b.me ? (b.duel.did && b.duel.did.turn === b.duel.turn && b.duel.did[b.me]) || {} : null);
const bare = (t) => String(t || '').trim().replace(/\s*\(choose that (?:monster|card)\)$/i, '').replace(/^(?:if|when)\s+/i, '').replace(/\s+/g, ' ').replace(/\s*,$/, '').trim();
export function momentHolds(whenText, boards) {
  const t = bare(whenText);
  for (const [re, test] of HOLDS) { const m = t.match(re); if (m) { const r = test(m, boards); if (r != null) return !!r; } }
  return null;
}

// ---- looking for them ----
const WHEN = new Map();
// The effects of a card with words to match: [{ effect, about: 'self' | 'left' | 'other', re, test, spec }].
function watchers(card) {
  const key = `${card.id}|${card.name}|${String(card.desc || '').length}|${card.geminiActive ? 1 : 0}`;
  if (WHEN.has(key)) return WHEN.get(key);
  const out = [];
  for (const effect of parseActions({ ...card, negated: undefined }).effects) {
    const w = effect.whenText && watcherOf(effect.whenText);
    if (w) out.push({ effect, ...w });
  }
  if (WHEN.size > 5000) WHEN.clear();
  WHEN.set(key, out);
  return out;
}
export function watcherOf(whenText) {
  const t = bare(whenText);
  for (const [re, test] of SELF) { const m = t.match(re); if (m) return { about: 'self', m, test }; }
  // Gemini Trap Hole asks what the monster was being treated as: its own rule in OTHERS.
  const spec = /treated as an Effect Monster/i.test(t) ? null : leaveSpec(t);
  if (spec && !spec.tributed) return { about: 'left', spec };
  for (const [re, test] of OTHERS) {
    const m = t.match(re);
    if (!m) continue;
    return { about: 'other', m, test };
  }
  return null;
}
export const knowsMoment = (effect) => !!(effect && effect.whenText && (watcherOf(effect.whenText) || answerOf(effect) || HOLDS.some(([re]) => re.test(bare(effect.whenText)))));

// Trojan Blast: a monster that was on your field is now on theirs.
// The opponent has a newly Set Spell or Trap Card (Blood Mefist).
const setByThem = (was, now) => { const old = ((was.theirs && was.theirs.st) || []).map(on); return ((now.theirs && now.theirs.st) || []).map(on).some((c) => c && c.set && !old.some((o) => o && sameCopy(o, c))); };
const tookMine = (f) => { const old = monstersOf(f.was.mine); return monstersOf(f.now.theirs).some((y) => old.some((o) => sameCopy(o.c, y.c))); };
// Your face-up Fusion, Synchro and Xyz Monsters that went from the field back to your Extra Deck, where
// neither player's board shows them (Elemental HERO Absolute Zero returned by Swap Frog). The same
// kind of row as factsOf's left, in the zone "deck".
function backInExtraDeck(f) {
  // ... and monsters that go back to the Main Deck, when their text waits for leaving the field (Reborn Tengu).
  const grew = (key) => (Number(f.now.mine[key]) || 0) > (Number(f.was.mine[key]) || 0), extra = grew('extraDeckCount'), main = grew('deckCount');
  if (!extra && !main) return [];
  const shown = ['mine', 'theirs'].flatMap((s) => { const b = f.now[s] || {}; return [...fieldCards(b).map((y) => y.c), ...['graveyard', 'banishedZone', 'hand'].flatMap((z) => b[z] || [])].filter(Boolean); });
  const working = [f.duel.resolving, f.duelWas.resolving].find((r) => r && !r.deciding);
  return ['mine', 'theirs'].flatMap((s) => fieldCards(f.was[s]).filter(({ c, row }) => (row === 'm1' || /this face-up card is removed from the field/i.test(c.desc || '')) && !c.set && !c.isToken && (/Fusion|Synchro|XYZ/i.test(c.type || '') ? extra : main && /leaves the field|removed from the field/i.test(c.desc || ''))
    && (c.user ? c.user === f.me : s === 'mine') && !shown.some((y) => sameCopy(y, c) || (y.xyzMaterials || []).some((k) => sameCopy(k, c))))
    .map((x) => ({ card: { ...x.c, exists: false, left: { turn: f.turn, to: 'deck', from: 'field', faceUp: true, materials: (x.c.xyzMaterials || []).map((k) => k && k.name).filter(Boolean) } }, side: 'mine', zone: 'deck', index: x.index, field: { ...x, s }, fromHand: false, fromDeck: false, fromGrave: false, battle: false, destroyed: false, sentBy: null, foe: null,
      by: working ? working.by : null, byOpponent: (working ? working.by : f.duel.turnPlayer) !== f.me })));
}
export function findMoments(before, after, { me, board }) {
  [before, after] = byCopy(before, after);
  if (!before || !after || !before.duel || !after.duel || after.duel.result || !before[board] || !after[board]) return [];
  if ((before.duel.startedAt ?? null) !== (after.duel.startedAt ?? null)) return [];
  const f = factsOf(before, after, { me, board });
  // Serpentine Princess: back in your Deck, so nowhere either player can see.
  const intoDeck = fieldCards(f.was.mine).filter(({ c, row }) => row === 'm1' && !c.set && !c.isToken && /returned from the field to your Deck/i.test(c.desc || '')
    && !['mine', 'theirs'].some((s) => { const b = f.now[s] || {}; return [...fieldCards(b).map((y) => y.c), ...['graveyard', 'banishedZone', 'hand'].flatMap((z) => b[z] || [])].some((y) => y && (sameCopy(y, c) || (y.xyzMaterials || []).some((k) => sameCopy(k, c)))); }));
  const backInExtra = backInExtraDeck(f);
  if (!intoDeck.length && !backInExtra.length && !f.summons.length && !f.turned.length && !f.left.length && !f.added.length && !f.declared && !f.finished && !f.ups.length && !f.acts.length && !f.negations.length && !f.cost && !deckGrew(f) && !f.chain && !f.drew && !f.lp.mine && !f.lp.theirs && !tookMine(f) && !setByThem(f.was, f.now)) return [];
  const found = [];
  const now = f.now.mine;
  const places = [];
  for (const { c, row, index } of fieldCards(now)) places.push({ card: c, zone: row === 'm1' ? 'monsters' : 'spelltraps', index, set: !!c.set });
  (now.hand || []).forEach((c, index) => c && places.push({ card: c, zone: 'hand', index }));
  (now.graveyard || []).forEach((c, index) => c && places.push({ card: c, zone: 'graveyard', index }));
  (now.banishedZone || []).forEach((c, index) => c && !c.set && places.push({ card: c, zone: 'banished', index }));
  for (const { c, index } of intoDeck) places.push({ card: c, zone: 'deck', index });
  for (const l of backInExtra) places.push({ card: l.card, zone: 'deck', index: l.index, backInExtra: l });
  for (const p of places) {
    if (p.zone === 'graveyard' && p.card.muted) continue; // Evilswarm Obliviwisp
    if (!p.card.desc || (p.card.user && p.card.user !== me && !(p.card.exists && p.card.controlTaken)) || (p.card.negated && p.card.exists)) continue;
    // A Set monster has no effects to offer; a Set Spell or Trap can be activated from the turn after it was Set.
    if (p.set && (p.zone === 'monsters' || (p.card.setTurn != null && p.card.setTurn === f.turn) || (p.card.race !== 'Quick-Play' && !/Trap/.test(p.card.type || '')))) continue;
    for (const w of watchers(p.card)) {
      if (p.backInExtra && w.about !== 'left' && !/^this card leaves the field because of/i.test(w.m[0])) continue;
      const from = w.effect.from || [];
      // Forced Requisition: what it does when activated, and once it's face-up.
      if ((w.effect.whileSet && !p.set) || (w.effect.whileUp && p.set)) continue;
      const x = { ...p, f };
      // Where the effect is used from; a card about its own Summon or leaving is wherever that put it.
      if (w.about === 'other' && !from.includes(p.zone)) continue;
      if (w.about === 'self' && p.zone !== 'monsters' && !from.includes(p.zone) && !(/flipped face-up$/i.test(w.m[0]) && flippedByBattle(x))) continue;
      if (p.set && w.about !== 'other') continue;
      const hit = w.about === 'left' ? leftBy(w.spec, x) : w.test(w.m, x);
      if (!hit) continue;
      // Its other conditions (Infernity Force: no cards in your hand).
      if (boardNeedsProblem(w.effect, now, f.now.theirs, p.card)) continue;
      // Number 39: Utopia: negating your own attack was asked as you declared it (ownAttackStopper).
      if (f.declared && f.declared.mine && w.effect.steps.some((st) => st.do === 'negateAttack')) continue;
      // Swift Scarecrow and the like are answered from the attack's own list.
      if (f.declared && !f.declared.mine && RESPONSES[p.card.name] && w.about === 'other') continue;
      // "(except during the Damage Step)", said about cards leaving (Sylvan Sagequoia).
      if (w.effect.outsideDamage && (f.finished || !outsideDamage(x))) continue;
      const where = hit !== true && hit.host ? { battled: hit.host } : hit !== true && w.about === 'other' && hit.cards ? { gained: hit.cards } : hit !== true && w.about === 'other' && ['monsters', 'graveyard', 'banished'].includes(hit.zone) ? { battled: { side: hit.side, zone: hit.zone, index: hit.index, ...(hit.materials ? { materials: hit.materials } : {}), ...(hit.gap != null ? { gap: hit.gap } : {}), id: hit.card.id, ...uidOf(hit.card) } } : {};
      // The monster it just destroyed (Winged Sage Falcos).
      if (hit.damage) where.damage = hit.damage;
      if (hit.discarded) where.discarded = hit.discarded;
      if (hit.killed) where.battled = { side: hit.killed.side, zone: hit.killed.zone, index: hit.killed.index, id: hit.killed.card.id, ...uidOf(hit.killed.card) };
      // "the monster that destroyed it": still on the field.
      if (w.about === 'left' && hit.battle && hit.foe) { const side = hit.field && hit.field.s === 'mine' ? 'theirs' : 'mine'; const k = ((f.now[side] || {}).m1 || []).findIndex((z) => { const c = on(z); return c && sameCopy(c, hit.foe); }); if (k >= 0) where.battled = { side, zone: 'monsters', index: k, id: hit.foe.id, ...uidOf(hit.foe) }; }
      const a = f.declared && !f.declared.mine && f.declared.attacker ? { attacker: { side: 'theirs', zone: 'monsters', index: f.declared.attackerIndex, id: f.declared.attacker.id, ...uidOf(f.declared.attacker) } } : {};
      found.push({ card: p.card, effect: { ...w.effect, whenText: null, momentText: w.effect.whenText }, self: { side: 'mine', zone: p.zone, index: p.index, id: p.card.id, ...uidOf(p.card), card: p.card, ...a, ...where }, what: `can be used (${bare(w.effect.whenText)})`, ...(p.set ? { flip: true } : {}) });
    }
  }
  return found;
}
