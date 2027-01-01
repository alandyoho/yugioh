// The Main, Extra and Side Deck pages are side by side, each with its own copy of the deck. When one
// of them loads it, the others show the same, so a card that was just moved is there as you swipe.
const pages = new Set();

// show: (deck) => shows it. Answers a function that stops listening.
export function onDeckLoaded(show) {
  pages.add(show);
  return () => pages.delete(show);
}

export function deckLoaded(deck, from) {
  for (const show of [...pages]) if (show !== from) show(deck);
}
