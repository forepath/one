/** Listening TCP / UDP ports of the host (`ss`), one `proto port` per line. */
export const LISTENING_PORTS_SCRIPT = [
  "if command -v ss >/dev/null 2>&1; then ss -Htlnu 2>/dev/null | awk '{print $1, $5}'; fi",
].join('\n');

/** Addresses of the host's interfaces. */
export const HOST_ADDRESSES_SCRIPT = `ip -o addr show 2>/dev/null | awk '{print $4}' | cut -d/ -f1`;

/** Docker and the compose plugin are there. */
export const COMPOSE_AVAILABLE_SCRIPT = 'docker info >/dev/null 2>&1 && docker compose version >/dev/null 2>&1';
