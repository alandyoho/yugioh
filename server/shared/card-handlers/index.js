// Per-card handlers: what a card does, for cards whose wording the text reader
// (card-actions.js parseActions) doesn't read and that no other card shares.
//
// A handler stands in for the card's text. It is one of:
//   { text }             the card's effects in wording the reader does read (the usual case: the
//                        same steps, the same timing words, just phrased the common way)
//   { effects }          effect objects written out (parseActions' own shape), for steps no
//                        wording gives
//   { text, effects }    both: the effects read from text, then the written ones
// and, optionally,
//   { keepText: true }   also read the card's own text, and add the handler's effects to what it
//                        reads (for a card where only one sentence needs help); `covers` lists
//                        the sentences (regexes) the handler stands in for.
//
// Every handler is checked by test/card-handlers.test.js: its text must read with nothing left
// over. Add a board test there for anything with a new step.
import SPELLS from './spells.js';
import TRAPS from './traps.js';
import MONSTERS from './monsters.js';
import BATCH1_SPELLS from './batch1-spells.js';
import BATCH1_TRAPS from './batch1-traps.js';
import BATCH1_MONSTERS from './batch1-monsters.js';
import BATCH1_EXTRA from './batch1-extra.js';

export const HANDLERS = { ...BATCH1_SPELLS, ...BATCH1_TRAPS, ...BATCH1_MONSTERS, ...BATCH1_EXTRA, ...SPELLS, ...TRAPS, ...MONSTERS };

export const handlerOf = (card) => (card && !card.handled && Object.prototype.hasOwnProperty.call(HANDLERS, card.name) ? HANDLERS[card.name] : null);
