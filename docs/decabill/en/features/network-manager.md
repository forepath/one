<!-- nav: Network Manager -->

# Network Manager

First-party Decabill add-on module that manages the firewall, interfaces, addresses, routes, forwarding and NAT of a service's server on the [service details](./service-details.md) page. Every change is applied with an **automatic rollback**: if Decabill cannot reach the server again afterwards, the server restores the previous state by itself.

Network Manager is a **self-contained first-party contributor**:

- **Backend** (`contributors/network-manager`): Nest module with its controllers, services, entities, repositories, settings and the add-on module definition. The rest of Decabill only knows the generic add-on module hooks (service tabs, jobs, settings, `getServiceSummary`).
- **Console** (`contributors/network-manager`): the `networkManagerContributorUi` module with the service tab, its NgRx store, HTTP service, types and the labels of its settings.

## Overview

| Aspect           | Detail                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| Catalog key      | `network-manager`                                                                                       |
| Module key       | `network-manager`                                                                                       |
| Type             | `module` (first-party contributor)                                                                      |
| Service tab      | `id: network-manager`, label `Network Manager`, `order: 140`                                            |
| Provisioning     | Activation installs the tooling in the background; deactivation leaves firewall, rules and routes as is |
| Operating system | Ubuntu 22.04 and later, Debian 12 and later, Rocky Linux, AlmaLinux and CentOS Stream 9 and later       |
| Pricing          | Registered with price `0`; configurable by the admin like any other add-on                              |

Network Manager is an **integrated add-on**, like the [Container Manager](./container-manager.md) and the [DNS Manager](./dns-manager.md): Decabill keeps its catalog add-on in every tenant (always active, not deletable; key, implementation type and module key are fixed). Admins attach it to plans like any other add-on (see [Addons: Integrated add-ons](./addons.md#integrated-add-ons)).

### Configuration of the catalog add-on

| Field                               | Default | Meaning                                                                                     |
| ----------------------------------- | ------- | ------------------------------------------------------------------------------------------- |
| `NETWORK_CUSTOMER_ACCESS`           | `write` | `read`: customers only see the settings; admins can always change them                      |
| `NETWORK_ROLLBACK_SECONDS`          | `120`   | Time after which an unconfirmed change is rolled back on the server (60 to 600 seconds)     |
| `NETWORK_UNINSTALL_ON_DEACTIVATION` | `false` | `true`: removing the add-on from a running service also removes the tooling from the server |

The values are read from the live catalog add-on (admin defaults; `true`, `1` and `yes` in any case count as true); values captured at order time are never used.

## The tab

| Area        | Content                                                                                                                                                                                            |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Left column | One list grouped into **Firewall** (rules, listening ports), **Interfaces**, **Routes** (routing table, policy rules), **Forwarding / NAT** and **History**; one search across all groups; refresh |
| Firewall    | Active firewall, incoming default, installed firewalls, protected ports, network configuration and operating system; rules table; enable or disable the firewall                                   |
| Interface   | State, MAC address, MTU, traffic; addresses with their origin (DHCP / SLAAC, server, Decabill); add and remove addresses; bring a secondary interface up or down                                   |
| Routes      | Routing table (IPv4 and IPv6, main table) with add and remove; policy rules (read-only)                                                                                                            |
| Forwarding  | IPv4 and IPv6 forwarding switches; NAT (masquerade) rules per source network and outgoing interface                                                                                                |
| History     | The last changes with their outcome (applied, not confirmed, rolled back, failed)                                                                                                                  |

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

A rule allows, denies or rejects incoming traffic: protocol (TCP, UDP, ICMP or any), a port or range (TCP and UDP only), an optional source address or network, the family (IPv4, IPv6 or both) and a comment. Decabill translates it into the active firewall: a `ufw` rule (tagged `decabill:<id>` in its comment), a firewalld rich rule, or a statement of the Decabill table `inet decabill`. ufw cannot express ICMP rules.

Only rules added through Decabill can be removed here. Rules configured on the server (other ufw rules, firewalld services, ports and rich rules) are listed read-only: change them on the server. A Decabill rule that is no longer on the server is marked as missing.

#### While the firewall is disabled

Rules can be added and removed while no firewall is active. They are stored and take effect when the firewall is enabled; the tab says so above the rules and marks them **Takes effect when the firewall is enabled**. The rules belong to the firewall that already holds Decabill rules, else to the distribution default:

| Firewall  | Stored with                                                                                         |
| --------- | --------------------------------------------------------------------------------------------------- |
| ufw       | The same `ufw` commands (ufw keeps rules while inactive); listed from `ufw show added`              |
| firewalld | `firewall-offline-cmd` (permanent configuration, nothing is reloaded); listed from its `--list-all` |
| nftables  | The Decabill file `firewall.nft` is rewritten but not loaded                                        |

These changes do not touch connectivity, so they run without rollback timer and confirmation (still under the host lock, recorded in the history as applied, with the usual audit entries and webhooks). Rules that would block SSH or the node agent are refused here too. **Enable firewall** keeps the stored rules and adds the protected ports and the selected ports that no stored rule covers yet; **Disable firewall** keeps all rules.

## Lockout protection

| Safeguard          | Detail                                                                                                                                                                                                                                   |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Protected ports    | The SSH ports (`sshd -T`) and the node agent port (`BILLING_NODE_AGENT_LISTEN_PORT`, default 17443) can never be blocked. Enabling the firewall always allows them; their allow rules cannot be removed                                  |
| Automatic rollback | Each change backs up what it rewrites, schedules a rollback on the server (`systemd-run --on-active`) and only then applies. Decabill confirms through a **new** connection; without it the server rolls back                            |
| Primary interface  | The interface of the default route cannot be brought down, its first address cannot be removed                                                                                                                                           |
| One at a time      | One change per service at a time: in the API and on the server (`flock` on `/run/decabill-network-change.lock`, so several API replicas never overlap); a change waiting for its rollback blocks further changes until it resolved       |
| Reboot             | The rollback timer does not survive a reboot. `decabill-network-recover.service` runs after the firewalls and the network state at boot and rolls back every change that was never confirmed (`/etc/decabill/network/pending/*.pending`) |

A change that could not be confirmed shows **Not confirmed** and the server restores the previous state within the configured time; the next collection records **Rolled back** and publishes `network_change.rolled_back` (once, even when several API replicas and the collect job reconcile at the same time). An unconfirmed change whose rollback timer is gone (a reboot, a timer that never ran) is rolled back as soon as Decabill reads the server again. A change left `pending` by an API restart between apply and confirmation takes its outcome from the server after 15 minutes: confirmed (`<changeId>.confirmed`), rolled back, or failed when the server has no trace of it. A change that fails on the server is rolled back at once and answered with an error.

## Docker

Docker publishes container ports through its own iptables rules, which bypass ufw and firewalld. When Docker is installed the tab shows a notice: bind such ports to `127.0.0.1` or filter them in the `DOCKER-USER` chain.

## What stays on the server

| Item                                                                           | Purpose                                                                               |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `/usr/local/sbin/decabill-network-apply`                                       | Applies addresses, routes, forwarding and NAT of `/etc/decabill/network/network.conf` |
| `decabill-network.service`                                                     | Runs the program after every boot (changes made through Decabill persist)             |
| `decabill-firewall.service`, `firewall.nft`                                    | Loads the Decabill nftables table at boot (nftables firewall only)                    |
| `decabill-network-recover.service`, `/usr/local/sbin/decabill-network-recover` | Rolls back unconfirmed changes at boot                                                |
| `/etc/decabill/network/pending`                                                | Rollback scripts and markers of changes (`<changeId>.pending` while unconfirmed)      |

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
| Admin    | same   | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/network-manager/…` | `network:admin` |

The overview's `firewall.rulesBackend` names the firewall whose rules are listed and managed (also while `firewall.active` is null); each rule carries `inEffect`. Changes answer `{ changeId, status }` with `applied`, `rollback_pending` or `rolled_back`; a change that fails on the server answers `409`. Writes are limited to 30 per minute. A host without the tooling answers changes with `409` and `code: NETWORK_TOOLING_MISSING`. The item detail carries `addonSummaries['network-manager']` (`toolingInstalled`, `firewallBackend`, `ruleCount`, `interfaceCount`, `lastCollectedAt`).

## Periodic collection

The contributor job `collect-network` refreshes the summary, records changes the server rolled back by itself and deletes old history.

| Setting                                         | Default  | Meaning                                                                                                      |
| ----------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------ |
| `BILLING_NETWORK_MANAGER_COLLECT_INTERVAL`      | `900000` | Interval in ms (restart required)                                                                            |
| `BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY`   | `3`      | Servers collected in parallel                                                                                |
| `BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS` | `90`     | Change history retention in days (the whole tenant, also services without the add-on; open changes are kept) |

The settings appear under **Administration → Settings → Providers → Add-ons → Network Manager**.

## Node agent

With a connected [node agent](./node-agent.md) every command runs through the agent instead of SSH (purposes `network-manager` and `network-manager-setup` in the action history). The confirmation of a change is a new agent request; because the agent connection may already be established, the protected ports are what keeps new connections possible.

## Security

- Customer routes require subscription ownership (404 otherwise), a live subscription and an active, provisioned item; customer routes answer 403 while the service is suspended or the catalog add-on is read-only for customers
- Every value that reaches the server is validated first: addresses and networks (`node:net`, no host bits for networks), ports 1 to 65535, interface names, rule comments (letters, digits and a few punctuation marks, 64 characters); generated files are shipped base64-encoded
- Every change writes an audit entry `network_manager.<type>.<action>` (with the change id and outcome) and publishes `addon.action_performed`
- Webhooks and history carry ids, kinds and networks only, never command output

## Notifications

| Event                        | Channel            | When                                                        |
| ---------------------------- | ------------------ | ----------------------------------------------------------- |
| `firewall_rule.created`      | Webhook (no email) | A rule was added and confirmed (`ruleId`, `backend`)        |
| `firewall_rule.deleted`      | Webhook (no email) | A rule was removed (`ruleId`, `backend`)                    |
| `network_change.applied`     | Webhook (no email) | A change was confirmed (`changeId`, `kind`)                 |
| `network_change.rolled_back` | Webhook (no email) | The server restored the previous state (`changeId`, `kind`) |
| `addon.action_performed`     | Webhook (no email) | Every change and the tooling install                        |
| `addon.collection_failed`    | Webhook (no email) | Reading the setup or installing the tooling failed          |

All carry `subscriptionId` and `itemId`. See [Webhooks](./webhooks.md).

## Related

- [Addons](./addons.md)
- [Service details](./service-details.md)
- [Container Manager](./container-manager.md)
- [Node agent](./node-agent.md)
