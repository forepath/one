import {
  DocumentFieldType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
} from '@decabill/documents-api';

import type { DocumentPartyEntity } from '../entities/document-party.entity';

import type { CollectedDocumentField } from './document-definition.utils';
import { partyRuleErrors, partySendErrors } from './party-rules.utils';

type P = Pick<DocumentPartyEntity, 'roleKey' | 'action' | 'status' | 'kind'>;

const sign = (roleKey: string | null, status: DocumentPartyStatus = DocumentPartyStatus.PENDING): P => ({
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
