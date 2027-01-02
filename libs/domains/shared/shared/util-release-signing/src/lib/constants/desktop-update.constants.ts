/**
 * In-app updates of the ForePath desktop apps (shared desktop release pipeline, `tools/desktop-release`).
 *
 * The update feed per product and channel is an unsigned pointer (`<channel>.json`): it names the latest version and
 * where its signed product release manifest lives. Trust comes only from the manifest: its signature (ECDSA, the
 * product's compiled-in keys), its product, its version (must equal the feed's), its channel (a stable install never
 * takes a beta release) and the SHA-256 + size of the platform file. A feed can therefore at most withhold an update;
 * it can never make an app install something unsigned, foreign or older. Nothing here knows a product, a platform
 * file naming scheme or a key: the app supplies them.
 */
export const DESKTOP_UPDATE_CHANNELS = ['stable', 'beta'] as const;

export const DESKTOP_UPDATE_FEED_SCHEMA_VERSION = 1;
