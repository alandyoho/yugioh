import { othersLocked, restrictionsOf, equipRuleOn, EQUIP_NO_POSITION_CHANGE } from "../../server/shared/restrictions"
import { lastingPositionProblem } from "../../server/shared/lasting-rules"
import { snowbound, unhappy } from "../../server/shared/simple-rules"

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
    const held = (duel.locks || []).find(l => l && l.kind === "noPositionChange" && l.turn === duel.turn && l.by === me)
    if (held) problems.push(`${held.source} stops you changing battle positions this turn.`)
    const restrict = othersLocked(card, boards)
    if (restrict) problems.push(`${restrict.name} stops other monsters changing position.`)
    // Swords of Concealing Light, Gravity Axe - Grarl: "Monsters your opponent controls cannot
    // change their battle positions." (face-up on the other player's field).
    const theirs = boards[1]
    const lock = theirs && [...(theirs.m1 || []), ...(theirs.st || [])].map(s => (s && s.card ? s.card : s)).find(c => c && c.exists && !c.set && !c.negated && /(?:^|\.\s+)Monsters your opponent controls cannot change their battle positions\./.test(c.desc || ""))
    if (lock) problems.push(`${lock.name} stops your monsters changing their battle positions.`)
    // Level Limit - Area B, Dragon Capture Jar, Final Attack Orders (server/shared/lasting-rules.js).
    // Morphtronic Repair Unit: "The equipped monster cannot change its Battle Position."
    const pinned = equipRuleOn(card, boards, EQUIP_NO_POSITION_CHANGE)
    // Nightmare Wheel: "it cannot attack or change its battle position" (tied to it: equippedTo).
    const wheel = equipRuleOn(card, boards, /it cannot attack or change its battle position/i)
    if (card.heldBy) problems.push(`${card.heldBy.name} stops it changing its battle position.`)
    if (wheel) problems.push(`${wheel.name} stops it changing its battle position.`)
    if (pinned) problems.push(`${pinned.name} stops it changing its battle position.`)
    if (unhappy(card, boards)) problems.push("The Unhappy Girl stops it changing its battle position: they battled.")
    if (snowbound(card, boards)) return ["Snowdust Dragon: monsters with Ice Counters can't change their battle positions."]
    const lasting = lastingPositionProblem(card, boards)
    if (lasting) problems.push(lasting)
    // Arcana Force 0 - The Fool: only a card effect changes it to Defense Position.
    if (!card.set && !card.defensePosition && !card.negated && restrictionsOf(card).noDefenseChange) problems.push("It can't be changed to Defense Position, except by a card effect.")
    if (card.noPositionTurn === duel.turn) problems.push("It can't change its battle position this turn (Creature Swap).")
    // Reptilianne Medusa, Ghostrick Yuki-onna: "it cannot change its battle position", while it stays on the field.
    // Ironhammer the Giant.
    if (!card.set && !card.negated && /While this card is face-up on the field, it cannot change its battle position/i.test(card.desc || "")) problems.push("It can't change its battle position while it's face-up.")
    if (card.webTurn && duel.turn <= card.webTurn) problems.push("Spider Web stops it changing its battle position until the End Phase of its controller's next turn.")
    if (card.starredBy != null) problems.push("Prevention Star stops it changing its battle position.")
    if (card.noPosition) problems.push("A card effect stops it changing its battle position.")
    if (card.positionTurn === duel.turn) problems.push("Its position was already changed this turn.")
    if (card.positionLockUntil && duel.turn <= card.positionLockUntil) problems.push("Its battle position can't be changed until the End Phase of your next turn.")
    return problems
}

// "Defense Position", "Attack Position" or "a Flip Summon", for the question.
export const changeName = (card) => card.set ? "Flip Summon" : card.defensePosition ? "Attack Position" : "Defense Position"
