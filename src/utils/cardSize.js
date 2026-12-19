import { Dimensions } from 'react-native';

// Yu-Gi-Oh! cards are 59 x 86 mm.
export const CARD_ASPECT = 59 / 86;

// Size for a card in the search carousel. The carousel's items have no height of their own,
// so a percentage height (the old "90%") rendered the cards zero pixels tall.
export function searchResultCardSize(preferredWidth) {
  const { width, height } = Dimensions.get('window');
  const cardWidth = Math.min(preferredWidth || width * 0.6, height * 0.55 * CARD_ASPECT);
  return { width: cardWidth, height: cardWidth / CARD_ASPECT };
}
