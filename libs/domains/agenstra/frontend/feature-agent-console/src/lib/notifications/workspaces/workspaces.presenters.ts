import { notificationParam, type NotificationPresenter } from '@forepath/shared/frontend/feature-notification-center';

import type { AgenstraNotificationPresenters } from '../agenstra-notification.types';
import { toWorkspace } from '../notification-links.utils';
import { workspaceNameOf, workspaceSuffixOf } from '../notification-texts.utils';

const isolationUnavailable: NotificationPresenter = {
  title: $localize`:@@agenstraNotifications-isolationUnavailableTitle:Isolation unavailable`,
  message: (event) =>
    $localize`:@@agenstraNotifications-isolationUnavailableMessage:The ${notificationParam(event, 'level')}:level: isolation is no longer available on the host of ${workspaceNameOf(event)}:workspace:. New environments of that level cannot start.`,
  link: toWorkspace,
};
/** Recovery of {@link isolationUnavailable} (only sent when an "unavailable" notification was open). */
const isolationAvailable: NotificationPresenter = {
  title: $localize`:@@agenstraNotifications-isolationAvailableTitle:Isolation available again`,
  message: (event) =>
    $localize`:@@agenstraNotifications-isolationAvailableMessage:The ${notificationParam(event, 'level')}:level: isolation is available again on the host of ${workspaceNameOf(event)}:workspace:.`,
  link: toWorkspace,
};

export const workspacesPresenters = (): AgenstraNotificationPresenters => ({
  'isolation.sandbox_unavailable': isolationUnavailable,
  'isolation.sandbox_kvm_unavailable': isolationUnavailable,
  'isolation.microvm_unavailable': isolationUnavailable,
  'isolation.sandbox_available': isolationAvailable,
  'isolation.sandbox_kvm_available': isolationAvailable,
  'isolation.microvm_available': isolationAvailable,
  'isolation.baseline_failed': {
    title: $localize`:@@agenstraNotifications-isolationBaselineFailedTitle:Workspace isolation failed`,
    message: (event) =>
      $localize`:@@agenstraNotifications-isolationBaselineFailedMessage:The standard container isolation is not ready on the host of ${workspaceNameOf(event)}:workspace:; new environments cannot start safely.`,
    link: toWorkspace,
  },
  'agent.sandbox_creation_failed': {
    title: $localize`:@@agenstraNotifications-sandboxCreationFailedTitle:Environment not created`,
    message: (event) =>
      $localize`:@@agenstraNotifications-sandboxCreationFailedMessage:The isolated environment ${notificationParam(event, 'agentName')}:name: could not be created${workspaceSuffixOf(event)}:workspace:.`,
    link: toWorkspace,
  },
});
