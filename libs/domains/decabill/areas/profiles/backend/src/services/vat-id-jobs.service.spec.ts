import { vatIdValidationJob } from '../jobs/vat-id-validation.job';

import { VatIdJobsService } from './vat-id-jobs.service';

describe('VatIdJobsService', () => {
  it('puts the check in the queue', async () => {
    const enqueue = jest.fn();
    const unit = { profileId: 'p1', userId: 'u1', vatId: 'DE1' };

    await new VatIdJobsService({ enqueue } as never).enqueueUnit(unit);

    expect(enqueue).toHaveBeenCalledWith(vatIdValidationJob, unit);
  });
});
