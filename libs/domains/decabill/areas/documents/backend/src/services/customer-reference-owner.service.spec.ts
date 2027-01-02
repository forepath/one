import type { CustomerReferencesApi, ReferenceLookupApi } from '@decabill/profiles-api';

import { CustomerReferenceOwnerService } from './customer-reference-owner.service';

describe('CustomerReferenceOwnerService', () => {
  const reference = { id: 'r1', userId: 'u1', kind: 'order', value: 'PO-1' };
  const findReference = jest.fn(async (id: string) => (id === 'r1' ? reference : null));
  const isInUse = jest.fn();
  const service = new CustomerReferenceOwnerService(
    { findReference } as unknown as ReferenceLookupApi,
    { isInUse } as unknown as CustomerReferencesApi,
  );

  it('lets customers only reach their own references', async () => {
    await expect(service.getOwner('r1', { isAdmin: true })).resolves.toEqual({ userId: 'u1' });
    await expect(service.getOwner('r1', { isAdmin: false, userId: 'u1' })).resolves.toEqual({ userId: 'u1' });

    for (const access of [{ isAdmin: false, userId: 'u2' }, { isAdmin: false }]) {
      await expect(service.getOwner('r1', access)).rejects.toThrow('Reference not found');
    }

    await expect(service.getOwner('r2', { isAdmin: true })).rejects.toThrow('Reference not found');
  });

  it.each([true, false])('keeps the files of a reference that is in use: %s', async (used) => {
    isInUse.mockResolvedValue(used);

    await expect(service.isLocked('r1')).resolves.toBe(used);
    expect(isInUse).toHaveBeenCalledWith(reference);
  });

  it('keeps the files of a reference that is gone', async () => {
    await expect(service.isLocked('r2')).resolves.toBe(true);
  });
});
