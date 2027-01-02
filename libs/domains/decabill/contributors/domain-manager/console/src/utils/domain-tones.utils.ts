import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

import type { DomainOperationStatus, DomainStatus } from '../types/domain-manager.types';

export function domainStatusTone(status: DomainStatus): FpcBadgeTone {
  switch (status) {
    case 'active':
      return 'success';
    case 'ordered':
    case 'pending':
      return 'info';
    case 'failed':
    case 'expired':
    case 'redemption':
      return 'danger';
    case 'transferring_out':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function domainOperationTone(status: DomainOperationStatus): FpcBadgeTone {
  switch (status) {
    case 'succeeded':
      return 'success';
    case 'failed':
      return 'danger';
    case 'unclear':
      return 'warning';
    default:
      return 'info';
  }
}
