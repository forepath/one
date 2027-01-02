import { CloudProviderError, type CloudOsImage } from '@forepath/shared/backend/util-cloud-providers';

import { DISTRIBUTIONS, IMAGE_SLUG } from '../constants/linode.constants';
import type { LinodeImage } from '../types/linode.types';

/** Errors of the API name the field they belong to. */
export function readError(body: unknown): { message: string } {
  const errors = (body as { errors?: Array<{ reason?: string; field?: string }> } | undefined)?.errors ?? [];

  return {
    message: errors.map((error) => [error.field, error.reason].filter(Boolean).join(': ')).join('; '),
  };
}

/** Linux images with cloud-init; null for everything else. */
export function toOsImage(image: LinodeImage): CloudOsImage | null {
  const slug = image.id.startsWith('linode/') ? image.id.slice('linode/'.length) : '';
  const entry = DISTRIBUTIONS.find(([prefix]) => slug.startsWith(prefix));
  const version = entry ? slug.slice(entry[0].length) : '';

  // Kubernetes images carry a suffix after the version and never match.
  if (!entry || !/^\d+(\.\d+)?$/.test(version) || image.deprecated || !image.capabilities?.includes('cloud-init')) {
    return null;
  }

  return { distribution: entry[1], version, ref: slug, label: image.label, architectures: ['x86'] };
}

/** Reference of the API for a canonical image id or for the name of one of its images. */
export function resolveImage(image: string): string {
  if (IMAGE_SLUG.test(image)) {
    return `linode/${image}`;
  }

  const entry = DISTRIBUTIONS.find(([, distribution]) => image.startsWith(`${distribution}-`));
  const version = entry ? image.slice(entry[1].length + 1) : '';

  if (!entry || !/^\d+(\.\d+)?$/.test(version)) {
    throw new CloudProviderError('invalid_input', 'Invalid image');
  }

  return `linode/${entry[0]}${version}`;
}
