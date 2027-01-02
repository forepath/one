import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import { AuthenticationType, OidcClientCredentialsService } from '@forepath/identity/backend';
import { Test, TestingModule } from '@nestjs/testing';
import axios from 'axios';

import { AGENT_MANAGER_PROVIDERS } from '../testing/agent-manager.testing';

import { ClientWorkspaceConfigurationOverridesProxyService } from './client-workspace-configuration-overrides-proxy.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('ClientWorkspaceConfigurationOverridesProxyService', () => {
  let service: ClientWorkspaceConfigurationOverridesProxyService;
  let clientsRepository: jest.Mocked<WorkspacesApi>;

  beforeAll(() => {
    process.env.CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST = 'true';
  });

  afterAll(() => {
    delete process.env.CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST;
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ...AGENT_MANAGER_PROVIDERS,
        ClientWorkspaceConfigurationOverridesProxyService,
        {
          provide: WORKSPACES,
          useValue: {
            getById: jest.fn().mockResolvedValue({
              id: 'client-1',
              endpoint: 'http://localhost:3000',
              authenticationType: AuthenticationType.API_KEY,
              apiKey: 'test-key',
            }),
          },
        },
        {
          provide: OidcClientCredentialsService,
          useValue: { getAccessToken: jest.fn().mockResolvedValue('token') },
        },
      ],
    }).compile();

    service = module.get(ClientWorkspaceConfigurationOverridesProxyService);
    clientsRepository = module.get(WORKSPACES);
    mockedAxios.request.mockReset();
  });

  it('loads configuration overrides via proxied endpoint', async () => {
    mockedAxios.request.mockResolvedValue({
      status: 200,
      data: [{ settingKey: 'gitToken', value: 'a', source: 'override', hasOverride: true, envVarName: 'GIT_TOKEN' }],
    } as any);

    const result = await service.getConfigurationOverrides('client-1');

    expect(result[0].settingKey).toBe('gitToken');
    expect(clientsRepository.getById).toHaveBeenCalledWith('client-1');
  });
});
