import {
  type ContributorNotices,
  notificationNumberParam,
  notificationParam,
} from '@forepath/shared/frontend/util-contributor-ui';

export const outputNotices = (): ContributorNotices => ({
  events: {
    'spool_job.failed': {
      title: $localize`:@@output-notices-spoolJobFailedTitle:Spooler job failed`,
      message: (event) =>
        $localize`:@@output-notices-spoolJobFailedMessage:A spooler job (${notificationParam(event, 'kind')}:kind:) failed after ${notificationNumberParam(event, 'attempts')}:attempts: attempts.`,
      link: () => ({ commands: ['/administration/spooler'] }),
    },
  },
});
