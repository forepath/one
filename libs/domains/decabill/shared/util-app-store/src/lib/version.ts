/**
 * Semantic versions (`MAJOR.MINOR.PATCH[-prerelease]`) and ranges (space-separated comparators, all must match):
 * `>=1.2.0`, `<2.0.0`, `=1.0.0`, `^1.2.0`, `~1.2.0`, `1.x`, `*`. Small and dependency-free; build metadata is not
 * supported (template versions are plain).
 */

export interface SemVer {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

const VERSION_PATTERN =
  /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

export function isSemVer(value: string): boolean {
  return value.length <= 64 && VERSION_PATTERN.test(value);
}

export function parseSemVer(value: string): SemVer | null {
  if (value.length > 64) return null;

  const match = VERSION_PATTERN.exec(value.trim());

  if (!match) return null;

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.') : [],
  };
}

function compareIdentifiers(a: string, b: string): number {
  const numA = /^\d+$/.test(a);
  const numB = /^\d+$/.test(b);

  if (numA && numB) return Number(a) - Number(b);

  if (numA) return -1;

  if (numB) return 1;

  return a < b ? -1 : a > b ? 1 : 0;
}

/** Negative when `a < b`, 0 when equal, positive when `a > b` (invalid versions sort first). */
export function compareSemVer(a: string, b: string): number {
  const left = parseSemVer(a);
  const right = parseSemVer(b);

  if (!left || !right) return left ? 1 : right ? -1 : 0;

  for (const key of ['major', 'minor', 'patch'] as const) {
    if (left[key] !== right[key]) return left[key] - right[key];
  }

  if (left.prerelease.length === 0 || right.prerelease.length === 0) {
    return right.prerelease.length - left.prerelease.length;
  }

  for (let index = 0; index < Math.max(left.prerelease.length, right.prerelease.length); index += 1) {
    const x = left.prerelease[index];
    const y = right.prerelease[index];

    if (x === undefined) return -1;

    if (y === undefined) return 1;

    const diff = compareIdentifiers(x, y);

    if (diff !== 0) return diff;
  }

  return 0;
}

type Comparator = { op: '>=' | '<=' | '>' | '<' | '='; version: string };

const COMPARATOR_PATTERN = /^(>=|<=|>|<|=|\^|~)?(\d+|x|\*)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?(-[0-9A-Za-z.-]+)?$/;

function expand(token: string): Comparator[] | null {
  if (token === '*' || token === 'x') return [];

  const match = COMPARATOR_PATTERN.exec(token);

  if (!match) return null;

  const [, op = '', majorRaw, minorRaw, patchRaw, pre = ''] = match;
  const wild = (part: string | undefined) => part === undefined || part === 'x' || part === '*';
  const major = Number(majorRaw);

  if (wild(majorRaw)) return [];

  if (wild(minorRaw)) {
    return op === '' || op === '^' || op === '~' || op === '='
      ? [
          { op: '>=', version: `${major}.0.0` },
          { op: '<', version: `${major + 1}.0.0` },
        ]
      : null;
  }

  const minor = Number(minorRaw);

  if (wild(patchRaw)) {
    if (op === '^' && major > 0) {
      return [
        { op: '>=', version: `${major}.${minor}.0` },
        { op: '<', version: `${major + 1}.0.0` },
      ];
    }

    return op === '' || op === '~' || op === '=' || op === '^'
      ? [
          { op: '>=', version: `${major}.${minor}.0` },
          { op: '<', version: `${major}.${minor + 1}.0` },
        ]
      : null;
  }

  const version = `${major}.${minor}.${Number(patchRaw)}${pre}`;

  if (!isSemVer(version)) return null;

  switch (op) {
    case '^':
      return [
        { op: '>=', version },
        {
          op: '<',
          version: major > 0 ? `${major + 1}.0.0` : minor > 0 ? `0.${minor + 1}.0` : `0.0.${Number(patchRaw) + 1}`,
        },
      ];
    case '~':
      return [
        { op: '>=', version },
        { op: '<', version: `${major}.${minor + 1}.0` },
      ];
    case '':
      return [{ op: '=', version }];
    default:
      return [{ op: op as Comparator['op'], version }];
  }
}

/** Parsed range (null when malformed). Empty list: any version. */
export function parseRange(range: string): Comparator[] | null {
  const tokens = range.trim().split(/\s+/).filter(Boolean);

  if (range.length > 128 || tokens.length > 8) return null;

  const comparators: Comparator[] = [];

  for (const token of tokens) {
    const expanded = expand(token);

    if (!expanded) return null;

    comparators.push(...expanded);
  }

  return comparators;
}

export function isValidRange(range: string): boolean {
  return parseRange(range) !== null;
}

/** Whether `version` satisfies `range` (malformed input never matches). */
export function satisfiesRange(version: string, range: string): boolean {
  const comparators = parseRange(range);

  if (!comparators || !isSemVer(version)) return false;

  return comparators.every(({ op, version: bound }) => {
    const diff = compareSemVer(version, bound);

    switch (op) {
      case '>=':
        return diff >= 0;
      case '<=':
        return diff <= 0;
      case '>':
        return diff > 0;
      case '<':
        return diff < 0;
      case '=':
        return diff === 0;
    }
  });
}
