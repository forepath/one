import type { UpdateCheckService } from '../services/update-check.service';

import { updateCheckJob, UpdateCheckRunner } from './update-check.job';

describe('update-check', () => {
  it('runs directly once a day and when somebody asks for it', () => {
    expect(updateCheckJob).toMatchObject({ unitName: 'update-check', queue: 'maintenance', handsOut: false });
    expect(updateCheckJob.id?.({ scopeKey: 's', triggeredAt: 't' })).toEqual(['updates', 's', 't']);
  });

  it('calls the service', async () => {
    const runCheck = jest.fn(async () => undefined);

    await new UpdateCheckRunner({ runCheck } as unknown as UpdateCheckService).run();
    expect(runCheck).toHaveBeenCalledTimes(1);
  });
});
