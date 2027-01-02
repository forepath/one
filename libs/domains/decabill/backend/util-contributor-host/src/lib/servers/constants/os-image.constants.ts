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

/** Key of the choice to set up nothing but the operating system. Stored in plans and services. */
export const NO_PROVISIONING_OPTION_KEY = 'none';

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
