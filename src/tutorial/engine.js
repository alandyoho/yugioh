// The rules the tutorial's boards play by. A real duel only warns about most illegal moves; a
// lesson has to stop them, so these are strict. Everything here is plain data in, plain data out:
// lessons.js holds the lessons, LessonPage.js draws them, server/test/tutorial.test.js plays them.
//
// A board: { you, vex, mine, foe, hand, summoned }
//   mine, foe: five zones, each null or { k, pos: 'atk' | 'set', hit }
//   hand: card keys. summoned: whether this turn's Normal Summon or Set is used.

export const CARDS = {
  ox: { id: 5053103, name: 'Battle Ox', level: 4, atk: 1700, def: 1000, kind: 'Beast-Warrior', desc: 'A monster with tremendous power, it destroys enemies with a swing of its axe.' },
  celtic: { id: 91152256, name: 'Celtic Guardian', level: 4, atk: 1400, def: 1200, kind: 'Warrior', desc: 'An elf who learned to wield a sword, he baffles enemies with lightning-swift attacks.' },
  soldier: { id: 13039848, name: 'Giant Soldier of Stone', level: 3, atk: 1300, def: 2000, kind: 'Rock', desc: 'A giant warrior made of stone. A punch from this creature has earth-shaking results.' },
  raider: { id: 14898066, name: 'Vorse Raider', level: 4, atk: 1900, def: 1200, kind: 'Beast-Warrior', desc: 'This wicked Beast-Warrior does every horrid thing imaginable, and loves it! His axe bears the marks of his countless victims.' },
  fang: { id: 90357090, name: 'Silver Fang', level: 3, atk: 1200, def: 800, kind: 'Beast', desc: "A snow wolf that's beautiful to the eye, but absolutely vicious in battle." },
  gemini: { id: 69140098, name: 'Gemini Elf', level: 4, atk: 1900, def: 900, kind: 'Spellcaster', desc: 'Elf twins that alternate their attacks.' },
  doll: { id: 91939608, name: 'Rogue Doll', level: 4, atk: 1600, def: 1000, kind: 'Spellcaster', desc: 'A deadly doll gifted with mystical power, it is particularly powerful when attacking against dark forces.' },
};

const row = (cards = {}) => [0, 1, 2, 3, 4].map((z) => (cards[z] ? { k: cards[z], pos: 'atk', hit: false } : null));

// { mine: { 2: 'ox' }, foe: {}, hand: ['fang'], vex: 1700 } -> a board.
export const makeBoard = ({ you = 8000, vex = 8000, mine, foe, hand = [] } = {}) => ({ you, vex, mine: row(mine), foe: row(foe), hand: [...hand], summoned: false });

export const zoneOf = (zones, k) => zones.findIndex((m) => m && m.k === k);
const has = (zones) => zones.some(Boolean);

// Why a move isn't allowed, or null.
//   { type: 'summon', card, zone, how: 'atk' | 'set' }   { type: 'attack', from, to }  (to: null for a direct attack)
export function refuse(board, move) {
  if (move.type === 'summon') {
    if (board.summoned) return 'summoned';
    if (board.mine[move.zone]) return 'taken';
    return board.hand.includes(move.card) ? null : 'gone';
  }
  const me = board.mine[move.from];
  if (!me) return 'gone';
  if (me.pos === 'set') return 'faceDown';
  if (me.hit) return 'hit';
  if (move.to === null) return has(board.foe) ? 'guarded' : null;
  return board.foe[move.to] ? null : 'gone';
}

export const REASONS = {
  summoned: 'You get one Normal Summon or Set each turn, and you’ve used it.',
  taken: 'That zone is taken. Choose an empty one.',
  faceDown: 'A face-down monster can’t attack.',
  hit: 'Each monster normally attacks once per turn, and that one already has.',
  guarded: 'He has a monster in the way. You have to attack that first.',
  gone: 'That card can’t do that.',
};

// The board after a legal move, and what happened: { damage, hurt: 'you' | 'vex' | null, lost, beat }.
export function play(board, move) {
  const next = { ...board, mine: [...board.mine], foe: [...board.foe], hand: [...board.hand] };
  if (move.type === 'summon') {
    next.hand.splice(next.hand.indexOf(move.card), 1);
    next.mine[move.zone] = { k: move.card, pos: move.how, hit: false };
    next.summoned = true;
    return { board: next, damage: 0, hurt: null, lost: false, beat: false };
  }
  const mine = next.mine[move.from];
  const atk = CARDS[mine.k].atk;
  next.mine[move.from] = { ...mine, hit: true };
  let result = { damage: atk, hurt: 'vex', lost: false, beat: false };
  if (move.to !== null) {
    const theirs = CARDS[next.foe[move.to].k].atk;
    result = { damage: Math.abs(atk - theirs), hurt: atk > theirs ? 'vex' : atk < theirs ? 'you' : null, lost: atk <= theirs, beat: atk >= theirs };
    if (result.lost) next.mine[move.from] = null;
    if (result.beat) next.foe[move.to] = null;
  }
  if (result.hurt) next[result.hurt] = Math.max(0, next[result.hurt] - result.damage);
  return { board: next, ...result };
}

// Every legal move, for "nothing left to do" and for the tests that try them all.
export function movesOn(board) {
  const moves = [];
  const free = board.mine.findIndex((m) => !m);
  if (free >= 0) for (const card of board.hand) for (const how of ['atk', 'set']) moves.push({ type: 'summon', card, zone: free, how });
  board.mine.forEach((m, from) => {
    if (!m) return;
    if (!has(board.foe)) moves.push({ type: 'attack', from, to: null });
    board.foe.forEach((f, to) => f && moves.push({ type: 'attack', from, to }));
  });
  return moves.filter((move) => !refuse(board, move));
}

// What a move means for the step of the lesson it was made in:
//   { ok: true, ...play() }        it's what the step asked for
//   { ok: false, say }             not this move: say why, and nothing changes
//   { ok: null, ...play() }        a free move in a "solve" step, which goes on
//   { ok: false, stuck: true, ...} a "solve" board that can't be won any more
export function judge(step, board, move) {
  const no = refuse(board, move);
  const { act } = step;
  if (act === 'refused') return no === step.why ? { ok: true, refused: true, board } : { ok: false, say: step.wrong };
  if (no) return { ok: false, say: REASONS[no] };
  if (act === 'solve') {
    const after = play(board, move);
    if (!after.board.vex) return { ok: true, ...after };
    if (!after.board.you || !movesOn(after.board).length) return { ok: false, stuck: true, ...after };
    return { ok: null, ...after };
  }
  if (act === 'summon' && move.type === 'summon') {
    if (move.card !== step.card) return { ok: false, say: step.wrong };
    if (move.how === 'set') return { ok: false, say: step.set };
    return { ok: true, ...play(board, move) };
  }
  if (act === 'attack' && move.type === 'attack' && board.mine[move.from].k === step.card) return { ok: true, ...play(board, move) };
  return { ok: false, say: step.wrong };
}
