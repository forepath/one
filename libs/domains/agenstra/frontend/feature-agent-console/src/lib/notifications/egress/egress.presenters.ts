import { notificationNumberParam, notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { AgenstraNotificationPresenters } from '../agenstra-notification.types';
import { toEnvironment } from '../notification-links.utils';
import { workspaceSuffixOf } from '../notification-texts.utils';

export const egressPresenters = (): AgenstraNotificationPresenters => ({
  'egress.blocked': {
    title: $localize`:@@agenstraNotifications-egressBlockedTitle:Outbound request blocked`,
    message: (event) =>
      notificationParam(event, 'host')
        ? $localize`:@@agenstraNotifications-egressBlockedHostMessage:An environment tried to reach ${notificationParam(event, 'host')}:host:${workspaceSuffixOf(event)}:workspace:; the egress policy blocked it (${notificationNumberParam(event, 'count')}:count:x).`
        : $localize`:@@agenstraNotifications-egressBlockedMessage:The egress policy blocked outbound requests of an environment${workspaceSuffixOf(event)}:workspace:.`,
    link: toEnvironment(),
  },
  'egress.guard_failed': {
    title: $localize`:@@agenstraNotifications-egressGuardFailedTitle:Egress guard failed`,
    message: (event) =>
      $localize`:@@agenstraNotifications-egressGuardFailedMessage:The egress guard of an environment${workspaceSuffixOf(event)}:workspace: failed; outbound traffic may not be controlled.`,
    link: toEnvironment(),
  },
  'egress.policy_failed': {
    title: $localize`:@@agenstraNotifications-egressPolicyFailedTitle:Egress policy not applied`,
    message: (event) =>
      $localize`:@@agenstraNotifications-egressPolicyFailedMessage:The egress policy could not be applied to an environment${workspaceSuffixOf(event)}:workspace:.`,
    link: toEnvironment(),
  },
  'egress.policy_applied': {
    title: $localize`:@@agenstraNotifications-egressPolicyAppliedTitle:Egress policy applied again`,
    message: (event) =>
      $localize`:@@agenstraNotifications-egressPolicyAppliedMessage:The egress policy was applied to the environment${workspaceSuffixOf(event)}:workspace: again.`,
    link: toEnvironment(),
  },
});
