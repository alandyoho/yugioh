// The shape of every effect step: which kinds there are, and what each may say. The readers
// (card-actions.js), the per-card handlers and the steps themselves are plain objects, so a
// misspelt setting or a Type written the wrong way ("Machine-Type") would otherwise just never
// match anything. test/step-shapes.test.js checks every card and handler against this.
//
//   stepProblems(step) -> ['move.pick.filter: unknown "facUp"', ...] ([] when it's fine)
//
// Adding a step or a setting: add it here too, with its type ('string', 'number', 'boolean',
// 'array', 'object', 'null', or several with | between them).
import { ALL_TYPES, ALL_ATTRIBUTES, DECLARED } from './card-actions.js';

// What any step may carry.
const COMMON = {
  pick: 'object', cost: 'boolean', ifRoll: 'array', ifControl: 'object', ifMoved: 'boolean', saidRoll: 'boolean', nRolled: 'boolean', setSaid: 'boolean', timesSaid: 'boolean', ifKinds: 'number', addPicks: 'boolean', say: 'string', ifDone: 'boolean', unlessDone: 'boolean', sameTarget: 'boolean',
  coinWrong: 'boolean', per: 'object', n: 'number|string', kind: 'string', ifHandHas: 'object', ifHandLacks: 'object', ifOwns: 'string', unlessGrave: 'string', ifTotal: 'number', maxRollTimes: 'number', setAtkOfLastNow: 'boolean', halfTheirLp: 'boolean', liveSum: 'boolean', ifLowerChosen: 'boolean',
};

export const STEPS = {
  atEnd: { amount: 'number' },
  attach: { attachToLast: 'boolean', attachSelf: 'boolean' },
  attachThis: {},
  attackDirect: {},
  attackTwice: { orNone: 'boolean', monstersOnly: 'boolean', attacksOfMoved: 'boolean', extraOfLast: 'boolean', extraMonsters: 'boolean', sameTarget: 'boolean' },
  battleMod: { mod: 'string', revives: 'boolean', summons: 'boolean' },
  blockZones: { side: 'string', rows: 'array', until: 'string', of: 'string', named: 'string' },
  bottomCard: {},
  bonusNormal: {
    name: 'string', except: 'string', optional: 'boolean', times: 'number', attribute: 'string',
    many: 'boolean', race: 'string', level: 'number', normal: 'boolean',
  },
  choose: { ifEquips: 'boolean', optional: 'boolean', reveal: 'boolean', tie: 'boolean', saysLevel: 'boolean' },
  clearCounters: {},
  coin: { times: 'number', atLeast: 'number', wrong: 'boolean', faces: 'boolean' },
  comeBack: { when: 'string', position: 'string' },
  copyCard: { ontoLast: 'boolean', ifLastIs: 'object', atk: 'boolean', stays: 'boolean', stats: 'boolean' },
  copyChosen: { ofMonster: 'boolean', thenBanish: 'boolean', noCost: 'boolean', ifLastIs: 'object' },
  counter: { shield: 'boolean', perDamage: 'number', perTributed: 'string' },
  iChoose: { options: 'array', steps: 'array', upTo: 'number', upToTributed: 'string' },
  swapLp: {},
  theyPickAttribute: { of: 'string', ask: 'string' },
  declare: { own: 'boolean', what: 'string', any: 'boolean', also: 'boolean', max: 'number', times: 'number', perOwnGrave: 'string' },
  declareAny: { times: 'number' },
  declareName: { where: 'string', otherwise: 'string' },
  detach: { from: 'string', anyNumber: 'boolean' },
  die: { unless: 'array', rolls: 'number' },
  distribute: {},
  draw: {
    show: 'boolean', ifLastIs: 'object', countersOfLast: 'boolean', upToHand: 'number', coinRight: 'boolean',
    drawOfSide: 'string', perLast: 'object', lpDiff: 'number', countersPer: 'number',
  },
  drawTheirs: { drawOfSide: 'string', upToHand: 'number' },
  endBattle: { ifLastIs: 'object' },
  equipHere: { host: 'boolean', toLast: 'boolean' },
  equipSelf: { fromZones: 'array', union: 'boolean', optional: 'boolean' },
  equipTo: { max1: 'boolean', onLast: 'boolean', spread: 'boolean', union: 'boolean' },
  excavateTop: { shuffleBack: 'boolean', dude: 'boolean', declaredNames: 'boolean', filter: 'object', rest: 'string', to: 'string', takeAll: 'boolean', chooseN: 'boolean', tally: 'boolean', shuffle: 'boolean', look: 'boolean', perTheirs: 'boolean', askRest: 'boolean', same: 'boolean' },
  fieldSpell: { ifLastIs: 'object' },
  fusion: {
    filter: 'object', materials: 'object', endPhase: 'string', powerBond: 'boolean', untargetable: 'boolean', effectProof: 'boolean',
  },
  gatherEquips: {},
  gain: { stat: 'string', totalOf: 'string' },
  handTrap: { name: 'string' },
  heroEmerges: {},
  hold: {},
  keepDeclared: { what: 'string', also: 'boolean' },
  lasting: { text: 'string' },
  later: {
    toMine: 'boolean', gain: 'number', allRace: 'string', allBut: 'string', allOf: 'object', unlessXyz: 'boolean',
    at: 'string', whose: 'string', nth: 'number', self: 'boolean', thisTurn: 'boolean', doubleAtk: 'boolean',
    banishAll: 'boolean', damage: 'number', withSelf: 'boolean', gainPerMaterial: 'number', counted: 'boolean', reviveGain: 'object', atkDamage: 'boolean', whileSelf: 'boolean', amount: 'number',
  },
  level: {
    levelCap: 'number',
    killed: 'boolean',
    set: 'number', levelOfLast: 'boolean', of: 'object', ofWords: 'string', by: 'number', perPicked: 'boolean',
    untilEndPhase: 'boolean', choose: 'number', chooseMin: 'number', optional: 'boolean', perMoved: 'boolean', until: 'string', combine: 'string', byLevelOfLast: 'number', byHand: 'boolean', sumOthers: 'boolean', paid: 'boolean', perPaid: 'number',
  },
  lockBoth: { turns: 'array', extra: 'object', throughEnd: 'number', kinds: 'array' },
  lockOpponent: { when: 'string', level: 'number' },
  lockSelf: {},
  look: { setCards: 'boolean', setMonsters: 'boolean' },
  lookTop: {},
  lp: {
    who: 'string', amount: 'number|string', equalTo: 'string', original: 'boolean', sign: 'number', ownDamage: 'boolean',
    half: 'boolean', needsPick: 'boolean', lostAtk: 'number', ifLastIs: 'object', keep: 'number',
    gainSelf: 'boolean', ofSelf: 'boolean', levelTimes: 'number', atkDiffOfLast: 'number',
    highestOfLast: 'number', higherOfLast: 'number', momentGap: 'number', battleGap: 'number', overDef: 'number', perHit: 'number', halfPaidLastTurn: 'boolean', become: 'number', ofDamage: 'number', lpGap: 'boolean',
    countersLeft: 'number', countersOfLast: 'number', coinRight: 'boolean', ifTributed: 'object', ofAll: 'boolean', times: 'number',
    chainTimes: 'number', perLast: 'object', sumLevels: 'number', ofEquipped: 'boolean',
  },
  magicHats: {},
  mark: { self: 'boolean', set: 'object', coinRight: 'boolean' },
  tuckTop: {},
  mill: { choose: 'boolean', to: 'string' },
  millTheirs: { to: 'string' },
  move: {
    summonAs: 'object',
    to: 'string', position: 'null|string', bond: 'boolean', tribute: 'boolean', noAttackThisTurn: 'boolean', neverAttacks: 'boolean', sends: 'boolean',
    destroy: 'boolean', endPhase: 'string', control: 'boolean', whileFaceUp: 'boolean', top: 'boolean',
    discard: 'boolean', holds: 'boolean', banishOnLeave: 'boolean', zero: 'object', comesBack: 'object',
    negateSummoned: 'boolean', untilEndPhase: 'boolean', untilMyEnd: 'boolean', directWhenTaken: 'boolean', toTheirs: 'boolean',
    give: 'boolean', markOnSummon: 'object|string', onlyKind: 'string', bottom: 'boolean', askEnd: 'boolean',
    noSynchroMaterial: 'boolean', noSynchroNow: 'boolean', noSynchroEver: 'boolean', optional: 'boolean', levelPlusOfLast: 'boolean', faceDown: 'boolean',
    sentMark: 'string', negated: 'boolean', ifLastIs: 'object', setFromLast: 'object', ifLink: 'array',
    tiedTo: 'string', sparesTraps: 'boolean', gated: 'boolean|string', toOwnerOfLast: 'boolean', halveOnSummon: 'boolean|string', keepMoved: 'boolean', rankUp: 'object',
    noDirectAttack: 'boolean', battleProof: 'boolean', endPhaseTurn: 'string', noAttack: 'boolean',
    noTribute: 'boolean', backAtTheirEnd: 'boolean', attackOrSet: 'boolean', theirTribute: 'boolean',
    onto: 'null|object', defenseOrSet: 'boolean', gainOnSummon: 'object', doubleOnSummon: 'boolean', levelOnSummon: 'number', coinRight: 'boolean', returnAt: 'string',
  },
  mixSets: {},
  myGuess: {},
  nameAs: { name: 'string' },
  needCounters: {},
  negate: { untilEndOfTurn: 'boolean', tie: 'boolean', noAttack: 'boolean', turns: 'number' },
  negateAttack: {},
  noAttackTurn: { direct: 'boolean' },
  noAttackWhile: { tie: 'boolean', apart: 'boolean' },
  orderTop: { ofLevel: 'boolean', askEnd: 'boolean', ofMoved: 'boolean' },
  parley: { mode: 'string' },
  payMultiple: { unit: 'number', most: 'number', mostAtk: 'boolean' },
  peekHand: { keep: 'boolean', ifLastIs: 'object' },
  placeSpell: { ifLastIs: 'object', set: 'boolean', crystal: 'boolean' },
  position: { ifLastIs: 'object', coinRight: 'boolean', to: 'string', noFlip: 'boolean', zero: 'object' },
  protect: { battlePhase: 'boolean', anyFace: 'boolean', byOpponent: 'boolean', battle: 'boolean', effects: 'boolean', untilNext: 'boolean' },
  redirectAttack: { ifLastIs: 'object', optional: 'boolean', direct: 'boolean', self: 'boolean' },
  reequip: { onSelf: 'boolean', to: 'string', side: 'string', filter: 'object' },
  turnPlayer: { steps: 'array' },
  remind: { text: 'string' },
  returnControl: {},
  revealPick: { chooser: 'string', rest: 'string', question: 'string' },
  selfNoAttack: {},
  shiftZone: {},
  shuffleDeck: {},
  skipDraw: { theirs: 'boolean' },
  soulExchange: {},
  synchroLend: {},
  special: { name: 'string' },
  stats: { ownGain: 'boolean', original: 'boolean', powerBook: 'boolean', perTributeLevel: 'number', atkOfCardLast: 'boolean', setPerMoved: 'number', lpDiff: 'boolean',
    atk: 'number', def: 'number', until: 'boolean|null|string', perMoved: 'boolean', rolled: 'boolean',
    set: 'object', self: 'boolean', levelOfLast: 'boolean', equal: 'object', sumTributed: 'boolean',
    perOwn: 'string', perLast: 'object', tie: 'boolean', paid: 'boolean', selfGainsLost: 'boolean',
    rankSum: 'number', atkOfLastNow: 'boolean', ofDamage: 'object', atkDiffOfLast: 'number',
    countersLeft: 'number', keepMoved: 'boolean', minMoved: 'number', twiceTributed: 'boolean', halfTributed: 'string', lastIsNot: 'object',
    coinRight: 'boolean', sumAtk: 'object', sumMine: 'boolean', sumMyOthers: 'boolean', withDef: 'boolean', lastIs: 'object', tally: 'string', perMaterials: 'boolean', halfTheirLp: 'boolean', sumOriginal: 'object', sumLast: 'boolean', ofPaid: 'boolean', battleGap: 'number',
  },
  stealMaterial: {},
  stripMaterials: {},
  summonMaterials: { optional: 'boolean', only: 'string' },
  swap: {},
  swapAtk: {},
  swapAttacker: {},
  clash: {},
  lastCounter: {},
  xyzDuel: {},
  equipShot: {},
  juniors: {},
  swapControl: { withLast: 'boolean', noPosition: 'boolean' },
  synchroNow: {},
  xyzNow: { filter: 'object', using: 'string' },
  takeCard: { set: 'object' },
  bait: {},
  lastTurn: {},
  theirTop: { mode: 'string' },
  theirChoiceOf: {},
  theirGuess: {},
  theyChoose: { options: 'array', steps: 'array' },
  theyMayStop: { act: 'string', filter: 'object', amount: 'number' },
  theyDeclare: {},
  theirStep: { patient: 'boolean', tally: 'boolean', step: 'object', theyMay: 'boolean' },
  toEndPhase: {},
  token: { optionOfMarked: 'string', nSeeds: 'boolean', nMark: 'string', optionOf: 'boolean', keysOfLast: 'boolean', keysOf: 'any',
    side: 'string', token: 'object', position: 'null|string', statsOfLast: 'boolean', asMany: 'boolean', copyOfLast: 'boolean', copyNow: 'boolean', bornOfLast: 'boolean', bornFrom: 'any', levelOfLast: 'boolean',
    endPhase: 'string', upToCount: 'object', noTributeSummon: 'boolean|object|string',
    noTributeSummonTurn: 'boolean', noAttack: 'string', noSynchroMaterial: 'boolean', destroyDamage: 'number',
    highestAtk: 'boolean', statsOfDamage: 'boolean', destroyDamageFoe: 'number',
  },
  tributeNow: { normal: 'boolean', filter: 'object', setToo: 'boolean' },
  trapMonster: { likeSummoned: 'boolean', normal: 'boolean', defense: 'boolean', stats: 'object' },
  turnLock: { ifLastIs: 'object',
    theirs: 'boolean', turns: 'array', race: 'string', extra: 'object', about: 'string', name: 'string',
    coinRight: 'boolean', level: 'number',
  },
  unaffected: { kinds: 'array', stays: 'boolean' },
  // what: 'hand' (all of it), 'set' (your face-down cards on the field) or 'self' (this card in your hand, until the turn ends).
  show: { what: 'string' },
  uncounter: { min: 'number', from: 'string', named: 'string', every: 'boolean' },
  unionEquip: {},
  tradeAttack: { how: 'string', control: 'boolean' },
  unionUnequip: { eitherPosition: 'boolean', position: 'string' },
  zoneDie: {},
};

// Which cards a step can be used on.
const PICK = {
  from: 'array', side: 'string', filter: 'object', n: 'number', all: 'boolean', upTo: 'boolean',
  target: 'boolean', self: 'boolean', notRaces: 'array', notSelf: 'boolean', selfToo: 'boolean', battled: 'boolean', levelUpToBattled: 'boolean',
  random: 'boolean', atLeastSelf: 'boolean', equipped: 'boolean', theirChoice: 'boolean',
  attacker: 'boolean', notBattled: 'boolean', levelOverLast: 'number', kindOfLast: 'boolean', minTotalLevel: 'number',
  sameLevelAsLast: 'boolean', levelOfRemoved: 'boolean', look: 'boolean', battling: 'boolean',
  including: 'object', includingWords: 'string',
  key: 'string', onlyZeroAtk: 'boolean', differentNames: 'boolean', notNamesOfMine: 'boolean', hasEquip: 'boolean|string', countOf: 'object', aboveSelf: 'boolean', atkToTheirLp: 'boolean', levelOverTheirs: 'boolean',
  zeroAtkNow: 'boolean', atkMaxOfMine: 'boolean', atkPerMoved: 'number', levelMaxLastPlusSelf: 'boolean', levelSumOfLast: 'boolean', countEquips: 'boolean', copies: 'number', downTo: 'number', attributeOfLast: 'boolean', notAttributeOfLast: 'boolean', lowerOrDown: 'boolean', raceOfLast: 'boolean',
  newest: 'boolean', fill: 'boolean', nDiscarded: 'boolean', sameRankAsLast: 'boolean', usableSpell: 'boolean', nJudged: 'boolean', listedSet: 'boolean', hasUnion: 'boolean|string', unionFits: 'boolean|string', unionWorn: 'boolean', wearsNamed: 'string', wearsExactly: 'boolean', wornBySelf: 'boolean', nReturned: 'string', paidThisTurn: 'boolean', copyable: 'boolean', tuckedBySelf: 'boolean', evenSplit: 'boolean', turnedDefense: 'boolean', heldBySelf: 'boolean', wearsUnion: 'boolean', nGained: 'boolean', madeFrom: 'boolean', fillZones: 'boolean', listedByLast: 'boolean', listedAny: 'boolean', levelUpToCounters: 'boolean', notNamesOfLast: 'boolean',
  tributedFor: 'boolean', sameAtkAsLast: 'boolean', notNameOfLast: 'boolean', atkMaxDamage: 'boolean',
  levelUpToLast: 'number', capSelf: 'object', weakerThanBattled: 'boolean', atkSumOf: 'string',
  belowSelf: 'object', levelMaxOf: 'object', notLast: 'boolean', atkOfLast: 'boolean', ownColumn: 'boolean', inColumn: 'boolean',
  levelMaxOfLast: 'boolean', levelHalfOfLast: 'boolean', totalLevel: 'object', countMark: 'string', highestRank: 'boolean',
  levelsOfRoll: 'boolean', paid: 'boolean', capLast: 'object', sameName: 'boolean',
  notNameOfBattled: 'boolean', nameOfLast: 'boolean', atkOfPlants: 'boolean', levelLastPlusSelf: 'boolean',
  countLast: 'object', belowSelfNow: 'boolean', nonTunersUsed: 'boolean', usedForSelf: 'boolean', tributedForSelf: 'boolean', namesOfLast: 'boolean', offeredRest: 'boolean', purged: 'boolean', lvBelowLast: 'boolean', listedOnBattled: 'boolean', levelUnderBattled: 'boolean', levelDeclared: 'boolean', materialsOfLast: 'boolean', heldTo: 'number', sameLevel: 'number', killerNow: 'boolean', nMoved: 'boolean', nGap: 'boolean', ritualUsed: 'boolean', defMaxOfSelf: 'boolean',
  nameHasLast: 'boolean', levelOfBattled: 'boolean', rankMaxOfBattled: 'boolean', countAt: 'object', atkBelowBattled: 'boolean',
  nextMessage: 'boolean', atkTotal: 'number', amongLast: 'boolean', exactTotalLevel: 'number', usedForBattled: 'boolean', equippedMonsters: 'boolean', sameAtk: 'boolean', differentRaces: 'boolean', sameRace: 'boolean',
  nCounters: 'boolean', killedCount: 'object', levelMaxMoved: 'boolean', levelMaxSumOfLast: 'boolean', rankOfLast: 'boolean', rankSumOfLast: 'boolean', cardGap: 'boolean',
  likeLast: 'boolean', atkHalfOfLast: 'boolean', differentLevels: 'boolean',
  levelOfLast: 'boolean', belowLast: 'boolean', atkBelowLast: 'boolean', defUpToLastAtk: 'boolean', countersOfLast: 'boolean', notLevelOfLast: 'boolean', notLevelOfSelf: 'boolean', levelOfMine: 'number', namedInLast: 'string', defPerMoved: 'number', notBattling: 'boolean',
};
const FILTER = {
  summonedByNamed: 'string',
  tributeSummoned: 'boolean',
  atkMax: 'number', kind: 'string', named: 'string', race: 'string', attribute: 'string', faceUp: 'boolean',
  levelMax: 'number', names: 'array', frame: 'string', except: 'string', levelMin: 'number',
  level: 'number', rankMax: 'number', mainDeck: 'boolean', notFrame: 'string', exactName: 'boolean', other: 'boolean',
  faceDown: 'boolean', sub: 'string', defensePosition: 'boolean', anyOf: 'array', attackPosition: 'boolean',
  specialSummoned: 'boolean', gained: 'boolean', notExchanged: 'boolean', equippedToSelf: 'boolean', equippedToLast: 'boolean',
  holdsCounter: 'string', trapOrSet: 'string', defMax: 'number', notAttribute: 'string',
  cocoonMin: 'number', column: 'number', destroyedNow: 'boolean', usedAsMaterial: 'string', madeWith: 'string', killedNow: 'boolean', leftNow: 'boolean', limitNow: 'boolean', mothered: 'boolean', ribboned: 'boolean', seedsNow: 'boolean', lvBelow: 'object', bannedNow: 'boolean', notDefenseUp: 'boolean', leftByFoe: 'boolean',
  aCounter: 'boolean', levels: 'array', nameHas: 'string', extreme: 'object', defMin: 'number',
  notAnyOf: 'array', effectMonster: 'boolean', notNames: 'array', exceptNamed: 'string', atkMin: 'number',
  hasMaterial: 'boolean', materialFrame: 'string', levelChanged: 'boolean', bannedBySelf: 'boolean', defense: 'boolean', markedAs: 'string', battleLost: 'boolean|number',
  killedBySelf: 'boolean', numbers: 'array', arrived: 'boolean', battledNow: 'boolean', rank: 'number',
  nameOrMaterial: 'string', attackedTurn: 'boolean', hasCounters: 'boolean', spellCounters: 'boolean', notTuner: 'boolean',
  lostBesideSelf: 'boolean', wearer: 'string', equippedToAny: 'array', noMaterial: 'boolean', normalSummoned: 'boolean', normalSummonable: 'boolean', lists: 'string', notTaken: 'boolean', heldMonster: 'boolean', equipCard: 'boolean', taken: 'boolean', fromExtra: 'boolean',
  uidsIn: 'array', rankMin: 'number', atkChanged: 'boolean', notRace: 'string', counterOf: 'string', countersMin: 'number',
};

const ZONES = ['monsters', 'spelltraps', 'hand', 'graveyard', 'banished', 'deck', 'extraDeck', 'self'];
const VALUES = {
  from: ZONES, side: ['mine', 'theirs', 'either'],
  kind: ['monster', 'spell', 'trap', 'spelltrap', 'card', DECLARED],
  race: [...ALL_TYPES, 'Divine-Beast', 'Equip', 'Field', 'Continuous', 'Quick-Play', 'Ritual', 'Counter', 'Normal', DECLARED],
  attribute: [...ALL_ATTRIBUTES, 'DIVINE', DECLARED],
};
const POSITION_TO = ['set', 'attack', 'defense', 'other', 'flip'];
const MOVE_TO = ['field', 'spelltraps', 'hand', 'graveyard', 'banished', 'deck'];

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

function check(value, shape, path) {
  return Object.entries(value).filter(([, v]) => v !== undefined).flatMap(([key, v]) => {
    if (!Object.prototype.hasOwnProperty.call(shape, key)) return [`${path}: unknown "${key}"`];
    return shape[key].split('|').includes(typeOf(v)) ? [] : [`${path}.${key}: ${typeOf(v)}, not ${shape[key]}`];
  });
}
const oneOf = (value, allowed, path) => [value].flat()
  .filter((v) => v !== undefined && !allowed.includes(v)).map((v) => `${path}: unknown value "${v}"`);

function filterProblems(filter, path) {
  return [
    ...check(filter, FILTER, path),
    ...['kind', 'race', 'attribute'].flatMap((k) => oneOf(filter[k], VALUES[k], `${path}.${k}`)),
    ...['anyOf', 'notAnyOf'].flatMap((k) => (filter[k] || []).flatMap((f, i) => filterProblems(f, `${path}.${k}[${i}]`))),
  ];
}
function pickProblems(pick, path) {
  return [
    ...check(pick, PICK, path),
    ...['from', 'side'].flatMap((k) => oneOf(pick[k], VALUES[k], `${path}.${k}`)),
    ...(pick.filter ? filterProblems(pick.filter, `${path}.filter`) : []),
  ];
}

// What an effect may wait for: the moments triggers.js finds. A name that isn't one would never happen.
export const TRIGGERS = ['beforeDraw', 'anyBattleDamage', 'attackDeclared', 'attackTargeted', 'attackedFaceDown', 'attacks', 'banished', 'battleDamage', 'battleKill', 'battled', 'counterTrap',
  'damageCalc', 'damageStep', 'equippedBattled', 'equippedKill', 'flip', 'graveyard', 'otherDestroyed', 'endDestroyed', 'limitDiscard', 'otherSummoned', 'phase', 'summoned', 'tookDamage', 'tributed'];
// Its trigger, and the material it needs (Number C9): an unknown filter there would match any card.
export const triggerProblems = (effect) => [
  ...(effect && effect.trigger ? oneOf(effect.trigger, TRIGGERS, 'trigger') : []),
  ...(effect && effect.materialNeeds ? filterProblems(effect.materialNeeds.filter || {}, 'materialNeeds') : []),
];

export function stepProblems(step, path = (step && step.do) || 'step') {
  if (!step || typeof step !== 'object') return [`${path}: not a step`];
  if (!Object.prototype.hasOwnProperty.call(STEPS, step.do)) return [`unknown step "${step.do}"`];
  const { do: kind, ...rest } = step;
  return [
    ...check(rest, { ...COMMON, ...STEPS[kind] }, path),
    ...(kind === 'move' ? oneOf(step.to, MOVE_TO, `${path}.to`) : []),
    ...(kind === 'position' ? oneOf(step.to, POSITION_TO, `${path}.to`) : []),
    ...(step.pick ? pickProblems(step.pick, `${path}.pick`) : []),
    ...(step.step ? stepProblems(step.step, `${path}.${step.step.do}`) : []),
  ];
}
