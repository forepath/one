import type { EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

import { subject } from '../utils/email-subject.utils';

export const PROFILES_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'notification-routing-changed': subject(
    'email.notificationRoutingChanged.subject',
    () => 'Your notification routing was changed',
  ),
};

/** Which route of a customer counts. `null`: always to the fixed recipient. */
export const PROFILES_EMAIL_ROUTING = {
  'customer_profile.notification_routing_changed': null,
} as const;
