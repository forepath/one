import { AlertDeliveryBusyError } from '@forepath/decabill/backend';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { DelayedError } from 'bullmq';

import { AlertDeliveryProcessor, waitMs } from './alert-delivery.processor';

describe('AlertDeliveryProcessor', () => {
  const deliver = jest.fn();
  const processor = new AlertDeliveryProcessor({ deliver } as never);
  const job = {
    id: '1',
    name: 'alert-delivery.unit',
    data: { tenantId: 'acme', deliveryId: 'd', shareOf: 'alice', waits: 1, message: { en: 'Off' } },
    updateData: jest.fn(),
    moveToDelayed: jest.fn(),
  };

  beforeEach(() => jest.resetAllMocks());

  it('sends the message within its tenant', async () => {
    deliver.mockImplementation(async () => expect(getTenantIdOrDefault()).toBe('acme'));
    await processor.process(job as never, 'token');
    expect(deliver).toHaveBeenCalledWith('d', 'alice', { en: 'Off' });
    expect(job.moveToDelayed).not.toHaveBeenCalled();
  });

  it('puts the message back while the customer has enough running, and fails otherwise', async () => {
    deliver.mockRejectedValueOnce(new AlertDeliveryBusyError());
    await expect(processor.process(job as never, 'token')).rejects.toBeInstanceOf(DelayedError);
    expect(job.moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'token');
    expect(job.updateData).toHaveBeenCalledWith({ ...job.data, waits: 2 });

    deliver.mockRejectedValueOnce(new Error('failed'));
    await expect(processor.process(job as never, 'token')).rejects.toThrow('failed');
    expect(job.moveToDelayed).toHaveBeenCalledTimes(1);
  });

  it('waits longer each time, spread between 5 and 30 seconds', () => {
    const random = jest.spyOn(Math, 'random');

    random.mockReturnValue(0);
    expect([0, 1, 2, 50].map(waitMs)).toEqual([5_000, 5_000, 5_000, 5_000]);
    random.mockReturnValue(1);
    expect([0, 1, 2, 50].map(waitMs)).toEqual([10_000, 20_000, 30_000, 30_000]);
    random.mockRestore();
  });
});
