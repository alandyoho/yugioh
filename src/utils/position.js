import { othersLocked } from "../../server/shared/restrictions"

// Changing a monster's battle position (Master Rule 2). In your Main Phase, once per turn, each
// of your monsters can change position:
//   face-down Defense -> face-up Attack (a Flip Summon, which starts any FLIP effect)
//   face-up Attack <-> face-up Defense
// but not on the turn it was Summoned or Set, and not after it attacked that turn. Turning a
// face-up monster face-down only happens through card effects (Book of Moon).
//
// The app checks lightly: it says what doesn't fit and lets the player go ahead, since card
// effects change positions at other times.

export const MAIN_PHASES = ["main1", "main2"]

// The card after its usual position change, and whether that was a Flip Summon.
export function nextPosition(card) {
    if (card.set) return { card: { ...card, set: false, defensePosition: false }, flipSummon: true }
    return { card: { ...card, defensePosition: !card.defensePosition }, flipSummon: false }
}

// Why the rules don't allow the change now, as sentences (empty when they do). index is the
// card's Monster Zone; me is the player changing it.
// boards: both players' boards, for Thousand-Eyes Restrict.
export function positionProblems(card, index, duel, me, boards = []) {
    if (!duel || !card) return []
    const problems = []
    const what = card.set ? "Flip Summon it" : "change its position"
    if (duel.turnPlayer && duel.turnPlayer !== me) problems.push(`You can only ${what} on your own turn.`)
    else if (!MAIN_PHASES.includes(duel.phase)) problems.push(`You can only ${what} in your Main Phase.`)
    if (card.set && card.setTurn === duel.turn) problems.push("It was Set this turn.")
    else if (!card.set && card.summonedTurn === duel.turn) problems.push("It was Summoned this turn.")
    if ((duel.attacks || []).includes(index)) problems.push("It attacked this turn.")
    const restrict = othersLocked(card, boards)
    if (restrict) problems.push(`${restrict.name} stops other monsters changing position.`)
    if (card.noPositionTurn === duel.turn) problems.push("It can't change its battle position this turn (Creature Swap).")
    if (card.positionTurn === duel.turn) problems.push("Its position was already changed this turn.")
    if (card.positionLockUntil && duel.turn <= card.positionLockUntil) problems.push("Its battle position can't be changed until the End Phase of your next turn.")
    return problems
}

// "Defense Position", "Attack Position" or "a Flip Summon", for the question.
export const changeName = (card) => card.set ? "Flip Summon" : card.defensePosition ? "Attack Position" : "Defense Position"
