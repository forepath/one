import {
  AgentResponseDto,
  CreateAgentDto,
  CreateAgentResponseDto,
  UpdateAgentDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import {
  ClientUserRole,
  ClientUsersRepository,
  WORKSPACE_MANAGEMENT_FORBIDDEN_MESSAGE,
} from '@forepath/identity/backend';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ClientsRepository } from '../repositories/clients.repository';
import { WorkspaceSearchIndexService } from '../search/workspace-search-index.service';
import { AssistantConfigurationsService } from '../services/assistant-configurations.service';
import { ClientAgentProxyService } from '../services/client-agent-proxy.service';

import { ClientAgentsController } from './client-agents.controller';

describe('ClientAgentsController', () => {
  let controller: ClientAgentsController;
  let proxyService: jest.Mocked<ClientAgentProxyService>;
  let clientsRepository: jest.Mocked<ClientsRepository>;
  let clientUsersRepository: jest.Mocked<ClientUsersRepository>;
  let assistantConfigurations: { synchronize: jest.Mock; forget: jest.Mock };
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
  const mockClientsRepository = {
    findById: jest.fn(),
    findByIdOrThrow: jest.fn(),
  };
  const mockClientUsersRepository = {
    findUserClientAccess: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ClientAgentsController],
      providers: [
        {
          provide: ClientAgentProxyService,
          useValue: mockProxyService,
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
          provide: AssistantConfigurationsService,
          useValue: {
            buildCreationPlatformPolicy: jest.fn().mockResolvedValue({
              egress: { mode: 'enforce', allowHosts: [], denyHosts: [] },
              messageFilters: [],
            }),
            synchronize: jest.fn(),
            forget: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    controller = module.get<ClientAgentsController>(ClientAgentsController);
    proxyService = module.get(ClientAgentProxyService);
    clientsRepository = module.get(ClientsRepository);
    clientUsersRepository = module.get(ClientUsersRepository);
    assistantConfigurations = module.get(AssistantConfigurationsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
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
      expect(assistantConfigurations.synchronize).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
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

  describe('deleteClientAgent', () => {
    it('should delete agent for a client', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      proxyService.deleteClientAgent.mockResolvedValue(undefined);

      await controller.deleteClientAgent('client-uuid', 'agent-uuid', mockReq);

      expect(proxyService.deleteClientAgent).toHaveBeenCalledWith('client-uuid', 'agent-uuid', undefined);
      expect(assistantConfigurations.forget).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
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
      expect(assistantConfigurations.synchronize).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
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
      expect(assistantConfigurations.synchronize).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
    });
  });
});
