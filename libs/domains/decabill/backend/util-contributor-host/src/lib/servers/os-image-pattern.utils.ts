import {
  DEFAULT_OS_IMAGE_DISTRIBUTION,
  MAX_OS_IMAGE_PATTERNS,
  MAX_OS_IMAGE_PATTERN_LENGTH,
} from './constants/os-image.constants';
import type { OsImageComparator, ParsedOsImageId } from './os-image.types';

const DISTRIBUTION_SOURCE = '[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)*';
const VERSION_SOURCE = '\\d+(?:\\.\\d+)*';
const OS_IMAGE_ID_PATTERN = new RegExp(`^(${DISTRIBUTION_SOURCE})-(${VERSION_SOURCE})$`);
const COMPARATOR_PATTERN = new RegExp(`^(${DISTRIBUTION_SOURCE})(>=|<=|>|<|=)(${VERSION_SOURCE})$`);
const GLOB_PATTERN = /^[a-z0-9.*?-]+$/;

export function parseOsImageId(id: unknown): ParsedOsImageId | null {
  if (typeof id !== 'string' || id.length > MAX_OS_IMAGE_PATTERN_LENGTH * 2) {
    return null;
  }

  const match = OS_IMAGE_ID_PATTERN.exec(id.trim().toLowerCase());

  return match ? { distribution: match[1], version: match[2] } : null;
}

export function isValidOsImageId(id: unknown): id is string {
  return parseOsImageId(id) !== null;
}

export function buildOsImageId(distribution: string, version: string): string | null {
  const id = `${distribution.trim().toLowerCase()}-${version.trim()}`;

  return isValidOsImageId(id) ? id : null;
}

/** Numeric per-segment comparison: `22.04` < `24.04` < `26.04`, `9` < `12`. */
export function compareOsImageVersions(a: string, b: string): number {
  const left = a.split('.').map((part) => Number(part));
  const right = b.split('.').map((part) => Number(part));
  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);

    if (difference !== 0) {
      return difference < 0 ? -1 : 1;
    }
  }

  return 0;
}

/** Returns an error message for an invalid compatibility entry, or null when it is valid. */
export function validateOsImagePattern(pattern: unknown): string | null {
  if (typeof pattern !== 'string') {
    return 'OS image compatibility entries must be strings';
  }

  const value = pattern.trim().toLowerCase();

  if (!value) {
    return 'OS image compatibility entries must not be empty';
  }

  if (value.length > MAX_OS_IMAGE_PATTERN_LENGTH) {
    return `OS image compatibility entry "${value.slice(0, MAX_OS_IMAGE_PATTERN_LENGTH)}…" is too long`;
  }

  if (COMPARATOR_PATTERN.test(value) || GLOB_PATTERN.test(value)) {
    return null;
  }

  return `Invalid OS image compatibility entry "${value}": use an image id (ubuntu-26.04), a glob (ubuntu-*) or a version comparison (ubuntu>=24.04)`;
}

/** Trims, lower-cases and deduplicates entries; invalid entries are dropped (use validate for errors). */
export function normalizeOsImagePatterns(values: unknown): string[] {
  if (!Array.isArray(values)) {
    return [];
  }

  const seen = new Set<string>();
  const out: string[] = [];

  for (const value of values) {
    if (validateOsImagePattern(value) !== null) {
      continue;
    }

    const normalized = (value as string).trim().toLowerCase();

    if (!seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }

  return out.slice(0, MAX_OS_IMAGE_PATTERNS);
}

/** Returns the first validation error of a compatibility list, or null when every entry is valid. */
export function validateOsImagePatterns(values: unknown): string | null {
  if (values === undefined || values === null) {
    return null;
  }

  if (!Array.isArray(values)) {
    return 'compatibleOsImages must be an array';
  }

  if (values.length > MAX_OS_IMAGE_PATTERNS) {
    return `compatibleOsImages must not have more than ${MAX_OS_IMAGE_PATTERNS} entries`;
  }

  for (const value of values) {
    const error = validateOsImagePattern(value);

    if (error) {
      return error;
    }
  }

  return null;
}

function globMatches(value: string, glob: string): boolean {
  // Iterative wildcard matching (no regular expressions built from user input, linear backtracking).
  let valueIndex = 0;
  let globIndex = 0;
  let starIndex = -1;
  let matchIndex = 0;

  while (valueIndex < value.length) {
    const globChar = glob[globIndex];

    if (globChar === '?' || (globChar !== undefined && globChar !== '*' && globChar === value[valueIndex])) {
      valueIndex++;
      globIndex++;
    } else if (globChar === '*') {
      starIndex = globIndex++;
      matchIndex = valueIndex;
    } else if (starIndex !== -1) {
      globIndex = starIndex + 1;
      valueIndex = ++matchIndex;
    } else {
      return false;
    }
  }

  while (glob[globIndex] === '*') {
    globIndex++;
  }

  return globIndex === glob.length;
}

/** True when a canonical image id matches one compatibility entry (exact id, glob or version comparator). */
export function matchesOsImagePattern(imageId: string, pattern: string): boolean {
  const id = imageId.trim().toLowerCase();
  const value = pattern.trim().toLowerCase();

  if (!id || !value) {
    return false;
  }

  const comparator = COMPARATOR_PATTERN.exec(value);

  if (comparator) {
    const parsed = parseOsImageId(id);

    if (!parsed || parsed.distribution !== comparator[1]) {
      return false;
    }

    const comparison = compareOsImageVersions(parsed.version, comparator[3]);

    switch (comparator[2] as OsImageComparator) {
      case '>=':
        return comparison >= 0;
      case '<=':
        return comparison <= 0;
      case '>':
        return comparison > 0;
      case '<':
        return comparison < 0;
      default:
        return comparison === 0;
    }
  }

  if (!GLOB_PATTERN.test(value)) {
    return false;
  }

  return globMatches(id, value);
}

/** Empty or missing compatibility list = compatible with every image. */
export function isOsImageCompatible(imageId: string, patterns: readonly string[] | null | undefined): boolean {
  if (!patterns || patterns.length === 0) {
    return true;
  }

  return patterns.some((pattern) => matchesOsImagePattern(imageId, pattern));
}

/** True when the image satisfies every compatibility list (each list: empty = any). */
export function isOsImageCompatibleWithAll(
  imageId: string,
  compatibilityLists: ReadonlyArray<readonly string[] | null | undefined>,
): boolean {
  return compatibilityLists.every((patterns) => isOsImageCompatible(imageId, patterns));
}

/** Sorts ids newest first within a distribution; distributions alphabetically with the default first. */
export function sortOsImageIdsNewestFirst(ids: readonly string[]): string[] {
  return [...ids].sort((a, b) => {
    const left = parseOsImageId(a);
    const right = parseOsImageId(b);

    if (!left || !right) {
      return a.localeCompare(b);
    }

    if (left.distribution !== right.distribution) {
      if (left.distribution === DEFAULT_OS_IMAGE_DISTRIBUTION) return -1;

      if (right.distribution === DEFAULT_OS_IMAGE_DISTRIBUTION) return 1;

      return left.distribution.localeCompare(right.distribution);
    }

    return compareOsImageVersions(right.version, left.version);
  });
}
