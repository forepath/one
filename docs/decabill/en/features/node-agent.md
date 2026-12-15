<!-- nav: Node agent -->

# Node agent

The Decabill node agent is a small service on provisioned servers. It connects out to the billing API, receives the
operations queued for its server (provisioning scripts, add-on scripts, stack updates, Container Manager queries,
metrics scripts), runs them and reports the results. It is the third way scripts reach a server, next to the two
cloud-init variants:

| Delivery | What the provider receives                    | Who runs the script         | Later operations          |
| -------- | --------------------------------------------- | --------------------------- | ------------------------- |
| Inline   | The full script as user data                  | cloud-init                  | SSH                       |
| Remote   | A bootstrap stub that fetches the script      | cloud-init (stub)           | SSH                       |
| Agent    | The agent installer (itself inline or remote) | The agent, as queued action | Agent (SSH as a fallback) |

With the agent, cloud-init only installs Node.js and the agent. Everything else arrives over the agent's connection,
so providers that offer no cloud-init but only pre-built images can be supported later with the same scripts.

## When the agent is used

Agent delivery is chosen automatically, like remote delivery:

1. `BILLING_NODE_AGENT_DELIVERY` is on (default; Administration → Settings → Provisioning).
2. The provider is flagged `supportsNodeAgent` (Hetzner and DigitalOcean; dynamic provider plugins may set it).
3. `BILLING_PUBLIC_API_URL` is an `https` URL reachable from the servers, and the API ships the agent bundle.
4. The built script is an executable script (`#!…`). `#cloud-config` user data stays with cloud-init.

If any condition is not met, the server gets inline or remote cloud-init delivery exactly as before. None of the three
modes was removed.

Existing servers can adopt the agent: administrators use **Install agent** on the service details (installs over SSH).

## Installation

The installer (`node-agent-installer.utils.ts`) runs as root through cloud-init (or over SSH):

- installs Node.js from the official tarball at a pinned version, verified against checksums kept in the code;
- downloads the agent bundle from `GET /api/public/node-agent/bundle` and verifies the sha256 embedded in the installer;
- writes `/etc/decabill-node-agent/agent.json` (mode 0600) with the API URL, tenant, one-time enrollment token, the
  node id the token belongs to, and the tenant's node agent signing key with its fingerprint (both pinned);
- installs the systemd unit `decabill-node-agent` (restart always, except exit code 78 = revoked / not enrollable).

Layout: `/opt/decabill-node-agent` (Node.js and `agent.cjs`), `/etc/decabill-node-agent` (config),
`/var/lib/decabill-node-agent` (identity, listener certificate), `/run/decabill-node-agent` (action scripts, tmpfs).

## Enrollment, authentication and encryption

1. **Enrollment** (`POST /api/public/node-agent/enroll`): the agent creates its Ed25519 identity key on the node (the
   private key never leaves it) and redeems the one-time token (header `x-decabill-enrollment-token`) together with a
   signature proving possession of the new key. Decabill stores only the token hash and the public key; the token is
   single use and expires (`BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES`, default 120). The response must confirm the node
   id and the signing key from the installer config; the agent stores only those local values, never the response.
2. **Connection** (`socket/node-agents`): every connect is signed with the identity key (timestamp within 60 s, single
   use nonce). User sessions, personal access tokens and API keys are not accepted on this namespace.
3. **Session**: both sides exchange fresh X25519 keys, the server signs its part with the tenant signing key, and both
   derive one AES-256-GCM key per direction. Every message travels encrypted inside `frame` events with a strictly
   increasing counter. TLS terminating proxies, load balancers and log pipelines see only ciphertext. Replayed,
   reordered or tampered frames end the connection; sessions are renewed every 12 hours.
4. **Credential rotation**: the agent rotates its identity key every `BILLING_NODE_AGENT_KEY_ROTATION_DAYS` (default 7).
   The new key signs its own registration inside the authenticated session; the previous key stays valid until the
   agent connected once with the new one (crash safe).
5. **Revocation**: administrators revoke an agent on the service details. It is refused from then on, its open actions
   are canceled, a connected agent stops itself. Deprovisioning a service revokes its agent.

## Agent listener (port 17443)

The agent also runs its own TLS listener, by default on TCP **17443** (`BILLING_NODE_AGENT_LISTEN_PORT`). The port was
chosen to stay clear of common web, game, voice and orchestration ports and below the Linux ephemeral port range.
No public CA is involved: the agent creates a self-signed certificate and registers it, with its fingerprint, over
the authenticated, encrypted session. Decabill probes with full TLS validation: the registered certificate is the
only trusted CA and its fingerprint is pinned, so certificate validation is never switched off. The certificate is renewed every 30 days and on every identity key
rotation. Today the listener only answers a probe signed by the tenant signing key (**Check listener** on the service
details); every other request gets an empty `404`.

Open the port in provider firewalls only if you use the probe.

## Actions

Operations are rows in `billing_node_actions` (script and output encrypted at rest). The API process holding the
agent's connection dispatches them at once (Valkey/Redis pub/sub between API, worker and scheduler; database polling as
fallback).

| Mode          | Used for                                                                   | Kept                                  |
| ------------- | -------------------------------------------------------------------------- | ------------------------------------- |
| `durable`     | Provisioning script, add-on provision / deprovision scripts, stack updates | Redelivered after reconnects; history |
| `interactive` | Container Manager listings and actions, metrics scripts, Docker checks     | Deleted one hour after completion     |

An action id runs at most once on the node. Queued actions expire after `BILLING_NODE_AGENT_ACTION_TTL_HOURS`
(default 24); running actions time out after their own timeout. Every operation that used SSH before
(`NodeExecutionService`) now uses the agent when it is connected and falls back to SSH otherwise, so services keep
working while an agent is offline or not installed.

Customers see the agent status and the action history (status, purpose, exit code) of their own services
(`nodes:read`). Script output and error texts are visible to administrators only (`nodes:admin`), because operator
scripts may contain secrets.

## Monitoring

Connected agents report host metrics every `BILLING_NODE_AGENT_METRICS_SECONDS` (default 300): CPU, memory, disk
usage of `/`, load average and network throughput. They appear as the source **Node agent** in the Monitoring
section of the service details ([Service metrics](./service-metrics.md)); samples are kept for
`BILLING_NODE_AGENT_METRICS_RETENTION_DAYS` (default 30).

## Updates

The agent bundle is part of the billing API image, so agents and API share one release. **Update agent** on the
service details queues a self-update: the agent downloads the bundle from the API it is enrolled with (with `curl`, like the
installer: https only, no redirects, bounded size and time) into a temporary file, verifies the checksum announced over
the encrypted session, only then replaces the installed bundle and restarts.

## Webhooks

`node_agent.enrolled`, `node_agent.online`, `node_agent.offline`, `node_agent.key_rotated`, `node_agent.revoked` and
`node_action.failed` (durable actions only). Payloads carry ids and the hostname, never keys, tokens or script content.
See [Webhooks](./webhooks.md).

## API

| Method and path                                                                       | Scope         |
| ------------------------------------------------------------------------------------- | ------------- |
| `POST /public/node-agent/enroll`                                                      | public, token |
| `GET /public/node-agent/bundle`                                                       | public        |
| `GET /subscriptions/{subscriptionId}/items/{itemId}/node-agent`                       | `nodes:read`  |
| `GET /subscriptions/{subscriptionId}/items/{itemId}/node-agent/actions`               | `nodes:read`  |
| `GET /admin/billing/node-agents`                                                      | `nodes:admin` |
| `GET /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/node-agent`         | `nodes:admin` |
| `GET /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/node-agent/actions` | `nodes:admin` |
| `POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/node-agent/*`      | `nodes:admin` |

The admin actions are `revoke`, `install`, `probe` and `update`.

## Settings

| Setting                                     | Default              | Meaning                                               |
| ------------------------------------------- | -------------------- | ----------------------------------------------------- |
| `BILLING_NODE_AGENT_DELIVERY`               | `true`               | Use the agent for new servers of supporting providers |
| `BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES` | `120`                | Validity of the one-time enrollment token             |
| `BILLING_NODE_AGENT_KEY_ROTATION_DAYS`      | `7`                  | Identity key rotation interval                        |
| `BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS`  | `90`                 | Silence after which an agent counts as offline        |
| `BILLING_NODE_AGENT_HEARTBEAT_SECONDS`      | `30`                 | Heartbeat interval                                    |
| `BILLING_NODE_AGENT_METRICS_SECONDS`        | `300`                | Host metrics interval                                 |
| `BILLING_NODE_AGENT_METRICS_RETENTION_DAYS` | `30`                 | Retention of host metric samples                      |
| `BILLING_NODE_AGENT_ACTION_TTL_HOURS`       | `24`                 | Expiry of queued, never dispatched actions            |
| `BILLING_NODE_AGENT_LISTEN_PORT`            | `17443`              | Port of the agent's TLS listener                      |
| `BILLING_NODE_AGENT_SOCKET_URL`             | derived              | Socket URL for agents (default: public API origin)    |
| `NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL` | `60000`              | Interval of the maintenance job (ms)                  |
| `BILLING_NODE_AGENT_BUNDLE_PATH`            | image layout         | Location of `agent.cjs` (development only)            |
| `NODE_AGENT_WEBSOCKET_NAMESPACE`            | `socket/node-agents` | Socket.IO namespace                                   |

## Security notes

The agent runs as root, like cloud-init and the SSH executor did before (see DR-008 in
[Accepted risks](../security/accepted-risks.md)). It only executes allowlisted action kinds that arrive inside an
authenticated, encrypted session from the server whose key it pinned; it opens no API for other clients. Scripts run
with a minimal environment (no agent secrets), their output is capped, and the process group is killed on timeout. Each action runs at most once, also across agent restarts and reboots (a persistent journal reports interrupted actions instead of running them again).

For providers without remote delivery, the installer and its one-time enrollment token sit in the server's user data until the agent enrolled (usually within minutes, before any workload runs). The token is single use and expires; prefer providers with `supportsRemoteUserData`.
