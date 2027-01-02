import { type CloudOsImage, CloudProviderError } from '@forepath/shared/backend/util-cloud-providers';

import { DISTRIBUTIONS, IMAGE_REF, MODEL_ID } from '../constants/dataforest.constants';
import type { DataforestImageVersion, DataforestModel, DataforestRegion } from '../types/dataforest.types';

/** Virtual machines without dedicated graphics cards. */
export function modelsOf(region: DataforestRegion): Array<{ line: string; model: DataforestModel }> {
  return (region.lines ?? [])
    .filter((line) => line.class !== 'gpu')
    .flatMap((line) => (line.models ?? []).map((model) => ({ line: line.slug, model })))
    .filter(({ model }) => !model.gpu && model.is_selectable !== false && MODEL_ID.test(model.slug));
}

export function planRefOf(region: DataforestRegion, serverType: string): string {
  const match = modelsOf(region).find(({ model }) => model.slug === serverType);

  if (!match) {
    throw new CloudProviderError('invalid_input', `dataforest does not offer ${serverType} in ${region.slug}`);
  }

  return `lines/${match.line}/models/${match.model.slug}`;
}

export function imageRefOf(region: DataforestRegion, image: string): string {
  if (IMAGE_REF.test(image)) {
    return image;
  }

  const match = imagesOf(region).find((entry) => `${entry.distribution}-${entry.version}` === image);

  if (!match) {
    throw new CloudProviderError('invalid_input', `dataforest offers no image ${image}`);
  }

  return match.ref;
}

/** Linux images that take our key and user data and run on every plan. */
export function imagesOf(region: DataforestRegion): CloudOsImage[] {
  const images: CloudOsImage[] = [];

  for (const image of region.images ?? []) {
    const letters = [image.slug, image.name].map((value) => (value ?? '').toLowerCase().replace(/[^a-z]/g, ''));
    const distribution = DISTRIBUTIONS.find(([prefix]) => letters.some((value) => value.startsWith(prefix)))?.[1];

    if (!distribution || image.hardware === 'gpu' || image.is_selectable === false) {
      continue;
    }

    for (const entry of image.versions ?? []) {
      const version = versionOf(distribution, entry);
      const isUsable =
        entry.is_selectable !== false &&
        (entry.os_family ?? 'linux') === 'linux' &&
        entry.supports_ssh_keys !== false &&
        entry.supports_user_data !== false;

      if (isUsable && version && IMAGE_REF.test(entry.slug)) {
        images.push({
          distribution,
          version,
          ref: entry.slug,
          label: [image.name || image.slug, entry.display_name || version].join(' '),
          architectures: ['x86'],
        });
      }
    }
  }

  return images;
}

/** Ubuntu releases are named by year and month, the other distributions by their major version. */
export function versionOf(distribution: string, entry: DataforestImageVersion): string | undefined {
  const sources = [entry.version, entry.display_name, entry.slug.split('/').pop()];

  for (const source of sources) {
    const match =
      distribution === 'ubuntu'
        ? /(?<!\d)(\d{2})[._-]?(04|10)(?!\d)/.exec(source ?? '')
        : /(?<!\d)(\d{1,2})(?!\d)/.exec(source ?? '');

    if (match) {
      return match[2] ? `${match[1]}.${match[2]}` : match[1];
    }
  }

  return undefined;
}
