// Handlers for Spell and Trap Cards, batch 6 group A (see index.js). Written by a helper agent: only
// cards whose every unread sentence the reader can say the same way. Most of the group is left out
// (lasting rules, "same name as", "less ATK than that monster", "with different names" picks,
// "until the end of the Battle Phase", opponent-chooses, activating a card from the Deck).
export default {
  'Galaxy Expedition': {
    // '"Photon" or "Galaxy" monster': a "Photon" monster or a "Galaxy" monster, each Level 5 or higher.
    text: 'If you control a Level 5 or higher "Photon" monster or a Level 5 or higher "Galaxy" monster: Special Summon 1 Level 5 or higher "Photon" monster or 1 Level 5 or higher "Galaxy" monster from your Deck in Defense Position. You can only activate 1 "Galaxy Expedition" per turn.',
  },
  'Hammer Shot': {
    // Fissure's "highest ATK" pick, on either side of the field and only among face-up Attack
    // Position monsters; not targeted. Ties: the player picks (as the card says).
    effects: [{
      text: 'Destroy 1 face-up Attack Position monster with the highest ATK.',
      steps: [{ do: 'move', pick: { from: ['monsters'], side: 'either', filter: { kind: 'monster', faceUp: true, attackPosition: true, extreme: { way: 'highest', stat: 'atk' } }, n: 1, all: false, upTo: false }, to: 'graveyard', destroy: true }],
      note: null,
      from: ['spelltraps'],
    }],
  },
  'Dark Calling': {
    // The Fusion Monsters that "must be Special Summoned with "Dark Fusion"" in the card library; the
    // materials listed on it are banished from your hand and/or GY. "(This is treated as a Fusion
    // Summon with "Dark Fusion".)": restrictions.js's onlySummonedBy lets an Extra Deck Fusion
    // Summon through, so nothing more is needed for their Summoning condition.
    effects: [{
      text: 'Fusion Summon 1 Fusion Monster from your Extra Deck, that must be Special Summoned with "Dark Fusion", by banishing the Fusion Materials listed on it from your hand and/or GY.',
      steps: [{
        do: 'fusion',
        filter: { kind: 'monster', frame: 'fusion', names: ['Evil HERO Wild Cyclone', 'Evil HERO Lightning Golem', 'Evil HERO Inferno Wing', 'Evil HERO Infernal Sniper', 'Evil HERO Dark Gaia', 'Evil HERO Malicious Fiend'] },
        materials: { from: ['hand', 'graveyard'], side: 'mine', to: 'banished' },
      }],
      note: null,
      from: ['spelltraps'],
    }],
  },
};
