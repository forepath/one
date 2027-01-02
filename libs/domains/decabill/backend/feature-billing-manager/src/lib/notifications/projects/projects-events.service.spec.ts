import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { createEvents } from '../notification-services.testing';

import { ProjectsEventsService } from './projects-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('ProjectsEventsService', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  it('publishes project, milestone, time entry, and ticket events with tenant scope', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new ProjectsEventsService(createEvents(dispatcher));

    publisher.publishProject('project.created', {
      id: 'p1',
      userId: 'user-1',
      name: 'Website redesign',
      description: null,
      status: 'active',
      hourlyRateNet: 120,
      targetHours: 40,
      currency: 'EUR',
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    } as never);

    publisher.publishMilestone('milestone.created', 'user-1', {
      id: 'm1',
      projectId: 'p1',
      name: 'Phase 1',
      description: null,
      targetDate: new Date('2026-08-01T00:00:00.000Z'),
      sortOrder: 0,
      lockedAt: null,
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    } as never);

    publisher.publishTimeEntry('time_entry.created', 'user-1', {
      id: 'e1',
      projectId: 'p1',
      ticketId: 't1',
      recordedByUserId: 'admin-1',
      durationMinutes: 60,
      description: 'Implementation',
      startedAt: new Date('2026-07-03T08:00:00.000Z'),
      endedAt: new Date('2026-07-03T09:00:00.000Z'),
      invoiceId: null,
      billedAt: null,
      createdAt: new Date('2026-07-03T09:00:00.000Z'),
    } as never);

    publisher.publishTicket('ticket.created', 'user-1', {
      id: 't1',
      projectId: 'p1',
      parentId: null,
      milestoneId: 'm1',
      title: 'Homepage',
      status: 'todo',
      priority: 'medium',
      locked: false,
      createdByUserId: 'admin-1',
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    } as never);

    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'project.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 'p1',
        name: 'Website redesign',
      }),
    });
    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'milestone.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 'm1',
        projectId: 'p1',
      }),
    });
    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'time_entry.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 'e1',
        durationMinutes: 60,
      }),
    });
    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'ticket.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 't1',
        title: 'Homepage',
      }),
    });
  });

  it('publishes ticket comment events without user email', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new ProjectsEventsService(createEvents(dispatcher));

    publisher.publishTicketComment('user-1', 'project-1', {
      id: 'comment-1',
      ticketId: 'ticket-1',
      userId: 'admin-1',
      userEmail: 'admin@example.com',
      authorIsStaff: true,
      body: 'Looks good',
      createdAt: new Date('2026-07-01T11:00:00.000Z'),
    });

    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'ticket.comment.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: {
        id: 'comment-1',
        ticketId: 'ticket-1',
        projectId: 'project-1',
        userId: 'admin-1',
        body: 'Looks good',
        createdAt: '2026-07-01T11:00:00.000Z',
      },
    });
  });
});
