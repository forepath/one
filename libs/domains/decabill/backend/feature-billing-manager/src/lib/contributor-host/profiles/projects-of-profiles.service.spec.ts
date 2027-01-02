import { ProjectsOfProfilesService } from './projects-of-profiles.service';
import { inTenant, pointsOf, rowsByTable, subjectOf } from './testing/records.testing';

describe('ProjectsOfProfilesService', () => {
  const query = jest.fn();
  const service = new ProjectsOfProfilesService({ query } as never);

  beforeEach(() => jest.resetAllMocks());

  it('counts the projects of a customer', async () => {
    query.mockImplementation(rowsByTable({ billing_projects: [{ total: '5' }] }));

    await expect(inTenant(() => service.countForCustomer({ userId: 'u1' }))).resolves.toEqual({ projects: 5 });
  });

  it('sums the hours of an employee by month', async () => {
    query.mockImplementation(
      rowsByTable({
        billing_project_time_entries: [{ m3: '60', m12: '180', projects: '2' }],
        'billing_project_time_entries months': [
          { month: '2026-09-01', currency: 'EUR', minutes: '60', amount: '50' },
          { month: '2026-09-01', currency: '', minutes: '30', amount: '0' },
          { month: '2026-10-01', currency: 'EUR', minutes: '90', amount: '75.5' },
        ],
        billing_project_tickets: [{ total: '3' }],
      }),
    );

    await expect(inTenant(() => service.countForEmployee({ userId: 'u1' }))).resolves.toEqual({
      minutesLast3Months: 60,
      minutesLast12Months: 180,
      costLast12Months: [{ currency: 'EUR', amount: 125.5 }],
      activeProjects: 2,
      ticketsCreated: 3,
      monthlyHours: [
        { month: '2026-09-01', minutes: 90, cost: [{ currency: 'EUR', amount: 50 }] },
        { month: '2026-10-01', minutes: 90, cost: [{ currency: 'EUR', amount: 75.5 }] },
      ],
    });
  });

  it('trusts employees who record their time', async () => {
    query.mockResolvedValueOnce([{ months: '3' }]).mockResolvedValueOnce([{ months: '1' }]);

    const points = async (): Promise<Record<string, number>> =>
      pointsOf(await inTenant(() => service.listTrustFactors(subjectOf('employee'))));

    await expect(points()).resolves.toEqual({ employee_regular_time_tracking: 15 });
    await expect(points()).resolves.toEqual({});
    await expect(service.listTrustFactors(subjectOf('customer'))).resolves.toEqual([]);
    expect(query).toHaveBeenCalledWith(expect.any(String), ['u1', 'acme', 3]);
  });

  it('lists the recorded time of an employee', async () => {
    const from = new Date('2026-01-01');

    query.mockResolvedValueOnce([{ total: '12' }]).mockResolvedValueOnce([
      {
        id: 't1',
        project_id: 'pr1',
        project_name: 'Website',
        started_at: '2026-10-01T08:00:00Z',
        ended_at: '2026-10-01T09:00:00Z',
        duration_minutes: '60',
        cost_rate_net: '55.5',
        cost_currency: 'EUR',
      },
    ]);

    await expect(inTenant(() => service.listTimeEntries('u1', { limit: 25, offset: 50, from }))).resolves.toEqual({
      total: 12,
      items: [
        {
          id: 't1',
          projectId: 'pr1',
          projectName: 'Website',
          ticketId: null,
          ticketTitle: null,
          description: null,
          startedAt: new Date('2026-10-01T08:00:00Z'),
          endedAt: new Date('2026-10-01T09:00:00Z'),
          durationMinutes: 60,
          costRateNet: 55.5,
          costCurrency: 'EUR',
          invoiceId: null,
          billedAt: null,
        },
      ],
    });
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('LIMIT $5 OFFSET $6'), [
      'u1',
      'acme',
      from,
      null,
      25,
      50,
    ]);
  });

  it('asks for used references', async () => {
    query.mockResolvedValue([]);
    await service.listUsedReferences('u1', [{ kind: 'project', value: 'Web' }]);

    expect(query).toHaveBeenCalledWith(expect.stringContaining('billing_projects'), ['u1', ['web']]);
  });
});
