// Names written twice in one table. In JavaScript `{ 'Card A': 1, 'Card A': 2 }` is not an error:
// the second entry silently replaces the first, so a card written twice loses one of its entries.
//
// It reads the source by its layout, which is how every table of cards here is written: a table
// opens with `const NAME = {`, `export const NAME = {` or `export default {` at the start of a
// line, closes with `}` at the start of a line, and has one entry per line, two spaces in.
const OPEN = /^(?:export )?(?:(?:const|let|var) ([\w$]+) = |export default )\{\s*(?:\/\/.*)?$/;
const CLOSE = /^\}/;
const KEY = /^ {2}(?:'((?:[^'\\]|\\.)+)'|"((?:[^"\\]|\\.)+)"|([A-Za-z_$][\w$]*))\s*:/;

function read(source, onKey) {
  let table = null, tables = 0;
  source.split('\n').forEach((line, i) => {
    if (!table) { const m = OPEN.exec(line); if (m) { table = { name: m[1] || 'default', seen: new Map() }; tables += 1; } return; }
    if (CLOSE.test(line)) { table = null; return; }
    const k = KEY.exec(line);
    if (k) onKey(table, (k[1] || k[2] || k[3]).replace(/\\(.)/g, '$1'), i + 1);
  });
  return tables;
}

// [{ table, key, line, first }] for each entry whose name was already written in its table.
export function repeatedKeys(source) {
  const found = [];
  read(source, (table, key, line) => { if (table.seen.has(key)) found.push({ table: table.name, key, line, first: table.seen.get(key) }); else table.seen.set(key, line); });
  return found;
}
export const tablesIn = (source) => read(source, () => {});
