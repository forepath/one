import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function antivirusEventTexts(): WebhookEventTexts {
  return {
    'antivirus_scan.completed': {
      label: $localize`:@@webhookEvent-antivirus_scan-completed-label:Antivirus scan completed`,
      description: $localize`:@@webhookEvent-antivirus_scan-completed-description:An antivirus scan of a service finished.`,
    },
    'antivirus_scan.failed': {
      label: $localize`:@@webhookEvent-antivirus_scan-failed-label:Antivirus scan failed`,
      description: $localize`:@@webhookEvent-antivirus_scan-failed-description:An antivirus scan of a service could not be completed.`,
    },
    'antivirus_threat.detected': {
      label: $localize`:@@webhookEvent-antivirus_threat-detected-label:Threats detected`,
      description: $localize`:@@webhookEvent-antivirus_threat-detected-description:An antivirus scan found infected files on a service.`,
    },
  };
}
