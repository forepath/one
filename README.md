<p align="center">
  <a href="https://forepath.io/one">
    <img src="./.github/assets/readme-banner.svg" alt="ForePath One connects services and products into one thread" width="100%">
  </a>
</p>

<p align="center">
  <a href="https://github.com/forepath/one"><img src="https://img.shields.io/badge/GitHub-forepath%2Fone-181717?style=flat&logo=github&logoColor=white" alt="GitHub"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue.svg" alt="License"></a>
  <a href="https://nx.dev"><img src="https://img.shields.io/badge/powered%20by-Nx-143055?style=flat&logo=nx&logoColor=white" alt="Nx"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-007ACC?style=flat&logo=typescript&logoColor=white" alt="TypeScript"></a>
  <a href="https://angular.dev"><img src="https://img.shields.io/badge/Angular-DD0031?style=flat&logo=angular&logoColor=white" alt="Angular"></a>
  <a href="https://nestjs.com/"><img src="https://img.shields.io/badge/NestJS-E0234E?style=flat&logo=nestjs&logoColor=white" alt="NestJS"></a>
</p>

<p align="center">
  <a href="https://forepath.io"><b>Website</b></a> ·
  <a href="https://agenstra.com"><b>Agenstra</b></a> ·
  <a href="https://decabill.com"><b>Decabill</b></a> ·
  <a href="./CONTRIBUTING.md"><b>Contributing</b></a> ·
  <a href="./SECURITY.md"><b>Security</b></a>
</p>

---

# ForePath One

**The open source monorepo behind ForePath's services and products.**

ForePath One connects services and products into one thread. We advise your platform, operate your systems, build your software, and ship products we run ourselves, with the same engineers and the same standards from strategy to production.

This repository holds all of that in one place: the [Agenstra](#agenstra) agent platform, the [Decabill](#decabill) billing product, the [Spirde](#spirde) managed hosting brand, the [ForePath](#forepath) website, and the [shared platform](#shared-platform) code they all build on.

## Products

### <img src="./apps/agenstra/frontend-landingpage/public/assets/images/icon_colorful.svg" width="22" height="22" alt=""> Agenstra

**One place to run, govern, and ship with coding agents.**

Agenstra brings workspaces, tickets, knowledge, coding, and releases together on infrastructure you own. Agent-assisted work is held to the same bar as the rest of your engineering practice, with approvals, audit trails, and controls that match how you already review and release software. Self-host it or run it on Agenstra Cloud.

`Multi-workspace control` `Ticket automation` `Policy & audit trails` `Code & Git in the browser` `Deployments` `Team knowledge` `Roles & SSO` `Your cloud or ours`

<table>
  <tr>
    <td><b>Website</b></td>
    <td><a href="https://agenstra.com">agenstra.com</a> · <a href="https://docs.agenstra.com">docs.agenstra.com</a> · <a href="https://downloads.agenstra.com">downloads</a></td>
  </tr>
  <tr>
    <td><b>Start here</b></td>
    <td><a href="./docs/agenstra/en/getting-started.md">Getting started</a> · <a href="./docs/agenstra/en/architecture/system-overview.md">System overview</a> · <a href="./docs/agenstra/en/deployment/local-development.md">Local development</a></td>
  </tr>
  <tr>
    <td><b>Source</b></td>
    <td><a href="./apps/agenstra/">apps/agenstra</a> · <a href="./libs/domains/agenstra/">libs/domains/agenstra</a></td>
  </tr>
</table>

```mermaid
flowchart LR
  FE["Agent console<br/>(web &amp; desktop)"] -->|"REST + WebSocket"| AC["Agent controller<br/>(control plane)"]
  AC -->|"REST + WebSocket"| AM["Agent manager<br/>(containers, agents)"]
```

| Component                                                     | Description                                                    |
| ------------------------------------------------------------- | -------------------------------------------------------------- |
| [Agent console](./apps/agenstra/frontend-agent-console/)      | Web IDE with chat, Monaco editor, Git, tickets, and knowledge  |
| [Native agent console](./apps/agenstra/native-agent-console/) | Electron desktop client around the agent console               |
| [Agent controller](./apps/agenstra/backend-agent-controller/) | Control plane for clients, tickets, proxying, and statistics   |
| [Agent manager](./apps/agenstra/backend-agent-manager/)       | Agent lifecycle, Docker workloads, VNC, SSH, and worker images |
| [Docs](./apps/agenstra/frontend-docs/)                        | Documentation site served at docs.agenstra.com                 |
| [Landing page](./apps/agenstra/frontend-landingpage/)         | Marketing and pricing site served at agenstra.com              |

### <img src="./apps/decabill/frontend-landingpage/public/assets/images/icon_colorful.svg" width="22" height="22" alt=""> Decabill

**Billing for agencies and digital products.**

Decabill is one platform for agencies and digital product teams. Bill client services and projects, SaaS subscriptions, and managed hosting without stitching together separate tools. It covers invoicing, payments, and customer self-service in one multi-tenant platform.

`Services & projects` `SaaS subscriptions` `Automatic provisioning` `ZUGFeRD invoicing` `Stripe payments` `Multi-tenant`

<table>
  <tr>
    <td><b>Website</b></td>
    <td><a href="https://decabill.com">decabill.com</a> · <a href="https://docs.decabill.com">docs.decabill.com</a> · <a href="https://downloads.decabill.com">downloads</a></td>
  </tr>
  <tr>
    <td><b>Start here</b></td>
    <td><a href="./docs/decabill/en/getting-started.md">Getting started</a> · <a href="./docs/decabill/en/architecture/system-overview.md">System overview</a> · <a href="./docs/decabill/en/deployment/docker-deployment.md">Docker deployment</a></td>
  </tr>
  <tr>
    <td><b>Source</b></td>
    <td><a href="./apps/decabill/">apps/decabill</a> · <a href="./libs/domains/decabill/">libs/domains/decabill</a></td>
  </tr>
</table>

| Component                                                         | Description                                            |
| ----------------------------------------------------------------- | ------------------------------------------------------ |
| [Billing manager](./apps/decabill/backend-billing-manager/)       | Subscriptions, invoicing, provisioning, and Stripe API |
| [Billing console](./apps/decabill/frontend-billing-console/)      | Admin and customer self-service billing UI             |
| [Native billing console](./apps/decabill/native-billing-console/) | Electron desktop client around the billing console     |
| [Docs](./apps/decabill/frontend-docs/)                            | Documentation site served at docs.decabill.com         |
| [Landing page](./apps/decabill/frontend-landingpage/)             | Marketing and pricing site served at decabill.com      |

### <img src="./apps/spirde/frontend-landingpage/public/assets/images/icon_colorful.svg" width="22" height="22" alt=""> Spirde

**Get more out of your hosting.**

Spirde is our managed service provider, served at [spirde.com](https://spirde.com). It runs servers and applications in our cloud or in the cloud account of the customer, on the Decabill platform. Release SBOMs are published at [downloads.spirde.com](https://downloads.spirde.com).

| Component                                                                   | Description                                                                       |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [Landing page](./apps/spirde/frontend-landingpage/)                         | Website with cloud builder, locations and applications, served at spirde.com      |
| [Landing page feature](./libs/domains/spirde/frontend/feature-landingpage/) | Pages, layout, routes, and content for the website                                |
| [Billing console](./apps/spirde/frontend-billing-console/)                  | Spirde-branded Decabill console for Spirde customers, served at portal.spirde.com |

### <img src="./apps/forepath/frontend-landingpage/public/assets/images/icon_colorful.svg" width="22" height="22" alt=""> ForePath

**Practical engineering for teams that ship and operate with confidence.**

ForePath partners with organizations to modernize infrastructure, deliver software, and adopt AI without trading away control, clarity, or long-term maintainability. The ForePath domain contains the company website at [forepath.io](https://forepath.io), which covers consulting, IT systems, software development, and the ForePath One portfolio, plus the services behind it. Release SBOMs are published at [downloads.forepath.io](https://downloads.forepath.io).

| Component                                                                     | Description                                              |
| ----------------------------------------------------------------------------- | -------------------------------------------------------- |
| [Landing page](./apps/forepath/frontend-landingpage/)                         | Angular SSR company website served at forepath.io        |
| [Landing page feature](./libs/domains/forepath/frontend/feature-landingpage/) | Pages, layout, routes, and content for the website       |
| [Communication API](./apps/forepath/backend-communication/)                   | Contact request proxy to Chatwoot                        |
| [Billing console](./apps/forepath/frontend-billing-console/)                  | ForePath-branded Decabill console for ForePath customers |

Feature notes live under [`docs/forepath/features/`](./docs/forepath/features/).

### Shared platform

Cross-product building blocks used by every product in the repository.

| Component                                                         | Description                                                          |
| ----------------------------------------------------------------- | -------------------------------------------------------------------- |
| [Platform authentication](./apps/shared/platform-authentication/) | Local OIDC / SAML identity provider (Keycloak) for testing           |
| [MCP devkit](./apps/shared/mcp-devkit/)                           | Model Context Protocol server for workspace and Nx tooling           |
| [MCP proxy](./apps/shared/mcp-proxy/)                             | Proxy that routes MCP clients to the devkit                          |
| [Docs shell](./apps/shared/frontend-docs/)                        | Shared SSR docs app that the product docs sites patch                |
| [Shared libraries](./libs/domains/shared/)                        | UI components, monitoring, configuration, SSR, queue, and crypto     |
| [Identity libraries](./libs/domains/identity/)                    | OIDC / SAML authentication for NestJS backends and Angular frontends |

## Quick start

Install the Node.js version from [`.nvmrc`](./.nvmrc), then:

```bash
git clone https://github.com/forepath/one.git
cd one
npm install

# Run a landing page locally
npx nx serve forepath-frontend-landingpage
npx nx serve agenstra-frontend-landingpage
npx nx serve decabill-frontend-landingpage
```

Nx project names follow `<domain>-<type>-<name>` (for example `agenstra-backend-agent-manager`). Run `npx nx show projects` for the full list, or `npx nx graph` to explore dependencies.

## Repository layout

```text
apps/
  agenstra/      Agenstra apps: console, controller, manager, docs, landing page, desktop
  decabill/      Decabill apps: billing manager, billing console, docs, landing page
  forepath/      ForePath website, communication API, billing console
  shared/        Auth, MCP devkit and proxy, shared docs shell
libs/domains/
  <domain>/      Feature, data-access, UI, and utility libraries per domain
docs/            Product documentation (agenstra, decabill, forepath)
tools/           Generators, AI context, SBOM, release integrity, knowledge graph
```

Workspace tooling under [`tools/`](./tools/) covers [code generators](./tools/code/), [AI agent context](./tools/ai/), [release integrity](./tools/release-integrity/), and the [knowledge graph](./tools/graph/). Local port assignments are documented in [`docs/port-allocation.md`](./docs/port-allocation.md).

## Documentation

| Agenstra                                                                         | Decabill                                                                         | Workspace                                                                      |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [Overview](./docs/agenstra/en/README.md)                                         | [Overview](./docs/decabill/en/README.md)                                         | [Contributing guide](./CONTRIBUTING.md)                                        |
| [Getting started](./docs/agenstra/en/getting-started.md)                         | [Getting started](./docs/decabill/en/getting-started.md)                         | [Security policy](./SECURITY.md)                                               |
| [Architecture](./docs/agenstra/en/architecture/system-overview.md)               | [Architecture](./docs/decabill/en/architecture/system-overview.md)               | [Vulnerability disclosure](https://forepath.io/legal/vulnerability-disclosure) |
| [Components](./docs/agenstra/en/architecture/components.md)                      | [Docker deployment](./docs/decabill/en/deployment/docker-deployment.md)          | [Changelog](./CHANGELOG.md)                                                    |
| [Docker deployment](./docs/agenstra/en/deployment/docker-deployment.md)          | [Environment config](./docs/decabill/en/deployment/environment-configuration.md) | [Port allocation](./docs/port-allocation.md)                                   |
| [Environment config](./docs/agenstra/en/deployment/environment-configuration.md) | [API reference](./docs/decabill/en/api-reference/README.md)                      | [ForePath features](./docs/forepath/features/)                                 |
| [API reference](./docs/agenstra/en/api-reference/README.md)                      | [Security](./docs/decabill/en/security/README.md)                                |                                                                                |
| [Security](./docs/agenstra/en/security/README.md)                                | [Feature guides](./docs/decabill/en/features/)                                   |                                                                                |
| [Feature guides](./docs/agenstra/en/features/)                                   |                                                                                  |                                                                                |
| [Troubleshooting](./docs/agenstra/en/troubleshooting/common-issues.md)           |                                                                                  |                                                                                |

## License

The repository is open source under the **GNU Affero General Public License 3.0** (see [LICENSE](./LICENSE)). The advanced parts that we earn money with are under the **Business Source License 1.1**, and what only we run is **source available**. Every application, library and tool has its own `LICENSE` file. That file applies.

Copyright (c) 2025 IPvX UG (haftungsbeschränkt). Some configuration files originally came from Nx, see [NOTICE](./NOTICE). Versions that are already published keep the license they were published with.

<!-- licenses:start -->

<details>
<summary><b>Open: GNU AGPL 3.0</b></summary>

Whoever changes these parts and offers them to others, also over a network, has to share the changes. An additional permission in each file allows two things: to combine them with our other parts below, and to write extensions with a license of your choice, as long as they only use the host API.

- [`apps/agenstra/agent-context-mcp`](./apps/agenstra/agent-context-mcp/) ([LICENSE](./apps/agenstra/agent-context-mcp/LICENSE))
- [`apps/agenstra/backend-agent-manager`](./apps/agenstra/backend-agent-manager/) ([LICENSE](./apps/agenstra/backend-agent-manager/LICENSE))
- [`apps/decabill/backend-billing-manager`](./apps/decabill/backend-billing-manager/) ([LICENSE](./apps/decabill/backend-billing-manager/LICENSE))
- [`apps/shared/mcp-devkit`](./apps/shared/mcp-devkit/) ([LICENSE](./apps/shared/mcp-devkit/LICENSE))
- [`apps/shared/mcp-proxy`](./apps/shared/mcp-proxy/) ([LICENSE](./apps/shared/mcp-proxy/LICENSE))
- [`apps/shared/platform-authentication`](./apps/shared/platform-authentication/) ([LICENSE](./apps/shared/platform-authentication/LICENSE))
- [`libs/domains/agenstra/areas/agents/api`](./libs/domains/agenstra/areas/agents/api/) ([LICENSE](./libs/domains/agenstra/areas/agents/api/LICENSE))
- [`libs/domains/agenstra/areas/agents/manager`](./libs/domains/agenstra/areas/agents/manager/) ([LICENSE](./libs/domains/agenstra/areas/agents/manager/LICENSE))
- [`libs/domains/agenstra/areas/containers/api`](./libs/domains/agenstra/areas/containers/api/) ([LICENSE](./libs/domains/agenstra/areas/containers/api/LICENSE))
- [`libs/domains/agenstra/areas/containers/manager`](./libs/domains/agenstra/areas/containers/manager/) ([LICENSE](./libs/domains/agenstra/areas/containers/manager/LICENSE))
- [`libs/domains/agenstra/areas/notifications/api`](./libs/domains/agenstra/areas/notifications/api/) ([LICENSE](./libs/domains/agenstra/areas/notifications/api/LICENSE))
- [`libs/domains/agenstra/areas/provisioning/api`](./libs/domains/agenstra/areas/provisioning/api/) ([LICENSE](./libs/domains/agenstra/areas/provisioning/api/LICENSE))
- [`libs/domains/agenstra/areas/provisioning/controller`](./libs/domains/agenstra/areas/provisioning/controller/) ([LICENSE](./libs/domains/agenstra/areas/provisioning/controller/LICENSE))
- [`libs/domains/agenstra/areas/workspaces/api`](./libs/domains/agenstra/areas/workspaces/api/) ([LICENSE](./libs/domains/agenstra/areas/workspaces/api/LICENSE))
- [`libs/domains/agenstra/areas/workspaces/controller`](./libs/domains/agenstra/areas/workspaces/controller/) ([LICENSE](./libs/domains/agenstra/areas/workspaces/controller/LICENSE))
- [`libs/domains/agenstra/backend/feature-agent-manager`](./libs/domains/agenstra/backend/feature-agent-manager/) ([LICENSE](./libs/domains/agenstra/backend/feature-agent-manager/LICENSE))
- [`libs/domains/agenstra/backend/feature-isolation-lab`](./libs/domains/agenstra/backend/feature-isolation-lab/) ([LICENSE](./libs/domains/agenstra/backend/feature-isolation-lab/LICENSE))
- [`libs/domains/agenstra/backend/util-contributor-host`](./libs/domains/agenstra/backend/util-contributor-host/) ([LICENSE](./libs/domains/agenstra/backend/util-contributor-host/LICENSE))
- [`libs/domains/agenstra/backend/util-microvm-bridge`](./libs/domains/agenstra/backend/util-microvm-bridge/) ([LICENSE](./libs/domains/agenstra/backend/util-microvm-bridge/LICENSE))
- [`libs/domains/agenstra/contributors/atlassian/backend`](./libs/domains/agenstra/contributors/atlassian/backend/) ([LICENSE](./libs/domains/agenstra/contributors/atlassian/backend/LICENSE))
- [`libs/domains/agenstra/contributors/github/backend`](./libs/domains/agenstra/contributors/github/backend/) ([LICENSE](./libs/domains/agenstra/contributors/github/backend/LICENSE))
- [`libs/domains/agenstra/contributors/gitlab/backend`](./libs/domains/agenstra/contributors/gitlab/backend/) ([LICENSE](./libs/domains/agenstra/contributors/gitlab/backend/LICENSE))
- [`libs/domains/agenstra/contributors/jenkins/backend`](./libs/domains/agenstra/contributors/jenkins/backend/) ([LICENSE](./libs/domains/agenstra/contributors/jenkins/backend/LICENSE))
- [`libs/domains/agenstra/contributors/message-filters/manager`](./libs/domains/agenstra/contributors/message-filters/manager/) ([LICENSE](./libs/domains/agenstra/contributors/message-filters/manager/LICENSE))
- [`libs/domains/agenstra/contributors/opencode/manager`](./libs/domains/agenstra/contributors/opencode/manager/) ([LICENSE](./libs/domains/agenstra/contributors/opencode/manager/LICENSE))
- [`libs/domains/agenstra/frontend/util-configuration`](./libs/domains/agenstra/frontend/util-configuration/) ([LICENSE](./libs/domains/agenstra/frontend/util-configuration/LICENSE))
- [`libs/domains/agenstra/frontend/util-contributor-host`](./libs/domains/agenstra/frontend/util-contributor-host/) ([LICENSE](./libs/domains/agenstra/frontend/util-contributor-host/LICENSE))
- [`libs/domains/agenstra/shared/util-opencode-config`](./libs/domains/agenstra/shared/util-opencode-config/) ([LICENSE](./libs/domains/agenstra/shared/util-opencode-config/LICENSE))
- [`libs/domains/agenstra/shared/util-opencode-mcp-servers`](./libs/domains/agenstra/shared/util-opencode-mcp-servers/) ([LICENSE](./libs/domains/agenstra/shared/util-opencode-mcp-servers/LICENSE))
- [`libs/domains/agenstra/shared/util-opencode-providers`](./libs/domains/agenstra/shared/util-opencode-providers/) ([LICENSE](./libs/domains/agenstra/shared/util-opencode-providers/LICENSE))
- [`libs/domains/decabill/areas/documents/api`](./libs/domains/decabill/areas/documents/api/) ([LICENSE](./libs/domains/decabill/areas/documents/api/LICENSE))
- [`libs/domains/decabill/areas/documents/backend`](./libs/domains/decabill/areas/documents/backend/) ([LICENSE](./libs/domains/decabill/areas/documents/backend/LICENSE))
- [`libs/domains/decabill/areas/files/api`](./libs/domains/decabill/areas/files/api/) ([LICENSE](./libs/domains/decabill/areas/files/api/LICENSE))
- [`libs/domains/decabill/areas/files/backend`](./libs/domains/decabill/areas/files/backend/) ([LICENSE](./libs/domains/decabill/areas/files/backend/LICENSE))
- [`libs/domains/decabill/areas/notifications/api`](./libs/domains/decabill/areas/notifications/api/) ([LICENSE](./libs/domains/decabill/areas/notifications/api/LICENSE))
- [`libs/domains/decabill/areas/notifications/backend`](./libs/domains/decabill/areas/notifications/backend/) ([LICENSE](./libs/domains/decabill/areas/notifications/backend/LICENSE))
- [`libs/domains/decabill/areas/output/api`](./libs/domains/decabill/areas/output/api/) ([LICENSE](./libs/domains/decabill/areas/output/api/LICENSE))
- [`libs/domains/decabill/areas/output/backend`](./libs/domains/decabill/areas/output/backend/) ([LICENSE](./libs/domains/decabill/areas/output/backend/LICENSE))
- [`libs/domains/decabill/areas/platform/api`](./libs/domains/decabill/areas/platform/api/) ([LICENSE](./libs/domains/decabill/areas/platform/api/LICENSE))
- [`libs/domains/decabill/areas/platform/backend`](./libs/domains/decabill/areas/platform/backend/) ([LICENSE](./libs/domains/decabill/areas/platform/backend/LICENSE))
- [`libs/domains/decabill/areas/profiles/api`](./libs/domains/decabill/areas/profiles/api/) ([LICENSE](./libs/domains/decabill/areas/profiles/api/LICENSE))
- [`libs/domains/decabill/areas/profiles/backend`](./libs/domains/decabill/areas/profiles/backend/) ([LICENSE](./libs/domains/decabill/areas/profiles/backend/LICENSE))
- [`libs/domains/decabill/areas/search/api`](./libs/domains/decabill/areas/search/api/) ([LICENSE](./libs/domains/decabill/areas/search/api/LICENSE))
- [`libs/domains/decabill/areas/search/backend`](./libs/domains/decabill/areas/search/backend/) ([LICENSE](./libs/domains/decabill/areas/search/backend/LICENSE))
- [`libs/domains/decabill/areas/signing/api`](./libs/domains/decabill/areas/signing/api/) ([LICENSE](./libs/domains/decabill/areas/signing/api/LICENSE))
- [`libs/domains/decabill/areas/signing/backend`](./libs/domains/decabill/areas/signing/backend/) ([LICENSE](./libs/domains/decabill/areas/signing/backend/LICENSE))
- [`libs/domains/decabill/areas/tax-currency/api`](./libs/domains/decabill/areas/tax-currency/api/) ([LICENSE](./libs/domains/decabill/areas/tax-currency/api/LICENSE))
- [`libs/domains/decabill/areas/tax-currency/backend`](./libs/domains/decabill/areas/tax-currency/backend/) ([LICENSE](./libs/domains/decabill/areas/tax-currency/backend/LICENSE))
- [`libs/domains/decabill/backend/feature-billing-manager`](./libs/domains/decabill/backend/feature-billing-manager/) ([LICENSE](./libs/domains/decabill/backend/feature-billing-manager/LICENSE))
- [`libs/domains/decabill/backend/util-billing-access`](./libs/domains/decabill/backend/util-billing-access/) ([LICENSE](./libs/domains/decabill/backend/util-billing-access/LICENSE))
- [`libs/domains/decabill/backend/util-booking-date`](./libs/domains/decabill/backend/util-booking-date/) ([LICENSE](./libs/domains/decabill/backend/util-booking-date/LICENSE))
- [`libs/domains/decabill/backend/util-contributor-host`](./libs/domains/decabill/backend/util-contributor-host/) ([LICENSE](./libs/domains/decabill/backend/util-contributor-host/LICENSE))
- [`libs/domains/decabill/backend/util-tenant-query`](./libs/domains/decabill/backend/util-tenant-query/) ([LICENSE](./libs/domains/decabill/backend/util-tenant-query/LICENSE))
- [`libs/domains/decabill/contributors/accounting-at/backend`](./libs/domains/decabill/contributors/accounting-at/backend/) ([LICENSE](./libs/domains/decabill/contributors/accounting-at/backend/LICENSE))
- [`libs/domains/decabill/contributors/accounting-be/backend`](./libs/domains/decabill/contributors/accounting-be/backend/) ([LICENSE](./libs/domains/decabill/contributors/accounting-be/backend/LICENSE))
- [`libs/domains/decabill/contributors/accounting-ch/backend`](./libs/domains/decabill/contributors/accounting-ch/backend/) ([LICENSE](./libs/domains/decabill/contributors/accounting-ch/backend/LICENSE))
- [`libs/domains/decabill/contributors/accounting-de/backend`](./libs/domains/decabill/contributors/accounting-de/backend/) ([LICENSE](./libs/domains/decabill/contributors/accounting-de/backend/LICENSE))
- [`libs/domains/decabill/contributors/accounting-es/backend`](./libs/domains/decabill/contributors/accounting-es/backend/) ([LICENSE](./libs/domains/decabill/contributors/accounting-es/backend/LICENSE))
- [`libs/domains/decabill/contributors/accounting-fr/backend`](./libs/domains/decabill/contributors/accounting-fr/backend/) ([LICENSE](./libs/domains/decabill/contributors/accounting-fr/backend/LICENSE))
- [`libs/domains/decabill/contributors/accounting-gb/backend`](./libs/domains/decabill/contributors/accounting-gb/backend/) ([LICENSE](./libs/domains/decabill/contributors/accounting-gb/backend/LICENSE))
- [`libs/domains/decabill/contributors/accounting-it/backend`](./libs/domains/decabill/contributors/accounting-it/backend/) ([LICENSE](./libs/domains/decabill/contributors/accounting-it/backend/LICENSE))
- [`libs/domains/decabill/contributors/accounting-lu/backend`](./libs/domains/decabill/contributors/accounting-lu/backend/) ([LICENSE](./libs/domains/decabill/contributors/accounting-lu/backend/LICENSE))
- [`libs/domains/decabill/contributors/accounting-nl/backend`](./libs/domains/decabill/contributors/accounting-nl/backend/) ([LICENSE](./libs/domains/decabill/contributors/accounting-nl/backend/LICENSE))
- [`libs/domains/decabill/contributors/agenstra-controller/backend`](./libs/domains/decabill/contributors/agenstra-controller/backend/) ([LICENSE](./libs/domains/decabill/contributors/agenstra-controller/backend/LICENSE))
- [`libs/domains/decabill/contributors/agenstra-manager/backend`](./libs/domains/decabill/contributors/agenstra-manager/backend/) ([LICENSE](./libs/domains/decabill/contributors/agenstra-manager/backend/LICENSE))
- [`libs/domains/decabill/contributors/application-store/api`](./libs/domains/decabill/contributors/application-store/api/) ([LICENSE](./libs/domains/decabill/contributors/application-store/api/LICENSE))
- [`libs/domains/decabill/contributors/cloudflare-registrar/backend`](./libs/domains/decabill/contributors/cloudflare-registrar/backend/) ([LICENSE](./libs/domains/decabill/contributors/cloudflare-registrar/backend/LICENSE))
- [`libs/domains/decabill/contributors/cloudflare/backend`](./libs/domains/decabill/contributors/cloudflare/backend/) ([LICENSE](./libs/domains/decabill/contributors/cloudflare/backend/LICENSE))
- [`libs/domains/decabill/contributors/container-manager/api`](./libs/domains/decabill/contributors/container-manager/api/) ([LICENSE](./libs/domains/decabill/contributors/container-manager/api/LICENSE))
- [`libs/domains/decabill/contributors/decabill-billing/backend`](./libs/domains/decabill/contributors/decabill-billing/backend/) ([LICENSE](./libs/domains/decabill/contributors/decabill-billing/backend/LICENSE))
- [`libs/domains/decabill/contributors/deutsche-post/backend`](./libs/domains/decabill/contributors/deutsche-post/backend/) ([LICENSE](./libs/domains/decabill/contributors/deutsche-post/backend/LICENSE))
- [`libs/domains/decabill/contributors/dhl/backend`](./libs/domains/decabill/contributors/dhl/backend/) ([LICENSE](./libs/domains/decabill/contributors/dhl/backend/LICENSE))
- [`libs/domains/decabill/contributors/dns-manager/api`](./libs/domains/decabill/contributors/dns-manager/api/) ([LICENSE](./libs/domains/decabill/contributors/dns-manager/api/LICENSE))
- [`libs/domains/decabill/contributors/dpd/backend`](./libs/domains/decabill/contributors/dpd/backend/) ([LICENSE](./libs/domains/decabill/contributors/dpd/backend/LICENSE))
- [`libs/domains/decabill/contributors/dynadot/backend`](./libs/domains/decabill/contributors/dynadot/backend/) ([LICENSE](./libs/domains/decabill/contributors/dynadot/backend/LICENSE))
- [`libs/domains/decabill/contributors/fedex/backend`](./libs/domains/decabill/contributors/fedex/backend/) ([LICENSE](./libs/domains/decabill/contributors/fedex/backend/LICENSE))
- [`libs/domains/decabill/contributors/gls/backend`](./libs/domains/decabill/contributors/gls/backend/) ([LICENSE](./libs/domains/decabill/contributors/gls/backend/LICENSE))
- [`libs/domains/decabill/contributors/hermes/backend`](./libs/domains/decabill/contributors/hermes/backend/) ([LICENSE](./libs/domains/decabill/contributors/hermes/backend/LICENSE))
- [`libs/domains/decabill/contributors/interconnect/api`](./libs/domains/decabill/contributors/interconnect/api/) ([LICENSE](./libs/domains/decabill/contributors/interconnect/api/LICENSE))
- [`libs/domains/decabill/contributors/manual-collection/backend`](./libs/domains/decabill/contributors/manual-collection/backend/) ([LICENSE](./libs/domains/decabill/contributors/manual-collection/backend/LICENSE))
- [`libs/domains/decabill/contributors/network-manager/api`](./libs/domains/decabill/contributors/network-manager/api/) ([LICENSE](./libs/domains/decabill/contributors/network-manager/api/LICENSE))
- [`libs/domains/decabill/contributors/opensrs/backend`](./libs/domains/decabill/contributors/opensrs/backend/) ([LICENSE](./libs/domains/decabill/contributors/opensrs/backend/LICENSE))
- [`libs/domains/decabill/contributors/pingen/backend`](./libs/domains/decabill/contributors/pingen/backend/) ([LICENSE](./libs/domains/decabill/contributors/pingen/backend/LICENSE))
- [`libs/domains/decabill/contributors/resellerinterface/backend`](./libs/domains/decabill/contributors/resellerinterface/backend/) ([LICENSE](./libs/domains/decabill/contributors/resellerinterface/backend/LICENSE))
- [`libs/domains/decabill/contributors/stripe/backend`](./libs/domains/decabill/contributors/stripe/backend/) ([LICENSE](./libs/domains/decabill/contributors/stripe/backend/LICENSE))
- [`libs/domains/decabill/contributors/ups/backend`](./libs/domains/decabill/contributors/ups/backend/) ([LICENSE](./libs/domains/decabill/contributors/ups/backend/LICENSE))
- [`libs/domains/decabill/frontend/util-configuration`](./libs/domains/decabill/frontend/util-configuration/) ([LICENSE](./libs/domains/decabill/frontend/util-configuration/LICENSE))
- [`libs/domains/decabill/frontend/util-contributor-host`](./libs/domains/decabill/frontend/util-contributor-host/) ([LICENSE](./libs/domains/decabill/frontend/util-contributor-host/LICENSE))
- [`libs/domains/decabill/shared/util-app-store`](./libs/domains/decabill/shared/util-app-store/) ([LICENSE](./libs/domains/decabill/shared/util-app-store/LICENSE))
- [`libs/domains/decabill/shared/util-node-agent-protocol`](./libs/domains/decabill/shared/util-node-agent-protocol/) ([LICENSE](./libs/domains/decabill/shared/util-node-agent-protocol/LICENSE))
- [`libs/domains/identity/backend/feature-auth`](./libs/domains/identity/backend/feature-auth/) ([LICENSE](./libs/domains/identity/backend/feature-auth/LICENSE))
- [`libs/domains/identity/backend/feature-mcp`](./libs/domains/identity/backend/feature-mcp/) ([LICENSE](./libs/domains/identity/backend/feature-mcp/LICENSE))
- [`libs/domains/identity/backend/util-auth`](./libs/domains/identity/backend/util-auth/) ([LICENSE](./libs/domains/identity/backend/util-auth/LICENSE))
- [`libs/domains/identity/frontend/data-access-auth`](./libs/domains/identity/frontend/data-access-auth/) ([LICENSE](./libs/domains/identity/frontend/data-access-auth/LICENSE))
- [`libs/domains/identity/frontend/feature-auth`](./libs/domains/identity/frontend/feature-auth/) ([LICENSE](./libs/domains/identity/frontend/feature-auth/LICENSE))
- [`libs/domains/identity/frontend/util-auth`](./libs/domains/identity/frontend/util-auth/) ([LICENSE](./libs/domains/identity/frontend/util-auth/LICENSE))
- [`libs/domains/shared/areas/notification-delivery/api`](./libs/domains/shared/areas/notification-delivery/api/) ([LICENSE](./libs/domains/shared/areas/notification-delivery/api/LICENSE))
- [`libs/domains/shared/areas/notification-delivery/backend`](./libs/domains/shared/areas/notification-delivery/backend/) ([LICENSE](./libs/domains/shared/areas/notification-delivery/backend/LICENSE))
- [`libs/domains/shared/areas/notification-delivery/console`](./libs/domains/shared/areas/notification-delivery/console/) ([LICENSE](./libs/domains/shared/areas/notification-delivery/console/LICENSE))
- [`libs/domains/shared/areas/packages/api`](./libs/domains/shared/areas/packages/api/) ([LICENSE](./libs/domains/shared/areas/packages/api/LICENSE))
- [`libs/domains/shared/areas/packages/backend`](./libs/domains/shared/areas/packages/backend/) ([LICENSE](./libs/domains/shared/areas/packages/backend/LICENSE))
- [`libs/domains/shared/areas/packages/console`](./libs/domains/shared/areas/packages/console/) ([LICENSE](./libs/domains/shared/areas/packages/console/LICENSE))
- [`libs/domains/shared/areas/queues/api`](./libs/domains/shared/areas/queues/api/) ([LICENSE](./libs/domains/shared/areas/queues/api/LICENSE))
- [`libs/domains/shared/areas/queues/backend`](./libs/domains/shared/areas/queues/backend/) ([LICENSE](./libs/domains/shared/areas/queues/backend/LICENSE))
- [`libs/domains/shared/areas/queues/console`](./libs/domains/shared/areas/queues/console/) ([LICENSE](./libs/domains/shared/areas/queues/console/LICENSE))
- [`libs/domains/shared/areas/search-index/api`](./libs/domains/shared/areas/search-index/api/) ([LICENSE](./libs/domains/shared/areas/search-index/api/LICENSE))
- [`libs/domains/shared/areas/search-index/backend`](./libs/domains/shared/areas/search-index/backend/) ([LICENSE](./libs/domains/shared/areas/search-index/backend/LICENSE))
- [`libs/domains/shared/areas/settings/api`](./libs/domains/shared/areas/settings/api/) ([LICENSE](./libs/domains/shared/areas/settings/api/LICENSE))
- [`libs/domains/shared/areas/settings/backend`](./libs/domains/shared/areas/settings/backend/) ([LICENSE](./libs/domains/shared/areas/settings/backend/LICENSE))
- [`libs/domains/shared/areas/settings/console`](./libs/domains/shared/areas/settings/console/) ([LICENSE](./libs/domains/shared/areas/settings/console/LICENSE))
- [`libs/domains/shared/backend/feature-action-center`](./libs/domains/shared/backend/feature-action-center/) ([LICENSE](./libs/domains/shared/backend/feature-action-center/LICENSE))
- [`libs/domains/shared/backend/feature-agent-harness`](./libs/domains/shared/backend/feature-agent-harness/) ([LICENSE](./libs/domains/shared/backend/feature-agent-harness/LICENSE))
- [`libs/domains/shared/backend/feature-monitoring`](./libs/domains/shared/backend/feature-monitoring/) ([LICENSE](./libs/domains/shared/backend/feature-monitoring/LICENSE))
- [`libs/domains/shared/backend/feature-notifications`](./libs/domains/shared/backend/feature-notifications/) ([LICENSE](./libs/domains/shared/backend/feature-notifications/LICENSE))
- [`libs/domains/shared/backend/feature-updates`](./libs/domains/shared/backend/feature-updates/) ([LICENSE](./libs/domains/shared/backend/feature-updates/LICENSE))
- [`libs/domains/shared/backend/util-access`](./libs/domains/shared/backend/util-access/) ([LICENSE](./libs/domains/shared/backend/util-access/LICENSE))
- [`libs/domains/shared/backend/util-cloud-providers`](./libs/domains/shared/backend/util-cloud-providers/) ([LICENSE](./libs/domains/shared/backend/util-cloud-providers/LICENSE))
- [`libs/domains/shared/backend/util-container-runtime`](./libs/domains/shared/backend/util-container-runtime/) ([LICENSE](./libs/domains/shared/backend/util-container-runtime/LICENSE))
- [`libs/domains/shared/backend/util-contributor-packages`](./libs/domains/shared/backend/util-contributor-packages/) ([LICENSE](./libs/domains/shared/backend/util-contributor-packages/LICENSE))
- [`libs/domains/shared/backend/util-contributors`](./libs/domains/shared/backend/util-contributors/) ([LICENSE](./libs/domains/shared/backend/util-contributors/LICENSE))
- [`libs/domains/shared/backend/util-crypto`](./libs/domains/shared/backend/util-crypto/) ([LICENSE](./libs/domains/shared/backend/util-crypto/LICENSE))
- [`libs/domains/shared/backend/util-currency-input`](./libs/domains/shared/backend/util-currency-input/) ([LICENSE](./libs/domains/shared/backend/util-currency-input/LICENSE))
- [`libs/domains/shared/backend/util-database`](./libs/domains/shared/backend/util-database/) ([LICENSE](./libs/domains/shared/backend/util-database/LICENSE))
- [`libs/domains/shared/backend/util-dynamic-provider-registry`](./libs/domains/shared/backend/util-dynamic-provider-registry/) ([LICENSE](./libs/domains/shared/backend/util-dynamic-provider-registry/LICENSE))
- [`libs/domains/shared/backend/util-email`](./libs/domains/shared/backend/util-email/) ([LICENSE](./libs/domains/shared/backend/util-email/LICENSE))
- [`libs/domains/shared/backend/util-file-storage`](./libs/domains/shared/backend/util-file-storage/) ([LICENSE](./libs/domains/shared/backend/util-file-storage/LICENSE))
- [`libs/domains/shared/backend/util-hostnames`](./libs/domains/shared/backend/util-hostnames/) ([LICENSE](./libs/domains/shared/backend/util-hostnames/LICENSE))
- [`libs/domains/shared/backend/util-html-pdf`](./libs/domains/shared/backend/util-html-pdf/) ([LICENSE](./libs/domains/shared/backend/util-html-pdf/LICENSE))
- [`libs/domains/shared/backend/util-http-context`](./libs/domains/shared/backend/util-http-context/) ([LICENSE](./libs/domains/shared/backend/util-http-context/LICENSE))
- [`libs/domains/shared/backend/util-i18n`](./libs/domains/shared/backend/util-i18n/) ([LICENSE](./libs/domains/shared/backend/util-i18n/LICENSE))
- [`libs/domains/shared/backend/util-keyed-queue`](./libs/domains/shared/backend/util-keyed-queue/) ([LICENSE](./libs/domains/shared/backend/util-keyed-queue/LICENSE))
- [`libs/domains/shared/backend/util-live`](./libs/domains/shared/backend/util-live/) ([LICENSE](./libs/domains/shared/backend/util-live/LICENSE))
- [`libs/domains/shared/backend/util-opensearch`](./libs/domains/shared/backend/util-opensearch/) ([LICENSE](./libs/domains/shared/backend/util-opensearch/LICENSE))
- [`libs/domains/shared/backend/util-otel`](./libs/domains/shared/backend/util-otel/) ([LICENSE](./libs/domains/shared/backend/util-otel/LICENSE))
- [`libs/domains/shared/backend/util-provisioning-geography`](./libs/domains/shared/backend/util-provisioning-geography/) ([LICENSE](./libs/domains/shared/backend/util-provisioning-geography/LICENSE))
- [`libs/domains/shared/backend/util-queue`](./libs/domains/shared/backend/util-queue/) ([LICENSE](./libs/domains/shared/backend/util-queue/LICENSE))
- [`libs/domains/shared/backend/util-redis-cache`](./libs/domains/shared/backend/util-redis-cache/) ([LICENSE](./libs/domains/shared/backend/util-redis-cache/LICENSE))
- [`libs/domains/shared/backend/util-safe-xml`](./libs/domains/shared/backend/util-safe-xml/) ([LICENSE](./libs/domains/shared/backend/util-safe-xml/LICENSE))
- [`libs/domains/shared/backend/util-security`](./libs/domains/shared/backend/util-security/) ([LICENSE](./libs/domains/shared/backend/util-security/LICENSE))
- [`libs/domains/shared/backend/util-settings-overrides`](./libs/domains/shared/backend/util-settings-overrides/) ([LICENSE](./libs/domains/shared/backend/util-settings-overrides/LICENSE))
- [`libs/domains/shared/backend/util-tcp-port`](./libs/domains/shared/backend/util-tcp-port/) ([LICENSE](./libs/domains/shared/backend/util-tcp-port/LICENSE))
- [`libs/domains/shared/backend/util-versions`](./libs/domains/shared/backend/util-versions/) ([LICENSE](./libs/domains/shared/backend/util-versions/LICENSE))
- [`libs/domains/shared/backend/util-vnc-websocket`](./libs/domains/shared/backend/util-vnc-websocket/) ([LICENSE](./libs/domains/shared/backend/util-vnc-websocket/LICENSE))
- [`libs/domains/shared/backend/util-webhook`](./libs/domains/shared/backend/util-webhook/) ([LICENSE](./libs/domains/shared/backend/util-webhook/LICENSE))
- [`libs/domains/shared/contributors/aws/backend`](./libs/domains/shared/contributors/aws/backend/) ([LICENSE](./libs/domains/shared/contributors/aws/backend/LICENSE))
- [`libs/domains/shared/contributors/azure/backend`](./libs/domains/shared/contributors/azure/backend/) ([LICENSE](./libs/domains/shared/contributors/azure/backend/LICENSE))
- [`libs/domains/shared/contributors/dataforest/backend`](./libs/domains/shared/contributors/dataforest/backend/) ([LICENSE](./libs/domains/shared/contributors/dataforest/backend/LICENSE))
- [`libs/domains/shared/contributors/digital-ocean/backend`](./libs/domains/shared/contributors/digital-ocean/backend/) ([LICENSE](./libs/domains/shared/contributors/digital-ocean/backend/LICENSE))
- [`libs/domains/shared/contributors/hetzner/backend`](./libs/domains/shared/contributors/hetzner/backend/) ([LICENSE](./libs/domains/shared/contributors/hetzner/backend/LICENSE))
- [`libs/domains/shared/contributors/linode/backend`](./libs/domains/shared/contributors/linode/backend/) ([LICENSE](./libs/domains/shared/contributors/linode/backend/LICENSE))
- [`libs/domains/shared/contributors/vultr/backend`](./libs/domains/shared/contributors/vultr/backend/) ([LICENSE](./libs/domains/shared/contributors/vultr/backend/LICENSE))
- [`libs/domains/shared/frontend/data-access-action-center`](./libs/domains/shared/frontend/data-access-action-center/) ([LICENSE](./libs/domains/shared/frontend/data-access-action-center/LICENSE))
- [`libs/domains/shared/frontend/data-access-agent-harness`](./libs/domains/shared/frontend/data-access-agent-harness/) ([LICENSE](./libs/domains/shared/frontend/data-access-agent-harness/LICENSE))
- [`libs/domains/shared/frontend/data-access-communication`](./libs/domains/shared/frontend/data-access-communication/) ([LICENSE](./libs/domains/shared/frontend/data-access-communication/LICENSE))
- [`libs/domains/shared/frontend/data-access-notification-center`](./libs/domains/shared/frontend/data-access-notification-center/) ([LICENSE](./libs/domains/shared/frontend/data-access-notification-center/LICENSE))
- [`libs/domains/shared/frontend/data-access-updates`](./libs/domains/shared/frontend/data-access-updates/) ([LICENSE](./libs/domains/shared/frontend/data-access-updates/LICENSE))
- [`libs/domains/shared/frontend/feature-action-center`](./libs/domains/shared/frontend/feature-action-center/) ([LICENSE](./libs/domains/shared/frontend/feature-action-center/LICENSE))
- [`libs/domains/shared/frontend/feature-landingpage`](./libs/domains/shared/frontend/feature-landingpage/) ([LICENSE](./libs/domains/shared/frontend/feature-landingpage/LICENSE))
- [`libs/domains/shared/frontend/feature-notification-center`](./libs/domains/shared/frontend/feature-notification-center/) ([LICENSE](./libs/domains/shared/frontend/feature-notification-center/LICENSE))
- [`libs/domains/shared/frontend/feature-updates`](./libs/domains/shared/frontend/feature-updates/) ([LICENSE](./libs/domains/shared/frontend/feature-updates/LICENSE))
- [`libs/domains/shared/frontend/ui-charts`](./libs/domains/shared/frontend/ui-charts/) ([LICENSE](./libs/domains/shared/frontend/ui-charts/LICENSE))
- [`libs/domains/shared/frontend/ui-code-editor`](./libs/domains/shared/frontend/ui-code-editor/) ([LICENSE](./libs/domains/shared/frontend/ui-code-editor/LICENSE))
- [`libs/domains/shared/frontend/ui-components`](./libs/domains/shared/frontend/ui-components/) ([LICENSE](./libs/domains/shared/frontend/ui-components/LICENSE))
- [`libs/domains/shared/frontend/util-access`](./libs/domains/shared/frontend/util-access/) ([LICENSE](./libs/domains/shared/frontend/util-access/LICENSE))
- [`libs/domains/shared/frontend/util-configuration`](./libs/domains/shared/frontend/util-configuration/) ([LICENSE](./libs/domains/shared/frontend/util-configuration/LICENSE))
- [`libs/domains/shared/frontend/util-contributor-loader`](./libs/domains/shared/frontend/util-contributor-loader/) ([LICENSE](./libs/domains/shared/frontend/util-contributor-loader/LICENSE))
- [`libs/domains/shared/frontend/util-contributor-ui`](./libs/domains/shared/frontend/util-contributor-ui/) ([LICENSE](./libs/domains/shared/frontend/util-contributor-ui/LICENSE))
- [`libs/domains/shared/frontend/util-cookie-consent`](./libs/domains/shared/frontend/util-cookie-consent/) ([LICENSE](./libs/domains/shared/frontend/util-cookie-consent/LICENSE))
- [`libs/domains/shared/frontend/util-docs-parser`](./libs/domains/shared/frontend/util-docs-parser/) ([LICENSE](./libs/domains/shared/frontend/util-docs-parser/LICENSE))
- [`libs/domains/shared/frontend/util-download`](./libs/domains/shared/frontend/util-download/) ([LICENSE](./libs/domains/shared/frontend/util-download/LICENSE))
- [`libs/domains/shared/frontend/util-express-server`](./libs/domains/shared/frontend/util-express-server/) ([LICENSE](./libs/domains/shared/frontend/util-express-server/LICENSE))
- [`libs/domains/shared/frontend/util-live`](./libs/domains/shared/frontend/util-live/) ([LICENSE](./libs/domains/shared/frontend/util-live/LICENSE))
- [`libs/domains/shared/frontend/util-loading-indicator`](./libs/domains/shared/frontend/util-loading-indicator/) ([LICENSE](./libs/domains/shared/frontend/util-loading-indicator/LICENSE))
- [`libs/domains/shared/frontend/util-meta`](./libs/domains/shared/frontend/util-meta/) ([LICENSE](./libs/domains/shared/frontend/util-meta/LICENSE))
- [`libs/domains/shared/frontend/util-modal-flow`](./libs/domains/shared/frontend/util-modal-flow/) ([LICENSE](./libs/domains/shared/frontend/util-modal-flow/LICENSE))
- [`libs/domains/shared/frontend/util-monaco`](./libs/domains/shared/frontend/util-monaco/) ([LICENSE](./libs/domains/shared/frontend/util-monaco/LICENSE))
- [`libs/domains/shared/frontend/util-number-input`](./libs/domains/shared/frontend/util-number-input/) ([LICENSE](./libs/domains/shared/frontend/util-number-input/LICENSE))
- [`libs/domains/shared/frontend/util-provisioning-geography`](./libs/domains/shared/frontend/util-provisioning-geography/) ([LICENSE](./libs/domains/shared/frontend/util-provisioning-geography/LICENSE))
- [`libs/domains/shared/frontend/util-runtime-config-server`](./libs/domains/shared/frontend/util-runtime-config-server/) ([LICENSE](./libs/domains/shared/frontend/util-runtime-config-server/LICENSE))
- [`libs/domains/shared/frontend/util-theme`](./libs/domains/shared/frontend/util-theme/) ([LICENSE](./libs/domains/shared/frontend/util-theme/LICENSE))
- [`libs/domains/shared/frontend/util-versions`](./libs/domains/shared/frontend/util-versions/) ([LICENSE](./libs/domains/shared/frontend/util-versions/LICENSE))
- [`libs/domains/shared/shared/util-agent-harness`](./libs/domains/shared/shared/util-agent-harness/) ([LICENSE](./libs/domains/shared/shared/util-agent-harness/LICENSE))
- [`libs/domains/shared/shared/util-barcode`](./libs/domains/shared/shared/util-barcode/) ([LICENSE](./libs/domains/shared/shared/util-barcode/LICENSE))
- [`libs/domains/shared/shared/util-checkbox-tasks`](./libs/domains/shared/shared/util-checkbox-tasks/) ([LICENSE](./libs/domains/shared/shared/util-checkbox-tasks/LICENSE))
- [`libs/domains/shared/shared/util-contributor-contract`](./libs/domains/shared/shared/util-contributor-contract/) ([LICENSE](./libs/domains/shared/shared/util-contributor-contract/LICENSE))
- [`libs/domains/shared/shared/util-currency`](./libs/domains/shared/shared/util-currency/) ([LICENSE](./libs/domains/shared/shared/util-currency/LICENSE))
- [`libs/domains/shared/shared/util-iso-dates`](./libs/domains/shared/shared/util-iso-dates/) ([LICENSE](./libs/domains/shared/shared/util-iso-dates/LICENSE))
- [`libs/domains/shared/shared/util-network-address`](./libs/domains/shared/shared/util-network-address/) ([LICENSE](./libs/domains/shared/shared/util-network-address/LICENSE))
- [`libs/domains/shared/shared/util-otel-core`](./libs/domains/shared/shared/util-otel-core/) ([LICENSE](./libs/domains/shared/shared/util-otel-core/LICENSE))
- [`libs/domains/shared/shared/util-release-keys`](./libs/domains/shared/shared/util-release-keys/) ([LICENSE](./libs/domains/shared/shared/util-release-keys/LICENSE))
- [`libs/domains/shared/shared/util-release-signing`](./libs/domains/shared/shared/util-release-signing/) ([LICENSE](./libs/domains/shared/shared/util-release-signing/LICENSE))
- [`libs/domains/shared/shared/util-security`](./libs/domains/shared/shared/util-security/) ([LICENSE](./libs/domains/shared/shared/util-security/LICENSE))
- [`tools/agent`](./tools/agent/) ([LICENSE](./tools/agent/LICENSE))
- [`tools/ai`](./tools/ai/) ([LICENSE](./tools/ai/LICENSE))
- [`tools/api-description`](./tools/api-description/) ([LICENSE](./tools/api-description/LICENSE))
- [`tools/code`](./tools/code/) ([LICENSE](./tools/code/LICENSE))
- [`tools/desktop-release`](./tools/desktop-release/) ([LICENSE](./tools/desktop-release/LICENSE))
- [`tools/docs`](./tools/docs/) ([LICENSE](./tools/docs/LICENSE))
- [`tools/e2e`](./tools/e2e/) ([LICENSE](./tools/e2e/LICENSE))
- [`tools/eslint-rules`](./tools/eslint-rules/) ([LICENSE](./tools/eslint-rules/LICENSE))
- [`tools/graph`](./tools/graph/) ([LICENSE](./tools/graph/LICENSE))
- [`tools/release-integrity`](./tools/release-integrity/) ([LICENSE](./tools/release-integrity/LICENSE))
- [`tools/sbom`](./tools/sbom/) ([LICENSE](./tools/sbom/LICENSE))
- [`tools/seo`](./tools/seo/) ([LICENSE](./tools/seo/LICENSE))
- [`tools/structure`](./tools/structure/) ([LICENSE](./tools/structure/LICENSE))

</details>

<details>
<summary><b>Commercial: Business Source License 1.1</b></summary>

Free in production for companies with total finances up to €2,000,000 per year. Everyone else needs a commercial license for production. Each version becomes AGPL 3.0 three years after its release.

- [`apps/agenstra/backend-agent-controller`](./apps/agenstra/backend-agent-controller/) ([LICENSE](./apps/agenstra/backend-agent-controller/LICENSE))
- [`apps/agenstra/frontend-agent-console`](./apps/agenstra/frontend-agent-console/) ([LICENSE](./apps/agenstra/frontend-agent-console/LICENSE))
- [`apps/agenstra/native-agent-console`](./apps/agenstra/native-agent-console/) ([LICENSE](./apps/agenstra/native-agent-console/LICENSE))
- [`apps/decabill/backend-node-agent`](./apps/decabill/backend-node-agent/) ([LICENSE](./apps/decabill/backend-node-agent/LICENSE))
- [`apps/decabill/frontend-billing-console`](./apps/decabill/frontend-billing-console/) ([LICENSE](./apps/decabill/frontend-billing-console/LICENSE))
- [`apps/decabill/native-billing-console`](./apps/decabill/native-billing-console/) ([LICENSE](./apps/decabill/native-billing-console/LICENSE))
- [`libs/domains/agenstra/areas/notifications/console`](./libs/domains/agenstra/areas/notifications/console/) ([LICENSE](./libs/domains/agenstra/areas/notifications/console/LICENSE))
- [`libs/domains/agenstra/areas/notifications/controller`](./libs/domains/agenstra/areas/notifications/controller/) ([LICENSE](./libs/domains/agenstra/areas/notifications/controller/LICENSE))
- [`libs/domains/agenstra/backend/feature-agent-controller`](./libs/domains/agenstra/backend/feature-agent-controller/) ([LICENSE](./libs/domains/agenstra/backend/feature-agent-controller/LICENSE))
- [`libs/domains/agenstra/contributors/opencode/console`](./libs/domains/agenstra/contributors/opencode/console/) ([LICENSE](./libs/domains/agenstra/contributors/opencode/console/LICENSE))
- [`libs/domains/agenstra/contributors/opencode/controller`](./libs/domains/agenstra/contributors/opencode/controller/) ([LICENSE](./libs/domains/agenstra/contributors/opencode/controller/LICENSE))
- [`libs/domains/agenstra/frontend/data-access-agent-console`](./libs/domains/agenstra/frontend/data-access-agent-console/) ([LICENSE](./libs/domains/agenstra/frontend/data-access-agent-console/LICENSE))
- [`libs/domains/agenstra/frontend/feature-agent-console`](./libs/domains/agenstra/frontend/feature-agent-console/) ([LICENSE](./libs/domains/agenstra/frontend/feature-agent-console/LICENSE))
- [`libs/domains/agenstra/frontend/ui-reference-combobox`](./libs/domains/agenstra/frontend/ui-reference-combobox/) ([LICENSE](./libs/domains/agenstra/frontend/ui-reference-combobox/LICENSE))
- [`libs/domains/agenstra/frontend/ui-texts`](./libs/domains/agenstra/frontend/ui-texts/) ([LICENSE](./libs/domains/agenstra/frontend/ui-texts/LICENSE))
- [`libs/domains/agenstra/frontend/util-file-tree`](./libs/domains/agenstra/frontend/util-file-tree/) ([LICENSE](./libs/domains/agenstra/frontend/util-file-tree/LICENSE))
- [`libs/domains/decabill/areas/documents/console`](./libs/domains/decabill/areas/documents/console/) ([LICENSE](./libs/domains/decabill/areas/documents/console/LICENSE))
- [`libs/domains/decabill/areas/files/console`](./libs/domains/decabill/areas/files/console/) ([LICENSE](./libs/domains/decabill/areas/files/console/LICENSE))
- [`libs/domains/decabill/areas/notifications/console`](./libs/domains/decabill/areas/notifications/console/) ([LICENSE](./libs/domains/decabill/areas/notifications/console/LICENSE))
- [`libs/domains/decabill/areas/output/console`](./libs/domains/decabill/areas/output/console/) ([LICENSE](./libs/domains/decabill/areas/output/console/LICENSE))
- [`libs/domains/decabill/areas/platform/console`](./libs/domains/decabill/areas/platform/console/) ([LICENSE](./libs/domains/decabill/areas/platform/console/LICENSE))
- [`libs/domains/decabill/areas/profiles/console`](./libs/domains/decabill/areas/profiles/console/) ([LICENSE](./libs/domains/decabill/areas/profiles/console/LICENSE))
- [`libs/domains/decabill/areas/search/console`](./libs/domains/decabill/areas/search/console/) ([LICENSE](./libs/domains/decabill/areas/search/console/LICENSE))
- [`libs/domains/decabill/areas/signing/console`](./libs/domains/decabill/areas/signing/console/) ([LICENSE](./libs/domains/decabill/areas/signing/console/LICENSE))
- [`libs/domains/decabill/areas/tax-currency/console`](./libs/domains/decabill/areas/tax-currency/console/) ([LICENSE](./libs/domains/decabill/areas/tax-currency/console/LICENSE))
- [`libs/domains/decabill/backend/feature-node-agent`](./libs/domains/decabill/backend/feature-node-agent/) ([LICENSE](./libs/domains/decabill/backend/feature-node-agent/LICENSE))
- [`libs/domains/decabill/backend/list-included-addons`](./libs/domains/decabill/backend/list-included-addons/) ([LICENSE](./libs/domains/decabill/backend/list-included-addons/LICENSE))
- [`libs/domains/decabill/backend/util-addon-scripts`](./libs/domains/decabill/backend/util-addon-scripts/) ([LICENSE](./libs/domains/decabill/backend/util-addon-scripts/LICENSE))
- [`libs/domains/decabill/contributors/alert-manager/backend`](./libs/domains/decabill/contributors/alert-manager/backend/) ([LICENSE](./libs/domains/decabill/contributors/alert-manager/backend/LICENSE))
- [`libs/domains/decabill/contributors/alert-manager/console`](./libs/domains/decabill/contributors/alert-manager/console/) ([LICENSE](./libs/domains/decabill/contributors/alert-manager/console/LICENSE))
- [`libs/domains/decabill/contributors/antivirus/backend`](./libs/domains/decabill/contributors/antivirus/backend/) ([LICENSE](./libs/domains/decabill/contributors/antivirus/backend/LICENSE))
- [`libs/domains/decabill/contributors/antivirus/console`](./libs/domains/decabill/contributors/antivirus/console/) ([LICENSE](./libs/domains/decabill/contributors/antivirus/console/LICENSE))
- [`libs/domains/decabill/contributors/application-store/backend`](./libs/domains/decabill/contributors/application-store/backend/) ([LICENSE](./libs/domains/decabill/contributors/application-store/backend/LICENSE))
- [`libs/domains/decabill/contributors/application-store/console`](./libs/domains/decabill/contributors/application-store/console/) ([LICENSE](./libs/domains/decabill/contributors/application-store/console/LICENSE))
- [`libs/domains/decabill/contributors/backup-manager/backend`](./libs/domains/decabill/contributors/backup-manager/backend/) ([LICENSE](./libs/domains/decabill/contributors/backup-manager/backend/LICENSE))
- [`libs/domains/decabill/contributors/backup-manager/console`](./libs/domains/decabill/contributors/backup-manager/console/) ([LICENSE](./libs/domains/decabill/contributors/backup-manager/console/LICENSE))
- [`libs/domains/decabill/contributors/container-manager/backend`](./libs/domains/decabill/contributors/container-manager/backend/) ([LICENSE](./libs/domains/decabill/contributors/container-manager/backend/LICENSE))
- [`libs/domains/decabill/contributors/container-manager/console`](./libs/domains/decabill/contributors/container-manager/console/) ([LICENSE](./libs/domains/decabill/contributors/container-manager/console/LICENSE))
- [`libs/domains/decabill/contributors/dns-manager/backend`](./libs/domains/decabill/contributors/dns-manager/backend/) ([LICENSE](./libs/domains/decabill/contributors/dns-manager/backend/LICENSE))
- [`libs/domains/decabill/contributors/dns-manager/console`](./libs/domains/decabill/contributors/dns-manager/console/) ([LICENSE](./libs/domains/decabill/contributors/dns-manager/console/LICENSE))
- [`libs/domains/decabill/contributors/domain-manager/backend`](./libs/domains/decabill/contributors/domain-manager/backend/) ([LICENSE](./libs/domains/decabill/contributors/domain-manager/backend/LICENSE))
- [`libs/domains/decabill/contributors/domain-manager/console`](./libs/domains/decabill/contributors/domain-manager/console/) ([LICENSE](./libs/domains/decabill/contributors/domain-manager/console/LICENSE))
- [`libs/domains/decabill/contributors/interconnect/backend`](./libs/domains/decabill/contributors/interconnect/backend/) ([LICENSE](./libs/domains/decabill/contributors/interconnect/backend/LICENSE))
- [`libs/domains/decabill/contributors/interconnect/console`](./libs/domains/decabill/contributors/interconnect/console/) ([LICENSE](./libs/domains/decabill/contributors/interconnect/console/LICENSE))
- [`libs/domains/decabill/contributors/network-manager/backend`](./libs/domains/decabill/contributors/network-manager/backend/) ([LICENSE](./libs/domains/decabill/contributors/network-manager/backend/LICENSE))
- [`libs/domains/decabill/contributors/network-manager/console`](./libs/domains/decabill/contributors/network-manager/console/) ([LICENSE](./libs/domains/decabill/contributors/network-manager/console/LICENSE))
- [`libs/domains/decabill/contributors/update-manager/backend`](./libs/domains/decabill/contributors/update-manager/backend/) ([LICENSE](./libs/domains/decabill/contributors/update-manager/backend/LICENSE))
- [`libs/domains/decabill/contributors/update-manager/console`](./libs/domains/decabill/contributors/update-manager/console/) ([LICENSE](./libs/domains/decabill/contributors/update-manager/console/LICENSE))
- [`libs/domains/decabill/frontend/data-access-billing-console`](./libs/domains/decabill/frontend/data-access-billing-console/) ([LICENSE](./libs/domains/decabill/frontend/data-access-billing-console/LICENSE))
- [`libs/domains/decabill/frontend/feature-billing-console`](./libs/domains/decabill/frontend/feature-billing-console/) ([LICENSE](./libs/domains/decabill/frontend/feature-billing-console/LICENSE))
- [`libs/domains/decabill/frontend/feature-tenant-switch`](./libs/domains/decabill/frontend/feature-tenant-switch/) ([LICENSE](./libs/domains/decabill/frontend/feature-tenant-switch/LICENSE))
- [`libs/domains/decabill/frontend/ui-address-form`](./libs/domains/decabill/frontend/ui-address-form/) ([LICENSE](./libs/domains/decabill/frontend/ui-address-form/LICENSE))
- [`libs/domains/decabill/frontend/ui-billing-format`](./libs/domains/decabill/frontend/ui-billing-format/) ([LICENSE](./libs/domains/decabill/frontend/ui-billing-format/LICENSE))
- [`libs/domains/decabill/frontend/ui-currency`](./libs/domains/decabill/frontend/ui-currency/) ([LICENSE](./libs/domains/decabill/frontend/ui-currency/LICENSE))
- [`libs/domains/decabill/frontend/ui-line-items`](./libs/domains/decabill/frontend/ui-line-items/) ([LICENSE](./libs/domains/decabill/frontend/ui-line-items/LICENSE))
- [`libs/domains/decabill/frontend/ui-server-resources`](./libs/domains/decabill/frontend/ui-server-resources/) ([LICENSE](./libs/domains/decabill/frontend/ui-server-resources/LICENSE))
- [`libs/domains/decabill/frontend/ui-texts`](./libs/domains/decabill/frontend/ui-texts/) ([LICENSE](./libs/domains/decabill/frontend/ui-texts/LICENSE))

</details>

<details>
<summary><b>View only: source available</b></summary>

These are the parts that only we run, such as our websites. You may read them, and start them on your own computer to prepare a contribution. Nothing else is allowed.

- [`apps/agenstra/frontend-billing-console`](./apps/agenstra/frontend-billing-console/) ([LICENSE](./apps/agenstra/frontend-billing-console/LICENSE))
- [`apps/agenstra/frontend-docs`](./apps/agenstra/frontend-docs/) ([LICENSE](./apps/agenstra/frontend-docs/LICENSE))
- [`apps/agenstra/frontend-landingpage`](./apps/agenstra/frontend-landingpage/) ([LICENSE](./apps/agenstra/frontend-landingpage/LICENSE))
- [`apps/decabill/frontend-docs`](./apps/decabill/frontend-docs/) ([LICENSE](./apps/decabill/frontend-docs/LICENSE))
- [`apps/decabill/frontend-landingpage`](./apps/decabill/frontend-landingpage/) ([LICENSE](./apps/decabill/frontend-landingpage/LICENSE))
- [`apps/forepath/backend-communication`](./apps/forepath/backend-communication/) ([LICENSE](./apps/forepath/backend-communication/LICENSE))
- [`apps/forepath/frontend-billing-console`](./apps/forepath/frontend-billing-console/) ([LICENSE](./apps/forepath/frontend-billing-console/LICENSE))
- [`apps/forepath/frontend-landingpage`](./apps/forepath/frontend-landingpage/) ([LICENSE](./apps/forepath/frontend-landingpage/LICENSE))
- [`apps/shared/frontend-docs`](./apps/shared/frontend-docs/) ([LICENSE](./apps/shared/frontend-docs/LICENSE))
- [`apps/spirde/frontend-billing-console`](./apps/spirde/frontend-billing-console/) ([LICENSE](./apps/spirde/frontend-billing-console/LICENSE))
- [`apps/spirde/frontend-landingpage`](./apps/spirde/frontend-landingpage/) ([LICENSE](./apps/spirde/frontend-landingpage/LICENSE))
- [`libs/domains/agenstra/frontend/data-access-portal`](./libs/domains/agenstra/frontend/data-access-portal/) ([LICENSE](./libs/domains/agenstra/frontend/data-access-portal/LICENSE))
- [`libs/domains/agenstra/frontend/feature-landingpage`](./libs/domains/agenstra/frontend/feature-landingpage/) ([LICENSE](./libs/domains/agenstra/frontend/feature-landingpage/LICENSE))
- [`libs/domains/decabill/frontend/data-access-portal`](./libs/domains/decabill/frontend/data-access-portal/) ([LICENSE](./libs/domains/decabill/frontend/data-access-portal/LICENSE))
- [`libs/domains/decabill/frontend/feature-landingpage`](./libs/domains/decabill/frontend/feature-landingpage/) ([LICENSE](./libs/domains/decabill/frontend/feature-landingpage/LICENSE))
- [`libs/domains/forepath/backend/feature-communication-manager`](./libs/domains/forepath/backend/feature-communication-manager/) ([LICENSE](./libs/domains/forepath/backend/feature-communication-manager/LICENSE))
- [`libs/domains/forepath/frontend/data-access-project-estimator`](./libs/domains/forepath/frontend/data-access-project-estimator/) ([LICENSE](./libs/domains/forepath/frontend/data-access-project-estimator/LICENSE))
- [`libs/domains/forepath/frontend/feature-landingpage`](./libs/domains/forepath/frontend/feature-landingpage/) ([LICENSE](./libs/domains/forepath/frontend/feature-landingpage/LICENSE))
- [`libs/domains/forepath/frontend/util-configuration`](./libs/domains/forepath/frontend/util-configuration/) ([LICENSE](./libs/domains/forepath/frontend/util-configuration/LICENSE))
- [`libs/domains/shared/frontend/feature-docs`](./libs/domains/shared/frontend/feature-docs/) ([LICENSE](./libs/domains/shared/frontend/feature-docs/LICENSE))
- [`libs/domains/spirde/frontend/feature-landingpage`](./libs/domains/spirde/frontend/feature-landingpage/) ([LICENSE](./libs/domains/spirde/frontend/feature-landingpage/LICENSE))
- [`libs/domains/spirde/frontend/util-configuration`](./libs/domains/spirde/frontend/util-configuration/) ([LICENSE](./libs/domains/spirde/frontend/util-configuration/LICENSE))

</details>

<!-- licenses:end -->

## Contributing

Contributions are welcome across the monorepo, including bug fixes, features, documentation, tests, and design improvements. Read [CONTRIBUTING.md](./CONTRIBUTING.md) for setup, coding standards, and the pull request process. Your contribution comes under the license of the component that you change.

- Questions and ideas: [GitHub Discussions](https://github.com/forepath/one/discussions)
- Bugs and feature requests: [GitHub Issues](https://github.com/forepath/one/issues)
- Security reports: [Security policy](./SECURITY.md) and [private advisories](https://github.com/forepath/one/security/advisories)

<p align="center">
  <sub>Built by <a href="https://forepath.io">ForePath</a> · Part of <a href="https://forepath.io/one">ForePath One</a></sub>
</p>
