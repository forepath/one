import { AppStorePortsProvider } from './app-store-ports.provider';

describe('AppStorePortsProvider', () => {
  it('reports the ports of the applications on the server', async () => {
    const claims = [{ protocol: 'tcp', from: 5432, to: 5432, label: 'db' }];
    const store = { portClaims: jest.fn().mockResolvedValue(claims) };

    await expect(new AppStorePortsProvider(store as never).listPortClaims('item-1')).resolves.toBe(claims);
    expect(store.portClaims).toHaveBeenCalledWith('item-1');
  });
});
