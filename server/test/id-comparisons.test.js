import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// card.id is the passcode printed on the card: the same on every copy. Code that means "this card
// here" uses sameCopy, copyKey, isIt or hasIt (shared/copies.js). Every line that still goes by
// passcode is listed in fixtures/id-comparisons.txt; a new one fails here, so that it's a decision.
//   UPDATE_ID_COMPARISONS=1 node --test test/id-comparisons.test.js    accepts the lines as they are
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const LIST = fileURLToPath(new URL('./fixtures/id-comparisons.txt', import.meta.url));
const BY_ID = /\.id\)?\s*(?:===|!==)\s*\S|(?:===|!==)\s*[\w$.?[\]]+\.id\b|\.(?:has|get|set|add|includes|indexOf)\([\w$.?[\]]+\.id\b|=>\s*[\w$]+\.id\)/;
const files = [...fs.readdirSync(`${ROOT}shared`).filter((f) => f.endsWith('.js') && f !== 'copies.js').map((f) => `shared/${f}`),
  'src/rules.js', 'src/duel.js', 'src/duelDecks.js', 'src/special-effects.js', 'scripts/duel-bot.js', 'scripts/bot-brain.js', '../src/DraggableDuelingRoomPage.js'].filter((f) => fs.existsSync(ROOT + f));

test('no new comparison by passcode where a copy may be meant', () => {
  const found = files.flatMap((f) => fs.readFileSync(ROOT + f, 'utf8').split('\n').map((l) => l.trim()).filter((l) => !l.startsWith('//') && BY_ID.test(l)).map((l) => `${f.replace('../', '')}\t${l}`));
  if (process.env.UPDATE_ID_COMPARISONS) fs.writeFileSync(LIST, `# Lines that compare cards by passcode on purpose, or count copies (see test/id-comparisons.test.js).\n${found.sort().join('\n')}\n`);
  const known = fs.readFileSync(LIST, 'utf8').split('\n');
  const fresh = found.filter((l) => !known.includes(l));
  assert.deepEqual(fresh, [], 'Use sameCopy, copyKey, isIt or hasIt (shared/copies.js) if this means one copy. If it means every copy: UPDATE_ID_COMPARISONS=1 node --test test/id-comparisons.test.js');
});
