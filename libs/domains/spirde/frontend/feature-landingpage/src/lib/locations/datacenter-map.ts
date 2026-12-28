import {
  datacenterCityOf,
  PROVIDER_REGION_CITIES,
  type DatacenterCity,
} from '@forepath/shared/frontend/util-provisioning-geography';

import { WORLD_MAP } from './world-map.data';

export interface MapProvider {
  id: string;
  name: string;
  /** Primary colour of the provider's brand. */
  color: string;
}

export const MAP_PROVIDERS: readonly MapProvider[] = [
  { id: 'hetzner', name: 'Hetzner', color: '#d50c2d' },
  { id: 'digital-ocean', name: 'DigitalOcean', color: '#0080ff' },
  { id: 'vultr', name: 'Vultr', color: '#007bfc' },
  { id: 'linode', name: 'Akamai', color: '#0096d6' },
  { id: 'aws', name: 'AWS', color: '#ff9900' },
  { id: 'azure', name: 'Azure', color: '#0078d4' },
  { id: 'dataforest', name: 'dataforest', color: '#02c382' },
];

export interface MapPoint {
  x: number;
  y: number;
}

export interface MapSite extends MapPoint {
  city: DatacenterCity;
  providers: MapProvider[];
}

export const WORLD_AREAS = ['europe', 'north-america', 'asia-pacific', 'middle-east-africa', 'south-america'] as const;

export type WorldArea = (typeof WORLD_AREAS)[number];

const AREA_COUNTRIES: Record<WorldArea, readonly string[]> = {
  europe: ['CH', 'DE', 'ES', 'FI', 'FR', 'GB', 'IE', 'IT', 'NL', 'NO', 'PL', 'SE'],
  'north-america': ['CA', 'MX', 'US'],
  'asia-pacific': ['AU', 'HK', 'ID', 'IN', 'JP', 'KR', 'MY', 'NZ', 'SG', 'TW'],
  'middle-east-africa': ['AE', 'BH', 'IL', 'QA', 'ZA'],
  'south-america': ['BR', 'CL'],
};

/** World area of a country; null when it is missing in the table above. */
export function worldAreaOf(country: string): WorldArea | null {
  return WORLD_AREAS.find((area) => AREA_COUNTRIES[area].includes(country)) ?? null;
}

/** Position of a place on the map (equirectangular). */
export function projectToMap({ lat, lon }: Pick<DatacenterCity, 'lat' | 'lon'>): MapPoint {
  const scale = WORLD_MAP.width / 360;

  return { x: round((lon + 180) * scale), y: round((WORLD_MAP.latTop - lat) * scale) };
}

/** One site per city with every given provider that has a region there. */
export function mapSites(providers: readonly MapProvider[]): MapSite[] {
  const sites = new Map<string, MapSite>();

  for (const provider of providers) {
    for (const region of Object.keys(PROVIDER_REGION_CITIES[provider.id] ?? {})) {
      const city = datacenterCityOf(provider.id, region);

      if (!city) {
        continue;
      }

      const site = sites.get(city.name) ?? { city, providers: [], ...projectToMap(city) };

      if (!site.providers.includes(provider)) {
        site.providers.push(provider);
      }

      sites.set(city.name, site);
    }
  }

  return [...sites.values()];
}

export function countSites(providers: readonly MapProvider[]): { cities: number; countries: number } {
  const sites = mapSites(providers);

  return { cities: sites.length, countries: new Set(sites.map(({ city }) => city.country)).size };
}

/** Shortest set of links that connects all points (minimum spanning tree, Prim), as index pairs. */
export function connectPoints(points: readonly MapPoint[]): Array<[number, number]> {
  const links: Array<[number, number]> = [];
  // Per open point: distance to the tree and the tree point it is measured from.
  const nearest = points.map((point) => ({ distance: distanceBetween(point, points[0]), from: 0 }));
  const open = new Set(points.keys());

  open.delete(0);

  while (open.size) {
    const next = [...open].reduce((best, index) => (nearest[index].distance < nearest[best].distance ? index : best));

    links.push([nearest[next].from, next]);
    open.delete(next);

    for (const index of open) {
      const distance = distanceBetween(points[index], points[next]);

      if (distance < nearest[index].distance) {
        nearest[index] = { distance, from: next };
      }
    }
  }

  return links;
}

/** Curve between two points, bent upwards. */
export function arcPath(from: MapPoint, to: MapPoint): string {
  const bend = Math.min(distanceBetween(from, to) * 0.2, 40);

  return `M${from.x},${from.y}Q${round((from.x + to.x) / 2)},${round((from.y + to.y) / 2 - bend)} ${to.x},${to.y}`;
}

/** Offsets of the dots of a site, so that providers in the same city stay visible side by side. */
export function dotOffset(index: number, count: number, radius: number): MapPoint {
  if (count === 1) {
    return { x: 0, y: 0 };
  }

  const angle = (index / count) * 2 * Math.PI - Math.PI / 2;

  return { x: round(Math.cos(angle) * radius), y: round(Math.sin(angle) * radius) };
}

/** The land as one path of zero-length strokes: round line caps draw them as dots. */
export function landPath(): string {
  const { step } = WORLD_MAP;

  return WORLD_MAP.rows
    .split('|')
    .map((row, rowIndex) => {
      const y = round(step / 2 + rowIndex * step);
      const offset = rowIndex % 2 ? step : step / 2;

      return row
        .split(' ')
        .filter(Boolean)
        .map((run) => {
          const [first, length] = run.split('-').map((value) => parseInt(value, 36));

          return Array.from({ length }, (_, index) => `M${round(offset + (first + index) * step)},${y}h0`).join('');
        })
        .join('');
    })
    .join('');
}

function distanceBetween(a: MapPoint, b: MapPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
