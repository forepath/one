import {
  AddClientUserDto,
  ClientUserResponseDto,
  ClientUserRole,
  ClientUsersRepository,
  ClientUsersService,
  UserRole,
} from '@forepath/identity/backend';
import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ClientsRepository } from '../repositories/clients.repository';
import { WorkspaceAccessService } from '../services/workspace-access.service';
import { WorkspacesService } from '../services/workspaces.service';

import { ClientUsersController } from './client-users.controller';

describe('ClientUsersController', () => {
  let controller: ClientUsersController;
  let clientUsersService: jest.Mocked<ClientUsersService>;
  let clientsRepository: jest.Mocked<ClientsRepository>;
  let clientUsersRepository: jest.Mocked<ClientUsersRepository>;
  const mockClientUsersService = {
    addUserToClient: jest.fn(),
    removeUserFromClient: jest.fn(),
    getClientUsers: jest.fn(),
  };
  const mockClientsRepository = {
    findById: jest.fn(),
    getById: jest.fn(),
  };
  const mockClientUsersRepository = {
    findUserClientAccess: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ClientUsersController],
      providers: [
        WorkspaceAccessService,
        WorkspacesService,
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
      ],
    }).compile();

    controller = module.get<ClientUsersController>(ClientUsersController);
    clientUsersService = module.get(ClientUsersService);
    clientsRepository = module.get(ClientsRepository);
    clientUsersRepository = module.get(ClientUsersRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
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
        clientsRepository.getById.mockResolvedValue({ id: clientId, userId: null } as any);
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
        clientsRepository.getById.mockResolvedValue({ id: clientId, userId: null } as any);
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
