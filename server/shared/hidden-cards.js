// A card banished face-down: only its owner may know which card it is. Xyz costs used to mark it
// faceDown instead of set, and a duel under way or an older app still can.
export const banishedFaceDown = (card) => !!(card && (card.set || card.faceDown));
