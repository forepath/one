import type { EventEmail } from '@forepath/shared/backend/util-contributors';

/** An unused domain will be removed. Zones in accounts of customers have other texts, because nothing is deleted there. */
export const DNS_DOMAIN_EXPIRING_EMAIL: EventEmail = {
  template: 'dns-domain-expiring',
  routing: 'service',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "email.dnsDomainExpiring.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>
  {{#if inOwnAccount}}{{t "email.dnsDomainExpiring.bodyOwnAccount" domain=domain removalAt=removalAt}}{{else}}{{t
  "email.dnsDomainExpiring.body" domain=domain removalAt=removalAt}}{{/if}}
</p>
<p>{{t "email.dnsDomainExpiring.action"}}</p>
{{/email-layout}}
`,
  text: `{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{#if inOwnAccount}}{{{t "email.dnsDomainExpiring.bodyOwnAccount" domain=domain removalAt=removalAt}}}{{else}}{{{t "email.dnsDomainExpiring.body" domain=domain removalAt=removalAt}}}{{/if}}

{{{t "email.dnsDomainExpiring.action"}}}
`,
  messages: {
    en: {
      'email.dnsDomainExpiring.subject': 'Your domain {domain} will be removed',
      'email.dnsDomainExpiring.title': 'Domain not in use',
      'email.dnsDomainExpiring.body':
        'You added the domain {domain}, but it does not use our nameservers yet and is not assigned to a service. It will be removed on {removalAt}, together with the DNS records you prepared.',
      'email.dnsDomainExpiring.bodyOwnAccount':
        'You connected the domain {domain} from your own DNS account, but it is not active there yet and is not assigned to a service. It will be disconnected on {removalAt}. The domain and its DNS records in your account stay as they are.',
      'email.dnsDomainExpiring.action':
        'To keep it, set the nameservers shown under Domains at your registrar, or assign the domain to a service.',
    },
    de: {
      'email.dnsDomainExpiring.subject': 'Ihre Domain {domain} wird entfernt',
      'email.dnsDomainExpiring.title': 'Domain nicht in Verwendung',
      'email.dnsDomainExpiring.body':
        'Sie haben die Domain {domain} hinzugefügt, sie verwendet aber noch nicht unsere Nameserver und ist keinem Dienst zugeordnet. Am {removalAt} wird sie zusammen mit den vorbereiteten DNS-Einträgen entfernt.',
      'email.dnsDomainExpiring.bodyOwnAccount':
        'Sie haben die Domain {domain} aus Ihrem eigenen DNS-Konto verbunden, sie ist dort aber noch nicht aktiv und keinem Dienst zugeordnet. Am {removalAt} wird sie getrennt. Die Domain und ihre DNS-Einträge in Ihrem Konto bleiben unverändert.',
      'email.dnsDomainExpiring.action':
        'Um sie zu behalten, tragen Sie bei Ihrem Registrar die unter Domains angezeigten Nameserver ein oder ordnen Sie die Domain einem Dienst zu.',
    },
  },
};

/** An unused domain was removed. */
export const DNS_DOMAIN_EXPIRED_EMAIL: EventEmail = {
  template: 'dns-domain-expired',
  routing: 'service',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "email.dnsDomainExpired.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>
  {{#if inOwnAccount}}{{t "email.dnsDomainExpired.bodyOwnAccount" domain=domain}}{{else}}{{t
  "email.dnsDomainExpired.body" domain=domain}}{{/if}}
</p>
<p>{{t "email.dnsDomainExpired.action"}}</p>
{{/email-layout}}
`,
  text: `{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{#if inOwnAccount}}{{{t "email.dnsDomainExpired.bodyOwnAccount" domain=domain}}}{{else}}{{{t "email.dnsDomainExpired.body" domain=domain}}}{{/if}}

{{{t "email.dnsDomainExpired.action"}}}
`,
  messages: {
    en: {
      'email.dnsDomainExpired.subject': 'Your domain {domain} was removed',
      'email.dnsDomainExpired.title': 'Domain removed',
      'email.dnsDomainExpired.body':
        'The domain {domain} never used our nameservers and was not assigned to a service, so we removed it together with its DNS records here. Your registration at the registrar is not affected.',
      'email.dnsDomainExpired.bodyOwnAccount':
        'The domain {domain} was never active in your own DNS account and was not assigned to a service, so we disconnected it. The domain and its DNS records in your account were not changed.',
      'email.dnsDomainExpired.action': 'You can add the domain again under Domains at any time.',
    },
    de: {
      'email.dnsDomainExpired.subject': 'Ihre Domain {domain} wurde entfernt',
      'email.dnsDomainExpired.title': 'Domain entfernt',
      'email.dnsDomainExpired.body':
        'Die Domain {domain} hat nie unsere Nameserver verwendet und war keinem Dienst zugeordnet. Wir haben sie daher hier zusammen mit ihren DNS-Einträgen entfernt. Ihre Registrierung beim Registrar ist davon nicht betroffen.',
      'email.dnsDomainExpired.bodyOwnAccount':
        'Die Domain {domain} war in Ihrem eigenen DNS-Konto nie aktiv und keinem Dienst zugeordnet. Wir haben sie daher getrennt. Die Domain und ihre DNS-Einträge in Ihrem Konto wurden nicht verändert.',
      'email.dnsDomainExpired.action': 'Sie können die Domain unter Domains jederzeit wieder hinzufügen.',
    },
  },
};

/** Records of an ended service could not be removed from the domain. */
export const DNS_RECORDS_LEFT_EMAIL: EventEmail = {
  template: 'dns-records-left',
  routing: 'service',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "email.dnsRecordsLeft.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>{{t "email.dnsRecordsLeft.body" domain=domain records=records}}</p>
<p>{{t "email.dnsRecordsLeft.action"}}</p>
{{/email-layout}}
`,
  text: `{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{{t "email.dnsRecordsLeft.body" domain=domain records=records}}}

{{{t "email.dnsRecordsLeft.action"}}}
`,
  messages: {
    en: {
      'email.dnsRecordsLeft.subject': 'DNS records left in {domain}',
      'email.dnsRecordsLeft.title': 'Please remove DNS records',
      'email.dnsRecordsLeft.body':
        'A service that used your domain {domain} has ended, but we could not remove its DNS records: {records}. They still point to a server address that may be given to someone else.',
      'email.dnsRecordsLeft.action': 'Please delete these records at your DNS provider if you no longer need them.',
    },
    de: {
      'email.dnsRecordsLeft.subject': 'Verbliebene DNS-Einträge in {domain}',
      'email.dnsRecordsLeft.title': 'Bitte DNS-Einträge entfernen',
      'email.dnsRecordsLeft.body':
        'ein Dienst, der Ihre Domain {domain} verwendet hat, wurde beendet. Seine DNS-Einträge konnten wir nicht entfernen: {records}. Sie zeigen weiterhin auf eine Serveradresse, die neu vergeben werden kann.',
      'email.dnsRecordsLeft.action':
        'Bitte löschen Sie diese Einträge bei Ihrem DNS-Anbieter, wenn Sie sie nicht mehr benötigen.',
    },
  },
};
