/**
 * Operating system images for provisioned servers.
 *
 * Images are identified by a provider-neutral canonical id `<distribution>-<version>` (e.g. `ubuntu-26.04`,
 * `debian-12`). Each provider maps a canonical id to its own image reference (Hetzner `ubuntu-26.04`, DigitalOcean
 * `ubuntu-26-04-x64`). Plans, scripts, addons and subscription snapshots only store canonical ids.
 *
 * Compatibility lists (scripts, integrated stacks, addons) hold exact ids or patterns:
 * - glob: `ubuntu-*`, `ubuntu-2?.04` (`*` any run of characters, `?` one character)
 * - version comparator: `ubuntu>=24.04`, `debian>12`, `ubuntu<26.04`, `ubuntu=24.04`
 * An empty list means compatible with every image.
 */

/** Plan default image (provider-neutral canonical id) on providerConfigDefaults. */
export const OS_IMAGE_CONFIG_KEY = 'osImage';

/** Admin-only map on providerConfigDefaults: provider id → default canonical image id. */
export const OS_IMAGE_BY_PROVIDER_KEY = 'osImageByProvider';

/** Provider-specific image reference stored in the subscription item config snapshot (e.g. `ubuntu-26-04-x64`). */
export const OS_IMAGE_PROVIDER_REF_CONFIG_KEY = 'osImageProviderRef';

/** Image used when a provider offers no catalog or nothing else applies. */
export const DEFAULT_OS_IMAGE_ID = 'ubuntu-26.04';

/** Preferred distribution when the newest image has to be picked across distributions. */
export const DEFAULT_OS_IMAGE_DISTRIBUTION = 'ubuntu';

/**
 * Compatibility of the built-in provisioning (bare server, first-party integrated stacks, Container Manager Docker
 * setup): Ubuntu and Debian (apt) and the Enterprise Linux family Rocky Linux, AlmaLinux and CentOS Stream (dnf, Docker
 * CE repository). Keep the backend and console copies in sync.
 */
export const BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES: readonly string[] = [
  'ubuntu>=22.04',
  'debian>=12',
  'rocky>=9',
  'alma>=9',
  'centos-stream>=9',
];

/** Limits for admin-entered compatibility lists. */
export const MAX_OS_IMAGE_PATTERNS = 32;
export const MAX_OS_IMAGE_PATTERN_LENGTH = 64;

const DISTRIBUTION_SOURCE = '[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)*';
const VERSION_SOURCE = '\\d+(?:\\.\\d+)*';
const OS_IMAGE_ID_PATTERN = new RegExp(`^(${DISTRIBUTION_SOURCE})-(${VERSION_SOURCE})$`);
const COMPARATOR_PATTERN = new RegExp(`^(${DISTRIBUTION_SOURCE})(>=|<=|>|<|=)(${VERSION_SOURCE})$`);
const GLOB_PATTERN = /^[a-z0-9.*?-]+$/;

export type OsImageComparator = '>=' | '<=' | '>' | '<' | '=';

export interface ParsedOsImageId {
  distribution: string;
  version: string;
}

/** One image a provider offers, keyed by canonical id. */
export interface OsImageCatalogEntry {
  /** Canonical id, e.g. `ubuntu-26.04`. */
  id: string;
  /** Provider image reference sent on server creation (Hetzner image name, DigitalOcean slug). */
  providerImage: string;
  /** Lower-case distribution, e.g. `ubuntu`. */
  distribution: string;
  /** Version, e.g. `26.04`. */
  version: string;
  /** Human-readable label, e.g. `Ubuntu 26.04`. */
  label: string;
  /** CPU architectures the image exists for (`x86`, `arm`). Empty when unknown. */
  architectures: string[];
  /** Regions the image is available in. Omitted when available everywhere. */
  regions?: string[];
  /** True when the provider marks the image deprecated. */
  deprecated?: boolean;
}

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

/**
 * Picks the image to preselect: the preferred id when selectable; otherwise the newest image of the preferred
 * distribution; otherwise the newest image of the default distribution; otherwise the newest of any distribution.
 */
export function pickPreferredOsImage(
  candidates: readonly string[],
  preferred: string | null | undefined,
): string | null {
  if (candidates.length === 0) {
    return null;
  }

  const normalizedPreferred = preferred?.trim().toLowerCase() ?? '';

  if (normalizedPreferred && candidates.includes(normalizedPreferred)) {
    return normalizedPreferred;
  }

  const sorted = sortOsImageIdsNewestFirst(candidates);
  const preferredDistribution = parseOsImageId(normalizedPreferred)?.distribution;

  if (preferredDistribution) {
    const sameDistribution = sorted.find((id) => parseOsImageId(id)?.distribution === preferredDistribution);

    if (sameDistribution) {
      return sameDistribution;
    }
  }

  return sorted[0] ?? null;
}

/** Deduplicated canonical ids, invalid entries dropped, order preserved. */
export function normalizeAllowedOsImages(values: unknown): string[] {
  if (!Array.isArray(values)) {
    return [];
  }

  const seen = new Set<string>();
  const out: string[] = [];

  for (const value of values) {
    if (!isValidOsImageId(value)) {
      continue;
    }

    const id = value.trim().toLowerCase();

    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }

  return out;
}

/** Normalize provider → default image map: valid canonical ids only. */
export function normalizeOsImageByProvider(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  // Client keys never reach an object's prototype: only provider-id shaped keys are kept, and the result is built
  // from entries (defined, never assigned through a setter).
  const entries: Array<[string, string]> = [];

  for (const [providerId, imageId] of Object.entries(value as Record<string, unknown>)) {
    const provider = providerId.trim();

    if (!isSafeProviderKey(provider) || !isValidOsImageId(imageId)) {
      continue;
    }

    entries.push([provider, imageId.trim().toLowerCase()]);
  }

  return Object.fromEntries(entries);
}

const UNSAFE_OBJECT_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
const PROVIDER_KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{0,99}$/i;

/** Provider ids as object keys: id-shaped and never a prototype-related name. */
function isSafeProviderKey(key: string): boolean {
  return PROVIDER_KEY_PATTERN.test(key) && !UNSAFE_OBJECT_KEYS.has(key);
}

/** Default image for a provider: osImageByProvider[provider] then top-level osImage. */
export function resolveDefaultOsImageForProvider(
  providerConfigDefaults: Record<string, unknown> | null | undefined,
  providerId: string | null | undefined,
): string | null {
  const defaults = providerConfigDefaults ?? {};
  const provider = typeof providerId === 'string' ? providerId.trim() : '';
  const byProvider = normalizeOsImageByProvider(defaults[OS_IMAGE_BY_PROVIDER_KEY]);

  if (provider && byProvider[provider]) {
    return byProvider[provider];
  }

  const value = defaults[OS_IMAGE_CONFIG_KEY];

  return isValidOsImageId(value) ? value.trim().toLowerCase() : null;
}

/** Shallow copy of requestedConfig without OS image keys (customer selection disabled). */
export function stripOsImageFromRequestedConfig(
  requestedConfig: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(requestedConfig ?? {}) };

  delete out[OS_IMAGE_CONFIG_KEY];
  delete out[OS_IMAGE_PROVIDER_REF_CONFIG_KEY];

  return out;
}

/** Removes admin-only and server-resolved image keys from a merged config before resolution. */
export function stripOsImageInternalKeysFromConfig(config: Record<string, unknown>): void {
  delete config[OS_IMAGE_BY_PROVIDER_KEY];
  delete config[OS_IMAGE_PROVIDER_REF_CONFIG_KEY];
}

/** Reads the customer's requested image (normalized) or null. */
export function readRequestedOsImage(requestedConfig: Record<string, unknown> | undefined): string | null {
  const value = requestedConfig?.[OS_IMAGE_CONFIG_KEY];

  return isValidOsImageId(value) ? value.trim().toLowerCase() : null;
}

/** Catalog entries usable for a server type architecture and region (deprecated images excluded). */
export function filterOsImageCatalog(
  catalog: readonly OsImageCatalogEntry[],
  options: { architecture?: string | null; region?: string | null } = {},
): OsImageCatalogEntry[] {
  const architecture = options.architecture?.trim().toLowerCase();
  const region = options.region?.trim().toLowerCase();

  return catalog.filter((entry) => {
    if (entry.deprecated) {
      return false;
    }

    if (architecture && entry.architectures.length > 0 && !entry.architectures.includes(architecture)) {
      return false;
    }

    if (region && entry.regions && entry.regions.length > 0 && !entry.regions.includes(region)) {
      return false;
    }

    return true;
  });
}

export interface ResolveSelectableOsImagesParams {
  /** Canonical ids the provider offers (already filtered by architecture/region). */
  catalogIds: readonly string[];
  /** Plan allow-list; empty = every catalog image. Ignored when `restrictToAllowed` is false. */
  allowedOsImages: readonly string[];
  /** Whether the plan allow-list applies (customer selection enabled). */
  restrictToAllowed: boolean;
  /** Compatibility lists of the provisioning option and every selected addon (each: empty = any). */
  compatibilityLists: ReadonlyArray<readonly string[] | null | undefined>;
}

/** Intersection of catalog, plan allow-list and every compatibility list, newest first. */
export function resolveSelectableOsImages(params: ResolveSelectableOsImagesParams): string[] {
  const allowed = params.restrictToAllowed ? new Set(normalizeAllowedOsImages(params.allowedOsImages)) : null;
  const ids = params.catalogIds.filter(
    (id) =>
      (!allowed || allowed.size === 0 || allowed.has(id)) && isOsImageCompatibleWithAll(id, params.compatibilityLists),
  );

  return sortOsImageIdsNewestFirst([...new Set(ids)]);
}

/** `Ubuntu 26.04` from `ubuntu-26.04` (fallback label when a catalog has none). */
export function formatOsImageLabel(id: string): string {
  const parsed = parseOsImageId(id);

  if (!parsed) {
    return id;
  }

  const distribution = parsed.distribution
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

  return `${distribution} ${parsed.version}`;
}

const PROVIDER_IMAGE_REF_PATTERN = /^[a-z0-9][a-z0-9._-]{0,99}$/;

/**
 * Provider image reference to provision: the stored catalog reference when well-formed, else the provider's mapping
 * of the canonical id, else the provider default. Never forwards free-form strings to the provider API.
 */
export function resolveProvisioningImageRef(
  config: { osImage?: unknown; osImageProviderRef?: unknown },
  mapCanonicalId: (canonicalId: string) => string,
  fallbackRef: string,
): string {
  const ref = typeof config.osImageProviderRef === 'string' ? config.osImageProviderRef.trim().toLowerCase() : '';

  if (ref && PROVIDER_IMAGE_REF_PATTERN.test(ref)) {
    return ref;
  }

  if (isValidOsImageId(config.osImage)) {
    const mapped = mapCanonicalId(config.osImage.trim().toLowerCase());

    if (PROVIDER_IMAGE_REF_PATTERN.test(mapped)) {
      return mapped;
    }
  }

  return fallbackRef;
}

/**
 * Validates and normalizes the OS image keys of plan providerConfigDefaults (`osImage`, `osImageByProvider`).
 * Returns an error message for malformed admin input, else a copy with normalized (or removed empty) keys.
 */
export function normalizeOsImageProviderConfigDefaults(
  defaults: Record<string, unknown>,
): { error: string } | { defaults: Record<string, unknown> } {
  const out: Record<string, unknown> = { ...defaults };
  const rawDefault = out[OS_IMAGE_CONFIG_KEY];

  if (rawDefault === undefined || rawDefault === null || rawDefault === '') {
    delete out[OS_IMAGE_CONFIG_KEY];
  } else if (!isValidOsImageId(rawDefault)) {
    return { error: `providerConfigDefaults.osImage "${String(rawDefault)}" is not a valid OS image id` };
  } else {
    out[OS_IMAGE_CONFIG_KEY] = rawDefault.trim().toLowerCase();
  }

  const rawByProvider = out[OS_IMAGE_BY_PROVIDER_KEY];

  if (rawByProvider === undefined || rawByProvider === null) {
    delete out[OS_IMAGE_BY_PROVIDER_KEY];
  } else {
    if (typeof rawByProvider !== 'object' || Array.isArray(rawByProvider)) {
      return { error: 'providerConfigDefaults.osImageByProvider must be an object' };
    }

    for (const [provider, imageId] of Object.entries(rawByProvider as Record<string, unknown>)) {
      if (imageId !== '' && imageId != null && !isValidOsImageId(imageId)) {
        return { error: `osImageByProvider.${provider} "${String(imageId)}" is not a valid OS image id` };
      }
    }

    const normalized = normalizeOsImageByProvider(rawByProvider);

    if (Object.keys(normalized).length > 0) {
      out[OS_IMAGE_BY_PROVIDER_KEY] = normalized;
    } else {
      delete out[OS_IMAGE_BY_PROVIDER_KEY];
    }
  }

  // Server-resolved key never comes from plan defaults.
  delete out[OS_IMAGE_PROVIDER_REF_CONFIG_KEY];

  return { defaults: out };
}

/** Returns an error for allow-list entries that are not canonical image ids, else null. */
export function validateAllowedOsImages(values: unknown): string | null {
  if (values === undefined || values === null) {
    return null;
  }

  if (!Array.isArray(values)) {
    return 'allowedOsImages must be an array';
  }

  const invalid = values.find((value) => !isValidOsImageId(value));

  return invalid === undefined ? null : `allowedOsImages entry "${String(invalid)}" is not a valid OS image id`;
}

/** Order-insensitive comparison of allow-lists (change detection for notifications). */
export function allowedOsImagesEqual(a: readonly string[], b: readonly string[]): boolean {
  const left = [...new Set(a)].sort();
  const right = [...new Set(b)].sort();

  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * Image keys for `provision()` from an item's effective config. Items ordered before OS image selection (or by a
 * client that never resolved one) get the default image. Empty for providers without OS image support.
 */
export function resolveProvisioningOsImageConfig(
  effectiveConfig: Record<string, unknown>,
  providerSupportsOsImages: boolean,
): { osImage?: string; osImageProviderRef?: string } {
  if (!providerSupportsOsImages) {
    return {};
  }

  const osImage = isValidOsImageId(effectiveConfig[OS_IMAGE_CONFIG_KEY])
    ? (effectiveConfig[OS_IMAGE_CONFIG_KEY] as string).trim().toLowerCase()
    : DEFAULT_OS_IMAGE_ID;
  const ref = effectiveConfig[OS_IMAGE_PROVIDER_REF_CONFIG_KEY];
  // A stored reference only belongs to the stored image; a defaulted image is mapped by the provider.
  const keepRef = typeof ref === 'string' && ref.trim() !== '' && osImage === effectiveConfig[OS_IMAGE_CONFIG_KEY];

  return { osImage, ...(keepRef ? { osImageProviderRef: ref.trim() } : {}) };
}

/** Order-insensitive comparison of compatibility lists (after normalization). */
export function sameOsImagePatterns(a: readonly string[], b: readonly string[]): boolean {
  return allowedOsImagesEqual(normalizeOsImagePatterns([...a]), normalizeOsImagePatterns([...b]));
}
