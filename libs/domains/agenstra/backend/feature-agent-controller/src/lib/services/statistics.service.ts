import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import { ClientUserRole, UserRole } from '@forepath/identity/backend';
import { incrementCounter } from '@forepath/shared/backend/util-otel/metrics';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { FilterDropDirection } from '../entities/statistics-chat-filter-drop.entity';
import { FilterFlagDirection } from '../entities/statistics-chat-filter-flag.entity';
import { ChatDirection, StatisticsInteractionKind } from '../entities/statistics-chat-io.entity';
import type { StatisticsEgressEventEntity } from '../entities/statistics-egress-event.entity';
import { StatisticsEntityEventType, StatisticsEntityType } from '../entities/statistics-entity-event.entity';
import {
  StatisticsSecurityRepository,
  type NewStatisticsEgressEvent,
} from '../repositories/statistics-security.repository';
import { StatisticsRepository } from '../repositories/statistics.repository';
import {
  mapAgentToSearchDocument,
  mapChatIoToSearchDocument,
  mapEgressEventToSearchDocument,
  mapFilterDropToSearchDocument,
  mapFilterFlagToSearchDocument,
} from '../search/agenstra-search-document.mapper';
import { AgenstraSearchIndexService } from '../search/agenstra-search-index.service';
import {
  normaliseEgressDecisionLabel,
  normaliseEgressKindLabel,
  normaliseEgressRuleLabel,
  normaliseFilterTypeLabel,
} from '../utils/agenstra-metrics.utils';
import { sanitizeProviderMetadata } from '../utils/statistics-metadata-sanitizer';

/**
 * Service for recording persistent statistics. Fire-and-forget pattern:
 * records are written asynchronously and errors are logged without blocking.
 */
@Injectable()
export class StatisticsService {
  private readonly logger = new Logger(StatisticsService.name);
  private readonly otelMeterName = 'forepath.agenstra';

  constructor(
    private readonly statisticsRepository: StatisticsRepository,
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly searchIndex: AgenstraSearchIndexService,
    private readonly securityRepository: StatisticsSecurityRepository,
  ) {}

  /**
   * Record egress guard decisions ingested from an agent manager (idempotent per manager `seq`).
   * Returns the rows that were newly stored (already ingested rows are skipped).
   */
  async recordEgressEvents(
    clientId: string,
    events: ReadonlyArray<{
      seq: string;
      agentId: string;
      kind: string;
      decision: string;
      host?: string | null;
      rule?: string | null;
      matchedEntry?: string | null;
      matchedSource?: string | null;
      method?: string | null;
      httpStatus?: number | null;
      sampleUrl?: string | null;
      count: number;
      bytesIn?: number;
      bytesOut?: number;
      mode?: string | null;
      policyRevision?: string | null;
      message?: string | null;
      firstSeenAt: Date | string;
      lastSeenAt: Date | string;
    }>,
  ): Promise<Array<StatisticsEgressEventEntity & { originalAgentId: string }>> {
    if (events.length === 0) {
      return [];
    }

    const client = await this.clientsRepository.findById(clientId);

    if (!client) {
      throw new Error(`Client ${clientId} not found`);
    }

    const statisticsClient = await this.statisticsRepository.upsertStatisticsClient(clientId, {
      name: client.name,
      endpoint: client.endpoint,
      authenticationType: client.authenticationType,
    });
    const agentShadowIds = new Map<string, string>();

    for (const agentId of new Set(events.map((event) => event.agentId))) {
      const shadow = await this.statisticsRepository.upsertStatisticsAgent(agentId, statisticsClient.id, {});

      agentShadowIds.set(agentId, shadow.id);
    }

    const text = (value: string | null | undefined, max: number) => (value ? value.slice(0, max) : null);
    const rows: NewStatisticsEgressEvent[] = events.map((event) => ({
      statisticsAgentId: agentShadowIds.get(event.agentId),
      statisticsClientId: statisticsClient.id,
      sourceSeq: String(event.seq),
      kind: String(event.kind).slice(0, 16),
      decision: String(event.decision).slice(0, 16),
      host: text(event.host, 255),
      rule: text(event.rule, 32),
      matchedEntry: text(event.matchedEntry, 255),
      matchedSource: text(event.matchedSource, 16),
      method: text(event.method, 32),
      httpStatus: typeof event.httpStatus === 'number' ? event.httpStatus : null,
      sampleUrl: text(event.sampleUrl, 2048),
      count: Math.max(1, Math.min(Number(event.count) || 1, 2_147_483_647)),
      bytesIn: String(Math.max(0, Number(event.bytesIn) || 0)),
      bytesOut: String(Math.max(0, Number(event.bytesOut) || 0)),
      mode: text(event.mode, 16),
      policyRevision: text(event.policyRevision, 64),
      message: text(event.message, 2000),
      firstSeenAt: new Date(event.firstSeenAt),
      occurredAt: new Date(event.lastSeenAt),
    }));
    const inserted = await this.securityRepository.insertEgressEvents(rows);
    const originalAgentByShadow = new Map(
      [...agentShadowIds.entries()].map(([original, shadow]) => [shadow, original]),
    );

    for (const row of inserted) {
      const originalAgentId = row.statisticsAgentId ? originalAgentByShadow.get(row.statisticsAgentId) : undefined;

      void this.searchIndex.upsertSafe('egress-events', mapEgressEventToSearchDocument(row, clientId, originalAgentId));
      incrementCounter(
        this.otelMeterName,
        'agenstra.egress.decisions',
        {
          client_id: clientId,
          kind: normaliseEgressKindLabel(row.kind),
          decision: normaliseEgressDecisionLabel(row.decision),
          rule: normaliseEgressRuleLabel(row.rule),
        },
        row.count,
      );
    }

    return inserted.map((row) => ({
      ...row,
      originalAgentId: (row.statisticsAgentId && originalAgentByShadow.get(row.statisticsAgentId)) || '',
    }));
  }

  /**
   * Record chat input (user message). Ensures shadow entries exist.
   */
  async recordChatInput(
    clientId: string,
    agentId: string,
    wordCount: number,
    charCount: number,
    userId?: string,
    interactionKind: StatisticsInteractionKind = StatisticsInteractionKind.CHAT,
  ): Promise<void> {
    try {
      const { statisticsClientId, statisticsAgentId, statisticsUserId } = await this.ensureShadowEntries(
        clientId,
        agentId,
        userId,
      );

      await this.statisticsRepository
        .createStatisticsChatIo({
          statisticsAgentId,
          statisticsClientId,
          statisticsUserId,
          direction: ChatDirection.INPUT,
          interactionKind,
          wordCount,
          charCount,
          occurredAt: new Date(),
        })
        .then((row) => {
          void this.searchIndex.upsertSafe('chat-io', mapChatIoToSearchDocument(row, clientId));
        });
      this.recordChatMessageOtel(clientId, ChatDirection.INPUT, interactionKind);
    } catch (error) {
      this.logger.warn(`Failed to record chat input: ${(error as Error).message}`);
    }
  }

  /**
   * Record chat output (agent response). Ensures shadow entries exist.
   */
  async recordChatOutput(
    clientId: string,
    agentId: string,
    wordCount: number,
    charCount: number,
    userId?: string,
    interactionKind: StatisticsInteractionKind = StatisticsInteractionKind.CHAT,
    usage?: {
      inputTokens?: number;
      outputTokens?: number;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      cacheWriteTokens?: number;
      costUsd?: number;
    },
  ): Promise<void> {
    try {
      const { statisticsClientId, statisticsAgentId, statisticsUserId } = await this.ensureShadowEntries(
        clientId,
        agentId,
        userId,
      );

      await this.statisticsRepository
        .createStatisticsChatIo({
          statisticsAgentId,
          statisticsClientId,
          statisticsUserId,
          direction: ChatDirection.OUTPUT,
          interactionKind,
          wordCount,
          charCount,
          inputTokens: usage?.inputTokens,
          outputTokens: usage?.outputTokens,
          reasoningTokens: usage?.reasoningTokens,
          cacheReadTokens: usage?.cacheReadTokens,
          cacheWriteTokens: usage?.cacheWriteTokens,
          costUsd: usage?.costUsd,
          occurredAt: new Date(),
        })
        .then((row) => {
          void this.searchIndex.upsertSafe('chat-io', mapChatIoToSearchDocument(row, clientId));
        });
      this.recordChatMessageOtel(clientId, ChatDirection.OUTPUT, interactionKind);
    } catch (error) {
      this.logger.warn(`Failed to record chat output: ${(error as Error).message}`);
    }
  }

  /**
   * Record auto-context enrichment application counts per turn.
   * Stores injected section count in wordCount and combined character volume in charCount.
   */
  async recordAutoContextEnrichment(
    clientId: string,
    agentId: string,
    sectionsInjected: number,
    charsInjected: number,
  ): Promise<void> {
    await this.recordChatOutput(
      clientId,
      agentId,
      sectionsInjected,
      charsInjected,
      undefined,
      StatisticsInteractionKind.AUTO_CONTEXT_ENRICHMENT,
    );
  }

  /**
   * Record a chat message that was filtered/dropped. For outgoing drops,
   * wordCount/charCount may be 0 when not available from agent-manager.
   */
  async recordChatFilterDrop(
    clientId: string,
    agentId: string,
    filterType: string,
    filterDisplayName: string,
    direction: FilterDropDirection,
    wordCount: number,
    charCount: number,
    userId?: string,
    filterReason?: string,
  ): Promise<void> {
    try {
      const { statisticsClientId, statisticsAgentId, statisticsUserId } = await this.ensureShadowEntries(
        clientId,
        agentId,
        userId,
      );

      await this.statisticsRepository
        .createStatisticsChatFilterDrop({
          statisticsAgentId,
          statisticsClientId,
          statisticsUserId,
          filterType,
          filterDisplayName,
          filterReason,
          direction,
          wordCount,
          charCount,
          occurredAt: new Date(),
        })
        .then((row) => {
          void this.searchIndex.upsertSafe('filter-drops', mapFilterDropToSearchDocument(row, clientId));
        });
      incrementCounter(this.otelMeterName, 'agenstra.chat.filter_drops', {
        client_id: clientId,
        direction,
        filter_type: normaliseFilterTypeLabel(filterType),
      });
    } catch (error) {
      this.logger.warn(`Failed to record chat filter drop: ${(error as Error).message}`);
    }
  }

  /**
   * Record a chat message that was flagged/modified by a filter but NOT dropped.
   * These messages were allowed through (possibly modified) and appear in Chat I/O.
   */
  async recordChatFilterFlag(
    clientId: string,
    agentId: string,
    filterType: string,
    filterDisplayName: string,
    direction: FilterFlagDirection,
    wordCount: number,
    charCount: number,
    userId?: string,
    filterReason?: string,
  ): Promise<void> {
    try {
      const { statisticsClientId, statisticsAgentId, statisticsUserId } = await this.ensureShadowEntries(
        clientId,
        agentId,
        userId,
      );

      await this.statisticsRepository
        .createStatisticsChatFilterFlag({
          statisticsAgentId,
          statisticsClientId,
          statisticsUserId,
          filterType,
          filterDisplayName,
          filterReason,
          direction,
          wordCount,
          charCount,
          occurredAt: new Date(),
        })
        .then((row) => {
          void this.searchIndex.upsertSafe('filter-flags', mapFilterFlagToSearchDocument(row, clientId));
        });
      incrementCounter(this.otelMeterName, 'agenstra.chat.filter_flags', {
        client_id: clientId,
        direction,
        filter_type: normaliseFilterTypeLabel(filterType),
      });
    } catch (error) {
      this.logger.warn(`Failed to record chat filter flag: ${(error as Error).message}`);
    }
  }

  /**
   * Record entity created. Creates shadow entry first, then event.
   */
  async recordEntityCreated(
    entityType: StatisticsEntityType,
    originalEntityId: string,
    metadata: Record<string, unknown>,
    userId?: string,
  ): Promise<void> {
    try {
      const now = new Date();
      let statisticsUserId: string | undefined;

      if (userId) {
        const shadowUser = await this.statisticsRepository.upsertStatisticsUser(
          userId,
          (metadata.role as string) ?? UserRole.USER,
        );

        statisticsUserId = shadowUser.id;
      }

      switch (entityType) {
        case StatisticsEntityType.USER: {
          const shadowUser = await this.statisticsRepository.upsertStatisticsUser(
            originalEntityId,
            (metadata.role as string) ?? UserRole.USER,
          );

          await this.statisticsRepository.createStatisticsEntityEvent({
            eventType: StatisticsEntityEventType.CREATED,
            entityType: StatisticsEntityType.USER,
            originalEntityId,
            statisticsUserId,
            statisticsUsersId: shadowUser.id,
            occurredAt: now,
          });
          break;
        }

        case StatisticsEntityType.CLIENT: {
          const client = await this.clientsRepository.findById(originalEntityId);

          if (!client) {
            this.logger.warn(`Cannot record client created: client ${originalEntityId} not found`);

            return;
          }

          const shadowClient = await this.statisticsRepository.upsertStatisticsClient(originalEntityId, {
            name: client.name,
            endpoint: client.endpoint,
            authenticationType: client.authenticationType,
          });

          await this.statisticsRepository.createStatisticsEntityEvent({
            eventType: StatisticsEntityEventType.CREATED,
            entityType: StatisticsEntityType.CLIENT,
            originalEntityId,
            statisticsUserId,
            statisticsClientsId: shadowClient.id,
            occurredAt: now,
          });
          break;
        }

        case StatisticsEntityType.AGENT: {
          const statisticsClient = await this.statisticsRepository.findStatisticsClientByOriginalId(
            metadata.clientId as string,
          );

          if (!statisticsClient) {
            this.logger.warn(`Cannot record agent created: statistics client for ${metadata.clientId} not found`);

            return;
          }

          const shadowAgent = await this.statisticsRepository.upsertStatisticsAgent(
            originalEntityId,
            statisticsClient.id,
            {
              agentType: metadata.agentType as string,
              name: metadata.name as string,
              description: metadata.description as string,
            },
          );

          await this.statisticsRepository.createStatisticsEntityEvent({
            eventType: StatisticsEntityEventType.CREATED,
            entityType: StatisticsEntityType.AGENT,
            originalEntityId,
            statisticsUserId,
            statisticsAgentsId: shadowAgent.id,
            occurredAt: now,
          });
          void this.searchIndex.upsertSafe(
            'agents',
            mapAgentToSearchDocument(shadowAgent, metadata.clientId as string),
          );
          break;
        }

        case StatisticsEntityType.CLIENT_USER: {
          const statisticsClient = await this.statisticsRepository.findStatisticsClientByOriginalId(
            metadata.clientId as string,
          );
          const statisticsUser = await this.statisticsRepository.findStatisticsUserByOriginalId(
            metadata.userId as string,
          );

          if (!statisticsClient || !statisticsUser) {
            this.logger.warn(
              `Cannot record client-user created: shadow client or user not found (clientId=${metadata.clientId}, userId=${metadata.userId})`,
            );

            return;
          }

          const shadowClientUser = await this.statisticsRepository.createStatisticsClientUser({
            originalClientUserId: originalEntityId,
            statisticsClientId: statisticsClient.id,
            statisticsUserId: statisticsUser.id,
            role: (metadata.role as string) ?? ClientUserRole.USER,
          });

          await this.statisticsRepository.createStatisticsEntityEvent({
            eventType: StatisticsEntityEventType.CREATED,
            entityType: StatisticsEntityType.CLIENT_USER,
            originalEntityId,
            statisticsUserId,
            statisticsClientUsersId: shadowClientUser.id,
            occurredAt: now,
          });
          break;
        }

        case StatisticsEntityType.PROVISIONING_REFERENCE: {
          const statisticsClient = await this.statisticsRepository.findStatisticsClientByOriginalId(
            metadata.clientId as string,
          );

          if (!statisticsClient) {
            this.logger.warn(
              `Cannot record provisioning reference created: statistics client for ${metadata.clientId} not found`,
            );

            return;
          }

          const sanitizedMetadata = sanitizeProviderMetadata(metadata.providerMetadata as string);
          const shadowProv = await this.statisticsRepository.createStatisticsProvisioningReference({
            originalProvisioningReferenceId: originalEntityId,
            statisticsClientId: statisticsClient.id,
            providerType: metadata.providerType as string,
            serverId: metadata.serverId as string,
            serverName: metadata.serverName as string,
            publicIp: metadata.publicIp as string,
            privateIp: metadata.privateIp as string,
            providerMetadata: sanitizedMetadata !== '{}' ? sanitizedMetadata : undefined,
          });

          await this.statisticsRepository.createStatisticsEntityEvent({
            eventType: StatisticsEntityEventType.CREATED,
            entityType: StatisticsEntityType.PROVISIONING_REFERENCE,
            originalEntityId,
            statisticsUserId,
            statisticsProvisioningReferencesId: shadowProv.id,
            occurredAt: now,
          });
          break;
        }

        case StatisticsEntityType.DEPLOYMENT_WORKFLOW:
        case StatisticsEntityType.DEPLOYMENT_RUN:
          await this.recordWorkspaceEntityEvent(
            StatisticsEntityEventType.CREATED,
            entityType,
            originalEntityId,
            metadata,
            statisticsUserId,
            now,
          );
          break;
      }
    } catch (error) {
      this.logger.warn(`Failed to record entity created: ${(error as Error).message}`);
    }
  }

  /**
   * Record entity updated. Upserts shadow entry to reflect new state, then creates event.
   */
  async recordEntityUpdated(
    entityType: StatisticsEntityType,
    originalEntityId: string,
    metadata: Record<string, unknown>,
    userId?: string,
  ): Promise<void> {
    try {
      const now = new Date();
      let statisticsUserId: string | undefined;

      if (userId) {
        const shadowUser = await this.statisticsRepository.findStatisticsUserByOriginalId(userId);

        if (shadowUser) statisticsUserId = shadowUser.id;
      }

      switch (entityType) {
        case StatisticsEntityType.USER: {
          const shadowUser = await this.statisticsRepository.upsertStatisticsUser(
            originalEntityId,
            (metadata.role as string) ?? UserRole.USER,
          );

          await this.statisticsRepository.createStatisticsEntityEvent({
            eventType: StatisticsEntityEventType.UPDATED,
            entityType: StatisticsEntityType.USER,
            originalEntityId,
            statisticsUserId,
            statisticsUsersId: shadowUser.id,
            occurredAt: now,
          });
          break;
        }

        case StatisticsEntityType.CLIENT: {
          const client = await this.clientsRepository.findById(originalEntityId);

          if (!client) {
            this.logger.warn(`Cannot record client updated: client ${originalEntityId} not found`);

            return;
          }

          const shadowClient = await this.statisticsRepository.upsertStatisticsClient(originalEntityId, {
            name: client.name,
            endpoint: client.endpoint,
            authenticationType: client.authenticationType,
          });

          await this.statisticsRepository.createStatisticsEntityEvent({
            eventType: StatisticsEntityEventType.UPDATED,
            entityType: StatisticsEntityType.CLIENT,
            originalEntityId,
            statisticsUserId,
            statisticsClientsId: shadowClient.id,
            occurredAt: now,
          });
          break;
        }

        case StatisticsEntityType.AGENT: {
          const statisticsClient = await this.statisticsRepository.findStatisticsClientByOriginalId(
            metadata.clientId as string,
          );

          if (!statisticsClient) {
            this.logger.warn(`Cannot record agent updated: statistics client for ${metadata.clientId} not found`);

            return;
          }

          const shadowAgent = await this.statisticsRepository.upsertStatisticsAgent(
            originalEntityId,
            statisticsClient.id,
            {
              agentType: metadata.agentType as string,
              name: metadata.name as string,
              description: metadata.description as string,
            },
          );

          await this.statisticsRepository.createStatisticsEntityEvent({
            eventType: StatisticsEntityEventType.UPDATED,
            entityType: StatisticsEntityType.AGENT,
            originalEntityId,
            statisticsUserId,
            statisticsAgentsId: shadowAgent.id,
            occurredAt: now,
          });
          break;
        }

        case StatisticsEntityType.CLIENT_USER:
        case StatisticsEntityType.PROVISIONING_REFERENCE:
          this.logger.debug(`Entity update events not implemented for ${entityType}`);
          break;

        case StatisticsEntityType.DEPLOYMENT_WORKFLOW:
        case StatisticsEntityType.DEPLOYMENT_RUN:
          await this.recordWorkspaceEntityEvent(
            StatisticsEntityEventType.UPDATED,
            entityType,
            originalEntityId,
            metadata,
            statisticsUserId,
            now,
          );
          break;
      }
    } catch (error) {
      this.logger.warn(`Failed to record entity updated: ${(error as Error).message}`);
    }
  }

  /**
   * Record entity deleted. Shadow entries are retained for historical reference.
   */
  async recordEntityDeleted(
    entityType: StatisticsEntityType,
    originalEntityId: string,
    userId?: string,
    /** Workspace scoped entities (deployment workflows / runs): `{ clientId, agentId? }` of the deleted row. */
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    try {
      const now = new Date();
      let statisticsUserId: string | undefined;

      if (userId) {
        const shadowUser = await this.statisticsRepository.findStatisticsUserByOriginalId(userId);

        if (shadowUser) statisticsUserId = shadowUser.id;
      }

      let statisticsUsersId: string | undefined;
      let statisticsClientsId: string | undefined;
      let statisticsAgentsId: string | undefined;
      let statisticsClientUsersId: string | undefined;
      let statisticsProvisioningReferencesId: string | undefined;

      if (entityType === StatisticsEntityType.USER) {
        const shadow = await this.statisticsRepository.findStatisticsUserByOriginalId(originalEntityId);

        if (shadow) statisticsUsersId = shadow.id;
      } else if (entityType === StatisticsEntityType.CLIENT) {
        const shadow = await this.statisticsRepository.findStatisticsClientByOriginalId(originalEntityId);

        if (shadow) statisticsClientsId = shadow.id;
      }
      // For agent, client_user, provisioning_reference - we don't resolve shadow by originalEntityId
      // since the original may already be deleted. The event stores originalEntityId for correlation.

      if (this.isWorkspaceScopedEntityType(entityType) && metadata) {
        const shadows = await this.resolveWorkspaceShadows(metadata);

        statisticsClientsId = shadows.statisticsClientsId;
        statisticsAgentsId = shadows.statisticsAgentsId;
      }

      await this.statisticsRepository.createStatisticsEntityEvent({
        eventType: StatisticsEntityEventType.DELETED,
        entityType,
        originalEntityId,
        statisticsUserId,
        statisticsUsersId,
        statisticsClientsId,
        statisticsAgentsId,
        statisticsClientUsersId,
        statisticsProvisioningReferencesId,
        occurredAt: now,
      });
    } catch (error) {
      this.logger.warn(`Failed to record entity deleted: ${(error as Error).message}`);
    }
  }

  private isWorkspaceScopedEntityType(entityType: StatisticsEntityType): boolean {
    return (
      entityType === StatisticsEntityType.DEPLOYMENT_WORKFLOW || entityType === StatisticsEntityType.DEPLOYMENT_RUN
    );
  }

  /**
   * Events of workspace scoped entities (deployment workflows / runs) link the workspace shadow (so workspace audit
   * filters include them) and, when known, the environment shadow. `metadata.clientId` is required.
   */
  private async recordWorkspaceEntityEvent(
    eventType: StatisticsEntityEventType,
    entityType: StatisticsEntityType,
    originalEntityId: string,
    metadata: Record<string, unknown>,
    statisticsUserId: string | undefined,
    occurredAt: Date,
  ): Promise<void> {
    const shadows = await this.resolveWorkspaceShadows(metadata);

    if (!shadows.statisticsClientsId) {
      this.logger.warn(`Cannot record ${entityType} ${eventType}: workspace ${String(metadata.clientId)} not found`);

      return;
    }

    await this.statisticsRepository.createStatisticsEntityEvent({
      eventType,
      entityType,
      originalEntityId,
      statisticsUserId,
      statisticsClientsId: shadows.statisticsClientsId,
      statisticsAgentsId: shadows.statisticsAgentsId,
      occurredAt,
    });
  }

  /** Workspace shadow (created from the live workspace when missing) and the existing environment shadow. */
  private async resolveWorkspaceShadows(
    metadata: Record<string, unknown>,
  ): Promise<{ statisticsClientsId?: string; statisticsAgentsId?: string }> {
    const clientId = typeof metadata.clientId === 'string' ? metadata.clientId : undefined;

    if (!clientId) {
      return {};
    }

    let statisticsClient = await this.statisticsRepository.findStatisticsClientByOriginalId(clientId);

    if (!statisticsClient) {
      const client = await this.clientsRepository.findById(clientId);

      if (!client) {
        return {};
      }

      statisticsClient = await this.statisticsRepository.upsertStatisticsClient(clientId, {
        name: client.name,
        endpoint: client.endpoint,
        authenticationType: client.authenticationType,
      });
    }

    const agentId = typeof metadata.agentId === 'string' ? metadata.agentId : undefined;
    const statisticsAgent = agentId
      ? await this.statisticsRepository.findStatisticsAgentByOriginalId(agentId, statisticsClient.id)
      : null;

    return { statisticsClientsId: statisticsClient.id, statisticsAgentsId: statisticsAgent?.id };
  }

  /**
   * Ensure shadow entries exist for client, agent, and optionally user.
   * Returns shadow IDs for recording chat events.
   */
  private async ensureShadowEntries(
    clientId: string,
    agentId: string,
    userId?: string,
  ): Promise<{
    statisticsClientId: string;
    statisticsAgentId: string;
    statisticsUserId?: string;
  }> {
    const client = await this.clientsRepository.findById(clientId);

    if (!client) {
      throw new Error(`Client ${clientId} not found`);
    }

    const statisticsClient = await this.statisticsRepository.upsertStatisticsClient(clientId, {
      name: client.name,
      endpoint: client.endpoint,
      authenticationType: client.authenticationType,
    });
    const statisticsAgent = await this.statisticsRepository.upsertStatisticsAgent(agentId, statisticsClient.id, {});
    let statisticsUserId: string | undefined;

    if (userId) {
      const shadowUser = await this.statisticsRepository.findStatisticsUserByOriginalId(userId);

      if (shadowUser) statisticsUserId = shadowUser.id;
    }

    return {
      statisticsClientId: statisticsClient.id,
      statisticsAgentId: statisticsAgent.id,
      statisticsUserId,
    };
  }

  private recordChatMessageOtel(
    clientId: string,
    direction: ChatDirection,
    interactionKind: StatisticsInteractionKind,
  ): void {
    incrementCounter(this.otelMeterName, 'agenstra.chat.messages', {
      client_id: clientId,
      direction,
      interaction_kind: interactionKind,
    });
  }
}
