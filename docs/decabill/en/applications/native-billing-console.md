<!-- nav: Native Billing Console -->

# Decabill Desktop (native billing console)

Decabill Desktop (`apps/decabill/native-billing-console`) is the Electron shell around the billing console. It runs the same console as the web deployment (served by a bundled local SSR server; point it at your environment's runtime configuration with **Settings (⚙) → Configuration URL**, the `CONFIG` URL). It is a secondary channel next to the web console and is released with every Decabill version through the shared ForePath desktop release pipeline (`tools/desktop-release` in the repository).

## Downloads

All files are published at [downloads.decabill.com](https://downloads.decabill.com/) under `releases/<version>/desktop/`:

| Platform      | File                                                              | Signed with                          |
| ------------- | ----------------------------------------------------------------- | ------------------------------------ |
| Windows (x64) | `decabill_<version>_amd64.exe` (installer)                        | Authenticode                         |
| Windows (x64) | `native-billing-console-win32-x64-<version>.zip`                  | Authenticode (binaries)              |
| Linux (x64)   | `decabill_<version>_amd64.deb`, `decabill-<version>-1.x86_64.rpm` | ForePath GPG key (rpm, repositories) |
| Linux (x64)   | `native-billing-console-linux-x64-<version>.zip`                  | checksums only                       |

Every file is also listed with its SHA-256 in `SHA256SUMS` and in the signed release manifest; see [Desktop release integrity](../security/vulnerability-reporting-and-artifacts.md#desktop-release-integrity). macOS builds (`native-billing-console-darwin-<arch>-<version>.zip`, Developer ID signed and notarized) are published once the Apple signing secrets are configured; the pipeline for them is in place. Operating-system signatures are applied once ForePath's signing certificates are configured in the release pipeline; releases built before that are unsigned (checksums and the signed release manifest only; see [DR-007](../security/accepted-risks.md#dr-007-desktop-app-no-os-trusted-code-signing-yet)).

## Install on Linux from the package repository

The apt and rpm repositories are signed with the ForePath desktop GPG key (`https://downloads.decabill.com/forepath-desktop.asc`). Updates then arrive through the package manager.

**Debian / Ubuntu**

```bash
curl -fsSL https://downloads.decabill.com/forepath-desktop.asc | sudo gpg --dearmor -o /usr/share/keyrings/forepath-desktop.gpg
sudo curl -fsSL -o /etc/apt/sources.list.d/decabill.sources https://downloads.decabill.com/apt/decabill-stable.sources
sudo apt update && sudo apt install decabill
```

**Fedora / RHEL / openSUSE (dnf / zypper)**

```bash
sudo rpm --import https://downloads.decabill.com/forepath-desktop.asc
sudo curl -fsSL -o /etc/yum.repos.d/decabill.repo https://downloads.decabill.com/rpm/stable/decabill.repo
sudo dnf install decabill
```

For the beta channel use `decabill-beta.sources` / `rpm/beta/decabill.repo` instead. Compare the key's fingerprint (`gpg --show-keys forepath-desktop.asc`) with the ForePath desktop key fingerprint `03A2 B840 2D07 34AA 6408  E6D1 286C 65B8 2D78 8747` before trusting it.

## In-app updates

The app checks for updates a minute after start and every six hours, or on demand via **Settings (⚙) → Check for updates** (macOS: application menu **Settings → Check for Updates...**).

- **Channels**: **Stable** (default) or **Beta**, selectable in the same settings dialog / menu. A beta install receives beta and stable releases; a stable install only stable releases. Switching from beta back to stable keeps the installed beta until a newer stable release exists — the app never installs an older version.
- **Verification before install**: the update feed only points at the release; the app downloads the **signed Decabill release manifest**, verifies its ECDSA signature against the public keys compiled into the app, checks product, version, channel and that it is newer than the installed version, then downloads the platform file and checks its SHA-256 and size against the manifest. Anything that does not match is refused.
- **macOS**: the verified zip is applied through Electron's Squirrel.Mac updater, which additionally requires the update to carry the same Developer ID signature; the app restarts into the new version.
- **Windows** (installer installs): the verified installer runs silently and restarts the app. When the installed app is Authenticode-signed, the installer must be signed by the same publisher. Zip installs show a download link instead.
- **Linux**: deb / rpm installs are told to update with `sudo apt update && sudo apt install --only-upgrade decabill` or `sudo dnf upgrade decabill`; zip installs get a download link.
- Development builds (`0.0.0`, not packaged) never check for updates.

Settings are stored in `config.json` in the app's user-data directory (`updateChannel`, next to `configUrl` and the optional `navigationAllowlist`); update downloads go to `updates/` there and are replaced by the next download. Update activity is logged to `logs/main.log`.

## Security of the desktop shell

- **Embedded console server**: the app starts the console server on a free local port, bound to `127.0.0.1` only (`HOST=127.0.0.1`), with the Content Security Policy enforced (`CSP_ENFORCE=true`) and, in installed builds, `NODE_ENV=production`; map tiles of the fleet pages come from `CSP_IMG_SRC_EXTRA` (`https://tile.openstreetmap.org` unless set). The windows load `http://127.0.0.1:<port>`. The origins of the servers named by the runtime config (`configUrl`) are added to the server's `CSP_CONNECT_SRC_EXTRA` (with their websocket origins), so self-hosted APIs on plain http stay reachable; a plain-http `configUrl` sets `CONFIG_ALLOW_INSECURE_HTTP=true` for the server.
- **Windows**: every window and view runs sandboxed with context isolation and without Node integration; dev tools are available in development builds only. Bundled pages (splash, title bar, settings) never navigate.
- **Permissions**: the console page on the app origin may write to the clipboard, show notifications and go fullscreen. Every other web permission (camera, microphone, geolocation, clipboard reads, MIDI, opening external protocols, ...) and all device access (HID, serial, USB) is denied, for every origin.
- **Navigation**: the console window stays on these origins and opens everything else in the system browser:
  - the app origin (`http://127.0.0.1:<port>`);
  - Stripe Checkout (`https://checkout.stripe.com`) for invoice payments and the auto-billing setup; its redirects (3-D Secure, bank pages) are followed like a sign-in flow until the window is back on the app origin;
  - the servers of the runtime config: every URL under a section's `urls` (REST API, websockets, frontend URL) and the OIDC `issuer` / `postLogoutRedirectUri` of `authentication.config`. The app reads the runtime config once at startup; a server that cannot be reached then is not on the list until the next start;
  - the origins in `navigationAllowlist` of `config.json` (array of origins, no settings UI) and in the environment variable `DESKTOP_NAVIGATION_ALLOWLIST` (comma- or space-separated origins), for example a federated identity provider or the pages of another payment method;
  - during a sign-in flow: a server redirect from one of the origins above (for example the API's SAML sign-in endpoint) may lead to another https origin (the identity provider); that origin may be used until the window is back on the app origin. Redirects of the app origin itself never leave the list.

  Pop-ups of console pages open as further app windows, all other pop-ups and links in the system browser; `file:`, `javascript:` and other non-web URLs are blocked.

- **Session**: the console keeps its session in memory. The desktop app exposes `forepathDesktopSession` (`getRefreshToken()`, `setRefreshToken(token | null)`) to the console page on the app origin only, so a restart keeps the user signed in. The refresh token is stored encrypted with the operating system's key store (Electron `safeStorage`: Keychain, DPAPI, libsecret / KWallet) in `session.bin` in the user-data directory (mode 0600). Without a key store (on Linux also the `basic_text` fallback) the token stays in memory only and the user signs in again after a restart. Changing the server URL in the settings deletes the stored token. Tokens longer than 512 characters are refused.

## Related documentation

- **[Frontend Billing Console](./frontend-billing-console.md)** The console the desktop app hosts
- **[Vulnerability reporting and artifacts](../security/vulnerability-reporting-and-artifacts.md)** Checksums, signed manifests, signature verification
- **[Accepted risks](../security/accepted-risks.md)** DR-007 (desktop signing)

## License

This application is licensed under the **Business Source License 1.1 (BUSL-1.1)** with an Additional Use Grant.

Copyright (c) 2025 IPvX UG (haftungsbeschränkt)

See the LICENSE file in the desktop app directory for the full text, and [Licensing](../README.md#licensing) for the product split.
