import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import type { EgressGuardContainer } from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';
import type Docker = require('dockerode');

import { ContainerImagesService } from './container-images.service';

@Injectable()
export class EgressGuardContainersService {
  constructor(
    @Inject(CONTAINER_RUNTIME) private readonly docker: Docker,
    private readonly images: ContainerImagesService,
  ) {}

  /**
   * Create and start an egress guard sidecar. The guard owns the agent's network namespace, so it is
   * attached to the agent network (or publishes the agent's ports on loopback when no network is set).
   * Only the guard receives CAP_NET_ADMIN; every other capability is dropped except those Squid /
   * dnsmasq need to drop privileges. IPv6 is disabled in the namespace (IPv4 is fully filtered).
   */
  async createEgressGuardContainer(options: EgressGuardContainer): Promise<string> {
    const { name, image, labels, network, publishPorts = [], memoryBytes } = options;

    await this.images.ensureImageExists(image);

    const exposedPorts: Record<string, Record<string, never>> = {};
    const portBindings: Record<string, Array<{ HostPort?: string; HostIp?: string }>> = {};

    if (!network) {
      for (const port of publishPorts) {
        exposedPorts[`${port}/tcp`] = {};
        portBindings[`${port}/tcp`] = [{ HostIp: '127.0.0.1' }];
      }
    }

    const container = await this.docker.createContainer({
      name,
      Image: image,
      Tty: true,
      Labels: labels,
      ExposedPorts: Object.keys(exposedPorts).length ? exposedPorts : undefined,
      HostConfig: {
        NetworkMode: network || undefined,
        PortBindings: Object.keys(portBindings).length ? portBindings : undefined,
        RestartPolicy: { Name: 'unless-stopped' },
        CapDrop: ['ALL'],
        // NET_RAW: iptables talks to the ipset subsystem (Git SSH sets) through a raw socket. The agent
        // sharing this namespace keeps NET_RAW dropped (capabilities are per process).
        CapAdd: [
          'NET_ADMIN',
          'NET_RAW',
          'NET_BIND_SERVICE',
          'SETUID',
          'SETGID',
          'CHOWN',
          'DAC_OVERRIDE',
          'FOWNER',
          'KILL',
        ],
        SecurityOpt: ['no-new-privileges'],
        Sysctls: {
          'net.ipv6.conf.all.disable_ipv6': '1',
          'net.ipv6.conf.default.disable_ipv6': '1',
        },
        LogConfig: { Type: 'json-file', Config: { 'max-size': '10m', 'max-file': '2' } },
        ...(memoryBytes ? { Memory: memoryBytes } : {}),
        PidsLimit: 256,
      },
    });

    try {
      await container.start();
    } catch (error) {
      await container.remove({ force: true }).catch(() => undefined);

      throw error;
    }

    return container.id as unknown as string;
  }
}
