// Effects the reader understands, but whose moment it doesn't: without a trigger the app only runs them when
// the player taps the card, and never offers them. Name -> [the start of the effect's text, what to add].
// The added fields are the triggers of triggers.js and the moments of moments.js (whenText).
const END = { trigger: 'phase', phase: 'battleEnd' };
const LOST = { left: { to: 'graveyard', from: ['field'], battle: true } };

export const PROMPTS = {
  'Red Dragon Archfiend': [/^After damage calculation, if this card attacks/, { trigger: 'battled', attacker: true, foeDefense: true }],
  'Majestic Red Dragon': [/^After damage calculation, if this card attacks/, { trigger: 'battled', attacker: true, orDirect: true }],
  'Amazoness Sage': [/^At the end of the Damage Step/, { trigger: 'battled', attacker: true, orDirect: true }],
  'Chainsaw Insect': [/^At the end of the Damage Step/, { trigger: 'battled', orDirect: true }],
  Submarineroid: [/^At the end of the Damage Step/, { trigger: 'battled', orDirect: true }],
  'Evoltile Casinerio': [/^At the end of the Battle Phase/, { ...END, killed: true }],
  'Ignoble Knight of High Laundsallyn': [/^At the end of the Battle Phase/, { ...END, killed: true }],
  'Mirage Knight': [/^During the End Phase/, { trigger: 'phase', phase: 'end', battledThisTurn: true, noResponse: true }],
  'Heraldic Beast Leo': [/^During the End Phase/, { trigger: 'phase', phase: 'end', selfNormal: true, noResponse: true }],
  'Deep Diver': [/^At the end of the Battle Phase/, { ...END, ...LOST, from: ['graveyard'] }],
  'Gusto Thunbolt': [/^At the end of the Battle Phase/, { ...END, ...LOST }],
  Helpoemer: [/^At the end of your opponent's Battle Phase/, { ...END, turn: 'theirs', marked: 'killedBy' }],
  'Drill Barnacle': [/^Each time this card inflicts/, { trigger: 'battleDamage', direct: true }],
  'Rose Tentacles': [/^Each time this card destroys/, { trigger: 'battleKill', battledRace: 'Plant' }],
  'Steelswarm Caucastag': [/^When this card is Tribute Summoned/, { trigger: 'summoned', how: 'tribute', tributedNamed: { named: 'Steelswarm', n: 2 } }],
  'Cyclone Blade': [/^At the end of the Damage Step/, { trigger: 'equippedBattled', orDirect: true }],
  'Vylon Delta': [/face-up Defense Position during your End Phase/, { trigger: 'phase', phase: 'end', turn: 'mine', selfDefense: true }],
  'Scrap Beast': [/is targeted for an attack, at the end of the Battle Phase/, { ...END, turn: 'theirs', battledThisTurn: true, selfDefense: true }],
  'Gladiator Beast Secutor': [/then at the end of any Battle Phase/, { ...END, battledThisTurn: true, ownNeeds: { summonedByNamed: 'Gladiator Beast' } }],
  Wattjustment: [/^Each time it inflicts/, { whenText: 'when the equipped monster inflicts battle damage to your opponent' }],
  'Madolche Waltz': [/^Each time a "Madolche" monster/, { whenText: 'when a "Madolche" monster you control has battled' }],
  'Coffin Seller': [/^Each time a monster is sent/, { whenText: "when a monster is sent to your opponent's Graveyard" }],
  'Fire Princess': [/^Each time you gain LP/, { whenText: 'when you gain Life Points' }],
  'Blood Mefist': [/^Each time your opponent Sets/, { whenText: 'when your opponent Sets a Spell or Trap Card' }],
  'Gearfried the Swordmaster': [/^Each time an Equip Card is equipped/, { whenText: 'when an Equip Card is equipped to this card' }],
};

const done = new WeakMap();
// parseActions' result with those fields added.
export function withPrompts(card, read) {
  const p = card && PROMPTS[card.name];
  if (!p || !read || !read.effects) return read;
  if (!done.has(read)) done.set(read, { ...read, effects: read.effects.map((e) => (!e.trigger && p[0].test(e.text || '') ? { ...e, whenText: null, ...p[1] } : e)) });
  return done.get(read);
}

// Conditions the reader drops, for effects of any kind: name -> [[the start of the effect's text, what to add]].
const KILLED = { trigger: 'graveyard', fromField: true, destroyed: true };
const NEXT_STANDBY = { trigger: 'phase', phase: 'standby', turn: 'mine', slewLast: true };
const UP = { kind: 'monster', faceUp: true };
export const ADDED = {
  // Unions: the effect is the equipped card's, when the monster wearing it wins a battle.
  ...Object.fromEntries(['Oilman', 'Vylon Tesseract', 'Vylon Pentachloro'].map((n) => [n, [[/^While equipped by this effect, if the equipped monster destroys/, { from: ['spelltraps'], trigger: 'equippedKill', whenText: null }]]])),
  "Koa'ki Meiru Hydro Barrier": [[/^You can return 1 "Iron Core/, { from: ['monsters'], timing: { turn: 'mine', phases: ['main1', 'main2'] } }]],
  "Koa'ki Meiru Tornado": [[/^You can return 1 "Iron Core/, { from: ['monsters'], timing: { turn: 'mine', phases: ['main1', 'main2'] } }]],
  // "... must be on the field to activate and to resolve this effect" and the like.
  'Crystal Beacon': [[/^Special Summon 1 "Crystal Beast"/, { boardNeeds: [{ inBackRow: 2, filter: { named: 'Crystal Beast' } }] }]],
  'The Flute of Summoning Dragon': [[/^Special Summon up to 2 Dragon/, { boardNeeds: [{ onField: 'Lord of D.' }] }]],
  'Red Screen': [[/^You can target 1 Level 1 Tuner/, { boardNeeds: [{ onField: 'Red Dragon Archfiend' }] }]],
  'Number C103: Ragnafinity': [[/^When this card is destroyed and sent/, { boardNeeds: [{ pile: 'graveyard', min: 1, filter: { names: ['Number 103: Ragnazero'] } }] }]],
  'Roar of the Earthbound Immortal': [[/^Once per turn, if an opponent's monster declares/, { ownNeeds: { beatsAttacker: { kind: 'monster', named: 'Earthbound Immortal' } } }]],
  'Destiny HERO - Doom Lord': [[/^Once per turn: You can target 1 monster/, { ownNeeds: { faceUpAttack: true } }]],
  ...Object.fromEntries([['Sea Koala', /^Once per turn: You can target/], ['Tree Otter', /^Once per turn: You can target/]].map(([n, re]) => [n, [[re, { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, race: 'Beast' }, other: true }] }]]])),
  // Used only when what they wait for happens.
  'Dark Horus': [[/^Once per turn, after resolving a Spell/, { whenText: 'when a Spell Card is activated', timing: { turn: 'opponent', phases: ['main1', 'main2'] } }]],
  'Genex Ally Crusher': [[/^Once per turn, when a monster with the same Attribute/, { trigger: 'otherSummoned', watched: { side: 'mine', how: ['normal'], filter: { kind: 'monster' }, sameAttribute: true } }]],
  'Mimir of the Nordic Ascendant': [[/^Once per turn, at the start of your Standby/, { trigger: 'phase', phase: 'standby', turn: 'mine', timing: { turn: 'mine', phases: ['standby'] }, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Nordic' } }] }]],
  'Number 9: Dyson Sphere': [[/^Once per Battle Step, during your opponent's turn/, { trigger: 'attackTargeted', timing: { turn: 'opponent', phases: ['battle'] }, materialNeeds: { filter: {}, text: 'at least 1 Xyz Material' } }]],
  'Cyber Valley': [[/When this card is targeted for an attack/, { trigger: 'attackTargeted' }]],
  'Vampire Kingdom': [[/during damage calculation only/, null]], // (stats.js adds it)
  'Vampire Lord': [[/^Once per turn, during your next Standby/, null]], // (the server brings it back: revivals.js)
  // Each effect once per turn, whichever copy.
  'Ancient Fairy Dragon': [[/destroy all Field Spells/, { limit: { hard: true, per: 'turn', index: 1 } }]],
  'Temple of the Kings': [[/from your hand or Deck/, { limit: { hard: true, per: 'turn', shared: 'choice', index: 0 } }], [/from your Extra Deck/, { limit: { hard: true, per: 'turn', shared: 'choice', index: 1 } }]],
  'Court of Justice': [[/^Once per turn: You can Special Summon/, { limit: { hard: true, per: 'turn', index: 0 } }]],
  ...Object.fromEntries(['Constellar Pollux', 'Dverg of the Nordic Alfar'].map((n) => [n, [[/you can Normal Summon 1/i, { limit: { hard: true, per: 'turn', index: 7 } }]]])),
  'Meklord Factory': [[/is targeted for an attack/, { onYourMonsterFits: { kind: 'monster', named: 'Meklord' } }]],
  'Vylon Soldier': [[/declares an attack/, { ownNeeds: { wearsEquip: true } }]],
  'Vylon Vanguard': [[/is destroyed by a card effect/, { hadEquipCard: true }]],
  'Sylvan Sagequoia': [[/^When a "Sylvan" monster is sent/, { outsideDamage: true }]],
  'Aegis of Gaia': [[/is removed from the field/, { from: ['graveyard', 'banished', 'hand', 'deck'], whenText: 'when this face-up card leaves the field' }]],
  'The Dragon Dwelling in the Deep': [[/^When this card is removed from the field/, { from: ['graveyard', 'banished', 'hand', 'deck'] }]],
  'Gusto Falco': [[/^When this face-up card on the field is sent/, { cause: 'notBattle' }]],
  'Defenders Intersect': [[/^During the Battle Phase/, { boardNeeds: [{ side: 'theirs', min: 1, filter: { kind: 'monster', defense: true } }] }]],
  'Numbers Overlay Boost': [[/^Target 1 "Number" Xyz Monster/, { boardNeeds: [{ pile: 'hand', min: 2, filter: { kind: 'monster' } }] }]],
  'The Fabled Peggulsus': [[/^When this card is flipped face-up/, null]],
  'Guard Mines': [[/inflict 500 damage/i, null]],
  'Bountiful Artemis': [[/^Each time a Counter Trap Card is activated/, { trigger: 'counterTrap' }]],
  'Backup Soldier': [[/^While there are 5 or more monsters/, { boardNeeds: [{ pile: 'graveyard', min: 5, filter: { kind: 'monster' } }] }]],
  'Number C32: Shark Drake Veiss': [[/^During either player's turn, if your Life Points/, { boardNeeds: [{ lpMax: 1000 }] }]],
  'Black and White Wave': [[/^If there is a face-up Xyz Monster/, { boardNeeds: [{ side: 'either', min: 1, filter: { ...UP, frame: 'xyz', materialFrame: 'synchro' } }] }]],
  Turnabout: [[/^If there is a face-up monster on the field whose/, { boardNeeds: [{ side: 'either', min: 1, filter: { ...UP, levelChanged: true } }] }]],
  'Zombie Mammoth': [[/^When this face-up card is destroyed/, { ...KILLED, leftUp: true, noResponse: true, whenText: null }]],
  "Umbral Horror Will o' the Wisp": [[/^When this Attack Position card is destroyed/, { ...KILLED, cause: 'battle', wasAttack: true, whenText: null }]],
  Skystarray: [[/^At the end of the Battle Phase, if this card attacked directly/, { trigger: 'phase', phase: 'battleEnd', turn: 'mine', hitNow: true, noResponse: true }]],
  'Ancient Gear Engineer': [[/^At the end of the Damage Step, if this card attacked/, { orDirect: true }]],
  'Red Dragon Archfiend/Assault Mode': [[/^At the end of the Damage Step, if this card attacked/, { orDirect: true }]],
  'Legendary Jujitsu Master': [[/^If this Defense Position card battled/, { from: ['monsters', 'graveyard'] }]],
  'Reign-Beaux, Overlord of Dark World': [[/^When this card is Special Summoned this way/, { trigger: 'summoned', how: 'special', ownNeeds: { byOwnEffect: true } }]],
  'Spirit Ryu': [[/^During your Battle Step, if this card battles/, { trigger: 'damageStep', dsWhen: 'before', dsRole: 'any', dsFoe: {}, dsSelf: {} }]],
  'Resonant Destruction': [[/^Each time a "Resonator" monster is sent/, { whenText: 'when a "Resonator" monster is sent to the Graveyard as a Synchro Material' }]],
  'Fire King Avatar Barong': [[/^During the next Standby Phase after this card was destroyed/, { from: ['graveyard'], trigger: 'phase', phase: 'standby', turn: 'both', ruinedLast: true, noResponse: true }]],
  // null: not an effect of its own (its damage comes with the negation, activation-responses.js).
  // Counted by the server at each Standby Phase (castleStandbys), or a lasting change (stat-rules.js).
  'Pumpking the King of Ghosts': [[/^Also, during your Standby Phase/, null]],
  'The Wicked Dreadroot': [[/^Halve the ATK and DEF/, null]],
  // Part of its answer to a discard (activation-responses.js).
  'Gemini Imps': [[/^Then draw 1 card/, null]],
  'Artifact Caduceus': [[/^During your opponent's turn, each time/, { whenText: 'when an "Artifact" monster is Special Summoned' }]],
  // Each waits for the moment its text names.
  'Nimble Manta': [[/^When this card is sent from the field/, { cause: 'effect' }]],
  'Green Baboon, Defender of the Forest': [[/^If this card is in your hand or Graveyard/, { whenText: 'when a face-up Beast-Type monster you control is destroyed, except by battle and sent to the Graveyard' }]],
  'Morphtronic Cameran': [[/^While in Attack Position: When this card is destroyed/, { ...KILLED, cause: 'battle', wasAttack: true, whenText: null }]],
  'Flyfang': [[/^At the end of the Battle Phase, if this card inflicted/, { trigger: 'phase', phase: 'battleEnd', turn: 'mine', hitNow: 'any', noResponse: true }]],
  'Handcuffs Dragon': [[/^When it is destroyed and this card is sent/, { whenText: 'when this card is sent to the Graveyard because the equipped monster was destroyed' }]],
  'Seven Swords Warrior': [[/^When an Equip Card equipped to this card is sent/, { from: ['monsters'], whenText: 'when an Equip Card equipped to this card is sent to the Graveyard' }]],
  'Bujin Hirume': [[/^If this card, which was Summoned this way/, { ...KILLED, from: ['graveyard'], byOpponent: true, whenText: null, boardNeeds: [{ pile: 'hand', min: 1, filter: { kind: 'card' } }, { side: 'theirs', pile: 'hand', min: 1, filter: {} }] }]],
  'Goblin Out of the Frying Pan': [[/^Pay 500 Life Points\.?$/, null]],
  // Effects used from the Graveyard, or from the field, as their own text says.
  'Volcanic Shell': [[/^Once per turn: You can pay 500 LP/, { from: ['graveyard'] }]],
  'Darklord Marie': [[/^Once per turn, during your Standby Phase/, { from: ['graveyard'] }]],
  'Imprisoned Queen Archfiend': [[/^During your Standby Phase: Target/, { from: ['graveyard'], boardNeeds: [{ onField: 'Pandemonium' }] }]],
  'Driving Snow': [[/^When 1 or more of your Trap Cards/, { from: ['spelltraps'] }]],
  'Neko Mane King': [[/^During your opponent's turn, when this card/, { from: ['graveyard'], whenText: "when this card in your possession is sent to your Graveyard by an opponent's card effect", noResponse: true }]],
  'Light of Judgment': [[/^If "The Sanctuary in the Sky" is on the field/, { boardNeeds: [{ onField: 'The Sanctuary in the Sky' }] }]],
  'Gogogo Gigas': [[/^While this card is in your Graveyard, if you Special Summon/, { whenText: 'when you Special Summon a "Gogogo" monster' }]],
  'Naturia Cherries': [[/^If this card is sent from the field/, { byOpponent: true }]],
  'Oyster Meister': [[/^If this card is sent from the field/, { cause: 'notBattle' }]],
  'Morphtronic Boomboxen': [[/^Once per turn, while in Defense Position/, { whenText: 'when a face-up "Morphtronic" monster you control is targeted for an attack', ownNeeds: { faceUpDefense: true } }]],
  'Mecha Phantom Beast Tetherwolf': [[/^Once per battle, during the Damage Step/, { trigger: 'damageStep', dsWhen: 'before', dsRole: 'any', dsFoe: {}, dsSelf: {} }]],
  // Offered in the Standby Phase they name, from the Graveyard (ruinedLast, lostLast, sentLast: triggers.js).
  'Inari Fire': [[/^Once per turn, during your next Standby Phase/, { trigger: 'phase', phase: 'standby', turn: 'mine', ruinedLast: 2, noResponse: true }]],
  'Malice Doll of Demise': [[/^During your next Standby Phase/, { trigger: 'phase', phase: 'standby', turn: 'mine', sentLast: { type: 'Spell', race: 'Continuous' }, noResponse: true }]],
  'Sun Dragon Inti': [[/^Once per turn, during the Standby Phase of the next turn/, { from: ['graveyard'], trigger: 'phase', phase: 'standby', turn: 'both', lostLast: true }]],
  'Guard Mines': [[/^Then inflict 500 damage/, null]],
  'Dark Lucius LV4': [[/^Once per turn, during the Standby Phase/, NEXT_STANDBY]],
  'Dark Lucius LV6': [[/^Once per turn, during the Standby Phase/, { ...NEXT_STANDBY, ownNeeds: { summonedByNamed: 'Dark Lucius LV4' } }]],
};
const conditioned = new WeakMap();
export function withConditions(card, read) {
  const list = card && ADDED[card.name];
  if (!list || !read || !read.effects) return read;
  if (!conditioned.has(read)) conditioned.set(read, { ...read, effects: read.effects.filter((e) => !list.some(([re, more]) => !more && re.test(e.text || ''))).map((e) => list.reduce((x, [re, more]) => (re.test(x.text || '') ? { ...x, ...more } : x), e)) });
  return conditioned.get(read);
}
