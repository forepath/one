import type { EnablePortOption } from '../types/network-manager-tab.types';
import type { NetworkListeningPort, NetworkManagerOverview } from '../types/network-manager.types';

/** Ports offered by "Enable firewall": protected ports (locked) plus every port listening on a public address. */
export function buildEnablePortOptions(
  overview: Pick<NetworkManagerOverview, 'protectedPorts' | 'listeningPorts'>,
): EnablePortOption[] {
  const options = new Map<string, EnablePortOption>();

  for (const port of overview.protectedPorts) {
    options.set(`tcp/${port}`, { port, protocol: 'tcp', process: null, locked: true, checked: true });
  }

  for (const listening of overview.listeningPorts.filter((candidate: NetworkListeningPort) => candidate.public)) {
    const key = `${listening.protocol}/${listening.port}`;
    const existing = options.get(key);

    if (existing) {
      existing.process ??= listening.process;
      continue;
    }

    options.set(key, {
      port: listening.port,
      protocol: listening.protocol,
      process: listening.process,
      locked: false,
      checked: true,
    });
  }

  return [...options.values()].sort((a, b) => a.port - b.port || a.protocol.localeCompare(b.protocol));
}
