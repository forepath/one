import type {
  BillingModuleNotice,
  BillingModuleNoticeResolution,
} from '../../../utils/billing-notification-sink.types';

/** Signatures older than this count as outdated (same as the console's Antivirus tab). */
export const ANTIVIRUS_SIGNATURES_OUTDATED_MS = 3 * 86_400_000;

/** State of a service the Antivirus notices compare (stored summary before / after a collect). */
export interface AntivirusNoticeState {
  installed: boolean;
  daemonActive: boolean;
  signaturesUpdatedAt: Date | null;
  /** When this state was collected (signature age reference). */
  collectedAt: Date;
  /** The host ran in daemon mode (unknown: assumed). */
  daemonExpected?: boolean;
}

export function antivirusSignaturesOutdated(state: AntivirusNoticeState): boolean {
  if (!state.installed || !state.signaturesUpdatedAt) {
    return false;
  }

  const updatedAt = new Date(state.signaturesUpdatedAt).getTime();

  return Number.isFinite(updatedAt) && state.collectedAt.getTime() - updatedAt > ANTIVIRUS_SIGNATURES_OUTDATED_MS;
}

/**
 * Module notices on state transitions only (never on every collect): the resident scanner stopped although the host
 * runs in daemon mode (it was active before), and the signatures became outdated.
 */
export function antivirusStateNotices(
  previous: AntivirusNoticeState | null | undefined,
  next: AntivirusNoticeState,
  options: { daemonExpected: boolean },
): BillingModuleNotice[] {
  const notices: BillingModuleNotice[] = [];

  if (next.installed && options.daemonExpected && !next.daemonActive && previous?.daemonActive === true) {
    notices.push({
      code: 'antivirus.daemon_inactive',
      severity: 'danger',
      defaultMessage: {
        en: 'The resident virus scanner (clamd) is no longer running.',
        de: 'Der residente Virenscanner (clamd) läuft nicht mehr.',
      },
    });
  }

  if (antivirusSignaturesOutdated(next) && !(previous && antivirusSignaturesOutdated(previous))) {
    notices.push({
      code: 'antivirus.signatures_outdated',
      severity: 'warning',
      defaultMessage: {
        en: 'The virus signatures are older than three days.',
        de: 'Die Virensignaturen sind älter als drei Tage.',
      },
    });
  }

  return notices;
}

/** Recovery notice of the Antivirus threat condition (no open findings remain on the server). */
export const ANTIVIRUS_THREATS_RESOLVED_CODE = 'antivirus.threats.resolved';
export const ANTIVIRUS_THREATS_RECOVERY: NonNullable<BillingModuleNoticeResolution['recovery']> = {
  defaultMessage: {
    en: 'No open threats remain on this server.',
    de: 'Auf diesem Server sind keine offenen Bedrohungen mehr vorhanden.',
  },
};

function daemonDown(state: AntivirusNoticeState, daemonExpected: boolean): boolean {
  return state.installed && daemonExpected && !state.daemonActive;
}

/**
 * Resolutions of the state notices on transitions back to normal: the resident scanner runs again (recovery notice), or
 * it is no longer expected / Antivirus was removed (silent), and the signatures are fresh again (recovery notice; silent
 * when Antivirus was removed). Resolving a condition without an open notice is a no-op.
 */
export function antivirusStateResolutions(
  previous: AntivirusNoticeState | null | undefined,
  next: AntivirusNoticeState,
  options: { daemonExpected: boolean },
): BillingModuleNoticeResolution[] {
  const resolutions: BillingModuleNoticeResolution[] = [];

  if (!previous) {
    return resolutions;
  }

  if (daemonDown(previous, previous.daemonExpected ?? true) && !daemonDown(next, options.daemonExpected)) {
    resolutions.push({
      code: 'antivirus.daemon_inactive',
      ...(next.installed && next.daemonActive
        ? {
            recovery: {
              defaultMessage: {
                en: 'The resident virus scanner (clamd) is running again.',
                de: 'Der residente Virenscanner (clamd) läuft wieder.',
              },
            },
          }
        : {}),
    });
  }

  if (antivirusSignaturesOutdated(previous) && !antivirusSignaturesOutdated(next)) {
    resolutions.push({
      code: 'antivirus.signatures_outdated',
      ...(next.installed && next.signaturesUpdatedAt
        ? {
            recovery: {
              defaultMessage: {
                en: 'The virus signatures are up to date again.',
                de: 'Die Virensignaturen sind wieder aktuell.',
              },
            },
          }
        : {}),
    });
  }

  return resolutions;
}
