import {
  SWARM_DATA_PORT,
  SWARM_GOSSIP_PORT,
  SWARM_MANAGEMENT_PORT,
  type SwarmNodeReason,
} from '../../constants/container-swarm.constants';
import type { SwarmProbe } from '../../types/swarm-state.types';
import { parseNdjson } from '../docker/docker-output.utils';
import { record, text } from '../json.utils';

import { ipv4Overlap } from './swarm-addresses.utils';
import { swarmSections } from './swarm-sections.utils';

export function parseSwarmProbe(raw: string): SwarmProbe {
  const sections = swarmSections(raw);
  const info = parseNdjson(sections['info'])[0] ?? {};
  const swarm = record(info['Swarm']);
  const localState = text(swarm['LocalNodeState']) || 'inactive';
  const [marker, markerNodeId] = (sections['marker'] ?? '').trim().split(/\s+/);
  const busy = new Set<number>();

  for (const line of (sections['ports'] ?? '').split('\n')) {
    const [protocol, local] = line.trim().split(/\s+/);
    const port = Number(local?.slice(local.lastIndexOf(':') + 1));

    if (
      port === SWARM_GOSSIP_PORT ||
      (protocol === 'tcp' ? port === SWARM_MANAGEMENT_PORT : port === SWARM_DATA_PORT)
    ) {
      busy.add(port);
    }
  }

  return {
    localState,
    nodeId: text(swarm['NodeID']) || null,
    nodeAddress: text(swarm['NodeAddr']) || null,
    clusterId: text(record(swarm['Cluster'])['ID']) || null,
    isManager: swarm['ControlAvailable'] === true,
    marker: marker || null,
    markerNodeId: markerNodeId || null,
    firewallBackend: text(record(info['FirewallBackend'])['Driver']) || null,
    liveRestore: info['LiveRestoreEnabled'] === true,
    cidrs: [
      ...new Set([
        ...(sections['routes'] ?? '').split('\n').map((line) => line.trim()),
        // Networks of a swarm come from its own address pool.
        ...(sections['networks'] ?? '')
          .split('\n')
          .filter((line) => !line.startsWith('swarm '))
          .flatMap((line) => line.trim().split(/\s+/).slice(1)),
      ]),
    ].filter((entry) => /^\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?$/.test(entry)),
    busyPorts: localState === 'inactive' ? [...busy].sort((a, b) => a - b) : [],
  };
}

/** Whether the host is still in the swarm Decabill put it into (any of them without `swarmId`). */
export function isOwnSwarm(probe: SwarmProbe, swarmId?: string): boolean {
  return (
    probe.localState !== 'inactive' &&
    !!probe.marker &&
    (!swarmId || probe.marker === swarmId) &&
    (!probe.markerNodeId || !probe.nodeId || probe.markerNodeId === probe.nodeId)
  );
}

/** Why a host cannot join (null: it can). */
export function probeProblem(
  probe: SwarmProbe,
  pool: string | null,
): { reason: SwarmNodeReason; error?: string } | null {
  if (probe.localState !== 'inactive') return { reason: 'foreign_swarm' };

  // https://docs.docker.com/engine/network/firewall-nftables/: no overlay networks with the nftables backend.
  if (probe.firewallBackend?.startsWith('nftables')) return { reason: 'nftables_backend' };

  if (probe.liveRestore) return { reason: 'live_restore' };

  if (probe.busyPorts.length > 0) return { reason: 'ports_in_use', error: probe.busyPorts.join(', ') };

  const clash = pool ? probe.cidrs.find((entry) => ipv4Overlap(entry, pool)) : undefined;

  return clash ? { reason: 'address_conflict', error: clash } : null;
}
