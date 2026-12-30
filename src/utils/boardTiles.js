// The field's zones as raised tiles: each is a little smaller than the space it stands in, so the
// grid underneath shows all around it. Taps and drops still use the whole space.

// How much smaller a tile is than its space, both ways.
export const tileGap = (zoneWidth) => Math.round(zoneWidth * 0.17);

// How much a card shrinks to sit on a tile with a thin rim around it.
export const CARD = { width: 50, height: 73 };
export function cardScale({ width, height }) {
    const gap = tileGap(width);
    return Math.min(1, (width - gap - 4) / CARD.width, (height - gap - 4) / CARD.height);
}

// Where every tile is on the screen, for the shadows and edges drawn under them. The opponent's
// half is drawn turned around, so its Banished pile is on the left.
export function boardTiles({ width, height, zone, opponentBottom, myBottom }) {
    const column = width / 7.1;
    const left = (width - 7 * column) / 2;
    const gap = tileGap(column);
    const tile = (col, top) => ({ x: left + col * column + gap / 2, y: top + gap / 2, width: column - gap, height: zone - gap });
    const rows = (tops, banished) => [
        tile(banished, tops[0]),
        ...[tops[1], tops[2]].flatMap((top) => [0, 1, 2, 3, 4, 5, 6].map((col) => tile(col, top))),
    ];
    return [
        ...rows([1, 2, 3].map((r) => opponentBottom - r * zone), 0),
        ...rows([3, 2, 1].map((r) => myBottom - r * zone), 6),
    ].filter((t) => t.y + t.height > 0 && t.y < height);
}
