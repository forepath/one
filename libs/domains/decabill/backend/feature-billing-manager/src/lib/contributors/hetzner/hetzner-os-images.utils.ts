import type { OsImageDto } from '../../dto/os-image.dto';
import { buildOsImageId, formatOsImageLabel, isValidOsImageId, parseOsImageId } from '../../utils/os-image.utils';

/** Subset of a Hetzner Cloud system image (`GET /v1/images?type=system`). */
export interface HetznerApiImage {
  name?: string | null;
  description?: string | null;
  os_flavor?: string | null;
  os_version?: string | null;
  architecture?: string | null;
  deprecated?: string | null;
  status?: string | null;
  type?: string | null;
}

/** Ubuntu releases that exist on Hetzner for both architectures; used when the API cannot be reached. */
export const HETZNER_OS_IMAGE_FALLBACK_IDS = ['ubuntu-26.04', 'ubuntu-24.04', 'ubuntu-22.04'] as const;

function canonicalIdForHetznerImage(image: HetznerApiImage): string | null {
  if (isValidOsImageId(image.name)) {
    return image.name.trim().toLowerCase();
  }

  if (image.os_flavor && image.os_version) {
    return buildOsImageId(image.os_flavor, image.os_version);
  }

  return null;
}

/** Maps Hetzner system images to the canonical catalog (one entry per canonical id, architectures merged). */
export function mapHetznerOsImages(images: readonly HetznerApiImage[]): OsImageDto[] {
  const byId = new Map<string, OsImageDto>();

  for (const image of images) {
    if ((image.type && image.type !== 'system') || (image.status && image.status !== 'available')) {
      continue;
    }

    const id = canonicalIdForHetznerImage(image);
    const providerImage = image.name?.trim();
    const parsed = id ? parseOsImageId(id) : null;

    if (!id || !providerImage || !parsed) {
      continue;
    }

    const architecture = image.architecture?.trim().toLowerCase();
    const existing = byId.get(id);

    if (existing) {
      if (architecture && !existing.architectures.includes(architecture)) {
        existing.architectures.push(architecture);
      }

      // Deprecated only when every architecture variant is deprecated.
      existing.deprecated = existing.deprecated === true && Boolean(image.deprecated);
      continue;
    }

    byId.set(id, {
      id,
      providerImage,
      distribution: parsed.distribution,
      version: parsed.version,
      label: image.description?.trim() || formatOsImageLabel(id),
      architectures: architecture ? [architecture] : [],
      deprecated: Boolean(image.deprecated),
    });
  }

  return [...byId.values()];
}

/** Static catalog used when the Hetzner API fails. */
export function buildHetznerFallbackOsImages(): OsImageDto[] {
  return HETZNER_OS_IMAGE_FALLBACK_IDS.map((id) => {
    const parsed = parseOsImageId(id) ?? { distribution: 'ubuntu', version: id.slice('ubuntu-'.length) };

    return {
      id,
      providerImage: id,
      distribution: parsed.distribution,
      version: parsed.version,
      label: formatOsImageLabel(id),
      architectures: ['x86', 'arm'],
    };
  });
}

/** Hetzner image names equal the canonical ids for system images. */
export function hetznerImageRefForCanonicalId(id: string): string {
  return id.trim().toLowerCase();
}
