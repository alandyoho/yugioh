// The grid behind the duel and the deck pages, and the loops its pulses travel. The lines run in
// the gaps between the field's zones, so a pulse goes around the cards the way Pac-Man goes
// around a maze.

const rnd = (n) => { const x = Math.sin(n * 91.7 + 13.3) * 43758.5453; return x - Math.floor(x); };

// `zone`, `opponentBottom` and `myBottom` say where the board's rows are (see screenSize.js).
export function mazeGrid({ width, height, zone, opponentBottom, myBottom }) {
    const column = width / 7.1;
    const left = (width - 7 * column) / 2;
    const xs = Array.from({ length: 8 }, (_, i) => left + i * column);
    const ys = [];
    for (let y = opponentBottom; y > 0; y -= zone) ys.push(y);
    const myTop = Math.max(opponentBottom, myBottom - 3 * zone);
    const gaps = Math.max(1, Math.round((myTop - opponentBottom) / zone)); // the band between the boards
    for (let i = 1; i < gaps; i += 1) ys.push(opponentBottom + ((myTop - opponentBottom) * i) / gaps);
    for (let y = myBottom - 3 * zone; y < height; y += zone) if (y > opponentBottom + 1) ys.push(y);
    return { xs, ys: ys.sort((a, b) => a - b) };
}

// Closed loops along the lines: each corner turns left or right, never straight back.
export function mazeLoops({ xs, ys }, count = 4, legs = 7) {
    const other = (n, not, seed) => { const i = Math.floor(rnd(seed) * (n - not.length)); return [...Array(n).keys()].filter((k) => !not.includes(k))[i]; };
    return Array.from({ length: count }, (_, p) => {
        const start = [Math.floor(rnd(p + 1) * xs.length), Math.floor(((p + rnd(p + 40)) / count) * ys.length)];
        let [x, y] = start;
        const corners = [[x, y]];
        for (let leg = 0; leg < legs; leg += 1) {
            const last = leg === legs - 1; // the last corner must differ from the start both ways
            x = other(xs.length, last ? [x, start[0]] : [x], p * 100 + leg * 2 + 3);
            corners.push([x, y]);
            y = other(ys.length, last ? [y, start[1]] : [y], p * 100 + leg * 2 + 4);
            corners.push([x, y]);
        }
        corners.push([start[0], y], start);
        const points = corners.map(([i, j]) => ({ x: xs[i], y: ys[j] }));
        const along = [0];
        for (let i = 1; i < points.length; i += 1) along.push(along[i - 1] + Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].y - points[i - 1].y));
        const length = along[along.length - 1];
        return { points, length, at: along.map((d) => d / length) };
    });
}
