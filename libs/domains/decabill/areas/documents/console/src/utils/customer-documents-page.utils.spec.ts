import type { CustomerDocumentListItem } from '@decabill/documents-api';

import { customerDocumentState } from './customer-documents-page.utils';

describe('customerDocumentState', () => {
  const item = (canSign: boolean): CustomerDocumentListItem =>
    ({ status: 'completed', myParty: { canSign } }) as unknown as CustomerDocumentListItem;

  it('puts the own task before the state of the document', () => {
    expect(customerDocumentState(item(true))).toMatchObject({ label: 'Your signature is needed', tone: 'warning' });
    expect(customerDocumentState(item(false))).toMatchObject({ label: 'Completed' });
  });
});
