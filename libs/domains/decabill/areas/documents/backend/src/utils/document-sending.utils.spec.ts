import { DocumentPartyAction, DocumentPartyStatus } from '@decabill/documents-api';

import { definition, party } from '../testing/admin-documents.testing';

import { documentContentStorageKey, renderPartiesOf } from './document-sending.utils';

describe('document-sending.utils', () => {
  it('keeps the place of the content', () => {
    expect(documentContentStorageKey('t1', 'DOC-2026-00001')).toBe('t1/DOC-2026-00001/DOC-2026-00001-content.pdf');
  });

  it('only prints people who sign, with the name of their role', () => {
    const parties = [
      party(),
      party({ roleKey: 'gone', name: 'Bob' }),
      party({ status: DocumentPartyStatus.REPLACED }),
      party({ action: DocumentPartyAction.CC, roleKey: null }),
    ];

    expect(renderPartiesOf(definition, parties).map(({ name, roleLabel }) => [name, roleLabel])).toEqual([
      ['Jane', 'Client'],
      ['Bob', 'gone'],
    ]);
  });
});
