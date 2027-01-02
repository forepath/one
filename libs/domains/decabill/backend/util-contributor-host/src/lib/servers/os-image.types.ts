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
