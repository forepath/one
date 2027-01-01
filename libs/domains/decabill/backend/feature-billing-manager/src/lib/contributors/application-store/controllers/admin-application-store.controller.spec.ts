import { AdminApplicationStoreController } from './admin-application-store.controller';

const KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAGb9ECWmEzf6FQbrBZ9w7lshQhqowtrbLDFw4rXAxZuE=
-----END PUBLIC KEY-----`;
const admin = { user: { id: 'admin-1', roles: ['admin'], role: 'admin' }, apiKeyAuthenticated: true } as never;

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
  const controller = new AdminApplicationStoreController(
    { findById: async () => row, save: async (value: unknown) => value } as never,
    {} as never,
    { effectiveKeys: () => row.publicKeys } as never,
    { toRepositoryDto: async (value: unknown) => value } as never,
    {} as never,
    {} as never,
  );

  return { row, controller };
}

describe('AdminApplicationStoreController repository changes', () => {
  it('keeps a verified repository verified when only its public listing changes', async () => {
    const { controller, row } = setup();

    await controller.changeRepository('r1', { publicListing: true, publicApps: ['gitea'], publicKeys: KEY }, admin);
    expect(row).toMatchObject({ publicListing: true, publicApps: ['gitea'], status: 'ok' });

    await controller.changeRepository('r1', { publicApps: null }, admin);
    expect(row).toMatchObject({ publicListing: true, publicApps: null });
  });

  it('asks for a new fetch when the source changes', async () => {
    const { controller, row } = setup();

    await controller.changeRepository('r1', { ref: 'next' }, admin);
    expect(row.status).toBe('pending');
    await controller.changeRepository('r1', { enabled: false }, admin);
    expect(row.status).toBe('disabled');
  });
});
