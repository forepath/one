import type { EventEmail } from '@forepath/shared/backend/util-contributors';

/** A peering with a network of somebody else was accepted. Both owners get it. */
export const INTERCONNECT_PEERING_ACCEPTED_EMAIL: EventEmail = {
  template: 'interconnect-peering-accepted',
  routing: 'service',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "email.interconnectPeeringAccepted.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>
  {{#if peerNetworkName}}{{t "email.interconnectPeeringAccepted.body" networkName=networkName
  peerNetworkName=peerNetworkName}}{{else}}{{t "email.interconnectPeeringAccepted.bodyPlain"
  networkName=networkName}}{{/if}}
</p>
<p>{{t "email.interconnectPeeringAccepted.action"}}</p>
{{/email-layout}}
`,
  text: `{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{#if peerNetworkName}}{{{t "email.interconnectPeeringAccepted.body" networkName=networkName peerNetworkName=peerNetworkName}}}{{else}}{{{t "email.interconnectPeeringAccepted.bodyPlain" networkName=networkName}}}{{/if}}

{{{t "email.interconnectPeeringAccepted.action"}}}
`,
  messages: {
    en: {
      'email.interconnectPeeringAccepted.subject': 'Network peering accepted: {networkName}',
      'email.interconnectPeeringAccepted.title': 'Network peering accepted',
      'email.interconnectPeeringAccepted.body':
        'The peering between your Interconnect network {networkName} and the network {peerNetworkName} was accepted.',
      'email.interconnectPeeringAccepted.bodyPlain':
        'A peering of your Interconnect network {networkName} was accepted.',
      'email.interconnectPeeringAccepted.action':
        'The gateways are connected automatically. Review the shared prefixes in the Networks area of the console.',
    },
    de: {
      'email.interconnectPeeringAccepted.subject': 'Netzwerk-Peering angenommen: {networkName}',
      'email.interconnectPeeringAccepted.title': 'Netzwerk-Peering angenommen',
      'email.interconnectPeeringAccepted.body':
        'das Peering zwischen Ihrem Interconnect-Netzwerk {networkName} und dem Netzwerk {peerNetworkName} wurde angenommen.',
      'email.interconnectPeeringAccepted.bodyPlain':
        'ein Peering Ihres Interconnect-Netzwerks {networkName} wurde angenommen.',
      'email.interconnectPeeringAccepted.action':
        'Die Gateways werden automatisch verbunden. Prüfen Sie die freigegebenen Präfixe im Bereich „Netzwerke“ der Konsole.',
    },
  },
};

/** A peering was revoked. The other side gets it, and both sides when an administrator did it. */
export const INTERCONNECT_PEERING_REVOKED_EMAIL: EventEmail = {
  template: 'interconnect-peering-revoked',
  routing: 'service',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "email.interconnectPeeringRevoked.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>
  {{#if peerNetworkName}}{{t "email.interconnectPeeringRevoked.body" networkName=networkName
  peerNetworkName=peerNetworkName}}{{else}}{{t "email.interconnectPeeringRevoked.bodyPlain"
  networkName=networkName}}{{/if}}
</p>
<p>{{t "email.interconnectPeeringRevoked.action"}}</p>
{{/email-layout}}
`,
  text: `{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{#if peerNetworkName}}{{{t "email.interconnectPeeringRevoked.body" networkName=networkName peerNetworkName=peerNetworkName}}}{{else}}{{{t "email.interconnectPeeringRevoked.bodyPlain" networkName=networkName}}}{{/if}}

{{{t "email.interconnectPeeringRevoked.action"}}}
`,
  messages: {
    en: {
      'email.interconnectPeeringRevoked.subject': 'Network peering revoked: {networkName}',
      'email.interconnectPeeringRevoked.title': 'Network peering revoked',
      'email.interconnectPeeringRevoked.body':
        'The peering between your Interconnect network {networkName} and the network {peerNetworkName} was revoked.',
      'email.interconnectPeeringRevoked.bodyPlain': 'A peering of your Interconnect network {networkName} was revoked.',
      'email.interconnectPeeringRevoked.action':
        'The link between the gateways was removed. Traffic between the two networks is no longer routed.',
    },
    de: {
      'email.interconnectPeeringRevoked.subject': 'Netzwerk-Peering widerrufen: {networkName}',
      'email.interconnectPeeringRevoked.title': 'Netzwerk-Peering widerrufen',
      'email.interconnectPeeringRevoked.body':
        'das Peering zwischen Ihrem Interconnect-Netzwerk {networkName} und dem Netzwerk {peerNetworkName} wurde widerrufen.',
      'email.interconnectPeeringRevoked.bodyPlain':
        'ein Peering Ihres Interconnect-Netzwerks {networkName} wurde widerrufen.',
      'email.interconnectPeeringRevoked.action':
        'Die Verbindung zwischen den Gateways wurde entfernt. Datenverkehr zwischen den beiden Netzwerken wird nicht mehr geroutet.',
    },
  },
};
