import { toAgentHandoffEvent, toAgentTaskEvent, toAgentTaskRunEvent } from './agent-tasks-events.utils';

const AT = new Date('2026-12-01T10:00:00.000Z');

describe('events of tasks', () => {
  const task = {
    id: 'task-1',
    clientId: 'client-1',
    agentId: 'agent-1',
    title: 'never',
    prompt: 'never',
    cronExpression: '0 8 * * *',
    timezone: 'Europe/Berlin',
    enabled: true,
    approvedAt: AT,
    approvedByUserId: 'user-1',
    createdByType: 'human',
    updatedByType: 'human',
    allowedHandoffAgentIds: ['agent-2'],
  };

  it('describe a task without its title and prompt', () => {
    const event = toAgentTaskEvent(task as never);

    expect(event).toMatchObject({
      clientId: 'client-1',
      data: {
        id: 'task-1',
        approvalStatus: 'approved',
        approvedAt: '2026-12-01T10:00:00.000Z',
        allowedHandoffAgentIds: ['agent-2'],
        allowedContentWrites: [],
        allowedDeploymentOperations: [],
        nextRunAt: null,
      },
    });
    expect(JSON.stringify(event)).not.toContain('never');
  });

  it('say that a task still needs approval', () => {
    expect(toAgentTaskEvent({ ...task, approvedAt: null, approvedByUserId: null } as never).data).toMatchObject({
      approvalStatus: 'pending',
      approvedAt: null,
      approvedByUserId: null,
    });
  });

  it.each([
    ['failed', true],
    ['succeeded', false],
  ])('describe a run that has %s, without output and transcript', (status, failed) => {
    const event = toAgentTaskRunEvent({
      id: 'run-1',
      taskId: 'task-1',
      clientId: 'client-1',
      agentId: 'agent-1',
      trigger: 'manual',
      status,
      outputExcerpt: 'never',
      transcript: ['never'],
      failureMessage: 'never',
      startedAt: AT,
    } as never);

    expect(event).toEqual({
      clientId: 'client-1',
      data: {
        id: 'run-1',
        taskId: 'task-1',
        clientId: 'client-1',
        agentId: 'agent-1',
        trigger: 'manual',
        status,
        failed,
        scheduledFor: null,
        startedAt: '2026-12-01T10:00:00.000Z',
        finishedAt: null,
      },
    });
  });

  it('describe a handoff without its texts', () => {
    const event = toAgentHandoffEvent({
      id: 'handoff-1',
      clientId: 'client-1',
      sourceAgentId: 'agent-1',
      targetAgentId: 'agent-2',
      title: 'never',
      message: 'never',
      response: 'never',
      deliveryFailureMessage: 'never',
      depth: 1,
      status: 'completed',
      createdAt: AT,
    } as never);

    expect(event).toMatchObject({
      clientId: 'client-1',
      data: { id: 'handoff-1', deliveryAttempts: 0, delivered: false, deliveryFailed: true, deliveredAt: null },
    });
    expect(JSON.stringify(event)).not.toContain('never');
  });
});
