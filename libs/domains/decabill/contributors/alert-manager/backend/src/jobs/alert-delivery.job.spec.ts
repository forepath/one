import type { JobContext } from '@forepath/shared/backend/util-queue';

import { AlertDeliveryService } from '../services/alert-delivery.service';
import { AlertDeliveryBusyError } from '../utils/alert-delivery-busy-error.utils';

import { alertDeliveryJob, AlertDeliveryRunner } from './alert-delivery.job';

describe('alert-delivery', () => {
  const payload = { tenantId: 'acme', deliveryId: 'd', shareOf: 'alice', waits: 1, message: { en: 'Off' } as never };
  const setup = () => {
    const deliver = jest.fn(async () => undefined as void);
    const job = { updateData: jest.fn() };
    const postpone = jest.fn(async () => {
      throw new Error('postponed');
    });
    const run = () =>
      new AlertDeliveryRunner({ deliver } as unknown as AlertDeliveryService).run(payload, {
        job,
        postpone,
      } as unknown as JobContext);

    return { deliver, job, postpone, run };
  };

  it('sends the message', async () => {
    const { deliver, postpone, run } = setup();

    await run();
    expect(deliver).toHaveBeenCalledWith('d', 'alice', { en: 'Off' });
    expect(postpone).not.toHaveBeenCalled();
  });

  it('puts the message back while the customer has enough running, and fails otherwise', async () => {
    const { deliver, job, postpone, run } = setup();

    deliver.mockRejectedValueOnce(new AlertDeliveryBusyError());
    await expect(run()).rejects.toThrow('postponed');
    expect(job.updateData).toHaveBeenCalledWith({ ...payload, waits: 2 });

    deliver.mockRejectedValueOnce(new Error('failed'));
    await expect(run()).rejects.toThrow('failed');
    expect(postpone).toHaveBeenCalledTimes(1);
  });

  it('runs in its own queue and shows administrators neither text nor customer', () => {
    expect(alertDeliveryJob).toMatchObject({
      unitName: 'alert-delivery.unit',
      queue: 'alerts',
      attempts: 3,
      backoffMs: 20_000,
      visible: ['deliveryId'],
    });
  });
});
