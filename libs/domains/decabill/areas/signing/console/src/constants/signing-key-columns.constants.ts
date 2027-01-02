import type { SigningKeyResponse } from '@decabill/signing-api';
import { formatBillingDate, formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import type { FpcTableColumn } from '@forepath/shared/frontend/ui-components';

import { describeKeyKind, describeKeyOwner } from '../labels/signing-key.labels';

export const SIGNING_KEY_COLUMNS: FpcTableColumn<SigningKeyResponse>[] = [
  {
    id: 'status',
    label: $localize`:@@signing-keys-colStatus:Status`,
    type: 'state',
    iconOnly: false,
    state: (row) =>
      row.retiredAt
        ? { label: $localize`:@@signing-keys-retired:Retired`, tone: 'neutral', icon: 'archive' }
        : { label: $localize`:@@signing-keys-active:Active`, tone: 'success', icon: 'check-circle' },
  },
  {
    id: 'kind',
    label: $localize`:@@signing-keys-colKind:Kind`,
    value: (row) => describeKeyKind(row.kind),
    priority: 1,
  },
  {
    id: 'subject',
    label: $localize`:@@signing-keys-colSubject:Subject`,
    value: (row) => row.subjectName,
    required: true,
    priority: 1,
  },
  {
    id: 'owner',
    label: $localize`:@@signing-keys-colOwner:Owner`,
    value: (row) => describeKeyOwner(row.ownerType),
    priority: 3,
  },
  {
    id: 'fingerprint',
    label: $localize`:@@signing-keys-colFingerprint:Fingerprint`,
    priority: 2,
  },
  {
    id: 'algorithm',
    label: $localize`:@@signing-keys-colAlgorithm:Algorithm`,
    value: (row) => row.algorithm,
    priority: 3,
  },
  {
    id: 'validUntil',
    label: $localize`:@@signing-keys-colValidUntil:Valid until`,
    value: (row) => formatBillingDate(row.notAfter),
    priority: 2,
  },
  {
    id: 'createdAt',
    label: $localize`:@@signing-keys-colCreated:Created`,
    value: (row) => formatBillingDateTime(row.createdAt),
    priority: 3,
  },
  {
    id: 'retiredAt',
    label: $localize`:@@signing-keys-colRetired:Retired`,
    value: (row) => (row.retiredAt ? formatBillingDateTime(row.retiredAt) : ''),
    priority: 3,
  },
];
