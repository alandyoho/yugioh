// Whether a monster is a correct target for an Equip Card, from "Equip only to ...". Collected
// Power destroys the ones left on a wrong monster, so only what the text plainly rules out counts.
// The Equip window, Tailor of the Fickle and the practice bot offer only correct ones (canEquip).
import { matchesFilter } from './card-actions.js';
import { isUnion, unionEffects, unionTargetOk } from './unions.js';

const ATTRIBUTES = ['LIGHT', 'DARK', 'EARTH', 'WATER', 'FIRE', 'WIND', 'DIVINE'];
const RACES = ['Aqua', 'Beast-Warrior', 'Winged Beast', 'Beast', 'Cyberse', 'Dinosaur', 'Divine-Beast', 'Dragon', 'Fairy', 'Fiend', 'Fish', 'Insect', 'Machine', 'Plant', 'Psychic', 'Pyro', 'Reptile', 'Rock', 'Sea Serpent', 'Spellcaster', 'Thunder', 'Warrior', 'Wyrm', 'Zombie'];
const KINDS = ['Fusion', 'Ritual', 'Synchro', 'Xyz', 'Normal', 'Spirit', 'Gemini', 'Union', 'Toon'];
const isXyz = (c) => /xyz/i.test(`${c.type || ''} ${c.frameType || ''}`);

// An Equip Spell, or anything else equipped to a monster. Not a card merely tied to one (Call of the Haunted).
export const isEquipCard = (c) => !!(c && c.exists && !c.set && c.equippedTo && ((/Spell/.test(c.type || '') && c.race === 'Equip') || !c.equippedTo.bond));

function fitsTerm(term, monster) {
  const quoted = term.match(/"([^"]+)"/);
  if (quoted && !/\bmonster\b/i.test(term)) return String(monster.name).toLowerCase() === quoted[1].toLowerCase() || matchesFilter(monster, { named: quoted[1], exactName: true });
  if (quoted && !(String(monster.name || '').includes(quoted[1]) || monster.archetype === quoted[1])) return false;
  const words = term.replace(/"[^"]*"/g, '');
  const attribute = ATTRIBUTES.find((a) => new RegExp(`\\b${a}\\b`).test(words));
  if (attribute && monster.attribute !== attribute) return false;
  const race = RACES.find((r) => new RegExp(`\\b${r}(?:-Type)?\\b`).test(words));
  if (race && monster.race !== race) return false;
  const kind = KINDS.find((k) => new RegExp(`\\b${k}\\b`).test(words));
  if (kind && !new RegExp(`\\b${kind}\\b`, 'i').test(`${monster.type || ''} ${monster.frameType || ''}`)) return false;
  const level = words.match(/\bLevel (\d+)(?: or (higher|lower))?/);
  if (level) {
    const own = Number(monster.levelNow ?? monster.level) || 0, n = Number(level[1]);
    if (isXyz(monster) || (level[2] === 'higher' ? own < n : level[2] === 'lower' ? own > n : own !== n)) return false;
  }
  if (/that has a Level/.test(words) && isXyz(monster)) return false;
  if (/that has Xyz Material/.test(words) && !(monster.xyzMaterials || []).length) return false;
  return true;
}

//   sameSide  the monster is controlled by the Equip Card's controller
//   alone     it's the only monster its controller has
export function wrongEquipTarget(equip, monster, { sameSide = true, alone = false } = {}) {
  if (isUnion(equip)) return !sameSide || !unionTargetOk(monster, unionEffects(equip).effects[0].steps[0].pick.filter);
  // Relinquished and the like: a monster equipped by another card's effect belongs only on that card.
  if (/Monster/.test(equip.type || '')) return true;
  const only = String(equip.desc || '').replace(/\s+/g, ' ').match(/(?:Equip(?:ped)? only to|You can only equip this card to|This card can only be used to equip) ([^.;]+)/i);
  // Buster Rancher: "Only a monster with an ATK of 1000 points or less can be equipped with this card."
  const weak = String(equip.desc || '').match(/Only a monster with an ATK of (\d+) points or less can be equipped/i);
  if (weak) return (Number(monster.atk) || 0) > Number(weak[1]);
  if (!only) return false;
  let who = only[1];
  if (/you control|on your side of the field/i.test(who) && !sameSide) return true;
  if (/your opponent controls|your opponent's side/i.test(who) && sameSide) return true;
  if (/only monster you control/i.test(who) && !alone) return true;
  const lists = who.match(/that lists "([^"]+)"/i);
  if (lists) {
    if (!String(monster.desc || '').split(/\r?\n/)[0].includes(`"${lists[1]}"`)) return true;
    who = who.replace(lists[0], '');
  }
  // 'an "Aesir" or "Nordic" monster' names two groups; '"Harpie Lady" or "Harpie Lady Sisters"' two cards.
  const terms = who.split(/,\s*(?:or\s+)?|\s+or\s+(?!higher|lower)/).filter((t) => t.trim() && !/^if it/i.test(t.trim()));
  const group = /^an? "/.test(who) && terms.length > 1 && terms.every((t) => /^(?:an? )?"[^"]+"(?: monster)?$/.test(t.trim()));
  const types = terms.length > 1 && terms.every((t) => !/"/.test(t));
  return !terms.some((t) => fitsTerm(group || types ? `${t.replace(/ monster$/, '')} monster` : t, monster));
}

// Whether this Equip Spell may go on this monster: face-up, and one its text allows.
export const canEquip = (equip, monster, where) => !!(monster && monster.exists && !monster.set) && !wrongEquipTarget(equip, monster, where);
