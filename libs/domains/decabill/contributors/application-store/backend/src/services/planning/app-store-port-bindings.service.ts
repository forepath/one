import { isIP } from 'node:net';

import { PORT_CLAIMS, type PortClaimsApi, findPortClaim } from '@forepath/decabill/backend/util-contributor-host';
import { portRange, portsOverlap } from '@forepath/decabill/shared/util-app-store';
import { Inject, Injectable } from '@nestjs/common';

import { APP_STORE_MODULE_KEY } from '../../constants/application-store.constants';
import type { BindingsDraft } from '../../types/app-store-planning.types';
import { swarmPortModes } from '../../utils/app-store-bindings.utils';
import { addressKindAllowed } from '../../utils/app-store-host-options.utils';

/** Checks the ports of a request against the template, the server and everything else that uses ports there. */
@Injectable()
export class AppStorePortBindingsService {
  constructor(@Inject(PORT_CLAIMS) private readonly portClaims: PortClaimsApi) {}

  /** Ports the request publishes on the server. */
  async addPorts(draft: BindingsDraft): Promise<void> {
    const { manifest, request, service, swarm, current, role, others, host, bindings, issues } = draft;
    // In a swarm the Containers add-on checks the ports: they are taken on every server.
    const claims =
      manifest.ports.length > 0 && service && !swarm
        ? await this.portClaims.listClaimsOfOthers(APP_STORE_MODULE_KEY, service.item.id)
        : [];

    for (const port of manifest.ports) {
      const count = port.count ?? 1;
      const requested = request.ports?.[port.name] ?? current?.bindings.ports[port.name];
      const modes = swarm ? swarmPortModes(port.modes) : port.modes;
      const mode = requested?.mode ?? (swarm && !modes.includes(port.default) ? 'private' : port.default);

      if (!modes.includes(mode)) {
        issues.push({ key: `ports.${port.name}`, message: `mode ${mode} is not offered for this port` });
        continue;
      }

      if (mode === 'private') {
        bindings.ports[port.name] = { mode, hostPort: null, address: '', protocol: port.protocol, count };
        continue;
      }

      // A range keeps its numbers: the application announces them to the other side.
      const hostPort = count > 1 ? port.target : Number(requested?.hostPort ?? port.hostPort ?? port.target);

      if (!Number.isInteger(hostPort) || hostPort < 1 || hostPort > 65535) {
        issues.push({ key: `ports.${port.name}`, message: 'the host port must be between 1 and 65535' });
        continue;
      }

      const reserved = [22, 80, 443].find((entry) => entry >= hostPort && entry < hostPort + count);

      if (reserved !== undefined && role !== 'ingress') {
        issues.push({
          key: `ports.${port.name}`,
          message: `port ${reserved} is reserved (SSH and the shared ingress)`,
        });
        continue;
      }

      let address = '';

      if (mode === 'address') {
        address = String(requested?.address ?? '').trim();

        if (!isIP(address)) {
          issues.push({ key: `ports.${port.name}`, message: 'choose the address to publish on' });
          continue;
        }

        const unchanged =
          current?.bindings.ports[port.name]?.mode === 'address' &&
          current.bindings.ports[port.name]?.address === address;

        if (!unchanged) {
          const addresses = (await host()).addresses;
          const option = addresses?.find((entry) => entry.address === address);

          if (!addresses) {
            issues.push({
              key: `ports.${port.name}`,
              message: 'the addresses of the server could not be read (Network add-on); try again later',
            });
            continue;
          }

          if (!option) {
            issues.push({ key: `ports.${port.name}`, message: `${address} is not an address of the server` });
            continue;
          }

          if (!addressKindAllowed(option.kind, port.modes)) {
            issues.push({
              key: `ports.${port.name}`,
              message: `${address} is a public address; this port is not offered publicly`,
            });
            continue;
          }
        }
      }

      const binding = { mode, hostPort, address, protocol: port.protocol, count };
      const taken = others.find((other) =>
        Object.values(other.bindings.ports ?? {}).some((used) => portsOverlap(used, binding)),
      );

      if (taken) {
        issues.push({
          key: `ports.${port.name}`,
          message: `host port ${portRange(hostPort, count)} is used by ${taken.name}`,
        });
        continue;
      }

      const claim = findPortClaim(claims, {
        protocol: port.protocol,
        from: hostPort,
        to: hostPort + count - 1,
      });

      if (claim) {
        issues.push({
          key: `ports.${port.name}`,
          message: `host port ${portRange(hostPort, count)} is used by ${claim.label}`,
        });
        continue;
      }

      if (Object.values(bindings.ports).some((used) => portsOverlap(used, binding))) {
        issues.push({
          key: `ports.${port.name}`,
          message: `host port ${portRange(hostPort, count)} is chosen twice`,
        });
        continue;
      }

      bindings.ports[port.name] = binding;
    }
  }
}
