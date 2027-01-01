import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// React Native dropped StyleSheet.absoluteFillObject, but the browser version still has it. Spreading it
// on a phone adds nothing, so a view loses its size without an error: enlarged deck cards went blank.
const root = fileURLToPath(new URL('../../', import.meta.url));
// The game server's own copy has no app beside it.
const skip = !existsSync(join(root, 'App.js')) && 'the app is not here';

test('no screen uses a style that only browsers still have', { skip }, () => {
    const src = readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && /\.(js|jsx|ts|tsx)$/.test(f.name))
        .map((f) => relative(root, join(f.parentPath, f.name)));
    const wrong = ['App.js', ...src].filter((f) => readFileSync(join(root, f), 'utf8').includes('absoluteFillObject'));
    assert.deepEqual(wrong, [], 'use StyleSheet.absoluteFill, or write out position, top, right, bottom and left');
});
