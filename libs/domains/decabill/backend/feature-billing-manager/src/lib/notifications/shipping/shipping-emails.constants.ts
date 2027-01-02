import { NotificationRoutingGroup } from '@decabill/notifications-api';
import type { EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

import { subject, asString } from '../utils/email-subject.utils';

export const SHIPPING_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'shipment-shipped': subject(
    'email.shipmentShipped.subject',
    (ctx) => `Your shipment ${asString(ctx.shipmentNumber)} is on its way`,
    (ctx) => ({ shipmentNumber: asString(ctx.shipmentNumber) }),
  ),
};

/** Which route of a customer counts. `null`: always to the fixed recipient. */
export const SHIPPING_EMAIL_ROUTING = {
  'shipment.shipped': NotificationRoutingGroup.SALES,
} as const;
