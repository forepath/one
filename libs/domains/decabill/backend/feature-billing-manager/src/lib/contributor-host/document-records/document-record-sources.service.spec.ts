import { DOCUMENT_LINK_TYPES, DocumentLinkType } from '@decabill/documents-api';

import { DocumentRecordSourcesService } from './document-record-sources.service';

describe('DocumentRecordSourcesService', () => {
  const query = jest.fn();
  const sources = new DocumentRecordSourcesService({ manager: { query } } as never).listRecordSources();
  const sourceOf = (type: DocumentLinkType) => sources.find(({ linkTypes }) => linkTypes.includes(type));
  const describeRecord = (
    type: DocumentLinkType,
    customerUserId: string | null = null,
    employeeUserId: string | null = null,
  ) =>
    sourceOf(type)?.findValues?.({
      tenantId: 't1',
      language: 'de',
      links: { [type]: 'target' },
      customerUserId,
      employeeUserId,
    });

  beforeEach(() => query.mockReset().mockResolvedValue([]));

  it('knows every kind of record once', () => {
    expect(sources.flatMap(({ linkTypes }) => linkTypes).sort()).toEqual([...DOCUMENT_LINK_TYPES].sort());
  });

  it.each(DOCUMENT_LINK_TYPES)('only finds records of the tenant (%s)', async (type) => {
    await expect(sourceOf(type)?.findTarget(type, 'target', 't1')).resolves.toBeNull();

    const [sql, parameters] = query.mock.calls[0];

    expect(sql).toMatch(/WHERE r\.id = \$1 AND [urs]\.tenant_id = \$2$/);
    expect(parameters).toEqual(['target', 't1']);
  });

  it('reads in the transaction of the caller', async () => {
    const manager = { query: jest.fn().mockResolvedValue([{ id: 'target', label: 'OF-7', customer_user_id: 'u1' }]) };

    await expect(
      sourceOf(DocumentLinkType.OFFER)?.findTarget(DocumentLinkType.OFFER, 'target', 't1', manager as never),
    ).resolves.toEqual({ label: 'OF-7', customerUserId: 'u1' });
    expect(query).not.toHaveBeenCalled();
  });

  it('describes an offer and names its customer', async () => {
    query.mockResolvedValue([
      {
        offer_number: 'OF-7',
        archived_at: new Date('2026-12-01T10:00:00Z'),
        total_gross: '1190.5',
        currency: 'EUR',
        user_id: 'u1',
      },
    ]);

    await expect(describeRecord(DocumentLinkType.OFFER)).resolves.toEqual({
      customerUserId: 'u1',
      values: { 'offer.number': 'OF-7', 'offer.date': '01.12.2026', 'offer.total': '1.190,50 EUR' },
    });
  });

  it('describes subscriptions, orders and invoices', async () => {
    const row = { user_id: 'u1', created_at: new Date('2026-12-02T10:00:00Z') };

    query.mockResolvedValue([{ ...row, number: 'SUB-1', plan_name: 'Basic' }]);
    await expect(describeRecord(DocumentLinkType.SUBSCRIPTION)).resolves.toMatchObject({
      values: { 'subscription.number': 'SUB-1', 'subscription.plan': 'Basic', 'subscription.startDate': '02.12.2026' },
    });
    query.mockResolvedValue([{ ...row, order_number: 'ORD-1' }]);
    await expect(describeRecord(DocumentLinkType.ARTICLE_ORDER)).resolves.toMatchObject({
      values: { 'order.number': 'ORD-1', 'order.date': '02.12.2026' },
    });
    query.mockResolvedValue([{ ...row, invoice_number: 'INV-1', total_gross: '10', currency: 'EUR' }]);
    await expect(describeRecord(DocumentLinkType.INVOICE)).resolves.toMatchObject({
      values: { 'invoice.number': 'INV-1', 'invoice.date': '02.12.2026', 'invoice.total': '10,00 EUR' },
    });
  });

  it('finds the project of a ticket and the supplier of a contract', async () => {
    query
      .mockResolvedValueOnce([{ project_id: 'p1' }])
      .mockResolvedValueOnce([{ name: 'Website', customer_project_reference: 'C-9', user_id: 'u1' }]);
    await expect(describeRecord(DocumentLinkType.PROJECT_TICKET)).resolves.toEqual({
      customerUserId: 'u1',
      values: { 'project.name': 'Website', 'project.number': 'C-9' },
    });
    expect(query.mock.calls[1][1]).toEqual(['p1', 't1']);

    query
      .mockResolvedValueOnce([{ supplier_id: 's1' }])
      .mockResolvedValueOnce([{ company: ' ', firstName: 'Ada', lastName: 'L', supplier_number: 'S-1' }]);
    await expect(describeRecord(DocumentLinkType.SUPPLIER_CONTRACT)).resolves.toEqual({
      values: { 'supplier.name': 'Ada L', 'supplier.number': 'S-1' },
    });
  });

  it('describes vehicles and references', async () => {
    query.mockResolvedValue([{ license_plate: 'B-AB 1' }]);
    await expect(describeRecord(DocumentLinkType.VEHICLE)).resolves.toEqual({
      values: { 'vehicle.licensePlate': 'B-AB 1' },
    });
    query.mockResolvedValue([{ value: 'PO-1', user_id: 'u1' }]);
    await expect(describeRecord(DocumentLinkType.CUSTOMER_REFERENCE)).resolves.toEqual({
      customerUserId: 'u1',
      values: { 'reference.value': 'PO-1' },
    });
  });

  it('falls back to the employee who takes part', async () => {
    query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ firstName: 'Erika', lastName: 'M', employee_number: 'E-1' }]);

    await expect(describeRecord(DocumentLinkType.EMPLOYEE_PROFILE, null, 'e1')).resolves.toEqual({
      values: { 'employee.name': 'Erika M', 'employee.number': 'E-1' },
    });
    expect(query.mock.calls.map(([, parameters]) => parameters)).toEqual([
      ['target', 't1'],
      ['e1', 't1'],
    ]);
  });

  it('describes the customer that the other records lead to', async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        firstName: 'Max',
        lastName: 'Muster',
        company: 'ACME GmbH',
        customer_number: 'C-1',
        email: null,
        user_email: 'max@example.com',
        vat_id: 'DE999',
        addressLine1: 'Weg 2',
        postalCode: '50667',
        city: 'Köln',
        country: 'DE',
      },
    ]);

    await expect(describeRecord(DocumentLinkType.CUSTOMER_PROFILE, 'u1')).resolves.toEqual({
      values: {
        'customer.name': 'Max Muster',
        'customer.company': 'ACME GmbH',
        'customer.number': 'C-1',
        'customer.address': 'Weg 2, 50667 Köln, Deutschland',
        'customer.email': 'max@example.com',
        'customer.vatId': 'DE999',
      },
    });
  });

  it('asks nothing without a link', async () => {
    await expect(
      sourceOf(DocumentLinkType.VEHICLE)?.findValues?.({
        tenantId: 't1',
        language: 'en',
        links: {},
        customerUserId: null,
        employeeUserId: null,
      }),
    ).resolves.toEqual({ values: {} });
    expect(query).not.toHaveBeenCalled();
  });
});
