import type { OsImageDto } from '../../dto/os-image.dto';
import { buildOsImageId, formatOsImageLabel, parseOsImageId } from '../../utils/os-image.utils';

/** Subset of a DigitalOcean distribution image (`GET /v2/images?type=distribution`). */
export interface DigitalOceanApiImage {
  slug?: string | null;
  distribution?: string | null;
  name?: string | null;
  regions?: string[] | null;
  status?: string | null;
  public?: boolean | null;
  type?: string | null;
}

/** Ubuntu releases offered by DigitalOcean; used when the API cannot be reached. */
export const DIGITAL_OCEAN_OS_IMAGE_FALLBACK_IDS = ['ubuntu-26.04', 'ubuntu-24.04', 'ubuntu-22.04'] as const;

const VERSION_TOKEN = /^\d[\d.]*$/;

/** First whitespace-separated token that looks like a version (`26.04 (LTS) x64` → `26.04`). */
function versionFromImageName(name: string): string | undefined {
  const token = name
    .trim()
    .split(/\s+/)
    .find((part) => VERSION_TOKEN.test(part));

  return token?.replace(/\.+$/, '');
}

function canonicalIdForDigitalOceanImage(image: DigitalOceanApiImage): string | null {
  const distribution = image.distribution?.trim().toLowerCase().replace(/\s+/g, '-');
  const version = image.name ? versionFromImageName(image.name.slice(0, 200)) : undefined;

  if (!distribution || !version) {
    return null;
  }

  return buildOsImageId(distribution, version);
}

/** Maps DigitalOcean distribution images to the canonical catalog (first image per canonical id wins). */
export function mapDigitalOceanOsImages(images: readonly DigitalOceanApiImage[]): OsImageDto[] {
  const byId = new Map<string, OsImageDto>();

  for (const image of images) {
    const slug = image.slug?.trim();

    if (!slug || (image.status && image.status !== 'available') || image.public === false) {
      continue;
    }

    const id = canonicalIdForDigitalOceanImage(image);
    const parsed = id ? parseOsImageId(id) : null;

    if (!id || !parsed || byId.has(id)) {
      continue;
    }

    const regions = Array.isArray(image.regions)
      ? image.regions.filter((region): region is string => typeof region === 'string' && region.trim().length > 0)
      : [];

    byId.set(id, {
      id,
      providerImage: slug,
      distribution: parsed.distribution,
      version: parsed.version,
      label: `${image.distribution?.trim() || formatOsImageLabel(id)} ${image.name?.trim() ?? parsed.version}`.trim(),
      architectures: /x64$/i.test(slug) ? ['x86'] : [],
      ...(regions.length > 0 ? { regions } : {}),
    });
  }

  return [...byId.values()];
}

/** `ubuntu-26.04` → `ubuntu-26-04-x64` (DigitalOcean slug convention for distribution images). */
export function digitalOceanImageRefForCanonicalId(id: string): string {
  const parsed = parseOsImageId(id);

  if (!parsed) {
    return id;
  }

  return `${parsed.distribution}-${parsed.version.replace(/\./g, '-')}-x64`;
}

/** Static catalog used when the DigitalOcean API fails. */
export function buildDigitalOceanFallbackOsImages(): OsImageDto[] {
  return DIGITAL_OCEAN_OS_IMAGE_FALLBACK_IDS.map((id) => {
    const parsed = parseOsImageId(id) ?? { distribution: 'ubuntu', version: id.slice('ubuntu-'.length) };

    return {
      id,
      providerImage: digitalOceanImageRefForCanonicalId(id),
      distribution: parsed.distribution,
      version: parsed.version,
      label: formatOsImageLabel(id),
      architectures: ['x86'],
    };
  });
}
