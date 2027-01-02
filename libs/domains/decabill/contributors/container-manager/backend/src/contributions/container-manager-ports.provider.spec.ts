import { ContainerManagerPortsProvider } from './container-manager-ports.provider';

describe('ContainerManagerPortsProvider', () => {
  it('names the ports that the swarm of a server takes', async () => {
    const claims = [{ protocol: 'tcp', from: 2377, to: 2377, label: 'Swarm' }];
    const queries = { portClaims: jest.fn().mockResolvedValue(claims) };

    await expect(new ContainerManagerPortsProvider(queries as never).listPortClaims('item-1')).resolves.toBe(claims);
    expect(queries.portClaims).toHaveBeenCalledWith('item-1');
  });
});
