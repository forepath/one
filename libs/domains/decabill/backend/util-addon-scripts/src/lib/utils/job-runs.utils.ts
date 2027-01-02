import { JOB_WAIT_MS } from '../constants/background-work.constants';

import { withinTime } from './background-work.utils';

/** Work that outlives the run of its job is not started a second time beside itself. */
export class JobRuns {
  private readonly running = new Set<string>();

  async run(key: string, work: () => Promise<void>, waitMs = JOB_WAIT_MS): Promise<void> {
    if (this.running.has(key)) return;

    this.running.add(key);

    await withinTime(
      work().finally(() => this.running.delete(key)),
      waitMs,
    );
  }
}
