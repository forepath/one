import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { ReferenceOwnerSourcesService } from './reference-owner-sources.service';

describe('ReferenceOwnerSourcesService', () => {
  const query = jest.fn();
  const [invoice] = new ReferenceOwnerSourcesService({ query } as never).listOwnerSources();
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('t1', work);
  const customer = { userId: 'u1', isAdmin: false };
  const admin = { userId: 'a1', isAdmin: true };

  beforeEach(() => {
    query.mockReset().mockResolvedValue([]);
  });

  it('never shows customers invoices of suppliers', async () => {
    await expect(inTenant(() => invoice.getOwner('i1', customer))).rejects.toThrow('Record not found');
    expect(query).not.toHaveBeenCalled();
    await expect(inTenant(() => invoice.getOwner('i1', admin))).rejects.toThrow('Supplier invoice not found');
    query.mockResolvedValue([{ id: 'i1' }]);
    await expect(inTenant(() => invoice.getOwner('i1', admin))).resolves.toEqual({ userId: null });
    expect(query.mock.calls[1][1]).toEqual(['i1', 't1']);
  });

  it('locks invoices of suppliers after their draft', async () => {
    query.mockResolvedValueOnce([{ status: 'draft' }]).mockResolvedValueOnce([{ status: 'open' }]);

    await expect(invoice.isLocked('i1')).resolves.toBe(false);
    await expect(invoice.isLocked('i1')).resolves.toBe(true);
    await expect(invoice.isLocked('i1')).resolves.toBe(true);
  });
});
