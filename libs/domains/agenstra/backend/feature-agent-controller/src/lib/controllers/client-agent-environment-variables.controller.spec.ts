import {
  CreateEnvironmentVariableDto,
  EnvironmentVariableResponseDto,
  UpdateEnvironmentVariableDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import { ClientUsersRepository } from '@forepath/identity/backend';
import { Test, TestingModule } from '@nestjs/testing';

import { ClientsRepository } from '../repositories/clients.repository';
import { ClientAgentEnvironmentVariablesProxyService } from '../services/client-agent-environment-variables-proxy.service';

import { ClientAgentEnvironmentVariablesController } from './client-agent-environment-variables.controller';

describe('ClientAgentEnvironmentVariablesController', () => {
  let controller: ClientAgentEnvironmentVariablesController;
  let clientsRepository: jest.Mocked<ClientsRepository>;
  let clientUsersRepository: jest.Mocked<ClientUsersRepository>;
  const mockEnvironmentVariablesProxyService = {
    getEnvironmentVariables: jest.fn(),
    countEnvironmentVariables: jest.fn(),
    createEnvironmentVariable: jest.fn(),
    updateEnvironmentVariable: jest.fn(),
    deleteEnvironmentVariable: jest.fn(),
    deleteAllEnvironmentVariables: jest.fn(),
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
      controllers: [ClientAgentEnvironmentVariablesController],
      providers: [
        {
          provide: ClientAgentEnvironmentVariablesProxyService,
          useValue: mockEnvironmentVariablesProxyService,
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

    controller = module.get<ClientAgentEnvironmentVariablesController>(ClientAgentEnvironmentVariablesController);
    clientsRepository = module.get(ClientsRepository);
    clientUsersRepository = module.get(ClientUsersRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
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
});
