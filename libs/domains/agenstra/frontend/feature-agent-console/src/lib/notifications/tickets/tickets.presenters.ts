import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { AgenstraNotificationPresenters } from '../agenstra-notification.types';
import { toLink } from '../notification-links.utils';
import { workspaceSuffixOf } from '../notification-texts.utils';

export const ticketsPresenters = (): AgenstraNotificationPresenters => ({
  'ticket_automation_run.completed': {
    title: (event) => {
      switch (notificationParam(event, 'status')) {
        case 'succeeded':
          return $localize`:@@agenstraNotifications-automationSucceededTitle:Ticket automation succeeded`;
        case 'failed':
        case 'timed_out':
          return $localize`:@@agenstraNotifications-automationFailedTitle:Ticket automation failed`;
        case 'escalated':
          return $localize`:@@agenstraNotifications-automationEscalatedTitle:Ticket automation needs attention`;
        default:
          return $localize`:@@agenstraNotifications-automationEndedTitle:Ticket automation ended`;
      }
    },
    message: (event) =>
      $localize`:@@agenstraNotifications-automationMessage:An automation run on a ticket ended${workspaceSuffixOf(event)}:workspace: (${notificationParam(event, 'status')}:status:).`,
    link: (event) =>
      notificationParam(event, 'clientId')
        ? toLink(
            ['/tickets', notificationParam(event, 'clientId')],
            notificationParam(event, 'ticketId') ? { openTicketId: notificationParam(event, 'ticketId') } : undefined,
          )
        : toLink(['/tickets']),
  },
});
