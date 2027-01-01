// Older or rarer ways to write something the reader already knows, put into the words it reads.
// card-actions.js parseActions calls this on the card's text before it is split into sentences.
import { CHAIN_SENTENCES } from './chain-links.js';

const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

export function modernWords(input, card) {
  let text = input;
  const isSpellTrap = /Spell|Trap/.test((card && card.type) || '') && !/Monster/.test((card && card.type) || '');
  if (isSpellTrap) {
    for (const [re, to] of CHAIN_SENTENCES) text = text.replace(re, to);
    // "Activate only when your opponent's monster declares an attack. Destroy ..." is "When your opponent's
    // monster declares an attack: Destroy ...": the moment is offered, a condition is checked.
    text = text.replace(/^(?:You can only activate this card|Activate (?:this card )?only|This card can only be activated) (when|if|while) ((?:[^."]|"[^"]*")+)\. (?=[A-Z(])/i,
      (all, w, cond) => (/\bis on the field$|as Chain Link|^your opponent has \d+ or more cards in their hand$|activates a Trap Card$|^you take 1000 or more damage/i.test(cond) ? all : `${/^when$/i.test(w) ? 'When' : 'If'} ${cond.replace(/^there (?:is|are) (no cards) in your (GY|Graveyard)$/i, 'you have $1 in your $2')
        .replace(/^there is an? (?:face-up )?("[^"]+") on your side of the field$/i, 'you control a face-up $1')
        .replace(/^your Life Points are lower than your opponent's Life Points and the difference is (\d+) points or more$/i, "your opponent's Life Points are at least $1 higher than yours")
        .replace(/^your opponent has (\d+) or less cards in their hand$/i, 'your opponent has $1 or less cards in their hand')}: `));
  }
  // The Chrysalis monsters: "You can Tribute this card while "Neo Space" is on the field to Special Summon 1 ...".
  text = text.replace(/\bYou can Tribute this card while ("[^"]+") is on the field to Special Summon /g, 'If $1 is on the field: You can Tribute this card; Special Summon ')
    // The Gladiator Beasts' older wording.
    .replace(/\bAt the end of the Battle Phase, if this card attacked or was attacked, you can return it to the Deck to Special Summon /g, 'At the end of the Battle Phase, if this card battled: You can shuffle this card into the Deck; Special Summon ')
    // Wandering Mummy, Cobraman Sakuzy.
    .replace(/\bYou can flip this card into face-down Defense Position once per turn during your Main Phase\./g, 'Once per turn: You can change this card to face-down Defense Position.')
    // The Charmers' Familiars: "Once per turn, you can Tribute 1 FIRE monster (except this card) to Special Summon 1 ...".
    .replace(/\bOnce per turn, you can Tribute 1 ([A-Z]+) monster \(except this card\) to Special Summon /g, 'Once per turn: You can Tribute 1 $1 monster, except this card; Special Summon ')
    // Venom Snake: "Once per turn, you can place 1 Venom Counter on 1 monster your opponent controls."
    .replace(/\bOnce per turn, you can (place 1 [A-Z][A-Za-z-]+ Counter on 1 (?:face-up )?monster your opponent controls\.)/g, 'Once per turn: You can $1')
    // "Both players' Life Points become 3000."
    // Limits in other words.
    .replace(/\bThis effect of ("[^"]+") can only be used once per turn\./g, 'You can only use this effect of $1 once per turn.')
    .replace(/\bThe effect of ("[^"]+") can only be (?:used|activated) once per turn\./g, 'You can only use the effect of $1 once per turn.')
    // "Banish it when it leaves the field." after a Special Summon.
    .replace(/([.;])\s*(?:But )?[Bb]anish (?:it|that monster) when it leaves the field\b/g, (all, end) => `${end === '.' ? ',' : ','} but banish it when it leaves the field`)
    .replace(/\bSelect (\d) "([^"]+)" monster in your (GY|Graveyard)\. Special Summon (?:it|that monster)\b/g, 'Target $1 "$2" monster in your $3; Special Summon that target');
  text = text.replace(/\bIf this card destroys an opponent's monster by battle, it can attack once again in a row\./g, "If this card destroys an opponent's monster by battle: It can make a second attack in a row.")
    // The Venom monsters: "If you activate this effect, this card cannot attack during this turn."
    .replace(/\bIf you activate this effect, this card cannot attack during this turn\./g, 'This card cannot attack the turn you activate this effect.');
  return text;
}
export { lower };
