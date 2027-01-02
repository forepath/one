import { DocumentLinkType, type DocumentRecordSource } from '@decabill/documents-api';

import { DocumentRecordsService } from './document-records.service';

describe('DocumentRecordsService', () => {
  const offers: DocumentRecordSource = {
    linkTypes: [DocumentLinkType.OFFER],
    findTarget: jest.fn(async () => ({ label: 'OF-1', customerUserId: 'u1' })),
    findValues: jest.fn(async () => ({ values: { 'offer.number': 'OF-1' }, customerUserId: 'u1' })),
  };
  const customers: DocumentRecordSource = {
    linkTypes: [DocumentLinkType.CUSTOMER_PROFILE],
    findTarget: jest.fn(async () => null),
    findValues: jest.fn(async ({ customerUserId }) => ({ values: { 'customer.number': `C of ${customerUserId}` } })),
  };
  const shipments: DocumentRecordSource = {
    linkTypes: [DocumentLinkType.SHIPMENT],
    findTarget: jest.fn(async () => null),
  };
  const registrations = (...values: DocumentRecordSource[]) =>
    ({ contributions: () => values.map((value) => ({ value })) }) as never;
  const query = { tenantId: 't1', language: 'en', links: {}, customerUserId: 'u9', employeeUserId: null } as const;

  it('asks whoever keeps the kind of record', async () => {
    const service = new DocumentRecordsService(registrations(offers), { listRecordSources: () => [customers] });

    await expect(service.findTarget(DocumentLinkType.OFFER, 'o1', 't1')).resolves.toEqual({
      label: 'OF-1',
      customerUserId: 'u1',
    });
    expect(offers.findTarget).toHaveBeenCalledWith('offer', 'o1', 't1', undefined);
    await expect(service.findTarget(DocumentLinkType.CUSTOMER_PROFILE, 'c1', 't1')).resolves.toBeNull();
    await expect(service.findTarget(DocumentLinkType.VEHICLE, 'v1', 't1')).resolves.toBeNull();
  });

  it('describes the customer of the linked records, whoever answers first', async () => {
    const service = new DocumentRecordsService(registrations(customers, shipments, offers));

    await expect(service.listValues(query)).resolves.toEqual({ 'offer.number': 'OF-1', 'customer.number': 'C of u1' });
  });

  it('otherwise describes the customer of the document', async () => {
    const service = new DocumentRecordsService(registrations(customers));

    await expect(service.listValues(query)).resolves.toEqual({ 'customer.number': 'C of u9' });
  });
});
