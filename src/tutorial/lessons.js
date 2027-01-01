// The tutorial's lessons. Vex, the rival, says the wrong idea out loud; Juno, the mentor (or Han, standing
// in for him), gives every instruction. A lesson is a list of steps, done in order:
//   { say, who, mood }                                      a line; a tap goes on
//   { act: 'read' | 'pick', card, say }                     hold a card to read it / tap the right one
//   { act: 'summon' | 'attack', card, say, wrong, guide }   one move. guide: finger, arrow and glow
//     call: on a Summon, the monster Marauding Captain brings along; wrongCall is said for another
//     use: on an attack, the cards to use in the middle of it; wrongUse is said for others
//   { act: 'turn', card, say, wrong, guide }                double-tap: change position, or flip
//   { act: 'effect', card, target, say, wrong, wrongTarget }  use a monster's effect; target: the monster to Tribute
//   { act: 'end', say, wrong, guide, answer }               end the turn; Vex attacks or Summons. answer: the
//                                                           Set card to use when he does; wrong is said until it is.
//                                                           letIn: he has to be let through
//   { act: 'cast', card, target, say, wrong, wrongHow, wrongTarget }  use a Spell; target: the monster it goes on
//   { act: 'place', card, say, wrong }                      Set a Spell or Trap
//   { act: 'refused', why, card, say, wrong }               a move the rules don't allow, tried on purpose
//   { act: 'draw', say, wrong }                             draw from the Deck
//   { act: 'phase', to, say, wrong }                        go on to that phase
//   { act: 'discard', say, wrong }                          discard a card, any card
//   { act: 'answer', card, respond, wrongReply }            Vex uses that card, and you can answer it (chain.js)
//     respond: on any move, the answers it asks for, in order (null: don't respond). tryFirst: a card that's too
//     slow, to be tried before the right one
//   { act: 'special', card, with, say, wrong }              Summon it from the Extra Deck, using those monsters.
//     with: on a 'cast' step, the monsters a Ritual Spell Tributes; wrongTarget is said for others
//   { act: 'survive', safe, turn, say, hint, lose }         get through Vex's turn. safe: without losing anything
//   { act: 'solve', say, hint, lose }                       a board to win any way you like
//   { ask: { options, answer, why, match, shows }, say }    a question. match: two monsters to show with it; shows: a card
//     It's asked again days later (reviews.js). alone: how it reads by itself; here: it only makes sense in its lesson
//   { order: { items, shown }, say }                        put the items in order
//   { deal: { decks, answer, why }, say }                   deal hands from different Decks, then choose one
//   { trim: { cards, out, keep, keepAny, why }, say }       take out the cards that don't belong; out: why, for each
// A 'summon' step can ask for how: 'set'; wrongHow is said when the other way is chosen. In a "solve" step
// with turns, held and broke are what Vex says after his attack. turn: what he says as his turn starts.
// {name} in a line is the player's username.
// A step with `board` starts from that board (see makeBoard in engine.js).
import { makeBoard } from './engine.js';

const vex = (mood, say, more) => ({ who: 'vex', mood, say, ...more });
const juno = (mood, say, more) => ({ who: 'juno', mood, say, ...more });
// Takes over some lessons while Juno's on vacation: kind to the player, hard on Vex ('stern' is for him).
// Such a lesson has coach: 'han', so he also says the hints LessonPage.js adds.
const han = (mood, say, more) => ({ who: 'han', mood, say, ...more });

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
    juno('hint', 'Normal Summon the one that can finish him. Drag it to a glowing zone.', { act: 'summon', card: 'raider', guide: true, wrong: 'Silver Fang hits for 1200, so Vex would survive. Which one hits for 1900?', wrongHow: 'Set puts it face-down, and it couldn’t attack this turn. Choose Normal Summon.' }),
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

const shields = {
  id: 'shields', title: 'Shields Up', icon: 'shield', about: 'Defense Position',
  steps: [
    vex('smug', '1300 against 1900. I’ll wait while you do the math.', { board: makeBoard({ you: 500, mine: { 2: 'soldier' }, foe: { 2: 'raider' }, positions: true, turns: 9 }) }),
    juno('calm', 'If he attacks now, you take 600. You only have 500 left.', { lit: 'you' }),
    juno('hint', 'So don’t trade punches. Double-tap Giant Soldier to turn it sideways.', { act: 'turn', card: 'soldier', guide: true, wrong: 'Double-tap Giant Soldier to defend with it.' }),
    juno('calm', 'That’s Defense Position. Now his 1900 ATK has to get through 2000 DEF.'),
    juno('hint', 'Tap End turn, and let him try.', { act: 'end', guide: true, wrong: 'You’re ready. Tap End turn.' }),
    vex('shock', 'Ow! Who puts a wall THERE?'),
    juno('joy', 'He hit a wall that was 100 too strong, so he took the 100.'),
    juno('hint', 'What if the wall is too weak? Silver Fang has 800 DEF. End your turn.', { board: makeBoard({ you: 500, mine: { 2: { k: 'fang', pos: 'def' } }, foe: { 2: 'raider' }, positions: true, turns: 9 }), act: 'end', wrong: 'Leave Silver Fang defending, and tap End turn.' }),
    juno('calm', 'Silver Fang is gone, but look at your Life Points. Still 500.', { lit: 'you' }),
    vex('smug', 'I beat your defender, so you lose Life Points.', { ask: { options: ['He’s right', 'He’s wrong: a beaten defender normally costs you no Life Points'], answer: 1, why: 'Then what was the POINT of attacking?' } }),
    juno('calm', 'He attacks your 2000 DEF defender with 1500 ATK. What happens?', { ask: { options: ['Your monster is destroyed', 'You lose 500', 'He loses 500'], answer: 2, why: 'Right. A strong wall hurts whoever runs into it.' } }),
    juno('joy', 'You don’t have to win every fight. Sometimes you just have to still be here.'),
  ],
};

const faceDown = {
  id: 'face-down', title: 'Face Down', icon: 'eye-off', about: 'Setting a monster',
  steps: [
    vex('smug', 'Show me what you’ve got. All of it. Right now.', { board: makeBoard({ foe: { 2: 'ox' }, hand: ['elf', 'fang'], positions: true, turns: 9 }) }),
    juno('calm', 'You don’t have to. A Set monster goes face-down, already defending.'),
    juno('hint', 'Drag Mystical Elf to a zone and choose Set.', { act: 'summon', how: 'set', card: 'elf', guide: true, wrong: 'Mystical Elf has 2000 DEF. Set that one.', wrongHow: 'Face-up, her 800 ATK is an easy target. Choose Set.' }),
    juno('hint', 'Try to Set Silver Fang as well.', { act: 'refused', why: 'summoned', card: 'fang', wrong: 'Try it with Silver Fang, in an empty zone.' }),
    juno('calm', 'No luck. You get one Normal Summon or Set each turn, not both.'),
    juno('hint', 'Now tap End turn. He can’t see what he’s attacking.', { act: 'end', guide: true, wrong: 'You’re ready. Tap End turn.' }),
    vex('shock', 'You HID that. That’s cheating. Is that cheating?'),
    juno('joy', 'It’s not. When a face-down monster is attacked, it flips up and defends. He lost 300.'),
    juno('calm', 'Which position is a Set monster in?', { ask: { options: ['Face-up Attack Position', 'Face-down Defense Position', 'It depends on its Level'], answer: 1, why: 'Right. Hidden, and already defending.' } }),
    vex('smug', 'If you Set a monster, you can still Normal Summon one. They’re different things.', { ask: { options: ['He’s right', 'He’s wrong: it’s one or the other each turn'], answer: 1, why: 'I was HOPING you’d try it.' } }),
    juno('joy', 'What he doesn’t know can hurt him.'),
  ],
};

const surprise = {
  id: 'surprise', title: 'Surprise!', icon: 'refresh-cw', about: 'Flip Summoning',
  steps: [
    vex('smug', '3300 Life Points, and you’re hiding behind one little card.', { board: makeBoard({ vex: 3300, mine: { 2: { k: 'celtic', pos: 'set' } }, hand: ['raider'], positions: true }) }),
    juno('calm', 'You Set that Celtic Guardian last turn, so now you can flip it.', { lit: 'mine' }),
    juno('hint', 'Double-tap it to Flip Summon it.', { act: 'turn', card: 'celtic', guide: true, wrong: 'First double-tap your face-down monster.' }),
    juno('calm', 'It’s in Attack Position now. And a Flip Summon doesn’t use up your Normal Summon.'),
    juno('hint', 'He has 3300 Life Points and nothing in the way. Finish it.', { act: 'solve', board: makeBoard({ vex: 3300, mine: { 2: { k: 'celtic', moved: true } }, hand: ['raider'], positions: true }), hint: 'You need both attacks: 1400 and 1900. Who isn’t on the field yet?', lose: ['juno', 'hint', 'That leaves him standing. You still had your Normal Summon. Let’s reset the board.'] }),
    vex('shock', 'Two?! There was ONE. I counted. It was easy to count.'),
    juno('hint', 'One catch. Set Silver Fang.', { board: makeBoard({ hand: ['fang'], positions: true }), act: 'summon', how: 'set', card: 'fang', wrong: 'Drag Silver Fang to a zone and choose Set.', wrongHow: 'Choose Set this time, so it’s face-down.' }),
    juno('hint', 'Now try to flip it straight away. Double-tap it.', { act: 'refused', why: 'freshSet', card: 'fang', wrong: 'Double-tap Silver Fang to try to flip it.' }),
    juno('calm', 'It won’t go. You can’t flip a monster the turn you Set it.'),
    juno('calm', 'Put the surprise in order.', { order: { items: ['Set a monster', 'Wait until your next turn', 'Flip Summon it', 'Attack with it'], shown: [2, 0, 3, 1], why: 'Patience first, then the surprise.' } }),
    juno('calm', 'You Flip Summoned a monster this turn. Can you also Normal Summon one?', { ask: { options: ['Yes', 'No'], answer: 0, why: 'Yes. That’s how you get two attackers at once.' } }),
    vex('respect', '...It was a good trick. For a trick.'),
  ],
};

const price = {
  id: 'price', coach: 'han', title: 'Pay the Price', icon: 'layers', about: 'Tributes for big monsters',
  steps: [
    vex('smug', 'Look at all those stars in your hand. Shame you can’t use them.', { board: makeBoard({ vex: 600, mine: { 2: 'fang' }, foe: { 2: 'raider' }, hand: ['skull', 'dragon'], positions: true }) }),
    han('calm', 'Yoroshiku, {name}! I’m Han. Juno’s on vacation, so I’m your sensei today. I’ve heard good things about you.'),
    han('stern', 'I’ve heard about you too, Vex.'),
    vex('shock', 'I never thought I’d say this. When’s Juno back?'),
    han('calm', 'Levels 1 to 4 are free. Levels 5 and 6 cost one of your monsters. Level 7 and up costs two.'),
    han('hint', 'Blue-Eyes is Level 8. Try to Summon it. Go on, aim high.', { act: 'refused', why: 'tributes', card: 'dragon', wrong: 'Drag Blue-Eyes White Dragon onto your side.' }),
    han('calm', 'It needs two Tributes, and you only have Silver Fang. No harm done. I’ve got a better idea.'),
    han('hint', 'Summoned Skull is Level 6. Drag it onto Silver Fang to Tribute it.', { act: 'summon', card: 'skull', guide: true, wrong: 'Summoned Skull is the one you can afford.', wrongHow: 'Set, it couldn’t attack this turn. Choose Tribute Summon.' }),
    vex('shock', 'You gave up a perfectly good dog for THAT?'),
    han('stern', 'The dog did more for {name} than you’ve done all day.'),
    han('hint', '2500 against 1900, and he has 600 left. Ganbatte! You can do this. Attack!', { act: 'attack', card: 'skull', guide: true, wrong: 'Drag Summoned Skull onto Vorse Raider.' }),
    han('joy', 'Exactly 600! One small monster, one big finish. I knew you had it.'),
    han('calm', 'How many Tributes does a Level 5 monster need?', { ask: { options: ['None', 'One', 'Two'], answer: 1, why: 'One. Levels 5 and 6 cost one.' } }),
    han('calm', 'You Tribute Summoned this turn. Can you Normal Summon another monster?', { ask: { options: ['Yes, a small one', 'No, a Tribute Summon is your Normal Summon'], answer: 1, why: 'Right. It’s a Normal Summon with a price.' } }),
    vex('smug', 'So the best Deck is all giant dragons.', { ask: { options: ['He’s right', 'He’s wrong: with no small monsters, there’s nothing to Tribute'], answer: 1, why: '...That explains last week.' } }),
    han('stern', 'It explains every week, Vex.'),
    han('joy', 'Small monsters aren’t weak. They’re how the big ones get here. Otsukare, {name}. Great work today.'),
  ],
};

const choose = {
  id: 'choose', title: 'Attack or Defend?', icon: 'help-circle', about: 'Picking the right moment',
  steps: [
    vex('smug', 'Let’s say a friend of mine needs advice. A friend. Not me.', { board: makeBoard({ mine: { 2: 'ox' }, foe: { 2: 'doll' }, positions: true }) }),
    juno('calm', 'Help his “friend” out. Pick the move and the reason.'),
    vex('smug', 'My friend has Battle Ox. The other guy has Rogue Doll, attacking.', { ask: { match: { his: 'ox', facing: 'doll', pos: 'atk' }, options: ['Defend. 1600 is too close to risk', 'Attack. Rogue Doll is destroyed and they lose 100', 'Attack. They lose the full 1700'], answer: 1, why: 'That’s what my friend was going to say.' } }),
    vex('smug', 'Now Celtic Guardian, against a rock that’s lying down.', { ask: { here: true, match: { his: 'celtic', facing: 'soldier', pos: 'def' }, options: ['Don’t attack. He’d lose 600', 'Attack. It can’t hurt him while it’s defending', 'Attack. 1400 beats its 1300 ATK'], answer: 0, why: 'My friend may have already done that one.' } }),
    vex('smug', 'Last one. Battle Ox, facing Gemini Elf, with 100 Life Points left.', { ask: { here: true, match: { his: 'ox', facing: 'gemini', pos: 'atk' }, options: ['Stay in Attack Position. 1700 is a lot', 'Attack first, before they can', 'Switch to Defense. He’d lose the monster, not the duel'], answer: 2, why: 'I knew that. I was testing you.' } }),
    juno('calm', 'When is defending better than attacking?', { ask: { options: ['When their attack would beat your monster', 'Always, it’s safer', 'Never, attacking wins duels'], answer: 0, why: 'Right. Give up the fight, keep the Life Points.' } }),
    vex('respect', 'My friend says thanks. He’s still going to beat you.'),
  ],
};

const threeTurns = makeBoard({ you: 500, vex: 1300, foe: { 2: 'raider' }, hand: ['ox', 'soldier', 'elf', 'dragon'], positions: true, turns: 3 });
const wall = {
  id: 'three-turns', title: 'Hold the Line', icon: 'award', about: 'Final challenge: three turns, no hints', final: true,
  steps: [
    vex('smug', 'Three turns. I’ll only need one.', { board: threeTurns }),
    juno('calm', 'He has 1300 Life Points, and he attacks after each of your turns. Win within three.', {
      act: 'solve', board: threeTurns, lose: ['vex', 'respect', 'Walls first, Rookie. ...Forget I said that.'],
      held: [['shock', 'Ow! Who puts a wall there?'], ['respect', 'Another wall? ...Stop smiling.']], broke: ['smug', 'One less thing in my way.'],
    }),
    vex('shock', 'You WAITED. Nobody ever waits.'),
    vex('respect', '...Fine. Two walls and a dragon. I’d have done the same.'),
  ],
};

const magic = {
  id: 'one-shot', title: 'One-Shot Magic', icon: 'sun', about: 'Normal Spells',
  steps: [
    vex('smug', 'You taught me walls. Enjoy mine.', { board: makeBoard({ vex: 1900, mine: { 2: 'raider' }, foe: { 2: { k: 'soldier', pos: 'def' } }, hand: ['fissure'], spells: true }) }),
    juno('calm', 'Your 1900 can’t break his 2000 DEF. So don’t fight it. Use a Spell.', { lit: 'hand' }),
    juno('calm', 'Spells go in the row behind your monsters. You use them on your own turn.', { lit: 'back' }),
    juno('hint', 'Fissure destroys his face-up monster with the lowest ATK. Drag it to the back row and activate it.', { act: 'cast', card: 'fissure', guide: true, wrong: 'Not yet. Play Fissure first.', wrongHow: 'Set, it would just sit there. Choose Activate.' }),
    juno('calm', 'A Normal Spell does its job once, then goes to the Graveyard.'),
    juno('hint', 'The wall is gone. Attack!', { act: 'attack', card: 'raider', guide: true, wrong: 'Drag Vorse Raider up to his side.' }),
    vex('shock', 'My wall! I only just learned walls!'),
    juno('hint', 'Now he has 1300, and you have no monsters at all. Win anyway.', { board: makeBoard({ vex: 1300, hand: ['hinotama', 'ookazi'], spells: true }), act: 'solve', hint: 'Hold each card to read it. Nobody said you can only play one.', lose: ['juno', 'hint', 'He’s still standing. Activate both of them this time.'] }),
    juno('joy', '500 and 800. There’s no once-per-turn limit on playing Spells.'),
    vex('smug', 'One Spell per turn. Same as Normal Summons.', { ask: { options: ['He’s right', 'He’s wrong: play as many Spells as you like'], answer: 1, why: 'Nobody TELLS me these things.' } }),
    juno('calm', 'What happens to a Normal Spell after you use it?', { ask: { options: ['It goes back to your hand', 'It stays on the field', 'It goes to the Graveyard'], answer: 2, why: 'Right. One use, so pick your moment.' } }),
    juno('joy', 'If you can’t go through a wall, take the wall away.'),
  ],
};

const power = {
  id: 'power-up', title: 'Power Up', icon: 'trending-up', about: 'Equip Spells',
  steps: [
    vex('smug', '1900 ATK. Your best is 1400. This is just sad.', { board: makeBoard({ vex: 200, mine: { 1: 'fang', 3: 'celtic' }, foe: { 2: 'raider' }, hand: ['nuzzler'], spells: true }) }),
    juno('calm', 'An Equip Spell stays on the field and makes one monster stronger.', { lit: 'hand' }),
    juno('hint', 'Malevolent Nuzzler adds 700 ATK. Activate it, then tap Celtic Guardian.', { act: 'cast', card: 'nuzzler', target: 'celtic', guide: true, wrong: 'Play Malevolent Nuzzler first.', wrongHow: 'Set, it wouldn’t help anyone. Choose Activate.', wrongTarget: 'Silver Fang would only reach 1900. Put it on Celtic Guardian.' }),
    juno('hint', '2100 against 1900, and he has 200 left. Attack!', { act: 'attack', card: 'celtic', guide: true, wrong: 'Attack with Celtic Guardian, the one you powered up.' }),
    vex('shock', 'That elf was NOT that big a second ago.'),
    juno('hint', 'What if you’d picked Silver Fang? Equip it and see.', { board: makeBoard({ mine: { 1: 'fang', 3: 'celtic' }, foe: { 2: 'raider' }, hand: ['nuzzler'], spells: true }), act: 'cast', card: 'nuzzler', target: 'fang', wrong: 'Play Malevolent Nuzzler first.', wrongHow: 'Choose Activate.', wrongTarget: 'Put it on Silver Fang this time. It’s only practice.' }),
    juno('hint', '1900 against 1900. Attack with Silver Fang.', { act: 'attack', card: 'fang', wrong: 'Attack with Silver Fang.' }),
    juno('calm', 'A tie, so both were destroyed. Your Equip Spell went with Silver Fang.'),
    vex('smug', 'Equip Spells wear off at the end of the turn.', { ask: { options: ['He’s right', 'He’s wrong: they stay as long as the monster does'], answer: 1, why: 'So it’s just... big now? Forever?' } }),
    juno('calm', 'Your equipped monster is destroyed. What happens to the Equip Spell?', { ask: { options: ['It’s destroyed too', 'It moves to another monster', 'It returns to your hand'], answer: 0, why: 'Right. Choose carefully who gets it.' } }),
    juno('joy', 'The right card on the right monster. That’s the whole trick.'),
  ],
};

const trap = {
  id: 'set-the-trap', title: 'Set the Trap', icon: 'alert-triangle', about: 'Trap Cards',
  steps: [
    vex('smug', 'Summoned Skull. 2500. You have a dog and 500 Life Points.', { board: makeBoard({ you: 500, vex: 1200, mine: { 2: 'fang' }, foe: { 2: 'skull' }, hand: ['armor'], spells: true, turns: 9 }) }),
    juno('calm', 'Sakuretsu Armor destroys a monster that attacks you. But Traps are slow.', { lit: 'hand' }),
    juno('hint', 'Set it now, and let him walk into it. Drag it to the back row.', { act: 'place', card: 'armor', guide: true, wrong: 'Set Sakuretsu Armor first.' }),
    juno('hint', 'Try to use it right away. Tap it.', { act: 'refused', why: 'freshTrap', card: 'armor', wrong: 'Tap your face-down card.' }),
    juno('calm', 'It won’t go. A Trap has to wait until the turn after you Set it.'),
    juno('hint', 'His turn is soon enough. Tap End turn, and use it when he attacks.', { act: 'end', answer: 'armor', guide: true, wrong: 'Silver Fang won’t survive that. Use Sakuretsu Armor!' }),
    vex('shock', 'I saw that coming. I just didn’t DO anything about it.'),
    juno('hint', 'His side is empty, and he has 1200 left. Finish him.', { act: 'attack', card: 'fang', guide: true, wrong: 'Drag Silver Fang up to his side.' }),
    juno('calm', 'When can you use a Trap?', { ask: { options: ['Straight from your hand', 'The same turn you Set it', 'From the turn after you Set it'], answer: 2, why: 'Right. That includes your opponent’s turn.' } }),
    vex('smug', 'You drew a Trap while I was attacking? Too bad. Oh wait, can you use it?', { ask: { options: ['Yes, from your hand', 'No, it has to be Set first'], answer: 1, why: 'Good. I mean, good for ME.' } }),
    juno('joy', 'He attacked a 1200 ATK dog and lost his best monster.'),
  ],
};

const when = {
  id: 'read-the-when', title: 'Read the “When”', icon: 'clock', about: 'Trap timing',
  steps: [
    vex('smug', 'A face-down card. Ooh. Should I be scared?', { board: makeBoard({ mine: { 2: 'celtic' }, back: { 2: 'hole' }, spells: true, turns: 9, plays: ['kuriboh', 'raider'] }) }),
    juno('calm', 'That’s Trap Hole. It works WHEN he Normal or Flip Summons a monster with 1000 or more ATK.', { lit: 'back' }),
    juno('hint', 'End your turn, and watch what he Summons.', { act: 'end', guide: true, wrong: 'Leave everything as it is, and tap End turn.' }),
    juno('calm', 'Kuriboh has 300 ATK, so Trap Hole couldn’t be used. It’s still waiting.', { lit: 'back' }),
    juno('hint', 'Give him another turn.', { act: 'end', answer: 'hole', wrong: 'This is the moment. 1900 ATK, Normal Summoned. Use Trap Hole!' }),
    vex('shock', 'I hadn’t even attacked yet!'),
    juno('joy', 'You didn’t need him to. Every Trap names its own moment.'),
    juno('calm', 'Which of these lets you use Trap Hole?', { ask: { shows: 'hole', options: ['He Sets a monster', 'He Special Summons Summoned Skull', 'He Normal Summons Battle Ox', 'He attacks with Vorse Raider'], answer: 2, why: 'Right. A Normal Summon, with 1700 ATK.' } }),
    juno('calm', 'And Sakuretsu Armor?', { ask: { alone: 'When can you use Sakuretsu Armor?', shows: 'armor', options: ['When he Summons a monster', 'When his monster attacks', 'Whenever you like'], answer: 1, why: 'Right. It waits for an attack.' } }),
    vex('smug', 'I’ll Flip Summon my monster instead. Trap Hole only stops Normal Summons.', { ask: { options: ['He’s right', 'He’s wrong: it says Normal OR Flip Summons'], answer: 1, why: 'You READ it? The whole thing?' } }),
    juno('joy', 'Find the word “when”, and you know when to use it.'),
  ],
};

const SPEEDS = ['From my hand, on my turn', 'Set it first, then wait', 'Either one'];
const quick = {
  id: 'quick-reactions', title: 'Quick Reactions', icon: 'fast-forward', about: 'Quick-Play Spells',
  steps: [
    vex('smug', 'My Raider against your elf. We’ve done this. You lose.', { board: makeBoard({ vex: 200, mine: { 2: 'celtic' }, foe: { 2: 'raider' }, back: { 2: 'rush' }, spells: true, turns: 9 }) }),
    juno('calm', 'You Set Rush Recklessly last turn. It’s a Quick-Play Spell: +700 ATK, until the end of the turn.', { lit: 'back' }),
    juno('hint', 'End your turn. When he attacks, use it.', { act: 'end', answer: 'rush', guide: true, wrong: '1400 loses to 1900. Use Rush Recklessly now!' }),
    vex('shock', 'You can do that in the MIDDLE?!'),
    juno('joy', '2100 against 1900. He walked in and lost his last 200.'),
    juno('hint', 'Same fight, but Rush Recklessly is in your hand. End your turn.', { board: makeBoard({ mine: { 2: 'celtic' }, foe: { 2: 'raider' }, hand: ['rush'], spells: true, turns: 9 }), act: 'end', wrong: 'Leave it in your hand this time, and tap End turn.' }),
    juno('calm', 'You never got to respond. On his turn, a Quick-Play Spell has to be Set already.'),
    juno('calm', 'And like a Trap, it can’t be used the turn you Set it.'),
    juno('calm', 'Sort these. When can you use Fissure?', { ask: { alone: 'When can you use Fissure?', shows: 'fissure', options: SPEEDS, answer: 0, why: 'It’s a Normal Spell, so only on your own turn.' } }),
    juno('calm', 'Sakuretsu Armor?', { ask: { alone: 'When can you use Sakuretsu Armor?', shows: 'armor', options: SPEEDS, answer: 1, why: 'It’s a Trap. Set it first, always.' } }),
    juno('calm', 'Rush Recklessly?', { ask: { alone: 'When can you use Rush Recklessly?', shows: 'rush', options: SPEEDS, answer: 2, why: 'Quick-Play Spells are the only ones that do both.' } }),
    vex('respect', 'You’re reacting now. I liked you better when you just sat there.'),
  ],
};

const sprung = makeBoard({ vex: 2400, mine: { 2: 'ox' }, foe: { 2: 'raider' }, foeBack: { 2: 'armor' }, hand: ['typhoon', 'fissure', 'nuzzler', 'armor'], spells: true });
const trapSprung = {
  id: 'trap-sprung', title: 'Trap Sprung', icon: 'award', about: 'Final challenge: one turn, no hints', final: true,
  steps: [
    vex('smug', 'Go on, attack. That card? Don’t worry about that card.', { board: sprung }),
    juno('calm', 'He has 2400 Life Points. Win this turn. Hold a card to read it.', { act: 'solve', board: sprung, lose: ['vex', 'respect', 'I TOLD you not to worry about it. That was your clue.'], short: ['vex', 'smug', 'Not enough. Read your hand again, Rookie.'] }),
    vex('shock', 'You read me. I hate that.'),
    vex('respect', 'Fine. You’re not a Rookie any more... Challenger.'),
  ],
};

const stops = {
  id: 'six-stops', title: 'Six Stops', icon: 'list', about: 'The phases of a turn',
  steps: [
    vex('smug', 'You’ve been playing in slices. Try a whole turn.', { board: makeBoard({ vex: 3400, deck: ['ox', 'fang', 'elf'], phase: 'draw', spells: true, turns: 9 }) }),
    juno('calm', 'Every turn has six phases, always in the same order. The bar under your Life Points shows where you are.', { lit: 'you' }),
    juno('hint', 'First, the Draw Phase. Tap your Deck to draw a card.', { act: 'draw', guide: true, wrong: 'Tap your Deck to draw.' }),
    juno('hint', 'Next is the Standby Phase. Some cards do things there, but none of yours. Go on to Main Phase 1.', { act: 'phase', to: 'main1', guide: true, wrong: 'Tap the button until you reach Main Phase 1.' }),
    juno('hint', 'Main Phase 1 is for playing cards. Summon Battle Ox.', { act: 'summon', card: 'ox', guide: true, wrong: 'Summon Battle Ox first.', wrongHow: 'It has to attack this turn. Choose Normal Summon.' }),
    juno('hint', 'Now try to attack with it.', { act: 'refused', why: 'phaseAttack', card: 'ox', wrong: 'Try to attack with Battle Ox.' }),
    juno('hint', 'Not yet. Attacks only happen in the Battle Phase. Go there.', { act: 'phase', to: 'battle', guide: true, wrong: 'Tap the button to enter your Battle Phase.' }),
    juno('hint', 'Now attack!', { act: 'attack', card: 'ox', guide: true, wrong: 'Drag Battle Ox up to his side.' }),
    juno('hint', 'Main Phase 2 is one more chance to play cards. Go there.', { act: 'phase', to: 'main2', guide: true, wrong: 'Tap the button to go to Main Phase 2.' }),
    juno('hint', 'You have nothing left to play. Go to the End Phase, then end your turn.', { act: 'end', guide: true, wrong: 'Tap the button until your turn ends.' }),
    vex('smug', 'You needed SIX steps for that?'),
    juno('calm', 'Your turn. Put the phases in order.', { order: { items: ['Draw Phase', 'Standby Phase', 'Main Phase 1', 'Battle Phase', 'Main Phase 2', 'End Phase'], shown: [3, 0, 5, 2, 4, 1], why: 'That’s every turn you’ll ever play.' } }),
    vex('smug', 'I draw whenever I need a card.', { ask: { options: ['He’s right', 'He’s wrong: you draw once, in your Draw Phase'], answer: 1, why: 'So THAT’S why people keep yelling at me.' } }),
    juno('joy', 'You just played a whole turn, start to finish.'),
  ],
};

const after = {
  id: 'attack-first', title: 'Attack First, Decide After', icon: 'eye', about: 'Main Phase 2',
  steps: [
    vex('smug', 'One face-down monster. Come and find out.', { board: makeBoard({ vex: 4000, mine: { 2: 'raider' }, foe: { 2: { k: 'soldier', pos: 'set' } }, hand: ['armor'], phase: 'main1', spells: true, turns: 9, plays: [{ k: 'skull', tribute: true, attacks: true }] }) }),
    juno('calm', 'You could Set your Trap now. But find out what that is before you show him anything else.'),
    juno('hint', 'Keep your card, and go to your Battle Phase.', { act: 'phase', to: 'battle', guide: true, wrong: 'Not yet. Go to your Battle Phase first.' }),
    juno('hint', 'Attack it with Vorse Raider.', { act: 'attack', card: 'raider', guide: true, wrong: 'Drag Vorse Raider up to his side.' }),
    juno('calm', 'Giant Soldier of Stone, with 2000 DEF. That cost you 100, but now you know.'),
    juno('hint', 'You still have Main Phase 2. Go there.', { act: 'phase', to: 'main2', guide: true, wrong: 'Tap the button to go to Main Phase 2.' }),
    juno('hint', 'Vorse Raider needs protecting. Set Sakuretsu Armor.', { act: 'place', card: 'armor', guide: true, wrong: 'Set Sakuretsu Armor first.' }),
    juno('hint', 'End your turn, and use it when he attacks.', { act: 'end', answer: 'armor', guide: true, wrong: 'Summoned Skull beats Vorse Raider. Use Sakuretsu Armor!' }),
    vex('shock', 'You set that AFTER you attacked? That’s allowed?'),
    juno('hint', 'Same turn again, but keep the Trap in your hand. End your turn.', { board: makeBoard({ you: 7900, vex: 4000, mine: { 2: { k: 'raider', hit: true } }, foe: { 2: { k: 'soldier', pos: 'def' } }, hand: ['armor'], phase: 'main2', spells: true, turns: 9, plays: [{ k: 'skull', tribute: true, attacks: true }] }), act: 'end', wrong: 'Leave it in your hand this time, and end your turn.' }),
    juno('calm', 'You lost Vorse Raider and 600 Life Points. Main Phase 2 is easy to forget.'),
    juno('calm', 'Can you Normal Summon in Main Phase 2?', { ask: { options: ['No, only in Main Phase 1', 'Yes, if you haven’t already this turn', 'Yes, one more'], answer: 1, why: 'Right. It’s still one for the whole turn.' } }),
    juno('joy', 'Attack first. Then decide, knowing more than you did.'),
  ],
};

const opening = ['raider', 'elf', 'skull', 'fissure', 'armor'];
const first = {
  id: 'going-first', title: 'Going First', icon: 'flag', about: 'The first turn',
  steps: [
    vex('smug', 'I’ll be generous. You go first.', { board: makeBoard({ hand: opening, deck: ['ox', 'fang'], first: true, phase: 'draw', spells: true, turns: 9 }) }),
    juno('calm', 'A duel starts with five cards each. This is your first hand.', { lit: 'hand' }),
    juno('hint', 'It’s your Draw Phase. Try to draw.', { act: 'refused', why: 'firstDraw', card: 'deck', wrong: 'Tap your Deck.' }),
    juno('hint', 'No draw. Whoever goes first starts with five. Go to Main Phase 1.', { act: 'phase', to: 'main1', wrong: 'Tap the button until you reach Main Phase 1.' }),
    juno('hint', 'Normal Summon Vorse Raider.', { act: 'summon', card: 'raider', wrong: 'Summon Vorse Raider this time.', wrongHow: 'Choose Normal Summon, so it could attack.' }),
    juno('hint', 'Now try to attack.', { act: 'refused', why: 'firstAttack', card: 'raider', wrong: 'Try to attack with Vorse Raider.' }),
    juno('calm', 'No attack either. The first turn is only for getting ready.'),
    juno('hint', 'Start over. He attacks next turn, so get ready. Don’t lose any Life Points or a monster.', { board: makeBoard({ hand: opening, deck: ['ox', 'fang'], first: true, phase: 'main1', spells: true, turns: 9, plays: [{ k: 'gemini', attacks: true }] }), act: 'survive', safe: true, turn: 'Nothing? You did NOTHING? ...Why don’t I like this?', hint: 'His best monsters have around 1900 ATK. Hold your cards to read them. What could stop that?', lose: ['juno', 'hint', 'He got through. You have a wall and a Trap in that hand. Try again.'] }),
    vex('shock', 'I went second! I had an extra card! HOW?'),
    vex('smug', 'Going first is always better.', { ask: { options: ['He’s right', 'He’s wrong: you can’t draw or attack that turn'], answer: 1, why: 'Then why did I let YOU... never mind.' } }),
    juno('calm', 'Your opponent went first. Can you attack on your first turn?', { ask: { options: ['Yes', 'No, nobody attacks on their first turn'], answer: 0, why: 'Right. Only the very first turn of the duel has no attacks.' } }),
    juno('joy', 'Going first means setting up in peace. Use it.'),
  ],
};

const fuel = {
  id: 'cards-are-fuel', coach: 'han', title: 'Cards Are Fuel', icon: 'layers', about: 'Making cards count',
  steps: [
    vex('smug', 'Two monsters. You have none. Do the math.', { board: makeBoard({ vex: 1900, foe: { 1: 'ox', 3: 'doll' }, hand: ['fissure', 'darkhole', 'raider'], phase: 'main1', spells: true }) }),
    han('stern', 'Yare yare. You did math, Vex? Sit down before you hurt yourself.'),
    han('calm', 'It’s Han again. Every card you play is one you don’t have later, {name}. So make each one count.', { lit: 'hand' }),
    han('hint', 'He has 1900 Life Points. Win this turn. I know you can see it.', { act: 'solve', hint: 'One of your Spells can deal with both his monsters. When should you Summon?', lose: ['han', 'hint', 'So close. Which card trades for two, and what does it do to your own monster?'] }),
    han('joy', 'One Dark Hole for two monsters. Sugoi! What a trade. You’re a natural.'),
    han('hint', 'Here you Summoned first. Use Dark Hole now.', { board: makeBoard({ vex: 1900, mine: { 2: 'raider' }, foe: { 1: 'ox', 3: 'doll' }, hand: ['darkhole'], phase: 'main1', spells: true }), act: 'cast', card: 'darkhole', wrong: 'Activate Dark Hole.', wrongHow: 'Choose Activate.' }),
    han('calm', 'It said ALL monsters, and that includes yours. The order you play cards in matters.'),
    han('hint', 'Don’t hoard them either. You can only keep six, and this is seven. Tap one to discard it.', { board: makeBoard({ hand: ['ox', 'skull', 'elf', 'dragon', 'fang', 'fissure', 'typhoon'], phase: 'end', spells: true, turns: 9 }), act: 'discard', wrong: 'Tap a card in your hand to discard it.' }),
    han('calm', 'That only happens in your End Phase. During your turn, you can hold as many as you like.'),
    han('calm', 'Your Deck is empty, and it’s your Draw Phase. What happens?', { ask: { options: ['Nothing. You play with what you have', 'You shuffle your Graveyard into your Deck', 'You lose'], answer: 2, why: 'Right. If you have to draw and can’t, you lose.' } }),
    vex('smug', 'I play my whole hand every turn. Efficient.', { ask: { options: ['He’s right', 'He’s wrong: then he has nothing left when things change'], answer: 1, why: 'I wondered why my turns got so short.' } }),
    han('stern', 'We all wondered, Vex. Then we stopped.'),
    han('joy', 'Trade one for two, and you’ll still have cards when he’s run out. You’re thinking like a champion.'),
  ],
};

const PLANS = ['Win now', 'Hold on'];
const plan = {
  id: 'win-or-survive', title: 'Win or Survive?', icon: 'compass', about: 'Planning a turn',
  steps: [
    juno('calm', 'Ask two things every turn. Can I win now? If not, can I survive his turn?', { board: makeBoard({ vex: 3300, mine: { 1: 'celtic' }, foe: { 2: 'ox' }, hand: ['fissure', 'raider'], phase: 'main1', spells: true }) }),
    vex('smug', '3300 Life Points and a Battle Ox. I’m very comfortable.'),
    juno('hint', 'Can you win now? Add up your ATK, and try it.', { act: 'solve', hint: '1400 and 1900 make 3300. So nothing can be in the way.', lose: ['juno', 'hint', 'He’s still standing. Both of your monsters have to hit him directly.'] }),
    vex('shock', 'I was COMFORTABLE!'),
    juno('hint', 'Now you have 500 Life Points, and you can’t win this turn. Survive his.', { board: makeBoard({ you: 500, foe: { 2: 'skull' }, hand: ['raider', 'fang'], phase: 'main1', spells: true, turns: 9 }), act: 'survive', turn: 'Summoned Skull. Finish this.', hint: 'Your monster will lose that fight either way. Which position costs you no Life Points?', lose: ['juno', 'hint', 'That was more than 500. Lose the monster if you must, but not the duel.'] }),
    juno('joy', 'You lost a monster and kept the duel. That’s a good trade too.'),
    juno('calm', 'He has 1700 Life Points and no monsters. You have Battle Ox.', { ask: { options: PLANS, answer: 0, why: '1700 is exactly enough.' } }),
    juno('calm', 'He has 3000 Life Points and Summoned Skull. You have 900, and Silver Fang.', { ask: { options: PLANS, answer: 1, why: 'Right. Put Silver Fang in Defense Position and wait for a better card.' } }),
    juno('calm', 'He has 1900 Life Points and Rogue Doll. You have Vorse Raider, and Fissure in your hand.', { ask: { options: PLANS, answer: 0, why: 'Fissure clears the way, and Vorse Raider hits for 1900.' } }),
    vex('respect', 'You’re planning now. Next time, no puzzles. A real duel.'),
  ],
};

// The unit's final: a real duel, on its own screen (TutorialDuelPage.js, duel.js).
const firstDuel = { id: 'first-duel', title: 'Your First Duel', icon: 'award', about: 'A full duel against Vex', final: true, duel: true, steps: [] };

// Unit 5: Chains. Every board here is made with `chains: true`.
const chained = (more) => makeBoard({ spells: true, chains: true, ...more });

const back = {
  id: 'answer-back', title: 'Answer Back', icon: 'message-circle', about: 'Responding to a card',
  steps: [
    vex('smug', 'You have 500 Life Points. I have Hinotama. Do the math.', { board: chained({ you: 500, vex: 1000, foe: { 1: 'ox', 3: 'doll' }, back: { 2: 'desserts' }, foeTurn: true }) }),
    juno('calm', 'It’s his turn, but you’re not helpless. When he plays a card, you can answer with one of yours.'),
    juno('calm', 'Just Desserts deals 500 damage for each monster he controls. He has two.', { lit: 'back' }),
    juno('hint', 'He’s about to use Hinotama. When you’re asked, respond with Just Desserts.'),
    vex('smug', 'Hinotama! Bye!', { act: 'answer', card: 'hinotama', respond: ['desserts'], wrongReply: 'That would be the end of you. Use Just Desserts!' }),
    vex('shock', 'I went FIRST! You were supposed to be GONE!'),
    juno('joy', 'He did play first. But your answer happened first, and it finished him.'),
    juno('hint', 'Same moment again. This time, don’t respond.', { board: chained({ you: 500, vex: 1000, foe: { 1: 'ox', 3: 'doll' }, back: { 2: 'desserts' }, foeTurn: true }) }),
    vex('smug', 'Hinotama. Again.', { act: 'answer', card: 'hinotama', respond: [null], wrongReply: 'Not this time. Choose “No Response”, and see what happens.' }),
    juno('calm', 'And that’s 500. You lost with the answer sitting right there.'),
    juno('calm', 'Which of these can you answer Hinotama with?', { ask: { shows: 'hinotama', options: ['A Trap you just drew', 'A Trap you Set last turn', 'A monster in your hand'], answer: 1, why: 'Right. It has to be Set, and not on the same turn.' } }),
    juno('joy', 'Before you let something happen, look at what you’ve Set.'),
  ],
};

const lifo = {
  id: 'last-in-first-out', title: 'Last In, First Out', icon: 'corner-left-up', about: 'The order a Chain resolves in',
  steps: [
    vex('smug', 'Attack my Ox. Please. I have a surprise.', { board: chained({ mine: { 2: 'raider' }, foe: { 2: 'ox' }, foeBack: { 2: 'rush' }, hand: ['book'] }) }),
    juno('calm', 'When cards answer cards, that’s a Chain. The last card played goes first, then the one before it.'),
    juno('calm', 'Book of Moon turns a face-up monster face-down. Keep it for his surprise.', { lit: 'hand' }),
    juno('hint', 'Attack Battle Ox. When Vex answers, respond with Book of Moon.', { act: 'attack', card: 'raider', respond: ['book'], guide: true, wrong: 'Attack first. Drag Vorse Raider up to his side.', wrongReply: '2400 beats your 1900. Use Book of Moon!' }),
    vex('shock', 'Where did my 2400 GO?'),
    juno('joy', 'Book of Moon went first and hid his Ox. Rush Recklessly needs a face-up monster, so it did nothing.'),
    juno('hint', 'Do it again, but don’t respond.', { board: chained({ mine: { 2: 'raider' }, foe: { 2: 'ox' }, foeBack: { 2: 'rush' }, hand: ['book'] }), act: 'attack', card: 'raider', respond: [null], wrong: 'Attack with Vorse Raider.', wrongReply: 'Not this time. Choose “No Response”.' }),
    juno('calm', 'You lost Vorse Raider and 500 Life Points. Same cards, but nobody interrupted him.'),
    juno('calm', 'Three cards are in a Chain. Put them in the order they happen.', { order: { items: ['Chain Link 3: Book of Moon', 'Chain Link 2: Rush Recklessly', 'Chain Link 1: Hinotama'], shown: [2, 0, 1], why: 'Right. Start at the end and work backwards.' } }),
    vex('smug', 'I played mine first, so mine happens first.', { ask: { options: ['He’s right', 'He’s wrong: the last card played happens first'], answer: 1, why: 'Then I’ll just play LAST. ...Wait, how do I do that?' } }),
    juno('joy', 'Last in, first out. That’s the whole rule.'),
  ],
};

const negate = {
  id: 'destroyed-isnt-cancelled', title: 'Destroyed Isn’t Cancelled', icon: 'slash', about: 'Negating a card',
  steps: [
    vex('smug', '500 Life Points again? You really should look after those.', { board: chained({ you: 500, back: { 1: 'typhoon', 3: 'jammer' }, hand: ['fang'], foeTurn: true }) }),
    juno('hint', 'He’ll use Hinotama. Try to stop it with Mystical Space Typhoon.', { lit: 'back' }),
    vex('smug', 'Hinotama!', { act: 'answer', card: 'hinotama', respond: ['typhoon'], wrongReply: 'Try Mystical Space Typhoon this time. It’s only practice.' }),
    juno('calm', 'Typhoon destroyed the card, and you still took 500. Destroying a card doesn’t stop what it’s already doing.'),
    juno('hint', 'To stop it, you have to negate it. Magic Jammer does that, and costs you a card from your hand.', { board: chained({ you: 500, back: { 1: 'typhoon', 3: 'jammer' }, hand: ['fang'], foeTurn: true }) }),
    vex('smug', 'Hinotama! Same as last time!', { act: 'answer', card: 'hinotama', respond: ['jammer'], wrongReply: 'Hinotama would still hit you. Use Magic Jammer.' }),
    vex('shock', 'Where’s the fire? There was going to be FIRE!'),
    juno('joy', 'Negated means it never happens. You paid a card, and you’re still here.'),
    juno('calm', 'There’s one exception. Your turn: he has 1900 Life Points and a Set card.', { board: chained({ vex: 1900, mine: { 2: 'raider' }, foeBack: { 2: 'gravity' }, hand: ['typhoon'] }) }),
    juno('hint', 'He’s about to flip Gravity Bind. It stops your attacks, but only while it’s on the field. Destroy it.'),
    vex('smug', 'Gravity Bind! Nobody over Level 3 attacks!', { act: 'answer', card: 'gravity', respond: ['typhoon'], wrongReply: 'Then you couldn’t attack. Use Mystical Space Typhoon!' }),
    juno('hint', 'It left before it could do anything. Attack!', { act: 'attack', card: 'raider', guide: true, wrong: 'Drag Vorse Raider up to his side.' }),
    juno('calm', 'Which of these can Mystical Space Typhoon really stop?', { ask: { shows: 'typhoon', options: ['Hinotama', 'Fissure', 'An Equip Spell', 'Dark Hole'], answer: 2, why: 'Right. An Equip Spell has to stay on the field to work.' } }),
    juno('joy', 'Ask if the card has to stay on the field to work. If it doesn’t, negate it.'),
  ],
};

const SPEED = ['Speed 1', 'Speed 2', 'Speed 3'];
const speeds = {
  id: 'speed-limits', title: 'Speed Limits', icon: 'zap', about: 'Spell Speeds',
  steps: [
    vex('smug', 'My face-down card is unbeatable this time. I checked.', { board: chained({ you: 1500, vex: 1900, mine: { 2: 'raider' }, foe: { 2: 'ox' }, back: { 1: 'desserts', 3: 'tools' }, foeBack: { 2: 'jammer' }, foeHand: 1, hand: ['fissure'] }) }),
    juno('calm', 'Every Spell and Trap has a speed. To answer a card, yours has to be Speed 2 or 3, and at least as fast.'),
    juno('calm', 'Speed 1 is Normal Spells. Speed 2 is Quick-Play Spells and Normal Traps. Speed 3 is Counter Traps.'),
    juno('hint', 'Play Fissure. When Vex answers, try Just Desserts first, then Seven Tools of the Bandit.', { act: 'cast', card: 'fissure', respond: ['tools'], tryFirst: 'desserts', guide: true, wrong: 'Start with Fissure.', wrongHow: 'Set, it won’t clear the way. Choose Activate.', wrongReply: 'He’d stop your Fissure. Use Seven Tools of the Bandit.' }),
    vex('shock', 'You stopped my STOP?'),
    juno('joy', 'Magic Jammer is Speed 3, so only another Counter Trap could answer it. That cost you 1000, and it’s worth it.'),
    juno('hint', 'Fissure worked, and he has 1900 left. Attack!', { act: 'attack', card: 'raider', guide: true, wrong: 'Drag Vorse Raider up to his side.' }),
    juno('calm', 'Sort these. Fissure?', { ask: { alone: 'Which Spell Speed is Fissure?', shows: 'fissure', options: SPEED, answer: 0, why: 'A Normal Spell. It can’t answer anything.' } }),
    juno('calm', 'Book of Moon?', { ask: { alone: 'Which Spell Speed is Book of Moon?', shows: 'book', options: SPEED, answer: 1, why: 'A Quick-Play Spell.' } }),
    juno('calm', 'Magic Jammer?', { ask: { alone: 'Which Spell Speed is Magic Jammer?', shows: 'jammer', options: SPEED, answer: 2, why: 'A Counter Trap, the fastest there is.' } }),
    juno('calm', 'Sakuretsu Armor?', { ask: { alone: 'Which Spell Speed is Sakuretsu Armor?', shows: 'armor', options: SPEED, answer: 1, why: 'A Trap, but not a Counter Trap.' } }),
    juno('calm', 'Dark Hole?', { ask: { alone: 'Which Spell Speed is Dark Hole?', shows: 'darkhole', options: SPEED, answer: 0, why: 'A Normal Spell, however scary it is.' } }),
    juno('calm', 'Seven Tools of the Bandit?', { ask: { alone: 'Which Spell Speed is Seven Tools of the Bandit?', shows: 'tools', options: SPEED, answer: 2, why: 'A Counter Trap. It can answer another one.' } }),
    juno('joy', 'The card’s icon tells you: a lightning bolt for Quick-Play, a curved arrow for Counter Traps.'),
  ],
};

const bait = {
  id: 'take-the-bait', title: 'Take the Bait', icon: 'anchor', about: 'Making him waste his answer',
  steps: [
    vex('smug', 'One face-down card. You’ll never guess. It’s Magic Jammer. Wait.', { board: chained({ vex: 1900, mine: { 2: 'raider' }, foe: { 2: 'ox' }, foeBack: { 2: { k: 'jammer', seen: true } }, foeHand: 1, hand: ['hinotama', 'fissure'] }) }),
    juno('calm', 'Vex answers the first thing you do. Every time.'),
    juno('hint', 'You need Fissure to work. You have nothing to answer Magic Jammer with. Win this turn.', { act: 'solve', hint: 'He can only use Magic Jammer once. Which of your Spells can you afford to lose?', lose: ['juno', 'hint', 'He’s still standing. He’ll negate whichever Spell comes first, so make that the one you don’t need.'] }),
    vex('shock', 'You WANTED me to do that?'),
    juno('joy', 'Hinotama was the bait. He spent his answer and a card from his hand to save 500.'),
    juno('calm', 'It works both ways. You have a Trap Set, and your opponent plays something small. What now?', { ask: { options: ['Respond right away, every time', 'Ask what you’re saving it for'], answer: 1, why: 'Right. Something worse may be coming.' } }),
    vex('smug', 'A face-down card is only useful if it’s a good one.', { ask: { options: ['He’s right', 'He’s wrong: they don’t know what it is'], answer: 1, why: 'So all those times you had NOTHING back there...' } }),
    juno('joy', 'Make them spend their answers on the wrong questions.'),
  ],
};

const reaction = chained({ you: 1500, vex: 1900, mine: { 2: 'raider' }, foe: { 2: 'ox' }, foeBack: { 1: { k: 'jammer', seen: true }, 3: { k: 'armor', seen: true } }, foeHand: 1, back: { 2: 'tools' }, hand: ['hinotama', 'fissure'] });
const chainReaction = {
  id: 'chain-reaction', title: 'Chain Reaction', icon: 'award', about: 'Final challenge: one turn, no hints', final: true,
  steps: [
    vex('smug', 'Magic Jammer AND Sakuretsu Armor. Yes, I’m telling you. That’s how safe I am.', { board: reaction }),
    juno('calm', 'He has 1900 Life Points. Win this turn. Tap any card to read it, even his.', { act: 'solve', board: reaction, lose: ['vex', 'smug', 'Two Traps, one of you. Try counting.'], short: ['vex', 'smug', 'Still here! Did you use everything? In the right order?'] }),
    vex('shock', 'Both of them? You got past BOTH of them?'),
    vex('respect', 'Fine. That was good. Don’t get used to hearing it, {name}.'),
  ],
};

// Unit 6: the Extra Deck. with: the materials a step asks for. They have Spell & Trap Zones so that the
// Extra Deck has a place next to them.
const stacked = (more) => makeBoard({ spells: true, extra: [], ...more });

const otherDeck = {
  id: 'the-other-deck', title: 'The Other Deck', icon: 'copy', about: 'The Extra Deck and Xyz Summons',
  steps: [
    vex('smug', 'You brought TWO Decks? That’s got to be illegal.', { board: stacked({ vex: 100, mine: { 2: 'raider' }, foe: { 2: 'skull' }, hand: ['gemini'], extra: ['pearl'] }) }),
    juno('calm', 'It’s your Extra Deck: up to 15 monsters, kept apart. You never draw them. You build them from monsters you already have.'),
    juno('hint', 'Tap the Extra Deck, the pile on the left. Then try dropping Gem-Knight Pearl on an empty zone.', { act: 'refused', why: 'materials', card: 'pearl', with: [], guide: true, wrong: 'Tap the pile on the left, then drag Gem-Knight Pearl onto an empty zone.' }),
    juno('calm', 'Not for free. Pearl is an Xyz Monster: it’s made by stacking two Level 4 monsters. You only have one.'),
    juno('hint', 'Normal Summon Gemini Elf. It’s Level 4 too.', { act: 'summon', card: 'gemini', guide: true, wrong: 'Gemini Elf first.', wrongHow: 'Face-down monsters can’t be used. Choose Normal Summon.' }),
    juno('hint', 'Now drag Pearl onto Vorse Raider, tap Gemini Elf as well, and Summon.', { act: 'special', card: 'pearl', with: ['raider', 'gemini'], guide: true, wrong: 'Open the Extra Deck and drag Gem-Knight Pearl onto Vorse Raider.' }),
    juno('joy', 'That was a Special Summon. It doesn’t use up your Normal Summon, and you can do as many as you like.'),
    juno('hint', 'It can attack right away. 2600 against 2500, and he has 100 left.', { act: 'attack', card: 'pearl', guide: true, wrong: 'Drag Gem-Knight Pearl up to his side.' }),
    vex('shock', 'That wasn’t in your hand! I WATCHED your hand!'),
    juno('calm', 'When do you draw the monsters in your Extra Deck?', { ask: { options: ['In your Draw Phase', 'Never. You Summon them once you have the materials'], answer: 1, why: 'Right. They’re always there, waiting for you.' } }),
    vex('smug', 'It says Rank 4. So it’s a Level 4 monster.', { ask: { shows: 'pearl', options: ['He’s right', 'He’s wrong: Xyz Monsters have a Rank and no Level'], answer: 1, why: 'Then why does it have a NUMBER on it?' } }),
    juno('joy', 'Two monsters of the same Level? Look at your Extra Deck.'),
  ],
};

const twoAttacks = stacked({ you: 500, mine: { 2: { k: 'utopia', under: ['raider', 'gemini'] } }, foe: { 1: 'dragon', 3: 'skull' }, turns: 1, swarm: true });
const underneath = {
  id: 'whats-underneath', title: 'What’s Underneath', icon: 'layers', about: 'Using Xyz Materials',
  steps: [
    vex('smug', 'Blue-Eyes AND Summoned Skull. Two attacks. One of you.', { board: twoAttacks }),
    juno('calm', 'Number 39: Utopia is an Xyz Monster, and its two materials are still underneath it. Take one off, and it stops an attack.'),
    juno('hint', 'End your turn. When Blue-Eyes attacks, don’t respond. Just this once.', { act: 'end', letIn: true, guide: true, turn: 'Finally! Blue-Eyes, go!', wrong: 'Not this time. Choose “Don’t respond”, and see what happens.' }),
    juno('calm', '500 damage, and 500 was all you had. The answer was right underneath.'),
    juno('hint', 'Same turn again. Detach a material for each attack.', { board: twoAttacks, act: 'end', answer: 'utopia', guide: true, turn: 'Again! Both of you!', wrong: 'You can’t take that hit. Use Number 39: Utopia!' }),
    vex('shock', 'You stopped them BOTH? With ONE monster?'),
    juno('calm', 'That used up both materials. Next turn, he attacks Utopia again. What happens?', { ask: { alone: 'Utopia has no materials left, and a monster attacks it. What happens?', shows: 'utopia', options: ['It fights with its 2500 ATK', 'It’s destroyed before the fight', 'The attack is negated anyway'], answer: 1, why: 'Right. It’s in the last line of the card. With no materials, being attacked destroys it.' } }),
    juno('joy', 'An Xyz Monster runs on what’s underneath it. Count it before you spend it.'),
  ],
};

const doTheMath = {
  id: 'do-the-math', title: 'Do the Math', icon: 'plus-circle', about: 'Synchro Summons',
  steps: [
    vex('smug', 'White cards now? Did the printer run out of ink?', { board: stacked({ vex: 200, mine: { 2: 'ox' }, foe: { 2: 'skull' }, hand: ['tune'], extra: ['gaia', 'archfiend'] }) }),
    juno('calm', 'Those are Synchro Monsters. You need one Tuner, plus other monsters, and their Levels have to add up exactly.'),
    juno('hint', 'Tune Warrior is a Tuner, Level 3. Normal Summon it.', { act: 'summon', card: 'tune', guide: true, wrong: 'Tune Warrior first.', wrongHow: 'Face-down monsters can’t be used. Choose Normal Summon.' }),
    juno('hint', 'Battle Ox is Level 4. Try Gaia Knight, which is Level 6. Use both monsters.', { act: 'refused', why: 'materials', card: 'gaia', with: ['ox', 'tune'], guide: true, wrong: 'Try Gaia Knight, with both Battle Ox and Tune Warrior.' }),
    juno('calm', '3 + 4 is 7, and Gaia Knight is 6. Too much is as bad as too little.'),
    juno('hint', 'Scrap Archfiend is Level 7. Same two monsters.', { act: 'special', card: 'archfiend', with: ['ox', 'tune'], guide: true, wrong: 'Scrap Archfiend, with Battle Ox and Tune Warrior.' }),
    juno('hint', '2700 against 2500, and he has 200 left. Attack!', { act: 'attack', card: 'archfiend', guide: true, wrong: 'Drag Scrap Archfiend up to his side.' }),
    vex('shock', 'You did MATH at me!'),
    juno('calm', 'You have a Level 3 Tuner and want a Level 8 Synchro Monster. What else do you need?', { ask: { options: ['A Level 4 monster', 'A Level 5 monster', 'A Level 8 monster'], answer: 1, why: 'Right. 3 + 5 = 8.' } }),
    vex('smug', 'Two Level 4 monsters make a Level 8 Synchro. Obviously.', { ask: { options: ['He’s right', 'He’s wrong: neither of them is a Tuner'], answer: 1, why: 'So THAT’S what the T-word means.' } }),
    juno('joy', 'One Tuner, and the numbers match. That’s every Synchro Summon.'),
  ],
};

const together = {
  id: 'better-together', coach: 'han', title: 'Better Together', icon: 'git-merge', about: 'Fusion Summons',
  steps: [
    vex('smug', 'Blue-Eyes. 3000. And your field is empty. Take your time.', { board: stacked({ vex: 200, foe: { 2: 'dragon' }, hand: ['skull', 'poly', 'redeyes'], extra: ['blackskull'] }) }),
    han('stern', 'You’re hiding behind a dragon, Vex. I’d hide too.'),
    han('hint', 'Juno’s off at the beach, so it’s you and me, {name}. Try to Normal Summon Summoned Skull.', { act: 'refused', why: 'tributes', card: 'skull', wrong: 'Try Summoned Skull. Drag it onto one of your Monster Zones.' }),
    han('calm', 'Nothing to Tribute, and that’s fine. You’ve got something better: Polymerization can fuse monsters straight from your hand, whatever their Level.'),
    han('calm', 'A Fusion Monster names what it needs. Black Skull Dragon wants Summoned Skull and Red-Eyes Black Dragon.', { lit: 'hand' }),
    han('hint', 'Activate Polymerization.', { act: 'cast', card: 'poly', guide: true, wrong: 'Use Polymerization. Drag it to your Spell & Trap Zones.', wrongHow: 'Set, it does nothing yet. Choose Activate.' }),
    han('hint', 'Yosh! 3200 ATK, and you made that. Attack Blue-Eyes!', { act: 'attack', card: 'blackskull', guide: true, wrong: 'Drag Black Skull Dragon up to his side.' }),
    vex('shock', 'My DRAGON! With a dragon! A dragon with a SKULL!'),
    han('stern', 'Yes, Vex. We can all see it. Try to keep up.'),
    han('calm', 'What did that Summon cost you?', { ask: { alone: 'You fuse two monsters from your hand with Polymerization. How many cards did that cost you?', options: ['1 card', '2 cards', '3 cards'], answer: 2, why: 'Right. Two monsters and Polymerization became one card, so make it count.' } }),
    vex('smug', 'I’ll just fuse Summoned Skull with Kuriboh. Same thing.', { ask: { shows: 'blackskull', options: ['He’s right', 'He’s wrong: the card names both monsters'], answer: 1, why: 'Black Skull... Fluffball? No? Fine.' } }),
    han('stern', 'The names are printed on the card. In ENGLISH.'),
    han('joy', 'Three cards became one. When it’s the right one, that’s a bargain, and you picked the right one.'),
  ],
};

const aroundTrap = stacked({ vex: 200, mine: { 2: 'tune' }, foe: { 2: 'skull' }, foeBack: { 2: { k: 'hole', seen: true } }, hand: ['ox', 'elf'], extra: ['archfiend'] });
const around = {
  id: 'around-the-trap', title: 'Around the Trap', icon: 'corner-up-right', about: 'Special Summons',
  steps: [
    vex('smug', 'That’s Trap Hole. You can read it. It won’t help.', { board: aroundTrap }),
    juno('calm', 'It destroys a monster with 1000 ATK or more that you Normal Summon. You need a Level 4 for Scrap Archfiend.'),
    juno('hint', 'Try the obvious one. Normal Summon Battle Ox.', { act: 'summon', card: 'ox', guide: true, wrong: 'Battle Ox this time. It’s only practice.', wrongHow: 'Choose Normal Summon, and see what happens.' }),
    vex('smug', 'And down he goes! I LOVE that card.'),
    juno('hint', 'Start over. Find the monster his Trap can’t catch, and win this turn.', { board: aroundTrap, act: 'solve', hint: 'Trap Hole only catches 1000 ATK or more. Which of your monsters is smaller than that?', lose: ['juno', 'hint', 'His Trap got it, and that was your only Normal Summon. Check the ATK of both monsters.'], short: ['juno', 'hint', 'He’s still standing. You need Scrap Archfiend: Levels that add up to 7.'] }),
    vex('shock', 'You’re supposed to go IN the hole!'),
    juno('joy', 'Mystical Elf was too small to catch, and Scrap Archfiend was Special Summoned. Trap Hole ignores those.'),
    juno('calm', 'Which of these does Trap Hole destroy?', { ask: { shows: 'hole', options: ['Gem-Knight Pearl, Xyz Summoned', 'Black Skull Dragon, Fusion Summoned', 'Gemini Elf, Normal Summoned'], answer: 2, why: 'Right. Every Extra Deck Summon is a Special Summon.' } }),
    juno('joy', 'Some Traps do catch Special Summons. Read them, and they’ll tell you.'),
  ],
};

const full = stacked({ vex: 2300, mine: { 1: 'tune', 3: 'gemini' }, foe: { 1: 'dragon', 3: 'skull' }, foeBack: { 2: { k: 'hole', seen: true } }, hand: ['poly', 'skull', 'redeyes', 'ox', 'elf'], extra: ['blackskull', 'archfiend', 'gaia', 'pearl'] });
const fullPower = {
  id: 'full-power', title: 'Full Power', icon: 'award', about: 'Final challenge: one turn, no hints', final: true,
  steps: [
    vex('smug', 'Blue-Eyes, Summoned Skull AND Trap Hole. I’m basically undefeated today.', { board: full }),
    juno('calm', 'He has 2300 Life Points. Win this turn. Tap any card to read it, even his.', { act: 'solve', board: full, lose: ['vex', 'smug', 'Mind the hole! Too late. Want to climb out and try again?'], short: ['vex', 'smug', 'All those monsters, and I’m STILL here. Waste of a good Deck.'] }),
    vex('shock', 'A Fusion and a Synchro? In ONE turn?'),
    vex('respect', 'Okay, {name}. Who taught you that? ...Don’t say Juno.'),
  ],
};

// Unit 7: Card Text.
const text = (more) => makeBoard({ spells: true, ...more });

const semicolon = {
  id: 'the-semicolon', title: 'The Semicolon', icon: 'scissors', about: 'Costs and effects',
  steps: [
    vex('smug', 'Reading? In a card game? Just look at the pictures!', { board: text({ vex: 1900, mine: { 2: 'gemini' }, foe: { 1: 'skull', 3: 'raider' }, hand: ['vortex'] }) }),
    juno('calm', 'Lightning Vortex: “Discard 1 card; destroy all face-up monsters your opponent controls.”', { lit: 'hand' }),
    juno('hint', 'Try to activate it.', { act: 'refused', why: 'noCost', card: 'vortex', guide: true, wrong: 'Drag Lightning Vortex to your Spell & Trap Zones, and choose Activate.' }),
    juno('calm', 'Nothing to discard. What comes before the semicolon is the cost. If you can’t pay, you can’t play it.'),
    juno('hint', 'Now you have Kuriboh too. Activate it, and discard Kuriboh.', { board: text({ vex: 1900, mine: { 2: 'gemini' }, foe: { 1: 'skull', 3: 'raider' }, hand: ['kuriboh', 'vortex'] }), act: 'cast', card: 'vortex', guide: true, wrong: 'Lightning Vortex first. Drag it to your Spell & Trap Zones.', wrongHow: 'Set, it does nothing yet. Choose Activate.' }),
    juno('hint', 'Both gone. Attack him directly!', { act: 'attack', card: 'gemini', guide: true, wrong: 'Drag Gemini Elf up to his side.' }),
    vex('shock', 'You threw away the fluffball to do THAT?'),
    juno('calm', 'Vex negates your Lightning Vortex. Do you get Kuriboh back?', { ask: { alone: 'You discard Kuriboh for Lightning Vortex, and Vex negates it. Do you get Kuriboh back?', shows: 'vortex', options: ['Yes, nothing happened', 'No, you already paid'], answer: 1, why: 'Right. A cost is paid either way.' } }),
    vex('smug', 'So with an empty hand, you just skip the first part and blow everything up.', { ask: { options: ['He’s right', 'He’s wrong: if you can’t pay, you can’t play it'], answer: 1, why: 'Then why print the good part SECOND?' } }),
    juno('joy', 'Before the semicolon, you pay. After it, something happens.'),
  ],
};

const target = {
  id: 'pick-a-target', title: 'Pick a Target', icon: 'crosshair', about: 'Cards that target, and cards that don’t',
  steps: [
    vex('smug', 'Lord of D. says nobody can target my Dragons. NOBODY.', { board: text({ vex: 700, mine: { 2: 'gemini' }, foe: { 1: 'lord', 3: 'dragon' }, hand: ['taker', 'smashing'] }) }),
    juno('hint', 'Soul Taker says “Target 1 face-up monster”. Try it on Blue-Eyes.', { act: 'refused', why: 'protected', card: 'taker', target: 'dragon', guide: true, wrong: 'Activate Soul Taker, and tap Blue-Eyes White Dragon.' }),
    juno('calm', 'He’s right about that one. Now Smashing Ground: “Destroy the 1 face-up monster your opponent controls that has the highest DEF.” Do you see the word “target”?'),
    juno('hint', 'Neither do I. Activate Smashing Ground.', { act: 'cast', card: 'smashing', guide: true, wrong: 'Smashing Ground this time. Drag it to your Spell & Trap Zones.', wrongHow: 'Set, it does nothing yet. Choose Activate.' }),
    juno('hint', 'Blue-Eyes is gone. 1900 against 1200, and he has 700 left. Attack!', { act: 'attack', card: 'gemini', guide: true, wrong: 'Drag Gemini Elf up to his side.' }),
    vex('shock', 'But I said nobody could target it!'),
    juno('joy', 'Nobody did.'),
    juno('calm', 'Which of these targets?', { ask: { options: ['Dark Hole: “Destroy all monsters on the field.”', 'Fissure: “Destroy the 1 face-up monster your opponent controls that has the lowest ATK.”', 'Soul Taker: “Target 1 face-up monster your opponent controls.”'], answer: 2, why: 'Right. It’s the only one that says so.' } }),
    vex('smug', 'Fissure hits one monster, so it targets.', { ask: { shows: 'fissure', options: ['He’s right', 'He’s wrong: it doesn’t say “target”'], answer: 1, why: 'It’s still RUDE.' } }),
    juno('joy', 'If the card doesn’t say “target”, it doesn’t.'),
  ],
};

const ratBoard = text({ vex: 1900, mine: { 2: 'raider' }, foe: { 2: 'rat' }, hand: ['fissure'], foeDeck: ['fang'] });
const leave = {
  id: 'how-did-it-leave', title: 'How Did It Leave?', icon: 'log-out', about: 'Destroyed, sent and banished',
  steps: [
    vex('smug', 'One little rat. Go on. Hit it.', { board: ratBoard }),
    juno('hint', 'Do what he says, just this once. Attack Giant Rat.', { act: 'attack', card: 'raider', guide: true, wrong: 'Drag Vorse Raider onto Giant Rat.' }),
    vex('smug', 'And out pops Silver Fang! Two for one!'),
    juno('calm', 'Giant Rat works when it’s “destroyed by battle and sent to the Graveyard”. You gave it exactly that.'),
    juno('hint', 'Same board. Get rid of it another way, and win this turn.', { board: ratBoard, act: 'solve', hint: 'It only works when it’s destroyed by battle. What else could destroy it?', lose: ['juno', 'hint', 'That was a battle, so Silver Fang came out again. Use your Spell first.'] }),
    vex('shock', 'That’s not how you’re SUPPOSED to kill a rat!'),
    juno('calm', 'A card works when it’s “sent to the Graveyard”. It gets banished instead. Does it work?', { ask: { options: ['Yes, it left the field', 'No, it never went to the Graveyard'], answer: 1, why: 'Right. Banished cards don’t go to the Graveyard.' } }),
    vex('smug', 'You Tributed Giant Rat. It’s in the Graveyard. So I get my wolf!', { ask: { shows: 'rat', options: ['He’s right', 'He’s wrong: it wasn’t destroyed by battle'], answer: 1, why: 'The wolf was already PACKED.' } }),
    juno('joy', 'Destroyed, sent, banished, returned. Four words, four different things.'),
  ],
};

const once = {
  id: 'once-per-turn', title: 'Once Per Turn', icon: 'repeat', about: 'How often you can use an effect',
  steps: [
    vex('smug', 'You can’t beat Blue-Eyes. So you can’t beat me. That’s science.', { board: text({ vex: 1500, mine: { 1: 'slicer', 3: 'cannon' }, foe: { 2: 'dragon' } }) }),
    juno('hint', 'Volcanic Slicer burns him for 500 without attacking. Tap it, and choose Use Effect.', { act: 'effect', card: 'slicer', guide: true, wrong: 'Tap Volcanic Slicer, and choose Use Effect.' }),
    juno('hint', '500 already. Now use it again.', { act: 'refused', why: 'once', card: 'slicer', wrong: 'Volcanic Slicer again. Tap it, and choose Use Effect.' }),
    juno('calm', '“Once per turn.” Now Cannon Soldier: “You can Tribute 1 monster; inflict 500 damage to your opponent.” What’s missing?'),
    juno('hint', 'There’s no “once per turn”. He has 1000 left. Win this turn.', { act: 'solve', hint: 'Every Tribute is 500 damage. Cannon Soldier is a monster too.', lose: ['juno', 'hint', 'So close. Each Tribute is worth 500, so use every monster, and Cannon Soldier last.'] }),
    vex('shock', 'It shot ITSELF at me?!'),
    juno('calm', 'You have two Volcanic Slicers. How many times can you burn him this turn?', { ask: { alone: 'Volcanic Slicer burns him for 500, once per turn. You have two of them. How many times can you burn him this turn?', shows: 'slicer', options: ['Once', 'Twice', 'As often as you like'], answer: 1, why: 'Right. Each one has its own “once per turn”.' } }),
    juno('calm', 'Garbage Ogre says: “You can only use the effect of ‘Garbage Ogre’ once per turn.” You have two. How many times can you use it?', { ask: { options: ['Once', 'Twice'], answer: 0, why: 'Right. That limit is on the name, so every copy shares it.' } }),
    juno('joy', 'No limit on the card? Then ask how far you can take it.'),
  ],
};

const whenIf = {
  id: 'when-or-if', title: 'When or If', icon: 'watch', about: 'Why an effect sometimes doesn’t happen',
  steps: [
    vex('smug', 'A clown and a weed. Is this a Deck or a garden party?', { board: text({ vex: 2000, mine: { 2: 'cannon' }, foe: { 2: 'dragon' }, hand: ['peten', 'dandy'], deck: ['peten'] }) }),
    juno('calm', 'Peten the Dark Clown: “When this card is sent to your Graveyard: You can banish this card”, and call another Peten.', { lit: 'hand' }),
    juno('hint', 'Normal Summon Peten.', { act: 'summon', card: 'peten', guide: true, wrong: 'Peten first. You’ll get to Dandylion.', wrongHow: 'Choose Normal Summon this time.' }),
    juno('hint', 'Now use Cannon Soldier’s effect, and Tribute Peten.', { act: 'effect', card: 'cannon', target: 'peten', guide: true, wrong: 'Tap Cannon Soldier, and choose Use Effect.', wrongTarget: 'Tribute Peten the Dark Clown.' }),
    vex('smug', 'No second clown? He missed his cue!'),
    juno('calm', 'He did. “When... you can” only works if it was the very last thing to happen. Peten left first, then the damage happened.'),
    juno('calm', 'Dandylion says “If this card is sent to the Graveyard”. “If” doesn’t mind waiting.'),
    juno('hint', 'Start over, and win this turn.', { board: text({ vex: 2000, mine: { 2: 'cannon' }, foe: { 2: 'dragon' }, hand: ['peten', 'dandy'], deck: ['peten'] }), act: 'solve', hint: 'You need four Tributes, and one Normal Summon. Which monster turns into more monsters?', lose: ['juno', 'hint', 'Not enough Tributes. Dandylion leaves two Tokens behind, and Cannon Soldier can go last.'] }),
    vex('shock', 'I lost to a WEED!'),
    juno('calm', 'Peten is destroyed by an attack. Can you use its effect?', { ask: { shows: 'peten', options: ['Yes', 'No'], answer: 0, why: 'Right. Being sent to the Graveyard was the last thing to happen.' } }),
    vex('smug', '“When” and “if”. Same thing. Different spelling.', { ask: { options: ['He’s right', 'He’s wrong: “When... you can” can miss its moment'], answer: 1, why: 'If I’d known that... WHEN I’d known that... ugh.' } }),
    juno('joy', '“When... you can” has to be on time. “If” can be late.'),
  ],
};

const smallPrint = text({ vex: 7500, mine: { 1: 'cannon', 3: 'gemini' }, foe: { 1: 'lord', 3: 'dragon' }, hand: ['vortex', 'taker', 'ox', 'dandy', 'peten'], deck: ['peten'] });
const finePrint = {
  id: 'the-fine-print', title: 'The Fine Print', icon: 'award', about: 'Final challenge: one turn, no hints', final: true,
  steps: [
    vex('smug', '7500 Life Points, a Dragon, and a bodyguard for the Dragon. Good luck.', { board: smallPrint }),
    juno('calm', 'Win this turn. Hold any card to read it, and tap his. Every word counts.', { act: 'solve', board: smallPrint, lose: ['vex', 'smug', 'So close! Did you read ALL the words?'] }),
    vex('shock', 'You beat me with the small print. That’s... that’s lawyer behavior.'),
    vex('respect', 'Fine, {name}. Teach me the semicolon thing. Quietly.'),
  ],
};

// Unit 8: Battle.
const fightBoard = (more) => makeBoard({ spells: true, tricks: true, ...more });

const through = {
  id: 'straight-through', coach: 'han', title: 'Straight Through', icon: 'chevrons-right', about: 'Piercing damage',
  steps: [
    vex('smug', 'Two monsters in Defense. Hit them all day, I lose nothing.', { board: fightBoard({ vex: 600, mine: { 1: 'gemini', 3: 'swordbeast' }, foe: { 1: { k: 'fang', pos: 'def' }, 3: { k: 'elf', pos: 'def' } } }) }),
    han('stern', 'Han here. Juno’s skiing, and you’re already wrong, Vex.'),
    han('calm', 'Here’s what he forgot, {name}. Mad Sword Beast inflicts piercing damage: what’s left over goes through to his Life Points.', { lit: 'mine' }),
    han('hint', 'He has 600 left. Tap his monsters to read their DEF, and win this turn. Trust yourself.', { act: 'solve', hint: 'Mad Sword Beast has 1400 ATK. Which of his monsters has 600 DEF less than that?', lose: ['han', 'hint', 'Good try. Only Mad Sword Beast pierces, and it needs the weaker defender. Leave Silver Fang for it.'] }),
    vex('shock', 'That was a WALL. Walls are supposed to work!'),
    han('stern', 'Mada mada, Vex. Not even close. That wasn’t a wall. That was a suggestion.'),
    han('joy', '1400 against 800, and the other 600 went straight through. Perfectly read!'),
    han('calm', 'Mad Sword Beast attacks a monster with 2000 DEF. What happens?', { ask: { shows: 'swordbeast', options: ['He takes 600', 'You take 600', 'Nobody takes damage'], answer: 1, why: 'Right. Piercing only helps when your ATK is higher.' } }),
    vex('smug', 'Defense Position is safe. Always. Everybody knows that.', { ask: { options: ['He’s right', 'He’s wrong: piercing damage gets through'], answer: 1, why: 'Everybody was WRONG.' } }),
    han('joy', 'Before you hide behind a monster, read what’s attacking it. You always do. I’ve noticed.'),
  ],
};

const early = fightBoard({ vex: 100, mine: { 2: 'gemini' }, foe: { 2: 'skull' }, foeBack: { 2: { k: 'armor', seen: true } }, hand: ['rush'] });
const notYet = {
  id: 'not-yet', title: 'Not Yet', icon: 'pause-circle', about: 'Saving your cards for the fight',
  steps: [
    vex('smug', '1900 against 2500. Go on, use your little Spell. Use it NOW.', { board: early }),
    juno('hint', 'Do it his way once. Activate Rush Recklessly on Gemini Elf.', { act: 'cast', card: 'rush', guide: true, wrong: 'Rush Recklessly first. Drag it to your Spell & Trap Zones.', wrongHow: 'Set, it does nothing yet. Choose Activate.' }),
    juno('hint', '2600 now. Attack Summoned Skull.', { act: 'attack', card: 'gemini', guide: true, wrong: 'Drag Gemini Elf onto Summoned Skull.' }),
    vex('smug', 'Sakuretsu Armor! That’s your monster AND your Spell. Thank you.'),
    juno('hint', 'Same board. This time, attack first and keep the Spell.', { board: early, act: 'attack', card: 'gemini', guide: true, wrong: 'Leave Rush Recklessly in your hand. Drag Gemini Elf onto Summoned Skull.' }),
    juno('calm', 'You still lost Gemini Elf. But Rush Recklessly is still in your hand.', { lit: 'hand' }),
    juno('calm', 'After you attack, you can use Quick-Play Spells in the middle of the fight. Shrink is one too: it halves a monster’s original ATK.'),
    juno('hint', 'Attack Blue-Eyes with Gemini Elf. When you’re asked, use both cards.', { board: fightBoard({ vex: 1100, mine: { 2: 'gemini' }, foe: { 2: 'dragon' }, hand: ['rush', 'shrink'] }), act: 'attack', card: 'gemini', use: ['rush', 'shrink'], guide: true, wrong: 'Keep them in your hand for now. Drag Gemini Elf onto Blue-Eyes.', wrongUse: 'You need both: Rush Recklessly AND Shrink.' }),
    vex('shock', 'You attacked a dragon with THAT and I laughed. I’d like the laugh back.'),
    juno('joy', '2600 against 1500. He couldn’t see it coming, because you hadn’t done it yet.'),
    juno('calm', 'It’s your turn, and he has a Set card. When do you use Rush Recklessly?', { ask: { shows: 'rush', options: ['Before attacking, to look strong', 'After attacking, once you know it’s needed'], answer: 1, why: 'Right. If the attack is stopped, you still have the card.' } }),
  ],
};

const STEP_ANSWERS = ['Yes', 'No'];
const damageStep = {
  id: 'the-damage-step', title: 'The Damage Step', icon: 'activity', about: 'Cards you can use mid-fight',
  steps: [
    vex('smug', 'You have a doll. I have a dragon. Do you need a minute?', { board: fightBoard({ vex: 1600, mine: { 2: 'doll' }, foe: { 2: 'dragon' }, hand: ['honest'] }) }),
    juno('calm', 'When two monsters collide, the Damage Step begins. Most cards are locked out. Cards that change ATK or DEF still work, until damage is worked out.'),
    juno('calm', 'Honest is made for it. Send it from your hand, and your LIGHT monster gains the ATK of the monster it’s fighting. Rogue Doll is LIGHT.', { lit: 'hand' }),
    juno('hint', 'Attack Blue-Eyes with Rogue Doll, and use Honest.', { act: 'attack', card: 'doll', use: ['honest'], guide: true, wrong: 'Keep Honest in your hand. Drag Rogue Doll onto Blue-Eyes.', wrongUse: 'Use Honest! 1600 can’t beat 3000 without it.' }),
    vex('shock', 'From your HAND? There was nothing on the field to be afraid of!'),
    juno('joy', '1600 plus 3000, against 3000. That’s why people fear one card in a hand.'),
    juno('calm', 'It’s the Damage Step. Can you use Mystical Space Typhoon?', { ask: { shows: 'typhoon', options: STEP_ANSWERS, answer: 1, why: 'Right. It doesn’t change ATK or DEF.' } }),
    juno('calm', 'It’s the Damage Step. Can you use Shrink?', { ask: { shows: 'shrink', options: STEP_ANSWERS, answer: 0, why: 'Right. It changes ATK.' } }),
    juno('calm', 'It’s the Damage Step. Can you use Sakuretsu Armor?', { ask: { shows: 'armor', options: STEP_ANSWERS, answer: 1, why: 'Right. Its moment was when the attack was declared.' } }),
    vex('smug', 'Honest would have saved your Gemini Elf too.', { ask: { here: true, shows: 'honest', options: ['He’s right', 'He’s wrong: Gemini Elf isn’t LIGHT'], answer: 1, why: 'She GLOWS a little. In the right light.' } }),
    juno('calm', 'Honest adds the ATK the other monster has right then. You hold Honest and Shrink. Which one goes first?', { ask: { shows: 'honest', options: ['Shrink, then Honest', 'Honest, then Shrink', 'It makes no difference'], answer: 1, why: 'Right. Take his full ATK first, then halve him.' } }),
  ],
};

const replay = {
  id: 'new-challenger', title: 'New Challenger', icon: 'user-plus', about: 'When a monster appears mid-attack',
  steps: [
    vex('smug', 'Empty field, 650 Life Points. Go on. Attack me.', { board: fightBoard({ vex: 650, mine: { 2: 'gemini' }, foeBack: { 2: 'call' }, foeGrave: ['skull'], hand: ['shrink'] }) }),
    juno('hint', '1900 would finish it. Attack him directly.', { act: 'attack', card: 'gemini', guide: true, wrong: 'Keep Shrink for now. Drag Gemini Elf up to his side.' }),
    vex('smug', 'Call of the Haunted! Welcome back, Summoned Skull.'),
    juno('calm', 'A monster appeared in the middle of your attack, so you choose again. That’s a replay: attack the new monster, or call it off.', { lit: 'foe' }),
    juno('hint', 'Choose, and win this turn. Drag Gemini Elf again, or tap it.', { act: 'solve', hint: 'Half of 2500 is 1250. How much more is 1900?', lose: ['juno', 'hint', 'That was Gemini Elf’s attack for the turn. Attack Summoned Skull, and use Shrink in the fight.'] }),
    vex('shock', 'I brought back my best monster and you made it SMALLER.'),
    juno('calm', 'You call off an attack in a replay. Can that monster attack again this turn?', { ask: { options: ['Yes, it never hit anything', 'No, that was its attack'], answer: 1, why: 'Right. It declared an attack, and that counts.' } }),
    vex('smug', 'I got a new monster, so your attack just disappears.', { ask: { options: ['He’s right', 'He’s wrong: you get to choose again'], answer: 1, why: 'It should disappear. That would be FAIRER. To me.' } }),
    juno('joy', 'An empty field with a Set card isn’t empty. Keep something in your hand.'),
  ],
};

const whoHits = {
  id: 'who-hits-what', title: 'Who Hits What?', icon: 'shuffle', about: 'Finding the winning attack',
  steps: [
    vex('smug', 'Three against three. You’ll just swing at everything, won’t you?', { board: fightBoard({ vex: 1400, mine: { 1: 'skull', 2: 'gemini', 3: 'swordbeast' }, foe: { 1: 'ox', 2: { k: 'soldier', pos: 'def' }, 3: { k: 'fang', pos: 'def' } } }) }),
    juno('calm', 'Don’t ask “what can I destroy?” Ask “which fights add up to his Life Points?”'),
    juno('hint', 'He has 1400. Work out each fight first, then win this turn.', { act: 'solve', hint: 'Only two fights hurt him: the one in Attack Position, and the one you can pierce. Who should take each?', lose: ['juno', 'hint', 'Destroying Giant Soldier of Stone does no damage. Save your strongest monster for the fight where the difference counts.'] }),
    vex('shock', 'You ignored my biggest wall. That’s just rude.'),
    juno('joy', '800 from Battle Ox, 600 through Silver Fang. The wall never mattered.'),
    juno('calm', 'He has 500 Life Points, and Battle Ox (1700) in Attack Position. Which of yours wins right now?', { ask: { shows: 'ox', options: ['Gemini Elf, 1900 ATK', 'Summoned Skull, 2500 ATK', 'Either one'], answer: 1, why: 'Right. 800 is enough, and 200 isn’t.' } }),
  ],
};

const blowBoard = fightBoard({ vex: 3700, mine: { 1: 'doll', 3: 'gemini' }, foe: { 1: 'dragon', 2: 'skull', 3: { k: 'fang', pos: 'def' } }, hand: ['shrink', 'honest', 'ox', 'swordbeast'] });
const blow = {
  id: 'blow-for-blow', title: 'Blow for Blow', icon: 'award', about: 'Final challenge: one turn, no hints', final: true,
  steps: [
    vex('smug', 'Blue-Eyes. Summoned Skull. A wall. I’ve stopped underestimating you. This is my real field.', { board: blowBoard }),
    juno('calm', 'He has 3700 Life Points. Win this turn. Hold any card to read it.', { act: 'solve', board: blowBoard, lose: ['vex', 'smug', 'So close. I counted. Did you? Right cards, maybe. Right ORDER?'] }),
    vex('shock', '3100. From a DOLL.'),
    vex('respect', 'That was my real field, {name}. ...Same time tomorrow?'),
  ],
};

// Unit 9: Strategy. The rules are known by now; these are about which legal move is the good one.
const planBoard = (more) => makeBoard({ spells: true, ...more });
const count = {
  id: 'count-the-cards', title: 'Count the Cards', icon: 'layers', about: 'Card advantage',
  steps: [
    vex('smug', 'Three monsters. You have none. Shall I just wait here?', { board: planBoard({ foe: { 1: 'gemini', 2: 'skull', 3: 'ox' }, hand: ['fissure', 'soldier', 'darkhole'] }) }),
    juno('calm', 'Don’t panic, count. Every card you spend should cost him at least one of his.'),
    juno('hint', 'One card in your hand costs him three. Activate it.', { act: 'cast', card: 'darkhole', wrong: 'That one deals with one monster at most. Which card deals with all three?', wrongHow: 'Set, it does nothing yet. Choose Activate.' }),
    vex('shock', 'Three! For ONE! That’s not a trade, that’s a robbery!'),
    juno('joy', 'That’s card advantage. You have more cards left than he does, so you have more left to do.', { lit: 'hand' }),
    juno('calm', 'You discard a card for Lightning Vortex, and it destroys three monsters. How did you do?', { ask: { shows: 'vortex', options: ['Ahead: two cards for three', 'Even: one for one', 'Behind: it cost you two cards'], answer: 0, why: 'Right. Count the discard too, and you still come out ahead.' } }),
    juno('calm', 'He Tributes Battle Ox for Summoned Skull. You destroy Summoned Skull with Fissure. How many cards did he lose?', { ask: { shows: 'skull', options: ['One', 'Two'], answer: 1, why: 'Right. The Tribute was a card as well. Two of his for one of yours.' } }),
    vex('smug', 'I have more Life Points than you. So I’m winning.', { ask: { options: ['He’s right', 'He’s wrong: with no cards left, Life Points only buy time'], answer: 1, why: 'I LIKE buying time. It’s all I can afford.' } }),
    juno('joy', 'Before you play a card, ask what it costs him.'),
  ],
};

const save = {
  id: 'save-it', title: 'Save It', icon: 'archive', about: 'When to destroy, and when to fight',
  steps: [
    vex('smug', 'Look, a wolf. Scary, isn’t it? You’d better destroy it.', { board: planBoard({ vex: 2200, mine: { 2: 'ox' }, foe: { 2: 'fang' }, hand: ['fissure'], turns: 2, plays: ['raider'] }) }),
    juno('calm', 'You have one card that destroys a monster. Ask first: can I beat this one in a fight?', { lit: 'hand' }),
    juno('hint', 'He has 2200 Life Points. You have two turns, and he’ll Summon something in between.', { act: 'solve', hint: 'Battle Ox can beat Silver Fang by itself. Keep Fissure for the monster it can’t beat.', lose: ['juno', 'hint', 'Fissure was gone when you needed it. Fight what you can beat, and destroy what you can’t.'] }),
    vex('shock', 'You let the wolf LIVE long enough to punch it? Who does that?'),
    juno('joy', 'Battle Ox handled Silver Fang for free. Fissure was for Vorse Raider.'),
    juno('calm', 'He has Celtic Guardian, 1400 ATK. You have Gemini Elf, 1900 ATK, and Soul Taker. What do you do?', { ask: { shows: 'taker', options: ['Use Soul Taker, to be safe', 'Attack, and keep Soul Taker'], answer: 1, why: 'Right. The attack costs you nothing.' } }),
    juno('calm', 'He has Blue-Eyes White Dragon, and your best monster has 1900 ATK. What do you do?', { ask: { shows: 'dragon', options: ['Use Soul Taker now', 'Wait for something bigger'], answer: 0, why: 'Right. This is what you were saving it for.' } }),
    vex('smug', 'Use your best cards right away. What else are they for?', { ask: { options: ['He’s right', 'He’s wrong: use them on what you can’t beat another way'], answer: 1, why: 'I always wondered where mine WENT.' } }),
  ],
};

const water = {
  id: 'test-the-water', title: 'Test the Water', icon: 'droplet', about: 'Attacking into a Set card',
  steps: [
    vex('smug', 'No monsters. Just one little face-down card. It’s probably nothing.', { board: planBoard({ vex: 1900, mine: { 1: 'raider', 3: 'celtic' }, foeBack: { 2: 'armor' } }) }),
    juno('calm', 'It’s probably something. If it stops one attack, which of your monsters do you want it to stop?', { lit: 'foe' }),
    juno('hint', 'He has 1900 Life Points. Win this turn.', { act: 'solve', hint: 'Send the one you can afford to lose first. Vorse Raider has to hit.', lose: ['juno', 'hint', 'His Trap took Vorse Raider, and 1400 isn’t enough. Let it take the other one.'] }),
    vex('shock', 'Sakuretsu Armor. On a GUARDIAN. I waited all turn for that!'),
    juno('joy', 'He had to use it or lose. Then the way was open.'),
    juno('calm', 'He has 1400 Life Points, no monsters and one Set card. You have the same two monsters. Which attacks first?', { ask: { here: true, options: ['Celtic Guardian: 1400 is enough too', 'Vorse Raider: the stronger one', 'Neither'], answer: 0, why: 'Right. If it hits, you win. If it’s stopped, Vorse Raider wins.' } }),
    juno('calm', 'You could win this turn, but he has a Set card. If you wait, he draws more cards. What do you do?', { ask: { options: ['Always wait', 'Attack, weakest first'], answer: 1, why: 'Right. Being careful isn’t the same as doing nothing.' } }),
    vex('smug', 'My face-down card could be ANYTHING. You should be too scared to attack.', { ask: { options: ['He’s right', 'He’s wrong: attack in the order that loses the least'], answer: 1, why: 'You were supposed to be SCARED.' } }),
  ],
};

const keepBack = {
  id: 'keep-one-back', title: 'Keep One Back', icon: 'briefcase', about: 'Not playing everything',
  steps: [
    vex('smug', 'One monster, all alone. Go on, put everything on the field. Bury me.', { board: planBoard({ vex: 1900, mine: { 1: 'ox', 3: 'gemini' }, foe: { 2: { k: 'soldier', pos: 'def' } }, hand: ['raider'], turns: 2, plays: [{ cast: 'darkhole' }] }) }),
    juno('calm', 'Nothing you have gets past 2000 DEF. Would one more monster change that?', { lit: 'foe' }),
    juno('hint', 'He has 1900 Life Points, and you have two turns. Win.', { act: 'solve', hint: 'Vorse Raider can’t do anything this turn. What if you kept it?', lose: ['juno', 'hint', 'Dark Hole took everything, and your hand was empty. A monster that does nothing today is safer in your hand.'] }),
    vex('shock', 'You had ANOTHER one? I thought that was all of them!'),
    juno('joy', 'He spent Dark Hole, and you still had Vorse Raider. Two on the field was enough.'),
    juno('calm', 'You have two monsters on the field and one in your hand. When should you Summon the third?', { ask: { options: ['Always, as soon as you can', 'When it wins now, or does something the others can’t', 'Never'], answer: 1, why: 'Right. If it wins you the duel, play it.' } }),
    juno('calm', 'He has four monsters and you have one. Dark Hole is in your hand. Good moment?', { ask: { shows: 'darkhole', options: ['Yes: two cards for four', 'No: you’d lose your monster'], answer: 0, why: 'Right. This is exactly why you don’t want to be the one with four.' } }),
    vex('smug', 'More monsters is always better. It’s just maths.', { ask: { options: ['He’s right', 'He’s wrong: one card can take them all'], answer: 1, why: 'It’s maths when I do it. It’s RUDE when you do.' } }),
  ],
};

const pressure = {
  id: 'keep-the-pressure', coach: 'han', title: 'Keep the Pressure', icon: 'trending-up', about: 'Making him answer you',
  steps: [
    vex('smug', 'Take your time. Build a nice wall. Next turn I Tribute this for something special.', { board: planBoard({ vex: 4500, mine: { 2: 'gemini' }, foe: { 2: 'ox' }, hand: ['raider', 'soldier'], positions: true, turns: 2, plays: [{ k: 'skull', tribute: true, attacks: true, or: 'fang' }] }) }),
    han('stern', 'Who says their plan OUT LOUD, Vex?'),
    han('calm', 'Juno’s away, but I’ve got you, {name}. He just told you his plan! He needs Battle Ox for it. What if Battle Ox isn’t there?', { lit: 'foe' }),
    han('hint', 'He has 4500 Life Points. Win within two turns. You’re more than ready.', { act: 'solve', hint: 'Summon a monster that can attack, and destroy Battle Ox before his turn comes.', lose: ['han', 'hint', 'Almost. Use both monsters to attack on both turns, and leave him nothing to Tribute.'] }),
    vex('shock', 'I had a PLAN! It needed ONE monster!'),
    han('stern', 'You had a wish, Vex.'),
    han('joy', 'Sugoi, {name}! He spent his turn on Silver Fang instead of Summoned Skull. That’s tempo: he answers you, not the other way round.'),
    han('calm', 'You’re ahead: two monsters against none. What do you do with your turn?', { ask: { options: ['Turn both to Defense and wait', 'Attack: every turn he gets, he can draw an answer'], answer: 1, why: 'Right. Time helps whoever is behind.' } }),
    han('calm', 'You’re behind: he has two strong monsters, and you have one weak one. What do you want?', { ask: { options: ['Time: Set it, and draw', 'To attack anyway'], answer: 0, why: 'Right. Slow it down until you find your answer.' } }),
    vex('smug', 'Attacking is risky. Winners wait.', { ask: { options: ['He’s right', 'He’s wrong: when you’re ahead, waiting helps the other player'], answer: 1, why: 'I was waiting. It did NOT help.' } }),
    han('stern', 'Nothing you do helps, Vex. That’s why I’m on this side.'),
    han('joy', 'You set the pace, {name}, and he never caught up. I’d take you as a partner any day.'),
  ],
};

const longBoard = planBoard({ vex: 2100, mine: { 1: 'celtic', 3: 'gemini' }, foe: { 1: { k: 'soldier', pos: 'def' }, 2: 'ox', 3: { k: 'elf', pos: 'def' } }, foeBack: { 2: 'armor' }, hand: ['fissure', 'raider', 'fang'], turns: 2, plays: [{ cast: 'darkhole' }, 'doll'] });
const longGame = {
  id: 'the-long-game', title: 'The Long Game', icon: 'award', about: 'Final challenge: two turns, no hints', final: true,
  steps: [
    vex('smug', 'No tricks today. Two walls, one ox, one Set card, and a whole turn in between. Think you can plan that far?', { board: longBoard }),
    juno('calm', 'He has 2100 Life Points, and you have two turns. Hold any card to read it.', { act: 'solve', board: longBoard, lose: ['vex', 'smug', 'You planned for this turn. I planned for the next one.'] }),
    vex('shock', 'I took EVERYTHING off the field. And you’d already thought of it.'),
    vex('respect', 'You don’t play cards any more, {name}. You play me. ...I’m not sure I like it. Again?'),
  ],
};

// Unit 10: Deck Building. The numbers in these lines are worked out in deck.js, and the tests check them.
const forty = {
  id: 'forty', title: 'Forty', icon: 'grid', about: 'How big, and how many copies',
  steps: [
    vex('smug', 'My Deck has sixty cards. SIXTY. Every card I like is in there somewhere.', { board: planBoard({ hand: ['raider'] }) }),
    juno('calm', 'A Main Deck has 40 to 60 cards, with up to 3 copies of each. “Somewhere” is the problem.'),
    juno('calm', 'You play 3 copies of your best card. Which Deck puts it in your opening hand more often?', { ask: { shows: 'raider', options: ['The 40-card Deck', 'The 60-card Deck', 'It makes no difference'], answer: 0, why: 'Right. 34% of opening hands, against 23% with 60 cards.' } }),
    juno('calm', 'So start at 40, and make every extra card earn its place.'),
    juno('calm', 'Some cards are so strong that they’re Limited: only 1 copy in a Deck. Dark Hole is one. You’d like 3. What do you do?', { ask: { shows: 'darkhole', options: ['Play 1, and other cards that destroy monsters', 'Play 3 and hope nobody counts'], answer: 0, why: 'Right. The Deck Constructor stops you at the limit anyway.' } }),
    juno('calm', 'You have a monster you love, but it only helps in one duel out of ten. How many copies?', { ask: { options: ['3: I love it', '1, or none'], answer: 1, why: 'Right. Play 3 of what you always want to see.' } }),
    vex('smug', 'More cards, more power. It’s simple.', { ask: { options: ['He’s right', 'He’s wrong: more cards means seeing the best ones less'], answer: 1, why: 'So THAT’S where my dragon has been.' } }),
    juno('joy', 'Forty cards, no passengers.'),
  ],
};

const mix = {
  id: 'the-mix', title: 'The Mix', icon: 'pie-chart', about: 'Monsters, Spells and Traps',
  steps: [
    vex('smug', 'Monsters win duels. So: all monsters. You’re welcome.', { board: planBoard({ hand: ['raider', 'gemini', 'ox', 'celtic', 'doll'] }) }),
    juno('calm', 'A hand like that can fight, but it can’t answer anything. You want some of each.'),
    juno('hint', 'Three Decks of 40. Deal a hand from each, more than once if you like. Then choose the one to play.', { deal: { decks: [{ monsters: 8, wrong: 'Plenty of answers, but too often nobody to fight with.' }, { monsters: 20, wrong: '' }, { monsters: 34, wrong: 'Plenty of fighters, but too often nothing to clear the way.' }], answer: 1, why: 'Right. 95% of its hands have some of each. Around half monsters is a good place to start.' } }),
    vex('smug', 'Fine. Here’s a Deck of mine. It’s perfect.'),
    juno('hint', 'It wins by attacking with small monsters. Three of these cards don’t belong. Tap them to take them out.', { trim: {
      cards: ['raider', 'gemini', 'poly', 'skull', 'fissure', 'dragon', 'armor', 'lord'],
      out: { poly: 'Right. With no Fusion Monsters, Polymerization does nothing.', dragon: 'Right. Two Tributes is a lot to ask of a Deck this small and quick.', lord: 'Right. Lord of D. only protects Dragons.' },
      keep: { skull: 'One Tribute for 2500 ATK is worth it, now and then. Which cards need something this Deck doesn’t have?', armor: 'Sakuretsu Armor stops any attacker. Keep it.', fissure: 'Fissure clears the way for your attackers. Keep it.' },
      keepAny: 'That’s one of its attackers. Which cards need something this Deck doesn’t have?',
      why: 'That’s all three. Every card left works by itself.' } }),
    juno('calm', 'How many monsters that need Tributes should a 40-card Deck have?', { ask: { options: ['A few', 'As many as possible: they’re the strongest'], answer: 0, why: 'Right. You need small monsters on the field before a big one can come out.' } }),
    vex('shock', 'You cut my DRAGON.'),
    juno('joy', 'A good card in the wrong Deck is a bad card.'),
  ],
};

const YOU_SHOW = ['Yes', 'No, it’s secret'];
const find = {
  id: 'go-find-it', title: 'Go Find It', icon: 'search', about: 'Cards that search your Deck',
  steps: [
    vex('smug', 'One card in your hand, and it’s not even a monster. What’s it going to do, READ to me?', { board: planBoard({ vex: 1600, hand: ['rota'], deck: ['celtic', 'raider', 'tune'] }) }),
    juno('calm', 'Reinforcement of the Army adds a Level 4 or lower Warrior from your Deck to your hand. It’s whichever one you need today.', { lit: 'hand' }),
    juno('hint', 'He has 1600 Life Points and no monsters. Win this turn.', { act: 'solve', hint: 'Celtic Guardian has 1400 ATK, and that’s not enough. Look for a stronger Warrior.', lose: ['juno', 'hint', 'You found a Warrior, but not the right one. You need 1600 ATK.'] }),
    vex('shock', 'You had an EMPTY hand! That was one card!'),
    juno('calm', 'Vorse Raider was in your Deck too, with 1900 ATK. Why couldn’t you add it?', { ask: { here: true, shows: 'raider', options: ['Its Level is too high', 'It’s a Beast-Warrior, and that isn’t a Warrior'], answer: 1, why: 'Right. The type has to match exactly.' } }),
    juno('calm', 'You play 3 Tune Warrior and 1 Reinforcement of the Army. How many cards in your Deck get you Tune Warrior?', { ask: { shows: 'tune', options: ['3', '4'], answer: 1, why: 'Right. That’s 43% of opening hands instead of 34%.' } }),
    juno('calm', 'You add a card with Reinforcement of the Army. Do you show it to him?', { ask: { shows: 'rota', options: YOU_SHOW, answer: 0, why: 'Right. He gets to see that it’s a Warrior, Level 4 or lower.' } }),
    vex('smug', 'Looking through your own Deck is cheating.', { ask: { options: ['He’s right', 'He’s wrong: a card told you to'], answer: 1, why: 'Then why did they shout at ME for it?' } }),
  ],
};

const plusOne = {
  id: 'one-plus-one', title: 'One Plus One', icon: 'git-merge', about: 'Cards that work together',
  steps: [
    vex('smug', 'A captain with 1200 ATK and some guy with an antenna. I’m shaking.', { board: planBoard({ vex: 700, foe: { 2: 'raider' }, hand: ['captain', 'tune'], extra: ['gaia'] }) }),
    juno('calm', 'Neither of them beats Vorse Raider. But when you Normal Summon Marauding Captain, it brings another monster along.', { lit: 'hand' }),
    juno('hint', 'Normal Summon Marauding Captain, and bring Tune Warrior.', { act: 'summon', card: 'captain', call: 'tune', guide: true, wrong: 'Marauding Captain first. It brings the other one.', wrongHow: 'Face-down, it brings nobody. Choose Normal Summon.', wrongCall: 'Don’t come alone. Choose Tune Warrior.' }),
    juno('hint', 'Level 3 and Level 3, and one is a Tuner. Synchro Summon Gaia Knight.', { act: 'special', card: 'gaia', with: ['captain', 'tune'], guide: true, wrong: 'Open your Extra Deck, and drag Gaia Knight onto Marauding Captain.' }),
    juno('hint', '2600 ATK. Finish it.', { act: 'attack', card: 'gaia', wrong: 'Drag Gaia Knight onto Vorse Raider.' }),
    vex('shock', 'Two weak cards are supposed to be TWO WEAK CARDS!'),
    juno('joy', 'That’s a combo: cards that are worth more together than apart.'),
    juno('calm', 'A combo needs two certain cards, and you play 3 copies of each. How many opening hands have both?', { ask: { options: ['About 1 in 10', 'About half', 'Nearly all of them'], answer: 0, why: 'Right. So choose combos whose cards are useful alone, too.' } }),
    juno('calm', 'Which combo would you rather build a Deck around?', { ask: { options: ['Four certain cards, and you win at once', 'Any two Level 4 monsters, for an Xyz Monster'], answer: 1, why: 'Right. The best combo is the one that happens.' } }),
    vex('smug', 'My combo needs five cards. When it works, it’s UNSTOPPABLE.', { ask: { options: ['He’s right to build around it', 'He’s wrong: it will almost never work'], answer: 1, why: 'It worked once. Nobody was watching.' } }),
  ],
};

const three = {
  id: 'best-of-three', title: 'Best of Three', icon: 'repeat', about: 'Matches and Side Decks',
  steps: [
    vex('smug', 'One duel is luck. Let’s play three. I’ll be lucky three times.', { board: planBoard({ foeBack: { 1: { k: 'hole', seen: true }, 2: { k: 'armor', seen: true }, 3: { k: 'gravity', up: true } }, hand: ['fissure', 'typhoon', 'elf'] }) }),
    juno('calm', 'That’s a Match: the first to win two duels. You can choose one here when you open a room.'),
    juno('calm', 'At tournaments you also bring a Side Deck: up to 15 cards you can swap in between duels. This app doesn’t have it yet, but the thinking makes any Deck better.'),
    juno('hint', 'In the first duel, these beat you. Tap the card you’d want more of in the second.', { act: 'pick', card: 'typhoon', wrong: 'What beats Traps?' }),
    juno('calm', 'Another rival plays almost no Spells or Traps. Which card would you take out against them?', { ask: { options: ['Vorse Raider', 'Mystical Space Typhoon', 'Fissure'], answer: 1, why: 'Right. A card with nothing to destroy is an empty card.' } }),
    juno('calm', 'You lost the first duel of a Match. Who chooses who goes first in the second?', { ask: { options: ['You do', 'The winner does', 'Nobody, it’s a coin toss'], answer: 0, why: 'Right. The loser chooses.' } }),
    vex('smug', 'I lost the first duel. So the Match is over.', { ask: { options: ['He’s right', 'He’s wrong: you need two wins'], answer: 1, why: 'I knew that. I was being DRAMATIC.' } }),
    juno('joy', 'After every duel, ask which card sat in your hand doing nothing. That’s the one to change.'),
  ],
};

const builtBoard = planBoard({ phase: 'main1', vex: 1800, mine: { 1: 'ox' }, foe: { 1: 'raider', 3: 'skull' }, hand: ['rota', 'tune', 'fissure', 'elf'], deck: ['celtic', 'captain'], extra: ['gaia', 'archfiend', 'pearl'] });
const built = {
  id: 'built-to-win', title: 'Built to Win', icon: 'award', about: 'Final challenge: one turn, no hints', final: true,
  steps: [
    vex('smug', 'Forty cards. I counted. I even took the dragon out. Now show me what YOURS does.', { board: builtBoard }),
    juno('calm', 'He has 1800 Life Points. Win this turn, with everything you built.', { act: 'solve', board: builtBoard, lose: ['vex', 'smug', 'Nice cards. Shame they’ve never met each other.'] }),
    vex('shock', 'One Spell. ONE Spell did all of that.'),
    vex('respect', 'I’m rebuilding my Deck tonight, {name}. ...You could look at it. If you want. I don’t care.'),
  ],
};

// Unit 11: Mastery.
const backBoard = planBoard({ vex: 2650, mine: { 1: 'ox', 3: 'gemini' }, foe: { 1: { k: 'soldier', pos: 'def' }, 2: 'skull', 3: 'raider' }, hand: ['smashing', 'fissure', 'shrink'] });
const backwards = {
  id: 'work-backwards', title: 'Work Backwards', icon: 'rewind', about: 'How to find the winning turn',
  steps: [
    vex('smug', 'Three monsters against two. I’ll put the kettle on.', { board: backBoard }),
    juno('calm', 'Don’t start with your first card. Start with the last attack, and work backwards.'),
    juno('calm', 'He has 2650 left. Your two have 3600 ATK between them. One of them can fight a monster you’ve halved with Shrink, and the other attacks directly. Which monster should be left for that?', { ask: { here: true, options: ['Summoned Skull, 2500 ATK', 'Vorse Raider, 1900 ATK'], answer: 1, why: 'Right. Halved, it only stops 950 of your 3600. That leaves exactly 2650.' } }),
    juno('hint', 'So the other two have to go. Read Smashing Ground and Fissure, and win this turn.', { act: 'solve', hint: 'Fissure takes the lowest ATK. Smashing Ground takes the highest DEF. Which one can reach Summoned Skull, and what has to be gone first?', lose: ['juno', 'hint', 'Right cards, wrong order. Giant Soldier has the lowest ATK and the highest DEF, so whichever you use first takes it.'] }),
    vex('shock', 'To the POINT! You left me at zero to the POINT!'),
    juno('hint', 'Put the thinking in order.', { order: { items: ['Count his Life Points', 'Choose the last attack', 'See what’s in its way', 'Choose the first card'], shown: [3, 1, 0, 2], why: 'Right. You play it forwards, but you find it backwards.' } }),
    vex('smug', 'I just play my best card first and see what happens.', { ask: { options: ['He’s right', 'He’s wrong: the end decides the beginning'], answer: 1, why: 'What happens is usually that I LOSE. Oh.' } }),
  ],
};

const late = {
  id: 'too-late', title: 'Too Late', icon: 'watch', about: 'Missing the timing',
  steps: [
    vex('smug', 'The clown again? He was late last time.', { board: planBoard({ foe: { 2: 'raider' }, mine: { 2: 'peten' }, hand: ['skull'], deck: ['peten'] }) }),
    juno('calm', 'Peten says “When... you can”, so its moment has to be the very last thing that happened. Let’s see where else that goes wrong.'),
    juno('hint', 'Tribute Peten to Summon Summoned Skull.', { act: 'summon', card: 'skull', guide: true, wrong: 'Drag Summoned Skull onto Peten.', wrongHow: 'Choose Tribute Summon.' }),
    vex('smug', 'And no second clown. He missed the bus!'),
    juno('hint', 'Put it in the order it happened.', { order: { items: ['You Tribute Peten', 'Peten reaches the Graveyard', 'Summoned Skull is Summoned'], shown: [2, 0, 1], why: 'Right. The last thing was the Summon, so Peten was too late.' } }),
    juno('hint', 'Now Tribute Dandylion instead. It says “If”.', { board: planBoard({ foe: { 2: 'raider' }, mine: { 2: 'dandy' }, hand: ['skull'] }), act: 'summon', card: 'skull', guide: true, wrong: 'Drag Summoned Skull onto Dandylion.', wrongHow: 'Choose Tribute Summon.' }),
    juno('joy', 'Two Tokens. “If” doesn’t care what happened last.'),
    juno('calm', 'A Chain: his Link 1 destroys your Spell, and your Link 2 sends Peten to the Graveyard. Link 2 resolves first. Can you use Peten?', { ask: { shows: 'peten', options: ['Yes', 'No: Link 1 resolved after it'], answer: 1, why: 'Right. By the end of the Chain, something else had happened.' } }),
    juno('calm', 'Another card says “When this card is sent to the Graveyard: Draw 1 card.” There’s no “you can”. Can it be too late?', { ask: { options: ['Yes, it says “when”', 'No, it has to happen'], answer: 1, why: 'Right. Only “When... you can” misses. If there’s no choice, it always happens.' } }),
    vex('shock', 'So it’s two words AND a third word? Who WRITES these?'),
    juno('joy', 'Look for “when” and “you can” together. Those are the ones to be careful with.'),
  ],
};

const frogBoard = planBoard({ you: 2000, mine: { 2: { k: 'dupe', pos: 'def' } }, foe: { 1: 'skull', 2: 'magician', 3: 'dragon' }, hand: ['dupe', 'soldier', 'raider'], swarm: true, turns: 9 });
const frogs = {
  id: 'the-frogs', title: 'The Frogs', icon: 'droplet', about: 'A Deck that won’t let him attack',
  steps: [
    vex('smug', 'I have a dragon, a wizard and a demon. You have a FROG.', { board: frogBoard }),
    juno('calm', 'Every Deck has a plan. The Frogs’ plan is that he never gets to attack.'),
    juno('hint', 'Tap Dupe Frog to read it.', { act: 'read', card: 'dupe', wrong: 'Not that one. Tap Dupe Frog, the monster in Defense Position.' }),
    juno('hint', 'He can only attack Dupe Frog. You have 2000 Life Points, and he has three attackers. Get through his turn without losing anything.', { act: 'survive', safe: true, turn: 'Three attackers. Goodbye, frog.', hint: 'Dupe Frog says he can’t attack any of your other monsters. What if one of the others was a Dupe Frog too?', lose: ['juno', 'hint', 'He got past your Dupe Frog. What if there were two, both face-up, each saying “attack only me”?'] }),
    vex('shock', 'Attack! ...ATTACK! Why is nobody ATTACKING?'),
    juno('joy', 'Each one says he can’t attack the other. So he can’t attack at all.'),
    juno('calm', 'Would it have worked with the second Dupe Frog Set face-down?', { ask: { here: true, shows: 'dupe', options: ['Yes', 'No'], answer: 1, why: 'Right. A face-down monster’s effect does nothing.' } }),
    juno('calm', 'Dupe Frog and Ronintoadin both change their name while they’re on the field. What is Ronintoadin called there?', { ask: { options: ['Ronintoadin', 'Des Frog', 'Both'], answer: 1, why: 'Right. A card that looks for “Ronintoadin” on the field won’t find one.' } }),
    juno('calm', 'Which of these would break the lock?', { ask: { options: ['A monster with 5000 ATK', 'Dark Hole'], answer: 1, why: 'Right. It stops attacks, not effects. Know what beats your own Deck, too.' } }),
    vex('smug', 'So I just need a bigger monster.', { ask: { options: ['He’s right', 'He’s wrong: no monster can attack at all'], answer: 1, why: 'I hate frogs. I’ve ALWAYS hated frogs.' } }),
  ],
};

const heroBoard = planBoard({ vex: 2500, foe: { 1: 'raider', 3: { k: 'skull', pos: 'def' } }, hand: ['ecall', 'avian', 'poly'], deck: ['sparkman', 'burst'], extra: ['wingman'] });
const heroes = {
  id: 'the-heroes', title: 'The HEROs', icon: 'zap', about: 'A Deck that fuses to finish',
  steps: [
    vex('smug', 'A man with feathers. Should I be scared, or call someone?', { board: heroBoard }),
    juno('calm', 'The Elemental HEROs aren’t strong alone. Their plan is Fusion, and their Spells find the pieces.'),
    juno('calm', 'Flame Wingman is in your Extra Deck. It’s Avian and Burstinatrix together, and it burns him when it destroys a monster. In the next step, open the Extra Deck and tap it to read the rest.'),
    juno('hint', 'He has 2500 Life Points. Win this turn.', { act: 'solve', hint: 'Flame Wingman burns him for the ATK of what it destroys, whatever position it was in. Which of his monsters has the most ATK?', lose: ['juno', 'hint', 'Summoned Skull is lying down with 1200 DEF, but it still has 2500 ATK. Flame Wingman only cares about the ATK.'] }),
    vex('shock', 'My OWN monster did that to me!'),
    juno('calm', 'Emergency Call could also have found Sparkman, with 1600 ATK. Why was Burstinatrix better?', { ask: { here: true, shows: 'burst', options: ['It completes the Fusion', 'It has more DEF'], answer: 0, why: 'Right. With a plan, you search for the missing piece, not the strongest one.' } }),
    juno('calm', 'Flame Wingman, 2100 ATK, destroys Silver Fang, 1200 ATK, in Attack Position. How much does he lose?', { ask: { shows: 'wingman', options: ['900', '1200', '2100'], answer: 2, why: 'Right. 900 from the battle, and 1200 from the effect.' } }),
    vex('smug', 'I’ll just put everything in Defense Position. Problem solved.', { ask: { options: ['He’s right', 'He’s wrong: the effect still burns him'], answer: 1, why: 'Is there a position where I WIN?' } }),
  ],
};

const kingBoard = planBoard({ vex: 4100, mine: { 1: 'ox', 3: 'dandy' }, foe: { 2: 'skull' }, hand: ['zaborg', 'soldier'] });
const monarchs = {
  id: 'the-monarchs', title: 'The Monarchs', icon: 'cloud-lightning', about: 'A Deck that Tributes and takes',
  steps: [
    vex('smug', 'Summoned Skull says no. Whatever the question was.', { board: kingBoard }),
    juno('calm', 'Monarchs are 2400 ATK each, and each does something when it’s Tribute Summoned. Zaborg destroys a monster.', { lit: 'hand' }),
    juno('calm', 'So the plan is one big Summon each turn. The question is always what to Tribute.'),
    juno('hint', 'He has 4100 Life Points. Win this turn. Drag Zaborg onto the monster you want to Tribute.', { act: 'solve', hint: 'Add up what’s left to attack with after the Tribute.', lose: ['juno', 'hint', 'You need Battle Ox’s 1700 as well. Which monster would you miss the least?'] }),
    vex('shock', 'You destroyed my Skull by SUMMONING? That’s not fighting, that’s paperwork!'),
    juno('joy', 'And Dandylion left two Tokens. A Monarch Deck loves monsters that give something back.'),
    juno('calm', 'Which is the best monster to Tribute for a Monarch?', { ask: { options: ['One that comes back or leaves something behind', 'Your strongest one', 'Peten the Dark Clown'], answer: 0, why: 'Right. And Peten would be too late.' } }),
    juno('calm', 'You Set Zaborg, by Tributing a monster. Does it destroy something?', { ask: { shows: 'zaborg', options: ['Yes', 'No'], answer: 1, why: 'Right. A Tribute Set isn’t a Tribute Summon.' } }),
    juno('calm', 'Frogs, HEROs, Monarchs. Before you play a new Deck, what’s the first thing to find out?', { ask: { options: ['Its strongest monster', 'How it wins'], answer: 1, why: 'Right. Once you know the plan, every card tells you why it’s there.' } }),
    vex('smug', 'My Deck’s plan is to have a dragon.', { ask: { options: ['That’s a plan', 'That’s a card, not a plan'], answer: 1, why: '...I’m going to need a minute.' } }),
  ],
};

const lastBoard = planBoard({ phase: 'main1', vex: 8000, mine: { 1: 'cannon', 3: 'dandy' }, foe: { 1: { k: 'ox', pos: 'def' }, 3: 'dragon' }, hand: ['ecall', 'avian', 'poly', 'zaborg'], deck: ['sparkman', 'burst'], extra: ['wingman'] });
const eight = {
  id: 'eight-thousand', title: 'Eight Thousand', icon: 'award', about: 'The last challenge: one turn, no hints', final: true,
  steps: [
    vex('smug', '8000 Life Points. Full. Not a scratch. And I got my dragon back out.', { board: lastBoard }),
    juno('calm', 'All of it, in one turn. Everything you’ve learned is on this board.', { act: 'solve', board: lastBoard, lose: ['vex', 'smug', 'I’m still here! Go again. I’ve got all day.'] }),
    vex('shock', 'From EIGHT THOUSAND. In ONE TURN.'),
    juno('joy', 'I have nothing left to teach you. Go and play someone.'),
    vex('respect', 'When you started, you didn’t know what a Tribute was, {name}. Now I lose to you for a living.'),
    vex('respect', 'Same time tomorrow? ...Rival.'),
  ],
};

const ritualBoard = stacked({ vex: 500, mine: { 2: 'ox' }, foe: { 2: 'magician' }, hand: ['luster', 'lusterRitual', 'celtic', 'skull'], extra: undefined });
const blue = {
  id: 'the-blue-cards', title: 'The Blue Cards', icon: 'sun', about: 'Ritual Summons', after: 'the-extra-deck',
  steps: [
    vex('smug', 'Blue? Now you’re just making up colors.', { board: ritualBoard }),
    juno('calm', 'Black Luster Soldier is a Ritual Monster. It goes in your Main Deck, so you have to draw it.', { lit: 'hand' }),
    juno('hint', 'Try to Normal Summon it.', { act: 'refused', why: 'ritual', card: 'luster', wrong: 'Try Black Luster Soldier. Drag it onto one of your Monster Zones.' }),
    juno('calm', 'It won’t go. It needs its own Ritual Spell, and you’re holding that too: Black Luster Ritual.'),
    juno('hint', 'Hold a finger on Black Luster Ritual to read what it asks for.', { act: 'read', card: 'lusterRitual', wrong: 'That’s a different one. Hold Black Luster Ritual.' }),
    juno('calm', 'You Tribute monsters from your hand or field. Their Levels have to add up to 8 or more.'),
    juno('hint', 'Battle Ox is Level 4. Activate Black Luster Ritual and Tribute only Battle Ox.', { act: 'refused', why: 'offer', card: 'lusterRitual', with: ['ox'], guide: true, wrong: 'Activate Black Luster Ritual, and choose only Battle Ox.' }),
    juno('calm', 'Level 4 isn’t enough. Celtic Guardian is Level 4 too, and it can go straight from your hand.'),
    juno('hint', 'Activate it again. Tribute Battle Ox and Celtic Guardian.', { act: 'cast', card: 'lusterRitual', with: ['ox', 'celtic'], guide: true, wrong: 'Use Black Luster Ritual. Drag it to your Spell & Trap Zones.', wrongHow: 'Set, it does nothing yet. Choose Activate.', wrongTarget: 'That would work too. But keep Summoned Skull, and Tribute Battle Ox and Celtic Guardian.' }),
    juno('hint', '3000 ATK against 2500, and he has 500 left. Attack!', { act: 'attack', card: 'luster', guide: true, wrong: 'Drag Black Luster Soldier up to his side.' }),
    vex('shock', 'By exactly 500? You did MATH at me AGAIN!'),
    juno('calm', 'A Ritual Spell asks for Levels of 8 or more. Can you Tribute a Level 6 and a Level 4 monster?', { ask: { options: ['Yes', 'No, it has to be exactly 8'], answer: 0, why: 'Right. 10 is fine here. Only a Synchro Summon has to match exactly.' } }),
    vex('smug', 'Special color, special monster. It goes in the Extra Deck. Obviously.', { ask: { shows: 'luster', options: ['He’s right', 'He’s wrong: it goes in the Main Deck'], answer: 1, why: 'So you have to DRAW it? And the Spell? ...Respect.' } }),
    juno('joy', 'The monster, its Spell, and enough Levels. That’s every Ritual Summon.'),
  ],
};

// The last one: the full duel again, at 8000 Life Points and with Chains (rematch.js).
const rematch = { id: 'the-rematch', title: 'The Rematch', icon: 'award', about: 'Vex practiced. 8000 Life Points, and Chains', after: 'mastery', final: true, duel: true, steps: [] };

export const UNITS = [
  { id: 'first-blood-unit', title: 'First Blood', about: 'Bring your rival to zero', lessons: [zero, read, summon, clash, path, final] },
  { id: 'hold-the-line', title: 'Hold the Line', about: 'Defense, Setting and Tributes', lessons: [shields, faceDown, surprise, price, choose, wall] },
  { id: 'spells-and-traps', title: 'Spells and Traps', about: 'Break the rules', lessons: [magic, power, trap, when, quick, trapSprung] },
  { id: 'the-turn', title: 'The Turn', about: 'Play a whole turn', lessons: [stops, after, first, fuel, plan, firstDuel] },
  { id: 'chains', title: 'Chains', about: 'Answer cards with cards', lessons: [back, lifo, negate, speeds, bait, chainReaction] },
  { id: 'the-extra-deck', title: 'The Extra Deck', about: 'Xyz, Synchro and Fusion', lessons: [otherDeck, underneath, doTheMath, together, around, fullPower] },
  { id: 'card-text', title: 'Card Text', about: 'Read any card', lessons: [semicolon, target, leave, once, whenIf, finePrint] },
  { id: 'battle', title: 'Battle', about: 'Win every fight', lessons: [through, notYet, damageStep, replay, whoHits, blow] },
  { id: 'strategy', title: 'Strategy', about: 'Think one turn ahead', lessons: [count, save, water, keepBack, pressure, longGame] },
  { id: 'deck-building', title: 'Deck Building', about: 'Make a Deck that works', lessons: [forty, mix, find, plusOne, three, built] },
  { id: 'mastery', title: 'Mastery', about: 'Winning turns, timing and three famous Decks', lessons: [backwards, late, frogs, heroes, monarchs, eight] },
  { id: 'encore', title: 'Encore', about: 'One more Summon, and one more duel', lessons: [blue, rematch] },
];

export const LESSONS = UNITS.flatMap((unit) => unit.lessons);
export const lessonOf = (id) => LESSONS.find((lesson) => lesson.id === id) || null;

// 'done', 'open' or 'locked'. Lessons open one after another; a unit's final challenge is always
// open, so someone who already plays can go straight to it. after: it opens once that whole unit is done.
export function lessonStatus(id, done) {
  if (done.includes(id)) return 'done';
  const { after } = lessonOf(id);
  if (after) return UNITS.find((unit) => unit.id === after).lessons.every((lesson) => done.includes(lesson.id)) ? 'open' : 'locked';
  const at = LESSONS.findIndex((lesson) => lesson.id === id);
  return LESSONS[at].final || at === 0 || done.includes(LESSONS[at - 1].id) ? 'open' : 'locked';
}

// The lessons finished after this one. Winning a final challenge on the first try finishes its whole unit,
// except the full duel: luck can win that, and it doesn't show that you know the lessons.
export function afterLesson(id, done, firstTry) {
  const unit = UNITS.find((u) => u.lessons.some((lesson) => lesson.id === id));
  const more = lessonOf(id).final && !lessonOf(id).duel && firstTry ? unit.lessons.map((lesson) => lesson.id) : [id];
  return [...new Set([...done, ...more])];
}

// Going from one list of finished lessons to a longer one: which were finished, and which that unlocked.
export function unlockedBy(before, after) {
  return {
    finished: LESSONS.map((lesson) => lesson.id).filter((id) => after.includes(id) && !before.includes(id)),
    opened: LESSONS.map((lesson) => lesson.id).filter((id) => lessonStatus(id, before) === 'locked' && lessonStatus(id, after) === 'open'),
  };
}

// The unit this finished, whose badge is new, or null.
export function unitFinished(before, after) {
  const all = (unit, done) => unit.lessons.every((lesson) => done.includes(lesson.id));
  return UNITS.find((unit) => all(unit, after) && !all(unit, before)) || null;
}

// What the window at the end of a lesson says, going from the lessons finished before to those finished now.
export function finishText(id, before, after) {
  const lesson = lessonOf(id);
  if (!lesson.final) return `${lesson.title}: done.`;
  const beat = before.some((d) => lessonOf(d)?.final) ? 'You beat Vex.' : 'You beat Anton - I mean Vex.';
  const unit = UNITS.findIndex((u) => u.lessons.includes(lesson)) + 1;
  return after.length - before.length > 1 ? `${beat} First try, so all of Unit ${unit} is complete.` : beat;
}
