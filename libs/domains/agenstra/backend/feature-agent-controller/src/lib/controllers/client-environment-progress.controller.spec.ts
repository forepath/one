import { ClientUsersRepository } from '@forepath/identity/backend';
import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ClientsRepository } from '../repositories/clients.repository';
import { ClientAgentProxyService } from '../services/client-agent-proxy.service';

import { ClientEnvironmentProgressController } from './client-environment-progress.controller';

describe('ClientEnvironmentProgressController', () => {
  let controller: ClientEnvironmentProgressController;
  let proxyService: jest.Mocked<ClientAgentProxyService>;
  let clientsRepository: jest.Mocked<ClientsRepository>;
  let clientUsersRepository: jest.Mocked<ClientUsersRepository>;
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
      controllers: [ClientEnvironmentProgressController],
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

    controller = module.get<ClientEnvironmentProgressController>(ClientEnvironmentProgressController);
    proxyService = module.get(ClientAgentProxyService);
    clientsRepository = module.get(ClientsRepository);
    clientUsersRepository = module.get(ClientUsersRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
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
});
