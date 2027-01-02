import type { EventEmail } from '@forepath/shared/backend/util-contributors';

/** Emails of these groups go elsewhere now. It always goes to fixed addresses, never to the new ones. */
export const ROUTING_NOTICE_EMAIL: EventEmail = {
  template: 'notification-routing-changed',
  routing: null,
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "email.notificationRoutingChanged.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>
  {{#if referenceValue}}{{t "email.notificationRoutingChanged.introReference" reference=referenceValue}}{{else}}{{t
  "email.notificationRoutingChanged.intro"}}{{/if}}
</p>
<ul>
  {{#each groups}}
  <li>{{this}}</li>
  {{/each}}
</ul>
<p>
  {{#if referenceValue}}{{t "email.notificationRoutingChanged.destinationReference"}}{{else}}{{t
  "email.notificationRoutingChanged.destinationProfile"}}{{/if}}
</p>
<p>{{t "email.notificationRoutingChanged.notYou"}}</p>
{{/email-layout}}
`,
  text: `{{{t "email.notificationRoutingChanged.title"}}}

{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{#if referenceValue}}{{{t "email.notificationRoutingChanged.introReference" reference=referenceValue}}}{{else}}{{{t "email.notificationRoutingChanged.intro"}}}{{/if}}
{{#each groups}}
- {{{this}}}
{{/each}}

{{#if referenceValue}}{{{t "email.notificationRoutingChanged.destinationReference"}}}{{else}}{{{t "email.notificationRoutingChanged.destinationProfile"}}}{{/if}}

{{{t "email.notificationRoutingChanged.notYou"}}}
`,
  messages: {
    en: {
      'email.notificationRoutingChanged.subject': 'Your notification routing was changed',
      'email.notificationRoutingChanged.title': 'Notification routing changed',
      'email.notificationRoutingChanged.intro':
        'The recipients of the following notifications of your customer account were changed:',
      'email.notificationRoutingChanged.introReference':
        'The recipients of the following notifications of your customer account were changed for documents with the reference "{reference}":',
      'email.notificationRoutingChanged.destinationReference':
        'From now on these emails go to the addresses set on this reference.',
      'email.notificationRoutingChanged.destinationProfile':
        'From now on these emails go to the addresses set under "Custom notification routing" in your customer profile.',
      'email.notificationRoutingChanged.notYou':
        'If you did not make or request this change, please contact support immediately.',
      'email.notificationRoutingChanged.group.invoicing': 'Invoices and credit notes',
      'email.notificationRoutingChanged.group.payments': 'Payments and dunning notices',
      'email.notificationRoutingChanged.group.sales': 'Offers and orders',
      'email.notificationRoutingChanged.group.contracts': 'Contracts',
      'email.notificationRoutingChanged.group.service': 'Service and technical notices',
      'email.notificationRoutingChanged.group.documents': 'Documents and signatures',
    },
    de: {
      'email.notificationRoutingChanged.subject': 'Ihre Benachrichtigungsweiterleitung wurde geändert',
      'email.notificationRoutingChanged.title': 'Benachrichtigungsweiterleitung geändert',
      'email.notificationRoutingChanged.intro':
        'die Empfänger der folgenden Benachrichtigungen Ihres Kundenkontos wurden geändert:',
      'email.notificationRoutingChanged.introReference':
        'die Empfänger der folgenden Benachrichtigungen Ihres Kundenkontos wurden für Dokumente mit der Referenz „{reference}“ geändert:',
      'email.notificationRoutingChanged.destinationReference':
        'Ab sofort gehen diese E-Mails an die Adressen, die bei dieser Referenz hinterlegt sind.',
      'email.notificationRoutingChanged.destinationProfile':
        'Ab sofort gehen diese E-Mails an die Adressen, die in Ihrem Kundenprofil unter „Individuelle Benachrichtigungsweiterleitung“ hinterlegt sind.',
      'email.notificationRoutingChanged.notYou':
        'Falls Sie diese Änderung weder vorgenommen noch veranlasst haben, wenden Sie sich bitte umgehend an unseren Support.',
      'email.notificationRoutingChanged.group.invoicing': 'Rechnungen und Rechnungskorrekturen',
      'email.notificationRoutingChanged.group.payments': 'Zahlungen und Mahnungen',
      'email.notificationRoutingChanged.group.sales': 'Angebote und Bestellungen',
      'email.notificationRoutingChanged.group.contracts': 'Verträge',
      'email.notificationRoutingChanged.group.service': 'Service- und technische Hinweise',
      'email.notificationRoutingChanged.group.documents': 'Dokumente und Signaturen',
    },
  },
};
