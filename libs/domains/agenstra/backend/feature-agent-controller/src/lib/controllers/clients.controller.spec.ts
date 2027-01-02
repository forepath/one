import { AuthenticationType, ClientUsersRepository } from '@forepath/identity/backend';
import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ClientResponseDto } from '../dto/client-response.dto';
import { CreateClientResponseDto } from '../dto/create-client-response.dto';
import { CreateClientDto } from '../dto/create-client.dto';
import { UpdateClientDto } from '../dto/update-client.dto';
import { ClientsRepository } from '../repositories/clients.repository';
import { ClientAgentProxyService } from '../services/client-agent-proxy.service';
import { ClientsService } from '../services/clients.service';
import { ProvisioningService } from '../services/provisioning.service';

import { ClientsController } from './clients.controller';

describe('ClientsController', () => {
  let controller: ClientsController;
  let service: jest.Mocked<ClientsService>;
  let proxyService: jest.Mocked<ClientAgentProxyService>;
  let provisioningService: jest.Mocked<ProvisioningService>;
  let clientsRepository: jest.Mocked<ClientsRepository>;
  let clientUsersRepository: jest.Mocked<ClientUsersRepository>;
  const mockClientResponse: ClientResponseDto = {
    id: 'test-uuid',
    name: 'Test Client',
    description: 'Test Description',
    endpoint: 'https://example.com/api',
    authenticationType: AuthenticationType.API_KEY,
    isAutoProvisioned: false,
    canManageWorkspaceConfiguration: true,
    config: {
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
    },
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  };
  const mockCreateClientResponse: CreateClientResponseDto = {
    ...mockClientResponse,
    apiKey: 'generated-api-key-123',
  };
  const mockService = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };
  const mockProxyService = {
    getClientAgents: jest.fn(),
    getClientEnvironmentProgress: jest.fn(),
    listClientAgentModels: jest.fn(),
    getClientAgent: jest.fn(),
    createClientAgent: jest.fn(),
    updateClientAgent: jest.fn(),
    deleteClientAgent: jest.fn(),
    pingClient: jest.fn(),
    startClientAgent: jest.fn(),
    stopClientAgent: jest.fn(),
    restartClientAgent: jest.fn(),
    replyClientAgentPermission: jest.fn(),
    replyClientAgentQuestion: jest.fn(),
    getClientConfig: jest.fn(),
  };
  const mockProvisioningService = {
    provisionServer: jest.fn(),
    deleteProvisionedServer: jest.fn(),
    getServerInfo: jest.fn(),
  };
  const mockClientsRepository = {
    findById: jest.fn(),
    findByIdOrThrow: jest.fn(),
  };
  const mockClientUsersRepository = {
    findUserClientAccess: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ClientsController],
      providers: [
        {
          provide: ClientsService,
          useValue: mockService,
        },
        {
          provide: ClientAgentProxyService,
          useValue: mockProxyService,
        },
        {
          provide: ProvisioningService,
          useValue: mockProvisioningService,
        },
        {
          provide: ClientsRepository,
          useValue: mockClientsRepository,
        },
        {
          provide: ClientUsersRepository,
          useValue: mockClientUsersRepository,
        },
      ],
    }).compile();

    controller = module.get<ClientsController>(ClientsController);
    service = module.get(ClientsService);
    proxyService = module.get(ClientAgentProxyService);
    provisioningService = module.get(ProvisioningService);
    clientsRepository = module.get(ClientsRepository);
    clientUsersRepository = module.get(ClientUsersRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getClients', () => {
    it('should return array of clients', async () => {
      const clients = [mockClientResponse];
      const mockReq = { apiKeyAuthenticated: true } as any;

      service.findAll.mockResolvedValue(clients);

      const result = await controller.getClients(10, 0, undefined, mockReq);

      expect(result).toEqual(clients);
      expect(service.findAll).toHaveBeenCalledWith(10, 0, undefined, undefined, true, {
        amr: undefined,
        search: undefined,
      });
    });

    it('should use default pagination values', async () => {
      const clients = [mockClientResponse];
      const mockReq = { apiKeyAuthenticated: true } as any;

      service.findAll.mockResolvedValue(clients);

      const result = await controller.getClients(undefined, undefined, undefined, mockReq);

      expect(result).toEqual(clients);
      expect(service.findAll).toHaveBeenCalledWith(10, 0, undefined, undefined, true, {
        amr: undefined,
        search: undefined,
      });
    });

    it('should clamp oversized limits and negative offsets', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      service.findAll.mockResolvedValue([]);

      await controller.getClients(1_000_000, -10, undefined, mockReq);

      expect(service.findAll).toHaveBeenCalledWith(500, 0, undefined, undefined, true, {
        amr: undefined,
        search: undefined,
      });
    });
  });

  describe('getClient', () => {
    it('should return single client', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      service.findOne.mockResolvedValue(mockClientResponse);

      const result = await controller.getClient('test-uuid', mockReq);

      expect(result).toEqual(mockClientResponse);
      expect(service.findOne).toHaveBeenCalledWith('test-uuid', undefined, undefined, true, { amr: undefined });
    });
  });

  describe('createClient', () => {
    it('should create new client with auto-generated API key for API_KEY type', async () => {
      const createDto: CreateClientDto = {
        name: 'New Client',
        description: 'New Description',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.API_KEY,
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      service.create.mockResolvedValue(mockCreateClientResponse);

      const result = await controller.createClient(createDto, mockReq);

      expect(result).toEqual(mockCreateClientResponse);
      expect(result.apiKey).toBeDefined();
      expect(service.create).toHaveBeenCalledWith(createDto, undefined, undefined, true);
    });

    it('should create new client with OIDC credentials for OIDC type', async () => {
      const createDto: CreateClientDto = {
        name: 'New Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.OIDC,
        oidcClientId: 'oidc-client-id',
        oidcClientSecret: 'oidc-client-secret',
        oidcIssuer: 'https://idp.example.com/realms/test',
      };
      const responseWithoutApiKey: CreateClientResponseDto = {
        ...mockClientResponse,
        authenticationType: AuthenticationType.OIDC,
        apiKey: undefined,
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      service.create.mockResolvedValue(responseWithoutApiKey);

      const result = await controller.createClient(createDto, mockReq);

      expect(result).toEqual(responseWithoutApiKey);
      expect(result.apiKey).toBeUndefined();
      expect(service.create).toHaveBeenCalledWith(createDto, undefined, undefined, true);
    });
  });

  describe('updateClient', () => {
    it('should update client', async () => {
      const updateDto: UpdateClientDto = {
        name: 'Updated Client',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findByIdOrThrow.mockResolvedValue({ id: 'test-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      service.update.mockResolvedValue(mockClientResponse);

      const result = await controller.updateClient('test-uuid', updateDto, mockReq);

      expect(result).toEqual(mockClientResponse);
      expect(service.update).toHaveBeenCalledWith('test-uuid', updateDto, undefined, undefined, true, {
        amr: undefined,
      });
    });
  });

  describe('deleteClient', () => {
    it('should delete client', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      provisioningService.deleteProvisionedServer.mockRejectedValue(
        new BadRequestException('No provisioning reference for client'),
      );
      service.remove.mockResolvedValue(undefined);

      await controller.deleteClient('test-uuid', mockReq);

      expect(provisioningService.deleteProvisionedServer).toHaveBeenCalledWith('test-uuid');
      expect(service.remove).toHaveBeenCalledWith('test-uuid', undefined, undefined, true);
    });
  });

  describe('pingClient', () => {
    it('returns the reachability of an accessible workspace', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;
      const result = { reachable: false, error: 'Failed to connect', checkedAt: '2026-01-01T00:00:00.000Z' };

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      (proxyService as any).pingClient.mockResolvedValue(result);

      await expect(controller.pingClient('client-uuid', mockReq)).resolves.toEqual(result);
      expect((proxyService as any).pingClient).toHaveBeenCalledWith('client-uuid');
    });

    it('rejects workspaces the user cannot access', async () => {
      const mockReq = { user: { id: 'other-user', roles: ['user'] } } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: 'owner' } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(controller.pingClient('client-uuid', mockReq)).rejects.toThrow('You do not have access');
      expect((proxyService as any).pingClient).not.toHaveBeenCalled();
    });
  });
});
