import {
  DATACENTER_CITIES,
  datacenterCityOf,
  PROVIDER_REGION_CITIES,
  type DatacenterCity,
} from './provider-datacenter-cities';
import { getProviderLocationFallbackLabels } from './provider-location-fallbacks';

describe('provider datacenter cities', () => {
  it.each(Object.keys(PROVIDER_REGION_CITIES))('places exactly the known regions of %s', (provider) => {
    expect(Object.keys(PROVIDER_REGION_CITIES[provider]).sort()).toEqual(
      Object.keys(getProviderLocationFallbackLabels(provider)).sort(),
    );
  });

  it('has valid coordinates and countries', () => {
    for (const city of Object.values(DATACENTER_CITIES) as DatacenterCity[]) {
      expect(Math.abs(city.lat)).toBeLessThan(75);
      expect(Math.abs(city.lon)).toBeLessThanOrEqual(180);
      expect(city.country).toMatch(/^[A-Z]{2}$/);
    }
  });

  it('finds the city of a region', () => {
    expect(datacenterCityOf('hetzner', 'nbg1')).toMatchObject({ name: 'Nuremberg', nameDe: 'Nürnberg' });
    expect(datacenterCityOf('digitalocean', 'fra1')?.name).toBe('Frankfurt');
    expect(datacenterCityOf('hetzner', 'xyz')).toBeNull();
    expect(datacenterCityOf('nobody', 'fra1')).toBeNull();
  });
});
