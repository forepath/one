import { type CustomerDocumentListItem } from '@decabill/documents-api';
import { type FpcTableState } from '@forepath/shared/frontend/ui-components';

import { documentStatusLabel, documentStatusTone } from '../labels/document-signing.labels';

/** State column: the customer's own task first (signature needed), else the document status. */
export function customerDocumentState(item: CustomerDocumentListItem): FpcTableState {
  if (item.myParty?.canSign) {
    return {
      label: $localize`:@@documents-own-stateSignatureNeeded:Your signature is needed`,
      tone: 'warning',
      icon: 'pen',
    };
  }

  return { label: documentStatusLabel(item.status), tone: documentStatusTone(item.status) };
}
