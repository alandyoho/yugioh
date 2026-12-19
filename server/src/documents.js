// Document write semantics matching what the app relied on from Firestore:
//  - set(data) replaces the document; set(data, { merge: true }) deep-merges into it
//  - update(fields) requires the document to exist; keys may be dotted paths ("hostBoard.hand")
//  - values may be the sentinels { __op: 'arrayUnion' | 'arrayRemove', values: [...] }
//    (union skips values already present; remove deletes every equal element), or
//    { __op: 'delete' } to remove a field, or { __op: 'serverTimestamp' } for the server's
//    clock in milliseconds (so devices with wrong clocks still agree)

export class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.status = 404;
  }
}

export class BadRequestError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isSentinel = (value) => isPlainObject(value) && typeof value.__op === 'string';

// Stable JSON so objects with the same content compare equal regardless of key order.
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function applySentinel(current, sentinel) {
  switch (sentinel.__op) {
    case 'arrayUnion': {
      const result = Array.isArray(current) ? [...current] : [];
      const seen = new Set(result.map(canonical));
      for (const value of sentinel.values || []) {
        const key = canonical(value);
        if (!seen.has(key)) {
          seen.add(key);
          result.push(value);
        }
      }
      return result;
    }
    case 'arrayRemove': {
      if (!Array.isArray(current)) return [];
      const remove = new Set((sentinel.values || []).map(canonical));
      return current.filter(item => !remove.has(canonical(item)));
    }
    case 'serverTimestamp':
      return Date.now();
    default:
      throw new BadRequestError(`Unknown field operation "${sentinel.__op}"`);
  }
}

// Resolves sentinels against the existing value and deep-copies plain data.
function resolveValue(current, value) {
  if (isSentinel(value)) return applySentinel(current, value);
  if (Array.isArray(value)) return value.map(v => resolveValue(undefined, v));
  if (isPlainObject(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (isSentinel(v) && v.__op === 'delete') continue;
      out[k] = resolveValue(isPlainObject(current) ? current[k] : undefined, v);
    }
    return out;
  }
  return value;
}

function deepMerge(target, source) {
  const out = isPlainObject(target) ? { ...target } : {};
  for (const [k, v] of Object.entries(source)) {
    if (isSentinel(v)) {
      if (v.__op === 'delete') delete out[k];
      else out[k] = applySentinel(out[k], v);
    } else if (isPlainObject(v)) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = resolveValue(undefined, v);
    }
  }
  return out;
}

export function applySet(existing, data, { merge = false } = {}) {
  if (!isPlainObject(data)) throw new BadRequestError('Document data must be an object');
  return merge ? deepMerge(existing, data) : resolveValue(undefined, data);
}

export function applyUpdate(existing, fields) {
  if (!existing) throw new NotFoundError('No document to update');
  if (!isPlainObject(fields)) throw new BadRequestError('Update fields must be an object');
  const doc = structuredClone(existing);
  for (const [fieldPath, value] of Object.entries(fields)) {
    const parts = fieldPath.split('.');
    if (parts.some(p => p === '' || p === '__proto__' || p === 'constructor' || p === 'prototype')) {
      throw new BadRequestError(`Invalid field path "${fieldPath}"`);
    }
    let parent = doc;
    for (const part of parts.slice(0, -1)) {
      if (!isPlainObject(parent[part])) parent[part] = {};
      parent = parent[part];
    }
    const leaf = parts[parts.length - 1];
    if (isSentinel(value) && value.__op === 'delete') delete parent[leaf];
    else parent[leaf] = resolveValue(parent[leaf], value);
  }
  return doc;
}

const COMPARATORS = {
  '==': (a, b) => canonical(a) === canonical(b),
  '!=': (a, b) => canonical(a) !== canonical(b),
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  'array-contains': (a, b) => Array.isArray(a) && a.some(item => canonical(item) === canonical(b)),
};

// Filters like Firestore: a document without the field never matches, and range
// comparisons only match values of the same type.
export function queryDocuments(docs, filters = [], limit) {
  for (const { op } of filters) {
    if (!COMPARATORS[op]) throw new BadRequestError(`Unsupported query operator "${op}"`);
  }
  let results = docs.filter(({ data }) => filters.every(({ field, op, value }) => {
    const actual = field.split('.').reduce((obj, key) => (obj == null ? undefined : obj[key]), data);
    if (actual === undefined) return false;
    if (['<', '<=', '>', '>='].includes(op) && typeof actual !== typeof value) return false;
    return COMPARATORS[op](actual, value);
  }));
  if (Number.isInteger(limit) && limit >= 0) results = results.slice(0, limit);
  return results;
}
