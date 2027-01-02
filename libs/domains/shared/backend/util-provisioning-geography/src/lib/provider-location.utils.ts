import { getProviderLocationFallbackLabels } from './provider-location-fallbacks';
import type { ProviderLocationDto } from './provider-location.types';

export type ProviderLocationCatalog = Map<string, ProviderLocationDto>;

export function providerLocationCatalogFromList(locations: ProviderLocationDto[]): ProviderLocationCatalog {
  const catalog = new Map<string, ProviderLocationDto>();

  for (const location of locations) {
    const id = location.id?.trim();

    if (id) {
      catalog.set(id, location);
    }
  }

  return catalog;
}

/**
 * Merges API locations with static fallback entries so UIs still work when the API is partial or unavailable.
 */
export function buildProviderLocationCatalog(
  providerId: string,
  apiLocations: ProviderLocationDto[] | null,
): ProviderLocationDto[] {
  const catalog = providerLocationCatalogFromList(apiLocations ?? []);
  const fallbacks = getProviderLocationFallbackLabels(providerId);

  for (const [id, label] of Object.entries(fallbacks)) {
    if (!catalog.has(id)) {
      catalog.set(id, { id, name: label });
    }
  }

  return [...catalog.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Resolves a human-readable label for a geography slug.
 * Fallback chain: catalog/API entry → static provider map → technical slug.
 */
export function resolveProviderLocationLabel(
  providerId: string,
  slug: string,
  catalog?: ProviderLocationDto[] | ProviderLocationCatalog,
): string {
  const normalizedSlug = slug?.trim();

  if (!normalizedSlug) {
    return '';
  }

  if (catalog) {
    const fromCatalog =
      catalog instanceof Map ? catalog.get(normalizedSlug) : catalog.find((item) => item.id === normalizedSlug);

    if (fromCatalog?.name?.trim()) {
      return fromCatalog.name.trim();
    }
  }

  const fallback = getProviderLocationFallbackLabels(providerId)[normalizedSlug];

  if (fallback?.trim()) {
    return fallback.trim();
  }

  return normalizedSlug;
}
