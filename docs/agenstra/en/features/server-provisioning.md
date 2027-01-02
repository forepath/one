<!-- nav: Server Provisioning -->

# Server Provisioning

Automated cloud server provisioning with Docker and agent-manager deployment. Supports Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure and dataforest.

## Overview

Server provisioning enables you to automatically:

1. Create a cloud server instance
2. Install Docker CE (and, where supported, the gVisor runtimes for [sandboxed environments](./container-isolation.md), plus the KVM runtimes when the server exposes `/dev/kvm`)
3. Deploy PostgreSQL and agent-manager containers
4. Configure authentication, Git repositories, and agent settings
5. Create a client entity in the controller

## Supported Providers

A built-in provider is available once its credentials are complete, as environment variables or in the console settings (no restart needed). Providers without complete credentials are not listed, and requests for them are rejected. Additional cloud backends can be added at runtime via [Dynamic provider plugins](./dynamic-provider-plugins.md) (`DYNAMIC_PROVISIONING_PROVIDERS`).

All built-in providers work the same way: Agenstra waits up to 10 minutes until a new server is ready. A server that does not get ready is removed again, so that it does not cost anything.

#### Hetzner

- **Provider Type**: `hetzner`
- **Requires**: `HETZNER_API_TOKEN` environment variable
- **Server Types**: Various sizes (e.g., `cx11`, `cx21`, `cx31`)
- **Locations**: Multiple datacenters (e.g., `fsn1`, `nbg1`, `hel1`)

#### DigitalOcean

- **Provider Type**: `digital-ocean`
- **Requires**: `DIGITALOCEAN_API_TOKEN` environment variable
- **Server Types**: Various sizes (e.g., `s-1vcpu-1gb`, `s-2vcpu-2gb`)
- **Locations**: Multiple regions (e.g., `fra1`, `nyc3`, `sgp1`)

#### Vultr

- **Provider Type**: `vultr`
- **Requires**: `VULTR_API_KEY`
- **Locations**: e.g. `fra`, `ams`, `ewr`

#### Akamai (Linode)

- **Provider Type**: `linode`
- **Requires**: `LINODE_API_TOKEN`
- **Locations**: e.g. `eu-central`, `us-east`

#### AWS

- **Provider Type**: `aws`
- **Requires**: `AWS_PROVISIONING_ACCESS_KEY_ID`, `AWS_PROVISIONING_SECRET_ACCESS_KEY`
- **Locations**: e.g. `eu-central-1`, `us-east-1`

#### Azure

- **Provider Type**: `azure`
- **Requires**: `AZURE_PROVISIONING_TENANT_ID`, `AZURE_PROVISIONING_CLIENT_ID`, `AZURE_PROVISIONING_CLIENT_SECRET`, `AZURE_PROVISIONING_SUBSCRIPTION_ID`
- **Locations**: e.g. `germanywestcentral`, `westeurope`

#### dataforest

- **Provider Type**: `dataforest`
- **Requires**: `DATAFOREST_API_TOKEN`, `DATAFOREST_PROJECT_ID`
- **Locations**: `fra01`
- **Image**: Debian 13

#### Notes on Vultr, Akamai (Linode), AWS, Azure and dataforest

- **AWS:** an access key of an IAM user with these actions: `ec2:DescribeRegions`, `DescribeInstanceTypes`, `DescribeInstanceTypeOfferings`, `DescribeImages`, `DescribeSubnets`, `DescribeVpcs`, `DescribeInstances`, `DescribeNetworkInterfaces`, `DescribeAddresses`, `DescribeSecurityGroups`, `RunInstances`, `StartInstances`, `StopInstances`, `RebootInstances`, `TerminateInstances`, `ModifyInstanceAttribute`, `CreateSecurityGroup`, `AuthorizeSecurityGroupIngress`, `DeleteSecurityGroup`, `CreateNetworkInterface`, `DeleteNetworkInterface`, `AllocateAddress`, `AssociateAddress`, `ReleaseAddress` and `CreateTags` (all `ec2:`), plus `cloudwatch:GetMetricData` and `pricing:GetProducts`. Every server uses one Elastic IP address; AWS allows 5 per region by default, so raise the quota **EC2-VPC Elastic IPs** first. Only regions enabled in the account are listed.
- **Azure:** an app registration with a client secret and the role **Contributor** on the subscription. Register the resource providers `Microsoft.Compute`, `Microsoft.Network` and `Microsoft.Insights` in the subscription. Every server gets its own resource group.
- **Vultr:** an API key. Allow the outgoing IP address of the backend in the access control of the key.
- **Akamai (Linode):** a personal access token with read/write access to Linodes.
- **dataforest:** a personal access token of the team that may create servers, and the ID of the project they belong to. The team must be set up completely (status `ready`).
- **Firewall:** all inbound traffic is open at the provider, as with Hetzner. On AWS and Azure a security group is created per server for this.
- **Prices:** server types and prices depend on the location (`GET /api/clients/provisioning/providers/{type}/server-types?location=`, with `currency`). AWS and Azure prices contain the system disk (32 GB) and the public IPv4 address, but no traffic. dataforest prices are net and contain the public IPv4 address.

> Vultr, Akamai (Linode), AWS, Azure and dataforest were tested against a simulator of their documented APIs, not against real accounts.

## Who can provision (and who pays)

Provisioning is **intentionally open to every user with the `clients:write` scope** (interactive users and PATs that
carry it); there is **no per-user quota**. Every provisioned server is created with the **operator's provider token**
(the credentials listed above or the token of a provisioning plugin), so each server is billed to the
operator's cloud account, not to the requesting user.

- The provisioning route is rate limited to **5 requests per minute** per client IP; beyond that it answers **429**.
- Deleting a workspace's provisioned server (`DELETE /clients/{id}/provisioning`) needs the same rights as deleting the workspace.
- Operators who need tighter control should limit who holds `clients:write`, leave the provider tokens unset where
  provisioning is not wanted (the provider is then unavailable), use provider-side spending limits / budget alerts,
  and review provisioned servers regularly (for example in the admin overview or the provider console).

## Provisioning Process

```mermaid
sequenceDiagram
    participant U as User
    participant AC as Agent Controller
    participant P as Cloud Provider
    participant S as Server
    participant D as Docker
    participant AM as Agent Manager

    U->>AC: Provision Server
    AC->>P: Create Server
    P->>S: Provision Server
    S->>S: Install Docker (cloud-init)
    S->>S: Install and verify gVisor runtimes (optional, rolls back on failure)
    S->>S: Prepare KVM and register gVisor KVM runtimes (only with /dev/kvm, rolls back on failure)
    S->>D: Start PostgreSQL Container
    S->>D: Start Agent-Manager Container
    S-->>P: Server Ready
    P-->>AC: Server Info
    AC->>AC: Create Client Entity
    AC->>AC: Create Provisioning Reference
    AC-->>U: Client Created
```

## Provisioning Request

The provisioning endpoint accepts a `ProvisionServerDto` with the following fields:

### Required Fields

- **`providerType`** Provider identifier (`"hetzner"`, `"digital-ocean"`, `"vultr"`, `"linode"`, `"aws"`, `"azure"`, `"dataforest"` or a plugin)
- **`serverType`** Server type identifier (e.g., `"cx11"` for Hetzner, `"s-1vcpu-1gb"` for DigitalOcean)
- **`name`** Server name (required)
- **`authenticationType`** Authentication type (`"api_key"` or `"oidc"`)

### Optional Fields

- **`description`** Server description
- **`location`** Datacenter location slug (e.g., `"fsn1"`, `"nbg1"` for Hetzner; `"fra1"`, `"nyc3"` for DigitalOcean). UIs load human-readable labels from `GET /api/clients/provisioning/providers/:providerType/locations`.
- **`apiKey`** API key for API_KEY authentication (auto-generated if not provided)
- **`oidcClientId`** OIDC client ID (required for OIDC authentication)
- **`oidcClientSecret`** OIDC client secret (required for OIDC authentication)
- **`oidcIssuer`** OIDC issuer (optional, defaults to the controller's `OIDC_ISSUER`)
- **`oidcScope`** Scopes for the client credentials grant (optional)
- **`gitRepositoryUrl`** Git repository URL for agent workspace
- **`gitUsername`** Git username for repository access
- **`gitToken`** Git token/personal access token for repository access
- **`gitPassword`** Git password for repository access (alternative to token)
- **`agentDefaultImage`** Default Docker image for agents (defaults to `ghcr.io/forepath/agenstra-manager-worker:latest`)

## Provisioning Steps

1. **Server Creation**: The provider creates a cloud server instance
2. **Docker Installation**: The server automatically installs Docker CE via cloud-init user data script
3. **gVisor Runtime (optional)**: The script first loads (and persists) the KVM modules when the CPU supports hardware virtualization, independently of gVisor, so `/dev/kvm` is available to the microvm level even if gVisor cannot be installed. It then installs a pinned, checksum-verified gVisor release, registers the Docker runtimes `runsc-systrap` / `runsc-systrap-hostnet` (`--platform=systrap`, no KVM required) next to the default `runc` runtime, and verifies them. On any failure the installation is rolled back; provisioning continues and the host offers the standard level only. Only if `/dev/kvm` is usable, the script then registers and verifies `runsc-kvm` / `runsc-kvm-hostnet` (`--platform=kvm`) for the sandboxed-kvm level; a KVM failure only rolls back the KVM runtimes. Hosts with a usable `/dev/kvm` can also offer the microvm level, which needs nothing else on the host (the manager pulls the microVM worker image). Hetzner servers and DigitalOcean droplets normally do not expose `/dev/kvm`, so sandboxed-kvm and microvm usually report `unsupported` there. See [Host preparation](./container-isolation.md#host-preparation)
4. **Database Setup**: PostgreSQL container is started with health checks
5. **Agent-Manager Deployment**: Agent-manager container is deployed with:
   - Authentication configuration (API key or OIDC)
   - Database connection to PostgreSQL
   - Git repository configuration (if provided)
   - Agent default image override (if provided)
6. **Client Creation**: A client entity is created in the database with the server's endpoint
7. **Reference Storage**: A provisioning reference links the client to the cloud server

## Server Configuration

The provisioned server exposes:

- **HTTP / Socket.IO / VNC**: Port 3000 (`/api/`, `/socket/agents`, `/socket/vnc`, `/socket.io/`)

## Environment Variables Interpolation

All configuration values are properly interpolated into the docker-compose.yml file on the provisioned server:

- **Authentication**: `STATIC_API_KEY` or `AUTHENTICATION_METHOD=oidc` with `OIDC_ISSUER`, `OIDC_TOKEN_VALIDATION=OFFLINE` and `OIDC_AUTHORIZED_PARTIES=<clientId>`. The client secret stays in the controller and never reaches the server
- **Git Configuration**: `GIT_REPOSITORY_URL`, `GIT_USERNAME`, `GIT_TOKEN`, `GIT_PASSWORD`
- **Agent Image**: `AGENT_DEFAULT_IMAGE` (optional override for worker image)
- **Container isolation**: the manager uses its defaults (`AGENT_SANDBOX_RUNTIME=runsc-systrap`, `AGENT_SANDBOX_KVM_RUNTIME=runsc-kvm`, probes enabled); the gVisor release and its SHA-512 checksums are pinned in the generated cloud-init script (the same step runs for every provider and for Decabill-provisioned agent manager hosts)

Values are securely passed from the frontend through the backend to the user data script, which generates the docker-compose.yml with all environment variables properly set.

## Managing Provisioned Servers

### View Server Information

- Get server information (IP address, status, etc.) for a provisioned client
- View server configuration and deployment status

### Delete Provisioned Server

1. Open the row menu of the provisioned workspace in the Workspaces list
2. Click "Delete"
3. Confirm deletion in the **Delete workspace** dialog (it warns that the server is deleted as well)

The system will:

- Delete the cloud server instance
- Delete the client entity
- Delete the provisioning reference

If the cloud provider does not answer or is no longer available, the workspace is deleted anyway. Administrators then get a notice with the ID of the server (event `client.deprovision_failed`), because it may still run and cost money.

**Warning**: This will permanently delete the server and all associated data.

## API Endpoints

### Server Provisioning

- `GET /api/clients/provisioning/providers` - List available provisioning providers
- `GET /api/clients/provisioning/providers/:providerType/server-types` - Get available server types for a provider
- `GET /api/clients/provisioning/providers/:providerType/locations` - Get geography options with human-readable labels
- `POST /api/clients/provisioning/provision` - Provision a new server and create a client
- `GET /api/clients/:id/provisioning/info` - Get server information for a provisioned client
- `DELETE /api/clients/:id/provisioning` - Delete a provisioned server and its associated client

For detailed API documentation, see the application and API reference docs linked below.

## Related documentation

- **[Client Management](./client-management.md)** Managing clients
- **[Container Isolation Levels](./container-isolation.md)** gVisor host preparation and sandboxed environments
- **[Dynamic provider plugins](./dynamic-provider-plugins.md)** Adding custom provisioning providers
- **[Backend Agent Controller Application](../applications/backend-agent-controller.md)** Application details

---

_For detailed provisioning information, see the application docs linked below._
