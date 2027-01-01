import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDuelRules } from '../src/duel.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const row = () => Array.from({ length: 7 }, empty);
const board = () => ({ lifePoints: 8000, m1: row(), st: row(), graveyard: [], banishedZone: [], hand: [] });
const card = (id, name, extra = {}) => ({ id, name, exists: true, set: false, defensePosition: false, ...extra });
const start = (random = 0.1) => applyDuelRules({ host: 'yugi', opponent: '' }, { host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: board() }, { now: 1, random: () => random });
const step = (room, change) => applyDuelRules(room, change(structuredClone(room)), { now: 2 });
const texts = (room) => room.duel.log.map((l) => l.text);

test('a coin toss starts the duel when the opponent joins', () => {
  const heads = start(0.1);
  assert.equal(heads.duel.coin, 'heads');
  assert.equal(heads.duel.firstPlayer, 'yugi');
  assert.equal(heads.duel.turnPlayer, 'yugi');
  assert.equal(heads.duel.turn, 1);
  assert.equal(heads.duel.phase, 'draw');
  assert.deepEqual(texts(heads), ['Coin toss: Heads. yugi goes first.']);
  assert.equal(start(0.9).duel.firstPlayer, 'kaiba');
});

test('no opponent, no duel', () => {
  const room = start();
  const left = applyDuelRules(room, { ...room, opponent: '' });
  assert.equal(left.duel, undefined);
  assert.equal(applyDuelRules(null, { host: 'yugi', opponent: '' }).duel, undefined);
});

test('the log describes turns and what players do', () => {
  let room = start();
  room = step(room, (r) => { r.hostBoard.hand = [1, 2, 3, 4, 5].map((i) => card(i, `c${i}`)); return r; });
  room = step(room, (r) => { r.hostBoard.m1[2] = card(10, 'Dark Magician'); return r; });
  room = step(room, (r) => { r.hostBoard.m1[3] = r.hostBoard.m1[2]; r.hostBoard.m1[2] = empty(); return r; }); // moved: no line
  room = step(room, (r) => { r.hostBoard.st[1] = card(20, 'Mirror Force', { set: true }); return r; });
  room = step(room, (r) => { r.hostBoard.st[1] = { ...r.hostBoard.st[1], set: false }; return r; });
  room = step(room, (r) => { r.duel.phase = 'battle'; return r; });
  room = step(room, (r) => { r.guestBoard.m1[1] = card(30, 'Blade Knight', { set: true, defensePosition: true }); return r; });
  room = step(room, (r) => { r.guestBoard.graveyard.push(card(30, 'Blade Knight')); r.guestBoard.m1[1] = empty(); r.guestBoard.lifePoints = 6500; return r; });
  room = step(room, (r) => { r.duel.turn = 2; r.duel.turnPlayer = 'kaiba'; r.duel.phase = 'draw'; return r; });
  room = step(room, (r) => { r.guestBoard.hand.push(card(40, 'Pot of Greed')); return r; }); // kaiba's first cards
  room = step(room, (r) => { r.guestBoard.hand.push(card(41, 'Dark Hole')); return r; });
  assert.deepEqual(texts(room).slice(1), [
    'yugi drew their opening hand.',
    'yugi summoned Dark Magician.',
    'yugi set a card.',
    'yugi activated Mirror Force.',
    'yugi entered the Battle Phase.',
    'kaiba set a monster.',
    'Blade Knight was sent to kaiba\'s graveyard.',
    'kaiba: 8000 → 6500 LP (−1500).',
    'Turn 2: kaiba\'s turn.',
    'kaiba drew their opening hand.',
    'kaiba drew a card.',
  ]);
});

test('the duel ends at 0 Life Points, on surrender, or when a player cannot draw', () => {
  const lp = step(start(), (r) => { r.guestBoard.lifePoints = 0; return r; });
  assert.deepEqual(lp.duel.result, { winner: 'yugi', loser: 'kaiba', reason: "kaiba's Life Points reached 0" });
  assert.equal(texts(lp).at(-1), "yugi wins! kaiba's Life Points reached 0.");
  // Decided once: later writes don't change it.
  assert.deepEqual(step(lp, (r) => { r.hostBoard.lifePoints = 0; return r; }).duel.result, lp.duel.result);

  assert.equal(step(start(), (r) => { r.duel.surrender = 'yugi'; return r; }).duel.result.winner, 'kaiba');
  assert.equal(step(start(), (r) => { r.duel.deckOut = 'kaiba'; return r; }).duel.result.reason, "kaiba couldn't draw a card");
  const draw = step(start(), (r) => { r.hostBoard.lifePoints = 0; r.guestBoard.lifePoints = 0; return r; });
  assert.equal(draw.duel.result.winner, null);
  // Someone who isn't playing can't surrender for a player.
  assert.equal(step(start(), (r) => { r.duel.surrender = 'joey'; return r; }).duel.result, null);
});

test('the log records players looking at zones and asking to see the other player\'s', () => {
  let room = start();
  const at = (t) => (r, change) => applyDuelRules(r, change(structuredClone(r)), { now: t });
  room = at(10)(room, (r) => { r.duel.view = { by: 'kaiba', zone: 'graveyard', owner: 'kaiba' }; return r; });
  room = at(20)(room, (r) => { r.duel.view = { by: 'kaiba', zone: 'graveyard', owner: 'kaiba' }; return r; }); // again too soon
  room = at(30)(room, (r) => { r.duel.view = { by: 'yugi', zone: 'extraDeck', owner: 'yugi' }; return r; });
  room = at(40)(room, (r) => { r.duel.view = { by: 'yugi', zone: 'graveyard', owner: 'kaiba' }; return r; });
  room = at(50)(room, (r) => { r.duel.view = { by: 'joey', zone: 'graveyard', owner: 'kaiba' }; return r; }); // not playing
  room = at(60)(room, (r) => { r.duel.view = { by: 'yugi', zone: 'secrets', owner: 'kaiba' }; return r; }); // not a zone
  room = at(70)(room, (r) => { r.guestBoard.requestingAccessToHand = { popupVisible: true, approved: false }; return r; });
  room = at(80)(room, (r) => { r.hostBoard.requestingAccessToHand = { popupVisible: false, approved: true }; return r; });
  room = at(90)(room, (r) => { r.hostBoard.requestingAccessToGraveyard = { popupVisible: true, approved: false }; return r; });
  room = at(20000)(room, (r) => { r.duel.view = { by: 'kaiba', zone: 'graveyard', owner: 'kaiba' }; return r; }); // later: logged
  assert.equal(room.duel.view, undefined);
  assert.deepEqual(texts(room).slice(1), [
    'kaiba looked at their graveyard.',
    'yugi looked at their Extra Deck.',
    "yugi looked at kaiba's graveyard.",
    "yugi asked to see kaiba's hand.",
    'kaiba let yugi see their hand.',
    "kaiba asked to take a card from yugi's graveyard.",
    'kaiba looked at their graveyard.',
  ]);
});

test('attacks are logged before their results, and the list of attackers resets each turn', () => {
  let room = start();
  room = step(room, (r) => { r.hostBoard.m1[2] = card(10, 'Dark Magician'); r.guestBoard.m1[1] = card(30, 'Blade Knight'); return r; });
  room = step(room, (r) => {
    r.duel.battle = { by: 'yugi', attacker: 'Dark Magician', target: 'Blade Knight' };
    r.duel.attacks = [2];
    r.guestBoard.graveyard.push(card(30, 'Blade Knight')); r.guestBoard.m1[1] = empty(); r.guestBoard.lifePoints = 7100;
    return r;
  });
  room = step(room, (r) => { r.duel.battle = { by: 'yugi', attacker: 'Dark Magician', target: null }; r.guestBoard.lifePoints = 4600; return r; });
  room = step(room, (r) => { r.duel.battle = { by: 'joey', attacker: 'Dark Magician', target: null }; return r; });
  assert.equal(room.duel.battle, undefined);
  assert.deepEqual(room.duel.attacks, [2]);
  assert.deepEqual(texts(room).slice(-5), [
    "yugi's Dark Magician attacks Blade Knight.",
    "Blade Knight was sent to kaiba's graveyard.",
    'kaiba: 8000 → 7100 LP (−900).',
    "yugi's Dark Magician attacks directly.",
    'kaiba: 7100 → 4600 LP (−2500).',
  ]);
  room = step(room, (r) => { r.duel.turn = 2; r.duel.turnPlayer = 'kaiba'; return r; });
  assert.deepEqual(room.duel.attacks, []);
});

test('answering an attack is logged, and a waiting attack ends with the turn', () => {
  let room = start();
  room = step(room, (r) => { r.duel.pendingAttack = { by: 'yugi', attackerIndex: 2, targetIndex: null, status: 'declared' }; r.duel.battle = { by: 'yugi', attacker: 'Dark Magician', target: null }; return r; });
  room = step(room, (r) => { r.duel.pendingAttack.status = 'responding'; r.duel.event = { by: 'kaiba', kind: 'responded' }; return r; });
  room = step(room, (r) => { delete r.duel.pendingAttack; r.duel.event = { by: 'kaiba', kind: 'stopped' }; return r; });
  room = step(room, (r) => { r.duel.event = { by: 'kaiba', kind: 'hacked' }; return r; });
  assert.equal(room.duel.event, undefined);
  assert.deepEqual(texts(room).slice(-3), ["yugi's Dark Magician attacks directly.", 'kaiba responded to the attack.', 'kaiba stopped the attack.']);
  room = step(room, (r) => { r.duel.pendingAttack = { by: 'yugi', attackerIndex: 2, status: 'declared' }; return r; });
  room = step(room, (r) => { r.duel.turn = 2; r.duel.turnPlayer = 'kaiba'; return r; });
  assert.equal(room.duel.pendingAttack, undefined);
});

test('a Tribute Summon names the tributed monsters', () => {
  const room = step(start(), (r) => { r.duel.event = { by: 'yugi', kind: 'tribute', tributes: ['Celtic Guardian', 'Battle Ox'], set: false }; return r; });
  assert.ok(texts(room).includes('yugi tributed Celtic Guardian and Battle Ox for a Tribute Summon.'));
  assert.equal(room.duel.event, undefined);
  const odd = step(room, (r) => { r.duel.event = { by: 'yugi', kind: 'tribute', tributes: 'nope' }; return r; });
  assert.equal(odd.duel.log.length, room.duel.log.length);
  const set = step(room, (r) => { r.duel.event = { by: 'kaiba', kind: 'tribute', tributes: ['Vorse Raider'], set: true }; return r; });
  assert.ok(texts(set).includes('kaiba tributed Vorse Raider for a Tribute Set.'));
});

test('shuffling the Deck is logged', () => {
  const room = step(start(), (r) => { r.duel.event = { by: 'kaiba', kind: 'shuffled' }; return r; });
  assert.ok(texts(room).includes('kaiba shuffled their Deck.'));
});

test('taking back a move is logged as one line, not as cards moving', () => {
  const card = { id: 1, name: 'Dark Magician', exists: true, set: false, defensePosition: false };
  const summoned = step(start(), (r) => { r.hostBoard.m1 = [...r.hostBoard.m1]; r.hostBoard.m1[1] = card; return r; });
  assert.ok(texts(summoned).includes('yugi summoned Dark Magician.'));
  const undone = step(summoned, (r) => {
    r.hostBoard.m1 = [...r.hostBoard.m1]; r.hostBoard.m1[1] = { exists: false };
    r.hostBoard.hand = [...(r.hostBoard.hand || []), card];
    r.duel.event = { by: 'yugi', kind: 'undo' };
    return r;
  });
  const added = undone.duel.log.slice(summoned.duel.log.length).map((l) => l.text);
  assert.deepEqual(added, ['yugi took back their last move.']);
});

test('declining to show a hand or graveyard is logged', () => {
  let room = step(start(), (r) => { r.guestBoard.requestingAccessToHand = { popupVisible: true, approved: false }; return r; });
  room = step(room, (r) => {
    r.guestBoard.requestingAccessToHand = { popupVisible: false, approved: false };
    r.hostBoard.requestingAccessToHand = { popupVisible: false, approved: false };
    r.duel.event = { by: 'kaiba', kind: 'declined', zone: 'hand' };
    return r;
  });
  assert.ok(texts(room).includes('kaiba declined to show their hand.'));
  assert.ok(!texts(room).some((t) => /let .* see/.test(t)));
  const gy = step(room, (r) => { r.duel.event = { by: 'yugi', kind: 'declined', zone: 'graveyard' }; return r; });
  assert.ok(texts(gy).includes('yugi declined to let a card be taken from their graveyard.'));
  const odd = step(gy, (r) => { r.duel.event = { by: 'yugi', kind: 'declined', zone: 'deck' }; return r; });
  assert.equal(odd.duel.log.length, gy.duel.log.length);
});

test('boosts until the end of the turn are logged and dropped when due', () => {
  const boost = (until, extra = {}) => ({ name: 'Rush Recklessly', board: 'hostBoard', index: 1, id: 7, atk: 700, def: 0, until, by: 'yugi', ...extra });
  let room = step(start(), (r) => {
    r.duel.boosts = [boost('turn'), boost('battle', { name: 'Ego Boost', atk: 1000 }), boost('nextTurn', { name: 'Diskblade Rider', atk: 500 }), { board: 'nowhere' }];
    r.duel.event = { by: 'yugi', kind: 'boost', name: 'Rush Recklessly', targets: ['Celtic Guardian'], atk: 700, def: 0, until: 'turn' };
    return r;
  });
  assert.equal(room.duel.boosts.length, 3);
  assert.ok(room.duel.boosts.every((b) => b.turn === room.duel.turn));
  assert.ok(texts(room).includes('yugi used Rush Recklessly: Celtic Guardian gains 700 ATK until the end of the turn.'));
  // Leaving the Battle Phase ends Ego Boost's.
  room = step(room, (r) => { r.duel.phase = 'battle'; return r; });
  room = step(room, (r) => { r.duel.phase = 'main2'; return r; });
  assert.deepEqual(room.duel.boosts.map((b) => b.name), ['Rush Recklessly', 'Diskblade Rider']);
  // The next turn: only "until the end of your opponent's turn" is left; the turn after, nothing.
  const t = room.duel.turn;
  room = step(room, (r) => { r.duel.turn = t + 1; r.duel.turnPlayer = r.duel.turnPlayer === 'yugi' ? 'kaiba' : 'yugi'; return r; });
  assert.deepEqual(room.duel.boosts.map((b) => b.name), ['Diskblade Rider']);
  room = step(room, (r) => { r.duel.turn = t + 2; r.duel.turnPlayer = r.duel.turnPlayer === 'yugi' ? 'kaiba' : 'yugi'; return r; });
  assert.equal(room.duel.boosts, undefined);
  const many = step(room, (r) => { r.duel.event = { by: 'kaiba', kind: 'boost', name: 'Curse of Aging', targets: ['Celtic Guardian', 'Battle Ox'], atk: -500, def: -500, until: 'turn' }; return r; });
  assert.ok(texts(many).includes('kaiba used Curse of Aging: Celtic Guardian and Battle Ox lose 500 ATK/DEF until the end of the turn.'));
});

test('a Synchro Summon names its materials', () => {
  const room = step(start(), (r) => { r.duel.event = { by: 'yugi', kind: 'synchro', name: 'Junk Warrior', materials: ['Junk Synchron', 'Speed Warrior'] }; return r; });
  assert.ok(texts(room).includes('yugi sent Junk Synchron and Speed Warrior to the graveyard to Synchro Summon Junk Warrior.'));
  const odd = step(room, (r) => { r.duel.event = { by: 'yugi', kind: 'synchro', name: 'Junk Warrior', materials: 'nope' }; return r; });
  assert.equal(odd.duel.log.length, room.duel.log.length);
});

test('turning a face-down monster face-up in Attack Position is a Flip Summon', () => {
  const setMonster = card(7, 'Man-Eater Bug', { set: true, defensePosition: true });
  let room = step(start(), (r) => { r.hostBoard.m1 = [...r.hostBoard.m1]; r.hostBoard.m1[2] = setMonster; return r; });
  room = step(room, (r) => { r.hostBoard.m1 = [...r.hostBoard.m1]; r.hostBoard.m1[2] = { ...setMonster, set: false, defensePosition: false }; return r; });
  assert.ok(texts(room).includes('yugi Flip Summoned Man-Eater Bug.'));
  // Attacked while face-down, it's flipped face-up and stays in Defense Position.
  let attacked = step(start(), (r) => { r.hostBoard.m1 = [...r.hostBoard.m1]; r.hostBoard.m1[2] = setMonster; return r; });
  attacked = step(attacked, (r) => { r.hostBoard.m1 = [...r.hostBoard.m1]; r.hostBoard.m1[2] = { ...setMonster, set: false }; return r; });
  assert.ok(texts(attacked).includes('yugi flipped Man-Eater Bug face-up.'));
});

test('a Ritual Summon names its Spell and Tributes', () => {
  const room = step(start(), (r) => { r.duel.event = { by: 'yugi', kind: 'ritual', name: 'Magician of Black Chaos', spell: 'Black Magic Ritual', tributes: ['Dark Magician', 'Mystical Elf'] }; return r; });
  assert.ok(texts(room).includes('yugi Ritual Summoned Magician of Black Chaos with Black Magic Ritual, tributing Dark Magician and Mystical Elf.'));
  const bare = step(room, (r) => { r.duel.event = { by: 'yugi', kind: 'ritual', name: 'Relinquished', spell: null, tributes: [] }; return r; });
  assert.ok(texts(bare).includes('yugi Ritual Summoned Relinquished.'));
});

test('discarding for the hand size limit is logged', () => {
  const room = step(start(), (r) => { r.duel.event = { by: 'kaiba', kind: 'discarded', names: ['Kuriboh'] }; return r; });
  assert.ok(texts(room).includes('kaiba discarded Kuriboh for the hand size limit.'));
  const none = step(room, (r) => { r.duel.event = { by: 'kaiba', kind: 'discarded', names: [] }; return r; });
  assert.equal(none.duel.log.length, room.duel.log.length);
});

test('a monster taken by "take control" is logged as taken, not summoned', () => {
  const room = step(start(), (r) => { r.hostBoard.m1[2] = card(10, 'Dark Magician', { user: 'kaiba', controlTaken: true }); return r; });
  assert.ok(texts(room).includes('yugi took control of Dark Magician.'));
});

test('the log says where a card added to the hand came from', () => {
  let room = start();
  room = step(room, (r) => { r.hostBoard.hand = [1, 2, 3, 4, 5].map((i) => card(i, `c${i}`)); return r; });
  room = step(room, (r) => { r.hostBoard.m1[2] = card(10, 'Kuriboh'); r.hostBoard.m1[3] = card(11, 'Man-Eater Bug', { set: true, defensePosition: true }); r.hostBoard.graveyard = [card(12, 'Sangan', { exists: false })]; r.hostBoard.banishedZone = [card(13, 'D.D. Warrior', { exists: false })]; return r; });
  const from = texts(room).length;
  // Still yugi's Draw Phase: a card back from the field isn't a draw.
  room = step(room, (r) => { r.hostBoard.hand.push({ ...r.hostBoard.m1[2], exists: false }); r.hostBoard.m1[2] = empty(); return r; });
  room = step(room, (r) => { r.hostBoard.hand.push({ ...r.hostBoard.m1[3], exists: false, set: false }); r.hostBoard.m1[3] = empty(); return r; });
  room = step(room, (r) => { r.hostBoard.hand.push(r.hostBoard.graveyard.pop()); return r; });
  room = step(room, (r) => { r.hostBoard.hand.push(r.hostBoard.banishedZone.pop()); return r; });
  room = step(room, (r) => { r.hostBoard.hand.push(card(14, 'Pot of Greed')); return r; });
  assert.deepEqual(texts(room).slice(from), [
    "Kuriboh returned to yugi's hand.",
    "A face-down card returned to yugi's hand.",
    'yugi added Sangan from their graveyard to their hand.',
    'yugi added D.D. Warrior from their banished cards to their hand.',
    'yugi drew a card.',
  ]);
});
