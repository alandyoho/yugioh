import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// TestFlight builds up to 54 have no Skia and still get every update, so loading it there would close
// the app on launch. Only files in src/ui/skia may import it, and those are only loaded after hasSkia.
const root = fileURLToPath(new URL('../../', import.meta.url));
const files = (dir) => readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.(js|jsx|ts|tsx)$/.test(f.name))
    .map((f) => relative(root, join(f.parentPath, f.name)));
// The game server's own copy has no app beside it.
const skip = !existsSync(join(root, 'App.js')) && 'the app is not here';
const all = skip ? [] : ['App.js', 'index.js', ...files('src'), ...files('backend')];
const inSkia = (f) => f.startsWith(join('src', 'ui', 'skia'));

test('Skia is only imported by the files in src/ui/skia', { skip }, () => {
    const wrong = all.filter((f) => !inSkia(f) && readFileSync(join(root, f), 'utf8').includes('@shopify/react-native-skia'));
    assert.deepEqual(wrong, []);
});

test('the files that use Skia are only loaded after checking the phone has it', { skip }, () => {
    const wrong = [];
    let guarded = 0;
    for (const f of all.filter((name) => !inSkia(name))) {
        for (const line of readFileSync(join(root, f), 'utf8').split('\n')) {
            if (!/(from|require\(|import\()\s*['"][^'"]*\/skia\//.test(line) || /\/skia\/available['"]/.test(line)) continue;
            if (/hasSkia \? require\(/.test(line)) guarded += 1;
            else wrong.push(`${f}: ${line.trim()}`);
        }
    }
    assert.deepEqual(wrong, []);
    assert.ok(guarded >= 2);
});

test('the check itself does not load Skia', { skip }, () => {
    assert.doesNotMatch(readFileSync(join(root, 'src/ui/skia/available.ts'), 'utf8'), /^import .*react-native-skia/m);
});

// A canvas that's moved among its siblings comes back blank on iPhone (see Backdrop.tsx).
test('every canvas sits in the holder view that keeps it from being moved', { skip }, () => {
    const wrong = all.filter((f) => inSkia(f) && !f.endsWith('Backdrop.tsx') && /<Canvas\b/.test(readFileSync(join(root, f), 'utf8')));
    assert.deepEqual(wrong, []);
    assert.match(readFileSync(join(root, 'src/ui/skia/Backdrop.tsx'), 'utf8'), /<View collapsable=\{false\}[^>]*>\s*<Canvas/);
});

// Numbers from before a restart are closed for good, and drawings sent to them are lost (see canvasNumbers.ts).
test('each start of the app gives its canvases new numbers', { skip }, async () => {
    const { firstCanvasNumber } = await import('../../src/utils/canvasNumbers.js');
    const now = Date.UTC(2027, 0, 1, 9);
    assert.ok(firstCanvasNumber(now + 1000) >= firstCanvasNumber(now) + 1000);
    for (let day = 0; day < 60; day += 1) {
        const first = firstCanvasNumber(now + day * 86400000);
        assert.ok(Number.isInteger(first) && first >= 1000 && first + 1000 < 2 ** 31);
    }
    const backdrop = readFileSync(join(root, 'src/ui/skia/Backdrop.tsx'), 'utf8');
    assert.match(backdrop, /^import '\.\/canvasNumbers';$/m);
    assert.match(readFileSync(join(root, 'src/ui/skia/canvasNumbers.ts'), 'utf8'), /SkiaViewNativeId\.current = firstCanvasNumber\(/);
});
