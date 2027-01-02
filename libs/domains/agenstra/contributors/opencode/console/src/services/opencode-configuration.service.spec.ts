import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import type { ConfigurationTarget } from '../types/configuration.types';

import { OpencodeConfigurationService } from './opencode-configuration.service';

const GLOBAL: ConfigurationTarget = { layer: 'global', clientId: null, agentId: null };
const WORKSPACE: ConfigurationTarget = { layer: 'workspace', clientId: 'c', agentId: null };
const AGENT: ConfigurationTarget = { layer: 'agent', clientId: 'c', agentId: 'a' };

describe('OpencodeConfigurationService', () => {
  let service: OpencodeConfigurationService;
  let http: HttpTestingController;
  const requestOf = (call: Observable<unknown>) => {
    call.subscribe();
    const { request } = http.expectOne(() => true);

    return [request.method, request.urlWithParams, request.body];
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        OpencodeConfigurationService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: '/api' },
      ],
    });
    service = TestBed.inject(OpencodeConfigurationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it.each([
    [GLOBAL, '/api/admin/opencode/config'],
    [WORKSPACE, '/api/clients/c/opencode/config'],
    [AGENT, '/api/clients/c/agents/a/opencode/config'],
  ])('reads and saves the configuration of each level', (target, url) => {
    expect(requestOf(service.getConfiguration(target))).toEqual(['GET', url, null]);
    expect(requestOf(service.saveConfiguration(target, { config: {} }))).toEqual(['PUT', url, { config: {} }]);
  });

  it('needs to know whose configuration is meant', () => {
    expect(() => service.getConfiguration({ ...WORKSPACE, clientId: null })).toThrow('clientId is required');
    expect(() => service.getConfiguration({ ...AGENT, agentId: null })).toThrow('agentId is required');
  });

  it('reads the catalogs', () => {
    expect(requestOf(service.listProviders({ search: ' a b ', limit: 5, offset: 0 }))[1]).toBe(
      '/api/opencode/providers?search=a%20b&limit=5&offset=0',
    );
    expect(requestOf(service.listProviders())[1]).toBe('/api/opencode/providers');
    expect(requestOf(service.getProvider('a/b'))[1]).toBe('/api/opencode/providers/a%2Fb');
    expect(requestOf(service.listMcpServers({ limit: 2 }))[1]).toBe('/api/opencode/mcp-servers?limit=2');
    expect(requestOf(service.getMcpServer('io.x/y'))[1]).toBe('/api/opencode/mcp-servers/io.x%2Fy');
  });

  it('asks a running environment', () => {
    const url = '/api/clients/c/agents/a/opencode';

    expect(requestOf(service.listAgents('c', 'a'))[1]).toBe(`${url}/config/agents`);
    expect(requestOf(service.listCommands('c', 'a'))[1]).toBe(`${url}/config/commands`);
    expect(requestOf(service.listMcpStatuses('c', 'a'))[1]).toBe(`${url}/mcp`);
    expect(requestOf(service.startMcpAuth('c', 'a', 'x y'))).toEqual(['POST', `${url}/mcp/x%20y/auth`, {}]);

    const response = { code: '1', state: '2' };

    expect(requestOf(service.completeMcpAuth('c', 'a', 'x', response))).toEqual([
      'POST',
      `${url}/mcp/x/auth/callback`,
      response,
    ]);
  });
});
