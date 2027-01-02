<!-- nav: Client Management -->

# Client Management

Client management enables you to connect to and manage multiple remote agent-manager instances from a single console.

## Overview

A client represents a connection to a remote agent-manager service. You can either:

1. **Connect to an existing agent-manager** If you already have an agent-manager running
2. **Provision a new server** Automatically provision a cloud server with agent-manager deployment

When using users, oidc or saml authentication, Agenstra supports **per-client permissions** to enable multi-tenant scenarios. Each client has a creator and can have multiple associated users with different roles.

## Creating a Client

### Connect to Existing Agent-Manager

1. Navigate to the Workspaces section in the frontend
2. Click "Create workspace" (the **+** button above the workspace list) and keep "Existing workspace" selected
3. Fill in the workspace details:
   - **Name**: A descriptive name for this client
   - **Endpoint**: The HTTP API endpoint of your agent-manager (e.g., `http://localhost:3000`). Socket.IO and VNC use the same origin (`/socket/agents`, `/socket/vnc`).
   - **Authentication type**: Choose `api_key`, `oidc` or `mtls` (client certificate; manual clients only)
   - **API key** (if using API key): The API key for authentication
   - **OIDC client credentials** (if using OIDC): client ID, secret, optional issuer and scope
4. Click "Create"

The system will:

- Create the client entity in the database
- Verify the connection to the remote agent-manager
- Fetch and store the client configuration (Git repository URL, available agent types)
- Return the client details including the API key (if API_KEY type)

### Provision a New Server

See the [Server Provisioning](./server-provisioning.md) documentation for details on automated server provisioning.

## Client Configuration

Each client includes a `config` field that is automatically fetched from the remote agent-manager:

- **`gitRepositoryUrl`** The Git repository URL configured on the agent-manager instance
- **`agentTypes`** Array of available agent provider types (e.g., `['opencode']`)

This configuration allows you to discover which agent types are available on each remote agent-manager instance.

Agent managers that support container isolation levels also report **`isolation`** in `config` (their probed capability record).

## Workspace Isolation Summary

Each client response includes an **`isolation`** summary of the workspace host's [container isolation levels](./container-isolation.md):

- **`recommendedLevel`** Strongest ready level (`microvm`, `sandboxed-kvm`, `sandboxed` or `standard`), preselected for new environments; `null` when the host cannot run environments
- **`availableLevels`** Ready levels, strongest first
- **`levels`** State (`ready`, `unsupported`, `probe-failed`, `disabled-by-admin`, ...), runtime and reason code per level
- **`revision`** Capability revision submitted with environment creation (stale selections are rejected)
- **`levels`** Per-level state; always contains `standard`, `sandboxed`, `sandboxed-kvm` and `microvm` (levels an older manager does not report are `unsupported` with `E_MANAGER_UNSUPPORTED`)
- **`supported`** `false` when the agent manager predates isolation levels (standard-only)
- **`stale`** `true` when the agent manager was unreachable and the last stored snapshot is shown

The console shows the levels on the workspace and offers a **Re-check isolation** action in the Edit workspace dialog (`POST /api/clients/:id/isolation/probe`, workspace management access) after a host has been prepared for gVisor (or KVM). The workspace list shows **MicroVM available** when the microvm level is ready, otherwise **KVM sandbox available** when the sandboxed-kvm level is ready. Capability changes are published as `isolation.*` [webhook](./webhooks.md) events.

## Managing Clients

### View Clients

- List all clients with their status and configuration
- View client details including endpoint and authentication type
- See available agent types for each client
- See a stacked provisioning progress bar (one segment per environment being created or updated) on workspaces with running environment operations
- Workspaces that cannot be reached show a warning icon; when selected, the environments list shows an unavailable-content empty state below the search with the connection error, and search/add controls are disabled

### Update Client

1. Open the row menu of the workspace in the Workspaces list
2. Click "Edit" (opens the **Edit workspace** dialog)
3. Modify the workspace details
4. Click "Save"

When the **endpoint**, the **authentication type** or the **OIDC issuer** changes, the credentials of the (new)
authentication type must be entered again in the same update (API key; OIDC client ID and secret; mTLS certificate and
private key). The API rejects the update with **400** otherwise, and the console shows a hint and keeps **Save**
disabled until they are filled in. Stored credentials are never sent to a changed endpoint or issuer.

Administrators see a warning in the **Edit workspace** dialog when the workspace's agent manager also hosts other
workspaces: environments on one agent manager can read the files of every environment it hosts, so those workspaces
form one trust domain. See [Trust domain](../security/container-images.md#trust-domain-one-agent-manager).

If somebody else has changed the workspace in the meantime, API clients can prevent that their input overwrites it: they
send the `version` of the workspace in the header `X-Entry-Version` when they update or delete it. If it has changed
since, the answer is `409` with the code `ENTRY_CHANGED` and the saved workspace in `current`. Without the header the
last change wins.

### Delete Client

1. Open the row menu of the workspace in the Workspaces list
2. Click "Delete"
3. Confirm deletion in the **Delete workspace** dialog

**Note**: Deleting a client also deletes all stored agent credentials for that client.

## Per-Client Permissions

When using **users**, **oidc** or **saml** authentication, access to clients is controlled by per-client permissions. In **api-key** mode, users do not play a role and all permission checks are bypassed.

### Access Control Rules

Access to a client is granted if:

- The user is a **global admin** (role `admin` in the users table)
- The user is the **creator** of the client (`user_id` matches)
- The user is in the `client_users` relationship table for that client

### Client Roles

Each user-client relationship has a role:

- **`admin`** Can manage users (add/remove) and has full access to the client
- **`user`** Can access the client but cannot manage users

### Managing Client Users

Users are added to clients by their email address. This applies to users, oidc and saml authentication; in api-key mode, users do not play a role and these endpoints are not applicable.

**Permissions**:

- Global admins can add any role and remove anyone
- Client creators can add any role and remove anyone
- Client admins can only add users with `user` role and remove users (not other admins)
- Client users cannot add or remove anyone

## Authentication Types

### API Key Authentication

- **Type**: `api_key`
- **Configuration**: API key is auto-generated or provided
- **Usage**: API key is used for all HTTP requests to the agent-manager
- **Storage**: API key is stored securely in the database

### OIDC Authentication

- **Type**: `oidc` (the agent-manager runs `AUTHENTICATION_METHOD=oidc`)
- **Configuration**: `oidcClientId`, `oidcClientSecret` (write only), optional `oidcIssuer` (defaults to the controller's `OIDC_ISSUER`) and `oidcScope`
- **Usage**: OAuth 2.0 client credentials grant against the issuer's discovered token endpoint, with token caching
- **SSRF policy**: a per-client issuer other than `OIDC_ISSUER` (and its token endpoint) must pass the same checks as client endpoints (`CLIENT_ENDPOINT_ALLOWED_HOSTS`, no private addresses)
- **Token Management**: Tokens are automatically cached and refreshed

### mTLS (Client Certificate) Authentication

- **Type**: `mtls` (the agent-manager runs `AUTHENTICATION_METHOD=mtls` and trusts the certificate's CA via `MTLS_CA_CERT`)
- **Configuration**: `mtlsCertificate` (PEM chain, leaf first) and `mtlsPrivateKey` (unencrypted PEM, write only); in the console select both files. They are validated as a pair and replaced together
- **Usage**: every HTTP request and websocket handshake to the manager carries a fresh certificate assertion (`Authorization: Certificate …`, 60 s, `aud` = manager origin)
- **Storage**: the private key is stored AES-256-GCM encrypted and never returned; responses include the certificate fingerprint, CN and expiry. Switching to another type deletes the pair
- **Not available** for provisioned servers. See [Authentication - controller → agent-manager over mTLS](./authentication.md#controller-agent-manager-over-mtls)

## API Endpoints

### Client Management

- `GET /api/clients` - List all clients (filtered by user access in users/oidc/saml mode)
- `GET /api/clients/:id` - Get a single client by UUID
- `POST /api/clients` - Create a new client
- `POST /api/clients/:id` - Update an existing client
- `DELETE /api/clients/:id` - Delete a client
- `GET /api/clients/:id/isolation` - Container isolation summary of the workspace host
- `POST /api/clients/:id/isolation/probe` - Re-probe the container isolation levels of the workspace host

### Client User Management (users/oidc/saml authentication only)

- `GET /api/clients/:id/users` - List users associated with a client
- `POST /api/clients/:id/users` - Add a user to a client by email
- `DELETE /api/clients/:id/users/:relationshipId` - Remove a user from a client

In api-key mode, users do not play a role; these endpoints are not applicable.

For detailed API documentation, see the application and API reference docs linked below.

## Related documentation

- **[Server Provisioning](./server-provisioning.md)** Automated server provisioning
- **[Agent Management](./agent-management.md)** Managing agents for a client
- **[Container Isolation Levels](./container-isolation.md)** Standard, gVisor-sandboxed, gVisor-on-KVM and microVM environments
- **[WebSocket Communication](./websocket-communication.md)** Real-time communication with clients
- **[Backend Agent Controller Application](../applications/backend-agent-controller.md)** Application details

---

_For detailed API specifications, see the application docs linked below._
