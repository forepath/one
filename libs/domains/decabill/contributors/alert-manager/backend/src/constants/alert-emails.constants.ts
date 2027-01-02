import type { EventEmail } from '@forepath/shared/backend/util-contributors';

/** Goes to exactly the address of a channel: the channels are the routing of alerts. */
export const ALERT_MESSAGE_EMAIL: EventEmail = {
  template: 'alert-message',
  routing: 'address',
  html: `{{#> email-layout}}
<h1 class="email-title">{{title}}</h1>
{{#if isTest}}
<p>{{t "email.alertMessage.test"}}</p>
{{else}} {{#each facts}}
<p><strong>{{label}}:</strong> {{value}}</p>
{{/each}} {{#if isResolved}}
<p>{{t "email.alertMessage.resolved"}}</p>
{{else}}
<p>{{t "email.alertMessage.action"}}</p>
{{/if}} {{/if}}
<p class="muted">{{t "email.alertMessage.hint"}}</p>
{{/email-layout}}
`,
  text: `{{{title}}}

{{#if isTest}}
{{{t "email.alertMessage.test"}}}
{{else}}
{{#each facts}}
{{{label}}}: {{{value}}}
{{/each}}

{{#if isResolved}}
{{{t "email.alertMessage.resolved"}}}
{{else}}
{{{t "email.alertMessage.action"}}}
{{/if}}
{{/if}}

{{{t "email.alertMessage.hint"}}}
`,
  messages: {
    en: {
      'email.alertMessage.subject': '{title}',
      'email.alertMessage.test': 'This is a test. Alerts of your services arrive at this address.',
      'email.alertMessage.resolved': 'The value is back to normal. There is nothing left to do.',
      'email.alertMessage.action': 'Open the Alerts tab of the service to see the details.',
      'email.alertMessage.hint': 'You receive this email because this address is an alert channel of your account.',
    },
    de: {
      'email.alertMessage.subject': '{title}',
      'email.alertMessage.test': 'Dies ist ein Test. Alarme Ihrer Dienste kommen an dieser Adresse an.',
      'email.alertMessage.resolved': 'Der Wert ist wieder normal. Es ist nichts weiter zu tun.',
      'email.alertMessage.action': 'Im Tab Alarme des Dienstes finden Sie die Einzelheiten.',
      'email.alertMessage.hint': 'Sie erhalten diese E-Mail, weil diese Adresse ein Alarmkanal Ihres Kontos ist.',
    },
  },
};

/** Proves that the address of a channel belongs to the customer. */
export const ALERT_CHANNEL_CODE_EMAIL: EventEmail = {
  template: 'alert-channel-code',
  routing: 'address',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "email.alertChannelCode.title"}}</h1>
<p>{{t "email.alertChannelCode.intro"}}</p>
<p><span class="code-box">{{code}}</span></p>
<p class="muted">{{t "email.alertChannelCode.hint" minutes=minutes}}</p>
{{/email-layout}}
`,
  text: `{{{t "email.alertChannelCode.title"}}}

{{{t "email.alertChannelCode.intro"}}}

{{code}}

{{{t "email.alertChannelCode.hint" minutes=minutes}}}
`,
  messages: {
    en: {
      'email.alertChannelCode.subject': 'Confirm this address for alerts',
      'email.alertChannelCode.title': 'Confirm this address',
      'email.alertChannelCode.intro': 'Enter this code in the console, so that alerts can be sent to this address:',
      'email.alertChannelCode.hint':
        'The code is valid for {minutes} minutes. If you did not request it, you can ignore this email.',
    },
    de: {
      'email.alertChannelCode.subject': 'Bestätigen Sie diese Adresse für Alarme',
      'email.alertChannelCode.title': 'Adresse bestätigen',
      'email.alertChannelCode.intro':
        'Geben Sie diesen Code in der Konsole ein, damit Alarme an diese Adresse gesendet werden können:',
      'email.alertChannelCode.hint':
        'Der Code ist {minutes} Minuten gültig. Wenn Sie ihn nicht angefordert haben, können Sie diese E-Mail ignorieren.',
    },
  },
};
