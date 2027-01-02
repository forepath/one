import type { DomainConfirmation } from '../types/domain-manager.types';
import type { DomainUpdate } from '../types/domain-requests.types';

export const DOMAIN_RENEW_LABEL = $localize`:@@domain-manager-renewNow:Renew now`;

/** Words of the question before something that cannot be undone. */
export function domainConfirmationTexts(
  confirmation: DomainConfirmation,
  name: string,
): { title: string; message: string; confirm: string } {
  switch (confirmation) {
    case 'zone':
      return {
        title: $localize`:@@domain-manager-useZone:Use the DNS zone here`,
        message: $localize`:@@domain-manager-useZoneMessage:Switch ${name}:domain: to our nameservers? From then on only the records of the DNS zone here count. Add the records you need (website, email) before you switch.`,
        confirm: $localize`:@@domain-manager-useZoneConfirm:Switch`,
      };
    case 'dnssecOff':
      return {
        title: $localize`:@@domain-manager-dnssecOff:Switch DNSSEC off`,
        message: $localize`:@@domain-manager-dnssecOffMessage:Remove the DNSSEC keys of ${name}:domain: at the registry? The domain keeps working, but answers can no longer be verified.`,
        confirm: $localize`:@@domain-manager-dnssecOffConfirm:Switch off`,
      };
    default:
      return {
        title: DOMAIN_RENEW_LABEL,
        message: $localize`:@@domain-manager-renewMessage:Renew ${name}:domain: by one year now? The renewal cannot be undone. It is part of your next billing period and costs nothing extra.`,
        confirm: $localize`:@@domain-manager-renewConfirm:Renew`,
      };
  }
}

/** What is said after a change. */
export function domainUpdateNotice(update: DomainUpdate): string {
  switch (update.kind) {
    case 'refresh':
      return $localize`:@@domain-manager-refreshed:Domain checked.`;
    case 'renew':
      return $localize`:@@domain-manager-renewed:Domain renewed.`;
    case 'retry':
      return $localize`:@@domain-manager-retried:The order is sent again.`;
    case 'setDnssec':
      return update.input.enabled
        ? $localize`:@@domain-manager-dnssecOn:DNSSEC is on.`
        : $localize`:@@domain-manager-changed:Domain changed.`;
    default:
      return $localize`:@@domain-manager-changed:Domain changed.`;
  }
}
