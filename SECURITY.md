# Security Policy

This policy applies to the **ForePath One** monorepo, which contains multiple products. Product-specific security documentation lives in each product docs tree. Use the links in **Security Resources** below for detailed registers, SBOM paths, and hardening notes.

## Supported Versions

We provide security updates for the following versions of this framework:

| Version             | Supported | Support period (manufacturer statement)                                   |
| ------------------- | --------- | ------------------------------------------------------------------------- |
| 6.x.x               | Yes       | Through **December 2031** (5 years from `v6.0.0`, released December 2026) |
| 5.x.x               | No        | Ended with the `v6.0.0` release                                           |
| 4.x.x               | No        | Ended with the `v6.0.0` release                                           |
| 3.x.x               | No        | Ended with the `v6.0.0` release                                           |
| 2.x.x               | No        | Ended with the `v6.0.0` release                                           |
| 1.x.x               | No        | Ended                                                                     |
| 0.x.x               | No        | Ended                                                                     |
| Earlier major lines | No        | Ended                                                                     |

Security updates are intended for supported **6.x.x** releases and are provided **free of charge** during the stated support period. Support for **2.x.x** through **5.x.x** ended with the `v6.0.0` release as a one-time exception to the usual 5-year period; upgrade to **6.x.x** to keep receiving security updates. Security-update artifacts remain available for at least **10 years** or the support period, whichever is longer.

Full disclosure and CRA-oriented context:

- **Agenstra:** [Supported versions and security updates](./docs/agenstra/en/security/vulnerability-reporting-and-artifacts.md#supported-versions-and-security-updates)
- **Decabill:** [Supported versions and security updates](./docs/decabill/en/security/vulnerability-reporting-and-artifacts.md#supported-versions-and-security-updates)

## Reporting a Vulnerability

We take security seriously and appreciate your help in keeping this framework and its users safe.

### Coordinated Vulnerability Disclosure Policy

This document, together with the public page at **[https://forepath.io/legal/vulnerability-disclosure](https://forepath.io/legal/vulnerability-disclosure)**, is our **coordinated vulnerability disclosure (CVD) policy** as required by Annex I, Part II(5) of Regulation (EU) 2024/2847 (EU Cyber Resilience Act). The ForePath website page is the **canonical public** version (not GitHub-gated). Product docs trees mirror the same commitments.

Contact files for automated discovery (RFC 9116) are published at:

- https://forepath.io/.well-known/security.txt
- https://agenstra.com/.well-known/security.txt
- https://decabill.com/.well-known/security.txt

Each domain also serves a `/security.txt` fallback. Renew the `Expires:` field at least annually.

**Encrypted email:** OpenPGP public key for `soc@forepath.io`: [https://forepath.io/.well-known/pgp-key.txt](https://forepath.io/.well-known/pgp-key.txt) (fingerprint `5B20 C75D E760 91CE FE8B 3CA5 2926 E9F2 4F3D 9191`).

### Scope

**In scope:** Agenstra (console, controller, manager, desktop), Decabill (billing manager, console), ForePath website and communication services, and all applications and libraries in this monorepo (including shared auth and MCP infrastructure), plus publicly reachable services we operate for those products.

**Out of scope:** Third-party SaaS or infrastructure we do not operate. Physical attacks, social engineering, and phishing. Denial-of-service or volumetric testing against production. Already known or duplicate findings without new impact.

### Bug bounty and compensation

**Forepath does not operate an official bug bounty program.** There are no published reward tiers, third-party bounty platforms, or guaranteed payouts for Agenstra, Decabill, or other products in this repository. Do not submit reports expecting a bounty.

We still welcome **valid, responsibly disclosed** vulnerabilities with a clear description, demonstrated impact, and reproducible steps. We may, at our **sole discretion**, offer recognition or compensation for especially valuable findings, but **no reward is promised or owed**, and any past payment does not establish a precedent.

**Automated and low-effort reports are discarded without review.** Mass scanner output, duplicated template submissions, and reports that are clearly **AI-generated** without manual verification and original analysis are rejected immediately. Invest time in one verified finding before contacting us.

### How to Report Security Issues

**Please do NOT report security vulnerabilities through public GitHub issues.**

Instead, please report security vulnerabilities to our security team:

- **Web form**: [Vulnerability Disclosure Policy](https://forepath.io/legal/vulnerability-disclosure#report-form)
- **Email**: soc@forepath.io
- **Subject**: `[SECURITY]` plus the product name when known (for example `[SECURITY] Agenstra Vulnerability Report`)
- **Response Time**: We aim to respond within 48 hours

### What to Include in Your Report

When reporting a security vulnerability, please include:

1. **Description** - Clear description of the vulnerability
2. **Impact** - Potential impact and severity assessment
3. **Steps to Reproduce** - Detailed steps to reproduce the issue
4. **Affected Versions** - Which products and versions are affected
5. **Suggested Fix** - If you have ideas for how to fix the issue
6. **Contact Information** - How we can reach you for follow-up

### Vulnerability Assessment Process

1. **Initial Response** - We'll acknowledge receipt within 48 hours
2. **Assessment** - Our security team will assess the vulnerability
3. **Investigation** - We'll investigate and validate the issue
4. **Fix Development** - We'll develop and test a fix
5. **Coordination** - We'll coordinate disclosure with you
6. **Release** - We'll release the fix and security advisory

### Remediation targets

These are best-effort triage and fix targets after acknowledgment:

| Severity | Initial triage | Fix target  |
| -------- | -------------- | ----------- |
| Critical | 24 hours       | 7 days      |
| High     | 48 hours       | 30 days     |
| Medium   | 1 week         | 90 days     |
| Low      | 2 weeks        | Best effort |

We generally aim for a **90-day** coordinated disclosure window once a fix is available and acknowledged. We may delay public disclosure when the risk of active exploitation or incomplete patch adoption outweighs the benefit of immediate publication. That narrow delay is consistent with Annex I, Part II(4) of the CRA.

### Safe harbor

If you conduct security research in good faith, follow this policy, avoid privacy violations, service disruption, and data destruction, and report findings privately before any public disclosure, we will not pursue legal action against you for that research. This safe harbor does not authorize access beyond what is necessary to demonstrate a vulnerability. It also does not waive claims for conduct outside this policy.

### Third-party and open-source components

When we discover vulnerabilities in third-party or open-source dependencies used in our products, we report them upstream to the responsible maintainers, as required by CRA Article 13(6). We also remediate or mitigate them in our own releases where that is feasible.

### Public disclosure and advisories

Once a fix ships, we publish a public advisory that describes the issue, affected products and versions, impact, severity, and remediation guidance. Advisories typically appear via [GitHub Security Advisories](https://github.com/forepath/one/security/advisories) for this repository. We may delay disclosure when justified by active exploitation risk or incomplete patch adoption.

### Secure and free-of-charge updates

Security updates for supported versions are provided **free of charge** during the support period. Release artifacts are distributed through verified channels. Desktop builds include SHA-256 checksum manifests (see Agenstra release-integrity documentation). Prefer downloading from official product download sites and verifying checksums where they are published.

### Regulatory reporting (EU CRA)

Actively exploited vulnerabilities and severe incidents are escalated internally so we can meet Article 14 reporting to the competent CSIRT for our main establishment (Germany) and to ENISA via the CRA Single Reporting Platform. That includes the 24-hour early warning, 72-hour notification, and final report cadence. Detailed operator procedures are maintained internally and are not published in this repository.

### Recognition

We may acknowledge researchers who report **valid, verified** issues:

- **Acknowledgments** - Researchers may be credited in security advisories where appropriate
- **Responsible disclosure** - We coordinate fixes and disclosure timing with reporters of genuine issues
- **No guaranteed rewards** - See **Bug bounty and compensation** above; compensation is discretionary only

## Security Best Practices

### For Developers

- **Keep Dependencies Updated** - Regularly update all dependencies
- **Follow Security Guidelines** - Adhere to the project's code quality and security practices
- **Use Secure Coding Practices** - Follow secure coding principles
- **Regular Security Audits** - Perform regular security audits of your code

### For Organizations

- **Security Training** - Ensure your team is trained on security best practices
- **Regular Updates** - Keep this framework and all dependencies up to date
- **Security Monitoring** - Implement security monitoring and alerting
- **Incident Response** - Have an incident response plan in place

## Security Features

This framework includes several built-in security features:

### Built-in Security

- **Dependency Scanning** - Automated vulnerability scanning in CI/CD ([Trivy](https://trivy.dev/), CodeQL, gitleaks and zizmor on pull requests; see [CI security scanning](./docs/agenstra/en/security/ci-security-scanning.md))
- **Security Headers** - Default security headers for web applications; every backend API sends `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a `default-src 'none'` Content-Security-Policy (HTML routes such as Bull Board get a self-only policy), HSTS in production and no `X-Powered-By`
- **Fail-safe environment defaults** - Security relaxations (development encryption key, private / plain-HTTP webhook targets, Bull Board default user, disabled rate limiting, open origin checks, plain-HTTP OIDC providers, SMTP without STARTTLS) apply only when `NODE_ENV` is explicitly `development` or `test`; an unset or unknown `NODE_ENV` gets the production behaviour
- **No error details to clients** - Unexpected server errors answer with a generic `500 Internal server error`; details and stack traces stay in the logs (with the correlation id)
- **Outbound webhook safety** - Webhook deliveries connect only to DNS answers that passed the SSRF check (no rebinding between check and connect), never follow redirects, read at most 8 KiB of the response, and support signing-secret rotation with an overlap window
- **Input Validation** - Built-in input validation and sanitization
- **Authentication Patterns** - Secure authentication and authorization patterns

### Security Tools Integration

- **Trivy** - Repository, IaC/config, secret, and container image scanning in CI ([`trivy.yaml`](./trivy.yaml); HIGH and CRITICAL fail gate; SARIF to GitHub Security when enabled). Reviewed exceptions live in [`.trivyignore.yaml`](./.trivyignore.yaml), each scoped to paths with a justification and an expiry date
- **CodeQL** - Static analysis of JavaScript/TypeScript with the `security-extended` query suite ([`.github/workflows/codeql.yml`](./.github/workflows/codeql.yml); pull requests, pushes to `main` and a weekly schedule; results in GitHub Security)
- **gitleaks** - Secret scanning of every pull request's commits ([`.gitleaks.toml`](./.gitleaks.toml) allowlists only reviewed development placeholders and test fixtures)
- **zizmor** - Security audit of GitHub Actions workflows and composite actions on pull requests that change `.github/` (fails on high-severity findings)
- **Pinned actions** - All third-party and first-party GitHub Actions are pinned to commit SHAs with a version comment; Dependabot (`github-actions` ecosystem) keeps them current
- **npm audit** - Integrated dependency vulnerability scanning
- **ESLint Security Rules** - `eslint-plugin-security` and `eslint-plugin-no-unsanitized` in the root [`eslint.config.mjs`](./eslint.config.mjs) (errors for eval, unsafe Buffer, unsanitized DOM sinks and similar; heuristic rules such as dynamic RegExp warn)
- **Pre-commit Hooks** - Format, lint, test, build, and **Trivy** filesystem/config scans ([`tools/ci/trivy-pre-commit.sh`](./tools/ci/trivy-pre-commit.sh); requires Trivy on `PATH`)
- **CI/CD Security Gates** - Automated security validation in pull request checks (Trivy, gitleaks, zizmor, CodeQL, ESLint); release workflow publishes SBOMs without re-scanning

### Running the security checks locally

| Check            | Command                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trivy (fs)       | `docker run --rm -v "$PWD:/repo" -w /repo aquasec/trivy:0.70.0 fs . --config trivy.yaml --quiet` (or `trivy fs . --config trivy.yaml --quiet`)     |
| Trivy (config)   | `docker run --rm -v "$PWD:/repo" -w /repo aquasec/trivy:0.70.0 config . --config trivy.yaml --quiet`                                               |
| gitleaks         | `docker run --rm -v "$PWD:/repo" -w /repo ghcr.io/gitleaks/gitleaks:v8.30.1 git --config .gitleaks.toml --log-opts="origin/main..HEAD" --redact .` |
| zizmor           | `docker run --rm -v "$PWD:/repo" -w /repo ghcr.io/zizmorcore/zizmor:1.33.1 --offline .github`                                                      |
| ESLint (project) | `npx nx lint <project>`                                                                                                                            |
| CodeQL           | CI only (GitHub code scanning); no local setup required                                                                                            |

Local development stacks bind databases, caches, search and MailHog ports to `127.0.0.1` only (see the product `docker-compose.yaml` files).

## Documented security deviations (accepted risks)

The products intentionally depart from stricter baselines in a few places. Each item below is **accepted** with compensating measures and a **review cadence**. Expanded register entries live in the product security docs linked below.

### Agenstra (register AR-001 through AR-006)

Full register: **[docs/agenstra/en/security/accepted-risks.md](./docs/agenstra/en/security/accepted-risks.md)**

| ID         | Area                       | Summary                                                                     |
| ---------- | -------------------------- | --------------------------------------------------------------------------- |
| **AR-001** | Desktop app                | No OS-trusted code signing; no in-app auto-update (checksum manifests)      |
| **AR-002** | Web frontends              | CSP allows `unsafe-inline` / `unsafe-eval` for Monaco (report-only default) |
| **AR-003** | Backend auth resolution    | `AUTHENTICATION_METHOD` optional; implicit oidc when no API key set         |
| **AR-004** | Desktop window open policy | Electron `setWindowOpenHandler` allows new windows                          |
| **AR-005** | Trivy gate                 | Unfixed CVEs do not fail CI (`ignore-unfixed: true`)                        |
| **AR-006** | mTLS authentication        | No CRL / OCSP; certificate assertions replayable within their lifetime      |

### Decabill (register DR-001 through DR-007)

Full register: **[docs/decabill/en/security/accepted-risks.md](./docs/decabill/en/security/accepted-risks.md)**

| ID         | Area                         | Summary                                                             |
| ---------- | ---------------------------- | ------------------------------------------------------------------- |
| **DR-001** | Provisioning SSH             | Cloud-init may enable root SSH with authorized_keys                 |
| **DR-002** | Billing multi-tenant API key | Shared `STATIC_API_KEY` can access all tenants when tenant id unset |
| **DR-003** | Web frontends                | CSP allows `unsafe-inline` / `unsafe-eval` (report-only default)    |
| **DR-004** | Backend auth resolution      | Same implicit auth mode resolution as shared identity stack         |
| **DR-005** | Trivy gate                   | Unfixed CVEs do not fail CI (monorepo-wide `trivy.yaml`)            |
| **DR-006** | mTLS authentication          | No CRL / OCSP; certificate assertions replayable within lifetime    |
| **DR-007** | Desktop app                  | No OS-trusted code signing yet (signed release manifest, checksums) |

## Security Resources

## Software Bill of Materials (SBOM)

We publish CycloneDX SBOM files for each release (Nx service SBOMs and Trivy container image SBOMs). Each product publishes to its own object-store bucket under the same key layout.

- **Path**: `releases/<version>/sboms/`
- **Example**: `releases/2.0.0/sboms/`

| Product  | Downloads                                                 | SBOM documentation                                                                                                     |
| -------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Agenstra | [downloads.agenstra.com](https://downloads.agenstra.com/) | [Agenstra SBOM](./docs/agenstra/en/security/vulnerability-reporting-and-artifacts.md#software-bill-of-materials-sbom)  |
| Decabill | [downloads.decabill.com](https://downloads.decabill.com/) | [Decabill SBOM](./docs/decabill/en/security/vulnerability-reporting-and-artifacts.md#software-bill-of-materials-sbom)  |
| Spirde   | [downloads.spirde.com](https://downloads.spirde.com/)     | `spirde-*.cdx.json` and `container-spirde-*.cdx.json` (website and customer console; the platform is part of Decabill) |
| ForePath | [downloads.forepath.io](https://downloads.forepath.io/)   | `forepath-*.cdx.json` and `container-forepath-*.cdx.json` (website, customer console and communication service)        |

### Documentation

- [Agenstra documentation](./docs/agenstra/en/README.md) - Architecture, deployment, and setup
- [Agenstra security documentation](./docs/agenstra/en/security/README.md) - CRA/BSI transparency, accepted risks, hardening, SBOM, disclosure, CI scanning
- [Decabill documentation](./docs/decabill/en/README.md) - Billing product guides
- [Decabill security documentation](./docs/decabill/en/security/README.md) - Decabill accepted risks, SBOM, and hardening

### External resources

- [Vulnerability Disclosure Policy](https://forepath.io/legal/vulnerability-disclosure) - Canonical public CVD policy and report form
- [OWASP Top 10](https://owasp.org/www-project-top-ten/) - Common security risks
- [NIST Cybersecurity Framework](https://www.nist.gov/cyberframework) - Cybersecurity best practices
- [GitHub Security Advisories](https://github.com/forepath/one/security/advisories) - Advisories for this repository

## Incident Response

### If You Discover a Security Issue

1. **Do NOT** create a public issue or discussion
2. **Do NOT** share details on social media or public forums
3. **Do** report via the [Vulnerability Disclosure Policy form](https://forepath.io/legal/vulnerability-disclosure#report-form) or email soc@forepath.io immediately
4. **Do** provide as much detail as possible
5. **Do** allow us time to investigate and fix the issue

### Our Response Commitment

- **48-hour acknowledgment** of security reports
- **Regular updates** on investigation progress
- **Coordinated disclosure** with security researchers
- **Timely fixes** for confirmed vulnerabilities
- **Public acknowledgment** of security researchers

## Contact Information

### Security Team

- **Security Issues**: soc@forepath.io
- **General Questions**: hi@forepath.io
- **Emergency Contact**: Available 24/7 for critical security issues

### Response Times

**Triage** (after acknowledgment):

- **Critical Issues**: 24 hours
- **High Priority**: 48 hours
- **Medium Priority**: 1 week
- **Low Priority**: 2 weeks

**Remediation targets** (after acknowledgment): Critical 7 days; High 30 days; Medium 90 days; Low best effort. See **Remediation targets** above.

## Thank You

Thank you for helping keep this framework and its users secure. Your responsible disclosure helps us maintain the highest security standards and protects the entire community.

---

**Remember**: Security is everyone's responsibility. Together, we can build and maintain secure software that protects users and their data.

_Last updated: September 2026_
