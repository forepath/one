const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const TIME = /\d{4}-\d\d-\d\dT\d\d:\d\d[\d:.]*(?:Z|[+-]\d\d:\d\d)?/g;

/**
 * Takes out what differs in every run. Ids become numbers in the order in which they appear, so it still shows if a
 * list suddenly contains another entry twice.
 */
export function normalize(text) {
  const ids = new Map();

  return text
    .replace(ID, (id) => {
      const key = id.toLowerCase();

      if (!ids.has(key)) ids.set(key, `<id ${ids.size + 1}>`);

      return ids.get(key);
    })
    .replace(TIME, '<time>');
}

/** Keys in a fixed order, because their order has no meaning. */
export function toText(value) {
  const sort = (entry) => {
    if (Array.isArray(entry)) return entry.map(sort);
    if (entry === null || typeof entry !== 'object') return entry;

    return Object.fromEntries(
      Object.keys(entry)
        .sort()
        .map((key) => [key, sort(entry[key])]),
    );
  };

  return normalize(
    typeof value === 'string' ? value : JSON.stringify(sort(value), null, 2),
  );
}

/** Lines that are only in one of two recordings. Good enough to see what has changed. */
export function compareTexts(before, after) {
  const count = (lines) =>
    lines.reduce(
      (counts, line) => counts.set(line, (counts.get(line) ?? 0) + 1),
      new Map(),
    );
  const [old, current] = [before, after].map((text) => text.split('\n'));
  const only = (lines, others) => {
    const left = count(others);

    return lines.filter((line) => {
      const rest = left.get(line) ?? 0;

      left.set(line, rest - 1);

      return rest <= 0;
    });
  };

  return { removed: only(old, current), added: only(current, old) };
}

/** Compares two recordings, which are objects with one text per name. */
export function compareRecordings(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .sort()
    .flatMap((name) => {
      if (!(name in after)) return [{ name, state: 'missing' }];
      if (!(name in before)) return [{ name, state: 'new' }];
      if (before[name] === after[name]) return [];

      return [
        { name, state: 'changed', ...compareTexts(before[name], after[name]) },
      ];
    });
}
