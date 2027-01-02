/**
 * The public keys that contributor packages of ours are signed with. They have their own key, so a pipeline that only
 * publishes a contributor never holds the key of a whole release. Applications mark such packages as official. Empty:
 * there is no key yet, so no package is official.
 */
export const CONTRIBUTOR_SIGNING_KEYS: readonly string[] = [];

/** The CI secret with the private key for contributor packages. */
export const CONTRIBUTOR_SIGNING_KEY_SECRET = 'CONTRIBUTOR_SIGNING_KEY';

/** Where the public keys are declared (for messages of the key tooling). */
export const CONTRIBUTOR_SIGNING_KEYS_SOURCE =
  'libs/domains/shared/shared/util-release-keys/src/lib/constants/contributor-keys.constants.ts';
