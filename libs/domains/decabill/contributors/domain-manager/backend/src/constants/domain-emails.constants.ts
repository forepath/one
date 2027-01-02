import { createDomainEmail } from '../utils/domain-emails.utils';

/** The domain is registered, transferred or connected. */
export const DOMAIN_ACTIVATED_EMAIL = createDomainEmail('domain-activated', {
  en: {
    subject: 'Domain active: {domainName}',
    title: 'Your domain is active',
    body: 'Your domain {domainName} is active now.',
    action: 'Contacts, nameservers and other settings are on the Domain tab of the service.',
  },
  de: {
    subject: 'Domain aktiv: {domainName}',
    title: 'Ihre Domain ist aktiv',
    body: 'Ihre Domain {domainName} ist jetzt aktiv.',
    action: 'Kontakte, Nameserver und weitere Einstellungen finden Sie im Tab Domain des Dienstes.',
  },
});

/** The registrar refused the order. */
export const DOMAIN_FAILED_EMAIL = createDomainEmail('domain-failed', {
  en: {
    subject: 'Domain order not completed: {domainName}',
    title: 'The registrar refused your order',
    body: 'The order of the domain {domainName} was refused by the registrar.',
    action: 'Open the domain in the console to correct the details and try again, or withdraw the order there.',
  },
  de: {
    subject: 'Domainbestellung nicht abgeschlossen: {domainName}',
    title: 'Der Registrar hat Ihre Bestellung abgelehnt',
    body: 'Die Bestellung der Domain {domainName} wurde vom Registrar abgelehnt.',
    action:
      'Öffnen Sie die Domain in der Konsole, um die Angaben zu korrigieren und es erneut zu versuchen, oder widerrufen Sie die Bestellung dort.',
  },
});

/** The registrar did not renew the domain. */
export const DOMAIN_RENEWAL_FAILED_EMAIL = createDomainEmail('domain-renewal-failed', {
  en: {
    subject: 'Domain could not be renewed: {domainName}',
    title: 'The renewal of your domain failed',
    body: 'The domain {domainName} could not be renewed yet.',
    action: 'We keep trying. If the domain is in your own registrar account, check its balance and credentials.',
  },
  de: {
    subject: 'Domain konnte nicht verlängert werden: {domainName}',
    title: 'Die Verlängerung Ihrer Domain ist fehlgeschlagen',
    body: 'Die Domain {domainName} konnte noch nicht verlängert werden.',
    action:
      'Wir versuchen es weiter. Liegt die Domain in Ihrem eigenen Registrar-Konto, prüfen Sie dort Guthaben und Zugangsdaten.',
  },
});

/** The domain expires soon, because its contract ends or is suspended. */
export const DOMAIN_EXPIRING_EMAIL = createDomainEmail('domain-expiring', {
  en: {
    subject: 'Domain expires soon: {domainName}',
    title: 'Your domain will not be renewed',
    body: 'The domain {domainName} is not renewed, because the subscription was cancelled or is suspended.',
    action: 'To keep the domain, resume the subscription or settle open invoices before it expires.',
  },
  de: {
    subject: 'Domain läuft bald ab: {domainName}',
    title: 'Ihre Domain wird nicht verlängert',
    body: 'Die Domain {domainName} wird nicht verlängert, weil das Abonnement gekündigt oder gesperrt ist.',
    action:
      'Um die Domain zu behalten, setzen Sie das Abonnement vor dem Ablauf fort oder begleichen Sie offene Rechnungen.',
  },
});

/** The domain has expired. */
export const DOMAIN_EXPIRED_EMAIL = createDomainEmail('domain-expired', {
  en: {
    subject: 'Domain expired: {domainName}',
    title: 'Your domain has expired',
    body: 'The domain {domainName} has expired.',
    action: 'Websites and email addresses of the domain may stop working. Contact us if you still need it.',
  },
  de: {
    subject: 'Domain abgelaufen: {domainName}',
    title: 'Ihre Domain ist abgelaufen',
    body: 'Die Domain {domainName} ist abgelaufen.',
    action:
      'Websites und E-Mail-Adressen der Domain funktionieren möglicherweise nicht mehr. Kontaktieren Sie uns, wenn Sie sie noch brauchen.',
  },
});

/** The owner has to confirm the email address. */
export const DOMAIN_VERIFICATION_REQUIRED_EMAIL = createDomainEmail('domain-verification-required', {
  en: {
    subject: 'Please confirm the owner of {domainName}',
    title: 'The owner has to confirm the email address',
    body: 'The owner of the domain {domainName} has to confirm the email address.',
    action:
      'The registrar sent a separate message to the owner. Without the confirmation the registry may switch the domain off.',
  },
  de: {
    subject: 'Bitte Inhaber von {domainName} bestätigen',
    title: 'Der Inhaber muss die E-Mail-Adresse bestätigen',
    body: 'Der Inhaber der Domain {domainName} muss die E-Mail-Adresse bestätigen.',
    action:
      'Der Registrar hat dem Inhaber eine eigene Nachricht geschickt. Ohne Bestätigung kann die Registry die Domain abschalten.',
  },
});

/** Somebody moves the domain to another registrar. */
export const DOMAIN_TRANSFER_OUT_EMAIL = createDomainEmail('domain-transfer-out', {
  en: {
    subject: 'Domain is being transferred: {domainName}',
    title: 'Your domain is moving to another registrar',
    body: 'A transfer of the domain {domainName} to another registrar was started.',
    action: 'If you did not start it, contact us right away.',
  },
  de: {
    subject: 'Domain wird übertragen: {domainName}',
    title: 'Ihre Domain zieht zu einem anderen Registrar um',
    body: 'Für die Domain {domainName} wurde ein Transfer zu einem anderen Registrar gestartet.',
    action: 'Wenn Sie ihn nicht veranlasst haben, kontaktieren Sie uns bitte umgehend.',
  },
});

/** The domain is not managed here anymore. */
export const DOMAIN_ENDED_EMAIL = createDomainEmail('domain-ended', {
  en: {
    subject: 'Domain no longer managed here: {domainName}',
    title: 'We no longer manage your domain',
    body: 'The domain {domainName} is no longer managed by us.',
    action:
      'If it is in your own registrar account, it stays there. It is no longer renewed automatically: renew it there in time.',
  },
  de: {
    subject: 'Domain nicht mehr bei uns verwaltet: {domainName}',
    title: 'Wir verwalten Ihre Domain nicht mehr',
    body: 'Die Domain {domainName} wird nicht mehr von uns verwaltet.',
    action:
      'Liegt sie in Ihrem eigenen Registrar-Konto, bleibt sie dort. Sie wird nicht mehr automatisch verlängert: Verlängern Sie sie dort rechtzeitig.',
  },
});
