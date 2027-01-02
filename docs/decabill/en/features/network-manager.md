<!-- nav: Network -->

# Network

First-party Decabill add-on module that manages the firewall, attack detection (IDS / IPS), interfaces, addresses, routes, forwarding and NAT of a service's server on the [service details](./service-details.md) page. Every change is applied with an **automatic rollback**: if Decabill cannot reach the server again afterwards, the server restores the previous state by itself.

The Network add-on is a **self-contained first-party contributor**:

- **Backend** (`libs/domains/decabill/contributors/network-manager/backend`): a library of its own with controllers, services, entities, repositories, settings, jobs and one root file (`network-manager.contributor.ts`) that declares everything it adds. The rest of Decabill only knows the generic add-on module hooks (service tabs, jobs, settings, `getServiceSummary`).
- **Console** (`libs/domains/decabill/contributors/network-manager/console`): a library of its own with the root file `network-manager.contributor-ui.ts`, the service tab, the pages for firewall and IDS / IPS presets, its NgRx stores, HTTP services, types and the labels of its settings.
- **API** (`libs/domains/decabill/contributors/network-manager/api`): the interfaces and types that other add-ons use, see [Internal module API](#internal-module-api).

## Overview

| Aspect           | Detail                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| Catalog key      | `network-manager`                                                                                       |
| Module key       | `network-manager`                                                                                       |
| Type             | `module` (first-party contributor)                                                                      |
| Service tab      | `id: network-manager`, label `Network`, `order: 140`                                                    |
| Provisioning     | Activation installs the tooling in the background; deactivation leaves firewall, rules and routes as is |
| Operating system | Ubuntu 22.04 and later, Debian 12 and later, Rocky Linux, AlmaLinux and CentOS Stream 9 and later       |
| Pricing          | Registered with price `0`; configurable by the admin like any other add-on                              |

The Network add-on is an **integrated add-on**, like the [Containers add-on](./container-manager.md) and the [DNS add-on](./dns-manager.md): Decabill keeps its catalog add-on in every tenant (always active, not deletable; key, implementation type and module key are fixed). Admins attach it to plans like any other add-on (see [Addons: Integrated add-ons](./addons.md#integrated-add-ons)).

### Configuration of the catalog add-on

| Field                               | Default | Meaning                                                                                     |
| ----------------------------------- | ------- | ------------------------------------------------------------------------------------------- |
| `NETWORK_CUSTOMER_ACCESS`           | `write` | `read`: customers only see the settings; admins can always change them                      |
| `NETWORK_ROLLBACK_SECONDS`          | `120`   | Time after which an unconfirmed change is rolled back on the server (60 to 600 seconds)     |
| `NETWORK_UNINSTALL_ON_DEACTIVATION` | `false` | `true`: removing the add-on from a running service also removes the tooling from the server |

The values are read from the live catalog add-on (admin defaults; `true`, `1` and `yes` in any case count as true); values captured at order time are never used.

## The tab

| Area         | Content                                                                                                                                                                                                                                                                    |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Left column  | One list grouped into **Firewall** (rules, listening ports), **IDS / IPS** (attack detection, blocked addresses, allowed addresses), **Interfaces**, **Routes** (routing table, policy rules), **Forwarding / NAT** and **History**; one search across all groups; refresh |
| Firewall     | Active firewall, incoming default, installed firewalls, protected ports, network configuration and operating system; rules table; enable or disable the firewall                                                                                                           |
| Interface    | State, MAC address, MTU, traffic; addresses with their origin (DHCP / SLAAC, server, Decabill); add and remove addresses; bring a secondary interface up or down                                                                                                           |
| Bonds, VLANs | Bonds and VLANs of the server (System, read-only) and the ones created through Decabill (create, edit, remove); see [Bonds and VLANs](#bonds-and-vlans)                                                                                                                    |
| Routes       | Routing table (IPv4 and IPv6, main table) with add and remove; policy rules (read-only)                                                                                                                                                                                    |
| Forwarding   | IPv4 and IPv6 forwarding switches; NAT (masquerade) rules per source network and outgoing interface                                                                                                                                                                        |
| History      | The last changes with their outcome (applied, not confirmed, rolled back, failed)                                                                                                                                                                                          |

Without the tooling the tab shows **Install**. Read-only access (see the configuration above) hides every change. Actions in the content headers are icon buttons (their name shows as tooltip). The tooling cannot be removed while the add-on is active: it is removed only when the add-on leaves the service and `NETWORK_UNINSTALL_ON_DEACTIVATION` is set.

### Detected setup

Decabill reads the setup on every visit (`ip -j`, `ss`, `sshd -T`, the firewall tools):

| Kind     | Detected                                                                                                 |
| -------- | -------------------------------------------------------------------------------------------------------- |
| Firewall | ufw (Ubuntu), firewalld (Enterprise Linux), nftables, iptables (`nf_tables` or `legacy`, listed only)    |
| Network  | netplan, systemd-networkd, NetworkManager, ifupdown, cloud-init (listed only: Decabill never edits them) |
| Other    | Listening ports with their process, SSH ports, IP forwarding, Docker                                     |

The managed firewall is the active one: ufw, then firewalld, then the Decabill nftables table. **Enable firewall** turns on the distribution's own: ufw on Ubuntu, firewalld on Enterprise Linux, the Decabill nftables table elsewhere (Debian). It blocks every incoming connection except the selected ports; the ports in use on the server are preselected.

### Firewall rules

A rule allows, denies or rejects incoming traffic: protocol (TCP, UDP, ICMP, GRE, ESP or any), a port or range (TCP and UDP only), an optional source address or network, an optional destination (one of the server's addresses or networks), an optional incoming interface (an exact name of a detected interface, e.g. the interface of a private network), the family (IPv4, IPv6 or both) and a comment. Decabill translates it into the active firewall: a `ufw` rule (tagged `decabill:<id>` in its comment; an interface becomes `in on <interface>`), a firewalld rich rule, or a statement of the Decabill table `inet decabill` (`iifname`, `ip daddr`, `meta l4proto gre`). ufw cannot express ICMP rules; firewalld cannot filter by interface, so the interface field is not offered there.

The rules table shows the interface and the owner (**Managed by**) by default; **Chain** and **Destination network** can be added through the column chooser.

Only rules added through Decabill can be removed here. Rules configured on the server (other ufw rules, firewalld services, ports and rich rules) are listed read-only: change them on the server. A Decabill rule that is no longer on the server is marked as missing.

#### While the firewall is disabled

Rules can be added and removed while no firewall is active. They are stored and take effect when the firewall is enabled; the tab says so above the rules and marks them **Takes effect when the firewall is enabled**. The rules belong to the firewall that already holds Decabill rules, else to the distribution default:

| Firewall  | Stored with                                                                                         |
| --------- | --------------------------------------------------------------------------------------------------- |
| ufw       | The same `ufw` commands (ufw keeps rules while inactive); listed from `ufw show added`              |
| firewalld | `firewall-offline-cmd` (permanent configuration, nothing is reloaded); listed from its `--list-all` |
| nftables  | The Decabill file `firewall.nft` is rewritten but not loaded                                        |

These changes do not touch connectivity, so they run without rollback timer and confirmation (still under the host lock, recorded in the history as applied, with the usual audit entries and webhooks). Rules that would block SSH or the node agent are refused here too. **Enable firewall** keeps the stored rules and adds the protected ports and the selected ports that no stored rule covers yet; **Disable firewall** keeps all rules.

### Rows managed by other add-ons

Other add-ons (for example [Interconnect](./interconnect.md)) change the firewall and the network configuration through the Network add-on. Their rules and entries are owned by the add-on: they are listed with a lock and the add-on's name (**Managed by Interconnect**), have no actions and cannot be removed through the tab or the API (`400 Managed by <add-on>`). The add-on removes them itself when they are no longer needed. Routes on its interfaces belong to it too: new routes over them, or to a destination they already route, are refused (a route added by hand earlier stays removable). Forwarding that an add-on needs cannot be switched off, and interfaces it created (Interconnect links `dic-*`) are marked with its name and offer no actions (bring up or down, add addresses).

Owned rules can use more than customer rules: the forward chain (traffic routed through the server), an outgoing interface and interface wildcards (`dic-*`). Per firewall:

| Firewall  | Owned rules                                                                                                                                                                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| nftables  | `iifname` / `oifname` (wildcards as `"dic-*"`); forward rules go to a `forward` chain of the Decabill table with policy accept (never drop, so Docker and other routing keep working), created only while there are forward rules                                  |
| ufw       | `allow in on dic-+`, forward rules as `ufw route allow in on <in> out on <out> …`                                                                                                                                                                                  |
| firewalld | Interfaces are bound to the Decabill zone `decabill-ic` (target ACCEPT; exact names only, firewalld has no wildcards), forward rules become rich rules of the policies `decabill-ic-fwd` (from the zone to any zone) and `decabill-ic-rev` (from any zone into it) |

### IDS / IPS

IDS / IPS watches the logs of the server for attacks such as password guessing and blocks the addresses they come from. It is based on Fail2Ban and is **off** until it is turned on for a service (**Turn on IDS / IPS**). Decabill then installs Fail2Ban when it is missing (on Enterprise Linux from EPEL) and sets up its own rules in the background.

| Mode             | Effect                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Detect only      | Attacks are counted and shown, nothing is blocked automatically (addresses blocked by hand stay blocked). Preselected when IDS / IPS is turned on |
| Detect and block | Addresses with too many failures cannot reach the server until their time is over                                                                 |

Each protection has its own limits: the number of **failures**, the time **within** which they have to happen, and how long an address is **blocked for** (left empty: until it is unblocked).

| Protection       | Watches                                                           | Default                        |
| ---------------- | ----------------------------------------------------------------- | ------------------------------ |
| SSH logins       | OpenSSH                                                           | On (5 in 10 minutes, 1 hour)   |
| Repeat offenders | Addresses that were blocked again and again                       | On (5 in 1 day, 7 days)        |
| Mail sending     | Postfix, Exim                                                     | Off                            |
| Mailbox logins   | Dovecot                                                           | Off                            |
| Web logins       | Logins protected by nginx or Apache itself (basic authentication) | Off                            |
| Web scanners     | nginx or Apache: requests for scripts and files that do not exist | Off (10 in 10 minutes, 1 hour) |
| FTP logins       | vsftpd, ProFTPD, Pure-FTPd                                        | Off                            |

A protection whose software is not on the server has no effect and is marked in the list. Only software installed on the server itself is watched: logs inside containers are not read. Own search patterns cannot be entered.

**Blocked addresses** are read live from the server and are never stored in Decabill; at most 500 per protection are listed, the count is always complete. Addresses can be unblocked there, and single addresses can be blocked by hand (also in the mode **Detect only**; they stay blocked until they are unblocked).

**Allowed addresses** are never blocked. Besides the own entries (up to 100 addresses or networks) the list shows what Decabill always allows: the server itself, the address Decabill manages the server from, the server's own addresses and gateways, its private networks, container networks and Interconnect networks. An address on this list cannot be blocked by hand either. The tunnels of Interconnect always pass: when another server of the customer gets blocked after failed logins, its logins stay blocked, but the private network between both keeps working.

Blocks work in their own nftables table `inet decabill_ips`, independent of the firewall in use:

- They stay in place when the firewall is switched on, off or changed, and they are restored after a reboot
- They also cover ports published by containers, because packets are checked before Docker forwards them
- They count per server: in a [Docker swarm](./container-manager.md), an address blocked on one server still reaches published ports over the other servers
- Only incoming connections are blocked. Connections the server opens itself, such as the one of the [node agent](./node-agent.md), keep working

**An existing Fail2Ban setup** keeps its own rules: Decabill only writes its own files, names the rules it found, and removes only what it installed itself. Decabill checks the setup with every periodic collection, loads a missing table again and starts a stopped Fail2Ban; if that does not help, the next attempt follows after 6 hours and the service gets a notice.

**Turn off IDS / IPS** removes Decabill's rules, all its blocks, and Fail2Ban if Decabill installed it (the EPEL package source stays). An IDS / IPS preset is removed from the service.

### Presets

Presets hold firewall rules or IDS / IPS settings for several services. They have their own pages in the sidebar, **Firewall presets** and **IDS / IPS presets**, and can be prepared before there is a service to use them on. A service can have several firewall presets and one IDS / IPS preset.

| Preset          | Who can change it | Who can use it                                                                       |
| --------------- | ----------------- | ------------------------------------------------------------------------------------ |
| Own preset      | The customer      | The customer                                                                         |
| Provided preset | Admins            | Every customer (admins create a preset without a customer to provide it to everyone) |

A preset is applied from its page (**Services**) or in the Network tab (**Apply preset** above the firewall rules, or in the IDS / IPS view). It stays **linked** to the service:

- Its rules are listed with a lock and the name of the preset and cannot be removed one by one. Rules added by hand stay as they are
- Single rules or protections can be switched on or off for one service (**Rules on this server**). They then differ from the preset on this service only
- **Remove preset** keeps the rules or settings on the service as its own. It is refused while a change is running on the server or IDS / IPS is being set up (`409`)

When a preset is changed, the change is applied to its services on its own, one after another, each with the automatic rollback. A service with switched rules is not changed without asking: it shows **Update available** until the update is applied there; its switches are kept. If a service fails, the rollout **stops there**, the service gets a notice, and the customer's services after it wait until someone goes on (**Go on with the rollout**).

A preset provided to every customer stops only for the customer whose service failed; the services of other customers are updated as usual. Customers can go on with the rollout to their own services, although they cannot change the preset (read-only services are left out). After a failure they have to wait 15 minutes before a service can be queued for this preset again (`409` with the code `NETWORK_PRESET_COOLDOWN` and `retryAfterSeconds`). Administrators go on for all customers at once, at any time. Customers only see the state and the numbers of their own services. Changing the preset again starts the rollout anew for everyone.

Up to four customers are updated at the same time, one server each; the customer whose last turn is longest ago comes first. A slow or unreachable server therefore does not hold up the services of other customers.

If another change is running on a server, the rollout tries it again every minute; after 15 tries in a row the service counts as failed. While IDS / IPS is still being set up there, it simply waits. Setting up IDS / IPS through a provided preset may take up to 15 minutes per server. An installation that lost its API process (for example by a restart) is taken over after five minutes.

| State                 | Meaning                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| In sync               | The service has the current version of the preset                                                |
| Waiting to be applied | The rollout has not reached the service yet, or the service is suspended or busy                 |
| Update available      | The preset changed and the service needs a confirmation (switched rules, or a read-only service) |
| Failed                | The last attempt failed; the server kept its previous rules                                      |

What has no effect on a server is reported there instead of failing the preset: the same rule exists already, the firewall of the server does not support it, it would block SSH or the node agent, its interface does not exist, the software is not installed, or the server has the highest possible number of rules.

A preset can only be deleted when no service uses it. When the add-on leaves a service, its presets are removed from it and the rules stay; IDS / IPS stays on the server as well unless `NETWORK_UNINSTALL_ON_DEACTIVATION` is set.

## Bonds and VLANs

The **Interfaces** group starts with **Bonds and VLANs**: every bond and VLAN of the server, each marked **System** or **Decabill**.

| Origin   | Meaning                                                                                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System   | Configured by the provider, the operating system or another tool (e.g. a pre-configured bond carrying the primary interface). Listed read-only: it cannot be changed or removed |
| Decabill | Created through the Network add-on (an entry in `network.conf`): edit and remove through the row menu                                                                           |

Interfaces of other add-ons (e.g. Interconnect links `dic-*`) keep their owner. The interface view shows the type (physical, bond, VLAN, bridge, dummy, WireGuard, VXLAN, GRETAP, ...), the origin and the bond an interface belongs to. Addresses are added to bonds and VLANs like to any other interface (not to bond members).

**Bonds** (header "+" **Create bond**): name (lower-case letters, digits, `_`, `-`, at most 15 characters, e.g. `bond1`), mode, members and options; the form shows only the fields of the chosen mode.

| Mode                      | Options                                                      |
| ------------------------- | ------------------------------------------------------------ |
| `active-backup` (default) | Preferred member                                             |
| `balance-rr`, `broadcast` | (none)                                                       |
| `balance-xor`             | Transmit hash policy                                         |
| `802.3ad` (LACP)          | LACP rate (`slow` default, `fast`), transmit hash policy     |
| `balance-tlb`             | Preferred member, transmit hash policy                       |
| `balance-alb`             | Preferred member                                             |
| All                       | Link monitoring `miimon` (default 100 ms), MTU (576 to 9216) |

Transmit hash policies: `layer2` (default), `layer2+3`, `layer3+4`, `encap2+3`, `encap3+4`.

| Rule              | Detail                                                                                                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Members           | 1 to 8 existing physical or dummy interfaces; system NICs may join, **never the primary interface** (default route, SSH) or an interface with a default route               |
| Free members only | Not a member of another bond (system or Decabill), not an interface of another add-on, no VLANs on it, no Decabill addresses, routes or NAT rules on it (remove them first) |
| Changes           | The name stays; a change of mode or LACP rate re-creates the bond on the server (its addresses and VLANs are restored right after)                                          |
| Removal           | Refused while addresses, routes, NAT rules (of any add-on) or VLANs use the bond; the message lists them. Members are released and brought up                               |

**VLANs** (header "+" **Create VLAN**): parent interface, VLAN ID (1 to 4094), name (default `<parent>.<id>`, at most 15 characters) and MTU.

| Rule    | Detail                                                                                                                                                                                                          |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Parents | Ethernet-type interfaces: physical (the primary one included: the parent stays as it is), bonds (system or Decabill), bridges, dummies and Layer-2 tunnels of other add-ons (Interconnect GRETAP / VXLAN links) |
| Refused | Layer-3 interfaces (WireGuard, GRE, IPIP, SIT, TUN, loopback: "VLAN tagging needs an Ethernet-type interface"), bond members (tag the bond), VLANs on VLANs, an ID already used on the parent                   |
| Names   | Names in the name space of another add-on (e.g. `dic-…`) are refused; choose another name (the default of a long tunnel name may not fit)                                                                       |
| Changes | The parent stays; ID, name and MTU can change (a default name follows the ID). Renaming and removing are refused while addresses, routes or NAT rules use the VLAN                                              |
| Waiting | A VLAN whose parent does not exist (yet), e.g. on a tunnel that comes up after boot, shows **Waiting for the parent interface** and is created as soon as the parent is up                                      |

Every change is a commit-confirm change like all others: the rollback restores the previous `network.conf` and applies it again, which removes a new bond or VLAN, re-creates a removed one and re-attaches released members.

## Lockout protection

| Safeguard          | Detail                                                                                                                                                                                                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Protected ports    | The SSH ports (`sshd -T`) and the node agent port (`BILLING_NODE_AGENT_LISTEN_PORT`, default 17443) can never be blocked (rules bound to another interface than the primary one and forward rules do not count). Enabling the firewall always allows them; their allow rules cannot be removed. This also applies to rules of other add-ons |
| Automatic rollback | Each change backs up what it rewrites, schedules a rollback on the server (`systemd-run --on-active`) and only then applies. Decabill confirms through a **new** connection; without it the server rolls back                                                                                                                               |
| Primary interface  | The interface of the default route cannot be brought down, its first address cannot be removed                                                                                                                                                                                                                                              |
| One at a time      | One change per service at a time: in the API and on the server (`flock` on `/run/decabill-network-change.lock`, so several API replicas never overlap); a change waiting for its rollback blocks further changes until it resolved                                                                                                          |
| Reboot             | The rollback timer does not survive a reboot. `decabill-network-recover.service` runs after the firewalls and the network state at boot and rolls back every change that was never confirmed (`/etc/decabill/network/pending/*.pending`)                                                                                                    |

A change that could not be confirmed shows **Not confirmed** and the server restores the previous state within the configured time; the next collection records **Rolled back** and publishes `network_change.rolled_back` (once, even when several API replicas and the collect job reconcile at the same time). An unconfirmed change whose rollback timer is gone (a reboot, a timer that never ran) is rolled back as soon as Decabill reads the server again. A change left `pending` by an API restart between apply and confirmation takes its outcome from the server after 15 minutes: confirmed (`<changeId>.confirmed`), rolled back, or failed when the server has no trace of it. A change that fails on the server is rolled back at once and answered with an error.

## Docker

Docker publishes container ports through its own iptables rules, which bypass ufw and firewalld. When Docker is installed the tab shows a notice: bind such ports to `127.0.0.1` or filter them in the `DOCKER-USER` chain.

## What stays on the server

| Item                                                                           | Purpose                                                                                             |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `/usr/local/sbin/decabill-network-apply`                                       | Applies bonds, VLANs, addresses, routes, forwarding and NAT of `/etc/decabill/network/network.conf` |
| `decabill-network.service`                                                     | Runs the program after every boot (changes made through Decabill persist)                           |
| `decabill-firewall.service`, `firewall.nft`                                    | Loads the Decabill nftables table at boot (nftables firewall only)                                  |
| `decabill-network-recover.service`, `/usr/local/sbin/decabill-network-recover` | Rolls back unconfirmed changes at boot                                                              |
| `/etc/decabill/network/pending`                                                | Rollback scripts and markers of changes (`<changeId>.pending` while unconfirmed)                    |
| `/etc/decabill/ips`, `/usr/local/sbin/decabill-ips-apply`                      | IDS / IPS only: the table of blocks and the program that loads it                                   |
| `decabill-ips.service`                                                         | IDS / IPS only: loads the table at boot, before Fail2Ban restores its blocks                        |
| `/etc/fail2ban/jail.d/decabill.local`                                          | IDS / IPS only: Decabill's own rules (`decabill-*`), next to one action and one filter file         |
| `/etc/decabill/network/links`                                                  | Bonds and VLANs the apply program created: only these are ever changed or removed by it             |

The install adds `nftables` and `iproute2` / `iproute` when missing, plus the distribution's firewall (ufw on Ubuntu, firewalld on Enterprise Linux) **without enabling it** (a newly installed firewalld is disabled again). It waits for cloud-init, shares the package lock of the other add-ons and logs to `/var/log/decabill-network-install.log`. Servers installed before the recover step existed show **Install** again; installing adds it.

**Removing the tooling** (only in the background when the add-on is removed from the service and `NETWORK_UNINSTALL_ON_DEACTIVATION` is set; there is no button or API for it) never disables the firewall and never removes rules, addresses or routes. The apply program and its unit stay while `network.conf` has entries, the firewall unit while `firewall.nft` exists, the recover step while a change is unconfirmed; firewall packages Decabill installed are removed only when they are inactive. **Deactivating** the add-on otherwise changes nothing on the server: the tab disappears. When the subscription ends, only the Decabill records are removed (the server is deleted).

## REST API

Requires an **active** subscription add-on with `moduleKey: network-manager` and a reachable server (node agent, or public IP and SSH key).

| Audience | Method | Path (`/subscriptions/{subscriptionId}/items/{itemId}/network-manager/…`)        | Scope           |
| -------- | ------ | -------------------------------------------------------------------------------- | --------------- |
| Customer | GET    | (none: the overview)                                                             | `network:read`  |
| Customer | POST   | `tooling/install` (background, 202)                                              | `network:write` |
| Customer | POST   | `firewall/enable` (`ports`), `firewall/disable`                                  | `network:write` |
| Customer | POST   | `firewall/rules`                                                                 | `network:write` |
| Customer | DELETE | `firewall/rules/{ruleId}`                                                        | `network:write` |
| Customer | POST   | `addresses`, `routes`, `masquerades`                                             | `network:write` |
| Customer | DELETE | `addresses/{entryId}`, `routes/{entryId}`, `masquerades/{entryId}`               | `network:write` |
| Customer | PUT    | `forwarding` (`family`, `enabled`), `interfaces/{name}/state` (`up` or `down`)   | `network:write` |
| Customer | POST   | `bonds`, `vlans`                                                                 | `network:write` |
| Customer | PATCH  | `bonds/{entryId}`, `vlans/{entryId}` (Decabill bonds and VLANs only)             | `network:write` |
| Customer | DELETE | `bonds/{entryId}`, `vlans/{entryId}` (refused while in use)                      | `network:write` |
| Customer | GET    | `ips`, `presets`                                                                 | `network:read`  |
| Customer | POST   | `ips/enable` (`mode`), `ips/disable` (background, 202)                           | `network:write` |
| Customer | PUT    | `ips/settings` (`mode`, `protections`, `allowlist`)                              | `network:write` |
| Customer | POST   | `ips/block`, `ips/unblock` (`address`)                                           | `network:write` |
| Customer | POST   | `presets` (`presetId`), `presets/{assignmentId}/update`                          | `network:write` |
| Customer | PUT    | `presets/{assignmentId}/overrides`                                               | `network:write` |
| Customer | DELETE | `presets/{assignmentId}` (rules and settings stay)                               | `network:write` |
| Admin    | same   | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/network-manager/…` | `network:admin` |

The preset pages use these routes (admins: below `/admin/billing`, scope `network:admin`):

| Method           | Path (`/contributor/addon/network-manager/…`) | Purpose                                                                                   |
| ---------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------- |
| GET              | `services`                                    | Services presets can be applied to (admins: `userId` required)                            |
| GET, POST        | `presets` (`kind`: `firewall` or `ips`)       | List and create (admins without `userId`: provided to every customer)                     |
| GET, PUT, DELETE | `presets/{id}`                                | One preset with its services; `PUT` needs the `version` the change is based on (else 409) |
| POST             | `presets/{id}/services`                       | Apply to services (background, 202)                                                       |
| POST             | `presets/{id}/rollout`                        | Go on with a stopped rollout (customers: own services; admins: all)                       |

The overview's `firewall.rulesBackend` names the firewall whose rules are listed and managed (also while `firewall.active` is null); each rule carries `inEffect`, `chain` (`input` or `forward`), `inInterface`, `outInterface`, `destination` and `owner` (`{ module, label }` for rows of another add-on, else null). Interfaces, addresses, routes and NAT rules carry `owner` too, and `forwardingOwners` names the add-on that needs forwarding per family. Customer rules accept `inInterface` (exact name of a detected interface) and `destination`; the forward chain, outgoing interfaces and wildcards are reserved for add-ons. Changes answer `{ changeId, status }` with `applied`, `rollback_pending` or `rolled_back`; a change that fails on the server answers `409` with the reason the server gave (one line; not for changes that carry secrets). Writes are limited to 30 per minute. A host without the tooling answers changes with `409` and `code: NETWORK_TOOLING_MISSING`. The item detail carries `addonSummaries['network-manager']` (`toolingInstalled`, `firewallBackend`, `ruleCount`, `interfaceCount`, `lastCollectedAt`).

`network.conf` holds one validated entry per line, applied in this order at boot (`decabill-network.service`) and after every change:

| Line                                                                              | Example                                             |
| --------------------------------------------------------------------------------- | --------------------------------------------------- |
| `bond <name> <mode> <miimon> <primary> <lacp-rate> <hash-policy> <mtu> <members>` | `bond bond1 active-backup 100 eth1 - - - eth1,eth2` |
| `vlan <name> <parent> <id> <mtu>`                                                 | `vlan bond1.10 bond1 10 -`                          |
| `addr <interface> <address>`, `route …`, `forward …`, `masq …`                    | `addr bond1.10 10.10.0.1/24`                        |

The apply program is idempotent: it removes the bonds and VLANs it created (listed in `/etc/decabill/network/links`) that `network.conf` no longer has, creates missing ones, updates changed options, releases and enslaves members, then applies addresses, routes, forwarding and NAT. Interfaces it did not create are never changed (a name clash or a member of a system bond fails the run instead). A VLAN whose parent is missing is skipped with its addresses and routes without failing the run; `decabill-network-apply --links` re-runs bonds and VLANs with their addresses and routes only (other add-ons call it once their tunnels are up). Bond and VLAN changes bring the apply program of older installs up to date first. The overview carries `bonds[]` and `vlans[]` (`origin`, `entryId`, `status`: `present`, `missing`, for VLANs also `waiting_parent` (parent not there yet) and `parent_unsupported` (the parent exists but is Layer 3, e.g. a tunnel switched to WireGuard; the VLAN comes back once the parent is Ethernet-type again)) and per interface `kind`, `origin`, `master`, `vlanId`, `parent`.

## Internal module API

Other add-on modules never touch the firewall or `network.conf` themselves. They inject `NETWORK_MANAGER_API` from `@decabill/network-manager-api` (interface `NetworkManagerApi`):

| Method                                     | Purpose                                                                                                                                                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getReadiness(target)`                     | `ready` once the tooling is installed, `pending` while it installs (a lost install is restarted), `failed` after a failed install. Also the module's generic `readiness` hook, so dependents (`requiredModules`) wait for it without blocking     |
| `peekReadiness(target)`                    | Like `getReadiness` but free of side effects for read paths (GET endpoints): no live detection and never an install start; unknown state is `pending`                                                                                             |
| `ensureTooling(target)`                    | Starts the install when it is missing and none runs (retry after `failed`)                                                                                                                                                                        |
| `applyOwnedChange(target, owner, plan)`    | Adds rules and entries owned by `owner.module` (reference per row, default `owner.ref`), removes the module's rows of given references, writes the owner's files (below `/etc/decabill` or `/etc/frr`, never Network files) and runs its commands |
| `removeOwned(target, module, ref?, plan?)` | Removes the module's rows (all or one reference) through the same pipeline (deactivation)                                                                                                                                                         |
| `deleteOwnedRows(target, module)`          | Removes the rows from the database only (subscription end: the server is deleted right after)                                                                                                                                                     |
| `listOwned(target, module)`                | The module's rows of one service                                                                                                                                                                                                                  |
| `detect(target)`                           | Read-only host state: interfaces, addresses, routes, firewall, forwarding, plus `privateNetworks`                                                                                                                                                 |
| `listBindableAddresses(target)`            | Addresses services can bind to: global addresses of the server's own interfaces (no loopback, link-local or container bridges) with interface, kind, `private` and `primary`                                                                      |

An owned change uses the same pipeline as a customer change: the per-service lock, the host lock, commit-confirm with the automatic rollback (the owner's `apply` runs after the Network commands, its `rollback` before them), the change history (with the module's kind, e.g. `interconnect.member.join`), the audit entry `network_manager.owned_change.apply` / `.remove` and the usual webhooks. It skips the ownership, customer access and suspension checks (the calling module authorizes its users), but the service must be live, the Network add-on active and its tooling installed; rules that would block SSH or the node agent are refused, and rows that exist already make the change a no-op. Interfaces created by a module are marked by name prefix (`NETWORK_INTERFACE_OWNERS({ prefix: 'dic-', label: 'Interconnect' })`) and excluded from the private network detection.

`privateNetworks` lists the private subnets the server is attached to (RFC 1918, 100.64.0.0/10 and IPv6 ULA addresses on interfaces other than the primary one, without container, bridge, tunnel and module interfaces): the subnet comes from the interface route that covers the address (Hetzner puts a /32 on the interface and routes the network via a gateway), further private routes of the interface are listed with `source: route`, and the provider's private IP (`serverInfoSnapshot.privateIp`) is marked `providerMatch`. No provider API is called.

## Periodic collection

The contributor job `collect-network` refreshes the summary, records changes the server rolled back by itself, counts the attacks and blocks of IDS / IPS for the charts and deletes old history. The job `preset-rollout` runs every minute and goes on with rollouts that were interrupted, for example by a restart.

Services with IDS / IPS have two charts in the **Monitoring** section: blocked addresses, and attack attempts and new blocks. Only counts are stored. With the [Alerts add-on](./alerts.md) they can raise alerts, as can a stopped IDS / IPS and a preset that could not be applied.

| Setting                                         | Default  | Meaning                                                                                                      |
| ----------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------ |
| `BILLING_NETWORK_MANAGER_COLLECT_INTERVAL`      | `900000` | Interval in ms (restart required)                                                                            |
| `BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY`   | `3`      | Servers collected in parallel                                                                                |
| `BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS` | `90`     | Change history retention in days (the whole tenant, also services without the add-on; open changes are kept) |

The settings appear under **Administration → Settings → Add-ons → Network**.

## Node agent

With a connected [node agent](./node-agent.md) every command runs through the agent instead of SSH (purposes `network-manager` and `network-manager-setup` in the action history). The confirmation of a change is a new agent request; because the agent connection may already be established, the protected ports are what keeps new connections possible.

## Security

- Customer routes require subscription ownership (404 otherwise), a live subscription and an active, provisioned item; customer routes answer 403 while the service is suspended or the catalog add-on is read-only for customers
- Every value that reaches the server is validated first: addresses and networks (`node:net`, no host bits for networks), ports 1 to 65535, interface names, rule comments (letters, digits and a few punctuation marks, 64 characters); generated files are shipped base64-encoded
- Every change writes an audit entry `network_manager.<type>.<action>` (with the change id and outcome) and publishes `addon.action_performed`
- Rows of other add-ons cannot be removed through the API; the module API validates owned rules, entries and file paths like customer input and never allows SSH or the node agent to be blocked
- Webhooks and history carry ids, kinds and networks only, never command output

## Notifications

| Event                        | Channel            | When                                                                                                                                                                                                     |
| ---------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall_rule.created`      | Webhook (no email) | A rule was added and confirmed (`ruleId`, `backend`)                                                                                                                                                     |
| `firewall_rule.deleted`      | Webhook (no email) | A rule was removed (`ruleId`, `backend`)                                                                                                                                                                 |
| `network_change.applied`     | Webhook (no email) | A change was confirmed (`changeId`, `kind`)                                                                                                                                                              |
| `network_change.rolled_back` | Webhook (no email) | The server restored the previous state (`changeId`, `kind`)                                                                                                                                              |
| `addon.action_performed`     | Webhook (no email) | Every change and the tooling install                                                                                                                                                                     |
| `addon.notice`               | Webhook, console   | IDS / IPS stopped or could not be set up (`network_manager.ips_inactive`, `network_manager.ips_setup_failed`), a preset could not be applied (`network_manager.preset_failed`), and the recovery of each |
| `addon.collection_failed`    | Webhook (no email) | Reading the setup or installing the tooling failed                                                                                                                                                       |

All carry `subscriptionId` and `itemId`. See [Webhooks](./webhooks.md).

## Related

- [Addons](./addons.md)
- [Service details](./service-details.md)
- [Containers](./container-manager.md)
- [Node agent](./node-agent.md)
