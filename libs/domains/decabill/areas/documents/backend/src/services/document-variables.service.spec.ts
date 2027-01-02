import { DocumentLinkType, DocumentPartyKind, DocumentPartyStatus } from '@decabill/documents-api';

import type { DocumentLinkEntity } from '../entities/document-link.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';

import { DocumentVariablesService } from './document-variables.service';

const OFFER = '11111111-1111-4111-8111-111111111111';
const CUSTOMER = '22222222-2222-4222-8222-222222222222';

describe('DocumentVariablesService', () => {
  const listValues = jest.fn();
  const issuer = {
    getConfig: jest.fn().mockReturnValue({
      name: 'Forepath GmbH',
      vatId: 'DE123',
      addressLine1: 'Hauptstr. 1',
      postalCode: '10115',
      city: 'Berlin',
      country: 'DE',
      email: 'billing@forepath.example',
    }),
  };
  const outputLanguage = { defaultLanguage: jest.fn().mockReturnValue('en') };
  const parties = { listForDocument: jest.fn().mockResolvedValue([]) };
  const links = { listForDocument: jest.fn().mockResolvedValue([]) };
  const service = new DocumentVariablesService(
    issuer as never,
    outputLanguage as never,
    parties as never,
    links as never,
    { listValues } as never,
  );
  const document = {
    id: 'doc-1',
    number: 'DOC-2026-00003',
    title: 'Rahmenvertrag',
    language: 'de',
  } as DocumentEntity;

  beforeEach(() => {
    jest.clearAllMocks();
    listValues.mockResolvedValue({ 'offer.number': 'OF-7', 'customer.number': 'C-1', 'vehicle.licensePlate': ' ' });
  });

  it('resolves document, issuer, linked offer and its customer in the document language', async () => {
    const values = await service.resolve(document, {
      links: [
        { linkType: DocumentLinkType.OFFER, targetId: OFFER },
        { linkType: DocumentLinkType.OFFER, targetId: 'second' },
      ] as DocumentLinkEntity[],
      parties: [],
      date: new Date('2026-12-19T12:00:00Z'),
    });

    expect(values).toMatchObject({
      'document.number': 'DOC-2026-00003',
      'document.title': 'Rahmenvertrag',
      'document.date': '19.12.2026',
      'issuer.name': 'Forepath GmbH',
      'issuer.address': 'Hauptstr. 1, 10115 Berlin, Deutschland',
      'issuer.vatId': 'DE123',
      'offer.number': 'OF-7',
      'customer.number': 'C-1',
    });
    expect(values).not.toHaveProperty(['vehicle.licensePlate']);
    expect(listValues).toHaveBeenCalledWith({
      tenantId: 'default',
      language: 'de',
      links: { offer: OFFER },
      customerUserId: null,
      employeeUserId: null,
    });
    expect(values['invoice.number']).toBeUndefined();
  });

  it('falls back to the customer party and the employee party name', async () => {
    const values = await service.resolve(document, {
      links: [],
      parties: [
        { kind: DocumentPartyKind.CUSTOMER, userId: CUSTOMER, status: DocumentPartyStatus.PENDING },
        { kind: DocumentPartyKind.EMPLOYEE, userId: 'emp', name: 'Erika', status: DocumentPartyStatus.PENDING },
      ] as DocumentPartyEntity[],
    });

    expect(listValues).toHaveBeenCalledWith(
      expect.objectContaining({ links: {}, customerUserId: CUSTOMER, employeeUserId: 'emp' }),
    );
    expect(values['employee.name']).toBe('Erika');

    listValues.mockResolvedValue({ 'employee.name': 'Erika Mustermann' });
    await expect(
      service.resolve(document, {
        links: [],
        parties: [
          { kind: DocumentPartyKind.EMPLOYEE, userId: 'emp', name: 'Erika', status: DocumentPartyStatus.PENDING },
        ] as DocumentPartyEntity[],
      }),
    ).resolves.toMatchObject({ 'employee.name': 'Erika Mustermann' });
  });
});
