import { DocumentPartyAction, DocumentPartyKind, DocumentPartyStatus } from '@decabill/documents-api';

import { DocumentPartyResolverService } from './document-party-resolver.service';

describe('DocumentPartyResolverService', () => {
  const users = { findByIdForTenant: jest.fn() };
  const customerProfiles = { findByUserId: jest.fn() };
  const employeeProfiles = { findByUserId: jest.fn() };
  const resolver = new DocumentPartyResolverService(
    users as never,
    customerProfiles as never,
    employeeProfiles as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('takes employee data from the employee profile (address in the document language)', async () => {
    users.findByIdForTenant.mockResolvedValue({ id: 'e1', email: 'boss@example.com', role: 'manager' });
    employeeProfiles.findByUserId.mockResolvedValue({
      firstName: 'Erika',
      lastName: 'Muster',
      addressLine1: 'Weg 1',
      postalCode: '12345',
      city: 'Köln',
      country: 'DE',
    });

    await expect(
      resolver.resolve(
        { kind: DocumentPartyKind.EMPLOYEE, userId: 'e1', roleKey: 'contractor', signingOrder: 2 },
        'de',
      ),
    ).resolves.toMatchObject({
      userId: 'e1',
      name: 'Erika Muster',
      email: 'boss@example.com',
      addressLines: ['Weg 1', '12345 Köln', 'Deutschland'],
      signingOrder: 2,
      status: DocumentPartyStatus.PENDING,
    });
  });

  it('requires name and email of external parties and no account', async () => {
    await expect(resolver.resolve({ kind: DocumentPartyKind.EXTERNAL, name: 'X' }, 'en')).rejects.toThrow(
      'external parties need a name and an email',
    );
    await expect(
      resolver.resolve({ kind: DocumentPartyKind.EXTERNAL, name: 'X', email: 'x@example.com', userId: 'u' }, 'en'),
    ).rejects.toThrow('external parties have no account');
  });

  it('copy recipients never carry a role', async () => {
    await expect(
      resolver.resolve(
        {
          kind: DocumentPartyKind.EXTERNAL,
          name: 'X',
          email: 'x@example.com',
          action: DocumentPartyAction.CC,
          roleKey: 'client',
        },
        'en',
      ),
    ).rejects.toThrow('copy recipients have no role');
  });
});
