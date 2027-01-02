import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary, NO_LIBRARY } from './support/library.js';
import { packer, names, load, replay, canonical, plain } from './support/duel-scenes.js';
import { differences } from './support/card-steps.js';

const library = loadLibrary();
const same = (v) => JSON.parse(canonical(v));

test('a card packs down to how it differs from the library, and back', () => {
  const card = { id: 5, name: 'Kuriboh', desc: 'A long text.', atk: 300, card_images: ['x'] };
  const { pack, unpack } = packer([card]);
  const onField = { hand: [{ ...plain(card), atk: 800, exists: true }] };
  assert.deepEqual(pack(onField), { hand: [{ $card: 5, $as: 'desc name', atk: 800, exists: true }] });
  assert.deepEqual(unpack(pack(onField)), onField);
});

// Recorded with scripts/record-duels.js from two people's screens, or one and the practice bot.
for (const file of library ? names() : []) {
  test(`recorded duel: ${file.replace('.json', '')}`, async () => {
    const scene = load(file, packer(library));
    const now = await replay(scene);
    assert.deepEqual(now.doubled, [], 'a copy of a card is in two places');
    assert.deepEqual(now.cards, [], "the server's own check found a copy doubled or lost");
    const i = scene.writes.findIndex((w, n) => w.status !== now.statuses[n] || w.hash !== now.hashes[n]);
    if (i < 0) return;
    const w = scene.writes[i];
    const ends = differences(same(scene.end), same(now.end)).slice(0, 12).map((x) => `  ${x}`).join('\n');
    assert.fail(`From write ${i + 1} of ${scene.writes.length} (${w.by} ${w.method} ${w.path}: ${JSON.stringify(w.body).slice(0, 200)}) the duel comes out differently.\n`
      + `${ends ? `At the end:\n${ends}` : 'It ends the same, but not by the same steps.'}\n\nIf that's what you meant to change: node scripts/record-duels.js --update`);
  });
}
test('there are recorded duels to replay', { skip: !library && NO_LIBRARY }, () => assert.ok(names().length));
