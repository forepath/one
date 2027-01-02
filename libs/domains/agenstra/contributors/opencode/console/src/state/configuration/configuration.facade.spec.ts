import { TestBed } from '@angular/core/testing';
import { lastValueFrom, of, throwError } from 'rxjs';

import { OpencodeConfigurationService } from '../../services/opencode-configuration.service';
import type { ConfigurationTarget } from '../../types/configuration.types';

import { ConfigurationFacade } from './configuration.facade';

const failure = throwError(() => new Error('Gone'));

describe('ConfigurationFacade', () => {
  const service = {
    getConfiguration: jest.fn(),
    saveConfiguration: jest.fn(),
    listProviders: jest.fn(),
    getProvider: jest.fn(),
    listMcpServers: jest.fn(),
    getMcpServer: jest.fn(),
    listAgents: jest.fn(),
    listMcpStatuses: jest.fn(),
    startMcpAuth: jest.fn(),
    completeMcpAuth: jest.fn(),
  };
  let facade: ConfigurationFacade;

  beforeEach(() => {
    jest.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [ConfigurationFacade, { provide: OpencodeConfigurationService, useValue: service }],
    });
    facade = TestBed.inject(ConfigurationFacade);
  });

  it('passes on what is loaded and saved, with its errors', async () => {
    const target: ConfigurationTarget = { layer: 'global', clientId: null, agentId: null };

    service.getConfiguration.mockReturnValue(of('loaded'));
    service.saveConfiguration.mockReturnValue(failure);

    expect(await lastValueFrom(facade.load(target))).toBe('loaded');
    await expect(lastValueFrom(facade.save(target, { config: {} }))).rejects.toThrow('Gone');
    expect(service.saveConfiguration).toHaveBeenCalledWith(target, { config: {} });
  });

  it('finds entries of the catalogs', async () => {
    service.listProviders.mockReturnValue(of({ providers: [{ id: 'a' }] }));
    service.listMcpServers.mockReturnValue(of({}));
    service.getProvider.mockReturnValue(of({ id: 'a' }));
    service.getMcpServer.mockReturnValue(of({ name: 'b' }));

    expect(await lastValueFrom(facade.searchProviders('a', 3))).toEqual([{ id: 'a' }]);
    expect(service.listProviders).toHaveBeenCalledWith({ search: 'a', limit: 3 });
    expect(await lastValueFrom(facade.searchMcpServers('b', 3))).toEqual([]);
    expect(await lastValueFrom(facade.findProvider('a'))).toEqual({ id: 'a' });
    expect(await lastValueFrom(facade.findMcpServer('b'))).toEqual({ name: 'b' });
  });

  it('finds nothing where a catalog cannot be read', async () => {
    for (const method of ['listProviders', 'listMcpServers', 'getProvider', 'getMcpServer'] as const) {
      service[method].mockReturnValue(failure);
    }

    expect(await lastValueFrom(facade.searchProviders('a', 3))).toEqual([]);
    expect(await lastValueFrom(facade.searchMcpServers('a', 3))).toEqual([]);
    expect(await lastValueFrom(facade.findProvider('a'))).toBeNull();
    expect(await lastValueFrom(facade.findMcpServer('a'))).toBeNull();
  });

  it('lists agents and the states of servers by their name', async () => {
    const server = { name: 'x', status: 'connected' };

    service.listAgents.mockReturnValue(of({}));
    service.listMcpStatuses.mockReturnValue(of({ servers: [server, null, { status: 'failed' }] }));

    expect(await lastValueFrom(facade.listAgents('c', 'a'))).toEqual([]);
    expect(await lastValueFrom(facade.listMcpStatuses('c', 'a'))).toEqual({ x: server });
  });

  it('passes on the sign-in to a server', () => {
    const response = { code: '1', state: '2' };

    facade.startMcpAuth('c', 'a', 'x');
    facade.completeMcpAuth('c', 'a', 'x', response);

    expect(service.startMcpAuth).toHaveBeenCalledWith('c', 'a', 'x');
    expect(service.completeMcpAuth).toHaveBeenCalledWith('c', 'a', 'x', response);
  });
});
