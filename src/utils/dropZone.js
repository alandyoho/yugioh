// Where a dragged card lands. Each zone is { location, coords, rect }, with rect its outline
// { x, y, width, height } on the screen. The card goes to the zone under the finger; in the
// thin gaps between zones, to the nearest one if it is within DROP_MARGIN points; anywhere
// else, nowhere (the card goes back where it came from).
export const DROP_MARGIN = 14

// How far above the fingertip a dragged card is drawn, so the zone under the finger stays in view.
export const LIFT_GAP = 16

const area = r => r.width * r.height

export function zoneUnderFinger(zones, x, y, margin = DROP_MARGIN) {
    let best = null
    let bestDistance = Infinity
    for (const zone of zones || []) {
        const r = zone.rect
        if (!r || !r.width || !r.height) continue
        const dx = Math.max(r.x - x, 0, x - (r.x + r.width))
        const dy = Math.max(r.y - y, 0, y - (r.y + r.height))
        const distance = Math.hypot(dx, dy)
        // Zones that overlap (the Return to Hand strip runs under the bottom row): the smaller one wins.
        if (distance < bestDistance || (distance === 0 && bestDistance === 0 && area(r) < area(best.rect))) {
            best = zone
            bestDistance = distance
        }
    }
    return best && bestDistance <= margin ? best : null
}

// The popups' targets have no size of their own, so those still go by the nearest point.
export function nearestZone(zones, x, y) {
    let best = null
    let bestDistance = Infinity
    for (const zone of zones || []) {
        const distance = Math.hypot(zone.coords.x - x, zone.coords.y - y)
        if (distance < bestDistance) {
            best = zone
            bestDistance = distance
        }
    }
    return best
}

export const zoneFromMeasure = (location, coords, width, height, pageX, pageY) =>
    ({ location, coords, rect: { x: pageX, y: pageY, width, height } })
