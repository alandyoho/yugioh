// Tokens made by card effects (Scapegoat's Sheep Tokens, server/shared/card-actions.js) carry no
// picture of their own (card.isToken): each screen shows its own Token picture for them, so they
// look the same whether you, your opponent or the bot made them.
const pictured = (card, image) => (card && card.isToken && card.exists
  ? { ...card, card_images: [{ ...((card.card_images && card.card_images[0]) || {}), image_url: image, image_url_small: image }] }
  : card)

export function withTokenPictures(board, image) {
  if (!board || !Array.isArray(board.m1) || !board.m1.some(c => c && c.isToken)) return board
  return { ...board, m1: board.m1.map(c => pictured(c, image)) }
}
