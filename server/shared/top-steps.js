// Steps only a few cards use, carried out on the two boards (card-actions.js applyStep asks here
// first). Each gets copies of the boards it may change, and returns what applyStep returns.
//
//   mark         { pick | self, set: { key: 'turn' | { plus: n } | value } }  a mark on a card, for
//                a rule to read (Number 107's tachyonTurn, Gagaga Cowboy's cowboyTurn)
//   clearCounters  every counter off the picked monsters (Blackwing Armor Master)
//   stripMaterials every Xyz Material off the picked monsters (Neo Galaxy-Eyes Photon Dragon)
//   fieldSpell   the picked Field Spell face-up in your Field Zone (Demise of the Land)
//   placeSpell   the picked cards face-up in your Spell & Trap Zone (Destiny Board, the Crystal
//                Beasts: crystal: true, a Continuous Spell while it's there)
//   takeCard     the picked cards to your own hand, whoever owns them (Exchange)
//   magicHats    2 Spells/Traps from your Deck and 1 monster of yours, face-down and shuffled
import { sameCopy, copyKey, isIt, uidOf } from './copies.js';
import { vacant } from './blocked-zones.js';
import { isEquipCard, wrongEquipTarget } from './equip-targets.js';
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const ROW = { monsters: 'm1', spelltraps: 'st' };
const SLOTS = [1, 2, 3, 4, 5];
const empty = () => ({ card: { defenseMode: false, exists: false } });
export const TOP_STEPS = ['attachThis', 'shiftZone', 'equipHere', 'hold', 'copyCard', 'gatherEquips', 'reequip', 'mark', 'soulExchange', 'synchroLend', 'clearCounters', 'stripMaterials', 'fieldSpell', 'placeSpell', 'takeCard', 'magicHats', 'mixSets', 'swapControl', 'swapAtk'];

// Takes a picked card out of where it is; 'taken' ones (from the Deck) are already out.
function takeOut(boards, p) {
  if (p.zone === 'taken') return p.card;
  const b = boards[p.side];
  if (ROW[p.zone]) {
    const here = cardIn(b[ROW[p.zone]][p.index]);
    if (!exists(here) || !sameCopy(here, p.card)) return null;
    b[ROW[p.zone]][p.index] = empty();
    return here;
  }
  const list = b[p.zone === 'banished' ? 'banishedZone' : p.zone] || [];
  const i = list[p.index] && sameCopy(list[p.index], p.card) ? p.index : list.findIndex((c) => c && sameCopy(c, p.card));
  return i < 0 ? null : list.splice(i, 1)[0];
}

export function applyTopStep({ boards, step, picks = [], me, opponent, turn, self, leaving, boardNames, random = Math.random }) {
  const result = { toDeck: [], summoned: [], placed: [], moved: 0, full: false };
  const done = () => ({ mine: boards.mine, theirs: boards.theirs, ...result });
  const graveOf = (card, side) => boards[card.user === me ? 'mine' : card.user === opponent ? 'theirs' : side].graveyard;
  // Soul Exchange: read by the duel screen's Tribute Summon (card.soulExchange: "player:turn").
  if (step.do === 'soulExchange') step = { ...step, do: 'mark', set: { soulExchange: `${me}:${turn}` } };
  // Synchro Material: read by the duel screen's Synchro Summon (card.synchroLent: "player:turn").
  if (step.do === 'synchroLend') step = { ...step, do: 'mark', set: { synchroLent: `${me}:${turn}` } };
  if (step.do === 'mark') {
    const at = step.pick ? picks : self && ROW[self.zone] ? [{ side: self.side || 'mine', zone: self.zone, index: self.index, card: { id: self.id } }] : [];
    for (const p of at) {
      // Ancient Gear Factory: a card in the hand. Fishborg Planter: itself, in the Graveyard.
      if (p.zone === 'hand' || p.zone === 'graveyard') {
        const hand = [...(boards[p.side][p.zone] || [])], held = hand[p.index];
        if (!held || !sameCopy(held, p.card)) continue;
        hand[p.index] = { ...held, ...Object.fromEntries(Object.entries(step.set).map(([k, v]) => [k, v === 'turn' ? turn || true : v])) };
        boards[p.side][p.zone] = hand;
        result.moved++;
        continue;
      }
      const row = ROW[p.zone];
      const here = row && cardIn(boards[p.side][row][p.index]);
      if (!exists(here) || (p.card && p.card.id != null && !sameCopy(here, p.card))) continue;
      const set = {};
      for (const [k, v] of Object.entries(step.set)) set[k] = v === 'nextTurn' ? (turn || 0) + 1 : v === 'flip' ? (here[k] === 'heads' ? 'tails' : 'heads') : v === 'turn' ? turn || true : v === 'more' ? (Number(here[k]) || 0) + 1 : v === 'untilStandby' ? { turn: turn || true, who: me, phase: 'standby' } : v === 'self' ? (self ? copyKey(self.card || self) : null) : v === 'moved' ? step.movedBefore || 0 : v && typeof v === 'object' && v.plus != null ? (turn || 0) + v.plus : v;
      boards[p.side][row][p.index] = { ...here, ...set };
      result.moved++;
    }
    return done();
  }
  // Number 106: "while this card is face-up on the field, that Effect Monster's effects are negated, also it cannot change its battle position".
  if (step.do === 'hold') {
    for (const p of picks.filter((x) => x.zone === 'monsters')) {
      const here = cardIn(boards[p.side].m1[p.index]);
      if (!exists(here) || here.set || !self) continue;
      boards[p.side].m1[p.index] = { ...here, negated: true, heldBy: { id: self.id != null ? self.id : self.card && self.card.id, name: self.card ? self.card.name : 'a card' } };
      result.moved++;
    }
    return done();
  }
  // Phantom of Chaos, Neo-Spacian Dark Panther: this card has the chosen card's name and effects (and original
  // ATK: atk) until the End Phase. What it was is kept in card.copied (rules.js brings it back).
  if (step.do === 'copyCard') {
    const from = picks[0] && picks[0].card;
    // Arcana Call: onto the monster chosen before (step.with), not this card.
    if (step.ontoLast) self = step.with && step.with.side === 'mine' ? { ...step.with, zone: 'monsters' } : null;
    const row = self && ROW[self.zone];
    const here = row && cardIn(boards.mine[row][self.index]);
    if (!from || !exists(here) || !sameCopy(here, self)) return done();
    const was = here.copied || { name: here.name, desc: here.desc, turn, ...(step.stats ? { stats: { attribute: here.attribute, level: here.level, atk: here.atk, def: here.def } } : {}) };
    // Scanner: the name, Attribute, Level, ATK and DEF, not the effects; banished if it leaves meanwhile.
    if (step.stats) {
      boards.mine[row][self.index] = { ...here, copied: { ...was, turn }, name: from.name, attribute: from.attribute, level: from.level, atk: from.atk, def: from.def, banishWhenLeaves: true };
      result.moved = 1;
      return done();
    }
    boards.mine[row][self.index] = { ...here, copied: { ...was, turn, ...(step.stays ? { stays: true } : {}) }, name: from.name, desc: from.desc || '', ...(step.atk ? { originalAtk: Math.max(0, Number(from.atk) || 0) } : {}) };
    result.moved = 1;
    return done();
  }
  // Invader of the Throne, Dummy Golem: this card and the chosen monster change sides, for good.
  if (step.do === 'swapControl') {
    // Psychic Jumper: the monster chosen before (step.with) goes instead of this card.
    const p = picks[0], ownAt = step.withLast ? (step.with && step.with.side === 'mine' ? step.with.index : -1) : self && self.index, ownId = step.withLast ? step.with && step.with.card ? copyKey(step.with.card) : step.with && copyKey(step.with) : self && copyKey(self.card || self), own = step.withLast || (self && self.zone === 'monsters') ? cardIn(boards.mine.m1[ownAt]) : null;
    const foe = p && p.side === 'theirs' ? cardIn(boards.theirs.m1[p.index]) : null;
    if (!exists(own) || !isIt(own, ownId) || !exists(foe) || !sameCopy(foe, p.card)) return done();
    const over = (c, owner) => ({ ...c, user: c.user || owner, controlTaken: true, ...(step.noPosition ? { noPositionTurn: turn || true } : {}) });
    boards.mine.m1[ownAt] = over(foe, opponent);
    boards.theirs.m1[p.index] = over(own, me);
    result.moved = 1;
    return done();
  }
  // Amazoness Spellcaster: the two original ATKs change places until the end of this turn.
  if (step.do === 'swapAtk') {
    const p = picks[0], w = step.with;
    const a = p && cardIn(boards[p.side].m1[p.index]), b = w && cardIn(boards[w.side].m1[w.index]);
    if (!exists(a) || !exists(b) || !sameCopy(a, p.card) || !sameCopy(b, w)) return done();
    const orig = (c) => Math.max(0, Number(c.originalAtk != null ? c.originalAtk : c.atk) || 0);
    // As a difference for this turn, so anything else the monsters gained still counts.
    const gap = orig(b) - orig(a);
    const shifted = (c, by) => { const had = c.gainedTurn && c.gainedTurn.turn === turn ? c.gainedTurn : {}; return { ...c, gainedTurn: { turn, atk: (Number(had.atk) || 0) + by, def: Number(had.def) || 0 } }; };
    boards[p.side].m1[p.index] = shifted(a, gap);
    boards[w.side].m1[w.index] = shifted(b, -gap);
    result.moved = 2;
    return done();
  }
  // Tailor of the Fickle: an Equip Card moves to another monster.
  if (step.do === 'reequip') {
    const [equip, to] = [picks.find((p) => p.zone === 'spelltraps'), picks.find((p) => p.zone === 'monsters')];
    const here = equip && cardIn(boards[equip.side].st[equip.index]);
    if (!exists(here) || !to) return done();
    boards[equip.side].st[equip.index] = { ...here, equippedTo: { ...(boardNames ? { board: boardNames[to.side] } : { board: here.equippedTo && here.equippedTo.board }), index: to.index, id: to.card.id, ...uidOf(to.card) } };
    result.moved = 1;
    return done();
  }
  // Collected Power: every Equip Card on the field to this monster; those it isn't a correct target for are destroyed.
  if (step.do === 'gatherEquips') {
    const p = picks[0], host = p && cardIn(boards[p.side].m1[p.index]);
    if (!exists(host) || host.set || !sameCopy(host, p.card)) return done();
    const alone = SLOTS.filter((i) => exists(cardIn(boards[p.side].m1[i]))).length === 1;
    for (const side of ['mine', 'theirs']) boards[side].st.forEach((slot, i) => {
      const e = cardIn(slot);
      if (!isEquipCard(e)) return;
      result.moved++;
      if (sameCopy(e.equippedTo, host)) return;
      if (wrongEquipTarget(e, host, { sameSide: side === p.side, alone })) { boards[side].st[i] = empty(); graveOf(e, side).push(leaving(e)); return; }
      boards[side].st[i] = { ...e, equippedTo: { ...(boardNames ? { board: boardNames[p.side] } : { board: e.equippedTo.board }), index: p.index, id: host.id, ...uidOf(host) } };
    });
    return done();
  }
  // Senet Switch, Alien Infiltrator: a monster of yours to the zone beside it (step.zone), its Equip Cards with it.
  if (step.do === 'shiftZone') {
    const p = picks[0], here = p && cardIn(boards.mine.m1[p.index]);
    if (!exists(here) || !vacant(boards.mine.m1[step.zone])) return done();
    boards.mine.m1[step.zone] = here;
    boards.mine.m1[p.index] = empty();
    for (const side of ['mine', 'theirs']) boards[side].st.forEach((slot, i) => {
      const e = cardIn(slot);
      if (exists(e) && e.equippedTo && sameCopy(e.equippedTo, here) && e.equippedTo.index === p.index && (!boardNames || e.equippedTo.board === boardNames.mine)) boards[side].st[i] = { ...e, equippedTo: { ...e.equippedTo, index: step.zone } };
    });
    result.moved = 1;
    return done();
  }
  // Cyber Raider: an Equip Card on the field moves to this card.
  if (step.do === 'equipHere') {
    // Vylon Sphere (step.host): the monster this card was equipped to.
    const was = step.onto || (step.host && self && self.card && self.card.equippedTo);
    const hostSide = was && (step.onto ? [step.onto.side] : ['mine', 'theirs']).find((side) => { const h = cardIn((boards[side].m1 || [])[was.index]); return exists(h) && sameCopy(was, h); });
    if (step.host || step.onto ? !hostSide : !self || self.zone !== 'monsters') return done();
    const host = hostSide && cardIn(boards[hostSide].m1[was.index]);
    const to = host ? { ...(boardNames ? { board: boardNames[hostSide] } : {}), index: was.index, id: host.id, ...(host.uid ? { uid: host.uid } : {}) } : { ...(boardNames ? { board: boardNames.mine } : {}), index: self.index, id: self.id };
    for (const p of picks) {
      if (!ROW[p.zone]) {
        // King Artorigus: "Noble Arms" from the graveyard (Ignoble Knight: from the Deck), each to a free zone.
        const zone = SLOTS.find((i) => vacant(boards.mine.st[i]));
        if (!zone) { result.blocked = 'Your Spell & Trap Zones are full.'; break; }
        const card = takeOut(boards, p);
        if (!card) continue;
        boards.mine.st[zone] = { ...leaving(card), exists: true, set: false, user: card.user || (p.side === 'theirs' ? opponent : me), equippedTo: to };
      } else {
        const here = cardIn(boards[p.side].st[p.index]);
        if (!exists(here)) continue;
        boards[p.side].st[p.index] = { ...here, equippedTo: to };
      }
      result.moved++;
    }
    return done();
  }
  // Xyz Reborn: this card becomes a material of the monster it Summoned (step.to: its id).
  if (step.do === 'attachThis') {
    const index = boards.mine.m1.findIndex((z) => { const c = cardIn(z); return exists(c) && isIt(c, step.to); });
    const at = self && self.zone === 'spelltraps' ? cardIn(boards.mine.st[self.index]) : null;
    if (index < 0 || !exists(at)) return done();
    boards.mine.st[self.index] = empty();
    const x = cardIn(boards.mine.m1[index]);
    boards.mine.m1[index] = { ...x, xyzMaterials: [...(x.xyzMaterials || []), leaving(at)] };
    result.moved = 1;
    return done();
  }
  if (step.do === 'clearCounters' || step.do === 'stripMaterials') {
    for (const p of picks) {
      const row = ROW[p.zone];
      const here = row && cardIn(boards[p.side][row][p.index]);
      if (!exists(here)) continue;
      if (step.do === 'clearCounters') { result.moved += Number(here.counters) || 0; boards[p.side][row][p.index] = { ...here, counters: 0 }; continue; }
      for (const mat of here.xyzMaterials || []) { graveOf(mat, p.side).push(leaving(mat)); result.moved++; }
      boards[p.side][row][p.index] = { ...here, xyzMaterials: [] };
    }
    return done();
  }
  if (step.do === 'fieldSpell') {
    const p = picks[0];
    const card = p && takeOut(boards, p);
    if (!card) return done();
    const old = cardIn(boards.mine.st[6]);
    if (exists(old)) graveOf(old, 'mine').push(leaving(old));
    boards.mine.st[6] = { ...leaving(card), exists: true, set: false, user: card.user || (p.side === 'theirs' ? opponent : me) };
    result.moved = 1;
    return done();
  }
  if (step.do === 'placeSpell') {
    for (const p of picks) {
      const zone = SLOTS.find((i) => vacant(boards.mine.st[i]));
      // Already taken from the Deck (Brotherhood of the Fire Fist - Gorilla): it goes back there.
      if (!zone && p.zone === 'taken' && p.card) { result.toDeck.push({ side: 'mine', card: leaving(p.card) }); (result.replaced = result.replaced || []).push(`Your Spell & Trap Zones are full, so ${p.card.name} went back to the Deck.`); continue; }
      if (!zone) { result.blocked = 'Your Spell & Trap Zones are full.'; break; }
      const card = takeOut(boards, p);
      if (!card) continue;
      for (const mat of card.xyzMaterials || []) graveOf(mat, p.side).push(leaving(mat));
      const { xyzMaterials, ...rest } = leaving(card);
      boards.mine.st[zone] = { ...rest, exists: true, set: !!step.set, defensePosition: false, user: card.user || (p.side === 'theirs' ? opponent : me), ...(step.set && turn ? { setTurn: turn } : {}), ...(step.crystal ? { crystal: true } : {}) };
      result.moved++;
    }
    return done();
  }
  if (step.do === 'takeCard') {
    for (const p of picks) {
      const card = takeOut(boards, p);
      if (!card) continue;
      // Its owner is still the other player: it goes to their graveyard later (rules.js applyOwnerPiles).
      boards.mine.hand.push({ ...leaving(card), ...(step.set || {}), user: card.user || (p.side === 'theirs' ? opponent : me), exchanged: true });
      result.moved++;
    }
    return done();
  }
  // Shifting Shadows, Wandering Mummy: your Set monsters change places at random.
  if (step.do === 'mixSets') {
    const zones = SLOTS.filter((i) => { const c = cardIn(boards.mine.m1[i]); return exists(c) && c.set; }), cards = zones.map((i) => boards.mine.m1[i]), free = [...zones];
    for (const c of cards) { const [z] = free.splice(Math.floor(random() * free.length), 1); boards.mine.m1[z] = c; }
    result.moved = cards.length;
    return done();
  }
  if (step.do === 'magicHats') {
    const own = picks.find((p) => p.zone === 'monsters');
    const hats = picks.filter((p) => p !== own);
    const monster = own && cardIn(boards.mine.m1[own.index]);
    const free = SLOTS.filter((i) => i === (own && own.index) || !exists(cardIn(boards.mine.m1[i])));
    if (!exists(monster) || free.length < hats.length + 1) { result.blocked = 'You need 2 more free Monster Zones.'; return done(); }
    boards.mine.m1[own.index] = empty();
    const cards = [{ ...monster, set: true, defensePosition: true, ...(monster.set ? {} : { setTurn: turn }) },
      ...hats.map((p) => { const c = takeOut(boards, p); const was = { type: c.type, frameType: c.frameType, race: c.race, attribute: c.attribute, level: c.level, atk: c.atk, def: c.def };
        return { ...leaving(c), trapMonster: was, type: 'Normal Monster', frameType: 'normal', atk: 0, def: 0, exists: true, set: true, defensePosition: true, user: c.user || me, specialSummoned: true, setTurn: turn, magicHat: true }; })];
    const zones = [...free];
    for (const c of cards) { const [z] = zones.splice(Math.floor(random() * zones.length), 1); boards.mine.m1[z] = c; result.moved++; }
    return done();
  }
  return null;
}
