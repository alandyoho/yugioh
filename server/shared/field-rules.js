// Field rules: continuous cards whose text sets a rule for both players while they're face-up
// (and not negated) on the field.
//
//   oneType / oneAttribute   Rivalry of Warlords, Gozen Match: each player can only control 1 Type
//                            (Attribute) of face-up monster. Summoning another is a problem
//                            (fieldRuleProblems); a player who ends up with more than one chooses
//                            which to keep (duel.keepGroup[board] asks, duel.keepAnswer[board]
//                            answers) and the rest go to the graveyard (applyFieldRules). With no
//                            answer for a minute, the one they have most of stays.
//   setSpellsFirst           Anti-Spell Fragrance: Spells must be Set first, and can be activated
//                            from their controller's next turn after Setting.
//   secretVillage            Secret Village of the Spellcasters: if only its controller has a
//                            Spellcaster, the opponent can't activate Spells; if its controller has
//                            none, they can't.
//   summonLimit              Summon Limit: no more than 2 Summons per turn (shared/turn-locks.js
//                            duel.did counts them: the Normal Summon and the Special Summons).
//   banishMonsters / banishAll  Dimensional Fissure; Macro Cosmos, Banisher of the Radiance: a
//                            monster (any card) sent to the graveyard is banished instead.

const BOARDS = ['hostBoard', 'guestBoard'];
export const KEEP_WAIT_MS = 60000;
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const faceUp = (c) => !!(c && c.exists && !c.set);
const isMonster = (c) => /Monster/.test((c && c.type) || '');
const isSpell = (c) => /Spell/.test((c && c.type) || '');
const isToken = (c) => !!(c && (c.token || /Token/.test(c.type || '')));
const userOf = (room, board) => (board === 'hostBoard' ? room.host : room.opponent);
const boardOf = (room, user) => (user === room.host ? 'hostBoard' : user === room.opponent ? 'guestBoard' : null);

const RULES = [
  { kind: 'oneType', test: /Each player can only control 1 Type of monster/i },
  { kind: 'oneAttribute', test: /Each player can only control 1 Attribute of monster/i },
  { kind: 'setSpellsFirst', test: /Both players must Set Spell Cards before activating them, and cannot activate them until their next turn after Setting them/i },
  { kind: 'secretVillage', test: /If only you control a Spellcaster(?:-Type)? monster, your opponent cannot activate Spell Cards\. If you control no Spellcaster(?:-Type)? monsters, you cannot activate Spell Cards/i },
  { kind: 'summonLimit', test: /Neither player can Summon more than two times per turn/i },
  { kind: 'banishMonsters', test: /Any monster sent to the (?:GY|Graveyard) is (?:banished|removed from play) instead/i },
  { kind: 'banishAll', test: /any card sent to the (?:GY|Graveyard) is (?:banished|removed from play) instead/i },
];

// The rule kinds a card's text sets (empty for most cards).
export function fieldRulesOf(card) {
  const text = String((card && card.desc) || '');
  return RULES.filter((r) => r.test.test(text)).map((r) => r.kind);
}

// The field rules in force: [{ kind, card, board }] from face-up, not negated cards.
export function activeFieldRules(room) {
  const out = [];
  if (!room) return out;
  for (const board of BOARDS) {
    const b = room[board] || {};
    for (const row of ['m1', 'st']) {
      for (const slot of b[row] || []) {
        const c = cardIn(slot);
        if (!faceUp(c) || c.negated) continue;
        for (const kind of fieldRulesOf(c)) out.push({ kind, card: c, board });
      }
    }
  }
  return out;
}

const faceUpMonsters = (b) => ((b && b.m1) || []).map(cardIn).filter((c) => faceUp(c) && isMonster(c));
const groupKey = (kind, c) => (kind === 'oneType' ? c.race : c.attribute);
const groupWord = (kind) => (kind === 'oneType' ? 'Type' : 'Attribute');

// What a field rule stops this player doing, in words. action: { kind: 'normal' | 'special' |
// 'set' | 'activate', card, from? ('hand' | 'field') }.
export function fieldRuleProblems(room, user, action) {
  const out = [];
  const rules = activeFieldRules(room);
  if (!rules.length || !room || !room.duel) return out;
  const duel = room.duel;
  const mine = boardOf(room, user);
  const card = action.card || null;
  const summoning = action.kind === 'normal' || action.kind === 'special' || action.kind === 'flip';
  for (const r of rules) {
    if ((r.kind === 'oneType' || r.kind === 'oneAttribute') && summoning && card && isMonster(card) && mine) {
      const have = [...new Set(faceUpMonsters(room[mine]).filter((c) => c.id !== card.id).map((c) => groupKey(r.kind, c)).filter(Boolean))];
      const key = groupKey(r.kind, card);
      if (have.length && key && !have.includes(key)) out.push(`${r.card.name}: each player can only control 1 ${groupWord(r.kind)} of monster, and you control ${have.join(' and ')}.`);
    }
    if (r.kind === 'summonLimit' && summoning) {
      const did = (duel.did && duel.did.turn === duel.turn && duel.did[user]) || {};
      const count = (did.summoned ? 1 : 0) + (did.specials || []).length + (Number(did.flips) || 0);
      if (count >= 2) out.push(`${r.card.name}: neither player can Summon more than twice per turn.`);
    }
    if (r.kind === 'setSpellsFirst' && action.kind === 'activate' && card && isSpell(card)) {
      const from = action.from || (card.setTurn != null ? 'field' : 'hand');
      if (from === 'hand') out.push(`${r.card.name}: Spell Cards must be Set before they're activated.`);
      else if (card.setTurn != null && duel.turn < card.setTurn + 2) out.push(`${r.card.name}: a Spell Card can't be activated until your next turn after Setting it.`);
    }
    if (r.kind === 'secretVillage' && action.kind === 'activate' && card && isSpell(card) && mine) {
      const spellcasters = (board) => faceUpMonsters(room[board]).some((c) => c.race === 'Spellcaster');
      const owner = r.board;
      if (mine === owner && !spellcasters(owner)) out.push(`${r.card.name}: you control no Spellcaster, so you can't activate Spell Cards.`);
      if (mine !== owner && spellcasters(owner) && !spellcasters(mine)) out.push(`${r.card.name}: only your opponent controls a Spellcaster, so you can't activate Spell Cards.`);
    }
  }
  return out;
}

// The server rule: a player with face-up monsters of more than 1 Type (Attribute) under Rivalry
// of Warlords (Gozen Match) sends the others to the graveyard, then cards new to a graveyard
// under Dimensional Fissure or Macro Cosmos are banished instead.
export function applyFieldRules(previous, next) {
  if (!next || !next.duel || !next.hostBoard || !next.guestBoard) return next;
  const now = activeFieldRules(next);
  const before = activeFieldRules(previous);
  if (!now.length && !before.some((r) => r.kind === 'banishMonsters' || r.kind === 'banishAll')) return next;
  let out = next;
  const lines = [];
  const ownerBoard = (c, fallback) => (c.user && c.user === out.host ? 'hostBoard' : c.user && c.user === out.opponent ? 'guestBoard' : fallback);

  for (const r of now.filter((x) => x.kind === 'oneType' || x.kind === 'oneAttribute')) {
    for (const board of BOARDS) {
      const monsters = faceUpMonsters(out[board]).filter((c) => groupKey(r.kind, c));
      const groups = new Map();
      for (const c of monsters) groups.set(groupKey(r.kind, c), [...(groups.get(groupKey(r.kind, c)) || []), c]);
      const asked = (out.duel.keepGroup || {})[board];
      if (groups.size < 2) {
        if (asked) out = { ...out, duel: { ...out.duel, keepGroup: { ...out.duel.keepGroup, [board]: null }, keepAnswer: { ...(out.duel.keepAnswer || {}), [board]: null } } };
        continue;
      }
      // The player chooses which to keep (duel.keepGroup asks, duel.keepAnswer answers, on their
      // screen or the bot's). Unanswered for a minute: the group they have most of (ties: the
      // higher total ATK).
      const atk = (list) => list.reduce((s, c) => s + (Number(c.atk) || 0), 0);
      const keys = [...groups.keys()];
      const answer = (out.duel.keepAnswer || {})[board];
      const now = Date.now();
      let keep = asked && answer && keys.includes(answer) ? answer : null;
      if (!keep && asked && now - (Number(asked.at) || 0) > KEEP_WAIT_MS) keep = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || atk(b[1]) - atk(a[1]))[0][0];
      if (!keep) {
        const same = asked && asked.kind === r.kind && asked.options.length === keys.length && keys.every((k) => asked.options.includes(k));
        if (!same) out = { ...out, duel: { ...out.duel, keepGroup: { ...(out.duel.keepGroup || {}), [board]: { kind: r.kind, by: userOf(out, board), name: r.card.name, options: keys, at: now } } } };
        continue;
      }
      out = { ...out, duel: { ...out.duel, keepGroup: { ...(out.duel.keepGroup || {}), [board]: null }, keepAnswer: { ...(out.duel.keepAnswer || {}), [board]: null } } };
      const sent = [];
      const m1 = [...out[board].m1];
      m1.forEach((slot, i) => {
        const c = cardIn(slot);
        if (!faceUp(c) || !isMonster(c) || !groupKey(r.kind, c) || groupKey(r.kind, c) === keep) return;
        m1[i] = { card: { defenseMode: false, exists: false } };
        sent.push(c);
      });
      out = { ...out, [board]: { ...out[board], m1 } };
      for (const c of sent) {
        const owner = ownerBoard(c, board);
        const { xyzMaterials, equippedTo, controlTaken, controlUntil, controlBy, ...rest } = c;
        const materials = (xyzMaterials || []).map((m) => ({ ...m, exists: false, set: false, defensePosition: false }));
        out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), ...materials, { ...rest, exists: false, set: false, defensePosition: false }] } };
      }
      if (sent.length) lines.push(`${r.card.name}: ${userOf(out, board)} keeps only ${keep} monsters; ${sent.map((c) => c.name).join(', ')} went to the graveyard.`);
    }
  }

  // Banished instead: under a rule in force before or after this change (other than the card itself).
  const banishing = [...before, ...now].filter((r) => r.kind === 'banishMonsters' || r.kind === 'banishAll');
  if (banishing.length) {
    for (const board of BOARDS) {
      const was = new Set(((previous && previous[board] && previous[board].graveyard) || []).map((c) => c && c.id));
      const grave = out[board].graveyard || [];
      const keep = [];
      const gone = [];
      for (const c of grave) {
        const rule = c && !was.has(c.id) && !isToken(c) && banishing.find((r) => r.card.id !== c.id && (r.kind === 'banishAll' || isMonster(c)));
        if (rule) gone.push({ c, rule }); else keep.push(c);
      }
      if (!gone.length) continue;
      out = { ...out, [board]: { ...out[board], graveyard: keep, banishedZone: [...(out[board].banishedZone || []), ...gone.map(({ c }) => ({ ...c, exists: false, set: false, defensePosition: false }))] } };
      for (const { c, rule } of gone) lines.push(`${c.name} was banished instead of going to the graveyard (${rule.card.name}).`);
    }
  }
  if (!lines.length) return out;
  const at = Date.now();
  return { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) } };
}


// The text of a card's field rules, as printed (the coverage report uses it).
export const fieldRuleText = (card) => RULES.map((r) => (String((card && card.desc) || '').match(r.test) || [])[0]).filter(Boolean);
