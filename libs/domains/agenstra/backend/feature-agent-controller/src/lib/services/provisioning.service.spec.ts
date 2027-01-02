import { PROVIDER_NOTICES } from '@agenstra/notifications-api';
import { WORKSPACE_ADMINISTRATION } from '@agenstra/workspaces-api';
import { GitRepositorySetupMode } from '@forepath/agenstra/backend/feature-agent-manager';
import { AuthenticationType, ClientEntity } from '@forepath/identity/backend';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ProvisionServerDto } from '../dto/provision-server.dto';
import { ProvisioningReferenceEntity } from '../entities/provisioning-reference.entity';
import { ProvisioningProviderFactory } from '../providers/provisioning-provider.factory';
import { ProvisionedServer, ProvisioningProvider, ServerInfo } from '../providers/provisioning-provider.interface';
import { ProvisioningReferencesRepository } from '../repositories/provisioning-references.repository';

import { ProvisioningService } from './provisioning.service';
import { StatisticsService } from './statistics.service';

describe('ProvisioningService', () => {
  let service: ProvisioningService;
  const mockProvider: ProvisioningProvider = {
    getType: jest.fn().mockReturnValue('hetzner'),
    getDisplayName: jest.fn().mockReturnValue('Hetzner Cloud'),
    getServerTypes: jest.fn(),
    getLocations: jest.fn(),
    provisionServer: jest.fn(),
    deleteServer: jest.fn(),
    getServerInfo: jest.fn(),
  };
  const mockClient: ClientEntity = {
    id: 'client-uuid',
    name: 'test-server',
    description: 'Provisioned via hetzner',
    endpoint: 'http://1.2.3.4:3100',
    authenticationType: AuthenticationType.API_KEY,
    apiKey: 'generated-api-key',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  };
  const mockProvisionedServer: ProvisionedServer = {
    serverId: 'server-123',
    name: 'test-server',
    publicIp: '1.2.3.4',
    privateIp: '10.0.0.1',
    endpoint: 'http://1.2.3.4:3100',
    status: 'running',
    metadata: {
      location: 'fsn1',
      datacenter: 'fsn1-dc8',
    },
  };
  const mockServerInfo: ServerInfo = {
    serverId: 'server-123',
    name: 'test-server',
    publicIp: '1.2.3.4',
    privateIp: '10.0.0.1',
    status: 'running',
    metadata: {
      location: 'fsn1',
      datacenter: 'fsn1-dc8',
    },
  };
  const mockProvisioningReference: ProvisioningReferenceEntity = {
    id: 'ref-uuid',
    clientId: 'client-uuid',
    providerType: 'hetzner',
    serverId: 'server-123',
    serverName: 'test-server',
    publicIp: '1.2.3.4',
    privateIp: '10.0.0.1',
    providerMetadata: JSON.stringify({ location: 'fsn1', datacenter: 'fsn1-dc8' }),
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
    client: mockClient,
  };
  const mockProvisioningProviderFactory = {
    hasProvider: jest.fn(),
    isProviderConfigured: jest.fn(),
    getConfiguredProviders: jest.fn(() => []),
    getProvider: jest.fn(),
    getRegisteredTypes: jest.fn(),
  };
  const mockClientsService = {
    create: jest.fn(),
    remove: jest.fn(),
  };
  const mockProvisioningReferencesRepository = {
    create: jest.fn(),
    findByClientId: jest.fn(),
    update: jest.fn(),
  };
  const mockNotify = jest.fn();
  const mockStatisticsService = {
    recordEntityCreated: jest.fn().mockResolvedValue(undefined),
    recordEntityDeleted: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProvisioningService,
        {
          provide: ProvisioningProviderFactory,
          useValue: mockProvisioningProviderFactory,
        },
        {
          provide: WORKSPACE_ADMINISTRATION,
          useValue: mockClientsService,
        },
        {
          provide: 'ClientUsersRepository',
          useValue: {},
        },
        {
          provide: 'ClientUsersService',
          useValue: {},
        },
        {
          provide: ProvisioningReferencesRepository,
          useValue: mockProvisioningReferencesRepository,
        },
        {
          provide: StatisticsService,
          useValue: mockStatisticsService,
        },
        {
          provide: PROVIDER_NOTICES,
          useValue: { createSink: () => mockNotify },
        },
      ],
    }).compile();

    service = module.get<ProvisioningService>(ProvisioningService);

    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('provisionServer', () => {
    const provisionDto: ProvisionServerDto = {
      providerType: 'hetzner',
      serverType: 'cx11',
      name: 'test-server',
      description: 'Test server',
      location: 'fsn1',
      authenticationType: AuthenticationType.API_KEY,
    };

    it('should emit STATIC_API_KEY and GIT_* values JSON-quoted on one line (no YAML / heredoc / compose injection)', async () => {
      mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.provisionServer as jest.Mock).mockResolvedValue(mockProvisionedServer);
      mockClientsService.create.mockResolvedValue(mockClient);
      mockProvisioningReferencesRepository.create.mockResolvedValue(mockProvisioningReference);

      await service.provisionServer({
        ...provisionDto,
        apiKey: 'k$ey\nDOCKER_COMPOSE_EOF\nINJECTED: 1',
        gitRepositoryUrl: 'https://git.example.com/r.git',
        gitToken: 't${HOME}',
        gitPrivateKey: '-----BEGIN KEY-----\nabc\n-----END KEY-----',
      });

      const userData = Buffer.from(
        (mockProvider.provisionServer as jest.Mock).mock.calls[0][0].userData,
        'base64',
      ).toString('utf-8');
      const lines = userData.split('\n').map((line) => line.trim());

      expect(lines).toContain('STATIC_API_KEY: "k$$ey\\nDOCKER_COMPOSE_EOF\\nINJECTED: 1"');
      expect(lines).toContain('GIT_TOKEN: "t$${HOME}"');
      expect(lines).toContain('GIT_PRIVATE_KEY: "-----BEGIN KEY-----\\nabc\\n-----END KEY-----"');
      expect(lines.filter((line) => line === 'DOCKER_COMPOSE_EOF')).toHaveLength(1);
      expect(lines.some((line) => line.startsWith('INJECTED:'))).toBe(false);
    });

    it('should provision a server with API_KEY authentication and create client', async () => {
      mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.provisionServer as jest.Mock).mockResolvedValue(mockProvisionedServer);
      mockClientsService.create.mockResolvedValue(mockClient);
      mockProvisioningReferencesRepository.create.mockResolvedValue(mockProvisioningReference);

      const result = await service.provisionServer(provisionDto);

      expect(result).toEqual({
        ...mockClient,
        isAutoProvisioned: true,
        providerType: 'hetzner',
        serverId: 'server-123',
        serverName: 'test-server',
        publicIp: '1.2.3.4',
        privateIp: '10.0.0.1',
        serverStatus: 'running',
      });
      expect(result.isAutoProvisioned).toBe(true);

      expect(mockProvisioningProviderFactory.isProviderConfigured).toHaveBeenCalledWith('hetzner');
      expect(mockProvisioningProviderFactory.getProvider).toHaveBeenCalledWith('hetzner');
      expect(mockProvider.provisionServer).toHaveBeenCalledWith(
        expect.objectContaining({
          serverType: 'cx11',
          name: 'test-server',
          description: 'Test server',
          location: 'fsn1',
          userData: expect.any(String),
        }),
      );
      expect(mockClientsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'test-server',
          description: 'Test server', // Uses provided description
          endpoint: 'http://1.2.3.4:3100',
          authenticationType: AuthenticationType.API_KEY,
          apiKey: expect.any(String),
        }),
        { userId: undefined, userRole: undefined, isApiKeyAuth: false },
      );
      expect(mockProvisioningReferencesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'client-uuid',
          providerType: 'hetzner',
          serverId: 'server-123',
          serverName: 'test-server',
          publicIp: '1.2.3.4',
          privateIp: '10.0.0.1',
        }),
      );
    });

    describe('with OIDC authentication', () => {
      const originalIssuer = process.env.OIDC_ISSUER;

      afterEach(() => {
        if (originalIssuer === undefined) {
          delete process.env.OIDC_ISSUER;
        } else {
          process.env.OIDC_ISSUER = originalIssuer;
        }
      });

      const provisionOidc = async (dto: ProvisionServerDto): Promise<string> => {
        mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
        mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
        (mockProvider.provisionServer as jest.Mock).mockResolvedValue(mockProvisionedServer);
        mockClientsService.create.mockResolvedValue({
          ...mockClient,
          authenticationType: AuthenticationType.OIDC,
          apiKey: undefined,
        });
        mockProvisioningReferencesRepository.create.mockResolvedValue(mockProvisioningReference);

        await service.provisionServer(dto);

        const provisionCall = (mockProvider.provisionServer as jest.Mock).mock.calls[0][0];

        return Buffer.from(provisionCall.userData, 'base64').toString('utf-8');
      };

      it('should provision a server with OIDC authentication', async () => {
        process.env.OIDC_ISSUER = 'https://idp.example.com/realms/test';

        const userData = await provisionOidc({
          ...provisionDto,
          authenticationType: AuthenticationType.OIDC,
          oidcClientId: 'oidc-client-id',
          oidcClientSecret: 'oidc-client-secret',
        });

        expect(userData).toContain('AUTHENTICATION_METHOD: oidc');
        expect(userData).toContain('OIDC_ISSUER: "https://idp.example.com/realms/test"');
        // OFFLINE validation pinned to the controller's own client; the manager never receives the client secret.
        expect(userData).toContain('OIDC_TOKEN_VALIDATION: OFFLINE');
        expect(userData).toContain('OIDC_AUTHORIZED_PARTIES: "oidc-client-id"');
        expect(userData).not.toContain('OIDC_CLIENT_SECRET');
        expect(userData).not.toContain('oidc-client-secret');
        expect(userData).not.toContain('KEYCLOAK_');
        expect(userData).not.toContain('STATIC_API_KEY:');
        expect(mockClientsService.create).toHaveBeenCalledWith(
          expect.objectContaining({
            authenticationType: AuthenticationType.OIDC,
            oidcClientId: 'oidc-client-id',
            oidcClientSecret: 'oidc-client-secret',
          }),
          { userId: undefined, userRole: undefined, isApiKeyAuth: false },
        );
      });

      it('should prefer the per-provision issuer over OIDC_ISSUER', async () => {
        process.env.OIDC_ISSUER = 'https://idp.example.com/realms/test';

        const userData = await provisionOidc({
          ...provisionDto,
          authenticationType: AuthenticationType.OIDC,
          oidcClientId: 'oidc-client-id',
          oidcClientSecret: 'oidc-client-secret',
          oidcIssuer: 'https://other-idp.example.org/realms/x',
        });

        expect(userData).toContain('OIDC_ISSUER: "https://other-idp.example.org/realms/x"');
      });

      it('should emit values as single-line JSON-quoted values with escaped compose interpolation', async () => {
        process.env.OIDC_ISSUER = 'https://idp.example.com/realms/test';

        const userData = await provisionOidc({
          ...provisionDto,
          authenticationType: AuthenticationType.OIDC,
          oidcClientId: 'a$b"c\nDOCKER_COMPOSE_EOF\nINJECTED: x',
          oidcClientSecret: 'oidc-client-secret',
        });
        const lines = userData.split('\n').filter((line) => line.includes('OIDC_AUTHORIZED_PARTIES:'));

        expect(lines).toHaveLength(1);
        expect(lines[0].trim()).toBe('OIDC_AUTHORIZED_PARTIES: "a$$b\\"c\\nDOCKER_COMPOSE_EOF\\nINJECTED: x"');
        expect(userData.split('\n').some((line) => line.trim().startsWith('INJECTED:'))).toBe(false);
        expect(userData.split('\n').filter((line) => line.trim() === 'DOCKER_COMPOSE_EOF')).toHaveLength(1);
      });

      it('should reject OIDC provisioning without credentials', async () => {
        process.env.OIDC_ISSUER = 'https://idp.example.com/realms/test';
        mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
        mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);

        await expect(
          service.provisionServer({ ...provisionDto, authenticationType: AuthenticationType.OIDC }),
        ).rejects.toThrow('OIDC client ID and secret are required for OIDC authentication type');
      });

      it('should reject OIDC provisioning when no issuer is configured', async () => {
        delete process.env.OIDC_ISSUER;
        mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
        mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);

        await expect(
          service.provisionServer({
            ...provisionDto,
            authenticationType: AuthenticationType.OIDC,
            oidcClientId: 'oidc-client-id',
            oidcClientSecret: 'oidc-client-secret',
          }),
        ).rejects.toThrow('OIDC issuer is required because OIDC_ISSUER is not configured on the controller');
      });
    });

    it('should emit GIT_REPOSITORY_SETUP_MODE for empty git provisioning and omit clone credentials', async () => {
      const emptyGitDto: ProvisionServerDto = {
        ...provisionDto,
        gitRepositorySetupMode: GitRepositorySetupMode.EMPTY,
        gitRepositoryUrl: 'https://github.com/user/repo.git',
        gitUsername: 'user',
        gitToken: 'token',
      };

      mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.provisionServer as jest.Mock).mockResolvedValue(mockProvisionedServer);
      mockClientsService.create.mockResolvedValue(mockClient);
      mockProvisioningReferencesRepository.create.mockResolvedValue(mockProvisioningReference);

      await service.provisionServer(emptyGitDto);

      const provisionCall = (mockProvider.provisionServer as jest.Mock).mock.calls[0][0];
      const userData = Buffer.from(provisionCall.userData, 'base64').toString('utf-8');

      expect(userData).toContain('GIT_REPOSITORY_SETUP_MODE: empty');
      expect(userData).not.toContain('GIT_REPOSITORY_URL:');
      expect(userData).not.toContain('GIT_USERNAME:');
      expect(userData).not.toContain('GIT_TOKEN:');
    });

    it('should use provided API key if given', async () => {
      const dtoWithApiKey: ProvisionServerDto = {
        ...provisionDto,
        apiKey: 'custom-api-key-123',
      };

      mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.provisionServer as jest.Mock).mockResolvedValue(mockProvisionedServer);
      mockClientsService.create.mockResolvedValue(mockClient);
      mockProvisioningReferencesRepository.create.mockResolvedValue(mockProvisioningReference);

      await service.provisionServer(dtoWithApiKey);

      expect(mockClientsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          apiKey: 'custom-api-key-123',
        }),
        { userId: undefined, userRole: undefined, isApiKeyAuth: false },
      );
    });

    it('should generate API key if not provided for API_KEY authentication', async () => {
      mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.provisionServer as jest.Mock).mockResolvedValue(mockProvisionedServer);
      mockClientsService.create.mockResolvedValue(mockClient);
      mockProvisioningReferencesRepository.create.mockResolvedValue(mockProvisioningReference);

      await service.provisionServer(provisionDto);

      const createCall = mockClientsService.create.mock.calls[0][0];

      expect(createCall.apiKey).toBeDefined();
      expect(createCall.apiKey).toHaveLength(32); // API_KEY_LENGTH
      expect(typeof createCall.apiKey).toBe('string');
    });

    it('should throw BadRequestException when provider is not available', async () => {
      mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(false);
      mockProvisioningProviderFactory.getRegisteredTypes.mockReturnValue(['aws']);

      await expect(service.provisionServer(provisionDto)).rejects.toThrow(BadRequestException);
      await expect(service.provisionServer(provisionDto)).rejects.toThrow("Provider type 'hetzner' is not available");
    });

    it('should include authentication configuration in user data', async () => {
      mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.provisionServer as jest.Mock).mockResolvedValue(mockProvisionedServer);
      mockClientsService.create.mockResolvedValue(mockClient);
      mockProvisioningReferencesRepository.create.mockResolvedValue(mockProvisioningReference);

      await service.provisionServer(provisionDto);

      const provisionCall = (mockProvider.provisionServer as jest.Mock).mock.calls[0][0];

      expect(provisionCall.userData).toBeDefined();
      const decodedUserData = Buffer.from(provisionCall.userData, 'base64').toString('utf-8');

      expect(decodedUserData).toContain('agent-manager');
      expect(decodedUserData).toContain('docker-compose.yml');
    });

    it('should embed AUTO_ENRICH_ENABLED_GLOBAL in user data when provided', async () => {
      mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.provisionServer as jest.Mock).mockResolvedValue(mockProvisionedServer);
      mockClientsService.create.mockResolvedValue(mockClient);
      mockProvisioningReferencesRepository.create.mockResolvedValue(mockProvisioningReference);

      await service.provisionServer({ ...provisionDto, autoEnrichEnabledGlobal: 'false' });

      const provisionCall = (mockProvider.provisionServer as jest.Mock).mock.calls[0][0];
      const decodedUserData = Buffer.from(provisionCall.userData, 'base64').toString('utf-8');

      expect(decodedUserData).toContain('AUTO_ENRICH_ENABLED_GLOBAL: false');
    });

    it('should attach agent workers to the manager network and enable the agent context MCP', async () => {
      mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.provisionServer as jest.Mock).mockResolvedValue(mockProvisionedServer);
      mockClientsService.create.mockResolvedValue(mockClient);
      mockProvisioningReferencesRepository.create.mockResolvedValue(mockProvisioningReference);

      await service.provisionServer(provisionDto);
      await service.provisionServer(provisionDto);

      const [first, second] = (mockProvider.provisionServer as jest.Mock).mock.calls.map((call) =>
        Buffer.from(call[0].userData, 'base64').toString('utf-8'),
      );
      const secretOf = (userData: string) => /AGENT_CONTEXT_TOKEN_SECRET: ([A-Za-z0-9_-]{43})\n/.exec(userData)?.[1];

      expect(first).toContain('AGENT_DOCKER_NETWORK: agent-manager-network');
      expect(first).toContain('AGENT_CONTEXT_MCP_MANAGER_URL: http://agent-manager-api:3000/api');
      expect(first).toContain('name: agent-manager-network');
      expect(secretOf(first)).toBeDefined();
      expect(secretOf(first)).not.toBe(secretOf(second));
    });

    it('should embed AUTO_ENRICH_VECTOR_MAX_COSINE_DISTANCE in user data when provided', async () => {
      mockProvisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.provisionServer as jest.Mock).mockResolvedValue(mockProvisionedServer);
      mockClientsService.create.mockResolvedValue(mockClient);
      mockProvisioningReferencesRepository.create.mockResolvedValue(mockProvisioningReference);

      await service.provisionServer({ ...provisionDto, autoEnrichVectorMaxCosineDistance: 0.45 });

      const provisionCall = (mockProvider.provisionServer as jest.Mock).mock.calls[0][0];
      const decodedUserData = Buffer.from(provisionCall.userData, 'base64').toString('utf-8');

      expect(decodedUserData).toContain('AUTO_ENRICH_VECTOR_MAX_COSINE_DISTANCE: 0.45');
    });
  });

  describe('deleteProvisionedServer', () => {
    it('should delete server from provider and remove client', async () => {
      mockProvisioningReferencesRepository.findByClientId.mockResolvedValue(mockProvisioningReference);
      mockProvisioningProviderFactory.hasProvider.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.deleteServer as jest.Mock).mockResolvedValue(undefined);
      mockClientsService.remove.mockResolvedValue(undefined);

      await service.deleteProvisionedServer('client-uuid');

      expect(mockProvisioningReferencesRepository.findByClientId).toHaveBeenCalledWith('client-uuid');
      expect(mockProvisioningProviderFactory.hasProvider).toHaveBeenCalledWith('hetzner');
      expect(mockProvider.deleteServer).toHaveBeenCalledWith('server-123', { notify: mockNotify });
      expect(mockClientsService.remove).toHaveBeenCalledWith('client-uuid', { isApiKeyAuth: true });
    });

    it('should continue with client deletion even if server deletion fails', async () => {
      mockProvisioningReferencesRepository.findByClientId.mockResolvedValue(mockProvisioningReference);
      mockProvisioningProviderFactory.hasProvider.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.deleteServer as jest.Mock).mockRejectedValue(new Error('Server deletion failed'));
      mockClientsService.remove.mockResolvedValue(undefined);

      await service.deleteProvisionedServer('client-uuid');

      expect(mockProvider.deleteServer).toHaveBeenCalled();
      expect(mockClientsService.remove).toHaveBeenCalledWith('client-uuid', { isApiKeyAuth: true });
    });

    it('should skip server deletion if provider is not available', async () => {
      mockProvisioningReferencesRepository.findByClientId.mockResolvedValue(mockProvisioningReference);
      mockProvisioningProviderFactory.hasProvider.mockReturnValue(false);
      mockClientsService.remove.mockResolvedValue(undefined);

      await service.deleteProvisionedServer('client-uuid');

      expect(mockProvider.deleteServer).not.toHaveBeenCalled();
      expect(mockClientsService.remove).toHaveBeenCalledWith('client-uuid', { isApiKeyAuth: true });
    });

    it('should throw BadRequestException when provisioning reference is not found', async () => {
      mockProvisioningReferencesRepository.findByClientId.mockResolvedValue(null);

      await expect(service.deleteProvisionedServer('client-uuid')).rejects.toThrow(BadRequestException);
      await expect(service.deleteProvisionedServer('client-uuid')).rejects.toThrow(
        'No provisioning reference found for client client-uuid',
      );
    });
  });

  describe('getServerInfo', () => {
    it('should return fresh server information from provider', async () => {
      mockProvisioningReferencesRepository.findByClientId.mockResolvedValue(mockProvisioningReference);
      mockProvisioningProviderFactory.hasProvider.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.getServerInfo as jest.Mock).mockResolvedValue(mockServerInfo);
      mockProvisioningReferencesRepository.update.mockResolvedValue(mockProvisioningReference);

      const result = await service.getServerInfo('client-uuid');

      expect(result).toEqual({
        serverId: 'server-123',
        serverName: 'test-server',
        publicIp: '1.2.3.4',
        privateIp: '10.0.0.1',
        serverStatus: 'running',
        providerType: 'hetzner',
      });

      expect(mockProvider.getServerInfo).toHaveBeenCalledWith('server-123');
      expect(mockProvisioningReferencesRepository.update).toHaveBeenCalledWith('ref-uuid', {
        publicIp: '1.2.3.4',
        privateIp: '10.0.0.1',
        serverName: 'test-server',
      });
    });

    it('should return stored information when provider is not available', async () => {
      mockProvisioningReferencesRepository.findByClientId.mockResolvedValue(mockProvisioningReference);
      mockProvisioningProviderFactory.hasProvider.mockReturnValue(false);

      const result = await service.getServerInfo('client-uuid');

      expect(result).toEqual({
        serverId: 'server-123',
        serverName: 'test-server',
        publicIp: '1.2.3.4',
        privateIp: '10.0.0.1',
        providerType: 'hetzner',
      });

      expect(mockProvider.getServerInfo).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when provisioning reference is not found', async () => {
      mockProvisioningReferencesRepository.findByClientId.mockResolvedValue(null);

      await expect(service.getServerInfo('client-uuid')).rejects.toThrow(NotFoundException);
      await expect(service.getServerInfo('client-uuid')).rejects.toThrow(
        'No provisioning reference found for client client-uuid',
      );
    });

    it('should handle server without private IP', async () => {
      const referenceWithoutPrivateIp = {
        ...mockProvisioningReference,
        privateIp: undefined,
      };
      const serverInfoWithoutPrivateIp = {
        ...mockServerInfo,
        privateIp: undefined,
      };

      mockProvisioningReferencesRepository.findByClientId.mockResolvedValue(referenceWithoutPrivateIp);
      mockProvisioningProviderFactory.hasProvider.mockReturnValue(true);
      mockProvisioningProviderFactory.getProvider.mockReturnValue(mockProvider);
      (mockProvider.getServerInfo as jest.Mock).mockResolvedValue(serverInfoWithoutPrivateIp);
      mockProvisioningReferencesRepository.update.mockResolvedValue(referenceWithoutPrivateIp);

      const result = await service.getServerInfo('client-uuid');

      expect(result.privateIp).toBeUndefined();
    });
  });
});
