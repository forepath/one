import type { EventEmail } from '@forepath/shared/backend/util-contributors';

/** A backup of a plan failed. Names and the reason only, never credentials, addresses or output of the server. */
export const BACKUP_FAILED_EMAIL: EventEmail = {
  template: 'backup-failed',
  routing: 'service',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "email.backupFailed.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>{{t "email.backupFailed.body" planName=planName serviceName=serviceName reason=reason}}</p>
<p>{{t "email.backupFailed.action"}}</p>
{{/email-layout}}
`,
  text: `{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{{t "email.backupFailed.body" planName=planName serviceName=serviceName reason=reason}}}

{{{t "email.backupFailed.action"}}}
`,
  messages: {
    en: {
      'email.backupFailed.subject': 'Backup failed: {serviceName}',
      'email.backupFailed.title': 'A backup needs your attention',
      'email.backupFailed.body': 'The backup "{planName}" of {serviceName} failed. {reason}',
      'email.backupFailed.action':
        'Open the Backups tab of the service to see the details. The next backup starts at its regular time; earlier backups are not affected.',
    },
    de: {
      'email.backupFailed.subject': 'Backup fehlgeschlagen: {serviceName}',
      'email.backupFailed.title': 'Ein Backup braucht Ihre Aufmerksamkeit',
      'email.backupFailed.body': 'das Backup „{planName}“ von {serviceName} ist fehlgeschlagen. {reason}',
      'email.backupFailed.action':
        'Im Tab Backups des Dienstes finden Sie die Einzelheiten. Das nächste Backup startet zur geplanten Zeit, frühere Backups sind nicht betroffen.',
    },
  },
};

/** A plan has no backup for longer than planned. */
export const BACKUP_OVERDUE_EMAIL: EventEmail = {
  template: 'backup-overdue',
  routing: 'service',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "email.backupOverdue.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>{{t "email.backupOverdue.body" planName=planName serviceName=serviceName}}</p>
<p>
  {{#if lastSuccessAt}}{{t "email.backupOverdue.last" lastSuccessAt=lastSuccessAt}}{{else}}{{t
  "email.backupOverdue.never"}}{{/if}}
</p>
<p>{{t "email.backupOverdue.action"}}</p>
{{/email-layout}}
`,
  text: `{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{{t "email.backupOverdue.body" planName=planName serviceName=serviceName}}}

{{#if lastSuccessAt}}{{{t "email.backupOverdue.last" lastSuccessAt=lastSuccessAt}}}{{else}}{{{t "email.backupOverdue.never"}}}{{/if}}

{{{t "email.backupOverdue.action"}}}
`,
  messages: {
    en: {
      'email.backupOverdue.subject': 'Backup overdue: {serviceName}',
      'email.backupOverdue.title': 'No recent backup',
      'email.backupOverdue.body': 'The backup "{planName}" of {serviceName} has not completed for longer than planned.',
      'email.backupOverdue.last': 'Last completed backup: {lastSuccessAt}',
      'email.backupOverdue.never': 'This plan has no completed backup yet.',
      'email.backupOverdue.action': 'Open the Backups tab of the service to check the plan and its target.',
    },
    de: {
      'email.backupOverdue.subject': 'Backup überfällig: {serviceName}',
      'email.backupOverdue.title': 'Kein aktuelles Backup',
      'email.backupOverdue.body':
        'das Backup „{planName}“ von {serviceName} wurde länger als geplant nicht abgeschlossen.',
      'email.backupOverdue.last': 'Letztes abgeschlossenes Backup: {lastSuccessAt}',
      'email.backupOverdue.never': 'Für diesen Plan gibt es noch kein abgeschlossenes Backup.',
      'email.backupOverdue.action': 'Prüfen Sie im Tab Backups des Dienstes den Plan und sein Ziel.',
    },
  },
};
