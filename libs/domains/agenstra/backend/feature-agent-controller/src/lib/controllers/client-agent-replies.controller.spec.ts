import { ClientUsersRepository, UserRole } from '@forepath/identity/backend';
import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ClientsRepository } from '../repositories/clients.repository';
import { ClientAgentProxyService } from '../services/client-agent-proxy.service';

import { ClientAgentRepliesController } from './client-agent-replies.controller';

describe('ClientAgentRepliesController', () => {
  let controller: ClientAgentRepliesController;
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
      controllers: [ClientAgentRepliesController],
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
      ],
    }).compile();

    controller = module.get<ClientAgentRepliesController>(ClientAgentRepliesController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('replies to agents', () => {
    const owner = { user: { id: 'u1', roles: [UserRole.USER] } } as any;

    it('passes on answers to permissions and questions', async () => {
      mockClientsRepository.findById.mockResolvedValue({ id: 'test-uuid', userId: 'u1' });
      await controller.replyClientAgentPermission('test-uuid', 'agent-uuid', 'p1', { reply: 'once' }, owner);
      await controller.replyClientAgentQuestion('test-uuid', 'agent-uuid', 'q1', { answers: ['yes'] }, owner);

      expect(mockProxyService.replyClientAgentPermission).toHaveBeenCalledWith('test-uuid', 'agent-uuid', 'p1', {
        reply: 'once',
      });
      expect(mockProxyService.replyClientAgentQuestion).toHaveBeenCalledWith('test-uuid', 'agent-uuid', 'q1', {
        answers: ['yes'],
      });
    });

    it('refuses answers for workspaces of others', async () => {
      mockClientsRepository.findById.mockResolvedValue({ id: 'test-uuid', userId: 'other' });
      mockClientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.replyClientAgentPermission('test-uuid', 'agent-uuid', 'p1', { reply: 'once' }, owner),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        controller.replyClientAgentQuestion('test-uuid', 'agent-uuid', 'q1', { reply: 'reject' }, owner),
      ).rejects.toThrow(ForbiddenException);
      expect(mockProxyService.replyClientAgentPermission).not.toHaveBeenCalled();
      expect(mockProxyService.replyClientAgentQuestion).not.toHaveBeenCalled();
    });
  });
});
