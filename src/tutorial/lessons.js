// The tutorial's lessons. Vex, the rival, says the wrong idea out loud; Juno, the mentor, gives
// every instruction. A lesson is a list of steps, done in order:
//   { say, who, mood }                                      a line; a tap goes on
//   { act: 'read' | 'pick', card, say }                     hold a card to read it / tap the right one
//   { act: 'summon' | 'attack', card, say, wrong, guide }   one move. guide: finger, arrow and glow
//   { act: 'refused', why, card, say, wrong }               a move the rules don't allow, tried on purpose
//   { act: 'solve', say, hint, lose }                       a board to win any way you like
//   { ask: { options, answer, why }, say }                  a question
//   { order: { items, shown }, say }                        put the items in order
// A step with `board` starts from that board (see makeBoard in engine.js).
import { makeBoard } from './engine.js';

const vex = (mood, say, more) => ({ who: 'vex', mood, say, ...more });
const juno = (mood, say, more) => ({ who: 'juno', mood, say, ...more });

const zero = {
  id: 'zero', title: 'Zero Means Zero', icon: 'heart', about: 'Life Points and attacking',
  steps: [
    vex('smug', 'I’m Vex. I’ll spot you a monster and an empty field. Even you can’t miss.', { board: makeBoard({ vex: 1700, mine: { 2: 'ox' } }) }),
    juno('calm', 'And I’m Juno. I’m in your corner.'),
    juno('calm', 'You both have Life Points. Bring his to zero and you win.', { lit: 'vex' }),
    juno('calm', 'Battle Ox has 1700 ATK. That’s how hard it hits, and nothing is guarding Vex.', { lit: 'mine' }),
    juno('hint', 'Drag Battle Ox to his side to attack.', { act: 'attack', card: 'ox', guide: true, wrong: 'Drag Battle Ox up to his side.' }),
    vex('shock', 'I LET you have that.'),
    juno('hint', 'Now he has 3400. Attack again.', { board: makeBoard({ vex: 3400, mine: { 2: 'ox' } }), act: 'attack', card: 'ox', wrong: 'Drag Battle Ox up to his side.' }),
    juno('hint', 'Halfway there. Try to attack a second time.', { act: 'refused', why: 'hit', card: 'ox', wrong: 'Try to attack with Battle Ox again.' }),
    juno('calm', 'It won’t go. Each monster normally attacks once per turn.'),
    juno('calm', 'Vex has 1500 Life Points and no monsters. Battle Ox attacks with 1700. What happens?', { ask: { options: ['You win', 'He has 200 left', 'Nothing. It has to match exactly'], answer: 0, why: 'Right. Anything that takes him to zero wins.' } }),
    juno('calm', 'How many times can one monster normally attack each turn?', { ask: { options: ['As often as you like', 'Once', 'Once for each card in your hand'], answer: 1, why: 'Once. More monsters means more attacks.' } }),
    vex('smug', 'So what if my field was empty? You still can’t attack ME. You need a monster to hit.', { ask: { options: ['He’s right', 'He’s wrong: with no monsters, attacks hit him directly'], answer: 1, why: '...I was testing you.' } }),
    juno('joy', 'That’s lesson one. Well done.'),
  ],
};

const read = {
  id: 'read', title: 'Read the Card', icon: 'book-open', about: 'ATK, DEF and Level',
  steps: [
    vex('smug', 'Big number good, right? Go on, pick the big number.', { board: makeBoard({ hand: ['ox', 'celtic', 'soldier'] }) }),
    juno('hint', 'Which number, though? Hold Battle Ox to read it.', { act: 'read', card: 'ox', wrong: 'That’s a good one too. Hold Battle Ox first.' }),
    juno('calm', 'ATK is how hard a monster hits. DEF is how well it holds when it’s defending.'),
    juno('calm', 'The stars at the top are its Level. Levels 1 to 4 are the easiest to play.'),
    juno('hint', 'Tap the monster that hits hardest.', { act: 'pick', card: 'ox', wrong: 'Look at ATK. Hold a card to see it up close.' }),
    juno('hint', 'Now tap the one that would hold the line best.', { act: 'pick', card: 'soldier', wrong: 'Look at DEF this time. Which is highest?' }),
    vex('shock', 'A rock? You picked a ROCK?'),
    juno('joy', '2000 DEF. Nothing else in your hand could break it.'),
    juno('calm', 'A monster has 1400 ATK and 1200 DEF. Which number do you use when it attacks?', { ask: { options: ['1400', '1200', '2600, both together'], answer: 0, why: 'Right. ATK for attacking.' } }),
    vex('smug', 'Stars are power. More stars, more damage. Obviously.', { ask: { options: ['He’s right', 'He’s wrong: ATK decides the damage, not Level'], answer: 1, why: 'Fine. But mine are SHINIER.' } }),
    juno('joy', 'Read first, then play. You’re ahead of him already.'),
  ],
};

const summon = {
  id: 'summon', title: 'Call Your Monster', icon: 'download', about: 'Normal Summoning',
  steps: [
    vex('smug', '1900 Life Points. One turn. Tick tock.', { board: makeBoard({ vex: 1900, hand: ['fang', 'raider'] }), lit: 'vex' }),
    juno('calm', 'Your field is empty, so you need a monster. These are in your hand.', { lit: 'hand' }),
    juno('hint', 'Normal Summon the one that can finish him. Drag it to a glowing zone.', { act: 'summon', card: 'raider', guide: true, wrong: 'Silver Fang hits for 1200, so Vex would survive. Which one hits for 1900?', set: 'Set puts it face-down, and it couldn’t attack this turn. Choose Normal Summon.' }),
    juno('joy', 'A Normal Summon puts a monster face-up, ready to fight.'),
    juno('hint', 'Got another one? Try to Summon Silver Fang too.', { act: 'refused', why: 'summoned', card: 'fang', guide: true, wrong: 'Try it with Silver Fang, in an empty zone.' }),
    vex('smug', 'Ha! One Normal Summon or Set per turn. Did you think I’d let that slide?'),
    juno('hint', 'He’s right, for once. Attack!', { act: 'attack', card: 'raider', guide: true, wrong: 'Drag Vorse Raider up to his side.' }),
    vex('shock', 'What?! No. That was luck!'),
    juno('calm', 'Put your turn in order.', { order: { items: ['Read your hand', 'Normal Summon a monster', 'Attack with it'], shown: [2, 0, 1], why: 'That’s the rhythm of a turn.' } }),
    juno('calm', 'You Normal Summoned this turn. Can you also Set a monster?', { ask: { options: ['Yes', 'No, it’s one or the other'], answer: 1, why: 'Right. One Normal Summon or Set, each turn.' } }),
    vex('respect', '...Fine, it was a little bit good. Tell no one.'),
  ],
};

const clash = {
  id: 'clash', title: 'Clash', icon: 'zap', about: 'When monsters fight',
  steps: [
    vex('smug', 'My monsters hit back, Rookie.', { board: makeBoard({ mine: { 2: 'raider' }, foe: { 2: 'ox' } }) }),
    juno('calm', 'When monsters fight, the higher ATK wins. The loser’s owner takes the difference.'),
    juno('hint', '1900 against 1700. Attack Battle Ox.', { act: 'attack', card: 'raider', guide: true, wrong: 'Drag Vorse Raider onto Battle Ox.' }),
    juno('joy', 'Battle Ox is destroyed, and Vex takes the 200 left over.'),
    juno('hint', 'Now the wrong way round. Attack with Celtic Guardian and see.', { board: makeBoard({ mine: { 2: 'celtic' }, foe: { 2: 'ox' } }), act: 'attack', card: 'celtic', wrong: 'Drag Celtic Guardian onto Battle Ox. It’s only practice.' }),
    vex('smug', '1400 into 1700? You just did my job for me.'),
    juno('calm', 'You lost your monster and 300 Life Points. Check ATK before you attack.'),
    juno('hint', 'One more. 1900 against 1900.', { board: makeBoard({ mine: { 2: 'raider' }, foe: { 2: 'gemini' } }), act: 'attack', card: 'raider', wrong: 'Drag Vorse Raider onto Gemini Elf.' }),
    juno('calm', 'A tie destroys both, and nobody takes damage.'),
    juno('calm', 'Your 1900 ATK monster attacks his 1600. How much damage does he take?', { ask: { options: ['1900', '300', '1600', 'None'], answer: 1, why: 'Right. 1900 take away 1600.' } }),
    juno('calm', 'Your 1400 attacks his 1700. Who takes damage?', { ask: { options: ['He does', 'You do', 'Nobody'], answer: 1, why: 'You do, 300. Attacking doesn’t make you safe.' } }),
    vex('smug', 'If they tie, I win. Tie goes to the better-looking player.', { ask: { options: ['He’s right', 'He’s wrong: both monsters are destroyed, with no damage'], answer: 1, why: 'I notice you didn’t deny the other part.' } }),
    juno('joy', 'You can read a fight before it happens now. That’s the game.'),
  ],
};

const path = {
  id: 'path', title: 'Clear the Path', icon: 'git-merge', about: 'Attacking in the right order',
  steps: [
    vex('smug', 'You’ll have to get through my monster first. You won’t.', { board: makeBoard({ vex: 1600, mine: { 1: 'celtic', 3: 'raider' }, foe: { 2: 'ox' } }) }),
    juno('calm', 'While he has a monster, you can’t attack him directly.'),
    juno('hint', 'You have two attackers, and he has 1600 Life Points. Win this turn.', { act: 'solve', board: makeBoard({ vex: 1600, mine: { 1: 'celtic', 3: 'raider' }, foe: { 2: 'ox' } }), hint: 'Which of yours can beat 1700? Send that one first, then hit him with the other.', lose: ['juno', 'hint', 'Not quite. Order matters here. Let’s reset the board.'] }),
    vex('shock', 'You moved my Ox. Nobody moves my Ox.'),
    juno('joy', '200 from the fight, then 1400 straight through. Exactly 1600.'),
    juno('calm', 'Put the attack in order.', { order: { items: ['Find a monster that beats his', 'Attack his monster', 'Attack him directly with the rest'], shown: [1, 2, 0], why: 'Clear the path, then go through it.' } }),
    vex('smug', 'I have one monster, so I’m completely safe.', { ask: { options: ['He’s right', 'He’s wrong: once it’s gone, your other monsters can hit him'], answer: 1, why: 'I’m going to need more monsters.' } }),
    vex('respect', 'You’re ready for a real one. Don’t let it go to your head.'),
  ],
};

const final = {
  id: 'first-blood', title: 'First Blood', icon: 'award', about: 'Final challenge: no hints', final: true,
  steps: [
    vex('smug', 'No hints. No mercy. No chance.', { board: makeBoard({ vex: 1700, mine: { 2: 'celtic' }, foe: { 2: 'doll' }, hand: ['ox', 'raider', 'fang'] }) }),
    juno('calm', 'He has 1700 Life Points. Win this turn.', { act: 'solve', board: makeBoard({ vex: 1700, mine: { 2: 'celtic' }, foe: { 2: 'doll' }, hand: ['ox', 'raider', 'fang'] }), lose: ['vex', 'respect', 'Closer than I expected. Don’t tell anyone I said that.'] }),
    vex('shock', 'Wait. Count that again. ...No, don’t.'),
    vex('respect', '...Best of three, Rookie.'),
  ],
};

export const UNITS = [
  { id: 'first-blood-unit', title: 'First Blood', about: 'Bring your rival to zero', lessons: [zero, read, summon, clash, path, final] },
  { id: 'hold-the-line', title: 'Hold the Line', about: 'Defense, Setting and Tributes', soon: true, lessons: [] },
  { id: 'spells-and-traps', title: 'Spells and Traps', about: 'Break the rules', soon: true, lessons: [] },
  { id: 'the-turn', title: 'The Turn', about: 'Your first full duel', soon: true, lessons: [] },
];

export const LESSONS = UNITS.flatMap((unit) => unit.lessons);
export const lessonOf = (id) => LESSONS.find((lesson) => lesson.id === id) || null;

// 'done', 'open' or 'locked'. Lessons open one after another; a unit's final challenge is always
// open, so someone who already plays can go straight to it.
export function lessonStatus(id, done) {
  if (done.includes(id)) return 'done';
  const at = LESSONS.findIndex((lesson) => lesson.id === id);
  return LESSONS[at].final || at === 0 || done.includes(LESSONS[at - 1].id) ? 'open' : 'locked';
}

// The lessons finished after this one. Winning a final challenge on the first try finishes its whole unit.
export function afterLesson(id, done, firstTry) {
  const unit = UNITS.find((u) => u.lessons.some((lesson) => lesson.id === id));
  const more = lessonOf(id).final && firstTry ? unit.lessons.map((lesson) => lesson.id) : [id];
  return [...new Set([...done, ...more])];
}

// Going from one list of finished lessons to a longer one: which were finished, and which that unlocked.
export function unlockedBy(before, after) {
  return {
    finished: LESSONS.map((lesson) => lesson.id).filter((id) => after.includes(id) && !before.includes(id)),
    opened: LESSONS.map((lesson) => lesson.id).filter((id) => lessonStatus(id, before) === 'locked' && lessonStatus(id, after) === 'open'),
  };
}

// What the window at the end of a lesson says, going from the lessons finished before to those finished now.
export function finishText(id, before, after) {
  const lesson = lessonOf(id);
  if (!lesson.final) return `${lesson.title}: done.`;
  const beat = before.includes(id) ? 'You beat Vex.' : 'You beat Anton - I mean Vex.';
  return after.length - before.length > 1 ? `${beat} First try, so all of Unit 1 is complete.` : beat;
}
