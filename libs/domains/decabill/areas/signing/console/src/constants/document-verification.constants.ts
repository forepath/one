/** Document ids as printed have 7 letters and digits. */
export const DOCUMENT_ID_PATTERN = /^[A-Za-z0-9]{7}$/;

/** Largest file that the page sends. The server has a limit of its own. */
export const VERIFY_MAX_BYTES = 25 * 1024 * 1024;
