import {
  ChatSessionResponseDto,
  CreateChatSessionDto,
  UpdateChatSessionDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import { ClientUsersRepository } from '@forepath/identity/backend';
import { Test, TestingModule } from '@nestjs/testing';

import { ClientsRepository } from '../repositories/clients.repository';
import { ClientAgentChatsProxyService } from '../services/client-agent-chats-proxy.service';

import { ClientAgentChatsController } from './client-agent-chats.controller';

describe('ClientAgentChatsController', () => {
  let controller: ClientAgentChatsController;
  let clientsRepository: jest.Mocked<ClientsRepository>;
  let clientUsersRepository: jest.Mocked<ClientUsersRepository>;
  const mockChatsProxyService = {
    list: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    get: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    listMessages: jest.fn(),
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
      controllers: [ClientAgentChatsController],
      providers: [
        {
          provide: ClientAgentChatsProxyService,
          useValue: mockChatsProxyService,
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

    controller = module.get<ClientAgentChatsController>(ClientAgentChatsController);
    clientsRepository = module.get(ClientsRepository);
    clientUsersRepository = module.get(ClientUsersRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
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
});
