const setGauge = jest.fn();
const clearGauge = jest.fn();
const shouldCollectOtelDbMetrics = jest.fn(() => true);

jest.mock('@forepath/shared/backend/util-otel', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-otel'),
  clearGauge,
  setGauge,
  shouldCollectOtelDbMetrics,
}));

jest.mock('../repositories/clients.repository', () => ({
  ClientsRepository: class ClientsRepository {},
}));

jest.mock('../repositories/statistics.repository', () => ({
  StatisticsRepository: class StatisticsRepository {},
}));

jest.mock('../repositories/statistics-security.repository', () => ({
  StatisticsSecurityRepository: class StatisticsSecurityRepository {},
}));

jest.mock('../entities/agent-handoff.entity', () => ({ AgentHandoffEntity: class AgentHandoffEntity {} }));
jest.mock('../entities/agent-task-run.entity', () => ({ AgentTaskRunEntity: class AgentTaskRunEntity {} }));
jest.mock('../entities/chat-plan.entity', () => ({ ChatPlanEntity: class ChatPlanEntity {} }));
jest.mock('../entities/deployment-run.entity', () => ({ DeploymentRunEntity: class DeploymentRunEntity {} }));
jest.mock('../entities/knowledge-node.entity', () => ({ KnowledgeNodeEntity: class KnowledgeNodeEntity {} }));
jest.mock('../entities/ticket-automation-run.entity', () => ({
  TicketAutomationRunEntity: class TicketAutomationRunEntity {},
}));
jest.mock('../entities/ticket.entity', () => ({ TicketEntity: class TicketEntity {} }));

jest.mock('../entities/ticket.enums', () => ({
  TicketStatus: {
    DRAFT: 'draft',
    TODO: 'todo',
    IN_PROGRESS: 'in_progress',
    PROTOTYPE: 'prototype',
    DONE: 'done',
    CLOSED: 'closed',
  },
}));

jest.mock('../entities/statistics-chat-io.entity', () => ({
  ChatDirection: { INPUT: 'input', OUTPUT: 'output' },
  StatisticsInteractionKind: {
    CHAT: 'chat',
    PROMPT_ENHANCEMENT: 'prompt_enhancement',
  },
}));

import { AgenstraMetricsCollectorService } from './agenstra-metrics-collector.service';

type QueryRow = Record<string, string | null>;

function queryBuilder(rows: QueryRow[]) {
  const qb = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    addGroupBy: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue(rows),
  };

  return qb;
}

function repositoryReturning(rows: QueryRow[]) {
  return { createQueryBuilder: jest.fn(() => queryBuilder(rows)) };
}

describe('AgenstraMetricsCollectorService', () => {
  const clientsRepository = {
    count: jest.fn(),
    findAllIds: jest.fn(),
  };
  const statisticsRepository = {
    countChatIoGroupedForMetrics: jest.fn(),
    countFilterDropsGroupedForMetrics: jest.fn(),
    countFilterFlagsGroupedForMetrics: jest.fn(),
    countEntityEventsGroupedForMetrics: jest.fn(),
  };
  const statisticsSecurityRepository = {
    countEgressEventsGroupedForMetrics: jest.fn(),
  };
  const gaugeCalls = (name: string) =>
    setGauge.mock.calls
      .filter((call) => call[1] === name)
      .map((call) => ({ value: call[2] as number, attrs: call[3] as Record<string, string> }));

  function createService(overrides: Partial<Record<string, ReturnType<typeof repositoryReturning>>> = {}) {
    return new AgenstraMetricsCollectorService(
      clientsRepository as never,
      (overrides['ticket'] ?? repositoryReturning([{ c0: 'client-a', c1: 'todo', count: '4' }])) as never,
      statisticsRepository as never,
      statisticsSecurityRepository as never,
      (overrides['knowledge'] ?? repositoryReturning([{ clientId: 'client-a', count: '5' }])) as never,
      (overrides['deployment'] ??
        repositoryReturning([
          { c0: 'completed', c1: 'success', count: '3' },
          { c0: 'in_progress', c1: null, count: '1' },
        ])) as never,
      (overrides['automation'] ?? repositoryReturning([{ c0: 'succeeded', count: '2' }])) as never,
      (overrides['taskRun'] ?? repositoryReturning([{ c0: 'failed', count: '6' }])) as never,
      (overrides['handoff'] ?? repositoryReturning([{ c0: 'pending', count: '1' }])) as never,
      (overrides['chatPlan'] ?? repositoryReturning([{ c0: 'ready', count: '8' }])) as never,
    );
  }

  async function collect(service: AgenstraMetricsCollectorService): Promise<void> {
    await (service as unknown as { collectMetrics: () => Promise<void> }).collectMetrics();
  }

  beforeEach(() => {
    jest.clearAllMocks();
    shouldCollectOtelDbMetrics.mockReturnValue(true);
    clientsRepository.count.mockResolvedValue(1);
    clientsRepository.findAllIds.mockResolvedValue(['client-a']);
    statisticsRepository.countChatIoGroupedForMetrics.mockResolvedValue([
      {
        clientId: 'client-a',
        direction: 'input',
        interactionKind: 'chat',
        count: 12,
        wordCount: 100,
        charCount: 500,
        inputTokens: 0,
        outputTokens: 0,
        reasoningTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUsd: 0,
      },
      {
        clientId: 'client-a',
        direction: 'output',
        interactionKind: 'chat',
        count: 10,
        wordCount: 300,
        charCount: 1500,
        inputTokens: 1000,
        outputTokens: 200,
        reasoningTokens: 50,
        cacheReadTokens: 400,
        cacheWriteTokens: 30,
        costUsd: 0.25,
      },
      {
        clientId: 'client-a',
        direction: 'output',
        interactionKind: 'prompt_enhancement',
        count: 1,
        wordCount: 10,
        charCount: 50,
        inputTokens: 100,
        outputTokens: 20,
        reasoningTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUsd: 0.05,
      },
      {
        clientId: 'client-deleted',
        direction: 'input',
        interactionKind: 'chat',
        count: 99,
        wordCount: 99,
        charCount: 99,
        inputTokens: 0,
        outputTokens: 0,
        reasoningTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUsd: 9,
      },
    ]);
    statisticsRepository.countFilterDropsGroupedForMetrics.mockResolvedValue([
      { clientId: 'client-a', direction: 'incoming', filterType: 'message-filters-incoming', count: 3 },
      { clientId: 'client-a', direction: 'incoming', filterType: 'custom-a', count: 1 },
      { clientId: 'client-a', direction: 'incoming', filterType: 'custom-b', count: 2 },
      { clientId: 'client-deleted', direction: 'incoming', filterType: 'noop', count: 5 },
    ]);
    statisticsRepository.countFilterFlagsGroupedForMetrics.mockResolvedValue([
      { clientId: 'client-a', direction: 'outgoing', filterType: 'message-filters-outgoing', count: 2 },
    ]);
    statisticsRepository.countEntityEventsGroupedForMetrics.mockResolvedValue([
      { entityType: 'agent', eventType: 'created', count: 4 },
    ]);
    statisticsSecurityRepository.countEgressEventsGroupedForMetrics.mockResolvedValue([
      { clientId: 'client-a', kind: 'web', decision: 'blocked', count: 7 },
    ]);
  });

  it('does not poll when DB metrics collection is disabled for the process', () => {
    shouldCollectOtelDbMetrics.mockReturnValue(false);
    const service = createService();

    service.onModuleInit();

    expect(clientsRepository.count).not.toHaveBeenCalled();
    service.onModuleDestroy();
  });

  it('sets workspace, ticket, chat, filter-trigger, and egress gauges', async () => {
    await collect(createService());

    expect(setGauge).toHaveBeenCalledWith('forepath.agenstra', 'agenstra.workspaces', 1);
    expect(gaugeCalls('agenstra.tickets')).toContainEqual({
      value: 4,
      attrs: { client_id: 'client-a', status: 'todo' },
    });
    expect(gaugeCalls('agenstra.tickets')).toContainEqual({
      value: 0,
      attrs: { client_id: 'client-a', status: 'done' },
    });
    expect(gaugeCalls('agenstra.chat_messages')).toContainEqual({
      value: 12,
      attrs: { client_id: 'client-a', direction: 'input', interaction_kind: 'chat' },
    });
    expect(gaugeCalls('agenstra.chat_words')).toContainEqual({
      value: 100,
      attrs: { client_id: 'client-a', direction: 'input', interaction_kind: 'chat' },
    });
    expect(gaugeCalls('agenstra.chat_chars')).toContainEqual({
      value: 500,
      attrs: { client_id: 'client-a', direction: 'input', interaction_kind: 'chat' },
    });
    expect(gaugeCalls('agenstra.filter_flags')).toEqual([
      {
        value: 2,
        attrs: { client_id: 'client-a', direction: 'outgoing', filter_type: 'message-filters-outgoing' },
      },
    ]);
    expect(gaugeCalls('agenstra.egress_events')).toEqual([
      { value: 7, attrs: { client_id: 'client-a', kind: 'web', decision: 'blocked' } },
    ]);
  });

  it('normalises unknown filter types to other and skips deleted workspaces', async () => {
    await collect(createService());

    expect(gaugeCalls('agenstra.filter_drops')).toEqual([
      {
        value: 3,
        attrs: { client_id: 'client-a', direction: 'incoming', filter_type: 'message-filters-incoming' },
      },
      { value: 3, attrs: { client_id: 'client-a', direction: 'incoming', filter_type: 'other' } },
    ]);
    expect(
      setGauge.mock.calls.some((call) => (call[3] as Record<string, string>)?.['client_id'] === 'client-deleted'),
    ).toBe(false);
  });

  it('clears every gauge before re-setting it so stale series disappear', async () => {
    await collect(createService());

    for (const name of ['agenstra.tickets', 'agenstra.chat_tokens', 'agenstra.filter_drops', 'agenstra.handoffs']) {
      expect(clearGauge).toHaveBeenCalledWith('forepath.agenstra', name);
    }
  });

  it('sums token and cost gauges per workspace over all interaction kinds', async () => {
    await collect(createService());

    const tokens = gaugeCalls('agenstra.chat_tokens');

    expect(tokens).toContainEqual({
      value: 1100,
      attrs: { client_id: 'client-a', direction: 'output', token_type: 'input' },
    });
    expect(tokens).toContainEqual({
      value: 220,
      attrs: { client_id: 'client-a', direction: 'output', token_type: 'output' },
    });
    expect(tokens).toContainEqual({
      value: 400,
      attrs: { client_id: 'client-a', direction: 'output', token_type: 'cache_read' },
    });
    expect(tokens).toContainEqual({
      value: 0,
      attrs: { client_id: 'client-a', direction: 'input', token_type: 'reasoning' },
    });
    expect(gaugeCalls('agenstra.chat_cost_usd')).toEqual([
      { value: expect.closeTo(0.3, 10), attrs: { client_id: 'client-a' } },
    ]);
  });

  it('sets knowledge page, run, task, handoff, plan, and entity event gauges', async () => {
    await collect(createService());

    expect(gaugeCalls('agenstra.knowledge_pages')).toEqual([{ value: 5, attrs: { client_id: 'client-a' } }]);
    expect(gaugeCalls('agenstra.deployment_runs')).toContainEqual({
      value: 3,
      attrs: { status: 'completed', conclusion: 'success' },
    });
    expect(gaugeCalls('agenstra.deployment_runs')).toContainEqual({
      value: 1,
      attrs: { status: 'in_progress', conclusion: 'none' },
    });
    expect(gaugeCalls('agenstra.deployment_runs')).not.toContainEqual({
      value: 0,
      attrs: { status: 'queued', conclusion: 'success' },
    });
    expect(gaugeCalls('agenstra.automation_runs')).toContainEqual({ value: 2, attrs: { status: 'succeeded' } });
    expect(gaugeCalls('agenstra.automation_runs')).toContainEqual({ value: 0, attrs: { status: 'failed' } });
    expect(gaugeCalls('agenstra.task_runs')).toContainEqual({ value: 6, attrs: { status: 'failed' } });
    expect(gaugeCalls('agenstra.handoffs')).toContainEqual({ value: 1, attrs: { status: 'pending' } });
    expect(gaugeCalls('agenstra.chat_plans')).toContainEqual({ value: 8, attrs: { status: 'ready' } });
    expect(gaugeCalls('agenstra.entity_events')).toContainEqual({
      value: 4,
      attrs: { entity_type: 'agent', event_type: 'created' },
    });
    expect(gaugeCalls('agenstra.entity_events')).toContainEqual({
      value: 0,
      attrs: { entity_type: 'client', event_type: 'deleted' },
    });
  });

  it('reports unknown status values as other', async () => {
    await collect(createService({ taskRun: repositoryReturning([{ c0: 'mystery', count: '2' }]) }));

    expect(gaugeCalls('agenstra.task_runs')).toContainEqual({ value: 2, attrs: { status: 'other' } });
  });
});
