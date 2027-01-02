import { registerProviderKind } from '@forepath/decabill/backend/util-contributor-host';

import { RegistrarsService } from './registrars.service';

describe('RegistrarsService', () => {
  const api = { listTlds: jest.fn() };
  const modules = [{ id: 'acme', domains: api }, { id: 'cloud' }, { id: 'unlisted', domains: api }];
  const service = new RegistrarsService(
    { get: (id: string) => modules.find((module) => module.id === id), list: () => modules } as never,
    { getProvider: (id: string) => (id === 'acme' ? { displayName: 'Acme' } : undefined) } as never,
  );

  beforeAll(() => registerProviderKind('acme', 'domain'));

  it('lists only providers that sell domains', () => {
    expect(service.listIds()).toEqual(['acme']);
  });

  it('finds the client and the name of a registrar', () => {
    expect(service.find('acme')).toBe(api);
    expect(service.getDisplayName('acme')).toBe('Acme');
  });

  it('copes with registrars that are gone', () => {
    expect(service.find('cloud')).toBeNull();
    expect(service.find('gone')).toBeNull();
    expect(service.getDisplayName('gone')).toBe('gone');
  });
});
