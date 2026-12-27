import { MAP_PROVIDERS } from '../locations/datacenter-map';

import { PROVIDER_EVIDENCE } from './provider-evidence';

describe('PROVIDER_EVIDENCE', () => {
  it('has the published proof of every provider on the map', () => {
    expect(Object.keys(PROVIDER_EVIDENCE).sort()).toEqual(MAP_PROVIDERS.map(({ id }) => id).sort());

    for (const { scope, url } of Object.values(PROVIDER_EVIDENCE)) {
      expect(scope).toContain('ISO/IEC 27001');
      expect(url).toMatch(/^https:\/\//);
    }
  });
});
