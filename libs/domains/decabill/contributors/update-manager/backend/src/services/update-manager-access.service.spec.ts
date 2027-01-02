import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { ITEM, OWNER, SUB, UpdateManagerTestServices } from '../testing/update-manager-services.testing';

describe('UpdateManagerAccessService', () => {
  it('hides services of other customers', async () => {
    const { service } = new UpdateManagerTestServices();

    await expect(service.getOverview(SUB, ITEM, { userId: 'someone-else' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('requires the active add-on', async () => {
    const { service } = new UpdateManagerTestServices({ moduleKeys: ['container-manager'] });

    await expect(service.listRuns(SUB, ITEM, { userId: OWNER })).rejects.toThrow('The Updates add-on is not enabled');
  });

  it('blocks customers on suspended services but not admins', async () => {
    const { service } = new UpdateManagerTestServices({ item: { suspendedAt: new Date() } });

    await expect(service.listRuns(SUB, ITEM, { userId: OWNER })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.listRuns(SUB, ITEM, { asAdmin: true })).resolves.toEqual({ runs: [expect.any(Object)] });
  });
});
