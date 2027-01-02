import type { DecabillNotificationContext } from '@forepath/decabill/frontend/util-contributor-host';
import {
  type ContributorNotices,
  notificationNumberParam,
  type NotificationPresenter,
} from '@forepath/shared/frontend/util-contributor-ui';

import { ANTIVIRUS_TAB_ID } from '../constants/antivirus.constants';

/** Words of scan results, threats and the state of the scanner. */
export function antivirusNotices(context: DecabillNotificationContext): ContributorNotices {
  const tab: NotificationPresenter['link'] = (event) => context.serviceLink(event, ANTIVIRUS_TAB_ID);

  return {
    events: {
      'antivirus_threat.detected': {
        title: $localize`:@@antivirus-noticeThreatTitle:Threat detected`,
        message: (event) =>
          $localize`:@@antivirus-noticeThreatMessage:The antivirus scan found ${notificationNumberParam(event, 'infectedFiles')}:count: infected files.`,
        link: tab,
      },
      'antivirus_scan.completed': {
        title: $localize`:@@antivirus-noticeScanCompletedTitle:Scan completed`,
        message: (event) =>
          $localize`:@@antivirus-noticeScanCompletedMessage:The antivirus scan checked ${notificationNumberParam(event, 'scannedFiles')}:count: files.`,
        link: tab,
      },
      'antivirus_scan.failed': {
        title: $localize`:@@antivirus-noticeScanFailedTitle:Scan failed`,
        message: $localize`:@@antivirus-noticeScanFailedMessage:An antivirus scan could not be completed.`,
        link: tab,
      },
    },
    codes: {
      'antivirus.daemon_inactive': {
        title: $localize`:@@antivirus-noticeDaemonInactiveTitle:Virus scanner stopped`,
        message: $localize`:@@antivirus-noticeDaemonInactiveMessage:The resident virus scanner (clamd) is no longer running.`,
        link: tab,
      },
      'antivirus.signatures_outdated': {
        title: $localize`:@@antivirus-noticeSignaturesOutdatedTitle:Virus signatures outdated`,
        message: $localize`:@@antivirus-noticeSignaturesOutdatedMessage:The virus signatures are older than three days.`,
        link: tab,
      },
      // Recovery notices (the condition of an earlier notice is over).
      'antivirus.daemon_inactive.resolved': {
        title: $localize`:@@antivirus-noticeDaemonResolvedTitle:Virus scanner running again`,
        message: $localize`:@@antivirus-noticeDaemonResolvedMessage:The resident virus scanner (clamd) is running again.`,
        link: tab,
      },
      'antivirus.signatures_outdated.resolved': {
        title: $localize`:@@antivirus-noticeSignaturesResolvedTitle:Virus signatures up to date`,
        message: $localize`:@@antivirus-noticeSignaturesResolvedMessage:The virus signatures are up to date again.`,
        link: tab,
      },
      'antivirus.threats.resolved': {
        title: $localize`:@@antivirus-noticeThreatsResolvedTitle:Threats handled`,
        message: $localize`:@@antivirus-noticeThreatsResolvedMessage:No open threats remain on this server.`,
        link: tab,
      },
    },
  };
}
