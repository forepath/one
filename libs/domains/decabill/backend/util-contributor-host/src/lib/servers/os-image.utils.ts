import {
  OS_IMAGE_CONFIG_KEY,
  OS_IMAGE_BY_PROVIDER_KEY,
  OS_IMAGE_PROVIDER_REF_CONFIG_KEY,
  DEFAULT_OS_IMAGE_ID,
} from './constants/os-image.constants';
import type { OsImageCatalogEntry } from './os-image.types';
import {
  parseOsImageId,
  isValidOsImageId,
  normalizeOsImagePatterns,
  isOsImageCompatibleWithAll,
  sortOsImageIdsNewestFirst,
} from './os-image-pattern.utils';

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
