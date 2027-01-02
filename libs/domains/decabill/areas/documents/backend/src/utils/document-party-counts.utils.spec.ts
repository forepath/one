import { DocumentPartyAction, DocumentPartyStatus } from '@decabill/documents-api';

import { documentPartyCounts } from './document-party-counts.utils';

describe('documentPartyCounts', () => {
  it('leaves out people who were replaced', () => {
    const party = (action: DocumentPartyAction, status: DocumentPartyStatus) => ({ action, status }) as never;

    expect(
      documentPartyCounts([
        party(DocumentPartyAction.SIGN, DocumentPartyStatus.SIGNED),
        party(DocumentPartyAction.SIGN, DocumentPartyStatus.INVITED),
        party(DocumentPartyAction.SIGN, DocumentPartyStatus.REPLACED),
        party(DocumentPartyAction.CC, DocumentPartyStatus.PENDING),
      ]),
    ).toEqual({ signers: 2, signed: 1, copyRecipients: 1 });
  });
});
