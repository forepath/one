import { IsolationReasonCode } from '@agenstra/containers-api';
import { Inject, Injectable } from '@nestjs/common';
import type Docker = require('dockerode');

import { CONTAINERS_SETTINGS } from '../constants/containers.settings';
import { PROBE_LOOPBACK_PORT } from '../constants/isolation-probe.constants';
import type { ContainersSettings } from '../types/containers-settings.types';
import type { IsolationProbeOptions, IsolationProbeResult } from '../types/isolation-probes.types';

import { ProbeContainersService } from './probe-containers.service';

@Injectable()
export class RuntimeProbeService {
  constructor(
    @Inject(CONTAINERS_SETTINGS.token) private readonly settings: ContainersSettings,
    private readonly probes: ProbeContainersService,
  ) {}

  /**
   * Exercise a Docker runtime with the worker image contract: start, runtime identity, non-root and
   * root exec with exit codes, file create / fsync / rename / readback on a volume, stdout/stderr
   * logs, SIGTERM stop and removal. Optionally joins a runc-owned network namespace the way agents
   * join their egress guard. Probe containers are always removed, also on failure or timeout.
   */
  async runIsolationProbe(options: IsolationProbeOptions): Promise<IsolationProbeResult> {
    return this.probes.runProbeScaffold([options.image], options.timeoutMs, async ({ volumeName, track }) => {
      let container: Docker.Container;

      try {
        container = await this.probes.createProbeContainer(options, `${volumeName}-main`, {
          Binds: [`${volumeName}:/probe`],
        });
        track(container);
        await container.start();
      } catch (error) {
        return this.probes.probeFailure(
          IsolationReasonCode.PROBE_START_FAILED,
          'Probe container failed to start',
          error,
        );
      }

      const inspect = await container.inspect();
      const actualRuntime = (inspect.HostConfig as { Runtime?: string } | undefined)?.Runtime || 'runc';
      const expectedRuntime = options.expectedRuntime ?? options.runtime ?? 'runc';

      if (actualRuntime !== expectedRuntime || inspect.State?.Running !== true) {
        return {
          ok: false,
          reasonCode: IsolationReasonCode.PROBE_RUNTIME_MISMATCH,
          reason: `Probe container runs on '${actualRuntime}' instead of '${expectedRuntime}'`,
        };
      }

      const contract = await this.probes.probeWorkerContract(container);

      if (!contract.ok) {
        return contract;
      }

      const kernel = await this.probes.execProbeCommand(container, 'dmesg 2>/dev/null | head -n 5 || true');

      await container.stop({ t: 5 });

      if (options.sharedNetworkNamespace) {
        const namespaceResult = await this.probeSharedNetworkNamespace(options, volumeName, track);

        if (!namespaceResult.ok) {
          return namespaceResult;
        }
      }

      return { ok: true, gvisorKernelDetected: /gvisor/i.test(kernel.output) };
    });
  }

  /**
   * Agents behind an egress guard join the guard's network namespace and reach its proxy on the
   * namespace's loopback. Verify the shared-namespace sandbox runtime can do exactly that: the owner
   * (Docker's default runtime, like the guard) serves on 127.0.0.1 and keeps its interface address
   * while the sandboxed member runs (gVisor's Netstack would take the interfaces over instead).
   */
  private async probeSharedNetworkNamespace(
    options: IsolationProbeOptions,
    volumeName: string,
    track: (container: Docker.Container) => void,
  ): Promise<IsolationProbeResult> {
    const sharedRuntime = options.sharedNetworkNamespaceRuntime ?? options.runtime;

    try {
      // Like the guard, the owner joins the agent network when one is configured.
      const ownerNetwork = this.settings.network;
      const owner = await this.probes.createProbeContainer(
        options,
        `${volumeName}-netns-owner`,
        ownerNetwork ? { NetworkMode: ownerNetwork } : {},
        null,
        [
          'mkdir -p /tmp/agenstra-probe && echo agenstra-netns-ok > /tmp/agenstra-probe/index.html && ' +
            `exec python3 -m http.server ${PROBE_LOOPBACK_PORT} --bind 127.0.0.1 --directory /tmp/agenstra-probe`,
        ],
      );

      track(owner);
      await owner.start();

      const member = await this.probes.createProbeContainer(
        options,
        `${volumeName}-netns-member`,
        { NetworkMode: `container:${owner.id as unknown as string}` },
        sharedRuntime,
      );

      track(member);
      await member.start();

      // Workers attached directly to the agent network resolve names via Docker's embedded DNS.
      if (ownerNetwork) {
        const networkMember = await this.probes.createProbeContainer(
          options,
          `${volumeName}-net-member`,
          { NetworkMode: ownerNetwork },
          sharedRuntime,
        );

        track(networkMember);
        await networkMember.start();

        const resolved = await this.probes.execProbeCommand(
          networkMember,
          `python3 -c "import socket; socket.gethostbyname('${volumeName}-netns-owner')"`,
        );

        if (resolved.exitCode !== 0) {
          return {
            ok: false,
            reasonCode: IsolationReasonCode.SHARED_NETNS_FAILED,
            reason: `Sandboxed workers cannot resolve names on the agent network '${ownerNetwork}'`,
          };
        }

        await networkMember.stop({ t: 5 });
      }

      const fetchScript =
        'for i in 1 2 3 4 5 6 7 8 9 10; do ' +
        `python3 -c "import urllib.request,sys; sys.stdout.write(urllib.request.urlopen('http://127.0.0.1:${PROBE_LOOPBACK_PORT}/', timeout=3).read().decode())" ` +
        '2>/dev/null && exit 0; sleep 1; done; exit 1';
      const fetched = await this.probes.execProbeCommand(member, fetchScript);
      // The owner must keep a non-loopback interface (Netstack would take it over).
      const ownerRoutes = await this.probes.execProbeCommand(
        owner,
        'awk \'NR>1 && $1!="lo"\' /proc/net/route | grep -q .',
      );

      if (fetched.exitCode !== 0 || !fetched.output.includes('agenstra-netns-ok') || ownerRoutes.exitCode !== 0) {
        return {
          ok: false,
          reasonCode: IsolationReasonCode.SHARED_NETNS_FAILED,
          reason: 'Sandboxed workers cannot use the egress guard network namespace (loopback proxy or interfaces)',
        };
      }

      await member.stop({ t: 5 });
      await owner.stop({ t: 5 });

      return { ok: true };
    } catch (error) {
      return this.probes.probeFailure(
        IsolationReasonCode.SHARED_NETNS_FAILED,
        'Runtime could not join a shared network namespace',
        error,
      );
    }
  }
}
