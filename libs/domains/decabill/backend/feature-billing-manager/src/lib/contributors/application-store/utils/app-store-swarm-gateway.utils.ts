import {
  APP_STORE_LIMITS,
  OWNER_REF_LABEL,
  parseYamlDocument,
  WEB_GATEWAY_LABEL,
  webGatewayLabel,
} from '@forepath/decabill/shared/util-app-store';

import { shellQuote } from '../../container-manager/utils/container-manager-compose.utils';

const INSTALLATION_ID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Image of the shared ingress: the gateway beside it is the same Traefik. */
export function ingressImage(composeYaml: string | null): string | null {
  if (!composeYaml) return null;

  const compose = parseYamlDocument(composeYaml, 'compose.yaml', APP_STORE_LIMITS.composeBytes) as {
    services?: Record<string, { image?: unknown } | null>;
  } | null;
  const image = Object.values(compose?.services ?? {})[0]?.image;

  return typeof image === 'string' && image ? image : null;
}

/**
 * State of the gateways of a swarm on a server, one line each: installation and state (`running`, `exited`, ...). One
 * that does not run is started: Docker gives up on a container with an overlay network when no manager answers, for
 * example after a restart of every server.
 */
export function gatewayStatesScript(swarmId: string): string {
  const label = `label=${WEB_GATEWAY_LABEL}=${webGatewayLabel(swarmId)}`;

  return [
    `L=$(docker ps -aq --no-trunc --filter ${shellQuote(label)}) || exit 1`,
    '[ -n "$L" ] || exit 0',
    'W=',
    'for I in $L; do',
    `  S=$(docker inspect --format '{{.State.Status}}' "$I" 2>/dev/null) || continue`,
    '  case "$S" in running|restarting) ;; *) docker start "$I" >/dev/null 2>&1; W=1;; esac',
    'done',
    '[ -z "$W" ] || sleep 2',
    'for I in $L; do',
    `  docker inspect --format ${shellQuote(`{{index .Config.Labels "${OWNER_REF_LABEL}"}}|{{.State.Status}}|{{json .State.Error}}`)} "$I" 2>/dev/null`,
    'done',
    'exit 0',
  ].join('\n');
}

/** By installation. */
export function parseGatewayStates(output: string): Map<string, string> {
  const states = new Map<string, string>();

  for (const line of output.split('\n')) {
    const [id = '', state = '', ...error] = line.trim().split('|');

    if (!INSTALLATION_ID_PATTERN.test(id) || !state) continue;

    const reason = error.join('|').replace(/^"|"$/g, '');

    states.set(id, state !== 'running' && reason ? `${state}: ${reason.slice(0, 300)}` : state);
  }

  return states;
}
