import { BillingJobName } from '../job-registry';

import { BillingJobsProcessor } from './billing-jobs.processor';

describe('BillingJobsProcessor (settings)', () => {
  /** Only the dependencies the tested jobs use; everything else stays undefined. */
  function setup() {
    const order: string[] = [];
    const settings = { refresh: jest.fn(async () => void order.push('refresh')) };
    const serverTeardown = { retryDue: jest.fn(async () => void order.push('teardown')) };
    const nodeAgentMaintenance = { run: jest.fn(async () => void order.push('maintenance')) };
    const processor = Object.assign(Object.create(BillingJobsProcessor.prototype), {
      settings,
      serverTeardown,
      nodeAgentMaintenance,
    }) as BillingJobsProcessor;

    return { processor, order };
  }

  it('reads the settings afresh before a job that calls a cloud provider', async () => {
    const { processor, order } = setup();

    await processor.process({ name: BillingJobName.SERVER_TEARDOWN_RETRY_COORDINATOR } as never);

    expect(order).toEqual(['refresh', 'teardown']);
  });

  it('leaves other jobs to the regular refresh interval', async () => {
    const { processor, order } = setup();

    await processor.process({ name: BillingJobName.NODE_AGENT_MAINTENANCE_COORDINATOR } as never);

    expect(order).toEqual(['maintenance']);
  });
});
