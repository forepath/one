import { ClientUsersRepository, UserRole } from '@forepath/identity/backend';
import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ClientsRepository } from '../repositories/clients.repository';
import { ClientAgentVncProxyService } from '../services/client-agent-vnc-proxy.service';

import { ClientAgentVncController } from './client-agent-vnc.controller';

describe('ClientAgentVncController', () => {
  let controller: ClientAgentVncController;
  const mockVncProxyService = {
    createSession: jest.fn(),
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
      controllers: [ClientAgentVncController],
      providers: [
        {
          provide: ClientAgentVncProxyService,
          useValue: mockVncProxyService,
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

    controller = module.get<ClientAgentVncController>(ClientAgentVncController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createClientAgentVncSession', () => {
    it('opens the desktop for the user who asks, with the way they signed in', async () => {
      mockClientsRepository.findById.mockResolvedValue({ id: 'test-uuid', userId: 'u1' });
      mockVncProxyService.createSession.mockResolvedValue({ ticket: 't', expiresIn: 60 });

      const req = { user: { id: 'u1', roles: [UserRole.USER], amr: ['pat'] } } as any;

      expect(await controller.createClientAgentVncSession('test-uuid', 'agent-uuid', req)).toEqual({
        ticket: 't',
        expiresIn: 60,
      });
      expect(mockVncProxyService.createSession).toHaveBeenCalledWith('test-uuid', 'agent-uuid', {
        subject: 'u1',
        isApiKeyAuth: false,
        userRole: UserRole.USER,
        amr: ['pat'],
      });
    });

    it('refuses workspaces of others', async () => {
      mockClientsRepository.findById.mockResolvedValue({ id: 'test-uuid', userId: 'other' });
      mockClientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      const req = { user: { id: 'u1', roles: [UserRole.USER] } } as any;

      await expect(controller.createClientAgentVncSession('test-uuid', 'agent-uuid', req)).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockVncProxyService.createSession).not.toHaveBeenCalled();
    });
  });
});
