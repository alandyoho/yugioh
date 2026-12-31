import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Who Juno greets (src/utils/newPlayer.js). The Pi has no src folder, so there it's skipped.
const file = new URL('../../src/utils/newPlayer.js', import.meta.url);
const skip = fs.existsSync(file) ? false : 'the app is not here';
const { isNewPlayer } = skip ? {} : await import(`data:text/javascript,${encodeURIComponent(fs.readFileSync(file, 'utf8'))}`);
const fresh = { username: 'new_duelist', decks: [], friends: [], friendRequests: [], hostedBy: '' };

test('a new account is greeted, and only once', { skip }, () => {
    assert.equal(isNewPlayer(fresh), true);
    assert.equal(isNewPlayer({ username: 'new_duelist' }), true);
    assert.equal(isNewPlayer({ ...fresh, greeted: true }), false);
});

test('players who already use the app are left alone', { skip }, () => {
    assert.equal(isNewPlayer({ ...fresh, decks: ['Frogs'] }), false);
    assert.equal(isNewPlayer({ ...fresh, friends: ['yugi'] }), false);
    assert.equal(isNewPlayer({ ...fresh, hostedBy: 'yugi' }), false);
    assert.equal(isNewPlayer(fresh, ['zero']), false);
});

test('without a profile nobody is greeted', { skip }, () => {
    assert.equal(isNewPlayer(null), false);
    assert.equal(isNewPlayer({}), false);
});
