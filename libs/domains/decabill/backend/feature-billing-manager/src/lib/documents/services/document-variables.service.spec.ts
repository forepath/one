import { DocumentLinkType, DocumentPartyKind, DocumentPartyStatus } from '../constants/document.constants';
import type { DocumentLinkEntity } from '../entities/document-link.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';

import { DocumentVariablesService } from './document-variables.service';

const OFFER = '11111111-1111-4111-8111-111111111111';
const CUSTOMER = '22222222-2222-4222-8222-222222222222';

describe('DocumentVariablesService', () => {
  const query = jest.fn();
  const dataSource = { manager: { query } };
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
    dataSource as never,
    issuer as never,
    outputLanguage as never,
    parties as never,
    links as never,
  );
  const document = {
    id: 'doc-1',
    number: 'DOC-2026-00003',
    title: 'Rahmenvertrag',
    language: 'de',
  } as DocumentEntity;

  beforeEach(() => {
    jest.clearAllMocks();
    query.mockImplementation(async (sql: string, params: unknown[]) => {
      expect(params[1]).toBe('default');

      if (sql.includes('FROM billing_offers')) {
        return [
          {
            offer_number: 'OF-7',
            archived_at: new Date('2026-12-01T10:00:00Z'),
            total_gross: '1190.5',
            currency: 'EUR',
            user_id: CUSTOMER,
          },
        ];
      }

      if (sql.includes('FROM billing_customer_profiles') && sql.includes('p.user_id = $1')) {
        return [
          {
            first_name: 'Max',
            last_name: 'Muster',
            company: 'ACME GmbH',
            customer_number: 'C-1',
            email: null,
            user_email: 'max@example.com',
            vat_id: 'DE999',
            address_line_1: 'Weg 2',
            postal_code: '50667',
            city: 'Köln',
            country: 'DE',
          },
        ];
      }

      return [];
    });
  });

  it('resolves document, issuer, linked offer and its customer in the document language', async () => {
    const values = await service.resolve(document, {
      links: [{ linkType: DocumentLinkType.OFFER, targetId: OFFER }] as DocumentLinkEntity[],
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
      'offer.date': '01.12.2026',
      'customer.name': 'Max Muster',
      'customer.company': 'ACME GmbH',
      'customer.number': 'C-1',
      'customer.email': 'max@example.com',
      'customer.address': 'Weg 2, 50667 Köln, Deutschland',
    });
    expect(values['offer.total']).toBe('1.190,50 EUR');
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

    expect(values['customer.company']).toBe('ACME GmbH');
    expect(values['employee.name']).toBe('Erika');
    expect(values['offer.number']).toBeUndefined();
  });
});
