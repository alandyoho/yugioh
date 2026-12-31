import { requireOptionalNativeModule } from 'expo';

// Leaving the app takes two swipes up while a duel is open, so a card dragged from the hand doesn't
// close it by accident (modules/screen-edges). TestFlight builds before 54 don't have it: nothing happens.
const ScreenEdges = requireOptionalNativeModule('ScreenEdges');

export function setDoubleSwipe(on) {
  if (ScreenEdges) ScreenEdges.setDoubleSwipe(on);
}
