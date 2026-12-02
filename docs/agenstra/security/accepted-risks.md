# Accepted risks (register)

This register records **explicit risk acceptance** for product and deployment constraints that deviate from stricter security baselines. It supports **BSI / ISMS-style** traceability and **CRA-oriented** technical documentation (risk treatment and transparency). A compact summary table may also be published at the repository root in `SECURITY.md` for hosts that surface that file. For vulnerability reporting, SBOM paths, and desktop checksum verification, see **[Vulnerability reporting and artifacts](./vulnerability-reporting-and-artifacts.md)**.

**Review cadence:** entries use acceptance **2026-05-06** and next review **2027-05-06** unless a row states otherwise. Trigger an early review if the relevant templates, packaging, CSP integration, authentication resolution, or Electron shell policy change materially.

---

## AR-001 (Desktop app: no OS-trusted code signing / no in-app auto-update)

| Field                                  | Recorded value                                                                                                                                                                                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ID**                                 | AR-001                                                                                                                                                                                                                                                                     |
| **Status**                             | **Partially retired (2026-11-03).** Signed release manifest and manifest-verified in-app auto-update are live (shared desktop release pipeline, `tools/desktop-release`); OS-trusted code signing follows once the signing secrets are configured. See _Retirement_ below. |
| **Area**                               | **`native-agent-console`** (Electron Forge pipeline, `apps/agenstra/native-agent-console/forge.config.js`)                                                                                                                                                                 |
| **Configuration**                      | **No** OS-trusted **code signing** and **no** **in-app auto-update** channel in the documented release pipeline.                                                                                                                                                           |
| **Residual risk**                      | Users rely on **manual checksum verification** and a trusted download channel rather than OS trust stores or automatic security updates from the application.                                                                                                              |
| **Mitigations in scope of this repo**  | Release artifacts include **`SHA256SUMS`** and **`integrity-manifest.json`** produced by the **`release-integrity`** Nx project (`tools/release-integrity` in the repository). CI and release pipelines generate and verify these manifests.                               |
| **Compensating controls (user / org)** | Verify checksums after download. Prefer the **web browser** as the primary client. Treat **`STATIC_API_KEY`** and other secrets per **[Environment configuration](../deployment/environment-configuration.md)**.                                                           |
| **Risk owner**                         | Maintaining party for this repository and product security documentation (Forepath).                                                                                                                                                                                       |
| **Acceptor**                           | Repository maintainer (acceptance recorded in project documentation).                                                                                                                                                                                                      |
| **Acceptance date**                    | **2026-05-06**                                                                                                                                                                                                                                                             |
| **Next review date**                   | **2027-05-06**                                                                                                                                                                                                                                                             |
| **Rationale (business / technical)**   | The product is **primarily** used via the **web browser**. The native build is a **secondary** distribution channel.                                                                                                                                                       |

#### Retirement (AR-001)

What replaces the accepted risk (implemented 2026-11-03):

- **macOS**: Apple **Developer ID** signing with hardened runtime, **notarization** and stapling (pipeline in place; macOS builds are published once the Apple secrets exist).
- **Windows**: **Authenticode** signatures (SHA-256, RFC 3161 timestamp) on the app binaries and the NSIS installer.
- **Linux**: rpm packages signed with the **ForePath GPG key** and **signed apt / rpm repositories** (updates through the package manager); zip archives keep their checksums.
- **In-app auto-update** (stable / beta channels): every update is verified against the **signed Agenstra release manifest** (ECDSA, keys compiled into the app; product, version, channel, SHA-256 and size of the file) before it is installed, and never downgrades. This is active for every release built with `AGENSTRA_RELEASE_SIGNING_KEY`. macOS additionally enforces the Developer ID signature (Squirrel.Mac), Windows the Authenticode publisher.
- `SHA256SUMS` / `integrity-manifest.json` and the signed release manifest stay on top.

**Condition**: the certificates and keys are release secrets of ForePath (`DESKTOP_MACOS_*` / `DESKTOP_APPLE_*`, `DESKTOP_WINDOWS_*`, `DESKTOP_LINUX_GPG_*`, plus `AGENSTRA_RELEASE_SIGNING_KEY` for the manifest; setup in `tools/desktop-release/README.md`). AR-001 is retired for every release built with them. While a secret is missing, the pipeline **skips that signing step with a warning** and publishes the artifact as before: for those artifacts the acceptance above still applies, and the release workflow's warnings show which platforms were affected. The entry is closed for good once the first release with all secrets configured has shipped; until then it stays in the register with this status.

#### Operator summary (AR-001)

Releases built with the signing secrets are **OS-signed** (Developer ID + notarization, Authenticode, GPG-signed packages and repositories) and **update in-app** after verifying the signed release manifest; see **[Agenstra Desktop](../applications/native-agent-console.md)**. For releases without them, verify artifacts using **`SHA256SUMS`** / **`integrity-manifest.json`** or the signed release manifest. Details: **[Desktop release integrity](./vulnerability-reporting-and-artifacts.md#desktop-release-integrity)**.

---

## AR-002 (Web frontends: CSP `unsafe-inline` / `unsafe-eval`, Monaco)

| Field                                 | Recorded value                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **ID**                                | AR-002                                                                                                                                                                                                                                                                                                                                     |
| **Area**                              | **`frontend-*`** Express servers                                                                                                                                                                                                                                                                                                           |
| **Configuration**                     | **Content Security Policy** allows **`'unsafe-inline'`** and **`'unsafe-eval'`** so **Monaco Editor** and related tooling work. Policy is sent as **`Content-Security-Policy-Report-Only`** by default (violations reported, not blocked). Implementation: `libs/domains/shared/frontend/util-express-server/src/lib/security-headers.ts`. |
| **Residual risk**                     | XSS impact can be greater than under a strict CSP. **Report-only** does not block violations.                                                                                                                                                                                                                                              |
| **Mitigations in scope of this repo** | Set **`CSP_ENFORCE=true`** only in environments where compatibility is validated. Plan stricter CSP with a validated Monaco, worker, or nonce strategy.                                                                                                                                                                                    |
| **Compensating controls (deployer)**  | Enforce HTTPS, restrict **CORS**, keep dependencies patched, monitor reports if CSP reporting is configured.                                                                                                                                                                                                                               |
| **Risk owner**                        | Maintaining party for this repository and product security documentation (Forepath).                                                                                                                                                                                                                                                       |
| **Acceptor**                          | Repository maintainer (acceptance recorded in project documentation).                                                                                                                                                                                                                                                                      |
| **Acceptance date**                   | **2026-05-06**                                                                                                                                                                                                                                                                                                                             |
| **Next review date**                  | **2027-05-06**                                                                                                                                                                                                                                                                                                                             |
| **Rationale (business / technical)**  | Monaco is **core** to the console. Tightening without a validated strategy risks **breaking** the product. Enforcement is **opt-in** after verification.                                                                                                                                                                                   |

#### Operator summary (AR-002)

By default, CSP is **report-only**. Use **`CSP_ENFORCE=true`** only after verification. See **[Operational hardening - Content Security Policy](./operational-hardening.md#content-security-policy-frontend-express)** and **[Environment configuration](../deployment/environment-configuration.md)**.

---

## AR-003 (Backend authentication method resolution)

| Field                                 | Recorded value                                                                                                                                                                                                                                                                                                          |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ID**                                | AR-003                                                                                                                                                                                                                                                                                                                  |
| **Area**                              | **`getAuthenticationMethod`** in `libs/domains/identity/backend/util-auth/src/lib/authentication-method.ts`                                                                                                                                                                                                             |
| **Configuration**                     | **`AUTHENTICATION_METHOD`** is **not** required to be set. When unset: if **`STATIC_API_KEY`** is set, **api-key** mode is used; otherwise **oidc** (OIDC integration with the deployer's IdP). **Protected routes are not anonymous**. OIDC, SAML or users-mode guards still enforce authentication per configuration. |
| **Residual risk**                     | Deployments may **implicitly** run in **oidc** mode without a single obvious env flag, which can surprise operators who expect an explicit mode switch. **`STATIC_API_KEY`** remains a **high-value secret** in **api-key** mode.                                                                                       |
| **Mitigations in scope of this repo** | Documented resolution order. **api-key** mode requires **`STATIC_API_KEY`** and validates the header. **oidc** / **saml** / **users** paths delegate to their guards.                                                                                                                                                   |
| **Compensating controls (deployer)**  | For **api-key** or **users** deployments, set **`AUTHENTICATION_METHOD`** explicitly. Treat **`STATIC_API_KEY`** with rotation and least exposure. Prefer **oidc** or **saml** with the customer IdP for integrated enterprise setups.                                                                                  |
| **Risk owner**                        | Maintaining party for this repository and product security documentation (Forepath).                                                                                                                                                                                                                                    |
| **Acceptor**                          | Repository maintainer (acceptance recorded in project documentation).                                                                                                                                                                                                                                                   |
| **Acceptance date**                   | **2026-05-06**                                                                                                                                                                                                                                                                                                          |
| **Next review date**                  | **2027-05-06**                                                                                                                                                                                                                                                                                                          |
| **Rationale (business / technical)**  | Defaulting to **oidc** when no API key is configured favors the **enterprise-typical** integrated IdP path while preserving backward compatibility for **`STATIC_API_KEY`**.                                                                                                                                            |

#### Operator summary (AR-003)

Set **`AUTHENTICATION_METHOD`** explicitly if your policy requires **fully explicit** configuration. Never expose **`STATIC_API_KEY`**. See **[Authentication](../features/authentication.md)** and **[Operational hardening - Authentication mode](./operational-hardening.md#authentication-mode-backends)**.

---

## AR-004 (Desktop window open policy, `native-agent-console`)

| Field                                 | Recorded value                                                                                                                                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ID**                                | AR-004                                                                                                                                                                                             |
| **Area**                              | **`setWindowOpenHandler`** in `apps/agenstra/native-agent-console/src/main.ts`                                                                                                                     |
| **Configuration**                     | Handler uses **`action: 'allow'`** so `window.open` / `target=_blank` can open new Electron windows with inherited `webPreferences`.                                                               |
| **Residual risk**                     | Pop-up or multi-window flows could be abused in **phishing- or distraction-style** attacks compared with a stricter **deny** or allowlist policy.                                                  |
| **Mitigations in scope of this repo** | **Sandbox** and **contextIsolation** remain enabled. There is **no address bar (omnibox)** and **users cannot install browser extensions** in this shell, which limits some browser-class attacks. |
| **Compensating controls (deployer)**  | Prefer the **web client** for untrusted content. Revisit policy if the shell gains **untrusted browsing** or **URL-entry** UX.                                                                     |
| **Risk owner**                        | Maintaining party for this repository and product security documentation (Forepath).                                                                                                               |
| **Acceptor**                          | Repository maintainer (acceptance recorded in project documentation).                                                                                                                              |
| **Acceptance date**                   | **2026-05-06**                                                                                                                                                                                     |
| **Next review date**                  | **2027-05-06**                                                                                                                                                                                     |
| **Rationale (business / technical)**  | Allowing new windows supports legitimate product flows (for example external documentation) while the **secondary** desktop channel keeps a reduced attack surface versus a full browser.          |

#### Operator summary (AR-004)

New windows are **allowed** by design. Risk is **lower** than in a general-purpose browser because of the **non-browser** shell, but operators should treat the desktop app as **not** a general browsing environment for untrusted sites.

---

## AR-005 (CI / local Trivy: unfixed vulnerabilities not gated)

| Field                                 | Recorded value                                                                                                                                                                                                                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **ID**                                | AR-005                                                                                                                                                                                                                                                                                                 |
| **Area**                              | **Trivy** vulnerability scanning (`trivy.yaml` at repository root, pull-request CI, pre-commit, local image scans, not the release workflow)                                                                                                                                                           |
| **Configuration**                     | **`vulnerability.ignore-unfixed: true`**. Findings **without a Fixed Version** (no vendor or upstream fix published yet) are **excluded from the fail gate**. Only **CRITICAL** severities with an available fix fail CI and local hooks (see [`ci-security-scanning.md`](./ci-security-scanning.md)). |
| **Residual risk**                     | Known **CRITICAL** issues may remain in dependencies, base images, or OS packages until upstream publishes a fix. They are visible in SARIF and report output but do not block merge or release.                                                                                                       |
| **Mitigations in scope of this repo** | Trivy still scans for **vuln**, **secret**, and **misconfig**. **HIGH** and below are report-only. Per-CVE exceptions use `.trivyignore.yaml` with traceability. SBOM publication and Dependency Track on release provide ongoing visibility.                                                          |
| **Compensating controls (deployer)**  | Monitor GitHub Security and SARIF artifacts. Patch when fixes ship. Track accepted CVEs in `.trivyignore.yaml` only when a fix exists but cannot be applied yet (not for permanently unfixed issues).                                                                                                  |
| **Risk owner**                        | Maintaining party for this repository and product security documentation (Forepath).                                                                                                                                                                                                                   |
| **Acceptor**                          | Repository maintainer (acceptance recorded in project documentation).                                                                                                                                                                                                                                  |
| **Acceptance date**                   | **2026-05-16**                                                                                                                                                                                                                                                                                         |
| **Next review date**                  | **2027-05-06**                                                                                                                                                                                                                                                                                         |
| **Rationale (business / technical)**  | Blocking on unfixed CVEs creates **false failures** with no remediation path and delays delivery without reducing exploitable risk. Gating on **fixable CRITICAL** issues keeps CI actionable while acknowledging vendor lag.                                                                          |

#### Operator summary (AR-005)

**Unfixed vulnerabilities are acceptable for pipeline gating**. Trivy will not fail because a CVE has an empty **Fixed Version**. Address **CRITICAL** findings that have a published fix. Track anything else via SARIF and release SBOMs. Do not add unfixed CVEs to `.trivyignore.yaml` solely to silence the gate (they are already ignored). See **[CI security scanning](./ci-security-scanning.md)**.

---

## AR-006 (mTLS: no online revocation, short-lived certificate assertions)

| Field                                 | Recorded value                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ID**                                | AR-006                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Area**                              | **`AUTHENTICATION_METHOD=mtls`** (shared `@forepath/identity/backend` `mtls/`; console counterpart `mtls-credential.ts` in `@forepath/identity/frontend`)                                                                                                                                                                                                                                                                                      |
| **Configuration**                     | A trusted client certificate grants **full admin access** like **`STATIC_API_KEY`**. Revocation status is **not fetched** (no CRL / OCSP); **`MTLS_REVOKED_FINGERPRINTS`** is the only revocation input. Browsers (and clients behind TLS-terminating proxies) present the certificate as a signed **certificate assertion** that is valid for up to **`MTLS_ASSERTION_MAX_LIFETIME`** (default 300 s) and is reused by the console for ~90 s. |
| **Residual risk**                     | A revoked certificate keeps working until it expires or is listed in **`MTLS_REVOKED_FINGERPRINTS`**. A captured assertion can be replayed until it expires (there is no per-request nonce), and against every API that trusts the same CA unless **`MTLS_ASSERTION_AUDIENCE`** is set. Script running in the console origin (XSS) can sign assertions while the page is open, but cannot export the private key.                              |
| **Mitigations in scope of this repo** | Assertions are bound to the certificate key (`alg` must match, explicit `typ`, signature over header and payload), short-lived, and verified with the same chain, EKU, key-strength, allowlist and denylist rules as TLS client certificates. The console stores the key **non-extractable** in IndexedDB and clears it on logout or any 401. Rejection reasons are logged, never returned.                                                    |
| **Compensating controls (deployer)**  | Use a **dedicated** client CA and **short-lived** certificates; list compromised fingerprints in **`MTLS_REVOKED_FINGERPRINTS`** (restart to apply); restrict shared CAs with **`MTLS_ALLOWED_FINGERPRINTS`** / **`MTLS_ALLOWED_SUBJECTS`**; set **`MTLS_ASSERTION_AUDIENCE`** when several APIs trust one CA; prefer the native TLS listener for non-browser clients.                                                                         |
| **Risk owner**                        | Maintaining party for this repository and product security documentation (Forepath).                                                                                                                                                                                                                                                                                                                                                           |
| **Acceptor**                          | Repository maintainer (acceptance recorded in project documentation).                                                                                                                                                                                                                                                                                                                                                                          |
| **Acceptance date**                   | **2026-11-06**                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **Next review date**                  | **2027-05-06**                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **Rationale (business / technical)**  | Browsers cannot present an uploaded certificate in the TLS handshake; a short-lived, key-bound assertion is the strongest equivalent without server-side session state, and strictly narrower than a never-expiring static API key. Online revocation checking would add outbound dependencies to every API host.                                                                                                                              |

#### Operator summary (AR-006)

**Treat every certificate of the trusted CA as an administrator.** Issue short-lived certificates from a CA reserved for API clients, keep **`MTLS_REVOKED_FINGERPRINTS`** current, and never give a reverse proxy an upstream client certificate from that CA. See **[Authentication - mTLS](../features/authentication.md#mtls-client-certificate-authentication)**.

---

## AR-007 (Trivy: CVE-2025-68121 in `gosu` of upstream Postgres images, app catalog)

| Field                                | Recorded value                                                                                                                                                                                                       |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ID**                               | AR-007                                                                                                                                                                                                               |
| **Area**                             | Image scans of the **Loadweaver app catalog** (`apps/loadweaver/app-catalog`): `docker.io/library/postgres:16-alpine` and `docker.io/pgvector/pgvector:pg16`, bundled by the official Agenstra and Decabill packages |
| **Finding**                          | **CVE-2025-68121** (CRITICAL, Go `crypto/tls`: certificate validation during TLS session resumption) in the Go standard library compiled into **`/usr/local/bin/gosu`** (Go 1.24.6). Fixed in Go 1.24.13 / 1.25.7.   |
| **Why it can't be fixed yet**        | The newest upstream builds (postgres `16.15-alpine`, pgvector `0.8.7-pg16`, checked 2026-11-01) carry the same digests as the pinned images: no image with a rebuilt `gosu` exists.                                  |
| **Residual risk**                    | None practical: `gosu` only switches to the `postgres` user at container start and then `exec`s the server. It never opens a TLS connection, so the vulnerable code path isn't reachable.                            |
| **Scope of the exception**           | `.trivyignore.yaml`: this CVE **only** for the path `usr/local/bin/gosu`, with `expired_at: 2027-02-01`. Any other package or binary with this CVE still fails the gate.                                             |
| **Compensating controls (deployer)** | The bundled databases are internal to the app's deployment (no exposure). Operators can provide their own Postgres instead (`bundlePostgres: false`).                                                                |
| **Risk owner**                       | Maintaining party for this repository and product security documentation (Forepath).                                                                                                                                 |
| **Acceptor**                         | Repository maintainer (acceptance recorded in project documentation).                                                                                                                                                |
| **Acceptance date**                  | **2026-11-01**                                                                                                                                                                                                       |
| **Next review date**                 | **2027-02-01** (the ignore entry expires then), or earlier when postgres / pgvector publish images with a rebuilt `gosu`: re-pin and remove the entry.                                                               |

---

## AR-008 (Trivy, temporary: CVE-2026-111497 in `libbrotli1` of our 4.1.0 images, app catalog)

| Field                                | Recorded value                                                                                                                                                                                                                |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ID**                               | AR-008                                                                                                                                                                                                                        |
| **Area**                             | Image scans of the **Loadweaver app catalog**: `ghcr.io/forepath/agenstra-controller-api`, `agenstra-manager-api` and `decabill-billing-api` **4.1.0**, pinned by digest in the official packages                             |
| **Finding**                          | **CVE-2026-111497** (CRITICAL, out-of-bounds write in the Brotli decoder) in Debian `libbrotli1` **1.1.0-2+b7**. Fixed in `1.1.0-2+deb13u1`.                                                                                  |
| **Why it can't be fixed yet**        | The 4.1.0 images are released and immutable. Their Dockerfiles run `apt-get upgrade` and the Debian mirror serves the fix, so the **next release build** contains it; the release's app-catalog PR then re-pins the packages. |
| **Residual risk**                    | Until the re-pin, catalog installs of these three apps run the vulnerable library. The services don't decode untrusted Brotli streams on purpose; exposure depends on libraries that may link it (e.g. HTTP decompression).   |
| **Scope of the exception**           | `.trivyignore.yaml`: this CVE **only** for `pkg:deb/debian/libbrotli1@1.1.0-2+b7`, `expired_at: 2026-12-01`. Rebuilt images carry the fixed version and are unaffected; any other package with this CVE still fails the gate. |
| **Compensating controls (deployer)** | Update to the next release as soon as it is published (the app store offers it as an update).                                                                                                                                 |
| **Risk owner**                       | Maintaining party for this repository and product security documentation (Forepath).                                                                                                                                          |
| **Acceptor**                         | Repository maintainer (acceptance recorded in project documentation).                                                                                                                                                         |
| **Acceptance date**                  | **2026-11-01**                                                                                                                                                                                                                |
| **Next review date**                 | **2026-12-01** (the ignore entry expires then), or at the next release: re-pin and remove the entry.                                                                                                                          |

---

## Hardening paths (if an acceptance is withdrawn)

- **AR-001:** Implemented (shared desktop release pipeline, see _Retirement (AR-001)_); remaining step is configuring the `DESKTOP_*` signing secrets in the release environment.
- **AR-002:** Tighten CSP after automated and manual verification so core UI (including Monaco) still functions.
- **AR-003:** Require **`AUTHENTICATION_METHOD`** in all environments if auditors demand explicit configuration, or add startup validation that fails when **`STATIC_API_KEY`** is set without an explicit mode.
- **AR-004:** Tighten **`setWindowOpenHandler`** (for example URL allowlist or **`action: 'deny'`**) if the product loads untrusted origins or adds browser-like navigation.
- **AR-005:** Set **`vulnerability.ignore-unfixed: false`** (and optionally add **HIGH** to `severity`) if policy requires failing on all CRITICAL findings regardless of fix availability. Expect more `.trivyignore.yaml` churn until dependencies catch up.
- **AR-006:** Add CRL / OCSP checking or a server-issued nonce (challenge-response session) for certificate assertions if policy requires online revocation or one-time use.
- **AR-007:** Re-pin postgres / pgvector to images with a rebuilt `gosu` and delete the `.trivyignore.yaml` entry; or build patched derived images.
- **AR-008:** Cut the next release (rebuilt images with the fixed `libbrotli1`), merge its app-catalog PR and delete the `.trivyignore.yaml` entry.

---

## Related documentation

- **[Compliance and standards](./compliance-and-standards.md)** CRA and BSI documentation themes
- **[Operational hardening](./operational-hardening.md)** Implemented controls and operator notes
- **[Vulnerability reporting and artifacts](./vulnerability-reporting-and-artifacts.md)** Disclosure process and SBOM paths
- **[CI security scanning (Trivy)](./ci-security-scanning.md)** PR Trivy gates and ignore policy

---

_Update this register when acceptance is renewed or withdrawn._
