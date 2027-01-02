import type { CloudOsImage } from '@forepath/shared/backend/util-cloud-providers';

import { DIGITAL_OCEAN_DISTRIBUTIONS, DIGITAL_OCEAN_IMAGE_PREFIXES } from '../constants/digital-ocean.constants';
import type { DigitalOceanImage } from '../types/digital-ocean.types';

/** For example `ubuntu-24-04-x64` or `centos-stream-9-x64`. */
const IMAGE_SLUG = /^([a-z]+(?:-[a-z]+)*)-(\d+(?:-\d+)*)-x64$/;
const IMAGE_ID = /^([a-z]+(?:-[a-z]+)*)-(\d+(?:\.\d+)*)$/;
const VERSION = /^\d[\d.]*$/;
const MAX_TEXT_LENGTH = 200;

/** The first image of every distribution and version. */
export function toOsImages(images: readonly DigitalOceanImage[]): CloudOsImage[] {
  const byId = new Map<string, CloudOsImage>();

  for (const image of images) {
    const ref = image.slug?.trim();
    const release = toRelease(image);

    if (!ref || !release || (image.status && image.status !== 'available') || image.public === false) continue;

    const id = `${release.distribution}-${release.version}`;
    const regions = (image.regions ?? []).filter((region) => typeof region === 'string' && region.trim());

    if (byId.has(id)) continue;

    byId.set(id, {
      ...release,
      ref,
      label: `${image.distribution?.trim() || id} ${image.name?.trim() ?? release.version}`,
      architectures: /x64$/i.test(ref) ? ['x86'] : [],
      ...(regions.length ? { regions } : {}),
    });
  }

  return [...byId.values()];
}

/** `ubuntu-26.04` is `ubuntu-26-04-x64` at DigitalOcean. Anything else is used as it is. */
export function toImageSlug(image: string): string {
  const [, distribution, version] = IMAGE_ID.exec(image.trim().toLowerCase()) ?? [];

  return distribution
    ? `${DIGITAL_OCEAN_IMAGE_PREFIXES[distribution] ?? distribution}-${version.replace(/\./g, '-')}-x64`
    : image;
}

/** From the slug, which has the full distribution. The name only says "9 Stream x64". */
export function toRelease({
  slug,
  distribution,
  name,
}: DigitalOceanImage): Pick<CloudOsImage, 'distribution' | 'version'> | undefined {
  const [, slugDistribution, slugVersion] =
    IMAGE_SLUG.exec(slug?.trim().toLowerCase().slice(0, MAX_TEXT_LENGTH) ?? '') ?? [];

  if (slugDistribution) {
    return { distribution: toOurName(slugDistribution), version: slugVersion.replace(/-/g, '.') };
  }

  const version = name
    ?.slice(0, MAX_TEXT_LENGTH)
    .trim()
    .split(/\s+/)
    .find((part) => VERSION.test(part))
    ?.replace(/\.+$/, '');
  const fallback = distribution?.trim().toLowerCase().replace(/\s+/g, '-');

  return fallback && version ? { distribution: toOurName(fallback), version } : undefined;
}

function toOurName(distribution: string): string {
  return DIGITAL_OCEAN_DISTRIBUTIONS[distribution] ?? distribution;
}
