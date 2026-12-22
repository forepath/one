import { notificationNumberParam } from '@forepath/shared/frontend/feature-notification-center';

import type {
  DecabillNotificationContext,
  DecabillNotificationPresenters,
} from '../../notifications/decabill-notification.types';

import { ANTIVIRUS_TAB_ID } from './antivirus.constants';

/** Live notifications of the Antivirus add-on (scan results, threats). */
export function antivirusNotificationPresenters(context: DecabillNotificationContext): DecabillNotificationPresenters {
  const tab = (event: Parameters<DecabillNotificationContext['serviceLink']>[0]) =>
    context.serviceLink(event, ANTIVIRUS_TAB_ID);

  return {
    'antivirus_threat.detected': {
      title: $localize`:@@decabillNotifications-antivirusThreatTitle:Threat detected`,
      message: (event) =>
        $localize`:@@decabillNotifications-antivirusThreatMessage:The antivirus scan found ${notificationNumberParam(event, 'infectedFiles')}:count: infected files.`,
      link: tab,
    },
    'antivirus_scan.completed': {
      title: $localize`:@@decabillNotifications-antivirusScanCompletedTitle:Scan completed`,
      message: (event) =>
        $localize`:@@decabillNotifications-antivirusScanCompletedMessage:The antivirus scan checked ${notificationNumberParam(event, 'scannedFiles')}:count: files.`,
      link: tab,
    },
    'antivirus_scan.failed': {
      title: $localize`:@@decabillNotifications-antivirusScanFailedTitle:Scan failed`,
      message: $localize`:@@decabillNotifications-antivirusScanFailedMessage:An antivirus scan could not be completed.`,
      link: tab,
    },
  };
}

/** Module notices of the Antivirus add-on (`addon.notice`). */
export function antivirusNoticePresenters(context: DecabillNotificationContext): DecabillNotificationPresenters {
  const tab = (event: Parameters<DecabillNotificationContext['serviceLink']>[0]) =>
    context.serviceLink(event, ANTIVIRUS_TAB_ID);

  return {
    'antivirus.daemon_inactive': {
      title: $localize`:@@decabillNotifications-antivirusDaemonInactiveTitle:Virus scanner stopped`,
      message: $localize`:@@decabillNotifications-antivirusDaemonInactiveMessage:The resident virus scanner (clamd) is no longer running.`,
      link: tab,
    },
    'antivirus.signatures_outdated': {
      title: $localize`:@@decabillNotifications-antivirusSignaturesOutdatedTitle:Virus signatures outdated`,
      message: $localize`:@@decabillNotifications-antivirusSignaturesOutdatedMessage:The virus signatures are older than three days.`,
      link: tab,
    },
    // Recovery notices (the condition of an earlier notice is over).
    'antivirus.daemon_inactive.resolved': {
      title: $localize`:@@decabillNotifications-antivirusDaemonResolvedTitle:Virus scanner running again`,
      message: $localize`:@@decabillNotifications-antivirusDaemonResolvedMessage:The resident virus scanner (clamd) is running again.`,
      link: tab,
    },
    'antivirus.signatures_outdated.resolved': {
      title: $localize`:@@decabillNotifications-antivirusSignaturesResolvedTitle:Virus signatures up to date`,
      message: $localize`:@@decabillNotifications-antivirusSignaturesResolvedMessage:The virus signatures are up to date again.`,
      link: tab,
    },
    'antivirus.threats.resolved': {
      title: $localize`:@@decabillNotifications-antivirusThreatsResolvedTitle:Threats handled`,
      message: $localize`:@@decabillNotifications-antivirusThreatsResolvedMessage:No open threats remain on this server.`,
      link: tab,
    },
  };
}

export function antivirusNotificationSources(): Record<string, string> {
  return { antivirus: $localize`:@@decabillNotifications-sourceAntivirus:Antivirus` };
}
