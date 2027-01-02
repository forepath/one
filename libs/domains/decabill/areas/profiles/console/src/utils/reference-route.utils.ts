import { toNotificationRouteForm } from '@decabill/notifications-api';
import type { CustomerReferenceItem } from '@decabill/profiles-api';

import type { RouteValues } from '../types/profile-forms.types';

export const toRouteValues = ({ notificationRoute }: CustomerReferenceItem): RouteValues => ({
  notificationRoute: toNotificationRouteForm(notificationRoute),
});
