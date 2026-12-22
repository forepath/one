import type {
  BillingModuleNotice,
  BillingModuleNoticeResolution,
} from '../../../utils/billing-notification-sink.types';

/** State of a service the Update Manager notices compare (stored summary before / after a collect). */
export interface UpdateManagerNoticeState {
  securityCount: number;
  rebootRequired: boolean;
}

/**
 * Module notices on state transitions only (never on every collect): security updates became pending (none before,
 * or no summary yet) and a reboot became required.
 */
export function updateManagerStateNotices(
  previous: UpdateManagerNoticeState | null | undefined,
  next: UpdateManagerNoticeState,
): BillingModuleNotice[] {
  const notices: BillingModuleNotice[] = [];

  if (next.securityCount > 0 && !(previous && previous.securityCount > 0)) {
    notices.push({
      code: 'update_manager.security_updates_pending',
      severity: 'warning',
      params: { count: next.securityCount },
      defaultMessage: {
        en: `${next.securityCount} security updates are pending.`,
        de: `${next.securityCount} Sicherheitsupdates stehen aus.`,
      },
    });
  }

  if (next.rebootRequired && !previous?.rebootRequired) {
    notices.push({
      code: 'update_manager.reboot_required',
      severity: 'warning',
      defaultMessage: {
        en: 'The server needs a reboot to finish installing updates.',
        de: 'Der Server muss neu gestartet werden, um Updates abzuschließen.',
      },
    });
  }

  return notices;
}

/**
 * Resolutions of the state notices on transitions back to normal (with recovery notices): no security updates are
 * pending anymore, and no reboot is required anymore.
 */
export function updateManagerStateResolutions(
  previous: UpdateManagerNoticeState | null | undefined,
  next: UpdateManagerNoticeState,
): BillingModuleNoticeResolution[] {
  const resolutions: BillingModuleNoticeResolution[] = [];

  if (previous && previous.securityCount > 0 && next.securityCount === 0) {
    resolutions.push({
      code: 'update_manager.security_updates_pending',
      recovery: {
        defaultMessage: {
          en: 'No security updates are pending anymore.',
          de: 'Es stehen keine Sicherheitsupdates mehr aus.',
        },
      },
    });
  }

  if (previous?.rebootRequired && !next.rebootRequired) {
    resolutions.push({
      code: 'update_manager.reboot_required',
      recovery: {
        defaultMessage: {
          en: 'The server no longer needs a reboot.',
          de: 'Der Server muss nicht mehr neu gestartet werden.',
        },
      },
    });
  }

  return resolutions;
}
