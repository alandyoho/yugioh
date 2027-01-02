// Names written twice in one table. In JavaScript `{ 'Card A': 1, 'Card A': 2 }` is not an error:
// the second entry silently replaces the first, so a card written twice loses one of its entries.
// The same goes for `Object.assign(TABLE, { ... })` over a name TABLE already has.
//
// tablesOf(source) reads a file with a real parser (@babel/parser, which the app's own tooling
// installs at the top of the repo) and returns every object literal that has named entries:
//   [{ name, line, keys: [{ key, line }] }]
// name: the constant it is given to, the table an Object.assign adds to, 'default' for an
// `export default {`, or null for any other literal. The blocks of one name in a file are one
// table. Where the parser isn't installed (the server on its own, as on the Pi), parser() is null
// and the layout reader below is used: it only sees tables written one entry per line.
import { createRequire } from 'node:module';

export function parser() {
  try { return createRequire(import.meta.url)('@babel/parser'); } catch { return null; }
}

const keyOf = (p) => (p.type !== 'ObjectProperty' && p.type !== 'ObjectMethod') || p.computed ? null
  : p.key.type === 'Identifier' ? p.key.name : p.key.type === 'StringLiteral' ? p.key.value : p.key.type === 'NumericLiteral' ? String(p.key.value) : null;

export function tablesOf(source, babel = parser()) {
  if (!babel) return layoutTables(source);
  const ast = babel.parse(source, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true });
  const named = new Map(), out = [];
  const table = (node, name) => {
    const keys = node.properties.map((p) => ({ key: keyOf(p), line: p.loc.start.line })).filter((k) => k.key !== null);
    if (!keys.length) return;
    if (name && named.has(name)) { named.get(name).keys.push(...keys); return; }
    const t = { name, line: node.loc.start.line, keys };
    if (name) named.set(name, t);
    out.push(t);
  };
  // Every literal anywhere, by itself; top is the name a top-level statement gives its own literal.
  const walk = (node, name = null) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'ObjectExpression') table(node, name);
    for (const [field, child] of Object.entries(node)) {
      if (field === 'loc' || !child || typeof child !== 'object') continue;
      for (const c of Array.isArray(child) ? child : [child]) walk(c, null);
    }
  };
  // What a call hands its literal on to: Object.freeze({ ... }) is still the table.
  const literal = (node) => (!node ? null : node.type === 'ObjectExpression' ? node
    : node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.callee.object.name === 'Object' && node.callee.property.name !== 'assign' ? literal(node.arguments[0]) : null);
  const top = (node, name) => {
    const l = literal(node);
    if (!l) { walk(node); return; }
    table(l, name);
    for (const p of l.properties) walk(p.value || p);
  };
  for (const st of ast.program.body) {
    const decl = st.type === 'ExportNamedDeclaration' && st.declaration ? st.declaration : st;
    if (decl.type === 'VariableDeclaration') for (const d of decl.declarations) { if (d.id.type === 'Identifier') top(d.init, d.id.name); else walk(d); }
    else if (st.type === 'ExportDefaultDeclaration') top(st.declaration, 'default');
    else if (st.type === 'ExpressionStatement' && st.expression.type === 'CallExpression' && st.expression.callee.type === 'MemberExpression' && st.expression.callee.object.name === 'Object' && st.expression.callee.property.name === 'assign' && st.expression.arguments[0] && st.expression.arguments[0].type === 'Identifier') {
      for (const a of st.expression.arguments.slice(1)) top(a, st.expression.arguments[0].name);
    } else walk(st);
  }
  return out;
}

// Without a parser: a table opens with `const NAME = {`, `export const NAME = {`, `export default {`
// or `Object.assign(NAME, {` at the start of a line, closes with `}` at the start of a line, and
// has one entry per line, two spaces in.
const OPEN = /^(?:export )?(?:(?:const|let|var) ([\w$]+) = |export (default) |Object\.assign\(([\w$]+), )\{\s*(?:\/\/.*)?$/;
const CLOSE = /^\}/;
const KEY = /^ {2}(?:'((?:[^'\\]|\\.)+)'|"((?:[^"\\]|\\.)+)"|([A-Za-z_$][\w$]*))\s*:/;
function layoutTables(source) {
  const named = new Map(), out = [];
  let table = null;
  source.split('\n').forEach((line, i) => {
    if (!table) {
      const m = OPEN.exec(line);
      if (!m) return;
      const name = m[1] || m[2] || m[3];
      table = named.get(name);
      if (!table) { table = { name, line: i + 1, keys: [] }; named.set(name, table); out.push(table); }
      return;
    }
    if (CLOSE.test(line)) { table = null; return; }
    const k = KEY.exec(line);
    if (k) table.keys.push({ key: (k[1] || k[2] || k[3]).replace(/\\(.)/g, '$1'), line: i + 1 });
  });
  return out;
}

// [{ table, key, line, first }] for each entry whose name was already written in its table.
export function repeatedKeys(source, babel = parser()) {
  const found = [];
  for (const t of tablesOf(source, babel)) {
    const seen = new Map();
    for (const { key, line } of t.keys) { if (seen.has(key)) found.push({ table: t.name || `the table at line ${t.line}`, key, line, first: seen.get(key) }); else seen.set(key, line); }
  }
  return found;
}
