// Lasting ATK/DEF changes whose size or condition is the card's own: "loses 100 ATK x its own Level"
// (Burden of the Mighty), "gains 800 ATK for each monster in your GY with its name" (Phalanx Pike),
// "While in Attack Position: ..." (the Morphtronics). stats.js currentStats asks statRuleChange for
// each face-up card on the field (and, for Phantom Beast Cross-Wing, in a graveyard).
//
// STAT_RULES[name] = { covers: [regexes of the sentences it stands for], change(ctx) -> { atk, def } | null }
//   ctx: { room, m, c, own, foe, side, isSelf, equipped, base }
//     m      the monster whose stats are being worked out (side: 'yours' if the card's controller
//            controls it, 'theirs' otherwise; base: { atk, def }, its original values)
//     c      the card whose effect it is; isSelf: they're the same card; equipped: c is equipped to m
//     own    the board of c's controller; foe: the other player's
import { sameCopy, copyKey, hasIt, isIt } from './copies.js';
import { matchesFilter, geminiWaiting } from './card-actions.js';
import { countersOf } from './counters.js';
import { currentStats } from './stats.js';

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const up = (c) => !!(c && c.exists && !c.set);
const monstersOf = (b) => ((b && b.m1) || []).map(cardIn).filter((c) => c && c.exists);
const faceUps = (...boards) => boards.flatMap(monstersOf).filter(up);
const backrow = (b) => ((b && b.st) || []).map(cardIn).filter((c) => c && c.exists);
const lp = (b) => Number(b && b.lifePoints) || 0;
const isXyz = (m) => /xyz/i.test(`${m.frameType || ''} ${m.type || ''}`);
const levelOf = (m) => (isXyz(m) ? 0 : Number(m.levelNow || m.level) || 0);
const rankOf = (m) => (isXyz(m) ? Number(m.rank != null ? m.rank : m.level) || 0 : 0);
const race = (...names) => (m) => names.includes(m.race);
const onFieldCounters = (kind, ...boards) => boards.flatMap((b) => [...monstersOf(b), ...backrow(b)]).reduce((n, c) => n + countersOf(c, kind), 0);
const both = (n) => ({ atk: n, def: n });
const atk = (n) => ({ atk: n, def: 0 });
const def = (n) => ({ atk: 0, def: n });
const named = (m, name) => matchesFilter(m, { named: name });
// "Batteryman AA"(s) you control: all in Attack Position, all in Defense Position, or mixed.
const stance = (own, name) => {
  const all = monstersOf(own).filter((c) => up(c) && c.name === name);
  return { n: all.length, attack: all.every((c) => !c.defensePosition), defense: all.every((c) => c.defensePosition) };
};
const fireOnField = { covers: [/^(?:● )?FIRE: This card gains 500 ATK\.?$/i, /^(?:\(This card is not treated as a "[^"]+" card\.\) )?This monster gets the following effect\(s\) while there is a monster\(s\) with the following Attribute\(s\) on the field:?(?: ● FIRE: This card gains 500 ATK\.?)?$/i, /^Gains the following effect\(s\) while there is a monster\(s\) with the following Attribute\(s\) on the field\.?$/i],
  change: ({ isSelf, own, foe }) => (isSelf && faceUps(own, foe).some((x) => x.attribute === 'FIRE') ? atk(500) : null) };
const insect = { covers: [/it gains ATK and DEF equal to this card's ATK and DEF\.?$/i, /^While this card is equipped to a monster, that monster gains ATK and DEF equal to this card's ATK and DEF\.?$/i],
  change: ({ equipped, c }) => (equipped ? { atk: Math.max(0, Number(c.atk) || 0), def: Math.max(0, Number(c.def) || 0) } : null) };

// The ATK of the monsters an effect equipped to this one, whoever's Spell & Trap Zone they're in.
const heldDef = (own, foe, m) => [own, foe].flatMap((b) => backrow(b)).filter((x) => x.equipMonster && x.equippedTo && sameCopy(x.equippedTo, m)).reduce((n, x) => n + Math.max(0, Number(x.def) || 0), 0);
const heldAtk = (own, foe, m) => [own, foe].flatMap((b) => backrow(b)).filter((x) => x.equipMonster && x.equippedTo && sameCopy(x.equippedTo, m)).reduce((n, x) => n + Math.max(0, Number(x.atk) || 0), 0);
export const STAT_RULES = {
  'Shadow Spell': { covers: [], change: ({ equipped }) => (equipped ? { atk: -700, def: 0 } : null) },
  // 100 more than the highest ATK among the other face-up monsters (100 when there are none).
  'The Wicked Avatar': { covers: [/^The ATK and DEF of this card are each 100 points higher than the highest face-up monster's ATK/i],
    change: ({ isSelf, base, room }) => {
      if (!isSelf || !room) return null;
      const n = 100 + Math.max(0, ...['hostBoard', 'guestBoard'].flatMap((b) => ((room[b] && room[b].m1) || []).map((z, i) => { const x = cardIn(z); return up(x) && x.name !== 'The Wicked Avatar' ? currentStats(room, b, i).atk : 0; })));
      return { atk: n - base.atk, def: n - base.def };
    } },
  'Cloudian - Nimbusman': { covers: [/^This card gains 500 ATK for each Fog Counter on the field/i], change: ({ isSelf, own, foe }) => (isSelf ? atk(500 * onFieldCounters('Fog', own, foe)) : null) },
  // Its original ATK: the Tributed monsters' together. (A monster Summoned with no Tributes has 0.)
  'Fog King': { covers: [/^The ATK of this card becomes the combined original ATK of the Tributed monsters/i, /^You can Tribute 1 monster, or no monsters, to Normal Summon/i, /^Neither player can Tribute cards/i],
    change: ({ isSelf, c, base }) => (isSelf && (c.tributes || []).length ? atk(c.tributes.reduce((n, t) => n + (Number(t.atk) || 0), 0) - base.atk) : null) },
  // Half until the End Phase of its player's next turn, then double.
  'Hourglass of Courage': { covers: [/^If this card is Normal or Flip Summoned, its original ATK and DEF are halved/i, /^After that, the original ATK and DEF are doubled/i],
    change: ({ isSelf, c, base, room }) => {
      const turn = room && room.duel && room.duel.turn;
      const since = Number(c.flipSummoned) || (!c.specialSummoned && Number(c.summonedTurn)) || null;
      if (!isSelf || !since || !turn) return null;
      return turn <= since + 2 ? { atk: Math.floor(base.atk / 2) - base.atk, def: Math.floor(base.def / 2) - base.def } : { atk: base.atk, def: base.def };
    } },
  'Cold Enchanter': { covers: [/^This card gains 300 ATK for each Ice Counter on the field/i], change: ({ isSelf, own, foe }) => (isSelf ? atk(300 * onFieldCounters('Ice', own, foe)) : null) },
  'Genex Ally Bellflame': { covers: [/^This card gains 100 ATK for each Genex Counter on the field/i], change: ({ isSelf, own, foe }) => (isSelf ? atk(100 * onFieldCounters('Genex', own, foe)) : null) },
  "Shien's Daredevil": { covers: [/^This card gains 300 ATK while it has a Bushido Counter on it/i], change: ({ isSelf, c }) => (isSelf && countersOf(c, 'Bushido') > 0 ? atk(300) : null) },
  'The Calculator': { covers: [/^The ATK of this card is the combined Levels of all face-up monsters you control x 300/i], change: ({ isSelf, own }) => (isSelf ? atk(300 * faceUps(own).reduce((n, x) => n + levelOf(x), 0)) : null) },
  'Lost Guardian': { covers: [/^The original DEF of this card equals the number of your banished Rock-Type monsters/i], change: ({ isSelf, own }) => (isSelf ? def(700 * (own.banishedZone || []).filter((x) => x && x.race === 'Rock').length) : null) },
  'Burden of the Mighty': { covers: [/loses 100 ATK x its own Level/i], change: ({ side, m }) => (side === 'theirs' ? atk(-100 * levelOf(m)) : null) },
  'Saber Vault': { covers: [/gains 100 ATK x its Level, and loses 100 DEF x its Level/i], change: ({ m }) => (named(m, 'X-Saber') ? { atk: 100 * levelOf(m), def: -100 * levelOf(m) } : null) },
  'Bound Wand': { covers: [/^It gains ATK equal to its Level x 100/i], change: ({ equipped, m }) => (equipped ? atk(100 * levelOf(m)) : null) },
  'Xyz Unit': { covers: [/^It gains ATK equal to its Rank x 200/i], change: ({ equipped, m }) => (equipped ? atk(200 * rankOf(m)) : null) },
  'Solidarity': { covers: [/^If you have only 1 original Type of monster in your Graveyard/i], change: ({ side, m, own }) => {
    const races = new Set((own.graveyard || []).filter((x) => x && /Monster/.test(x.type || '')).map((x) => x.race));
    return side === 'yours' && races.size === 1 && races.has(m.race) ? atk(800) : null;
  } },
  // During its player's own turn.
  'Double Tool C&D': { covers: [/^(?:While equipped: )?(?:● )?During your turn: It gains 1000 ATK/i], change: ({ room, equipped, c, own }) => (equipped && room.duel && room.duel.turnPlayer === (own === room.hostBoard ? room.host : room.opponent) && !c.negated ? atk(1000) : null) },
  'Magnum Shield': { covers: [/^Apply this effect, depending on its battle position/i, /Attack Position: It gains ATK equal to its original DEF/i, /Defense Position: It gains DEF equal to its original ATK/i],
    change: ({ equipped, m, base }) => (!equipped ? null : m.defensePosition ? def(base.atk) : atk(base.def)) },
  'Chthonian Alliance': { covers: [/gains 800 ATK for each other face-up monster on the field that has the same name/i], change: ({ equipped, m, own, foe }) => (equipped ? atk(800 * Math.max(0, faceUps(own, foe).filter((x) => x.name === m.name).length - 1)) : null) },
  'Phalanx Pike': { covers: [/gains 900 ATK for each card in either Graveyard that has the same name/i], change: ({ equipped, m, own, foe }) => (equipped ? atk(900 * [own, foe].flatMap((b) => b.graveyard || []).filter((x) => x && x.name === m.name).length) : null) },
  'Psychic Sword': { covers: [/^While your LP is lower than your opponent's, the equipped monster gains ATK equal to the difference/i], change: ({ equipped, own, foe }) => (equipped && lp(own) < lp(foe) ? atk(Math.min(2000, lp(foe) - lp(own))) : null) },
  'Unstable Evolution': { covers: [/^While your LP is (?:lower than your opponent's|higher), the equipped monster's original ATK becomes \d+/i],
    change: ({ equipped, own, foe, base }) => (!equipped || lp(own) === lp(foe) ? null : atk((lp(own) < lp(foe) ? 2400 : 1000) - base.atk)) },
  'Aqua Chorus': { covers: [/^If there are monsters with the same name on the field, increase the ATK and DEF of all of those monsters/i], change: ({ m, own, foe }) => (faceUps(own, foe).filter((x) => x.name === m.name).length > 1 ? both(500) : null) },
  'Genex Ally Powercell': { covers: [/^Other face-up monsters you control with the same Attribute as this card gain 500 ATK/i], change: ({ side, isSelf, m, c }) => (side === 'yours' && !isSelf && m.attribute === c.attribute ? atk(500) : null) },
  'Phantom Beast Cross-Wing': { fromGrave: true, covers: [/^While this card is in the Graveyard, "Gazelle the King of Mythical Beasts" and all "Phantom Beast" monsters on the field gain 300 ATK/i],
    change: ({ m }) => (m.name === 'Gazelle the King of Mythical Beasts' || named(m, 'Phantom Beast') ? atk(300) : null) },
  'The Calibrator': { covers: [/gains ATK equal to the combined Ranks of all face-up Xyz Monsters your opponent controls x 300/i], change: ({ isSelf, foe }) => (isSelf ? atk(300 * faceUps(foe).reduce((n, x) => n + rankOf(x), 0)) : null) },
  'Empress of Prophecy': { covers: [/^This card gains 300 ATK for each Xyz Material attached to a monster you control/i], change: ({ isSelf, own }) => (isSelf ? atk(300 * faceUps(own).reduce((n, x) => n + (x.xyzMaterials || []).length, 0)) : null) },
  'Jester Lord': { covers: [/^While this card is the only monster on the field, it gains 1000 ATK for each card in the Spell & Trap Card Zones/i], change: ({ isSelf, own, foe }) => (isSelf && [own, foe].flatMap(monstersOf).length === 1 ? atk(1000 * [own, foe].flatMap((b) => [1, 2, 3, 4, 5].map((i) => cardIn((b.st || [])[i]))).filter((x) => x && x.exists).length) : null) },
  'Theban Nightmare': { covers: [/^Gains 1500 ATK while you have no cards in your hand nor in your Spell & Trap Zones/i], change: ({ isSelf, own }) => (isSelf && !(own.hand || []).length && ![1, 2, 3, 4, 5].some((i) => { const x = cardIn((own.st || [])[i]); return x && x.exists; }) ? atk(1500) : null) },
  'Blade Knight': { covers: [/^Gains 400 ATK while you have 1 or less cards? in your hand/i], change: ({ isSelf, own }) => (isSelf && (own.hand || []).length <= 1 ? atk(400) : null) },
  'Atlantean Attack Squad': { covers: [/^This card gains 800 ATK while you control a face-up Fish, Sea Serpent, or Aqua-Type monster other than this card/i],
    change: ({ isSelf, own, m }) => { const fit = faceUps(own).filter(race('Fish', 'Sea Serpent', 'Aqua')).length - (['Fish', 'Sea Serpent', 'Aqua'].includes(m.race) ? 1 : 0); return isSelf && fit > 0 ? atk(800) : null; } },
  'Token Stampede': { covers: [/^All Tokens in Attack Position gain 1000 ATK/i], change: ({ m }) => ((m.isToken || /token/i.test(m.type || '')) && !m.defensePosition ? atk(1000) : null) },
  'Closed Forest': { covers: [/^All Beast-Type monsters you control gain 100 ATK for each monster in your Graveyard/i], change: ({ side, m, own }) => (side === 'yours' && m.race === 'Beast' ? atk(100 * (own.graveyard || []).filter((x) => x && /Monster/.test(x.type || '')).length) : null) },
  'Wetlands': { covers: [/^All Aqua-Type\/WATER\/Level 2 or lower monsters gain 1200 ATK/i], change: ({ m }) => (m.race === 'Aqua' && m.attribute === 'WATER' && levelOf(m) > 0 && levelOf(m) <= 2 ? atk(1200) : null) },
  'Wave-Motion Inferno': { covers: [/^While you have no cards in your hand, face-up "Infernity" monsters you control gain 400 ATK and DEF/i], change: ({ side, m, own }) => (side === 'yours' && !(own.hand || []).length && named(m, 'Infernity') ? both(400) : null) },
  'Morphtronic Radion': { covers: [/^(?:● )?While in (?:Attack|Defense) Position: "Morphtronic" monsters you control gain \d+ (?:ATK|DEF)/i], change: ({ side, m, c }) => (side === 'yours' && named(m, 'Morphtronic') ? (c.defensePosition ? def(1000) : atk(800)) : null) },
  'Morphtronic Videon': { covers: [/^(?:● )?While in (?:Attack|Defense) Position: This card gains 800 (?:ATK|DEF) for each Equip Card equipped to it/i],
    change: ({ isSelf, m, own, foe }) => { const n = [own, foe].flatMap(backrow).filter((x) => !x.set && x.equippedTo && sameCopy(x.equippedTo, m)).length; return isSelf && n ? (m.defensePosition ? def(800 * n) : atk(800 * n)) : null; } },
  'Morphtronic Clocken': { covers: [/^(?:● )?While in Attack Position: This card gains 500 ATK for each Morph Counter on it/i], change: ({ isSelf, m }) => (isSelf && !m.defensePosition ? atk(500 * (Number(m.counters) || 0)) : null) },
  'Element Dragon': fireOnField,
  'Element Saurus': fireOnField,
  'Element Valkyrie': fireOnField,
  'Batteryman AA': { covers: [/^If all "Batteryman AA"\(?s?\)? you control are in (?:Attack|Defense) Position, this card gains 1000 (?:ATK|DEF) for each/i], change: ({ isSelf, own }) => { const s = stance(own, 'Batteryman AA'); return !isSelf ? null : s.attack ? atk(1000 * s.n) : s.defense ? def(1000 * s.n) : null; } },
  'Batteryman C': { covers: [/^If all "Batteryman C"\(?s?\)? you control are in (?:Attack|Defense) Position, all Machine-Type monsters you control gain 500 (?:ATK|DEF) for each/i], change: ({ side, m, own }) => { const s = stance(own, 'Batteryman C'); return side !== 'yours' || m.race !== 'Machine' ? null : s.attack ? atk(500 * s.n) : s.defense ? def(500 * s.n) : null; } },
  'Abyss Dweller': { covers: [/^While this card has a material attached that was originally WATER, all WATER monsters you control gain 500 ATK/i], change: ({ side, m, c }) => (side === 'yours' && m.attribute === 'WATER' && (c.xyzMaterials || []).some((x) => x && x.attribute === 'WATER') ? atk(500) : null) },
  // The Neos Fusions name Neos in their materials line, the first line of their text.
  'Neo Space': { covers: [/^"Elemental HERO Neos" and all Fusion Monsters that specifically list "Elemental HERO Neos" as a Fusion Material gain 500 ATK/i], change: ({ m }) => (m.name === 'Elemental HERO Neos' || (/fusion/i.test(m.frameType || '') && /"Elemental HERO Neos"/.test(String(m.desc || '').split(/\r?\n/)[0])) ? atk(500) : null) },
  'Dragon Mastery': { covers: [/^Each monster you control that is equipped with a "Dragunity" monster\(?s?\)? gains 500 ATK/i], change: ({ side, m, own, foe }) => (side === 'yours' && [own, foe].flatMap(backrow).some((x) => !x.set && x.equippedTo && sameCopy(x.equippedTo, m) && named(x, 'Dragunity') && /Monster/.test(x.type || '')) ? atk(500) : null) },
  'Inzektor Earwig': insect,
  'Inzektor Hornet': insect,
  'Inzektor Ladybug': insect,
  'Inzektor Ant': insect,
  'Inzektor Firefly': insect,
  'Arsenal Bug': { covers: [/^If you control no other Insect-Type monsters, this card's ATK and DEF become 1000/i], change: ({ isSelf, own, m, base }) => (isSelf && !faceUps(own).some((x) => x.race === 'Insect' && !sameCopy(x, m)) && faceUps(own).filter((x) => x.name === m.name).length < 2 ? { atk: 1000 - base.atk, def: 1000 - base.def } : null) },
  'Harpie\'s Pet Baby Dragon': { covers: [/^(?:● )?2 or more: Double the original ATK and DEF of this card/i], change: ({ isSelf, own, m, base }) => (isSelf && faceUps(own).filter((x) => x.name !== m.name && named(x, 'Harpie')).length >= 2 ? { ...base } : null) },
  'Dark Hunter': { covers: [/^(?:● )?1 or fewer: This card loses 400 ATK/i, /^(?:● )?2 to 4: This card gains 400 ATK/i], change: ({ isSelf, own }) => { const n = (own.graveyard || []).filter((x) => x && x.attribute === 'DARK' && /Monster/.test(x.type || '')).length; return !isSelf || n > 4 ? null : atk(n <= 1 ? -400 : 400); } },
  'Cyclon Laser': { covers: [/^Increase the ATK of "Gradius" by 300 points/i], change: ({ equipped }) => (equipped ? atk(300) : null) },
  'Darkworld Shackles': { covers: [/^The equipped monster cannot attack, also its ATK and DEF become 100\.?$/i], change: ({ equipped, base }) => (equipped ? { atk: 100 - base.atk, def: 100 - base.def } : null) },
  'Pestilence': { covers: [/^Its ATK becomes 0\.?$/i], change: ({ equipped, base }) => (equipped ? atk(-base.atk) : null) },
  'Morphtronic Engine': { covers: [/^Its ATK becomes double its original ATK\.?$/i], change: ({ equipped, base }) => (equipped ? atk(base.atk) : null) },
};

const lightsworn = { covers: [/^This card gains 300 ATK(?: and DEF)? for each "Lightsworn" monster with a different name in your Graveyard/i],
  change: ({ isSelf, own, c }) => { const n = new Set((own.graveyard || []).filter((x) => x && /Monster/.test(x.type || '') && named(x, 'Lightsworn')).map((x) => x.name)).size; return isSelf ? (/ATK and DEF/.test(c.desc || '') ? both(300 * n) : atk(300 * n)) : null; } };
const hasUp = (name, ...boards) => boards.some((b) => [...monstersOf(b), ...backrow(b)].some((x) => up(x) && x.name === name));
const sanctuary = (re) => ({ covers: [re], change: ({ isSelf, own, foe }) => (isSelf && lp(own) > lp(foe) && hasUp('The Sanctuary in the Sky', own, foe) ? both(lp(own) - lp(foe)) : null) });
Object.assign(STAT_RULES, {
  'Legendary Six Samurai - Kageki': { covers: [/^While you control a "Six Samurai" monster with a different name, this card gains 1500 ATK/i], change: ({ isSelf, own, m }) => (isSelf && faceUps(own).some((x) => x.name !== m.name && named(x, 'Six Samurai')) ? atk(1500) : null) },
  'Legendary Six Samurai - Enishi': { covers: [/^While you control 2 or more face-up "Six Samurai" monsters except "Legendary Six Samurai - Enishi", this card gains 500 ATK and DEF/i], change: ({ isSelf, own, m }) => (isSelf && faceUps(own).filter((x) => x.name !== m.name && named(x, 'Six Samurai')).length >= 2 ? both(500) : null) },
  'Ancient Sacred Wyvern': { covers: [/^While your LP is (?:higher|lower) than your opponent's, this card (?:gains|loses) ATK equal to the difference/i], change: ({ isSelf, own, foe }) => (isSelf ? atk(lp(own) - lp(foe)) : null) },
  'Boar Soldier': { covers: [/^If your opponent controls 1 or more monsters, decrease the ATK of this card by 1000 points/i], change: ({ isSelf, foe }) => (isSelf && monstersOf(foe).length ? atk(-1000) : null) },
  'The Rock Spirit': { covers: [/^Increase the ATK of this monster by 300 points during your opponent's Battle Phase/i], change: ({ isSelf, room, c }) => (isSelf && room.duel && room.duel.phase === 'battle' && c.user && room.duel.turnPlayer !== c.user ? atk(300) : null) },
  'Madolche Puddingcess': { covers: [/^While you have no monsters in your Graveyard, this card gains 800 ATK and DEF/i], change: ({ isSelf, own }) => (isSelf && !(own.graveyard || []).some((x) => x && /Monster/.test(x.type || '')) ? both(800) : null) },
  'Gragonith, Lightsworn Dragon': lightsworn,
  'Shire, Lightsworn Spirit': lightsworn,
  'The Agent of Force - Mars': sanctuary(/^While you control a face-up "The Sanctuary in the Sky" and your Life Points are higher/i),
  'Neo-Parshath, the Sky Paladin': sanctuary(/^While "The Sanctuary in the Sky" is on the field and your LP is higher than your opponent's/i),
  'Stronghold the Moving Fortress': { covers: [/^While you control "Green Gadget", "Red Gadget", and "Yellow Gadget", this card gains 3000 ATK/i, /^\(This card is also still a Trap\.\) While you control "Green Gadget"/i], change: ({ isSelf, own }) => (isSelf && ['Green Gadget', 'Red Gadget', 'Yellow Gadget'].every((n) => hasUp(n, own)) ? atk(3000) : null) },
  'Photon Sabre Tiger': { covers: [/^If you do not control another "Photon Sabre Tiger", this card loses 800 ATK/i], change: ({ isSelf, own, m }) => (isSelf && faceUps(own).filter((x) => x.name === m.name).length < 2 ? atk(-800) : null) },
  'Stoic Challenge': { covers: [/^It gains 600 ATK for each Xyz Material attached to a monster you control/i], change: ({ equipped, own }) => (equipped ? atk(600 * faceUps(own).reduce((n, x) => n + (x.xyzMaterials || []).length, 0)) : null) },
  'Bujin Regalia - The Jewel': { covers: [/^It gains 300 ATK for each Xyz Material attached to it/i], change: ({ equipped, m }) => (equipped ? atk(300 * (m.xyzMaterials || []).length) : null) },
  'Cocoon of Evolution': { covers: [/^While equipped by this effect, the original ATK\/DEF of that "Petit Moth" becomes the ATK\/DEF of "Cocoon of Evolution"/i], change: ({ equipped, c, base }) => (equipped ? { atk: (Number(c.atk) || 0) - base.atk, def: (Number(c.def) || 0) - base.def } : null) },
  'Inzektor Giga-Mantis': { covers: [/^While this card is equipped to a monster, that monster's original ATK becomes 2400/i], change: ({ equipped, base }) => (equipped ? atk(2400 - base.atk) : null) },
  'Inzektor Giga-Weevil': { covers: [/^While this card is equipped to a monster, that monster's original DEF becomes 2600/i], change: ({ equipped, base }) => (equipped ? def(2600 - base.def) : null) },
  'Inzektor Giga-Cricket': { covers: [/^While this card is equipped to a monster, that monster's original ATK becomes/i], change: ({ equipped, base, c }) => { const n = String(c.desc || '').match(/original ATK becomes (\d+)/); return equipped && n ? atk(Number(n[1]) - base.atk) : null; } },
  // Its materials' ATK, remembered when it was Fusion Summoned (card.materialsUsed).
  'Miniaturize': { covers: [/also it loses 1000 ATK\.?$/i], change: ({ equipped }) => (equipped ? atk(-1000) : null) },
  'Evil HERO Dark Gaia': { covers: [/^The original ATK of this card is equal to the combined original ATK of the Fusion Material Monsters used to Fusion Summon it/i], change: ({ isSelf, c, base }) => (isSelf && Array.isArray(c.materialsUsed) ? atk(c.materialsUsed.reduce((n, x) => n + Math.max(0, Number(x && x.atk) || 0), 0) - base.atk) : null) },
  'Destiny HERO - Dreadmaster': { covers: [/^The ATK\/DEF of this card are equal to the combined original ATK of all other "Destiny HERO" monsters you control/i], change: ({ isSelf, own, m }) => (isSelf ? both(faceUps(own).filter((x) => x !== m && named(x, 'Destiny HERO')).reduce((n, x) => n + Math.max(0, Number(x.originalAtk ?? x.atk) || 0), 0)) : null) },
});

const others = (n) => (m) => (m.castleStandbys ? Number(m.castleStandbys) : 0) * n;
Object.assign(STAT_RULES, {
  'King of the Skull Servants': { covers: [/^The original ATK of this card is the combined number of "King of the Skull Servants" and "Skull Servant" in your (?:GY|Graveyard) x 1000/i],
    change: ({ isSelf, own, base }) => (isSelf ? atk(1000 * (own.graveyard || []).filter((x) => x && matchesFilter({ ...x, inGrave: true }, { names: ['King of the Skull Servants', 'Skull Servant'] })).length - base.atk) : null) },
  'Chimeratech Overdragon': { covers: [/^The original ATK\/DEF of this card each become equal to the number of Fusion Materials used for its Fusion Summon x 800/i],
    change: ({ isSelf, c, base }) => (isSelf && Array.isArray(c.materialsUsed) ? { atk: 800 * c.materialsUsed.length - base.atk, def: 800 * c.materialsUsed.length - base.def } : null) },
  // Applied after every other change (stats.js).
  'The Wicked Dreadroot': { covers: [/^Halve the ATK and DEF of all monsters on the field, except this card/i], change: ({ isSelf, now }) => (isSelf ? null : { atk: -Math.floor(now.atk / 2), def: -Math.floor(now.def / 2) }) },
  'Mirror Wall': { covers: [/^Each of your opponent's monsters that conducted an attack while this card was face-up/i], change: ({ side, m, c, now }) => (side === 'theirs' && hasIt(m.mirrorWalls, c) ? atk(-Math.floor(now.atk / 2)) : null) },
  'Castle of Dark Illusions': { covers: [/^FLIP: All Zombie-Type monsters gain 200 ATK and DEF/i], change: ({ m, c }) => (c.flippedTurn != null && m.race === 'Zombie' ? both(200 + others(200)(c)) : null) },
  'Pumpking the King of Ghosts': { covers: [/^Gains 100 ATK\/DEF while "Castle of Dark Illusions" is on the field/i], change: ({ isSelf, c, own, foe }) => (isSelf && hasUp('Castle of Dark Illusions', own, foe) ? both(100 + others(100)(c)) : null) },
  '7 Completed': { covers: [/^It gains 700 ATK or DEF, depending on the choice/i], change: ({ equipped, c }) => (equipped ? (c.statChoice === 'def' ? def(700) : atk(700)) : null) },
});

Object.assign(STAT_RULES, {
  'Ojama Country': { covers: [/^While you control a face-up "Ojama" monster, switch the original ATK and DEF of all monsters on the field/i, /^\("Ojama" can include/i],
    change: ({ own, base }) => (faceUps(own).some((x) => /Ojama/.test(x.name || '')) ? { atk: base.def - base.atk, def: base.atk - base.def } : null) },
  'Germ Infection': { covers: [], change: ({ equipped, m, c }) => (equipped && m.race !== 'Machine' ? atk(-300 * (Number(c.germTurns) || 0)) : null) },
  'Blue-Eyes Shining Dragon': { covers: [/^Gains 300 ATK for each Dragon monster in your (?:GY|Graveyard)/i], change: ({ isSelf, own }) => (isSelf ? atk(300 * (own.graveyard || []).filter((x) => x && x.race === 'Dragon' && /Monster/.test(x.type || '')).length) : null) },
  'Elemental HERO Electrum': { covers: [/^This card gains 300 ATK for each monster your opponent controls that shares an Attribute/i], change: ({ isSelf, foe }) => (isSelf ? atk(300 * faceUps(foe).filter((x) => ['LIGHT', 'WIND', 'WATER', 'FIRE', 'EARTH'].includes(x.attribute)).length) : null) },
  'Koitsu': { covers: [/^While equipped to a monster by this card's effect, increase the ATK/i], change: ({ equipped }) => (equipped ? atk(3000) : null) },
  'Pitch-Dark Dragon': { covers: [/^While equipped to a monster by this card's effect, increase the ATK/i], change: ({ equipped }) => (equipped ? both(400) : null) },
  'Kiryu': { covers: [/^While equipped to a monster by this card's effect, increase the ATK/i], change: ({ equipped }) => (equipped ? both(900) : null) },
  'Dragonic Attack': { covers: [/^The equipped monster is treated as Dragon-Type and increases/i], change: ({ equipped }) => (equipped ? both(500) : null) },
  'Winged Kuriboh LV9': { covers: [/^The ATK\/DEF of this card are each equal to the number of Spells in your opponent's/i], change: ({ isSelf, foe }) => (isSelf ? both(500 * (foe.graveyard || []).filter((x) => x && /Spell/.test(x.type || '')).length) : null) },
  'Worm Zero': { covers: [/^For each Fusion Material Monster with a different name used to Fusion Summon this card, it gains 500 ATK/i], change: ({ isSelf, m }) => (isSelf ? atk(500 * new Set((m.materialsUsed || []).map((x) => x && x.name).filter(Boolean)).size) : null) },
  'Number C6: Chronomaly Chaos Atlandis': { covers: [], change: ({ isSelf, own, m }) => (isSelf ? atk(1000 * backrow(own).filter((x) => x.equipMonster && x.equippedTo && sameCopy(x.equippedTo, m)).length) : null) },
  'Sword Hunter': { covers: [/^(?:● )?The equipped monster gains 200 ATK/i], change: ({ isSelf, own, m }) => (isSelf ? atk(200 * backrow(own).filter((x) => x.equipMonster && x.equippedTo && sameCopy(x.equippedTo, m)).length) : null) },
  'Number 6: Chronomaly Atlandis': { covers: [/^This card gains ATK equal to half the ATK of that equipped monster/i],
    change: ({ isSelf, own, foe, m }) => (isSelf ? atk(Math.floor(heldAtk(own, foe, m) / 2)) : null) },
  'Train Connection': { covers: [/^The equipped monster's ATK becomes double its original ATK/i], change: ({ equipped, m }) => (equipped ? atk(Math.max(0, Number(m.atk) || 0)) : null) },
  'Infernal Incinerator': { covers: [/^This card gains 200 ATK for each monster your opponent controls/i, /^This card loses 500 ATK for each other monster you control/i],
    change: ({ isSelf, own, foe }) => (isSelf ? atk(200 * monstersOf(foe).length - 500 * (monstersOf(own).length - 1)) : null) },
  // Victory Viper XX03's Token: the same as the Viper it came from.
  'Option Token': { covers: [], change: ({ room, isSelf, m }) => { if (!isSelf || m.optionOf == null) return null; for (const b of ['hostBoard', 'guestBoard']) { const i = ((room[b] && room[b].m1) || []).findIndex((z) => { const c = cardIn(z); return up(c) && isIt(c, m.optionOf); }); if (i >= 0) { const g = currentStats(room, b, i); return { atk: g.atk, def: g.def }; } } return null; } },
  "Gradius' Option": { covers: [/^The ATK and DEF of this card becomes the same as/i], change: ({ room, isSelf, m }) => { if (!isSelf || m.optionOf == null) return null; for (const b of ['hostBoard', 'guestBoard']) { const i = ((room[b] && room[b].m1) || []).findIndex((z) => { const c = cardIn(z); return up(c) && c.name === 'Gradius' && isIt(c, m.optionOf); }); if (i >= 0) { const g = currentStats(room, b, i); return { atk: g.atk - Math.max(0, Number(m.atk) || 0), def: g.def - Math.max(0, Number(m.def) || 0) }; } } return null; } },
  'Zubaba General': { covers: [/^This card gains ATK equal to the combined ATK of the monsters equipped to it by this effect/i], change: ({ isSelf, own, foe, m }) => (isSelf ? atk(heldAtk(own, foe, m)) : null) },
  'Meklord Emperor Granel': { covers: [/^This card gains ATK and DEF equal to half your LP/i, /^This card gains ATK equal to the combined ATK of the monsters equipped to it by this effect/i],
    change: ({ isSelf, own, foe, m }) => (isSelf ? { atk: Math.floor(lp(own) / 2) + heldAtk(own, foe, m), def: Math.floor(lp(own) / 2) } : null) },
  'Iron Chain Snake': { covers: [/^That monster loses 800 ATK and DEF/i], change: ({ equipped }) => (equipped ? both(-800) : null) },
  'At One With the Sword': { covers: [/^It gains 800 ATK/i], change: ({ equipped }) => (equipped ? atk(800) : null) },
  'Super Crashbug': { covers: [/^Switch the ATK and DEF of all face-up Attack Position monsters on the field/i], change: ({ m, base }) => (m.set || m.defensePosition ? null : { atk: base.def - base.atk, def: base.atk - base.def }) },
  'The Atmosphere': { covers: [/This card gains ATK and DEF equal to the ATK and DEF of that equipped monster/i],
    change: ({ isSelf, own, foe, m }) => (isSelf ? { atk: heldAtk(own, foe, m), def: heldDef(own, foe, m) } : null) },
  'Meklord Emperor Skiel': { covers: [/^This card gains ATK equal to the combined ATK of the monsters equipped to it by this effect/i], change: ({ isSelf, own, foe, m }) => (isSelf ? atk(heldAtk(own, foe, m)) : null) },
  'Meklord Astro Mekanikle': { covers: [/^This card gains ATK equal to the combined ATK of the monsters equipped to it by this effect/i], change: ({ isSelf, own, foe, m }) => (isSelf ? atk(heldAtk(own, foe, m)) : null) },
  'Meklord Emperor Wisel': { covers: [/^This card gains ATK equal to the combined ATK of the monsters equipped to it by this effect/i], change: ({ isSelf, own, foe, m }) => (isSelf ? atk(heldAtk(own, foe, m)) : null) },
  'Transforming Sphere': { covers: [/^This card gains the ATK of the equipped monster/i, /^\(You can only equip 1 monster at a time/i], change: ({ isSelf, own, foe, m }) => (isSelf ? atk(heldAtk(own, foe, m)) : null) },
  'Vampire Vamp': { covers: [/^This card gains ATK equal to the combined original ATK of the monsters equipped to it by this effect/i],
    change: ({ isSelf, own, m }) => (isSelf ? atk(backrow(own).filter((x) => x.equipMonster && x.equippedTo && sameCopy(x.equippedTo, m)).reduce((n, x) => n + Math.max(0, Number(x.atk) || 0), 0)) : null) },
});

// The monsters Tributed for its Tribute Summon (Gadjiltron Chimera, Voltech Dragon).
const tributed = (c, name) => !!c.tributeSummoned && (c.tributes || []).some((t) => t && t.name === name);
Object.assign(STAT_RULES, {
  'Hazy Flame Basiltrice': { covers: [/^(?:● )?3 or more: This card gains 200 ATK and DEF for each/i, /^This card gains effects based on the number of/i], change: ({ isSelf, m }) => { const n = (m.xyzMaterials || []).length; return isSelf && n >= 3 ? both(200 * n) : null; } },
  'Iron Chain Coil': { covers: [], change: ({ m, c }) => (m.coilBy != null && isIt(c, m.coilBy) ? both(300 * (Number(m.coilTimes) || 1)) : null) },
  'Power Supplier': { covers: [/^\(?A monster cannot gain more than 400 ATK/i], change: ({ m, c, side }) => (side === 'yours' && m.supplyBy != null && isIt(c, m.supplyBy) ? atk(400) : null) },
  'Overdoom Line': { covers: [], change: ({ m, c }) => (m.overdoomBy != null && isIt(c, m.overdoomBy) ? atk(1000) : null) },
  'Mermaid Archer': { covers: [/While equipped with a monster by this effect, this card gains 800 ATK/i, /^\(You can only equip 1 monster at a time/i], change: ({ isSelf, own, m }) => (isSelf && backrow(own).some((x) => x.equipMonster && x.equippedTo && sameCopy(x.equippedTo, m)) ? atk(800) : null) },
  'Venom Swamp': { covers: [/^Monsters lose 500 ATK for each Venom Counter on them/i], change: ({ m }) => (m.name === 'Vennominon the King of Poisonous Snakes' && !m.negated ? null : atk(-500 * countersOf(m, 'Venom'))) },
  'Pumprincess the Princess of Ghosts': { covers: [/^All monsters your opponent controls lose 100 ATK and DEF for each Pumpkin Counter/i], change: ({ c, side }) => (side === 'theirs' ? both(-100 * countersOf(c, 'Pumpkin')) : null) },
  'Cyber Blader': { covers: [/^While your opponent controls only 2 monsters, double this card's ATK/i], change: ({ isSelf, foe, base, m }) => (isSelf && monstersOf(foe).length === 2 ? atk(Number((base || {}).atk ?? m.atk) || 0) : null) },
  'Snowdust Giant': { covers: [/^Non-WATER monsters on the field lose 200 ATK/i], change: ({ m, own, foe }) => (m.attribute !== 'WATER' ? atk(-200 * onFieldCounters('Ice', own, foe)) : null) },
  'Ancient Gear Gadjiltron Chimera': { covers: [/^(?:● )?Green Gadget: This card gains 300 ATK/i, /^This card gains the appropriate effects? if you Normal Summon it by Tributing/i], change: ({ isSelf, c }) => (isSelf && tributed(c, 'Green Gadget') ? atk(300) : null) },
  'Get Your Game On!': { covers: [/^The ATK of all your "Elemental Hero" and "Neo-Spacian" monsters on the field is doubled/i, /^You can only play this card if you were present/i, /^TRADING CARD GAME World Championship/i], change: ({ side, m, base }) => (side === 'yours' && (named(m, 'Elemental HERO') || named(m, 'Neo-Spacian')) ? atk(base.atk) : null) },
  'Sword of the Soul-Eater': { covers: [/^Increase the ATK of the equipped monster by 1000 points for each Normal Monster/i], change: ({ equipped, c }) => (equipped && c.souls ? atk(1000 * c.souls) : null) },
  'Brutal Potion': { covers: [/^Once per turn, when you inflict damage to your opponent with a card effect, the equipped monster gains 1000/i], change: ({ equipped, c, room }) => (equipped && room && room.duel && room.duel.potion && room.duel.potion.turn === room.duel.turn && room.duel.potion.ids.includes(copyKey(c)) ? atk(1000) : null) },
  'Spellstone Sorcerer Karood': { covers: [/^This card gains 300 DEF for each Spellstone Counter on it/i], change: ({ isSelf, c }) => (isSelf ? def(300 * (Number(c.counters) || 0)) : null) },
  'Super-Electromagnetic Voltech Dragon': { covers: [/^(?:● )?Batteryman AA: This card gains 1000 ATK/i, /^If you Tribute Summon this card by Tributing 1 of the following/i], change: ({ isSelf, c }) => (isSelf && tributed(c, 'Batteryman AA') ? atk(1000) : null) },
});

Object.assign(STAT_RULES, {
  'Future Glow': { covers: [], change: ({ c, side, m }) => (side === 'yours' && m.race === 'Psychic' ? atk(200 * (Number(c.glowLevel) || 0)) : null) },
  'Impenetrable Formation': { covers: [/^While you have 2 or more monsters on your side of the field, and all monsters/i],
    change: ({ c, m, own }) => (c.wallOf && isIt(m, c.wallOf) && monstersOf(own).length >= 2 && monstersOf(own).every((x) => x.defensePosition || x.set) ? def(700) : null) },
  'Power Frame': { covers: [], change: ({ equipped, c }) => (equipped ? atk(Number(c.frameGap) || 0) : null) },
  'Divine Dragon - Excelion': { covers: [], change: ({ isSelf, m }) => (isSelf && m.excelAtk ? atk(1000) : null) },
});
export const statRuleOf = (card) => (card && Object.prototype.hasOwnProperty.call(STAT_RULES, card.name) ? STAT_RULES[card.name] : null);
// Whether one sentence of this card's text is a change the table carries out.
export const isStatRuleSentence = (card, sentence) => { const r = statRuleOf(card); return !!r && r.covers.some((re) => re.test(String(sentence).trim())); };
export function statRuleChange(card, ctx) {
  const rule = geminiWaiting(card) ? null : statRuleOf(card);
  const got = rule && rule.change(ctx);
  return got && (got.atk || got.def) ? got : null;
}

// Changes that count only while two monsters battle, the card's own way (stats.js battleStats):
//   change(ctx) -> { atk, def } | null for one of the battling monsters
//   ctx: { me, foe (null for a direct attack), attacking, c, isSelf, foeIsC, equipped, yours }
//     me: the monster changed; foe: the one it battles; attacking: me is the attacker; c: the card
//     whose effect it is; isSelf: me is c; foeIsC: foe is c; yours: me is on c's controller's field
const zero = (m) => atk(-(Number(m.atk) || 0));
export const BATTLE_RULES = {
  'The Hunter with 7 Weapons': { covers: [], change: ({ isSelf, foe, c }) => (isSelf && foe && c.huntedRace && foe.race === c.huntedRace ? atk(1000) : null) },
  'Rampaging Rhynos': { covers: [/^If this card attacks the monster in its same column, this card gains 500 ATK/i], change: ({ isSelf, attacking, sameColumn }) => (isSelf && attacking && sameColumn ? atk(500) : null) },
  'Dash Warrior': { covers: [/^If this card attacks, it gains 1200 ATK during the Damage Step only/i], change: ({ isSelf, attacking }) => (isSelf && attacking ? atk(1200) : null) },
  'T.G. Rush Rhino': { covers: [/^If this card attacks, it gains 400 ATK during the Damage Step only/i], change: ({ isSelf, attacking }) => (isSelf && attacking ? atk(400) : null) },
  'Etoile Cyber': { covers: [/^If this card attacks your opponent directly, it gains 500 ATK during the Damage Step only/i], change: ({ isSelf, attacking, foe }) => (isSelf && attacking && !foe ? atk(500) : null) },
  'Luminous Soldier': { covers: [/^If this card battles a DARK monster, increase the ATK of this card by 500 points during the Damage Step only/i], change: ({ isSelf, foe }) => (isSelf && foe && foe.attribute === 'DARK' ? atk(500) : null) },
  'Fusion Devourer': { covers: [/^When this card battles a Fusion Monster, the ATK of the Fusion Monster becomes 0 during the Damage Step only/i], change: ({ foeIsC, me }) => (foeIsC && /fusion/i.test(me.frameType || '') ? zero(me) : null) },
  'Rallis the Star Bird': { covers: [/^This card gains ATK equal to the Level of the monster that it battles x 200 during the Damage Step only/i], change: ({ isSelf, foe }) => (isSelf && foe ? atk(200 * levelOf(foe)) : null) },
  'Cat\'s Ear Tribe': { covers: [/^The original ATK of your opponent's monster\(?s?\)? that battles with this card during his\/her turn becomes 200 points during the Damage Step/i],
    change: ({ foeIsC, attacking, yours, me }) => (foeIsC && attacking && !yours ? atk(200 - (Number(me.baseAtk != null ? me.baseAtk : me.atk) || 0)) : null) },
  'Otherworld - The "A" Zone': { covers: [/^If your opponent's monster battles an "Alien" monster you control, the opponent's monster loses 300 ATK and DEF during damage calculation only/i], change: ({ foe, yours }) => (foe && !yours && named(foe, 'Alien') ? both(-300) : null) },
  'Dark Artist': { covers: [/^If this card is being attacked by a LIGHT monster, its DEF is halved during damage calculation only/i], change: ({ isSelf, attacking, foe, me }) => (isSelf && !attacking && foe && foe.attribute === 'LIGHT' ? def(-Math.floor((Number(me.def) || 0) / 2)) : null) },
  'Iron Core Armor': { covers: [/^During damage calculation only, monsters that battle with the equipped monster lose ATK equal to the equipped monster's Level x 100/i], change: ({ foe, foeEquipped }) => (foe && foeEquipped ? atk(-100 * levelOf(foe)) : null) },
  'Buster Rancher': { covers: [/^During damage calculation, increase the ATK of the monster equipped with this card by 2500 points if/i], change: ({ equipped, foe }) => (equipped && foe && (Number(foe.defensePosition ? foe.def : foe.atk) || 0) >= 2500 ? atk(2500) : null) },
  'Vylon Prism': { covers: [/^If the equipped monster attacks or is attacked: It gains 1000 ATK during the Damage Step only/i], change: ({ equipped }) => (equipped ? atk(1000) : null) },
};
Object.assign(BATTLE_RULES, {
  'Blackwing - Gust the Backblast': { covers: [/^If your opponent's monster attacks a "Blackwing" monster you control, the attacking monster loses 300 ATK during the Damage Step only/i], change: ({ attacking, yours, foe }) => (attacking && !yours && foe && named(foe, 'Blackwing') ? atk(-300) : null) },
  'Shark Caesar': { covers: [/^If this card attacks or is attacked, it gains 1000 ATK for each Shark Counter on it, during the Damage Step only/i], change: ({ isSelf, me }) => (isSelf ? atk(1000 * (Number(me.counters) || 0)) : null) },
  'Noble Knight Joan': { covers: [/^If this card attacks, it loses 300 ATK during the Damage Step only/i], change: ({ isSelf, attacking }) => (isSelf && attacking ? atk(-300) : null) },
  'Spikeshield with Chain': { covers: [/^If the equipped monster attacks or is attacked while in Defense Position, it gains DEF equal to its ATK during damage calculation only/i], change: ({ equipped, me }) => (equipped && me.defensePosition ? def(Number(me.atk) || 0) : null) },
  'Fiery Fervor': { covers: [/^If your opponent controls a monster with ATK higher than that same monster's original ATK/i], change: ({ equipped, me, theirField }) => (equipped && theirField.some((x) => x.atk > x.baseAtk) ? atk(2 * (Number(me.baseAtk) || 0) - (Number(me.atk) || 0)) : null) },
  'Amulet of Ambition': { covers: [/^If it battles a monster with a higher Level, the equipped monster gains 500 ATK x the difference in Levels/i], change: ({ equipped, me, foe }) => (equipped && foe && levelOf(me) && levelOf(foe) > levelOf(me) ? atk(500 * (levelOf(foe) - levelOf(me))) : null) },
});
Object.assign(BATTLE_RULES, {
  // Marked by its effect (cowboyTurn, nitroTurn: top-steps.js mark, triggers of the card).
  'Gagaga Cowboy': { covers: [/^(?:● )?Attack Position: If this card attacks an opponent's monster this turn, it gains 1000 ATK/i],
    change: ({ isSelf, foeIsC, attacking, foe, c, turn }) => (!foe || c.cowboyTurn !== turn ? null : isSelf && attacking ? atk(1000) : foeIsC && !attacking ? atk(-500) : null) },
  'Nitro Warrior': { covers: [/^Once during each of your turns, if you activate a Spell Card, this card gains 1000 ATK during the next attack this turn involving this card/i],
    change: ({ isSelf, c, turn }) => (isSelf && c.nitroTurn === turn ? atk(1000) : null) },
});
BATTLE_RULES['Super Vehicroid - Stealth Union'] = { covers: [/^If this card attacks, its original ATK is halved/i],
  change: ({ isSelf, attacking, c }) => (isSelf && attacking ? atk(-Math.floor((Number(c.originalAtk ?? c.baseAtk ?? c.atk) || 0) / 2)) : null) };
BATTLE_RULES['Cyberdark Edge'] = { covers: [/^If it does using this effect, its ATK is halved during damage calculation only/i],
  change: ({ isSelf, attacking, foe, me, theirField }) => (isSelf && attacking && !foe && (theirField || []).length ? atk(-Math.floor((Number(me.atk) || 0) / 2)) : null) };
BATTLE_RULES['Elemental HERO Rampart Blaster'] = { covers: [/^This card can attack while in face-up Defense Position, but only if your opponent controls no monsters/i],
  change: ({ isSelf, attacking, me }) => (isSelf && attacking && me.defensePosition ? atk(-Math.floor((Number(me.atk) || 0) / 2)) : null) };
export const battleRuleOf = (card) => (card && !card.negated && Object.prototype.hasOwnProperty.call(BATTLE_RULES, card.name) ? BATTLE_RULES[card.name] : null);
export const isBattleRuleSentence = (card, sentence) => { const r = battleRuleOf(card); return !!r && r.covers.some((re) => re.test(String(sentence).trim())); };

const isPlant = (x) => x.race === 'Plant';
Object.assign(STAT_RULES, {
  'Dweller in the Depths': { covers: [/^Gains 300 ATK for each Continuous Spell in your Spell & Trap Zone/i], change: ({ isSelf, own }) => (isSelf ? atk(300 * backrow(own).filter((x) => !x.set && /Spell/.test(x.type || '') && x.race === 'Continuous').length) : null) },
  'Wodan the Resident of the Forest': { covers: [/^Increase this card's ATK by 100 points for every Plant-Type monster/i], change: ({ isSelf, own, foe }) => (isSelf ? atk(100 * faceUps(own, foe).filter(isPlant).length) : null) },
});

// Extra Deck monsters. materialsUsed: what it was Summoned with, each with its original ATK.
const usedAtk = (c, test = () => true) => c.materialsUsed.filter((x) => x && test(x)).reduce((n, x) => n + Math.max(0, Number(x.atk) || 0), 0);
const knowsAtk = (c) => Array.isArray(c.materialsUsed) && c.materialsUsed.every((x) => x && x.atk != null);
const sumOfMaterials = ({ isSelf, c, base }) => (isSelf && knowsAtk(c) ? { atk: usedAtk(c) - base.atk, def: usedAtk(c) - base.def } : null);
Object.assign(STAT_RULES, {
  'Goggle Golem': { covers: [/^The original ATK of this card becomes 2100/i], change: ({ isSelf, base }) => (isSelf ? atk(2100 - base.atk) : null) },
  'Dawnbreak Gardna': { covers: [/^The original DEF of this card becomes 2300/i], change: ({ isSelf, base }) => (isSelf ? def(2300 - base.def) : null) },
  'Phantom Dragonray Bronto': { covers: [/^The original ATK of this card becomes 2300/i], change: ({ isSelf, base }) => (isSelf ? atk(2300 - base.atk) : null) },
  'Chimeratech Fortress Dragon': { covers: [/^The original ATK of this card becomes 1000 x the number of Fusion Materials/i], change: ({ isSelf, c, base }) => (isSelf && Array.isArray(c.materialsUsed) ? atk(1000 * c.materialsUsed.length - base.atk) : null) },
  'Armityle the Chaos Phantasm': { covers: [/^Gains 10,000 ATK during your turn only/i], change: ({ isSelf, room, own }) => (isSelf && room.duel && room.duel.turnPlayer && room.duel.turnPlayer === (own === room.hostBoard ? room.host : room.opponent) ? atk(10000) : null) },
  'Cyberdark Dragon': { covers: [/^This card gains ATK equal to the equipped card's ATK/i], change: ({ isSelf, own, foe, m }) => (isSelf ? atk(heldAtk(own, foe, m)) : null) },
  'Elemental HERO Air Neos': { covers: [/^While your Life Points are lower than your opponent's, this card gains ATK equal to the difference/i], change: ({ isSelf, own, foe }) => (isSelf && lp(own) < lp(foe) ? atk(lp(foe) - lp(own)) : null) },
  'Elemental HERO Neos Knight': { covers: [/^Gains ATK equal to half the original ATK of the Warrior Fusion Material used/i], change: ({ isSelf, c }) => {
    if (!isSelf || !knowsAtk(c)) return null;
    const other = c.materialsUsed.find((x) => x.name !== 'Elemental HERO Neos');
    return other ? atk(Math.floor(Math.max(0, Number(other.atk) || 0) / 2)) : null;
  } },
  'Jurrac Velphito': { covers: [/^This card's ATK and DEF are equal to the total original ATK of the Synchro Material Monsters/i], change: sumOfMaterials },
  'UFOroid Fighter': { covers: [/^The original ATK and DEF of this card become equal to the combined original ATK of the 2 Fusion Material/i], change: sumOfMaterials },
  Giganticastle: { covers: [/^This card gains 200 ATK and DEF for each non-Tuner Synchro Material Monster/i], change: ({ isSelf, c }) => (isSelf && Array.isArray(c.materialsUsed) ? both(200 * Math.max(0, c.materialsUsed.length - 1)) : null) },
  'Dragunity Knight - Barcha': { covers: [/^This card gains 300 ATK for each "Dragunity" card equipped to this card/i], change: ({ isSelf, own, foe, m }) => (isSelf ? atk(300 * [...backrow(own), ...backrow(foe)].filter((x) => !x.set && x.equippedTo && sameCopy(x.equippedTo, m) && named(x, 'Dragunity')).length) : null) },
});
Object.assign(BATTLE_RULES, {
  'Gaia Plate the Earth Giant': { covers: [/^Halve the ATK and DEF of any monster that battles with this card/i], change: ({ foeIsC, me }) => (foeIsC ? { atk: -Math.floor((Number(me.atk) || 0) / 2), def: -Math.floor((Number(me.def) || 0) / 2) } : null) },
  'Blackwing Armed Wing': { covers: [/^If this card attacks a Defense Position monster, it gains 500 ATK during the Damage Step only/i], change: ({ isSelf, attacking, foe }) => (isSelf && attacking && foe && (foe.defensePosition || foe.set) ? atk(500) : null) },
  'Super Roboyarou': { covers: [/^In addition, increase the ATK of this monster by 1000 points during the Damage Step/i], change: ({ isSelf, foe }) => (isSelf && foe ? atk(1000) : null) },
  'Super Robolady': { covers: [/^In addition, increase the ATK of this monster by 1000 points during the Damage Step/i], change: ({ isSelf, attacking, foe }) => (isSelf && attacking && !foe ? atk(1000) : null) },
});

// The Ultimate Insects: only when Summoned by the Level before's effect.
const insectAura = (from, n) => ({ covers: [/^If this card was Special Summoned by the effect of "Ultimate Insect LV\d", while it remains on the field all (?:of )?your opponent's monsters lose \d+ ATK/i],
  change: ({ side, c }) => (side === 'theirs' && c.summonedBy && c.summonedBy.name === from ? n : null) });
const heldOriginal = (own, foe, m, key) => [own, foe].flatMap((b) => backrow(b)).filter((x) => x.equipMonster && x.equippedTo && sameCopy(x.equippedTo, m)).reduce((n, x) => n + Math.max(0, Number(x[key]) || 0), 0);
Object.assign(STAT_RULES, {
  'Ultimate Insect LV3': insectAura('Ultimate Insect LV1', atk(-300)),
  'Ultimate Insect LV5': insectAura('Ultimate Insect LV3', atk(-500)),
  'Ultimate Insect LV7': insectAura('Ultimate Insect LV5', both(-700)),
  'Truckroid': { covers: [/^This card gains ATK equal to the combined ATK of the monsters equipped to it by this effect/i], change: ({ isSelf, own, foe, m }) => (isSelf ? atk(heldAtk(own, foe, m)) : null) },
  'Heroic Challenger - War Hammer': { covers: [/^(?:\(You can only equip 1 monster at a time to this card with this effect\.\) )?This card gains ATK equal to that equipped monster's ATK/i], change: ({ isSelf, own, foe, m }) => (isSelf ? atk(heldAtk(own, foe, m)) : null) },
  'Inzektor Exa-Stag': { covers: [/^This card gains ATK and DEF equal to half the original ATK and DEF of the monster/i], change: ({ isSelf, own, foe, m }) => (isSelf ? { atk: Math.floor(heldOriginal(own, foe, m, 'atk') / 2), def: Math.floor(heldOriginal(own, foe, m, 'def') / 2) } : null) },
  'Inzektor Exa-Beetle': { covers: [/^This card gains ATK and DEF equal to half the original ATK and DEF of the monster/i], change: ({ isSelf, own, foe, m }) => (isSelf ? { atk: Math.floor(heldOriginal(own, foe, m, 'atk') / 2), def: Math.floor(heldOriginal(own, foe, m, 'def') / 2) } : null) },
  'Temple of the Sun': { covers: [/^Face-up monsters you control that were Special Summoned from the Graveyard gain 300 ATK/i], change: ({ side, m }) => (side === 'yours' && m.summonedFrom === 'graveyard' ? atk(300) : null) },
});
