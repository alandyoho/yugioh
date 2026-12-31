import { test as run } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The app's files aren't next to the server's on the Pi: these tests are skipped there.
const missing = (e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; };
const { createAlertStack, ROOT } = await import('../../src/utils/alertStack.js').catch(missing);
const test = (name, body) => run(name, { skip: !createAlertStack }, body);
const title = (alert) => alert && alert.title;

test('the newest question shows, and the one under it comes back', () => {
  const stack = createAlertStack();
  const first = stack.add({ title: 'first' });
  const second = stack.add({ title: 'second' });
  assert.equal(title(stack.shownIn(ROOT)), 'second');
  assert.equal(stack.remove(second), true);
  assert.equal(stack.remove(second), false, 'answered once');
  assert.equal(title(stack.shownIn(ROOT)), 'first');
  stack.remove(first);
  assert.equal(stack.shownIn(ROOT), null);
});

test('the window on top draws the question, and closing it hands the question on', () => {
  const stack = createAlertStack();
  const [log, picker] = [{}, {}];
  const closeLog = stack.opened(log);
  stack.add({ title: 'q' });
  assert.equal(title(stack.shownIn(log)), 'q');
  assert.equal(stack.shownIn(ROOT), null);
  const closePicker = stack.opened(picker);
  assert.equal(title(stack.shownIn(picker)), 'q');
  assert.equal(stack.shownIn(log), null);
  closeLog();
  assert.equal(title(stack.shownIn(picker)), 'q');
  closePicker();
  closePicker();
  assert.equal(title(stack.shownIn(ROOT)), 'q');
});

test('layers hear about every change', () => {
  const stack = createAlertStack();
  let heard = 0;
  const stop = stack.subscribe(() => { heard += 1; });
  stack.remove(stack.add({ title: 'q' }));
  stack.opened({})();
  stop();
  stack.add({ title: 'later' });
  assert.equal(heard, 4);
});

test("no screen uses the phone's own alerts, menus or bare Modals", () => {
  const src = fileURLToPath(new URL('../../src', import.meta.url));
  const own = new Set(['components/AppModal.js']);
  const bad = [];
  for (const file of fs.readdirSync(src, { recursive: true })) {
    if (!/\.(js|tsx?)$/.test(file) || own.has(file.split(path.sep).join('/'))) continue;
    const text = fs.readFileSync(path.join(src, file), 'utf8');
    for (const [, names] of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']react-native["']/g)) {
      const found = names.split(',').map((n) => n.trim().split(/\s+as\s+/)[0]).filter((n) => ['Alert', 'ActionSheetIOS', 'Modal'].includes(n));
      if (found.length) bad.push(`${file}: ${found.join(', ')}`);
    }
  }
  assert.deepEqual(bad, []);
});
