import type {
  AgentResponseDto,
  ChatSessionResponseDto,
  EnvironmentVariableResponseDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import type { DeploymentRunSummary, DeploymentWorkflowSummary } from '@forepath/agenstra/shared/util-opencode-config';
import { ClientEntity, IIdentityNotificationPublisher } from '@forepath/identity/backend';
import { INSTANCE_SCOPE_KEY, NotificationDispatcherService } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import type { AttachmentResponseDto } from '../dto/attachment.dto';
import type { ClientResponseDto } from '../dto/client-response.dto';
import type { TicketCommentResponseDto } from '../dto/tickets/ticket-comment-response.dto';
import type { TicketResponseDto } from '../dto/tickets/ticket-response.dto';
import type { AgentHandoffEntity } from '../entities/agent-handoff.entity';
import type { AgentTaskRunEntity } from '../entities/agent-task-run.entity';
import type { AgentTaskEntity } from '../entities/agent-task.entity';
import type { ChatPlanEntity } from '../entities/chat-plan.entity';
import type { ExternalImportConfigEntity } from '../entities/external-import-config.entity';
import type { KnowledgeRelationEntity } from '../entities/knowledge-relation.entity';
import type { TicketAutomationRunEntity } from '../entities/ticket-automation-run.entity';

import { AGENSTRA_NOTIFICATION_EVENTS, type AgenstraNotificationEventType } from './agenstra-notification.events';

export { AGENSTRA_NOTIFICATION_EVENTS, type AgenstraNotificationEventType };

export type ChatMessageDirection = 'incoming' | 'outgoing';
export type ChatMessageSource = 'user' | 'agent';
export type MessageFilterTriggerStatus = 'dropped' | 'filtered';

export type ChatMessageNotificationPayload = {
  agentId: string;
  direction: ChatMessageDirection;
  source: ChatMessageSource;
  message: string;
  userId?: string | null;
  interactionKind?: string | null;
  chatId?: string | null;
};

export type MessageFilterTriggeredNotificationPayload = {
  agentId: string;
  direction: ChatMessageDirection;
  status: MessageFilterTriggerStatus;
  filterType: string;
  filterDisplayName: string;
  reason?: string | null;
  wordCount: number;
  charCount: number;
  userId?: string | null;
  messagePreview?: string | null;
};

/** Layer of the agent configuration that was saved. */
export type AgentConfigLayer = 'global' | 'workspace' | 'environment';

export type AgentConfigUpdatedNotificationPayload = {
  layer: AgentConfigLayer;
  clientId?: string | null;
  agentId?: string | null;
  /** Root keys whose values (config, overrides or locks) changed. Values are never included. */
  changedRoots: string[];
  /** Subset of `changedRoots` that are security policy roots (`permissions`, `egress`, `message_filters`, …). */
  securityRootsChanged: string[];
  locksChanged: boolean;
  secretKeysChanged: string[];
  /** Layer file paths (config file paths, never contents) that were created, written or deleted. */
  changedFiles?: string[];
  updatedByUserId?: string | null;
};

/**
 * Applying the agent configuration failed hard (not a deferred retry). `target`: effective config (`config`) or a layer
 * file (`files`); `revision`: desired config revision / file content hash. Only a generic code, never the raw error.
 */
export type AgentConfigSyncFailedNotificationPayload = {
  clientId: string;
  agentId: string;
  revision?: string | null;
  target: 'config' | 'files';
  code: string;
};

/** Autonomy settings of an agent saved: changed setting names only, never the limits themselves. */
export type AgentAutonomyUpdatedNotificationPayload = {
  clientId: string;
  agentId: string;
  enabled: boolean;
  changed: string[];
  updatedByUserId?: string | null;
};

/** Instance-wide connection (CI/CD provider or Atlassian site). No credentials, URLs, label or test message. */
export type ConnectionNotificationPayload = {
  id: string;
  kind: 'deployment' | 'atlassian';
  provider: string;
  lastTestStatus?: string | null;
  lastTestedAt?: string | Date | null;
};

/** Workspace graph snapshot build failed (the previous graph stays available). No error text. */
export type GraphBuildFailedNotificationPayload = {
  clientId: string;
  scope: 'workspace';
  failedAt: string;
};

/** Setting override saved or reset. Values (incl. secrets) are never included. */
export type SettingNotificationPayload = {
  key: string;
  category?: string | null;
  layer: 'instance' | 'workspace';
  clientId?: string | null;
  isSecret: boolean;
  updatedByUserId?: string | null;
};

/** Deleting the provider server of a provisioned workspace failed (the workspace itself is still deleted). */
export type ClientDeprovisionFailedNotificationPayload = {
  clientId: string;
  providerType: string;
  serverId: string;
  reason: 'provider_unavailable' | 'delete_failed';
};

export type EgressDecisionNotificationPayload = {
  agentId: string;
  kind: string;
  decision: string;
  host?: string | null;
  rule?: string | null;
  matchedEntry?: string | null;
  matchedSource?: string | null;
  method?: string | null;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  /** Number of further distinct decisions omitted from this ingestion batch (notification cap). */
  omittedDecisions?: number;
};

export type EgressGuardFailedNotificationPayload = {
  agentId: string;
  message: string;
  occurredAt: string;
};

export type EgressPolicyNotificationPayload = {
  agentId: string;
  mode: string;
  revision?: string | null;
  error?: string | null;
};

export type IsolationHostTransitionType =
  | 'isolation.sandbox_available'
  | 'isolation.sandbox_unavailable'
  | 'isolation.sandbox_kvm_available'
  | 'isolation.sandbox_kvm_unavailable'
  | 'isolation.microvm_available'
  | 'isolation.microvm_unavailable'
  | 'isolation.baseline_failed';

/** Isolation capability transition of a workspace host (agent manager). */
export type IsolationHostNotificationPayload = {
  clientId: string;
  clientName?: string | null;
  level: 'standard' | 'sandboxed' | 'sandboxed-kvm' | 'microvm';
  runtime: string;
  previousState?: string | null;
  state: string;
  reasonCode?: string | null;
  recommendedLevel?: string | null;
  revision: string;
  probedAt?: string | null;
};

/** An environment was created with weaker isolation than recommended (explicit user choice). */
export type AgentIsolationOverrideNotificationPayload = {
  agentId: string;
  agentName?: string | null;
  automaticSelection: string;
  effectiveSelection: string;
  selectedBy?: string | null;
  capabilityRevision?: string | null;
};

/** Creating a gVisor (sandboxed / sandboxed-kvm) or microVM environment failed (never retried on a weaker runtime). */
export type AgentSandboxCreationFailedNotificationPayload = {
  agentName: string;
  isolationLevel: 'sandboxed' | 'sandboxed-kvm' | 'microvm';
  runtime: string;
  error: string;
  occurredAt: string;
};

export type EnvironmentNotificationPayload = {
  id: string;
  agentId: string;
  variable?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type ChatSessionNotificationPayload = {
  id: string;
  agentId: string;
  title?: string | null;
  kind?: string | null;
  lastMessageAt?: string | Date | null;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
};

/** Agent (environment) lifecycle payload. Credentials, git remotes and chat contents are never included. */
export type AgentNotificationPayload = {
  id: string;
  clientId: string;
  name?: string | null;
  description?: string | null;
  agentType?: string | null;
  isolationLevel?: string | null;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
};

export type KnowledgeNodeNotificationPayload = {
  id: string;
  clientId: string;
  nodeType: string;
  title: string;
  parentId?: string | null;
  sortOrder?: number | null;
  longSha?: string | null;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
};

/** Notice of a pluggable provider (`provider.notice`), built by `createProviderNotifySink`. */
export type ProviderNoticePayload = {
  providerKey: string;
  /** Qualified code `<providerKey>.<code>`. */
  code: string;
  severity: 'success' | 'info' | 'warning' | 'danger';
  clientId?: string | null;
  params?: Record<string, string | number | boolean | null>;
  defaultMessage?: { en?: string; de?: string };
};

/** A provider resolved one of its notices (built by `createProviderNotifySink(...).resolve`). */
export type ProviderNoticeResolvePayload = {
  providerKey: string;
  /** Qualified code `<providerKey>.<code>`. */
  code: string;
  clientId: string | null;
  /** `<code>:<clientId | 'instance'>`. */
  resolveKey: string;
  /** "Back to normal" notice, sent only when an open notice was resolved. */
  recovery?: { defaultMessage: { en?: string; de?: string } };
};

/** Resolves the stored notices of a key; returns how many were open (the in-app registrar). */
export type ProviderNoticeResolver = (payload: ProviderNoticeResolvePayload) => Promise<number>;

export type TicketCommentNotificationPayload = {
  id: string;
  ticketId: string;
  authorUserId?: string | null;
  body: string;
  createdAt: string;
};

/**
 * Observer of published Agenstra events (event type, workspace id when the event belongs to one, the webhook payload).
 * Listeners must treat `data` as read-only.
 */
export type AgenstraNotificationListener = (
  type: AgenstraNotificationEventType,
  clientId: string | undefined,
  data: Readonly<Record<string, unknown>>,
) => void;

@Injectable()
export class AgenstraNotificationPublisher implements IIdentityNotificationPublisher {
  private readonly listeners = new Set<AgenstraNotificationListener>();
  private providerNoticeResolver: ProviderNoticeResolver | null = null;

  constructor(private readonly dispatcher: NotificationDispatcherService) {}

  /**
   * In-process observers of every published event (e.g. the action center's change signal). Listener errors never
   * affect the publisher.
   */
  addListener(listener: AgenstraNotificationListener): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  publish(type: AgenstraNotificationEventType, data: Record<string, unknown>, clientId?: string): void {
    this.dispatcher.publishFireAndForget({
      type,
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId,
      data,
    });

    for (const listener of this.listeners) {
      try {
        listener(type, clientId, data);
      } catch {
        // Observers are best effort.
      }
    }
  }

  publishClient(
    type: 'client.created' | 'client.updated' | 'client.deleted',
    client: ClientEntity | ClientResponseDto,
  ): void {
    this.publish(type, this.toClientPayload(client), client.id);
  }

  publishClientDeprovisionFailed(payload: ClientDeprovisionFailedNotificationPayload): void {
    this.publish(
      'client.deprovision_failed',
      {
        clientId: payload.clientId,
        providerType: payload.providerType,
        serverId: payload.serverId,
        reason: payload.reason,
      },
      payload.clientId,
    );
  }

  /**
   * Agent (environment) lifecycle. Explicit allowlist: the create response also carries the generated agent
   * password, which must never reach a webhook payload.
   */
  publishAgent(
    type: 'agent.created' | 'agent.updated' | 'agent.deleted' | 'agent.started' | 'agent.stopped' | 'agent.restarted',
    clientId: string,
    agent: AgentResponseDto | AgentNotificationPayload,
  ): void {
    this.publish(type, this.toAgentPayload(clientId, agent), clientId);
  }

  publishAgentAutonomyUpdated(payload: AgentAutonomyUpdatedNotificationPayload): void {
    this.publish(
      'agent.autonomy_updated',
      {
        clientId: payload.clientId,
        agentId: payload.agentId,
        enabled: payload.enabled,
        changed: [...payload.changed],
        updatedByUserId: payload.updatedByUserId ?? null,
      },
      payload.clientId,
    );
  }

  /** Instance-wide (no workspace): connections are admin managed and shared by workspaces. */
  publishConnection(
    type: 'connection.created' | 'connection.updated' | 'connection.deleted' | 'connection.test_failed',
    connection: ConnectionNotificationPayload,
  ): void {
    this.publish(type, {
      id: connection.id,
      kind: connection.kind,
      provider: connection.provider,
      lastTestStatus: connection.lastTestStatus ?? null,
      lastTestedAt: this.toIsoString(connection.lastTestedAt),
    });
  }

  /** External (Atlassian) import configuration. JQL / CQL, board and space keys and the error text are never included. */
  publishImportConfig(
    type:
      | 'import_config.created'
      | 'import_config.updated'
      | 'import_config.deleted'
      | 'import_config.run_completed'
      | 'import_config.run_failed',
    config: ExternalImportConfigEntity,
  ): void {
    this.publish(
      type,
      {
        id: config.id,
        connectionId: config.atlassianConnectionId,
        provider: config.provider,
        importKind: config.importKind,
        clientId: config.clientId,
        enabled: config.enabled,
        lastRunAt: this.toIsoString(config.lastRunAt),
        hasError: !!config.lastError,
      },
      config.clientId,
    );
  }

  /** Chat plan lifecycle. Prompt, plan markdown, summary and failure message are never included. */
  publishChatPlan(
    type: 'chat_plan.created' | 'chat_plan.updated' | 'chat_plan.executed' | 'chat_plan.failed' | 'chat_plan.canceled',
    plan: ChatPlanEntity,
  ): void {
    this.publish(
      type,
      {
        id: plan.id,
        clientId: plan.clientId,
        agentId: plan.agentId,
        chatId: plan.chatId,
        status: plan.status,
        phase: plan.phase,
        failureCode: plan.failureCode ?? null,
        createdByUserId: plan.createdByUserId ?? null,
        startedAt: this.toIsoString(plan.startedAt),
        finishedAt: this.toIsoString(plan.finishedAt),
      },
      plan.clientId,
    );
  }

  publishGraphBuildFailed(payload: GraphBuildFailedNotificationPayload): void {
    this.publish(
      'graph.build_failed',
      { clientId: payload.clientId, scope: payload.scope, failedAt: payload.failedAt },
      payload.clientId,
    );
  }

  /** Knowledge relation between a page / ticket and a page, folder or ticket. `targetId`: node id or ticket SHA. */
  publishKnowledgeRelation(
    type: 'knowledge_relation.created' | 'knowledge_relation.deleted',
    relation: KnowledgeRelationEntity,
  ): void {
    this.publish(
      type,
      {
        id: relation.id,
        clientId: relation.clientId,
        sourceType: relation.sourceType,
        sourceId: relation.sourceId,
        targetType: relation.targetType,
        targetId: relation.targetNodeId ?? relation.targetTicketLongSha ?? null,
      },
      relation.clientId,
    );
  }

  /** `instance`: controller setting (no workspace); `workspace`: workspace configuration override. Never values. */
  publishSetting(type: 'setting.updated' | 'setting.deleted', setting: SettingNotificationPayload): void {
    this.publish(
      type,
      {
        key: setting.key,
        category: setting.category ?? null,
        layer: setting.layer,
        clientId: setting.clientId ?? null,
        isSecret: setting.isSecret,
        updatedByUserId: setting.updatedByUserId ?? null,
      },
      setting.clientId ?? undefined,
    );
  }

  /** Knowledge tree node (folder / page) lifecycle. Page `content` is never included. */
  publishKnowledgeNode(
    type: 'knowledge_node.created' | 'knowledge_node.updated' | 'knowledge_node.deleted',
    node: KnowledgeNodeNotificationPayload,
  ): void {
    this.publish(type, this.toKnowledgeNodePayload(node), node.clientId);
  }

  /** `extra.previousClientId`: set when the ticket moved to another workspace (delivered to the new one). */
  publishTicket(
    type: 'ticket.created' | 'ticket.updated' | 'ticket.deleted',
    ticket: TicketResponseDto,
    extra?: { previousClientId?: string },
  ): void {
    this.publish(
      type,
      {
        ...this.toTicketPayload(ticket),
        ...(extra?.previousClientId ? { previousClientId: extra.previousClientId } : {}),
      },
      ticket.clientId,
    );
  }

  /** Scheduled agent task lifecycle (incl. approval). The prompt and title are never included. */
  publishAgentTask(
    type: 'agent_task.created' | 'agent_task.updated' | 'agent_task.deleted',
    task: AgentTaskEntity,
  ): void {
    this.publish(type, this.toAgentTaskPayload(task), task.clientId);
  }

  /** `created`: a run started; `completed`: it ended (outcome in `status`). Output and transcript are never included. */
  publishAgentTaskRun(type: 'agent_task_run.created' | 'agent_task_run.completed', run: AgentTaskRunEntity): void {
    this.publish(type, this.toAgentTaskRunPayload(run), run.clientId);
  }

  /**
   * `created`: an agent handed work to another agent; `completed`: the target answered or the handoff failed
   * (`status`); `delivery_failed`: the response could not be delivered. Title, message and response are never included.
   */
  publishAgentHandoff(
    type: 'agent_handoff.created' | 'agent_handoff.completed' | 'agent_handoff.delivery_failed',
    handoff: AgentHandoffEntity,
  ): void {
    this.publish(type, this.toAgentHandoffPayload(handoff), handoff.clientId);
  }

  /** `created`: an autonomous ticket run started; `completed`: it ended (outcome in `status`). No run summary. */
  publishTicketAutomationRun(
    type: 'ticket_automation_run.created' | 'ticket_automation_run.completed',
    run: TicketAutomationRunEntity,
  ): void {
    this.publish(type, this.toTicketAutomationRunPayload(run), run.clientId);
  }

  /** Workflow metadata only; default inputs are never included (they may carry deployment parameters). */
  publishDeploymentWorkflow(
    type: 'deployment_workflow.created' | 'deployment_workflow.updated' | 'deployment_workflow.deleted',
    workflow: DeploymentWorkflowSummary,
  ): void {
    this.publish(type, this.toDeploymentWorkflowPayload(workflow), workflow.clientId);
  }

  /** `created`: triggered through Agenstra (console / environment); `completed`: any recorded run finished. */
  publishDeploymentRun(type: 'deployment_run.created' | 'deployment_run.completed', run: DeploymentRunSummary): void {
    this.publish(type, this.toDeploymentRunPayload(run), run.clientId);
  }

  publishTicketComment(clientId: string, comment: TicketCommentResponseDto | TicketCommentNotificationPayload): void {
    this.publish('ticket.comment.created', this.toTicketCommentPayload(comment), clientId);
  }

  publishAttachment(type: 'attachment.created' | 'attachment.deleted', attachment: AttachmentResponseDto): void {
    this.publish(type, this.toAttachmentPayload(attachment), attachment.clientId);
  }

  publishChatMessage(clientId: string, payload: ChatMessageNotificationPayload): void {
    this.publish('chat_message.created', payload, clientId);
  }

  publishAgentSessionFailed(
    clientId: string,
    payload: { agentId: string; message?: string | null; code?: string | null },
  ): void {
    this.publish('agent.session_failed', payload, clientId);
  }

  publishAgentPermissionDenied(clientId: string, payload: { agentId: string; message?: string | null }): void {
    this.publish('agent.permission_denied', payload, clientId);
  }

  publishAgentChatFailed(
    clientId: string,
    payload: { agentId: string; message?: string | null; code?: string | null },
  ): void {
    this.publish('agent.chat_failed', payload, clientId);
  }

  publishMessageFilterTriggered(clientId: string, payload: MessageFilterTriggeredNotificationPayload): void {
    this.publish('message_filter.triggered', payload, clientId);
  }

  /** Agent configuration layer saved (global layer: no clientId → instance-wide delivery). */
  publishAgentConfigUpdated(payload: AgentConfigUpdatedNotificationPayload): void {
    this.publish(
      'agent_config.updated',
      { ...payload, changedFiles: [...(payload.changedFiles ?? [])] },
      payload.clientId ?? undefined,
    );
  }

  publishAgentConfigSyncFailed(payload: AgentConfigSyncFailedNotificationPayload): void {
    this.publish(
      'agent_config.sync_failed',
      {
        clientId: payload.clientId,
        agentId: payload.agentId,
        revision: payload.revision ?? null,
        target: payload.target,
        code: payload.code,
      },
      payload.clientId,
    );
  }

  publishEgressDecision(
    type: 'egress.blocked' | 'egress.observed',
    clientId: string,
    payload: EgressDecisionNotificationPayload,
  ): void {
    this.publish(type, payload, clientId);
  }

  publishEgressGuardFailed(clientId: string, payload: EgressGuardFailedNotificationPayload): void {
    this.publish('egress.guard_failed', payload, clientId);
  }

  publishEgressPolicy(
    type: 'egress.policy_applied' | 'egress.policy_failed',
    clientId: string,
    payload: EgressPolicyNotificationPayload,
  ): void {
    this.publish(type, payload, clientId);
  }

  publishIsolationHostTransition(
    type: IsolationHostTransitionType,
    clientId: string,
    payload: IsolationHostNotificationPayload,
  ): void {
    this.publish(type, payload, clientId);
  }

  publishAgentIsolationOverride(clientId: string, payload: AgentIsolationOverrideNotificationPayload): void {
    this.publish('agent.isolation_overridden', payload, clientId);
  }

  publishAgentSandboxCreationFailed(clientId: string, payload: AgentSandboxCreationFailedNotificationPayload): void {
    this.publish('agent.sandbox_creation_failed', payload, clientId);
  }

  publishEnvironmentVariable(
    type: 'environment_variable.created' | 'environment_variable.updated' | 'environment_variable.deleted',
    clientId: string,
    environment: EnvironmentVariableResponseDto | EnvironmentNotificationPayload,
  ): void {
    this.publish(type, this.toEnvironmentPayload(environment), clientId);
  }

  publishChatSession(
    type: 'chat_session.created' | 'chat_session.updated' | 'chat_session.deleted',
    clientId: string,
    chatSession: ChatSessionResponseDto | ChatSessionNotificationPayload,
  ): void {
    this.publish(type, this.toChatSessionPayload(chatSession), clientId);
  }

  /**
   * Notice of a pluggable provider (provisioning, context import). `code` is already qualified
   * (`<providerKey>.<code>`); params are primitives only (see {@link ProviderNoticePayload}).
   */
  publishProviderNotice(payload: ProviderNoticePayload): void {
    this.publish(
      'provider.notice',
      {
        providerKey: payload.providerKey,
        code: payload.code,
        severity: payload.severity,
        clientId: payload.clientId ?? null,
        params: { ...(payload.params ?? {}) },
        ...(payload.defaultMessage ? { defaultMessage: { ...payload.defaultMessage } } : {}),
      },
      payload.clientId ?? undefined,
    );
  }

  /** Set by the in-app registrar: resolves stored provider notices. Returns the unregister function. */
  setProviderNoticeResolver(resolver: ProviderNoticeResolver): () => void {
    this.providerNoticeResolver = resolver;

    return () => {
      if (this.providerNoticeResolver === resolver) {
        this.providerNoticeResolver = null;
      }
    };
  }

  /**
   * A provider resolved one of its notices: resolves the stored notices and publishes `provider.notice_resolved` only
   * when something was open (a repeated "all good" stays silent). Never throws.
   */
  resolveProviderNotice(payload: ProviderNoticeResolvePayload): void {
    const resolver = this.providerNoticeResolver;

    if (!resolver) {
      return;
    }

    void Promise.resolve()
      .then(() => resolver(payload))
      .then((resolved) => {
        if (resolved > 0) {
          this.publish(
            'provider.notice_resolved',
            {
              providerKey: payload.providerKey,
              code: payload.code,
              clientId: payload.clientId ?? null,
              resolveKey: payload.resolveKey,
              resolvedCount: resolved,
            },
            payload.clientId ?? undefined,
          );
        }
      })
      .catch(() => undefined);
  }

  publishUserCreated(data: Record<string, unknown>): void {
    this.publish('user.created', data);
  }

  publishUserUpdated(data: Record<string, unknown>): void {
    this.publish('user.updated', data);
  }

  publishUserDeleted(data: Record<string, unknown>): void {
    this.publish('user.deleted', data);
  }

  publishMcpSettingsUpdated(data: Record<string, unknown>): void {
    this.publish('mcp.settings_updated', data);
  }

  publishClientUserCreated(data: Record<string, unknown>, clientId: string): void {
    this.publish('client_user.created', data, clientId);
  }

  publishClientUserDeleted(data: Record<string, unknown>, clientId: string): void {
    this.publish('client_user.deleted', data, clientId);
  }

  private toClientPayload(client: ClientEntity | ClientResponseDto): Record<string, unknown> {
    return {
      id: client.id,
      name: client.name,
      description: client.description ?? null,
      endpoint: client.endpoint,
      authenticationType: client.authenticationType,
      createdAt: client.createdAt instanceof Date ? client.createdAt.toISOString() : client.createdAt,
      updatedAt: client.updatedAt instanceof Date ? client.updatedAt.toISOString() : client.updatedAt,
    };
  }

  private toAgentPayload(
    clientId: string,
    agent: AgentResponseDto | AgentNotificationPayload,
  ): Record<string, unknown> {
    const isolationLevel =
      'isolationLevel' in agent
        ? (agent.isolationLevel ?? null)
        : 'isolation' in agent
          ? (agent.isolation?.level ?? null)
          : null;

    return {
      id: agent.id,
      clientId,
      name: agent.name ?? null,
      description: agent.description ?? null,
      agentType: agent.agentType ?? null,
      isolationLevel,
      createdAt: this.toIsoString(agent.createdAt),
      updatedAt: this.toIsoString(agent.updatedAt),
    };
  }

  private toKnowledgeNodePayload(node: KnowledgeNodeNotificationPayload): Record<string, unknown> {
    return {
      id: node.id,
      clientId: node.clientId,
      nodeType: node.nodeType,
      title: node.title,
      parentId: node.parentId ?? null,
      sortOrder: node.sortOrder ?? null,
      longSha: node.longSha ?? null,
      createdAt: this.toIsoString(node.createdAt),
      updatedAt: this.toIsoString(node.updatedAt),
    };
  }

  private toDeploymentWorkflowPayload(workflow: DeploymentWorkflowSummary): Record<string, unknown> {
    return {
      id: workflow.id,
      clientId: workflow.clientId,
      connectionId: workflow.connectionId,
      provider: workflow.provider,
      name: workflow.name,
      repository: workflow.repository,
      workflow: workflow.workflow,
      defaultRef: workflow.defaultRef,
      scope: workflow.scope,
      agentIds: workflow.agentIds,
      agentTriggerEnabled: workflow.agentTriggerEnabled,
      enabled: workflow.enabled,
      approvalStatus: workflow.approvalStatus,
      approvedAt: workflow.approvedAt,
      createdBy: workflow.createdBy,
      updatedBy: workflow.updatedBy,
      createdByAgentId: workflow.createdByAgentId,
      createdAt: workflow.createdAt,
      updatedAt: workflow.updatedAt,
    };
  }

  private toDeploymentRunPayload(run: DeploymentRunSummary): Record<string, unknown> {
    return {
      id: run.id,
      clientId: run.clientId,
      workflowId: run.workflowId,
      workflowName: run.workflowName,
      agentId: run.agentId,
      providerRunId: run.providerRunId,
      status: run.status,
      conclusion: run.conclusion,
      ref: run.ref,
      sha: run.sha,
      url: run.url,
      triggeredBy: run.triggeredBy,
      triggeredByUserId: run.triggeredByUserId,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
      createdAt: run.createdAt,
    };
  }

  private toTicketPayload(ticket: TicketResponseDto): Record<string, unknown> {
    return {
      id: ticket.id,
      clientId: ticket.clientId,
      parentId: ticket.parentId ?? null,
      title: ticket.title,
      priority: ticket.priority,
      status: ticket.status,
      createdByUserId: ticket.createdByUserId ?? null,
      preferredChatAgentId: ticket.preferredChatAgentId ?? null,
      automationEligible: ticket.automationEligible,
      createdAt: ticket.createdAt instanceof Date ? ticket.createdAt.toISOString() : ticket.createdAt,
      updatedAt: ticket.updatedAt instanceof Date ? ticket.updatedAt.toISOString() : ticket.updatedAt,
    };
  }

  private toAgentTaskPayload(task: AgentTaskEntity): Record<string, unknown> {
    return {
      id: task.id,
      clientId: task.clientId,
      agentId: task.agentId,
      cronExpression: task.cronExpression,
      timezone: task.timezone,
      enabled: task.enabled,
      approvalStatus: task.approvedAt ? 'approved' : 'pending',
      approvedAt: this.toIsoString(task.approvedAt),
      approvedByUserId: task.approvedByUserId ?? null,
      createdByType: task.createdByType,
      updatedByType: task.updatedByType,
      allowedHandoffAgentIds: [...(task.allowedHandoffAgentIds ?? [])],
      allowedContentWrites: [...(task.allowedContentWrites ?? [])],
      allowedDeploymentOperations: [...(task.allowedDeploymentOperations ?? [])],
      nextRunAt: this.toIsoString(task.nextRunAt),
      createdAt: this.toIsoString(task.createdAt),
      updatedAt: this.toIsoString(task.updatedAt),
    };
  }

  private toAgentTaskRunPayload(run: AgentTaskRunEntity): Record<string, unknown> {
    return {
      id: run.id,
      taskId: run.taskId,
      clientId: run.clientId,
      agentId: run.agentId,
      trigger: run.trigger,
      status: run.status,
      failed: run.status === 'failed',
      scheduledFor: this.toIsoString(run.scheduledFor),
      startedAt: this.toIsoString(run.startedAt),
      finishedAt: this.toIsoString(run.finishedAt),
    };
  }

  private toAgentHandoffPayload(handoff: AgentHandoffEntity): Record<string, unknown> {
    return {
      id: handoff.id,
      clientId: handoff.clientId,
      sourceAgentId: handoff.sourceAgentId,
      targetAgentId: handoff.targetAgentId,
      sourceChatId: handoff.sourceChatId ?? null,
      targetChatId: handoff.targetChatId ?? null,
      sourceTaskId: handoff.sourceTaskId ?? null,
      sourceTaskRunId: handoff.sourceTaskRunId ?? null,
      parentHandoffId: handoff.parentHandoffId ?? null,
      depth: handoff.depth,
      status: handoff.status,
      deliveryAttempts: handoff.deliveryAttempts ?? 0,
      delivered: !!handoff.deliveredAt,
      deliveryFailed: !!handoff.deliveryFailureMessage,
      startedAt: this.toIsoString(handoff.startedAt),
      finishedAt: this.toIsoString(handoff.finishedAt),
      deliveredAt: this.toIsoString(handoff.deliveredAt),
      createdAt: this.toIsoString(handoff.createdAt),
    };
  }

  private toTicketAutomationRunPayload(run: TicketAutomationRunEntity): Record<string, unknown> {
    return {
      id: run.id,
      ticketId: run.ticketId,
      clientId: run.clientId,
      agentId: run.agentId,
      status: run.status,
      phase: run.phase,
      failureCode: run.failureCode ?? null,
      cancellationReason: run.cancellationReason ?? null,
      branchName: run.branchName ?? null,
      baseBranch: run.baseBranch ?? null,
      iterationCount: run.iterationCount ?? 0,
      verificationPassed: run.verificationPassed ?? null,
      startedAt: this.toIsoString(run.startedAt),
      finishedAt: this.toIsoString(run.finishedAt),
    };
  }

  private toTicketCommentPayload(
    comment: TicketCommentResponseDto | TicketCommentNotificationPayload,
  ): Record<string, unknown> {
    return {
      id: comment.id,
      ticketId: comment.ticketId,
      authorUserId: 'authorUserId' in comment ? (comment.authorUserId ?? null) : null,
      body: comment.body,
      createdAt: this.toIsoString(comment.createdAt),
    };
  }

  private toAttachmentPayload(attachment: AttachmentResponseDto): Record<string, unknown> {
    return {
      id: attachment.id,
      clientId: attachment.clientId,
      ownerType: attachment.ownerType,
      ownerId: attachment.ownerId,
      fileName: attachment.fileName,
      contentType: attachment.contentType,
      byteSize: attachment.byteSize,
      contentSha256: attachment.contentSha256,
      createdByUserId: attachment.createdByUserId ?? null,
      createdAt: this.toIsoString(attachment.createdAt),
    };
  }

  private toEnvironmentPayload(
    environment: EnvironmentVariableResponseDto | EnvironmentNotificationPayload,
  ): Record<string, unknown> {
    return {
      id: environment.id,
      agentId: environment.agentId,
      variable: 'variable' in environment ? (environment.variable ?? null) : null,
      createdAt: this.toIsoString(environment.createdAt),
      updatedAt: this.toIsoString(environment.updatedAt),
    };
  }

  private toChatSessionPayload(
    chatSession: ChatSessionResponseDto | ChatSessionNotificationPayload,
  ): Record<string, unknown> {
    return {
      id: chatSession.id,
      agentId: chatSession.agentId,
      title: 'title' in chatSession ? (chatSession.title ?? null) : null,
      kind: 'kind' in chatSession ? (chatSession.kind ?? null) : null,
      lastMessageAt: this.toIsoString('lastMessageAt' in chatSession ? chatSession.lastMessageAt : null),
      createdAt: this.toIsoString(chatSession.createdAt),
      updatedAt: this.toIsoString(chatSession.updatedAt),
    };
  }

  private toIsoString(value: Date | string | null | undefined): string | null {
    if (value == null) {
      return null;
    }

    return value instanceof Date ? value.toISOString() : value;
  }
}
