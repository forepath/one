import { Job, type Queue } from 'bullmq';

import { BackorderRetryEnqueueAdapter } from './backorder-retry-enqueue.adapter';
import { BackorderRetryJobName } from './billing-queue.constants';

describe('BackorderRetryEnqueueAdapter', () => {
  it('adds the coordinator job id (tenant + backorder) so a customer retry and the coordinator dedupe', async () => {
    const add = jest.fn();
    const adapter = new BackorderRetryEnqueueAdapter({ add } as unknown as Queue);
    const backorderId = '3f6c2a1e-4b7d-4c9a-8e2f-1a2b3c4d5e6f';

    await adapter.enqueueRetry({ backorderId, tenantId: 'tenant-a' });

    const [name, data, opts] = add.mock.calls[0];

    expect(name).toBe(BackorderRetryJobName.UNIT);
    expect(name).toBe('backorder-retry.unit');
    expect(data).toEqual({ backorderId, tenantId: 'tenant-a' });
    expect(opts.jobId).toBe(`backorder-retry.tenant-a.${backorderId}`);
    // BullMQ's own option validation (ids with ':' must split into exactly three parts).
    const validate = (jobId: string) =>
      (Job.prototype as unknown as { validateOptions(this: unknown, data: unknown): void }).validateOptions.call(
        { opts: { ...opts, jobId } },
        data,
      );

    expect(() => validate(opts.jobId)).not.toThrow();
  });
});
