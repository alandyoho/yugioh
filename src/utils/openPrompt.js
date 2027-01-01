// Which prompt is waiting for this player's answer, as a key that changes with the prompt, or null.
// "View the Board" minimizes the prompt with that key (DraggableDuelingRoomPage.js), so the next
// one always opens by itself.
//   choicePick: the question open now (ChoiceDialog), if any   queued: other questions are waiting or open
export function openPrompt({ duel, me, choicePick, queued }) {
    if (choicePick) return choicePick
    if (queued || !duel || duel.result) return null
    const { pendingAttack: attack, pendingActivation: link, pendingSummon: summon } = duel
    const keys = []
    // "responding", "replay" and "own" are banners over the board, not windows.
    if (attack && (attack.by === me ? attack.status === "damageStep" : !["responding", "replay", "own", "damageStep"].includes(attack.status))) {
        keys.push(["attack", duel.turn, (duel.attacks || []).length, attack.attackerIndex, attack.targetIndex, attack.status])
    }
    if (link && link.by !== me && !link.passed && !link.resolving) keys.push(["activation", link.at, link.id, (link.chain || []).length])
    if (summon && summon.by !== me) keys.push(["summon", summon.at, summon.summons.map(s => s.uid || s.id)])
    return keys.length ? JSON.stringify(keys) : null
}
