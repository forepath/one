import documents from '@decabill/documents';
import files from '@decabill/files';
import notifications from '@decabill/notifications';
import { IN_APP_NOTICE_SOURCE, IN_APP_RECIPIENT_SOURCE, IN_APP_VIEWER_SOURCE } from '@decabill/notifications-api';
import output from '@decabill/output';
import platform from '@decabill/platform';
import profiles from '@decabill/profiles';
import search from '@decabill/search';
import { SEARCH_INDEX_MAPPINGS, SearchNoticesService } from '@decabill/search';
import signing from '@decabill/signing';
import taxCurrency from '@decabill/tax-currency';
import { BILLING_NOTIFICATION_DELIVERY } from '@forepath/decabill/backend';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { createNotificationDeliveryArea } from '@forepath/notification-delivery';
import { createSearchIndexArea } from '@forepath/search-index';
import type { Registration } from '@forepath/shared/backend/util-contributors';

import { BILLING_SETTINGS_AREA } from './settings/billing-settings.area';

/** Business areas of Decabill that are libraries of their own. The others are still part of the feature library. */
export const AREAS: readonly Registration[] = [
  files,
  platform,
  BILLING_SETTINGS_AREA,
  createNotificationDeliveryArea({
    ...BILLING_NOTIFICATION_DELIVERY,
    notices: IN_APP_NOTICE_SOURCE,
    recipients: IN_APP_RECIPIENT_SOURCE,
    viewers: IN_APP_VIEWER_SOURCE,
  }),
  notifications,
  createSearchIndexArea({
    mappings: SEARCH_INDEX_MAPPINGS,
    tenantId: getRequiredTenantId,
    reindex: { notices: SearchNoticesService },
  }),
  search,
  signing,
  taxCurrency,
  profiles,
  documents,
  output,
];
