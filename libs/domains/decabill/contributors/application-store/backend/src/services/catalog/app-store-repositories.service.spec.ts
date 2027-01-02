import { AppStoreRepositoriesService } from './app-store-repositories.service';

const KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAGb9ECWmEzf6FQbrBZ9w7lshQhqowtrbLDFw4rXAxZuE=
-----END PUBLIC KEY-----`;

function setup() {
  const row = {
    id: 'r1',
    url: 'https://git.example/acme/templates.git',
    ref: 'main',
    publicKeys: KEY,
    enabled: true,
    isDefault: false,
    status: 'ok',
    publicListing: false,
    publicApps: null,
  };
  const service = new AppStoreRepositoriesService(
    { findById: async () => row, save: async (value: unknown) => value } as never,
    {} as never,
    { effectiveKeys: () => row.publicKeys } as never,
    { toRepositoryDto: async (value: unknown) => value } as never,
  );

  return { row, service };
}

describe('AppStoreRepositoriesService repository changes', () => {
  it('keeps a verified repository verified when only its public listing changes', async () => {
    const { service, row } = setup();

    await service.change('r1', { publicListing: true, publicApps: ['gitea'], publicKeys: KEY });
    expect(row).toMatchObject({ publicListing: true, publicApps: ['gitea'], status: 'ok' });

    await service.change('r1', { publicApps: null });
    expect(row).toMatchObject({ publicListing: true, publicApps: null });
  });

  it('asks for a new fetch when the source changes', async () => {
    const { service, row } = setup();

    await service.change('r1', { ref: 'next' });
    expect(row.status).toBe('pending');
    await service.change('r1', { enabled: false });
    expect(row.status).toBe('disabled');
  });
});
