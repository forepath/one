import { DEFAULT_ASSISTANT_TYPE } from '@forepath/agenstra/backend/feature-agent-manager';
import { AuthenticationType, ClientUserRole } from '@forepath/identity/backend';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { StatisticsAgentEntity } from '../entities/statistics-agent.entity';
import { FilterDropDirection, StatisticsChatFilterDropEntity } from '../entities/statistics-chat-filter-drop.entity';
import { FilterFlagDirection, StatisticsChatFilterFlagEntity } from '../entities/statistics-chat-filter-flag.entity';
import {
  ChatDirection,
  StatisticsChatIoEntity,
  StatisticsInteractionKind,
} from '../entities/statistics-chat-io.entity';
import { StatisticsClientUserEntity } from '../entities/statistics-client-user.entity';
import { StatisticsClientEntity } from '../entities/statistics-client.entity';
import {
  StatisticsEntityEventEntity,
  StatisticsEntityEventType,
  StatisticsEntityType,
} from '../entities/statistics-entity-event.entity';
import { StatisticsProvisioningReferenceEntity } from '../entities/statistics-provisioning-reference.entity';
import { StatisticsUserEntity } from '../entities/statistics-user.entity';
import { AgenstraSearchIndexService } from '../search/agenstra-search-index.service';
import type { AgenstraSearchEntityType } from '../search/agenstra-search.types';

const MAX_SEARCH_LENGTH = 200;
/** Search hits fetched as candidates when SQL filters still apply (well below OpenSearch's 10,000 window). */
const STATISTICS_SEARCH_CANDIDATE_LIMIT = 1000;

function escapeIlikePattern(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function sanitizeSearch(search: string | undefined): string | undefined {
  if (!search || typeof search !== 'string') return undefined;

  const trimmed = search.trim();

  if (trimmed.length === 0) return undefined;

  return trimmed.length > MAX_SEARCH_LENGTH ? trimmed.slice(0, MAX_SEARCH_LENGTH) : trimmed;
}

/**
 * Repository for statistics shadow tables and event tables.
 * Provides methods for upserting shadow entries and recording events.
 */
@Injectable()
export class StatisticsRepository {
  private readonly logger = new Logger(StatisticsRepository.name);

  constructor(
    @InjectRepository(StatisticsUserEntity)
    private readonly statisticsUsers: Repository<StatisticsUserEntity>,
    @InjectRepository(StatisticsClientEntity)
    private readonly statisticsClients: Repository<StatisticsClientEntity>,
    @InjectRepository(StatisticsAgentEntity)
    private readonly statisticsAgents: Repository<StatisticsAgentEntity>,
    @InjectRepository(StatisticsProvisioningReferenceEntity)
    private readonly statisticsProvisioningReferences: Repository<StatisticsProvisioningReferenceEntity>,
    @InjectRepository(StatisticsClientUserEntity)
    private readonly statisticsClientUsers: Repository<StatisticsClientUserEntity>,
    @InjectRepository(StatisticsChatIoEntity)
    private readonly statisticsChatIo: Repository<StatisticsChatIoEntity>,
    @InjectRepository(StatisticsChatFilterDropEntity)
    private readonly statisticsChatFilterDrops: Repository<StatisticsChatFilterDropEntity>,
    @InjectRepository(StatisticsChatFilterFlagEntity)
    private readonly statisticsChatFilterFlags: Repository<StatisticsChatFilterFlagEntity>,
    @InjectRepository(StatisticsEntityEventEntity)
    private readonly statisticsEntityEvents: Repository<StatisticsEntityEventEntity>,
    @Optional() private readonly searchIndex?: AgenstraSearchIndexService,
  ) {}

  private async findOriginalClientIds(statisticsClientIds: string[]): Promise<string[]> {
    if (statisticsClientIds.length === 0) {
      return [];
    }

    const rows = await this.statisticsClients.find({
      where: { id: In(statisticsClientIds) },
      select: { originalClientId: true },
    });

    return rows.map((row) => row.originalClientId);
  }

  /**
   * OpenSearch paging for a statistics search. When SQL still filters the hits (time window, type, agent),
   * paging in OpenSearch would drop matches and miscount, so the candidates are fetched unpaged instead.
   */
  private searchWindow(limit: number, offset: number, sqlFiltered: boolean): { limit: number; offset: number } {
    return sqlFiltered ? { limit: STATISTICS_SEARCH_CANDIDATE_LIMIT, offset: 0 } : { limit, offset };
  }

  /**
   * Orders the SQL rows by search relevance and pages them. Unfiltered searches were paged by OpenSearch and
   * report its total; filtered searches page here and report how many candidates passed the SQL filters.
   */
  private pageSearchMatches(
    search: { ids: string[]; total: number },
    rows: Array<{ id: string }>,
    options: { limit: number; offset: number; sqlFiltered: boolean; sqlTotal: number },
  ): { ids: string[]; total: number } {
    const present = new Set(rows.map((row) => row.id));
    const ordered = search.ids.filter((id) => present.has(id));

    if (!options.sqlFiltered) {
      return { ids: ordered, total: search.total };
    }

    return { ids: ordered.slice(options.offset, options.offset + options.limit), total: options.sqlTotal };
  }

  /**
   * Returns matching document IDs from OpenSearch, or null when OpenSearch is disabled/unavailable.
   */
  private async trySearchIds(
    entityType: AgenstraSearchEntityType,
    search: string,
    statisticsClientIds: string[],
    limit: number,
    offset: number,
  ): Promise<{ ids: string[]; total: number } | null> {
    if (!this.searchIndex?.isEnabled()) {
      return null;
    }

    try {
      const clientIds = await this.findOriginalClientIds(statisticsClientIds);

      if (clientIds.length === 0) {
        return { ids: [], total: 0 };
      }

      return await this.searchIndex.searchIds({
        entityType,
        query: search,
        clientIds,
        limit,
        offset,
      });
    } catch (error) {
      this.logger.warn(`OpenSearch ${entityType} lookup failed, falling back to ILIKE: ${(error as Error).message}`);

      return null;
    }
  }

  async upsertStatisticsUser(originalUserId: string, role: string): Promise<StatisticsUserEntity> {
    let entity = await this.statisticsUsers.findOne({ where: { originalUserId } });

    if (!entity) {
      entity = this.statisticsUsers.create({ originalUserId, role: role as StatisticsUserEntity['role'] });

      return await this.statisticsUsers.save(entity);
    }

    entity.role = role as StatisticsUserEntity['role'];

    return await this.statisticsUsers.save(entity);
  }

  async findStatisticsUserByOriginalId(originalUserId: string): Promise<StatisticsUserEntity | null> {
    return await this.statisticsUsers.findOne({ where: { originalUserId } });
  }

  async upsertStatisticsClient(
    originalClientId: string,
    data: { name: string; endpoint: string; authenticationType: string },
  ): Promise<StatisticsClientEntity> {
    const authenticationType = data.authenticationType as AuthenticationType;
    let entity = await this.statisticsClients.findOne({ where: { originalClientId } });

    if (!entity) {
      entity = this.statisticsClients.create({
        originalClientId,
        name: data.name,
        endpoint: data.endpoint,
        authenticationType,
      });

      return await this.statisticsClients.save(entity);
    }

    entity.name = data.name;
    entity.endpoint = data.endpoint;
    entity.authenticationType = authenticationType;

    return await this.statisticsClients.save(entity);
  }

  async findStatisticsClientByOriginalId(originalClientId: string): Promise<StatisticsClientEntity | null> {
    return await this.statisticsClients.findOne({ where: { originalClientId } });
  }

  async upsertStatisticsAgent(
    originalAgentId: string,
    statisticsClientId: string,
    data?: { agentType?: string; name?: string; description?: string },
  ): Promise<StatisticsAgentEntity> {
    let entity = await this.statisticsAgents.findOne({
      where: { originalAgentId, statisticsClientId },
    });

    if (!entity) {
      entity = this.statisticsAgents.create({
        originalAgentId,
        statisticsClientId,
        agentType: data?.agentType ?? DEFAULT_ASSISTANT_TYPE,
        name: data?.name,
        description: data?.description,
      });

      return await this.statisticsAgents.save(entity);
    }

    if (data) {
      if (data.agentType !== undefined) entity.agentType = data.agentType;

      if (data.name !== undefined) entity.name = data.name;

      if (data.description !== undefined) entity.description = data.description;

      return await this.statisticsAgents.save(entity);
    }

    return entity;
  }

  async findStatisticsAgentByOriginalId(
    originalAgentId: string,
    statisticsClientId: string,
  ): Promise<StatisticsAgentEntity | null> {
    return await this.statisticsAgents.findOne({
      where: { originalAgentId, statisticsClientId },
    });
  }

  async createStatisticsProvisioningReference(data: {
    originalProvisioningReferenceId: string;
    statisticsClientId: string;
    providerType: string;
    serverId: string;
    serverName?: string;
    publicIp?: string;
    privateIp?: string;
    providerMetadata?: string;
  }): Promise<StatisticsProvisioningReferenceEntity> {
    const entity = this.statisticsProvisioningReferences.create(data);

    return await this.statisticsProvisioningReferences.save(entity);
  }

  async createStatisticsClientUser(data: {
    originalClientUserId: string;
    statisticsClientId: string;
    statisticsUserId: string;
    role: ClientUserRole | string;
  }): Promise<StatisticsClientUserEntity> {
    const entity = this.statisticsClientUsers.create({
      originalClientUserId: data.originalClientUserId,
      statisticsClientId: data.statisticsClientId,
      statisticsUserId: data.statisticsUserId,
      role: data.role as ClientUserRole,
    });

    return await this.statisticsClientUsers.save(entity);
  }

  async createStatisticsChatIo(data: {
    statisticsAgentId?: string;
    statisticsClientId: string;
    statisticsUserId?: string;
    direction: ChatDirection;
    interactionKind?: StatisticsInteractionKind;
    wordCount: number;
    charCount: number;
    inputTokens?: number | null;
    outputTokens?: number | null;
    reasoningTokens?: number | null;
    cacheReadTokens?: number | null;
    cacheWriteTokens?: number | null;
    costUsd?: number | null;
    occurredAt: Date;
  }): Promise<StatisticsChatIoEntity> {
    const entity = this.statisticsChatIo.create({
      ...data,
      interactionKind: data.interactionKind ?? StatisticsInteractionKind.CHAT,
      costUsd: data.costUsd != null ? String(data.costUsd) : null,
    });

    return await this.statisticsChatIo.save(entity);
  }

  async createStatisticsChatFilterDrop(data: {
    statisticsAgentId?: string;
    statisticsClientId: string;
    statisticsUserId?: string;
    filterType: string;
    filterDisplayName: string;
    filterReason?: string;
    direction: FilterDropDirection;
    wordCount: number;
    charCount: number;
    occurredAt: Date;
  }): Promise<StatisticsChatFilterDropEntity> {
    const entity = this.statisticsChatFilterDrops.create(data);

    return await this.statisticsChatFilterDrops.save(entity);
  }

  async createStatisticsChatFilterFlag(data: {
    statisticsAgentId?: string;
    statisticsClientId: string;
    statisticsUserId?: string;
    filterType: string;
    filterDisplayName: string;
    filterReason?: string;
    direction: FilterFlagDirection;
    wordCount: number;
    charCount: number;
    occurredAt: Date;
  }): Promise<StatisticsChatFilterFlagEntity> {
    const entity = this.statisticsChatFilterFlags.create(data);

    return await this.statisticsChatFilterFlags.save(entity);
  }

  async createStatisticsEntityEvent(data: {
    eventType: StatisticsEntityEventType;
    entityType: StatisticsEntityType;
    originalEntityId: string;
    statisticsUserId?: string;
    statisticsUsersId?: string;
    statisticsClientsId?: string;
    statisticsAgentsId?: string;
    statisticsClientUsersId?: string;
    statisticsProvisioningReferencesId?: string;
    occurredAt: Date;
  }): Promise<StatisticsEntityEventEntity> {
    const entity = this.statisticsEntityEvents.create(data);

    return await this.statisticsEntityEvents.save(entity);
  }

  /**
   * Map original client IDs to statistics_client IDs.
   * @param originalClientIds - Array of original client UUIDs
   * @returns Array of statistics_client UUIDs
   */
  async findStatisticsClientIdsByOriginalIds(originalClientIds: string[]): Promise<string[]> {
    if (originalClientIds.length === 0) return [];

    const rows = await this.statisticsClients
      .createQueryBuilder('sc')
      .select('sc.id')
      .where('sc.original_client_id IN (:...ids)', { ids: originalClientIds })
      .getMany();

    return rows.map((r) => r.id);
  }

  /**
   * Chat I/O totals per workspace (keyed by original client id) in a period: messages, tokens, cost and the number of
   * distinct agents / users with activity. Same filters as {@link queryChatIoAggregate}.
   */
  async queryChatIoByClient(params: {
    originalClientIds: string[];
    from?: string;
    to?: string;
  }): Promise<
    Map<
      string,
      { totalMessages: number; totalTokens: number; totalCostUsd: number; activeAgents: number; activeUsers: number }
    >
  > {
    const result = new Map<
      string,
      { totalMessages: number; totalTokens: number; totalCostUsd: number; activeAgents: number; activeUsers: number }
    >();

    if (params.originalClientIds.length === 0) return result;

    let qb = this.statisticsChatIo
      .createQueryBuilder('cio')
      .innerJoin('cio.statisticsClient', 'sc')
      .where('sc.original_client_id IN (:...ids)', { ids: params.originalClientIds });

    if (params.from) qb = qb.andWhere('cio.occurred_at >= :from', { from: params.from });

    if (params.to) qb = qb.andWhere('cio.occurred_at <= :to', { to: params.to });

    const rows = await qb
      .select('sc.original_client_id', 'client_id')
      .addSelect('COUNT(cio.id)', 'count')
      .addSelect('COALESCE(SUM(cio.input_tokens), 0) + COALESCE(SUM(cio.output_tokens), 0)', 'tokens')
      .addSelect('COALESCE(SUM(cio.cost_usd), 0)', 'cost_usd')
      .addSelect('COUNT(DISTINCT cio.statistics_agent_id)', 'agents')
      .addSelect('COUNT(DISTINCT cio.statistics_user_id)', 'users')
      .groupBy('sc.original_client_id')
      .getRawMany<{
        client_id: string;
        count: string;
        tokens: string;
        cost_usd: string;
        agents: string;
        users: string;
      }>();

    for (const row of rows) {
      result.set(row.client_id, {
        totalMessages: parseInt(row.count ?? '0', 10),
        totalTokens: parseInt(row.tokens ?? '0', 10),
        totalCostUsd: parseFloat(row.cost_usd ?? '0') || 0,
        activeAgents: parseInt(row.agents ?? '0', 10),
        activeUsers: parseInt(row.users ?? '0', 10),
      });
    }

    return result;
  }

  /** Distinct users with chat activity across the given workspaces in a period (a user can work in several). */
  async countActiveChatUsers(params: { originalClientIds: string[]; from?: string; to?: string }): Promise<number> {
    if (params.originalClientIds.length === 0) return 0;

    let qb = this.statisticsChatIo
      .createQueryBuilder('cio')
      .innerJoin('cio.statisticsClient', 'sc')
      .where('sc.original_client_id IN (:...ids)', { ids: params.originalClientIds })
      .andWhere('cio.statistics_user_id IS NOT NULL');

    if (params.from) qb = qb.andWhere('cio.occurred_at >= :from', { from: params.from });

    if (params.to) qb = qb.andWhere('cio.occurred_at <= :to', { to: params.to });

    const raw = await qb.select('COUNT(DISTINCT cio.statistics_user_id)', 'users').getRawOne<{ users: string }>();

    return parseInt(raw?.users ?? '0', 10);
  }

  /** Query params for chat I/O */
  async queryChatIo(params: {
    statisticsClientIds: string[];
    agentId?: string;
    from?: string;
    to?: string;
    direction?: ChatDirection;
    interactionKind?: StatisticsInteractionKind;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<{ rows: StatisticsChatIoEntity[]; total: number }> {
    const { statisticsClientIds, agentId, from, to, direction, interactionKind, search, limit, offset } = params;

    if (statisticsClientIds.length === 0) return { rows: [], total: 0 };

    const sanitized = sanitizeSearch(search);

    if (sanitized) {
      // Filters applied in SQL after the search: fetch candidates unpaged, then page what passes them.
      const sqlFiltered = Boolean(agentId || from || to || direction || interactionKind);
      const window = this.searchWindow(limit, offset, sqlFiltered);
      const openSearchIds = await this.trySearchIds(
        'chat-io',
        sanitized,
        statisticsClientIds,
        window.limit,
        window.offset,
      );

      if (openSearchIds) {
        if (openSearchIds.ids.length === 0) {
          return { rows: [], total: 0 };
        }

        const applyChatIoWhere = (qb: ReturnType<typeof this.statisticsChatIo.createQueryBuilder>) => {
          qb = qb
            .where('cio.statistics_client_id IN (:...ids)', { ids: statisticsClientIds })
            .andWhere('cio.id IN (:...searchIds)', { searchIds: openSearchIds.ids });

          if (agentId) {
            qb = qb.andWhere(
              'cio.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
              { agentId, ids: statisticsClientIds },
            );
          }

          if (from) qb = qb.andWhere('cio.occurred_at >= :from', { from });

          if (to) qb = qb.andWhere('cio.occurred_at <= :to', { to });

          if (direction) qb = qb.andWhere('cio.direction = :direction', { direction });

          if (interactionKind) qb = qb.andWhere('cio.interaction_kind = :interactionKind', { interactionKind });

          return qb;
        };
        const countQb = applyChatIoWhere(this.statisticsChatIo.createQueryBuilder('cio'));
        const total = await countQb.getCount();
        const dataQb = applyChatIoWhere(this.statisticsChatIo.createQueryBuilder('cio'));
        const rowsPlain = await dataQb.orderBy('cio.occurred_at', 'DESC').getMany();
        const page = this.pageSearchMatches(openSearchIds, rowsPlain, { limit, offset, sqlFiltered, sqlTotal: total });
        const rows = page.ids.length === 0 ? [] : await this.loadChatIoWithRelations(page.ids);

        return { rows, total: page.total };
      }
    }

    const searchPattern = sanitized ? `%${escapeIlikePattern(sanitized)}%` : undefined;
    const applyChatIoWhere = (qb: ReturnType<typeof this.statisticsChatIo.createQueryBuilder>) => {
      qb = qb.where('cio.statistics_client_id IN (:...ids)', { ids: statisticsClientIds });

      if (agentId) {
        qb = qb.andWhere(
          'cio.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
          { agentId, ids: statisticsClientIds },
        );
      }

      if (from) qb = qb.andWhere('cio.occurred_at >= :from', { from });

      if (to) qb = qb.andWhere('cio.occurred_at <= :to', { to });

      if (direction) qb = qb.andWhere('cio.direction = :direction', { direction });

      if (interactionKind) qb = qb.andWhere('cio.interaction_kind = :interactionKind', { interactionKind });

      if (searchPattern) {
        qb = qb.andWhere(
          '(cio.id::text ILIKE :search OR cio.direction::text ILIKE :search OR cio.interaction_kind::text ILIKE :search OR cio.word_count::text ILIKE :search OR cio.char_count::text ILIKE :search)',
          { search: searchPattern },
        );
      }

      return qb;
    };
    const countQb = applyChatIoWhere(this.statisticsChatIo.createQueryBuilder('cio'));
    const total = await countQb.getCount();
    const dataQb = applyChatIoWhere(this.statisticsChatIo.createQueryBuilder('cio'));
    const rowsPlain = await dataQb.orderBy('cio.occurred_at', 'DESC').skip(offset).take(limit).getMany();
    const rows = rowsPlain.length === 0 ? [] : await this.loadChatIoWithRelations(rowsPlain.map((r) => r.id));

    return { rows, total };
  }

  private async loadChatIoWithRelations(ids: string[]): Promise<StatisticsChatIoEntity[]> {
    const entities = await this.statisticsChatIo.find({
      where: { id: In(ids) },
      relations: { statisticsClient: true, statisticsAgent: true, statisticsUser: true },
    });
    const byId = new Map(entities.map((e) => [e.id, e]));

    return ids.map((id) => byId.get(id)!).filter(Boolean);
  }

  /** Aggregate chat I/O (sum/avg word_count, char_count, count) */
  async queryChatIoAggregate(params: {
    statisticsClientIds: string[];
    agentId?: string;
    from?: string;
    to?: string;
    direction?: ChatDirection;
    interactionKind?: StatisticsInteractionKind;
    groupBy?: 'day' | 'hour';
  }): Promise<{
    totalMessages: number;
    totalWords: number;
    totalChars: number;
    avgWordsPerMessage: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalTokens: number;
    totalCostUsd: number;
    series?: { period: string; count: number; wordCount: number; charCount: number }[];
  }> {
    const { statisticsClientIds, agentId, from, to, direction, interactionKind, groupBy } = params;

    if (statisticsClientIds.length === 0) {
      return {
        totalMessages: 0,
        totalWords: 0,
        totalChars: 0,
        avgWordsPerMessage: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalTokens: 0,
        totalCostUsd: 0,
        series: [],
      };
    }

    let qb = this.statisticsChatIo
      .createQueryBuilder('cio')
      .where('cio.statistics_client_id IN (:...ids)', { ids: statisticsClientIds });

    if (agentId) {
      qb = qb.andWhere(
        'cio.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
        { agentId, ids: statisticsClientIds },
      );
    }

    if (from) qb = qb.andWhere('cio.occurred_at >= :from', { from });

    if (to) qb = qb.andWhere('cio.occurred_at <= :to', { to });

    if (direction) qb = qb.andWhere('cio.direction = :direction', { direction });

    if (interactionKind) qb = qb.andWhere('cio.interaction_kind = :interactionKind', { interactionKind });

    const raw = await qb
      .select([
        'COUNT(cio.id) AS count',
        'COALESCE(SUM(cio.word_count), 0) AS word_count',
        'COALESCE(SUM(cio.char_count), 0) AS char_count',
        'COALESCE(SUM(cio.input_tokens), 0) AS input_tokens',
        'COALESCE(SUM(cio.output_tokens), 0) AS output_tokens',
        'COALESCE(SUM(cio.cost_usd), 0) AS cost_usd',
      ])
      .getRawOne<{
        count: string;
        word_count: string;
        char_count: string;
        input_tokens: string;
        output_tokens: string;
        cost_usd: string;
      }>();
    const totalMessages = parseInt(raw?.count ?? '0', 10);
    const totalWords = parseInt(raw?.word_count ?? '0', 10);
    const totalChars = parseInt(raw?.char_count ?? '0', 10);
    const totalInputTokens = parseInt(raw?.input_tokens ?? '0', 10);
    const totalOutputTokens = parseInt(raw?.output_tokens ?? '0', 10);
    const totalTokens = totalInputTokens + totalOutputTokens;
    const totalCostUsd = parseFloat(raw?.cost_usd ?? '0') || 0;
    const avgWordsPerMessage = totalMessages > 0 ? totalWords / totalMessages : 0;
    let series: { period: string; count: number; wordCount: number; charCount: number }[] | undefined;

    if (groupBy) {
      const dateFormat =
        groupBy === 'day' ? "date_trunc('day', cio.occurred_at)" : "date_trunc('hour', cio.occurred_at)";
      const seriesQb = this.statisticsChatIo
        .createQueryBuilder('cio')
        .select([
          `${dateFormat} AS period`,
          'COUNT(cio.id) AS count',
          'COALESCE(SUM(cio.word_count), 0) AS word_count',
          'COALESCE(SUM(cio.char_count), 0) AS char_count',
        ])
        .where('cio.statistics_client_id IN (:...ids)', { ids: statisticsClientIds })
        .groupBy('period')
        .orderBy('period', 'ASC');

      if (agentId) {
        seriesQb.andWhere(
          'cio.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
          { agentId, ids: statisticsClientIds },
        );
      }

      if (from) seriesQb.andWhere('cio.occurred_at >= :from', { from });

      if (to) seriesQb.andWhere('cio.occurred_at <= :to', { to });

      if (direction) seriesQb.andWhere('cio.direction = :direction', { direction });

      if (interactionKind) seriesQb.andWhere('cio.interaction_kind = :interactionKind', { interactionKind });

      const seriesRows = await seriesQb.getRawMany<{
        period: string | Date;
        count: string;
        word_count: string;
        char_count: string;
      }>();

      series = seriesRows.map((r) => ({
        period: r.period instanceof Date ? r.period.toISOString() : String(r.period),
        count: parseInt(r.count ?? '0', 10),
        wordCount: parseInt(r.word_count ?? '0', 10),
        charCount: parseInt(r.char_count ?? '0', 10),
      }));
    }

    return {
      totalMessages,
      totalWords,
      totalChars,
      avgWordsPerMessage,
      totalInputTokens,
      totalOutputTokens,
      totalTokens,
      totalCostUsd,
      series,
    };
  }

  /** Query filter drops */
  async queryFilterDrops(params: {
    statisticsClientIds: string[];
    agentId?: string;
    filterType?: string;
    from?: string;
    to?: string;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<{ rows: StatisticsChatFilterDropEntity[]; total: number }> {
    const { statisticsClientIds, agentId, filterType, from, to, search, limit, offset } = params;

    if (statisticsClientIds.length === 0) return { rows: [], total: 0 };

    const sanitized = sanitizeSearch(search);

    if (sanitized) {
      // Filters applied in SQL after the search: fetch candidates unpaged, then page what passes them.
      const sqlFiltered = Boolean(agentId || filterType || from || to);
      const window = this.searchWindow(limit, offset, sqlFiltered);
      const openSearchIds = await this.trySearchIds(
        'filter-drops',
        sanitized,
        statisticsClientIds,
        window.limit,
        window.offset,
      );

      if (openSearchIds) {
        if (openSearchIds.ids.length === 0) {
          return { rows: [], total: 0 };
        }

        const applyFilterDropsWhere = (qb: ReturnType<typeof this.statisticsChatFilterDrops.createQueryBuilder>) => {
          qb = qb
            .where('fd.statistics_client_id IN (:...ids)', { ids: statisticsClientIds })
            .andWhere('fd.id IN (:...searchIds)', { searchIds: openSearchIds.ids });

          if (agentId) {
            qb = qb.andWhere(
              'fd.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
              { agentId, ids: statisticsClientIds },
            );
          }

          if (filterType) qb = qb.andWhere('fd.filter_type = :filterType', { filterType });

          if (from) qb = qb.andWhere('fd.occurred_at >= :from', { from });

          if (to) qb = qb.andWhere('fd.occurred_at <= :to', { to });

          return qb;
        };
        const total = await applyFilterDropsWhere(this.statisticsChatFilterDrops.createQueryBuilder('fd')).getCount();
        const rowsPlain = await applyFilterDropsWhere(this.statisticsChatFilterDrops.createQueryBuilder('fd'))
          .orderBy('fd.occurred_at', 'DESC')
          .getMany();
        const page = this.pageSearchMatches(openSearchIds, rowsPlain, { limit, offset, sqlFiltered, sqlTotal: total });
        const rows = page.ids.length === 0 ? [] : await this.loadFilterDropsWithRelations(page.ids);

        return { rows, total: page.total };
      }
    }

    const searchPattern = sanitized ? `%${escapeIlikePattern(sanitized)}%` : undefined;
    const applyFilterDropsWhere = (qb: ReturnType<typeof this.statisticsChatFilterDrops.createQueryBuilder>) => {
      qb = qb.where('fd.statistics_client_id IN (:...ids)', { ids: statisticsClientIds });

      if (agentId) {
        qb = qb.andWhere(
          'fd.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
          { agentId, ids: statisticsClientIds },
        );
      }

      if (filterType) qb = qb.andWhere('fd.filter_type = :filterType', { filterType });

      if (from) qb = qb.andWhere('fd.occurred_at >= :from', { from });

      if (to) qb = qb.andWhere('fd.occurred_at <= :to', { to });

      if (searchPattern) {
        qb = qb.andWhere(
          "(fd.filter_type ILIKE :search OR fd.filter_display_name ILIKE :search OR COALESCE(fd.filter_reason, '') ILIKE :search OR fd.direction::text ILIKE :search)",
          { search: searchPattern },
        );
      }

      return qb;
    };
    const countQb = applyFilterDropsWhere(this.statisticsChatFilterDrops.createQueryBuilder('fd'));
    const total = await countQb.getCount();
    const dataQb = applyFilterDropsWhere(this.statisticsChatFilterDrops.createQueryBuilder('fd'));
    const rowsPlain = await dataQb.orderBy('fd.occurred_at', 'DESC').skip(offset).take(limit).getMany();
    const rows = rowsPlain.length === 0 ? [] : await this.loadFilterDropsWithRelations(rowsPlain.map((r) => r.id));

    return { rows, total };
  }

  private async loadFilterDropsWithRelations(ids: string[]): Promise<StatisticsChatFilterDropEntity[]> {
    const entities = await this.statisticsChatFilterDrops.find({
      where: { id: In(ids) },
      relations: { statisticsClient: true, statisticsAgent: true, statisticsUser: true },
    });
    const byId = new Map(entities.map((e) => [e.id, e]));

    return ids.map((id) => byId.get(id)!).filter(Boolean);
  }

  /** Aggregate filter drops (count by filterType, direction; list unique filter types) */
  async queryFilterDropsAggregate(params: {
    statisticsClientIds: string[];
    agentId?: string;
    from?: string;
    to?: string;
  }): Promise<{
    filterDropCount: number;
    filterTypesBreakdown: { filterType: string; filterDisplayName: string | null; direction: string; count: number }[];
    uniqueFilterTypes: string[];
  }> {
    const { statisticsClientIds, agentId, from, to } = params;

    if (statisticsClientIds.length === 0) {
      return { filterDropCount: 0, filterTypesBreakdown: [], uniqueFilterTypes: [] };
    }

    let qb = this.statisticsChatFilterDrops
      .createQueryBuilder('fd')
      .where('fd.statistics_client_id IN (:...ids)', { ids: statisticsClientIds });

    if (agentId) {
      qb = qb.andWhere(
        'fd.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
        { agentId, ids: statisticsClientIds },
      );
    }

    if (from) qb = qb.andWhere('fd.occurred_at >= :from', { from });

    if (to) qb = qb.andWhere('fd.occurred_at <= :to', { to });

    const filterDropCount = await qb.getCount();
    const breakdownQb = this.statisticsChatFilterDrops
      .createQueryBuilder('fd')
      .select('fd.filter_type', 'filterType')
      // Human-readable rule name (same as the table rows) for chart legends; one name per type.
      .addSelect('MAX(fd.filter_display_name)', 'filterDisplayName')
      .addSelect('fd.direction', 'direction')
      .addSelect('COUNT(fd.id)', 'count')
      .where('fd.statistics_client_id IN (:...ids)', { ids: statisticsClientIds })
      .groupBy('fd.filter_type')
      .addGroupBy('fd.direction');

    if (agentId) {
      breakdownQb.andWhere(
        'fd.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
        { agentId, ids: statisticsClientIds },
      );
    }

    if (from) breakdownQb.andWhere('fd.occurred_at >= :from', { from });

    if (to) breakdownQb.andWhere('fd.occurred_at <= :to', { to });

    const breakdownRows = await breakdownQb.getRawMany<{
      filterType: string;
      filterDisplayName: string | null;
      direction: string;
      count: string;
    }>();
    const filterTypesBreakdown = breakdownRows.map((r) => ({
      filterType: r.filterType,
      filterDisplayName: r.filterDisplayName || null,
      direction: r.direction,
      count: parseInt(r.count ?? '0', 10),
    }));
    const distinctQb = this.statisticsChatFilterDrops
      .createQueryBuilder('fd')
      .select('DISTINCT fd.filter_type', 'filterType')
      .where('fd.statistics_client_id IN (:...ids)', { ids: statisticsClientIds });

    if (agentId) {
      distinctQb.andWhere(
        'fd.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
        { agentId, ids: statisticsClientIds },
      );
    }

    if (from) distinctQb.andWhere('fd.occurred_at >= :from', { from });

    if (to) distinctQb.andWhere('fd.occurred_at <= :to', { to });

    const distinctRows = await distinctQb.getRawMany<{ filterType: string }>();
    const uniqueFilterTypes = distinctRows.map((r) => r.filterType).filter(Boolean);

    return { filterDropCount, filterTypesBreakdown, uniqueFilterTypes };
  }

  /** Query filter flags (messages flagged/modified but not dropped) */
  async queryFilterFlags(params: {
    statisticsClientIds: string[];
    agentId?: string;
    filterType?: string;
    from?: string;
    to?: string;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<{ rows: StatisticsChatFilterFlagEntity[]; total: number }> {
    const { statisticsClientIds, agentId, filterType, from, to, search, limit, offset } = params;

    if (statisticsClientIds.length === 0) return { rows: [], total: 0 };

    const sanitized = sanitizeSearch(search);

    if (sanitized) {
      // Filters applied in SQL after the search: fetch candidates unpaged, then page what passes them.
      const sqlFiltered = Boolean(agentId || filterType || from || to);
      const window = this.searchWindow(limit, offset, sqlFiltered);
      const openSearchIds = await this.trySearchIds(
        'filter-flags',
        sanitized,
        statisticsClientIds,
        window.limit,
        window.offset,
      );

      if (openSearchIds) {
        if (openSearchIds.ids.length === 0) {
          return { rows: [], total: 0 };
        }

        const applyWhere = (qb: ReturnType<typeof this.statisticsChatFilterFlags.createQueryBuilder>) => {
          qb = qb
            .where('ff.statistics_client_id IN (:...ids)', { ids: statisticsClientIds })
            .andWhere('ff.id IN (:...searchIds)', { searchIds: openSearchIds.ids });

          if (agentId) {
            qb = qb.andWhere(
              'ff.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
              { agentId, ids: statisticsClientIds },
            );
          }

          if (filterType) qb = qb.andWhere('ff.filter_type = :filterType', { filterType });

          if (from) qb = qb.andWhere('ff.occurred_at >= :from', { from });

          if (to) qb = qb.andWhere('ff.occurred_at <= :to', { to });

          return qb;
        };
        const total = await applyWhere(this.statisticsChatFilterFlags.createQueryBuilder('ff')).getCount();
        const rowsPlain = await applyWhere(this.statisticsChatFilterFlags.createQueryBuilder('ff'))
          .orderBy('ff.occurred_at', 'DESC')
          .getMany();
        const page = this.pageSearchMatches(openSearchIds, rowsPlain, { limit, offset, sqlFiltered, sqlTotal: total });
        const rows = page.ids.length === 0 ? [] : await this.loadFilterFlagsWithRelations(page.ids);

        return { rows, total: page.total };
      }
    }

    const searchPattern = sanitized ? `%${escapeIlikePattern(sanitized)}%` : undefined;
    const applyWhere = (qb: ReturnType<typeof this.statisticsChatFilterFlags.createQueryBuilder>) => {
      qb = qb.where('ff.statistics_client_id IN (:...ids)', { ids: statisticsClientIds });

      if (agentId) {
        qb = qb.andWhere(
          'ff.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
          { agentId, ids: statisticsClientIds },
        );
      }

      if (filterType) qb = qb.andWhere('ff.filter_type = :filterType', { filterType });

      if (from) qb = qb.andWhere('ff.occurred_at >= :from', { from });

      if (to) qb = qb.andWhere('ff.occurred_at <= :to', { to });

      if (searchPattern) {
        qb = qb.andWhere(
          "(ff.filter_type ILIKE :search OR ff.filter_display_name ILIKE :search OR COALESCE(ff.filter_reason, '') ILIKE :search OR ff.direction::text ILIKE :search)",
          { search: searchPattern },
        );
      }

      return qb;
    };
    const countQb = applyWhere(this.statisticsChatFilterFlags.createQueryBuilder('ff'));
    const total = await countQb.getCount();
    const dataQb = applyWhere(this.statisticsChatFilterFlags.createQueryBuilder('ff'));
    const rowsPlain = await dataQb.orderBy('ff.occurred_at', 'DESC').skip(offset).take(limit).getMany();
    const rows = rowsPlain.length === 0 ? [] : await this.loadFilterFlagsWithRelations(rowsPlain.map((r) => r.id));

    return { rows, total };
  }

  private async loadFilterFlagsWithRelations(ids: string[]): Promise<StatisticsChatFilterFlagEntity[]> {
    const entities = await this.statisticsChatFilterFlags.find({
      where: { id: In(ids) },
      relations: { statisticsClient: true, statisticsAgent: true, statisticsUser: true },
    });
    const byId = new Map(entities.map((e) => [e.id, e]));

    return ids.map((id) => byId.get(id)!).filter(Boolean);
  }

  /** Aggregate filter flags (count by filterType, direction; list unique filter types) */
  async queryFilterFlagsAggregate(params: {
    statisticsClientIds: string[];
    agentId?: string;
    from?: string;
    to?: string;
  }): Promise<{
    filterFlagCount: number;
    filterTypesBreakdown: { filterType: string; filterDisplayName: string | null; direction: string; count: number }[];
    uniqueFilterTypes: string[];
  }> {
    const { statisticsClientIds, agentId, from, to } = params;

    if (statisticsClientIds.length === 0) {
      return { filterFlagCount: 0, filterTypesBreakdown: [], uniqueFilterTypes: [] };
    }

    let qb = this.statisticsChatFilterFlags
      .createQueryBuilder('ff')
      .where('ff.statistics_client_id IN (:...ids)', { ids: statisticsClientIds });

    if (agentId) {
      qb = qb.andWhere(
        'ff.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
        { agentId, ids: statisticsClientIds },
      );
    }

    if (from) qb = qb.andWhere('ff.occurred_at >= :from', { from });

    if (to) qb = qb.andWhere('ff.occurred_at <= :to', { to });

    const filterFlagCount = await qb.getCount();
    const breakdownQb = this.statisticsChatFilterFlags
      .createQueryBuilder('ff')
      .select('ff.filter_type', 'filter_type')
      .addSelect('MAX(ff.filter_display_name)', 'filter_display_name')
      .addSelect('ff.direction', 'direction')
      .addSelect('COUNT(ff.id)', 'count')
      .where('ff.statistics_client_id IN (:...ids)', { ids: statisticsClientIds })
      .groupBy('ff.filter_type')
      .addGroupBy('ff.direction');

    if (agentId) {
      breakdownQb.andWhere(
        'ff.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
        { agentId, ids: statisticsClientIds },
      );
    }

    if (from) breakdownQb.andWhere('ff.occurred_at >= :from', { from });

    if (to) breakdownQb.andWhere('ff.occurred_at <= :to', { to });

    const breakdownRows = await breakdownQb.getRawMany<{
      filter_type: string;
      filter_display_name: string | null;
      direction: string;
      count: string;
    }>();
    const filterTypesBreakdown = breakdownRows.map((r) => ({
      filterType: r.filter_type,
      filterDisplayName: r.filter_display_name || null,
      direction: r.direction,
      count: parseInt(r.count ?? '0', 10),
    }));
    const distinctQb = this.statisticsChatFilterFlags
      .createQueryBuilder('ff')
      .select('DISTINCT ff.filter_type', 'filter_type')
      .where('ff.statistics_client_id IN (:...ids)', { ids: statisticsClientIds });

    if (agentId) {
      distinctQb.andWhere(
        'ff.statistics_agent_id IN (SELECT id FROM statistics_agents WHERE original_agent_id = :agentId AND statistics_client_id IN (:...ids))',
        { agentId, ids: statisticsClientIds },
      );
    }

    if (from) distinctQb.andWhere('ff.occurred_at >= :from', { from });

    if (to) distinctQb.andWhere('ff.occurred_at <= :to', { to });

    const distinctRows = await distinctQb.getRawMany<{ filter_type: string }>();
    const uniqueFilterTypes = distinctRows.map((r) => r.filter_type).filter(Boolean);

    return { filterFlagCount, filterTypesBreakdown, uniqueFilterTypes };
  }

  /** Query entity events (filter by client via related entities) */
  async queryEntityEvents(params: {
    statisticsClientIds: string[];
    entityType?: StatisticsEntityType;
    eventType?: StatisticsEntityEventType;
    from?: string;
    to?: string;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<{ rows: StatisticsEntityEventEntity[]; total: number }> {
    const { statisticsClientIds, entityType, eventType, from, to, search, limit, offset } = params;

    if (statisticsClientIds.length === 0) return { rows: [], total: 0 };

    const sanitized = sanitizeSearch(search);
    const subQs: string[] = [
      'e.statistics_clients_id IN (:...ids)',
      'e.statistics_agents_id IN (SELECT id FROM statistics_agents WHERE statistics_client_id IN (:...ids))',
      'e.statistics_client_users_id IN (SELECT id FROM statistics_client_users WHERE statistics_client_id IN (:...ids))',
      'e.statistics_provisioning_references_id IN (SELECT id FROM statistics_provisioning_references WHERE statistics_client_id IN (:...ids))',
    ];

    if (sanitized) {
      // Filters applied in SQL after the search: fetch candidates unpaged, then page what passes them.
      const sqlFiltered = Boolean(entityType || eventType || from || to);
      const window = this.searchWindow(limit, offset, sqlFiltered);
      const openSearchIds = await this.trySearchIds(
        'entity-events',
        sanitized,
        statisticsClientIds,
        window.limit,
        window.offset,
      );

      if (openSearchIds) {
        if (openSearchIds.ids.length === 0) {
          return { rows: [], total: 0 };
        }

        let qb = this.statisticsEntityEvents
          .createQueryBuilder('e')
          .where(`(${subQs.join(' OR ')})`, { ids: statisticsClientIds })
          .andWhere('e.id IN (:...searchIds)', { searchIds: openSearchIds.ids });

        if (entityType) qb = qb.andWhere('e.entity_type = :entityType', { entityType });

        if (eventType) qb = qb.andWhere('e.event_type = :eventType', { eventType });

        if (from) qb = qb.andWhere('e.occurred_at >= :from', { from });

        if (to) qb = qb.andWhere('e.occurred_at <= :to', { to });

        const total = await qb.getCount();
        const rowsPlain = await qb.orderBy('e.occurred_at', 'DESC').getMany();
        const page = this.pageSearchMatches(openSearchIds, rowsPlain, { limit, offset, sqlFiltered, sqlTotal: total });
        const rows = page.ids.length === 0 ? [] : await this.loadEntityEventsWithRelations(page.ids);

        return { rows, total: page.total };
      }
    }

    const searchPattern = sanitized ? `%${escapeIlikePattern(sanitized)}%` : undefined;
    let qb = this.statisticsEntityEvents
      .createQueryBuilder('e')
      .where(`(${subQs.join(' OR ')})`, { ids: statisticsClientIds });

    if (entityType) qb = qb.andWhere('e.entity_type = :entityType', { entityType });

    if (eventType) qb = qb.andWhere('e.event_type = :eventType', { eventType });

    if (from) qb = qb.andWhere('e.occurred_at >= :from', { from });

    if (to) qb = qb.andWhere('e.occurred_at <= :to', { to });

    if (searchPattern) {
      qb = qb.andWhere(
        '(e.entity_type::text ILIKE :search OR e.event_type::text ILIKE :search OR e.original_entity_id::text ILIKE :search)',
        { search: searchPattern },
      );
    }

    const countQb = this.statisticsEntityEvents
      .createQueryBuilder('e')
      .where(`(${subQs.join(' OR ')})`, { ids: statisticsClientIds });

    if (entityType) countQb.andWhere('e.entity_type = :entityType', { entityType });

    if (eventType) countQb.andWhere('e.event_type = :eventType', { eventType });

    if (from) countQb.andWhere('e.occurred_at >= :from', { from });

    if (to) countQb.andWhere('e.occurred_at <= :to', { to });

    if (searchPattern) {
      countQb.andWhere(
        '(e.entity_type::text ILIKE :search OR e.event_type::text ILIKE :search OR e.original_entity_id::text ILIKE :search)',
        { search: searchPattern },
      );
    }

    const total = await countQb.getCount();
    const rowsPlain = await qb.orderBy('e.occurred_at', 'DESC').skip(offset).take(limit).getMany();
    const rows = rowsPlain.length === 0 ? [] : await this.loadEntityEventsWithRelations(rowsPlain.map((r) => r.id));

    return { rows, total };
  }

  /**
   * Grouped chat I/O totals for OTEL gauges (original workspace id + direction + kind).
   */
  async countChatIoGroupedForMetrics(): Promise<
    Array<{
      clientId: string;
      direction: string;
      interactionKind: string;
      count: number;
      wordCount: number;
      charCount: number;
      inputTokens: number;
      outputTokens: number;
      reasoningTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
      costUsd: number;
    }>
  > {
    const rows = await this.statisticsChatIo
      .createQueryBuilder('cio')
      .innerJoin('cio.statisticsClient', 'client')
      .select('client.original_client_id', 'clientId')
      .addSelect('cio.direction', 'direction')
      .addSelect('cio.interaction_kind', 'interactionKind')
      .addSelect('COUNT(cio.id)', 'count')
      .addSelect('COALESCE(SUM(cio.word_count), 0)', 'wordCount')
      .addSelect('COALESCE(SUM(cio.char_count), 0)', 'charCount')
      .addSelect('COALESCE(SUM(cio.input_tokens), 0)', 'inputTokens')
      .addSelect('COALESCE(SUM(cio.output_tokens), 0)', 'outputTokens')
      .addSelect('COALESCE(SUM(cio.reasoning_tokens), 0)', 'reasoningTokens')
      .addSelect('COALESCE(SUM(cio.cache_read_tokens), 0)', 'cacheReadTokens')
      .addSelect('COALESCE(SUM(cio.cache_write_tokens), 0)', 'cacheWriteTokens')
      .addSelect('COALESCE(SUM(cio.cost_usd), 0)', 'costUsd')
      .groupBy('client.original_client_id')
      .addGroupBy('cio.direction')
      .addGroupBy('cio.interaction_kind')
      .getRawMany<{
        clientId: string;
        direction: string;
        interactionKind: string;
        count: string;
        wordCount: string;
        charCount: string;
        inputTokens: string;
        outputTokens: string;
        reasoningTokens: string;
        cacheReadTokens: string;
        cacheWriteTokens: string;
        costUsd: string;
      }>();

    return rows.map((row) => ({
      clientId: row.clientId,
      direction: row.direction,
      interactionKind: row.interactionKind,
      count: parseInt(row.count ?? '0', 10),
      wordCount: parseInt(row.wordCount ?? '0', 10),
      charCount: parseInt(row.charCount ?? '0', 10),
      inputTokens: Number(row.inputTokens ?? 0),
      outputTokens: Number(row.outputTokens ?? 0),
      reasoningTokens: Number(row.reasoningTokens ?? 0),
      cacheReadTokens: Number(row.cacheReadTokens ?? 0),
      cacheWriteTokens: Number(row.cacheWriteTokens ?? 0),
      costUsd: Number(row.costUsd ?? 0),
    }));
  }

  /** Grouped filter-drop totals for OTEL gauges. */
  async countFilterDropsGroupedForMetrics(): Promise<
    Array<{ clientId: string; direction: string; filterType: string; count: number }>
  > {
    const rows = await this.statisticsChatFilterDrops
      .createQueryBuilder('fd')
      .innerJoin('fd.statisticsClient', 'client')
      .select('client.original_client_id', 'clientId')
      .addSelect('fd.direction', 'direction')
      .addSelect('fd.filter_type', 'filterType')
      .addSelect('COUNT(fd.id)', 'count')
      .groupBy('client.original_client_id')
      .addGroupBy('fd.direction')
      .addGroupBy('fd.filter_type')
      .getRawMany<{ clientId: string; direction: string; filterType: string; count: string }>();

    return rows.map((row) => ({
      clientId: row.clientId,
      direction: row.direction,
      filterType: row.filterType,
      count: parseInt(row.count ?? '0', 10),
    }));
  }

  /** Grouped filter-flag totals for OTEL gauges. */
  async countFilterFlagsGroupedForMetrics(): Promise<
    Array<{ clientId: string; direction: string; filterType: string; count: number }>
  > {
    const rows = await this.statisticsChatFilterFlags
      .createQueryBuilder('ff')
      .innerJoin('ff.statisticsClient', 'client')
      .select('client.original_client_id', 'clientId')
      .addSelect('ff.direction', 'direction')
      .addSelect('ff.filter_type', 'filterType')
      .addSelect('COUNT(ff.id)', 'count')
      .groupBy('client.original_client_id')
      .addGroupBy('ff.direction')
      .addGroupBy('ff.filter_type')
      .getRawMany<{ clientId: string; direction: string; filterType: string; count: string }>();

    return rows.map((row) => ({
      clientId: row.clientId,
      direction: row.direction,
      filterType: row.filterType,
      count: parseInt(row.count ?? '0', 10),
    }));
  }

  /** Instance-wide entity lifecycle event totals for OTEL gauges (entity type + event type). */
  async countEntityEventsGroupedForMetrics(): Promise<Array<{ entityType: string; eventType: string; count: number }>> {
    const rows = await this.statisticsEntityEvents
      .createQueryBuilder('ee')
      .select('ee.entity_type', 'entityType')
      .addSelect('ee.event_type', 'eventType')
      .addSelect('COUNT(ee.id)', 'count')
      .groupBy('ee.entity_type')
      .addGroupBy('ee.event_type')
      .getRawMany<{ entityType: string; eventType: string; count: string }>();

    return rows.map((row) => ({
      entityType: row.entityType,
      eventType: row.eventType,
      count: parseInt(row.count ?? '0', 10),
    }));
  }

  private async loadEntityEventsWithRelations(ids: string[]): Promise<StatisticsEntityEventEntity[]> {
    const entities = await this.statisticsEntityEvents.find({
      where: { id: In(ids) },
      relations: { statisticsUser: true, statisticsAgents: { statisticsClient: true } },
    });
    const byId = new Map(entities.map((e) => [e.id, e]));

    return ids.map((id) => byId.get(id)!).filter(Boolean);
  }
}
