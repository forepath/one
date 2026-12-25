import {
  AgentResponseDto,
  ChatSessionResponseDto,
  CreateAgentDto,
  CreateAgentResponseDto,
  CreateChatSessionDto,
  CreateEnvironmentVariableDto,
  CreateFileDto,
  EnvironmentVariableResponseDto,
  FileNodeDto,
  MoveFileDto,
  UpdateAgentDto,
  UpdateChatSessionDto,
  UpdateEnvironmentVariableDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import {
  AddClientUserDto,
  AuthenticationType,
  ClientUserResponseDto,
  ClientUserRole,
  ClientUsersRepository,
  ClientUsersService,
  UserRole,
  WORKSPACE_MANAGEMENT_FORBIDDEN_MESSAGE,
} from '@forepath/identity/backend';
import { BadRequestException, ConflictException, ForbiddenException, HttpStatus, StreamableFile } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Response } from 'express';

import { ClientResponseDto } from '../dto/client-response.dto';
import { CreateClientResponseDto } from '../dto/create-client-response.dto';
import { CreateClientDto } from '../dto/create-client.dto';
import { ProvisionServerDto } from '../dto/provision-server.dto';
import { ProvisionedServerResponseDto } from '../dto/provisioned-server-response.dto';
import { UpdateClientDto } from '../dto/update-client.dto';
import { ProvisioningProviderFactory } from '../providers/provisioning-provider.factory';
import { ProvisioningProvider } from '../providers/provisioning-provider.interface';
import { ClientsRepository } from '../repositories/clients.repository';
import { WorkspaceSearchIndexService } from '../search/workspace-search-index.service';
import { ClientAgentChatsProxyService } from '../services/client-agent-chats-proxy.service';
import { ClientAgentEnvironmentVariablesProxyService } from '../services/client-agent-environment-variables-proxy.service';
import { ClientAgentFileSystemProxyService } from '../services/client-agent-file-system-proxy.service';
import { ClientAgentProxyService } from '../services/client-agent-proxy.service';
import { ClientAgentVncProxyService } from '../services/client-agent-vnc-proxy.service';
import { ClientsService } from '../services/clients.service';
import { OpencodeConfigSyncTargetsService } from '../services/opencode-config-sync-targets.service';
import { OpencodeEffectiveConfigSyncService } from '../services/opencode-effective-config-sync.service';
import { OpencodeLayerFilesService } from '../services/opencode-layer-files.service';
import { ProvisioningService } from '../services/provisioning.service';

import { ClientsController } from './clients.controller';

describe('ClientsController', () => {
  let controller: ClientsController;
  let service: jest.Mocked<ClientsService>;
  let proxyService: jest.Mocked<ClientAgentProxyService>;
  let fileSystemProxyService: jest.Mocked<ClientAgentFileSystemProxyService>;
  let provisioningService: jest.Mocked<ProvisioningService>;
  let provisioningProviderFactory: jest.Mocked<ProvisioningProviderFactory>;
  let clientUsersService: jest.Mocked<ClientUsersService>;
  let clientsRepository: jest.Mocked<ClientsRepository>;
  let clientUsersRepository: jest.Mocked<ClientUsersRepository>;
  let opencodeLayerFilesService: { resetFailedAndEmitAllForAgent: jest.Mock };
  let configSyncTargets: {
    markAndProcessAgent: jest.Mock;
    removeAgentTarget: jest.Mock;
  };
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
  const mockAgentResponse: AgentResponseDto = {
    id: 'agent-uuid',
    name: 'Test Agent',
    description: 'Test Agent Description',
    agentType: 'opencode',
    chats: [],
    primaryChatId: 'primary-chat-uuid',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  };
  const mockCreateAgentResponse: CreateAgentResponseDto = {
    ...mockAgentResponse,
    password: 'generated-password-123',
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
    getClientConfig: jest.fn(),
  };
  const mockFileSystemProxyService = {
    readFile: jest.fn(),
    writeFile: jest.fn(),
    listDirectory: jest.fn(),
    createFileOrDirectory: jest.fn(),
    deleteFileOrDirectory: jest.fn(),
    moveFileOrDirectory: jest.fn(),
  };
  const mockEnvironmentVariablesProxyService = {
    getEnvironmentVariables: jest.fn(),
    countEnvironmentVariables: jest.fn(),
    createEnvironmentVariable: jest.fn(),
    updateEnvironmentVariable: jest.fn(),
    deleteEnvironmentVariable: jest.fn(),
    deleteAllEnvironmentVariables: jest.fn(),
  };
  const mockChatsProxyService = {
    list: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    get: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    listMessages: jest.fn(),
  };
  const mockProvisioningService = {
    provisionServer: jest.fn(),
    deleteProvisionedServer: jest.fn(),
    getServerInfo: jest.fn(),
  };
  const mockProvisioningProviderFactory = {
    getConfiguredProviders: jest.fn(() => []),
    isProviderConfigured: jest.fn(),
    getProvider: jest.fn(),
    getRegisteredTypes: jest.fn(),
  };
  const mockClientUsersService = {
    addUserToClient: jest.fn(),
    removeUserFromClient: jest.fn(),
    getClientUsers: jest.fn(),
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
          provide: ClientAgentFileSystemProxyService,
          useValue: mockFileSystemProxyService,
        },
        {
          provide: ClientAgentEnvironmentVariablesProxyService,
          useValue: mockEnvironmentVariablesProxyService,
        },
        {
          provide: ClientAgentChatsProxyService,
          useValue: mockChatsProxyService,
        },
        {
          provide: ClientAgentVncProxyService,
          useValue: {
            createSession: jest.fn(),
          },
        },
        {
          provide: ProvisioningService,
          useValue: mockProvisioningService,
        },
        {
          provide: ProvisioningProviderFactory,
          useValue: mockProvisioningProviderFactory,
        },
        {
          provide: ClientUsersService,
          useValue: mockClientUsersService,
        },
        {
          provide: ClientsRepository,
          useValue: mockClientsRepository,
        },
        {
          provide: ClientUsersRepository,
          useValue: mockClientUsersRepository,
        },
        {
          provide: WorkspaceSearchIndexService,
          useValue: {
            purgeAgent: jest.fn().mockResolvedValue(undefined),
            getStatus: jest.fn().mockReturnValue({ status: 'missing', docCount: 0 }),
          },
        },
        {
          provide: OpencodeLayerFilesService,
          useValue: {
            resetFailedAndEmitAllForAgent: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: OpencodeEffectiveConfigSyncService,
          useValue: {
            buildCreationPlatformPolicy: jest.fn().mockResolvedValue({
              egress: { mode: 'enforce', allowHosts: [], denyHosts: [] },
              messageFilters: [],
            }),
          },
        },
        {
          provide: OpencodeConfigSyncTargetsService,
          useValue: {
            markAndProcessAgent: jest.fn().mockResolvedValue({ syncStatus: 'synced' }),
            removeAgentTarget: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    controller = module.get<ClientsController>(ClientsController);
    service = module.get(ClientsService);
    proxyService = module.get(ClientAgentProxyService);
    fileSystemProxyService = module.get(ClientAgentFileSystemProxyService);
    provisioningService = module.get(ProvisioningService);
    provisioningProviderFactory = module.get(ProvisioningProviderFactory);
    clientUsersService = module.get(ClientUsersService);
    clientsRepository = module.get(ClientsRepository);
    clientUsersRepository = module.get(ClientUsersRepository);
    opencodeLayerFilesService = module.get(OpencodeLayerFilesService);
    configSyncTargets = module.get(OpencodeConfigSyncTargetsService);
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

  describe('getClientAgents', () => {
    it('should return array of agents for a client', async () => {
      const agents = [mockAgentResponse];
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      proxyService.getClientAgents.mockResolvedValue(agents);

      const result = await controller.getClientAgents('client-uuid', 10, 0, undefined, mockReq);

      expect(result).toEqual(agents);
      expect(proxyService.getClientAgents).toHaveBeenCalledWith('client-uuid', 10, 0, undefined);
    });

    it('should use default pagination values', async () => {
      const agents = [mockAgentResponse];
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      proxyService.getClientAgents.mockResolvedValue(agents);

      const result = await controller.getClientAgents('client-uuid', undefined, undefined, undefined, mockReq);

      expect(result).toEqual(agents);
      expect(proxyService.getClientAgents).toHaveBeenCalledWith('client-uuid', 10, 0, undefined);
    });
  });

  describe('getClientEnvironmentProgress', () => {
    it('should return active environment progress operations for a client', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;
      const operations = [
        {
          operationId: 'op-1',
          agentId: null,
          agentName: 'New Env',
          operation: 'create' as const,
          status: 'running' as const,
          step: 'pullingImage' as const,
          stepIndex: 1,
          stepCount: 7,
          progress: 20,
          startedAt: '2025-01-01T00:00:00.000Z',
          updatedAt: '2025-01-01T00:00:01.000Z',
        },
      ];

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      proxyService.getClientEnvironmentProgress.mockResolvedValue(operations);

      const result = await controller.getClientEnvironmentProgress('client-uuid', mockReq);

      expect(result).toEqual(operations);
      expect(proxyService.getClientEnvironmentProgress).toHaveBeenCalledWith('client-uuid');
    });

    it('should throw ForbiddenException when user does not have access', async () => {
      const mockReq = { apiKeyAuthenticated: false, user: { id: 'user-uuid', role: 'user' } } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: 'other-user-id' } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(controller.getClientEnvironmentProgress('client-uuid', mockReq)).rejects.toThrow(ForbiddenException);
      expect(proxyService.getClientEnvironmentProgress).not.toHaveBeenCalled();
    });
  });

  describe('getClientAgent', () => {
    it('should return single agent for a client', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      proxyService.getClientAgent.mockResolvedValue(mockAgentResponse);

      const result = await controller.getClientAgent('client-uuid', 'agent-uuid', mockReq);

      expect(result).toEqual(mockAgentResponse);
      expect(proxyService.getClientAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
    });
  });

  describe('listClientAgentModels', () => {
    it('should return models map from proxy service', async () => {
      const models = { 'model-a': 'Model A' };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      proxyService.listClientAgentModels.mockResolvedValue(models);

      const result = await controller.listClientAgentModels('client-uuid', 'agent-uuid', mockReq);

      expect(result).toEqual(models);
      expect(proxyService.listClientAgentModels).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
    });
  });

  describe('createClientAgent', () => {
    it('should create new agent for a client', async () => {
      const createDto: CreateAgentDto = {
        name: 'New Agent',
        description: 'New Agent Description',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      proxyService.createClientAgent.mockResolvedValue(mockCreateAgentResponse);

      const result = await controller.createClientAgent('client-uuid', createDto, mockReq);

      expect(result).toEqual(mockCreateAgentResponse);
      expect(proxyService.createClientAgent).toHaveBeenCalledWith(
        'client-uuid',
        { ...createDto, egressPolicy: { mode: 'enforce', allowHosts: [], denyHosts: [] } },
        undefined,
      );
      expect(opencodeLayerFilesService.resetFailedAndEmitAllForAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
      expect(configSyncTargets.markAndProcessAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
    });

    it('should reject when user is plain workspace member', async () => {
      const createDto: CreateAgentDto = { name: 'New Agent', description: 'd' };
      const mockReq = { apiKeyAuthenticated: false, user: { id: 'user-1', roles: ['user'] } } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: 'owner-id' } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue({
        userId: 'user-1',
        clientId: 'client-uuid',
        role: ClientUserRole.USER,
      } as any);

      await expect(controller.createClientAgent('client-uuid', createDto, mockReq)).rejects.toMatchObject({
        response: { message: WORKSPACE_MANAGEMENT_FORBIDDEN_MESSAGE },
      });
      expect(proxyService.createClientAgent).not.toHaveBeenCalled();
    });
  });

  describe('createClientAgent with container isolation', () => {
    const mockReq = { apiKeyAuthenticated: true } as any;
    const plan = {
      forward: { capabilityRevision: 'sha256:rev', isolationSelection: {} },
      resolution: { level: 'sandboxed', automaticSelection: 'sandboxed', selectionSource: 'automatic' },
      capabilities: null,
    };
    let clientIsolation: { planCreation: jest.Mock; notifyCreated: jest.Mock; notifyCreationFailed: jest.Mock };

    beforeEach(() => {
      clientIsolation = {
        planCreation: jest.fn().mockResolvedValue(plan),
        notifyCreated: jest.fn(),
        notifyCreationFailed: jest.fn(),
      };
      (controller as any).clientIsolation = clientIsolation;
      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
    });

    it('validates the selection and forwards only server-derived isolation fields', async () => {
      proxyService.createClientAgent.mockResolvedValue(mockCreateAgentResponse);

      await controller.createClientAgent(
        'client-uuid',
        {
          name: 'New Agent',
          isolationLevel: 'sandboxed',
          capabilityRevision: 'sha256:rev',
          isolationSelection: { selectedBy: 'someone-else', selectionSource: 'automatic' },
        },
        mockReq,
      );

      expect(clientIsolation.planCreation).toHaveBeenCalledWith(
        'client-uuid',
        { isolationLevel: 'sandboxed', capabilityRevision: 'sha256:rev' },
        undefined,
      );
      expect(proxyService.createClientAgent).toHaveBeenCalledWith(
        'client-uuid',
        {
          name: 'New Agent',
          capabilityRevision: 'sha256:rev',
          isolationSelection: {},
          egressPolicy: { mode: 'enforce', allowHosts: [], denyHosts: [] },
        },
        undefined,
      );
      expect(clientIsolation.notifyCreated).toHaveBeenCalledWith('client-uuid', plan, mockCreateAgentResponse);
    });

    it('rejects invalid selections before anything is created', async () => {
      clientIsolation.planCreation.mockRejectedValue(new ConflictException('stale'));

      await expect(controller.createClientAgent('client-uuid', { name: 'New Agent' }, mockReq)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(proxyService.createClientAgent).not.toHaveBeenCalled();
    });

    it('reports creation failures without retrying on another level', async () => {
      const error = new BadRequestException('The sandboxed (gVisor) container could not be started: boom');

      proxyService.createClientAgent.mockRejectedValue(error);

      await expect(controller.createClientAgent('client-uuid', { name: 'New Agent' }, mockReq)).rejects.toBe(error);
      expect(proxyService.createClientAgent).toHaveBeenCalledTimes(1);
      expect(clientIsolation.notifyCreationFailed).toHaveBeenCalledWith('client-uuid', plan, 'New Agent', error);
    });
  });

  describe('updateClientAgent', () => {
    it('should update agent for a client', async () => {
      const updateDto: UpdateAgentDto = {
        name: 'Updated Agent',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      proxyService.updateClientAgent.mockResolvedValue(mockAgentResponse);

      const result = await controller.updateClientAgent('client-uuid', 'agent-uuid', updateDto, mockReq);

      expect(result).toEqual(mockAgentResponse);
      expect(proxyService.updateClientAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid', updateDto, undefined);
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

  describe('deleteClientAgent', () => {
    it('should delete agent for a client', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      proxyService.deleteClientAgent.mockResolvedValue(undefined);

      await controller.deleteClientAgent('client-uuid', 'agent-uuid', mockReq);

      expect(proxyService.deleteClientAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid', undefined);
      expect(configSyncTargets.removeAgentTarget).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
    });
  });

  describe('startClientAgent', () => {
    it('should start agent for a client and return agent response', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      proxyService.startClientAgent.mockResolvedValue(mockAgentResponse);

      const result = await controller.startClientAgent('client-uuid', 'agent-uuid', mockReq);

      expect(result).toEqual(mockAgentResponse);
      expect(proxyService.startClientAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
      expect(opencodeLayerFilesService.resetFailedAndEmitAllForAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
      expect(configSyncTargets.markAndProcessAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
    });
  });

  describe('stopClientAgent', () => {
    it('should stop agent for a client and return agent response', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      proxyService.stopClientAgent.mockResolvedValue(mockAgentResponse);

      const result = await controller.stopClientAgent('client-uuid', 'agent-uuid', mockReq);

      expect(result).toEqual(mockAgentResponse);
      expect(proxyService.stopClientAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
    });
  });

  describe('restartClientAgent', () => {
    it('should restart agent for a client and return agent response', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      proxyService.restartClientAgent.mockResolvedValue(mockAgentResponse);

      const result = await controller.restartClientAgent('client-uuid', 'agent-uuid', mockReq);

      expect(result).toEqual(mockAgentResponse);
      expect(proxyService.restartClientAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
      expect(opencodeLayerFilesService.resetFailedAndEmitAllForAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
      expect(configSyncTargets.markAndProcessAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
    });
  });

  describe('readFile', () => {
    function createMockResponse(): Response {
      return {
        setHeader: jest.fn(),
        status: jest.fn().mockReturnThis(),
      } as unknown as Response;
    }

    it('should proxy read file request as StreamableFile', async () => {
      const mockFileBuffer = Buffer.from('Hello, World!', 'utf-8');
      const mockFileResult = {
        buffer: mockFileBuffer,
        fileType: 'text' as const,
        contentType: 'text/plain; charset=utf-8',
        status: 200,
        acceptRanges: 'bytes',
        size: mockFileBuffer.length,
      };
      const mockReq = { apiKeyAuthenticated: true } as any;
      const res = createMockResponse();

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.readFile.mockResolvedValue(mockFileResult);

      const result = await controller.readFile(
        'client-uuid',
        'agent-uuid',
        'test.txt',
        res,
        undefined,
        undefined,
        undefined,
        mockReq,
      );

      expect(result).toBeInstanceOf(StreamableFile);
      expect(fileSystemProxyService.readFile).toHaveBeenCalledWith('client-uuid', 'agent-uuid', 'test.txt', 'app', {
        range: undefined,
        download: false,
      });
      expect(res.setHeader).toHaveBeenCalledWith('Accept-Ranges', 'bytes');
      expect(res.setHeader).toHaveBeenCalledWith('X-File-Type', 'text');
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/plain; charset=utf-8');
    });

    it('should forward app context for file reads', async () => {
      const mockFileBuffer = Buffer.from('{}', 'utf-8');
      const mockFileResult = {
        buffer: mockFileBuffer,
        fileType: 'text' as const,
        contentType: 'application/json',
        status: 200,
        size: mockFileBuffer.length,
      };
      const mockReq = { apiKeyAuthenticated: true } as any;
      const res = createMockResponse();

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.readFile.mockResolvedValue(mockFileResult);

      await controller.readFile('client-uuid', 'agent-uuid', 'cfg.json', res, undefined, 'app', undefined, mockReq);

      expect(fileSystemProxyService.readFile).toHaveBeenCalledWith('client-uuid', 'agent-uuid', 'cfg.json', 'app', {
        range: undefined,
        download: false,
      });
    });

    it('should forward Range and set 206 from proxy status', async () => {
      const mockFileBuffer = Buffer.from('Hello', 'utf-8');
      const mockFileResult = {
        buffer: mockFileBuffer,
        fileType: 'text' as const,
        contentType: 'text/plain; charset=utf-8',
        status: 206,
        contentRange: 'bytes 0-4/13',
        acceptRanges: 'bytes',
        size: 5,
      };
      const mockReq = { apiKeyAuthenticated: true } as any;
      const res = createMockResponse();

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.readFile.mockResolvedValue(mockFileResult);

      await controller.readFile(
        'client-uuid',
        'agent-uuid',
        'test.txt',
        res,
        'bytes=0-4',
        undefined,
        undefined,
        mockReq,
      );

      expect(fileSystemProxyService.readFile).toHaveBeenCalledWith('client-uuid', 'agent-uuid', 'test.txt', 'app', {
        range: 'bytes=0-4',
        download: false,
      });
      expect(res.status).toHaveBeenCalledWith(HttpStatus.PARTIAL_CONTENT);
      expect(res.setHeader).toHaveBeenCalledWith('Content-Range', 'bytes 0-4/13');
    });
  });

  describe('writeFile', () => {
    it('should proxy write file request with raw body buffer', async () => {
      const body = Buffer.from('New content', 'utf-8');
      const mockReq = { apiKeyAuthenticated: true, body } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.writeFile.mockResolvedValue(undefined);

      await controller.writeFile(
        'client-uuid',
        'agent-uuid',
        'test.txt',
        mockReq,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
      );

      expect(fileSystemProxyService.writeFile).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'test.txt',
        body,
        'app',
        {
          contentRange: undefined,
          uploadId: undefined,
          fileType: undefined,
          contentType: undefined,
        },
      );
    });

    it('should forward chunk upload headers', async () => {
      const body = Buffer.from('ab', 'utf-8');
      const mockReq = { apiKeyAuthenticated: true, body } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.writeFile.mockResolvedValue(undefined);

      await controller.writeFile(
        'client-uuid',
        'agent-uuid',
        'test.txt',
        mockReq,
        undefined,
        'bytes 0-1/4',
        'upload-1',
        'binary',
        'application/octet-stream',
      );

      expect(fileSystemProxyService.writeFile).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'test.txt',
        body,
        'app',
        {
          contentRange: 'bytes 0-1/4',
          uploadId: 'upload-1',
          fileType: 'binary',
          contentType: 'application/octet-stream',
        },
      );
    });

    it('should reject non-buffer body', async () => {
      const mockReq = { apiKeyAuthenticated: true, body: { not: 'buffer' } } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.writeFile(
          'client-uuid',
          'agent-uuid',
          'test.txt',
          mockReq,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('listDirectory', () => {
    it('should proxy list directory request', async () => {
      const mockFileNodes: FileNodeDto[] = [
        {
          name: 'file1.txt',
          type: 'file',
          path: 'file1.txt',
          size: 1024,
          modifiedAt: new Date('2024-01-01'),
        },
      ];
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.listDirectory.mockResolvedValue(mockFileNodes);

      const result = await controller.listDirectory('client-uuid', 'agent-uuid', 'test-dir', undefined, mockReq);

      expect(result).toEqual(mockFileNodes);
      expect(fileSystemProxyService.listDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'test-dir',
        'app',
        false,
      );
    });

    it('should use default path when not provided', async () => {
      const mockFileNodes: FileNodeDto[] = [];
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.listDirectory.mockResolvedValue(mockFileNodes);

      await controller.listDirectory('client-uuid', 'agent-uuid', undefined, undefined, mockReq);

      expect(fileSystemProxyService.listDirectory).toHaveBeenCalledWith('client-uuid', 'agent-uuid', '.', 'app', false);
    });
  });

  describe('createFileOrDirectory', () => {
    it('should proxy create file request', async () => {
      const createDto: CreateFileDto = {
        type: 'file',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.createFileOrDirectory.mockResolvedValue(undefined);

      await controller.createFileOrDirectory(
        'client-uuid',
        'agent-uuid',
        'new-file.txt',
        createDto,
        undefined,
        mockReq,
      );

      expect(fileSystemProxyService.createFileOrDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'new-file.txt',
        createDto,
        'app',
      );
    });

    it('should proxy create directory request', async () => {
      const createDto: CreateFileDto = {
        type: 'directory',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.createFileOrDirectory.mockResolvedValue(undefined);

      await controller.createFileOrDirectory('client-uuid', 'agent-uuid', 'new-dir', createDto, undefined, mockReq);

      expect(fileSystemProxyService.createFileOrDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'new-dir',
        createDto,
        'app',
      );
    });

    it('should handle array path parameter', async () => {
      const createDto: CreateFileDto = {
        type: 'file',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.createFileOrDirectory.mockResolvedValue(undefined);

      await controller.createFileOrDirectory(
        'client-uuid',
        'agent-uuid',
        ['nested', 'path', 'file.txt'],
        createDto,
        undefined,
        mockReq,
      );

      expect(fileSystemProxyService.createFileOrDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'nested/path/file.txt',
        createDto,
        'app',
      );
    });

    it('should throw BadRequestException when path is undefined', async () => {
      const createDto: CreateFileDto = {
        type: 'file',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.createFileOrDirectory('client-uuid', 'agent-uuid', undefined, createDto, undefined, mockReq),
      ).rejects.toThrow('File path is required');
    });

    it('should throw BadRequestException when path is an object', async () => {
      const createDto: CreateFileDto = {
        type: 'file',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.createFileOrDirectory(
          'client-uuid',
          'agent-uuid',
          { invalid: 'path' },
          createDto,
          undefined,
          mockReq,
        ),
      ).rejects.toThrow('File path must be a string or array, got object');
    });
  });

  describe('deleteFileOrDirectory', () => {
    it('should proxy delete file request', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.deleteFileOrDirectory.mockResolvedValue(undefined);

      await controller.deleteFileOrDirectory('client-uuid', 'agent-uuid', 'file-to-delete.txt', undefined, mockReq);

      expect(fileSystemProxyService.deleteFileOrDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'file-to-delete.txt',
        'app',
      );
    });
  });

  describe('moveFileOrDirectory', () => {
    it('should proxy move file request', async () => {
      const moveDto: MoveFileDto = {
        destination: 'new-location/file.txt',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.moveFileOrDirectory.mockResolvedValue(undefined);

      await controller.moveFileOrDirectory('client-uuid', 'agent-uuid', 'source-file.txt', moveDto, undefined, mockReq);

      expect(fileSystemProxyService.moveFileOrDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'source-file.txt',
        moveDto,
        'app',
      );
    });

    it('should handle array path parameter', async () => {
      const moveDto: MoveFileDto = {
        destination: 'new-location/file.txt',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.moveFileOrDirectory.mockResolvedValue(undefined);

      await controller.moveFileOrDirectory(
        'client-uuid',
        'agent-uuid',
        ['nested', 'path', 'file.txt'],
        moveDto,
        undefined,
        mockReq,
      );

      expect(fileSystemProxyService.moveFileOrDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'nested/path/file.txt',
        moveDto,
        'app',
      );
    });

    it('should throw BadRequestException when path is undefined', async () => {
      const moveDto: MoveFileDto = {
        destination: 'new-location/file.txt',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.moveFileOrDirectory('client-uuid', 'agent-uuid', undefined, moveDto, undefined, mockReq),
      ).rejects.toThrow('File path is required');
    });

    it('should throw BadRequestException when path is an object', async () => {
      const moveDto: MoveFileDto = {
        destination: 'new-location/file.txt',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.moveFileOrDirectory('client-uuid', 'agent-uuid', { invalid: 'path' }, moveDto, undefined, mockReq),
      ).rejects.toThrow('File path must be a string or array, got object');
    });

    it('should throw BadRequestException when destination is missing', async () => {
      const moveDto: MoveFileDto = {
        destination: '',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.moveFileOrDirectory('client-uuid', 'agent-uuid', 'source.txt', moveDto, undefined, mockReq),
      ).rejects.toThrow('Destination path is required');
    });
  });

  describe('getProvisioningProviders', () => {
    it('should return array of provisioning providers', async () => {
      const mockProvider: ProvisioningProvider = {
        getType: jest.fn().mockReturnValue('hetzner'),
        getDisplayName: jest.fn().mockReturnValue('Hetzner Cloud'),
        getServerTypes: jest.fn(),
        getLocations: jest.fn(),
        provisionServer: jest.fn(),
        deleteServer: jest.fn(),
        getServerInfo: jest.fn(),
      };

      provisioningProviderFactory.getConfiguredProviders.mockReturnValue([mockProvider]);

      const result = await controller.getProvisioningProviders();

      expect(result).toEqual([
        {
          type: 'hetzner',
          displayName: 'Hetzner Cloud',
        },
      ]);
      expect(provisioningProviderFactory.getConfiguredProviders).toHaveBeenCalled();
    });
  });

  describe('getServerTypes', () => {
    it('should return server types for a provider', async () => {
      const mockServerTypes = [
        {
          id: 'cx11',
          name: 'CX11',
          cores: 1,
          memory: 2,
          disk: 20,
          priceMonthly: 3.29,
          priceHourly: 0.01,
        },
      ];
      const mockProvider: ProvisioningProvider = {
        getType: jest.fn().mockReturnValue('hetzner'),
        getDisplayName: jest.fn().mockReturnValue('Hetzner Cloud'),
        getServerTypes: jest.fn().mockResolvedValue(mockServerTypes),
        getLocations: jest.fn(),
        provisionServer: jest.fn(),
        deleteServer: jest.fn(),
        getServerInfo: jest.fn(),
      };

      provisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      provisioningProviderFactory.getProvider.mockReturnValue(mockProvider);

      const result = await controller.getServerTypes('hetzner');

      expect(result).toEqual(mockServerTypes);
      expect(provisioningProviderFactory.isProviderConfigured).toHaveBeenCalledWith('hetzner');
      expect(provisioningProviderFactory.getProvider).toHaveBeenCalledWith('hetzner');
      expect(mockProvider.getServerTypes).toHaveBeenCalled();
    });

    it('should throw BadRequestException when provider is not available', async () => {
      provisioningProviderFactory.isProviderConfigured.mockReturnValue(false);
      provisioningProviderFactory.getRegisteredTypes.mockReturnValue(['hetzner']);

      await expect(controller.getServerTypes('invalid-provider')).rejects.toThrow(BadRequestException);
      expect(provisioningProviderFactory.isProviderConfigured).toHaveBeenCalledWith('invalid-provider');
    });
  });

  describe('getLocations', () => {
    it('should return locations for a provider', async () => {
      const mockLocations = [{ id: 'fsn1', name: 'Falkenstein' }];
      const mockProvider: ProvisioningProvider = {
        getType: jest.fn().mockReturnValue('hetzner'),
        getDisplayName: jest.fn().mockReturnValue('Hetzner Cloud'),
        getServerTypes: jest.fn(),
        getLocations: jest.fn().mockResolvedValue(mockLocations),
        provisionServer: jest.fn(),
        deleteServer: jest.fn(),
        getServerInfo: jest.fn(),
      };

      provisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      provisioningProviderFactory.getProvider.mockReturnValue(mockProvider);

      const result = await controller.getLocations('hetzner');

      expect(result).toEqual(mockLocations);
      expect(mockProvider.getLocations).toHaveBeenCalled();
    });

    it('should throw BadRequestException when provider is not available', async () => {
      provisioningProviderFactory.isProviderConfigured.mockReturnValue(false);
      provisioningProviderFactory.getRegisteredTypes.mockReturnValue(['hetzner']);

      await expect(controller.getLocations('invalid-provider')).rejects.toThrow(BadRequestException);
    });
  });

  describe('provisionServer', () => {
    it('should provision a server and create a client', async () => {
      const provisionDto: ProvisionServerDto = {
        providerType: 'hetzner',
        serverType: 'cx11',
        name: 'test-server',
        description: 'Test server',
        location: 'fsn1',
        authenticationType: AuthenticationType.API_KEY,
      };
      const mockResponse: ProvisionedServerResponseDto = {
        ...mockClientResponse,
        isAutoProvisioned: true,
        providerType: 'hetzner',
        serverId: 'server-123',
        serverName: 'test-server',
        publicIp: '1.2.3.4',
        privateIp: '10.0.0.1',
        serverStatus: 'running',
      };

      provisioningService.provisionServer.mockResolvedValue(mockResponse);

      const result = await controller.provisionServer(provisionDto);

      expect(result).toEqual(mockResponse);
      expect(provisioningService.provisionServer).toHaveBeenCalledWith(provisionDto, undefined, undefined, false);
    });
  });

  describe('getServerInfo', () => {
    it('should return server information for a provisioned client', async () => {
      const mockServerInfo = {
        serverId: 'server-123',
        serverName: 'test-server',
        publicIp: '1.2.3.4',
        privateIp: '10.0.0.1',
        serverStatus: 'running',
        providerType: 'hetzner',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      provisioningService.getServerInfo.mockResolvedValue(mockServerInfo);

      const result = await controller.getServerInfo('client-uuid', mockReq);

      expect(result).toEqual(mockServerInfo);
      expect(provisioningService.getServerInfo).toHaveBeenCalledWith('client-uuid');
    });
  });

  describe('deleteProvisionedServer', () => {
    it('should delete a provisioned server and its client', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      provisioningService.deleteProvisionedServer.mockResolvedValue(undefined);

      await controller.deleteProvisionedServer('client-uuid', mockReq);

      expect(provisioningService.deleteProvisionedServer).toHaveBeenCalledWith('client-uuid', undefined);
    });

    it('should refuse plain workspace members (deleting the server deletes the workspace)', async () => {
      const mockReq = { apiKeyAuthenticated: false, user: { id: 'member-uuid', role: 'user' } } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: 'owner-uuid' } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue({
        clientId: 'client-uuid',
        userId: 'member-uuid',
        role: 'user',
      } as any);

      await expect(controller.deleteProvisionedServer('client-uuid', mockReq)).rejects.toThrow(ForbiddenException);
      expect(provisioningService.deleteProvisionedServer).not.toHaveBeenCalled();
    });
  });

  describe('Environment Variables Proxy', () => {
    const clientId = 'test-uuid';
    const agentId = 'agent-uuid';
    const envVarId = 'env-var-uuid';
    const mockEnvVar: EnvironmentVariableResponseDto = {
      id: envVarId,
      agentId,
      variable: 'API_KEY',
      content: 'secret-api-key-value',
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01'),
    };

    describe('getClientAgentEnvironmentVariables', () => {
      it('should proxy get environment variables request', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockEnvironmentVariablesProxyService.getEnvironmentVariables.mockResolvedValue([mockEnvVar]);

        const result = await controller.getClientAgentEnvironmentVariables(clientId, agentId, 50, 0, mockReq);

        expect(result).toEqual([mockEnvVar]);
        expect(mockEnvironmentVariablesProxyService.getEnvironmentVariables).toHaveBeenCalledWith(
          clientId,
          agentId,
          50,
          0,
        );
      });

      it('should use default pagination parameters', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockEnvironmentVariablesProxyService.getEnvironmentVariables.mockResolvedValue([]);

        await controller.getClientAgentEnvironmentVariables(clientId, agentId, undefined, undefined, mockReq);

        expect(mockEnvironmentVariablesProxyService.getEnvironmentVariables).toHaveBeenCalledWith(
          clientId,
          agentId,
          50,
          0,
        );
      });
    });

    describe('countClientAgentEnvironmentVariables', () => {
      it('should proxy count environment variables request', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockEnvironmentVariablesProxyService.countEnvironmentVariables.mockResolvedValue({ count: 5 });

        const result = await controller.countClientAgentEnvironmentVariables(clientId, agentId, mockReq);

        expect(result).toEqual({ count: 5 });
        expect(mockEnvironmentVariablesProxyService.countEnvironmentVariables).toHaveBeenCalledWith(clientId, agentId);
      });
    });

    describe('createClientAgentEnvironmentVariable', () => {
      it('should proxy create environment variable request', async () => {
        const createDto: CreateEnvironmentVariableDto = {
          variable: 'API_KEY',
          content: 'secret-api-key-value',
        };
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockEnvironmentVariablesProxyService.createEnvironmentVariable.mockResolvedValue(mockEnvVar);

        const result = await controller.createClientAgentEnvironmentVariable(clientId, agentId, createDto, mockReq);

        expect(result).toEqual(mockEnvVar);
        expect(mockEnvironmentVariablesProxyService.createEnvironmentVariable).toHaveBeenCalledWith(
          clientId,
          agentId,
          createDto,
        );
      });
    });

    describe('updateClientAgentEnvironmentVariable', () => {
      it('should proxy update environment variable request', async () => {
        const updateDto: UpdateEnvironmentVariableDto = {
          variable: 'UPDATED_API_KEY',
          content: 'updated-secret-value',
        };
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

        const updatedEnvVar: EnvironmentVariableResponseDto = {
          ...mockEnvVar,
          variable: 'UPDATED_API_KEY',
          content: 'updated-secret-value',
        };

        mockEnvironmentVariablesProxyService.updateEnvironmentVariable.mockResolvedValue(updatedEnvVar);

        const result = await controller.updateClientAgentEnvironmentVariable(
          clientId,
          agentId,
          envVarId,
          updateDto,
          mockReq,
        );

        expect(result).toEqual(updatedEnvVar);
        expect(mockEnvironmentVariablesProxyService.updateEnvironmentVariable).toHaveBeenCalledWith(
          clientId,
          agentId,
          envVarId,
          updateDto,
        );
      });
    });

    describe('deleteClientAgentEnvironmentVariable', () => {
      it('should proxy delete environment variable request', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockEnvironmentVariablesProxyService.deleteEnvironmentVariable.mockResolvedValue(undefined);

        await controller.deleteClientAgentEnvironmentVariable(clientId, agentId, envVarId, mockReq);

        expect(mockEnvironmentVariablesProxyService.deleteEnvironmentVariable).toHaveBeenCalledWith(
          clientId,
          agentId,
          envVarId,
        );
      });
    });

    describe('deleteAllClientAgentEnvironmentVariables', () => {
      it('should proxy delete all environment variables request', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockEnvironmentVariablesProxyService.deleteAllEnvironmentVariables.mockResolvedValue({ deletedCount: 3 });

        const result = await controller.deleteAllClientAgentEnvironmentVariables(clientId, agentId, mockReq);

        expect(result).toEqual({ deletedCount: 3 });
        expect(mockEnvironmentVariablesProxyService.deleteAllEnvironmentVariables).toHaveBeenCalledWith(
          clientId,
          agentId,
        );
      });
    });
  });

  describe('Agent Chat Sessions Proxy', () => {
    const clientId = 'client-uuid';
    const agentId = 'agent-uuid';
    const chatId = 'chat-uuid';
    const mockChatSession: ChatSessionResponseDto = {
      id: chatId,
      agentId,
      title: 'My chat',
      kind: 'user',
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01'),
    };

    describe('listClientAgentChatSessions', () => {
      it('should proxy list chat sessions request', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockChatsProxyService.list.mockResolvedValue([mockChatSession]);

        const result = await controller.listClientAgentChatSessions(clientId, agentId, 50, 0, mockReq);

        expect(result).toEqual([mockChatSession]);
        expect(mockChatsProxyService.list).toHaveBeenCalledWith(clientId, agentId, 50, 0);
      });
    });

    describe('countClientAgentChatSessions', () => {
      it('should proxy count chat sessions request', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockChatsProxyService.count.mockResolvedValue({ count: 5 });

        const result = await controller.countClientAgentChatSessions(clientId, agentId, mockReq);

        expect(result).toEqual({ count: 5 });
        expect(mockChatsProxyService.count).toHaveBeenCalledWith(clientId, agentId);
      });
    });

    describe('createClientAgentChatSession', () => {
      it('should proxy create chat session request', async () => {
        const createDto: CreateChatSessionDto = { title: 'My chat' };
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockChatsProxyService.create.mockResolvedValue(mockChatSession);

        const result = await controller.createClientAgentChatSession(clientId, agentId, createDto, mockReq);

        expect(result).toEqual(mockChatSession);
        expect(mockChatsProxyService.create).toHaveBeenCalledWith(clientId, agentId, createDto);
      });

      it('never lets users create handoff chats', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockChatsProxyService.create.mockResolvedValue(mockChatSession);

        await controller.createClientAgentChatSession(clientId, agentId, { title: 'x', kind: 'handoff' }, mockReq);

        expect(mockChatsProxyService.create).toHaveBeenCalledWith(clientId, agentId, { title: 'x' });
      });
    });

    describe('getClientAgentChatSession', () => {
      it('should proxy get chat session request', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockChatsProxyService.get.mockResolvedValue(mockChatSession);

        const result = await controller.getClientAgentChatSession(clientId, agentId, chatId, mockReq);

        expect(result).toEqual(mockChatSession);
        expect(mockChatsProxyService.get).toHaveBeenCalledWith(clientId, agentId, chatId);
      });
    });

    describe('updateClientAgentChatSession', () => {
      it('should proxy update chat session request', async () => {
        const updateDto: UpdateChatSessionDto = { title: 'Renamed' };
        const mockReq = { apiKeyAuthenticated: true } as any;
        const updated = { ...mockChatSession, title: 'Renamed' };

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockChatsProxyService.update.mockResolvedValue(updated);

        const result = await controller.updateClientAgentChatSession(clientId, agentId, chatId, updateDto, mockReq);

        expect(result).toEqual(updated);
        expect(mockChatsProxyService.update).toHaveBeenCalledWith(clientId, agentId, chatId, updateDto);
      });
    });

    describe('deleteClientAgentChatSession', () => {
      it('should proxy delete chat session request', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockChatsProxyService.delete.mockResolvedValue(undefined);

        await controller.deleteClientAgentChatSession(clientId, agentId, chatId, mockReq);

        expect(mockChatsProxyService.delete).toHaveBeenCalledWith(clientId, agentId, chatId);
      });
    });

    describe('listClientAgentChatSessionMessages', () => {
      it('should proxy list chat session messages request', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;
        const mockMessages = [
          {
            id: 'msg-1',
            actor: 'user',
            message: 'Hello',
            filtered: false,
            createdAt: new Date('2024-01-01'),
            updatedAt: new Date('2024-01-01'),
          },
        ];

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        mockChatsProxyService.listMessages.mockResolvedValue(mockMessages);

        const result = await controller.listClientAgentChatSessionMessages(clientId, agentId, chatId, 50, 0, mockReq);

        expect(result).toEqual(mockMessages);
        expect(mockChatsProxyService.listMessages).toHaveBeenCalledWith(clientId, agentId, chatId, 50, 0);
      });
    });
  });

  describe('Client User Management', () => {
    const clientId = 'client-uuid';
    const relationshipId = 'relationship-uuid';
    const mockClientUserResponse: ClientUserResponseDto = {
      id: relationshipId,
      userId: 'user-uuid',
      clientId: clientId,
      role: 'user' as ClientUserRole,
      userEmail: 'test@example.com',
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01'),
    };

    describe('getClientUsers', () => {
      it('should return list of client users', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        clientUsersService.getClientUsers.mockResolvedValue([mockClientUserResponse]);

        const result = await controller.getClientUsers(clientId, mockReq);

        expect(result).toEqual([mockClientUserResponse]);
        expect(clientUsersService.getClientUsers).toHaveBeenCalledWith(clientId);
      });

      it('should throw ForbiddenException when user does not have access', async () => {
        const mockReq = { apiKeyAuthenticated: false, user: { id: 'user-uuid', role: 'user' } } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: 'other-user-id' } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

        await expect(controller.getClientUsers(clientId, mockReq)).rejects.toThrow(ForbiddenException);
        expect(clientUsersService.getClientUsers).not.toHaveBeenCalled();
      });
    });

    describe('addClientUser', () => {
      it('should add a user to a client', async () => {
        const addClientUserDto: AddClientUserDto = {
          email: 'newuser@example.com',
          role: 'user' as ClientUserRole,
        };
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientsRepository.findByIdOrThrow.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        clientUsersService.addUserToClient.mockResolvedValue(mockClientUserResponse);

        const result = await controller.addClientUser(clientId, addClientUserDto, mockReq);

        expect(result).toEqual(mockClientUserResponse);
        expect(clientUsersService.addUserToClient).toHaveBeenCalledWith(
          clientId,
          addClientUserDto,
          '',
          UserRole.USER,
          false,
          undefined,
          { amr: undefined },
        );
      });

      it('should throw ForbiddenException when user does not have access', async () => {
        const addClientUserDto: AddClientUserDto = {
          email: 'newuser@example.com',
          role: 'user' as ClientUserRole,
        };
        const mockReq = { apiKeyAuthenticated: false, user: { id: 'user-uuid', role: 'user' } } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: 'other-user-id' } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

        await expect(controller.addClientUser(clientId, addClientUserDto, mockReq)).rejects.toThrow(ForbiddenException);
        expect(clientUsersService.addUserToClient).not.toHaveBeenCalled();
      });
    });

    describe('removeClientUser', () => {
      it('should remove a user from a client', async () => {
        const mockReq = { apiKeyAuthenticated: true } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: null } as any);
        clientsRepository.findByIdOrThrow.mockResolvedValue({ id: clientId, userId: null } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
        clientUsersService.removeUserFromClient.mockResolvedValue(undefined);

        await controller.removeClientUser(clientId, relationshipId, mockReq);

        expect(clientUsersService.removeUserFromClient).toHaveBeenCalledWith(
          clientId,
          relationshipId,
          '',
          UserRole.USER,
          false,
          undefined,
          { amr: undefined },
        );
      });

      it('should throw ForbiddenException when user does not have access', async () => {
        const mockReq = { apiKeyAuthenticated: false, user: { id: 'user-uuid', role: 'user' } } as any;

        clientsRepository.findById.mockResolvedValue({ id: clientId, userId: 'other-user-id' } as any);
        clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

        await expect(controller.removeClientUser(clientId, relationshipId, mockReq)).rejects.toThrow(
          ForbiddenException,
        );
        expect(clientUsersService.removeUserFromClient).not.toHaveBeenCalled();
      });
    });
  });
});
