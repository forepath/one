/** Starts the values in the output of the script. */
export const ALERT_HOST_METRICS_MARKER = 'DECABILL_HOST_METRICS';

/** Reads counters of the kernel only (no tools to install, nothing is written). Values as `key=value` lines. */
export const ALERT_HOST_METRICS_SCRIPT = `#!/bin/sh
export LC_ALL=C PATH="$PATH:/usr/sbin:/usr/bin:/sbin:/bin"
cpu() { awk '/^cpu /{t=0; for (i=2; i<=9; i++) t+=$i; print t, $5+$6}' /proc/stat; }
a=$(cpu); sleep 2; b=$(cpu)
echo ${ALERT_HOST_METRICS_MARKER}
echo "$b" | awk '{printf "cpu_ticks=%.0f\\n", $1; printf "cpu_idle_ticks=%.0f\\n", $2}'
echo "$a $b" | awk '{d=$3-$1; if (d>0) printf "cpu=%.2f\\n", (1-($4-$2)/d)*100}'
awk '{print "load1=" $1; print "load5=" $2; print "load15=" $3}' /proc/loadavg
awk '/^MemTotal:/{t=$2} /^MemAvailable:/{a=$2} END{if (t>0) {printf "memory_total=%.0f\\n", t*1024; printf "memory_used=%.0f\\n", (t-a)*1024}}' /proc/meminfo
df -Pk / | awk 'NR==2{printf "disk_used=%.0f\\n", $3*1024; printf "disk_total=%.0f\\n", ($3+$4)*1024}'
dev=$(awk '$2=="00000000" && $8=="00000000"{print $1; exit}' /proc/net/route)
[ -n "$dev" ] || dev=$(awk '$1=="00000000000000000000000000000000" && $2=="00" && $10!="lo"{print $10; exit}' /proc/net/ipv6_route 2>/dev/null)
if [ -n "$dev" ]; then
  tr ':' ' ' < /proc/net/dev | awk -v d="$dev" '$1==d{printf "network_rx=%.0f\\n", $2; printf "network_tx=%.0f\\n", $10}'
fi
awk '{printf "uptime=%.0f\\n", $1}' /proc/uptime
`;
