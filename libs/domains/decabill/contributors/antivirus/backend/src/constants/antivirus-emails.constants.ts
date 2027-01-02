import type { EventEmail } from '@forepath/shared/backend/util-contributors';

/** Counts and the name of the service only, never paths of files or names of signatures. */
export const ANTIVIRUS_THREAT_EMAIL: EventEmail = {
  template: 'antivirus-threat-detected',
  routing: 'service',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "email.antivirusThreatDetected.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>
  {{#if subscriptionNumber}}{{t "email.antivirusThreatDetected.body" serviceName=serviceName threatCount=threatCount
  subscription=(t "email.common.subscriptionNameWithNumber" planName=planName
  subscriptionNumber=subscriptionNumber)}}{{else}}{{t "email.antivirusThreatDetected.body" serviceName=serviceName
  threatCount=threatCount subscription=(t "email.common.subscriptionName" planName=planName)}}{{/if}}
</p>
<p>{{t "email.antivirusThreatDetected.action"}}</p>
{{/email-layout}}
`,
  text: `{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{#if subscriptionNumber}}{{{t "email.antivirusThreatDetected.body" serviceName=serviceName threatCount=threatCount subscription=(t "email.common.subscriptionNameWithNumber" planName=planName subscriptionNumber=subscriptionNumber)}}}{{else}}{{{t "email.antivirusThreatDetected.body" serviceName=serviceName threatCount=threatCount subscription=(t "email.common.subscriptionName" planName=planName)}}}{{/if}}

{{{t "email.antivirusThreatDetected.action"}}}
`,
  messages: {
    en: {
      'email.antivirusThreatDetected.subject': 'Threats detected on {serviceName}',
      'email.antivirusThreatDetected.title': 'Threats detected',
      'email.antivirusThreatDetected.body':
        'The antivirus scan of {serviceName} ({subscription}) found {threatCount} infected file(s).',
      'email.antivirusThreatDetected.action':
        'Review the findings in the Antivirus tab of the service and quarantine or delete the files.',
    },
    de: {
      'email.antivirusThreatDetected.subject': 'Bedrohungen auf {serviceName} gefunden',
      'email.antivirusThreatDetected.title': 'Bedrohungen gefunden',
      'email.antivirusThreatDetected.body':
        'der Virenscan von {serviceName} ({subscription}) hat {threatCount} infizierte Datei(en) gefunden.',
      'email.antivirusThreatDetected.action':
        'Prüfen Sie die Funde im Tab „Antivirus“ des Dienstes und verschieben Sie die Dateien in die Quarantäne oder löschen Sie sie.',
    },
  },
};
