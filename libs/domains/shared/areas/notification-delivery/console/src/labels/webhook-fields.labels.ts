import type { FpcConflictRow } from '@forepath/shared/frontend/ui-components';
import type { EntryDifference } from '@forepath/shared/frontend/util-versions';

import type { WebhookFormValue } from '../types/webhooks.types';

const FIELDS: Readonly<Record<keyof WebhookFormValue, string>> = {
  name: $localize`:@@featureNotifications-nameLabel:Name`,
  url: $localize`:@@featureNotifications-urlLabel:URL`,
  httpMethod: $localize`:@@featureNotifications-httpMethodLabel:HTTP method`,
  subscribedEvents: $localize`:@@featureNotifications-subscribedEventsLabel:Subscribed events`,
  enabled: $localize`:@@featureNotifications-enabledLabel:Enabled`,
  authType: $localize`:@@featureNotifications-authTypeLabel:Authentication`,
  authHeaderName: $localize`:@@featureNotifications-authHeaderNameLabel:Header name`,
  authValue: $localize`:@@featureNotifications-authValueLabel:Auth value`,
  clientId: $localize`:@@featureNotifications-clientLabel:Client`,
};

function toText(field: keyof WebhookFormValue, value: WebhookFormValue[keyof WebhookFormValue]): string {
  if (typeof value === 'boolean') {
    return value
      ? $localize`:@@featureNotifications-enabled:Enabled`
      : $localize`:@@featureNotifications-disabled:Disabled`;
  }

  if (field === 'authValue') return value.length > 0 ? '********' : '-';

  return (typeof value === 'string' ? value : value.join(', ')) || '-';
}

/** One line of the dialog about changes of somebody else. Secrets are never shown. */
export const toConflictRow = ({ field, mine, current, isMine }: EntryDifference<WebhookFormValue>): FpcConflictRow => ({
  field,
  label: FIELDS[field],
  mine: toText(field, mine),
  current: toText(field, current),
  isMine,
});
