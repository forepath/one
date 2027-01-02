import { later, NOW } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';

describe('AlertMaintenanceJob', () => {
  it('survives a queue that is down and queues the message again', async () => {
    const { check, deliveries, jobs, maintenance, setCpu } = setup();

    jobs.enqueue.mockRejectedValueOnce(new Error('down'));
    setCpu(95);
    await check();
    expect(deliveries.rows).toMatchObject([{ status: 'queued' }]);
    await maintenance.run({ now: later(10) } as never);
    expect(jobs.enqueue).toHaveBeenCalledTimes(2);
  });

  it('deletes history and metrics after their time', async () => {
    const { incidentsRepository, deliveriesRepository, maintenance, samplesRepository } = setup();
    const before = (days: number): Date => new Date(NOW.getTime() - days * 86_400_000);

    await maintenance.run({ now: NOW } as never);
    expect(incidentsRepository.deleteResolvedBefore).toHaveBeenCalledWith(before(90));
    expect(deliveriesRepository.deleteFinishedBefore).toHaveBeenCalledWith(before(90));
    expect(samplesRepository.deleteSamplesBefore).toHaveBeenCalledWith(before(30));
  });
});
