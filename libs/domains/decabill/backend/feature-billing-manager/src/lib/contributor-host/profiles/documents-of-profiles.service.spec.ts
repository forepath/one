import { DocumentsOfProfilesService } from './documents-of-profiles.service';
import { inTenant } from './testing/records.testing';

describe('DocumentsOfProfilesService', () => {
  const query = jest.fn().mockResolvedValue([{ total: '7' }]);
  const service = new DocumentsOfProfilesService({ query } as never);

  it('counts the documents of each kind of profile', async () => {
    await expect(inTenant(() => service.countForCustomer({ profileId: 'p1' }))).resolves.toEqual({ documents: 7 });
    await expect(inTenant(() => service.countForSupplier('s1'))).resolves.toEqual({ documents: 7 });
    await expect(inTenant(() => service.countForEmployee({ profileId: 'e1' }))).resolves.toEqual({ documents: 7 });
    expect(query.mock.calls.map(([, parameters]) => parameters)).toEqual([
      ['p1', 'acme', 'customer_profile'],
      ['s1', 'acme', 'supplier_profile'],
      ['e1', 'acme', 'employee_profile'],
    ]);
  });
});
