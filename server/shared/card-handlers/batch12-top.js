// The most-viewed cards that were still unfinished (December 2026). What the server does by itself
// for them is in ../top-rules.js, and their rare steps in ../top-steps.js.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// One or more sentences of the card (by how they start), carried out by these effects; the rest is
// read from its own text.
const start = (s) => { const at = s.indexOf('('); return (at >= 20 ? s.slice(0, Math.min(at, 60)) : s.replace(/\s*\([^)]*\)/g, '').slice(0, 60)).replace(/\.$/, '').trim(); };
const some = (samples, effects, text) => ({ keepText: true, replaces: true, sample: [].concat(samples)[0], covers: [].concat(samples).map((s) => new RegExp(`^(?:● )?${esc(start(s))}`, 'i')), ...(text ? { text } : {}), ...(effects ? { effects } : {}) });
const SELF = { self: true, from: ['monsters'], side: 'mine', filter: {}, n: 1, all: false };
const pick = (from, side, filter = {}, more = {}) => ({ from: [].concat(from), side, filter, n: 1, all: false, upTo: false, ...more });
const target = (side, filter = {}, more = {}) => pick('monsters', side, { faceUp: true, kind: 'monster', ...filter }, { target: true, ...more });
const all = (from, side, filter = {}) => pick(from, side, filter, { all: true });
const battled = (filter = { kind: 'monster' }) => ({ battled: true, from: ['monsters'], side: 'theirs', filter, n: 1, all: false, upTo: false });
const move = (p, to, more = {}) => ({ do: 'move', pick: p, to, ...more });
const summon = (p, position = null, more = {}) => move(p, 'field', { position, ...more });
const destroy = (p, more = {}) => move(p, 'graveyard', { destroy: true, ...more });
const stats = (p, atk, def, until = null, more = {}) => ({ do: 'stats', ...(p === 'self' ? { self: true } : { pick: p }), atk, def, until, ...more });
const lp = (who, amount, more = {}) => ({ do: 'lp', who, amount, ...more });
const detach = (n = 1) => ({ do: 'detach', n, cost: true });
const effect = (text, steps, more = {}) => ({ text, steps, note: null, from: ['monsters'], ...more });
const spell = (text, steps, more = {}) => effect(text, steps, { from: ['spelltraps'], ...more });
const once = (index = 0, more = {}) => ({ limit: { per: 'turn', index, ...more } });
const hard = (index = 0) => once(index, { hard: true });
const DECLARED = '⟦declared⟧';
const MANY = 60; // "any number of"
const MOVED_N = 9; // as many as the step before moved (card-actions.js)

const SET_ARTIFACT = 'You can Set this card from your hand to your Spell & Trap Zone as a Spell.';
const ARTIFACT_BACK = "During your opponent's turn, if this Set card in the Spell & Trap Zone is destroyed and sent to your GY: Special Summon it.";
// The Artifacts: Set as Spells, and Summoned when destroyed there in the opponent's turn. Their last
// sentence, each its own, is read from the card.
const artifact = {
  ...some([SET_ARTIFACT, "During your opponent's turn, if this Set card in the Spell & Trap", 'During your opponent’s turn, if this Set card'], [
    effect(SET_ARTIFACT, [move({ ...SELF, from: ['hand'] }, 'spelltraps')], { from: ['hand'] }),
    effect(ARTIFACT_BACK, [summon({ ...SELF, from: ['graveyard'] })], { from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, fromSet: true, theirTurn: true }),
  ]),
};
const crystal = (more = []) => ({
  ...some(['If this face-up card is destroyed in a Monster Zone, you can place it face-up in your Spell & Trap Zone', 'If this face-up card is destroyed while it is in a Monster Card Zone, you can place it', ...more.flatMap((m) => m.samples)], [
    // Offered from the graveyard as it's destroyed, before anything else can use it there.
    effect('If this face-up card is destroyed in a Monster Zone, you can place it face-up in your Spell & Trap Zone as a Continuous Spell, instead of sending it to the GY.',
      [{ do: 'placeSpell', pick: { ...SELF, from: ['graveyard'] }, crystal: true, say: 'Place this card face-up in your Spell & Trap Zone as a Continuous Spell' }], { from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, noResponse: true }),
    ...more.flatMap((m) => m.effects),
  ]),
});
const PHANTASM = { name: 'Phantasm Token', race: 'Fiend', attribute: 'DARK', level: 1, atk: 1000, def: 1000 };
const quickSynchro = some('Once per Chain, during your opponent\'s Main Phase, you can (Quick Effect): Immediately after this effect resolves, Synchro Summon using this card you control.', [
  effect("During your opponent's Main Phase, you can (Quick Effect): Synchro Summon using this card you control.", [{ do: 'synchroNow', say: 'Synchro Summon using this card' }], { timing: { turn: 'opponent', phases: ['main1', 'main2'] } })]);
const hexSealed = (attribute) => some([`You can Tribute Fusion Material Monsters on the field, including this face-up card; Special Summon 1 corresponding ${attribute} Fusion Monster from your Extra Deck.`, 'You can substitute this card for any 1 Fusion Material Monster'], [
  effect(`You can Tribute Fusion Material Monsters on the field, including this face-up card; Special Summon 1 corresponding ${attribute} Fusion Monster from your Extra Deck.`,
    [{ do: 'fusion', filter: { kind: 'monster', frame: 'fusion', attribute }, materials: { from: ['monsters'], side: 'mine', withSelf: true } }])]);

export default {
  'Number 107: Galaxy-Eyes Tachyon Dragon': { effects: [
    effect('Once per Battle Phase, at the start of your Battle Phase: You can detach 1 material; negate the effects of all other face-up monsters and return their ATK/DEF to the original values. This turn, this card gains 1000 ATK each time an opponent\'s card effect resolves in the Battle Phase, and can make a second attack.', [
      detach(),
      { do: 'negate', pick: all('monsters', 'either', { other: true, faceUp: true, kind: 'monster' }) },
      stats(all('monsters', 'either', { other: true, faceUp: true, kind: 'monster' }), 0, 0, null, { set: { atk: 'original', def: 'original' } }),
      { do: 'mark', self: true, set: { tachyonTurn: 'turn' }, say: "This card gains 1000 ATK each time an opponent's card effect resolves, until the end of the Battle Phase" },
      { do: 'attackTwice', pick: SELF },
    ], { timing: { turn: 'mine', phases: ['battle'] }, ...once() })] },
  'Formula Synchron': quickSynchro,
  'T.G. Wonder Magician': quickSynchro,
  'Double or Nothing!': { effects: [spell("When a monster's attack is negated: Target that monster; it can make a second attack during this Battle Phase, and its ATK is doubled during the Damage Step of that attack.", [
    { do: 'attackTwice', pick: target('either') }, { do: 'mark', pick: target('either'), set: { doubleAttackTurn: 'turn' }, say: 'Its ATK is doubled during the Damage Step only' }],
    { whenText: "when a monster's attack is negated (choose that monster)", timing: { turn: null, phases: ['battle'] } })] },
  ...Object.fromEntries(['Artifact Scythe', 'Artifact Moralltach', 'Artifact Beagalltach', 'Artifact Failnaught', 'Artifact Aegis', 'Artifact Achilleshield', 'Artifact Labrys', 'Artifact Caduceus'].map((n) => [n, artifact])),
  'Cyber Repair Plant': (() => {
    const inGrave = (n) => ({ filter: { names: ['Cyber Dragon'] }, n, zone: 'graveyard', text: `${n === 1 ? '"Cyber Dragon"' : `${n} or more "Cyber Dragon"`} in your graveyard` });
    const add = move(pick('deck', 'mine', { kind: 'monster', race: 'Machine', attribute: 'LIGHT' }), 'hand');
    const back = move(pick('graveyard', 'mine', { kind: 'monster', race: 'Machine', attribute: 'LIGHT' }, { target: true }), 'deck');
    return { effects: [
      spell('If "Cyber Dragon" is in your GY: Add 1 LIGHT Machine monster from your Deck to your hand.', [add], { needs: inGrave(1), ...hard() }),
      spell('If "Cyber Dragon" is in your GY: Target 1 LIGHT Machine monster in your GY; shuffle that target into your Deck.', [back], { needs: inGrave(1), ...hard() }),
      spell('If you have 3 or more "Cyber Dragon" in your GY: Add 1 LIGHT Machine monster from your Deck to your hand, then shuffle 1 LIGHT Machine monster in your GY into your Deck.', [add, back], { needs: inGrave(3), ...hard() }),
    ] };
  })(),
  'Where Arf Thou?': { effects: [spell('If you control a face-up Level 1 monster: Add 1 Level 1 monster from your Deck to your hand. In the End Phase, take 2000 damage if you did not Normal Summon it, or a card with its name.', [
    move(pick('deck', 'mine', { kind: 'monster', level: 1 }), 'hand'), { do: 'atEnd', kind: 'normalSummonOr', amount: 2000, say: 'In the End Phase, take 2000 damage if you did not Normal Summon that monster this turn', ifDone: true }],
    { boardNeeds: [{ side: 'mine', min: 1, filter: { kind: 'monster', level: 1, faceUp: true } }] })] },
  'Necroface': { effects: [
    effect('If this card is Normal Summoned: Shuffle all banished cards into the Deck. This card gains 100 ATK for each card shuffled into the Main Deck.',
      [move(all('banished', 'either', { kind: 'card' }), 'deck'), stats('self', 100, 0, null, { perLast: { filter: { mainDeck: true } } })], { trigger: 'summoned', how: 'normal' }),
    effect('If this card is banished: Each player banishes 5 cards from the top of their Deck (or their entire Deck, if less than 5).',
      [{ do: 'mill', n: 5, to: 'banished', say: 'Banish the top 5 cards of your Deck' }, { do: 'millTheirs', n: 5, to: 'banished' }], { from: ['banished'], trigger: 'banished' })] },
  'Gagaga Cowboy': { effects: [
    effect("Once per turn, while in Attack Position: You can detach 1 material; if this card attacks an opponent's monster this turn, it gains 1000 ATK and that monster loses 500 ATK, during the Damage Step only.",
      [detach(), { do: 'mark', self: true, set: { cowboyTurn: 'turn' }, say: "If this card attacks an opponent's monster this turn, it gains 1000 ATK and that monster loses 500 ATK, during the Damage Step only" }], { turnNeeds: { selfAttack: true }, ...once() }),
    effect('Once per turn, while in Defense Position: You can detach 1 material; inflict 800 damage to your opponent.', [detach(), lp('opponent', -800)], { turnNeeds: { selfDefense: true }, ...once() })] },
  'Marshmallon': some('After damage calculation, if this card was attacked, and was face-down at the start of the Damage Step: The attacking player takes 1000 damage.', [
    effect('After damage calculation, if this card was attacked while face-down: Inflict 1000 damage to your opponent.', [lp('opponent', -1000)], { from: ['monsters', 'graveyard'], trigger: 'battled', attacked: true, wasFaceDown: true })]),
  'Demise of the Land': { effects: [spell('When your opponent Special Summons a monster: Activate 1 Field Spell from your Deck.', [{ do: 'fieldSpell', pick: pick('deck', 'mine', { kind: 'spell', sub: 'Field' }), say: 'Activate 1 Field Spell from your Deck' }], { whenText: 'when your opponent Special Summons a monster' })] },
  'Dragonecro Nethersoul Dragon': some('At the end of the Damage Step, if this card battled a monster that has an original Level: That monster\'s ATK becomes 0', [
    effect('At the end of the Damage Step, if this card battled a monster that has an original Level: Its ATK becomes 0, also Special Summon 1 "Dark Soul Token" with that monster\'s original Level and ATK.', [
      stats(battled({ kind: 'monster', faceUp: true }), 0, 0, null, { set: { atk: 0 } }),
      { do: 'token', n: 1, side: 'mine', token: { name: 'Dark Soul Token', race: 'Zombie', attribute: 'DARK', level: 1, atk: 0, def: 0 }, position: null, statsOfLast: true, say: 'Special Summon 1 "Dark Soul Token" with the original Level and ATK of that monster' },
    ], { trigger: 'battled', foeHasLevel: true, survived: true })]),
  'Soul Exchange': some(['Target 1 monster your opponent controls; this turn, if you Tribute a monster, you must Tribute that target, as if you controlled it.'], [
    spell('Target 1 monster your opponent controls; this turn, you must Tribute it if you Tribute Summon, as if you controlled it.', [{ do: 'soulExchange', pick: pick('monsters', 'theirs', { kind: 'monster' }, { target: true }), say: 'Choose the monster of your opponent\'s to Tribute this turn' }])]),
  'Prohibition': { effects: [spell("Activate by declaring 1 card name. Cards with that name, and their effects, cannot be used.", [{ do: 'declareAny', say: 'Declare 1 card name: cards with that name can\'t be used' }], { whileUp: true })] },
  'Ojama Trio': { effects: [spell('Special Summon 3 "Ojama Tokens" to your opponent\'s field in Defense Position. They cannot be Tributed for a Tribute Summon, and each time 1 is destroyed, its controller takes 300 damage.',
    [{ do: 'token', n: 3, side: 'theirs', token: { name: 'Ojama Token', race: 'Beast', attribute: 'LIGHT', level: 2, atk: 0, def: 1000 }, position: 'defense', noTributeSummon: true, destroyDamage: 300 }])] },
  'Neo-Spacian Aqua Dolphin': { effects: [
    effect("Once per turn: You can discard 1 card; look at your opponent's hand and choose 1 monster with ATK less than or equal to that of a monster you control; destroy it, and inflict 500 damage to your opponent.", [
      move(pick('hand', 'mine', { kind: 'card' }), 'graveyard', { cost: true, discard: true }), destroy(pick('hand', 'theirs', { kind: 'monster' }, { atkMaxOfMine: true })), lp('opponent', -500, { ifDone: true })], once()),
    effect("Once per turn: You can discard 1 card; look at your opponent's hand and choose 1 monster; if you control no monster with ATK as high as its ATK, take 500 damage.", [
      move(pick('hand', 'mine', { kind: 'card' }), 'graveyard', { cost: true, discard: true }), { do: 'look' }, lp('me', -500)], once())] },
  'Destiny HERO - Dasher': some(['One time only, when you draw a Monster Card during your Draw Phase while this card is in your Graveyard: You can reveal it; Special Summon it.'], [
    effect('One time only, when you draw a monster during your Draw Phase while this card is in your Graveyard: You can reveal it; Special Summon it.', [summon(pick('hand', 'mine', { kind: 'monster' }))],
      { from: ['graveyard'], limit: { per: 'duel', index: 1 }, whenText: 'when you draw a monster in your Draw Phase (choose that monster)', timing: { turn: 'mine', phases: ['draw'] } })]),
  'Mecha Phantom Beast O-Lion': some('You can banish this card from your Graveyard; immediately after this effect resolves, Normal Summon 1 "Mecha Phantom Beast" monster from your hand.', [
    effect('You can banish this card from your Graveyard; you can Normal Summon 1 "Mecha Phantom Beast" monster from your hand, in addition to your Normal Summon.', [move({ ...SELF, from: ['graveyard'] }, 'banished', { cost: true }), { do: 'bonusNormal', name: 'Mecha Phantom Beast' }], { from: ['graveyard'], ...hard(1) })]),
  'Machina Fortress': some(['You can discard Machine monster(s) whose total Levels equal 8 or more, then Special Summon this card (from your hand or GY).', "Before resolving an opponent's monster effect that targets this face-up card, look at your opponent's hand"], [
    effect('You can discard Machine monsters whose total Levels equal 8 or more, then Special Summon this card from your hand or GY.', [
      move(pick('hand', 'mine', { kind: 'monster', race: 'Machine' }, { n: MANY, upTo: true, minTotalLevel: 8 }), 'graveyard', { cost: true, discard: true, say: 'Discard Machine monsters whose total Levels equal 8 or more' }),
      summon({ ...SELF, from: ['hand', 'graveyard'] })], { from: ['hand', 'graveyard'] }),
    effect("Before resolving an opponent's monster effect that targets this face-up card: Look at your opponent's hand and discard 1 card from it.", [move(pick('hand', 'theirs', { kind: 'card' }), 'graveyard', { discard: true })], { whenText: "when an opponent's monster effect targets this card", noResponse: true })]),
  'Number C107: Neo Galaxy-Eyes Tachyon Dragon': { effects: [
    effect('Once per turn: You can detach 1 Xyz Material from this card; until the end of this turn, negate the effects of all other face-up cards on the field, also your opponent cannot activate cards or effects on the field.', [
      detach(), { do: 'negate', pick: all('monsters', 'either', { other: true, faceUp: true, kind: 'monster' }), untilEndOfTurn: true }, { do: 'negate', pick: all('spelltraps', 'either', { other: true, faceUp: true, kind: 'card' }), untilEndOfTurn: true }], once()),
    effect('If this card has "Number 107: Galaxy-Eyes Tachyon Dragon" as material: You can Tribute 2 monsters; this card can make up to 3 attacks on monsters during each Battle Phase this turn.', [
      move(pick('monsters', 'mine', { kind: 'monster' }, { n: 2 }), 'graveyard', { cost: true, tribute: true }), { do: 'attackTwice', pick: SELF, extraOfLast: true, monstersOnly: true }],
      { materialNeeds: { filter: { name: 'Number 107: Galaxy-Eyes Tachyon Dragon' }, text: 'Number 107: Galaxy-Eyes Tachyon Dragon' } })] },
  'Number C101: Silent Honor DARK': { keepText: true, replaces: true, sample: 'If this card is Special Summoned this way, it cannot attack for the rest of this turn.', covers: [/^If this card is Special Summoned this way, it cannot attack for the rest of this turn/i, /^When this card is destroyed and sent to the (?:GY|Graveyard) while it has Xyz Material/i, /^"Number 101: Silent Honor ARK" must be in your/i],
    effects: [effect('When this card is destroyed and sent to the Graveyard while it had Xyz Material, with "Number 101: Silent Honor ARK" in your Graveyard: You can Special Summon it, then gain LP equal to its original ATK. It cannot attack this turn.', [
      summon({ ...SELF, from: ['graveyard'] }, null, { noAttackThisTurn: true }), lp('me', 0, { equalTo: 'atk', ofSelf: true, sign: 1, ifDone: true })],
      { from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, left: { to: 'graveyard', hadMaterial: true }, needs: { filter: { names: ['Number 101: Silent Honor ARK'] }, n: 1, zone: 'graveyard', text: '"Number 101: Silent Honor ARK" in your graveyard' } })] },
  'Dark Necrofear': some(['During the End Phase, if this card is in your GY because it was destroyed', 'Only if this card is in your GY because it was destroyed', 'While this card is equipped to a monster by this effect, take control of that monster'], [
    effect("During the End Phase, if this card is in your GY because it was destroyed in your Monster Zone by an opponent's card this turn: Target 1 face-up monster your opponent controls; equip this card to it, and take control of it while it is equipped.", [{ do: 'equipSelf', pick: target('theirs') }],
      { from: ['graveyard'], trigger: 'phase', phase: 'end', left: { to: 'graveyard', from: 'monsters', destroyed: true, byOpponent: true, thisTurn: true } })]),
  'Hieratic Sun Dragon Overlord of Heliopolis': { effects: [effect('Once per turn: You can detach 1 material; Tribute any number of monsters from your hand and/or field, then destroy an equal number of cards on the field.', [
    detach(), move(pick(['hand', 'monsters'], 'mine', { kind: 'monster' }, { n: MANY, upTo: true }), 'graveyard', { tribute: true, say: 'Tribute any number of monsters from your hand and/or field' }),
    destroy(pick(['monsters', 'spelltraps'], 'either', { kind: 'card' }, { n: MOVED_N }))], once())] },
  'Magical Hats': { effects: [spell("During your opponent's Battle Phase: Hide 1 monster you control among 2 Spell/Trap Cards from your Deck, all face-down in Defense Position. The 2 cards are destroyed at the end of the Battle Phase.",
    [{ do: 'magicHats', say: 'Shuffle 1 monster you control with 2 Spell/Trap Cards from your Deck, face-down in Defense Position' }], { timing: { turn: 'opponent', phases: ['battle'] } })] },
  'The Shallow Grave': { effects: [spell('Each player Special Summons 1 monster from their GY in face-down Defense Position.', (() => { const s = summon(pick('graveyard', 'mine', { kind: 'monster' }, { target: true }), 'set'); return [s, { do: 'theirStep', step: s }]; })())] },
  'Cyber Dragon Drei': some('When this card is Normal Summoned: You can make all "Cyber Dragon" you currently control become Level 5.', [
    effect('When this card is Normal Summoned: You can make all "Cyber Dragon" you currently control become Level 5.', [{ do: 'level', pick: all('monsters', 'mine', { kind: 'monster', faceUp: true, names: ['Cyber Dragon'] }), set: 5 }], { trigger: 'summoned', how: 'normal' })]),
  'Vampire Lord': some('If this card inflicts battle damage to your opponent: Declare 1 type of card (Monster, Spell, or Trap); your opponent sends 1 card of that type from their Deck to the GY.', [
    effect('If this card inflicts battle damage to your opponent: Declare 1 type of card (Monster, Spell, or Trap); your opponent sends 1 card of that type from their Deck to the GY.', [
      { do: 'declare', what: 'kind', say: 'Declare Monster, Spell or Trap' }, { do: 'theirStep', step: move(pick('deck', 'mine', { kind: DECLARED }), 'graveyard'), say: 'Your opponent sends 1 card of that type from their Deck to the graveyard' }], { trigger: 'battleDamage' })]),
  'Number 92: Heart-eartH Dragon': some(["During your opponent's End Phase: You can detach 1 Xyz Material from this card; banish all cards your opponent", 'If this card is destroyed while it has Xyz Material: You can Special Summon', 'When you do: It gains 1000 ATK for every card currently banished'], [
    effect("During your opponent's End Phase: You can detach 1 Xyz Material from this card; banish all cards your opponent controls that were Normal or Special Summoned, or Set, this turn.", [detach(), move(all(['monsters', 'spelltraps'], 'theirs', { kind: 'card', arrived: true }), 'banished')], { trigger: 'phase', phase: 'end', turn: 'theirs' }),
    effect('If this card is destroyed while it has Xyz Material: You can Special Summon this card from the Graveyard, and it gains 1000 ATK for every card currently banished.', [
      summon({ ...SELF, from: ['graveyard'] }), stats('self', 1000, 0, null, { per: { places: [{ zone: 'banished', side: 'mine' }, { zone: 'banished', side: 'theirs' }], filter: { kind: 'card' }, text: 'banished card' }, ifDone: true })],
      { from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, left: { to: 'graveyard', hadMaterial: true } })]),
  'Blackwing Armor Master': some("You can remove all Wedge Counters from your opponent's monsters; the ATK and DEF of those monsters", [
    effect("You can remove all Wedge Counters from your opponent's monsters; the ATK and DEF of those monsters become 0 until the end of this turn.", [
      stats(all('monsters', 'theirs', { kind: 'monster', faceUp: true, hasCounters: true }), 0, 0, 'turn', { set: { atk: 0, def: 0 } }), { do: 'clearCounters', pick: all('monsters', 'theirs', { kind: 'monster', faceUp: true, hasCounters: true }), say: "Remove all Wedge Counters from your opponent's monsters" }])]),
  'Lyla, Lightsworn Sorceress': some("You can target 1 Spell/Trap your opponent controls; this card's battle position cannot be changed until the end of your next turn", [
    effect('You can target 1 Spell/Trap your opponent controls; change this card from Attack Position to Defense Position (its position is locked until the end of your next turn), and destroy that target.', [
      { do: 'position', pick: SELF, to: 'defense' }, { do: 'mark', self: true, set: { positionLockUntil: { plus: 2 } }, say: "Its battle position can't be changed until the end of your next turn" },
      destroy(pick('spelltraps', 'theirs', { kind: 'spelltrap' }, { target: true }))], { turnNeeds: { selfAttack: true } })]),
  'Shared Ride': { effects: [spell("For the rest of this turn, each time a card(s) is added from the Main Deck or GY to your opponent's hand, except by drawing them, you immediately draw 1 card.", [{ do: 'lockSelf', kind: 'sharedRide', say: "This turn, draw 1 card each time your opponent adds a card from their Deck or graveyard to their hand" }], hard())] },
  'Crystal Beast Sapphire Pegasus': crystal([{ samples: ['When this card is Summoned: You can place 1 "Crystal Beast" monster from your hand, Deck, or GY'], effects: [
    effect('When this card is Summoned: You can place 1 "Crystal Beast" monster from your hand, Deck, or GY, face-up in your Spell & Trap Zone as a Continuous Spell.',
      [{ do: 'placeSpell', pick: pick(['hand', 'deck', 'graveyard'], 'mine', { kind: 'monster', named: 'Crystal Beast' }), crystal: true, say: 'Place 1 "Crystal Beast" monster from your hand, Deck or graveyard face-up in your Spell & Trap Zone' }], { trigger: 'summoned', how: 'all' })] }]),
  ...Object.fromEntries(['Crystal Beast Ruby Carbuncle', 'Crystal Beast Amethyst Cat', 'Crystal Beast Emerald Tortoise', 'Crystal Beast Topaz Tiger', 'Crystal Beast Amber Mammoth', 'Crystal Beast Cobalt Eagle'].map((n) => [n, crystal()])),
  'Stardust Spark Dragon': { effects: [effect('Once per turn (Quick Effect): You can target 1 face-up card you control; once during this turn, it cannot be destroyed by battle or card effects.', [
    { do: 'mark', pick: pick(['monsters', 'spelltraps'], 'mine', { kind: 'card', faceUp: true }, { target: true }), set: { protectedOnce: 'turn' }, say: "Target 1 face-up card you control: once this turn, it can't be destroyed by battle or card effects" }], once())] },
  'Black Garden': some('You can target 1 monster in your GY with ATK equal to the total ATK of all Plant monsters on the field; destroy this card and as many Plant monsters', [
    spell('You can target 1 monster in your GY with ATK equal to the total ATK of all Plant monsters on the field; destroy this card and all Plant monsters on the field, then Special Summon that target.', [
      { do: 'choose', pick: pick('graveyard', 'mine', { kind: 'monster' }, { target: true, atkOfPlants: true }) }, destroy(all('monsters', 'either', { kind: 'monster', faceUp: true, race: 'Plant' })),
      destroy({ ...SELF, from: ['spelltraps'] }), summon(pick('graveyard', 'mine', { kind: 'monster' }, { target: true }), null, { sameTarget: true, markOnSummon: 'byBlackGarden' })])]),
  'Raviel, Lord of Phantasms': some(['If your opponent Normal Summons a monster(s): Special Summon 1 "Phantasm Token"', 'Once per turn: You can Tribute 1 monster; this card gains ATK equal to the original ATK'], [
    effect('If your opponent Normal Summons a monster: Special Summon 1 "Phantasm Token", but it cannot declare an attack.', [{ do: 'token', n: 1, side: 'mine', token: PHANTASM, position: null, noAttack: 'Raviel, Lord of Phantasms' }], { trigger: 'otherSummoned', watched: { side: 'theirs', how: ['normal'], filter: { kind: 'monster' } } }),
    effect("Once per turn: You can Tribute 1 monster; this card gains ATK equal to the Tributed monster's original ATK, until the end of this turn.", [move(pick('monsters', 'mine', { kind: 'monster' }, { notSelf: true }), 'graveyard', { cost: true, tribute: true }),
      stats('self', 0, 0, 'turn', { equal: { of: 'last', stats: ['atk'], from: ['atk'], original: true, half: false, sign: 1, set: false } })], once(1))]),
  'Reaper of the Cards': { effects: [effect('FLIP: Select 1 Trap Card on the field and destroy it. (A Set card is revealed, and stays if it is a Spell.)', [destroy(pick('spelltraps', 'either', { kind: 'spelltrap', trapOrSet: 'trap' }), { onlyKind: 'trap', say: 'Destroy 1 Trap Card on the field (a Set card is revealed first)' })], { trigger: 'flip', from: ['monsters', 'graveyard'] })] },
  'Armed Ninja': { effects: [effect('FLIP: Target 1 Spell Card on the field; destroy that target. (A Set card is revealed, and stays if it is a Trap.)', [destroy(pick('spelltraps', 'either', { kind: 'spelltrap', trapOrSet: 'spell' }, { target: true }), { onlyKind: 'spell', say: 'Destroy 1 Spell Card on the field (a Set card is revealed first)' })], { trigger: 'flip', from: ['monsters', 'graveyard'] })] },
  'De-Spell': { effects: [spell('Target 1 face-up Spell, or 1 Set Spell/Trap, on the field; destroy that target if it is a Spell.', [destroy(pick('spelltraps', 'either', { kind: 'spelltrap', trapOrSet: 'spell' }, { target: true }), { onlyKind: 'spell', say: 'Destroy 1 Spell Card on the field (a Set card is revealed first)' })])] },
  'Dragged Down into the Grave': { effects: [spell("Both players reveal their hands, each chooses 1 card from their opponent's hand, then those cards are discarded, then both players draw 1 card.", (() => { const s = move(pick('hand', 'theirs', { kind: 'card' }), 'graveyard', { discard: true }); return [s, { do: 'theirStep', step: s }, { do: 'draw', n: 1 }, { do: 'drawTheirs', n: 1 }]; })())] },
  'Brotherhood of the Fire Fist - Tiger King': { effects: [
    effect('When this card is Xyz Summoned: You can Set 1 "Fire Formation" Spell/Trap directly from your Deck.', [move(pick('deck', 'mine', { kind: 'spelltrap', named: 'Fire Formation' }), 'spelltraps')], { trigger: 'summoned', how: 'xyz' }),
    effect("Once per turn: You can detach 1 material; negate the effects of all face-up Effect Monsters on the field, except Beast-Warriors, until the end of your opponent's turn.", [detach(), { do: 'negate', pick: all('monsters', 'either', { kind: 'monster', faceUp: true, notRace: 'Beast-Warrior' }), untilEndOfTurn: true, turns: 1 }], once(1)),
    effect('When this card is sent from the field to the GY: You can send 3 "Fire Formation" Spells/Traps you control to the GY; Special Summon 2 Level 4 or lower Beast-Warrior monsters with the same ATK from your Deck in Defense Position.', [
      move(pick('spelltraps', 'mine', { kind: 'spelltrap', named: 'Fire Formation' }, { n: 3 }), 'graveyard', { cost: true }), summon(pick('deck', 'mine', { kind: 'monster', race: 'Beast-Warrior', levelMax: 4 }, { n: 2, sameAtk: true }), 'defense')], { from: ['graveyard'], trigger: 'graveyard', fromField: true })] },
  'Uria, Lord of Searing Flames': some(['Once per turn: You can target 1 Set Spell/Trap your opponent controls; destroy that target.', "Neither player can activate Spell/Trap Cards in response to this effect's activation"], [
    effect('Once per turn: You can target 1 Set Spell/Trap your opponent controls; destroy that target. Neither player can activate Spell/Trap Cards in response.', [destroy(pick('spelltraps', 'theirs', { kind: 'spelltrap', faceDown: true }, { target: true }))], { monstersOnlyRespond: true, ...once() })]),
  'Fusion Gate': { effects: [spell('The turn player can Fusion Summon 1 Fusion Monster from their Extra Deck, by banishing Fusion Materials listed on it from their hand or field.', [{ do: 'fusion', filter: { kind: 'monster', frame: 'fusion' }, materials: { from: ['hand', 'monsters'], side: 'mine', to: 'banished' } }], { timing: { turn: 'mine', phases: ['main1', 'main2'] } })] },
  'Galaxy Knight': some(['If Summoned this way: Target 1 "Galaxy-Eyes Photon Dragon" in your GY (if possible)', 'This ATK decrease lasts until the end of this turn'], [
    effect('If Normal Summoned without Tributing: This card loses 1000 ATK until the end of this turn, and Special Summon 1 "Galaxy-Eyes Photon Dragon" from your GY in Defense Position.', [stats('self', -1000, 0, 'turn'), summon(pick('graveyard', 'mine', { kind: 'monster', names: ['Galaxy-Eyes Photon Dragon'] }, { target: true }), 'defense')], { trigger: 'summoned', how: 'normal', noTributes: true })]),
  'Delinquent Duo': { effects: [spell('Pay 1000 LP; your opponent discards 1 random card, then discards 1 more card of their choice.', [lp('me', -1000, { cost: true }), move(pick('hand', 'theirs', { kind: 'card' }, { random: true }), 'graveyard', { discard: true }), move(pick('hand', 'theirs', { kind: 'card' }, { theirChoice: true }), 'graveyard', { discard: true })])] },
  'Castle of Dark Illusions': some('FLIP: All Zombie-Type monsters gain 200 ATK and DEF.', [effect('FLIP: All Zombie-Type monsters gain 200 ATK and DEF, and 200 more during each of your next 4 Standby Phases, while this card is face-up.', [{ do: 'lasting', say: 'Zombie monsters gain 200 ATK and DEF, and 200 more in each of your next 4 Standby Phases' }], { trigger: 'flip' })]),
  'Painful Choice': { effects: [spell('Show 5 cards from your Deck to your opponent; they choose 1: add it to your hand and send the rest to the Graveyard.', [{ do: 'revealPick', pick: pick('deck', 'mine', { kind: 'card' }, { n: 5 }), chooser: 'opponent', question: 'Choose the 1 card they add to their hand (the rest go to the graveyard)', rest: 'graveyard', say: 'Show 5 cards from your Deck: your opponent chooses 1 for your hand, and the rest go to the graveyard' }])] },
  'Power Tool Dragon': some('Once per turn: You can reveal 3 Equip Spell Cards from your Deck, then your opponent randomly adds 1 of them to your hand', [
    effect('Once per turn: You can reveal 3 Equip Spells from your Deck; 1 of them, at random, is added to your hand, and the rest are shuffled back.', [{ do: 'revealPick', pick: pick('deck', 'mine', { kind: 'spell', sub: 'Equip' }, { n: 3 }), chooser: 'random', rest: 'deck', say: 'Reveal 3 Equip Spells from your Deck; add 1 of them, at random, to your hand' }], once())]),
  'Blackwing - Steam the Cloak': some(['If this card is in your Graveyard: You can Tribute 1 monster; Special Summon this card from the Graveyard.', 'If this card Summoned this way is used as a Synchro Material Monster'], [
    effect('If this card is in your Graveyard: You can Tribute 1 monster; Special Summon this card from the Graveyard. Its other Synchro Materials must then be "Blackwing" monsters.', [move(pick('monsters', 'mine', { kind: 'monster' }), 'graveyard', { cost: true, tribute: true }), summon({ ...SELF, from: ['graveyard'] }, null, { markOnSummon: 'steamCloak' })], { from: ['graveyard'], limit: { hard: true, per: 'duel', index: 1 } })]),
  'Nightmare Wheel': some(['Activate this card by targeting 1 monster your opponent controls; it cannot attack or change its battle position.', 'When it leaves the field, destroy this card'], [
    spell('Activate this card by targeting 1 monster your opponent controls; it cannot attack or change its battle position.', [{ do: 'noAttackWhile', pick: target('theirs'), tie: true, say: "Target 1 monster your opponent controls: it can't attack or change its battle position" }], { whileUp: true })]),
  'Destiny Board': some("Once per turn, during your opponent's End Phase: Place 1 \"Spirit Message\" card from your hand or Deck", [
    spell('During your opponent\'s End Phase: Place the next "Spirit Message" card from your hand or Deck face-up in your Spell & Trap Zone.', [{ do: 'placeSpell', pick: pick(['hand', 'deck'], 'mine', { kind: 'spelltrap' }, { nextMessage: true }), say: 'Place the next "Spirit Message" card from your hand or Deck in your Spell & Trap Zone' }], { trigger: 'phase', phase: 'end', turn: 'theirs', noResponse: true })]),
  'Aqua Spirit': some(["During each of your opponent's Standby Phases", 'Once changed, the monster must remain in this position'], [
    effect("During each of your opponent's Standby Phases: You can change the battle position of 1 of your opponent's face-up monsters; it must stay in that position this turn.", [
      { do: 'position', pick: pick('monsters', 'theirs', { kind: 'monster', faceUp: true }), to: 'other' }, { do: 'mark', pick: pick('monsters', 'theirs', { kind: 'monster', faceUp: true }), sameTarget: true, set: { noPositionTurn: 'turn' }, say: "It can't change its battle position this turn" }], { trigger: 'phase', phase: 'standby', turn: 'theirs' })]),
  'Nitro Warrior': some(["If this attacking card destroys an opponent's monster by battle, after damage calculation: You can target 1 face-up Defense Position"], [
    effect("If this attacking card destroys an opponent's monster by battle: You can target 1 face-up Defense Position monster your opponent controls; change it to Attack Position, then this card can make a second attack in a row, on that monster.", [
      { do: 'position', pick: target('theirs', { defensePosition: true }), to: 'attack' }, { do: 'attackTwice', pick: SELF, monstersOnly: true }], { trigger: 'battleKill' })]),
  'Armory Arm': some(['Once per turn, you can either: Target 1 monster on the field; equip this card to that target, OR: Unequip this card', 'If that target destroys a monster by battle and sends it to the'], [
    effect('Once per turn: You can target 1 monster on the field; equip this card to that target.', [{ do: 'equipSelf', union: true, pick: target('either', {}, { notSelf: true }) }], once()),
    spell('Once per turn: You can unequip this card and Special Summon it in Attack Position.', [{ do: 'unionUnequip', pick: { self: true, from: ['spelltraps'], side: 'mine', filter: {}, n: 1 } }], once()),
    spell("If that target destroys a monster by battle and sends it to the Graveyard: Inflict damage to your opponent equal to the destroyed monster's ATK.", [{ do: 'choose', pick: { ...battled(), from: ['graveyard'] } }, lp('opponent', 0, { equalTo: 'atk', sign: -1 })], { trigger: 'equippedKill' })]),
  'Gilasaurus': { effects: [effect('You can Special Summon this card from your hand. If you do, your opponent can Special Summon 1 monster from their GY.', [summon({ ...SELF, from: ['hand'] }), { do: 'theirStep', theyMay: true, step: summon(pick('graveyard', 'mine', { kind: 'monster' })), say: 'Your opponent can Special Summon 1 monster from their graveyard' }], { from: ['hand'] })] },
  'Exodius the Ultimate Forbidden Lord': some(['Must be Special Summoned (from your hand) by shuffling all monsters in your', 'When this card declares an attack: Send 1 monster from your hand or Deck to the'], [
    effect('Special Summon this card from your hand by shuffling all monsters in your Graveyard into the Deck.', [move(all('graveyard', 'mine', { kind: 'monster' }), 'deck', { cost: true }), summon({ ...SELF, from: ['hand'] })], { from: ['hand'] }),
    effect('When this card declares an attack: Send 1 monster from your hand or Deck to the Graveyard.', [move(pick(['hand', 'deck'], 'mine', { kind: 'monster' }), 'graveyard', { sentMark: 'sentByExodius' })], { trigger: 'attacks' })]),
  'Neo Galaxy-Eyes Photon Dragon': { effects: [
    effect('If this card is Xyz Summoned using "Galaxy-Eyes Photon Dragon" as a material: Negate the effects of all other face-up cards on the field.', [{ do: 'negate', pick: all('monsters', 'either', { other: true, faceUp: true, kind: 'monster' }) }, { do: 'negate', pick: all('spelltraps', 'either', { other: true, faceUp: true, kind: 'card' }) }], { trigger: 'summoned', how: 'xyz', withMaterial: 'Galaxy-Eyes Photon Dragon' }),
    effect('Once per turn: You can detach 1 material; detach all materials from monsters your opponent controls, then this card gains 500 ATK for each, also it can attack up to that many times during each Battle Phase this turn.', [
      detach(), { do: 'stripMaterials', pick: all('monsters', 'theirs', { kind: 'monster', faceUp: true, hasMaterial: true }), say: 'Detach all materials from monsters your opponent controls' }, stats('self', 500, 0, null, { perMoved: true, keepMoved: true }), { do: 'attackTwice', pick: SELF, attacksOfMoved: true }], once(1))] },
  'Exchange': { effects: [spell("Both players add 1 card from each other's hand to their hand.", (() => { const s = { do: 'takeCard', pick: pick('hand', 'theirs', { kind: 'card', notExchanged: true }), say: "Add 1 card from your opponent's hand to your hand" }; return [s, { do: 'theirStep', step: s }]; })())] },
  'Makyura the Destructor': { effects: [effect('If this card is sent from the Monster Zone to the GY: You can activate 1 Trap Card from your hand this turn.', [{ do: 'lockSelf', kind: 'trapFromHand', say: 'You can activate 1 Trap Card from your hand this turn' }], { from: ['graveyard'], trigger: 'graveyard', fromField: true, ...hard() })] },
  'Wall of Revealing Light': { effects: [spell('Activate by paying any multiple of 1000 Life Points. Monsters your opponent controls cannot attack if their ATK is less than or equal to the amount you paid.', [{ do: 'payMultiple', unit: 1000, say: "Pay any multiple of 1000 LP: your opponent's monsters with that much ATK or less can't attack" }], { whileUp: true })] },
  'Cold Wave': { effects: [spell('At the start of Main Phase 1: Until your next turn, neither player can play or Set any Spell or Trap Cards.', [{ do: 'lockBoth', kind: 'noSpellTrap', turns: [0, 1], say: 'Until your next turn, neither player can play or Set Spell or Trap Cards' }], { timing: { turn: 'mine', phases: ['main1'] } })] },
  'The Light - Hex-Sealed Fusion': hexSealed('LIGHT'),
  'The Dark - Hex-Sealed Fusion': hexSealed('DARK'),
  'The Earth - Hex-Sealed Fusion': hexSealed('EARTH'),
  'Garoth, Lightsworn Warrior': { effects: [effect('Each time a card(s) is sent from your Deck to the GY by the effect of another "Lightsworn" monster you control: Send the top 2 cards of your Deck to the GY, then draw 1 card for each "Lightsworn" monster sent.', [{ do: 'mill', n: 2 }, { do: 'draw', n: 1, perLast: { filter: { kind: 'monster', named: 'Lightsworn' } }, say: 'Draw 1 card for each "Lightsworn" monster sent' }],
    { whenText: 'when a card was sent from your Deck to the graveyard by the effect of another "Lightsworn" monster you control' })] },
  'Ordeal of a Traveler': { effects: [spell("When an opponent's monster declares an attack: Your opponent calls the type of 1 random card in your hand (Monster, Spell, or Trap), and if they call it wrong, return the attacking monster to the hand.", [
    { do: 'theirGuess', say: 'Your opponent calls the type of 1 random card in your hand; if they are wrong' }, move(battled({ kind: 'monster' }), 'hand')], { trigger: 'attackDeclared', onYourMonster: true, orDirect: true })] },
  'Super Rejuvenation': { effects: [spell('During the End Phase of this turn, draw cards equal to the number of Dragon monsters you discarded or Tributed this turn.', [{ do: 'atEnd', kind: 'drawDragons', say: 'In the End Phase, draw 1 card for each Dragon monster you discarded or Tributed this turn' }])] },
};
