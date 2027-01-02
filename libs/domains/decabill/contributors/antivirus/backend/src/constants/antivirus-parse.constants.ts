/**
 * Parsers of the Antivirus host scripts (pure; exported for tests). Host output is untrusted: every value is checked,
 * unknown lines are ignored.
 */

/** freshclam's own default of database checks per day (`Checks` not set). */
export const FRESHCLAM_DEFAULT_CHECKS = 12;
