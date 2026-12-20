import {
  DocumentFieldType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
} from '../constants/document.constants';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { CollectedDocumentField } from '../utils/document-definition.validation';

import { DocumentPartyResolver, partyRuleErrors, partySendErrors } from './documents-admin-parties.service';

type P = Pick<DocumentPartyEntity, 'roleKey' | 'action' | 'status' | 'kind'>;

const sign = (roleKey: string | null, status = DocumentPartyStatus.PENDING): P => ({
  roleKey,
  action: DocumentPartyAction.SIGN,
  status,
  kind: DocumentPartyKind.EXTERNAL,
});
const field = (role: string): CollectedDocumentField => ({
  id: `f_${role}`,
  type: DocumentFieldType.SIGNATURE,
  role,
  required: true,
  blockId: 'b',
});
const definition = {
  roles: [
    { key: 'client', label: 'Client' },
    { key: 'contractor', label: 'Contractor' },
  ],
  blocks: [],
};

describe('document party rules', () => {
  it('requires known roles, one signer per role, no role for copy recipients', () => {
    expect(
      partyRuleErrors(definition, [
        sign('client'),
        sign('client'),
        sign('ghost'),
        sign(null),
        { ...sign('client'), action: DocumentPartyAction.CC },
        sign('contractor', DocumentPartyStatus.REPLACED),
        sign('contractor'),
      ]),
    ).toEqual([
      'party 2: role "client" already has a signer',
      'party 3: unknown role "ghost"',
      'party 4: a signer needs a role',
      'party 5: copy recipients have no role',
    ]);
  });

  it('requires exactly one signer per field role and a field per signer for sending', () => {
    expect(partySendErrors([field('client')], [])).toEqual([
      'at least one signer is required',
      'role "client" needs exactly one signer (has 0)',
    ]);
    expect(partySendErrors([field('client')], [sign('client'), sign('contractor')])).toEqual([
      'role "contractor" has no field to sign',
    ]);
    expect(partySendErrors([field('client'), field('contractor')], [sign('client'), sign('contractor')])).toEqual([]);
  });
});

describe('DocumentPartyResolver', () => {
  const users = { findByIdForTenant: jest.fn() };
  const customerProfiles = { findByUserId: jest.fn() };
  const employeeProfiles = { findByUserId: jest.fn() };
  const resolver = new DocumentPartyResolver(users as never, customerProfiles as never, employeeProfiles as never);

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
