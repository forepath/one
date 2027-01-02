<!-- nav: Features -->

# Features Documentation

This section provides comprehensive documentation for all features in the Decabill billing product.

## Overview

Decabill provides a complete set of capabilities for subscription billing, invoicing, payments, and optional infrastructure provisioning:

- **Authentication** OIDC, SAML 2.0, built-in users with JWT, or static API key
- **Multi-tenancy** Tenant-scoped data with `X-Tenant` header and configurable tenant frontends
- **Numbering** Shared or tenant-scoped invoice, subscription, and DATEV debtor number pools
- **Subscriptions** Order, cancel, and resume service plans with optional cloud provisioning
- **Usage meters** Tenant meter catalog attachable to plans and addons with attachment-scoped usage billing
- **Advance billing and yearly interval** Prepaid period charges and `year` billing interval
- **Invoices** ZUGFeRD PDFs, open positions, billing-day accumulation, and Stripe checkout
- **Offers** Admin draft quotations, customer accept/decline, fulfillment into subscriptions/projects/invoices
- **Service Types and Plans** Admin-managed catalog with provider schemas and pricing
- **Billing Administration** Manual invoices, customer profiles, KPIs, bill-now, and admin File Explorer
- **[Admin Overview](./admin-overview.md)** Dashboard of the key tenant figures, with other tenants and combined numbers for global-view tenants
- **[Postal delivery](./postal-delivery.md)** Invoices, credit notes and offers sent as physical letters through Pingen (or a plugin provider), with letter status webhooks
- **[Spooler](./spooler.md)** Background document sends and printouts with retries, retry / cancel and file downloads
- **[Documents and e-signatures](./documents-and-signatures.md)** Contracts and other documents from versioned templates and building blocks or uploaded PDFs, signed by employees, customers and external signers, sealed with protocol pages and publicly verifiable
- **[Document languages](./document-languages.md)** Every PDF and email in the recipient's language (English, German), frozen on each issued record
- **[Dunning and collection](./dunning.md)** Numbered dunning notices with statutory default interest, collection agency handover, order block and service suspension
- **[Action Center](./action-center.md)** Live to-do sidebar for admins and managers: unsent documents, overdue items, incomplete profiles, bookings and setup suggestions, with silencing
- **[Notifications](./notifications.md)** Toasts for every result and live event, a tab-local notification center behind the bell, optional desktop notifications and customer events for staff
- **[MCP server](./mcp-server.md)** Built-in MCP server: AI clients such as Claude or Cursor work with the rights of one access token, with access rules and an activity list for administrators
- **[Quick search](./quick-search.md)** One search in the top bar for pages, services and records, in the customer area and the administration
- **Customer Profiles** Self-service and admin billing metadata required for ordering
- **[Employee Profiles](./employee-profiles.md)** Admin-only staff records of admins and managers with `EMP-` numbers, shown in the top bar in admin mode, with a detail page of the employee's records and account
- **VAT and tax treatment** EU place-of-supply modes, VIES VAT ID validation, OSS threshold, reverse charge
- **[Profile Trust Score](./customer-trust-score.md)** Admin-only traffic-light trust ranking of customer, supplier and employee profiles
- **Dashboard and Server Control** Overview of subscriptions with start, stop, and restart actions
- **Real-time Status** WebSocket dashboard stream for provisioned server status
- **Backorders** Queue and retry when provider capacity is unavailable
- **Public Withdrawal** Statutory withdrawal without login at `/withdrawal`
- **Payment Processing** Stripe checkout and webhook-driven payment state
- **Dynamic Provider Plugins** Extend payment processors and billing UI metadata at runtime
- **Server Provisioning** Cloud-init deployment of bundled product stacks for eligible plans
- **[Customer OS image selection](./customer-os-image-selection.md)** Operating system image per order: plan defaults, customer choice from allowed images, OS compatibility of scripts, addons and stacks
- **[DNS](./dns-manager.md)** DNS zones through pluggable DNS providers, the service hostname zone and the DNS add-on for customer records
- **[Domains](./domains.md)** Domains through OpenSRS, Dynadot, ResellerInterface and Cloudflare Registrar: register, transfer, connect, renew, with one subscription per domain
- **[Containers](./container-manager.md)** Docker resources, compose projects, resource limits, logs and actions of a service; Docker swarms across several servers
- **[Antivirus](./antivirus.md)** ClamAV on the server: signature database, on-demand and scheduled scans, quarantine
- **[Updates](./update-manager.md)** Package managers of the server: pending updates, upgrades, holds, automatic updates and reboots
- **[Network](./network-manager.md)** Firewall rules, IDS / IPS (Fail2Ban), presets for several services, interfaces, addresses, routes and NAT of the server with automatic rollback
- **[Interconnect](./interconnect.md)** Private networks across a customer's servers and devices: WireGuard mesh or hub and spoke, dynamic routing, peering between customers
- **[Application Store](./application-store.md)** Ready-made applications from signed template repositories: generated secrets, hostnames, ports, dependencies, updates with rollback
- **[Backups](./backups.md)** Encrypted nightly backups to the customer's own storage (S3, SFTP, FTPS, FTP, WebDAV) with restore
- **[Alerts](./alerts.md)** Alerts on server values, usage and add-on conditions by email, webhook, Slack, Discord and Microsoft Teams
- **[Service metrics](./service-metrics.md)** Standard charts from providers and add-ons in the Monitoring section of a service
- **[Node agent](./node-agent.md)** Agent on provisioned servers: scripts and later operations over an outbound, end-to-end encrypted connection instead of cloud-init and SSH
- **Scripts** Admin-managed Docker templates for the custom service kind
- **Projects** Customer-assigned work tracking with admin CRUD and billable time
- **Project Board** Live ticket board with swimlanes and WebSocket updates
- **[Accounting](./accounting.md)** Double-entry books per national standard, bank / processor statement import and reconciliation, VAT returns, statements, assets, DATEV / GoBD / FEC / SAF-T exports
- **[Vehicles and logbook](./vehicles.md)** Fleet master data, tax-compliant logbook with OpenStreetMap routes, GPX / telematics, billable project travel (bill effort), fuel and charging bookings, maintenance, licence checks and accident management with photos
- **[Cost accounting](./cost-accounting.md)** Cost centers with hierarchy, defaults chain, budgets, reallocations and allocation keys; internal only, exported to DATEV as KOST1
- **[Multi-currency](./multi-currency.md)** Customer billing currency, explicit or ECB-derived prices per currency, frozen subscription prices, per-currency invoices, converted reports, exchange rates and a landing currency switch (EUR by default)
- **[E-invoice formats](./e-invoice-formats.md)** Factur-X profiles, XRechnung (CII/UBL), Peppol BIS 3.0 and UBL EN 16931 per issuer default or customer
- **[Inventory](./inventory.md)** Warehouses, compartments, articles with barcodes, signed movement documents, and withdrawal requests from offers, invoices and subscriptions
- **[Shop and orders](./shop-and-orders.md)** One-time plans, shop articles with pictures, article orders, delivery addresses, stock reservations with minimum stock, lending requests and order confirmation
- **[Cart and checkout](./cart-and-checkout.md)** Account-bound cart for articles and plans, one checkout with one legal acceptance, promotion codes per line, fixed backorder rule, partial success
- **[Shipping costs](./shipping-costs.md)** Shipping zones with weight brackets and free-shipping thresholds, charged on goods orders and plans that ship goods (VAT follows the goods), own revenue account, refunded on withdrawal, carrier cost per shipment for cost accounting
- **[Shipments](./shipments.md)** Simple shipment tracking: withdrawn articles grouped per customer and destination, delivery service and tracking number, customer view with tracking links
- **[Ticket attachments](./ticket-attachments.md)** Upload, list, download, and file-explorer integration for project ticket files
- **OpenTelemetry** Optional Prometheus metrics and OTLP export (disabled by default)

## Features

### [Authentication](./authentication.md)

Multiple authentication methods with configurable user registration. Supports API key, OIDC, SAML 2.0, and built-in users with JWT.

**Key Capabilities**:

- Static API key for automation and single-operator deployments
- OIDC (any provider, e.g. Keycloak) or SAML 2.0 for enterprise SSO
- Built-in user registration with email confirmation
- Password reset with 6-character alphanumeric codes
- Admin user management and optional signup disable

### [Multi-tenancy](./multi-tenancy.md)

Isolate billing data per tenant while sharing one billing manager deployment. Same email can register separately in each tenant.

**Key Capabilities**:

- `X-Tenant` header on HTTP and WebSocket requests
- `TENANTS` environment allowlist
- `TENANTS_ALLOW_DEFAULT=false` to exclude the implicit `default` tenant
- Per-tenant Stripe return URLs via `TENANT_FRONTEND_URLS`
- Optional `STATIC_API_KEY_TENANT_ID` to bind API key auth to one tenant

### [Numbering](./numbering.md)

Shared (default) or tenant-scoped pools for invoice, subscription, customer, and DATEV debtor numbers via `TENANTS_SHARED_NUMBERS`. Hostnames stay globally unique.

**Key Capabilities**:

- Default shared pools for simpler authority-facing uniqueness
- `TENANTS_SHARED_NUMBERS=false` for per-tenant number isolation
- Webhook `datev.debtor_range_exhausted` when DATEV debtor ranges run out

### [Subscriptions](./subscriptions.md)

Order service plans, manage lifecycle (cancel, resume), and provision cloud instances when the plan includes infrastructure. Optional promotion codes can be validated at checkout and redeemed on the new subscription.

**Key Capabilities**:

- Subscription creation with availability checks and provider config validation
- Optional `promotionCode` at order time (validated before submit)
- Cancel and resume with effective dates (`cancel_scheduled` vs final cancel)
- Mid-life [config change](./subscription-config-change.md) (server type up-/downgrade and addon add/remove)
- Subscription items with provisioning status and hostname reservation
- Usage records for usage-based pricing (arrear plans only)

### [Usage meters](./usage-meters.md)

Reusable tenant meters attached to plans and addons with optional unit-price and included-usage overrides. Usage is recorded per attachment and billed as separate invoice lines.

**Key Capabilities**:

- Meter catalog CRUD (`max` / `min` / `avg` / `first` / `last` aggregators)
- Plan and addon attachments with coalesce pricing and included usage
- Attachment-scoped recording and admin meter-entry CRUD
- Separate invoice lines per plan/addon attachment; legacy payload fallback when no meters

### [Subscription Config Change](./subscription-config-change.md)

Modify the configuration of an active subscription: in-place server type resize and addon add/remove, with prorated billing and async BullMQ processing.

### [Automatic daily price recalculation](./automatic-price-recalculation.md)

Opt-in nightly refresh of service-plan catalog prices from the provider, with prorated subscription settlement, statutory withdrawal restart, and consolidated customer email.

### [Advance billing and yearly interval](./advance-billing-and-yearly-interval.md)

Plan flag `billInAdvance` for prepaid period charges, `year` billing interval, withdrawal accounting for unbilled vs invoiced advance debt, and related webhook/email events.

### [Marketing promotions](./promotions.md)

Tenant-scoped promotion codes with fixed discounts, free days, or free billing periods. Customers validate and redeem on `/promotions` or at subscription checkout; benefits apply automatically on invoice creation.

### [Customer offers](./offers.md)

Admin-composed draft quotations with standard, project-template, and plan-template lines. Archive sends a numbered PDF to the customer; accept provisions subscriptions, projects, and invoices per line rules.

**Key Capabilities**:

- Draft CRUD, archive, revoke, and pipeline statistics in admin console
- Customer pending/history lanes with accept, decline, and PDF download
- OpenSearch list search with PostgreSQL fallback
- Webhooks and email on archive/accept; BullMQ expiration and scheduled fulfillment

### [Payment and delivery terms](./document-terms.md)

Payment terms (payable within N days) and delivery terms (Incoterms® 2020 or custom text) per service plan, offer, and manual invoice, with an environment default. Frozen on issue / archive, printed on PDFs, and embedded in the e-invoice XML.

### [Document notes](./document-notes.md)

Optional free-text notes on manual and project invoices, credit notes, and offers. Printed on PDFs and embedded as EN 16931 invoice note (BT-22).

### [Customer cloud accounts](./customer-cloud-accounts.md)

Customers run services in their own cloud provider accounts (for example their own Hetzner project): write-only verified credentials per account and service type, plan modes prohibited, optional or required, a customer cloud price set for plans, add-ons and meters in every currency, account choice in orders and offers, strict credentials for every provider call.

### [Customer references](./customer-references.md)

The customer's own references (purchase order, contract, project, buyer reference) carried from the offer or checkout through order confirmations, subscriptions, projects and invoices into the PDFs and the e-invoice (BT-13 / BT-12 / BT-11 / BT-10), with a reusable registry and archived reference documents such as the signed purchase order.

### [Document branding](./document-branding.md)

Logo and brand color on generated PDFs (invoices, credit notes, offers, effort reports, inventory movement documents), set per tenant, for all tenants, or via environment.

### [Documents and e-signatures](./documents-and-signatures.md)

Signable documents with parties, roles and signing order, written in an editor from versioned building blocks and templates or uploaded as PDF. Signers confirm with step-up or an emailed code; completion stamps the signatures, appends protocol pages and embeds one PAdES signature per signer plus the tenant's platform seal.

**Key Capabilities**:

- Building blocks and templates with immutable published versions, one variant per language, archived specimens
- Employees, customers (routing group `documents`) and external signers via link and code; electronic or paper signatures
- Reminders, expiry, decline, void, replace; public `/verify` page; delivery and printing through the spooler; webhooks and action center to-dos

### [Document languages](./document-languages.md)

Recipient-facing PDFs and emails in English or German: profile language, else the tenant default `BILLING_DEFAULT_LANGUAGE`, else English. The language is frozen on every issued record; templates and building blocks are the only multi-language artefacts.

### [Invoices](./invoices.md)

Issue, preview, download, void, and pay invoices. Open positions accumulate until each user's billing day.

**Key Capabilities**:

- ZUGFeRD-style PDFs with EN 16931 XML embedded
- Open positions and billing-day scheduler
- Stripe checkout initiation and webhook reconciliation
- Admin manual invoice draft, edit, and issue workflow
- Delivery by email, as a physical letter or marked as sent outside Decabill
- Dunning level and status per invoice (see [Dunning and collection](./dunning.md))

### [Dunning and collection](./dunning.md)

Remind customers of overdue invoices with numbered dunning notices and hand claims that stay unpaid over to a collection agency.

**Key Capabilities**:

- Tenant dunning levels (built-in: payment reminder, dunning notice, final notice) issued as `DUN-{year}-{nnnnn}` PDFs by email or letter
- Proposal or automatic mode (`dunning.coordinator` job); pause, resume, waive charges and exclude customers
- Statutory charges only: default interest (§ 288 BGB, EU Late Payment Directive or a fixed rate), the 40 EUR flat fee for business debtors and documented costs; booked as income when received
- Collection handover (`COL-{year}-{nnnnn}`) with a case file for any agency or plugin providers with signed webhooks; payouts, commission and outcomes
- Optional order block and service suspension from a configured dunning level; PAT scopes `dunning:admin`, `collection:admin`

### [Postal delivery](./postal-delivery.md)

Send invoices, credit notes, offers and dunning notices as physical letters through a postal provider (built-in: Pingen).

**Key Capabilities**:

- Tenant-scoped provider credentials, delivery product and print options in the console settings
- Cover page with the recipient address in the envelope window (DIN 5008 left or Swiss right window)
- Signed status webhooks: letters the provider cannot process release the document; problems appear in the action center
- PAT scope `letters:admin` required in addition to the document scope

### [Spooler](./spooler.md)

Admin document sends and printouts run as tracked background jobs instead of inside the console request.

**Key Capabilities**:

- Document sends (email and letter, including dunning notices), inventory labels, inventory movement documents and project effort reports
- 3 attempts with exponential backoff; retry failed and cancel queued jobs on the Spooler page
- Files kept for download until `BILLING_SPOOLER_RETENTION_DAYS`; PAT scope `spooler:admin`

### [Service Types and Plans](./service-types-and-plans.md)

Admin-managed catalog of service types, provisioning providers, and priced service plans.

**Key Capabilities**:

- Provider registry with config schemas and server type pricing
- Public unauthenticated plan offerings for marketing pages
- Customer geography selection when the provider schema supports it
- Pricing preview before order

### [Billing Administration](./billing-administration.md)

Admin-only features for manual invoices, customer billing profiles, operational dashboards, bill-now, and File Explorer.

**Key Capabilities**:

- Draft, edit, issue, and void manual invoices
- Customer billing profile CRUD
- Billing summary, statistics, and open or overdue invoice lists
- Bill-now to force invoice generation outside the scheduler
- Read-only [File Explorer](./file-explorer.md) for managed storage downloads

### [Admin Overview](./admin-overview.md)

Admin dashboard of a tenant's key figures across customers, receivables, payables, offers, projects and inventory, laid out like the Agenstra audit overview.

**Key Capabilities**:

- Summary bar, revenue and expense chart and per-area figures for a selectable period
- Tenant switch and an "All tenants" view with combined numbers and a per-tenant comparison (`TENANTS_ALLOW_GLOBAL_VIEWS`)
- Tenant-scoped queries per tenant; admin role and `billing:admin` scope required

### [Cost accounting](./cost-accounting.md)

Internal controlling with cost centers (Kostenstellen): income and expenses of customer invoices, supplier invoices, cost of goods, collection commission and accounting entries booked onto cost centers in their own ledger.

**Key Capabilities**:

- Defaults chain: explicit line, vehicle, project, addon, service plan, inventory article, supplier, tenant default (resolved at booking time; rebuild re-resolves a period)
- Hierarchy with roll-up totals, yearly budgets (prorated in statistics), journal with CSV export and statistics
- Manual reallocations and allocation keys (step ladder, monthly runs with preview, reversible, optional automatic run)
- Tenant switch and read-only "All tenants" view (`TENANTS_ALLOW_GLOBAL_VIEWS`); never on customer documents; DATEV KOST1; PAT scope `cost_centers:admin`

### [Multi-currency](./multi-currency.md)

Sell, bill and report in several currencies; EUR stays the default wherever no currency is set, so EUR-only installations are unchanged.

**Key Capabilities**:

- Known currencies only (active ISO 4217 with minor units) in every input and API
- Billing currency on the customer profile (tenant default for new profiles), changeable only while nothing is open
- Explicit prices per currency for plans, addons, meters and fixed promotions, otherwise derived from EUR at the ECB rate
- Subscription prices frozen at order time, invoices per currency, Stripe minor units and minimums per currency
- Reports, dashboards and accounting converted into the functional currency (missing rates named, never estimated); one functional currency per set of books; VAT returns in the VAT currency
- Exchange rates screen (ECB + manual) and a visitor currency switch on the landing pages (footer; all prices converted)

### [Action Center](./action-center.md)

Live to-do list of the tenant in a right-hand sidebar, opened from the light bulb in the top bar (admins and managers, both console modes).

**Key Capabilities**:

- Suggested setup steps on top, to-dos per area as card stacks with deep links (switching the console mode as needed)
- Feature-aware items (accounting, DATEV) and tenant scoping incl. `TENANTS_ALLOW_GLOBAL_VIEWS`
- Live over Socket.IO (HTTP changes, worker events, Valkey revisions); silencing for oneself or (admins) everyone; PAT scope `action_center:admin`

### [MCP server](./mcp-server.md)

Connect AI clients through the Model Context Protocol, limited by the scopes of a personal access token.

**Key Capabilities**:

- All operations of the API through a few tools, plus live events
- A separate token scope `mcp:write` that is never assigned automatically
- Administration page with an off switch, access rules and an activity list

### [Notifications](./notifications.md)

Toasts for results and live events, kept in a notification center behind the bell in the top bar (every signed-in user, current browser tab only).

**Key Capabilities**:

- Live customer and operations events over Socket.IO `socket/notifications`, recipients resolved on the server
- Customer events for admins and managers (switchable per user), optional desktop notifications
- Add-ons and plugin modules send notices (`addon.notice`) without choosing recipients

### [File Explorer](./file-explorer.md)

Admin read-only virtual tree of invoice, supplier, and DATEV files with per-tenant and unified views gated by `TENANTS_ALLOW_GLOBAL_VIEWS`.

### [Packages](./packages.md)

Check additional packages before they run inside the application, and confirm those without a trusted signature.

### [Building packages](./building-packages.md)

How developers write a package: one description, the rules, and how the package is created.

### [Queues](./queues.md)

State of background jobs, schedules and services (administrators)

### [Webhooks](./webhooks.md)

Tenant-scoped outbound webhook endpoints for billing lifecycle events with signed HTTPS deliveries.

### [Email notifications](./email-notifications.md)

Queued transactional email (invoices, payments, auth, withdrawal) via BullMQ and Handlebars templates.

### [Customer Profiles](./customer-profiles.md)

Billing metadata required before subscription orders and for compliant invoice issuance.

**Key Capabilities**:

- Self-service `GET/POST /customer-profile`
- Admin CRUD under `/admin/billing/customer-profiles`
- Stripe customer ID stored on profile when payments are initiated
- Completeness validation before `POST /subscriptions`
- Customer type, VAT ID, and VIES validation status for reverse-charge eligibility
- Admin detail page with the customer's records, trust score and account actions

### [VAT and tax treatment](./vat-and-tax-treatment.md)

EU place-of-supply tax modes (domestic, reverse charge, OSS, third-country), country VAT rate table, invoice snapshots, eInvoice/DATEV parity, and OSS €10k threshold.

### [Profile Trust Score](./customer-trust-score.md)

Admin-only trust ranking on one scale for customer, supplier and employee profiles: customers by subscription, invoice, payment, auto-billing, dunning, collection, withdrawal and backorder history, suppliers by their data and booked invoices, employees by time tracking and fleet records; customers and employees also by the security state of their account.

### [Dashboard and Server Control](./dashboard-and-server-control.md)

Customer overview of active subscriptions with live server status and power actions.

**Key Capabilities**:

- Overview page with subscription cards and server info
- Start, stop, and restart provisioned servers
- REST fallback when WebSocket is not configured
- Links to invoices and subscription detail

### [Real-time Status](./real-time-status.md)

Socket.IO dashboard status stream for provisioned subscription items.

**Key Capabilities**:

- `subscribeDashboardStatus` with configurable poll interval
- User-scoped subscription selection on every tick
- JWT (users / SAML) or OIDC handshake auth (API key rejected)
- `dashboardStatusUpdate` events mirroring REST server-info shape

### [Backorders](./backorders.md)

Queue subscription requests when provider capacity is unavailable and retry automatically or on demand.

**Key Capabilities**:

- Automatic backorder creation when ordering with `autoBackorder`
- Scheduled retry processor for pending and retrying backorders
- Manual retry and cancel via API
- Encrypted requested config snapshot at rest

### [Public Statutory Withdrawal](./public-withdrawal.md)

Public `/withdrawal` page for customers who are not logged in. Matches billing profile and subscription dates, verifies email with a time-limited code, and executes the same withdrawal pipeline as the authenticated API.

**Key Capabilities**:

- No login required; session resume within TTL without duplicate email
- Billing-profile matching (not login email)
- GCM-encrypted confirmation codes at rest
- Seller addressee display from `BILLING_ISSUER_*`

### [Payment Processing](./payment-processing.md)

Stripe checkout sessions and webhook-driven payment reconciliation.

**Key Capabilities**:

- `POST .../pay` initiates Stripe Checkout
- Tenant-aware success and cancel redirect URLs
- Idempotent Stripe webhook handling
- Default processor configurable via `BILLING_DEFAULT_PAYMENT_PROCESSOR`

### [Dynamic Provider Plugins](./dynamic-provider-plugins.md)

Extend billing backends with extra payment processors and billing UI provider metadata without forking the image.

**Key Capabilities**:

- `DYNAMIC_PAYMENT_PROCESSORS` for payment backends
- `DYNAMIC_BILLING_PROVIDER_METADATA` for admin UI registry entries
- `DYNAMIC_POSTAL_PROVIDERS`, `DYNAMIC_COLLECTION_PROVIDERS` and `DYNAMIC_DNS_PROVIDERS` for letter, collection agency and DNS providers
- Provider-declared console settings under **Settings → Providers**
- Baked-in or post-build plugin loading via shared dynamic provider registry
- Critical registry fail-fast in production

### [Server Provisioning](./server-provisioning.md)

Automated cloud server provisioning via cloud-init when service plans include infrastructure.

**Key Capabilities**:

- Built-in providers Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure and dataforest
- Only providers with complete credentials are offered
- Regional prices per provider, region and server type on plans with daily recalculation
- Docker stack with PostgreSQL, backend API, and frontend console behind Nginx
- Let's Encrypt TLS with the DNS A record in the tenant's hostname zone
- SSH-based subscription item update scheduler

### [Customer OS image selection](./customer-os-image-selection.md)

Operating system image per provisioned server, resolved at order time.

**Key Capabilities**:

- Provider-neutral image ids (`ubuntu-26.04`) with live provider catalogs (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest; `getOsImages` for plugins)
- Plan default image, optional customer choice from allowed images (`allowCustomerOsImageSelection`, `allowedOsImages`)
- `compatibleOsImages` on scripts, addons and integrated stacks (ids, globs, version comparisons); incompatible orders are rejected
- Image fixed after the order; config-change addons respect it; `service_plan.allowed_os_images_changed` webhook

### [Domains](./domains.md)

Domains sold through service plans and delivered by a registrar.

**Key Capabilities**:

- Registrars OpenSRS, Dynadot, ResellerInterface and Cloudflare Registrar, in the operator's or the customer's own account
- Setup fee, first price and renewal price; the renewal price is always shown next to a different first price
- Contacts, transfer lock, WHOIS privacy, DNSSEC, nameservers and transfer code, depending on registrar and ending
- DNS zone with every domain, renewal before the expiry; PAT scopes `domains:*` and `domain_contacts:*`; `domain.*` webhooks

### [DNS](./dns-manager.md)

DNS zones of the operator and of customers, managed through a DNS provider (built-in: Cloudflare).

**Key Capabilities**:

- Zones adopted by reference, looked up by name or created at the provider; one service hostname zone per tenant
- Plans offer subdomains of platform zones (generated or chosen by the customer)
- DNS add-on: service tab for records of subdomains and own domains, with per-grant read / write access
- PAT scopes `dns:read`, `dns:write`, `dns:admin`; `dns_zone.*` webhooks without record content

### [Containers](./container-manager.md)

Docker host insights of a service.

**Key Capabilities**:

- Compose projects, containers, images, volumes and networks with usage history and logs
- Start, stop and restart containers, remove unused images, volumes and networks; compose deploys
- CPU, memory and process limits per container and compose service
- Docker swarms over the servers of an Interconnect network: define, join, leave, nodes, stacks and services
- Installs Docker when missing; integrated add-on (`container-manager`)

### [Antivirus](./antivirus.md)

ClamAV on the service's server.

**Key Capabilities**:

- Signature database status and updates (optional private mirror), resident scanner or on-demand scans
- On-demand and scheduled scans with findings; quarantine, restore and delete
- `antivirus_scan.*` and `antivirus_threat.detected` webhooks plus a threat email; scopes `antivirus:*`

### [Updates](./update-manager.md)

Package management of the service's server.

**Key Capabilities**:

- Detects apt, dnf, snap, Flatpak and Homebrew; pending and security updates, held packages, reboot required
- Upgrade all, security only or selected packages; install, remove (protected packages), hold; automatic updates
- `system_update.*` webhooks; scopes `system_updates:*`

### [Network](./network-manager.md)

Firewall and network administration of the service's server.

**Key Capabilities**:

- Detects ufw, firewalld, nftables and iptables plus the network stack; unified firewall rules
- Interfaces, secondary addresses, static routes, IP forwarding and NAT
- Every change rolls back automatically unless Decabill reaches the server again; SSH and agent ports are protected
- `firewall_rule.*` and `network_change.*` webhooks; scopes `network:*`

### [Interconnect](./interconnect.md)

Private networks across several services of a customer, in their own **Networks** area of the sidebar.

**Key Capabilities**:

- WireGuard full mesh or hub and spoke, optional GRE, gretap or VXLAN links (flagged unencrypted); private provider networks used automatically
- External devices with keys generated in the browser (configuration download and QR code), transit-only pre-shared keys
- Ordered mesh policy, announced subnets, dynamic routing with FRR (OSPF, BGP, BFD) and peering between customers by single-use invitation
- Requires the Network add-on (`requiredModules`, non-blocking join); `interconnect_network.*`, `interconnect_member.*`, `interconnect_link.*` and `interconnect_peering.*` webhooks; scopes `interconnect:*`

### [Application Store](./application-store.md)

Ready-made applications from signed template repositories, installed as Docker Compose projects on a customer's services.

**Key Capabilities**:

- Store and install wizard: settings with generated secrets, hostnames (service hostname, random address, DNS or own), ports (private, this server, one of the server's addresses, public), dependencies between applications and the server's Docker networks
- Shared Traefik ingress per service with Let's Encrypt certificates; updates with update steps and automatic rollback
- Templates versioned per folder, verified by an Ed25519-signed index and a policy check; advanced mode opens the Containers editor prefilled
- Requires the Containers add-on; projects, DNS records and firewall openings it creates are read-only there; `app_installation.*` and `app_repository.*` webhooks; scopes `applications:*`

### [Backups](./backups.md)

Encrypted backups of servers, folders, Compose projects, volumes and applications to storage the customer brings along.

**Key Capabilities**:

- Backup targets per customer (S3, SFTP, FTPS, FTP, WebDAV) with a default target; nightly plan created on activation
- Several plans per service: incremental or full, schedule, retention, live database exports
- Restore of files, volumes, projects or the entire server to the same or another service, with a safety backup first
- Works on every provider; recovery kit to open backups without Decabill; `backup.*`, `backup_restore.*` and `backup_target.*` webhooks; scopes `backups:*`

### [Alerts](./alerts.md)

Alerts on the values and conditions of a service.

**Key Capabilities**:

- Alerts on Monitoring charts, containers and usage with threshold, duration, severity and reminders; predefined alerts of providers and add-ons
- Channels: email, signed webhook, Slack, Discord and Microsoft Teams, each with a test message
- Presets for several services, provided by administrators or created by customers
- `alert.triggered` and `alert.resolved` webhooks; scopes `alerts:*`

### [Service metrics](./service-metrics.md)

Standard charts of a service in the Monitoring section of its Details tab.

**Key Capabilities**:

- Provider hook `getServerMetrics` with a standard set for the built-in providers
- Add-on charts from module add-ons (`getMetrics`) and from metrics scripts run over SSH
- Ranges 1 hour, 24 hours, 7 days and 30 days; samples kept 30 days by default

### [Node agent](./node-agent.md)

A small Decabill service on provisioned servers that receives scripts and node operations from the billing API.

**Key Capabilities**:

- Third delivery mode next to inline and remote cloud-init, chosen automatically (`BILLING_NODE_AGENT_DELIVERY`, providers with `supportsNodeAgent`)
- One-time enrollment, signed connects, end-to-end encrypted sessions, identity key rotation and revocation
- Containers, add-on scripts, metrics scripts and stack updates use the agent when connected and SSH otherwise
- Host metrics in the Monitoring section; `nodes:read` / `nodes:admin` scopes; `node_agent.*` and `node_action.failed` webhooks

### [Scripts](./scripts.md)

Admin-managed Docker deployment templates for the `custom` service kind on provisioning plans.

**Key Capabilities**:

- Reusable script with Docker image, ports, and work directory
- Per-variable metadata and encrypted admin defaults
- Customer order form fields driven by `showInOrderForm`
- Single-service compose provisioning without Nginx or Let's Encrypt in v1

### [Projects](./projects.md)

Customer-assigned project tracking with admin CRUD, time entries, KPI summaries, and bill-effort invoicing (time and project travel).

**Key Capabilities**:

- One project per assigned customer user (`userId`)
- Admin CRUD under `/admin/billing/projects`
- Customer read-only list and detail under `/projects`
- `POST .../bill-effort` issues invoice from unbilled time entries and billable business trips in a datetime range (independent of board lock; `bill-time` stays as alias)
- `GET .../unbilled-effort-bounds` returns default From/To for the bill-effort modal (`unbilled-time-bounds` stays as alias)
- KPI summary with tracked, unbilled, and billed amounts

### [Project Board](./project-board.md)

Live Kanban board for project tickets with Socket.IO on namespace **`socket/projects`**.

**Key Capabilities**:

- Swimlanes for draft, todo, in progress, and prototype statuses
- Admin ticket and milestone CRUD; one-way lock for delivery scope freeze
- Customer comments; room-based broadcasts after REST mutations
- `setProject` handshake to join `project:{projectId}`

### [OpenTelemetry](./opentelemetry.md)

Optional Prometheus metrics scrape and OTLP export for the billing manager. Disabled by default; requires `OTEL_ENABLED=true` and Basic auth credentials.

**Key Capabilities**:

- Kill switch via `OTEL_ENABLED`
- Prometheus exposition at `/otel/metrics` (outside `/api`)
- HTTP Basic auth for scrapers
- BullMQ job gauges per queue
- Host and runtime metrics

## Feature Relationships

```mermaid
graph TB
    AUTH[Authentication]
    MT[Multi-tenancy]
    ST[Service Types and Plans]
    SUB[Subscriptions]
    CP[Customer Profiles]
    INV[Invoices]
    PP[Payment Processing]
    BA[Billing Administration]
    BO[Backorders]
    SP[Server Provisioning]
    CIC[Scripts]
    DASH[Dashboard and Server Control]
    RT[Real-time Status]
    DP[Dynamic Provider Plugins]
    PRJ[Projects]
    PB[Project Board]
    DUN[Dunning and collection]

    AUTH --> MT
    MT --> SUB
    MT --> INV
    MT --> BA
    ST --> SUB
    ST --> CIC
    CIC --> SUB
    CP --> SUB
    CP --> INV
    CP --> BA
    CP --> PRJ
    CP --> CTS[Profile Trust Score]
    BA --> CTS
    SUB --> SP
    SUB --> BO
    SUB --> DASH
    SP --> DASH
    DASH --> RT
    INV --> PP
    BA --> INV
    BA --> CP
    DP --> PP
    DP --> ST
    SUB --> INV
    BA --> PRJ
    PRJ --> PB
    PRJ --> INV
    INV --> DUN
    DUN --> SUB
    DP --> DUN
```

## Related documentation

- **[Getting Started](../getting-started.md)** Quick start guide
- **[Architecture](../architecture/README.md)** System architecture
- **[Applications](../applications/README.md)** Application documentation
- **[Deployment](../deployment/README.md)** Deployment guides
- **[API Reference](../api-reference/README.md)** OpenAPI and AsyncAPI specifications

---

_For detailed information about each feature, see the individual feature documentation pages._
