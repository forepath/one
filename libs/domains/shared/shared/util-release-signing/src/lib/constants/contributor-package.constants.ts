/**
 * Contributor packages: a signed list inside the package names the contributor, its version, the host API it needs, its
 * public addresses and every file with its checksum, for the backend and the console part together.
 */
export const CONTRIBUTOR_MANIFEST_FILE = 'contributor-manifest.json';

export const CONTRIBUTOR_SIGNATURE_FILE = `${CONTRIBUTOR_MANIFEST_FILE}.sig`;

export const CONTRIBUTOR_MANIFEST_SCHEMA_VERSION = 1;

/** Folder of the console part in a package, with one folder per language: `console/en/index.js`. */
export const CONSOLE_PART_FOLDER = 'console';

/** Every console part has it. It is used when a package does not have the language of the console. */
export const CONSOLE_PART_LANGUAGE = 'en';
