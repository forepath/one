import {
  buildOsImageId,
  formatOsImageLabel,
  type OsImageDto,
  parseOsImageId,
} from '@forepath/decabill/backend/util-contributor-host';
import type { CloudOsImage, CloudProvider } from '@forepath/shared/backend/util-cloud-providers';

/** Images of a cloud under the ids that all providers share. The first one of every id counts. */
export function toOsImageCatalog(images: readonly CloudOsImage[]): OsImageDto[] {
  const byId = new Map<string, OsImageDto>();

  for (const { ref, ...image } of images) {
    const id = buildOsImageId(image.distribution, image.version);

    if (id && !byId.has(id)) byId.set(id, { ...image, id, providerImage: ref });
  }

  return [...byId.values()];
}

/** What to offer while the cloud cannot be asked. Its client accepts these ids as images. */
export function buildFallbackOsImages(fallback: CloudProvider['fallbackImages']): OsImageDto[] {
  return (fallback?.ids ?? []).flatMap((id) => {
    const parsed = parseOsImageId(id);

    return parsed
      ? [
          {
            ...parsed,
            id,
            providerImage: id,
            label: formatOsImageLabel(id),
            architectures: [...(fallback?.architectures ?? [])],
          },
        ]
      : [];
  });
}
