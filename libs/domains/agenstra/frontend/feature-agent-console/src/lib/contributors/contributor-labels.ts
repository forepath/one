import type { AgenstraUi } from '@forepath/agenstra/frontend/util-contributor-host';
import type { NotificationPresenterSet } from '@forepath/shared/frontend/feature-notification-center';

/** Words of the events of the console and of its contributors. */
export function mergeNotificationPresenters(
  presenters: NotificationPresenterSet,
  uis: readonly AgenstraUi[],
): NotificationPresenterSet {
  return {
    ...presenters,
    types: Object.assign({}, ...uis.map((ui) => ui.notices?.(undefined).events ?? {}), presenters.types),
    sources: Object.assign({}, ...uis.map((ui) => ({ [ui.key]: ui.displayName() })), presenters.sources),
  };
}
