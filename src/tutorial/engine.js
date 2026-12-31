// The rules the tutorial's boards play by. A real duel only warns about most illegal moves; a
// lesson has to stop them, so these are strict. Everything here is plain data in, plain data out:
// lessons.js holds the lessons, LessonPage.js draws them, server/test/tutorial.test.js plays them.
//
// A board: { you, vex, mine, foe, hand, summoned, positions, turns, turn }
//   mine, foe: five zones, each null or a monster (see below); pos is 'atk', 'def' or 'set'
//   hand: card keys. summoned: whether this turn's Normal Summon or Set is used.

export const CARDS = {
  ox: { id: 5053103, name: 'Battle Ox', level: 4, atk: 1700, def: 1000, kind: 'Beast-Warrior', desc: 'A monster with tremendous power, it destroys enemies with a swing of its axe.' },
  celtic: { id: 91152256, name: 'Celtic Guardian', level: 4, atk: 1400, def: 1200, kind: 'Warrior', desc: 'An elf who learned to wield a sword, he baffles enemies with lightning-swift attacks.' },
  soldier: { id: 13039848, name: 'Giant Soldier of Stone', level: 3, atk: 1300, def: 2000, kind: 'Rock', desc: 'A giant warrior made of stone. A punch from this creature has earth-shaking results.' },
  raider: { id: 14898066, name: 'Vorse Raider', level: 4, atk: 1900, def: 1200, kind: 'Beast-Warrior', desc: 'This wicked Beast-Warrior does every horrid thing imaginable, and loves it! His axe bears the marks of his countless victims.' },
  fang: { id: 90357090, name: 'Silver Fang', level: 3, atk: 1200, def: 800, kind: 'Beast', desc: "A snow wolf that's beautiful to the eye, but absolutely vicious in battle." },
  gemini: { id: 69140098, name: 'Gemini Elf', level: 4, atk: 1900, def: 900, kind: 'Spellcaster', desc: 'Elf twins that alternate their attacks.' },
  doll: { id: 91939608, name: 'Rogue Doll', level: 4, atk: 1600, def: 1000, kind: 'Spellcaster', desc: 'A deadly doll gifted with mystical power, it is particularly powerful when attacking against dark forces.' },
  elf: { id: 15025844, name: 'Mystical Elf', level: 4, atk: 800, def: 2000, kind: 'Spellcaster', desc: 'A delicate elf that lacks offense, but has a terrific defense backed by mystical power.' },
  skull: { id: 70781052, name: 'Summoned Skull', level: 6, atk: 2500, def: 1200, kind: 'Fiend', desc: 'A fiend with dark powers for confusing the enemy. Among the Fiend-Type monsters, this monster boasts considerable force.' },
  dragon: { id: 89631139, name: 'Blue-Eyes White Dragon', level: 8, atk: 3000, def: 2500, kind: 'Dragon', desc: 'This legendary dragon is a powerful engine of destruction. Virtually invincible, very few have faced this awesome creature and lived to tell the tale.' },
};

// A monster: its key for face-up attack, or { k, pos } for one that starts turned or face-down.
//   fresh: Summoned or Set this turn. moved: its position already changed this turn. hit: it attacked.
const monster = (m) => ({ pos: 'atk', hit: false, fresh: false, moved: false, ...(typeof m === 'string' ? { k: m } : m) });
const row = (cards = {}) => [0, 1, 2, 3, 4].map((z) => (cards[z] ? monster(cards[z]) : null));

// { mine: { 2: 'ox' }, foe: {}, hand: ['fang'], vex: 1700 } -> a board.
// positions: monsters can be turned and flipped. turns: how many turns there are, with Vex attacking after each.
export const makeBoard = ({ you = 8000, vex = 8000, mine, foe, hand = [], positions = false, turns = 0 } = {}) =>
  ({ you, vex, mine: row(mine), foe: row(foe), hand: [...hand], summoned: false, positions, turns, turn: 1 });

export const zoneOf = (zones, k) => zones.findIndex((m) => m && m.k === k);
const has = (zones) => zones.some(Boolean);
const howMany = (zones) => zones.filter(Boolean).length;

// Tributes a monster needs: Levels 5 and 6 cost one, Level 7 and up costs two.
export const tributesFor = (k) => (CARDS[k].level > 6 ? 2 : CARDS[k].level > 4 ? 1 : 0);
// The zones they come from: the one it's played in first, then from the left.
export function tributeZones(board, k, zone) {
  const zones = [0, 1, 2, 3, 4].filter((z) => board.mine[z]).sort((a, b) => (b === zone) - (a === zone) || a - b);
  return zones.slice(0, tributesFor(k));
}

// Why a move isn't allowed, or null.
//   { type: 'summon', card, zone, how: 'atk' | 'set' }   { type: 'attack', from, to }  (to: null for a direct attack)
//   { type: 'turn', zone }  change position or flip      { type: 'end' }  end the turn
export function refuse(board, move) {
  if (move.type === 'end') return board.turns ? null : 'gone';
  if (move.type === 'summon') {
    if (!board.hand.includes(move.card)) return 'gone';
    if (board.summoned) return 'summoned';
    if (tributesFor(move.card) > howMany(board.mine)) return 'tributes';
    return board.mine[move.zone] && !tributeZones(board, move.card, move.zone).includes(move.zone) ? 'taken' : null;
  }
  if (move.type === 'turn') {
    const m = board.mine[move.zone];
    if (!m || !board.positions) return 'gone';
    if (m.fresh) return m.pos === 'set' ? 'freshSet' : 'fresh';
    if (m.hit) return 'attacked';
    return m.moved ? 'moved' : null;
  }
  const me = board.mine[move.from];
  if (!me) return 'gone';
  if (me.pos === 'set') return 'faceDown';
  if (me.pos === 'def') return 'defending';
  if (me.hit) return 'hit';
  if (move.to === null) return has(board.foe) ? 'guarded' : null;
  return board.foe[move.to] ? null : 'gone';
}

const REASONS = {
  summoned: 'You get one Normal Summon or Set each turn, and you’ve used it.',
  taken: 'That zone is taken. Choose an empty one.',
  faceDown: 'A face-down monster can’t attack.',
  defending: 'A monster in Defense Position can’t attack.',
  hit: 'Each monster normally attacks once per turn, and that one already has.',
  guarded: 'He has a monster in the way. You have to attack that first.',
  fresh: 'You can’t change its position the turn you Summoned it.',
  freshSet: 'You can’t flip a monster the turn you Set it.',
  attacked: 'It attacked this turn, so its position has to stay.',
  moved: 'Its position already changed this turn.',
  gone: 'That card can’t do that.',
};
export function reasonFor(board, move, no) {
  if (no !== 'tributes') return REASONS[no];
  const { name, level } = CARDS[move.card], cost = tributesFor(move.card), have = howMany(board.mine);
  return `${name} is Level ${level}. It needs ${cost === 1 ? '1 Tribute' : `${cost} Tributes`}, and you have ${have || 'none'}.`;
}

// Who attacks whom, face-up. ATK against ATK: the lower one is destroyed and its owner takes the
// difference; a tie destroys both. ATK against DEF: only the defender can be destroyed, nobody on its
// side is hurt, and an attack that's too weak hurts the attacker's owner.
function battle(attacker, defender) {
  const atk = CARDS[attacker.k].atk;
  if (!defender) return { damage: atk, hurts: 'defender', attackerLost: false, defenderLost: false };
  const up = defender.pos === 'atk';
  const against = CARDS[defender.k][up ? 'atk' : 'def'];
  return {
    damage: atk > against && !up ? 0 : Math.abs(atk - against),
    hurts: atk > against ? (up ? 'defender' : null) : atk < against ? 'attacker' : null,
    attackerLost: up && atk <= against,
    defenderLost: up ? atk >= against : atk > against,
  };
}

const NOTHING = { damage: 0, hurt: null, lost: false, beat: false };

// The board after a legal move, and what happened: { damage, hurt: 'you' | 'vex' | null, lost, beat }.
// lost: your monster was destroyed. beat: his was.
export function play(board, move) {
  if (move.type === 'end') return endTurn(board);
  const next = { ...board, mine: [...board.mine], foe: [...board.foe], hand: [...board.hand] };
  if (move.type === 'summon') {
    for (const z of tributeZones(board, move.card, move.zone)) next.mine[z] = null;
    next.hand.splice(next.hand.indexOf(move.card), 1);
    next.mine[move.zone] = monster({ k: move.card, pos: move.how, fresh: true });
    next.summoned = true;
    return { board: next, ...NOTHING };
  }
  if (move.type === 'turn') {
    const m = next.mine[move.zone];
    next.mine[move.zone] = { ...m, pos: m.pos === 'atk' ? 'def' : 'atk', moved: true };
    return { board: next, ...NOTHING };
  }
  const mine = next.mine[move.from];
  next.mine[move.from] = { ...mine, hit: true };
  const r = battle(mine, move.to === null ? null : next.foe[move.to]);
  if (r.attackerLost) next.mine[move.from] = null;
  if (r.defenderLost) next.foe[move.to] = null;
  const hurt = r.hurts && (r.hurts === 'defender' ? 'vex' : 'you');
  if (hurt) next[hurt] = Math.max(0, next[hurt] - r.damage);
  return { board: next, damage: r.damage, hurt, lost: r.attackerLost, beat: r.defenderLost };
}

// What Vex's monster attacks: your weakest monster in Attack Position that it can beat or tie, else the
// newest face-down one, else the softest defender. null: nothing's in the way. -1: he holds back.
function aim(board, from) {
  const atk = CARDS[board.foe[from].k].atk;
  const mine = board.mine.map((m, z) => m && { ...m, z }).filter(Boolean);
  if (!mine.length) return null;
  const up = mine.filter((m) => m.pos === 'atk' && CARDS[m.k].atk <= atk).sort((a, b) => CARDS[a.k].atk - CARDS[b.k].atk);
  const down = mine.filter((m) => m.pos === 'set').sort((a, b) => b.fresh - a.fresh);
  const def = mine.filter((m) => m.pos === 'def').sort((a, b) => CARDS[a.k].def - CARDS[b.k].def);
  const target = up[0] || down[0] || def[0];
  return target ? target.z : -1;
}

// Vex's turn: his monster attacks, then it's your next turn. attack: { from, to, flipped } to draw it,
// or null when he doesn't attack.
function endTurn(board) {
  const next = { ...board, mine: [...board.mine], foe: [...board.foe] };
  const from = next.foe.findIndex((m) => m && m.pos === 'atk');
  const to = from < 0 ? -1 : aim(next, from);
  let result = { ...NOTHING, attack: null };
  if (to !== -1) {
    const target = to === null ? null : next.mine[to];
    const flipped = !!target && target.pos === 'set';
    if (flipped) next.mine[to] = { ...target, pos: 'def' };
    const r = battle(next.foe[from], to === null ? null : next.mine[to]);
    if (r.attackerLost) next.foe[from] = null;
    if (r.defenderLost) next.mine[to] = null;
    const hurt = r.hurts && (r.hurts === 'defender' ? 'you' : 'vex');
    if (hurt) next[hurt] = Math.max(0, next[hurt] - r.damage);
    result = { damage: r.damage, hurt, lost: r.defenderLost, beat: r.attackerLost, attack: { from, to, flipped } };
  }
  next.mine = next.mine.map((m) => m && { ...m, hit: false, fresh: false, moved: false });
  next.summoned = false;
  next.turn += 1;
  return { board: next, ...result };
}

// Every legal move, for "nothing left to do" and for the tests that try them all.
export function movesOn(board) {
  const moves = [];
  const free = board.mine.findIndex((m) => !m);
  for (const card of board.hand) for (const how of ['atk', 'set']) moves.push({ type: 'summon', card, zone: tributesFor(card) ? board.mine.findIndex(Boolean) : free, how });
  board.mine.forEach((m, from) => {
    if (!m) return;
    moves.push({ type: 'turn', zone: from });
    if (!has(board.foe)) moves.push({ type: 'attack', from, to: null });
    board.foe.forEach((f, to) => f && moves.push({ type: 'attack', from, to }));
  });
  moves.push({ type: 'end' });
  return moves.filter((move) => !(move.type === 'summon' && move.zone < 0) && !refuse(board, move));
}

export const isLost = (board) => !board.you || (board.turns > 0 && board.turn > board.turns) || !movesOn(board).length;

// What a move means for the step of the lesson it was made in:
//   { ok: true, ...play() }        it's what the step asked for
//   { ok: false, say }             not this move: say why, and nothing changes
//   { ok: null, ...play() }        a free move in a "solve" step, which goes on
//   { ok: false, stuck: true, ...} a "solve" board that can't be won any more
export function judge(step, board, move) {
  const no = refuse(board, move);
  const { act } = step;
  if (act === 'refused') return no === step.why ? { ok: true, refused: true, board } : { ok: false, say: step.wrong };
  if (no) return { ok: false, say: reasonFor(board, move, no) };
  if (act === 'solve') {
    const after = play(board, move);
    if (!after.board.vex) return { ok: true, ...after };
    if (isLost(after.board)) return { ok: false, stuck: true, ...after };
    return { ok: null, ...after };
  }
  if (act === 'summon' && move.type === 'summon') {
    if (move.card !== step.card) return { ok: false, say: step.wrong };
    if (move.how !== (step.how || 'atk')) return { ok: false, say: step.wrongHow };
    return { ok: true, ...play(board, move) };
  }
  if (act === 'attack' && move.type === 'attack' && board.mine[move.from].k === step.card) return { ok: true, ...play(board, move) };
  if (act === 'turn' && move.type === 'turn' && board.mine[move.zone].k === step.card) return { ok: true, ...play(board, move) };
  if (act === 'end' && move.type === 'end') return { ok: true, ...play(board, move) };
  return { ok: false, say: step.wrong };
}
