import { ConfigResponseDto } from '@forepath/agenstra/backend/feature-agent-manager';
import {
  AuthenticationType,
  ClientEntity,
  ClientUserRole,
  ClientUsersRepository,
  OidcClientCredentialsService,
  UserRole,
} from '@forepath/identity/backend';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

// Test-only PKI builder of the identity domain.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { createTestPki } from '../../../../../../identity/backend/util-auth/src/lib/mtls/testing/mtls-test-pki';
import { CreateClientDto } from '../dto/create-client.dto';
import { UpdateClientDto } from '../dto/update-client.dto';
import { ProvisioningReferenceEntity } from '../entities/provisioning-reference.entity';
import { AgenstraNotificationPublisher } from '../notifications/agenstra-notification.publisher';
import { ClientsRepository } from '../repositories/clients.repository';
import { ProvisioningReferencesRepository } from '../repositories/provisioning-references.repository';
import { AgenstraSearchIndexService } from '../search/agenstra-search-index.service';
import { validateClientEndpointWithDnsOrThrow } from '../utils/client-endpoint-security';

import { ClientAgentProxyService } from './client-agent-proxy.service';
import { ClientsService } from './clients.service';
import { StatisticsService } from './statistics.service';

jest.mock('../utils/client-endpoint-security', () => ({
  ...jest.requireActual('../utils/client-endpoint-security'),
  validateClientEndpointWithDnsOrThrow: jest.fn().mockResolvedValue(undefined),
}));

const TRUSTED_OIDC_ISSUER = 'https://idp.example.com/realms/test';

describe('ClientsService', () => {
  let service: ClientsService;
  let repository: jest.Mocked<ClientsRepository>;
  let oidcClientCredentialsService: jest.Mocked<OidcClientCredentialsService>;
  let clientAgentProxyService: jest.Mocked<ClientAgentProxyService>;
  let provisioningReferencesRepository: jest.Mocked<ProvisioningReferencesRepository>;
  let clientUsersRepository: jest.Mocked<ClientUsersRepository>;
  const originalAuthMethod = process.env.AUTHENTICATION_METHOD;
  const originalStaticApiKey = process.env.STATIC_API_KEY;
  const mockClient: ClientEntity = {
    id: 'test-uuid',
    name: 'Test Client',
    description: 'Test Description',
    endpoint: 'https://example.com/api',
    authenticationType: AuthenticationType.API_KEY,
    apiKey: 'test-api-key-123',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  };
  const mockOidcClient: ClientEntity = {
    id: 'oidc-client-uuid',
    name: 'OIDC Client',
    description: 'OIDC Client Description',
    endpoint: 'https://example.com/api',
    authenticationType: AuthenticationType.OIDC,
    oidcClientId: 'oidc-client-id',
    oidcClientSecret: 'oidc-client-secret',
    oidcIssuer: null,
    oidcScope: null,
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  };
  const mockRepository = {
    findByIdOrThrow: jest.fn(),
    findById: jest.fn(),
    findByName: jest.fn(),
    findAll: jest.fn(),
    findAllIds: jest.fn(),
    findAllEndpoints: jest.fn().mockResolvedValue([]),
    findIdsByCreatorId: jest.fn(),
    findAllFiltered: jest.fn(),
    findByIdsOrdered: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const mockOidcClientCredentialsService = {
    getAccessToken: jest.fn(),
    clearCache: jest.fn(),
    clearAllCache: jest.fn(),
  };
  const mockClientAgentProxyService = {
    getClientConfig: jest.fn(),
  };
  const mockProvisioningReferencesRepository = {
    findByClientId: jest.fn(),
  };
  const mockClientUsersRepository = {
    findUserClientAccess: jest.fn(),
    findByUserId: jest.fn(),
  };
  const mockStatisticsService = {
    recordEntityCreated: jest.fn().mockResolvedValue(undefined),
    recordEntityUpdated: jest.fn().mockResolvedValue(undefined),
    recordEntityDeleted: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    // Avoid host STATIC_API_KEY / AUTHENTICATION_METHOD flipping isApiKeyMode() on.
    delete process.env.AUTHENTICATION_METHOD;
    delete process.env.STATIC_API_KEY;
    process.env.OIDC_ISSUER = TRUSTED_OIDC_ISSUER;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClientsService,
        {
          provide: ClientsRepository,
          useValue: mockRepository,
        },
        {
          provide: OidcClientCredentialsService,
          useValue: mockOidcClientCredentialsService,
        },
        {
          provide: ClientAgentProxyService,
          useValue: mockClientAgentProxyService,
        },
        {
          provide: ProvisioningReferencesRepository,
          useValue: mockProvisioningReferencesRepository,
        },
        {
          provide: ClientUsersRepository,
          useValue: mockClientUsersRepository,
        },
        {
          provide: StatisticsService,
          useValue: mockStatisticsService,
        },
        {
          provide: AgenstraNotificationPublisher,
          useValue: {
            publishClient: jest.fn(),
            publishTicket: jest.fn(),
            publishFilterRule: jest.fn(),
            publish: jest.fn(),
          },
        },
        {
          provide: AgenstraSearchIndexService,
          useValue: {
            upsertSafe: jest.fn().mockResolvedValue(undefined),
            deleteSafe: jest.fn().mockResolvedValue(undefined),
            isEnabled: jest.fn().mockReturnValue(false),
          },
        },
      ],
    }).compile();

    service = module.get<ClientsService>(ClientsService);
    repository = module.get(ClientsRepository);
    oidcClientCredentialsService = module.get(OidcClientCredentialsService);
    clientAgentProxyService = module.get(ClientAgentProxyService);
    provisioningReferencesRepository = module.get(ProvisioningReferencesRepository);
    clientUsersRepository = module.get(ClientUsersRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
    delete process.env.OIDC_ISSUER;

    if (originalAuthMethod === undefined) {
      delete process.env.AUTHENTICATION_METHOD;
    } else {
      process.env.AUTHENTICATION_METHOD = originalAuthMethod;
    }

    if (originalStaticApiKey === undefined) {
      delete process.env.STATIC_API_KEY;
    } else {
      process.env.STATIC_API_KEY = originalStaticApiKey;
    }
  });

  describe('create', () => {
    it('should create new client with auto-generated API key for API_KEY type', async () => {
      const createDto: CreateClientDto = {
        name: 'New Client',
        description: 'New Description',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.API_KEY,
      };
      const createdClient: ClientEntity = {
        ...mockClient,
        name: createDto.name,
        description: createDto.description,
        endpoint: createDto.endpoint,
        authenticationType: createDto.authenticationType,
        apiKey: 'generated-api-key',
      };

      mockRepository.findByName.mockResolvedValue(null);
      repository.create.mockResolvedValue(createdClient);

      const result = await service.create(createDto);

      expect(result.id).toBe(mockClient.id);
      expect(result.name).toBe(createDto.name);
      expect(result.description).toBe(createDto.description);
      expect(result.endpoint).toBe(createDto.endpoint);
      expect(result.authenticationType).toBe(AuthenticationType.API_KEY);
      expect(result.apiKey).toBeDefined();
      expect(result.apiKey?.length).toBeGreaterThan(0);
      expect(typeof result.apiKey).toBe('string');
      expect(repository.findByName).toHaveBeenCalledWith(createDto.name);
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: createDto.name,
          description: createDto.description,
          endpoint: createDto.endpoint,
          authenticationType: createDto.authenticationType,
          apiKey: expect.any(String),
          userId: null,
        }),
      );
      expect(mockStatisticsService.recordEntityCreated).toHaveBeenCalledWith(
        expect.anything(),
        expect.any(String),
        {},
        undefined,
      );
    });

    it('should create client with OIDC credentials for OIDC type', async () => {
      const createDto: CreateClientDto = {
        name: 'New Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.OIDC,
        oidcClientId: 'oidc-client-id',
        oidcClientSecret: 'oidc-client-secret',
        oidcScope: ' manager:access ',
      };
      const createdClient: ClientEntity = {
        ...mockOidcClient,
        name: createDto.name,
        endpoint: createDto.endpoint,
        authenticationType: createDto.authenticationType,
        oidcScope: 'manager:access',
      };

      mockRepository.findByName.mockResolvedValue(null);
      repository.create.mockResolvedValue(createdClient);

      const result = await service.create(createDto);

      expect(result.name).toBe(createDto.name);
      expect(result.authenticationType).toBe(AuthenticationType.OIDC);
      expect(result.apiKey).toBeUndefined();
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: createDto.name,
          description: undefined,
          endpoint: createDto.endpoint,
          authenticationType: createDto.authenticationType,
          apiKey: undefined,
          oidcClientId: createDto.oidcClientId,
          oidcClientSecret: createDto.oidcClientSecret,
          oidcIssuer: null,
          oidcScope: 'manager:access',
          userId: null,
        }),
      );
      // Default (operator configured) issuer is trusted: no SSRF validation.
      expect(validateClientEndpointWithDnsOrThrow).not.toHaveBeenCalled();
    });

    it('should validate a per-client OIDC issuer with the client endpoint SSRF policy', async () => {
      const createDto: CreateClientDto = {
        name: 'New Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.OIDC,
        oidcClientId: 'oidc-client-id',
        oidcClientSecret: 'oidc-client-secret',
        oidcIssuer: 'https://other-idp.example.org/realms/x',
      };

      mockRepository.findByName.mockResolvedValue(null);
      repository.create.mockResolvedValue({ ...mockOidcClient, oidcIssuer: createDto.oidcIssuer });

      await service.create(createDto);

      expect(validateClientEndpointWithDnsOrThrow).toHaveBeenCalledWith('https://other-idp.example.org/realms/x');
    });

    it('should reject a per-client OIDC issuer that violates the SSRF policy', async () => {
      (validateClientEndpointWithDnsOrThrow as jest.Mock).mockRejectedValueOnce(
        new BadRequestException('Client endpoint must not target private or loopback IP ranges'),
      );
      mockRepository.findByName.mockResolvedValue(null);

      await expect(
        service.create({
          name: 'New Client',
          endpoint: 'https://example.com/api',
          authenticationType: AuthenticationType.OIDC,
          oidcClientId: 'oidc-client-id',
          oidcClientSecret: 'oidc-client-secret',
          oidcIssuer: 'http://169.254.169.254/latest',
        }),
      ).rejects.toThrow('Client endpoint must not target private or loopback IP ranges');
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('should require an issuer when OIDC_ISSUER is not configured', async () => {
      delete process.env.OIDC_ISSUER;
      mockRepository.findByName.mockResolvedValue(null);

      await expect(
        service.create({
          name: 'New Client',
          endpoint: 'https://example.com/api',
          authenticationType: AuthenticationType.OIDC,
          oidcClientId: 'oidc-client-id',
          oidcClientSecret: 'oidc-client-secret',
        }),
      ).rejects.toThrow('OIDC issuer is required because OIDC_ISSUER is not configured on the controller');
    });

    describe('mtls', () => {
      const pki = createTestPki();

      it('should store a validated certificate / key pair and never return the key', async () => {
        const createDto: CreateClientDto = {
          name: 'mTLS Client',
          endpoint: 'https://manager.example.com',
          authenticationType: AuthenticationType.MTLS,
          mtlsCertificate: pki.client.pem,
          mtlsPrivateKey: pki.client.privateKeyPem,
        };

        mockRepository.findByName.mockResolvedValue(null);
        repository.create.mockImplementation(async (data) => ({ ...mockClient, ...data }) as ClientEntity);

        const result = await service.create(createDto);

        expect(repository.create).toHaveBeenCalledWith(
          expect.objectContaining({
            authenticationType: AuthenticationType.MTLS,
            apiKey: undefined,
            mtlsCertificate: pki.client.pem,
            mtlsPrivateKey: pki.client.privateKeyPem,
          }),
        );
        expect(result.apiKey).toBeUndefined();
        expect(result.mtlsCertificate).toEqual({
          fingerprint256: pki.client.fingerprint256,
          commonName: 'api-client',
          validTo: expect.any(String),
        });
        expect(JSON.stringify(result)).not.toContain('PRIVATE KEY');
      });

      it.each([
        [{}, 'Client certificate and private key are required for the mtls authentication type'],
        [{ mtlsCertificate: 'x' }, 'Client certificate and private key are required for the mtls authentication type'],
        [
          { mtlsCertificate: pki.client.pem, mtlsPrivateKey: pki.foreignClient.privateKeyPem },
          'The private key does not belong to the client certificate (the leaf certificate must come first).',
        ],
      ])('should reject invalid credentials %#', async (credentials, message) => {
        mockRepository.findByName.mockResolvedValue(null);

        await expect(
          service.create({
            name: 'mTLS Client',
            endpoint: 'https://manager.example.com',
            authenticationType: AuthenticationType.MTLS,
            ...credentials,
          }),
        ).rejects.toThrow(new BadRequestException(message));
        expect(repository.create).not.toHaveBeenCalled();
      });
    });

    it('should throw BadRequestException when OIDC type is missing credentials', async () => {
      const createDto: CreateClientDto = {
        name: 'New Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.OIDC,
      };

      mockRepository.findByName.mockResolvedValue(null);

      await expect(service.create(createDto)).rejects.toThrow(BadRequestException);
      await expect(service.create(createDto)).rejects.toThrow(
        'OIDC client ID and client secret are required for OIDC authentication type',
      );
    });

    it('should create client without description', async () => {
      const createDto: CreateClientDto = {
        name: 'New Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.API_KEY,
      };
      const createdClient: ClientEntity = {
        ...mockClient,
        name: createDto.name,
        endpoint: createDto.endpoint,
        authenticationType: createDto.authenticationType,
        description: undefined,
      };

      mockRepository.findByName.mockResolvedValue(null);
      repository.create.mockResolvedValue(createdClient);

      const result = await service.create(createDto);

      expect(result.name).toBe(createDto.name);
      expect(result.description).toBeUndefined();
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: createDto.name,
          description: undefined,
          endpoint: createDto.endpoint,
          authenticationType: createDto.authenticationType,
          apiKey: expect.any(String),
          userId: null,
        }),
      );
    });

    it('should create client with provided API key', async () => {
      const providedApiKey = 'custom-api-key-12345';
      const createDto: CreateClientDto = {
        name: 'New Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.API_KEY,
        apiKey: providedApiKey,
      };
      const createdClient: ClientEntity = {
        ...mockClient,
        name: createDto.name,
        endpoint: createDto.endpoint,
        authenticationType: createDto.authenticationType,
        apiKey: providedApiKey,
      };

      mockRepository.findByName.mockResolvedValue(null);
      repository.create.mockResolvedValue(createdClient);

      const result = await service.create(createDto);

      expect(result.apiKey).toBe(providedApiKey);
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: createDto.name,
          description: undefined,
          endpoint: createDto.endpoint,
          authenticationType: createDto.authenticationType,
          apiKey: providedApiKey,
          userId: null,
        }),
      );
    });

    it('should throw BadRequestException when client name already exists', async () => {
      const createDto: CreateClientDto = {
        name: 'Existing Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.API_KEY,
      };

      mockRepository.findByName.mockResolvedValue(mockClient);

      await expect(service.create(createDto)).rejects.toThrow(BadRequestException);
      await expect(service.create(createDto)).rejects.toThrow("Client with name 'Existing Client' already exists");
    });
  });

  describe('sharedManagerWorkspaceCount', () => {
    it('counts other workspaces on the same agent-manager for administrative viewers', async () => {
      mockRepository.findAll.mockResolvedValue([mockClient]);
      mockRepository.findAllEndpoints.mockResolvedValueOnce([
        { id: mockClient.id, endpoint: mockClient.endpoint },
        { id: 'other-1', endpoint: 'HTTPS://example.com/api/' },
        { id: 'other-2', endpoint: 'https://another.example.com' },
      ]);
      mockProvisioningReferencesRepository.findByClientId.mockResolvedValue(null);

      const [dto] = await service.findAll(10, 0, undefined, undefined, true);

      expect(dto.sharedManagerWorkspaceCount).toBe(1);
    });

    it('omits the count for regular users', async () => {
      const ownClient: ClientEntity = { ...mockClient, userId: 'user-1' };

      mockRepository.findAll.mockResolvedValue([ownClient]);
      mockRepository.findById.mockResolvedValue(ownClient);
      mockClientUsersRepository.findByUserId.mockResolvedValue([]);
      mockClientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      clientAgentProxyService.getClientConfig.mockResolvedValue(undefined);
      mockProvisioningReferencesRepository.findByClientId.mockResolvedValue(null);

      const [dto] = await service.findAll(10, 0, 'user-1', UserRole.USER, false);

      expect(dto.sharedManagerWorkspaceCount).toBeUndefined();
      expect(mockRepository.findAllEndpoints).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('should return array of clients with config and isAutoProvisioned set correctly', async () => {
      const clients = [mockClient];
      const mockConfig: ConfigResponseDto = {
        gitRepositoryUrl: 'https://github.com/user/repo.git',
        agentTypes: [
          {
            type: 'opencode',
            displayName: 'Cursor',
            capabilities: {
              transport: 'opencode-http',
              supportsChat: true,
              supportsStreaming: true,
              supportsToolEvents: true,
              supportsQuestions: true,
            },
          },
        ],
      };
      const mockProvisioningReference: ProvisioningReferenceEntity = {
        id: 'ref-uuid',
        clientId: mockClient.id,
        providerType: 'hetzner',
        serverId: 'server-123',
        createdAt: new Date(),
        updatedAt: new Date(),
      } as ProvisioningReferenceEntity;

      mockRepository.findAll.mockResolvedValue(clients);
      clientAgentProxyService.getClientConfig.mockResolvedValue(mockConfig);
      provisioningReferencesRepository.findByClientId.mockResolvedValue(mockProvisioningReference);

      const result = await service.findAll(10, 0, undefined, undefined, true);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(mockClient.id);
      expect(result[0]).not.toHaveProperty('apiKey');
      expect(result[0].config).toEqual(mockConfig);
      expect(result[0].isAutoProvisioned).toBe(true);
      expect(repository.findAll).toHaveBeenCalledWith(10, 0);
      expect(clientAgentProxyService.getClientConfig).toHaveBeenCalledWith(mockClient.id);
      expect(provisioningReferencesRepository.findByClientId).toHaveBeenCalledWith(mockClient.id);
    });

    it('should set isAutoProvisioned to false when no provisioning reference exists', async () => {
      const clients = [mockClient];

      mockRepository.findAll.mockResolvedValue(clients);
      clientAgentProxyService.getClientConfig.mockResolvedValue(undefined);
      provisioningReferencesRepository.findByClientId.mockResolvedValue(null);

      const result = await service.findAll(10, 0, undefined, undefined, true);

      expect(result).toHaveLength(1);
      expect(result[0].isAutoProvisioned).toBe(false);
      expect(provisioningReferencesRepository.findByClientId).toHaveBeenCalledWith(mockClient.id);
    });

    it('should return clients without config if fetch fails', async () => {
      const clients = [mockClient];

      mockRepository.findAll.mockResolvedValue(clients);
      clientAgentProxyService.getClientConfig.mockResolvedValue(undefined);
      provisioningReferencesRepository.findByClientId.mockResolvedValue(null);

      const result = await service.findAll(10, 0, undefined, undefined, true);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(mockClient.id);
      expect(result[0].config).toBeUndefined();
      expect(result[0].isAutoProvisioned).toBe(false);
      expect(repository.findAll).toHaveBeenCalledWith(10, 0);
    });

    it('should use default pagination values', async () => {
      const clients = [mockClient];

      mockRepository.findAll.mockResolvedValue(clients);
      clientAgentProxyService.getClientConfig.mockResolvedValue(undefined);
      provisioningReferencesRepository.findByClientId.mockResolvedValue(null);

      await service.findAll(10, 0, undefined, undefined, true);

      expect(repository.findAll).toHaveBeenCalledWith(10, 0);
    });

    it('should set canManageWorkspaceConfiguration to false for plain client_users user', async () => {
      const clientForList: ClientEntity = { ...mockClient, userId: 'other-creator' };

      mockRepository.findAll.mockResolvedValue([clientForList]);
      mockRepository.findById.mockResolvedValue(clientForList);
      clientUsersRepository.findByUserId.mockResolvedValue([
        { clientId: clientForList.id, userId: 'member-1', role: ClientUserRole.USER } as any,
      ]);
      mockClientUsersRepository.findUserClientAccess.mockResolvedValue({
        userId: 'member-1',
        clientId: clientForList.id,
        role: ClientUserRole.USER,
      } as any);
      clientAgentProxyService.getClientConfig.mockResolvedValue(undefined);
      provisioningReferencesRepository.findByClientId.mockResolvedValue(null);

      const result = await service.findAll(10, 0, 'member-1', UserRole.USER, false);

      expect(result).toHaveLength(1);
      expect(result[0].canManageWorkspaceConfiguration).toBe(false);
    });
  });

  describe('findOne', () => {
    it('fails closed when neither API key authentication nor a user principal is present', async () => {
      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      mockRepository.findById.mockResolvedValue(mockClient);

      await expect(service.findOne('test-uuid')).rejects.toThrow(ForbiddenException);
      await expect(service.findOne('test-uuid', 'user-1')).rejects.toThrow(ForbiddenException);
      await expect(service.update('test-uuid', { name: 'Renamed' })).rejects.toThrow(ForbiddenException);
      await expect(service.remove('test-uuid')).rejects.toThrow(ForbiddenException);
      expect(repository.update).not.toHaveBeenCalled();
      expect(repository.delete).not.toHaveBeenCalled();
    });

    it('should return client by id with config and isAutoProvisioned set correctly', async () => {
      const mockConfig: ConfigResponseDto = {
        gitRepositoryUrl: 'https://github.com/user/repo.git',
        agentTypes: [
          {
            type: 'opencode',
            displayName: 'Cursor',
            capabilities: {
              transport: 'opencode-http',
              supportsChat: true,
              supportsStreaming: true,
              supportsToolEvents: true,
              supportsQuestions: true,
            },
          },
        ],
      };
      const mockProvisioningReference: ProvisioningReferenceEntity = {
        id: 'ref-uuid',
        clientId: mockClient.id,
        providerType: 'hetzner',
        serverId: 'server-123',
        createdAt: new Date(),
        updatedAt: new Date(),
      } as ProvisioningReferenceEntity;

      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      clientAgentProxyService.getClientConfig.mockResolvedValue(mockConfig);
      mockProvisioningReferencesRepository.findByClientId.mockResolvedValue(mockProvisioningReference);

      const result = await service.findOne('test-uuid', undefined, undefined, true);

      expect(result.id).toBe(mockClient.id);
      expect(result).not.toHaveProperty('apiKey');
      expect(result.config).toEqual(mockConfig);
      expect(result.isAutoProvisioned).toBe(true);
      expect(repository.findByIdOrThrow).toHaveBeenCalledWith('test-uuid');
      expect(clientAgentProxyService.getClientConfig).toHaveBeenCalledWith('test-uuid');
      expect(provisioningReferencesRepository.findByClientId).toHaveBeenCalledWith('test-uuid');
    });

    it('should set isAutoProvisioned to false when no provisioning reference exists', async () => {
      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      clientAgentProxyService.getClientConfig.mockResolvedValue(undefined);
      provisioningReferencesRepository.findByClientId.mockResolvedValue(null);

      const result = await service.findOne('test-uuid', undefined, undefined, true);

      expect(result.id).toBe(mockClient.id);
      expect(result.config).toBeUndefined();
      expect(result.isAutoProvisioned).toBe(false);
      expect(repository.findByIdOrThrow).toHaveBeenCalledWith('test-uuid');
      expect(provisioningReferencesRepository.findByClientId).toHaveBeenCalledWith('test-uuid');
    });
  });

  describe('update', () => {
    it('should update client with config', async () => {
      const updateDto: UpdateClientDto = {
        name: 'Updated Client',
        description: 'Updated Description',
      };
      const updatedClient = { ...mockClient, ...updateDto };
      const mockConfig: ConfigResponseDto = {
        gitRepositoryUrl: 'https://github.com/user/repo.git',
        agentTypes: [
          {
            type: 'opencode',
            displayName: 'Cursor',
            capabilities: {
              transport: 'opencode-http',
              supportsChat: true,
              supportsStreaming: true,
              supportsToolEvents: true,
              supportsQuestions: true,
            },
          },
        ],
      };

      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      mockRepository.findByName.mockResolvedValue(null);
      repository.update.mockResolvedValue(updatedClient);
      clientAgentProxyService.getClientConfig.mockResolvedValue(mockConfig);

      const result = await service.update('test-uuid', updateDto, undefined, undefined, true);

      expect(result.name).toBe(updateDto.name);
      expect(result.description).toBe(updateDto.description);
      expect(result.config).toEqual(mockConfig);
      expect(repository.update).toHaveBeenCalled();
      expect(clientAgentProxyService.getClientConfig).toHaveBeenCalledWith('test-uuid');
    });

    it('should update endpoint', async () => {
      const updateDto: UpdateClientDto = {
        endpoint: 'https://new-example.com/api',
        apiKey: 're-entered-key',
      };
      const updatedClient = { ...mockClient, endpoint: updateDto.endpoint };

      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      mockRepository.findByName.mockResolvedValue(null);
      mockRepository.findById.mockResolvedValue(mockClient);
      repository.update.mockResolvedValue(updatedClient);

      const result = await service.update('test-uuid', updateDto, undefined, undefined, true);

      expect(result.endpoint).toBe(updateDto.endpoint);
      expect(repository.update).toHaveBeenCalledWith(
        'test-uuid',
        expect.objectContaining({ endpoint: 'https://new-example.com/api', apiKey: 're-entered-key' }),
      );
    });

    describe('credential re-entry on target changes', () => {
      const arrangeBefore = (before: ClientEntity) => {
        mockRepository.findByIdOrThrow.mockResolvedValue(before);
        mockRepository.findByName.mockResolvedValue(null);
        mockRepository.findById.mockResolvedValue(before);
        repository.update.mockImplementation(async (_id, data) => ({ ...before, ...data }) as ClientEntity);
      };

      it('rejects an endpoint change of an API key workspace without a new API key', async () => {
        arrangeBefore(mockClient);

        await expect(
          service.update('test-uuid', { endpoint: 'https://attacker.example.net' }, undefined, undefined, true),
        ).rejects.toThrow(
          'The API key must be re-entered when the endpoint or authentication type of a workspace changes',
        );
        expect(repository.update).not.toHaveBeenCalled();
      });

      it('treats a cosmetically different endpoint as unchanged', async () => {
        arrangeBefore(mockClient);

        await service.update('test-uuid', { endpoint: 'HTTPS://Example.com/api/' }, undefined, undefined, true);

        expect(repository.update).toHaveBeenCalled();
      });

      it('rejects an endpoint change of an OIDC workspace without the client credentials', async () => {
        arrangeBefore(mockOidcClient);

        await expect(
          service.update('oidc-client-uuid', { endpoint: 'https://attacker.example.net' }, undefined, undefined, true),
        ).rejects.toThrow(BadRequestException);
        expect(repository.update).not.toHaveBeenCalled();
      });

      it('rejects an OIDC issuer change without the client credentials', async () => {
        arrangeBefore(mockOidcClient);

        await expect(
          service.update(
            'oidc-client-uuid',
            { oidcIssuer: 'https://other-idp.example.org/realms/x' },
            undefined,
            undefined,
            true,
          ),
        ).rejects.toThrow(/OIDC client ID and client secret must be re-entered/);
      });

      it('rejects an endpoint change of an mTLS workspace without the key material', async () => {
        const pki = createTestPki();

        arrangeBefore({
          ...mockClient,
          authenticationType: AuthenticationType.MTLS,
          mtlsCertificate: pki.client.pem,
          mtlsPrivateKey: pki.client.privateKeyPem,
        } as ClientEntity);

        await expect(
          service.update('test-uuid', { endpoint: 'https://attacker.example.net' }, undefined, undefined, true),
        ).rejects.toThrow(/client certificate and private key must be re-entered/);
      });

      it('requires a new API key when switching to API key authentication', async () => {
        arrangeBefore(mockOidcClient);

        await expect(
          service.update(
            'oidc-client-uuid',
            { authenticationType: AuthenticationType.API_KEY },
            undefined,
            undefined,
            true,
          ),
        ).rejects.toThrow(/API key must be re-entered/);
      });
    });

    it('should update authentication type to OIDC with credentials', async () => {
      const updateDto: UpdateClientDto = {
        authenticationType: AuthenticationType.OIDC,
        oidcClientId: 'oidc-client-id',
        oidcClientSecret: 'oidc-client-secret',
      };
      const updatedClient = {
        ...mockClient,
        authenticationType: updateDto.authenticationType,
        oidcClientId: updateDto.oidcClientId,
        oidcClientSecret: updateDto.oidcClientSecret,
      };

      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      mockRepository.findByName.mockResolvedValue(null);
      mockRepository.findById.mockResolvedValue(mockClient);
      repository.update.mockResolvedValue(updatedClient);

      const result = await service.update('test-uuid', updateDto, undefined, undefined, true);

      expect(result.authenticationType).toBe(AuthenticationType.OIDC);
    });

    it('should throw BadRequestException when changing to OIDC without credentials', async () => {
      const updateDto: UpdateClientDto = {
        authenticationType: AuthenticationType.OIDC,
      };

      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      mockRepository.findByName.mockResolvedValue(null);
      mockRepository.findById.mockResolvedValue(mockClient);

      await expect(service.update('test-uuid', updateDto, undefined, undefined, true)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.update('test-uuid', updateDto, undefined, undefined, true)).rejects.toThrow(
        'OIDC client ID and client secret are required when changing authentication type to OIDC',
      );
    });

    it('should require both OIDC credentials when updating one of them', async () => {
      mockRepository.findByIdOrThrow.mockResolvedValue(mockOidcClient);
      mockRepository.findByName.mockResolvedValue(null);
      mockRepository.findById.mockResolvedValue(mockOidcClient);

      await expect(
        service.update('oidc-client-uuid', { oidcClientId: 'only-id' }, undefined, undefined, true),
      ).rejects.toThrow('OIDC client ID and client secret must both be provided when updating credentials');
    });

    it('should require an issuer on update when OIDC_ISSUER is not configured', async () => {
      delete process.env.OIDC_ISSUER;
      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      mockRepository.findByName.mockResolvedValue(null);
      mockRepository.findById.mockResolvedValue(mockClient);

      await expect(
        service.update(
          'test-uuid',
          {
            authenticationType: AuthenticationType.OIDC,
            oidcClientId: 'oidc-client-id',
            oidcClientSecret: 'oidc-client-secret',
            oidcIssuer: '',
          },
          undefined,
          undefined,
          true,
        ),
      ).rejects.toThrow('OIDC issuer is required because OIDC_ISSUER is not configured on the controller');
    });

    it('should validate a changed per-client issuer on update', async () => {
      mockRepository.findByIdOrThrow.mockResolvedValue(mockOidcClient);
      mockRepository.findByName.mockResolvedValue(null);
      mockRepository.findById.mockResolvedValue(mockOidcClient);
      repository.update.mockResolvedValue(mockOidcClient);

      await service.update(
        'oidc-client-uuid',
        {
          oidcIssuer: 'https://other-idp.example.org/realms/x',
          oidcClientId: 'oidc-client-id',
          oidcClientSecret: 'oidc-client-secret',
        },
        undefined,
        undefined,
        true,
      );

      expect(validateClientEndpointWithDnsOrThrow).toHaveBeenCalledWith('https://other-idp.example.org/realms/x');
      expect(repository.update).toHaveBeenCalledWith(
        'oidc-client-uuid',
        expect.objectContaining({ oidcIssuer: 'https://other-idp.example.org/realms/x' }),
      );
    });

    it('should update OIDC credentials and clear the cache of the previous configuration', async () => {
      const updateDto: UpdateClientDto = {
        oidcClientId: 'new-client-id',
        oidcClientSecret: 'new-client-secret',
      };

      mockRepository.findByIdOrThrow.mockResolvedValue(mockOidcClient);
      mockRepository.findByName.mockResolvedValue(null);
      mockRepository.findById.mockResolvedValue(mockOidcClient);
      repository.update.mockResolvedValue({ ...mockOidcClient, ...updateDto });

      await service.update('oidc-client-uuid', updateDto, undefined, undefined, true);

      expect(oidcClientCredentialsService.clearCache).toHaveBeenCalledWith(TRUSTED_OIDC_ISSUER, 'oidc-client-id');
    });

    it('should not clear the token cache when nothing OIDC related changes', async () => {
      mockRepository.findByIdOrThrow.mockResolvedValue(mockOidcClient);
      mockRepository.findByName.mockResolvedValue(null);
      mockRepository.findById.mockResolvedValue(mockOidcClient);
      repository.update.mockResolvedValue({ ...mockOidcClient, name: 'Renamed' });

      await service.update('oidc-client-uuid', { name: 'Renamed' }, undefined, undefined, true);

      expect(oidcClientCredentialsService.clearCache).not.toHaveBeenCalled();
    });

    describe('mtls', () => {
      const pki = createTestPki();
      const mtlsClient = {
        ...mockClient,
        authenticationType: AuthenticationType.MTLS,
        mtlsCertificate: pki.client.pem,
        mtlsPrivateKey: pki.client.privateKeyPem,
      } as ClientEntity;
      const arrange = (before: ClientEntity) => {
        mockRepository.findByIdOrThrow.mockResolvedValue(before);
        mockRepository.findByName.mockResolvedValue(null);
        mockRepository.findById.mockResolvedValue(before);
        repository.update.mockImplementation(async (_id, data) => ({ ...before, ...data }) as ClientEntity);
      };

      it('should require a valid pair when switching to mtls', async () => {
        arrange(mockClient);

        await expect(
          service.update('test-uuid', { authenticationType: AuthenticationType.MTLS }, undefined, undefined, true),
        ).rejects.toThrow('Client certificate and private key are required for the mtls authentication type');

        await service.update(
          'test-uuid',
          {
            authenticationType: AuthenticationType.MTLS,
            mtlsCertificate: pki.client.pem,
            mtlsPrivateKey: pki.client.privateKeyPem,
          },
          undefined,
          undefined,
          true,
        );

        expect(repository.update).toHaveBeenCalledWith(
          'test-uuid',
          expect.objectContaining({ mtlsCertificate: pki.client.pem, mtlsPrivateKey: pki.client.privateKeyPem }),
        );
      });

      it('should keep the stored pair for unrelated updates and require both to rotate it', async () => {
        arrange(mtlsClient);

        await service.update('test-uuid', { name: 'Renamed' }, undefined, undefined, true);

        expect(repository.update).toHaveBeenLastCalledWith('test-uuid', { name: 'Renamed' });

        await expect(
          service.update('test-uuid', { mtlsCertificate: pki.intermediateClient.pem }, undefined, undefined, true),
        ).rejects.toThrow(BadRequestException);
      });

      it('should drop the stored certificate and key when switching away from mtls', async () => {
        arrange(mtlsClient);

        await service.update(
          'test-uuid',
          { authenticationType: AuthenticationType.API_KEY, apiKey: 'new-key' },
          undefined,
          undefined,
          true,
        );

        expect(repository.update).toHaveBeenCalledWith(
          'test-uuid',
          expect.objectContaining({ mtlsCertificate: null, mtlsPrivateKey: null, apiKey: 'new-key' }),
        );
      });

      it('should reject certificates for other authentication types', async () => {
        arrange(mockClient);

        await expect(
          service.update('test-uuid', { mtlsCertificate: pki.client.pem }, undefined, undefined, true),
        ).rejects.toThrow('Client certificates are only used with the mtls authentication type');
      });
    });

    it('should throw BadRequestException when new name conflicts', async () => {
      const updateDto: UpdateClientDto = {
        name: 'Conflicting Name',
      };
      const conflictingClient = { ...mockClient, id: 'different-id' };

      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      mockRepository.findByName.mockResolvedValue(conflictingClient);

      await expect(service.update('test-uuid', updateDto, undefined, undefined, true)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should allow updating to same name', async () => {
      const updateDto: UpdateClientDto = {
        name: 'Test Client',
      };
      const updatedClient = { ...mockClient, name: updateDto.name };

      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      mockRepository.findByName.mockResolvedValue(mockClient);
      repository.update.mockResolvedValue(updatedClient);

      const result = await service.update('test-uuid', updateDto, undefined, undefined, true);

      expect(result.name).toBe(updateDto.name);
    });

    it('should remove undefined fields from update', async () => {
      const updateDto: UpdateClientDto = {
        name: 'Updated Client',
      };
      const updatedClient = { ...mockClient, name: updateDto.name };

      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      mockRepository.findByName.mockResolvedValue(null);
      repository.update.mockResolvedValue(updatedClient);

      await service.update('test-uuid', updateDto, undefined, undefined, true);

      expect(repository.update).toHaveBeenCalledWith('test-uuid', {
        name: updateDto.name,
      });
    });

    it('should update API key', async () => {
      const newApiKey = 'new-api-key-12345';
      const updateDto: UpdateClientDto = {
        apiKey: newApiKey,
      };
      const updatedClient = { ...mockClient, apiKey: newApiKey };

      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      mockRepository.findByName.mockResolvedValue(null);
      repository.update.mockResolvedValue(updatedClient);

      const result = await service.update('test-uuid', updateDto, undefined, undefined, true);

      expect(result).not.toHaveProperty('apiKey');
      expect(repository.update).toHaveBeenCalledWith('test-uuid', {
        apiKey: newApiKey,
      });
    });

    it('should update API key along with other fields', async () => {
      const newApiKey = 'new-api-key-12345';
      const updateDto: UpdateClientDto = {
        name: 'Updated Client',
        apiKey: newApiKey,
      };
      const updatedClient = { ...mockClient, name: updateDto.name, apiKey: newApiKey };

      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      mockRepository.findByName.mockResolvedValue(null);
      repository.update.mockResolvedValue(updatedClient);

      const result = await service.update('test-uuid', updateDto, undefined, undefined, true);

      expect(result.name).toBe(updateDto.name);
      expect(result).not.toHaveProperty('apiKey');
      expect(repository.update).toHaveBeenCalledWith('test-uuid', {
        name: updateDto.name,
        apiKey: newApiKey,
      });
    });
  });

  describe('remove', () => {
    it('should delete client', async () => {
      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);
      repository.delete.mockResolvedValue(undefined);

      await service.remove('test-uuid', undefined, undefined, true);

      expect(repository.findByIdOrThrow).toHaveBeenCalledWith('test-uuid');
      expect(repository.delete).toHaveBeenCalledWith('test-uuid');
      expect(mockStatisticsService.recordEntityDeleted).toHaveBeenCalledWith(expect.anything(), 'test-uuid', undefined);
    });

    it('should clear token cache when deleting OIDC client', async () => {
      mockRepository.findByIdOrThrow.mockResolvedValue(mockOidcClient);
      repository.delete.mockResolvedValue(undefined);

      await service.remove('oidc-client-uuid', undefined, undefined, true);

      expect(oidcClientCredentialsService.clearCache).toHaveBeenCalledWith(TRUSTED_OIDC_ISSUER, 'oidc-client-id');
      expect(repository.delete).toHaveBeenCalledWith('oidc-client-uuid');
    });
  });

  describe('getAccessToken', () => {
    it('should get access token for OIDC client from the trusted default issuer without SSRF hook', async () => {
      const expectedToken = 'jwt-access-token-123';

      mockRepository.findByIdOrThrow.mockResolvedValue(mockOidcClient);
      oidcClientCredentialsService.getAccessToken.mockResolvedValue(expectedToken);

      const result = await service.getAccessToken('oidc-client-uuid');

      expect(result).toBe(expectedToken);
      expect(oidcClientCredentialsService.getAccessToken).toHaveBeenCalledWith({
        issuer: TRUSTED_OIDC_ISSUER,
        clientId: 'oidc-client-id',
        clientSecret: 'oidc-client-secret',
        scope: undefined,
        assertUrlAllowed: undefined,
      });
    });

    it('should treat a client issuer equal to OIDC_ISSUER (trailing slash aside) as trusted', async () => {
      mockRepository.findByIdOrThrow.mockResolvedValue({ ...mockOidcClient, oidcIssuer: `${TRUSTED_OIDC_ISSUER}/` });
      oidcClientCredentialsService.getAccessToken.mockResolvedValue('t');

      await service.getAccessToken('oidc-client-uuid');

      expect(oidcClientCredentialsService.getAccessToken).toHaveBeenCalledWith(
        expect.objectContaining({ issuer: `${TRUSTED_OIDC_ISSUER}/`, assertUrlAllowed: undefined, lookup: undefined }),
      );
    });

    it('should pass an SSRF hook for per-client issuers that differ from OIDC_ISSUER', async () => {
      mockRepository.findByIdOrThrow.mockResolvedValue({
        ...mockOidcClient,
        oidcIssuer: 'https://other-idp.example.org/realms/x',
        oidcScope: 'manager:access',
      });
      oidcClientCredentialsService.getAccessToken.mockResolvedValue('t');

      await service.getAccessToken('oidc-client-uuid');

      const request = oidcClientCredentialsService.getAccessToken.mock.calls[0][0];

      expect(request).toEqual(
        expect.objectContaining({
          issuer: 'https://other-idp.example.org/realms/x',
          scope: 'manager:access',
          assertUrlAllowed: expect.any(Function),
          // Connections are pinned to validated public addresses (no DNS rebinding).
          lookup: expect.any(Function),
        }),
      );

      await request.assertUrlAllowed?.('https://other-idp.example.org/token');
      expect(validateClientEndpointWithDnsOrThrow).toHaveBeenCalledWith('https://other-idp.example.org/token');
    });

    it('should throw BadRequestException when client is not OIDC type', async () => {
      mockRepository.findByIdOrThrow.mockResolvedValue(mockClient);

      await expect(service.getAccessToken('test-uuid')).rejects.toThrow(BadRequestException);
      await expect(service.getAccessToken('test-uuid')).rejects.toThrow(
        'Client is not configured for OIDC authentication',
      );
    });

    it('should throw BadRequestException when OIDC credentials are missing', async () => {
      mockRepository.findByIdOrThrow.mockResolvedValue({
        ...mockOidcClient,
        oidcClientId: undefined,
        oidcClientSecret: undefined,
      });

      await expect(service.getAccessToken('oidc-client-uuid')).rejects.toThrow(
        'OIDC client credentials are not configured for this client',
      );
    });

    it('should throw BadRequestException when no issuer is configured at all', async () => {
      delete process.env.OIDC_ISSUER;
      mockRepository.findByIdOrThrow.mockResolvedValue(mockOidcClient);

      await expect(service.getAccessToken('oidc-client-uuid')).rejects.toThrow(
        'OIDC issuer is not configured for this client and OIDC_ISSUER is not set',
      );
    });
  });

  describe('generateRandomApiKey', () => {
    it('should generate API keys of correct length', () => {
      const apiKey1 = (service as any).generateRandomApiKey();
      const apiKey2 = (service as any).generateRandomApiKey();

      expect(apiKey1).toHaveLength(32);
      expect(apiKey2).toHaveLength(32);
      expect(apiKey1).not.toBe(apiKey2); // Should be random
    });

    it('should generate API keys with alphanumeric characters', () => {
      const apiKey = (service as any).generateRandomApiKey();
      const alphanumericRegex = /^[a-zA-Z0-9]+$/;

      expect(apiKey).toMatch(alphanumericRegex);
    });
  });

  describe('mapToResponseDto', () => {
    it('should exclude apiKey from response and set isAutoProvisioned correctly', async () => {
      const mockProvisioningReference: ProvisioningReferenceEntity = {
        id: 'ref-uuid',
        clientId: mockClient.id,
        providerType: 'hetzner',
        serverId: 'server-123',
        createdAt: new Date(),
        updatedAt: new Date(),
      } as ProvisioningReferenceEntity;

      mockProvisioningReferencesRepository.findByClientId.mockResolvedValue(mockProvisioningReference);

      const result = await (service as any).mapToResponseDto(mockClient);

      expect(result).not.toHaveProperty('apiKey');
      expect(result.id).toBe(mockClient.id);
      expect(result.name).toBe(mockClient.name);
      expect(result.description).toBe(mockClient.description);
      expect(result.endpoint).toBe(mockClient.endpoint);
      expect(result.authenticationType).toBe(mockClient.authenticationType);
      expect(result.isAutoProvisioned).toBe(true);
      expect(result.createdAt).toBe(mockClient.createdAt);
      expect(result.updatedAt).toBe(mockClient.updatedAt);
      expect(provisioningReferencesRepository.findByClientId).toHaveBeenCalledWith(mockClient.id);
    });

    it('should set isAutoProvisioned to false when no provisioning reference exists', async () => {
      provisioningReferencesRepository.findByClientId.mockResolvedValue(null);

      const result = await (service as any).mapToResponseDto(mockClient);

      expect(result.isAutoProvisioned).toBe(false);
      expect(provisioningReferencesRepository.findByClientId).toHaveBeenCalledWith(mockClient.id);
    });
  });

  describe('getAccessibleClientIds', () => {
    it('should return all client IDs when API key auth', async () => {
      mockRepository.findAllIds.mockResolvedValue(['c1', 'c2', 'c3']);

      const result = await service.getAccessibleClientIds(undefined, undefined, true);

      expect(result).toEqual(['c1', 'c2', 'c3']);
      expect(mockRepository.findAllIds).toHaveBeenCalled();
      expect(mockClientUsersRepository.findByUserId).not.toHaveBeenCalled();
      expect(mockRepository.findIdsByCreatorId).not.toHaveBeenCalled();
    });

    it('should return all client IDs when user is admin', async () => {
      mockRepository.findAllIds.mockResolvedValue(['c1', 'c2']);

      const result = await service.getAccessibleClientIds('user-1', UserRole.ADMIN, false);

      expect(result).toEqual(['c1', 'c2']);
      expect(mockRepository.findAllIds).toHaveBeenCalled();
    });

    it('should return all client IDs when user is manager', async () => {
      mockRepository.findAllIds.mockResolvedValue(['c1', 'c2']);

      await expect(service.getAccessibleClientIds('user-1', UserRole.MANAGER, false)).resolves.toEqual(['c1', 'c2']);
    });

    it('should not give manager PAT sessions the all-clients bypass', async () => {
      mockRepository.findAllIds.mockClear();
      mockClientUsersRepository.findByUserId.mockResolvedValue([]);
      mockRepository.findIdsByCreatorId.mockResolvedValue([]);

      await expect(
        service.getAccessibleClientIds('user-1', UserRole.MANAGER, false, { amr: ['pat'] }),
      ).resolves.toEqual([]);
      expect(mockRepository.findAllIds).not.toHaveBeenCalled();
    });

    it('should return union of client_users and creator clients for regular user', async () => {
      mockClientUsersRepository.findByUserId.mockResolvedValue([
        { clientId: 'c1' } as never,
        { clientId: 'c2' } as never,
      ]);
      mockRepository.findIdsByCreatorId.mockResolvedValue(['c2', 'c3']);

      const result = await service.getAccessibleClientIds('user-1', UserRole.USER, false);

      expect(result).toContain('c1');
      expect(result).toContain('c2');
      expect(result).toContain('c3');
      expect(result).toHaveLength(3);
      expect(mockClientUsersRepository.findByUserId).toHaveBeenCalledWith('user-1');
      expect(mockRepository.findIdsByCreatorId).toHaveBeenCalledWith('user-1');
    });

    it('should return empty array when no userId or userRole', async () => {
      const result = await service.getAccessibleClientIds(undefined, undefined, false);

      expect(result).toEqual([]);
      expect(mockRepository.findAllIds).not.toHaveBeenCalled();
      expect(mockClientUsersRepository.findByUserId).not.toHaveBeenCalled();
    });
  });
});
