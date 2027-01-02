import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import {
  AGENT_DEPLOYMENT_REQUEST_EVENT,
  AGENT_HANDOFF_REQUEST_EVENT,
  AGENT_TASK_REQUEST_EVENT,
  isAgentTaskResumeSessionSuffix,
} from '@forepath/agenstra/shared/util-opencode-config';
import {
  AuthenticationType,
  ClientAgentCredentialsRepository,
  ClientUsersRepository,
  type RequestWithUser,
  SocketAuthService,
  type SocketUserInfo,
  attachMachineSocketSession,
  buildRequestFromSocketUser,
  ensureClientAccess,
  getMissingPatScopes,
  isMachineSocketUser,
  isSocketEventPermitted,
  socketRoomsForUser,
  socketScopeDeniedMessage,
} from '@forepath/identity/backend';
import { LiveConnection } from '@forepath/shared/backend/util-access';
import { createCorrelationAwareSocketIoClient } from '@forepath/shared/backend/util-http-context';
import { resolveWebsocketCorsOrigin } from '@forepath/shared/shared/util-network-address';
import { BadRequestException, Inject, Logger, Optional } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import type { Socket as ClientSocket } from 'socket.io-client';

import {
  AGENSTRA_WEBSOCKETS,
  CLIENTS_SOCKET_FORWARD_SCOPES,
  CLIENTS_SOCKET_INBOUND_SCOPES,
  CLIENTS_SOCKET_OUTBOUND_SCOPES,
} from '../auth/agenstra-websocket.scopes';
import type { ChatPlanContextInjectionJson } from '../entities/chat-plan.entity';
import { FilterDropDirection } from '../entities/statistics-chat-filter-drop.entity';
import { FilterFlagDirection } from '../entities/statistics-chat-filter-flag.entity';
import { StatisticsInteractionKind } from '../entities/statistics-chat-io.entity';
import type { AgentChatEventType, ChatMessageEventType } from '../notifications/chat/chat-events.types';
import {
  toAgentChatProblemEvent,
  toChatMessageEvent,
  toMessageFilterEvent,
} from '../notifications/chat/chat-events.utils';
import { ClientsRepository } from '../repositories/clients.repository';
import { WorkspaceSearchIndexService } from '../search/workspace-search-index.service';
import { AgenstraAttachmentsService } from '../services/agenstra-attachments.service';
import { AgentConsoleStatusService } from '../services/agent-console-status.service';
import {
  AGENT_CONTEXT_REQUEST_EVENT,
  AgentContextRequestHandlerService,
} from '../services/agent-context-request-handler.service';
import { AgentDeploymentRequestHandlerService } from '../services/agent-deployment-request-handler.service';
import { AgentHandoffRequestHandlerService } from '../services/agent-handoff-request-handler.service';
import { AgentTaskChatSyncService } from '../services/agent-task-chat-sync.service';
import { AgentTaskRealtimeService } from '../services/agent-task-realtime.service';
import { AgentTaskRequestHandlerService } from '../services/agent-task-request-handler.service';
import { AutoContextResolverService } from '../services/auto-context-resolver.service';
import { ChatPlanChatSyncService } from '../services/chat-plan-chat-sync.service';
import { ChatPlanOrchestratorService } from '../services/chat-plan-orchestrator.service';
import { ChatPlanRealtimeService } from '../services/chat-plan-realtime.service';
import { ChatPlanService } from '../services/chat-plan.service';
import { ClientAgentMembershipService } from '../services/client-agent-membership.service';
import { ClientAutomationChatRealtimeService } from '../services/client-automation-chat-realtime.service';
import { CLIENT_CHAT_PLAN_EVENTS } from '../services/client-chat-plan.constants';
import { ClientWorkspaceConfigurationOverridesProxyService } from '../services/client-workspace-configuration-overrides-proxy.service';
import { ClientsService } from '../services/clients.service';
import { DeploymentRealtimeRelayService } from '../services/deployment-realtime-relay.service';
import { DeploymentRealtimeService } from '../services/deployment-realtime.service';
import { KnowledgeTreeService } from '../services/knowledge-tree.service';
import { StatisticsService } from '../services/statistics.service';
import { TicketAutomationChatSyncService } from '../services/ticket-automation-chat-sync.service';
import { TicketBoardRealtimeService } from '../services/ticket-board-realtime.service';
import { TicketsService } from '../services/tickets.service';
import { extractChatOutputUsage } from '../utils/chat-output-usage.utils';
import {
  createPinnedSocketAgent,
  getClientEndpointTlsPolicy,
  validateClientEndpointWithDnsOrThrow,
} from '../utils/client-endpoint-security';
import { createClientMtlsAuthorizationHeader } from '../utils/client-mtls-authorization';
import { buildRemoteAgentsSocketUrl } from '../utils/remote-manager-url.utils';

interface SetClientPayload {
  clientId: string;
}

/** Forwarded terminal events whose `sessionId` the agent-manager validates (mirrored here). */
const TERMINAL_FORWARD_EVENTS = new Set(['createTerminal', 'terminalInput', 'terminalResize', 'closeTerminal']);
const TERMINAL_SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,256}$/;

/** `sessionId` must match {@link TERMINAL_SESSION_ID_PATTERN}; omitted only where the manager generates one. */
export function isValidTerminalSessionIdPayload(payload: unknown, optional: boolean): boolean {
  const sessionId = (payload as { sessionId?: unknown } | null | undefined)?.sessionId;

  if (sessionId === undefined) {
    return optional;
  }

  return typeof sessionId === 'string' && TERMINAL_SESSION_ID_PATTERN.test(sessionId);
}

interface ForwardPayload {
  event: string;
  payload: unknown;
  agentId?: string;
}

interface ContextInjectionPayload {
  includeWorkspace?: boolean;
  environmentIds?: string[];
  attachmentIds?: string[];
  attachmentContexts?: Array<{
    id: string;
    fileName: string;
    contentType: string;
    byteSize: number;
    agentPath: string;
    downloadUrl: string;
  }>;
  ticketShas?: string[];
  ticketContexts?: string[];
  /** sha/title per `ticketContexts` entry (same order) — lets the manager serve them as MCP context items. */
  ticketContextRefs?: Array<{ sha: string; title?: string }>;
  knowledgeShas?: string[];
  knowledgeContexts?: string[];
  /** Plans of the chat's environment linked as context (resolved by the controller, agent specific). */
  planShas?: string[];
  planContexts?: string[];
  planContextRefs?: Array<{ sha: string; title?: string }>;
  autoEnrichmentEnabled?: boolean;
}

/** Manager-wide environment provisioning progress (agents gateway) — keep in sync with the manager constant. */
const CLIENT_ENVIRONMENT_PROGRESS_EVENT = 'environmentProgress';

/**
 * WebSocket gateway for client context management.
 * Handles WebSocket connections, authentication, and client context setup.
 * Authenticates sessions exclusively against the database-backed client management system.
 */
@LiveConnection({
  access: 'signedIn',
  inbound: CLIENTS_SOCKET_INBOUND_SCOPES,
  outbound: CLIENTS_SOCKET_OUTBOUND_SCOPES,
})
@WebSocketGateway({
  namespace: process.env.WEBSOCKET_NAMESPACE || 'socket/clients',
  cors: {
    origin: resolveWebsocketCorsOrigin(),
  },
})
export class ClientsGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(ClientsGateway.name);

  // Maps socket.id to selected clientId
  private selectedClientBySocket = new Map<string, string>();
  // Maps socket.id to remote socket connection (client's agent WS)
  // Using ClientSocket type from socket.io-client (type-only import to avoid runtime dependency)
  private remoteSocketBySocket = new Map<string, ClientSocket>();
  // Track which agentIds are logged-in per socket (avoid repeated logins)
  private loggedInAgentsBySocket = new Map<string, Set<string>>();
  // Track setClient operations in progress per socket to prevent duplicate calls
  private settingClientBySocket = new Map<string, string>();
  // Track reconnection state per remote socket (keyed by local socket.id)
  private remoteReconnectionState = new Map<
    string,
    {
      reconnecting: boolean;
      reconnectAttempts: number;
      lastError?: string;
    }
  >();
  // Track clientId per remote socket for context (keyed by local socket.id)
  private clientIdBySocket = new Map<string, string>();
  // Track last agentId and message for statistics (last forward with agentId)
  private lastAgentIdBySocket = new Map<string, string>();
  private lastChatMessageBySocket = new Map<string, string>();
  /** Local Socket.IO sockets by id (Namespace typings do not expose sockets.get). */
  private readonly localSocketById = new Map<string, Socket>();
  private readonly workspaceAutoEnrichCacheTtlMs = 15_000;
  private readonly workspaceAutoEnrichCache = new Map<
    string,
    { expiresAt: number; enabledGlobal?: boolean; vectorMaxCosineDistance?: number }
  >();

  constructor(
    private readonly clientsService: ClientsService,
    private readonly clientsRepository: ClientsRepository,
    private readonly clientUsersRepository: ClientUsersRepository,
    private readonly clientAgentCredentialsRepository: ClientAgentCredentialsRepository,
    private readonly socketAuthService: SocketAuthService,
    private readonly statisticsService: StatisticsService,
    private readonly clientAutomationChatRealtime: ClientAutomationChatRealtimeService,
    private readonly ticketAutomationChatSync: TicketAutomationChatSyncService,
    private readonly chatPlanRealtime: ChatPlanRealtimeService,
    private readonly chatPlanChatSync: ChatPlanChatSyncService,
    private readonly chatPlanService: ChatPlanService,
    private readonly chatPlanOrchestrator: ChatPlanOrchestratorService,
    private readonly ticketsService: TicketsService,
    private readonly knowledgeTreeService: KnowledgeTreeService,
    private readonly autoContextResolverService: AutoContextResolverService,
    private readonly workspaceConfigurationOverridesProxy: ClientWorkspaceConfigurationOverridesProxyService,
    private readonly agentConsoleStatusService: AgentConsoleStatusService,
    @Inject(AGENSTRA_EVENTS)
    private readonly notificationPublisher: AgenstraEventsApi<AgentChatEventType | ChatMessageEventType>,
    private readonly workspaceSearchIndex: WorkspaceSearchIndexService,
    private readonly attachmentsService: AgenstraAttachmentsService,
    @Optional() private readonly agentContextRequests?: AgentContextRequestHandlerService,
    @Optional() private readonly agentTaskRequests?: AgentTaskRequestHandlerService,
    @Optional() private readonly agentTaskRealtime?: AgentTaskRealtimeService,
    @Optional() private readonly agentTaskChatSync?: AgentTaskChatSyncService,
    @Optional() private readonly agentHandoffRequests?: AgentHandoffRequestHandlerService,
    @Optional() private readonly agentMembership?: ClientAgentMembershipService,
    @Optional() private readonly agentDeploymentRequests?: AgentDeploymentRequestHandlerService,
    @Optional() private readonly deploymentRealtime?: DeploymentRealtimeService,
    @Optional() private readonly deploymentRealtimeRelay?: DeploymentRealtimeRelayService,
  ) {}

  afterInit(server: Server): void {
    this.clientAutomationChatRealtime.attachServer(server);
    this.chatPlanRealtime.attachServer(server);
    this.agentTaskRealtime?.attachServer(server);
    this.deploymentRealtime?.attachServer(server);
    // Run updates of the queue worker (poller, history sync) reach the sockets of this process through the relay.
    this.deploymentRealtimeRelay?.start();
    // When using namespace: 'clients', NestJS passes the namespace (not root Server) to afterInit.
    // Namespaces don't have .of(); use server directly for middleware.
    server.use(async (socket, next) => {
      // Auth from headers (polling) or handshake.auth (WebSocket - browser cannot send custom headers)
      const authHeader = socket.handshake?.headers?.authorization ?? socket.handshake?.auth?.Authorization;
      // mtls: the handshake connection carries the TLS client certificate, if one was presented.
      const authOptions = { websocket: AGENSTRA_WEBSOCKETS.clients, transportSocket: socket.request?.socket };
      const userInfo = await this.socketAuthService.validateAndGetUser(authHeader, undefined, authOptions);

      if (!userInfo) {
        this.logger.warn(`WebSocket connection rejected: missing or invalid authorization for socket ${socket.id}`);
        next(new Error('Unauthorized'));

        return;
      }

      (socket as Socket & { data: { userInfo: typeof userInfo } }).data = { userInfo };
      // PAT / app tokens: per-event scopes and live session re-checks (no-op for interactive sessions).
      attachMachineSocketSession(socket, userInfo, {
        inboundEvents: CLIENTS_SOCKET_INBOUND_SCOPES,
        revalidate: () => this.socketAuthService.validateAndGetUser(authHeader, undefined, authOptions),
        logger: this.logger,
      });
      next();
    });
  }

  handleConnection(socket: Socket): void {
    this.logger.log(`Client connected: ${socket.id}`);
    this.localSocketById.set(socket.id, socket);
  }

  handleDisconnect(socket: Socket): void {
    this.logger.log(`Client disconnected: ${socket.id}`);
    this.localSocketById.delete(socket.id);
    const prevClient = this.selectedClientBySocket.get(socket.id);

    if (prevClient) {
      this.leaveClientRooms(socket, prevClient);
    }

    this.selectedClientBySocket.delete(socket.id);
    const remote = this.remoteSocketBySocket.get(socket.id);

    if (remote) {
      try {
        remote.removeAllListeners();
        remote.disconnect();
      } catch {
        // ignore
      }

      this.remoteSocketBySocket.delete(socket.id);
    }

    this.loggedInAgentsBySocket.delete(socket.id);
    this.settingClientBySocket.delete(socket.id);
    this.remoteReconnectionState.delete(socket.id);
    this.clientIdBySocket.delete(socket.id);
    this.lastAgentIdBySocket.delete(socket.id);
    this.lastChatMessageBySocket.delete(socket.id);
  }

  /**
   * Handle client context setup.
   * SECURITY: All responses (setClientSuccess, error) are sent only to the initiating socket.
   * Each socket gets its own isolated remote connection to the agent-manager gateway.
   * @param data - SetClient payload containing clientId
   * @param socket - The socket instance making the request
   */
  @SubscribeMessage('setClient')
  async handleSetClient(@MessageBody() data: SetClientPayload, @ConnectedSocket() socket: Socket) {
    const clientId = data?.clientId;

    if (!clientId) {
      // SECURITY: Error sent only to the initiating socket, not broadcast
      socket.emit('error', { message: 'clientId is required' });

      return;
    }

    // Prevent duplicate setClient calls for the same socket and clientId
    const currentSettingClientId = this.settingClientBySocket.get(socket.id);
    const currentSelectedClientId = this.selectedClientBySocket.get(socket.id);

    // Skip if already setting this clientId for this socket
    if (currentSettingClientId === clientId) {
      this.logger.debug(`setClient already in progress for socket ${socket.id} and clientId ${clientId}`);

      return;
    }

    // Skip if already selected (unless it's a different clientId, which would be a change)
    if (currentSelectedClientId === clientId && !currentSettingClientId) {
      this.logger.debug(`Client ${clientId} already selected for socket ${socket.id}`);
      void this.joinClientRooms(socket, clientId);
      // Still emit success to acknowledge the request
      socket.emit('setClientSuccess', { message: 'Client context already set', clientId });

      return;
    }

    // Mark as setting to prevent duplicate calls
    this.settingClientBySocket.set(socket.id, clientId);

    try {
      const userInfo = (socket as Socket & { data?: { userInfo?: Parameters<typeof buildRequestFromSocketUser>[0] } })
        .data?.userInfo;

      if (!userInfo) {
        this.settingClientBySocket.delete(socket.id);
        socket.emit('error', { message: 'Unauthorized' });

        return;
      }

      await ensureClientAccess(
        this.clientsRepository,
        this.clientUsersRepository,
        clientId,
        buildRequestFromSocketUser(userInfo),
      );

      const previousSelectedClientId = this.selectedClientBySocket.get(socket.id);

      if (previousSelectedClientId && previousSelectedClientId !== clientId) {
        this.leaveClientRooms(socket, previousSelectedClientId);
      }

      await this.joinClientRooms(socket, clientId);

      const client = await this.clientsRepository.findByIdOrThrow(clientId as string);

      this.selectedClientBySocket.set(socket.id, clientId);

      // Clean up any existing remote socket for this local socket before creating a new one
      const existingRemote = this.remoteSocketBySocket.get(socket.id);

      if (existingRemote) {
        this.logger.debug(`Cleaning up existing remote socket for socket ${socket.id} before creating new one`);

        try {
          existingRemote.removeAllListeners();
          existingRemote.disconnect();
        } catch {
          // ignore cleanup errors
        }

        this.remoteSocketBySocket.delete(socket.id);
      }

      // establish remote socket connection to the client's agents namespace
      // Resolve once up front so misconfigured credentials fail fast (same error handling as before).
      await this.getAuthHeader(clientId);

      await validateClientEndpointWithDnsOrThrow(client.endpoint);
      const tlsPolicy = getClientEndpointTlsPolicy(this.logger);
      const remoteUrl = this.buildAgentsWsUrl(client.endpoint);
      const remote = createCorrelationAwareSocketIoClient(remoteUrl, {
        transports: ['websocket'],
        // Credentials are sent in the handshake `auth` payload, re-evaluated on every (re)connect: the manager
        // authenticates each handshake and OIDC client-credentials tokens expire, so a static header would make
        // reconnects fail after token expiry.
        auth: (callback: (data: Record<string, string>) => void) => {
          this.getAuthHeader(clientId).then(
            (authorization) => callback({ Authorization: authorization }),
            (error: unknown) => {
              this.logger.warn(
                `Could not refresh agent-manager credentials for client ${clientId}: ${(error as Error).message}`,
              );
              callback({});
            },
          );
        },
        rejectUnauthorized: tlsPolicy.rejectUnauthorized,
        // Pin every (re)connect to a validated public address (DNS rebinding).
        agent: createPinnedSocketAgent(remoteUrl, tlsPolicy.rejectUnauthorized),
        reconnection: true,
        reconnectionAttempts: parseInt(process.env.SOCKET_RECONNECTION_ATTEMPTS || '5'),
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        randomizationFactor: 0.5,
      });

      // Manager → controller context lookups (worker MCP) are answered here, never forwarded to the browser.
      this.agentContextRequests?.attach(remote, clientId);
      // The agent's own task management (worker MCP) is answered here too, scoped to this workspace.
      this.agentTaskRequests?.attach(remote, clientId);
      // Handoffs between agents of this workspace (worker MCP) are answered here too, scoped to this workspace.
      this.agentHandoffRequests?.attach(remote, clientId);
      this.agentDeploymentRequests?.attach(remote, clientId);
      // Log when remote socket is created for debugging
      this.logger.debug(`Created remote socket for clientId ${clientId}, socket.id ${socket.id}`);
      // Log socket configuration
      this.logger.debug(
        `Remote socket config: reconnection=${remote.io?.opts?.reconnection}, reconnectionAttempts=${remote.io?.opts?.reconnectionAttempts}`,
      );
      // Store clientId for this remote socket
      this.clientIdBySocket.set(socket.id, clientId);
      // Initialize reconnection state
      this.remoteReconnectionState.set(socket.id, {
        reconnecting: false,
        reconnectAttempts: 0,
      });
      // Wire remote->local: forward application events back to the original socket
      // SECURITY: Each remote socket connection is isolated to its specific local socket via closure.
      // Events from the remote socket are only forwarded to the local socket that owns this remote connection.
      // This ensures agent-specific messages are only received by clients authenticated to that agent.
      // Filter out Socket.IO internal connection events to prevent connection issues
      const internalEvents = new Set([
        'connect',
        'disconnect',
        'connect_error',
        'reconnect',
        'reconnect_attempt',
        'reconnecting',
        'reconnect_error',
        'reconnect_failed',
        'ping',
        'pong',
        AGENT_CONTEXT_REQUEST_EVENT,
        AGENT_TASK_REQUEST_EVENT,
        AGENT_HANDOFF_REQUEST_EVENT,
        AGENT_DEPLOYMENT_REQUEST_EVENT,
      ]);

      // Handle Socket.IO internal error events separately (don't forward to avoid disconnection)
      // Internal errors are Error instances, application errors are plain objects
      remote.on('error', () => {
        // Don't forward - this is a Socket.IO internal error
      });
      remote.onAny((event, ...args) => {
        // SECURITY: The 'socket' variable is captured from the closure, ensuring events are only
        // forwarded to the specific local socket that initiated this remote connection.
        // This maintains isolation between different client connections.
        // For 'error' events, check if it's an internal Socket.IO error (Error instance)
        // vs application-level error (plain object from agents gateway)
        if (event === 'error' && args.length > 0 && args[0] instanceof Error) {
          return;
        }

        // Record statistics for chat events before forwarding
        const currentClientId = this.clientIdBySocket.get(socket.id);
        const lastAgentId = this.lastAgentIdBySocket.get(socket.id);
        const userInfo = (socket as Socket & { data?: { userInfo?: { userId?: string } } }).data?.userInfo;
        const userId = userInfo?.userId;

        if (event === 'error' && currentClientId && lastAgentId && args.length > 0) {
          const errorPayload = args[0] as {
            code?: string;
            message?: string;
            error?: { code?: string; message?: string };
          };
          const code = errorPayload?.code ?? errorPayload?.error?.code ?? null;
          const message = errorPayload?.message ?? errorPayload?.error?.message ?? null;

          // `ACP_*` codes are still emitted by agent-managers released before the ACP removal.
          if (
            code === 'AGENT_PERMISSION_DENIED' ||
            code === 'ACP_PERMISSION_DENIED' ||
            (typeof message === 'string' && message.includes('permission denied'))
          ) {
            this.notificationPublisher.publish(
              'agent.permission_denied',
              toAgentChatProblemEvent(currentClientId, {
                agentId: lastAgentId,
                message,
              }),
            );
          } else if (code === 'AGENT_SESSION_FAILED' || code === 'ACP_SESSION_FAILED') {
            this.notificationPublisher.publish(
              'agent.session_failed',
              toAgentChatProblemEvent(currentClientId, {
                agentId: lastAgentId,
                message,
                code,
              }),
            );
          } else if (code === 'CHAT_ERROR') {
            this.notificationPublisher.publish(
              'agent.chat_failed',
              toAgentChatProblemEvent(currentClientId, {
                agentId: lastAgentId,
                message,
                code,
              }),
            );
          }
        } else if (event === 'chatEnhanceResult' && currentClientId && lastAgentId && args.length > 0) {
          const data = args[0] as { success?: boolean; data?: Record<string, unknown> };
          const payload: Record<string, unknown> | undefined = data?.success ? data.data : data;

          if (payload?.success === true && typeof payload.enhancedText === 'string') {
            const text = payload.enhancedText;
            const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
            const charCount = text.length;

            this.statisticsService
              .recordChatOutput(
                currentClientId,
                lastAgentId,
                wordCount,
                charCount,
                userId,
                StatisticsInteractionKind.PROMPT_ENHANCEMENT,
              )
              .catch(() => undefined);
          }
        } else if (event === 'ticketBodyResult' && currentClientId && lastAgentId && args.length > 0) {
          const data = args[0] as { success?: boolean; data?: Record<string, unknown> };
          const payload: Record<string, unknown> | undefined = data?.success ? data.data : data;

          if (payload?.success === true && typeof payload.enhancedText === 'string') {
            const text = payload.enhancedText;
            const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
            const charCount = text.length;

            this.statisticsService
              .recordChatOutput(
                currentClientId,
                lastAgentId,
                wordCount,
                charCount,
                userId,
                StatisticsInteractionKind.TICKET_BODY_GENERATION,
              )
              .catch(() => undefined);
          }
        } else if (event === 'chatMessage' && currentClientId && lastAgentId && args.length > 0) {
          const data = args[0] as { success?: boolean; data?: Record<string, unknown> };
          const payload: Record<string, unknown> | undefined = data?.success ? data.data : data;

          if (payload?.from === 'agent') {
            const resp = payload.response;
            const text = (payload.text as string) ?? (typeof resp === 'string' ? resp : JSON.stringify(resp ?? ''));
            const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
            const charCount = text.length;
            const usage = extractChatOutputUsage(resp);

            this.statisticsService
              .recordChatOutput(currentClientId, lastAgentId, wordCount, charCount, userId, undefined, usage)
              .catch(() => undefined);

            this.notificationPublisher.publish(
              'chat_message.created',
              toChatMessageEvent(currentClientId, {
                agentId: lastAgentId,
                direction: 'outgoing',
                source: 'agent',
                message: text,
                userId: userId ?? null,
                chatId: typeof payload?.chatId === 'string' ? payload.chatId : null,
              }),
            );

            void this.agentConsoleStatusService
              .onAgentChatActivity(
                currentClientId,
                lastAgentId,
                typeof payload?.chatId === 'string' ? payload.chatId : null,
              )
              .catch(() => undefined);
          }
        } else if (event === 'gitStateChanged' && currentClientId && args.length > 0) {
          const data = args[0] as { success?: boolean; data?: { agentId?: string } };
          const payload: { agentId?: string } | undefined = data?.success ? data.data : (data as { agentId?: string });
          const agentId = payload?.agentId ?? lastAgentId;

          if (agentId) {
            void this.agentConsoleStatusService.notifyVcsStateChanged(currentClientId, agentId).catch(() => undefined);
          }
        } else if (event === 'fileUpdateNotification' && currentClientId && lastAgentId) {
          void this.agentConsoleStatusService
            .notifyVcsStateChanged(currentClientId, lastAgentId)
            .catch(() => undefined);
        } else if (event === 'workspaceIndexChanged' && currentClientId && args.length > 0) {
          const envelope = args[0] as {
            success?: boolean;
            data?: { agentId?: string; changes?: Array<{ path: string; op: 'upsert' | 'delete' }> };
          };
          const payload = envelope?.success
            ? envelope.data
            : (args[0] as { agentId?: string; changes?: Array<{ path: string; op: 'upsert' | 'delete' }> });
          const agentId = payload?.agentId ?? lastAgentId;
          const changes = payload?.changes ?? [];

          if (agentId && changes.length > 0) {
            void this.workspaceSearchIndex.applyPathChanges(currentClientId, agentId, changes).catch(() => undefined);
          }
        } else if (event === 'workspaceIndexRebuildRequired' && currentClientId && args.length > 0) {
          const envelope = args[0] as { success?: boolean; data?: { agentId?: string; paths?: string[] } };
          const payload = envelope?.success ? envelope.data : (args[0] as { agentId?: string; paths?: string[] });
          const agentId = payload?.agentId ?? lastAgentId;

          if (agentId) {
            void this.workspaceSearchIndex.rebuild(currentClientId, agentId, payload?.paths).catch(() => undefined);
          }
        } else if (event === 'messageFilterResult' && currentClientId && lastAgentId && args.length > 0) {
          const data = args[0] as { success?: boolean; data?: Record<string, unknown> };
          const payload: Record<string, unknown> | undefined = data?.success ? data.data : data;

          if (payload?.status === 'dropped') {
            const direction =
              payload.direction === 'outgoing' ? FilterDropDirection.OUTGOING : FilterDropDirection.INCOMING;
            const matchedFilter = payload?.matchedFilter as
              | { type?: string; displayName?: string; reason?: string }
              | undefined;
            // For incoming drops we have the message from our forward; for outgoing we don't
            let wordCount = 0;
            let charCount = 0;

            if (direction === FilterDropDirection.INCOMING) {
              const lastMessage = this.lastChatMessageBySocket.get(socket.id);

              wordCount = lastMessage ? lastMessage.trim().split(/\s+/).filter(Boolean).length : 0;
              charCount = lastMessage?.length ?? 0;
              this.lastChatMessageBySocket.delete(socket.id);
            }

            this.statisticsService
              .recordChatFilterDrop(
                currentClientId,
                lastAgentId,
                matchedFilter?.type ?? 'unknown',
                matchedFilter?.displayName ?? 'Unknown Filter',
                direction,
                wordCount,
                charCount,
                userId,
                matchedFilter?.reason,
              )
              .catch(() => undefined);

            this.notificationPublisher.publish(
              'message_filter.triggered',
              toMessageFilterEvent(currentClientId, {
                agentId: lastAgentId,
                direction: direction === FilterDropDirection.OUTGOING ? 'outgoing' : 'incoming',
                status: 'dropped',
                filterType: matchedFilter?.type ?? 'unknown',
                filterDisplayName: matchedFilter?.displayName ?? 'Unknown Filter',
                reason: matchedFilter?.reason ?? null,
                wordCount,
                charCount,
                userId: userId ?? null,
              }),
            );
          } else if (payload?.status === 'filtered') {
            const flagDirection =
              payload.direction === 'outgoing' ? FilterFlagDirection.OUTGOING : FilterFlagDirection.INCOMING;
            const matchedFilter = payload?.matchedFilter as
              | { type?: string; displayName?: string; reason?: string }
              | undefined;
            let wordCount = 0;
            let charCount = 0;
            const msg = (payload?.message as string) ?? '';

            if (msg) {
              wordCount = msg.trim().split(/\s+/).filter(Boolean).length;
              charCount = msg.length;
            } else if (flagDirection === FilterFlagDirection.INCOMING) {
              const lastMessage = this.lastChatMessageBySocket.get(socket.id);

              if (lastMessage) {
                wordCount = lastMessage.trim().split(/\s+/).filter(Boolean).length;
                charCount = lastMessage.length;
              }
            }

            this.statisticsService
              .recordChatFilterFlag(
                currentClientId,
                lastAgentId,
                matchedFilter?.type ?? 'unknown',
                matchedFilter?.displayName ?? 'Unknown Filter',
                flagDirection,
                wordCount,
                charCount,
                userId,
                matchedFilter?.reason,
              )
              .catch(() => undefined);

            this.notificationPublisher.publish(
              'message_filter.triggered',
              toMessageFilterEvent(currentClientId, {
                agentId: lastAgentId,
                direction: flagDirection === FilterFlagDirection.OUTGOING ? 'outgoing' : 'incoming',
                status: 'filtered',
                filterType: matchedFilter?.type ?? 'unknown',
                filterDisplayName: matchedFilter?.displayName ?? 'Unknown Filter',
                reason: matchedFilter?.reason ?? null,
                wordCount,
                charCount,
                userId: userId ?? null,
                messagePreview: msg || this.lastChatMessageBySocket.get(socket.id) || null,
              }),
            );
          }
        }

        // Only forward application-level events, not Socket.IO internal events.
        // PAT / app token sockets only receive relayed events their scopes permit (fail-closed for unknown events).
        if (!internalEvents.has(event) && this.mayReceive(socket, event)) {
          const forward = () => {
            // Check connection state before emitting (matches agents.gateway.ts pattern)
            if (!socket.connected) {
              return;
            }

            try {
              // SECURITY: Emit only to the specific local socket (not broadcast to all clients)
              socket.emit(event, ...args);
            } catch (emitError) {
              this.logger.error(`Failed to emit event '${event}' to local socket ${socket.id}: ${emitError}`);
              // Don't rethrow - let the connection continue
            }
          };
          // SECURITY: the manager also broadcasts events of agents of other workspaces it serves (environment progress,
          // config syncs, ...). Events of agents this socket logged into (credentials of this workspace) go out at once,
          // in order; any other agent's event only when the agent belongs to this socket's workspace.
          const data = (args[0] as { data?: { agentId?: unknown; agentName?: unknown } } | undefined)?.data;
          const eventAgentId = typeof data?.agentId === 'string' ? data.agentId : undefined;
          const concernsAgent = !!eventAgentId || event === CLIENT_ENVIRONMENT_PROGRESS_EVENT;

          if (
            !concernsAgent ||
            !this.agentMembership ||
            (eventAgentId && this.loggedInAgentsBySocket.get(socket.id)?.has(eventAgentId))
          ) {
            forward();

            return;
          }

          if (!currentClientId) {
            return;
          }

          void this.agentMembership
            .concernsWorkspace(currentClientId, {
              agentId: eventAgentId ?? null,
              agentName: typeof data?.agentName === 'string' ? data.agentName : null,
            })
            .then((concerns) => {
              if (concerns) {
                forward();
              }
            })
            .catch(() => undefined);
        }
      });
      remote.on('connect_error', (err: Error) => {
        this.logger.warn(`Remote connection error for socket ${socket.id}: ${err.message}`);
        // Log socket state for debugging
        const reconnectionEnabled = remote.io?.opts?.reconnection !== false;
        const currentClientId = this.clientIdBySocket.get(socket.id);
        const state = this.remoteReconnectionState.get(socket.id);

        this.logger.debug(
          `connect_error handler: socket.id=${socket.id}, reconnectionEnabled=${reconnectionEnabled}, remote.connected=${remote.connected}, remote.disconnected=${remote.disconnected}, state.reconnecting=${state?.reconnecting}`,
        );

        // If reconnection is enabled and socket is disconnected (not just initial connection failure),
        // treat this as a reconnection attempt even if reconnect_attempt didn't fire
        // remote.disconnected === true means the socket was connected and then disconnected
        if (reconnectionEnabled && remote.disconnected && !remote.connected && currentClientId) {
          // Ensure state exists
          let reconnectionState = state;

          if (!reconnectionState) {
            reconnectionState = {
              reconnecting: false,
              reconnectAttempts: 0,
            };
            this.remoteReconnectionState.set(socket.id, reconnectionState);
            this.logger.debug(`Initialized reconnection state in connect_error handler for socket ${socket.id}`);
          }

          // If socket is disconnected (was connected before), this is a reconnection attempt
          // Increment attempt counter and emit reconnecting event
          reconnectionState.reconnectAttempts = (reconnectionState.reconnectAttempts || 0) + 1;
          const wasReconnecting = reconnectionState.reconnecting;

          reconnectionState.reconnecting = true;
          this.logger.debug(
            `Treating connect_error as reconnection attempt ${reconnectionState.reconnectAttempts} for socket ${socket.id}, clientId ${currentClientId}, wasReconnecting=${wasReconnecting}`,
          );

          // Emit remoteReconnecting on first attempt or when attempt number changes
          if (!wasReconnecting || reconnectionState.reconnectAttempts === 1) {
            if (socket.connected) {
              try {
                this.logger.debug(
                  `Emitting remoteReconnecting from connect_error for socket ${socket.id}, clientId ${currentClientId}, attempt ${reconnectionState.reconnectAttempts}`,
                );
                socket.emit('remoteReconnecting', {
                  clientId: currentClientId,
                  attempt: reconnectionState.reconnectAttempts,
                });
              } catch (error) {
                this.logger.error(`Failed to emit remoteReconnecting from connect_error: ${error}`);
              }
            } else {
              this.logger.warn(
                `Cannot emit remoteReconnecting: local socket ${socket.id} is not connected (reconnection attempt ${reconnectionState.reconnectAttempts})`,
              );
            }
          }

          // Store error for potential reconnect_failed
          reconnectionState.lastError = err.message;

          if (socket.connected) {
            try {
              socket.emit('remoteReconnectError', { clientId: currentClientId, error: err.message });
            } catch {
              // Ignore if socket disconnected during emit
            }
          }

          return; // Don't emit error, we're handling it as reconnection
        }

        // Only emit error if reconnection is disabled
        // If reconnection is enabled, let the reconnection logic handle errors via reconnect_error/reconnect_failed
        if (socket.connected && !reconnectionEnabled) {
          // Reconnection disabled - emit error immediately
          try {
            socket.emit('error', { message: `Remote connection error: ${err.message}` });
          } catch {
            // Ignore if socket disconnected during emit
          }
        }
        // If reconnection is enabled, don't emit error here - wait for reconnect_failed event
        // The reconnect_error and reconnect_failed handlers will emit appropriate events
      });
      remote.on('disconnect', (reason: string) => {
        // Remote disconnected - log but don't disconnect local socket
        // This allows the local socket to remain connected even if remote disconnects
        const currentClientId = this.clientIdBySocket.get(socket.id);

        this.logger.warn(
          `Remote socket disconnected for socket ${socket.id}, clientId ${currentClientId || 'unknown'}, reason: ${reason}`,
        );
        // Log socket state for debugging
        const socketState = {
          connected: remote.connected,
          disconnected: remote.disconnected,
          active: (remote as { active?: boolean }).active,
          reconnecting: (remote as { reconnecting?: boolean }).reconnecting,
        };

        this.logger.debug(`Remote socket state after disconnect: ${JSON.stringify(socketState)}`);
        // Ensure state exists (it should, but be defensive)
        let state = this.remoteReconnectionState.get(socket.id);

        if (!state && currentClientId) {
          // Re-initialize state if it doesn't exist (shouldn't happen, but be safe)
          state = {
            reconnecting: false,
            reconnectAttempts: 0,
          };
          this.remoteReconnectionState.set(socket.id, state);
          this.logger.debug(`Re-initialized reconnection state for socket ${socket.id}, clientId ${currentClientId}`);
        }

        if (state) {
          // Reset reconnection state on disconnect (will be set on reconnect_attempt)
          state.reconnecting = false;
          state.reconnectAttempts = 0;
        }

        // Emit event to frontend to update connection state
        // Always try to emit, even if socket appears disconnected, as it might be reconnecting
        // The emit will fail gracefully if the socket is truly disconnected
        if (currentClientId) {
          try {
            if (socket.connected) {
              socket.emit('remoteDisconnected', { clientId: currentClientId });
              this.logger.debug(`Emitted remoteDisconnected for socket ${socket.id}, clientId ${currentClientId}`);
            } else {
              this.logger.warn(
                `Local socket ${socket.id} is not connected, but attempting to emit remoteDisconnected for clientId ${currentClientId}`,
              );

              // Try to emit anyway - it will fail gracefully if socket is truly disconnected
              // This handles the case where the frontend reconnected but the socket state check is stale
              try {
                socket.emit('remoteDisconnected', { clientId: currentClientId });
                this.logger.debug(
                  `Successfully emitted remoteDisconnected to socket ${socket.id} despite !connected check`,
                );
              } catch (emitError) {
                this.logger.debug(
                  `Failed to emit remoteDisconnected to disconnected socket ${socket.id}: ${emitError}`,
                );
              }
            }
          } catch (emitError) {
            this.logger.warn(`Error emitting remoteDisconnected to socket ${socket.id}: ${emitError}`);
          }
        }
      });
      // Handle reconnection events for remote socket
      // Note: These event listeners are attached to the remote socket instance and should persist through disconnections
      // However, if the remote socket is completely destroyed, these listeners would be lost
      remote.on('reconnect_attempt', (attempt: number) => {
        this.logger.debug(`reconnect_attempt event fired: attempt=${attempt}, socket.id=${socket.id}`);
        const currentClientId = this.clientIdBySocket.get(socket.id);
        let state = this.remoteReconnectionState.get(socket.id);

        this.logger.debug(
          `reconnect_attempt handler: socket.id=${socket.id}, clientId=${currentClientId || 'null'}, state=${!!state}`,
        );

        // Ensure state exists (it should, but be defensive)
        if (!state && currentClientId) {
          // Re-initialize state if it doesn't exist (shouldn't happen, but be safe)
          state = {
            reconnecting: false,
            reconnectAttempts: 0,
          };
          this.remoteReconnectionState.set(socket.id, state);
          this.logger.warn(
            `Re-initialized reconnection state for socket ${socket.id}, clientId ${currentClientId} during reconnect_attempt`,
          );
        }

        if (state && currentClientId) {
          state.reconnecting = true;
          state.reconnectAttempts = attempt;
          this.logger.debug(
            `Remote socket reconnection attempt ${attempt} for socket ${socket.id}, clientId ${currentClientId}`,
          );

          if (socket.connected) {
            try {
              this.logger.debug(
                `Emitting remoteReconnecting for socket ${socket.id}, clientId ${currentClientId}, attempt ${attempt}`,
              );
              socket.emit('remoteReconnecting', { clientId: currentClientId, attempt });
            } catch (error) {
              this.logger.error(`Failed to emit remoteReconnecting: ${error}`);
            }
          } else {
            this.logger.warn(
              `Cannot emit remoteReconnecting: local socket ${socket.id} is not connected (remote attempt ${attempt})`,
            );
          }
        } else {
          this.logger.warn(
            `Cannot emit remoteReconnecting: missing state or clientId for socket ${socket.id}, attempt ${attempt}, state=${!!state}, clientId=${currentClientId || 'null'}`,
          );
        }
      });
      remote.on('reconnecting', (attempt: number) => {
        this.logger.debug(`reconnecting event fired: attempt=${attempt}, socket.id=${socket.id}`);
        const state = this.remoteReconnectionState.get(socket.id);
        const currentClientId = this.clientIdBySocket.get(socket.id);

        if (state) {
          state.reconnecting = true;
          state.reconnectAttempts = attempt;
        }

        // Also emit remoteReconnecting when reconnecting fires (this is a fallback)
        if (state && currentClientId && socket.connected) {
          try {
            this.logger.debug(
              `Emitting remoteReconnecting (from reconnecting event) for socket ${socket.id}, clientId ${currentClientId}, attempt ${attempt}`,
            );
            socket.emit('remoteReconnecting', { clientId: currentClientId, attempt });
          } catch (error) {
            this.logger.error(`Failed to emit remoteReconnecting from reconnecting event: ${error}`);
          }
        }
      });
      remote.on('reconnect', () => {
        const state = this.remoteReconnectionState.get(socket.id);
        const currentClientId = this.clientIdBySocket.get(socket.id);

        if (state && currentClientId) {
          state.reconnecting = false;
          state.reconnectAttempts = 0;
          state.lastError = undefined;
          this.logger.log(`Remote socket reconnected for socket ${socket.id}, clientId ${currentClientId}`);

          if (socket.connected) {
            try {
              socket.emit('remoteReconnected', { clientId: currentClientId });

              // If setClient was in progress and this is a reconnection after initial failure,
              // emit setClientSuccess to complete the operation
              if (this.settingClientBySocket.get(socket.id) === currentClientId) {
                this.settingClientBySocket.delete(socket.id);
                socket.emit('setClientSuccess', { message: 'Client context set', clientId: currentClientId });
              }
            } catch {
              // Ignore if socket disconnected during emit
            }
          }
        }
      });
      remote.on('reconnect_error', (error: Error) => {
        const state = this.remoteReconnectionState.get(socket.id);
        const currentClientId = this.clientIdBySocket.get(socket.id);

        if (state && currentClientId) {
          state.lastError = error.message;
          this.logger.warn(
            `Remote socket reconnection error for socket ${socket.id}, clientId ${currentClientId}: ${error.message}`,
          );

          if (socket.connected) {
            try {
              socket.emit('remoteReconnectError', { clientId: currentClientId, error: error.message });
            } catch {
              // Ignore if socket disconnected during emit
            }
          }
        }
      });
      remote.on('reconnect_failed', () => {
        const state = this.remoteReconnectionState.get(socket.id);
        const currentClientId = this.clientIdBySocket.get(socket.id);

        if (state && currentClientId) {
          state.reconnecting = false;
          const errorMessage = state.lastError || 'Reconnection failed after all attempts';

          this.logger.error(`Remote socket reconnection failed for socket ${socket.id}, clientId ${currentClientId}`);

          if (socket.connected) {
            try {
              socket.emit('remoteReconnectFailed', { clientId: currentClientId, error: errorMessage });

              // If setClient was in progress and reconnection failed, emit error to complete the operation
              if (this.settingClientBySocket.get(socket.id) === currentClientId) {
                this.settingClientBySocket.delete(socket.id);
                socket.emit('error', { message: `Remote connection failed: ${errorMessage}` });
              }
            } catch {
              // Ignore if socket disconnected during emit
            }
          }
        }
      });
      // Handle connection state recovery
      remote.on('connect', async () => {
        const currentClientId = this.clientIdBySocket.get(socket.id);
        const state = this.remoteReconnectionState.get(socket.id);

        this.logger.debug(
          `Remote socket connect event fired for socket ${socket.id}, clientId ${currentClientId}, state.reconnecting=${state?.reconnecting}, state.reconnectAttempts=${state?.reconnectAttempts}`,
        );
        // Check if this is a reconnection (either state.reconnecting is true or reconnectAttempts > 0)
        const isReconnection = state && (state.reconnecting || state.reconnectAttempts > 0);

        if (state && currentClientId && state.reconnecting) {
          state.reconnecting = false;
          state.reconnectAttempts = 0;
          state.lastError = undefined;
          this.logger.log(
            `Remote socket reconnected (via connect event) for socket ${socket.id}, clientId ${currentClientId}`,
          );

          if (socket.connected) {
            try {
              socket.emit('remoteReconnected', { clientId: currentClientId });

              // If setClient was in progress and this is a reconnection after initial failure,
              // emit setClientSuccess to complete the operation
              if (this.settingClientBySocket.get(socket.id) === currentClientId) {
                this.settingClientBySocket.delete(socket.id);
                socket.emit('setClientSuccess', { message: 'Client context set', clientId: currentClientId });
              }
            } catch {
              // Ignore if socket disconnected during emit
            }
          }
        } else if (state && state.reconnectAttempts > 0) {
          // This was a reconnection but state.reconnecting wasn't set (edge case)
          this.logger.debug(
            `Remote socket connected (recovered from reconnection) for socket ${socket.id}, clientId ${currentClientId}`,
          );

          // Still emit remoteReconnected to clear the reconnecting state
          if (socket.connected && currentClientId) {
            try {
              state.reconnecting = false;
              state.reconnectAttempts = 0;
              state.lastError = undefined;
              socket.emit('remoteReconnected', { clientId: currentClientId });
            } catch {
              // Ignore if socket disconnected during emit
            }
          }
        }

        // If this is a reconnection, automatically restore all logged-in agents
        if (isReconnection && currentClientId && socket.connected && remote.connected) {
          const loggedInAgents = this.loggedInAgentsBySocket.get(socket.id);

          if (loggedInAgents && loggedInAgents.size > 0) {
            this.logger.log(
              `Restoring ${loggedInAgents.size} agent login(s) after remote reconnection for socket ${socket.id}, clientId ${currentClientId}`,
            );
            // Restore all logged-in agents asynchronously (don't block the connect handler)
            this.restoreAgentLogins(socket.id, currentClientId, Array.from(loggedInAgents), remote).catch((error) => {
              this.logger.error(`Failed to restore agent logins after reconnection for socket ${socket.id}: ${error}`);
            });
          }
        }
      });
      this.remoteSocketBySocket.set(socket.id, remote);

      // Wait for remote connection to be established before emitting setClientSuccess
      // SECURITY: setClientSuccess is sent only to the initiating socket
      // Check if already connected (socket.io-client can connect synchronously in some cases)
      if (remote.connected) {
        this.settingClientBySocket.delete(socket.id);
        socket.emit('setClientSuccess', { message: 'Client context set', clientId });
      } else {
        remote.once('connect', () => {
          // SECURITY: Success event sent only to the initiating socket
          this.settingClientBySocket.delete(socket.id);
          socket.emit('setClientSuccess', { message: 'Client context set', clientId });
        });
        remote.once('connect_error', (err: Error) => {
          this.logger.warn(`Remote connection failed for socket ${socket.id}: ${err.message}`);
          this.settingClientBySocket.delete(socket.id);
          // Only emit error if reconnection is disabled or will fail immediately
          // If reconnection is enabled, it will attempt to reconnect and emit reconnect_failed if all attempts fail
          const reconnectionEnabled = remote.io?.opts?.reconnection !== false;

          if (socket.connected && !reconnectionEnabled) {
            try {
              // SECURITY: Error sent only to the initiating socket
              socket.emit('error', { message: `Remote connection failed: ${err.message}` });
            } catch {
              // Ignore if socket disconnected during emit
            }
          }
          // If reconnection is enabled, don't emit error here - wait for reconnect_failed event
          // The persistent connect_error handler will also not emit if reconnection is active
        });
      }
    } catch (err) {
      const message = (err as { message?: string }).message || 'Failed to set client';

      // Clear setting flag on error
      this.settingClientBySocket.delete(socket.id);
      // SECURITY: Error sent only to the initiating socket
      socket.emit('error', { message });
    }
  }

  @SubscribeMessage(CLIENT_CHAT_PLAN_EVENTS.createChatPlan)
  async handleCreateChatPlan(
    @MessageBody()
    data: {
      agentId?: string;
      chatId?: string;
      message?: string;
      correlationId?: string;
      model?: string;
      contextInjection?: {
        includeWorkspace?: boolean;
        environmentIds?: string[];
        autoEnrichmentEnabled?: boolean;
        ticketShas?: string[];
        knowledgeShas?: string[];
        planShas?: string[];
      };
    },
    @ConnectedSocket() socket: Socket,
  ): Promise<void> {
    const clientId = this.selectedClientBySocket.get(socket.id);

    if (!clientId) {
      socket.emit('error', { message: 'No client selected. Call setClient first.' });

      return;
    }

    const agentId = data?.agentId;
    const chatId = data?.chatId;
    const message = data?.message?.trim() ?? '';

    if (!agentId || !chatId || !message) {
      socket.emit('error', { message: 'agentId, chatId, and message are required' });

      return;
    }

    try {
      const userInfo = (socket as Socket & { data?: { userInfo?: Parameters<typeof buildRequestFromSocketUser>[0] } })
        .data?.userInfo;
      const enrichedPayload = (await this.enrichForwardPayloadWithTicketContext(
        clientId,
        agentId,
        { message, contextInjection: data.contextInjection },
        this.requestForSocket(socket),
      )) as {
        contextInjection?: ChatPlanContextInjectionJson;
      };
      const plan = await this.chatPlanService.create(
        {
          clientId,
          agentId,
          chatId,
          message,
          model: data.model,
          contextInjection: enrichedPayload.contextInjection ?? data.contextInjection ?? null,
          createdByUserId: userInfo?.userId ?? null,
        },
        buildRequestFromSocketUser(userInfo),
      );

      this.chatPlanOrchestrator.startExplore(plan.id);
      socket.emit('forwardAck', { received: true, event: CLIENT_CHAT_PLAN_EVENTS.createChatPlan, planId: plan.id });
    } catch (error: unknown) {
      this.logger.warn(`createChatPlan failed: ${(error as Error).message}`);
      socket.emit('error', { message: 'Failed to create chat plan' });
    }
  }

  @SubscribeMessage(CLIENT_CHAT_PLAN_EVENTS.refineChatPlan)
  async handleRefineChatPlan(
    @MessageBody()
    data: {
      agentId?: string;
      planId?: string;
      message?: string;
      correlationId?: string;
      contextInjection?: {
        includeWorkspace?: boolean;
        environmentIds?: string[];
        autoEnrichmentEnabled?: boolean;
        ticketShas?: string[];
        knowledgeShas?: string[];
        planShas?: string[];
      };
    },
    @ConnectedSocket() socket: Socket,
  ): Promise<void> {
    const clientId = this.selectedClientBySocket.get(socket.id);

    if (!clientId) {
      socket.emit('error', { message: 'No client selected. Call setClient first.' });

      return;
    }

    const planId = data?.planId;
    const message = data?.message?.trim() ?? '';

    if (!planId || !message) {
      socket.emit('error', { message: 'planId and message are required' });

      return;
    }

    try {
      const plan = await this.chatPlanService.getEntityOrThrow(planId);

      if (plan.clientId !== clientId || (data.agentId && plan.agentId !== data.agentId)) {
        socket.emit('error', { message: 'Plan not found' });

        return;
      }

      let contextInjection: ChatPlanContextInjectionJson | undefined;

      if (data.contextInjection) {
        const enrichedPayload = (await this.enrichForwardPayloadWithTicketContext(
          clientId,
          plan.agentId,
          { message, contextInjection: data.contextInjection },
          this.requestForSocket(socket),
        )) as {
          contextInjection?: ChatPlanContextInjectionJson;
        };

        contextInjection = enrichedPayload.contextInjection ?? data.contextInjection;
      }

      this.chatPlanOrchestrator.startRefine(planId, message, contextInjection, this.socketUserId(socket));
      socket.emit('forwardAck', { received: true, event: CLIENT_CHAT_PLAN_EVENTS.refineChatPlan, planId });
    } catch (error: unknown) {
      socket.emit('error', { message: 'Plan not found' });
    }
  }

  @SubscribeMessage(CLIENT_CHAT_PLAN_EVENTS.executeChatPlan)
  async handleExecuteChatPlan(
    @MessageBody() data: { agentId?: string; planId?: string; correlationId?: string },
    @ConnectedSocket() socket: Socket,
  ): Promise<void> {
    const clientId = this.selectedClientBySocket.get(socket.id);

    if (!clientId) {
      socket.emit('error', { message: 'No client selected. Call setClient first.' });

      return;
    }

    const planId = data?.planId;

    if (!planId) {
      socket.emit('error', { message: 'planId is required' });

      return;
    }

    try {
      const plan = await this.chatPlanService.getEntityOrThrow(planId);

      if (plan.clientId !== clientId || (data.agentId && plan.agentId !== data.agentId)) {
        socket.emit('error', { message: 'Plan not found' });

        return;
      }

      this.chatPlanOrchestrator.startExecute(planId, data.correlationId, this.socketUserId(socket));
      socket.emit('forwardAck', { received: true, event: CLIENT_CHAT_PLAN_EVENTS.executeChatPlan, planId });
    } catch (error: unknown) {
      socket.emit('error', { message: 'Plan not found' });
    }
  }

  @SubscribeMessage(CLIENT_CHAT_PLAN_EVENTS.retryChatPlan)
  async handleRetryChatPlan(
    @MessageBody() data: { agentId?: string; planId?: string; correlationId?: string },
    @ConnectedSocket() socket: Socket,
  ): Promise<void> {
    const clientId = this.selectedClientBySocket.get(socket.id);

    if (!clientId) {
      socket.emit('error', { message: 'No client selected. Call setClient first.' });

      return;
    }

    const planId = data?.planId;

    if (!planId) {
      socket.emit('error', { message: 'planId is required' });

      return;
    }

    try {
      const plan = await this.chatPlanService.getEntityOrThrow(planId);

      if (plan.clientId !== clientId || (data.agentId && plan.agentId !== data.agentId)) {
        socket.emit('error', { message: 'Plan not found' });

        return;
      }

      this.chatPlanOrchestrator.startRetry(planId, data.correlationId, this.socketUserId(socket));
      socket.emit('forwardAck', { received: true, event: CLIENT_CHAT_PLAN_EVENTS.retryChatPlan, planId });
    } catch (error: unknown) {
      socket.emit('error', { message: 'Plan not found' });
    }
  }

  @SubscribeMessage(CLIENT_CHAT_PLAN_EVENTS.cancelChatPlan)
  async handleCancelChatPlan(
    @MessageBody() data: { agentId?: string; planId?: string },
    @ConnectedSocket() socket: Socket,
  ): Promise<void> {
    const clientId = this.selectedClientBySocket.get(socket.id);

    if (!clientId) {
      socket.emit('error', { message: 'No client selected. Call setClient first.' });

      return;
    }

    const planId = data?.planId;
    const agentId = data?.agentId;

    if (!planId || !agentId) {
      socket.emit('error', { message: 'planId and agentId are required' });

      return;
    }

    try {
      const plan = await this.chatPlanService.getEntityOrThrow(planId);

      if (plan.clientId !== clientId || plan.agentId !== agentId) {
        socket.emit('error', { message: 'Plan not found' });

        return;
      }

      const userInfo = (socket as Socket & { data?: { userInfo?: { userId?: string; isApiKeyAuth?: boolean } } }).data
        ?.userInfo;

      await this.chatPlanService.cancel(clientId, agentId, planId, undefined, userInfo?.userId ?? null);
      socket.emit('forwardAck', { received: true, event: CLIENT_CHAT_PLAN_EVENTS.cancelChatPlan, planId });
    } catch (error: unknown) {
      socket.emit('error', { message: 'Plan not found' });
    }
  }

  /** True when the agent belongs to the workspace (its credentials were created by this workspace). */
  private async isAgentOfWorkspace(clientId: string, agentId: unknown): Promise<boolean> {
    if (typeof agentId !== 'string' || !agentId) {
      return false;
    }

    if (this.agentMembership) {
      return await this.agentMembership.isMember(clientId, agentId);
    }

    return !!(await this.clientAgentCredentialsRepository.findByClientAndAgent(clientId, agentId));
  }

  /**
   * Forward generic events to the selected client agent-manager WebSocket.
   * SECURITY: All responses (forwardAck, error) are sent only to the initiating socket.
   * Agent-specific messages from the remote socket are forwarded only to the local socket
   * that owns the remote connection, maintaining isolation between client connections.
   * @param data - Forward payload containing event, payload, and optional agentId
   * @param socket - The socket instance making the request
   */
  @SubscribeMessage('forward')
  async handleForward(@MessageBody() data: ForwardPayload, @ConnectedSocket() socket: Socket) {
    const clientId = this.selectedClientBySocket.get(socket.id);

    if (!clientId) {
      // SECURITY: Error sent only to the initiating socket
      socket.emit('error', { message: 'No client selected. Call setClient first.' });

      return;
    }

    // SECURITY: PAT / app tokens may only relay listed events their scopes permit (e.g. never terminal events).
    const forwardedEvent = typeof data?.event === 'string' ? data.event : '';
    const forwardingUser = this.socketUserInfo(socket);

    if (
      isMachineSocketUser(forwardingUser) &&
      !isSocketEventPermitted(forwardingUser, forwardedEvent, CLIENTS_SOCKET_FORWARD_SCOPES)
    ) {
      socket.emit('error', { message: socketScopeDeniedMessage(forwardedEvent) });

      return;
    }

    const remote = this.remoteSocketBySocket.get(socket.id);

    if (!remote) {
      // SECURITY: Error sent only to the initiating socket
      socket.emit('error', { message: 'Remote connection not established' });

      return;
    }

    // Wait for remote socket to be connected (with timeout)
    if (remote.disconnected || !remote.connected) {
      // Wait up to 5 seconds for the remote socket to connect
      const maxWaitTime = 5000;
      const startTime = Date.now();

      while ((remote.disconnected || !remote.connected) && Date.now() - startTime < maxWaitTime) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      // If still not connected after waiting, return error
      if (remote.disconnected || !remote.connected) {
        // SECURITY: Error sent only to the initiating socket
        socket.emit('error', { message: 'Remote connection not established' });

        return;
      }
    }

    try {
      const { event, payload } = data || ({} as ForwardPayload);

      if (!event) {
        throw new BadRequestException('event is required');
      }

      const agentId = data?.agentId;

      // SECURITY: a manager can host agents of several workspaces. Only agents of the selected workspace may be
      // addressed; checked before anything is recorded (statistics), published (chat events / webhooks) or relayed.
      if ((agentId ?? '') !== '' && !(await this.isAgentOfWorkspace(clientId, agentId))) {
        socket.emit('error', { message: 'Agent does not belong to the selected workspace' });

        return;
      }

      // Same rule as the agent-manager: terminal session ids are short opaque tokens chosen by the client.
      if (TERMINAL_FORWARD_EVENTS.has(event) && !isValidTerminalSessionIdPayload(payload, event === 'createTerminal')) {
        socket.emit('error', { message: 'Invalid terminal session id' });

        return;
      }

      // Browser payloads never carry trust markers or hidden-session suffixes, whatever the event / agentId.
      const payloadWithContext = this.sanitizeForwardedChatPayload(
        await this.enrichForwardPayloadWithTicketContext(clientId, agentId, payload, this.requestForSocket(socket)),
      );
      let loggedIn = this.loggedInAgentsBySocket.get(socket.id);

      if (!loggedIn) {
        loggedIn = new Set<string>();
        this.loggedInAgentsBySocket.set(socket.id, loggedIn);
      }

      // Special handling for "login" event with agentId: always override payload with credentials
      // SECURITY: Login success/error events are handled via remote.once() listeners and forwarded
      // only to the local socket that initiated the login, maintaining isolation.
      if (event === 'login' && agentId) {
        const creds = await this.clientAgentCredentialsRepository.findByClientAndAgent(clientId, agentId);

        if (!creds?.password) {
          // SECURITY: Error sent only to the initiating socket
          socket.emit('error', { message: `No stored credentials for agent ${agentId}` });

          return;
        }

        // Always override payload with credentials from database, regardless of login status
        const loginPayload = { agentId, password: creds.password };

        // Wait for login to complete
        await new Promise<void>((resolve, reject) => {
          const loginTimeout = setTimeout(() => {
            remote.off('loginSuccess', onLoginSuccess);
            remote.off('loginError', onLoginError);
            reject(new Error('Login timeout'));
          }, 5000);
          const onLoginSuccess = () => {
            clearTimeout(loginTimeout);
            remote.off('loginSuccess', onLoginSuccess);
            remote.off('loginError', onLoginError);
            loggedIn.add(agentId);
            resolve();
          };
          const onLoginError = (errorData: unknown) => {
            clearTimeout(loginTimeout);
            remote.off('loginSuccess', onLoginSuccess);
            remote.off('loginError', onLoginError);
            const error = errorData as { error?: { message?: string } };

            reject(new Error(error?.error?.message || 'Login failed'));
          };

          remote.once('loginSuccess', onLoginSuccess);
          remote.once('loginError', onLoginError);
          remote.emit('login', loginPayload);
        });
        this.scheduleTicketAutomationChatHydrate(socket, clientId, agentId);
        // Login event already emitted, don't forward again
        // SECURITY: Acknowledgement sent only to the initiating socket
        socket.emit('forwardAck', { received: true, event });

        return;
      }

      // Auto-login for other events if agentId is provided and not yet logged in
      let performedFreshAutoLogin = false;

      if (agentId && !loggedIn.has(agentId)) {
        const creds = await this.clientAgentCredentialsRepository.findByClientAndAgent(clientId, agentId);

        if (creds?.password) {
          // Wait for login to complete before emitting the event
          await new Promise<void>((resolve, reject) => {
            const loginTimeout = setTimeout(() => {
              remote.off('loginSuccess', onLoginSuccess);
              remote.off('loginError', onLoginError);
              reject(new Error('Login timeout'));
            }, 5000);
            const onLoginSuccess = () => {
              clearTimeout(loginTimeout);
              remote.off('loginSuccess', onLoginSuccess);
              remote.off('loginError', onLoginError);
              loggedIn.add(agentId);
              resolve();
            };
            const onLoginError = (errorData: unknown) => {
              clearTimeout(loginTimeout);
              remote.off('loginSuccess', onLoginSuccess);
              remote.off('loginError', onLoginError);
              const error = errorData as { error?: { message?: string } };

              reject(new Error(error?.error?.message || 'Login failed'));
            };

            remote.once('loginSuccess', onLoginSuccess);
            remote.once('loginError', onLoginError);
            remote.emit('login', { agentId, password: creds.password });
          });
          performedFreshAutoLogin = true;
        } else {
          this.logger.warn(`No stored credentials for client ${clientId}, agent ${agentId}; skipping auto-login`);
        }
      }

      if (performedFreshAutoLogin && agentId) {
        this.scheduleTicketAutomationChatHydrate(socket, clientId, agentId);
      }

      if (event === 'chat' && agentId) {
        const sanitizedPayload = payloadWithContext;
        const message =
          (sanitizedPayload as { message?: string; contextInjection?: ContextInjectionPayload })?.message ?? '';
        const chatId = (sanitizedPayload as { chatId?: string })?.chatId;
        const wordCount = message.trim().split(/\s+/).filter(Boolean).length;
        const charCount = message.length;
        const userInfo = (socket as Socket & { data?: { userInfo?: { userId?: string } } }).data?.userInfo;

        this.statisticsService
          .recordChatInput(clientId, agentId, wordCount, charCount, userInfo?.userId)
          .catch(() => undefined);
        this.notificationPublisher.publish(
          'chat_message.created',
          toChatMessageEvent(clientId, {
            agentId,
            direction: 'incoming',
            source: 'user',
            message,
            userId: userInfo?.userId ?? null,
            chatId: typeof chatId === 'string' ? chatId : null,
          }),
        );
        this.lastAgentIdBySocket.set(socket.id, agentId);
        this.lastChatMessageBySocket.set(socket.id, message);
        remote.emit(event, sanitizedPayload);
        // SECURITY: Acknowledgement sent only to the initiating socket
        socket.emit('forwardAck', { received: true, event });

        return;
      } else if (event === 'enhanceChat' && agentId) {
        const message = (payloadWithContext as { message?: string })?.message ?? '';
        const wordCount = message.trim().split(/\s+/).filter(Boolean).length;
        const charCount = message.length;
        const userInfo = (socket as Socket & { data?: { userInfo?: { userId?: string } } }).data?.userInfo;

        this.statisticsService
          .recordChatInput(
            clientId,
            agentId,
            wordCount,
            charCount,
            userInfo?.userId,
            StatisticsInteractionKind.PROMPT_ENHANCEMENT,
          )
          .catch(() => undefined);
        this.lastAgentIdBySocket.set(socket.id, agentId);
      } else if (event === 'generateTicketBody' && agentId) {
        const title = (payloadWithContext as { title?: string })?.title ?? '';
        const wordCount = title.trim().split(/\s+/).filter(Boolean).length;
        const charCount = title.length;
        const userInfo = (socket as Socket & { data?: { userInfo?: { userId?: string } } }).data?.userInfo;

        this.statisticsService
          .recordChatInput(
            clientId,
            agentId,
            wordCount,
            charCount,
            userInfo?.userId,
            StatisticsInteractionKind.TICKET_BODY_GENERATION,
          )
          .catch(() => undefined);
        this.lastAgentIdBySocket.set(socket.id, agentId);
      } else if (agentId) {
        this.lastAgentIdBySocket.set(socket.id, agentId);
      }

      remote.emit(event, payloadWithContext);
      // SECURITY: Acknowledgement sent only to the initiating socket
      socket.emit('forwardAck', { received: true, event });
    } catch (error) {
      const message = (error as { message?: string }).message || 'Forwarding failed';

      // SECURITY: Error sent only to the initiating socket
      socket.emit('error', { message });
    }
  }

  /**
   * Interactive console forwards must never carry the orchestrator trust marker or address platform-owned hidden
   * sessions (ticket automation, plans, task runs, handoff profiles).
   */
  private sanitizeForwardedChatPayload(payload: unknown): unknown {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return payload;
    }

    const next = { ...(payload as Record<string, unknown>) };
    const suffix = typeof next['resumeSessionSuffix'] === 'string' ? next['resumeSessionSuffix'] : undefined;
    const platformSuffixes = new Set([
      '-ticket-auto-pre',
      '-ticket-auto-loop',
      '-ticket-auto-commit-msg',
      '-handoff-profile',
    ]);

    if (
      suffix &&
      (platformSuffixes.has(suffix) || suffix.startsWith('-plan-') || isAgentTaskResumeSessionSuffix(suffix))
    ) {
      delete next['resumeSessionSuffix'];
    }

    delete next['unattendedAutomation'];
    // Client tools (OpenAI-compatible API function calling) are bound to the API turn's own connection.
    delete next['clientTools'];
    delete next['clientToolChoice'];
    delete next['parallelToolCalls'];

    return next;
  }

  private async resolveWorkspaceAutoEnrichSettings(clientId: string): Promise<{
    enabledGlobal?: boolean;
    vectorMaxCosineDistance?: number;
  }> {
    const now = Date.now();
    const cached = this.workspaceAutoEnrichCache.get(clientId);

    if (cached && cached.expiresAt > now) {
      return {
        enabledGlobal: cached.enabledGlobal,
        vectorMaxCosineDistance: cached.vectorMaxCosineDistance,
      };
    }

    try {
      const settings = await this.workspaceConfigurationOverridesProxy.getConfigurationOverrides(clientId);
      const globalRow = settings.find((entry) => entry.settingKey === 'autoEnrichEnabledGlobal');
      const rawGlobal = globalRow?.value?.trim();
      let enabledGlobal: boolean | undefined;

      if (rawGlobal !== undefined && rawGlobal !== '') {
        enabledGlobal = rawGlobal.toLowerCase() !== 'false' && rawGlobal !== '0';
      } else {
        enabledGlobal = undefined;
      }

      const distanceRow = settings.find((entry) => entry.settingKey === 'autoEnrichVectorMaxCosineDistance');
      const rawDistance = distanceRow?.value?.trim();
      let vectorMaxCosineDistance: number | undefined;

      if (rawDistance !== undefined && rawDistance !== '') {
        const parsed = Number.parseFloat(rawDistance);

        if (Number.isFinite(parsed)) {
          vectorMaxCosineDistance = Math.min(2, Math.max(0, parsed));
        }
      }

      this.workspaceAutoEnrichCache.set(clientId, {
        expiresAt: now + this.workspaceAutoEnrichCacheTtlMs,
        enabledGlobal,
        vectorMaxCosineDistance,
      });

      return { enabledGlobal, vectorMaxCosineDistance };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      this.logger.warn(
        `Could not load workspace auto-enrich settings for client ${clientId}, using controller defaults: ${message}`,
      );
      this.workspaceAutoEnrichCache.set(clientId, {
        expiresAt: now + this.workspaceAutoEnrichCacheTtlMs,
        enabledGlobal: undefined,
        vectorMaxCosineDistance: undefined,
      });

      return { enabledGlobal: undefined, vectorMaxCosineDistance: undefined };
    }
  }

  /** Authenticated user of a console socket, for per-request workspace access checks in shared services. */
  private socketUserInfo(socket: Socket): SocketUserInfo | undefined {
    return (socket as Socket & { data?: { userInfo?: SocketUserInfo } }).data?.userInfo;
  }

  /** Whether the socket may receive `event` (always for interactive / API-key sockets). */
  private mayReceive(socket: Socket, event: string): boolean {
    const userInfo = this.socketUserInfo(socket);

    return !isMachineSocketUser(userInfo) || isSocketEventPermitted(userInfo, event, CLIENTS_SOCKET_OUTBOUND_SCOPES);
  }

  /** Workspace room for interactive sockets; scope-permitted per-event rooms for PAT / app token sockets. */
  private clientRooms(socket: Socket, clientId: string): string[] {
    return socketRoomsForUser(
      this.socketUserInfo(socket),
      TicketBoardRealtimeService.clientRoom(clientId),
      CLIENTS_SOCKET_OUTBOUND_SCOPES,
    );
  }

  private async joinClientRooms(socket: Socket, clientId: string): Promise<void> {
    for (const room of this.clientRooms(socket, clientId)) {
      await socket.join(room);
    }
  }

  private leaveClientRooms(socket: Socket, clientId: string): void {
    for (const room of this.clientRooms(socket, clientId)) {
      void socket.leave(room);
    }
  }

  /**
   * Drop context categories a PAT / app token cannot read over REST (tickets, knowledge pages, attachments).
   * Interactive and API-key callers are returned unchanged.
   */
  private capContextInjectionToScopes(
    contextInjection: ContextInjectionPayload,
    req: RequestWithUser | undefined,
  ): ContextInjectionPayload {
    if (req?.apiKeyAuthenticated || !(req?.user?.amr ?? []).includes('pat')) {
      return contextInjection;
    }

    const may = (scope: string) => this.contextScopeAllowed(req, scope);
    const capped: ContextInjectionPayload = { ...contextInjection };

    if (!may('tickets:read')) {
      delete capped.ticketShas;
      delete capped.ticketContexts;
      delete capped.ticketContextRefs;
    }

    if (!may('knowledge:read')) {
      delete capped.knowledgeShas;
      delete capped.knowledgeContexts;
    }

    if (!may('attachments:read')) {
      delete capped.attachmentIds;
      delete capped.attachmentContexts;
    }

    return capped;
  }

  /** Whether the caller may use `scope`-protected context (always for interactive / API-key callers). */
  private contextScopeAllowed(req: RequestWithUser | undefined, scope: string): boolean {
    if (req?.apiKeyAuthenticated || !(req?.user?.amr ?? []).includes('pat')) {
      return true;
    }

    return getMissingPatScopes(req?.user?.scopes ?? [], [scope]).length === 0;
  }

  private requestForSocket(socket: Socket): RequestWithUser | undefined {
    const userInfo = (socket as Socket & { data?: { userInfo?: Parameters<typeof buildRequestFromSocketUser>[0] } })
      .data?.userInfo;

    return userInfo ? buildRequestFromSocketUser(userInfo) : undefined;
  }

  /**
   * @param req Identity of the console user who sent the payload: knowledge / relation lookups enforce that user's
   * access to the workspace (never resolve context on behalf of nobody).
   */
  private async enrichForwardPayloadWithTicketContext(
    clientId: string,
    agentId: string | undefined,
    payload: unknown,
    req: RequestWithUser | undefined,
  ): Promise<unknown> {
    if (!payload || typeof payload !== 'object') {
      return payload;
    }

    const original = payload as { contextInjection?: ContextInjectionPayload };

    if (!original.contextInjection) {
      return payload;
    }

    // PAT / app tokens: context categories the token cannot read over REST never reach the agent.
    const typed = { ...original, contextInjection: this.capContextInjectionToScopes(original.contextInjection, req) };
    const contextInjection = typed.contextInjection;
    const attachmentIds = Array.from(
      new Set((contextInjection.attachmentIds ?? []).map((id) => id.trim()).filter((id) => id.length > 0)),
    );
    const promptForAutoContext = (
      (typed as { message?: string; title?: string }).message ??
      (typed as { message?: string; title?: string }).title ??
      ''
    ).trim();
    const {
      enabledGlobal: workspaceAutoEnrichEnabledGlobal,
      vectorMaxCosineDistance: workspaceAutoEnrichVectorMaxCosineDistance,
    } = await this.resolveWorkspaceAutoEnrichSettings(clientId);
    // Capped again after resolution: auto-enrichment may add tickets / pages the token cannot read.
    const resolvedContextInjection = this.capContextInjectionToScopes(
      (await this.autoContextResolverService.resolve({
        clientId,
        agentId,
        prompt: promptForAutoContext,
        contextInjection,
        workspaceAutoEnrichEnabledGlobal,
        workspaceAutoEnrichVectorMaxCosineDistance,
        req,
      })) as ContextInjectionPayload,
      req,
    );
    const ticketShas = Array.from(
      new Set((resolvedContextInjection.ticketShas ?? []).map((sha) => sha.trim()).filter((sha) => sha.length > 0)),
    );
    const ticketContexts: string[] = [];
    const ticketContextRefs: NonNullable<ContextInjectionPayload['ticketContextRefs']> = [];

    for (const sha of ticketShas) {
      try {
        const prompt = await this.ticketsService.getPrototypePromptWithRefByClientSha(clientId, sha);

        if (prompt?.prompt) {
          ticketContexts.push(prompt.prompt);
          ticketContextRefs.push({ sha: prompt.longSha ?? sha, title: prompt.title });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        this.logger.warn(`Failed to resolve ticket context for SHA ${sha} in client ${clientId}: ${message}`);
      }
    }

    const knowledgeShas = Array.from(
      new Set((resolvedContextInjection.knowledgeShas ?? []).map((sha) => sha.trim()).filter((sha) => sha.length > 0)),
    );
    const planShas = Array.from(
      new Set(
        (resolvedContextInjection.planShas ?? [])
          .map((sha) => sha.trim().toLowerCase())
          .filter((sha) => /^[0-9a-f]{4,40}$/.test(sha)),
      ),
    );

    if (ticketShas.length === 0 && knowledgeShas.length === 0 && planShas.length === 0 && attachmentIds.length === 0) {
      return typed.contextInjection === original.contextInjection ? payload : typed;
    }

    // Plans are agent specific: only plans of the chat's environment resolve (with the user's workspace access).
    let planContexts: string[] = [];
    let planContextRefs: NonNullable<ContextInjectionPayload['planContextRefs']> = [];

    if (agentId && planShas.length > 0) {
      try {
        const resolved = await this.chatPlanService.collectPromptContextsByShas(clientId, agentId, planShas, req);

        planContexts = resolved.promptSections;
        planContextRefs = resolved.refs;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        this.logger.warn(`Failed to resolve plan context for client ${clientId}: ${message}`);
      }
    }

    let knowledgeContexts: string[] = [];

    if (knowledgeShas.length > 0) {
      try {
        const knowledgeContextResponse = await this.knowledgeTreeService.collectPromptContextsByHashes(
          clientId,
          knowledgeShas,
          req,
        );

        knowledgeContexts = knowledgeContextResponse.promptSections;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        this.logger.warn(`Failed to resolve knowledge context for client ${clientId}: ${message}`);
      }
    }

    let attachmentContexts: NonNullable<ContextInjectionPayload['attachmentContexts']> = [];

    if (
      agentId &&
      this.contextScopeAllowed(req, 'attachments:read') &&
      (attachmentIds.length > 0 || ticketShas.length > 0 || knowledgeShas.length > 0)
    ) {
      try {
        attachmentContexts = await this.attachmentsService.resolveContextAttachments({
          clientId,
          agentId,
          attachmentIds,
          ticketShas,
          knowledgeShas,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        this.logger.warn(`Failed to resolve attachment context for client ${clientId}: ${message}`);
      }
    }

    return {
      ...typed,
      contextInjection: {
        ...resolvedContextInjection,
        ticketShas,
        attachmentIds,
        attachmentContexts: Array.from(
          new Map(
            [...attachmentContexts, ...(resolvedContextInjection.attachmentContexts ?? [])].map((attachment) => [
              attachment.id,
              attachment,
            ]),
          ).values(),
        ),
        ticketContexts,
        ticketContextRefs,
        knowledgeShas,
        planShas: planContextRefs.map((ref) => ref.sha),
        planContexts,
        planContextRefs,
        knowledgeContexts: Array.from(
          new Set(
            [...knowledgeContexts, ...(resolvedContextInjection.knowledgeContexts ?? [])]
              .map((ctx) => ctx.trim())
              .filter((ctx) => ctx.length > 0),
          ),
        ),
      },
    };
  }

  /**
   * Restore agent logins after remote socket reconnection
   * This ensures that agents that were logged in before disconnection are automatically re-authenticated
   * @param socketId - The local socket ID
   * @param clientId - The client ID
   * @param agentIds - Array of agent IDs to restore
   * @param remote - The remote socket connection
   */
  private async restoreAgentLogins(
    socketId: string,
    clientId: string,
    agentIds: string[],
    remote: ClientSocket,
  ): Promise<void> {
    for (const agentId of agentIds) {
      try {
        const creds = await this.clientAgentCredentialsRepository.findByClientAndAgent(clientId, agentId);

        if (!creds?.password) {
          this.logger.warn(`Cannot restore login for agent ${agentId} on socket ${socketId}: no stored credentials`);
          // Remove from logged-in set since we can't restore it
          const loggedIn = this.loggedInAgentsBySocket.get(socketId);

          if (loggedIn) {
            loggedIn.delete(agentId);
          }

          continue;
        }

        // Wait for login to complete
        await new Promise<void>((resolve, reject) => {
          const loginTimeout = setTimeout(() => {
            remote.off('loginSuccess', onLoginSuccess);
            remote.off('loginError', onLoginError);
            reject(new Error('Login timeout'));
          }, 5000);
          const onLoginSuccess = () => {
            clearTimeout(loginTimeout);
            remote.off('loginSuccess', onLoginSuccess);
            remote.off('loginError', onLoginError);
            this.logger.log(`Restored login for agent ${agentId} on socket ${socketId} after reconnection`);
            resolve();
          };
          const onLoginError = (errorData: unknown) => {
            clearTimeout(loginTimeout);
            remote.off('loginSuccess', onLoginSuccess);
            remote.off('loginError', onLoginError);
            const error = errorData as { error?: { message?: string } };
            const errorMessage = error?.error?.message || 'Login failed';

            this.logger.warn(
              `Failed to restore login for agent ${agentId} on socket ${socketId} after reconnection: ${errorMessage}`,
            );
            // Remove from logged-in set since login failed
            const loggedIn = this.loggedInAgentsBySocket.get(socketId);

            if (loggedIn) {
              loggedIn.delete(agentId);
            }

            reject(new Error(errorMessage));
          };

          remote.once('loginSuccess', onLoginSuccess);
          remote.once('loginError', onLoginError);
          remote.emit('login', { agentId, password: creds.password });
        });
        const localSocket = this.localSocketById.get(socketId);

        if (localSocket) {
          this.scheduleTicketAutomationChatHydrate(localSocket, clientId, agentId);
        }
      } catch (error) {
        const errorMessage = (error as { message?: string }).message || 'Unknown error';

        this.logger.error(`Error restoring login for agent ${agentId} on socket ${socketId}: ${errorMessage}`);
        // Continue with other agents even if one fails
      }
    }
  }

  private scheduleTicketAutomationChatHydrate(socket: Socket, clientId: string, agentId: string): void {
    void this.ticketAutomationChatSync.hydrateForAgentClient(socket, clientId, agentId).catch((err) => {
      const message = err instanceof Error ? err.message : String(err);

      this.logger.warn(`Ticket automation chat hydrate failed for agent ${agentId}: ${message}`);
    });
    this.scheduleChatPlanHydrate(socket, clientId, agentId);
    this.scheduleAgentTaskHydrate(socket, clientId, agentId);
  }

  private scheduleAgentTaskHydrate(socket: Socket, clientId: string, agentId: string): void {
    void this.agentTaskChatSync?.hydrateForAgentClient(socket, clientId, agentId).catch((err) => {
      const message = err instanceof Error ? err.message : String(err);

      this.logger.warn(`Agent task chat hydrate failed for agent ${agentId}: ${message}`);
    });
  }

  /** Authenticated console user of a socket (activity attribution), `null` for API-key sockets. */
  private socketUserId(socket: Socket): string | null {
    return (socket as Socket & { data?: { userInfo?: { userId?: string } } }).data?.userInfo?.userId ?? null;
  }

  private scheduleChatPlanHydrate(socket: Socket, clientId: string, agentId: string): void {
    void this.chatPlanChatSync.hydrateForAgentClient(socket, clientId, agentId).catch((err) => {
      const message = err instanceof Error ? err.message : String(err);

      this.logger.warn(`Chat plan hydrate failed for agent ${agentId}: ${message}`);
    });
  }

  private async getAuthHeader(clientId: string): Promise<string> {
    const client = await this.clientsRepository.findByIdOrThrow(clientId);

    if (client.authenticationType === AuthenticationType.API_KEY) {
      if (!client.apiKey) throw new BadRequestException('API key not configured for client');

      return `Bearer ${client.apiKey}`;
    }

    if (client.authenticationType === AuthenticationType.OIDC) {
      const token = await this.clientsService.getAccessToken(clientId);

      return `Bearer ${token}`;
    }

    if (client.authenticationType === AuthenticationType.MTLS) {
      return createClientMtlsAuthorizationHeader(client);
    }

    throw new BadRequestException(`Unsupported authentication type`);
  }

  private buildAgentsWsUrl(endpoint: string): string {
    return buildRemoteAgentsSocketUrl(endpoint);
  }
}
