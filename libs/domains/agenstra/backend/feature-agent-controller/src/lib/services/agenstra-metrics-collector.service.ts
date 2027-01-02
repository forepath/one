import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import { DEPLOYMENT_RUN_CONCLUSIONS, DEPLOYMENT_RUN_STATUSES } from '@forepath/agenstra/shared/util-opencode-config';
import { clearGauge, setGauge, shouldCollectOtelDbMetrics } from '@forepath/shared/backend/util-otel';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type ObjectLiteral } from 'typeorm';

import { AgentHandoffEntity } from '../entities/agent-handoff.entity';
import { AgentTaskRunEntity } from '../entities/agent-task-run.entity';
import { ChatPlanEntity } from '../entities/chat-plan.entity';
import { ChatPlanStatus } from '../entities/chat-plan.enums';
import { DeploymentRunEntity } from '../entities/deployment-run.entity';
import { KnowledgeNodeEntity } from '../entities/knowledge-node.entity';
import { KnowledgeNodeType } from '../entities/knowledge-node.enums';
import { ChatDirection, StatisticsInteractionKind } from '../entities/statistics-chat-io.entity';
import { StatisticsEntityEventType, StatisticsEntityType } from '../entities/statistics-entity-event.entity';
import { TicketAutomationRunEntity } from '../entities/ticket-automation-run.entity';
import { TicketAutomationRunStatus } from '../entities/ticket-automation.enums';
import { TicketEntity } from '../entities/ticket.entity';
import { TicketStatus } from '../entities/ticket.enums';
import { StatisticsSecurityRepository } from '../repositories/statistics-security.repository';
import { StatisticsRepository } from '../repositories/statistics.repository';
import {
  AGENSTRA_METER_NAME,
  METRIC_LABEL_OTHER,
  normaliseDeploymentConclusionLabel,
  normaliseEgressDecisionLabel,
  normaliseEgressKindLabel,
  normaliseFilterTypeLabel,
} from '../utils/agenstra-metrics.utils';

const METER_NAME = AGENSTRA_METER_NAME;
const POLL_INTERVAL_MS = 60_000;
const AGENT_TASK_RUN_STATUSES = ['running', 'awaiting_handoff', 'succeeded', 'failed'] as const;
const AGENT_HANDOFF_STATUSES = ['pending', 'running', 'completed', 'failed'] as const;
const CHAT_TOKEN_TYPES = ['input', 'output', 'reasoning', 'cache_read', 'cache_write'] as const;

type ChatTokenType = (typeof CHAT_TOKEN_TYPES)[number];
type GaugeSeries = Array<{ value: number; attrs: Record<string, string> }>;

/**
 * Polls aggregate counts for the Agenstra controller gauges (meter `forepath.agenstra`). Runs only in processes that
 * serve the HTTP API (`shouldCollectOtelDbMetrics`). Each poll loads every aggregate first and then replaces the gauge
 * series in one synchronous step, so series of deleted workspaces (and unknown label values) disappear.
 */
@Injectable()
export class AgenstraMetricsCollectorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AgenstraMetricsCollectorService.name);
  private intervalHandle: NodeJS.Timeout | undefined;

  constructor(
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    @InjectRepository(TicketEntity)
    private readonly ticketRepository: Repository<TicketEntity>,
    private readonly statisticsRepository: StatisticsRepository,
    private readonly statisticsSecurityRepository: StatisticsSecurityRepository,
    @InjectRepository(KnowledgeNodeEntity)
    private readonly knowledgeNodeRepository: Repository<KnowledgeNodeEntity>,
    @InjectRepository(DeploymentRunEntity)
    private readonly deploymentRunRepository: Repository<DeploymentRunEntity>,
    @InjectRepository(TicketAutomationRunEntity)
    private readonly automationRunRepository: Repository<TicketAutomationRunEntity>,
    @InjectRepository(AgentTaskRunEntity)
    private readonly agentTaskRunRepository: Repository<AgentTaskRunEntity>,
    @InjectRepository(AgentHandoffEntity)
    private readonly agentHandoffRepository: Repository<AgentHandoffEntity>,
    @InjectRepository(ChatPlanEntity)
    private readonly chatPlanRepository: Repository<ChatPlanEntity>,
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

  private async collectMetrics(): Promise<void> {
    try {
      const workspaceCount = await this.clientsRepository.count();
      const clientIds = await this.clientsRepository.listIds();
      const knownClients = new Set(clientIds);
      const ticketCounts = await this.countGrouped(this.ticketRepository, 'ticket', ['client_id', 'status']);
      const knowledgePageCounts = await this.countKnowledgePagesByClient();
      const chatRows = await this.statisticsRepository.countChatIoGroupedForMetrics();
      const dropRows = await this.statisticsRepository.countFilterDropsGroupedForMetrics();
      const flagRows = await this.statisticsRepository.countFilterFlagsGroupedForMetrics();
      const egressRows = await this.statisticsSecurityRepository.countEgressEventsGroupedForMetrics();
      const entityEventRows = await this.statisticsRepository.countEntityEventsGroupedForMetrics();
      const deploymentRunCounts = await this.countGrouped(this.deploymentRunRepository, 'run', [
        'status',
        'conclusion',
      ]);
      const automationRunCounts = await this.countGrouped(this.automationRunRepository, 'run', ['status']);
      const taskRunCounts = await this.countGrouped(this.agentTaskRunRepository, 'run', ['status']);
      const handoffCounts = await this.countGrouped(this.agentHandoffRepository, 'handoff', ['status']);
      const chatPlanCounts = await this.countGrouped(this.chatPlanRepository, 'plan', ['status']);

      setGauge(METER_NAME, 'agenstra.workspaces', workspaceCount);
      this.replaceSeries(
        'agenstra.tickets',
        clientIds.flatMap((clientId) =>
          Object.values(TicketStatus).map((status) => ({
            value: ticketCounts.get(`${clientId}:${status}`) ?? 0,
            attrs: { client_id: clientId, status },
          })),
        ),
      );
      this.replaceSeries(
        'agenstra.knowledge_pages',
        clientIds.map((clientId) => ({
          value: knowledgePageCounts.get(clientId) ?? 0,
          attrs: { client_id: clientId },
        })),
      );
      this.applyChatMetrics(clientIds, chatRows);
      this.replaceSeries('agenstra.filter_drops', this.filterTriggerSeries(dropRows, knownClients));
      this.replaceSeries('agenstra.filter_flags', this.filterTriggerSeries(flagRows, knownClients));
      this.replaceSeries('agenstra.egress_events', this.egressSeries(egressRows, knownClients));
      this.replaceSeries(
        'agenstra.entity_events',
        this.enumGrid(
          { entity_type: Object.values(StatisticsEntityType), event_type: Object.values(StatisticsEntityEventType) },
          new Map(entityEventRows.map((row) => [`${row.entityType}:${row.eventType}`, row.count] as const)),
        ),
      );
      this.replaceSeries('agenstra.deployment_runs', this.deploymentRunSeries(deploymentRunCounts));
      this.replaceSeries(
        'agenstra.automation_runs',
        this.enumGrid({ status: Object.values(TicketAutomationRunStatus) }, automationRunCounts),
      );
      this.replaceSeries('agenstra.task_runs', this.enumGrid({ status: [...AGENT_TASK_RUN_STATUSES] }, taskRunCounts));
      this.replaceSeries('agenstra.handoffs', this.enumGrid({ status: [...AGENT_HANDOFF_STATUSES] }, handoffCounts));
      this.replaceSeries(
        'agenstra.chat_plans',
        this.enumGrid({ status: Object.values(ChatPlanStatus) }, chatPlanCounts),
      );
    } catch (error) {
      this.logger.warn(`Failed to collect Agenstra OTEL metrics: ${(error as Error).message}`);
    }
  }

  private applyChatMetrics(
    clientIds: string[],
    chatRows: Awaited<ReturnType<StatisticsRepository['countChatIoGroupedForMetrics']>>,
  ): void {
    const chatByKey = new Map(
      chatRows.map((row) => [`${row.clientId}:${row.direction}:${row.interactionKind}`, row] as const),
    );
    const messages: GaugeSeries = [];
    const words: GaugeSeries = [];
    const chars: GaugeSeries = [];
    const tokens: GaugeSeries = [];
    const costs: GaugeSeries = [];

    for (const clientId of clientIds) {
      let clientCost = 0;

      for (const direction of Object.values(ChatDirection)) {
        const tokenTotals: Record<ChatTokenType, number> = {
          input: 0,
          output: 0,
          reasoning: 0,
          cache_read: 0,
          cache_write: 0,
        };

        for (const interactionKind of Object.values(StatisticsInteractionKind)) {
          const row = chatByKey.get(`${clientId}:${direction}:${interactionKind}`);
          const attrs = { client_id: clientId, direction, interaction_kind: interactionKind };

          messages.push({ value: row?.count ?? 0, attrs });
          words.push({ value: row?.wordCount ?? 0, attrs });
          chars.push({ value: row?.charCount ?? 0, attrs });

          if (row) {
            tokenTotals.input += row.inputTokens;
            tokenTotals.output += row.outputTokens;
            tokenTotals.reasoning += row.reasoningTokens;
            tokenTotals.cache_read += row.cacheReadTokens;
            tokenTotals.cache_write += row.cacheWriteTokens;
            clientCost += row.costUsd;
          }
        }

        for (const tokenType of CHAT_TOKEN_TYPES) {
          tokens.push({
            value: tokenTotals[tokenType],
            attrs: { client_id: clientId, direction, token_type: tokenType },
          });
        }
      }

      costs.push({ value: clientCost, attrs: { client_id: clientId } });
    }

    this.replaceSeries('agenstra.chat_messages', messages);
    this.replaceSeries('agenstra.chat_words', words);
    this.replaceSeries('agenstra.chat_chars', chars);
    this.replaceSeries('agenstra.chat_tokens', tokens);
    this.replaceSeries('agenstra.chat_cost_usd', costs);
  }

  /** Filter trigger gauges: filter types outside the allowlist are summed into `other`. */
  private filterTriggerSeries(
    rows: Array<{ clientId: string; direction: string; filterType: string; count: number }>,
    knownClients: Set<string>,
  ): GaugeSeries {
    const totals = new Map<string, { value: number; attrs: Record<string, string> }>();

    for (const row of rows) {
      if (!knownClients.has(row.clientId)) {
        continue;
      }

      const filterType = normaliseFilterTypeLabel(row.filterType);
      const key = `${row.clientId}:${row.direction}:${filterType}`;
      const entry = totals.get(key) ?? {
        value: 0,
        attrs: { client_id: row.clientId, direction: row.direction, filter_type: filterType },
      };

      entry.value += row.count;
      totals.set(key, entry);
    }

    return [...totals.values()];
  }

  private egressSeries(
    rows: Array<{ clientId: string; kind: string; decision: string; count: number }>,
    knownClients: Set<string>,
  ): GaugeSeries {
    const totals = new Map<string, { value: number; attrs: Record<string, string> }>();

    for (const row of rows) {
      if (!knownClients.has(row.clientId)) {
        continue;
      }

      const kind = normaliseEgressKindLabel(row.kind);
      const decision = normaliseEgressDecisionLabel(row.decision);
      const key = `${row.clientId}:${kind}:${decision}`;
      const entry = totals.get(key) ?? { value: 0, attrs: { client_id: row.clientId, kind, decision } };

      entry.value += row.count;
      totals.set(key, entry);
    }

    return [...totals.values()];
  }

  /**
   * One series per combination of the allowed label values (zero-filled). Counts whose key is not part of the grid
   * are summed into the same combination with `other` for the unknown values.
   */
  private enumGrid(labels: Record<string, readonly string[]>, counts: Map<string, number>): GaugeSeries {
    const names = Object.keys(labels);
    const allowed = names.map((name) => new Set(labels[name]));
    const grid = new Map<string, GaugeSeries[number]>();
    let combinations: string[][] = [[]];

    for (const name of names) {
      combinations = combinations.flatMap((prefix) => labels[name].map((value) => [...prefix, value]));
    }

    for (const values of combinations) {
      grid.set(values.join(':'), {
        value: 0,
        attrs: Object.fromEntries(names.map((name, index) => [name, values[index]])),
      });
    }

    for (const [key, count] of counts) {
      const values = key.split(':').map((value, index) => (allowed[index]?.has(value) ? value : METRIC_LABEL_OTHER));
      const normalisedKey = values.join(':');
      const entry = grid.get(normalisedKey) ?? {
        value: 0,
        attrs: Object.fromEntries(names.map((name, index) => [name, values[index]])),
      };

      entry.value += count;
      grid.set(normalisedKey, entry);
    }

    return [...grid.values()];
  }

  /**
   * Active runs have no conclusion yet (`none`); completed runs carry one. Zero-filled are only the combinations that
   * can occur (active status + `none`, `completed` + every conclusion); anything else is exported when non-zero.
   */
  private deploymentRunSeries(counts: Map<string, number>): GaugeSeries {
    const normalised = new Map<string, number>();

    for (const [key, count] of counts) {
      const [status, conclusion] = key.split(':');
      const normalisedKey = `${status}:${normaliseDeploymentConclusionLabel(conclusion === 'none' ? null : conclusion)}`;

      normalised.set(normalisedKey, (normalised.get(normalisedKey) ?? 0) + count);
    }

    return this.enumGrid(
      { status: DEPLOYMENT_RUN_STATUSES, conclusion: [...DEPLOYMENT_RUN_CONCLUSIONS, 'none'] },
      normalised,
    ).filter(
      (series) =>
        series.value > 0 || (series.attrs['status'] === 'completed') !== (series.attrs['conclusion'] === 'none'),
    );
  }

  /** Drops every series of the gauge and sets the given ones (no await in between, so no scrape sees a gap). */
  private replaceSeries(gaugeName: string, series: GaugeSeries): void {
    clearGauge(METER_NAME, gaugeName);

    for (const { value, attrs } of series) {
      setGauge(METER_NAME, gaugeName, value, attrs);
    }
  }

  /** `COUNT(*)` grouped by the given columns; keys join the column values with `:` (null as `none`). */
  private async countGrouped<T extends ObjectLiteral>(
    repository: Repository<T>,
    alias: string,
    columns: string[],
  ): Promise<Map<string, number>> {
    let query = repository.createQueryBuilder(alias).select('COUNT(*)', 'count');

    columns.forEach((column, index) => {
      query = query.addSelect(`${alias}.${column}`, `c${index}`);
      query = index === 0 ? query.groupBy(`${alias}.${column}`) : query.addGroupBy(`${alias}.${column}`);
    });

    const rows = await query.getRawMany<Record<string, string | null>>();
    const result = new Map<string, number>();

    for (const row of rows) {
      const key = columns.map((_, index) => row[`c${index}`] ?? 'none').join(':');

      result.set(key, (result.get(key) ?? 0) + parseInt(row['count'] ?? '0', 10));
    }

    return result;
  }

  private async countKnowledgePagesByClient(): Promise<Map<string, number>> {
    const rows = await this.knowledgeNodeRepository
      .createQueryBuilder('node')
      .select('node.client_id', 'clientId')
      .addSelect('COUNT(*)', 'count')
      .where('node.node_type = :nodeType', { nodeType: KnowledgeNodeType.PAGE })
      .groupBy('node.client_id')
      .getRawMany<{ clientId: string; count: string }>();

    return new Map(rows.map((row) => [row.clientId, parseInt(row.count ?? '0', 10)] as const));
  }
}
