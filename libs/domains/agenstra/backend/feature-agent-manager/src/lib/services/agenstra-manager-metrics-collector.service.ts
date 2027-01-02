import { DEFAULT_ASSISTANT_TYPE, type StoredAgent } from '@agenstra/agents-api';
import { ISOLATION_LEVELS } from '@agenstra/containers-api';
import { setGauge, shouldCollectOtelDbMetrics } from '@forepath/shared/backend/util-otel';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AGENT_CHAT_SESSION_KINDS } from '../constants/chat-session.constants';
import { AgentChatSessionEntity } from '../entities/agent-chat-session.entity';
import { AgentEgressEventEntity } from '../entities/agent-egress-event.entity';
import { AgentMessageEntity } from '../entities/agent-message.entity';

const METER_NAME = 'forepath.agenstra';
const POLL_INTERVAL_MS = 60_000;
const EGRESS_STATUSES = ['inactive', 'active', 'failed'] as const;
const EGRESS_KINDS = ['web', 'dns', 'network', 'guard'] as const;
const EGRESS_DECISIONS = ['allowed', 'blocked', 'observed', 'error'] as const;
const CHAT_ACTORS = ['user', 'agent'] as const;

@Injectable()
export class AgenstraManagerMetricsCollectorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AgenstraManagerMetricsCollectorService.name);
  private intervalHandle: NodeJS.Timeout | undefined;

  constructor(
    @InjectRepository(AgentMessageEntity)
    private readonly messageRepository: Repository<AgentMessageEntity>,
    @InjectRepository(AgentEgressEventEntity)
    private readonly egressEventsRepository: Repository<AgentEgressEventEntity>,
    @InjectRepository(AgentChatSessionEntity)
    private readonly chatSessionRepository: Repository<AgentChatSessionEntity>,
  ) {}

  onModuleInit(): void {
    if (!shouldCollectOtelDbMetrics()) {
      return;
    }

    void this.collectMetrics();
    this.intervalHandle = setInterval(() => {
      void this.collectMetrics();
    }, POLL_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = undefined;
    }
  }

  /** By the name of the table, because the entity belongs to the area `agents`. */
  private get agentRepository(): Repository<StoredAgent> {
    return this.messageRepository.manager.getRepository<StoredAgent>('agents');
  }

  private async collectMetrics(): Promise<void> {
    try {
      await this.collectAgentMetrics();
      await this.collectChatMetrics();
      await this.collectSecurityPolicyMetrics();
      await this.collectIsolationAndSessionMetrics();
    } catch (error) {
      this.logger.warn(`Failed to collect Agenstra manager OTEL metrics: ${(error as Error).message}`);
    }
  }

  private async collectAgentMetrics(): Promise<void> {
    const agentRows = await this.agentRepository
      .createQueryBuilder('agent')
      .select('agent.agentType', 'agentType')
      .addSelect('COUNT(*)', 'count')
      .groupBy('agent.agentType')
      .getRawMany<{ agentType: string; count: string }>();
    const byAgentType = new Map(agentRows.map((row) => [row.agentType, parseInt(row.count, 10)]));
    const agentTypes = new Set<string>([...agentRows.map((row) => row.agentType), DEFAULT_ASSISTANT_TYPE]);

    for (const agentType of agentTypes) {
      setGauge(METER_NAME, 'agenstra.manager.agents', byAgentType.get(agentType) ?? 0, { agent_type: agentType });
    }

    const [totalAgents, provisionedAgents] = await Promise.all([
      this.agentRepository.count(),
      this.agentRepository.createQueryBuilder('agent').where('agent.containerId IS NOT NULL').getCount(),
    ]);

    setGauge(METER_NAME, 'agenstra.manager.agents.total', totalAgents);
    setGauge(METER_NAME, 'agenstra.manager.agents.provisioned', provisionedAgents);
  }

  private async collectChatMetrics(): Promise<void> {
    const messageRows = await this.messageRepository
      .createQueryBuilder('message')
      .select('message.actor', 'actor')
      .addSelect('message.filtered', 'filtered')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(CHAR_LENGTH(message.message)), 0)', 'charCount')
      .addSelect(
        `COALESCE(SUM(
          CASE
            WHEN message.message IS NULL OR TRIM(message.message) = '' THEN 0
            ELSE COALESCE(ARRAY_LENGTH(REGEXP_SPLIT_TO_ARRAY(TRIM(message.message), '\\s+'), 1), 0)
          END
        ), 0)`,
        'wordCount',
      )
      .groupBy('message.actor')
      .addGroupBy('message.filtered')
      .getRawMany<{ actor: string; filtered: boolean | string; count: string; charCount: string; wordCount: string }>();
    const byKey = new Map(
      messageRows.map((row) => {
        const filtered = row.filtered === true || row.filtered === 'true' || row.filtered === '1';

        return [
          `${row.actor}:${filtered ? 'true' : 'false'}`,
          {
            count: parseInt(row.count ?? '0', 10),
            charCount: parseInt(row.charCount ?? '0', 10),
            wordCount: parseInt(row.wordCount ?? '0', 10),
          },
        ] as const;
      }),
    );

    for (const actor of CHAT_ACTORS) {
      for (const filtered of ['true', 'false'] as const) {
        const row = byKey.get(`${actor}:${filtered}`);
        const labels = { actor, filtered };

        setGauge(METER_NAME, 'agenstra.manager.chat_messages', row?.count ?? 0, labels);
        setGauge(METER_NAME, 'agenstra.manager.chat_words', row?.wordCount ?? 0, labels);
        setGauge(METER_NAME, 'agenstra.manager.chat_chars', row?.charCount ?? 0, labels);
      }
    }

    // Explicit filter-trigger totals (manager only stores a filtered flag, not drop vs flag).
    for (const actor of CHAT_ACTORS) {
      const filteredRow = byKey.get(`${actor}:true`);

      setGauge(METER_NAME, 'agenstra.manager.filter_triggers', filteredRow?.count ?? 0, {
        actor,
      });
    }
  }

  private async collectSecurityPolicyMetrics(): Promise<void> {
    const statusRows = await this.agentRepository
      .createQueryBuilder('agent')
      .select("COALESCE(agent.egressStatus, 'inactive')", 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy("COALESCE(agent.egressStatus, 'inactive')")
      .getRawMany<{ status: string; count: string }>();
    const byStatus = new Map(statusRows.map((row) => [row.status, parseInt(row.count ?? '0', 10)]));

    for (const status of EGRESS_STATUSES) {
      setGauge(METER_NAME, 'agenstra.manager.egress_guards', byStatus.get(status) ?? 0, { status });
    }

    const eventRows = await this.egressEventsRepository
      .createQueryBuilder('event')
      .select('event.kind', 'kind')
      .addSelect('event.decision', 'decision')
      .addSelect('COALESCE(SUM(event.count), 0)', 'count')
      .groupBy('event.kind')
      .addGroupBy('event.decision')
      .getRawMany<{ kind: string; decision: string; count: string }>();
    const byKey = new Map(eventRows.map((row) => [`${row.kind}:${row.decision}`, parseInt(row.count ?? '0', 10)]));

    for (const kind of EGRESS_KINDS) {
      for (const decision of EGRESS_DECISIONS) {
        setGauge(METER_NAME, 'agenstra.manager.egress_decisions', byKey.get(`${kind}:${decision}`) ?? 0, {
          kind,
          decision,
        });
      }
    }

    const ruleRow = await this.agentRepository
      .createQueryBuilder('agent')
      .select(
        "COALESCE(SUM(CASE WHEN jsonb_typeof(agent.messageFilters) = 'array' THEN jsonb_array_length(agent.messageFilters) ELSE 0 END), 0)",
        'count',
      )
      .getRawOne<{ count: string }>();

    setGauge(METER_NAME, 'agenstra.manager.message_filter_rules', parseInt(ruleRow?.count ?? '0', 10));
  }

  /** Environments per container isolation level and chat sessions per kind (unknown values are summed into `other`). */
  private async collectIsolationAndSessionMetrics(): Promise<void> {
    const isolationRows = await this.agentRepository
      .createQueryBuilder('agent')
      .select("COALESCE(agent.isolationLevel, 'standard')", 'isolationLevel')
      .addSelect('COUNT(*)', 'count')
      .groupBy("COALESCE(agent.isolationLevel, 'standard')")
      .getRawMany<{ isolationLevel: string; count: string }>();
    const byIsolation = this.sumByAllowedLabel(
      isolationRows.map((row) => [row.isolationLevel, row.count] as const),
      ISOLATION_LEVELS,
    );

    for (const [isolationLevel, count] of byIsolation) {
      setGauge(METER_NAME, 'agenstra.manager.agents.by_isolation', count, { isolation_level: isolationLevel });
    }

    const sessionRows = await this.chatSessionRepository
      .createQueryBuilder('session')
      .select('session.kind', 'kind')
      .addSelect('COUNT(*)', 'count')
      .groupBy('session.kind')
      .getRawMany<{ kind: string; count: string }>();
    const byKind = this.sumByAllowedLabel(
      sessionRows.map((row) => [row.kind, row.count] as const),
      AGENT_CHAT_SESSION_KINDS,
    );

    for (const [kind, count] of byKind) {
      setGauge(METER_NAME, 'agenstra.manager.chat_sessions', count, { kind });
    }
  }

  /** Zero-filled map over the allowed values; `other` appears only when unknown values exist. */
  private sumByAllowedLabel(
    rows: ReadonlyArray<readonly [string, string]>,
    allowed: readonly string[],
  ): Map<string, number> {
    const result = new Map<string, number>(allowed.map((value) => [value, 0]));

    for (const [value, count] of rows) {
      const label = allowed.includes(value) ? value : 'other';

      result.set(label, (result.get(label) ?? 0) + parseInt(count ?? '0', 10));
    }

    return result;
  }
}
