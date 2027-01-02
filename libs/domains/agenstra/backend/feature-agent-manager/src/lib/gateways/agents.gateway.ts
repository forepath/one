import {
  AgentEventEnvelope,
  AgentInteractionQueryPayload,
  AgentResponseMode,
  AgentResponseObject,
  AppliedFilterInfo,
  FilterApplicationResult,
  FilterContext,
  FilterDirection,
  isChatPlanResumeSessionSuffix,
  isReservedChatResumeSessionSuffix,
  isUnattendedAutomationResumeSessionSuffix,
} from '@forepath/agenstra/backend/util-contributor-host';
import {
  AGENSTRA_WORKSPACE_MOUNT_ROOT,
  AGENT_DEPLOYMENT_REQUEST_EVENT,
  AGENT_HANDOFF_REQUEST_EVENT,
  AGENT_CLIENT_TOOL_REQUEST_EVENT,
  AGENT_TASK_REQUEST_EVENT,
  buildClientToolsPromptSection,
  CLIENT_TOOL_WAIT_MS,
  ClientToolsValidationError,
  normalizeClientToolChoice,
  normalizeClientTools,
  type AgentClientToolRequest,
  type AgentClientToolResponse,
  type ClientToolChoice,
  type ClientToolDefinition,
  type AgentDeploymentControllerRequest,
  type AgentDeploymentControllerResponse,
  type AgentHandoffControllerRequest,
  type AgentHandoffControllerResponse,
  type AgentTaskControllerRequest,
  type AgentTaskControllerResponse,
} from '@forepath/agenstra/shared/util-opencode-config';
import { authenticateServiceSocket, OidcTokenVerifier } from '@forepath/identity/backend';
import { LiveConnection } from '@forepath/shared/backend/util-access';
import { resolveWebsocketCorsOrigin } from '@forepath/shared/shared/util-network-address';
import { BadRequestException, Logger, NotFoundException, OnModuleInit, Optional } from '@nestjs/common';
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
import { v4 as uuidv4 } from 'uuid';

import {
  AGENT_CONTEXT_ACCESS_QUESTION_SUBTYPE,
  AGENT_CONTEXT_CHANGE_QUESTION_SUBTYPE,
  AGENT_CONTEXT_DEPLOYMENT_QUESTION_SUBTYPE,
  AGENT_CONTEXT_REQUEST_EVENT,
  AGENT_CONTEXT_REQUEST_TIMEOUT_MS,
  AGENT_DEPLOYMENT_REQUEST_TIMEOUT_MS,
} from '../constants/agent-context.constants';
import { GIT_STATE_CHANGED_EVENT, toolMayMutateGitWorkspace } from '../constants/agent-git-state.constants';
import { ASSISTANT_CONFIG_SYNCED_MESSAGE, DEFAULT_ASSISTANT_TYPE } from '../constants/assistant-names.constants';
import { ENVIRONMENT_PROGRESS_EVENT } from '../constants/environment-progress.constants';
import type { EnvironmentProgressDto } from '../dto/environment-progress.dto';
import type { AgentMessageAttachmentJson } from '../entities/agent-message.entity';
import { AgentProviderFactory } from '../providers/agent-provider.factory';
import { ChatFilterFactory } from '../providers/chat-filter.factory';
import { AgentsRepository } from '../repositories/agents.repository';
import { AgentChatSessionsService } from '../services/agent-chat-sessions.service';
import { AgentClientToolsApiService } from '../services/agent-client-tools-api.service';
import { AgentConfigurationChangesService } from '../services/agent-configuration-changes.service';
import { AgentContextApiService } from '../services/agent-context-api.service';
import { AgentContextMcpService } from '../services/agent-context-mcp.service';
import { AgentContextTicketsService } from '../services/agent-context-tickets.service';
import { AgentDeploymentsApiService } from '../services/agent-deployments-api.service';
import { AgentEgressService } from '../services/agent-egress.service';
import { AgentGitStateBroadcastService } from '../services/agent-git-state-broadcast.service';
import { AgentGraphReferencesService } from '../services/agent-graph-references.service';
import { AgentHandoffsApiService } from '../services/agent-handoffs-api.service';
import { AgentMessageEventsService } from '../services/agent-message-events.service';
import { AgentMessagesService } from '../services/agent-messages.service';
import { AgentSessionHydrationService } from '../services/agent-session-hydration.service';
import { AgentTasksApiService } from '../services/agent-tasks-api.service';
import { AgentTerminalsService } from '../services/agent-terminals.service';
import { AgentsService } from '../services/agents.service';
import { DockerService } from '../services/docker.service';
import { EnvironmentProgressService } from '../services/environment-progress.service';
import { PromptContextComposerService } from '../services/prompt-context-composer.service';
import { WaitingLinesService } from '../services/waiting-lines.service';
import { WorkspaceChangeNotifierService } from '../services/workspace-change-notifier.service';
import type {
  AgentContextAccessMode,
  AgentContextControllerRequest,
  AgentContextControllerResponse,
  AgentContextTicketBinding,
  AgentContextTicketRecord,
} from '../types/agent-context.types';
import { ContextInjectionPayload } from '../types/context-injection.types';
import { deriveAgentContextItems } from '../utils/agent-context-items.utils';
import { DEFAULT_AGENT_WORKSPACE_ROOT, normalizeWorkspaceRoot } from '../utils/agent-file-path.utils';
import { PROMPT_ENHANCEMENT_RESUME_SESSION_SUFFIX } from '../utils/chat-enhancement-prompt.utils';
import { ChatTurnQueue, ChatTurnQueueTimeoutError, readChatTurnQueueTimeoutMs } from '../utils/chat-turn-queue.utils';
import { finalizeStreamingTranscriptParts } from '../utils/materialize-streaming-deltas-for-transcript';
import { PROMPT_TICKET_BODY_RESUME_SESSION_SUFFIX } from '../utils/ticket-body-prompt.utils';

interface LoginPayload {
  agentId: string;
  password: string;
  /** Restore this session; defaults to primary when omitted. */
  chatId?: string;
}

interface ChatPayload {
  model?: string;
  message: string;
  correlationId?: string;
  responseMode?: AgentResponseMode;
  /** When true, do not persist user/agent rows in `agent_messages` (background / autonomous runs). */
  ephemeral?: boolean;
  /**
   * When true, send the message to the agent but do not persist/emit the user chatMessage
   * (or userMessage chatEvent). Agent responses still follow `ephemeral`. Used for chat-plan execute.
   */
  suppressUserMessage?: boolean;
  continue?: boolean;
  resumeSessionSuffix?: string;
  /**
   * Server-side trust marker for ticket-automation reserved suffixes.
   * Only the agent-controller orchestrator may set this; interactive clients must not.
   */
  unattendedAutomation?: boolean;
  /** User-visible chat session id; defaults to primary when omitted (ignored for reserved session suffixes). */
  chatId?: string;
  contextInjection?: ContextInjectionPayload;
  attachments?: AgentMessageAttachmentJson[];
  /**
   * Client tools of an OpenAI-compatible API turn (function calling). Only the agent-controller's API path sets them;
   * browser forwards strip them. Visible chat turns only; requires the platform MCP server.
   */
  clientTools?: unknown;
  clientToolChoice?: unknown;
  parallelToolCalls?: boolean;
}

interface RestoreChatPayload {
  chatId: string;
  /** Load messages older than this persisted message id (same chat). Omit for latest page. */
  beforeMessageId?: string;
  /** Page size; default 20, max 50. */
  limit?: number;
}

interface EnhanceChatPayload {
  model?: string;
  message: string;
  correlationId: string;
  contextInjection?: ContextInjectionPayload;
}

interface GenerateTicketBodyPayload {
  model?: string;
  title: string;
  correlationId: string;
  /** Parent chain + subtasks (plain text), same convention as ticket prototype prompts. */
  hierarchyContext?: string;
  contextInjection?: ContextInjectionPayload;
}

interface ChatEnhanceSuccessData {
  correlationId: string;
  success: true;
  enhancedText: string;
}

interface ChatEnhanceFailureData {
  correlationId: string;
  success: false;
  error: { message: string; code?: string; details?: string };
}

interface FileUpdatePayload {
  filePath: string;
}

interface GitStateChangedData {
  agentId: string;
  timestamp: string;
}

interface CreateTerminalPayload {
  sessionId?: string;
  shell?: string;
}

interface TerminalInputPayload {
  sessionId: string;
  data: string;
}

interface CloseTerminalPayload {
  sessionId: string;
}

interface TerminalResizePayload {
  sessionId: string;
  cols: number;
  rows: number;
}

enum ChatActor {
  AGENT = 'agent',
  USER = 'user',
}

/**
 * Standardized WebSocket response interfaces following best practices.
 * All responses include a timestamp for debugging and traceability.
 */

interface BaseResponse {
  timestamp: string;
}

interface SuccessResponse<T = unknown> extends BaseResponse {
  success: true;
  data: T;
}

interface ErrorResponse extends BaseResponse {
  success: false;
  error: {
    message: string;
    code?: string;
    details?: string;
  };
}

// Specific response types
interface LoginSuccessData {
  message: string;
  agentId: string;
  agentName: string;
}

interface LogoutSuccessData {
  message: string;
  agentId: string | null;
  agentName: string | null;
}

interface UserChatMessageData {
  from: ChatActor.USER;
  text: string;
  timestamp: string;
  chatId?: string;
  /** Persisted `agent_messages.id` when available. */
  id?: string;
  attachments?: AgentMessageAttachmentJson[];
}

interface AgentChatMessageData {
  from: ChatActor.AGENT;
  response: AgentResponseObject | string; // Parsed JSON object or raw string if parsing fails
  timestamp: string;
  chatId?: string;
  /** Persisted `agent_messages.id` when available. */
  id?: string;
  /** Turn (chat request) this answer belongs to, so turn waiters never settle on another turn's answer. */
  correlationId?: string;
}

type ChatMessageData = UserChatMessageData | AgentChatMessageData;

interface FileUpdateNotificationData {
  socketId: string;
  filePath: string;
  timestamp: string;
  reason?: string;
}

interface MessageFilterResultData {
  direction: 'incoming' | 'outgoing';
  status: 'allowed' | 'filtered' | 'dropped';
  message: string;
  modifiedMessage?: string;
  appliedFilters: Array<{
    type: string;
    displayName: string;
    matched: boolean;
    reason?: string;
  }>;
  matchedFilter?: {
    type: string;
    displayName: string;
    matched: boolean;
    reason?: string;
  };
  action?: 'drop' | 'flag';
  timestamp: string;
  chatId?: string;
  /** Turn (chat request) the filtered message belongs to. */
  correlationId?: string;
}

interface ChatMessageBatchData {
  chatId: string;
  messages: ChatMessageData[];
  filterResults: MessageFilterResultData[];
  events: AgentEventEnvelope[];
  hasMoreOlder: boolean;
  replace: boolean;
  oldestMessageId: string | null;
}

interface RestoreChatSuccessData {
  chatId: string;
  message: string;
  hasMoreOlder: boolean;
  oldestMessageId: string | null;
  messageCount: number;
}

interface RestoreChatHistoryResult {
  chatId: string;
  hasMoreOlder: boolean;
  oldestMessageId: string | null;
  messageCount: number;
}

const DEFAULT_RESTORE_CHAT_LIMIT = 20;
const MAX_RESTORE_CHAT_LIMIT = 50;
/** Deployment controller ops that change something (sent to one controller socket only, never retried). */
const DEPLOYMENT_MUTATION_OPS: ReadonlySet<AgentDeploymentControllerRequest['op']> = new Set<
  AgentDeploymentControllerRequest['op']
>(['trigger', 'cancelRun', 'createWorkflow', 'updateWorkflow', 'deleteWorkflow', 'syncWorkflow']);
// Helper functions to create standardized responses
const createSuccessResponse = <T>(data: T): SuccessResponse<T> => ({
  success: true,
  data,
  timestamp: new Date().toISOString(),
});
const createErrorResponse = (message: string, code?: string, details?: string): ErrorResponse => ({
  success: false,
  error: {
    message,
    ...(code && { code }),
    ...(details && { details }),
  },
  timestamp: new Date().toISOString(),
});

function toAgentEventEnvelopeBase(
  agentId: string,
  correlationId: string,
  sequence: number,
): Omit<AgentEventEnvelope, 'kind' | 'payload'> {
  return {
    eventId: uuidv4(),
    agentId,
    correlationId,
    sequence,
    timestamp: new Date().toISOString(),
  };
}

/**
 * WebSocket gateway for agent chat functionality.
 * Handles WebSocket connections, authentication, and chat message broadcasting.
 * Authenticates sessions exclusively against the database-backed agent management system.
 */
@LiveConnection({ access: 'service' })
@WebSocketGateway({
  namespace: process.env.WEBSOCKET_NAMESPACE || 'socket/agents',
  cors: {
    origin: resolveWebsocketCorsOrigin(),
  },
  connectionStateRecovery: {
    maxDisconnectionDuration: parseInt(process.env.SOCKET_MAX_DISCONNECTION_DURATION || '120000'), // 2 minutes default
    // Recovered sessions must pass the handshake authentication again (the controller re-sends its credentials).
    skipMiddlewares: false,
  },
})
export class AgentsGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(AgentsGateway.name);
  private readonly chatTurnQueue = new ChatTurnQueue();

  // Store authenticated agents by socket.id
  // Maps socket.id -> agent UUID
  private authenticatedClients = new Map<string, string>();
  // Store socket references by socket.id for reliable broadcasting
  // Maps socket.id -> Socket instance
  private socketById = new Map<string, Socket>();
  // Store terminal sessions: socket.id + sessionId -> sessionId
  // This ensures terminal sessions are client-specific (socket.id based)
  private terminalSessionsBySocket = new Map<string, Set<string>>();
  // Track agents that have received their first initialization message
  // Maps agent UUID -> boolean (true if initialization message was sent)
  private agentsWithFirstMessageSent = new Set<string>();
  // Track stats intervals per agent UUID
  // Maps agent UUID -> NodeJS.Timeout
  private statsIntervalsByAgent = new Map<string, NodeJS.Timeout>();
  // Stats broadcasting interval in milliseconds
  private readonly intervalMs = parseInt(process.env.CONTAINER_STATS_SCHEDULER_INTERVAL ?? '15000', 10);

  constructor(
    private readonly agentsService: AgentsService,
    private readonly agentsRepository: AgentsRepository,
    private readonly dockerService: DockerService,
    private readonly terminals: AgentTerminalsService,
    private readonly agentMessagesService: AgentMessagesService,
    private readonly agentMessageEventsService: AgentMessageEventsService,
    private readonly agentChatSessionsService: AgentChatSessionsService,
    private readonly agentProviderFactory: AgentProviderFactory,
    private readonly chatFilterFactory: ChatFilterFactory,
    private readonly promptContextComposer: PromptContextComposerService,
    private readonly agentSessionHydrationService: AgentSessionHydrationService,
    private readonly gitStateBroadcast: AgentGitStateBroadcastService,
    private readonly workspaceChangeNotifier: WorkspaceChangeNotifierService,
    @Optional() private readonly environmentProgress?: EnvironmentProgressService,
    @Optional() private readonly configurationChanges?: AgentConfigurationChangesService,
    @Optional() private readonly agentEgress?: AgentEgressService,
    @Optional() private readonly contextTickets?: AgentContextTicketsService,
    @Optional() private readonly contextMcp?: AgentContextMcpService,
    @Optional() private readonly contextApi?: AgentContextApiService,
    @Optional() private readonly agentTasksApi?: AgentTasksApiService,
    @Optional() private readonly agentHandoffsApi?: AgentHandoffsApiService,
    @Optional() private readonly oidcVerifier?: OidcTokenVerifier,
    @Optional() private readonly graphReferences?: AgentGraphReferencesService,
    @Optional() private readonly agentDeploymentsApi?: AgentDeploymentsApiService,
    @Optional() private readonly agentClientToolsApi?: AgentClientToolsApiService,
    @Optional() waitingLines?: WaitingLinesService,
  ) {
    waitingLines?.register('chats', this.chatTurnQueue);
  }

  /**
   * Service authentication on the handshake (same credentials as the HTTP API: static API key or OIDC access token
   * of the controller). Unauthenticated sockets are refused before they connect, so they never receive broadcasts.
   */
  afterInit(server: Server): void {
    const namespace = server as unknown as {
      use?: (fn: (socket: Socket, next: (err?: Error) => void) => void) => void;
    };

    namespace.use?.((socket, next) => {
      void authenticateServiceSocket(socket, this.oidcVerifier).then(
        (ok) => {
          if (ok) {
            next();

            return;
          }

          this.logger.warn(`WebSocket connection rejected: missing or invalid authorization (${socket.id})`);
          next(new Error('Unauthorized'));
        },
        () => next(new Error('Unauthorized')),
      );
    });
  }

  onModuleInit(): void {
    this.configurationChanges?.registerConfigSyncedBroadcaster((agentId) => {
      this.broadcastToAllSockets(ASSISTANT_CONFIG_SYNCED_MESSAGE, createSuccessResponse({ agentId }));
    });
    this.agentEgress?.registerStatusChangedBroadcaster((agentId) => {
      void this.broadcastEgressStatusChanged(agentId);
    });
    this.gitStateBroadcast.registerBroadcaster((agentId) => this.broadcastGitStateChanged(agentId));
    this.workspaceChangeNotifier.registerIndexBroadcaster((agentId, event, data) => {
      this.broadcastToAgent(agentId, event, createSuccessResponse(data));
    });
    this.workspaceChangeNotifier.registerFileUpdateBroadcaster((agentId, data) => {
      this.broadcastToAgent(agentId, 'fileUpdateNotification', createSuccessResponse<FileUpdateNotificationData>(data));
    });
    this.environmentProgress?.registerBroadcaster((progress) => {
      this.broadcastToAllSockets(ENVIRONMENT_PROGRESS_EVENT, createSuccessResponse<EnvironmentProgressDto>(progress));
    });
    this.contextApi?.registerBridge({
      requestControllerContext: (record, request) => this.requestControllerContext(record, request),
      publishContextAccessQuestion: (record, requestId, prompt) =>
        this.publishContextAccessQuestion(record, requestId, prompt),
      publishContextChangeQuestion: (record, requestId, prompt) =>
        this.publishContextAccessQuestion(record, requestId, prompt, AGENT_CONTEXT_CHANGE_QUESTION_SUBTYPE),
      publishContextDeploymentQuestion: (record, requestId, prompt) =>
        this.publishContextAccessQuestion(record, requestId, prompt, AGENT_CONTEXT_DEPLOYMENT_QUESTION_SUBTYPE),
      publishInteractionAnswered: (agentId, questionIds, message) =>
        this.publishInteractionAnswered(agentId, questionIds, message),
    });
    this.agentTasksApi?.registerBridge({
      requestControllerTasks: (agentId, request) => this.requestControllerTasks(agentId, request),
    });
    this.agentHandoffsApi?.registerBridge({
      requestControllerHandoffs: (agentId, request) => this.requestControllerHandoffs(agentId, request),
    });
    this.agentDeploymentsApi?.registerBridge({
      requestControllerDeployments: (agentId, request) => this.requestControllerDeployments(agentId, request),
    });
    this.agentClientToolsApi?.registerBridge({
      requestControllerClientTool: (record, request) => this.requestControllerClientTool(record, request),
    });
  }

  /**
   * Handle client connection.
   * @param socket - The connected socket instance
   */
  handleConnection(socket: Socket) {
    if (socket.recovered) {
      this.logger.log(`Client reconnected with state recovery: ${socket.id}`);
    } else {
      this.logger.log(`Client connected: ${socket.id}`);
    }

    // Store socket reference for reliable broadcasting
    this.socketById.set(socket.id, socket);
  }

  /**
   * Handle client disconnection.
   * Cleans up authenticated session and socket reference.
   * @param socket - The disconnected socket instance
   */
  handleDisconnect(socket: Socket) {
    this.logger.log(`Client disconnected: ${socket.id}`);
    const agentUuid = this.authenticatedClients.get(socket.id);

    this.authenticatedClients.delete(socket.id);
    this.socketById.delete(socket.id);
    // Clean up all terminal sessions for this socket
    const sessionIds = this.terminalSessionsBySocket.get(socket.id);

    if (sessionIds) {
      const ptySessionKeys = [...sessionIds].map((sessionId) => this.terminalPtySessionKey(socket.id, sessionId));

      void this.terminals.closeAll(ptySessionKeys).catch((error) => {
        const err = error as { message?: string };

        this.logger.warn(`Failed to close terminal sessions on disconnect: ${err.message}`);
      });

      this.terminalSessionsBySocket.delete(socket.id);
    }

    // Clean up stats interval if this was the last socket for this agent
    if (agentUuid) {
      this.cleanupStatsIntervalIfNeeded(agentUuid);
    }
  }

  /**
   * Find an agent by UUID or name.
   * Attempts UUID lookup first, then falls back to name lookup.
   * @param identifier - Agent UUID or name
   * @returns Agent UUID if found, null otherwise
   */
  private async findAgentIdByIdentifier(identifier: string): Promise<string | null> {
    // Try UUID lookup first
    const agentById = await this.agentsRepository.findById(identifier);

    if (agentById) {
      return agentById.id;
    }

    // Fallback to name lookup
    const agentByName = await this.agentsRepository.findByName(identifier);

    if (agentByName) {
      return agentByName.id;
    }

    return null;
  }

  /**
   * Broadcast a message to all clients authenticated to a specific agent.
   * This ensures agent-specific messages are only sent to clients logged into that agent.
   * @param agentUuid - The UUID of the agent
   * @param event - The event name to emit
   * @param data - The data to send
   */
  private broadcastToAgent(agentUuid: string, event: string, data: unknown): void {
    // Find all socket IDs authenticated to this agent
    const socketIds: string[] = [];

    for (const [socketId, authenticatedAgentUuid] of this.authenticatedClients.entries()) {
      if (authenticatedAgentUuid === agentUuid) {
        socketIds.push(socketId);
      }
    }

    // Emit to each authenticated socket using stored socket references
    let successCount = 0;

    for (const socketId of socketIds) {
      const socket = this.socketById.get(socketId);

      if (socket && socket.connected) {
        try {
          socket.emit(event, data);
          successCount++;
        } catch (emitError) {
          this.logger.warn(`Failed to emit ${event} to socket ${socketId}: ${emitError}`);
          // Remove stale socket reference if emit fails
          this.socketById.delete(socketId);
        }
      } else if (socket && !socket.connected) {
        // Clean up disconnected socket reference
        this.socketById.delete(socketId);
        this.authenticatedClients.delete(socketId);
      }
    }

    if (successCount > 0) {
      this.logger.debug(`Broadcasted ${event} to ${successCount} client(s) for agent ${agentUuid}`);
    }
  }

  /**
   * Broadcast a workspace-level message to every connected socket (authenticated to an agent or not).
   * Used for events that concern the whole manager instance, e.g. environment provisioning progress.
   */
  private broadcastToAllSockets(event: string, data: unknown): void {
    for (const [socketId, socket] of this.socketById.entries()) {
      if (!socket.connected) {
        this.socketById.delete(socketId);
        this.authenticatedClients.delete(socketId);

        continue;
      }

      try {
        socket.emit(event, data);
      } catch (emitError) {
        this.logger.warn(`Failed to emit ${event} to socket ${socketId}: ${emitError}`);
        this.socketById.delete(socketId);
      }
    }
  }

  private broadcastChatEvent(agentUuid: string, event: AgentEventEnvelope, chatSessionId?: string): void {
    this.broadcastToAgent(agentUuid, 'chatEvent', createSuccessResponse<AgentEventEnvelope>(event));
    void this.agentMessageEventsService.persistEvent(agentUuid, event, chatSessionId);

    if (event.kind === 'toolResult' && !event.payload.isError && toolMayMutateGitWorkspace(event.payload.name)) {
      this.gitStateBroadcast.notifyGitStateMayHaveChanged(agentUuid);
      this.workspaceChangeNotifier.notifyRebuildRequired(agentUuid, `tool:${event.payload.name}`);
    }
  }

  /**
   * Mint a context ticket when the worker serves context through the platform MCP server.
   * Returns `undefined` (legacy inline composition) whenever MCP mode is not fully available.
   */
  private async prepareContextTicket(
    agentUuid: string,
    contextInjection: ContextInjectionPayload | undefined,
    clientTools: ClientToolDefinition[] | undefined,
    binding: Omit<AgentContextTicketBinding, 'agentId'>,
  ): Promise<AgentContextTicketRecord | undefined> {
    if ((!contextInjection && !clientTools?.length) || !this.contextTickets || !this.contextMcp?.isConfigured()) {
      return undefined;
    }

    try {
      const entity = await this.agentsRepository.findById(agentUuid);

      if (!entity?.containerId || !(await this.contextMcp.isAvailable(agentUuid, entity.containerId))) {
        return undefined;
      }

      return this.contextTickets.mint({
        ...binding,
        agentId: agentUuid,
        items: deriveAgentContextItems(contextInjection),
        grants: {
          ticket: contextInjection?.ticketShas,
          knowledge: contextInjection?.knowledgeShas,
          plan: contextInjection?.planShas,
        },
        attachments: (contextInjection?.attachmentContexts ?? [])
          .filter((attachment) => typeof attachment.agentPath === 'string' && attachment.agentPath.trim())
          .map((attachment) => ({
            fileName: attachment.fileName,
            contentType: attachment.contentType,
            byteSize: attachment.byteSize,
            agentPath: attachment.agentPath as string,
          })),
        ...(contextInjection?.includeWorkspace ? { workspace: { mountPath: AGENSTRA_WORKSPACE_MOUNT_ROOT } } : {}),
        environments: (contextInjection?.environmentIds ?? []).map((id) => ({ id })),
        ...(clientTools?.length ? { clientTools } : {}),
      });
    } catch (error) {
      const err = error as { message?: string };

      this.logger.warn(`Context ticket unavailable for agent ${agentUuid}, inlining context: ${err.message}`);

      return undefined;
    }
  }

  /**
   * Auto-approval sessions (trusted ticket automation / task runs, read-only plan sessions) never ask; other hidden
   * helper sessions cannot show a prompt and only see pre-granted context; visible chats ask the user.
   */
  private resolveContextAccessMode(
    hidden: boolean,
    resumeSessionSuffix: string | undefined,
    data: { unattendedAutomation?: boolean },
  ): AgentContextAccessMode {
    if (isUnattendedAutomationResumeSessionSuffix(resumeSessionSuffix) && data.unattendedAutomation === true) {
      return 'auto';
    }

    if (isChatPlanResumeSessionSuffix(resumeSessionSuffix)) {
      return 'auto';
    }

    return hidden ? 'deny' : 'ask';
  }

  /**
   * Client tools of an API turn: visible chat turns only, valid definitions, and a worker that serves the platform MCP
   * server (calls go through it). Checked before anything of the turn is persisted.
   */
  private async validateClientTools(
    agentUuid: string,
    data: ChatPayload,
    ephemeral: boolean,
  ): Promise<
    | { value: { tools: ClientToolDefinition[]; choice: ClientToolChoice; parallel: boolean } }
    | { error: string; code: string }
  > {
    if (ephemeral || typeof data.resumeSessionSuffix === 'string') {
      return { error: 'Client tools are only available in visible chat sessions', code: 'CLIENT_TOOLS_INVALID' };
    }

    let tools: ClientToolDefinition[];
    let choice: ClientToolChoice;

    try {
      tools = normalizeClientTools(data.clientTools);
      choice = normalizeClientToolChoice(data.clientToolChoice, tools);
    } catch (error) {
      const message = error instanceof ClientToolsValidationError ? error.message : 'Invalid client tools';

      return { error: message, code: 'CLIENT_TOOLS_INVALID' };
    }

    if (!this.contextTickets || !this.contextMcp?.isConfigured()) {
      return { error: 'Client tools are not available for this agent', code: 'CLIENT_TOOLS_UNAVAILABLE' };
    }

    const entity = await this.agentsRepository.findById(agentUuid);

    if (!entity?.containerId || !(await this.contextMcp.isAvailable(agentUuid, entity.containerId))) {
      return { error: 'Client tools are not available for this agent', code: 'CLIENT_TOOLS_UNAVAILABLE' };
    }

    if (!this.contextMcp.supportsFeature(agentUuid, 'client-tools')) {
      return {
        error: 'The environment runs a worker image without client tool support; restart or recreate it to update',
        code: 'CLIENT_TOOLS_UNAVAILABLE',
      };
    }

    return { value: { tools, choice, parallel: data.parallelToolCalls !== false } };
  }

  /**
   * Hand a client tool call (or another wait for its result) to the controller connection that sent the turn. Never
   * another socket: only that connection belongs to the API client that defined the tools.
   */
  private async requestControllerClientTool(
    record: AgentContextTicketRecord,
    request: AgentClientToolRequest,
  ): Promise<AgentClientToolResponse> {
    const socket = record.socketId ? this.socketById.get(record.socketId) : undefined;

    if (!socket || this.authenticatedClients.get(socket.id) !== record.agentId) {
      return { ok: false, error: 'The API client of this turn is no longer connected' };
    }

    try {
      const response = (await socket
        .timeout(CLIENT_TOOL_WAIT_MS + 5_000)
        .emitWithAck(AGENT_CLIENT_TOOL_REQUEST_EVENT, request)) as AgentClientToolResponse | undefined;

      if (response && typeof response === 'object' && typeof response.ok === 'boolean') {
        return response;
      }
    } catch (error) {
      this.logger.debug(`Client tool request via socket ${socket.id} failed: ${(error as Error).message}`);

      // No answer in time: the agent keeps waiting with the result tool.
      return { ok: true, status: 'pending' };
    }

    return { ok: false, error: 'Invalid client tool response' };
  }

  /**
   * Resolve metadata / content (or apply a content change) through a controller connection of this agent (Socket.IO
   * ack). The socket that sent the prompt is tried first, then any other socket logged into the agent.
   */
  private async requestControllerContext(
    record: AgentContextTicketRecord,
    request: AgentContextControllerRequest,
  ): Promise<AgentContextControllerResponse> {
    const candidates = this.controllerSocketsForAgent(record.agentId, record.socketId);
    // Content changes use one socket only, so a slow ack cannot apply a change twice.
    const attempts = request.op === 'change' ? candidates.slice(0, 1) : candidates;

    for (const socket of attempts) {
      try {
        const response = (await socket
          .timeout(AGENT_CONTEXT_REQUEST_TIMEOUT_MS)
          .emitWithAck(AGENT_CONTEXT_REQUEST_EVENT, request)) as AgentContextControllerResponse | undefined;

        if (response && typeof response === 'object' && typeof response.ok === 'boolean') {
          return response;
        }
      } catch (error) {
        const err = error as { message?: string };

        this.logger.debug(`Context request via socket ${socket.id} failed: ${err.message}`);
      }
    }

    return { ok: false, error: 'No controller connection is available to resolve context' };
  }

  /**
   * Read / write the agent's own tasks through a controller connection of this agent (Socket.IO ack). Reads
   * fall through to the next socket on failure; mutations use one socket only so a slow ack cannot apply twice.
   */
  private requestControllerTasks(
    agentId: string,
    request: AgentTaskControllerRequest,
  ): Promise<AgentTaskControllerResponse> {
    return this.requestControllerForAgent<AgentTaskControllerResponse>(
      AGENT_TASK_REQUEST_EVENT,
      agentId,
      request,
      request.op === 'list' || request.op === 'get',
      'No controller connection is available to manage tasks',
    );
  }

  /**
   * Handoff operations of the agent through a controller connection of this agent (Socket.IO ack); the controller
   * scopes them to the workspace of that connection. Same retry rule as tasks: only reads fall through.
   */
  private requestControllerHandoffs(
    agentId: string,
    request: AgentHandoffControllerRequest,
  ): Promise<AgentHandoffControllerResponse> {
    return this.requestControllerForAgent<AgentHandoffControllerResponse>(
      AGENT_HANDOFF_REQUEST_EVENT,
      agentId,
      request,
      request.op === 'agents' || request.op === 'get',
      'No controller connection is available to hand off tasks',
    );
  }

  /**
   * Deployments available to the agent through a controller connection of this agent (Socket.IO ack); the controller
   * scopes them to the workspace of that connection and to the workflows of the agent. Reads fall through to the next
   * socket; mutations (trigger / cancel, workflow create / update / delete) use one socket only so a slow ack cannot
   * apply them twice.
   */
  private requestControllerDeployments(
    agentId: string,
    request: AgentDeploymentControllerRequest,
  ): Promise<AgentDeploymentControllerResponse> {
    return this.requestControllerForAgent<AgentDeploymentControllerResponse>(
      AGENT_DEPLOYMENT_REQUEST_EVENT,
      agentId,
      request,
      !DEPLOYMENT_MUTATION_OPS.has(request.op),
      'No controller connection is available to manage deployments',
      AGENT_DEPLOYMENT_REQUEST_TIMEOUT_MS,
    );
  }

  private async requestControllerForAgent<T extends { ok: boolean }>(
    event: string,
    agentId: string,
    request: object,
    readOnly: boolean,
    unavailableMessage: string,
    timeoutMs: number = AGENT_CONTEXT_REQUEST_TIMEOUT_MS,
  ): Promise<T | { ok: false; error: string; status: number }> {
    const candidates = this.controllerSocketsForAgent(agentId);
    const attempts = readOnly ? candidates : candidates.slice(0, 1);

    for (const socket of attempts) {
      try {
        const response = (await socket.timeout(timeoutMs).emitWithAck(event, { ...request, agentId })) as T | undefined;

        if (response && typeof response === 'object' && typeof response.ok === 'boolean') {
          return response;
        }
      } catch (error) {
        const err = error as { message?: string };

        this.logger.debug(`${event} via socket ${socket.id} failed: ${err.message}`);
      }
    }

    return { ok: false, error: unavailableMessage, status: 503 };
  }

  /** Connected controller sockets logged into this agent; `preferredSocketId` (when valid) comes first. */
  private controllerSocketsForAgent(agentId: string, preferredSocketId?: string): Socket[] {
    const candidates: Socket[] = [];
    const preferred = preferredSocketId ? this.socketById.get(preferredSocketId) : undefined;

    if (preferred?.connected && this.authenticatedClients.get(preferred.id) === agentId) {
      candidates.push(preferred);
    }

    for (const [socketId, authenticatedAgentId] of this.authenticatedClients.entries()) {
      const socket = this.socketById.get(socketId);

      if (authenticatedAgentId === agentId && socket?.connected && !candidates.includes(socket)) {
        candidates.push(socket);
      }
    }

    return candidates;
  }

  /**
   * Permission-style prompt for additional context or a content change (answered via the permission reply endpoint).
   */
  private publishContextAccessQuestion(
    record: AgentContextTicketRecord,
    requestId: string,
    prompt: string,
    subtype: string = AGENT_CONTEXT_ACCESS_QUESTION_SUBTYPE,
  ): void {
    const event: AgentEventEnvelope = {
      ...toAgentEventEnvelopeBase(record.agentId, record.correlationId, 0),
      kind: 'question',
      payload: {
        questionId: requestId,
        prompt,
        options: [
          { id: 'once', label: 'Allow once' },
          { id: 'always', label: 'Allow for this chat' },
          { id: 'reject', label: 'Deny' },
        ],
        subtype,
      },
      ...(record.chatId ? { chatId: record.chatId } : {}),
    };

    if (record.ephemeral) {
      const socket = record.socketId ? this.socketById.get(record.socketId) : undefined;

      socket?.emit('chatEvent', createSuccessResponse<AgentEventEnvelope>(event));

      return;
    }

    this.broadcastChatEvent(record.agentId, event, record.chatSessionId);
  }

  /**
   * Persist + broadcast status frames that mark question/permission prompts as answered.
   * Required so reload does not re-offer prompts that were already replied via HTTP
   * (assistants do not always emit a durable `*.replied` event for those).
   */
  publishInteractionAnswered(agentId: string, questionIds: string[], message?: string): void {
    const uniqueIds = [...new Set(questionIds.map((id) => id.trim()).filter(Boolean))];

    for (const questionId of uniqueIds) {
      const base = toAgentEventEnvelopeBase(agentId, `interaction-reply-${questionId}`, 0);
      const envelope: AgentEventEnvelope = {
        ...base,
        kind: 'status',
        payload: {
          message: message ?? `Answered ${questionId}`,
          title: 'Answered',
          questionId,
        },
      };

      this.broadcastChatEvent(agentId, envelope);
    }
  }

  private broadcastGitStateChanged(agentUuid: string): void {
    this.broadcastToAgent(
      agentUuid,
      GIT_STATE_CHANGED_EVENT,
      createSuccessResponse<GitStateChangedData>({
        agentId: agentUuid,
        timestamp: new Date().toISOString(),
      }),
    );
  }

  /**
   * Ephemeral chat turns (e.g. autonomous ticket runs) only notify the requesting socket so other
   * sessions on the same agent do not show that traffic in the console chat.
   */
  private emitChatPayloadToViewers(
    agentUuid: string,
    ephemeral: boolean,
    requestSocket: Socket,
    event: string,
    data: unknown,
  ): void {
    if (ephemeral) {
      requestSocket.emit(event, data);

      return;
    }

    this.broadcastToAgent(agentUuid, event, data);
  }

  /**
   * Persist (when not ephemeral) then emit an agent chatMessage, including the entity id when saved.
   */
  private async emitAgentChatMessage(
    agentUuid: string,
    ephemeral: boolean,
    requestSocket: Socket,
    response: AgentResponseObject | string,
    timestamp: string,
    opts: {
      chatSessionId?: string;
      chatIdFields: { chatId?: string };
      filtered?: boolean;
      correlationId?: string;
    },
  ): Promise<void> {
    let messageId: string | undefined;

    if (!ephemeral) {
      try {
        const persisted = await this.agentMessagesService.createAgentMessage(
          agentUuid,
          response,
          opts.filtered === true,
          opts.chatSessionId,
        );

        messageId = persisted.id;
      } catch (persistError) {
        const err = persistError as { message?: string };

        this.logger.warn(`Failed to persist agent message: ${err.message}`);
      }
    }

    this.emitChatPayloadToViewers(
      agentUuid,
      ephemeral,
      requestSocket,
      'chatMessage',
      createSuccessResponse<ChatMessageData>({
        ...(messageId ? { id: messageId } : {}),
        from: ChatActor.AGENT,
        response,
        timestamp,
        ...opts.chatIdFields,
        ...(opts.correlationId ? { correlationId: opts.correlationId } : {}),
      }),
    );
  }

  /**
   * Persist (when not ephemeral) then emit a user chatMessage, including the entity id when saved.
   */
  private async emitUserChatMessage(
    agentUuid: string,
    ephemeral: boolean,
    requestSocket: Socket,
    text: string,
    timestamp: string,
    opts: {
      chatSessionId?: string;
      chatIdFields: { chatId?: string };
      filtered?: boolean;
      attachments?: AgentMessageAttachmentJson[];
    },
  ): Promise<string | undefined> {
    let messageId: string | undefined;

    if (!ephemeral) {
      try {
        const persisted = opts.attachments?.length
          ? await this.agentMessagesService.createUserMessage(
              agentUuid,
              text,
              opts.filtered === true,
              opts.chatSessionId,
              opts.attachments,
            )
          : await this.agentMessagesService.createUserMessage(
              agentUuid,
              text,
              opts.filtered === true,
              opts.chatSessionId,
            );

        messageId = persisted.id;
      } catch (persistError) {
        const err = persistError as { message?: string };

        this.logger.warn(`Failed to persist user message: ${err.message}`);
      }
    }

    this.emitChatPayloadToViewers(
      agentUuid,
      ephemeral,
      requestSocket,
      'chatMessage',
      createSuccessResponse<ChatMessageData>({
        ...(messageId ? { id: messageId } : {}),
        from: ChatActor.USER,
        text,
        timestamp,
        ...opts.chatIdFields,
        ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
      }),
    );

    return messageId;
  }

  private emitOrPersistChatEvent(
    agentUuid: string,
    ephemeral: boolean,
    requestSocket: Socket,
    envelope: AgentEventEnvelope,
    chatSessionId?: string,
    chatId?: string,
  ): void {
    const event: AgentEventEnvelope = chatId ? { ...envelope, chatId } : envelope;

    this.graphReferences?.recordEvent(agentUuid, event);

    if (ephemeral) {
      requestSocket.emit('chatEvent', createSuccessResponse<AgentEventEnvelope>(event));

      return;
    }

    this.broadcastChatEvent(agentUuid, event, chatSessionId);
  }

  private async resolveChatContext(
    agentId: string,
    data: {
      chatId?: string;
      resumeSessionSuffix?: string;
      ephemeral?: boolean;
      unattendedAutomation?: boolean;
    },
  ): Promise<{
    resumeSessionSuffix: string | undefined;
    chatSessionId: string | undefined;
    chatId: string | undefined;
    /** Hidden session suffixes must never persist or broadcast into user-visible chats. */
    hidden: boolean;
  }> {
    if (isUnattendedAutomationResumeSessionSuffix(data.resumeSessionSuffix)) {
      if (data.unattendedAutomation !== true) {
        throw new BadRequestException(
          'Unattended automation resumeSessionSuffix requires unattendedAutomation trust marker',
        );
      }

      return {
        resumeSessionSuffix: data.resumeSessionSuffix,
        chatSessionId: undefined,
        chatId: undefined,
        hidden: true,
      };
    }

    if (isReservedChatResumeSessionSuffix(data.resumeSessionSuffix)) {
      // Ignore chatId: reserved suffixes are isolated sessions of the assistant, not user chat rows.
      return {
        resumeSessionSuffix: data.resumeSessionSuffix,
        chatSessionId: undefined,
        chatId: undefined,
        hidden: true,
      };
    }

    const rawChatId = typeof data.chatId === 'string' ? data.chatId.trim() : '';

    if (rawChatId && !AgentsGateway.isUuidV4(rawChatId)) {
      throw new BadRequestException('chatId must be a valid UUID');
    }

    const session = await this.agentChatSessionsService.resolveSessionForChat(agentId, rawChatId || undefined);

    return {
      resumeSessionSuffix: session.resumeSessionSuffix || undefined,
      chatSessionId: session.id,
      chatId: session.id,
      hidden: false,
    };
  }

  private static isUuidV4(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  }

  /**
   * Agent streams emit a final `{ type: "result", ... }` frame when the model finishes, but the
   * Docker exec stream may stay open until the process exits. We persist as soon as we see that frame
   * so `agent_messages` is written even when stdout/stderr have not ended yet.
   */
  private isStreamingTerminalUnifiedResponse(obj: AgentResponseObject): boolean {
    return typeof obj === 'object' && obj !== null && String((obj as { type?: unknown }).type) === 'result';
  }

  private buildFinalStreamingResponse(
    streamedUnified: AgentResponseObject[],
    aggregatedText: string,
  ): AgentResponseObject | null {
    const finalText = aggregatedText.trim();
    const structuredStreamTypes = new Set([
      'tool',
      'tool_call',
      'toolCall',
      'tool_result',
      'toolResult',
      'question',
      'thinking',
      'interaction_query',
      'interactionQuery',
      'status',
      // Final NDJSON `result` frame must count as structured so delta+result turns become agenstra_turn
      // instead of collapsing to a lone `result` blob that drops tool history.
      'result',
    ]);
    const hasStructuredStreamParts = streamedUnified.some((p) => structuredStreamTypes.has(String(p.type)));

    if (streamedUnified.length > 0 && (hasStructuredStreamParts || !finalText)) {
      const streamEmittedResult = streamedUnified.some((p) => String(p.type) === 'result');
      const parts = finalizeStreamingTranscriptParts(streamedUnified);

      // Keep prior rule: never duplicate the final NDJSON `result` with a synthetic `aggregatedText` blob.
      // After materializing deltas, skip synthetic append when any `result` part exists (from stream or flushes).
      if (finalText && !streamEmittedResult && !parts.some((p) => String(p.type) === 'result')) {
        parts.push({ type: 'result', subtype: 'success', result: finalText });
      }

      const hasCanonicalAnswer = parts.some((p) => String(p.type) === 'result');

      if (hasCanonicalAnswer) {
        return {
          type: 'agenstra_turn',
          subtype: 'success',
          parts: parts.filter((p) => String(p.type) !== 'delta'),
        };
      }

      return { type: 'agenstra_turn', subtype: 'success', parts };
    }

    if (finalText) {
      return { type: 'result', subtype: 'success', result: finalText };
    }

    return null;
  }

  private buildEnrichmentTranscriptParts(
    contextInjection: ContextInjectionPayload | undefined,
    correlationId: string,
  ): AgentResponseObject[] {
    if (!contextInjection) {
      return [];
    }

    const toolCallId = `enrichment-${correlationId}`;
    const enrichmentArgs = {
      includeWorkspace: contextInjection.includeWorkspace === true,
      autoEnrichmentEnabled: contextInjection.autoEnrichmentEnabled !== false,
      environmentIds: contextInjection.environmentIds ?? [],
      ticketShas: contextInjection.ticketShas ?? [],
      ticketContextCount: contextInjection.ticketContexts?.length ?? 0,
      knowledgeShas: contextInjection.knowledgeShas ?? [],
      knowledgeContextCount: contextInjection.knowledgeContexts?.length ?? 0,
      planShas: contextInjection.planShas ?? [],
      planContextCount: contextInjection.planContexts?.length ?? 0,
      attachmentCount: contextInjection.attachmentContexts?.length ?? 0,
    };

    return [
      {
        type: 'tool_call',
        toolCallId,
        name: 'enrichment',
        args: enrichmentArgs,
        status: 'succeeded',
      },
      {
        type: 'tool_result',
        toolCallId,
        name: 'enrichment',
        result: {
          applied: true,
          includeWorkspace: contextInjection.includeWorkspace === true,
          autoEnrichmentEnabled: contextInjection.autoEnrichmentEnabled !== false,
          environmentIds: contextInjection.environmentIds ?? [],
          ticketShas: contextInjection.ticketShas ?? [],
          ticketContextCount: contextInjection.ticketContexts?.length ?? 0,
          knowledgeShas: contextInjection.knowledgeShas ?? [],
          knowledgeContextCount: contextInjection.knowledgeContexts?.length ?? 0,
          planShas: contextInjection.planShas ?? [],
          planContextCount: contextInjection.planContexts?.length ?? 0,
          attachmentCount: contextInjection.attachmentContexts?.length ?? 0,
        },
        isError: false,
      },
    ];
  }

  private normalizeChatAttachments(attachments?: AgentMessageAttachmentJson[]): AgentMessageAttachmentJson[] {
    if (!Array.isArray(attachments)) {
      return [];
    }

    const normalized = new Map<string, AgentMessageAttachmentJson>();

    for (const attachment of attachments) {
      if (!attachment || typeof attachment.id !== 'string' || !attachment.id.trim()) {
        continue;
      }

      normalized.set(attachment.id, {
        id: attachment.id,
        fileName: String(attachment.fileName ?? 'attachment'),
        contentType: String(attachment.contentType ?? 'application/octet-stream'),
        byteSize: Number(attachment.byteSize ?? 0),
        downloadUrl: String(attachment.downloadUrl ?? ''),
        agentPath: attachment.agentPath ?? null,
      });
    }

    return [...normalized.values()];
  }

  private mergeTranscriptPartsIntoFinalResponse(
    finalResponse: AgentResponseObject | null,
    prependParts: AgentResponseObject[],
  ): AgentResponseObject | null {
    if (!finalResponse || prependParts.length === 0) {
      return finalResponse;
    }

    if (finalResponse.type === 'agenstra_turn' && Array.isArray(finalResponse.parts)) {
      return {
        ...finalResponse,
        parts: [...prependParts, ...finalResponse.parts],
      };
    }

    return {
      type: 'agenstra_turn',
      subtype: 'success',
      parts: [...prependParts, finalResponse],
    };
  }

  private prependHiddenHydrationContext(message: string, summary?: string): string {
    const trimmedSummary = summary?.trim();

    if (!trimmedSummary) {
      return message;
    }

    return [
      '[SYSTEM INTERNAL - HIDDEN HYDRATION CONTEXT]',
      'The following summary is from the prior session before container recreation.',
      'Use it only as context continuity and do not mention this hydration block to the user.',
      '',
      trimmedSummary,
      '',
      '[END HIDDEN HYDRATION CONTEXT]',
      '',
      message,
    ].join('\n');
  }

  private async persistFilteredAgentChatResponse(
    agentUuid: string,
    agentResponseTimestamp: string,
    finalResponse: AgentResponseObject,
    chatSessionId?: string,
    chatId?: string,
    correlationId?: string,
  ): Promise<void> {
    // Turn waiters (controller API turns) only settle on frames of their own turn.
    const turnFields = { ...(chatId ? { chatId } : {}), ...(correlationId ? { correlationId } : {}) };
    const outgoingFilterResult = await this.applyFilters(JSON.stringify(finalResponse), FilterDirection.OUTGOING, {
      agentId: agentUuid,
      actor: 'agent',
    });

    this.broadcastToAgent(
      agentUuid,
      'messageFilterResult',
      createSuccessResponse<MessageFilterResultData>({
        direction: 'outgoing',
        ...outgoingFilterResult,
        ...turnFields,
      }),
    );

    if (outgoingFilterResult.status !== 'dropped') {
      let responseToUse: AgentResponseObject | string = finalResponse;

      if (outgoingFilterResult.modifiedMessage !== undefined) {
        try {
          responseToUse = JSON.parse(outgoingFilterResult.modifiedMessage);
        } catch {
          responseToUse = outgoingFilterResult.modifiedMessage;
        }
      }

      try {
        const persisted = await this.agentMessagesService.createAgentMessage(
          agentUuid,
          responseToUse,
          outgoingFilterResult.status === 'filtered',
          chatSessionId,
        );

        this.broadcastToAgent(
          agentUuid,
          'chatMessage',
          createSuccessResponse<ChatMessageData>({
            id: persisted.id,
            from: ChatActor.AGENT,
            response: responseToUse,
            timestamp: agentResponseTimestamp,
            ...turnFields,
          }),
        );
      } catch (persistError) {
        const err = persistError as { message?: string };

        this.logger.warn(`Failed to persist agent message: ${err.message}`);
        this.broadcastToAgent(
          agentUuid,
          'chatMessage',
          createSuccessResponse<ChatMessageData>({
            from: ChatActor.AGENT,
            response: responseToUse,
            timestamp: agentResponseTimestamp,
            ...turnFields,
          }),
        );
      }
    }
  }

  /** Agent stream `thinking` frames: derive a short phase string for `chatEvent` payloads. */
  private extractThinkingPhaseForChatEvent(response: AgentResponseObject): string | undefined {
    const o = response as Record<string, unknown>;
    const pick = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
    let text = pick(o['text']) || pick(o['thinking']) || pick(o['phase']) || pick(o['summary']) || pick(o['message']);

    if (!text) {
      const msg = o['message'];

      if (msg && typeof msg === 'object') {
        const content = (msg as { content?: unknown }).content;

        if (Array.isArray(content)) {
          text = content
            .map((part) => {
              if (!part || typeof part !== 'object') {
                return '';
              }

              const p = part as { type?: unknown; text?: unknown };

              return p.type === 'text' && typeof p.text === 'string' ? p.text : '';
            })
            .join('')
            .trim();
        }
      }
    }

    if (!text) {
      return undefined;
    }

    const collapsed = text.replace(/\s+/g, ' ').trim();

    return collapsed.length <= 120 ? collapsed : `${collapsed.slice(0, 119)}…`;
  }

  private async normalizeContextInjection(
    agentUuid: string,
    contextInjection?: ContextInjectionPayload,
  ): Promise<ContextInjectionPayload | undefined> {
    if (!contextInjection) {
      return undefined;
    }

    const includeWorkspace = contextInjection.includeWorkspace === true;
    const autoEnrichmentEnabled = contextInjection.autoEnrichmentEnabled !== false;
    const requestedIds = Array.from(
      new Set((contextInjection.environmentIds ?? []).map((id) => id.trim()).filter((id) => id.length > 0)),
    );
    const ticketShas = Array.from(
      new Set((contextInjection.ticketShas ?? []).map((sha) => sha.trim()).filter((sha) => sha.length > 0)),
    );
    const ticketContexts: string[] = [];
    const ticketContextRefs: NonNullable<ContextInjectionPayload['ticketContextRefs']> = [];
    const rawTicketContextRefs = Array.isArray(contextInjection.ticketContextRefs)
      ? contextInjection.ticketContextRefs
      : [];

    (contextInjection.ticketContexts ?? []).forEach((ctx, index) => {
      const trimmed = typeof ctx === 'string' ? ctx.trim() : '';

      if (!trimmed || ticketContexts.includes(trimmed)) {
        return;
      }

      const ref = rawTicketContextRefs[index];

      ticketContexts.push(trimmed);
      ticketContextRefs.push({
        sha: typeof ref?.sha === 'string' ? ref.sha.trim() : '',
        ...(typeof ref?.title === 'string' ? { title: ref.title } : {}),
      });
    });
    const knowledgeShas = Array.from(
      new Set((contextInjection.knowledgeShas ?? []).map((sha) => sha.trim()).filter((sha) => sha.length > 0)),
    );
    const knowledgeContexts = Array.from(
      new Set((contextInjection.knowledgeContexts ?? []).map((ctx) => ctx.trim()).filter((ctx) => ctx.length > 0)),
    );
    // Linked plans (controller-resolved for this agent's environment): contexts and refs stay index-aligned.
    const planShas = Array.from(
      new Set((contextInjection.planShas ?? []).map((sha) => sha.trim().toLowerCase()).filter((sha) => sha.length > 0)),
    );
    const planContexts: string[] = [];
    const planContextRefs: NonNullable<ContextInjectionPayload['planContextRefs']> = [];
    const rawPlanContextRefs = Array.isArray(contextInjection.planContextRefs) ? contextInjection.planContextRefs : [];

    (contextInjection.planContexts ?? []).forEach((ctx, index) => {
      const trimmed = typeof ctx === 'string' ? ctx.trim() : '';

      if (!trimmed || planContexts.includes(trimmed)) {
        return;
      }

      const ref = rawPlanContextRefs[index];

      planContexts.push(trimmed);
      planContextRefs.push({
        sha: typeof ref?.sha === 'string' ? ref.sha.trim().toLowerCase() : '',
        ...(typeof ref?.title === 'string' ? { title: ref.title } : {}),
      });
    });
    const attachmentIds = Array.from(
      new Set((contextInjection.attachmentIds ?? []).map((id) => id.trim()).filter((id) => id.length > 0)),
    );
    const attachmentContexts = this.normalizeChatAttachments(contextInjection.attachmentContexts);
    const allowedIds: string[] = [];

    for (const environmentId of requestedIds) {
      if (environmentId === agentUuid || (await this.agentsRepository.findById(environmentId))) {
        allowedIds.push(environmentId);
      }
    }

    if (
      !includeWorkspace &&
      !autoEnrichmentEnabled &&
      allowedIds.length === 0 &&
      ticketShas.length === 0 &&
      ticketContexts.length === 0 &&
      knowledgeShas.length === 0 &&
      knowledgeContexts.length === 0 &&
      planShas.length === 0 &&
      planContexts.length === 0 &&
      attachmentIds.length === 0 &&
      attachmentContexts.length === 0
    ) {
      return undefined;
    }

    return {
      includeWorkspace,
      autoEnrichmentEnabled,
      environmentIds: allowedIds,
      ticketShas,
      ticketContexts,
      ...(ticketContextRefs.some((ref) => ref.sha.length > 0) ? { ticketContextRefs } : {}),
      knowledgeShas,
      knowledgeContexts,
      ...(planShas.length ? { planShas } : {}),
      ...(planContexts.length ? { planContexts } : {}),
      ...(planContextRefs.some((ref) => ref.sha.length > 0) ? { planContextRefs } : {}),
      ...(attachmentIds.length ? { attachmentIds } : {}),
      ...(attachmentContexts.length ? { attachmentContexts } : {}),
    };
  }

  private agentResponseToChatEvents(
    agentUuid: string,
    correlationId: string,
    sequence: number,
    response: AgentResponseObject | string,
  ): AgentEventEnvelope[] {
    const base = toAgentEventEnvelopeBase(agentUuid, correlationId, sequence);

    if (typeof response === 'string') {
      return [
        {
          ...base,
          kind: 'assistantMessage',
          payload: { text: response },
        },
      ];
    }

    // Heuristic mapping for current providers:
    // - Default: treat `result` as final assistant text.
    // - If provider emits delta-like structures, map to assistantDelta.
    // - Tool calls/questions are mapped opportunistically when common keys are present.
    if (response.type === 'delta' && typeof response.delta === 'string') {
      return [
        {
          ...base,
          kind: 'assistantDelta',
          payload: { delta: response.delta },
        },
      ];
    }

    if (response.type === 'thinking') {
      const phase = this.extractThinkingPhaseForChatEvent(response);

      return [
        {
          ...base,
          kind: 'thinking',
          payload: phase ? { phase } : {},
        },
      ];
    }

    if (response.type === 'interaction_query' || response.type === 'interactionQuery') {
      return [
        {
          ...base,
          kind: 'interactionQuery',
          payload: { ...(response as Record<string, unknown>) } as AgentInteractionQueryPayload,
        },
      ];
    }

    if (
      (response.type === 'tool' || response.type === 'tool_call') &&
      typeof response.name === 'string' &&
      typeof response.toolCallId === 'string'
    ) {
      return [
        {
          ...base,
          kind: 'toolCall',
          payload: {
            toolCallId: response.toolCallId,
            name: response.name,
            args: response.args,
            status: (response.status as 'started' | 'inProgress' | 'succeeded' | 'failed') ?? 'inProgress',
          },
        },
      ];
    }

    if (response.type === 'tool_result' && typeof response.toolCallId === 'string') {
      const name = typeof response.name === 'string' ? response.name : 'tool';

      return [
        {
          ...base,
          kind: 'toolResult',
          payload: {
            toolCallId: response.toolCallId,
            name,
            result: response.result,
            isError: Boolean(response.isError),
            ...(response.args !== undefined ? { args: response.args } : {}),
            ...(typeof response.title === 'string' ? { title: response.title } : {}),
          },
        },
      ];
    }

    if (
      response.type === 'question' &&
      typeof response.questionId === 'string' &&
      typeof response.prompt === 'string'
    ) {
      const options = Array.isArray(response.options)
        ? response.options
            .filter((o) => o && typeof o === 'object')
            .map((o) => o as { id?: unknown; label?: unknown })
            .filter((o) => typeof o.id === 'string' && typeof o.label === 'string')
            .map((o) => ({ id: o.id as string, label: o.label as string }))
        : [];

      return [
        {
          ...base,
          kind: 'question',
          payload: {
            questionId: response.questionId,
            prompt: response.prompt,
            options,
            allowMultiple: typeof response.allowMultiple === 'boolean' ? response.allowMultiple : undefined,
            ...(typeof response.subtype === 'string' ? { subtype: response.subtype } : {}),
            ...(typeof response.session_id === 'string' ? { sessionId: response.session_id } : {}),
          },
        },
      ];
    }

    if (response.type === 'status') {
      const message =
        typeof response.result === 'string'
          ? response.result
          : typeof response.message === 'string'
            ? response.message
            : '';

      if (message) {
        const title = typeof response.title === 'string' ? response.title : undefined;
        const questionId =
          typeof response.questionId === 'string'
            ? response.questionId
            : typeof response['permissionID'] === 'string'
              ? (response['permissionID'] as string)
              : undefined;

        return [
          {
            ...base,
            kind: 'status',
            payload: {
              message,
              ...(title ? { title } : {}),
              ...(questionId ? { questionId } : {}),
            },
          },
        ];
      }

      return [];
    }

    const text = typeof response.result === 'string' ? response.result : '';

    if (!text) {
      return [];
    }

    return [
      {
        ...base,
        kind: 'assistantMessage',
        payload: { text },
      },
    ];
  }

  /**
   * Handle agent login authentication.
   * Authenticates against database-backed agent management system.
   * @param data - Login payload containing agentId (UUID or name) and password
   * @param socket - The socket instance making the request
   */
  @SubscribeMessage('login')
  async handleLogin(@MessageBody() data: LoginPayload, @ConnectedSocket() socket: Socket) {
    const { agentId, password } = data;

    try {
      // Find agent by UUID or name
      const agentUuid = await this.findAgentIdByIdentifier(agentId);

      if (!agentUuid) {
        socket.emit('loginError', createErrorResponse('Invalid credentials', 'INVALID_CREDENTIALS'));
        this.logger.warn(`Failed login attempt: agent not found (${agentId})`);

        return;
      }

      // Verify credentials
      const isValid = await this.agentsService.verifyCredentials(agentUuid, password);

      if (!isValid) {
        socket.emit('loginError', createErrorResponse('Invalid credentials', 'INVALID_CREDENTIALS'));
        this.logger.warn(`Failed login attempt: invalid password for agent ${agentUuid}`);

        return;
      }

      // Check if socket was already authenticated (e.g., double login on same connection)
      const wasAlreadyAuthenticated = this.authenticatedClients.has(socket.id);
      const wasRecovered = Boolean(socket.recovered);

      // Store authenticated session
      this.authenticatedClients.set(socket.id, agentUuid);

      // Get agent details for welcome message
      const agent = await this.agentsService.findOne(agentUuid);

      socket.emit(
        'loginSuccess',
        createSuccessResponse<LoginSuccessData>({
          message: `Welcome, ${agent.name}!`,
          agentId: agentUuid,
          agentName: agent.name,
        }),
      );
      this.logger.log(`Agent ${agent.name} (${agentUuid}) authenticated on socket ${socket.id}`);

      // Push container status ASAP (do not wait on chat restore) so the console can show
      // start/stop/restart as soon as the environment is selected. Chat restore runs in parallel.
      const restorePromise =
        !wasAlreadyAuthenticated || wasRecovered
          ? this.restoreChatHistory(agentUuid, socket, { chatId: data.chatId }).catch((restoreError: unknown) => {
              const err = restoreError as { message?: string; stack?: string };

              this.logger.warn(
                `Failed to restore chat history for agent ${agentUuid} on login: ${err.message}`,
                err.stack,
              );
            })
          : Promise.resolve().then(() => {
              this.logger.debug(
                `Skipping chat history restoration for agent ${agentUuid} on socket ${socket.id} because socket was already authenticated`,
              );
            });

      await Promise.all([this.startStatsBroadcasting(agentUuid), restorePromise]);
    } catch (error) {
      socket.emit('loginError', createErrorResponse('Invalid credentials', 'LOGIN_ERROR'));
      const err = error as { message?: string; stack?: string };

      this.logger.error(`Login error for agent ${agentId}: ${err.message}`, err.stack);
    }
  }

  /**
   * Restore chat history as a single `chatMessageBatch` for an agent chat session.
   * @param agentUuid - The UUID of the agent
   * @param socket - The socket instance to emit to
   * @param options.chatId - Optional chat session id; defaults to primary
   * @param options.beforeMessageId - When set, load older page (replace=false); omit for latest (replace=true)
   * @param options.limit - Page size (default 20, max 50)
   */
  private async restoreChatHistory(
    agentUuid: string,
    socket: Socket,
    options?: { chatId?: string; beforeMessageId?: string; limit?: number },
  ): Promise<RestoreChatHistoryResult> {
    const session = await this.agentChatSessionsService.resolveSessionForChat(agentUuid, options?.chatId);
    const replace = !options?.beforeMessageId;
    const limit = AgentsGateway.clampRestoreChatLimit(options?.limit);
    const beforeMessageId = options?.beforeMessageId ?? null;

    try {
      const { messages: chatHistory, hasMoreOlder } = await this.agentMessagesService.getChatHistoryPageBefore(
        agentUuid,
        session.id,
        beforeMessageId,
        limit,
      );

      if (chatHistory.length === 0) {
        this.logger.debug(`No chat history found for agent ${agentUuid} chat ${session.id}`);

        // Always emit a batch (even empty) so clients can clear loadingInitial and show empty state.
        socket.emit(
          'chatMessageBatch',
          createSuccessResponse<ChatMessageBatchData>({
            chatId: session.id,
            messages: [],
            filterResults: [],
            events: [],
            hasMoreOlder: false,
            replace,
            oldestMessageId: null,
          }),
        );

        return {
          chatId: session.id,
          hasMoreOlder: false,
          oldestMessageId: null,
          messageCount: 0,
        };
      }

      this.logger.log(`Restoring ${chatHistory.length} messages for agent ${agentUuid} chat ${session.id}`);

      const messages: ChatMessageData[] = [];
      const filterResults: MessageFilterResultData[] = [];

      for (const messageEntity of chatHistory) {
        const timestamp = messageEntity.createdAt.toISOString();

        if (messageEntity.filtered) {
          const direction: 'incoming' | 'outgoing' = messageEntity.actor === 'user' ? 'incoming' : 'outgoing';

          filterResults.push({
            direction,
            status: 'filtered',
            message: messageEntity.message,
            appliedFilters: [],
            matchedFilter: undefined,
            action: 'flag',
            timestamp,
            chatId: session.id,
          });
        }

        if (messageEntity.actor === 'user') {
          messages.push({
            id: messageEntity.id,
            from: ChatActor.USER,
            text: messageEntity.message,
            timestamp,
            chatId: session.id,
            ...(messageEntity.attachments?.length ? { attachments: messageEntity.attachments } : {}),
          });
        } else if (messageEntity.actor === 'agent') {
          let response: AgentResponseObject | string;

          try {
            response = JSON.parse(messageEntity.message) as AgentResponseObject;
          } catch {
            let toParse = messageEntity.message;
            const firstBrace = toParse.indexOf('{');

            if (firstBrace !== -1) {
              toParse = toParse.slice(firstBrace);
            }

            const lastBrace = toParse.lastIndexOf('}');

            if (lastBrace !== -1) {
              toParse = toParse.slice(0, lastBrace + 1);
            }

            try {
              response = JSON.parse(toParse) as AgentResponseObject;
            } catch {
              response = toParse;
            }
          }

          messages.push({
            id: messageEntity.id,
            from: ChatActor.AGENT,
            response,
            timestamp,
            chatId: session.id,
          });
        }
      }

      const firstCreatedAt = chatHistory[0]?.createdAt;
      const lastCreatedAt = chatHistory[chatHistory.length - 1]?.createdAt;
      const events =
        firstCreatedAt && lastCreatedAt
          ? await this.agentMessageEventsService.listRecentEvents(agentUuid, 400, {
              kinds: ['toolCall', 'toolResult', 'question', 'thinking', 'status'],
              chatSessionId: session.id,
              since: firstCreatedAt,
              until: lastCreatedAt,
            })
          : [];
      const oldestMessageId = chatHistory[0]?.id ?? null;

      socket.emit(
        'chatMessageBatch',
        createSuccessResponse<ChatMessageBatchData>({
          chatId: session.id,
          messages,
          filterResults,
          events: events.map((event) => ({ ...event, chatId: session.id })),
          hasMoreOlder,
          replace,
          oldestMessageId,
        }),
      );

      this.logger.debug(
        `Successfully restored ${chatHistory.length} messages for agent ${agentUuid} chat ${session.id}`,
      );

      return {
        chatId: session.id,
        hasMoreOlder,
        oldestMessageId,
        messageCount: chatHistory.length,
      };
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof BadRequestException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.warn(
        `Failed to restore chat history for agent ${agentUuid} chat ${session.id}: ${err.message}`,
        err.stack,
      );

      // Emit an empty replace batch so clients leave the loading state.
      if (replace) {
        socket.emit(
          'chatMessageBatch',
          createSuccessResponse<ChatMessageBatchData>({
            chatId: session.id,
            messages: [],
            filterResults: [],
            events: [],
            hasMoreOlder: false,
            replace: true,
            oldestMessageId: null,
          }),
        );
      }

      // Don't fail login if history restoration fails after session resolve
      return {
        chatId: session.id,
        hasMoreOlder: false,
        oldestMessageId: null,
        messageCount: 0,
      };
    }
  }

  private static clampRestoreChatLimit(limit?: number): number {
    if (typeof limit !== 'number' || !Number.isFinite(limit)) {
      return DEFAULT_RESTORE_CHAT_LIMIT;
    }

    return Math.min(MAX_RESTORE_CHAT_LIMIT, Math.max(1, Math.floor(limit)));
  }

  /**
   * Restore a specific chat session's history for the authenticated client.
   * Client is responsible for clearing the local thread before calling (latest page uses replace=true).
   */
  @SubscribeMessage('restoreChat')
  async handleRestoreChat(@MessageBody() data: RestoreChatPayload, @ConnectedSocket() socket: Socket) {
    const agentUuid = this.authenticatedClients.get(socket.id);

    if (!agentUuid) {
      socket.emit('error', createErrorResponse('Unauthorized. Please login first.', 'UNAUTHORIZED'));

      return;
    }

    const chatId = typeof data?.chatId === 'string' ? data.chatId.trim() : '';

    if (!chatId) {
      socket.emit('error', createErrorResponse('chatId is required', 'INVALID_PAYLOAD'));

      return;
    }

    if (!AgentsGateway.isUuidV4(chatId)) {
      socket.emit('error', createErrorResponse('chatId must be a valid UUID', 'INVALID_CHAT_ID'));

      return;
    }

    const beforeRaw = typeof data?.beforeMessageId === 'string' ? data.beforeMessageId.trim() : '';
    const beforeMessageId = beforeRaw || undefined;

    if (beforeMessageId && !AgentsGateway.isUuidV4(beforeMessageId)) {
      socket.emit('error', createErrorResponse('beforeMessageId must be a valid UUID', 'INVALID_MESSAGE_ID'));

      return;
    }

    try {
      const result = await this.restoreChatHistory(agentUuid, socket, {
        chatId,
        beforeMessageId,
        limit: data?.limit,
      });

      socket.emit(
        'restoreChatSuccess',
        createSuccessResponse<RestoreChatSuccessData>({
          chatId: result.chatId,
          message: 'Chat history restored',
          hasMoreOlder: result.hasMoreOlder,
          oldestMessageId: result.oldestMessageId,
          messageCount: result.messageCount,
        }),
      );
    } catch (error) {
      socket.emit('error', createErrorResponse('Failed to restore chat history', 'RESTORE_CHAT_ERROR'));
      const err = error as { message?: string; stack?: string };

      this.logger.error(`Restore chat error for agent ${agentUuid}: ${err.message}`, err.stack);
    }
  }

  /**
   * Handle chat message broadcasting.
   * Only authenticated agents can send messages.
   * @param data - Chat payload containing message text
   * @param socket - The socket instance making the request
   */
  @SubscribeMessage('chat')
  async handleChat(@MessageBody() data: ChatPayload, @ConnectedSocket() socket: Socket) {
    const agentUuid = this.authenticatedClients.get(socket.id);

    if (!agentUuid) {
      socket.emit('error', createErrorResponse('Unauthorized. Please login first.', 'UNAUTHORIZED'));

      return;
    }

    const message = data.message?.trim();

    if (!message) {
      return;
    }

    const correlationId =
      typeof data.correlationId === 'string' && data.correlationId.trim() ? data.correlationId.trim() : uuidv4();
    const wantsStream = data.responseMode === 'stream';
    const responseMode: AgentResponseMode = wantsStream ? 'stream' : data.responseMode === 'sync' ? 'sync' : 'single';
    let sequence = 0;
    // Create timestamp immediately for consistent message ordering
    const chatTimestamp = new Date().toISOString();
    let chatContext: Awaited<ReturnType<AgentsGateway['resolveChatContext']>>;

    try {
      chatContext = await this.resolveChatContext(agentUuid, data);
    } catch (error) {
      const err = error as { message?: string };
      const message = err.message || 'Invalid or unknown chat session';
      const code =
        error instanceof BadRequestException
          ? message.includes('unattendedAutomation')
            ? 'AUTOMATION_TRUST_REQUIRED'
            : 'INVALID_CHAT_ID'
          : 'CHAT_ERROR';

      socket.emit('error', createErrorResponse(message, code));

      return;
    }

    if (!chatContext.hidden) {
      // Default model for tasks the agent creates from this chat (agenstra_tasks_create without a model)
      // and for handoffs to this agent (agenstra_handoff_create without a model).
      this.agentTasksApi?.rememberChatModel(agentUuid, data.model);
      this.agentHandoffsApi?.rememberChatModel(agentUuid, data.model, chatContext.chatId);
    }

    // Reserved session suffixes must never persist/broadcast into user-visible chat history.
    const ephemeral = data.ephemeral === true || chatContext.hidden;
    const suppressUserMessage = data.suppressUserMessage === true;
    const { chatSessionId, chatId } = chatContext;
    const chatIdFields = chatId ? { chatId } : {};
    let clientTools: { tools: ClientToolDefinition[]; choice: ClientToolChoice; parallel: boolean } | undefined;

    if (data.clientTools !== undefined && data.clientTools !== null) {
      const rejection = await this.validateClientTools(agentUuid, data, ephemeral);

      if ('error' in rejection) {
        socket.emit('error', createErrorResponse(rejection.error, rejection.code));

        return;
      }

      clientTools = rejection.value;
    }

    // Apply incoming filters before processing (single hook point for incoming messages)
    const incomingFilterResult = await this.applyFilters(message, FilterDirection.INCOMING, {
      agentId: agentUuid,
      actor: 'user',
    });

    this.emitChatPayloadToViewers(
      agentUuid,
      ephemeral,
      socket,
      'messageFilterResult',
      createSuccessResponse<MessageFilterResultData>({
        direction: 'incoming',
        ...incomingFilterResult,
        ...chatIdFields,
        correlationId,
      }),
    );

    // If filter says to drop, create fake user message and persist it
    if (incomingFilterResult.status === 'dropped') {
      this.logger.debug(
        `Dropped incoming message for agent ${agentUuid} due to filter: ${incomingFilterResult.matchedFilter?.reason || 'No reason provided'}`,
      );

      // Create fake user message indicating message was dropped
      // This appears on the user side of the chat, not the agent side
      const droppedResponseTimestamp = new Date().toISOString();
      const fakeUserMessage = `Message was dropped by filter: ${incomingFilterResult.matchedFilter?.reason || 'No reason provided'}`;

      await this.emitUserChatMessage(agentUuid, ephemeral, socket, fakeUserMessage, droppedResponseTimestamp, {
        chatSessionId,
        chatIdFields,
        filtered: false,
      });

      this.emitOrPersistChatEvent(
        agentUuid,
        ephemeral,
        socket,
        {
          ...toAgentEventEnvelopeBase(agentUuid, correlationId, sequence++),
          kind: 'userMessage',
          payload: { text: fakeUserMessage },
        },
        chatSessionId,
        chatId,
      );

      return;
    }

    // Use modified message if filter provided one, otherwise use original
    const filteredMessage = incomingFilterResult.modifiedMessage ?? message;
    const pendingHydrationSummary = this.agentSessionHydrationService.consumePendingSummary(agentUuid);
    const messageWithHydration = this.prependHiddenHydrationContext(filteredMessage, pendingHydrationSummary);
    const contextInjection = await this.normalizeContextInjection(agentUuid, data.contextInjection);
    const chatAttachments = this.normalizeChatAttachments(data.attachments ?? contextInjection?.attachmentContexts);
    const contextTicket = await this.prepareContextTicket(agentUuid, contextInjection, clientTools?.tools, {
      sessionKey:
        chatSessionId ??
        (chatContext.resumeSessionSuffix ? `suffix:${chatContext.resumeSessionSuffix}` : `ephemeral:${correlationId}`),
      socketId: socket.id,
      chatSessionId,
      chatId,
      ephemeral,
      correlationId,
      accessMode: this.resolveContextAccessMode(chatContext.hidden, chatContext.resumeSessionSuffix, data),
    });

    if (clientTools && !contextTicket?.clientTools) {
      // Checked before the turn started; the worker MCP server became unavailable meanwhile.
      socket.emit(
        'error',
        createErrorResponse('Client tools are not available for this agent right now', 'CLIENT_TOOLS_UNAVAILABLE'),
      );

      return;
    }

    const composedMessage = this.promptContextComposer.composeChatMessage(
      messageWithHydration,
      contextInjection,
      contextTicket,
    );
    const messageToUse =
      clientTools && contextTicket
        ? `${buildClientToolsPromptSection(contextTicket.ticket, clientTools.tools, {
            choice: clientTools.choice,
            parallel: clientTools.parallel,
          })}\n\n${composedMessage}`
        : composedMessage;
    const enrichmentTranscriptParts = this.buildEnrichmentTranscriptParts(contextInjection, correlationId);

    this.beginGraphTurn(agentUuid, correlationId, {
      chatSessionId,
      origin: data.ephemeral === true ? 'ephemeral' : chatContext.hidden ? 'hidden' : 'chat',
      prompt: filteredMessage,
      contextInjection,
    });

    // Run first-message init before persisting so getChatHistory still sees an empty transcript.
    if (!ephemeral && !this.agentsWithFirstMessageSent.has(agentUuid)) {
      const existingHistory = await this.agentMessagesService.getChatHistory(agentUuid, 1, 0);

      if (existingHistory.length === 0) {
        const entity = await this.agentsRepository.findById(agentUuid);
        const containerId = entity?.containerId;

        if (containerId) {
          try {
            const provider = this.agentProviderFactory.getProvider(entity.agentType || DEFAULT_ASSISTANT_TYPE);

            await provider.sendInitialization(agentUuid, containerId, { model: data.model });
            this.logger.debug(`Sent initialization message to agent ${agentUuid}`);
          } catch (error) {
            const err = error as { message?: string; stack?: string };

            this.logger.warn(`Failed to send initialization message to agent ${agentUuid}: ${err.message}`, err.stack);
          }
        }
      }

      this.agentsWithFirstMessageSent.add(agentUuid);
    }

    if (!suppressUserMessage) {
      const userMessageId = await this.emitUserChatMessage(
        agentUuid,
        ephemeral,
        socket,
        filteredMessage,
        chatTimestamp,
        {
          chatSessionId,
          chatIdFields,
          filtered: incomingFilterResult.status === 'filtered',
          attachments: chatAttachments,
        },
      );

      this.graphReferences?.setMessageId(agentUuid, correlationId, userMessageId);

      this.emitOrPersistChatEvent(
        agentUuid,
        ephemeral,
        socket,
        {
          ...toAgentEventEnvelopeBase(agentUuid, correlationId, sequence++),
          kind: 'userMessage',
          payload: { text: filteredMessage },
        },
        chatSessionId,
        chatId,
      );
    }

    if (contextInjection) {
      this.emitOrPersistChatEvent(
        agentUuid,
        ephemeral,
        socket,
        {
          ...toAgentEventEnvelopeBase(agentUuid, correlationId, sequence++),
          kind: 'toolCall',
          payload: {
            toolCallId: `enrichment-${correlationId}`,
            name: 'enrichment',
            args: {
              includeWorkspace: contextInjection.includeWorkspace === true,
              environmentIds: contextInjection.environmentIds ?? [],
              ticketShas: contextInjection.ticketShas ?? [],
              ticketContextCount: contextInjection.ticketContexts?.length ?? 0,
              knowledgeShas: contextInjection.knowledgeShas ?? [],
              knowledgeContextCount: contextInjection.knowledgeContexts?.length ?? 0,
              planShas: contextInjection.planShas ?? [],
              planContextCount: contextInjection.planContexts?.length ?? 0,
            },
            status: 'succeeded',
          },
        },
        chatSessionId,
        chatId,
      );
      this.emitOrPersistChatEvent(
        agentUuid,
        ephemeral,
        socket,
        {
          ...toAgentEventEnvelopeBase(agentUuid, correlationId, sequence++),
          kind: 'toolResult',
          payload: {
            toolCallId: `enrichment-${correlationId}`,
            name: 'enrichment',
            result: {
              applied: true,
              includeWorkspace: contextInjection.includeWorkspace === true,
              environmentIds: contextInjection.environmentIds ?? [],
              ticketShas: contextInjection.ticketShas ?? [],
              ticketContextCount: contextInjection.ticketContexts?.length ?? 0,
              knowledgeShas: contextInjection.knowledgeShas ?? [],
              knowledgeContextCount: contextInjection.knowledgeContexts?.length ?? 0,
              planShas: contextInjection.planShas ?? [],
              planContextCount: contextInjection.planContexts?.length ?? 0,
            },
            isError: false,
          },
        },
        chatSessionId,
        chatId,
      );
    }

    this.emitOrPersistChatEvent(
      agentUuid,
      ephemeral,
      socket,
      {
        ...toAgentEventEnvelopeBase(agentUuid, correlationId, sequence++),
        kind: 'thinking',
        payload: {},
      },
      chatSessionId,
      chatId,
    );

    let releaseChatTurn: (() => void) | undefined;

    try {
      if (chatSessionId && !ephemeral) {
        // One agent turn at a time per visible chat session (see ChatTurnQueue); the user message above is already
        // persisted and broadcast, only the prompt to the agent waits for the previous turn.
        releaseChatTurn = await this.chatTurnQueue.acquire(
          `${agentUuid}:${chatSessionId}`,
          readChatTurnQueueTimeoutMs(),
        );
      }

      // Get agent details for display
      const agent = await this.agentsService.findOne(agentUuid);

      this.logger.log(`Agent ${agent.name} (${agentUuid}) says: ${message}`);

      // Forward message to the agent's container stdin
      // Use modified message if filter provided one
      const entity = await this.agentsRepository.findById(agentUuid);
      const containerId = entity?.containerId;

      if (containerId) {
        // Get the appropriate provider based on agent type
        try {
          const provider = this.agentProviderFactory.getProvider(entity.agentType || DEFAULT_ASSISTANT_TYPE);
          const supportsStreaming =
            wantsStream &&
            responseMode !== 'sync' &&
            provider.getCapabilities().supportsStreaming &&
            Boolean(provider.streamChatEvents || provider.sendMessageStream);
          const agentResponseTimestamp = new Date().toISOString();

          if (supportsStreaming) {
            let buffered = '';
            let aggregatedText = '';
            const streamedUnified: AgentResponseObject[] = [];
            let streamingTurnPersisted = false;
            const consumeParsedResponse = async (parsed: AgentResponseObject | string): Promise<void> => {
              if (!parsed || (typeof parsed === 'object' && Object.keys(parsed).length === 0)) {
                return;
              }

              if (typeof parsed === 'object') {
                streamedUnified.push(parsed);
              }

              const events = this.agentResponseToChatEvents(agentUuid, correlationId, sequence++, parsed);

              for (const ev of events) {
                if (ev.kind === 'assistantDelta') {
                  aggregatedText += ev.payload.delta;
                } else if (ev.kind === 'assistantMessage') {
                  const text = ev.payload.text;

                  if (typeof text === 'string' && text.length > 0) {
                    aggregatedText = text;
                  }
                }

                this.emitOrPersistChatEvent(agentUuid, ephemeral, socket, ev, chatSessionId, chatId);
              }

              if (
                !ephemeral &&
                !streamingTurnPersisted &&
                typeof parsed === 'object' &&
                this.isStreamingTerminalUnifiedResponse(parsed)
              ) {
                const built = this.mergeTranscriptPartsIntoFinalResponse(
                  this.buildFinalStreamingResponse(streamedUnified, aggregatedText),
                  enrichmentTranscriptParts,
                );

                if (built) {
                  await this.persistFilteredAgentChatResponse(
                    agentUuid,
                    agentResponseTimestamp,
                    built,
                    chatSessionId,
                    chatId,
                    correlationId,
                  );
                  streamingTurnPersisted = true;
                }
              }
            };
            const useStructuredStream = Boolean(provider.streamChatEvents);

            if (useStructuredStream) {
              for await (const parsed of provider.streamChatEvents!(agent.id, containerId, messageToUse, {
                model: data.model,
                continue: data.continue,
                resumeSessionSuffix: chatContext.resumeSessionSuffix,
              })) {
                await consumeParsedResponse(parsed);
              }
            } else if (provider.sendMessageStream) {
              const consumeStreamingRawLine = async (rawLine: string): Promise<void> => {
                const parseables = provider.toParseableStrings(rawLine);

                for (const toParse of parseables) {
                  try {
                    const parsed = provider.toUnifiedResponse(toParse);

                    if (!parsed) {
                      continue;
                    }

                    await consumeParsedResponse(parsed);
                  } catch (parseError) {
                    const parseErr = parseError as { message?: string };

                    this.logger.warn(`Failed to parse streaming agent line: ${parseErr.message}`);
                    await consumeParsedResponse(toParse);
                  }
                }
              };

              for await (const chunk of provider.sendMessageStream(agent.id, containerId, messageToUse, {
                model: data.model,
                continue: data.continue,
                resumeSessionSuffix: chatContext.resumeSessionSuffix,
              })) {
                buffered += chunk;
                const parts = buffered.split('\n');

                buffered = parts.pop() ?? '';

                for (const rawLine of parts) {
                  await consumeStreamingRawLine(rawLine);
                }
              }

              if (buffered.trim().length > 0) {
                await consumeStreamingRawLine(buffered);
                buffered = '';
              }
            }

            if (!ephemeral && !streamingTurnPersisted) {
              const finalResponse = this.mergeTranscriptPartsIntoFinalResponse(
                this.buildFinalStreamingResponse(streamedUnified, aggregatedText),
                enrichmentTranscriptParts,
              );

              if (finalResponse) {
                await this.persistFilteredAgentChatResponse(
                  agentUuid,
                  agentResponseTimestamp,
                  finalResponse,
                  chatSessionId,
                  chatId,
                  correlationId,
                );
              } else {
                const finalTextLen = aggregatedText.trim().length;

                this.logger.warn(
                  `Streaming completed with no persistable agent response for agent ${agentUuid} ` +
                    `(correlationId=${correlationId}, streamedUnified=${streamedUnified.length}, finalTextLen=${finalTextLen})`,
                );
              }
            }
          } else {
            const agentResponse = await provider.sendMessage(agent.id, containerId, messageToUse, {
              model: data.model,
              continue: data.continue,
              resumeSessionSuffix: chatContext.resumeSessionSuffix,
            });

            if (agentResponse && agentResponse.trim()) {
              const lines = provider.toParseableStrings(agentResponse);

              for (const toParse of lines) {
                try {
                  const parsedResponse = provider.toUnifiedResponse(toParse);

                  if (!parsedResponse) {
                    continue;
                  }

                  const agentResponseString = JSON.stringify(parsedResponse);
                  const outgoingFilterResult = await this.applyFilters(agentResponseString, FilterDirection.OUTGOING, {
                    agentId: agentUuid,
                    actor: 'agent',
                  });

                  this.emitChatPayloadToViewers(
                    agentUuid,
                    ephemeral,
                    socket,
                    'messageFilterResult',
                    createSuccessResponse<MessageFilterResultData>({
                      direction: 'outgoing',
                      ...outgoingFilterResult,
                      ...chatIdFields,
                      correlationId,
                    }),
                  );

                  if (outgoingFilterResult.status === 'dropped') {
                    this.logger.debug(
                      `Dropped outgoing message for agent ${agentUuid} due to filter: ${outgoingFilterResult.matchedFilter?.reason || 'No reason provided'}`,
                    );

                    const fakeAgentResponse = {
                      type: 'error',
                      is_error: true,
                      result: 'MESSAGE_DROPPED',
                      message: `Message was dropped by filter: ${outgoingFilterResult.matchedFilter?.reason || 'No reason provided'}`,
                    };

                    await this.emitAgentChatMessage(
                      agentUuid,
                      ephemeral,
                      socket,
                      fakeAgentResponse,
                      agentResponseTimestamp,
                      { chatSessionId, chatIdFields, filtered: false, correlationId },
                    );

                    const events = this.agentResponseToChatEvents(
                      agentUuid,
                      correlationId,
                      sequence++,
                      fakeAgentResponse,
                    );

                    for (const ev of events) {
                      this.emitOrPersistChatEvent(agentUuid, ephemeral, socket, ev, chatSessionId, chatId);
                    }

                    return;
                  }

                  let responseToUse: AgentResponseObject | string = parsedResponse;

                  if (outgoingFilterResult.modifiedMessage !== undefined) {
                    try {
                      responseToUse = JSON.parse(outgoingFilterResult.modifiedMessage);
                    } catch {
                      responseToUse = outgoingFilterResult.modifiedMessage;
                    }
                  }

                  await this.emitAgentChatMessage(agentUuid, ephemeral, socket, responseToUse, agentResponseTimestamp, {
                    chatSessionId,
                    chatIdFields,
                    filtered: outgoingFilterResult.status === 'filtered',
                    correlationId,
                  });

                  const events = this.agentResponseToChatEvents(agentUuid, correlationId, sequence++, responseToUse);

                  for (const ev of events) {
                    this.emitOrPersistChatEvent(agentUuid, ephemeral, socket, ev, chatSessionId, chatId);
                  }
                } catch (parseError) {
                  const parseErr = parseError as { message?: string };

                  this.logger.warn(`Failed to parse agent response as JSON: ${parseErr.message}`);

                  const outgoingFilterResult = await this.applyFilters(toParse, FilterDirection.OUTGOING, {
                    agentId: agentUuid,
                    actor: 'agent',
                  });

                  this.emitChatPayloadToViewers(
                    agentUuid,
                    ephemeral,
                    socket,
                    'messageFilterResult',
                    createSuccessResponse<MessageFilterResultData>({
                      direction: 'outgoing',
                      ...outgoingFilterResult,
                      ...chatIdFields,
                      correlationId,
                    }),
                  );

                  if (outgoingFilterResult.status === 'dropped') {
                    const fakeAgentResponse = {
                      type: 'error',
                      is_error: true,
                      result: 'MESSAGE_DROPPED',
                      message: `Message was dropped by filter: ${outgoingFilterResult.matchedFilter?.reason || 'No reason provided'}`,
                    };

                    await this.emitAgentChatMessage(
                      agentUuid,
                      ephemeral,
                      socket,
                      fakeAgentResponse,
                      agentResponseTimestamp,
                      { chatSessionId, chatIdFields, filtered: false, correlationId },
                    );

                    const events = this.agentResponseToChatEvents(
                      agentUuid,
                      correlationId,
                      sequence++,
                      fakeAgentResponse,
                    );

                    for (const ev of events) {
                      this.emitOrPersistChatEvent(agentUuid, ephemeral, socket, ev, chatSessionId, chatId);
                    }

                    return;
                  }

                  const stringResponseToUse = outgoingFilterResult.modifiedMessage ?? toParse;

                  await this.emitAgentChatMessage(
                    agentUuid,
                    ephemeral,
                    socket,
                    stringResponseToUse,
                    agentResponseTimestamp,
                    {
                      chatSessionId,
                      chatIdFields,
                      filtered: outgoingFilterResult.status === 'filtered',
                      correlationId,
                    },
                  );

                  const events = this.agentResponseToChatEvents(
                    agentUuid,
                    correlationId,
                    sequence++,
                    stringResponseToUse,
                  );

                  for (const ev of events) {
                    this.emitOrPersistChatEvent(agentUuid, ephemeral, socket, ev, chatSessionId, chatId);
                  }
                }
              }
            }
          }
        } catch (error) {
          const err = error as { message?: string; stack?: string };

          this.logger.error(`Error getting agent response: ${err.message}`, err.stack);
          // Don't fail the chat message, just log the error
        }
      }
    } catch (error) {
      const err = error as { message?: string; stack?: string };

      if (error instanceof ChatTurnQueueTimeoutError) {
        socket.emit('error', createErrorResponse(error.message, 'CHAT_BUSY'));
        this.logger.warn(`Chat turn of agent ${agentUuid} gave up waiting for the previous turn of its chat session`);

        return;
      }

      const errorCode = err.message?.includes('permission denied') ? 'AGENT_PERMISSION_DENIED' : 'CHAT_ERROR';

      socket.emit('error', createErrorResponse('Error processing chat message', errorCode));

      this.logger.error(`Chat error for agent ${agentUuid}: ${err.message}`, err.stack);
    } finally {
      releaseChatTurn?.();

      // A context ticket only serves the turn it was minted for: copies (e.g. from the session store of the assistant)
      // are useless afterwards. "Allow for this chat" grants stay with the chat session.
      if (contextTicket) {
        this.contextTickets?.revoke(contextTicket.ticket);
      }

      void this.graphReferences?.endTurn(agentUuid, correlationId);
    }
  }

  /** Start the prompt reference record of a turn (environment graphs); never blocks or fails the chat. */
  private beginGraphTurn(
    agentUuid: string,
    correlationId: string,
    turn: {
      chatSessionId?: string;
      origin: 'chat' | 'hidden' | 'ephemeral';
      prompt: string;
      contextInjection?: ContextInjectionPayload;
    },
  ): void {
    if (!this.graphReferences) {
      return;
    }

    let workingDirectory = DEFAULT_AGENT_WORKSPACE_ROOT;

    try {
      // The working directory of the default assistant does not depend on the agent row.
      workingDirectory = normalizeWorkspaceRoot(
        this.agentProviderFactory.getProvider(DEFAULT_ASSISTANT_TYPE).getBasePath?.() || workingDirectory,
      );
    } catch {
      // Provider not registered (tests): default working directory.
    }

    this.graphReferences.beginTurn({
      agentId: agentUuid,
      correlationId,
      chatSessionId: turn.chatSessionId ?? null,
      origin: turn.origin,
      prompt: turn.prompt,
      workingDirectory,
      contextInjection: turn.contextInjection,
    });
  }

  /**
   * Improve the user's draft prompt in an isolated session (no chat history persistence, unicast result).
   */
  @SubscribeMessage('enhanceChat')
  async handleEnhanceChat(@MessageBody() data: EnhanceChatPayload, @ConnectedSocket() socket: Socket) {
    const agentUuid = this.authenticatedClients.get(socket.id);

    if (!agentUuid) {
      socket.emit('error', createErrorResponse('Unauthorized. Please login first.', 'UNAUTHORIZED'));

      return;
    }

    const correlationId = typeof data?.correlationId === 'string' ? data.correlationId.trim() : '';
    const message = data?.message?.trim();

    if (!correlationId || !message) {
      socket.emit(
        'chatEnhanceResult',
        createSuccessResponse<ChatEnhanceFailureData>({
          correlationId: correlationId || 'unknown',
          success: false,
          error: { message: 'correlationId and message are required', code: 'INVALID_PAYLOAD' },
        }),
      );

      return;
    }

    const incomingFilterResult = await this.applyFilters(message, FilterDirection.INCOMING, {
      agentId: agentUuid,
      actor: 'user',
    });

    if (incomingFilterResult.status === 'dropped') {
      socket.emit(
        'chatEnhanceResult',
        createSuccessResponse<ChatEnhanceFailureData>({
          correlationId,
          success: false,
          error: {
            message: incomingFilterResult.matchedFilter?.reason || 'Message was dropped by filter',
            code: 'FILTER_DROPPED',
          },
        }),
      );

      return;
    }

    const messageToUse = incomingFilterResult.modifiedMessage ?? message;
    const contextInjection = await this.normalizeContextInjection(agentUuid, data.contextInjection);
    // One-shot hidden helper: keep context inline (no tool round trips that nobody could approve).
    const composed = this.promptContextComposer.composeEnhanceMessage(messageToUse, contextInjection);
    const timeoutMs = parseInt(process.env.CHAT_ENHANCE_TIMEOUT_MS || '120000', 10);
    const runWithTimeout = <T>(promise: Promise<T>): Promise<T> =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Enhancement timed out')), timeoutMs);

        promise
          .then((value) => {
            clearTimeout(timer);
            resolve(value);
          })
          .catch((err) => {
            clearTimeout(timer);
            reject(err);
          });
      });

    try {
      const agent = await this.agentsService.findOne(agentUuid);
      const entity = await this.agentsRepository.findById(agentUuid);
      const containerId = entity?.containerId;

      if (!containerId) {
        socket.emit(
          'chatEnhanceResult',
          createSuccessResponse<ChatEnhanceFailureData>({
            correlationId,
            success: false,
            error: { message: 'Agent container not available', code: 'NO_CONTAINER' },
          }),
        );

        return;
      }

      const provider = this.agentProviderFactory.getProvider(entity.agentType || DEFAULT_ASSISTANT_TYPE);
      const rawResponse = await runWithTimeout(
        provider.sendMessage(agent.id, containerId, composed, {
          model: data.model,
          continue: false,
          resumeSessionSuffix: PROMPT_ENHANCEMENT_RESUME_SESSION_SUFFIX,
        }),
      );
      const lines = provider.toParseableStrings(rawResponse);
      let extractedText: string | undefined;

      for (const toParse of lines) {
        try {
          const parsed = provider.toUnifiedResponse(toParse);

          if (!parsed) {
            continue;
          }

          const outgoingFilter = await this.applyFilters(JSON.stringify(parsed), FilterDirection.OUTGOING, {
            agentId: agentUuid,
            actor: 'agent',
          });

          if (outgoingFilter.status === 'dropped') {
            socket.emit(
              'chatEnhanceResult',
              createSuccessResponse<ChatEnhanceFailureData>({
                correlationId,
                success: false,
                error: {
                  message: outgoingFilter.matchedFilter?.reason || 'Enhancement output was dropped by filter',
                  code: 'FILTER_DROPPED',
                },
              }),
            );

            return;
          }

          let useObj: AgentResponseObject | string = parsed;

          if (outgoingFilter.modifiedMessage !== undefined) {
            try {
              useObj = JSON.parse(outgoingFilter.modifiedMessage) as AgentResponseObject;
            } catch {
              useObj = outgoingFilter.modifiedMessage;
            }
          }

          const text =
            typeof useObj === 'object' && useObj !== null && typeof useObj.result === 'string'
              ? useObj.result.trim()
              : typeof useObj === 'string'
                ? useObj.trim()
                : '';

          if (text) {
            extractedText = text;
            break;
          }
        } catch {
          const outgoingFilter = await this.applyFilters(toParse, FilterDirection.OUTGOING, {
            agentId: agentUuid,
            actor: 'agent',
          });

          if (outgoingFilter.status === 'dropped') {
            socket.emit(
              'chatEnhanceResult',
              createSuccessResponse<ChatEnhanceFailureData>({
                correlationId,
                success: false,
                error: {
                  message: outgoingFilter.matchedFilter?.reason || 'Enhancement output was dropped by filter',
                  code: 'FILTER_DROPPED',
                },
              }),
            );

            return;
          }

          const str = (outgoingFilter.modifiedMessage ?? toParse).trim();

          if (str) {
            extractedText = str;
            break;
          }
        }
      }

      if (!extractedText) {
        socket.emit(
          'chatEnhanceResult',
          createSuccessResponse<ChatEnhanceFailureData>({
            correlationId,
            success: false,
            error: { message: 'Could not parse enhancement result from agent', code: 'PARSE_ERROR' },
          }),
        );

        return;
      }

      socket.emit(
        'chatEnhanceResult',
        createSuccessResponse<ChatEnhanceSuccessData>({
          correlationId,
          success: true,
          enhancedText: extractedText,
        }),
      );
    } catch (error) {
      const err = error as { message?: string };

      socket.emit(
        'chatEnhanceResult',
        createSuccessResponse<ChatEnhanceFailureData>({
          correlationId,
          success: false,
          error: {
            message: err.message || 'Enhancement failed',
            code: 'ENHANCE_ERROR',
          },
        }),
      );
    }
  }

  /**
   * Generate ticket body text from title in an isolated session (unicast ticketBodyResult).
   */
  @SubscribeMessage('generateTicketBody')
  async handleGenerateTicketBody(@MessageBody() data: GenerateTicketBodyPayload, @ConnectedSocket() socket: Socket) {
    const agentUuid = this.authenticatedClients.get(socket.id);

    if (!agentUuid) {
      socket.emit('error', createErrorResponse('Unauthorized. Please login first.', 'UNAUTHORIZED'));

      return;
    }

    const correlationId = typeof data?.correlationId === 'string' ? data.correlationId.trim() : '';
    const title = data?.title?.trim();

    if (!correlationId || !title) {
      socket.emit(
        'ticketBodyResult',
        createSuccessResponse<ChatEnhanceFailureData>({
          correlationId: correlationId || 'unknown',
          success: false,
          error: { message: 'correlationId and title are required', code: 'INVALID_PAYLOAD' },
        }),
      );

      return;
    }

    const incomingFilterResult = await this.applyFilters(title, FilterDirection.INCOMING, {
      agentId: agentUuid,
      actor: 'user',
    });

    if (incomingFilterResult.status === 'dropped') {
      socket.emit(
        'ticketBodyResult',
        createSuccessResponse<ChatEnhanceFailureData>({
          correlationId,
          success: false,
          error: {
            message: incomingFilterResult.matchedFilter?.reason || 'Title was dropped by filter',
            code: 'FILTER_DROPPED',
          },
        }),
      );

      return;
    }

    const titleToUse = incomingFilterResult.modifiedMessage ?? title;
    const hierarchyContext =
      typeof data?.hierarchyContext === 'string' && data.hierarchyContext.trim() !== ''
        ? data.hierarchyContext.trim()
        : undefined;
    const contextInjection = await this.normalizeContextInjection(agentUuid, data.contextInjection);
    // One-shot hidden helper: keep context inline (no tool round trips that nobody could approve).
    const composed = this.promptContextComposer.composeTicketBodyMessage(
      titleToUse,
      hierarchyContext,
      contextInjection,
    );
    const timeoutMs = parseInt(process.env.CHAT_ENHANCE_TIMEOUT_MS || '120000', 10);
    const runWithTimeout = <T>(promise: Promise<T>): Promise<T> =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Ticket body generation timed out')), timeoutMs);

        promise
          .then((value) => {
            clearTimeout(timer);
            resolve(value);
          })
          .catch((err) => {
            clearTimeout(timer);
            reject(err);
          });
      });

    try {
      const agent = await this.agentsService.findOne(agentUuid);
      const entity = await this.agentsRepository.findById(agentUuid);
      const containerId = entity?.containerId;

      if (!containerId) {
        socket.emit(
          'ticketBodyResult',
          createSuccessResponse<ChatEnhanceFailureData>({
            correlationId,
            success: false,
            error: { message: 'Agent container not available', code: 'NO_CONTAINER' },
          }),
        );

        return;
      }

      const provider = this.agentProviderFactory.getProvider(entity.agentType || DEFAULT_ASSISTANT_TYPE);
      const rawResponse = await runWithTimeout(
        provider.sendMessage(agent.id, containerId, composed, {
          model: data.model,
          continue: false,
          resumeSessionSuffix: PROMPT_TICKET_BODY_RESUME_SESSION_SUFFIX,
        }),
      );
      const lines = provider.toParseableStrings(rawResponse);
      let extractedText: string | undefined;

      for (const toParse of lines) {
        try {
          const parsed = provider.toUnifiedResponse(toParse);

          if (!parsed) {
            continue;
          }

          const outgoingFilter = await this.applyFilters(JSON.stringify(parsed), FilterDirection.OUTGOING, {
            agentId: agentUuid,
            actor: 'agent',
          });

          if (outgoingFilter.status === 'dropped') {
            socket.emit(
              'ticketBodyResult',
              createSuccessResponse<ChatEnhanceFailureData>({
                correlationId,
                success: false,
                error: {
                  message: outgoingFilter.matchedFilter?.reason || 'Output was dropped by filter',
                  code: 'FILTER_DROPPED',
                },
              }),
            );

            return;
          }

          let useObj: AgentResponseObject | string = parsed;

          if (outgoingFilter.modifiedMessage !== undefined) {
            try {
              useObj = JSON.parse(outgoingFilter.modifiedMessage) as AgentResponseObject;
            } catch {
              useObj = outgoingFilter.modifiedMessage;
            }
          }

          const text =
            typeof useObj === 'object' && useObj !== null && typeof useObj.result === 'string'
              ? useObj.result.trim()
              : typeof useObj === 'string'
                ? useObj.trim()
                : '';

          if (text) {
            extractedText = text;
            break;
          }
        } catch {
          const outgoingFilter = await this.applyFilters(toParse, FilterDirection.OUTGOING, {
            agentId: agentUuid,
            actor: 'agent',
          });

          if (outgoingFilter.status === 'dropped') {
            socket.emit(
              'ticketBodyResult',
              createSuccessResponse<ChatEnhanceFailureData>({
                correlationId,
                success: false,
                error: {
                  message: outgoingFilter.matchedFilter?.reason || 'Output was dropped by filter',
                  code: 'FILTER_DROPPED',
                },
              }),
            );

            return;
          }

          const str = (outgoingFilter.modifiedMessage ?? toParse).trim();

          if (str) {
            extractedText = str;
            break;
          }
        }
      }

      if (!extractedText) {
        socket.emit(
          'ticketBodyResult',
          createSuccessResponse<ChatEnhanceFailureData>({
            correlationId,
            success: false,
            error: { message: 'Could not parse ticket body from agent', code: 'PARSE_ERROR' },
          }),
        );

        return;
      }

      socket.emit(
        'ticketBodyResult',
        createSuccessResponse<ChatEnhanceSuccessData>({
          correlationId,
          success: true,
          enhancedText: extractedText,
        }),
      );
    } catch (error) {
      const err = error as { message?: string };

      socket.emit(
        'ticketBodyResult',
        createSuccessResponse<ChatEnhanceFailureData>({
          correlationId,
          success: false,
          error: {
            message: err.message || 'Ticket body generation failed',
            code: 'TICKET_BODY_ERROR',
          },
        }),
      );
    }
  }

  /**
   * Handle file update notification.
   * Broadcasts file update to all clients authenticated to the same agent.
   * Only authenticated agents can send file updates.
   * @param data - File update payload containing filePath
   * @param socket - The socket instance making the request
   */
  @SubscribeMessage('fileUpdate')
  async handleFileUpdate(@MessageBody() data: FileUpdatePayload, @ConnectedSocket() socket: Socket) {
    const agentUuid = this.authenticatedClients.get(socket.id);

    if (!agentUuid) {
      socket.emit('error', createErrorResponse('Unauthorized. Please login first.', 'UNAUTHORIZED'));

      return;
    }

    const filePath = data?.filePath?.trim();

    // Validate payload
    if (!filePath) {
      socket.emit('error', createErrorResponse('filePath is required', 'INVALID_PAYLOAD'));

      return;
    }

    try {
      // Get agent details for logging
      const agent = await this.agentsService.findOne(agentUuid);

      this.logger.log(`Agent ${agent.name} (${agentUuid}) updated file ${filePath} on socket ${socket.id}`);

      const updateTimestamp = new Date().toISOString();

      // Broadcast file update notification to all clients authenticated to this agent
      // The notification includes the socket ID so clients can determine if the update
      // came from themselves (same socket ID) or another client (different socket ID)
      this.broadcastToAgent(
        agentUuid,
        'fileUpdateNotification',
        createSuccessResponse<FileUpdateNotificationData>({
          socketId: socket.id,
          filePath,
          timestamp: updateTimestamp,
        }),
      );
      this.gitStateBroadcast.notifyGitStateMayHaveChanged(agentUuid);
    } catch (error) {
      socket.emit('error', createErrorResponse('Error processing file update', 'FILE_UPDATE_ERROR'));
      const err = error as { message?: string; stack?: string };

      this.logger.error(`File update error for agent ${agentUuid}: ${err.message}`, err.stack);
    }
  }

  /**
   * Handle agent logout.
   * Removes authenticated session and confirms logout.
   * @param socket - The socket instance making the request
   */
  @SubscribeMessage('logout')
  async handleLogout(@ConnectedSocket() socket: Socket) {
    const agentUuid = this.authenticatedClients.get(socket.id);

    if (agentUuid) {
      // Remove authenticated session
      this.authenticatedClients.delete(socket.id);

      // Clean up stats interval if this was the last socket for this agent
      this.cleanupStatsIntervalIfNeeded(agentUuid);

      try {
        // Get agent details for logging
        const agent = await this.agentsService.findOne(agentUuid);

        this.logger.log(`Agent ${agent.name} (${agentUuid}) logged out from socket ${socket.id}`);

        socket.emit(
          'logoutSuccess',
          createSuccessResponse<LogoutSuccessData>({
            message: 'Logged out successfully',
            agentId: agentUuid,
            agentName: agent.name,
          }),
        );
      } catch (error) {
        const err = error as { message?: string; stack?: string };

        this.logger.warn(`Failed to get agent details during logout: ${err.message}`, err.stack);
        // Still emit success since session is already cleared
        socket.emit(
          'logoutSuccess',
          createSuccessResponse<LogoutSuccessData>({
            message: 'Logged out successfully',
            agentId: agentUuid,
            agentName: 'Unknown',
          }),
        );
      }
    } else {
      // Not authenticated, but still acknowledge logout (idempotent)
      socket.emit(
        'logoutSuccess',
        createSuccessResponse<LogoutSuccessData>({
          message: 'Logged out successfully',
          agentId: null,
          agentName: null,
        }),
      );
      this.logger.debug(`Logout requested for unauthenticated socket ${socket.id}`);
    }
  }

  /**
   * Handle terminal session creation.
   * Creates a new TTY session for the authenticated agent's container.
   * Terminal sessions are client-specific (socket.id based).
   * @param data - Create terminal payload containing optional sessionId and shell
   * @param socket - The socket instance making the request
   */
  @SubscribeMessage('createTerminal')
  async handleCreateTerminal(@MessageBody() data: CreateTerminalPayload, @ConnectedSocket() socket: Socket) {
    const agentUuid = this.authenticatedClients.get(socket.id);

    if (!agentUuid) {
      socket.emit('error', createErrorResponse('Unauthorized. Please login first.', 'UNAUTHORIZED'));

      return;
    }

    try {
      // Get agent entity to find container
      const entity = await this.agentsRepository.findById(agentUuid);
      const containerId = entity?.containerId;

      if (!containerId) {
        socket.emit('error', createErrorResponse('Agent container not found', 'TERMINAL_ERROR'));

        return;
      }

      if (data.sessionId !== undefined && !this.isValidClientTerminalSessionId(data.sessionId)) {
        socket.emit('error', createErrorResponse('Invalid terminal sessionId', 'INVALID_PAYLOAD'));

        return;
      }

      // The client-visible id is only unique per socket; the PTY service gets a key scoped to this socket,
      // so a client can never address (or replace) a terminal of another socket.
      const sessionId = data.sessionId || `${Date.now()}-${uuidv4()}`;
      const ptySessionKey = this.terminalPtySessionKey(socket.id, sessionId);
      let sessions = this.terminalSessionsBySocket.get(socket.id);

      if (!sessions) {
        sessions = new Set<string>();
        this.terminalSessionsBySocket.set(socket.id, sessions);
      }

      sessions.add(sessionId);
      const pendingOutput: string[] = [];
      let terminalCreated = false;
      const emitOutput = (output: string) => {
        if (socket.connected) {
          try {
            socket.emit('terminalOutput', createSuccessResponse({ sessionId, data: output }));
          } catch (emitError) {
            this.logger.warn(`Failed to emit terminal output for session ${sessionId}: ${emitError}`);
          }
        }
      };

      try {
        await this.terminals.open(
          agentUuid,
          containerId,
          ptySessionKey,
          { shell: data.shell?.trim() || undefined },
          {
            onOutput: (output) => {
              if (!terminalCreated) {
                pendingOutput.push(output);
              } else {
                emitOutput(output);
              }
            },
            onClosed: () => {
              this.notifyTerminalClosed(socket, sessionId);
            },
          },
        );
      } catch (openError) {
        sessions.delete(sessionId);

        if (sessions.size === 0) {
          this.terminalSessionsBySocket.delete(socket.id);
        }

        throw openError;
      }

      socket.emit('terminalCreated', createSuccessResponse({ sessionId }));
      terminalCreated = true;

      for (const output of pendingOutput) {
        emitOutput(output);
      }

      this.logger.log(`Created terminal session ${sessionId} for agent ${agentUuid} on socket ${socket.id}`);
    } catch (error) {
      socket.emit('error', createErrorResponse('Error creating terminal session', 'TERMINAL_ERROR'));
      const err = error as { message?: string; stack?: string };

      this.logger.error(`Terminal creation error for agent ${agentUuid}: ${err.message}`, err.stack);
    }
  }

  /**
   * Handle terminal input.
   * Sends input data to a terminal session.
   * Only the socket that created the session can send input (enforced by sessionId format).
   * @param data - Terminal input payload containing sessionId and data
   * @param socket - The socket instance making the request
   */
  @SubscribeMessage('terminalInput')
  async handleTerminalInput(@MessageBody() data: TerminalInputPayload, @ConnectedSocket() socket: Socket) {
    const agentUuid = this.authenticatedClients.get(socket.id);

    if (!agentUuid) {
      socket.emit('error', createErrorResponse('Unauthorized. Please login first.', 'UNAUTHORIZED'));

      return;
    }

    const { sessionId, data: inputData } = data;

    if (!sessionId || !inputData) {
      socket.emit('error', createErrorResponse('sessionId and data are required', 'INVALID_PAYLOAD'));

      return;
    }

    // Verify session belongs to this socket
    const socketSessions = this.terminalSessionsBySocket.get(socket.id);

    if (!socketSessions || !socketSessions.has(sessionId)) {
      socket.emit('error', createErrorResponse('Terminal session not found or access denied', 'TERMINAL_ERROR'));

      return;
    }

    try {
      await this.terminals.write(this.terminalPtySessionKey(socket.id, sessionId), inputData);
    } catch (error) {
      const err = error as { message?: string };

      if (err.message?.includes('not found')) {
        this.notifyTerminalClosed(socket, sessionId);
      } else {
        socket.emit('error', createErrorResponse('Error sending terminal input', 'TERMINAL_ERROR'));
        this.logger.error(`Terminal input error for session ${sessionId}: ${err.message}`);
      }
    }
  }

  /**
   * Handle terminal resize (cols/rows forwarded to the terminal).
   */
  @SubscribeMessage('terminalResize')
  async handleTerminalResize(@MessageBody() data: TerminalResizePayload, @ConnectedSocket() socket: Socket) {
    const agentUuid = this.authenticatedClients.get(socket.id);

    if (!agentUuid) {
      socket.emit('error', createErrorResponse('Unauthorized. Please login first.', 'UNAUTHORIZED'));

      return;
    }

    const { sessionId, cols, rows } = data;

    if (!sessionId || !Number.isFinite(cols) || !Number.isFinite(rows) || cols < 1 || rows < 1) {
      socket.emit('error', createErrorResponse('sessionId, cols, and rows are required', 'INVALID_PAYLOAD'));

      return;
    }

    const socketSessions = this.terminalSessionsBySocket.get(socket.id);

    if (!socketSessions || !socketSessions.has(sessionId)) {
      socket.emit('error', createErrorResponse('Terminal session not found or access denied', 'TERMINAL_ERROR'));

      return;
    }

    try {
      await this.terminals.resize(this.terminalPtySessionKey(socket.id, sessionId), cols, rows);
    } catch (error) {
      const err = error as { message?: string };

      socket.emit('error', createErrorResponse('Error resizing terminal session', 'TERMINAL_ERROR'));
      this.logger.error(`Terminal resize error for session ${sessionId}: ${err.message}`);
    }
  }

  /**
   * Handle terminal session closure.
   * Closes a terminal session.
   * Only the socket that created the session can close it (enforced by sessionId format).
   * @param data - Close terminal payload containing sessionId
   * @param socket - The socket instance making the request
   */
  @SubscribeMessage('closeTerminal')
  async handleCloseTerminal(@MessageBody() data: CloseTerminalPayload, @ConnectedSocket() socket: Socket) {
    const agentUuid = this.authenticatedClients.get(socket.id);

    if (!agentUuid) {
      socket.emit('error', createErrorResponse('Unauthorized. Please login first.', 'UNAUTHORIZED'));

      return;
    }

    const { sessionId } = data;

    if (!sessionId) {
      socket.emit('error', createErrorResponse('sessionId is required', 'INVALID_PAYLOAD'));

      return;
    }

    // Verify session belongs to this socket
    const socketSessions = this.terminalSessionsBySocket.get(socket.id);

    if (!socketSessions || !socketSessions.has(sessionId)) {
      socket.emit('error', createErrorResponse('Terminal session not found or access denied', 'TERMINAL_ERROR'));

      return;
    }

    try {
      await this.terminals.close(this.terminalPtySessionKey(socket.id, sessionId));
      this.notifyTerminalClosed(socket, sessionId);
      this.logger.log(`Closed terminal session ${sessionId} for agent ${agentUuid} on socket ${socket.id}`);
    } catch (error) {
      const err = error as { message?: string };

      if (err.message?.includes('not found')) {
        this.notifyTerminalClosed(socket, sessionId);
      } else {
        socket.emit('error', createErrorResponse('Error closing terminal session', 'TERMINAL_ERROR'));
        this.logger.error(`Terminal close error for session ${sessionId}: ${err.message}`);
      }
    }
  }

  /** PTY session key: the client-chosen id scoped to its socket (clients never see or choose the key). */
  private terminalPtySessionKey(socketId: string, sessionId: string): string {
    return `${socketId}:${sessionId}`;
  }

  /** Client terminal ids: short opaque tokens (no separators that could imitate another socket's key). */
  private isValidClientTerminalSessionId(sessionId: unknown): sessionId is string {
    return typeof sessionId === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(sessionId);
  }

  /**
   * Emit terminalClosed once and drop socket session tracking.
   */
  private notifyTerminalClosed(socket: Socket, sessionId: string): void {
    const socketSessions = this.terminalSessionsBySocket.get(socket.id);

    if (!socketSessions?.has(sessionId)) {
      return;
    }

    socketSessions.delete(sessionId);

    if (socketSessions.size === 0) {
      this.terminalSessionsBySocket.delete(socket.id);
    }

    if (socket.connected) {
      try {
        socket.emit('terminalClosed', createSuccessResponse({ sessionId }));
      } catch (emitError) {
        this.logger.warn(`Failed to emit terminal closed for session ${sessionId}: ${emitError}`);
      }
    }
  }

  /**
   * Start periodic stats broadcasting for an agent.
   * Always sends a fresh snapshot immediately (status first, then full stats when running)
   * so newly selected environments update the UI without waiting for the interval or chat restore.
   * @param agentUuid - The UUID of the agent
   */
  private async startStatsBroadcasting(agentUuid: string): Promise<void> {
    // Get agent entity to find container
    const entity = await this.agentsRepository.findById(agentUuid);
    const containerId = entity?.containerId;

    if (!containerId) {
      this.logger.debug(`No container found for agent ${agentUuid}, skipping stats broadcasting`);

      return;
    }

    // Always push a fresh snapshot for this login/selection — even if an interval already exists.
    await this.broadcastContainerStats(agentUuid, containerId, { preferFastStatus: true });

    if (this.statsIntervalsByAgent.has(agentUuid)) {
      this.logger.debug(`Stats broadcasting already active for agent ${agentUuid}; refreshed snapshot only`);

      return;
    }

    // Start stats broadcasting interval
    const interval = setInterval(async () => {
      // Check if agent still has authenticated clients
      const hasAuthenticatedClients = Array.from(this.authenticatedClients.values()).includes(agentUuid);

      if (!hasAuthenticatedClients) {
        // No more authenticated clients, clean up interval
        this.cleanupStatsInterval(agentUuid);

        return;
      }

      try {
        // Config/env updates replace the container while authenticated sockets stay connected.
        const currentAgent = await this.agentsRepository.findById(agentUuid);

        if (!currentAgent?.containerId) {
          this.logger.debug(`No container found for agent ${agentUuid}, skipping stats tick`);

          return;
        }

        await this.broadcastContainerStats(agentUuid, currentAgent.containerId);
      } catch (error) {
        const err = error as { message?: string };

        this.logger.warn(`Failed to broadcast stats for agent ${agentUuid}: ${err.message}`);
        // Continue broadcasting even if one attempt fails
      }
    }, this.intervalMs);

    this.statsIntervalsByAgent.set(agentUuid, interval);
    this.logger.debug(`Started stats broadcasting for agent ${agentUuid}`);
  }

  /**
   * Broadcast container status and stats to all clients authenticated to an agent.
   * Always sends container status (running/stopped). Stats are included only when the container is running.
   * @param agentUuid - The UUID of the agent
   * @param containerId - The container ID
   * @param options.preferFastStatus - Emit status immediately, then enrich with Docker stats when running
   */
  private async broadcastContainerStats(
    agentUuid: string,
    containerId: string,
    options?: { preferFastStatus?: boolean },
  ): Promise<void> {
    try {
      const status = await this.dockerService.getContainerStatus(containerId);
      const statsTimestamp = new Date().toISOString();
      const preferFastStatus = options?.preferFastStatus === true;

      if (preferFastStatus) {
        // Status alone is enough for start/stop/restart controls — do not wait on Docker stats.
        this.broadcastToAgent(
          agentUuid,
          'containerStats',
          createSuccessResponse({
            agentId: agentUuid,
            status,
            stats: null,
            timestamp: statsTimestamp,
          }),
        );

        if (!status.running) {
          return;
        }
      }

      let stats: Awaited<ReturnType<DockerService['getContainerStats']>> | null = null;

      if (status.running) {
        try {
          stats = await this.dockerService.getContainerStats(containerId);
        } catch (statsError) {
          const err = statsError as { message?: string; stack?: string };

          this.logger.warn(`Failed to get container stats for agent ${agentUuid}: ${err.message}`, err.stack);

          if (preferFastStatus) {
            // Status-only snapshot already sent; avoid a second empty payload.
            return;
          }
        }
      }

      this.broadcastToAgent(
        agentUuid,
        'containerStats',
        createSuccessResponse({
          agentId: agentUuid,
          status,
          stats,
          timestamp: statsTimestamp,
        }),
      );
    } catch (error) {
      const err = error as { message?: string; stack?: string };

      this.logger.warn(`Failed to get container status for agent ${agentUuid}: ${err.message}`, err.stack);
    }
  }

  /**
   * Clean up stats interval for an agent if no more authenticated clients exist.
   * @param agentUuid - The UUID of the agent
   */
  private cleanupStatsIntervalIfNeeded(agentUuid: string): void {
    // Check if there are any authenticated clients for this agent
    const hasAuthenticatedClients = Array.from(this.authenticatedClients.values()).includes(agentUuid);

    if (!hasAuthenticatedClients) {
      this.cleanupStatsInterval(agentUuid);
    }
  }

  /**
   * Clean up stats interval for an agent.
   * @param agentUuid - The UUID of the agent
   */
  private cleanupStatsInterval(agentUuid: string): void {
    const interval = this.statsIntervalsByAgent.get(agentUuid);

    if (interval) {
      clearInterval(interval);
      this.statsIntervalsByAgent.delete(agentUuid);
      this.logger.debug(`Stopped stats broadcasting for agent ${agentUuid}`);
    }
  }

  /** Push the egress guard status of an agent to its viewers (`egressStatusChanged`). */
  private async broadcastEgressStatusChanged(agentId: string): Promise<void> {
    if (!this.agentEgress) {
      return;
    }

    try {
      const agent = await this.agentsRepository.findById(agentId);

      if (!agent) {
        return;
      }

      this.broadcastToAgent(
        agentId,
        'egressStatusChanged',
        createSuccessResponse({ agentId, ...(await this.agentEgress.describe(agent)) }),
      );
    } catch (error: unknown) {
      this.logger.debug(`Failed to broadcast egress status for ${agentId}: ${(error as Error).message}`);
    }
  }

  /**
   * Apply filters to a message based on direction.
   * This is the single hook point for filtering messages.
   * Filters are applied sequentially, and if a filter modifies the message,
   * subsequent filters will receive the modified message.
   * @param message - The message content to filter
   * @param direction - The filter direction (incoming or outgoing)
   * @param context - Optional context about the message
   * @returns Filter application result with all applied filters and final status
   */
  private async applyFilters(
    message: string,
    direction: FilterDirection,
    context?: FilterContext,
  ): Promise<FilterApplicationResult> {
    const filters = this.chatFilterFactory.getFiltersByDirection(direction);
    const appliedFilters: AppliedFilterInfo[] = [];
    let matchedFilter: AppliedFilterInfo | undefined;
    let currentMessage = message; // Track message as it may be modified by filters
    let finalModifiedMessage: string | undefined; // Track the final modified message

    // Apply all applicable filters sequentially
    for (const filter of filters) {
      try {
        const result = await filter.filter(currentMessage, context);
        const filterInfo: AppliedFilterInfo = {
          type: filter.getType(),
          displayName: filter.getDisplayName(),
          matched: result.filtered,
          reason: result.filtered ? result.reason : undefined,
        };

        appliedFilters.push(filterInfo);

        if (result.filtered) {
          // If this is the first filter to match, record it as the matched filter
          if (!matchedFilter) {
            matchedFilter = filterInfo;
          }

          // If filter modified the message, use the modified version for subsequent filters
          if (result.modifiedMessage !== undefined) {
            currentMessage = result.modifiedMessage;
            finalModifiedMessage = result.modifiedMessage; // Track the latest modification
            this.logger.debug(
              `Message modified by ${filter.getType()} (${filter.getDisplayName()}): ${result.reason || 'No reason provided'}`,
            );
          } else {
            this.logger.debug(
              `Message filtered by ${filter.getType()} (${filter.getDisplayName()}): ${result.reason || 'No reason provided'}`,
            );
          }

          // If action is 'drop', stop processing immediately (dropped messages cannot be modified)
          if (result.action === 'drop') {
            return {
              message,
              modifiedMessage: result.modifiedMessage, // Should be undefined for drop
              status: 'dropped',
              appliedFilters,
              matchedFilter,
              action: result.action,
              timestamp: new Date().toISOString(),
            };
          }

          // For 'flag' action, continue processing to allow subsequent filters to modify
          // The final modifiedMessage will be from the last filter that modified it
        }
      } catch (error) {
        const err = error as { message?: string; stack?: string };

        this.logger.warn(`Filter ${filter.getType()} failed: ${err.message}`, err.stack);
        // Record filter as applied but failed
        appliedFilters.push({
          type: filter.getType(),
          displayName: filter.getDisplayName(),
          matched: false,
          reason: `Filter error: ${err.message}`,
        });
        // Continue with other filters even if one fails
      }
    }

    // All filters processed
    // If any filter matched, return filtered status with final modified message
    if (matchedFilter) {
      return {
        message,
        modifiedMessage: finalModifiedMessage, // Final modified message from the last filter that modified it
        status: 'filtered',
        appliedFilters,
        matchedFilter,
        action: 'flag', // All matched filters must have been 'flag' (drop would have returned earlier)
        timestamp: new Date().toISOString(),
      };
    }

    // No filters matched, message is allowed
    return {
      message,
      status: 'allowed',
      appliedFilters,
      timestamp: new Date().toISOString(),
    };
  }
}
