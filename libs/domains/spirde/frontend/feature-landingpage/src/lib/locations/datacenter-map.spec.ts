import { PROVIDER_REGION_CITIES } from '@forepath/shared/frontend/util-provisioning-geography';

import {
  arcPath,
  connectPoints,
  dotOffset,
  landPath,
  MAP_PROVIDERS,
  mapSites,
  projectToMap,
  worldAreaOf,
} from './datacenter-map';
import { WORLD_MAP } from './world-map.data';

describe('datacenter map', () => {
  it('projects places onto the map', () => {
    expect(projectToMap({ lat: WORLD_MAP.latTop, lon: -180 })).toEqual({ x: 0, y: 0 });
    expect(projectToMap({ lat: 0, lon: 0 }).x).toBe(500);
  });

  it('shows every provider with known regions', () => {
    expect(MAP_PROVIDERS.map(({ id }) => id).sort()).toEqual(Object.keys(PROVIDER_REGION_CITIES).sort());
  });

  it('has every provider and keeps all sites inside the map', () => {
    const sites = mapSites(MAP_PROVIDERS);

    expect(new Set(sites.flatMap((site) => site.providers.map(({ id }) => id)))).toEqual(
      new Set(MAP_PROVIDERS.map(({ id }) => id)),
    );

    for (const { x, y } of sites) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(WORLD_MAP.width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(WORLD_MAP.height);
    }
  });

  it('knows the world area of every site', () => {
    expect(mapSites(MAP_PROVIDERS).filter(({ city }) => !worldAreaOf(city.country))).toEqual([]);
  });

  it('merges providers of the same city', () => {
    const frankfurt = mapSites(MAP_PROVIDERS).filter((site) => site.city.name === 'Frankfurt');

    expect(frankfurt).toHaveLength(1);
    expect(frankfurt[0].providers.length).toBeGreaterThan(1);
  });

  it('connects all points with the shortest links', () => {
    const points = [0, 10, 1, 11].map((x) => ({ x, y: 0 }));

    expect(connectPoints(points)).toEqual([
      [0, 2],
      [2, 1],
      [1, 3],
    ]);
    expect(connectPoints([])).toEqual([]);
    expect(connectPoints([{ x: 1, y: 1 }])).toEqual([]);
  });

  it('draws arcs, dots and land', () => {
    expect(arcPath({ x: 0, y: 0 }, { x: 100, y: 0 })).toBe('M0,0Q50,-20 100,0');
    expect(dotOffset(0, 1, 5)).toEqual({ x: 0, y: 0 });
    expect(dotOffset(1, 2, 5)).toEqual({ x: 0, y: 5 });
    expect(landPath()).toMatch(/^(M[\d.]+,[\d.]+h0)+$/);
  });
});
