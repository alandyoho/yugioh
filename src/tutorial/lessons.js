// The tutorial's lessons. Vex, the rival, says the wrong idea out loud; Juno, the mentor, gives
// every instruction. A lesson is a list of steps, done in order:
//   { say, who, mood }                                      a line; a tap goes on
//   { act: 'read' | 'pick', card, say }                     hold a card to read it / tap the right one
//   { act: 'summon' | 'attack', card, say, wrong, guide }   one move. guide: finger, arrow and glow
//   { act: 'turn', card, say, wrong, guide }                double-tap: change position, or flip
//   { act: 'end', say, wrong, guide, answer }               end the turn; Vex attacks or Summons. answer: the
//                                                           Set card to use when he does; wrong is said until it is
//   { act: 'cast', card, target, say, wrong, wrongHow, wrongTarget }  use a Spell; target: the monster it goes on
//   { act: 'place', card, say, wrong }                      Set a Spell or Trap
//   { act: 'refused', why, card, say, wrong }               a move the rules don't allow, tried on purpose
//   { act: 'solve', say, hint, lose }                       a board to win any way you like
//   { ask: { options, answer, why, match, shows }, say }    a question. match: two monsters to show with it; shows: a card
//   { order: { items, shown }, say }                        put the items in order
// A 'summon' step can ask for how: 'set'; wrongHow is said when the other way is chosen. In a "solve" step
// with turns, held and broke are what Vex says after his attack.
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
  id: 'price', title: 'Pay the Price', icon: 'layers', about: 'Tributes for big monsters',
  steps: [
    vex('smug', 'Look at all those stars in your hand. Shame you can’t use them.', { board: makeBoard({ vex: 600, mine: { 2: 'fang' }, foe: { 2: 'raider' }, hand: ['skull', 'dragon'], positions: true }) }),
    juno('calm', 'Levels 1 to 4 are free. Levels 5 and 6 cost one of your monsters. Level 7 and up costs two.'),
    juno('hint', 'Blue-Eyes is Level 8. Try to Summon it.', { act: 'refused', why: 'tributes', card: 'dragon', wrong: 'Drag Blue-Eyes White Dragon onto your side.' }),
    juno('calm', 'It needs two Tributes, and you only have Silver Fang.'),
    juno('hint', 'Summoned Skull is Level 6. Drag it onto Silver Fang to Tribute it.', { act: 'summon', card: 'skull', guide: true, wrong: 'Summoned Skull is the one you can afford.', wrongHow: 'Set, it couldn’t attack this turn. Choose Tribute Summon.' }),
    vex('shock', 'You gave up a perfectly good dog for THAT?'),
    juno('hint', '2500 against 1900, and he has 600 left. Attack!', { act: 'attack', card: 'skull', guide: true, wrong: 'Drag Summoned Skull onto Vorse Raider.' }),
    juno('joy', 'Exactly 600. One small monster, one big finish.'),
    juno('calm', 'How many Tributes does a Level 5 monster need?', { ask: { options: ['None', 'One', 'Two'], answer: 1, why: 'One. Levels 5 and 6 cost one.' } }),
    juno('calm', 'You Tribute Summoned this turn. Can you Normal Summon another monster?', { ask: { options: ['Yes, a small one', 'No, a Tribute Summon is your Normal Summon'], answer: 1, why: 'Right. It’s a Normal Summon with a price.' } }),
    vex('smug', 'So the best Deck is all giant dragons.', { ask: { options: ['He’s right', 'He’s wrong: with no small monsters, there’s nothing to Tribute'], answer: 1, why: '...That explains last week.' } }),
    juno('joy', 'Small monsters aren’t weak. They’re how the big ones get here.'),
  ],
};

const choose = {
  id: 'choose', title: 'Attack or Defend?', icon: 'help-circle', about: 'Picking the right moment',
  steps: [
    vex('smug', 'Let’s say a friend of mine needs advice. A friend. Not me.', { board: makeBoard({ mine: { 2: 'ox' }, foe: { 2: 'doll' }, positions: true }) }),
    juno('calm', 'Help his “friend” out. Pick the move and the reason.'),
    vex('smug', 'My friend has Battle Ox. The other guy has Rogue Doll, attacking.', { ask: { match: { his: 'ox', facing: 'doll', pos: 'atk' }, options: ['Defend. 1600 is too close to risk', 'Attack. Rogue Doll is destroyed and they lose 100', 'Attack. They lose the full 1700'], answer: 1, why: 'That’s what my friend was going to say.' } }),
    vex('smug', 'Now Celtic Guardian, against a rock that’s lying down.', { ask: { match: { his: 'celtic', facing: 'soldier', pos: 'def' }, options: ['Don’t attack. He’d lose 600', 'Attack. It can’t hurt him while it’s defending', 'Attack. 1400 beats its 1300 ATK'], answer: 0, why: 'My friend may have already done that one.' } }),
    vex('smug', 'Last one. Battle Ox, facing Gemini Elf, with 100 Life Points left.', { ask: { match: { his: 'ox', facing: 'gemini', pos: 'atk' }, options: ['Stay in Attack Position. 1700 is a lot', 'Attack first, before they can', 'Switch to Defense. He’d lose the monster, not the duel'], answer: 2, why: 'I knew that. I was testing you.' } }),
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
    juno('calm', 'And Sakuretsu Armor?', { ask: { shows: 'armor', options: ['When he Summons a monster', 'When his monster attacks', 'Whenever you like'], answer: 1, why: 'Right. It waits for an attack.' } }),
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
    juno('calm', 'Sort these. When can you use Fissure?', { ask: { shows: 'fissure', options: SPEEDS, answer: 0, why: 'It’s a Normal Spell, so only on your own turn.' } }),
    juno('calm', 'Sakuretsu Armor?', { ask: { shows: 'armor', options: SPEEDS, answer: 1, why: 'It’s a Trap. Set it first, always.' } }),
    juno('calm', 'Rush Recklessly?', { ask: { shows: 'rush', options: SPEEDS, answer: 2, why: 'Quick-Play Spells are the only ones that do both.' } }),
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

export const UNITS = [
  { id: 'first-blood-unit', title: 'First Blood', about: 'Bring your rival to zero', lessons: [zero, read, summon, clash, path, final] },
  { id: 'hold-the-line', title: 'Hold the Line', about: 'Defense, Setting and Tributes', lessons: [shields, faceDown, surprise, price, choose, wall] },
  { id: 'spells-and-traps', title: 'Spells and Traps', about: 'Break the rules', lessons: [magic, power, trap, when, quick, trapSprung] },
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
  const beat = before.some((d) => lessonOf(d)?.final) ? 'You beat Vex.' : 'You beat Anton - I mean Vex.';
  const unit = UNITS.findIndex((u) => u.lessons.includes(lesson)) + 1;
  return after.length - before.length > 1 ? `${beat} First try, so all of Unit ${unit} is complete.` : beat;
}
