import {
  chartsWithSamples,
  type CloudArchitecture,
  type CloudMetricChart,
  type CloudOsImage,
} from '@forepath/shared/backend/util-cloud-providers';

import { HETZNER_LOCATIONS, HETZNER_METRIC_CHARTS } from '../constants/hetzner.constants';
import type { HetznerImage, HetznerServer, HetznerTimeSeries } from '../types/hetzner.types';

const IMAGE_NAME = /^([a-z]+(?:-[a-z]+)*)-(\d+(?:\.\d+)*)$/;
const ARCHITECTURES: readonly string[] = ['x86', 'arm'] satisfies CloudArchitecture[];

/** Prices come as text, for example "4.5100000000". */
export function toPrice(value: number | string | null | undefined): number | undefined {
  const price = value === null || value === undefined ? Number.NaN : Number(value);

  return Number.isFinite(price) ? price : undefined;
}

/** One image per distribution and version, although Hetzner lists one per architecture. */
export function toOsImages(images: readonly HetznerImage[]): CloudOsImage[] {
  const byName = new Map<string, CloudOsImage>();

  for (const { name, description, os_flavor, os_version, architecture, deprecated, status, type } of images) {
    if ((type && type !== 'system') || (status && status !== 'available') || !name?.trim()) continue;

    const ref = name.trim();
    const [, distribution, version] = IMAGE_NAME.exec(ref.toLowerCase()) ?? [
      '',
      os_flavor?.trim().toLowerCase(),
      os_version?.trim().toLowerCase(),
    ];

    if (!distribution || !version) continue;

    const architectures = ARCHITECTURES.filter(
      (known) => known === architecture?.trim().toLowerCase(),
    ) as CloudArchitecture[];
    const key = `${distribution}-${version}`;
    const existing = byName.get(key);

    if (existing) {
      existing.architectures.push(...architectures.filter((entry) => !existing.architectures.includes(entry)));
      // Only when every architecture of the image is.
      existing.deprecated = existing.deprecated === true && Boolean(deprecated);
      continue;
    }

    byName.set(key, {
      distribution,
      version,
      ref,
      label: description?.trim() || ref,
      architectures,
      deprecated: Boolean(deprecated),
    });
  }

  return [...byName.values()];
}

export function toMetricCharts(timeSeries: HetznerTimeSeries | undefined): CloudMetricChart[] {
  return chartsWithSamples(
    HETZNER_METRIC_CHARTS.map((chart) => ({
      ...chart,
      series: chart.series.map(({ key, label, source }) => ({
        key,
        label,
        points: (timeSeries?.[source]?.values ?? [])
          .map(([time, value]): [number, number] => [Number(time) * 1000, Number(value)])
          .filter((point) => point.every(Number.isFinite)),
      })),
    })),
  );
}

/** Names of the place and the image of a server. */
export function toServerMetadata({
  datacenter,
  image,
  location = datacenter?.location,
}: HetznerServer): Record<string, string> {
  const id = location?.name?.trim();
  const entries = {
    location: id,
    locationName: location?.city?.trim() || (id ? (HETZNER_LOCATIONS[id] ?? id) : undefined),
    datacenter: datacenter?.name?.trim(),
    osImage: image?.name?.trim(),
    osImageName: image?.description?.trim(),
  };

  return Object.fromEntries(Object.entries(entries).filter((entry): entry is [string, string] => Boolean(entry[1])));
}
