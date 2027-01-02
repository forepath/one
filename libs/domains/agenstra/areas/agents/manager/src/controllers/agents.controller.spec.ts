import type { AgentModelsResponseDto, AgentResponseDto, CreateAgentResponseDto } from '@agenstra/agents-api';
import { Test, TestingModule } from '@nestjs/testing';

import { CreateAgentDto } from '../dto/create-agent.dto';
import { UpdateAgentDto } from '../dto/update-agent.dto';
import { AgentChangesService } from '../services/agent-changes.service';
import { AgentContainersService } from '../services/agent-containers.service';
import { AgentCreationService } from '../services/agent-creation.service';
import { AgentDetailsService } from '../services/agent-details.service';
import { AgentModelsService } from '../services/agent-models.service';
import { EnvironmentProgressService } from '../services/environment-progress.service';

import { AgentsController } from './agents.controller';

describe('AgentsController', () => {
  let controller: AgentsController;
  const mockAgentResponse: AgentResponseDto = {
    id: 'test-uuid',
    name: 'Test Agent',
    description: 'Test Description',
    agentType: 'opencode',
    chats: [
      {
        id: 'primary-chat-id',
        title: 'Chat',
        kind: 'primary',
        createdAt: new Date('2024-01-01'),
      },
    ],
    primaryChatId: 'primary-chat-id',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  };
  const mockCreateAgentResponse: CreateAgentResponseDto = {
    ...mockAgentResponse,
    password: 'generated-password-123',
  };
  const creation = { create: jest.fn() };
  const details = { list: jest.fn(), getDetails: jest.fn() };
  const changes = { update: jest.fn() };
  const containers = { start: jest.fn(), stop: jest.fn(), restart: jest.fn(), remove: jest.fn() };
  const models = { list: jest.fn() };
  const mockEnvironmentProgressService = {
    list: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AgentsController],
      providers: [
        { provide: AgentCreationService, useValue: creation },
        { provide: AgentDetailsService, useValue: details },
        { provide: AgentChangesService, useValue: changes },
        { provide: AgentContainersService, useValue: containers },
        { provide: AgentModelsService, useValue: models },
        {
          provide: EnvironmentProgressService,
          useValue: mockEnvironmentProgressService,
        },
      ],
    }).compile();

    controller = module.get<AgentsController>(AgentsController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getEnvironmentProgress', () => {
    it('should return active environment progress operations', () => {
      const operations = [
        {
          operationId: 'op-1',
          agentId: null,
          agentName: 'New Agent',
          operation: 'create' as const,
          status: 'running' as const,
          step: 'pullingImage' as const,
          stepIndex: 1,
          stepCount: 7,
          progress: 12,
          startedAt: '2024-01-01T00:00:00.000Z',
          updatedAt: '2024-01-01T00:00:01.000Z',
        },
      ];

      mockEnvironmentProgressService.list.mockReturnValue(operations);

      expect(controller.getEnvironmentProgress()).toEqual(operations);
      expect(mockEnvironmentProgressService.list).toHaveBeenCalled();
    });
  });

  describe('getAgents', () => {
    it('should return array of agents', async () => {
      const agents = [mockAgentResponse];

      details.list.mockResolvedValue(agents);

      const result = await controller.getAgents(10, 0);

      expect(result).toEqual(agents);
      expect(details.list).toHaveBeenCalledWith(10, 0);
    });

    it('should use default pagination values', async () => {
      const agents = [mockAgentResponse];

      details.list.mockResolvedValue(agents);

      const result = await controller.getAgents();

      expect(result).toEqual(agents);
      expect(details.list).toHaveBeenCalledWith(10, 0);
    });
  });

  describe('getAgent', () => {
    it('should return single agent', async () => {
      details.getDetails.mockResolvedValue(mockAgentResponse);

      const result = await controller.getAgent('test-uuid');

      expect(result).toEqual(mockAgentResponse);
      expect(details.getDetails).toHaveBeenCalledWith('test-uuid');
    });
  });

  describe('listAgentModels', () => {
    it('should return models map from service', async () => {
      const answer: AgentModelsResponseDto = { 'model-a': 'Model A', 'model-b': 'Model B' };

      models.list.mockResolvedValue(answer);

      const result = await controller.listAgentModels('test-uuid');

      expect(result).toEqual(answer);
      expect(models.list).toHaveBeenCalledWith('test-uuid');
    });

    it('should return empty object when service returns no models', async () => {
      models.list.mockResolvedValue({});

      const result = await controller.listAgentModels('test-uuid');

      expect(result).toEqual({});
      expect(models.list).toHaveBeenCalledWith('test-uuid');
    });
  });

  describe('createAgent', () => {
    it('should create new agent with auto-generated password', async () => {
      const createDto: CreateAgentDto = {
        name: 'New Agent',
        description: 'New Description',
      };

      creation.create.mockResolvedValue(mockCreateAgentResponse);

      const result = await controller.createAgent(createDto);

      expect(result).toEqual(mockCreateAgentResponse);
      expect(result.password).toBeDefined();
      expect(creation.create).toHaveBeenCalledWith(createDto);
    });
  });

  describe('updateAgent', () => {
    it('should update agent', async () => {
      const updateDto: UpdateAgentDto = {
        name: 'Updated Agent',
      };

      changes.update.mockResolvedValue(mockAgentResponse);

      const result = await controller.updateAgent('test-uuid', updateDto);

      expect(result).toEqual(mockAgentResponse);
      expect(changes.update).toHaveBeenCalledWith('test-uuid', updateDto);
    });
  });

  describe('deleteAgent', () => {
    it('should delete agent', async () => {
      containers.remove.mockResolvedValue(undefined);

      await controller.deleteAgent('test-uuid');

      expect(containers.remove).toHaveBeenCalledWith('test-uuid');
    });
  });

  describe('startAgent', () => {
    it('should start agent and return agent response', async () => {
      containers.start.mockResolvedValue(mockAgentResponse);

      const result = await controller.startAgent('test-uuid');

      expect(result).toEqual(mockAgentResponse);
      expect(containers.start).toHaveBeenCalledWith('test-uuid');
    });
  });

  describe('stopAgent', () => {
    it('should stop agent and return agent response', async () => {
      containers.stop.mockResolvedValue(mockAgentResponse);

      const result = await controller.stopAgent('test-uuid');

      expect(result).toEqual(mockAgentResponse);
      expect(containers.stop).toHaveBeenCalledWith('test-uuid');
    });
  });

  describe('restartAgent', () => {
    it('should restart agent and return agent response', async () => {
      containers.restart.mockResolvedValue(mockAgentResponse);

      const result = await controller.restartAgent('test-uuid');

      expect(result).toEqual(mockAgentResponse);
      expect(containers.restart).toHaveBeenCalledWith('test-uuid');
    });
  });
});
