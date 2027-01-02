import { ProvidersOfAccountsService } from './providers-of-accounts.service';

describe('ProvidersOfAccountsService', () => {
  const acme = { id: 'acme', displayName: 'Acme' };
  const module = { verifyCredentials: jest.fn() };
  const getServerInfo = jest.fn();
  const service = new ProvidersOfAccountsService(
    { getProviders: () => [acme], getProvider: (id: string) => (id === 'acme' ? acme : undefined) } as never,
    { get: (id: string) => (id === 'acme' ? module : undefined) } as never,
    { getServerInfo } as never,
  );

  it('knows the providers and their code', () => {
    expect(service.list()).toEqual([acme]);
    expect(service.find('acme')).toBe(acme);
    expect(service.findModule('acme')).toBe(module);
    expect(service.find('nope')).toBeNull();
    expect(service.findModule('nope')).toBeNull();
  });

  it('asks for a server with exactly the given credentials', async () => {
    const credentials = { apiToken: 't', strict: true };

    getServerInfo.mockResolvedValueOnce({ serverId: '1' }).mockResolvedValueOnce(null);

    await expect(service.hasServer('acme', '1', credentials as never)).resolves.toBe(true);
    await expect(service.hasServer('acme', '2', credentials as never)).resolves.toBe(false);
    expect(getServerInfo).toHaveBeenCalledWith('acme', '1', credentials);
  });
});
