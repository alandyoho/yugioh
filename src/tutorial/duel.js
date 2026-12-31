// The tutorial's full duel against Vex: the turns, his decisions and Juno's hints. The rules of each
// move are engine.js's, for both players: Vex's moves are played on the board turned round (flip), so
// nothing is legal for him that wouldn't be for you.
//
// A duel is a board (engine.js) seen from your side, with foeHand and foeDeck, who ('you' or 'vex'), and
// over: null, or { won, why: 'points' | 'deck' }. `turn` counts both players' turns.
import { atkOf, CARDS, HAND_LIMIT, isSpell, makeBoard, movesOn, play, refuse, targetsFor, tributesFor } from './engine.js';

export const START_POINTS = 4000;
export const list = (counts) => Object.entries(counts).flatMap(([k, n]) => Array(n).fill(k));

// Yours has only cards from the lessons. Malevolent Nuzzler and Kuriboh are left out: their effects in the
// Graveyard and the hand aren't part of these rules.
export const YOUR_DECK = list({ raider: 3, gemini: 3, ox: 3, doll: 2, celtic: 2, fang: 1, soldier: 3, elf: 2, skull: 2, dragon: 1, fissure: 3, hinotama: 2, ookazi: 2, darkhole: 1, typhoon: 2, rush: 2, armor: 3, hole: 3 });
// His has too many monsters he can't Summon without Tributes.
export const VEX_DECK = list({ dragon: 3, magician: 3, skull: 3, raider: 3, ox: 3, doll: 3, celtic: 3, fang: 2, soldier: 2, fissure: 2, hinotama: 3, ookazi: 2, darkhole: 1, rush: 3, armor: 2, hole: 2 });

export function shuffle(cards, random) {
  const out = [...cards];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function newDuel(random = Math.random, who = random() < 0.5 ? 'you' : 'vex', { points = START_POINTS, yourDeck = YOUR_DECK, vexDeck = VEX_DECK } = {}) {
  const yours = shuffle(yourDeck, random), his = shuffle(vexDeck, random);
  const board = makeBoard({ you: points, vex: points, hand: yours.slice(0, 5), deck: yours.slice(5), phase: 'draw', first: true, positions: true, spells: true, turns: 999 });
  return { ...board, foeHand: his.slice(0, 5), foeDeck: his.slice(5), who, over: null };
}

// The same board from the other side of the table.
export const flip = (b) => ({ ...b, you: b.vex, vex: b.you, mine: b.foe, foe: b.mine, back: b.foeBack, foeBack: b.back, hand: b.foeHand, foeHand: b.hand, deck: b.foeDeck, foeDeck: b.deck });
export const seenBy = (duel, who) => (who === 'vex' ? flip(duel) : duel);

// What a player can see: the other one's hand, Deck and face-down cards are blanks, and so is the order of
// their own Deck.
export function viewOf(duel, who) {
  const b = seenBy(duel, who);
  return {
    ...b,
    foe: b.foe.map((m) => (m && m.pos === 'set' ? { ...m, k: null } : m)),
    foeBack: b.foeBack.map((m) => m && { ...m, k: null }),
    foeHand: b.foeHand.map(() => null), foeDeck: b.foeDeck.map(() => null), deck: b.deck.map(() => null),
  };
}

export const legal = (duel, move) => !duel.over && !refuse(seenBy(duel, duel.who), move);

// The Set cards (zones) the other player can answer this move with.
export function answersFor(duel, move) {
  const b = seenBy(duel, duel.who);
  const summoned = move.type === 'summon' && move.how === 'atk' ? move.card : move.type === 'turn' && b.mine[move.zone]?.pos === 'set' ? b.mine[move.zone].k : null;
  const can = {
    armor: () => move.type === 'attack',
    rush: () => move.type === 'attack' && move.to !== null && b.foe[move.to].pos === 'atk',
    hole: () => !!summoned && CARDS[summoned].atk >= 1000,
  };
  return b.foeBack.map((m, z) => (m && can[m.k]?.() ? z : -1)).filter((z) => z >= 0);
}

// The duel after a move by whoever's turn it is, and what happened, as engine.js's play() tells it, with
// "you" as you. answer: the zone of the Set card the other player uses, or null. used: that card.
export function take(duel, move, answer = null) {
  const { who } = duel;
  let b = seenBy(duel, who), used = null, did = { damage: 0, hurt: null, lost: false, beat: false };
  if (move.type === 'end') {
    const rest = (m) => m && { ...m, hit: false, fresh: false, moved: false, rush: 0 };
    b = { ...b, mine: b.mine.map(rest), foe: b.foe.map((m) => m && { ...m, rush: 0 }), back: b.back.map((m) => m && { ...m, fresh: false }), summoned: false, drawn: false, phase: 'draw', turn: b.turn + 1 };
    const next = { ...seenBy(b, who), who: who === 'you' ? 'vex' : 'you' };
    // Whoever has to draw from an empty Deck loses.
    if (!seenBy(next, next.who).deck.length) next.over = { won: next.who === 'vex', why: 'deck' };
    return { duel: next, ...did, used };
  }
  if (answer !== null) {
    used = b.foeBack[answer].k;
    b = { ...b, foeBack: b.foeBack.map((m, z) => (z === answer ? null : m)) };
    if (used === 'rush') b = { ...b, foe: b.foe.map((m, z) => (z === move.to ? { ...m, rush: m.rush + 700 } : m)) };
  }
  if (used === 'armor') {
    b = { ...b, mine: b.mine.map((m, z) => (z === move.from ? null : m)) };
    did = { ...did, lost: true };
  } else {
    const { board, ...result } = play(b, { ...move, settled: true });
    b = board;
    did = result;
    if (used === 'hole') {
      b = { ...b, mine: b.mine.map((m, z) => (z === move.zone ? null : m)) };
      did = { ...did, lost: true };
    }
  }
  if (who === 'vex' && did.hurt) did = { ...did, hurt: did.hurt === 'you' ? 'vex' : 'you' };
  const next = seenBy(b, who);
  if (!next.vex || !next.you) next.over = { won: !next.vex, why: 'points' };
  return { duel: next, ...did, used };
}

export const up = (zones) => zones.map((m, zone) => m && { ...m, zone }).filter((m) => m && m.pos !== 'set');
export const best = (items, score) => items.reduce((top, it) => (top === null || score(it) > score(top) ? it : top), null);
const defOf = (m) => CARDS[m.k].def;
export const guardOf = (m) => (m.pos === 'atk' ? atkOf(m) : defOf(m));

// Vex's next move, from what he can see. His habits are what beats him: he attacks every face-down
// monster, he never wonders about your Set cards, and he holds on to monsters he can't Summon yet.
export function vexMove(view) {
  const b = view;
  const ok = (move) => !refuse(b, move);
  const room = b.back.findIndex((m) => !m), free = b.mine.findIndex((m) => !m);
  const mine = up(b.mine), foe = up(b.foe);
  const cast = (card, target) => ({ type: 'cast', card, zone: room, target: target || targetsFor(b, card)?.[0] || null });
  const holding = (k) => b.hand.includes(k) && room >= 0;
  if (b.phase === 'draw' && ok({ type: 'draw' })) return { type: 'draw' };

  if (b.phase === 'main1' || b.phase === 'main2') {
    for (const k of ['ookazi', 'hinotama']) if (holding(k)) return cast(k);
    const strongest = Math.max(0, ...foe.map(guardOf));
    if (holding('darkhole') && b.foe.filter(Boolean).length >= b.mine.filter(Boolean).length + 2) return cast('darkhole');
    if (holding('fissure') && foe.length && strongest >= Math.max(0, ...mine.map(atkOf))) return cast('fissure');
    if (!b.summoned) {
      // The biggest monster he can Tribute for, if it's better than what he gives up.
      const bodies = b.mine.map((m, zone) => m && { ...m, zone }).filter(Boolean);
      const big = best(b.hand.filter((k) => !isSpell(k) && tributesFor(k) && tributesFor(k) <= bodies.length), (k) => CARDS[k].atk);
      if (big) {
        const weakest = best(bodies, (m) => -CARDS[m.k].atk);
        const move = { type: 'summon', card: big, zone: weakest.zone, how: 'atk' };
        if (CARDS[weakest.k].atk < CARDS[big].atk && ok(move)) return move;
      }
      const small = b.hand.filter((k) => !isSpell(k) && !tributesFor(k));
      if (small.length && free >= 0) {
        const hitter = best(small, (k) => CARDS[k].atk), wall = best(small, (k) => CARDS[k].def);
        const stands = foe.every((m) => m.pos !== 'atk' || atkOf(m) <= CARDS[hitter].atk);
        return stands ? { type: 'summon', card: hitter, zone: free, how: 'atk' } : { type: 'summon', card: wall, zone: free, how: 'set' };
      }
    }
    const turned = b.mine.findIndex((m, zone) => m && m.pos !== 'atk' && ok({ type: 'turn', zone }) && foe.every((f) => f.pos !== 'atk' || atkOf(f) < CARDS[m.k].atk));
    if (turned >= 0) return { type: 'turn', zone: turned };
    const trap = ['armor', 'hole', ...(b.phase === 'main2' ? ['rush'] : [])].find((k) => holding(k));
    if (trap) return { type: 'place', card: trap, zone: room };
  }

  if (b.phase === 'battle') {
    for (const me of mine.filter((m) => m.pos === 'atk' && !m.hit).sort((x, y) => atkOf(y) - atkOf(x))) {
      const from = me.zone;
      if (!b.foe.some(Boolean)) return { type: 'attack', from, to: null };
      const beats = foe.filter((m) => atkOf(me) > guardOf(m) || (m.pos === 'atk' && atkOf(me) === atkOf(m)));
      const target = best(beats, (m) => (m.pos === 'atk' ? 5000 : 0) + guardOf(m));
      if (target) return { type: 'attack', from, to: target.zone };
      const hidden = b.foe.findIndex((m) => m && m.pos === 'set');
      if (hidden >= 0) return { type: 'attack', from, to: hidden };
      const near = foe.find((m) => m.pos === 'atk' && atkOf(me) + 700 > atkOf(m));
      if (near && holding('rush')) return cast('rush', { side: 'mine', zone: from });
    }
  }
  if (b.phase === 'end') {
    // Down to the limit: the weakest monster goes. He'd never throw away a dragon.
    if (b.hand.length > HAND_LIMIT) return { type: 'discard', card: best(b.hand, (k) => (isSpell(k) ? -4000 : -CARDS[k].atk)) };
    return { type: 'end' };
  }
  return { type: 'next' };
}

// Which Set card Vex answers your move with, or null: the first he can, whether it's worth it or not.
export function vexAnswer(duel, move) {
  const zones = answersFor(duel, move);
  const k = (z) => duel.foeBack[z].k;
  const saves = (z) => atkOf(duel.foe[move.to]) + 700 >= atkOf(duel.mine[move.from]) && atkOf(duel.foe[move.to]) <= atkOf(duel.mine[move.from]);
  return zones.find((z) => k(z) !== 'rush') ?? zones.find(saves) ?? null;
}

// Juno's advice for your turn, from what you can see: { say, move }. move: what it suggests.
export function hintFor(duel) {
  const b = viewOf(duel, 'you');
  const { phase } = b;
  const name = (k) => CARDS[k].name;
  const room = b.back.findIndex((m) => !m), free = b.mine.findIndex((m) => !m);
  const on = (say, move) => ({ say, move });
  if (phase === 'draw' && !refuse(b, { type: 'draw' })) return on('Start by drawing. Tap your Deck.', { type: 'draw' });
  if (phase === 'end') {
    if (b.hand.length <= HAND_LIMIT) return on('You’ve done what you can. End your turn.', { type: 'end' });
    const card = best(b.hand, (k) => (isSpell(k) ? -4000 : tributesFor(k) ? -500 : -CARDS[k].atk));
    return on(`You have to discard down to six. You’ll miss ${name(card)} the least.`, { type: 'discard', card });
  }
  const foe = up(b.foe), hidden = b.foe.findIndex((m) => m && m.pos === 'set');
  const strongest = Math.max(0, ...foe.filter((m) => m.pos === 'atk').map(atkOf));
  const main = phase === 'main1' || phase === 'main2';
  if (main && room >= 0) {
    const burn = b.hand.filter((k) => k === 'ookazi' || k === 'hinotama');
    if (burn.reduce((sum, k) => sum + (k === 'ookazi' ? 800 : 500), 0) >= b.vex) return on(`He’s nearly out. ${name(burn[0])} hurts him without a fight.`, { type: 'cast', card: burn[0], zone: room, target: null });
    if (b.hand.includes('darkhole') && b.foe.filter(Boolean).length >= b.mine.filter(Boolean).length + 2) return on('He has a lot more monsters than you. Dark Hole would even that out.', { type: 'cast', card: 'darkhole', zone: room, target: null });
    if (b.hand.includes('fissure') && foe.length === 1 && guardOf(foe[0]) >= 1900) return on(`${name(foe[0].k)} is hard to fight. Fissure would destroy it.`, { type: 'cast', card: 'fissure', zone: room, target: targetsFor(b, 'fissure')[0] });
    if (b.hand.includes('typhoon') && b.foeBack.some(Boolean)) return on('He has a face-down card. Mystical Space Typhoon can destroy it before you attack.', { type: 'cast', card: 'typhoon', zone: room, target: targetsFor(b, 'typhoon')[0] });
  }
  if (main && !b.summoned) {
    const bodies = b.mine.map((m, zone) => m && { ...m, zone }).filter(Boolean);
    const weakest = best(bodies, (m) => -CARDS[m.k].atk);
    if (b.hand.includes('skull') && weakest && CARDS[weakest.k].atk < 2500) return on(`You could Tribute ${name(weakest.k)} for Summoned Skull. Drop it on that monster.`, { type: 'summon', card: 'skull', zone: weakest.zone, how: 'atk' });
    const small = b.hand.filter((k) => !isSpell(k) && !tributesFor(k));
    if (small.length && free >= 0) {
      const hitter = best(small, (k) => CARDS[k].atk), wall = best(small, (k) => CARDS[k].def);
      if (CARDS[hitter].atk >= strongest) return on(`Nothing he has beats ${name(hitter)}. Normal Summon it.`, { type: 'summon', card: hitter, zone: free, how: 'atk' });
      return on(`His monsters are stronger than yours right now. Set ${name(wall)} to protect yourself.`, { type: 'summon', card: wall, zone: free, how: 'set' });
    }
  }
  if (phase === 'battle') {
    for (const me of up(b.mine).filter((m) => m.pos === 'atk' && !m.hit).sort((x, y) => atkOf(y) - atkOf(x))) {
      if (!b.foe.some(Boolean)) return on(`Nothing is guarding him. Attack with ${name(me.k)}.`, { type: 'attack', from: me.zone, to: null });
      const target = best(foe.filter((m) => atkOf(me) > guardOf(m)), guardOf);
      if (target) return on(`${name(me.k)} beats ${name(target.k)}. Attack it.`, { type: 'attack', from: me.zone, to: target.zone });
      if (hidden >= 0 && atkOf(me) >= 1900) return on(`${name(me.k)} is strong enough to find out what that face-down monster is.`, { type: 'attack', from: me.zone, to: hidden });
    }
    return on('No good attacks left. Go to Main Phase 2.', { type: 'next' });
  }
  const trap = main && room >= 0 && ['armor', 'hole'].find((k) => b.hand.includes(k));
  if (trap) return on(`Set ${name(trap)}. He never thinks about face-down cards.`, { type: 'place', card: trap, zone: room });
  if (phase === 'main1' && b.turn > 1) return on('You’re ready. Go to your Battle Phase.', { type: 'next' });
  return on('Nothing more to do here. Go on to the next phase.', { type: 'next' });
}

// Every legal move on your turn, for the tests.
export const yourMoves = (duel) => movesOn(duel);
