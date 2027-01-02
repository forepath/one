import { DocumentLinkType } from '@decabill/documents-api';

import { offerRecords } from './document-records.utils';

describe('document-records.utils', () => {
  const query = jest.fn();
  const source = offerRecords({ manager: { query } } as never);
  const describeOffer = (id?: string) =>
    source.findValues?.({
      tenantId: 't1',
      language: 'en',
      links: id ? { [DocumentLinkType.OFFER]: id } : {},
      customerUserId: null,
      employeeUserId: null,
    });

  beforeEach(() => query.mockReset().mockResolvedValue([]));

  it('only finds the kinds of records that the source owns', async () => {
    await expect(source.findTarget(DocumentLinkType.INVOICE, 'x', 't1')).resolves.toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it('leaves out values that are empty', async () => {
    query.mockResolvedValue([
      { offer_number: null, created_at: null, total_gross: '5', currency: 'EUR', user_id: null },
    ]);

    const described = await describeOffer('o1');

    expect(described?.customerUserId).toBeNull();
    expect(Object.keys(described?.values ?? {})).toEqual(['offer.total']);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('u.tenant_id = $2'), ['o1', 't1']);
  });

  it('does not ask without a link', async () => {
    await expect(describeOffer()).resolves.toEqual({ customerUserId: null, values: {} });
    expect(query).not.toHaveBeenCalled();
  });
});
