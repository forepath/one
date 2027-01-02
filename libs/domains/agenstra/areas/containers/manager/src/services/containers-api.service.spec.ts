import { ContainersApiService } from './containers-api.service';

describe('ContainersApiService', () => {
  const creation = { createContainer: jest.fn() };
  const updates = { getEnvironmentApplyStrategy: jest.fn(), updateContainer: jest.fn() };
  const lifecycle = {
    startContainer: jest.fn(),
    stopContainer: jest.fn(),
    restartContainer: jest.fn(),
    deleteContainer: jest.fn(),
    removeContainersByImageNameSubstring: jest.fn(),
    renameContainerIfNeeded: jest.fn(),
  };
  const environment = { getContainerEnvironmentMap: jest.fn() };
  const guards = { createEgressGuardContainer: jest.fn() };
  const owners: Record<string, jest.Mock> = { ...creation, ...updates, ...lifecycle, ...environment, ...guards };
  const api = new ContainersApiService(
    creation as never,
    updates as never,
    lifecycle as never,
    environment as never,
    guards as never,
  );

  it.each([
    ['createContainer', [{ image: 'a' }]],
    ['getEnvironmentApplyStrategy', ['c1', 'runc']],
    ['updateContainer', ['c1', { env: {} }]],
    ['startContainer', ['c1']],
    ['stopContainer', ['c1']],
    ['restartContainer', ['c1']],
    ['deleteContainer', ['c1']],
    ['removeContainersByImageNameSubstring', [['a']]],
    ['renameContainerIfNeeded', ['c1', 'name']],
    ['getContainerEnvironmentMap', ['c1']],
    ['createEgressGuardContainer', [{ name: 'g' }]],
  ])('%s passes everything on', async (name, args) => {
    owners[name].mockResolvedValue(`${name} result`);

    const method = (api as unknown as Record<string, (...all: unknown[]) => unknown>)[name].bind(api);

    await expect(method(...args)).resolves.toBe(`${name} result`);
    expect(owners[name]).toHaveBeenCalledWith(...args);
  });
});
