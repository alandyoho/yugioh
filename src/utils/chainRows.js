// The links of a waiting or resolving Chain (room.duel.pendingActivation), Chain Link 1 first, for
// ChainLine.js. A single activation isn't a Chain yet: no rows.
export function chainRows(pending, me) {
    const links = [...(Array.isArray(pending.chain) ? pending.chain : []), pending]
    if (links.length < 2) return []
    const resolved = new Set(pending.resolved || [])
    const negated = new Set(pending.negatedLinks || [])
    return links.map((link, i) => ({
        number: i + 1,
        name: link.name,
        by: link.by === me ? "You" : link.by,
        mine: link.by === me,
        status: negated.has(link.at) ? "negated" : pending.resolving === link.at ? "resolving" : resolved.has(link.at) ? "done" : "waiting",
    }))
}
