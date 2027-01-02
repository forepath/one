import { NETWORK_MANAGER_APPLY_BIN, type NetworkInterfaceKind } from '@decabill/network-manager-api';

import {
  NETWORK_MANAGER_FIREWALL_FILE,
  NETWORK_MANAGER_FIREWALLD_FORWARD_POLICY,
  NETWORK_MANAGER_FIREWALLD_REVERSE_POLICY,
  NETWORK_MANAGER_FIREWALLD_ZONE,
  NETWORK_MANAGER_NFT_TABLE,
  NETWORK_MANAGER_PENDING_DIR,
  NETWORK_MANAGER_RECOVER_BIN,
} from './network-manager.constants';

/**
 * Read-only detection of the host's firewall and network setup in one command (sections separated by `@@<name>`
 * lines), plus pure parsers of the section contents. Never changes anything on the host.
 */

export const NETWORK_DETECT_SECTIONS = [
  'os',
  'tooling',
  'addr',
  'link',
  'route4',
  'route6',
  'rule4',
  'rule6',
  'listen',
  'sshd',
  'forward',
  'stack',
  'fw',
  'ufw',
  'ufwn',
  'firewalld',
  'ufwadded',
  'firewalldoff',
  'fwzone',
  'fwfwd',
  'fwrev',
  'nftfile',
  'nft',
  'nfttables',
  'docker',
  'pending',
] as const;

export const NETWORK_DETECT_SCRIPT = [
  'export LC_ALL=C',
  'echo @@os; ( . /etc/os-release 2> /dev/null; echo "${ID:-unknown} ${VERSION_ID:-} ${ID_LIKE:-}" )',
  // Older installs without the recover step count as missing (the install adds it).
  `echo @@tooling; if [ -x ${NETWORK_MANAGER_APPLY_BIN} ] && [ -x ${NETWORK_MANAGER_RECOVER_BIN} ]; then echo installed; else echo missing; fi`,
  "echo @@addr; ip -j -s addr show 2> /dev/null || echo '[]'",
  // Link kinds (bond, VLAN, tunnel, ...), bond options and members, VLAN ids and parents.
  "echo @@link; ip -j -d link show 2> /dev/null || echo '[]'",
  "echo @@route4; ip -j -4 route show table main 2> /dev/null || echo '[]'",
  "echo @@route6; ip -j -6 route show table main 2> /dev/null || echo '[]'",
  "echo @@rule4; ip -j -4 rule show 2> /dev/null || echo '[]'",
  "echo @@rule6; ip -j -6 rule show 2> /dev/null || echo '[]'",
  'echo @@listen; ss -H -tulnp 2> /dev/null || ss -H -tuln 2> /dev/null || true',
  'echo @@sshd; (sshd -T 2> /dev/null || /usr/sbin/sshd -T 2> /dev/null) | awk \'$1=="port"{print $2}\'',
  'echo @@forward; echo "$(cat /proc/sys/net/ipv4/ip_forward 2> /dev/null || echo 0) $(cat /proc/sys/net/ipv6/conf/all/forwarding 2> /dev/null || echo 0)"',
  'echo @@stack',
  'ls /etc/netplan/*.yaml > /dev/null 2>&1 && echo netplan',
  'systemctl is-active --quiet systemd-networkd 2> /dev/null && echo systemd-networkd',
  'systemctl is-active --quiet NetworkManager 2> /dev/null && echo NetworkManager',
  '[ -f /etc/network/interfaces ] && echo ifupdown',
  '[ -d /etc/cloud/cloud.cfg.d ] && echo cloud-init',
  'echo @@fw',
  'if command -v ufw > /dev/null 2>&1; then if ufw status 2> /dev/null | head -n 1 | grep -q "Status: active"; then echo "ufw installed active"; else echo "ufw installed inactive"; fi; fi',
  // The firewalld state query blocks ~10 s on a D-Bus timeout while firewalld is stopped: ask systemd once instead.
  'DECABILL_FWD=0; if command -v firewall-cmd > /dev/null 2>&1 && systemctl is-active --quiet firewalld 2> /dev/null; then DECABILL_FWD=1; fi',
  'if command -v firewall-cmd > /dev/null 2>&1; then if [ "$DECABILL_FWD" = 1 ]; then echo "firewalld installed active"; else echo "firewalld installed inactive"; fi; fi',
  `if command -v nft > /dev/null 2>&1; then if nft list table inet ${NETWORK_MANAGER_NFT_TABLE} > /dev/null 2>&1; then echo "nftables installed active"; else echo "nftables installed inactive"; fi; fi`,
  'if command -v iptables > /dev/null 2>&1; then if iptables -V 2> /dev/null | grep -q nf_tables; then echo "iptables installed nf_tables"; else echo "iptables installed legacy"; fi; fi',
  'echo @@ufw; ufw status verbose 2> /dev/null | head -n 12 || true',
  'echo @@ufwn; ufw status numbered 2> /dev/null | head -n 600 || true',
  'echo @@firewalld; if [ "$DECABILL_FWD" = 1 ]; then firewall-cmd --list-all 2> /dev/null | head -n 400; fi',
  // Rules of an inactive firewall (kept by ufw and firewalld, the Decabill nftables file): managed while it is off.
  'echo @@ufwadded; if command -v ufw > /dev/null 2>&1; then ufw show added 2> /dev/null | head -n 600; fi',
  'echo @@firewalldoff; if command -v firewall-offline-cmd > /dev/null 2>&1 && [ "$DECABILL_FWD" != 1 ]; then firewall-offline-cmd --list-all 2> /dev/null | head -n 400; fi',
  // Decabill zone and policies (owned interface and forward rules): runtime while firewalld runs, else permanent.
  ...[
    ['fwzone', `--zone=${NETWORK_MANAGER_FIREWALLD_ZONE}`],
    ['fwfwd', `--policy=${NETWORK_MANAGER_FIREWALLD_FORWARD_POLICY}`],
    ['fwrev', `--policy=${NETWORK_MANAGER_FIREWALLD_REVERSE_POLICY}`],
  ].map(
    ([section, target]) =>
      `echo @@${section}; if [ "$DECABILL_FWD" = 1 ]; then firewall-cmd ${target} --list-all 2> /dev/null | head -n 400; elif command -v firewall-offline-cmd > /dev/null 2>&1; then firewall-offline-cmd ${target} --list-all 2> /dev/null | head -n 400; fi`,
  ),
  `echo @@nftfile; cat ${NETWORK_MANAGER_FIREWALL_FILE} 2> /dev/null | head -n 1000 || true`,
  `echo @@nft; nft list table inet ${NETWORK_MANAGER_NFT_TABLE} 2> /dev/null | head -n 1000 || true`,
  'echo @@nfttables; nft list tables 2> /dev/null || true',
  'echo @@docker; if command -v docker > /dev/null 2>&1 || [ -S /var/run/docker.sock ]; then echo yes; else echo no; fi',
  `echo @@pending; ls ${NETWORK_MANAGER_PENDING_DIR} 2> /dev/null | grep -E '^[a-f0-9-]{36}\\.(pending|rolledback|confirmed)$' || true`,
  'echo @@end',
].join('\n');

/** Kinds that carry Ethernet frames: VLANs can be tagged on them (Layer-2 tunnels included). */
export const ETHERNET_INTERFACE_KINDS: readonly NetworkInterfaceKind[] = [
  'physical',
  'bond',
  'bridge',
  'dummy',
  'veth',
  'macvlan',
  'vxlan',
  'gretap',
  'ip6gretap',
  'tap',
];

/** Kinds that can join a bond created by Decabill. */
export const BOND_MEMBER_INTERFACE_KINDS: readonly NetworkInterfaceKind[] = ['physical', 'dummy'];
