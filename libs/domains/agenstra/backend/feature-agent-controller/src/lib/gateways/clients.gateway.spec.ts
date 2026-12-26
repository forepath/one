import {
  ClientAgentCredentialsRepository,
  ClientUsersRepository,
  SocketAuthService,
  UserRole,
} from '@forepath/identity/backend';
import { Test, TestingModule } from '@nestjs/testing';

import { StatisticsInteractionKind } from '../entities/statistics-chat-io.entity';
import { AgenstraNotificationPublisher } from '../notifications/agenstra-notification.publisher';
import { ClientsRepository } from '../repositories/clients.repository';
import { WorkspaceSearchIndexService } from '../search/workspace-search-index.service';
import { AgenstraAttachmentsService } from '../services/agenstra-attachments.service';
import { AgentConsoleStatusService } from '../services/agent-console-status.service';
import { AgentContextRequestHandlerService } from '../services/agent-context-request-handler.service';
import { AgentHandoffRequestHandlerService } from '../services/agent-handoff-request-handler.service';
import { AgentTaskRequestHandlerService } from '../services/agent-task-request-handler.service';
import { AutoContextResolverService } from '../services/auto-context-resolver.service';
import { ChatPlanChatSyncService } from '../services/chat-plan-chat-sync.service';
import { ChatPlanOrchestratorService } from '../services/chat-plan-orchestrator.service';
import { ChatPlanRealtimeService } from '../services/chat-plan-realtime.service';
import { ChatPlanService } from '../services/chat-plan.service';
import { ClientAutomationChatRealtimeService } from '../services/client-automation-chat-realtime.service';
import { ClientWorkspaceConfigurationOverridesProxyService } from '../services/client-workspace-configuration-overrides-proxy.service';
import { ClientsService } from '../services/clients.service';
import { KnowledgeTreeService } from '../services/knowledge-tree.service';
import { StatisticsService } from '../services/statistics.service';
import { TicketAutomationChatSyncService } from '../services/ticket-automation-chat-sync.service';
import { TicketsService } from '../services/tickets.service';

import { ClientsGateway, isValidTerminalSessionIdPayload } from './clients.gateway';

jest.mock(
  'socket.io-client',
  () => {
    const emit = jest.fn();
    const onAny = jest.fn();
    const handlers: Map<string, Array<(...args: unknown[]) => void>> = new Map();
    const onceHandlers: Map<string, Array<(...args: unknown[]) => void>> = new Map();
    const on = jest.fn((event: string, handler: (...args: unknown[]) => void) => {
      if (!handlers.has(event)) {
        handlers.set(event, []);
      }

      handlers.get(event)!.push(handler);
    });
    const once = jest.fn((event: string, handler: (...args: unknown[]) => void) => {
      if (!onceHandlers.has(event)) {
        onceHandlers.set(event, []);
      }

      onceHandlers.get(event)!.push(handler);
    });
    const off = jest.fn((event: string, handler?: (...args: unknown[]) => void) => {
      if (handler) {
        const eventHandlers = handlers.get(event);

        if (eventHandlers) {
          const index = eventHandlers.indexOf(handler);

          if (index > -1) {
            eventHandlers.splice(index, 1);
          }
        }

        const eventOnceHandlers = onceHandlers.get(event);

        if (eventOnceHandlers) {
          const index = eventOnceHandlers.indexOf(handler);

          if (index > -1) {
            eventOnceHandlers.splice(index, 1);
          }
        }
      } else {
        handlers.delete(event);
        onceHandlers.delete(event);
      }
    });
    const disconnect = jest.fn();
    const removeAllListeners = jest.fn(() => {
      handlers.clear();
      onceHandlers.clear();
    });
    const triggerEvent = (event: string, ...args: unknown[]) => {
      // Trigger once handlers first (they're removed after first call)
      const onceHandlersForEvent = onceHandlers.get(event);

      if (onceHandlersForEvent) {
        onceHandlersForEvent.forEach((handler) => handler(...args));
        onceHandlers.delete(event);
      }

      // Trigger regular handlers
      const handlersForEvent = handlers.get(event);

      if (handlersForEvent) {
        handlersForEvent.forEach((handler) => handler(...args));
      }
    };
    const remote = {
      id: 'remote-1',
      emit,
      onAny,
      on,
      once,
      off,
      disconnect,
      removeAllListeners,
      disconnected: false,
      connected: true, // Default to connected so setClientSuccess emits immediately
      triggerEvent, // Helper to trigger events in tests
    };

    return { io: jest.fn(() => remote) };
  },
  { virtual: true },
);

describe('ClientsGateway', () => {
  let gateway: ClientsGateway;
  let clientsRepository: jest.Mocked<ClientsRepository>;
  let statisticsService: jest.Mocked<StatisticsService>;

  beforeAll(() => {
    process.env.CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST = 'true';
  });

  afterAll(() => {
    delete process.env.CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST;
  });
  const mockClientsService = {
    findOne: jest.fn(),
  };
  const mockClientsRepository = {
    findById: jest.fn(),
    findByIdOrThrow: jest.fn(),
  };
  const mockCredentialsRepo = {
    findByClientAndAgent: jest.fn(),
  };
  const mockClientUsersRepository = {
    findUserClientAccess: jest.fn(),
  };
  const mockSocketAuthService = {
    validateAndGetUser: jest
      .fn()
      .mockResolvedValue({ isApiKeyAuth: true, user: { id: 'api-key-user', roles: ['admin'] } }),
  };
  const mockStatisticsService = {
    recordChatInput: jest.fn().mockResolvedValue(undefined),
    recordChatOutput: jest.fn().mockResolvedValue(undefined),
    recordChatFilterDrop: jest.fn().mockResolvedValue(undefined),
    recordChatFilterFlag: jest.fn().mockResolvedValue(undefined),
  };
  const mockClientAutomationChatRealtime = {
    attachServer: jest.fn(),
  };
  const mockTicketAutomationChatSync = {
    hydrateForAgentClient: jest.fn().mockResolvedValue(undefined),
  };
  const mockTicketsService = {
    getPrototypePromptByClientSha: jest.fn().mockResolvedValue(null),
    getPrototypePromptWithRefByClientSha: jest.fn().mockResolvedValue(null),
    resolveTicketIdByClientSha: jest.fn().mockResolvedValue(null),
  };
  const mockKnowledgeTreeService = {
    collectPromptContextsByHashes: jest.fn().mockResolvedValue({ promptSections: [] }),
    collectPromptContextsForSource: jest.fn().mockResolvedValue({ promptSections: [] }),
    findNodeBySha: jest.fn().mockResolvedValue(null),
  };
  const mockAutoContextResolverService = {
    resolve: jest.fn().mockImplementation(async ({ contextInjection }) => contextInjection),
  };
  const mockWorkspaceConfigurationOverridesProxy = {
    getConfigurationOverrides: jest.fn().mockResolvedValue([]),
  };
  const mockAgentConsoleStatusService = {
    onAgentChatActivity: jest.fn().mockResolvedValue(undefined),
    notifyVcsStateChanged: jest.fn().mockResolvedValue(undefined),
  };
  const mockNotificationPublisher = {
    publishChatMessage: jest.fn(),
    publishFilterRuleTriggered: jest.fn(),
    publishAgentPermissionDenied: jest.fn(),
    publishAgentSessionFailed: jest.fn(),
    publishAgentChatFailed: jest.fn(),
  };
  const mockWorkspaceSearchIndex = {
    applyPathChanges: jest.fn().mockResolvedValue(undefined),
    rebuild: jest.fn().mockResolvedValue(undefined),
    purgeAgent: jest.fn().mockResolvedValue(undefined),
    getStatus: jest.fn().mockReturnValue({ status: 'missing', docCount: 0 }),
  };
  const mockAttachmentsService = { resolveContextAttachments: jest.fn().mockResolvedValue([]) };
  const createMockSocket = (id = 'socket-1', withUserInfo = true) => {
    const emitted: Record<string, unknown>[] = [];
    const socket = {
      id,
      emit: jest.fn((event: string, payload: unknown) => emitted.push({ event, payload })),
      join: jest.fn().mockResolvedValue(undefined),
      leave: jest.fn().mockResolvedValue(undefined),
      getEmitted: () => emitted,
      connected: true, // Required for event forwarding in gateway
      data: withUserInfo ? { userInfo: { isApiKeyAuth: true, user: { id: 'api-key-user', roles: ['admin'] } } } : {},
    } as any;

    return socket;
  };
  const mockAgentContextRequests = { attach: jest.fn() };
  const mockAgentTaskRequests = { attach: jest.fn() };
  const mockAgentHandoffRequests = { attach: jest.fn() };

  beforeEach(async () => {
    mockClientUsersRepository.findUserClientAccess.mockResolvedValue(null);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClientsGateway,
        { provide: ClientsService, useValue: mockClientsService },
        { provide: ClientsRepository, useValue: mockClientsRepository },
        { provide: ClientUsersRepository, useValue: mockClientUsersRepository },
        { provide: ClientAgentCredentialsRepository, useValue: mockCredentialsRepo },
        { provide: SocketAuthService, useValue: mockSocketAuthService },
        { provide: StatisticsService, useValue: mockStatisticsService },
        { provide: ClientAutomationChatRealtimeService, useValue: mockClientAutomationChatRealtime },
        { provide: TicketAutomationChatSyncService, useValue: mockTicketAutomationChatSync },
        {
          provide: ChatPlanRealtimeService,
          useValue: { attachServer: jest.fn() },
        },
        {
          provide: ChatPlanChatSyncService,
          useValue: { hydrateForAgentClient: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: ChatPlanService,
          useValue: {
            create: jest.fn(),
            cancel: jest.fn(),
            getEntityOrThrow: jest.fn(),
            collectPromptContextsByShas: jest.fn().mockResolvedValue({ promptSections: [], refs: [] }),
          },
        },
        {
          provide: ChatPlanOrchestratorService,
          useValue: {
            startExplore: jest.fn(),
            startRefine: jest.fn(),
            startExecute: jest.fn(),
          },
        },
        { provide: TicketsService, useValue: mockTicketsService },
        { provide: KnowledgeTreeService, useValue: mockKnowledgeTreeService },
        { provide: AutoContextResolverService, useValue: mockAutoContextResolverService },
        { provide: AgentConsoleStatusService, useValue: mockAgentConsoleStatusService },
        {
          provide: ClientWorkspaceConfigurationOverridesProxyService,
          useValue: mockWorkspaceConfigurationOverridesProxy,
        },
        {
          provide: AgenstraNotificationPublisher,
          useValue: mockNotificationPublisher,
        },
        {
          provide: WorkspaceSearchIndexService,
          useValue: mockWorkspaceSearchIndex,
        },
        { provide: AgenstraAttachmentsService, useValue: mockAttachmentsService },
        { provide: AgentContextRequestHandlerService, useValue: mockAgentContextRequests },
        { provide: AgentTaskRequestHandlerService, useValue: mockAgentTaskRequests },
        { provide: AgentHandoffRequestHandlerService, useValue: mockAgentHandoffRequests },
      ],
    }).compile();

    gateway = module.get(ClientsGateway);
    clientsRepository = module.get(ClientsRepository);
    statisticsService = module.get(StatisticsService);
  });

  afterEach(async () => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(gateway).toBeInstanceOf(ClientsGateway);
  });

  it('should set client on setClient and emit success', async () => {
    const socket = createMockSocket();

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    expect(clientsRepository.findByIdOrThrow).toHaveBeenCalledWith('client-uuid');
    expect(socket.emit).toHaveBeenCalledWith('setClientSuccess', expect.objectContaining({ clientId: 'client-uuid' }));
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };

    expect(io).toHaveBeenCalledWith(
      'http://localhost:3100/socket/agents',
      expect.objectContaining({ auth: expect.any(Function) }),
    );

    // Credentials are resolved per (re)connect through the handshake `auth` callback (never a stale static header).
    const options = io.mock.calls.at(-1)[1] as {
      auth: (cb: (data: Record<string, string>) => void) => void;
      extraHeaders?: Record<string, string>;
    };

    expect(options.extraHeaders?.Authorization).toBeUndefined();
    // Every (re)connect resolves DNS through the pinned public-address lookup (non-pooling agent).
    expect(
      (options as unknown as { agent: { options: { lookup?: unknown; keepAlive?: boolean } } }).agent.options,
    ).toEqual(expect.objectContaining({ lookup: expect.any(Function), keepAlive: false }));
    await expect(new Promise((resolve) => options.auth(resolve))).resolves.toEqual({ Authorization: 'Bearer x' });

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'rotated',
    } as any);
    await expect(new Promise((resolve) => options.auth(resolve))).resolves.toEqual({ Authorization: 'Bearer rotated' });
  });

  describe('handleRefineChatPlan', () => {
    const planEntity = { id: 'plan-1', clientId: 'client-uuid', agentId: 'agent-uuid' };
    const setupRefine = () => {
      const socket = createMockSocket();
      const chatPlanService = (gateway as any).chatPlanService as { getEntityOrThrow: jest.Mock };
      const orchestrator = (gateway as any).chatPlanOrchestrator as { startRefine: jest.Mock };

      (gateway as any).selectedClientBySocket.set(socket.id, 'client-uuid');
      chatPlanService.getEntityOrThrow.mockResolvedValue(planEntity);

      return { socket, orchestrator };
    };

    it('should start refine without replacing the stored context when none is sent', async () => {
      const { socket, orchestrator } = setupRefine();

      await gateway.handleRefineChatPlan(
        { agentId: 'agent-uuid', planId: 'plan-1', message: ' tweak step 2 ', correlationId: 'c-1' },
        socket,
      );

      expect(orchestrator.startRefine).toHaveBeenCalledWith('plan-1', 'tweak step 2', undefined, null);
      expect(mockAutoContextResolverService.resolve).not.toHaveBeenCalled();
      expect(socket.emit).toHaveBeenCalledWith(
        'forwardAck',
        expect.objectContaining({ received: true, event: 'refineChatPlan', planId: 'plan-1' }),
      );
    });

    it('should enrich and forward a replacement context snapshot', async () => {
      const { socket, orchestrator } = setupRefine();

      await gateway.handleRefineChatPlan(
        {
          agentId: 'agent-uuid',
          planId: 'plan-1',
          message: 'include the ticket',
          correlationId: 'c-2',
          contextInjection: { includeWorkspace: true, environmentIds: ['agent-uuid'], ticketShas: ['329ec4f'] },
        },
        socket,
      );

      expect(mockAutoContextResolverService.resolve).toHaveBeenCalledWith(
        expect.objectContaining({ clientId: 'client-uuid', prompt: 'include the ticket' }),
      );
      expect(orchestrator.startRefine).toHaveBeenCalledWith(
        'plan-1',
        'include the ticket',
        expect.objectContaining({ includeWorkspace: true, environmentIds: ['agent-uuid'] }),
        null,
      );
    });

    it('should attribute the refine to the socket user (activity log)', async () => {
      const { socket, orchestrator } = setupRefine();

      (socket as unknown as { data: unknown }).data = { userInfo: { userId: 'user-7' } };

      await gateway.handleRefineChatPlan({ agentId: 'agent-uuid', planId: 'plan-1', message: 'x' }, socket);

      expect(orchestrator.startRefine).toHaveBeenCalledWith('plan-1', 'x', undefined, 'user-7');
    });

    it('should reject refine for a plan owned by another client', async () => {
      const { socket, orchestrator } = setupRefine();
      const chatPlanService = (gateway as any).chatPlanService as { getEntityOrThrow: jest.Mock };

      chatPlanService.getEntityOrThrow.mockResolvedValue({ ...planEntity, clientId: 'other-client' });

      await gateway.handleRefineChatPlan(
        {
          agentId: 'agent-uuid',
          planId: 'plan-1',
          message: 'x',
          correlationId: 'c-3',
          contextInjection: { includeWorkspace: true },
        },
        socket,
      );

      expect(orchestrator.startRefine).not.toHaveBeenCalled();
      expect(mockAutoContextResolverService.resolve).not.toHaveBeenCalled();
      expect(socket.emit).toHaveBeenCalledWith('error', { message: 'Plan not found' });
    });
  });

  it('should enrich forwarded chat context with ticket prompt trees by sha', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    mockCredentialsRepo.findByClientAndAgent.mockResolvedValue({ password: 'pw' });
    mockTicketsService.getPrototypePromptWithRefByClientSha.mockResolvedValue({
      prompt: 'Parent tickets...\nThis ticket and its subtasks:\n...',
      longSha: '329ec4f443e9dd75319f770816c5c1ee337f2134',
      title: 'Login fix',
    });

    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    const forwardPromise = gateway.handleForward(
      {
        event: 'chat',
        agentId: 'agent-uuid',
        payload: {
          message: 'hello',
          contextInjection: { includeWorkspace: true, ticketShas: ['329ec4f'] },
        },
      },
      socket,
    );

    await new Promise((resolve) => setImmediate(resolve));
    remote.triggerEvent('loginSuccess');
    await forwardPromise;

    expect(mockTicketsService.getPrototypePromptWithRefByClientSha).toHaveBeenCalledWith('client-uuid', '329ec4f');
    expect(mockWorkspaceConfigurationOverridesProxy.getConfigurationOverrides).toHaveBeenCalledWith('client-uuid');
    expect(mockAutoContextResolverService.resolve).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: 'client-uuid',
        workspaceAutoEnrichEnabledGlobal: undefined,
        workspaceAutoEnrichVectorMaxCosineDistance: undefined,
      }),
    );
    expect(remote.emit).toHaveBeenCalledWith(
      'chat',
      expect.objectContaining({
        contextInjection: expect.objectContaining({
          ticketShas: ['329ec4f'],
          ticketContexts: ['Parent tickets...\nThis ticket and its subtasks:\n...'],
          ticketContextRefs: [{ sha: '329ec4f443e9dd75319f770816c5c1ee337f2134', title: 'Login fix' }],
        }),
      }),
    );
  });

  it('resolves chat context with the socket user identity (no anonymous knowledge lookups)', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    socket.data = {
      userInfo: {
        isApiKeyAuth: false,
        userId: 'admin-1',
        user: { id: 'admin-1', roles: ['admin'], amr: ['pwd'] },
      },
    };
    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    mockCredentialsRepo.findByClientAndAgent.mockResolvedValue({ password: 'pw' });

    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    const forwardPromise = gateway.handleForward(
      {
        event: 'chat',
        agentId: 'agent-uuid',
        payload: { message: 'hello', contextInjection: { knowledgeShas: ['abcd1234'] } },
      },
      socket,
    );

    await new Promise((resolve) => setImmediate(resolve));
    remote.triggerEvent('loginSuccess');
    await forwardPromise;

    const identity = expect.objectContaining({ user: expect.objectContaining({ id: 'admin-1', roles: ['admin'] }) });

    expect(mockAutoContextResolverService.resolve).toHaveBeenCalledWith(expect.objectContaining({ req: identity }));
    expect(mockKnowledgeTreeService.collectPromptContextsByHashes).toHaveBeenCalledWith(
      'client-uuid',
      ['abcd1234'],
      identity,
    );
    expect(socket.emit).not.toHaveBeenCalledWith('error', expect.anything());
  });

  it('resolves linked plans for the chat agent only (with the user identity) into plan contexts and refs', async () => {
    const chatPlanService = (gateway as any).chatPlanService as { collectPromptContextsByShas: jest.Mock };
    const identity = { user: { id: 'user-1' } };
    const planSha = 'abcd'.repeat(10);

    mockAutoContextResolverService.resolve.mockImplementationOnce(async (input: any) => input.contextInjection);
    chatPlanService.collectPromptContextsByShas.mockResolvedValueOnce({
      promptSections: ['Chat Plan: Login\nPlan:\n- step'],
      refs: [{ sha: planSha, title: 'Login' }],
    });

    const enriched = (await (gateway as any).enrichForwardPayloadWithTicketContext(
      'client-uuid',
      'agent-uuid',
      { message: 'continue the login plan', contextInjection: { planShas: [' ABCD1234 ', 'not-a-sha'] } },
      identity,
    )) as { contextInjection: Record<string, unknown> };

    expect(chatPlanService.collectPromptContextsByShas).toHaveBeenCalledWith(
      'client-uuid',
      'agent-uuid',
      ['abcd1234'],
      identity,
    );
    expect(enriched.contextInjection).toMatchObject({
      planShas: [planSha],
      planContexts: ['Chat Plan: Login\nPlan:\n- step'],
      planContextRefs: [{ sha: planSha, title: 'Login' }],
    });
  });

  it('should emit error on setClient when missing clientId', async () => {
    const socket = createMockSocket();

    await gateway.handleSetClient({} as any, socket);
    expect(socket.emit).toHaveBeenCalledWith('error', expect.objectContaining({ message: expect.any(String) }));
  });

  it('should emit Unauthorized when socket has no userInfo', async () => {
    const socket = createMockSocket('socket-1', false);

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    expect(socket.emit).toHaveBeenCalledWith('error', { message: 'Unauthorized' });
  });

  it('should emit error when user lacks access to client (403)', async () => {
    const socket = createMockSocket();

    (socket as any).data = {
      userInfo: {
        userId: 'user-without-access',
        userRole: UserRole.USER,
        isApiKeyAuth: false,
        user: { id: 'user-without-access', roles: ['user'] },
      },
    };
    mockClientsRepository.findById.mockResolvedValue({
      id: 'client-uuid',
      userId: 'other-owner',
    } as any);
    mockClientUsersRepository.findUserClientAccess.mockResolvedValue(null);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    expect(socket.emit).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ message: 'You do not have access to this client' }),
    );
  });

  it('should emit error on setClient when findOne throws', async () => {
    const socket = createMockSocket();

    mockClientsRepository.findByIdOrThrow.mockRejectedValue(new Error('not found'));
    await gateway.handleSetClient({ clientId: 'bad' }, socket);
    expect(socket.emit).toHaveBeenCalledWith('error', expect.objectContaining({ message: 'not found' }));
  });

  it('should emit error on forward without setClient', async () => {
    const socket = createMockSocket();

    await gateway.handleForward({ event: 'chat', payload: {} }, socket);
    expect(socket.emit).toHaveBeenCalledWith('error', expect.objectContaining({ message: expect.any(String) }));
  });

  it('should ack forward when client is set', async () => {
    const socket = createMockSocket();

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io();

    await gateway.handleForward({ event: 'chat', payload: { text: 'hi' } }, socket);
    expect(remote.emit).toHaveBeenCalledWith('chat', { text: 'hi' });
    expect(socket.emit).toHaveBeenCalledWith('forwardAck', expect.objectContaining({ received: true, event: 'chat' }));
  });

  it('strips trust markers and platform session suffixes from every forward, with or without agentId', async () => {
    const socket = createMockSocket();

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io();

    for (const resumeSessionSuffix of [
      '-task-11111111-1111-4111-8111-111111111111',
      '-ticket-auto-loop',
      '-plan-x',
      '-handoff-profile',
    ]) {
      await gateway.handleForward(
        { event: 'chat', payload: { message: 'hi', resumeSessionSuffix, unattendedAutomation: true } },
        socket,
      );
      expect(remote.emit).toHaveBeenLastCalledWith('chat', { message: 'hi' });
    }

    await gateway.handleForward(
      { event: 'enhanceChat', payload: { message: 'hi', unattendedAutomation: true, resumeSessionSuffix: '-chat-x' } },
      socket,
    );
    expect(remote.emit).toHaveBeenLastCalledWith('enhanceChat', { message: 'hi', resumeSessionSuffix: '-chat-x' });
  });

  it('should wait for login success before forwarding when agentId provided', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    mockCredentialsRepo.findByClientAndAgent.mockResolvedValue({
      id: 'cred-1',
      clientId: 'client-uuid',
      agentId: 'agent-uuid',
      password: 'password123',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    // Start forward (will trigger login)
    const forwardPromise = gateway.handleForward(
      { event: 'chat', payload: { message: 'hi' }, agentId: 'agent-uuid' },
      socket,
    );

    // Wait for handlers to be registered (handlers are registered in Promise constructor)
    // Use setImmediate to ensure the Promise constructor has executed
    await new Promise((resolve) => setImmediate(resolve));
    // Simulate loginSuccess event being emitted from remote
    // This should trigger the once('loginSuccess') handler
    remote.triggerEvent('loginSuccess');
    await forwardPromise;
    expect(remote.emit).toHaveBeenCalledWith('login', { agentId: 'agent-uuid', password: 'password123' });
    expect(remote.emit).toHaveBeenCalledWith('chat', { message: 'hi' });
    expect(socket.emit).toHaveBeenCalledWith('forwardAck', expect.objectContaining({ received: true, event: 'chat' }));
  });

  it('should record chat input statistics when forwarding chat with agentId', async () => {
    const socket = createMockSocket();

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockCredentialsRepo.findByClientAndAgent.mockResolvedValue({
      id: 'cred-1',
      clientId: 'client-uuid',
      agentId: 'agent-uuid',
      password: 'password123',
    } as any);

    const forwardPromise = gateway.handleForward(
      { event: 'chat', payload: { message: 'Hello world' }, agentId: 'agent-uuid' },
      socket,
    );

    await new Promise((resolve) => setImmediate(resolve));
    remote.triggerEvent('loginSuccess');
    await forwardPromise;

    expect(statisticsService.recordChatInput).toHaveBeenCalledWith(
      'client-uuid',
      'agent-uuid',
      2, // word count for "Hello world"
      11, // char count
      undefined, // userId (api-key auth)
    );
  });

  it('validates forwarded terminal session ids like the agent-manager', () => {
    expect(isValidTerminalSessionIdPayload({ sessionId: 'c1-a1-1700000000000-abc12' }, false)).toBe(true);
    expect(isValidTerminalSessionIdPayload({}, true)).toBe(true);
    expect(isValidTerminalSessionIdPayload({}, false)).toBe(false);
    expect(isValidTerminalSessionIdPayload({ sessionId: 'other-socket:session' }, false)).toBe(false);
    expect(isValidTerminalSessionIdPayload({ sessionId: 'x'.repeat(257) }, false)).toBe(false);
  });

  it('should reject forwards for agents outside the selected workspace before recording or publishing', async () => {
    const socket = createMockSocket();

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockCredentialsRepo.findByClientAndAgent.mockResolvedValueOnce(null);

    await gateway.handleForward(
      { event: 'chat', payload: { message: 'Hello world' }, agentId: 'foreign-agent' },
      socket,
    );

    expect(socket.emit).toHaveBeenCalledWith('error', {
      message: 'Agent does not belong to the selected workspace',
    });
    expect(statisticsService.recordChatInput).not.toHaveBeenCalled();
    expect(mockNotificationPublisher.publishChatMessage).not.toHaveBeenCalled();
    expect(remote.emit).not.toHaveBeenCalledWith('chat', expect.anything());
  });

  it('should record prompt enhancement input when forwarding enhanceChat with agentId', async () => {
    const socket = createMockSocket();

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockCredentialsRepo.findByClientAndAgent.mockResolvedValue({
      id: 'cred-1',
      clientId: 'client-uuid',
      agentId: 'agent-uuid',
      password: 'password123',
    } as any);

    const forwardPromise = gateway.handleForward(
      {
        event: 'enhanceChat',
        payload: { message: 'draft', correlationId: 'corr-1' },
        agentId: 'agent-uuid',
      },
      socket,
    );

    await new Promise((resolve) => setImmediate(resolve));
    remote.triggerEvent('loginSuccess');
    await forwardPromise;

    expect(remote.emit).toHaveBeenCalledWith('enhanceChat', { message: 'draft', correlationId: 'corr-1' });
    expect(statisticsService.recordChatInput).toHaveBeenCalledWith(
      'client-uuid',
      'agent-uuid',
      1,
      5,
      undefined,
      StatisticsInteractionKind.PROMPT_ENHANCEMENT,
    );
  });

  it('should record ticket body generation input when forwarding generateTicketBody with agentId', async () => {
    const socket = createMockSocket();

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockCredentialsRepo.findByClientAndAgent.mockResolvedValue({
      id: 'cred-1',
      clientId: 'client-uuid',
      agentId: 'agent-uuid',
      password: 'password123',
    } as any);

    const forwardPromise = gateway.handleForward(
      {
        event: 'generateTicketBody',
        payload: { title: 'Fix login', correlationId: 'corr-tb' },
        agentId: 'agent-uuid',
      },
      socket,
    );

    await new Promise((resolve) => setImmediate(resolve));
    remote.triggerEvent('loginSuccess');
    await forwardPromise;

    expect(remote.emit).toHaveBeenCalledWith('generateTicketBody', {
      title: 'Fix login',
      correlationId: 'corr-tb',
    });
    expect(statisticsService.recordChatInput).toHaveBeenCalledWith(
      'client-uuid',
      'agent-uuid',
      2,
      9,
      undefined,
      StatisticsInteractionKind.TICKET_BODY_GENERATION,
    );
  });

  it('should forward chat payload with model indicator unchanged', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    mockCredentialsRepo.findByClientAndAgent.mockResolvedValue({
      id: 'cred-1',
      clientId: 'client-uuid',
      agentId: 'agent-uuid',
      password: 'password123',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    const chatPayload = { message: 'hi there', model: 'gpt-4.1-mini' };
    const forwardPromise = gateway.handleForward(
      { event: 'chat', payload: chatPayload, agentId: 'agent-uuid' },
      socket,
    );

    await new Promise((resolve) => setImmediate(resolve));
    remote.triggerEvent('loginSuccess');
    await forwardPromise;

    expect(remote.emit).toHaveBeenCalledWith('login', { agentId: 'agent-uuid', password: 'password123' });
    expect(remote.emit).toHaveBeenCalledWith('chat', chatPayload);
    expect(socket.emit).toHaveBeenCalledWith('forwardAck', expect.objectContaining({ event: 'chat' }));
  });

  it('should override login payload with credentials from database when event is login', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    mockCredentialsRepo.findByClientAndAgent.mockResolvedValue({
      id: 'cred-1',
      clientId: 'client-uuid',
      agentId: 'agent-uuid',
      password: 'password123',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    // Forward login event with agentId (payload will be overridden)
    const forwardPromise = gateway.handleForward({ event: 'login', payload: {}, agentId: 'agent-uuid' }, socket);

    // Wait for handlers to be registered
    await new Promise((resolve) => setImmediate(resolve));
    // Simulate loginSuccess event
    remote.triggerEvent('loginSuccess');
    await forwardPromise;
    // Should use credentials from database, not user-provided payload
    expect(remote.emit).toHaveBeenCalledWith('login', { agentId: 'agent-uuid', password: 'password123' });
    // Should not forward login event again (already emitted)
    expect(remote.emit).toHaveBeenCalledTimes(1);
    expect(socket.emit).toHaveBeenCalledWith('forwardAck', expect.objectContaining({ received: true, event: 'login' }));
  });

  it('should always use credentials from database for login event even if agent is already logged in', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    mockCredentialsRepo.findByClientAndAgent.mockResolvedValue({
      id: 'cred-1',
      clientId: 'client-uuid',
      agentId: 'agent-uuid',
      password: 'password123',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    // First login to mark agent as logged in
    const firstLoginPromise = gateway.handleForward({ event: 'login', payload: {}, agentId: 'agent-uuid' }, socket);

    await new Promise((resolve) => setImmediate(resolve));
    remote.triggerEvent('loginSuccess');
    await firstLoginPromise;
    // Clear mock calls
    remote.emit.mockClear();
    // Now send login again with a different payload - should still use credentials from database
    const secondLoginPromise = gateway.handleForward(
      { event: 'login', payload: { agentId: 'wrong', password: 'wrong' }, agentId: 'agent-uuid' },
      socket,
    );

    await new Promise((resolve) => setImmediate(resolve));
    remote.triggerEvent('loginSuccess');
    await secondLoginPromise;
    // Should still use credentials from database, not user-provided payload
    expect(remote.emit).toHaveBeenCalledWith('login', { agentId: 'agent-uuid', password: 'password123' });
    expect(remote.emit).toHaveBeenCalledTimes(1);
    expect(socket.emit).toHaveBeenCalledWith('forwardAck', expect.objectContaining({ received: true, event: 'login' }));
  });

  it('should forward fileUpdate event to remote agent-manager gateway', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    mockCredentialsRepo.findByClientAndAgent.mockResolvedValue({
      id: 'cred-1',
      clientId: 'client-uuid',
      agentId: 'agent-uuid',
      password: 'password123',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    // Forward fileUpdate event with agentId (will auto-login)
    const forwardPromise = gateway.handleForward(
      {
        event: 'fileUpdate',
        payload: { filePath: '/path/to/file.ts' },
        agentId: 'agent-uuid',
      },
      socket,
    );

    // Wait for handlers to be registered
    await new Promise((resolve) => setImmediate(resolve));
    // Simulate loginSuccess event
    remote.triggerEvent('loginSuccess');
    await forwardPromise;
    // Should auto-login first
    expect(remote.emit).toHaveBeenCalledWith('login', { agentId: 'agent-uuid', password: 'password123' });
    // Should forward fileUpdate event
    expect(remote.emit).toHaveBeenCalledWith('fileUpdate', { filePath: '/path/to/file.ts' });
    expect(socket.emit).toHaveBeenCalledWith(
      'forwardAck',
      expect.objectContaining({ received: true, event: 'fileUpdate' }),
    );
  });

  it('should forward fileUpdateNotification event from remote to local socket', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    // Wait for remote connection to be established and onAny handler to be registered
    await new Promise((resolve) => setImmediate(resolve));
    // Simulate remote connection being established (triggers connect event handlers)
    remote.triggerEvent('connect');
    // Wait for setClientSuccess to be processed
    await new Promise((resolve) => setImmediate(resolve));
    // Clear previous emit calls to isolate this test
    (socket.emit as jest.Mock).mockClear();
    (gateway as any).lastAgentIdBySocket.set(socket.id, 'agent-uuid');
    // Simulate fileUpdateNotification event from remote agent-manager gateway
    const fileUpdateNotification = {
      success: true,
      data: {
        socketId: 'remote-socket-id',
        filePath: '/path/to/file.ts',
        timestamp: new Date().toISOString(),
      },
      timestamp: new Date().toISOString(),
    };
    // Trigger the onAny handler manually (simulating remote event)
    const onAnyHandler = remote.onAny.mock.calls[0]?.[0];

    if (onAnyHandler) {
      onAnyHandler('fileUpdateNotification', fileUpdateNotification);
    }

    // Wait for event to be processed
    await new Promise((resolve) => setImmediate(resolve));
    // Should forward fileUpdateNotification to local socket
    expect(socket.emit).toHaveBeenCalledWith('fileUpdateNotification', fileUpdateNotification);
    expect(mockAgentConsoleStatusService.notifyVcsStateChanged).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
  });

  it('answers manager context requests on the remote socket and never forwards them to the browser', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    await new Promise((resolve) => setImmediate(resolve));

    expect(mockAgentContextRequests.attach).toHaveBeenCalledWith(remote, 'client-uuid');

    (socket.emit as jest.Mock).mockClear();
    const onAnyHandler = remote.onAny.mock.calls[remote.onAny.mock.calls.length - 1]?.[0];

    onAnyHandler?.('agentContextRequest', { op: 'search' }, jest.fn());
    await new Promise((resolve) => setImmediate(resolve));

    expect(socket.emit).not.toHaveBeenCalledWith('agentContextRequest', expect.anything(), expect.anything());
    expect(socket.emit).not.toHaveBeenCalledWith('agentContextRequest', expect.anything());
  });

  it('answers manager task requests on the remote socket and never forwards them to the browser', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    await new Promise((resolve) => setImmediate(resolve));

    expect(mockAgentTaskRequests.attach).toHaveBeenCalledWith(remote, 'client-uuid');

    (socket.emit as jest.Mock).mockClear();
    const onAnyHandler = remote.onAny.mock.calls[remote.onAny.mock.calls.length - 1]?.[0];

    onAnyHandler?.('agentTaskRequest', { op: 'list' }, jest.fn());
    await new Promise((resolve) => setImmediate(resolve));

    expect(socket.emit).not.toHaveBeenCalledWith('agentTaskRequest', expect.anything(), expect.anything());
    expect(socket.emit).not.toHaveBeenCalledWith('agentTaskRequest', expect.anything());
  });

  it('answers manager handoff requests on the remote socket and never forwards them to the browser', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    await new Promise((resolve) => setImmediate(resolve));

    expect(mockAgentHandoffRequests.attach).toHaveBeenCalledWith(remote, 'client-uuid');

    (socket.emit as jest.Mock).mockClear();
    const onAnyHandler = remote.onAny.mock.calls[remote.onAny.mock.calls.length - 1]?.[0];

    onAnyHandler?.('agentHandoffRequest', { op: 'agents' }, jest.fn());
    await new Promise((resolve) => setImmediate(resolve));

    expect(socket.emit).not.toHaveBeenCalledWith('agentHandoffRequest', expect.anything(), expect.anything());
    expect(socket.emit).not.toHaveBeenCalledWith('agentHandoffRequest', expect.anything());
  });

  it('maps current and legacy agent error codes to notifications', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    await new Promise((resolve) => setImmediate(resolve));
    (gateway as any).lastAgentIdBySocket.set(socket.id, 'agent-uuid');
    const onAnyHandler = remote.onAny.mock.calls[remote.onAny.mock.calls.length - 1]?.[0];

    onAnyHandler?.('error', { code: 'AGENT_PERMISSION_DENIED', message: 'nope' });
    onAnyHandler?.('error', { code: 'ACP_PERMISSION_DENIED', message: 'nope' });
    onAnyHandler?.('error', { code: 'AGENT_SESSION_FAILED', message: 'broken' });
    onAnyHandler?.('error', { code: 'ACP_SESSION_FAILED', message: 'broken' });
    await new Promise((resolve) => setImmediate(resolve));

    expect(mockNotificationPublisher.publishAgentPermissionDenied).toHaveBeenCalledTimes(2);
    expect(mockNotificationPublisher.publishAgentSessionFailed).toHaveBeenCalledTimes(2);
    expect(mockNotificationPublisher.publishAgentSessionFailed).toHaveBeenCalledWith('client-uuid', {
      agentId: 'agent-uuid',
      message: 'broken',
      code: 'ACP_SESSION_FAILED',
    });
  });

  it('pushes status patch when remote emits gitStateChanged', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    await new Promise((resolve) => setImmediate(resolve));
    remote.triggerEvent('connect');
    await new Promise((resolve) => setImmediate(resolve));
    mockAgentConsoleStatusService.notifyVcsStateChanged.mockClear();
    (socket.emit as jest.Mock).mockClear();
    (gateway as any).lastAgentIdBySocket.set(socket.id, 'agent-uuid');

    const onAnyHandler = remote.onAny.mock.calls[0]?.[0];

    if (onAnyHandler) {
      onAnyHandler('gitStateChanged', {
        success: true,
        data: { agentId: 'agent-uuid', timestamp: new Date().toISOString() },
        timestamp: new Date().toISOString(),
      });
    }

    await new Promise((resolve) => setImmediate(resolve));
    expect(mockAgentConsoleStatusService.notifyVcsStateChanged).toHaveBeenCalledWith('client-uuid', 'agent-uuid');
  });

  it('pushes status patch for gitStateChanged using agentId from payload when lastAgentId is unset', async () => {
    const socket = createMockSocket();
    const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
    const remote = io() as any;

    mockClientsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'client-uuid',
      endpoint: 'http://localhost:3100/api',
      authenticationType: 'api_key',
      apiKey: 'x',
    } as any);
    await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
    await new Promise((resolve) => setImmediate(resolve));
    remote.triggerEvent('connect');
    await new Promise((resolve) => setImmediate(resolve));
    mockAgentConsoleStatusService.notifyVcsStateChanged.mockClear();
    (gateway as any).lastAgentIdBySocket.delete(socket.id);

    const onAnyHandler = remote.onAny.mock.calls[0]?.[0];

    if (onAnyHandler) {
      onAnyHandler('gitStateChanged', {
        success: true,
        data: { agentId: 'agent-from-payload', timestamp: new Date().toISOString() },
        timestamp: new Date().toISOString(),
      });
    }

    await new Promise((resolve) => setImmediate(resolve));
    expect(mockAgentConsoleStatusService.notifyVcsStateChanged).toHaveBeenCalledWith(
      'client-uuid',
      'agent-from-payload',
    );
  });

  describe('Remote Socket Reconnection', () => {
    it('should emit remoteReconnecting event with clientId when remote socket attempts reconnection', async () => {
      const socket = createMockSocket();
      const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
      const remote = io() as any;

      mockClientsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'client-uuid',
        endpoint: 'http://localhost:3100/api',
        authenticationType: 'api_key',
        apiKey: 'x',
      } as any);

      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
      await new Promise((resolve) => setImmediate(resolve));

      // Simulate reconnect_attempt event
      const reconnectAttemptHandler = remote.on.mock.calls.find(
        (call: unknown[]) => call[0] === 'reconnect_attempt',
      )?.[1];

      if (reconnectAttemptHandler) {
        reconnectAttemptHandler(2); // attempt number 2
      }

      await new Promise((resolve) => setImmediate(resolve));

      expect(socket.emit).toHaveBeenCalledWith('remoteReconnecting', { clientId: 'client-uuid', attempt: 2 });
    });

    it('should emit remoteReconnected event with clientId when remote socket reconnects', async () => {
      const socket = createMockSocket();
      const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
      const remote = io() as any;

      mockClientsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'client-uuid',
        endpoint: 'http://localhost:3100/api',
        authenticationType: 'api_key',
        apiKey: 'x',
      } as any);

      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
      await new Promise((resolve) => setImmediate(resolve));

      // Simulate reconnect event
      const reconnectHandler = remote.on.mock.calls.find((call: unknown[]) => call[0] === 'reconnect')?.[1];

      if (reconnectHandler) {
        reconnectHandler();
      }

      await new Promise((resolve) => setImmediate(resolve));

      expect(socket.emit).toHaveBeenCalledWith('remoteReconnected', { clientId: 'client-uuid' });
    });

    it('should emit remoteReconnectError event with clientId when remote socket reconnection fails', async () => {
      const socket = createMockSocket();
      const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
      const remote = io() as any;

      mockClientsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'client-uuid',
        endpoint: 'http://localhost:3100/api',
        authenticationType: 'api_key',
        apiKey: 'x',
      } as any);

      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
      await new Promise((resolve) => setImmediate(resolve));

      // Simulate reconnect_error event
      const reconnectErrorHandler = remote.on.mock.calls.find((call: unknown[]) => call[0] === 'reconnect_error')?.[1];

      if (reconnectErrorHandler) {
        reconnectErrorHandler(new Error('Connection timeout'));
      }

      await new Promise((resolve) => setImmediate(resolve));

      expect(socket.emit).toHaveBeenCalledWith('remoteReconnectError', {
        clientId: 'client-uuid',
        error: 'Connection timeout',
      });
    });

    it('should emit remoteReconnectFailed event with clientId when all reconnection attempts fail', async () => {
      const socket = createMockSocket();
      const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
      const remote = io() as any;

      mockClientsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'client-uuid',
        endpoint: 'http://localhost:3100/api',
        authenticationType: 'api_key',
        apiKey: 'x',
      } as any);

      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
      await new Promise((resolve) => setImmediate(resolve));

      // Simulate reconnect_failed event
      const reconnectFailedHandler = remote.on.mock.calls.find(
        (call: unknown[]) => call[0] === 'reconnect_failed',
      )?.[1];

      if (reconnectFailedHandler) {
        reconnectFailedHandler();
      }

      await new Promise((resolve) => setImmediate(resolve));

      expect(socket.emit).toHaveBeenCalledWith('remoteReconnectFailed', {
        clientId: 'client-uuid',
        error: expect.any(String),
      });
    });

    it('should track reconnection state independently per socket', async () => {
      const socket1 = createMockSocket('socket-1');
      const socket2 = createMockSocket('socket-2');
      const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
      const remote1 = io() as any;

      mockClientsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'client-uuid',
        endpoint: 'http://localhost:3100/api',
        authenticationType: 'api_key',
        apiKey: 'x',
      } as any);

      // Set client for both sockets
      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket1);
      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket2);
      await new Promise((resolve) => setImmediate(resolve));

      // Clear previous emits
      (socket1.emit as jest.Mock).mockClear();
      (socket2.emit as jest.Mock).mockClear();

      // Simulate reconnection attempt for socket1 only
      const reconnectAttemptHandler1 = remote1.on.mock.calls.find(
        (call: unknown[]) => call[0] === 'reconnect_attempt',
      )?.[1];

      if (reconnectAttemptHandler1) {
        reconnectAttemptHandler1(1);
      }

      await new Promise((resolve) => setImmediate(resolve));

      // Only socket1 should receive the reconnecting event
      expect(socket1.emit).toHaveBeenCalledWith('remoteReconnecting', { clientId: 'client-uuid', attempt: 1 });
      expect(socket2.emit).not.toHaveBeenCalledWith('remoteReconnecting', expect.any(Object));
    });

    it('should emit remoteDisconnected event when remote socket disconnects', async () => {
      const socket = createMockSocket();
      const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
      const remote = io() as any;

      mockClientsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'client-uuid',
        endpoint: 'http://localhost:3100/api',
        authenticationType: 'api_key',
        apiKey: 'x',
      } as any);

      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
      await new Promise((resolve) => setImmediate(resolve));

      // Clear previous emits
      (socket.emit as jest.Mock).mockClear();

      // Simulate disconnect event
      const disconnectHandler = remote.on.mock.calls.find((call: unknown[]) => call[0] === 'disconnect')?.[1];

      if (disconnectHandler) {
        disconnectHandler('io server disconnect');
      }

      await new Promise((resolve) => setImmediate(resolve));

      expect(socket.emit).toHaveBeenCalledWith('remoteDisconnected', { clientId: 'client-uuid' });
    });

    it('should wait for remote socket to be connected before forwarding events', async () => {
      const socket = createMockSocket();
      const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
      const remote = io() as any;

      mockClientsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'client-uuid',
        endpoint: 'http://localhost:3100/api',
        authenticationType: 'api_key',
        apiKey: 'x',
      } as any);

      // Set remote socket to disconnected initially
      remote.disconnected = true;
      remote.connected = false;

      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
      await new Promise((resolve) => setImmediate(resolve));

      // Try to forward an event while remote is disconnected
      const forwardPromise = gateway.handleForward({ event: 'chat', payload: { message: 'test' } }, socket);

      // Wait a bit to ensure the wait logic is triggered
      await new Promise((resolve) => setTimeout(resolve, 200));

      // Now connect the remote socket
      remote.disconnected = false;
      remote.connected = true;

      // Wait for forward to complete
      await forwardPromise;

      // Should have waited and then forwarded the event
      expect(remote.emit).toHaveBeenCalledWith('chat', { message: 'test' });
    });

    it('should return error if remote socket does not connect within timeout', async () => {
      const socket = createMockSocket();
      const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
      const remote = io() as any;

      mockClientsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'client-uuid',
        endpoint: 'http://localhost:3100/api',
        authenticationType: 'api_key',
        apiKey: 'x',
      } as any);

      // Set remote socket to disconnected
      remote.disconnected = true;
      remote.connected = false;

      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
      await new Promise((resolve) => setImmediate(resolve));

      // Mock Date.now to simulate timeout
      const originalNow = Date.now;
      let currentTime = 0;

      Date.now = jest.fn(() => currentTime);

      // Try to forward an event
      const forwardPromise = gateway.handleForward({ event: 'chat', payload: { message: 'test' } }, socket);

      // Advance time past the 5-second timeout
      currentTime = 6000;
      // Trigger the wait loop to check timeout
      await new Promise((resolve) => setTimeout(resolve, 100));

      await forwardPromise;

      // Restore Date.now
      Date.now = originalNow;

      // Should have emitted error
      expect(socket.emit).toHaveBeenCalledWith('error', {
        message: 'Remote connection not established',
      });
      // Should not have forwarded the event
      expect(remote.emit).not.toHaveBeenCalledWith('chat', expect.any(Object));
    });

    it('should attempt fallback reconnection when native reconnect fails', async () => {
      const socket = createMockSocket();
      const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
      const remote = io() as any;

      mockClientsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'client-uuid',
        endpoint: 'http://localhost:3100/api',
        authenticationType: 'api_key',
        apiKey: 'x',
      } as any);

      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
      await new Promise((resolve) => setImmediate(resolve));

      // Clear previous emits
      (socket.emit as jest.Mock).mockClear();
      (remote.emit as jest.Mock).mockClear();

      // Simulate reconnect_failed event (native reconnection failed)
      const reconnectFailedHandler = remote.on.mock.calls.find(
        (call: unknown[]) => call[0] === 'reconnect_failed',
      )?.[1];

      if (reconnectFailedHandler) {
        reconnectFailedHandler();
      }

      await new Promise((resolve) => setImmediate(resolve));

      // Should have attempted to create a new socket connection (fallback)
      // The io() function should be called again
      expect(io).toHaveBeenCalledTimes(2); // Once for initial connection, once for fallback

      // Wait for fallback connection attempt
      await new Promise((resolve) => setTimeout(resolve, 100));

      // If fallback connection succeeds, should emit remoteReconnected
      // If it fails, should emit remoteReconnectFailed
      const remoteReconnectedCalls = (socket.emit as jest.Mock).mock.calls.filter(
        (call: unknown[]) => call[0] === 'remoteReconnected',
      );
      const remoteReconnectFailedCalls = (socket.emit as jest.Mock).mock.calls.filter(
        (call: unknown[]) => call[0] === 'remoteReconnectFailed',
      );

      // Either remoteReconnected or remoteReconnectFailed should be called
      expect(remoteReconnectedCalls.length + remoteReconnectFailedCalls.length).toBeGreaterThan(0);
    });

    it('should automatically restore agent logins when remote socket reconnects', async () => {
      const socket = createMockSocket();
      const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
      const remote = io() as any;

      mockClientsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'client-uuid',
        endpoint: 'http://localhost:3100/api',
        authenticationType: 'api_key',
        apiKey: 'x',
      } as any);

      // Mock credentials for agent
      mockCredentialsRepo.findByClientAndAgent.mockResolvedValue({
        clientId: 'client-uuid',
        agentId: 'agent-1',
        password: 'password123',
      } as any);

      // Set up client and remote socket
      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
      await new Promise((resolve) => setImmediate(resolve));

      // Simulate initial connection
      remote.connected = true;
      remote.disconnected = false;
      const connectHandler = remote.on.mock.calls.find((call: unknown[]) => call[0] === 'connect')?.[1];

      if (connectHandler) {
        connectHandler();
      }

      await new Promise((resolve) => setImmediate(resolve));

      // Track login success handlers
      const loginSuccessHandlers: Array<() => void> = [];

      remote.once.mockImplementation((event: string, handler: unknown) => {
        if (event === 'loginSuccess' && typeof handler === 'function') {
          loginSuccessHandlers.push(handler as () => void);
          // Auto-trigger login success after a short delay
          setTimeout(() => {
            const handlerToCall = loginSuccessHandlers[loginSuccessHandlers.length - 1];

            if (handlerToCall) {
              handlerToCall();
            }
          }, 10);
        }

        return remote;
      });

      // Forward a login event to add agent to loggedInAgentsBySocket
      await gateway.handleForward({ event: 'login', payload: {}, agentId: 'agent-1' }, socket);
      await new Promise((resolve) => setTimeout(resolve, 50));

      // Verify login was sent
      expect(remote.emit).toHaveBeenCalledWith('login', { agentId: 'agent-1', password: 'password123' });

      // Clear mocks
      (remote.emit as jest.Mock).mockClear();
      loginSuccessHandlers.length = 0; // Clear handlers

      // Simulate remote disconnection
      remote.connected = false;
      remote.disconnected = true;
      const disconnectHandler = remote.on.mock.calls.find((call: unknown[]) => call[0] === 'disconnect')?.[1];

      if (disconnectHandler) {
        disconnectHandler('io server disconnect');
      }

      await new Promise((resolve) => setImmediate(resolve));

      // Trigger reconnect_attempt to set reconnecting state
      const reconnectAttemptHandler = remote.on.mock.calls.find(
        (call: unknown[]) => call[0] === 'reconnect_attempt',
      )?.[1];

      if (reconnectAttemptHandler) {
        reconnectAttemptHandler(1);
      }

      await new Promise((resolve) => setImmediate(resolve));

      // Now simulate successful reconnection
      remote.connected = true;
      remote.disconnected = false;

      // Set up login success handlers for restoration
      remote.once.mockImplementation((event: string, handler: unknown) => {
        if (event === 'loginSuccess' && typeof handler === 'function') {
          loginSuccessHandlers.push(handler as () => void);
          // Auto-trigger login success
          setTimeout(() => {
            const handlerToCall = loginSuccessHandlers[loginSuccessHandlers.length - 1];

            if (handlerToCall) {
              handlerToCall();
            }
          }, 10);
        }

        return remote;
      });

      // Trigger connect event (this should trigger login restoration)
      const connectHandlerForReconnect = remote.on.mock.calls.find((call: unknown[]) => call[0] === 'connect')?.[1];

      if (connectHandlerForReconnect) {
        connectHandlerForReconnect();
      }

      // Wait for async operations (restoreAgentLogins is async)
      await new Promise((resolve) => setTimeout(resolve, 200));

      // Verify that login was automatically sent for the logged-in agent
      expect(remote.emit).toHaveBeenCalledWith('login', { agentId: 'agent-1', password: 'password123' });
    }, 10000);

    it('should handle multiple logged-in agents when restoring after reconnection', async () => {
      const socket = createMockSocket();
      const { io } = jest.requireMock('socket.io-client') as { io: jest.Mock };
      const remote = io() as any;

      mockClientsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'client-uuid',
        endpoint: 'http://localhost:3100/api',
        authenticationType: 'api_key',
        apiKey: 'x',
      } as any);

      // Mock credentials for multiple agents
      mockCredentialsRepo.findByClientAndAgent.mockImplementation(async (clientId: string, agentId: string) => {
        if (agentId === 'agent-1' || agentId === 'agent-2') {
          return {
            clientId,
            agentId,
            password: `password-${agentId}`,
          } as any;
        }

        return null;
      });

      // Set up client and remote socket
      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
      await new Promise((resolve) => setImmediate(resolve));

      // Simulate connect to establish connection
      remote.connected = true;
      remote.disconnected = false;
      const connectHandler = remote.on.mock.calls.find((call: unknown[]) => call[0] === 'connect')?.[1];

      if (connectHandler) {
        connectHandler();
      }

      await new Promise((resolve) => setImmediate(resolve));

      // Mock login success responses - auto-trigger on registration
      const loginSuccessHandlers: Array<() => void> = [];

      remote.once.mockImplementation((event: string, handler: unknown) => {
        if (event === 'loginSuccess' && typeof handler === 'function') {
          loginSuccessHandlers.push(handler as () => void);
          // Auto-trigger login success after a short delay
          setTimeout(() => {
            const handlerToCall = loginSuccessHandlers[loginSuccessHandlers.length - 1];

            if (handlerToCall) {
              handlerToCall();
            }
          }, 10);
        }

        return remote;
      });

      // Login agent-1
      await gateway.handleForward({ event: 'login', payload: {}, agentId: 'agent-1' }, socket);
      await new Promise((resolve) => setTimeout(resolve, 50));

      // Login agent-2
      await gateway.handleForward({ event: 'login', payload: {}, agentId: 'agent-2' }, socket);
      await new Promise((resolve) => setTimeout(resolve, 50));

      // Clear mocks
      (remote.emit as jest.Mock).mockClear();
      loginSuccessHandlers.length = 0; // Clear handlers

      // Simulate remote disconnection and reconnection
      remote.connected = false;
      remote.disconnected = true;
      const disconnectHandler = remote.on.mock.calls.find((call: unknown[]) => call[0] === 'disconnect')?.[1];

      if (disconnectHandler) {
        disconnectHandler('io server disconnect');
      }

      await new Promise((resolve) => setImmediate(resolve));

      // Trigger reconnect_attempt to set reconnecting state
      const reconnectAttemptHandler = remote.on.mock.calls.find(
        (call: unknown[]) => call[0] === 'reconnect_attempt',
      )?.[1];

      if (reconnectAttemptHandler) {
        reconnectAttemptHandler(1);
      }

      await new Promise((resolve) => setImmediate(resolve));

      // Reset login success handlers for restoration - auto-trigger
      remote.once.mockImplementation((event: string, handler: unknown) => {
        if (event === 'loginSuccess' && typeof handler === 'function') {
          loginSuccessHandlers.push(handler as () => void);
          // Auto-trigger login success
          setTimeout(() => {
            const handlerToCall = loginSuccessHandlers[loginSuccessHandlers.length - 1];

            if (handlerToCall) {
              handlerToCall();
            }
          }, 10);
        }

        return remote;
      });

      // Simulate successful reconnection
      remote.connected = true;
      remote.disconnected = false;
      const connectHandlerForReconnect = remote.on.mock.calls.find((call: unknown[]) => call[0] === 'connect')?.[1];

      if (connectHandlerForReconnect) {
        connectHandlerForReconnect();
      }

      // Wait for async operations (restoreAgentLogins processes agents sequentially)
      await new Promise((resolve) => setTimeout(resolve, 300));

      // Verify that login was automatically sent for both logged-in agents
      expect(remote.emit).toHaveBeenCalledWith('login', { agentId: 'agent-1', password: 'password-agent-1' });
      expect(remote.emit).toHaveBeenCalledWith('login', { agentId: 'agent-2', password: 'password-agent-2' });
    }, 10000);
  });
  describe('machine tokens (PAT / app access tokens)', () => {
    const machineUser = (scopes: string[]) => ({
      userId: 'user-1',
      // Admin role on purpose: PAT / app tokens never get the console-admin bypass.
      userRole: UserRole.ADMIN,
      isApiKeyAuth: false,
      amr: ['pat'],
      scopes,
      user: { id: 'user-1', roles: ['admin'], amr: ['pat'], scopes },
    });
    const createMachineSocket = (scopes: string[]) => {
      const socket = createMockSocket('machine-socket');

      socket.data = { userInfo: machineUser(scopes) };

      return socket;
    };
    const selectWorkspace = async (socket: ReturnType<typeof createMockSocket>) => {
      mockClientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: 'someone-else' });
      mockClientUsersRepository.findUserClientAccess.mockResolvedValue({ role: 'user' });
      // 'agent-uuid' belongs to this workspace (forwards to foreign agents are refused before any relay).
      mockCredentialsRepo.findByClientAndAgent.mockResolvedValue({ password: 'pw' });
      mockClientsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'client-uuid',
        endpoint: 'http://localhost:3100/api',
        authenticationType: 'api_key',
        apiKey: 'x',
      } as any);
      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);
      await new Promise((resolve) => setImmediate(resolve));
    };
    const remoteMock = () => (jest.requireMock('socket.io-client') as { io: jest.Mock }).io() as any;

    it('opens the namespace to machine tokens only via the clients websocket scope', async () => {
      const use = jest.fn();

      gateway.afterInit({ use } as any);
      const middleware = use.mock.calls[0][0];
      const socket = {
        id: 's1',
        handshake: { headers: { authorization: 'Bearer pat.jwt' } },
        use: jest.fn(),
        on: jest.fn(),
      } as any;
      const next = jest.fn();

      mockSocketAuthService.validateAndGetUser.mockResolvedValueOnce(machineUser(['websocket:clients:read']));
      await middleware(socket, next);

      expect(mockSocketAuthService.validateAndGetUser).toHaveBeenCalledWith('Bearer pat.jwt', undefined, {
        websocket: 'clients',
      });
      expect(next).toHaveBeenCalledWith();
      // Machine session guard installed (inbound event scopes + live re-validation).
      expect(socket.use).toHaveBeenCalledTimes(1);

      // Close the socket: its re-validation timer would otherwise fire a minute later inside another spec file.
      const onDisconnect = socket.on.mock.calls.find(([event]: [string]) => event === 'disconnect')?.[1];

      expect(onDisconnect).toBeDefined();
      onDisconnect();
    });

    it('denies workspaces the token user is not a member of (no admin bypass)', async () => {
      const socket = createMachineSocket(['websocket:clients:read', 'clients:read']);

      mockClientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: 'someone-else' });
      mockClientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      await gateway.handleSetClient({ clientId: 'client-uuid' }, socket);

      expect(socket.emit).toHaveBeenCalledWith('error', expect.anything());
      expect(socket.emit).not.toHaveBeenCalledWith('setClientSuccess', expect.anything());
      expect(socket.join).not.toHaveBeenCalled();
    });

    it('joins only the per-event workspace rooms its scopes permit (never the shared room)', async () => {
      const socket = createMachineSocket(['websocket:clients:read', 'clients:read', 'agent_chats:read']);

      await selectWorkspace(socket);

      const joined = (socket.join as jest.Mock).mock.calls.map((call) => call[0]);

      expect(joined).not.toContain('client:client-uuid');
      expect(joined).toContain('client:client-uuid#event:chatPlanUpsert');
      expect(joined).toContain('client:client-uuid#event:agentTaskUpsert');
      // ticket automation chat cards also need tickets:read
      expect(joined).not.toContain('client:client-uuid#event:ticketAutomationRunChatUpsert');
      expect(joined).not.toContain('client:client-uuid#event:ticketChatTicketUpsert');
    });

    it('never relays terminal events, whatever the scopes', async () => {
      const socket = createMachineSocket([
        'websocket:clients:write',
        'clients:admin',
        'agents:write',
        'agent_chats:write',
        'agent_files:write',
        'agent_environment:write',
      ]);
      const remote = remoteMock();

      await selectWorkspace(socket);
      remote.emit.mockClear();

      for (const event of ['createTerminal', 'terminalInput', 'terminalResize', 'closeTerminal']) {
        await gateway.handleForward({ event, payload: {}, agentId: 'agent-uuid' }, socket);
        expect(socket.emit).toHaveBeenCalledWith('error', {
          message: `Insufficient token scope for event: ${event}`,
        });
      }

      expect(remote.emit).not.toHaveBeenCalled();
    });

    it('requires the websocket write scope and agent_chats:write to send chat messages', async () => {
      const readOnly = createMachineSocket(['websocket:clients:read', 'clients:read', 'agent_chats:read']);
      const remote = remoteMock();

      await selectWorkspace(readOnly);
      remote.emit.mockClear();
      await gateway.handleForward({ event: 'chat', payload: { message: 'hi' }, agentId: 'agent-uuid' }, readOnly);
      expect(remote.emit).not.toHaveBeenCalled();
      expect(readOnly.emit).toHaveBeenCalledWith('error', { message: 'Insufficient token scope for event: chat' });

      const writer = createMachineSocket(['websocket:clients:write', 'clients:read', 'agent_chats:write']);

      writer.id = 'machine-writer';
      await selectWorkspace(writer);
      remote.emit.mockClear();
      await gateway.handleForward({ event: 'chat', payload: { message: 'hi' }, agentId: 'agent-uuid' }, writer);
      expect(remote.emit).toHaveBeenCalledWith('chat', expect.objectContaining({ message: 'hi' }));
    });

    it('drops ticket, knowledge and attachment context the token cannot read', async () => {
      const socket = createMachineSocket(['websocket:clients:write', 'clients:read', 'agent_chats:write']);
      const remote = remoteMock();

      await selectWorkspace(socket);
      remote.emit.mockClear();
      await gateway.handleForward(
        {
          event: 'chat',
          agentId: 'agent-uuid',
          payload: {
            message: 'hi',
            contextInjection: {
              ticketShas: ['abc1234'],
              knowledgeShas: ['def5678'],
              attachmentIds: ['att-1'],
              knowledgeContexts: ['smuggled'],
            },
          },
        },
        socket,
      );

      expect(mockTicketsService.getPrototypePromptWithRefByClientSha).not.toHaveBeenCalled();
      expect(mockKnowledgeTreeService.collectPromptContextsByHashes).not.toHaveBeenCalled();
      expect(mockAttachmentsService.resolveContextAttachments).not.toHaveBeenCalled();

      const forwarded = remote.emit.mock.calls.find((call: unknown[]) => call[0] === 'chat')?.[1];

      expect(forwarded.contextInjection.ticketShas ?? []).toEqual([]);
      expect(forwarded.contextInjection.knowledgeShas ?? []).toEqual([]);
      expect(forwarded.contextInjection.attachmentIds ?? []).toEqual([]);
      expect(forwarded.contextInjection.knowledgeContexts ?? []).toEqual([]);
    });

    it('caps auto-enriched context to the token scopes', async () => {
      const socket = createMachineSocket([
        'websocket:clients:write',
        'clients:read',
        'agent_chats:write',
        'tickets:read',
      ]);
      const remote = remoteMock();

      mockAutoContextResolverService.resolve.mockResolvedValueOnce({
        ticketShas: ['abc1234'],
        knowledgeShas: ['def5678'],
      });
      mockTicketsService.getPrototypePromptWithRefByClientSha.mockResolvedValueOnce({
        prompt: 'ticket prompt',
        longSha: 'abc1234',
        title: 'Ticket',
      });
      await selectWorkspace(socket);
      remote.emit.mockClear();
      await gateway.handleForward(
        {
          event: 'chat',
          agentId: 'agent-uuid',
          payload: { message: 'hi', contextInjection: { autoEnrichmentEnabled: true } },
        },
        socket,
      );

      expect(mockTicketsService.getPrototypePromptWithRefByClientSha).toHaveBeenCalledWith('client-uuid', 'abc1234');
      expect(mockKnowledgeTreeService.collectPromptContextsByHashes).not.toHaveBeenCalled();
    });

    it('relays only agent-manager events the token scopes permit', async () => {
      const socket = createMachineSocket(['websocket:clients:read', 'clients:read', 'agent_chats:read']);
      const remote = remoteMock();

      remote.onAny.mockClear();
      await selectWorkspace(socket);
      (socket.emit as jest.Mock).mockClear();

      const onAnyHandler = remote.onAny.mock.calls[0][0];

      onAnyHandler('chatMessage', { success: true, data: { from: 'user', text: 'x' } });
      onAnyHandler('fileUpdateNotification', { success: true, data: { path: 'secret.env' } });
      onAnyHandler('gitStateChanged', { success: true, data: {} });
      onAnyHandler('terminalOutput', { success: true, data: { output: 'x' } });
      onAnyHandler('someFutureEvent', { success: true, data: {} });
      await new Promise((resolve) => setImmediate(resolve));

      const relayed = (socket.emit as jest.Mock).mock.calls.map((call) => call[0]);

      expect(relayed).toEqual(['chatMessage']);
    });

    it('keeps relaying every event to interactive sockets', async () => {
      const socket = createMockSocket('interactive-socket');
      const remote = remoteMock();

      socket.data = { userInfo: { userId: 'user-1', userRole: UserRole.USER, isApiKeyAuth: false, amr: ['pwd'] } };
      remote.onAny.mockClear();
      await selectWorkspace(socket);
      (socket.emit as jest.Mock).mockClear();

      const onAnyHandler = remote.onAny.mock.calls[0][0];

      onAnyHandler('fileUpdateNotification', { success: true, data: { path: 'a' } });
      onAnyHandler('someFutureEvent', { success: true, data: {} });
      await new Promise((resolve) => setImmediate(resolve));

      expect((socket.emit as jest.Mock).mock.calls.map((call) => call[0])).toEqual([
        'fileUpdateNotification',
        'someFutureEvent',
      ]);
      expect(socket.join).toHaveBeenCalledWith('client:client-uuid');
    });
  });
});
