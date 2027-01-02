/**
 * Operating system image a provider offers, keyed by a provider-neutral canonical id.
 * Served by GET /service-types/providers/:providerId/os-images.
 */
export class OsImageDto {
  /** Canonical id `<distribution>-<version>` (e.g. ubuntu-26.04). Stored on plans, scripts, addons and snapshots. */
  id!: string;
  /** Provider image reference used on server creation (Hetzner image name, DigitalOcean slug). */
  providerImage!: string;
  /** Lower-case distribution (e.g. ubuntu). */
  distribution!: string;
  /** Distribution version (e.g. 26.04). */
  version!: string;
  /** Human-readable label (e.g. Ubuntu 26.04). */
  label!: string;
  /** CPU architectures the image exists for (x86, arm). Empty when unknown. */
  architectures!: string[];
  /** Regions the image is available in; omitted when available everywhere. */
  regions?: string[];
  /** True when the provider marks the image deprecated (never offered for new orders). */
  deprecated?: boolean;
}
