// Removes the first item matching `predicate` from `array` in place and returns the removed
// items, like splice. Unlike `array.splice(array.findIndex(...), 1)` it does nothing when there
// is no match (findIndex returns -1, and splice(-1, 1) would remove the last card instead).
export default function removeFirst(array, predicate) {
  const index = array.findIndex(predicate);
  return index === -1 ? [] : array.splice(index, 1);
}
