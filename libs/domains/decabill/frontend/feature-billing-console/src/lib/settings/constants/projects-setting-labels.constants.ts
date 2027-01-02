import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const PROJECTS_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  DECABILL_TICKET_ATTACHMENT_MAX_BYTES: {
    title: $localize`:@@featureBillingSettings-title-DECABILL_TICKET_ATTACHMENT_MAX_BYTES:Ticket attachment limit (bytes)`,
    description: $localize`:@@featureBillingSettings-description-DECABILL_TICKET_ATTACHMENT_MAX_BYTES:Largest file accepted as a ticket attachment.`,
  },
};
