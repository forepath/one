import { AuthenticationType } from '@forepath/identity/backend';
import type { ClientEntity } from '@forepath/identity/backend';
import { INSTANCE_SCOPE_KEY, NotificationDispatcherService } from '@forepath/shared/backend';

import type { TicketResponseDto } from '../dto/tickets/ticket-response.dto';

import { AgenstraNotificationPublisher } from './agenstra-notification.publisher';

describe('AgenstraNotificationPublisher', () => {
  it('publishes client events with instance scope and client id', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);
    const client = {
      id: 'client-1',
      name: 'Workspace A',
      endpoint: 'https://agent.example',
      authenticationType: AuthenticationType.API_KEY,
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    } as ClientEntity;

    publisher.publishClient('client.created', client);

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'client.created',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: expect.objectContaining({
        id: 'client-1',
        name: 'Workspace A',
        createdAt: '2026-07-01T10:00:00.000Z',
      }),
    });
  });

  it('publishes agent lifecycle events without credentials or git remotes', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishAgent('agent.created', 'client-1', {
      id: 'agent-1',
      name: 'build-agent',
      description: 'Builds things',
      agentType: 'opencode',
      git: { repositoryUrl: 'https://user:token@git.example/repo.git', setupMode: 'clone' },
      isolation: { level: 'sandboxed', runtime: 'runsc-systrap' },
      password: 'generated-secret',
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-01T10:00:00.000Z'),
    } as never);

    const call = (dispatcher.publishFireAndForget as jest.Mock).mock.calls[0][0];

    expect(call).toEqual({
      type: 'agent.created',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: {
        id: 'agent-1',
        clientId: 'client-1',
        name: 'build-agent',
        description: 'Builds things',
        agentType: 'opencode',
        isolationLevel: 'sandboxed',
        createdAt: '2026-07-01T10:00:00.000Z',
        updatedAt: '2026-07-01T10:00:00.000Z',
      },
    });
    expect(JSON.stringify(call)).not.toContain('generated-secret');
    expect(JSON.stringify(call)).not.toContain('token@');
  });

  it('publishes agent.deleted with identifiers only', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishAgent('agent.deleted', 'client-1', { id: 'agent-1', clientId: 'client-1' });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'agent.deleted',
        clientId: 'client-1',
        data: expect.objectContaining({ id: 'agent-1', clientId: 'client-1', name: null }),
      }),
    );
  });

  it('publishes knowledge node events without page content', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishKnowledgeNode('knowledge_node.updated', {
      id: 'node-1',
      clientId: 'client-1',
      nodeType: 'page',
      title: 'Runbook',
      parentId: 'folder-1',
      sortOrder: 2,
      longSha: 'abc',
      content: 'secret body',
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    } as never);

    const call = (dispatcher.publishFireAndForget as jest.Mock).mock.calls[0][0];

    expect(call).toEqual({
      type: 'knowledge_node.updated',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: {
        id: 'node-1',
        clientId: 'client-1',
        nodeType: 'page',
        title: 'Runbook',
        parentId: 'folder-1',
        sortOrder: 2,
        longSha: 'abc',
        createdAt: '2026-07-01T10:00:00.000Z',
        updatedAt: '2026-07-02T10:00:00.000Z',
      },
    });
    expect(JSON.stringify(call)).not.toContain('secret body');
  });

  it('publishes ticket events with workspace client id', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);
    const ticket = {
      id: 'ticket-1',
      clientId: 'client-1',
      title: 'Fix bug',
      priority: 'medium',
      status: 'draft',
      automationEligible: false,
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-01T10:00:00.000Z'),
    } as TicketResponseDto;

    publisher.publishTicket('ticket.updated', ticket);

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'ticket.updated',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: expect.objectContaining({
        id: 'ticket-1',
        title: 'Fix bug',
      }),
    });
    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.not.objectContaining({ content: expect.anything() }),
      }),
    );
  });

  it('publishes agent configuration updates (instance-wide for the global layer)', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishAgentConfigUpdated({
      layer: 'global',
      clientId: null,
      agentId: null,
      changedRoots: ['egress'],
      securityRootsChanged: ['egress'],
      locksChanged: false,
      secretKeysChanged: [],
      updatedByUserId: 'user-1',
    });
    publisher.publishAgentConfigUpdated({
      layer: 'workspace',
      clientId: 'client-1',
      changedRoots: ['message_filters'],
      securityRootsChanged: ['message_filters'],
      locksChanged: true,
      secretKeysChanged: [],
    });

    expect(dispatcher.publishFireAndForget).toHaveBeenNthCalledWith(1, {
      type: 'agent_config.updated',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: undefined,
      data: expect.objectContaining({ layer: 'global', changedRoots: ['egress'] }),
    });
    expect(dispatcher.publishFireAndForget).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ type: 'agent_config.updated', clientId: 'client-1' }),
    );
  });

  it('publishes egress decision, guard and policy events with workspace client id', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishEgressDecision('egress.blocked', 'client-1', {
      agentId: 'agent-1',
      kind: 'web',
      decision: 'blocked',
      host: 'example.org',
      rule: 'deny_host',
      count: 3,
      firstSeenAt: '2026-10-12T10:00:00.000Z',
      lastSeenAt: '2026-10-12T10:00:05.000Z',
    });
    publisher.publishEgressGuardFailed('client-1', {
      agentId: 'agent-1',
      message: 'guard_missing',
      occurredAt: '2026-10-12T10:00:00.000Z',
    });
    publisher.publishEgressPolicy('egress.policy_applied', 'client-1', { agentId: 'agent-1', mode: 'enforce' });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'egress.blocked',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: expect.objectContaining({ host: 'example.org', count: 3 }),
    });
    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'egress.guard_failed', clientId: 'client-1' }),
    );
    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'egress.policy_applied', data: { agentId: 'agent-1', mode: 'enforce' } }),
    );
  });

  it('publishes chat message events with workspace client id', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishChatMessage('client-1', {
      agentId: 'agent-1',
      direction: 'incoming',
      source: 'user',
      message: 'Hello agent',
      userId: 'user-1',
      chatId: 'chat-1',
    });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'chat_message.created',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: expect.objectContaining({
        agentId: 'agent-1',
        message: 'Hello agent',
        source: 'user',
        chatId: 'chat-1',
      }),
    });
  });

  it('publishes agent session failure events with workspace client id', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishAgentSessionFailed('client-1', {
      agentId: 'agent-1',
      message: 'Session initialize failed',
      code: 'AGENT_SESSION_FAILED',
    });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'agent.session_failed',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: expect.objectContaining({
        agentId: 'agent-1',
        code: 'AGENT_SESSION_FAILED',
      }),
    });
  });

  it('publishes agent permission denied events with workspace client id', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishAgentPermissionDenied('client-1', {
      agentId: 'agent-1',
      message: 'Session permission denied',
    });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'agent.permission_denied',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: expect.objectContaining({
        agentId: 'agent-1',
      }),
    });
  });

  it('publishes agent chat failed events with workspace client id', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishAgentChatFailed('client-1', {
      agentId: 'agent-1',
      message: 'Error processing chat message',
      code: 'CHAT_ERROR',
    });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'agent.chat_failed',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: expect.objectContaining({
        agentId: 'agent-1',
        code: 'CHAT_ERROR',
      }),
    });
  });

  it('publishes message filter triggered events with workspace client id', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishMessageFilterTriggered('client-1', {
      agentId: 'agent-1',
      direction: 'incoming',
      status: 'dropped',
      filterType: 'regex',
      filterDisplayName: 'Secrets',
      reason: 'Matched secret pattern',
      wordCount: 3,
      charCount: 11,
      userId: 'user-1',
    });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'message_filter.triggered',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: expect.objectContaining({
        status: 'dropped',
        filterDisplayName: 'Secrets',
      }),
    });
  });

  it('publishes ticket comment events without author email', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishTicketComment('client-1', {
      id: 'comment-1',
      ticketId: 'ticket-1',
      authorUserId: 'user-1',
      authorEmail: 'user@example.com',
      body: 'Looks good',
      createdAt: new Date('2026-07-01T11:00:00.000Z'),
    });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'ticket.comment.created',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: {
        id: 'comment-1',
        ticketId: 'ticket-1',
        authorUserId: 'user-1',
        body: 'Looks good',
        createdAt: '2026-07-01T11:00:00.000Z',
      },
    });
  });

  it('publishes environment events without secret values', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishEnvironmentVariable('environment_variable.created', 'client-1', {
      id: 'env-1',
      agentId: 'agent-1',
      variable: 'API_KEY',
      content: 'super-secret',
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'environment_variable.created',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: {
        id: 'env-1',
        agentId: 'agent-1',
        variable: 'API_KEY',
        createdAt: '2026-07-01T10:00:00.000Z',
        updatedAt: '2026-07-02T10:00:00.000Z',
      },
    });
  });

  it('publishes chat session lifecycle events', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishChatSession('chat_session.created', 'client-1', {
      id: 'chat-1',
      agentId: 'agent-1',
      title: 'Planning',
      kind: 'user',
      lastMessageAt: new Date('2026-07-01T11:00:00.000Z'),
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'chat_session.created',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: {
        id: 'chat-1',
        agentId: 'agent-1',
        title: 'Planning',
        kind: 'user',
        lastMessageAt: '2026-07-01T11:00:00.000Z',
        createdAt: '2026-07-01T10:00:00.000Z',
        updatedAt: '2026-07-02T10:00:00.000Z',
      },
    });
    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.not.objectContaining({
          message: expect.anything(),
          body: expect.anything(),
          content: expect.anything(),
        }),
      }),
    );
  });

  it('publishes container isolation events with workspace client id', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new AgenstraNotificationPublisher(dispatcher);

    publisher.publishIsolationHostTransition('isolation.sandbox_unavailable', 'client-1', {
      clientId: 'client-1',
      level: 'sandboxed',
      runtime: 'runsc-systrap',
      previousState: 'ready',
      state: 'probe-failed',
      reasonCode: 'E_PROBE_EXEC_FAILED',
      recommendedLevel: 'standard',
      revision: 'sha256:x',
    });
    publisher.publishAgentIsolationOverride('client-1', {
      agentId: 'agent-1',
      automaticSelection: 'sandboxed',
      effectiveSelection: 'standard',
    });
    publisher.publishAgentSandboxCreationFailed('client-1', {
      agentName: 'env',
      isolationLevel: 'sandboxed',
      runtime: 'runsc-systrap',
      error: 'boom',
      occurredAt: '2026-10-15T20:00:00.000Z',
    });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'isolation.sandbox_unavailable',
      scopeKey: INSTANCE_SCOPE_KEY,
      clientId: 'client-1',
      data: expect.objectContaining({ state: 'probe-failed', reasonCode: 'E_PROBE_EXEC_FAILED' }),
    });
    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'agent.isolation_overridden', clientId: 'client-1' }),
    );
    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'agent.sandbox_creation_failed', clientId: 'client-1' }),
    );
  });

  describe('task, handoff and automation run events', () => {
    const setup = () => {
      const dispatcher = { publishFireAndForget: jest.fn() } as unknown as NotificationDispatcherService;
      const publisher = new AgenstraNotificationPublisher(dispatcher);
      const lastCall = () => {
        const calls = (dispatcher.publishFireAndForget as jest.Mock).mock.calls;

        return calls[calls.length - 1][0] as { type: string; clientId?: string; data: Record<string, unknown> };
      };

      return { publisher, lastCall };
    };

    it('adds previousClientId to ticket payloads of moved tickets', () => {
      const { publisher, lastCall } = setup();

      publisher.publishTicket(
        'ticket.updated',
        {
          id: 'ticket-1',
          clientId: 'client-2',
          title: 'T',
          createdAt: 'x',
          updatedAt: 'y',
        } as unknown as TicketResponseDto,
        { previousClientId: 'client-1' },
      );

      expect(lastCall().clientId).toBe('client-2');
      expect(lastCall().data).toEqual(expect.objectContaining({ id: 'ticket-1', previousClientId: 'client-1' }));
    });

    it('publishes agent tasks without prompt or title', () => {
      const { publisher, lastCall } = setup();

      publisher.publishAgentTask('agent_task.updated', {
        id: 'task-1',
        clientId: 'client-1',
        agentId: 'agent-1',
        title: 'Secret title',
        prompt: 'Secret prompt',
        model: 'openai/gpt',
        cronExpression: '0 * * * *',
        timezone: 'UTC',
        enabled: true,
        allowedHandoffAgentIds: ['agent-2'],
        allowedContentWrites: ['ticket.create'],
        allowedDeploymentOperations: ['deployment.trigger'],
        nextRunAt: new Date('2026-12-01T10:00:00.000Z'),
        lastRunAt: null,
        lastRunStatus: null,
        approvedAt: new Date('2026-12-01T09:00:00.000Z'),
        approvedByUserId: 'user-1',
        createdByType: 'agent',
        createdByUserId: 'user-9',
        updatedByType: 'user',
        createdAt: new Date('2026-12-01T08:00:00.000Z'),
        updatedAt: new Date('2026-12-01T09:00:00.000Z'),
      } as never);

      expect(lastCall()).toEqual(expect.objectContaining({ type: 'agent_task.updated', clientId: 'client-1' }));
      expect(Object.keys(lastCall().data).sort()).toEqual(
        [
          'id',
          'clientId',
          'agentId',
          'cronExpression',
          'timezone',
          'enabled',
          'approvalStatus',
          'approvedAt',
          'approvedByUserId',
          'createdByType',
          'updatedByType',
          'allowedHandoffAgentIds',
          'allowedContentWrites',
          'allowedDeploymentOperations',
          'nextRunAt',
          'createdAt',
          'updatedAt',
        ].sort(),
      );
      expect(lastCall().data).toEqual(
        expect.objectContaining({ approvalStatus: 'approved', nextRunAt: '2026-12-01T10:00:00.000Z' }),
      );
    });

    it('reports pending approval for unapproved tasks', () => {
      const { publisher, lastCall } = setup();

      publisher.publishAgentTask('agent_task.created', {
        id: 'task-1',
        clientId: 'client-1',
        approvedAt: null,
      } as never);

      expect(lastCall().data).toEqual(expect.objectContaining({ approvalStatus: 'pending', approvedAt: null }));
    });

    it('publishes task runs without output, transcript or failure text', () => {
      const { publisher, lastCall } = setup();

      publisher.publishAgentTaskRun('agent_task_run.completed', {
        id: 'run-1',
        taskId: 'task-1',
        clientId: 'client-1',
        agentId: 'agent-1',
        trigger: 'schedule',
        status: 'failed',
        scheduledFor: new Date('2026-12-01T10:00:00.000Z'),
        startedAt: new Date('2026-12-01T10:00:01.000Z'),
        finishedAt: new Date('2026-12-01T10:05:00.000Z'),
        outputExcerpt: 'secret output',
        failureMessage: 'secret failure',
        transcript: [{ type: 'text' }],
      } as never);

      expect(lastCall().data).toEqual({
        id: 'run-1',
        taskId: 'task-1',
        clientId: 'client-1',
        agentId: 'agent-1',
        trigger: 'schedule',
        status: 'failed',
        failed: true,
        scheduledFor: '2026-12-01T10:00:00.000Z',
        startedAt: '2026-12-01T10:00:01.000Z',
        finishedAt: '2026-12-01T10:05:00.000Z',
      });
    });

    it('publishes handoffs without title, message, response or failure texts', () => {
      const { publisher, lastCall } = setup();

      publisher.publishAgentHandoff('agent_handoff.delivery_failed', {
        id: 'handoff-1',
        clientId: 'client-1',
        sourceAgentId: 'agent-1',
        sourceAgentName: 'Source',
        sourceChatId: 'chat-1',
        sourceTaskId: null,
        sourceTaskRunId: null,
        parentHandoffId: null,
        depth: 1,
        targetAgentId: 'agent-2',
        targetAgentName: 'Target',
        targetChatId: 'chat-2',
        title: 'secret title',
        message: 'secret message',
        status: 'completed',
        response: 'secret response',
        failureMessage: 'secret failure',
        deliveryAttempts: 2,
        deliveryFailureMessage: 'secret delivery failure',
        createdAt: new Date('2026-12-01T10:00:00.000Z'),
      } as never);

      const data = lastCall().data;

      expect(lastCall().type).toBe('agent_handoff.delivery_failed');
      expect(data).toEqual(
        expect.objectContaining({ id: 'handoff-1', status: 'completed', deliveryFailed: true, delivered: false }),
      );
      expect(JSON.stringify(data)).not.toContain('secret');
      expect(JSON.stringify(data)).not.toContain('Source');
    });

    it('publishes ticket automation runs without the run summary', () => {
      const { publisher, lastCall } = setup();

      publisher.publishTicketAutomationRun('ticket_automation_run.completed', {
        id: 'run-1',
        ticketId: 'ticket-1',
        clientId: 'client-1',
        agentId: 'agent-1',
        status: 'succeeded',
        phase: 'finalize',
        ticketStatusBefore: 'todo',
        branchName: 'automation/t-1',
        baseBranch: 'main',
        baseSha: 'abc',
        iterationCount: 3,
        verificationPassed: true,
        summary: { secret: true },
        startedAt: new Date('2026-12-01T10:00:00.000Z'),
        finishedAt: new Date('2026-12-01T10:30:00.000Z'),
      } as never);

      expect(lastCall().data).toEqual({
        id: 'run-1',
        ticketId: 'ticket-1',
        clientId: 'client-1',
        agentId: 'agent-1',
        status: 'succeeded',
        phase: 'finalize',
        failureCode: null,
        cancellationReason: null,
        branchName: 'automation/t-1',
        baseBranch: 'main',
        iterationCount: 3,
        verificationPassed: true,
        startedAt: '2026-12-01T10:00:00.000Z',
        finishedAt: '2026-12-01T10:30:00.000Z',
      });
    });
  });

  describe('lifecycle, connection, import, plan, graph, relation, setting and deprovision events', () => {
    const setup = () => {
      const dispatcher = { publishFireAndForget: jest.fn() } as unknown as NotificationDispatcherService;
      const publisher = new AgenstraNotificationPublisher(dispatcher);
      const lastCall = () => {
        const calls = (dispatcher.publishFireAndForget as jest.Mock).mock.calls;

        return calls[calls.length - 1][0] as { type: string; clientId?: string; data: Record<string, unknown> };
      };

      return { publisher, lastCall };
    };

    it('publishes agent start / stop / restart with the agent allowlist', () => {
      const { publisher, lastCall } = setup();

      publisher.publishAgent('agent.restarted', 'client-1', {
        id: 'agent-1',
        name: 'env',
        password: 'generated-secret',
      } as never);

      expect(lastCall()).toEqual(expect.objectContaining({ type: 'agent.restarted', clientId: 'client-1' }));
      expect(JSON.stringify(lastCall())).not.toContain('generated-secret');
    });

    it('publishes autonomy updates with changed setting names only', () => {
      const { publisher, lastCall } = setup();

      publisher.publishAgentAutonomyUpdated({
        clientId: 'client-1',
        agentId: 'agent-1',
        enabled: true,
        changed: ['enabled', 'maxIterations'],
        updatedByUserId: 'user-1',
      });

      expect(lastCall()).toEqual(
        expect.objectContaining({
          type: 'agent.autonomy_updated',
          clientId: 'client-1',
          data: {
            clientId: 'client-1',
            agentId: 'agent-1',
            enabled: true,
            changed: ['enabled', 'maxIterations'],
            updatedByUserId: 'user-1',
          },
        }),
      );
    });

    it('publishes instance-wide connection events without credentials, URLs or labels', () => {
      const { publisher, lastCall } = setup();

      publisher.publishConnection('connection.test_failed', {
        id: 'conn-1',
        kind: 'deployment',
        provider: 'github',
        lastTestStatus: 'failed',
        lastTestedAt: new Date('2026-12-01T10:00:00.000Z'),
        label: 'Secret label',
        baseUrl: 'https://ci.internal',
        credentials: '{"token":"secret"}',
      } as never);

      expect(lastCall().clientId).toBeUndefined();
      expect(lastCall().type).toBe('connection.test_failed');
      expect(lastCall().data).toEqual({
        id: 'conn-1',
        kind: 'deployment',
        provider: 'github',
        lastTestStatus: 'failed',
        lastTestedAt: '2026-12-01T10:00:00.000Z',
      });
    });

    it('publishes import configs without queries or error text', () => {
      const { publisher, lastCall } = setup();

      publisher.publishImportConfig('import_config.run_failed', {
        id: 'cfg-1',
        provider: 'atlassian',
        importKind: 'jira',
        atlassianConnectionId: 'conn-1',
        clientId: 'client-1',
        enabled: true,
        jql: 'project = SECRET',
        cql: 'space = SECRET',
        lastRunAt: new Date('2026-12-01T10:00:00.000Z'),
        lastError: 'secret failure',
      } as never);

      expect(lastCall().clientId).toBe('client-1');
      expect(lastCall().data).toEqual({
        id: 'cfg-1',
        connectionId: 'conn-1',
        provider: 'atlassian',
        importKind: 'jira',
        clientId: 'client-1',
        enabled: true,
        lastRunAt: '2026-12-01T10:00:00.000Z',
        hasError: true,
      });
    });

    it('publishes chat plans without prompt, markdown, summary or failure message', () => {
      const { publisher, lastCall } = setup();

      publisher.publishChatPlan('chat_plan.failed', {
        id: 'plan-1',
        clientId: 'client-1',
        agentId: 'agent-1',
        chatId: 'chat-1',
        status: 'failed',
        phase: 'execute',
        sourcePrompt: 'secret prompt',
        planMarkdown: 'secret plan',
        summary: 'secret summary',
        failureCode: 'timeout',
        failureMessage: 'secret failure',
        createdByUserId: 'user-1',
        startedAt: new Date('2026-12-01T10:00:00.000Z'),
        finishedAt: new Date('2026-12-01T10:05:00.000Z'),
      } as never);

      expect(Object.keys(lastCall().data).sort()).toEqual(
        [
          'id',
          'clientId',
          'agentId',
          'chatId',
          'status',
          'phase',
          'failureCode',
          'createdByUserId',
          'startedAt',
          'finishedAt',
        ].sort(),
      );
      expect(JSON.stringify(lastCall().data)).not.toContain('secret');
    });

    it('publishes graph build failures, knowledge relations and deprovision failures with identifiers only', () => {
      const { publisher, lastCall } = setup();

      publisher.publishGraphBuildFailed({ clientId: 'client-1', scope: 'workspace', failedAt: '2026-12-01T10:00:00Z' });
      expect(lastCall()).toEqual(
        expect.objectContaining({
          type: 'graph.build_failed',
          clientId: 'client-1',
          data: { clientId: 'client-1', scope: 'workspace', failedAt: '2026-12-01T10:00:00Z' },
        }),
      );

      publisher.publishKnowledgeRelation('knowledge_relation.created', {
        id: 'rel-1',
        clientId: 'client-1',
        sourceType: 'page',
        sourceId: 'page-1',
        targetType: 'ticket',
        targetNodeId: null,
        targetTicketLongSha: 'abc123',
      } as never);
      expect(lastCall().data).toEqual({
        id: 'rel-1',
        clientId: 'client-1',
        sourceType: 'page',
        sourceId: 'page-1',
        targetType: 'ticket',
        targetId: 'abc123',
      });

      publisher.publishClientDeprovisionFailed({
        clientId: 'client-1',
        providerType: 'hetzner',
        serverId: '42',
        reason: 'delete_failed',
      });
      expect(lastCall()).toEqual(
        expect.objectContaining({
          type: 'client.deprovision_failed',
          clientId: 'client-1',
          data: { clientId: 'client-1', providerType: 'hetzner', serverId: '42', reason: 'delete_failed' },
        }),
      );
    });

    it('publishes settings without values (instance layer has no workspace)', () => {
      const { publisher, lastCall } = setup();

      publisher.publishSetting('setting.updated', {
        key: 'SMTP_PASSWORD',
        category: 'email',
        layer: 'instance',
        isSecret: true,
        updatedByUserId: 'user-1',
        value: 'secret-value',
      } as never);

      expect(lastCall().clientId).toBeUndefined();
      expect(lastCall().data).toEqual({
        key: 'SMTP_PASSWORD',
        category: 'email',
        layer: 'instance',
        clientId: null,
        isSecret: true,
        updatedByUserId: 'user-1',
      });

      publisher.publishSetting('setting.deleted', {
        key: 'gitToken',
        layer: 'workspace',
        clientId: 'client-1',
        isSecret: true,
      });

      expect(lastCall()).toEqual(expect.objectContaining({ type: 'setting.deleted', clientId: 'client-1' }));
    });

    it('publishes config sync failures and layer file changes without contents', () => {
      const { publisher, lastCall } = setup();

      publisher.publishAgentConfigSyncFailed({
        clientId: 'client-1',
        agentId: 'agent-1',
        revision: 'rev-1',
        target: 'files',
        code: 'emit_failed',
      });
      expect(lastCall()).toEqual(
        expect.objectContaining({
          type: 'agent_config.sync_failed',
          clientId: 'client-1',
          data: { clientId: 'client-1', agentId: 'agent-1', revision: 'rev-1', target: 'files', code: 'emit_failed' },
        }),
      );

      publisher.publishAgentConfigUpdated({
        layer: 'workspace',
        clientId: 'client-1',
        agentId: null,
        changedRoots: [],
        securityRootsChanged: [],
        locksChanged: false,
        secretKeysChanged: [],
        changedFiles: ['/skills/a.md'],
      });
      expect(lastCall().data).toEqual(expect.objectContaining({ changedFiles: ['/skills/a.md'] }));

      publisher.publishAgentConfigUpdated({
        layer: 'environment',
        clientId: 'client-1',
        changedRoots: [],
        securityRootsChanged: [],
        locksChanged: false,
        secretKeysChanged: ['mcp:linear'],
      });
      expect(lastCall().data).toEqual(expect.objectContaining({ changedFiles: [], secretKeysChanged: ['mcp:linear'] }));
    });
  });
});
