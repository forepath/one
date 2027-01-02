import type { Webhook, WebhookDelivery } from '@forepath/notification-delivery-api';
import type { FpcBulkSummaryLabels, FpcTableColumn } from '@forepath/shared/frontend/ui-components';

export const BULK_LABELS: FpcBulkSummaryLabels = {
  succeeded: $localize`:@@sharedDataList-bulkSucceeded:{count} done`,
  denied: $localize`:@@sharedDataList-bulkDenied:{count} not allowed`,
  failed: $localize`:@@sharedDataList-bulkFailed:{count} failed`,
};

type State<T> = ReturnType<NonNullable<FpcTableColumn<T>['state']>>;

export function webhookStateLabel({ enabled, disabledReason, consecutiveFailures }: Webhook): State<Webhook> {
  if (!enabled) {
    const disabled = $localize`:@@featureNotifications-disabled:Disabled`;

    return {
      label: disabledReason ? `${disabled}: ${disabledReason}` : disabled,
      tone: 'neutral',
      icon: 'pause-circle',
    };
  }

  return consecutiveFailures > 0
    ? {
        label: $localize`:@@featureNotifications-stateFailing:Failing (${consecutiveFailures}:count: failures)`,
        tone: 'warning',
        icon: 'exclamation-triangle',
      }
    : { label: $localize`:@@featureNotifications-enabled:Enabled`, tone: 'success', icon: 'check-circle' };
}

export function deliveryStateLabel({ httpStatus, success }: WebhookDelivery): State<WebhookDelivery> {
  const status = httpStatus ? ` (HTTP ${httpStatus})` : '';

  return success
    ? {
        label: $localize`:@@featureNotifications-deliverySuccess:Success` + status,
        tone: 'success',
        icon: 'check-circle',
      }
    : { label: $localize`:@@featureNotifications-deliveryFailed:Failed` + status, tone: 'danger', icon: 'x-circle' };
}
