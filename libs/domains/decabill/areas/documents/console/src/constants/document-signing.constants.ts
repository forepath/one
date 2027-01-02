/** Largest edge of exported signature images (the backend rejects larger ones). */
export const SIGNATURE_IMAGE_MAX_EDGE = 1200;

/** Pixels lighter than this (0..255 luminance) become transparent when cleaning scans. */
export const SCAN_BACKGROUND_THRESHOLD = 200;

/** Upper bound of the "to sign" list (open signature requests of one customer). */
export const DOCUMENTS_TO_SIGN_LIMIT = 100;

/** Accepted scans (sniffed again by the server) and their size limit. */
export const PAPER_SCAN_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

export const PAPER_SCAN_MAX_BYTES = 15 * 1024 * 1024;
