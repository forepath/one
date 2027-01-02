import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function graphsEventTexts(): WebhookEventTexts {
  return {
    'graph.build_failed': {
      label: $localize`:@@webhookEvent-graph-build_failed-label:Workspace graph build failed`,
      description: $localize`:@@webhookEvent-graph-build_failed-description:The graph of a workspace could not be built; the previous graph stays available.`,
    },
  };
}
