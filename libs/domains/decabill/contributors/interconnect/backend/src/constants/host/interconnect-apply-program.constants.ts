import { createHash } from 'crypto';

import { NETWORK_APPLY_LINKS_COMMAND } from '@decabill/network-manager-api';

import {
  INTERCONNECT_APPLY_BIN,
  INTERCONNECT_CONF_FILE,
  INTERCONNECT_DECABILL_DIR,
  INTERCONNECT_FRR_FILE,
  INTERCONNECT_FRR_MANAGED_MARKER,
  INTERCONNECT_NFT_TABLE,
  INTERCONNECT_NM_NETWORK_UNIT,
  INTERCONNECT_POLICY_FILE,
  INTERCONNECT_PRIVATE_KEY_FILE,
  INTERCONNECT_PSK_DIR,
  INTERCONNECT_RUN_DIR,
  INTERCONNECT_SECRETS_DIR,
  INTERCONNECT_SYSTEM_FRR_CONF,
} from './interconnect-host.constants';
import {
  BGP_NEIGHBOR_SECRET_SLOT,
  INTERCONNECT_FRR_FOREIGN_MARKER,
  INTERCONNECT_LINK_FAILED_MARKER,
} from './interconnect-scripts.constants';

/**
 * decabill-interconnect-apply: idempotent. Loads the policy first (links never come up unfiltered), creates /
 * recreates `dic-*` links whose parameters changed (signature in /run), configures WireGuard through `wg set` (the
 * private key file never leaves the host), sets addresses and routes and removes everything on `dic-*` interfaces
 * that is no longer in the file (stale links, addresses, routes, pre-shared keys, the FRR configuration Decabill wrote).
 * Every line is validated again (interface pattern); values are passed as separate arguments.
 */
/**
 * Ubuntu (24.04+) confines `wg` with an AppArmor profile that only reads `/etc/wireguard/**`; its official hook for
 * site additions is `/etc/apparmor.d/local/wg`. Decabill adds one managed read rule for its own key directory there
 * and reloads the profile (idempotent; nothing happens on hosts without that profile).
 */
export const INTERCONNECT_WG_APPARMOR_LOCAL = '/etc/apparmor.d/local/wg';
export const INTERCONNECT_WG_APPARMOR_RULE = `${INTERCONNECT_DECABILL_DIR}/interconnect/** r,`;
export const WG_APPARMOR_MARKER = '# Managed by Decabill (Interconnect): WireGuard key files';

export const INTERCONNECT_WG_APPARMOR_ENSURE = [
  `if [ -f /etc/apparmor.d/wg ] && command -v apparmor_parser > /dev/null 2>&1 && ! grep -qxF '${INTERCONNECT_WG_APPARMOR_RULE}' ${INTERCONNECT_WG_APPARMOR_LOCAL} 2> /dev/null; then`,
  '  mkdir -p /etc/apparmor.d/local',
  `  printf '%s\\n%s\\n' '${WG_APPARMOR_MARKER}' '${INTERCONNECT_WG_APPARMOR_RULE}' >> ${INTERCONNECT_WG_APPARMOR_LOCAL}`,
  '  apparmor_parser -r /etc/apparmor.d/wg > /dev/null 2>&1 || true',
  'fi',
].join('\n');

export const INTERCONNECT_WG_APPARMOR_REMOVE = [
  `if [ -f ${INTERCONNECT_WG_APPARMOR_LOCAL} ] && grep -qxF '${INTERCONNECT_WG_APPARMOR_RULE}' ${INTERCONNECT_WG_APPARMOR_LOCAL}; then`,
  `  grep -vxF -e '${INTERCONNECT_WG_APPARMOR_RULE}' -e '${WG_APPARMOR_MARKER}' ${INTERCONNECT_WG_APPARMOR_LOCAL} > ${INTERCONNECT_WG_APPARMOR_LOCAL}.tmp || true`,
  `  mv -f ${INTERCONNECT_WG_APPARMOR_LOCAL}.tmp ${INTERCONNECT_WG_APPARMOR_LOCAL}`,
  '  command -v apparmor_parser > /dev/null 2>&1 && apparmor_parser -r /etc/apparmor.d/wg > /dev/null 2>&1 || true',
  'fi',
].join('\n');

export const INTERCONNECT_APPLY_PROGRAM = `#!/bin/bash
# Managed by Decabill (Interconnect): applies ${INTERCONNECT_CONF_FILE}.
CONF=${INTERCONNECT_CONF_FILE}
KEY=${INTERCONNECT_PRIVATE_KEY_FILE}
POLICY=${INTERCONNECT_POLICY_FILE}
PSKDIR=${INTERCONNECT_PSK_DIR}
SECRETS=${INTERCONNECT_SECRETS_DIR}
FRR_T=${INTERCONNECT_FRR_FILE}
FRR_C=${INTERCONNECT_SYSTEM_FRR_CONF}
MARKER='${INTERCONNECT_FRR_MANAGED_MARKER}'
RUN=${INTERCONNECT_RUN_DIR}
STATUS=0
DOCKER=0
mkdir -p "$RUN" && chmod 700 "$RUN"
exec 7> "$RUN/apply.lock"
flock -w 120 7 || { echo "apply lock busy" >&2; exit 1; }
${INTERCONNECT_WG_APPARMOR_ENSURE}
declare -A WANT SIG MTU WGPORT PSK ADDRS
PEERS=()
ROUTES=""
valid_if() { [[ "$1" =~ ^dic-[0-9a-f]{8}$ ]]; }
# Behind provider NAT the public address is not on the host: tunnels then start from the address that reaches the peer.
local_ip() {
  local SRC=""
  if [ -z "$(ip -o addr show to "$1" 2> /dev/null)" ]; then
    SRC="$(ip -o route get "$2" 2> /dev/null | sed -n 's/.* src \\([0-9a-fA-F.:]*\\).*/\\1/p' | head -n 1)"
  fi
  printf '%s' "\${SRC:-$1}"
}
if [ -f "$CONF" ]; then
  while read -r kind a b c d e f; do
    case "$kind" in
      wg) valid_if "$a" || continue; WANT[$a]=1; SIG[$a]="wireguard"; WGPORT[$a]="$b"; MTU[$a]="$c" ;;
      psk) valid_if "$a" || continue; [ "$b" = "$PSKDIR/$a.key" ] && PSK[$a]="$b" ;;
      peer) valid_if "$a" || continue; PEERS+=("$a $b $c $d $e") ;;
      gre|gretap) valid_if "$a" || continue; WANT[$a]=1; SIG[$a]="$kind $b $c $d"; MTU[$a]="$e" ;;
      vxlan) valid_if "$a" || continue; WANT[$a]=1; SIG[$a]="vxlan $b $c $d $e"; MTU[$a]="$f" ;;
      addr) valid_if "$a" || continue; ADDRS[$a]="\${ADDRS[$a]} $b" ;;
      route) valid_if "$b" || continue; ROUTES="$ROUTES$a $b $c
" ;;
      docker-forward) DOCKER=1 ;;
    esac
  done < "$CONF"
fi
# 1. Policy before any link comes up.
if command -v nft > /dev/null 2>&1; then
  if [ \${#WANT[@]} -gt 0 ] && [ -s "$POLICY" ]; then
    nft -f "$POLICY" || STATUS=1
  else
    nft delete table inet ${INTERCONNECT_NFT_TABLE} 2> /dev/null || true
  fi
fi
# 2. Stale links.
for D in /sys/class/net/dic-*; do
  [ -e "$D" ] || continue
  IF="\${D##*/}"
  valid_if "$IF" || continue
  [ -n "\${WANT[$IF]}" ] && continue
  ip link del dev "$IF" 2> /dev/null || STATUS=1
  rm -f "$RUN/$IF.sig"
done
# 3. Links.
for IF in "\${!WANT[@]}"; do
  set -- \${SIG[$IF]}
  TYPE="$1"
  if [ -e "/sys/class/net/$IF" ] && [ "$(cat "$RUN/$IF.sig" 2> /dev/null)" != "\${SIG[$IF]}" ]; then
    ip link del dev "$IF" 2> /dev/null || true
  fi
  if [ ! -e "/sys/class/net/$IF" ]; then
    case "$TYPE" in
      wireguard) ip link add dev "$IF" type wireguard ;;
      gre|gretap)
        T="$TYPE"; case "$3" in *:*) T="ip6$TYPE" ;; esac
        if [ "$4" != "-" ]; then ip link add dev "$IF" type "$T" local "$(local_ip "$2" "$3")" remote "$3" ttl 64 key "$4"
        else ip link add dev "$IF" type "$T" local "$(local_ip "$2" "$3")" remote "$3" ttl 64; fi ;;
      vxlan) ip link add dev "$IF" type vxlan id "$2" local "$(local_ip "$3" "$4")" remote "$4" dstport "$5" ;;
      *) false ;;
    esac || { echo "${INTERCONNECT_LINK_FAILED_MARKER} $IF" >&2; STATUS=1; continue; }
  fi
  printf '%s' "\${SIG[$IF]}" > "$RUN/$IF.sig"
  if [ "$TYPE" = wireguard ]; then
    if [ "\${WGPORT[$IF]}" != "-" ]; then wg set "$IF" listen-port "\${WGPORT[$IF]}" private-key "$KEY" || STATUS=1
    else wg set "$IF" private-key "$KEY" || STATUS=1; fi
  fi
  ip link set dev "$IF" mtu "\${MTU[$IF]}" up || STATUS=1
done
# 4. WireGuard peers (one per link).
for P in "\${PEERS[@]}"; do
  set -- $P
  IF="$1"; PUB="$2"; EP="$3"; ALLOWED="$4"; KA="$5"
  [ -n "\${WANT[$IF]}" ] && [ -e "/sys/class/net/$IF" ] || continue
  for OLD in $(wg show "$IF" peers 2> /dev/null); do [ "$OLD" = "$PUB" ] || wg set "$IF" peer "$OLD" remove || STATUS=1; done
  ARGS=(peer "$PUB")
  [ "$EP" != "-" ] && ARGS+=(endpoint "$EP")
  if [ "$ALLOWED" != "-" ]; then ARGS+=(allowed-ips "$ALLOWED"); else ARGS+=(allowed-ips ""); fi
  if [ -n "\${PSK[$IF]}" ] && [ -f "\${PSK[$IF]}" ]; then ARGS+=(preshared-key "\${PSK[$IF]}"); else ARGS+=(preshared-key /dev/null); fi
  ARGS+=(persistent-keepalive "$KA")
  wg set "$IF" "\${ARGS[@]}" || STATUS=1
done
for F in "$PSKDIR"/*.key; do
  [ -e "$F" ] || continue
  B="\${F##*/}"; B="\${B%.key}"
  [ -n "\${PSK[$B]}" ] || rm -f "$F"
done
# 5. Addresses.
for IF in "\${!WANT[@]}"; do
  [ -e "/sys/class/net/$IF" ] || continue
  for A in \${ADDRS[$IF]}; do ip addr replace "$A" dev "$IF" || STATUS=1; done
  for A in $(ip -o addr show dev "$IF" scope global 2> /dev/null | awk '{print $4}'); do
    case " \${ADDRS[$IF]} " in *" $A "*) ;; *) ip addr del "$A" dev "$IF" 2> /dev/null || true ;; esac
  done
done
# 5a. Network Manager VLANs on Layer-2 links (gretap / VXLAN): they vanish when a link is (re)created and cannot be made
#     at boot before the link exists, so the Network Manager re-applies its bonds / VLANs now (idempotent, no lock).
${NETWORK_APPLY_LINKS_COMMAND}

# 5b. FRR (dynamic mode) before the static routes: switching back to static mode makes zebra withdraw its routes
#     first, so they can never take the static routes with them. Only a configuration Decabill wrote is replaced.
for F in "$SECRETS"/bgp-*.pw; do
  [ -e "$F" ] || continue
  B="\${F##*/bgp-}"; B="\${B%.pw}"
  grep -qF "${BGP_NEIGHBOR_SECRET_SLOT}$B@@" "$FRR_T" 2> /dev/null || rm -f "$F"
done
if [ -f "$FRR_T" ] || grep -qxF "$MARKER" "$FRR_C" 2> /dev/null; then
  if [ -f "$FRR_C" ] && ! grep -qxF "$MARKER" "$FRR_C" && grep -qE '^[[:space:]]*(router|interface|ip route|ipv6 route)[[:space:]]' "$FRR_C"; then
    echo ${INTERCONNECT_FRR_FOREIGN_MARKER}
    STATUS=1
  elif [ -d "\${FRR_C%/*}" ] && command -v vtysh > /dev/null 2>&1; then
    TMP="$(mktemp "\${FRR_C%/*}/.decabill-frr.XXXXXX")"
    if [ -f "$FRR_T" ]; then
      awk -v dir="$SECRETS" '{
        if (match($0, /${BGP_NEIGHBOR_SECRET_SLOT}[0-9a-f]+@@/)) {
          id = substr($0, RSTART + ${BGP_NEIGHBOR_SECRET_SLOT.length}, RLENGTH - ${BGP_NEIGHBOR_SECRET_SLOT.length + 2})
          f = dir "/bgp-" id ".pw"; pw = ""
          if ((getline pw < f) > 0 && pw ~ /^[A-Za-z0-9!#%+,.\\/:=@^_~-]+$/) print substr($0, 1, RSTART - 1) pw
          close(f)
          next
        }
        print
      }' "$FRR_T" > "$TMP" || STATUS=1
    else
      printf '%s\\nfrr defaults traditional\\n' "$MARKER" > "$TMP"
    fi
    chown frr:frr "$TMP" 2> /dev/null || true
    chmod 640 "$TMP"
    mv -f "$TMP" "$FRR_C"
    # Stop + start instead of reload / restart: on Ubuntu the reload job gets canceled and a restart then hangs until
    # the unit's 2 min stop timeout (longer than a change may run). Without a Decabill configuration FRR is disabled.
    timeout 60 systemctl stop frr 2> /dev/null || true
    if [ -f "$FRR_T" ]; then
      systemctl enable frr > /dev/null 2>&1 || true
      timeout 60 systemctl start frr 2> /dev/null || STATUS=1
    else
      systemctl disable frr > /dev/null 2>&1 || true
    fi
  fi
fi
# 6. Routes (only static routes on dic-* interfaces are removed; kernel and FRR routes stay).
KEEP=" "
while read -r DST IF METRIC; do
  [ -n "$DST" ] && [ -e "/sys/class/net/$IF" ] || continue
  ip route replace "$DST" dev "$IF" metric "$METRIC" || STATUS=1
  KEEP="$KEEP$DST|$IF|$METRIC "
done <<< "$ROUTES"
for FAM in -4 -6; do
  ip $FAM route show proto boot 2> /dev/null | while read -r LINE; do
    DST="\${LINE%% *}"
    IF="$(printf '%s\\n' "$LINE" | sed -n 's/.* dev \\([^ ]*\\).*/\\1/p')"
    METRIC="$(printf '%s\\n' "$LINE" | sed -n 's/.* metric \\([0-9]*\\).*/\\1/p')"
    valid_if "$IF" || continue
    case "$DST" in */*) ;; *) if [ "$FAM" = -4 ]; then DST="$DST/32"; else DST="$DST/128"; fi ;; esac
    case "$KEEP" in *" $DST|$IF|\${METRIC:-0} "*) ;; *) ip $FAM route del "$DST" dev "$IF" \${METRIC:+metric $METRIC} 2> /dev/null || true ;; esac
  done
done
# 7. Docker hosts: DOCKER-USER (only when the chain exists) accepts traffic of dic-* links; removed without links.
for IPT in iptables ip6tables; do
  command -v "$IPT" > /dev/null 2>&1 || continue
  "$IPT" -w -n -L DOCKER-USER > /dev/null 2>&1 || continue
  for DIR in -i -o; do
    if [ "$DOCKER" = 1 ] && [ \${#WANT[@]} -gt 0 ]; then
      "$IPT" -w -C DOCKER-USER "$DIR" dic-+ -j ACCEPT 2> /dev/null || "$IPT" -w -I DOCKER-USER "$DIR" dic-+ -j ACCEPT || STATUS=1
    else
      N=0
      while [ $N -lt 16 ] && "$IPT" -w -D DOCKER-USER "$DIR" dic-+ -j ACCEPT 2> /dev/null; do N=$((N + 1)); done
    fi
  done
done
exit $STATUS
`;

/**
 * SHA-256 of the apply program as the install writes it. Detection compares it with the program on the host: an older
 * program counts as "tooling not installed", so the (idempotent, key-keeping) install updates it automatically.
 */
export const INTERCONNECT_APPLY_PROGRAM_SHA256 = createHash('sha256')
  .update(INTERCONNECT_APPLY_PROGRAM, 'utf-8')
  .digest('hex');

export const INTERCONNECT_SERVICE_UNIT = `[Unit]
Description=Decabill interconnect (mesh links, addresses, routes, policy)
Wants=network-online.target
After=network-online.target ${INTERCONNECT_NM_NETWORK_UNIT}

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=${INTERCONNECT_APPLY_BIN}

[Install]
WantedBy=multi-user.target
`;
