import {
  toAutonomyUpdatedEvent,
  toTicketAutomationRunEvent,
  toTicketCommentEvent,
  toTicketEvent,
} from './tickets-events.utils';

const AT = new Date('2026-12-01T10:00:00.000Z');

describe('events of tickets', () => {
  const ticket = {
    id: 'ticket-1',
    clientId: 'client-1',
    title: 'Fix it',
    priority: 'high',
    status: 'draft',
    content: 'never',
    automationEligible: true,
    createdAt: AT,
    updatedAt: AT,
  } as never;

  it('describe the ticket without its content', () => {
    const event = toTicketEvent(ticket);

    expect(event.clientId).toBe('client-1');
    expect(event.data).toMatchObject({ id: 'ticket-1', parentId: null, createdAt: '2026-12-01T10:00:00.000Z' });
    expect(event.data).not.toHaveProperty('previousClientId');
    expect(JSON.stringify(event)).not.toContain('never');
  });

  it('say where a moved ticket came from', () => {
    expect(toTicketEvent(ticket, { previousClientId: 'client-0' })).toMatchObject({
      clientId: 'client-1',
      data: { previousClientId: 'client-0' },
    });
  });

  it('describe a comment without the address of its author', () => {
    const comment = { id: 'comment-1', ticketId: 'ticket-1', body: 'Done', authorEmail: 'never', createdAt: AT };

    expect(toTicketCommentEvent('client-1', comment as never)).toEqual({
      clientId: 'client-1',
      data: {
        id: 'comment-1',
        ticketId: 'ticket-1',
        authorUserId: null,
        body: 'Done',
        createdAt: '2026-12-01T10:00:00.000Z',
      },
    });
  });

  it('describe a run of the automation without its summary', () => {
    const event = toTicketAutomationRunEvent({
      id: 'run-1',
      ticketId: 'ticket-1',
      clientId: 'client-1',
      agentId: 'agent-1',
      status: 'failed',
      phase: 'implement',
      failureCode: 'timeout',
      summary: { text: 'never' },
      startedAt: AT,
    } as never);

    expect(event).toEqual({
      clientId: 'client-1',
      data: {
        id: 'run-1',
        ticketId: 'ticket-1',
        clientId: 'client-1',
        agentId: 'agent-1',
        status: 'failed',
        phase: 'implement',
        failureCode: 'timeout',
        cancellationReason: null,
        branchName: null,
        baseBranch: null,
        iterationCount: 0,
        verificationPassed: null,
        startedAt: '2026-12-01T10:00:00.000Z',
        finishedAt: null,
      },
    });
  });

  it('only name the settings of the autonomy that changed', () => {
    const change = { clientId: 'client-1', agentId: 'agent-1', enabled: true, changed: ['maxIterations'] };

    expect(toAutonomyUpdatedEvent(change)).toEqual({
      clientId: 'client-1',
      data: { ...change, updatedByUserId: null },
    });
  });
});
