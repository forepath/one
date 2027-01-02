import { type BillingModuleNoticeResolution } from '@forepath/decabill/backend/util-contributor-host';

/** Signatures older than this count as outdated (same as the console's Antivirus tab). */
export const ANTIVIRUS_SIGNATURES_OUTDATED_MS = 3 * 86_400_000;

/** Recovery notice of the Antivirus threat condition (no open findings remain on the server). */
export const ANTIVIRUS_THREATS_RESOLVED_CODE = 'antivirus.threats.resolved';

export const ANTIVIRUS_THREATS_RECOVERY: NonNullable<BillingModuleNoticeResolution['recovery']> = {
  defaultMessage: {
    en: 'No open threats remain on this server.',
    de: 'Auf diesem Server sind keine offenen Bedrohungen mehr vorhanden.',
  },
};
