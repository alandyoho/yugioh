// Battle: what happens when one monster attacks another, or attacks directly.
// Pure functions, so the duel screen and tests share them.

import { applyRestrictions } from "../../server/shared/restrictions"
import { markSaved } from "../../server/shared/shields"

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
export const atkOf = (card) => num(card && card.atk)
export const defOf = (card) => num(card && card.def)
const emptySlot = () => ({ card: { defenseMode: false, exists: false } })
// destroyedTurn: destroyed, not just sent (server/shared/triggers.js; Twin-Headed Behemoth).
const toGraveyard = (card, turn) => ({ ...card, exists: false, set: false, defensePosition: false, highlighted: false, destroyedTurn: turn || true })

// Can this monster declare an attack? (Face-up Attack Position, in a Monster Zone.)
// Total Defense Shogun: "This card can attack while it is in Defense Position", with its ATK.
export const attacksFromDefense = (card) => !!card && ['Total Defense Shogun', 'Elemental HERO Rampart Blaster'].includes(card.name) && !card.negated
export const canAttack = (card) => !!(card && card.exists && !card.set && (!card.defensePosition || attacksFromDefense(card)))

// The outcome of an attack. target is null for a direct attack. Includes what the two monsters'
// own text changes (shared/restrictions.js): can't be destroyed by battle, piercing damage, no
// battle damage; result.notes says what changed. context: { attackerBoard, defenderBoard, turn },
// for what depends on the board (Spirit Barrier, "while you control a Token") and once-per-turn ones.
export function resolveBattle(attacker, target, context) {
    const result = applyRestrictions(plainBattle(attacker, target), attacker, target, context)
    // The turn, for what battleWrite marks (battleSavedTurn, destroyedTurn).
    return context && context.turn != null && result.turn == null ? { ...result, turn: context.turn } : result
}

// The outcome from ATK and DEF alone.
function plainBattle(attacker, target) {
    const a = atkOf(attacker)
    if (!target) return { direct: true, damageToDefender: a, damageToAttacker: 0, attackerDestroyed: false, targetDestroyed: false, flip: false }
    const flip = !!target.set
    if (!target.defensePosition && !target.set) {
        const t = atkOf(target)
        return {
            direct: false, flip, defending: false,
            attackerDestroyed: a <= t,
            targetDestroyed: a >= t,
            damageToDefender: a > t ? a - t : 0,
            damageToAttacker: a < t ? t - a : 0,
        }
    }
    const d = defOf(target)
    return {
        direct: false, flip, defending: true,
        attackerDestroyed: false,
        targetDestroyed: a > d,
        damageToDefender: 0,
        damageToAttacker: a < d ? d - a : 0,
    }
}

// Plain-language lines for the result, from the attacking player's side.
export function describeBattle(attacker, target, result, opponentName) {
    const lines = []
    if (result.direct) {
        lines.push(`${opponentName} takes ${result.damageToDefender} damage.`)
        return lines
    }
    if (result.flip) lines.push(`${target.name} is flipped face-up.`)
    if (result.targetDestroyed) lines.push(`${target.name} is destroyed.`)
    if (result.attackerDestroyed) lines.push(`${attacker.name} is destroyed.`)
    if (result.damageToDefender) lines.push(`${opponentName} takes ${result.damageToDefender} damage.`)
    if (result.damageToAttacker) lines.push(`You take ${result.damageToAttacker} damage.`)
    if (lines.length === (result.flip ? 1 : 0)) lines.push("Neither monster is destroyed and no damage is dealt.")
    return [...lines, ...(result.notes || [])]
}

// The room fields to write for an attack. boards: { mine, theirs } (copies are made).
// owners: { mine: username, theirs: username }, boardNames: { mine: "hostBoard", theirs: "guestBoard" }.
export function battleWrite({ boards, boardNames, owners, attackerIndex, targetIndex, result }) {
    const mine = { ...boards.mine, m1: [...boards.mine.m1], graveyard: [...(boards.mine.graveyard || [])] }
    const theirs = { ...boards.theirs, m1: [...boards.theirs.m1], graveyard: [...(boards.theirs.graveyard || [])] }
    // A destroyed card goes to its owner's graveyard, whoever controls it.
    const graveOf = (card) => (card.user === owners.theirs ? theirs : mine)
    const attacker = mine.m1[attackerIndex]
    const target = targetIndex == null ? null : theirs.m1[targetIndex]

    if (target && result.flip) theirs.m1[targetIndex] = { ...target, set: false }
    // "Once per turn, this card cannot be destroyed by battle": remember it was used this turn.
    for (const { side, after } of result.saved || []) {
        const row = side === "target" ? theirs.m1 : mine.m1
        const index = side === "target" ? targetIndex : attackerIndex
        if (index != null && row[index] && row[index].exists) row[index] = markSaved(row[index], result.turn, after)
    }
    if (target && result.targetDestroyed) {
        graveOf(target).graveyard.push(toGraveyard(target, result.turn))
        theirs.m1[targetIndex] = emptySlot()
    }
    if (result.attackerDestroyed) {
        graveOf(attacker).graveyard.push(toGraveyard(attacker, result.turn))
        mine.m1[attackerIndex] = emptySlot()
    }
    const lp = (board) => (typeof board.lifePoints === "number" ? board.lifePoints : 8000)
    const fields = {
        [`${boardNames.mine}.m1`]: mine.m1,
        [`${boardNames.theirs}.m1`]: theirs.m1,
        [`${boardNames.mine}.graveyard`]: mine.graveyard,
        [`${boardNames.theirs}.graveyard`]: theirs.graveyard,
    }
    // gainToDefender: LP gained first, as with Nutrient Z (shared/attack-responses.js).
    if (result.damageToDefender || result.gainToDefender) fields[`${boardNames.theirs}.lifePoints`] = Math.max(0, lp(theirs) + (result.gainToDefender || 0) - (result.damageToDefender || 0))
    if (result.damageToAttacker) fields[`${boardNames.mine}.lifePoints`] = Math.max(0, lp(mine) - result.damageToAttacker)
    return fields
}
