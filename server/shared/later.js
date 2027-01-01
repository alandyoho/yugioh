// Effects that finish in a later turn, carried out by the server (applyLaterRule, run with the room
// rules in server/src/rules.js):
//   Different Dimension Capsule  "During your 2nd Standby Phase after activation, destroy this card
//                                 and add the removed card to your hand."
//   Lightforce Sword             "During your opponent's 4th Standby Phase after this card's
//                                 activation, return that card to their hand."
//   Viser Des                    "during your third Standby Phase after this effect's activation,
//                                 destroy that monster"
//   Destiny HERO - Doom Lord     "The banished monster returns to the opponent's side of the field
//                                 ... during your 2nd Standby Phase after activation."
// The effect writes duel.later entries: { user, turn, at: 'standby' | 'end' | 'battleEnd', kind, ids, source }.
// at 'battleEnd': when the Battle Phase of that turn ends (Galaxy-Eyes Photon Dragon). A step with
// thisTurn ("during the End Phase of this turn", "at the end of the Battle Phase") is for this turn.
//   kind  destroy      the cards (on the field) are destroyed
//         send         the cards (on the field) are sent to the graveyard (Discord)
//         toHand       the cards (banished, in a graveyard or on the field) go to their owner's hand
//         banish       the cards (on the field or in a graveyard) are banished
//         toField      the cards (banished) come back to their owner's field, face-up; gain: { id, atk }, the
//                      ATK one of them gains then (Galaxy-Eyes Photon Dragon)
//         revive       the cards still in their owner's graveyard are Special Summoned (doubleAtk: with twice
//                      their ATK: Number 62)
//         banishFromGY the cards still in a graveyard are banished (Sinister Serpent)
// turn is the absolute turn it happens in (laterTurn); an entry for a turn that has gone is dropped.
import { copyKey, isIt, sameCopy, sameStay } from './copies.js';
import { vacant } from './blocked-zones.js';
import { matchesFilter } from './card-actions.js';
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;

const BOARDS = ['hostBoard', 'guestBoard'];
const SLOTS = [1, 2, 3, 4, 5]; // the Monster Zones (row 0 isn't one)
const ORDINALS = { next: 1, first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5 };
export const ordinalOf = (word) => ORDINALS[String(word || 'next').toLowerCase()] || 1;

// The turn of the nth turn of `whose` ('mine' | 'theirs') after this one. Turns alternate: if it's
// my turn now (turn T), mine are T+2, T+4, ... and theirs T+1, T+3, ...
// counted: "your 3rd End Phase after activation" counts this turn's own End Phase, when it's yet to come.
export function laterTurn(duel, me, { whose = 'mine', nth = 1, counted = false } = {}) {
  const turn = Number((duel && duel.turn) || 0);
  // Vampire's Curse: "the Standby Phase of the next turn", whoever's it is.
  if (whose === 'next') return turn + 1;
  const myTurn = !!(duel && duel.turnPlayer === me);
  const first = (whose === 'mine') === myTurn ? turn + 2 : turn + 1;
  const thisOne = counted && duel && duel.phase !== 'end' && (whose === 'mine') === myTurn;
  return (thisOne ? turn : first) + 2 * (Math.max(1, nth) - 1);
}

// Bujincident: "Until your 2nd End Phase after activation, neither player can Summon monsters nor take damage":
// a lock of each kind (step.kinds), on each player, for every turn up to that one.
export function locksThroughEnd(duel, step, { me, them, source }) {
  const last = laterTurn(duel, me, { whose: 'mine', nth: step.throughEnd, counted: true });
  const out = [];
  for (let turn = Number(duel.turn) || 0; turn <= last; turn++) for (const by of [me, them]) for (const kind of step.kinds) out.push({ by, turn, kind, source, foe: true });
  return out;
}

// The duel.later entry for a 'later' step, with the cards it affects.
export function laterEntry(duel, step, { me, ids, source }) {
  const turn = step.thisTurn ? Number((duel && duel.turn) || 0) : laterTurn(duel, me, { whose: step.whose || 'mine', nth: step.nth || 1, counted: !!step.counted && step.at === 'end' });
  return { user: me, turn, at: ['end', 'battleEnd', 'battle'].includes(step.at) ? step.at : 'standby', kind: step.kind, ...(step.named ? { named: step.named } : {}), ids: (ids || []).slice(0, 12), source, ...(step.doubleAtk ? { doubleAtk: true } : {}), ...(step.toMine ? { toMine: true } : {}), ...(step.atkDamage ? { atkDamage: true } : {}), ...(step.whileSelf ? { whileSelf: true } : {}), ...(step.reviveGain ? { reviveGain: step.reviveGain } : {}), ...(step.damage ? { damage: step.damage } : {}), ...(step.banishAll ? { banishAll: true } : {}), ...(step.amount ? { amount: step.amount } : {}), ...(step.gain ? { gain: { id: step.gainId, atk: step.gain } } : {}), ...(step.allRace ? { allRace: step.allRace } : {}), ...(step.allOf ? { allOf: step.allOf } : {}), ...(step.allBut ? { allBut: step.allBut } : {}), ...(step.unlessXyz ? { unlessXyz: true } : {}) };
}

// The cards a 'later' step is about: this card, the ones just chosen, or both (withSelf).
export const laterIds = (step, card, picks) => [...(step.self || step.withSelf ? [copyKey(card)] : []), ...(step.self ? [] : (picks || []).map((p) => p && copyKey(p.card)))].filter((id) => id != null);

const off = (card) => { const { xyzMaterials, ...rest } = card; return { ...rest, exists: false, set: false, defensePosition: false }; };

// Whether this player's field has an Xyz Monster with materials that wasn't there before.
function madeXyz(previous, next, user) {
  const board = user === next.host ? 'hostBoard' : 'guestBoard';
  const xyz = (room) => ((room && room[board] && room[board].m1) || []).map(cardIn).filter((c) => c && c.exists && !c.set && /xyz/i.test(`${c.frameType || ''} ${c.type || ''}`) && (c.xyzMaterials || []).length);
  const before = xyz(previous);
  return xyz(next).some((c) => !before.some((b) => sameCopy(b, c)));
}

function wasPlayed(previous, next, name) {
  const ns = next.duel.normalSummon, old = previous && previous.duel && previous.duel.normalSummon;
  if (ns && ns.name === name && !(old && old.turn === ns.turn && old.name === ns.name && old.by === ns.by)) return true;
  const up = (room, b) => ((room && room[b] && room[b].st) || []).map(cardIn).filter((c) => c && c.exists && !c.set && c.name === name);
  return BOARDS.some((b) => up(next, b).some((c) => !up(previous, b).some((o) => sameCopy(o, c))));
}

export function applyLaterRule(previous, next) {
  const duel = next && next.duel;
  const all = duel && Array.isArray(duel.later) ? duel.later.filter(Boolean) : [];
  if (!all.length || duel.result) return next;
  // Royal Writ of Taxation: whether a card with the name it saw was Normal Summoned or activated since.
  if (all.some((x) => x.kind === 'writ' && !x.met && wasPlayed(previous, next, x.named))) return applyLaterRule(previous, { ...next, duel: { ...duel, later: all.map((x) => (x.kind === 'writ' && wasPlayed(previous, next, x.named) ? { ...x, met: true } : x)) } });
  // Message in a Bottle: nothing to pay once its player has Xyz Summoned.
  const list = all.filter((x) => !(x.unlessXyz && madeXyz(previous, next, x.user)));
  if (list.length < all.length) next = { ...next, duel: { ...duel, later: list } };
  const before = (previous && previous.duel) || {};
  const turn = Number(duel.turn) || 0;
  // Standby: once the turn is past its Draw Phase. End: when the End Phase starts, or the turn ends.
  const standbyNow = duel.phase && duel.phase !== 'draw';
  const endNow = (duel.phase === 'end' && before.phase !== 'end') || (before.turn && before.turn !== duel.turn && before.phase !== 'end');
  const endTurn = duel.phase === 'end' ? turn : before.turn;
  // Battle end: the phase moves on from the Battle Phase (or the turn ends during it).
  const battleEndNow = before.phase === 'battle' && (duel.phase !== 'battle' || before.turn !== duel.turn);
  const due = list.filter((x) => (x.at === 'end' ? endNow && x.turn === endTurn : x.at === 'battle' ? duel.phase === 'battle' && before.phase !== 'battle' && x.turn === turn : x.at === 'battleEnd' ? battleEndNow && x.turn === before.turn : standbyNow && x.turn === turn));
  const keep = list.filter((x) => !due.includes(x) && x.turn >= turn);
  if (!due.length && keep.length === list.length) return next;
  let out = next;
  const lines = [];
  const ownerOf = (card, fallback) => (card && card.user === out.host ? 'hostBoard' : card && card.user === out.opponent ? 'guestBoard' : fallback);
  // Where a card is now: { board, pile, index } (pile: m1 | st | graveyard | banishedZone | hand).
  const find = (id, entry) => {
    for (const board of BOARDS) {
      const b = out[board] || {};
      for (const pile of ['m1', 'st']) {
        const i = (b[pile] || []).findIndex((slot) => { const c = cardIn(slot); return c && c.exists && isIt(c, id) && sameStay(entry, c); });
        if (i >= 0) return { board, pile, index: i, card: cardIn(b[pile][i]) };
      }
      for (const pile of ['banishedZone', 'graveyard', 'hand']) {
        const i = (b[pile] || []).findIndex((c) => isIt(c, id));
        if (i >= 0) return { board, pile, index: i, card: b[pile][i] };
      }
    }
    return null;
  };
  const take = (at) => {
    const b = out[at.board];
    if (at.pile === 'm1' || at.pile === 'st') {
      const row = [...b[at.pile]];
      row[at.index] = { card: { defenseMode: false, exists: false } };
      const materials = (at.card.xyzMaterials || []).map(off);
      out = { ...out, [at.board]: { ...b, [at.pile]: row } };
      if (materials.length) { const o = ownerOf(at.card, at.board); out = { ...out, [o]: { ...out[o], graveyard: [...(out[o].graveyard || []), ...materials] } }; }
    } else {
      out = { ...out, [at.board]: { ...b, [at.pile]: b[at.pile].filter((_, i) => i !== at.index) } };
    }
  };
  const put = (board, pile, card) => { out = { ...out, [board]: { ...out[board], [pile]: [...(out[board][pile] || []), card] } }; };
  for (const x of due) {
    // After the Struggle: every monster that battled this turn (duel.battled).
    const fought = x.kind === 'destroyBattled' ? (before.battled && before.battled.turn === before.turn && (before.battled.uids || before.battled.ids)) || [] : null;
    // D.D. Telepon: only while the card itself (the first of them) is still banished.
    const first = x.whileSelf ? find((x.ids || [])[0], x) : null;
    const about = !x.whileSelf ? x.ids || [] : first && first.pile === 'banishedZone' ? x.ids.slice(1) : [];
    // Message in a Bottle: "you lose 4000 Life Points during the End Phase".
    if (x.kind === 'writ') {
      const hurt = (x.user === out.host) === !!x.met ? 'hostBoard' : 'guestBoard', who = hurt === 'hostBoard' ? out.host : out.opponent;
      out = { ...out, [hurt]: { ...out[hurt], lifePoints: Math.max(0, (Number(out[hurt].lifePoints) || 0) - x.amount) } };
      lines.push(`${x.source}: ${x.named} was ${x.met ? '' : 'not '}played, so ${who} took ${x.amount} damage.`);
      continue;
    }
    if (x.kind === 'loseLp') {
      const hurt = x.user === out.host ? 'hostBoard' : 'guestBoard';
      out = { ...out, [hurt]: { ...out[hurt], lifePoints: Math.max(0, (Number(out[hurt].lifePoints) || 0) - x.amount) } };
      lines.push(`${x.source}: ${x.user} lost ${x.amount} LP.`);
      continue;
    }
    // Number 63: Shamoji Soldier: "each player draws 1 card" (the server draws them: duelDecks.js settleReturns).
    if (x.kind === 'drawEach') {
      for (const b of BOARDS) out = { ...out, [b]: { ...out[b], returning: [...(out[b].returning || []), { draw: 1 }] } };
      lines.push(`${x.source}: each player drew 1 card.`);
      continue;
    }
    // Sonic Boom: "destroy all Machine-Type monsters you control".
    // Fishborg Archer: "destroy all monsters you control ... except for WATER monsters".
    // Triangle Power, Counter Gem: every such card you control by then (allOf: a filter; on the field, face-up).
    const kin = x.allOf ? (x.allOf.anySide ? BOARDS : [x.user === out.host ? 'hostBoard' : 'guestBoard']).flatMap((b) => ['m1', 'st'].flatMap((row) => (out[b] || {})[row] || [])).map(cardIn).filter((c) => c && c.exists && !c.set && matchesFilter(c, x.allOf)).map(copyKey) : x.allRace || x.allBut ? ((out[x.user === out.host ? 'hostBoard' : 'guestBoard'] || {}).m1 || []).map(cardIn).filter((c) => c && c.exists && (x.allBut ? c.set || c.attribute !== x.allBut : !c.set && c.race === x.allRace)).map(copyKey) : null;
    for (const id of fought || kin || about) {
      const at = find(id, kin ? {} : x);
      if (!at) continue;
      const owner = ownerOf(at.card, at.board);
      if ((x.kind === 'destroy' || (fought && at.pile === 'm1')) && (at.pile === 'm1' || at.pile === 'st')) {
        take(at);
        if (!at.card.isToken) put(owner, 'graveyard', { ...off(at.card), destroyedTurn: turn, ...(at.card.name === 'Seismic Shockwave' && x.source === at.card.name ? { ownDeath: turn } : {}) });
        lines.push(`${x.source}: ${at.card.name} was destroyed.`);
        // Double-Edged Sword Technique: its user takes damage equal to the destroyed monster's ATK.
        if (x.atkDamage) { const hurt = x.user === out.host ? 'hostBoard' : 'guestBoard', c = at.card, n = Math.max(0, (Number((c.setStats || {}).atk ?? c.originalAtk ?? c.atk) || 0) + (Number((c.gained || {}).atk) || 0)); out = { ...out, [hurt]: { ...out[hurt], lifePoints: Math.max(0, (Number(out[hurt].lifePoints) || 0) - n) } }; }
        // Gotterdammerung: "and if you do, banish all cards your opponent controls."
        if (x.banishAll) {
          const foe = x.user === out.host ? 'guestBoard' : 'hostBoard';
          let gone = 0;
          for (const pile of ['m1', 'st']) (out[foe][pile] || []).forEach((slot, index) => {
            const c = cardIn(slot);
            if (!c || !c.exists) return;
            take({ board: foe, pile, index, card: c });
            if (!c.isToken) put(ownerOf(c, foe), 'banishedZone', off(c));
            gone++;
          });
          if (gone) lines.push(`${x.source}: ${gone} ${gone === 1 ? 'card was' : 'cards were'} banished.`);
        }
        // Gimmick Puppet of Strings: "inflict 500 damage to your opponent for each monster destroyed".
        if (x.damage) { const hurt = x.user === out.host ? 'guestBoard' : 'hostBoard'; out = { ...out, [hurt]: { ...out[hurt], lifePoints: Math.max(0, (Number(out[hurt].lifePoints) || 0) - x.damage) } }; }
      } else if (x.kind === 'send' && (at.pile === 'm1' || at.pile === 'st')) {
        // Discord, Infected Mail: sent to the Graveyard, not destroyed.
        take(at);
        if (!at.card.isToken) put(owner, 'graveyard', off(at.card));
        lines.push(`${x.source}: ${at.card.name} was sent to the graveyard.`);
      } else if (x.kind === 'loseAtk' && at.pile === 'm1') {
        // Berserk Scales: "During the End Phase of this turn, it loses 2000 ATK" (for good).
        const m1 = [...out[at.board].m1];
        m1[at.index] = { ...at.card, gained: { ...(at.card.gained || {}), atk: (Number((at.card.gained || {}).atk) || 0) - x.amount, def: Number((at.card.gained || {}).def) || 0 } };
        out = { ...out, [at.board]: { ...out[at.board], m1 } };
        lines.push(`${x.source}: ${at.card.name} lost ${x.amount} ATK.`);
      } else if (x.kind === 'give' && at.pile === 'm1') {
        // Battle Teleportation: "give control of that monster to your opponent".
        const to = x.user === out.host ? 'guestBoard' : 'hostBoard', free = at.board === to ? null : SLOTS.find((i) => vacant((out[to].m1 || [])[i]));
        if (free == null) continue;
        const from = [...out[at.board].m1], row = [...out[to].m1];
        from[at.index] = { card: { defenseMode: false, exists: false } };
        const { controlTaken, ...kept } = at.card;
        row[free] = { ...kept, ...(ownerOf(at.card, at.board) !== to ? { controlTaken: true } : {}) };
        out = { ...out, [at.board]: { ...out[at.board], m1: from }, [to]: { ...out[to], m1: row } };
        lines.push(`${x.source}: ${to === 'hostBoard' ? out.host : out.opponent} took control of ${at.card.name}.`);
      } else if (x.kind === 'faceDown' && at.pile === 'm1' && !at.card.set) {
        // Unleash Your Power!: Set during the End Phase.
        const m1 = [...out[at.board].m1];
        m1[at.index] = { ...at.card, set: true, defensePosition: true, setTurn: turn, ...(at.card.geminiActive ? { geminiActive: false } : {}) };
        out = { ...out, [at.board]: { ...out[at.board], m1 } };
        lines.push(`${x.source}: ${at.card.name} was Set.`);
      } else if (x.kind === 'defense' && at.pile === 'm1' && !at.card.set) {
        // Search Striker.
        const m1 = [...out[at.board].m1];
        m1[at.index] = { ...at.card, defensePosition: true };
        out = { ...out, [at.board]: { ...out[at.board], m1 } };
        lines.push(`${x.source}: ${at.card.name} was changed to Defense Position.`);
      } else if (x.kind === 'faceUp' && at.pile === 'm1') {
        // Wind-Up Zenmaister: back to face-up Attack Position.
        const m1 = [...out[at.board].m1];
        m1[at.index] = { ...at.card, set: false, defensePosition: false };
        out = { ...out, [at.board]: { ...out[at.board], m1 } };
        lines.push(`${x.source}: ${at.card.name} was changed to face-up Attack Position.`);
      } else if (x.kind === 'toHand' && at.pile !== 'hand') {
        take(at);
        if (!at.card.isToken) put(owner, 'hand', off(at.card));
        lines.push(`${x.source}: ${at.card.set && at.pile === 'banishedZone' ? 'the banished card' : at.card.name} went to ${owner === 'hostBoard' ? out.host : out.opponent}'s hand.`);
      } else if ((x.kind === 'banish' && at.pile !== 'banishedZone') || (x.kind === 'banishFromGY' && at.pile === 'graveyard')) {
        take(at);
        if (!at.card.isToken) put(owner, 'banishedZone', off(at.card));
        lines.push(`${x.source}: ${at.card.name} was banished.`);
      } else if (x.kind === 'revive' && at.pile === 'graveyard') {
        const row = (out[owner] && out[owner].m1) || [];
        const free = SLOTS.find((i) => vacant(row[i]));
        if (free == null) continue;
        take(at);
        const m1 = [...out[owner].m1];
        m1[free] = { ...off(at.card), exists: true, specialSummoned: true, summonedTurn: turn, ...(x.doubleAtk ? { gained: { atk: Number(at.card.atk) || 0, def: 0 } } : x.reviveGain ? { gained: { atk: x.reviveGain.atk || 0, def: x.reviveGain.def || 0 } } : {}) };
        out = { ...out, [owner]: { ...out[owner], m1 } };
        lines.push(`${x.source}: ${at.card.name} was Special Summoned from the graveyard${x.doubleAtk ? ' with double its ATK' : ''}.`);
      } else if (x.kind === 'bujinBack') {
        // Bujincident: "Target 1 "Bujin" monster in your Graveyard; Special Summon the monster banished by this
        // effect, and if you do, attach that target to it": the newest one there; with none, nothing is targeted.
        const home = x.user === out.host ? 'hostBoard' : 'guestBoard', free = SLOTS.find((i) => vacant((out[home].m1 || [])[i]));
        const grave = out[home].graveyard || [], under = grave.map((c, i) => (c && /Monster/.test(c.type || '') && matchesFilter(c, { named: 'Bujin' }) ? i : -1)).filter((i) => i >= 0).pop();
        if (at.pile !== 'banishedZone' || free == null || under == null) continue;
        const material = grave[under];
        take(at);
        const m1 = [...out[home].m1];
        m1[free] = { ...off(at.card), exists: true, specialSummoned: true, summonedTurn: turn, xyzMaterials: [off(material)] };
        out = { ...out, [home]: { ...out[home], m1, graveyard: out[home].graveyard.filter((_, i) => i !== under) } };
        lines.push(`${x.source}: ${at.card.name} was Special Summoned with ${material.name} as its material.`);
      } else if (x.kind === 'toField' && at.pile === 'banishedZone') {
        // Memory of an Adversary: to the side of the player who used it.
        const to = x.toMine ? (x.user === out.host ? 'hostBoard' : 'guestBoard') : owner;
        const row = (out[to] && out[to].m1) || [];
        const free = SLOTS.find((i) => vacant(row[i]));
        if (free == null) continue;
        take(at);
        const m1 = [...out[to].m1];
        m1[free] = { ...at.card, exists: true, set: false, defensePosition: false, specialSummoned: !!x.toMine, ...(x.toMine ? { summonedTurn: turn, ...(to !== owner ? { controlTaken: true } : {}) } : {}), ...(x.doubleAtk ? { gained: { ...(at.card.gained || {}), atk: (Number((at.card.gained || {}).atk) || 0) + (Number(at.card.atk) || 0) } } : {}), ...(x.gain && isIt(at.card, x.gain.id) ? { gained: { ...(at.card.gained || {}), atk: (Number((at.card.gained || {}).atk) || 0) + x.gain.atk } } : {}) };
        out = { ...out, [to]: { ...out[to], m1 } };
        lines.push(`${x.source}: ${at.card.name} returned to the field.`);
      }
    }
  }
  out = { ...out, duel: { ...out.duel, later: keep } };
  if (!lines.length) return out;
  const at = Date.now();
  return { ...out, duel: { ...out.duel, log: [...((out.duel && out.duel.log) || []), ...lines.map((text) => ({ at, text }))].slice(-200) } };
}
