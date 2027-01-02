<!-- nav: Server Provisioning -->

# Server Provisioning

Automated cloud server provisioning via cloud-init when service plans include infrastructure providers.

## Overview

When a [Subscription](./subscriptions.md) order includes a provisioning-enabled [Service Type](./service-types-and-plans.md), the billing manager:

1. Checks provider availability
2. Reserves a hostname in the tenant's service hostname zone (see [DNS](./dns-manager.md#service-host-names))
3. Creates a cloud server at the chosen provider from the operating system image resolved at order time
4. Runs cloud-init to install Docker and deploy the bundled product stack
5. Creates the DNS A record through the zone's DNS provider when a hostname zone (or the legacy configuration) exists
6. Stores the provider server id on the subscription item

## Supported Providers

The built-in providers Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure and dataforest are **contributors** with a library of their own (`libs/domains/shared/contributors/<provider>/backend`). Each describes the provider and brings one client for its API. Agenstra uses the same ones. All share `compatibilityGroup: host-cloud-init` so a service type may offer them as interchangeable options (see [Customer provider selection](./customer-provider-selection.md)). Host code dispatches through `ProvisioningDispatchService` and `ProviderCatalogDispatchService` (unknown provider ids or missing hooks **fail closed**).

A provider is only usable with a complete credential set, see [Usable providers](./customer-provider-selection.md#usable-providers).

#### Hetzner

- **Provider id:** `hetzner`
- **Requires:** `HETZNER_API_TOKEN`
- **Config keys:** `location` or `region`, `serverType` (required), optional `firewallId`
- **Server types:** Loaded live from `GET /service-types/providers/hetzner/server-types`
- **OS images:** System images from `GET /service-types/providers/hetzner/os-images` (image reference = canonical id, e.g. `ubuntu-26.04`)
- **Firewall:** the firewall of `firewallId` is part of the request that creates the server

#### DigitalOcean

- **Provider id:** `digital-ocean`
- **Requires:** `DIGITALOCEAN_API_TOKEN`
- **Config keys:** `region` (required), `serverType` (required)
- **Server types:** Loaded live from `GET /service-types/providers/digital-ocean/server-types`
- **OS images:** Distribution images from `GET /service-types/providers/digital-ocean/os-images` (image reference = slug, e.g. `ubuntu-26-04-x64`)
- **Availability:** checked per region before an order, as with the other providers

#### Vultr

- **Provider id:** `vultr`
- **Requires:** `VULTR_API_KEY`
- **Config keys:** `region`, `serverType` (both required)
- **OS images:** Ubuntu, Debian, AlmaLinux, Rocky Linux, CentOS Stream

#### Akamai (Linode)

- **Provider id:** `linode`
- **Requires:** `LINODE_API_TOKEN`
- **Config keys:** `region`, `serverType` (both required)
- **OS images:** Ubuntu, Debian, AlmaLinux, Rocky Linux, CentOS Stream

#### AWS

- **Provider id:** `aws`
- **Requires:** `AWS_PROVISIONING_ACCESS_KEY_ID`, `AWS_PROVISIONING_SECRET_ACCESS_KEY`
- **Config keys:** `region`, `serverType` (both required), optional `diskSizeGb`, `subnetId`, `securityGroupId`
- **OS images:** Ubuntu 22.04, 24.04, 26.04, Debian 12, 13

#### Azure

- **Provider id:** `azure`
- **Requires:** `AZURE_PROVISIONING_TENANT_ID`, `AZURE_PROVISIONING_CLIENT_ID`, `AZURE_PROVISIONING_CLIENT_SECRET`, `AZURE_PROVISIONING_SUBSCRIPTION_ID`
- **Config keys:** `region`, `serverType` (both required), optional `diskSizeGb`, `networkSecurityGroupId`
- **OS images:** Ubuntu 22.04, 24.04, 26.04, Debian 13

#### dataforest

- **Provider id:** `dataforest`
- **Requires:** `DATAFOREST_API_TOKEN`, `DATAFOREST_PROJECT_ID`
- **Config keys:** `region`, `serverType` (both required)
- **OS images:** the Linux images of the dataforest catalog that accept SSH keys and user data (dataforest names Ubuntu, Debian, AlmaLinux and Rocky Linux; versions come from the live catalog)

#### Notes on Vultr, Akamai (Linode), AWS, Azure and dataforest

Permissions and quotas:

- **AWS:** an access key of an IAM user with these actions: `ec2:DescribeRegions`, `DescribeInstanceTypes`, `DescribeInstanceTypeOfferings`, `DescribeImages`, `DescribeSubnets`, `DescribeVpcs`, `DescribeInstances`, `DescribeNetworkInterfaces`, `DescribeAddresses`, `DescribeSecurityGroups`, `RunInstances`, `StartInstances`, `StopInstances`, `RebootInstances`, `TerminateInstances`, `ModifyInstanceAttribute`, `CreateSecurityGroup`, `AuthorizeSecurityGroupIngress`, `DeleteSecurityGroup`, `CreateNetworkInterface`, `DeleteNetworkInterface`, `AllocateAddress`, `AssociateAddress`, `ReleaseAddress` and `CreateTags` (all `ec2:`), plus `cloudwatch:GetMetricData` and `pricing:GetProducts`. Every server uses one Elastic IP address; AWS allows 5 per region by default, so raise the quota **EC2-VPC Elastic IPs** first. Only regions enabled in the account are listed.
- **Azure:** an app registration with a client secret and the role **Contributor** on the subscription. Register the resource providers `Microsoft.Compute`, `Microsoft.Network` and `Microsoft.Insights` in the subscription. Every server gets its own resource group.
- **Vultr:** an API key. Allow the outgoing IP address of the backend in the access control of the key.
- **Akamai (Linode):** a personal access token with read/write access to Linodes.
- **dataforest:** a personal access token of the team that may read the team and create, change and delete servers ("Seeds"), and the ID of the project they belong to (`GET /team` of the dataforest API lists them). The team must be set up completely (status `ready`). dataforest limits the number of servers per team and raises the limit on request.

Differences from Hetzner and from DigitalOcean:

- **Regional server types:** types and prices are read per region (`GET /service-types/providers/{id}/server-types?region=`).
- **Prices:** AWS and Azure prices contain the server, the system disk and the public IPv4 address, but no traffic. Vultr, Akamai (Linode) and AWS list prices in USD, which are converted at the ECB rate; Azure prices are read in EUR. dataforest prices are net prices in EUR and contain the public IPv4 address, which dataforest bills separately.
- **System disk (AWS, Azure):** `diskSizeGb` on the plan, default 32 GB.
- **Firewall:** as with Hetzner, all inbound traffic is open at the provider and the host manages its own firewall with the [Network add-on](./network-manager.md). AWS and Azure need a security group: Decabill creates one per server that allows all inbound traffic, unless the plan names one (`securityGroupId`, or `networkSecurityGroupId` as full resource ID). `subnetId` selects a subnet on AWS; without it the default VPC is used. Subnets and groups belong to one region and account, so set them only on plans with a fixed region.
- **Resize:** Vultr and dataforest servers can only be upgraded.
- **Stop:** dataforest servers are shut down first; the power is only cut when the system does not shut down within 45 seconds.
- **Lost answers:** an order at dataforest is repeated with the same idempotency key, so a time-out never leads to a second server.

> Vultr, Akamai (Linode), AWS, Azure and dataforest were tested against a simulator of their documented APIs, not against real accounts. Try an order in your own account before you offer them.

Additional cloud backends can be added via [Dynamic Provider Plugins](./dynamic-provider-plugins.md) (`DYNAMIC_BILLING_PROVIDER_METADATA` for admin-only metadata, or `DYNAMIC_BILLING_PROVIDER_MODULES` with full `provision` hooks and optional `nestModule`).

### Operating system image

The server image is no longer fixed. Each order resolves a provider-neutral image id (for example `ubuntu-26.04`) from the plan default, the customer's choice (when the plan allows it) and the compatibility lists of the provisioning option and addons; the subscription item stores it with the provider's own image reference (Hetzner `ubuntu-26.04`, DigitalOcean `ubuntu-26-04-x64`). `provision` receives both as `osImage` and `osImageProviderRef`.

- Default image when nothing is configured: **`ubuntu-26.04`**. Servers provisioned before OS image selection are recorded as `ubuntu-22.04`; older items that were not provisioned yet get the default.
- The built-in provisioning (bare servers and the integrated Agenstra Controller, Agenstra Manager and Decabill Billing stacks) works on Ubuntu 22.04 or newer, Debian 12 or newer and the Enterprise Linux family Rocky Linux, AlmaLinux and CentOS Stream 9 or newer (`ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9`): packages come from apt or dnf, Docker from Docker's convenience script (apt) or the Docker CE repository (dnf), SSH uses the image's sftp server and service name, SELinux labels are restored, firewalld (when active) gets the web ports opened and Certbot renews through a systemd timer. Plans offering it only allow these images. Fedora and openSUSE are not supported by the built-in provisioning.
- Server info includes the image (`metadata.osImage`, `metadata.osImageName`).

See [Customer operating system selection](./customer-os-image-selection.md).

## Provisioning Process

```mermaid
sequenceDiagram
    participant API as Billing Manager
    participant P as Cloud Provider
    participant S as Server
    participant DNS as DNS provider

    API->>P: Create server (cloud-init user data)
    P->>S: Provision VM
    S->>S: cloud-init: Docker + stack
    P-->>API: serverId + IP
    API->>DNS: createRecord(A hostname.zone, publicIp)
    API->>API: Update subscription item active
```

## Bundled Product Stack

Cloud-init installs Docker CE and deploys a docker-compose stack on the instance. Integrated service kinds:

| Service id            | Stack                                                                                                                                                                                                                                                                                                |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agenstra-controller` | PostgreSQL (pgvector), Valkey, OpenSearch, Agenstra Controller API (api/worker/scheduler), agent console, Nginx + Certbot under `/opt/agent-controller`. Provisions `MCP_OAUTH_PUBLIC_BASE_URL` (`http://{fqdn}:3100`) and a random `MCP_OAUTH_CALLBACK_SECRET` for Environment MCP OAuth callbacks. |
| `agenstra-manager`    | PostgreSQL, Agenstra Manager API, Nginx under `/opt/agent-manager`                                                                                                                                                                                                                                   |
| `decabill-billing`    | PostgreSQL, Valkey, OpenSearch, Decabill billing API (api/worker/scheduler), billing console, Nginx + Certbot under `/opt/decabill-billing`                                                                                                                                                          |

Containers share a defined application directory on the host (typically under `/opt/`). Environment variables for authentication, database connection, and product-specific settings are interpolated into the generated compose file from the subscription's requested configuration.

### Bare servers (no provisioning)

Plans can also offer the **no provisioning** option (`service: none`). The server is created without a product stack and without a script. Its user data only applies the SSH access baseline: the generated platform key in root's `authorized_keys`, password authentication disabled and root login limited to keys. These settings go in the `00-decabill-hardening.conf` drop-in, so they override image drop-ins such as `50-cloud-init.conf`. Customers reveal the access key on the service page as usual. Addon scripts are still appended. The update job skips these items. See [Scripts](./scripts.md#plan-linkage).

OpenSearch on `agenstra-controller` and `decabill-billing` is single-node, bound only to the compose network (no host port), with `vm.max_map_count=262144` set during cloud-init. Existing provisioned hosts do not pick this up from image pull alone; re-provision or replace the host compose file.

On `agenstra-manager` hosts, cloud-init installs a pinned, checksum-verified gVisor release right after Docker. It registers the Docker runtimes `runsc-systrap` and `runsc-systrap-hostnet`, which enable the **sandboxed** container isolation level for Agenstra environments. Docker's default runtime stays `runc`.

When the host exposes hardware virtualization (`/dev/kvm`, or a CPU with `vmx` / `svm` whose KVM modules can be loaded), cloud-init also registers `runsc-kvm` and `runsc-kvm-hostnet` for the **sandboxed-kvm** level (gVisor on its KVM platform). No libvirt or QEMU is installed on the host. The same `/dev/kvm` also enables the **microvm** level (a KVM microVM per environment). cloud-init prepares it first and independently of gVisor, so it is available even when the gVisor installation fails. The level needs nothing else on the host, because libvirt and QEMU ship inside the microVM worker image that the agent manager pulls. Servers at Hetzner or DigitalOcean normally do not expose KVM, so those hosts offer `sandboxed` only. At the other providers it depends on the server type.

Both steps are optional and never fail provisioning. On any failure they are rolled back; a KVM failure only rolls back the KVM runtimes, and the host keeps whatever it could set up (at least standard Docker).

**SSH access:** each provisioned item gets a newly generated ed25519 key pair. The private key is stored encrypted on the item, and the customer can reveal it once. The public key reaches the server in these ways:

- **At creation through the provider API (Hetzner, DigitalOcean, Akamai (Linode), dataforest):** Akamai (Linode) and dataforest take the key directly. At Hetzner or DigitalOcean it is registered as a temporary SSH key resource and passed when the server is created. It is deleted right after creation, including when creation fails. The server keeps the key, and no keys pile up on the account. With an SSH key, the provider issues no root password. If the key can't be registered, provisioning continues with user data only and logs a warning.
- **As an added cloud-config part of the user data (Vultr, AWS, Azure):** it installs the key for root before the script runs.
- **In user data:** every generated script writes the key to root's `authorized_keys` and installs the `00-decabill-hardening.conf` sshd drop-in (`PasswordAuthentication no`, `KbdInteractiveAuthentication no`, `PermitRootLogin prohibit-password`). It checks the config with `sshd -t` before restarting sshd. The drop-in sorts before image drop-ins such as `50-cloud-init.conf`, so its values apply. Custom templates in `user-data-template` mode are the admin's own script, and only the key from the provider API or the added part applies to them.

**Remote user data delivery:** generated scripts can outgrow the providers' user data limits. Providers flagged `supportsRemoteUserData` (all built-in providers, whose servers have a public network interface by default) therefore receive a small bootstrap stub of fixed size instead of the full script, as soon as `BILLING_PUBLIC_API_URL` is set:

1. At provisioning, Decabill stores the full script (stack user data plus appended addon scripts) as a payload, encrypted at rest. It also generates a one-time bootstrap token (only its SHA-256 hash is stored).
2. On first boot, the stub fetches the payload from `GET {BILLING_PUBLIC_API_URL}/public/scripts/payloads/{id}` over HTTPS only (stubs generated before the rename to "Scripts" use `/public/cloud-init/payloads/{id}`, which is still served as a deprecated alias). It sends the token in the `X-Decabill-Bootstrap-Token` header and the tenant in `X-Tenant`, and retries for about ten minutes while the network comes up.
3. The stub checks the payload's SHA-256 checksum, which is embedded in the stub, and acknowledges it (`POST …/ack`). The acknowledgement wipes the payload and token on the server. The stub then runs the payload from tmpfs (`/run/decabill-bootstrap`) and deletes it afterwards. The payload's exit code becomes the stub's exit code.
4. Without an acknowledgement, the payload can be fetched at most 5 times. It expires after `BILLING_SCRIPT_PAYLOAD_TTL_MINUTES` (default 60), and the `script-payload-cleanup.coordinator` job wipes it. Payloads are also wiped when provisioning fails before a server exists, and when the service is removed.

Every refusal (unknown id, wrong token, expired, limit reached, already acknowledged) answers `404`, and the routes are limited to 60 requests per minute and client. Behind a reverse proxy, set `TRUST_PROXY` so the limit applies per server rather than to the proxy address. Admins see the delivery mode and state (awaiting fetch, fetched, acknowledged, expired) in the service details. With remote delivery, the provider's stored user data and the instance metadata only hold the stub, not the generated secrets.

The full script stays inline in the provider's user data, exactly as before, when any of these applies:

- The provider is not flagged.
- `BILLING_PUBLIC_API_URL` is empty or not `https:`.
- `BILLING_SCRIPT_REMOTE_DELIVERY` is `false`.
- The user data isn't an executable script, for example a `#cloud-config` user-data template.

**User data limits (inline delivery):** the providers limit the user data they accept:

| Provider        | Limit                                            |
| --------------- | ------------------------------------------------ |
| Hetzner         | 32768 characters (submitted as plain text)       |
| DigitalOcean    | 64 KiB                                           |
| Vultr           | 64 KiB (assumed, not documented by the provider) |
| Akamai (Linode) | 65535 bytes, base64 encoded                      |
| AWS             | 16 KiB                                           |
| Azure           | 65535 bytes, base64 encoded                      |
| dataforest      | 32 KiB                                           |

User data above the limit is sent in the first of these forms that fits:

1. Compressed (gzip), which cloud-init unpacks on the server. dataforest does not support this form.
2. As a self-extracting script: a small shell script that carries the original script compressed, unpacks it to `/run`, runs it and removes it. This works for scripts only, not for `#cloud-config` templates.

Only if it is still too large is the order rejected before a server is created. With remote delivery, these limits apply to the stub only (about 1.5 KiB).

Hosts provisioned earlier receive new isolation runtimes with the next scheduled update (see [Subscription Item Update Scheduler](#subscription-item-update-scheduler)). See [Agenstra Container Isolation Levels](../../../agenstra/en/features/container-isolation.md).

Operators choose service kind and image tags through service type and plan configuration; the update scheduler pulls latest tagged images on a schedule.

**Node agent delivery:** with `BILLING_NODE_AGENT_DELIVERY` on, providers flagged `supportsNodeAgent` (all built-in providers) receive only the agent installer (itself inline or through the remote stub). The generated script becomes the first queued operation of the agent, which reports its exit code and output back (`node_action.failed` on failure). See [Node agent](./node-agent.md).

## Custom Service Kind

Plans may set `providerConfigDefaults.service` to `custom` and reference a script id. This path deploys a single Docker service defined by an admin template instead of the bundled agenstra-controller, agenstra-manager, or decabill-billing stacks.

Custom cloud-init installs Docker and runs one compose service with resolved environment variables. It does not install Nginx, Certbot, or the bundled PostgreSQL and product containers. The subscription item update scheduler skips custom items.

See **[Scripts](./scripts.md)** for environment variable metadata, admin UI, and order form behavior.

## TLS and DNS

TLS uses Let's Encrypt via Certbot installed in cloud-init (pip/venv under `/opt/certbot`):

- Initial bootstrap certificate generated with OpenSSL so Nginx can start immediately
- Production certificates requested with `certbot certonly --webroot` for the instance FQDN (`<hostname>.<hostname zone>`)
- On success, Nginx switches to Let's Encrypt certificate paths
- Automatic renewal in crontab with deploy hook to reload the Nginx container

The A record is created in the tenant's **service hostname zone** (Administration → Providers → DNS) through that zone's DNS provider. The item stores the zone and the record ID, so teardown deletes the record from the zone it was created in. Without a hostname zone, the legacy settings `CLOUDFLARE_ZONE_ID` and `DNS_BASE_DOMAIN` still apply; at startup they are adopted once as a platform hostname zone for tenants without zones. Without either, no record is created (warning only) and the server is still provisioned. See [DNS](./dns-manager.md).

Environment:

| Variable                       | Purpose                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `LETS_ENCRYPT_EMAIL`           | ACME account email                                                                                           |
| `BILLING_DEFAULT_DNS_PROVIDER` | DNS provider for new zones (default `cloudflare`)                                                            |
| `CLOUDFLARE_API_TOKEN`         | Cloudflare API token (tenant setting, no restart)                                                            |
| `CLOUDFLARE_ZONE_ID`           | Legacy: zone for the hostname A records when no hostname zone exists                                         |
| `DNS_BASE_DOMAIN`              | Legacy: base domain for hostnames and certificates when no hostname zone exists (falls back to `spirde.com`) |

Cloud-init waits for the DNS A record (`proxied: false`) to resolve to the host before requesting the certificate.

## SSH Access

Provisioning templates configure SSH for operational access. Key-based authentication is enabled; password authentication is disabled in generated `sshd` configuration.

The provisioning private key is stored encrypted on the subscription item and used by platform automation (updates, addons, resize helpers). Customers who need direct machine access can reveal that key **once** via:

`GET /subscriptions/{subscriptionId}/items/{itemId}/ssh-access-key`

Successful reveal sets `sshAccessGranted` on the item (from `ssh_access_granted_at`), returns the OpenSSH private key once, and blocks further reveals (`409`). Viewing the key may limit technical support for that specific service. The Overview dashboard shows a confirmation disclaimer before reveal and a badge after access is granted.

A webhook (`subscription.ssh_access_granted`) and customer email are sent on successful reveal with metadata only (never the key). The email asks the recipient to contact support if they did not perform the action.

### SSH host key pinning

Platform SSH connections (provisioning login probe, item updates, addon scripts, Containers) verify the server's host key. The provider APIs do not expose host keys, so Decabill uses **trust on first use**: the first successful connection after provisioning pins the SHA-256 fingerprint (`SHA256:...`, stored encrypted in `ssh_host_key_fingerprint` of the subscription item) and every later connection must present the same key. A different key refuses the connection with a clear error and an error log (possible man-in-the-middle or a reused IP). Provisioning a new server for the item clears the pin. After a legitimate key change (rebuilt or restored server) an admin or manager resets the pin with `POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/reset-ssh-host-key` (scope `subscriptions:admin`, audited); the next connection pins the new key. The guest power-off fallback of DigitalOcean (no subscription item context) does not verify host keys.

**Accepted risk [DR-001](../security/accepted-risks.md#dr-001-provisioning-ssh-cloud-init-templates):** Cloud-init may configure root SSH access and install root `authorized_keys` for first-boot automation. Compensating controls include network restrictions, key rotation, and bastion access. See [Security (Accepted risks)](../security/accepted-risks.md).

## Nested Provisioning Tokens

Optional `requestedConfig` keys on subscription order allow the provisioned instance to provision additional servers:

- `hetznerApiToken` - Hetzner API token injected into instance environment
- `digitaloceanApiToken` - DigitalOcean API token injected into instance environment

Use only when the product stack requires nested cloud automation.

## Server Information and Control

After provisioning:

- `GET /subscriptions/{subscriptionId}/items/{itemId}/server-info` - Live status from provider API
- Start, stop, restart via action endpoints (see [Dashboard and Server Control](./dashboard-and-server-control.md))

## Subscription Item Update Scheduler

A background scheduler connects to each provisioned host via SSH (key stored on the subscription item) at `SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL` (default 24 hours) and runs:

```bash
docker compose up -d --pull=always
```

in the application directory. This pulls latest container images and recreates services. Failures are logged on the host under `/var/log/agent-controller-update.log`, `/var/log/decabill-billing-update.log`, or equivalent per service kind.

On `agenstra-manager` hosts the update first refreshes the container isolation runtimes. It writes the current host preparation script to `/opt/agent-manager/agenstra-gvisor.sh` and runs `install`. Hosts provisioned before an isolation level existed (e.g. `sandboxed-kvm`) get it this way when the host supports it.

The refresh is idempotent. It only reloads Docker, so running environments are not restarted. It never fails the update: a failure is logged as a warning and the host keeps its previous runtimes, and the agent manager probes what it can actually run. New runtimes show up in the manager's capabilities right away when the update recreated the manager. Otherwise they appear at its next scheduled probe, or on **Re-check isolation** in the console.

The update command fails (non-zero exit, `ERROR: Update failed` in the log) when `docker compose` fails or the application directory is missing.

## Provisioning outcome notifications

When a subscription item finishes (or fails) cloud provisioning, Decabill publishes:

| Event                           | When                                                                                                                 |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `subscription.provisioned`      | Item reaches `provisioningStatus=active` after server create (includes itemId, hostname, service, providerReference) |
| `subscription.provision_failed` | Provisioning fails (includes itemId, errorMessage, optional providerReference; never config secrets)                 |

See [Webhooks](./webhooks.md).

## Server deletion when a service ends

When a subscription ends (cancellation, withdrawal, expiry), its servers are deleted at the provider. If the provider refuses (rejected or missing credentials, outage, locked server), the subscription ends anyway and Decabill keeps trying: after 5 minutes, 15 minutes, 1 hour and 6 hours, then once a day until the server is gone.

- **Action Center:** the server appears under "Servers not deleted" from the first failure, with its id at the provider and the provider's error.
- **Notification:** admins and managers are notified when the first retry failed too (event `subscription.service.deletion_failed`), and once the server is gone (`subscription.service.deletion_resolved`). Customers are not notified.
- **Manual actions:** open the subscription under **Administration > Subscriptions** and use the menu of the service. **Try deletion again** runs an attempt right away. **Mark as deleted** ends the retries without calling the provider, for servers someone already deleted there. Decabill never assumes this on its own: a provider also answers "not found" when the credentials belong to a different account.

Deletions that failed before this feature was installed are not retried automatically and have no Action Center entry. The affected services show "Server not deleted" in the subscription's service list, where the same actions are available.

Servers in a customer's own cloud account follow different rules, see [Customer cloud accounts](./customer-cloud-accounts.md).

## Optional Instance Configuration

Subscription `requestedConfig` can include authentication mode for the provisioned stack (`users`, `api-key`, `oidc`, `saml`), SMTP settings, and Git or API credentials where the plan schema allows. Values are passed securely through user-data into the generated compose environment.

## API Endpoints

| Method | Path                                                                                         | Purpose                      |
| ------ | -------------------------------------------------------------------------------------------- | ---------------------------- |
| GET    | `/service-types/providers`                                                                   | List providers and schemas   |
| GET    | `/service-types/providers/{providerId}/server-types`                                         | Server types and pricing     |
| POST   | `/availability/check`                                                                        | Pre-order capacity check     |
| GET    | `/subscriptions/.../server-info`                                                             | Live server metadata         |
| POST   | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/retry-server-deletion` | Delete a leftover server now |
| POST   | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/mark-server-deleted`   | End the deletion retries     |

Provisioning itself is triggered internally by subscription and backorder services, not via a standalone public provision endpoint.

## Related documentation

- **[Subscriptions](./subscriptions.md)** Order flow
- **[Backorders](./backorders.md)** Retry when capacity unavailable
- **[DNS](./dns-manager.md)** DNS zones, hostname zone and DNS providers
- **[Service Types and Plans](./service-types-and-plans.md)** Provider schemas
- **[Customer operating system selection](./customer-os-image-selection.md)** OS images per order
- **[Dashboard and Server Control](./dashboard-and-server-control.md)** Power actions
- **[Security (Accepted risks)](../security/accepted-risks.md)** **DR-001** provisioning SSH
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** Server info schemas

---

_Provisioned instances are owned by the subscribing customer within the current tenant scope._
