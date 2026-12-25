// Union monsters (X-Head Cannon's Y-Dragon Head and Z-Metal Tank, V-Tiger Jet, the Metallizing
// Parasite...): "Once per turn, you can either: Target 1 "X" you control; equip this card to that
// target, OR: Unequip it and Special Summon it." The card goes to its controller's Spell & Trap
// Zone with unionEquip and equippedTo (stats.js reads "A monster equipped with this card gains 400
// ATK/DEF"); unequipped, it comes back face-up in Attack Position.
//
// Destruction substitutes, also for Relinquished and Thousand-Eyes Restrict ("If this card would
// be destroyed by battle, destroy that equipped monster instead"): applyBattleSubstitutes puts
// back a monster destroyed by battle and sends the equip to the graveyard instead.

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const BOARDS = ['hostBoard', 'guestBoard'];
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });

const UNION = /Once per turn,(?: during your Main Phase,)?(?: if you control this (?:monster|card) on the field,)? you can (?:either: )?(?:Target 1 ([^;]+?) you control(?:, or 1 Fusion Monster you control that lists "([^"]+)" as (?:a )?Fusion Material)?; equip this card to that target|equip (?:it|this card) to (?:an? |your )?(.+?)(?: you control| on your side of the field)?(?: as an Equip (?:Spell )?Card)?),? OR:? unequip (?:the Union equipment|this card|it) (?:and|to) Special Summon (?:this card|it)(?: in (?:face-up )?Attack Position)?\./i;

// What a Union can equip to, as a filter: names in quotes, a Type, or any face-up monster.
function unionFilter(who) {
  const names = [...String(who).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  // One name: as the reader's "named" (a card, or an archetype such as "Vylon"); several: exact names.
  if (names.length === 1) return { named: names[0] };
  if (names.length) return { names };
  const type = String(who).match(/\b([A-Z][a-z]+(?:-[A-Z][a-z]+)?)(?:-Type)? monster\b/);
  if (type && !/^(?:Face|Monster)$/i.test(type[1])) return { race: type[1] };
  return {};
}

// The monster is "name", or a Fusion Monster whose materials (its first line) list "name".
export const namedOrListed = (card, name) => !!card && (card.name === name
  || (/Fusion/.test(card.type || '') && String(card.desc || '').split(/\r?\n/)[0].includes(`"${name}"`)));

export const UNION_SENTENCE = UNION;
export function isUnion(card) {
  return !!(card && /Union/.test(card.type || '') && UNION.test(String(card.desc || '').replace(/\s+/g, ' ')));
}

// The two effects, sharing one use per turn, and the sentence they come from.
export function unionEffects(card) {
  const text = String(card.desc || '').replace(/\s+/g, ' ');
  const m = text.match(UNION);
  if (!m) return null;
  // Armored Cybern: "Cyber Dragon", or a Fusion Monster that lists it as a material.
  const filter = m[2] ? { nameOrMaterial: m[2] } : unionFilter(m[1] || m[3]);
  const limit = { per: 'turn', shared: 'union', index: 0 };
  return {
    sentence: m[0],
    effects: [
      { text: m[0], from: ['monsters'], limit, note: null,
        steps: [{ do: 'unionEquip', pick: { from: ['monsters'], side: 'mine', filter: { kind: 'monster', faceUp: true, ...filter }, n: 1, all: false, upTo: false, target: true, notSelf: true } }] },
      { text: m[0], from: ['spelltraps'], limit, note: null,
        steps: [{ do: 'unionUnequip', pick: { key: 'self', self: true, from: ['spelltraps'], side: 'mine', n: 1 } }] },
    ],
  };
}

// Whether a monster may be the Union's target (the filter above).
export function unionTargetOk(target, filter) {
  if (!exists(target) || target.set) return false;
  if (filter.names && !filter.names.includes(target.name)) return false;
  if (filter.named && !String(target.name || '').includes(filter.named) && target.archetype !== filter.named) return false;
  if (filter.race && target.race !== filter.race) return false;
  if (filter.nameOrMaterial && !namedOrListed(target, filter.nameOrMaterial)) return false;
  return true;
}

// ---- destruction substitutes ----
// "If the equipped monster would be destroyed (by battle)( or card effect), destroy this card
// instead" (a Union, read from the Spell & Trap Zone).
const EQUIP_SUBSTITUTE = /(?:If|if) the (?:equipped monster|monster that this card is equipped to) (?:would be destroyed|is destroyed as a result of battle)(?: by battle)?(?: or (?:by )?card effect)?, destroy this card instead/;
// "If this card would be destroyed by battle, destroy that equipped monster instead" (Relinquished).
// Sea Lancer: "If this face-up card on the field would be destroyed, you can destroy 1 of those cards, instead"
// (in battle; an effect's destruction isn't replaced yet).
const SELF_SUBSTITUTE = /If this card would be destroyed by battle, destroy (?:that|the) equipped monster instead|If this face-up card on the field would be destroyed, you can destroy 1 of those cards,? instead/i;
export const isEquipSubstitute = (card) => EQUIP_SUBSTITUTE.test(String((card && card.desc) || ''));
export const isSelfSubstitute = (card) => SELF_SUBSTITUTE.test(String((card && card.desc) || ''));

// The equip in the Spell & Trap Zones that would be destroyed instead of this monster, or null.
function substituteFor(room, board, index, monster) {
  const ownSubstitute = isSelfSubstitute(monster);
  for (const b of BOARDS) {
    const st = (room[b] && room[b].st) || [];
    for (let i = 0; i < st.length; i++) {
      const c = cardIn(st[i]);
      if (!exists(c) || !c.equippedTo || c.equippedTo.id !== monster.id) continue;
      if (c.equippedTo.board && c.equippedTo.board !== board) continue;
      if ((ownSubstitute && c.equipMonster) || isEquipSubstitute(c)) return { board: b, index: i, card: c };
    }
  }
  return null;
}

// The server rule: an attack just resolved (duel.pendingAttack gone) and its attacker or target
// went from the Monster Zone to a graveyard while it had a substitute: it comes back to its zone
// and the substitute goes to its owner's graveyard instead.
export function applyBattleSubstitutes(previous, next) {
  const was = previous && previous.duel && previous.duel.pendingAttack;
  if (!was || !next || !next.duel || (next.duel.pendingAttack && next.duel.pendingAttack.at === was.at)) return next;
  let out = next;
  const lines = [];
  const attackerBoard = was.by === previous.host ? 'hostBoard' : 'guestBoard';
  const defenderBoard = attackerBoard === 'hostBoard' ? 'guestBoard' : 'hostBoard';
  for (const [board, index, id] of [[attackerBoard, was.attackerIndex, was.attackerId], [defenderBoard, was.targetIndex, was.targetId]]) {
    if (index == null || id == null) continue;
    const before = cardIn(((previous[board] || {}).m1 || [])[index]);
    if (!exists(before) || before.id !== id) continue;
    const now = cardIn(((out[board] || {}).m1 || [])[index]);
    if (exists(now)) continue; // still there (or another card is)
    // It went to a graveyard (not banished, not returned to the hand).
    const graveBoard = BOARDS.find((b) => ((out[b] || {}).graveyard || []).some((c) => c && c.id === id) && !((previous[b] || {}).graveyard || []).some((c) => c && c.id === id));
    if (!graveBoard) continue;
    const sub = substituteFor(previous, board, index, before);
    if (!sub) continue;
    // The substitute: still in its zone in this room?
    const subNow = cardIn(((out[sub.board] || {}).st || [])[sub.index]);
    const subGrave = BOARDS.find((b) => ((out[b] || {}).graveyard || []).some((c) => c && c.id === sub.card.id));
    if (!(exists(subNow) && subNow.id === sub.card.id) && !subGrave) continue;
    // The monster back in its zone.
    const grave = out[graveBoard].graveyard.filter((c) => !(c && c.id === id));
    out = { ...out, [graveBoard]: { ...out[graveBoard], graveyard: grave } };
    const m1 = [...out[board].m1];
    m1[index] = { ...before };
    out = { ...out, [board]: { ...out[board], m1 } };
    // The substitute to its owner's graveyard (unless it's there already).
    if (exists(subNow) && subNow.id === sub.card.id) {
      const st = [...out[sub.board].st];
      st[sub.index] = emptySlot();
      const owner = sub.card.user && sub.card.user === out.host ? 'hostBoard' : sub.card.user && sub.card.user === out.opponent ? 'guestBoard' : sub.board;
      const { equippedTo, equipMonster, unionEquip, ...rest } = subNow;
      out = { ...out, [sub.board]: { ...out[sub.board], st } };
      out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), { ...rest, exists: false, set: false, defensePosition: false }] } };
    }
    lines.push(`${sub.card.name} was destroyed instead of ${before.name}.`);
  }
  if (!lines.length) return out;
  const at = Date.now();
  return { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) } };
}

