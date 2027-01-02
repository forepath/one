import { DocumentPartyKind } from '@decabill/documents-api';

import type { ProtocolSignature } from '../../types/document-protocol.types';

import { languageDisplayName, partyLabel } from './protocol-texts.utils';

describe('protocol-texts.utils', () => {
  it('names languages in their own language', () => {
    expect([languageDisplayName('de'), languageDisplayName('en')]).toEqual(['Deutsch', 'English']);
  });

  it('names who signed, with the number of the account when there is one', () => {
    const label = (kind: DocumentPartyKind, accountNumber: string | null): string =>
      partyLabel({ kind, accountNumber } as ProtocolSignature, (key, params) =>
        [key, ...Object.values(params ?? {})].join(' '),
      );

    expect(label(DocumentPartyKind.CUSTOMER, 'C-1')).toBe('documents.protocol.kind.customerNumbered C-1');
    expect(label(DocumentPartyKind.CUSTOMER, ' ')).toBe('documents.protocol.kind.customer');
    expect(label(DocumentPartyKind.EMPLOYEE, 'E-1')).toBe('documents.protocol.kind.employeeNumbered E-1');
    expect(label(DocumentPartyKind.EMPLOYEE, null)).toBe('documents.protocol.kind.employee');
    expect(label(DocumentPartyKind.EXTERNAL, 'X')).toBe('documents.protocol.kind.external');
  });
});
