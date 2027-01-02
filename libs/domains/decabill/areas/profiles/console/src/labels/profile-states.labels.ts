import { getUnavailableLabel } from '@forepath/decabill/frontend/ui-texts';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

export function getCustomerTrustLevelLabel(level: string | null | undefined): string {
  switch (level) {
    case 'green':
      return $localize`:@@featureBilling-customerTrustGreen:High trust`;
    case 'yellow':
      return $localize`:@@featureBilling-customerTrustYellow:Needs attention`;
    case 'red':
      return $localize`:@@featureBilling-customerTrustRed:High risk`;
    default:
      return $localize`:@@featureBilling-customerTrustUnknown:Not scored`;
  }
}

export function getCustomerTrustLevelTextClass(level: string | null | undefined): string {
  switch (level) {
    case 'green':
      return 'text-success';
    case 'yellow':
      return 'text-warning';
    case 'red':
      return 'text-danger';
    default:
      return 'text-secondary';
  }
}

export function getCustomerTrustLevelIconClass(level: string | null | undefined): string {
  switch (level) {
    case 'green':
      return 'bi-shield-check';
    case 'yellow':
      return 'bi-shield-exclamation';
    case 'red':
      return 'bi-shield-fill-exclamation';
    default:
      return 'bi-shield';
  }
}

export function getProfileCompleteLabel(isComplete: boolean): string {
  return isComplete
    ? $localize`:@@featureBilling-profileComplete:Complete`
    : $localize`:@@featureBilling-profileIncomplete:Incomplete`;
}

export function getProfileCompleteTextClass(isComplete: boolean): string {
  return isComplete ? 'text-success' : 'text-warning';
}

export function getCustomerTypeLabel(customerType: string | null | undefined): string {
  switch (customerType) {
    case 'business':
      return $localize`:@@featureBilling-customerTypeBusiness:Business`;
    case 'consumer':
      return $localize`:@@featureBilling-customerTypeConsumer:Consumer`;
    default:
      return getUnavailableLabel();
  }
}

export function getVatIdValidationStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'none':
      return $localize`:@@featureBilling-vatIdValidationNone:Not validated`;
    case 'pending':
      return $localize`:@@featureBilling-vatIdValidationPending:Pending`;
    case 'valid':
      return $localize`:@@featureBilling-vatIdValidationValid:Valid`;
    case 'invalid':
      return $localize`:@@featureBilling-vatIdValidationInvalid:Invalid`;
    case 'unavailable':
      return $localize`:@@featureBilling-vatIdValidationUnavailable:Unavailable`;
    default:
      return getUnavailableLabel();
  }
}

/** Bootstrap icon + text color of a VAT ID validation status (prefix of the read-only status field). */
export function getVatIdValidationStatusIconClass(status: string | null | undefined): string {
  switch (status) {
    case 'valid':
      return 'bi bi-check-circle-fill text-success';
    case 'invalid':
      return 'bi bi-x-circle-fill text-danger';
    case 'pending':
      return 'bi bi-hourglass-split text-info';
    case 'unavailable':
      return 'bi bi-exclamation-triangle-fill text-warning';
    default:
      return 'bi bi-dash-circle text-body-secondary';
  }
}

/** Customer trust traffic light (green / yellow / red; unscored = neutral). */
export function trustState(level: string | null | undefined): FpcTableState {
  const label = getCustomerTrustLevelLabel(level);

  switch (level) {
    case 'green':
      return { label, tone: 'success', icon: 'shield-check' };
    case 'yellow':
      return { label, tone: 'warning', icon: 'shield-exclamation' };
    case 'red':
      return { label, tone: 'danger', icon: 'shield-x' };
    default:
      return { label, tone: 'neutral', icon: 'shield' };
  }
}

/** Billing / supplier profile completeness. */
export function profileCompleteState(isComplete: boolean): FpcTableState {
  return isComplete
    ? { label: getProfileCompleteLabel(true), tone: 'success', icon: 'check-circle-fill' }
    : { label: getProfileCompleteLabel(false), tone: 'warning', icon: 'clock' };
}
