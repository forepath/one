import { NETWORK_MANAGER_APPLY_BIN } from '@decabill/network-manager-api';

import {
  NETWORK_MANAGER_LINKS_FILE,
  NETWORK_MANAGER_NFT_NAT_TABLE,
  NETWORK_MANAGER_STATE_FILE,
} from './network-manager.constants';

/**
 * decabill-network-apply: idempotent, safe to re-run at any time. Reads only the Decabill state file, whose entries
 * the backend validated; values are still passed as separate arguments.
 * 1. Bonds and VLANs Decabill created (listed in the links file) that network.conf no longer has are removed (VLANs
 *    first; members of a removed bond are brought up again). Interfaces Decabill did not create are never touched.
 * 2. Bonds: created when missing, re-created when the mode or LACP rate changed, options updated, members released
 *    and enslaved (never a member of a bond Decabill did not create).
 * 3. VLANs: created when missing, re-created when parent or id changed. A VLAN whose parent does not exist yet (e.g.
 *    an Interconnect tunnel coming up after this unit) is skipped without failing, together with its addresses and
 *    routes; the next run creates it (`--links` re-runs steps 1 to 3 with their addresses and routes only).
 * 4. Addresses and routes (`replace`), forwarding, and the Decabill NAT table rebuilt from scratch.
 */
export const NETWORK_APPLY_PROGRAM = `#!/bin/bash
# Managed by Decabill (Network Manager): applies ${NETWORK_MANAGER_STATE_FILE}.
# decabill-network-apply (version 2: bonds, VLANs)
#   decabill-network-apply          bonds, VLANs, addresses, routes, forwarding and NAT
#   decabill-network-apply --links  bonds and VLANs (e.g. once a tunnel parent is up) with their addresses and routes
CONF=${NETWORK_MANAGER_STATE_FILE}
LINKS=${NETWORK_MANAGER_LINKS_FILE}
ONLY_LINKS=0
[ "$1" = "--links" ] && ONLY_LINKS=1
NAT=""
STATUS=0
OURS=" "
WANT=" "
SKIP=" "
has() { [[ "$1" == *" $2 "* ]]; }
link_details() { ip -d -o link show dev "$1" 2> /dev/null; }
link_exists() { ip link show dev "$1" > /dev/null 2>&1; }
link_members() {
  ip -o link show master "$1" 2> /dev/null | while IFS= read -r line; do
    line="\${line#*: }"; line="\${line%%:*}"; echo "\${line%%@*}"
  done
}
save_links() { printf '%s\\n' $OURS > "$LINKS.tmp" && chmod 600 "$LINKS.tmp" && mv -f "$LINKS.tmp" "$LINKS"; }
forget() { OURS="\${OURS/ $1 / }"; }
remember() { has "$OURS" "$1" || OURS="$OURS$1 "; save_links; }
bond_apply() {
  local n="$1" mode="$2" miimon="$3" primary="$4" lacp="$5" hash="$6" mtu="$7" members="$8" info m mi other args
  info="$(link_details "$n")"
  if [ -n "$info" ] && ! has "$OURS" "$n"; then echo "decabill-network: $n was not created by Decabill, left alone" >&2; return 1; fi
  if [ -n "$info" ]; then
    if [[ "$info" != *" bond mode $mode "* ]] || { [ "$lacp" != - ] && [[ "$info" != *" lacp_rate $lacp "* ]]; } || { [ "$primary" = - ] && [[ "$info" == *" primary "* ]]; }; then
      ip link del dev "$n" || return 1
      info=""
    fi
  fi
  if [ -z "$info" ]; then
    args=(mode "$mode" miimon "$miimon")
    [ "$lacp" != - ] && args+=(lacp_rate "$lacp")
    [ "$hash" != - ] && args+=(xmit_hash_policy "$hash")
    ip link add "$n" type bond "\${args[@]}" || return 1
    remember "$n"
  else
    args=(miimon "$miimon")
    [ "$hash" != - ] && args+=(xmit_hash_policy "$hash")
    ip link set dev "$n" type bond "\${args[@]}" || STATUS=1
  fi
  for m in $(link_members "$n"); do
    [[ ",$members," == *",$m,"* ]] && continue
    ip link set dev "$m" nomaster || STATUS=1
    ip link set dev "$m" up || STATUS=1
  done
  for m in \${members//,/ }; do
    mi="$(link_details "$m")"
    if [ -z "$mi" ]; then echo "decabill-network: member $m of $n not found" >&2; STATUS=1; continue; fi
    [[ "$mi" == *" master $n "* ]] && continue
    if [[ "$mi" == *" master "* ]]; then
      other="\${mi#* master }"; other="\${other%% *}"
      if ! has "$OURS" "$other"; then echo "decabill-network: $m is a member of $other, left alone" >&2; STATUS=1; continue; fi
    fi
    { ip link set dev "$m" down && ip link set dev "$m" master "$n"; } || STATUS=1
  done
  if [ "$mtu" != - ]; then ip link set dev "$n" mtu "$mtu" || STATUS=1; fi
  ip link set dev "$n" up || STATUS=1
  if [ "$primary" != - ]; then ip link set dev "$n" type bond primary "$primary" || STATUS=1; fi
  return 0
}
vlan_apply() {
  local n="$1" p="$2" id="$3" mtu="$4" info ident
  if ! link_exists "$p"; then echo "decabill-network: $n waits for its parent $p" >&2; SKIP="$SKIP$n "; return 0; fi
  info="$(link_details "$n")"
  if [ -n "$info" ] && ! has "$OURS" "$n"; then echo "decabill-network: $n was not created by Decabill, left alone" >&2; return 1; fi
  if [ -n "$info" ]; then
    ident="\${info#*: }"; ident="\${ident%%:*}"
    if [ "$ident" != "$n@$p" ] || [[ "$info" != *" vlan protocol 802.1Q id $id "* ]]; then
      ip link del dev "$n" || return 1
      info=""
    fi
  fi
  if [ -z "$info" ]; then
    ip link add link "$p" name "$n" type vlan id "$id" || return 1
    remember "$n"
  fi
  if [ "$mtu" != - ]; then ip link set dev "$n" mtu "$mtu" || STATUS=1; fi
  ip link set dev "$n" up || STATUS=1
  return 0
}
if [ -f "$LINKS" ]; then
  while read -r n _ <&3; do [ -n "$n" ] && OURS="$OURS$n "; done 3< "$LINKS"
fi
if [ -f "$CONF" ]; then
  while read -r kind a _ <&3; do
    case "$kind" in bond|vlan) WANT="$WANT$a " ;; esac
  done 3< "$CONF"
fi
for pass in vlan bond; do
  for n in $OURS; do
    has "$WANT" "$n" && continue
    info="$(link_details "$n")"
    if [ -z "$info" ]; then forget "$n"; continue; fi
    if [[ "$info" == *" vlan protocol "* ]]; then
      if ip link del dev "$n"; then forget "$n"; else STATUS=1; fi
    elif [[ "$info" == *" bond mode "* ]]; then
      [ $pass = bond ] || continue
      released="$(link_members "$n")"
      if ip link del dev "$n"; then
        forget "$n"
        for m in $released; do ip link set dev "$m" up || STATUS=1; done
      else
        STATUS=1
      fi
    elif [ $pass = bond ]; then
      forget "$n"
    fi
  done
done
if [ -f "$LINKS" ] || [ "$OURS" != " " ]; then save_links; fi
if [ -f "$CONF" ]; then
  while read -r kind a b c d e f g h <&3; do
    if [ "$kind" = bond ]; then bond_apply "$a" "$b" "$c" "$d" "$e" "$f" "$g" "$h" || STATUS=1; fi
  done 3< "$CONF"
  while read -r kind a b c d <&3; do
    if [ "$kind" = vlan ]; then vlan_apply "$a" "$b" "$c" "$d" || STATUS=1; fi
  done 3< "$CONF"
  while read -r kind a b c d <&3; do
    case "$kind" in
      addr)
        has "$SKIP" "$a" && continue
        [ $ONLY_LINKS = 1 ] && ! has "$WANT" "$a" && continue
        ip addr replace "$b" dev "$a" || STATUS=1 ;;
      route)
        [ "$c" != "-" ] && has "$SKIP" "$c" && continue
        if [ $ONLY_LINKS = 1 ] && { [ "$c" = "-" ] || ! has "$WANT" "$c"; }; then continue; fi
        args=("$a")
        [ "$b" != "-" ] && args+=(via "$b")
        [ "$c" != "-" ] && args+=(dev "$c")
        [ "$d" != "-" ] && args+=(metric "$d")
        ip route replace "\${args[@]}" || STATUS=1 ;;
      forward)
        [ $ONLY_LINKS = 1 ] && continue
        if [ "$a" = ipv4 ]; then sysctl -qw net.ipv4.ip_forward=1 || STATUS=1; fi
        if [ "$a" = ipv6 ]; then sysctl -qw net.ipv6.conf.all.forwarding=1 || STATUS=1; fi ;;
      masq)
        if [ "$a" = ipv6 ]; then MATCH="ip6 saddr"; else MATCH="ip saddr"; fi
        NAT="$NAT    $MATCH $c oifname \\"$b\\" masquerade
" ;;
    esac
  done 3< "$CONF"
fi
if [ $ONLY_LINKS = 0 ] && command -v nft > /dev/null 2>&1; then
  if [ -n "$NAT" ]; then
    printf 'table inet ${NETWORK_MANAGER_NFT_NAT_TABLE} {}\\ndelete table inet ${NETWORK_MANAGER_NFT_NAT_TABLE}\\ntable inet ${NETWORK_MANAGER_NFT_NAT_TABLE} {\\n  chain postrouting {\\n    type nat hook postrouting priority 100; policy accept;\\n%s  }\\n}\\n' "$NAT" | nft -f - || STATUS=1
  else
    nft delete table inet ${NETWORK_MANAGER_NFT_NAT_TABLE} 2> /dev/null || true
  fi
fi
exit $STATUS
`;

export const NETWORK_APPLY_COMMAND = NETWORK_MANAGER_APPLY_BIN;
