<!-- nav: Interconnect -->

# Interconnect

First-party Decabill add-on module that connects a customer's servers (and external devices such as laptops or office routers) into **private networks**: a WireGuard mesh by default, hub and spoke on request, optional GRE, gretap or VXLAN links, static or dynamic routing (FRR with OSPF, BGP and BFD) and peering with networks of other customers. Networks span several services, so they are managed in their own **Networks** area (customers open it from the dashboard's **Modules** tab, admins from the **Extensions** area of the sidebar); each service additionally shows an **Interconnect** tab on the [service details](./service-details.md) page.

Interconnect is a **self-contained first-party contributor**:

- **Backend** (`libs/domains/decabill/contributors/interconnect/backend`): a library of its own with controllers, services, entities, repositories, settings, jobs, emails and one root file (`interconnect.contributor.ts`) that declares everything it adds. The rest of Decabill only knows the generic add-on module hooks (service tabs, navigation entries, required modules, readiness, jobs, settings, `getServiceSummary`, `getMetrics`). All host changes go through the internal API of the [Network add-on](./network-manager.md#internal-module-api).
- **Console** (`libs/domains/decabill/contributors/interconnect/console`): a library of its own with the root file `interconnect.contributor-ui.ts`, the service tab, the customer and admin **Networks** pages (`routes` for the navigation entry `networks`), its NgRx store, HTTP service, browser key helpers, types and the labels of its settings.
- **API** (`libs/domains/decabill/contributors/interconnect/api`): the interface `InterconnectApi` behind the token `INTERCONNECT_API`, which other add-ons use to run something over networks.

## Overview

| Aspect           | Detail                                                                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog key      | `interconnect`                                                                                                                                            |
| Module key       | `interconnect`                                                                                                                                            |
| Type             | `module` (first-party contributor)                                                                                                                        |
| Required module  | `network-manager` (`requiredModules`): selected, provisioned before and torn down after Interconnect; cannot be removed while Interconnect stays          |
| Service tab      | `id: interconnect`, label `Interconnect`, `order: 150`                                                                                                    |
| Navigation       | Entry `networks` (icon `diagram-3`, `order: 100`) in the customer area (`/addons/networks`) and in the admin area (`/administration/extensions/networks`) |
| Provisioning     | Non-blocking: activation registers the service and joins in the background once the Network add-on is ready                                               |
| Operating system | Ubuntu 22.04 and later, Debian 12 and later, Rocky Linux, AlmaLinux and CentOS Stream 9 and later                                                         |
| Pricing          | Registered with price `0`; configurable by the admin like any other add-on (billed per service, networks are free)                                        |

Interconnect is an **integrated add-on**, like the Network add-on: Decabill keeps its catalog add-on in every tenant (always active, not deletable; key, implementation type and module key are fixed). Admins attach it to plans like any other add-on (see [Addons: Integrated add-ons](./addons.md#integrated-add-ons)). Because of `requiredModules`, the Network add-on is a locked dependency child: ordering Interconnect also orders the Network add-on, removing Interconnect leaves the Network add-on in place, and removing the Network add-on while Interconnect stays is refused with `CONFIG_CHANGE_ADDON_REQUIRED` (see [Addons: Module dependencies and runtime guards](./addons.md#module-dependencies-and-runtime-guards)).

### Configuration of the catalog add-on

| Field                                    | Default | Meaning                                                                                                  |
| ---------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------- |
| `INTERCONNECT_CUSTOMER_ACCESS`           | `write` | `read`: customers only see their networks; admins can always change them                                 |
| `INTERCONNECT_UNINSTALL_ON_DEACTIVATION` | `false` | `true`: removing the add-on from a running service also removes the Interconnect tooling from the server |

The values are read from the live catalog add-on (admin defaults; `true`, `1` and `yes` in any case count as true); values captured at order time are never used. Network-wide changes use the strictest value: as soon as one of the customer's active Interconnect add-ons is `read`, the customer is read-only (`403`, `code: INTERCONNECT_READ_ONLY`).

Customers can prepare networks **before any of their services has Interconnect**: they create, edit and delete their own networks within the limit per customer, unless the active catalog add-on is `read`. Members, external devices, links, subnets, policy, routing and peerings can only be changed once a service has the add-on; until then the API reports `serviceRequired: true`. When no active plan offers Interconnect, creating and editing are refused (`403`, `code: ADDON_NOT_OFFERED`); deleting stays possible.

## Settings

The settings appear under **Administration → Settings → Add-ons → Interconnect**. Every reader clamps to the range; an invalid value falls back to the default.

| Setting                                                 | Default         | Range                    | Meaning                                                                                          |
| ------------------------------------------------------- | --------------- | ------------------------ | ------------------------------------------------------------------------------------------------ |
| `BILLING_INTERCONNECT_MAX_NETWORKS_PER_CUSTOMER`        | `10`            | 0 to 1000                | Networks a customer can create                                                                   |
| `BILLING_INTERCONNECT_MAX_MEMBERS_PER_NETWORK`          | `50`            | 2 to 250                 | Members (servers and external devices) of one network                                            |
| `BILLING_INTERCONNECT_MAX_EXTERNAL_MEMBERS_PER_NETWORK` | `20`            | 0 to 250                 | External devices (WireGuard clients) of one network                                              |
| `BILLING_INTERCONNECT_MAX_LINKS_PER_MEMBER`             | `64`            | 1 to 500                 | Links of one server (a full mesh grows quadratically)                                            |
| `BILLING_INTERCONNECT_MAX_SUBNETS_PER_MEMBER`           | `16`            | 0 to 256                 | Subnets one member announces into a network                                                      |
| `BILLING_INTERCONNECT_MAX_PEERINGS_PER_NETWORK`         | `8`             | 0 to 100                 | Peerings with other networks (pending and active)                                                |
| `BILLING_INTERCONNECT_OVERLAY_POOL_V4`                  | `10.200.0.0/16` | IPv4 network, /8 to /24  | Pool the IPv4 ranges of new networks are allocated from                                          |
| `BILLING_INTERCONNECT_NETWORK_PREFIX_LENGTH`            | `24`            | 16 to 28                 | Size of the IPv4 range of a new network (never shorter than the pool)                            |
| `BILLING_INTERCONNECT_IPV6_ULA`                         | `true`          | boolean                  | New networks get an IPv6 /64 from a unique local /48 of the tenant                               |
| `BILLING_INTERCONNECT_PORT_RANGE_START`                 | `51820`         | 1024 to 65535            | First UDP port of WireGuard and VXLAN links on the servers                                       |
| `BILLING_INTERCONNECT_PORT_RANGE_END`                   | `52819`         | 1024 to 65535            | Last UDP port (a reversed range falls back to the default)                                       |
| `BILLING_INTERCONNECT_ASN_RANGE_START`                  | `4200000000`    | 4200000000 to 4294967294 | First private ASN (RFC 6996) given to networks with dynamic routing                              |
| `BILLING_INTERCONNECT_ASN_RANGE_END`                    | `4200099999`    | 4200000000 to 4294967294 | Last private ASN (a reversed range falls back to the default)                                    |
| `BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED`          | `true`          | boolean                  | Allow networks with dynamic routing (FRR)                                                        |
| `BILLING_INTERCONNECT_PEERING_ENABLED`                  | `true`          | boolean                  | Allow peering with networks of other customers                                                   |
| `BILLING_INTERCONNECT_PEERING_INVITATION_TTL_HOURS`     | `72`            | 1 to 720                 | How long a peering invitation can be accepted                                                    |
| `BILLING_INTERCONNECT_COLLECT_INTERVAL`                 | `300000`        | at least 60000           | Link state and traffic collection interval in ms (restart required)                              |
| `BILLING_INTERCONNECT_COLLECT_CONCURRENCY`              | `3`             | 1 to 16                  | Servers collected and reconciled in parallel                                                     |
| `BILLING_INTERCONNECT_RECONCILE_INTERVAL`               | `300000`        | at least 60000           | Interval in ms of the job that brings the servers in line with their networks (restart required) |
| `BILLING_INTERCONNECT_HANDSHAKE_STALE_SECONDS`          | `180`           | 30 to 86400              | A WireGuard link without a handshake for this long counts as down                                |
| `BILLING_INTERCONNECT_CHANGE_RETENTION_DAYS`            | `90`            | 1 to 3650                | Retention of the network change history in days                                                  |

Both job intervals are additionally clamped to the contributor job range (15 seconds to 24 hours).

## How it works

### Networks and members

A **network** belongs to one customer and has a name (unique per customer), an IPv4 range (allocated from the overlay pool or chosen, never overlapping another network of the tenant or a reserved range), an optional IPv6 /64, a default transport, an optional MTU, a default policy and a routing mode (`static` or `dynamic`).

**Members** are the customer's servers (services with an active Interconnect add-on) and external devices. Each member gets one overlay address per family (IPv4 from `.1` upwards; the IPv6 address mirrors the IPv4 host offset). A server can be a member of several networks; the networks of one server never reach each other.

| Role      | Meaning                                                                                                                             |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `member`  | Plain member (a spoke once the network has a hub). External devices are always plain members; they may announce subnets behind them |
| `hub`     | Transit server: spokes link only to hubs, hubs forward between them                                                                 |
| `gateway` | Transit server that may additionally announce subnets behind it, peer with other networks and talk BGP to external routers          |

Member status: `waiting` (the Network add-on is not ready yet), `joining` (the Interconnect tooling installs), `active`, `failed`, `leaving`, `unreachable` (the service is suspended or cannot be reached). A separate sync status (`in_sync`, `pending`, `failed`) shows whether the server carries the latest state.

### Topology

| Network               | Links                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Without hubs          | Full mesh of all servers (gateways included)                                                                           |
| With at least one hub | Hubs and gateways mesh with each other; every spoke links to every hub (traffic between spokes passes a hub)           |
| External devices      | Link to every hub and gateway; a network with external members needs at least one (`409`, `INTERCONNECT_HUB_REQUIRED`) |

Links are recomputed whenever members or roles change. The number of links per server is capped by `BILLING_INTERCONNECT_MAX_LINKS_PER_MEMBER`.

### Links, interfaces and ports

Every link is its own interface `dic-<8 hex>` (the same name on both ends, derived from the link id) with the member's overlay address and a host route to the peer. WireGuard and VXLAN links use one UDP port per link and host from the port range. VXLAN links get a stable VNI, GRE links a stable key. In static mode the peer's announced subnets are routed through the link, spokes route the network range through their hub. WireGuard `AllowedIPs` contain the peer's overlay addresses and announced subnets, never the peer's underlay endpoint. UDP ports that applications of the Application Store publish on the server are left out.

The link MTU is the network MTU or the transport default (WireGuard `1420`, GRE `1476`, gretap `1462`, VXLAN `1450`), lowered to fit the underlay (for example on provider private networks) and never below `1280`.

### Transports

| Transport   | Encryption | Notes                                                                                  |
| ----------- | ---------- | -------------------------------------------------------------------------------------- |
| `wireguard` | Yes        | Default; the only transport for external devices and peerings; optional pre-shared key |
| `gre`       | **No**     | Layer 3 tunnel (IP protocol 47)                                                        |
| `gretap`    | **No**     | Layer 2 over GRE                                                                       |
| `vxlan`     | **No**     | Layer 2 over UDP                                                                       |

The transport is set per network and can be overridden per link (`transport`, `null` returns to the network default). GRE, gretap and VXLAN are allowed on every underlay, also across the internet, but they carry the traffic **unencrypted**: links show an **Unencrypted** warning in the console and carry `unencrypted: true` in the API.

Servers on Vultr, Akamai (Linode), AWS, Azure and dataforest are always connected over their public addresses: their private networks usually belong to one server, account or region only, even when the address ranges look the same. On AWS and Azure the public address is translated by the provider, so tunnels start from the private address of the server. Use WireGuard for Azure servers: Azure does not pass GRE between virtual machines over the internet.

### Private underlay

Interconnect needs no setup at the provider and calls no provider API. The Network add-on's detection lists the private networks a server is attached to (RFC 1918, 100.64.0.0/10 and IPv6 ULA addresses on interfaces other than the primary one, plus the provider's private IP). When both ends of a link have an address in the same private network that the provider confirms (the private IP the provider reports for each server, e.g. a Hetzner private network or a DigitalOcean VPC), the link uses those addresses automatically (preferred), else the public addresses (IPv4 when both have one, else IPv6). Other private networks the detection finds (local VLANs, bonds, customer-made networks) are never chosen automatically, because a shared subnet alone does not prove that the servers reach each other; they can be selected per link end (see below). The underlay can be pinned per link (`underlay: private` is refused when the two servers share no private network; `null` returns to automatic).

**Endpoint per link end:** the underlay address of each server end can be selected per link (console: **Edit link**, field **Endpoint** per end; API: `endpointA` / `endpointB`, `null` or an empty string returns to automatic). The selectable addresses come from the cached host state (`GET …/links/{linkId}/endpoint-candidates`, no host call): the public IPv4 / IPv6 address of the server (Interconnect summary, else the provider's public IP) and its addresses in detected private networks, each with family, interface and network. A selected endpoint overrides the underlay pin; the underlay (`private` / `public`) follows from the addresses. When only one end is selected, the other end picks its address in the same private network (private address) or its public address of the same family. Only addresses detected on that server are accepted (`400`, `INTERCONNECT_ENDPOINT_INVALID`, also for external devices, which use their own endpoint); ends that cannot reach each other (different families, no address of the other end in the same private network) are refused (`409`, `INTERCONNECT_ENDPOINT_UNREACHABLE`). On a peering link the managing side selects its own end only. A changed endpoint rebuilds the link (new pre-shared key generation) and reconciles both servers. When a selected address is no longer detected, the link falls back to the automatic choice and the network detail carries the warning `INTERCONNECT_ENDPOINT_PIN_STALE` (`linkId`, `address`) until the selection is changed or the address is back. Links with a selected endpoint show a pin icon in the links table.

### Announced and detected subnets

Gateways can announce subnets behind them (for example a provider private network or a Docker network): manually (`source: manual`) or picked from the subnets detected on the server (`source: detected`, `GET …/members/{memberId}/subnet-candidates`, only subnets actually detected are accepted). Each subnet has a metric (default `100`); several gateways announcing the same subnet form redundant paths. The default routes, reserved ranges and overlay ranges of the customer's networks can never be announced. Public subnets stay allowed for own networks, but a subnet overlapping the gateway's own underlay (its public addresses and the networks of its primary interface) is refused (`409`, `INTERCONNECT_ADDRESS_CONFLICT`) so a gateway cannot route its own uplink into the mesh.

**Subnets behind external devices:** an external device (for example an office router) can announce subnets behind it as well, entered manually. Announce a subnet on the member it is actually behind:

- Every server gets the route and the WireGuard permission (`AllowedIPs`) automatically: linked hubs and gateways send the traffic to the device directly, all other servers through a hub or gateway. In dynamic networks one linked server redistributes the subnets and the address of the device into OSPF, because devices do not speak OSPF.
- The device has to forward the traffic (for example `net.ipv4.ip_forward=1`), and the hosts in the subnet need a route back to the overlay range through the device (or the device masquerades).
- A subnet that overlaps a network of any server of the Interconnect network (public addresses, primary interface, detected private networks) is refused (`409`, `INTERCONNECT_ADDRESS_CONFLICT`). When such a server joins later, it leaves the subnet out and the network shows the warning `INTERCONNECT_SUBNET_REJECTED`.
- Other external devices need their configuration again after subnets change; the device's own subnets are never part of its own configuration.

**Routes are managed:** the routes on `dic-*` interfaces are shown in the Network tab as managed by Interconnect and cannot be removed there; routes added by hand over these interfaces are refused. A plain route could not work on its own, because WireGuard drops traffic to destinations it has no permission for.

**Unreachable subnets:** when a gateway announces a subnet it has no route to (the default route and Interconnect's own interfaces do not count), the network and the service show the warning `INTERCONNECT_SUBNET_UNREACHABLE`.

### Policy

The mesh traffic policy lives in its own nftables table `inet decabill_ic` (file `policy.nft`) that only filters traffic on `dic-*` interfaces; everything else is left to the server's firewall. Per network the order is:

1. Established and related traffic passes.
2. Peering interfaces may only reach (and be reached through) their allowed prefixes.
3. Traffic between two networks of the same server is dropped.
4. The network's ordered rules (`allow` or `deny`; protocol `any`, `tcp`, `udp` or `icmp`; optional port or range; source and destination `any`, a member, a subnet or a CIDR; comment), first match wins (at most 200 rules).
5. The network's default policy (`allow` or `deny`).

Forwarded traffic (hubs, gateways, peering gateways) follows the same rules, also traffic that enters the mesh from another interface of the server (for example an announced LAN), so the default policy `deny` applies in both directions; servers that do not forward for a network drop forwarded traffic of it. `PUT …/policy` replaces the whole ordered list.

Add-ons can open ports between members for their own use, for example a Docker swarm of the [Containers](./container-manager.md) add-on. The policy shows these openings as locked entries under **Opened by add-ons**. While a network is used this way, its members in use cannot leave and the network cannot be deleted (`409`, `INTERCONNECT_IN_USE`). They come before peerings and rules: open only for the servers of the use, over the connections of this network, and closed for everybody else, including peered networks and other networks of the same server.

### Network integration

Interconnect never touches the firewall or the network configuration of the server itself. Every host change is one owned change through `NetworkManagerApi.applyOwnedChange` (owner module `interconnect`, reference = link or member id), so it shares the per-service lock, the host lock `/run/decabill-network-change.lock`, commit-confirm with the automatic rollback and the Network change history (kinds `interconnect.*`). The Network add-on owns for Interconnect:

- input openings for the UDP port of each WireGuard and VXLAN link (source: the peer's underlay address) and for GRE (protocol `gre`) of GRE and gretap links,
- accepting traffic on `dic-*` interfaces (exact interface names on firewalld, which has no wildcards),
- forward rules and IPv4 / IPv6 forwarding on hubs, gateways and peering gateways.

These rows appear in the Network tab with a lock and **Managed by Interconnect** and cannot be removed there (see [Network: Rows managed by other add-ons](./network-manager.md#rows-managed-by-other-add-ons)); `dic-*` interfaces are marked the same way. On Docker hosts (Docker's `FORWARD` policy drops routed traffic) the apply program accepts `dic-+` traffic in the `DOCKER-USER` chain and removes these rules again when the server has no links.

### Readiness and joining

Activation is **non-blocking**: the Network install can take up to 20 minutes, longer than a config-change job may run. Provisioning registers the service at once (the add-on row becomes active) and waits in the background for the generic readiness of the Network add-on (polling every 20 seconds for up to 30 minutes); members show **Waiting for the Network add-on** meanwhile. Once it is ready, the Interconnect tooling installs and the server joins its networks. The reconcile job catches up when the API restarted in between or the wait timed out. A failed Network install keeps the members `waiting` with an error; **Retry** in the tab starts over.

Every API change triggers an immediate reconciliation of the affected servers (debounced, bounded by `BILLING_INTERCONNECT_COLLECT_CONCURRENCY`); the reconcile job compares the desired state of every server (computed from the database) with the server and applies only differences. An unchanged state causes no host change.

### External members

External devices (laptops, phones, routers) join over WireGuard and link to the network's hubs and gateways.

- **Keys in the browser:** the console generates the key pair in the browser (native WebCrypto X25519) and sends only the public key; pasting an existing public key is the alternative. The private key is **never** sent to or stored by Decabill.
- **Configuration:** after saving, the console assembles a wg-quick configuration with the private key inserted locally, offered once as download and QR code. `GET …/external-members/{memberId}/config` returns the server-side parts again (addresses, MTU, peers with public key, endpoint, `AllowedIPs`, keepalive `25`, `pskEnabled`), never a private key.
- **Optional:** a fixed endpoint (`endpointHost`, `listenPort`) when the device is reachable; roaming devices connect to the servers.

### Pre-shared keys

WireGuard links can use a pre-shared key (`pskEnabled`). Keys are **transit only**: Decabill generates 32 random bytes per key generation (external devices: the browser), keeps them in process memory until both ends applied them and never writes them to the database, the change history, the audit trail or logs. On the servers they persist in `/etc/decabill/interconnect/psk/<interface>.key` (`600`) so links survive a reboot. **Rotate** (`POST …/links/{linkId}/psk/rotate`) starts a new key generation for both ends; for links with an external device the browser supplies the key (`presharedKey`) and the new configuration has to be loaded on the device. A key that is gone before both ends applied it (for example after an API restart) is replaced by a new generation for both ends. Rebuilding a link between two servers also rotates its key: when its transport, underlay, endpoints or ports change (pinned by the customer or detected by the reconciler), both ends get a new key generation. Links to external devices keep their key until it is rotated explicitly with the device.

### Dynamic routing

`PUT …/routing` with `mode: dynamic` switches a network to FRR (installed on demand from the distribution repositories, ospfd, bgpd and bfdd enabled; runs in the background and can take minutes):

- **OSPF** (IPv4) on the mesh links (point-to-point), area configurable (default `0.0.0.0`), optional **BFD**; announced subnets are redistributed with their metric. Hubs (or gateways without hubs) also distribute the overlay addresses of the members linked to them, so members without a direct link find each other. IPv6 keeps its static routes.
- **BGP** from gateways to external routers (`…/routing/bgp-peers`: address, ASN, optional BFD, description, optional MD5 password); the network gets a private ASN from the ASN range. BGP passwords are transit only like pre-shared keys (on the server in `/etc/decabill/interconnect/secrets/bgp-<id>.pw`, `600`, never in `frr.conf`).
- **Prefix filters** always reject `0.0.0.0/0`, `::/0` and the server's underlay prefixes.
- **Redundant gateways:** several gateways announcing the same subnet.

A server can be in only one network with dynamic routing (`409`, `INTERCONNECT_DYNAMIC_NETWORK_CONFLICT`). Dynamic mode is refused (`409`, `INTERCONNECT_FOREIGN_FRR_CONFIG`) when a member server has an `frr.conf` that Decabill did not write (every Decabill file starts with `! managed by decabill interconnect`). The setting `BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED` switches dynamic routing off for the tenant (`409`, `INTERCONNECT_DYNAMIC_ROUTING_DISABLED`).

### Peering between customers

Two networks of the same tenant (usually of different customers) can be connected:

1. Customer A creates an **invitation** for one of their gateways and lists the prefixes B may reach (overlay range and announced subnets of the network only, at most 32). Peering prefixes must lie in **private address space** (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10, fc00::/7) and be at least /8 (IPv4) or /32 (IPv6); anything else answers `400`. The token is shown **once**; Decabill stores only its SHA-256 hash.
2. A hands the token over out of band. Customer B accepts it (`POST /contributor/addon/interconnect/peerings/accept`) with their network, gateway and prefixes. The invitation is **single-use** and expires after `BILLING_INTERCONNECT_PEERING_INVITATION_TTL_HOURS`; networks or prefixes that overlap, and prefixes of one side that overlap the other network's range, are refused (`409`, `INTERCONNECT_ADDRESS_CONFLICT`).
3. A WireGuard link connects the two gateways. Each side sees only the other network's name and the prefixes it shares.

**Reachability:** only the allowed prefixes are routed across the peering, and the policy lets traffic from the peering interface reach only the local allowed prefixes. Hosts of A outside A's allowed prefixes get no replies from B. Either side can **revoke** the peering (`DELETE`), which removes the link.

**Changing prefixes:** `PUT …/peerings/{peeringId}` changes the prefixes a side shares. Before the invitation is accepted and for reductions (every new prefix inside a current one) the change takes effect at once. An extension of an accepted peering is a **proposal**: the side's `pendingPrefixes` holds it, the other side sees it as `remote.pendingPrefixes` and confirms it (`POST …/peerings/{peeringId}/confirm-prefixes`, the prefixes become effective and both gateways are reconciled) or rejects it (`POST …/peerings/{peeringId}/reject-prefixes`); until then the effective prefixes stay. Confirming validates the proposal again; without an open proposal the answer is `409`, `INTERCONNECT_PEERING_NO_PROPOSAL`. Audited as `interconnect.peering.prefixes_proposed`, `prefixes_confirmed` and `prefixes_rejected`.

**Import filter:** every server drops imported peering prefixes that overlap what it must keep reaching outside the mesh or what its own networks route: its public addresses, the networks of its primary interface, its detected private networks, the underlay endpoints of its links, the ranges of its own networks and the subnets announced in them. Dropped prefixes are neither routed nor allowed (WireGuard `AllowedIPs`, routes, the peering policy, OSPF and BGP) and are reported as warning `INTERCONNECT_PEERING_PREFIX_REJECTED` in the service overview.

**Peering link:** the link between the gateways belongs to the inviting network. Its owner (and administrators) can change it and rotate its pre-shared key; the accepting side sees it read-only (`readOnly: true`, changes answer `403`, `INTERCONNECT_PEERING_LINK_READ_ONLY`). Each side sees only its own end of the link (the other end's member, underlay endpoint and port are `null`). Removing a gateway from its network revokes its peerings. `BILLING_INTERCONNECT_PEERING_ENABLED=false` disables peering (`409`, `INTERCONNECT_PEERING_DISABLED`); invalid, used or expired tokens answer `400`, `INTERCONNECT_PEERING_INVALID`.

### Suspension

Links of a suspended service stay up. Customer changes that touch a suspended server are refused (`403`, "This service is suspended. Please contact support."); the reconciler marks its members `unreachable` and catches up after the suspension is lifted. Admins keep access.

### Removal

- **Deactivation** (the add-on leaves a running service): the server leaves every network (its peers are reconciled, its peerings revoked) and one Network change removes all `dic-*` links, the `decabill_ic` table, the FRR configuration Decabill wrote and the owned Network rows. The tooling stays unless `INTERCONNECT_UNINSTALL_ON_DEACTIVATION` is set; then it is removed in the background (links, table, Decabill FRR configuration, `DOCKER-USER` rules, unit, apply program, the state directory with the host key, and the packages Decabill installed: `wireguard-tools`, FRR only while its configuration is Decabill's). There is no uninstall button or API.
- **Subscription teardown:** the peers are reconciled and only the database rows are deleted (the server is deleted right after). Teardown runs before the Network add-on's (dependents first).

### Billing

Interconnect is billed like any other add-on, per service (one subscription add-on row per member server). Networks, external devices and peerings are free and only capped by the settings above (`409`, `INTERCONNECT_LIMIT_REACHED`).

## The Networks area and the tab

| Place                   | Content                                                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Networks** (customer) | List of the customer's networks (name, range, mode, members, links up / total, peerings); network detail with Members, Links, Subnets, Policy, Routing, Peerings and History. Read-only access hides changes |
| **Networks** (admin)    | Networks of every customer (owner, search, paging); the same detail, always writable                                                                                                                         |
| **Interconnect** tab    | Per service: tooling, Network readiness, public key, WireGuard and FRR availability, memberships, links with health, sync status, warnings; refresh and retry                                                |

The customer entry is shown when the user has a pending or active Interconnect add-on on one of their services, the admin entry to admins and managers (see [Addons: Navigation entries](./addons.md#navigation-entries)).

## REST API

Writes are limited to 30 per minute. Ids are UUID v4. Customers only see their own networks (others answer `404`).

### Customer (`/contributor/addon/interconnect/…`)

| Method              | Path                                                                                                    | Scope                |
| ------------------- | ------------------------------------------------------------------------------------------------------- | -------------------- |
| GET                 | `networks` (with `readOnly` and `limits`), `networks/{networkId}`                                       | `interconnect:read`  |
| GET                 | `services` (own services with Interconnect active that can join, with `memberships` and `suspended`)    | `interconnect:read`  |
| POST                | `networks`                                                                                              | `interconnect:write` |
| PATCH, DELETE       | `networks/{networkId}`                                                                                  | `interconnect:write` |
| POST                | `networks/{networkId}/members/servers`, `networks/{networkId}/members/external`                         | `interconnect:write` |
| PATCH, DELETE       | `networks/{networkId}/members/{memberId}`                                                               | `interconnect:write` |
| GET                 | `networks/{networkId}/members/{memberId}/subnet-candidates`                                             | `interconnect:read`  |
| GET                 | `networks/{networkId}/external-members/{memberId}/config`                                               | `interconnect:read`  |
| GET                 | `networks/{networkId}/links`                                                                            | `interconnect:read`  |
| GET                 | `networks/{networkId}/links/{linkId}/endpoint-candidates`                                               | `interconnect:read`  |
| PATCH               | `networks/{networkId}/links/{linkId}` (`transport`, `underlay`, `pskEnabled`, `endpointA`, `endpointB`) | `interconnect:write` |
| POST                | `networks/{networkId}/links/{linkId}/psk/rotate`                                                        | `interconnect:write` |
| GET, POST           | `networks/{networkId}/subnets`                                                                          | read / write         |
| PATCH, DELETE       | `networks/{networkId}/subnets/{subnetId}`                                                               | `interconnect:write` |
| GET, PUT            | `networks/{networkId}/policy`                                                                           | read / write         |
| GET, PUT            | `networks/{networkId}/routing`                                                                          | read / write         |
| POST, PATCH, DELETE | `networks/{networkId}/routing/bgp-peers`, `networks/{networkId}/routing/bgp-peers/{peerId}`             | `interconnect:write` |
| GET, POST           | `networks/{networkId}/peerings` (POST answers the token once)                                           | read / write         |
| PUT, DELETE         | `networks/{networkId}/peerings/{peeringId}` (prefixes, revoke)                                          | `interconnect:write` |
| POST                | `networks/{networkId}/peerings/{peeringId}/confirm-prefixes`, `.../reject-prefixes`                     | `interconnect:write` |
| POST                | `peerings/accept`                                                                                       | `interconnect:write` |
| GET                 | `networks/{networkId}/history`                                                                          | `interconnect:read`  |

### Admin (`/admin/billing/contributor/addon/interconnect/…`)

The same routes for admins and managers with scope `interconnect:admin`, always writable, except creating networks and accepting invitations. `GET networks` accepts `userId`, `search`, `limit` and `offset`; every network carries its `userId`. `GET services?userId=` (required) lists the joinable services of a customer, so admins can add servers of the network owner (`POST networks/{networkId}/members/servers`, services of the owner only); suspended services can be added by admins.

### Per service

| Audience | Method | Path (`/subscriptions/{subscriptionId}/items/{itemId}/interconnect/…`)        | Scope                |
| -------- | ------ | ----------------------------------------------------------------------------- | -------------------- |
| Customer | GET    | (none: the overview)                                                          | `interconnect:read`  |
| Customer | POST   | `refresh` (reads the server now; `409` when it cannot be reached)             | `interconnect:write` |
| Customer | POST   | `retry` (restarts the join or the tooling install, `202`)                     | `interconnect:write` |
| Admin    | same   | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/interconnect/…` | `interconnect:admin` |

The item detail carries `addonSummaries.interconnect` (`toolingInstalled`, `wireguardAvailable`, `networkCount`, `linkCount`, `linksUp`, `lastCollectedAt`). Error codes: `403 INTERCONNECT_READ_ONLY`, `409 INTERCONNECT_LIMIT_REACHED`, `INTERCONNECT_ADDRESS_CONFLICT`, `INTERCONNECT_POOL_EXHAUSTED`, `INTERCONNECT_HUB_REQUIRED`, `INTERCONNECT_DYNAMIC_ROUTING_DISABLED`, `INTERCONNECT_FOREIGN_FRR_CONFIG`, `INTERCONNECT_DYNAMIC_NETWORK_CONFLICT`, `INTERCONNECT_PEERING_DISABLED`, `INTERCONNECT_PEERING_NO_PROPOSAL`, `INTERCONNECT_ENDPOINT_UNREACHABLE`, `400 INTERCONNECT_PEERING_INVALID`, `INTERCONNECT_ENDPOINT_INVALID`, `403 INTERCONNECT_PEERING_LINK_READ_ONLY`. The full schemas are in the OpenAPI specification.

Warnings in responses (network detail, service overview, external device configuration) are structured: `{ code, params?, message }` with a stable code (for example `INTERCONNECT_EXTERNAL_WITHOUT_HUB`, `INTERCONNECT_WIREGUARD_UNAVAILABLE`, `INTERCONNECT_FOREIGN_FRR_CONFIG`, `INTERCONNECT_ENDPOINT_IN_ALLOWED_IPS`, `INTERCONNECT_SERVER_KEY_UNKNOWN`, `INTERCONNECT_PEERING_PREFIX_REJECTED`, `INTERCONNECT_ENDPOINT_PIN_STALE`, `INTERCONNECT_SUBNET_UNREACHABLE`, `INTERCONNECT_SUBNET_REJECTED`), parameters such as `linkId`, `cidr` or `address`, and the English `message` as fallback. The console shows known codes localized and the message otherwise.

### Scopes

| Scope                | Grants                                                                            |
| -------------------- | --------------------------------------------------------------------------------- |
| `interconnect:read`  | Read networks, members, links, policy, routing, peerings and the service overview |
| `interconnect:write` | Change own networks and trigger refresh / retry                                   |
| `interconnect:admin` | The admin routes (admins and managers)                                            |

## Events and notifications

| Event                                                     | When                                                                                              |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `interconnect_network.created` / `updated` / `deleted`    | A network was created, changed or deleted                                                         |
| `interconnect_member.joined` / `left` / `failed`          | A member became active, left the network or failed to join                                        |
| `interconnect_link.up` / `down`                           | The collection saw a link come up or go down                                                      |
| `interconnect_peering.requested` / `accepted` / `revoked` | An invitation was created, accepted or a peering revoked (accepted and revoked go to both owners) |
| `addon.action_performed`                                  | Every audited action (`interconnect.<resource>.<action>`)                                         |

Payloads carry ids only (network, member, link, peering, subscription and item ids, kind, transport, interface name), never keys, tokens or prefixes of the other side. See [Webhooks](./webhooks.md) and [Notifications](./notifications.md).

Module notices (`addon.notice`) per service:

| Notice                               | Severity | Resolved when                 |
| ------------------------------------ | -------- | ----------------------------- |
| `interconnect.join_failed`           | danger   | The server joined             |
| `interconnect.link_down`             | warning  | No link of the server is down |
| `interconnect.wireguard_unavailable` | warning  | The WireGuard probe succeeds  |

Member joins and failures and link health reach the console only as these notices (the `interconnect_member.*` and `interconnect_link.*` events are webhooks only), so a condition is shown once per service; when it is over, a recovery notice follows (`<code>.resolved`, for example "Joined the network" or "Interconnect links up") and the stored entry turns resolved. Peering events are shown as live notifications to both network owners.

## Metrics

The collect job stores samples for the **Monitoring** section of the service (30 days, see [Service metrics](./service-metrics.md)):

| Chart                        | Content                                 |
| ---------------------------- | --------------------------------------- |
| `interconnect_links_up`      | Links up and total                      |
| `interconnect_handshake_age` | WireGuard handshake age per interface   |
| `interconnect_rx`            | Received bytes per second per interface |
| `interconnect_tx`            | Sent bytes per second per interface     |

The same job detects drift (a missing link forces a host change), expires pending invitations and deletes old change history.

## What stays on the server

| Item                                                 | Purpose                                                                                                                                      |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `/etc/decabill/interconnect/` (`700`)                | State directory (root only)                                                                                                                  |
| `private.key` (`600`)                                | WireGuard private key of the server, generated on the server (`wg genkey`); only the public key is reported                                  |
| `interconnect.conf`                                  | Links, addresses and routes (`wg`, `peer`, `psk`, `gre`, `gretap`, `vxlan`, `addr`, `route`, `docker-forward` lines)                         |
| `policy.nft`                                         | The mesh policy (`table inet decabill_ic`)                                                                                                   |
| `psk/<interface>.key`, `secrets/bgp-<id>.pw` (`600`) | Pre-shared keys and BGP passwords                                                                                                            |
| `frr/frr.conf`                                       | Generated FRR configuration, copied to `/etc/frr/frr.conf` in dynamic mode                                                                   |
| `installed-packages`                                 | Packages Decabill installed (removed again by the uninstall)                                                                                 |
| `/usr/local/sbin/decabill-interconnect-apply`        | Idempotent apply program: loads the policy first, creates or rebuilds changed `dic-*` links, removes stale links, addresses, routes and keys |
| `decabill-interconnect.service`                      | Oneshot unit, runs the apply program at boot after `network-online.target` and `decabill-network.service`                                    |
| `/run/decabill-interconnect`                         | Runtime state (link signatures, WireGuard probe result; gone after a reboot)                                                                 |

The install adds `wireguard-tools`, `nftables` and `iproute2` / `iproute` when missing, waits for cloud-init, shares the host package lock of the other add-ons and logs to `/var/log/decabill-interconnect-install.log`. A missing WireGuard package is no failure: GRE and VXLAN still work.

## Operating systems

Ubuntu 22.04 and later, Debian 12 and later, Rocky Linux, AlmaLinux and CentOS Stream 9 and later (the built-in provisioning images). FRR comes from the distribution repositories.

**Enterprise Linux 10:** because of RHEL-84185 the kernel may be unable to create WireGuard interfaces. The install and every reading of the server probe WireGuard by creating a test interface (the result is cached in `/run`, so it is probed again after a reboot, for example after a kernel update); when it fails, the overview reports `wireguardAvailable: false`, the notice `interconnect.wireguard_unavailable` is raised and WireGuard links of the server stay down. Use GRE or VXLAN links for such servers (the warning about unencrypted transports applies).

## Node agent

With a connected [node agent](./node-agent.md) every command runs through the agent instead of SSH (purposes `interconnect` and `interconnect-setup` in the action history). Changes that carry pre-shared keys or BGP passwords are marked sensitive: the stored node action payload is purged after delivery.

## Security

- Networks belong to their owner; customer routes check ownership of networks and services (`404` otherwise), require an active Interconnect add-on and refuse changes touching a suspended server (`403`)
- Every value that reaches the server is validated first (CIDRs, addresses, ports, interface names `dic-<8 hex>`, WireGuard keys, ASNs, OSPF areas, BGP passwords, names and comments) and validated again when the files are rendered; files travel base64-encoded
- Server private keys never leave the server, device private keys never leave the browser; pre-shared keys and BGP passwords are transit only (process memory, 30 minutes)
- Peering tokens are stored as SHA-256 hashes, single-use and expiring; each side sees only the other network's name and prefixes (and only its own end of the peering link)
- Peering prefixes are private address space only; extensions of an accepted peering need the other side's confirmation; every server filters imported prefixes against its underlay and its own networks; the peering link is managed by the inviting side only
- Reading the service overview never starts a tooling install (side-effect-free readiness check)
- Every change writes an audit entry `interconnect.<resource>.<action>` and publishes `addon.action_performed`; webhooks and history carry ids only
- The Network protections apply: rules that would block SSH or the node agent are refused and every host change rolls back automatically unless Decabill reaches the server again

See also [Accepted risks: DR-010](../security/accepted-risks.md#dr-010-interconnect-private-networks-and-peering).

## Limits and known limitations

- Pre-shared keys and BGP passwords live in the memory of one API process for 30 minutes. With several API replicas a reconciliation on another replica starts a new key generation for both ends, which can cause a short link flap
- OSPF runs over IPv4 only (no OSPFv3)
- One network with dynamic routing per server (`409` when a server would join a second one)
- Peering: only sources inside the allowed prefixes get replies
- FRR installs in the background during reconciliation and can take minutes; dynamic routing on the server waits for it meanwhile
- Hard limits: 200 policy rules per network, 16 BGP neighbors per gateway, 32 prefixes per peering side

## Related

- [Network](./network-manager.md)
- [Addons](./addons.md)
- [Service details](./service-details.md)
- [Service metrics](./service-metrics.md)
- [Node agent](./node-agent.md)
- [Webhooks](./webhooks.md)
