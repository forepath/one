# shared-shared-util-release-signing

Signed release documents for every ForePath product (`@forepath/shared/shared/util-release-signing`):

- **`canonicalJson`** the exact bytes a signature covers (sorted keys, no whitespace)
- **`signManifest` / `verifyManifestSignature` / `releaseKeyId` / `generateReleaseKeyPair`** ECDSA P-256 / SHA-256 signatures with a key id; verifiers pass their own trusted public keys (PEM)
- **`resolveTrustedReleaseKeys`** a product's compiled-in key set plus optional development keys from an environment variable (never in `NODE_ENV=production`)
- **`createProductReleaseManifest` / `verifyProductReleaseManifest` / `checkReleaseFiles`** the per-product release manifest (images by digest, files by SHA-256, source commit)
- **`sha256File` / `listFilesRecursive`** streamed file digests
- **`parseDesktopUpdateFeed` / `evaluateDesktopUpdate` / `verifyDesktopUpdateDownload`** in-app desktop updates: an unsigned per-channel feed points at the signed release manifest; an update is offered only when the manifest verifies, names the feed's version, matches the install's channel (stable takes stable only) and is newer than the running version (no downgrades); `compareReleaseVersions`, `desktopUpdateChannelsFor` and `createDesktopUpdateFeed` serve the release pipeline (`tools/desktop-release`)

No product, key or pin lives here. Users: Loadweaver's release bundles (`loadweaver-shared-util-release` delegates its canonical JSON, signatures and trusted keys here), the Agenstra / Decabill / ForePath release manifests (`tools/release-integrity/signing`, see its README for the key setup), the desktop release pipeline (`tools/desktop-release`) and the desktop apps' in-app updaters.

```bash
nx test shared-shared-util-release-signing
```
