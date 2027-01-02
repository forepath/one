import { buildWireguardProbeScript } from '../../utils/host/interconnect-tooling.utils';

import {
  INTERCONNECT_APPLY_BIN,
  INTERCONNECT_CONF_FILE,
  INTERCONNECT_FRR_MANAGED_MARKER,
  INTERCONNECT_NFT_TABLE,
  INTERCONNECT_PRIVATE_KEY_FILE,
  INTERCONNECT_SYSTEM_FRR_CONF,
} from './interconnect-host.constants';

/**
 * Read-only detection of the Interconnect state of a host in one command (sections separated by `@@<name>` lines,
 * like the Network Manager detection), plus pure parsers. Private and pre-shared keys never leave the host: the
 * `wg show all dump` columns that carry them are blanked on the host.
 */

export const INTERCONNECT_DETECT_SECTIONS = [
  'tooling',
  'wg',
  'pubkey',
  'probe',
  'wgdump',
  'links',
  'nft',
  'frr',
  'ospf',
  'bgp',
  'bfd',
] as const;

export const DIC_LOOP =
  'for D in /sys/class/net/dic-*; do [ -e "$D" ] || continue; I="${D##*/}"; [[ "$I" =~ ^dic-[0-9a-f]{8}$ ]] || continue;';

export const INTERCONNECT_DETECT_SCRIPT = [
  'export LC_ALL=C',
  `echo @@tooling; if [ -x ${INTERCONNECT_APPLY_BIN} ]; then echo installed; echo "sha256 $(sha256sum ${INTERCONNECT_APPLY_BIN} 2> /dev/null | cut -c1-64)"; else echo missing; fi; [ -f ${INTERCONNECT_CONF_FILE} ] && echo conf || true`,
  'echo @@wg; if command -v wg > /dev/null 2>&1; then echo yes; else echo no; fi',
  `echo @@pubkey; if command -v wg > /dev/null 2>&1 && [ -s ${INTERCONNECT_PRIVATE_KEY_FILE} ]; then wg pubkey < ${INTERCONNECT_PRIVATE_KEY_FILE} 2> /dev/null || true; fi`,
  'echo @@probe',
  buildWireguardProbeScript(),
  // Interface lines carry the private key (column 2), peer lines the pre-shared key (column 3): blanked here.
  // mawk of Debian 12 and older knows no {8}: the length is checked on its own.
  'echo @@wgdump; if command -v wg > /dev/null 2>&1; then wg show all dump 2> /dev/null | awk -F \'\\t\' \'BEGIN { OFS = "\\t" } NF == 5 { $2 = "-" } NF == 9 { $3 = "-" } length($1) == 12 && $1 ~ /^dic-[0-9a-f]+$/ { print }\' | head -n 2000; fi',
  `echo @@links; ${DIC_LOOP} ip -j -d -s link show dev "$I" 2> /dev/null; echo; done`,
  `echo @@nft; nft -j list table inet ${INTERCONNECT_NFT_TABLE} 2> /dev/null || true`,
  'echo @@frr',
  'if command -v vtysh > /dev/null 2>&1; then echo installed; else echo missing; fi',
  'systemctl is-active --quiet frr 2> /dev/null && echo active || true',
  `if [ -f ${INTERCONNECT_SYSTEM_FRR_CONF} ]; then if grep -qxF '${INTERCONNECT_FRR_MANAGED_MARKER}' ${INTERCONNECT_SYSTEM_FRR_CONF}; then echo managed; elif grep -qE '^[[:space:]]*(router|interface|ip route|ipv6 route)[[:space:]]' ${INTERCONNECT_SYSTEM_FRR_CONF}; then echo foreign; fi; fi`,
  "echo @@ospf; if command -v vtysh > /dev/null 2>&1 && systemctl is-active --quiet frr 2> /dev/null; then timeout 10 vtysh -c 'show ip ospf neighbor json' 2> /dev/null || true; fi",
  "echo @@bgp; if command -v vtysh > /dev/null 2>&1 && systemctl is-active --quiet frr 2> /dev/null; then timeout 10 vtysh -c 'show bgp summary json' 2> /dev/null || true; fi",
  "echo @@bfd; if command -v vtysh > /dev/null 2>&1 && systemctl is-active --quiet frr 2> /dev/null; then timeout 10 vtysh -c 'show bfd peers json' 2> /dev/null || true; fi",
  'echo @@end',
].join('\n');
