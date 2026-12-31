// Where each card in the drifting background sits and how it moves, worked out once per screen size.
// Everything repeats a whole number of times per loop, so the loop has no visible seam.
export const LOOP_MS = 24000;
export const CARD_COUNT = 56;

const FOCAL = 700;
const NEAR = 3.1;
const FAR = 12;
const RATIO = 1.46; // height / width of a card

// The same "random" numbers every time, so the background looks the same on every visit.
const rnd = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

export function driftCards({ width, height, count = CARD_COUNT }) {
    const scale = Math.max(width, height * 0.46) / 460; // bigger cards on bigger screens
    const cards = [];
    for (let i = 0; i < count; i += 1) {
        const nearness = count > 1 ? i / (count - 1) : 0; // 0 = far away, 1 = close to the glass
        const depth = FAR - (FAR - NEAR) * Math.pow(nearness, 1.5);
        const cardWidth = (0.72 * FOCAL * scale) / depth;
        const cardHeight = cardWidth * RATIO;
        const reach = Math.hypot(cardWidth, cardHeight); // clears the screen at any angle
        const blurred = depth < 4.2;
        const spin = i % 2 ? 1 : -1;
        cards.push({
            key: i,
            width: cardWidth,
            height: cardHeight,
            // Spread evenly from side to side, whatever the count.
            left: ((i * 0.618034 + 0.13) % 1) * (width + cardWidth * 0.4) - cardWidth * 0.7,
            from: height + reach,
            to: -reach * 1.5,
            phase: (i * 0.754878 + 0.37) % 1,
            climbs: nearness > 0.85 ? 3 : nearness > 0.35 ? 2 : 1, // near cards pass faster
            turnX: { start: 360 * rnd(i, 3), turns: i % 3 === 0 ? spin : 0, sway: 24 },
            turnY: { start: 360 * rnd(i, 4), turns: spin * (i % 4 === 0 ? 2 : 1) },
            turnZ: { start: 50 * (rnd(i, 5) - 0.5), sway: 14 },
            blurred,
            opacity: blurred ? 0.5 : Math.min(1, Math.max(0.16, (FAR + 0.8 - depth) / 6)),
        });
    }
    return cards; // far to near, which is also the drawing order
}

// Which copy of the card's picture to draw: 0 = full size, 1 = half, 2 = a quarter... with the part
// after the point saying how far to blend into the next one. Drawing a big picture into a thin sliver
// skips most of it, and thin lines break into dots; a smaller copy has the skipped parts averaged in.
// Drawn at up to half its size nothing is skipped, so the copies start after that.
// pixels: the picture's width; across: the card's width on the screen, in pixels; turns in radians.
export function pictureLevel({ pixels, across, turnX, turnY, last }) {
    'worklet';
    const facing = Math.abs(Math.cos(turnX) * Math.cos(turnY)); // 1 = flat to the screen, 0 = edge-on
    const shrunk = pixels / Math.max(1, across * facing);
    return Math.min(last, Math.max(0, Math.log2(shrunk) - 1));
}
