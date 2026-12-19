// Fusion, Synchro, XYZ and Link monsters (Pendulum versions included) live in the Extra Deck.
// The card database marks them with a frame type; the old type-name list missed the
// Pendulum versions and Toon fusions.
const EXTRA_DECK_FRAMES = ["fusion", "synchro", "xyz", "link"];
const EXTRA_DECK_TYPE = /\b(Fusion|Synchro|XYZ|Link) /;

export function isExtraDeckCard(card) {
    if (!card) return false;
    const frame = (card.frameType || "").split("_")[0];
    if (frame) return EXTRA_DECK_FRAMES.includes(frame);
    return EXTRA_DECK_TYPE.test(card.type || ""); // cards saved without a frame type
}
