import type { DnsLabelMode } from '@forepath/decabill/frontend/data-access-billing-console';

/** How customers get a subdomain of an offered zone (DNS zones page and plan settings). */
export const DNS_LABEL_MODE_OPTIONS: readonly DnsLabelMode[] = ['generated', 'custom', 'custom_or_generated'];

export function dnsLabelModeLabels(): Record<DnsLabelMode, string> {
  return {
    generated: $localize`:@@featureDnsZones-labelGenerated:Generated`,
    custom: $localize`:@@featureDnsZones-labelCustom:Chosen by customer`,
    custom_or_generated: $localize`:@@featureDnsZones-labelEither:Chosen or generated`,
  };
}
