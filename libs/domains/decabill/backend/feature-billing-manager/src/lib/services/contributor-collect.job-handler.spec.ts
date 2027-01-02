import type { RegisteredContributorJob } from '@forepath/decabill/backend/util-contributor-host';
import { runWithTenantId } from '@forepath/shared/backend';

import { ContributorCollectJobHandler } from './contributor-collect.job-handler';

const OWNER = { source: 'addon', sourceKey: 'container-manager' } as const;

describe('ContributorCollectJobHandler', () => {
  const run = jest.fn().mockResolvedValue(undefined);
  const jobRunsRepository = {
    findByIdentity: jest.fn(),
    upsertRun: jest.fn().mockResolvedValue({}),
  };
  const jobRegistry = {
    list: jest.fn(),
  };
  const registered = (overrides: Partial<RegisteredContributorJob['definition']> = {}): RegisteredContributorJob => ({
    source: 'addon',
    sourceKey: 'container-manager',
    definition: {
      key: 'collect-stats',
      intervalMs: 60_000,
      run,
      ...overrides,
    },
  });
  const handler = new ContributorCollectJobHandler(jobRegistry as never, jobRunsRepository as never);

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.BILLING_CONTRIBUTOR_COLLECT_ENABLED;
    jobRegistry.list.mockReturnValue([registered()]);
    jobRunsRepository.findByIdentity.mockResolvedValue(null);
  });

  it('runs a due job and persists timestamps', async () => {
    await runWithTenantId('default', () => handler.process('default', OWNER, new Date('2026-08-17T12:00:00.000Z')));

    expect(run).toHaveBeenCalledWith({
      tenantId: 'default',
      now: new Date('2026-08-17T12:00:00.000Z'),
      source: 'addon',
      sourceKey: 'container-manager',
    });
    expect(jobRunsRepository.upsertRun).toHaveBeenCalledTimes(2);
    expect(jobRunsRepository.upsertRun).toHaveBeenLastCalledWith(
      expect.objectContaining({
        source: 'addon',
        sourceKey: 'container-manager',
        jobKey: 'collect-stats',
        lastError: null,
        lastFinishedAt: expect.any(Date),
      }),
    );
  });

  it('skips a job that is not due yet', async () => {
    jobRunsRepository.findByIdentity.mockResolvedValue({
      lastFinishedAt: new Date('2026-08-17T11:59:30.000Z'),
    });

    await runWithTenantId('default', () => handler.process('default', OWNER, new Date('2026-08-17T12:00:00.000Z')));

    expect(run).not.toHaveBeenCalled();
    expect(jobRunsRepository.upsertRun).not.toHaveBeenCalled();
  });

  it('isolates a failing job and continues', async () => {
    const otherRun = jest.fn().mockResolvedValue(undefined);

    jobRegistry.list.mockReturnValue([
      registered({ run: jest.fn().mockRejectedValue(new Error('ssh boom')) }),
      {
        source: 'addon',
        sourceKey: 'container-manager',
        definition: { key: 'ping', intervalMs: 15_000, run: otherRun },
      },
    ]);

    await runWithTenantId('default', () => handler.process('default', OWNER, new Date('2026-08-17T12:00:00.000Z')));

    expect(otherRun).toHaveBeenCalled();
    expect(jobRunsRepository.upsertRun).toHaveBeenCalledWith(expect.objectContaining({ lastError: 'Job failed' }));
  });

  it('names everybody with an enabled job once and runs only the jobs of one of them', async () => {
    const otherRun = jest.fn();

    jobRegistry.list.mockReturnValue([
      registered(),
      registered({ key: 'second' }),
      { source: 'addon', sourceKey: 'other', definition: { key: 'ping', intervalMs: 15_000, run: otherRun } },
      { ...registered({ isEnabled: () => false }), sourceKey: 'disabled' },
    ]);

    expect(handler.owners()).toEqual([OWNER, { source: 'addon', sourceKey: 'other' }]);
    await handler.process('default', OWNER);
    expect(run).toHaveBeenCalledTimes(2);
    expect(otherRun).not.toHaveBeenCalled();
  });

  it('skips all jobs when contributor collect is disabled', async () => {
    process.env.BILLING_CONTRIBUTOR_COLLECT_ENABLED = 'false';

    await runWithTenantId('default', () => handler.process('default', OWNER, new Date()));

    expect(run).not.toHaveBeenCalled();
    expect(jobRegistry.list).not.toHaveBeenCalled();
  });

  describe('with a cron expression', () => {
    const at = (time: string) => new Date(`2026-08-17T${time}:00.000Z`);
    const processAt = (now: Date) => runWithTenantId('default', () => handler.process('default', OWNER, now));

    beforeEach(() => jobRegistry.list.mockReturnValue([registered({ cron: '0 3 * * *' })]));

    it('waits for the next time when the job never ran', async () => {
      await processAt(at('12:00'));

      expect(run).not.toHaveBeenCalled();
      expect(jobRunsRepository.upsertRun).toHaveBeenCalledWith(
        expect.objectContaining({ jobKey: 'collect-stats', lastFinishedAt: at('12:00') }),
      );
    });

    it('runs once after each time', async () => {
      jobRunsRepository.findByIdentity.mockResolvedValue({ lastFinishedAt: at('02:00') });
      await processAt(at('02:59'));
      expect(run).not.toHaveBeenCalled();

      await processAt(at('03:00'));
      expect(run).toHaveBeenCalledTimes(1);

      jobRunsRepository.findByIdentity.mockResolvedValue({ lastFinishedAt: at('03:01') });
      await processAt(at('12:00'));
      expect(run).toHaveBeenCalledTimes(1);
    });
  });
});
