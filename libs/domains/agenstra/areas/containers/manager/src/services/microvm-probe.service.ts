import { CONTAINER_RUNTIME, IsolationReasonCode } from '@agenstra/containers-api';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type Docker = require('dockerode');
import { v4 as uuidv4 } from 'uuid';

import { CONTAINERS_SETTINGS } from '../constants/containers.settings';
import {
  ISOLATION_PROBE_LABEL,
  ISOLATION_PROBE_NAME_PREFIX,
  PROBE_LOOPBACK_PORT,
} from '../constants/isolation-probe.constants';
import { MICROVM_GUEST_ROOT, MICROVM_KVM_DEVICE } from '../constants/microvm.constants';
import type { ContainersSettings } from '../types/containers-settings.types';
import type { IsolationProbeResult } from '../types/isolation-probes.types';
import { readStreamWithLimit } from '../utils/archive-stream.utils';
import { microvmHostConfig } from '../utils/container-hardening.utils';
import { extractFirstFileFromTar } from '../utils/flat-tar.utils';

import { ContainerImagesService } from './container-images.service';
import { ProbeContainersService } from './probe-containers.service';

@Injectable()
export class MicrovmProbeService {
  constructor(
    @Inject(CONTAINER_RUNTIME) private readonly docker: Docker,
    @Inject(CONTAINERS_SETTINGS.token) private readonly settings: ContainersSettings,
    private readonly images: ContainerImagesService,
    private readonly probes: ProbeContainersService,
  ) {}

  /**
   * Boot a probe microVM of the microVM worker image and exercise the worker contract inside the guest (through
   * the exec bridge): file operations on a volume plus their coherence with Docker's archive API, root and
   * non-root exec with exit codes, stdout/stderr logs. The launcher joins a runc-owned network namespace the way
   * agents join their egress guard: the guest must reach the owner's loopback service through the loopback relay,
   * resolve names through Docker's embedded DNS (agent network) and the owner must keep its interface.
   */
  async runMicrovmProbe(options: {
    image: string;
    ownerImage: string;
    timeoutMs: number;
  }): Promise<IsolationProbeResult> {
    // Cheap pre-check with the (already pulled) probe image: hosts without /dev/kvm never pull the microVM image.
    const kvm = await this.probeKvmDevice(options.ownerImage);

    if (!kvm.ok) {
      return kvm;
    }

    try {
      await this.images.ensureImageExists(options.image);
      await this.images.assertMicrovmImage(options.image);
    } catch (error) {
      if (error instanceof BadRequestException) {
        return { ok: false, reasonCode: IsolationReasonCode.MICROVM_IMAGE_UNSUPPORTED, reason: error.message };
      }

      return this.probes.probeFailure(
        IsolationReasonCode.PROBE_IMAGE_UNAVAILABLE,
        'MicroVM image is not available',
        error,
      );
    }

    return this.probes.runProbeScaffold([options.ownerImage], options.timeoutMs, async ({ volumeName, track }) => {
      const ownerNetwork = this.settings.network;
      const ownerName = `${volumeName}-netns-owner`;
      const owner = await this.probes.createProbeContainer(
        { runtime: undefined, image: options.ownerImage, timeoutMs: options.timeoutMs },
        ownerName,
        ownerNetwork ? { NetworkMode: ownerNetwork } : {},
        null,
        [
          'mkdir -p /tmp/agenstra-probe && echo agenstra-netns-ok > /tmp/agenstra-probe/index.html && ' +
            `exec python3 -m http.server ${PROBE_LOOPBACK_PORT} --bind 127.0.0.1 --directory /tmp/agenstra-probe`,
        ],
      );

      track(owner);
      await owner.start();

      let vm: Docker.Container;

      try {
        vm = await this.docker.createContainer({
          Image: options.image,
          name: `${volumeName}-microvm`,
          Labels: { [ISOLATION_PROBE_LABEL]: '1' },
          Env: [
            'AGENSTRA_MICROVM_ENTRYPOINT=/bin/sh',
            `AGENSTRA_MICROVM_LOOPBACK_PORTS=${PROBE_LOOPBACK_PORT}`,
            'AGENSTRA_MICROVM_FORWARD_PORTS=',
            'AGENSTRA_MICROVM_MEMORY_MB=512',
            'AGENSTRA_MICROVM_VCPUS=1',
          ],
          Cmd: [
            '-c',
            'echo agenstra-probe-stdout; echo agenstra-probe-stderr 1>&2; trap "exit 0" TERM INT; while :; do sleep 1; done',
          ],
          Tty: false,
          HostConfig: {
            AutoRemove: false,
            NetworkMode: `container:${owner.id as unknown as string}`,
            Binds: [`${volumeName}:${MICROVM_GUEST_ROOT}/probe`],
            Memory: 1024 * 1024 * 1024,
            PidsLimit: 1024,
            LogConfig: { Type: 'json-file', Config: { 'max-size': '1m', 'max-file': '1' } },
            ...microvmHostConfig(),
          },
        });
        track(vm);
        await vm.start();
      } catch (error) {
        return this.probes.probeFailure(IsolationReasonCode.PROBE_START_FAILED, 'Probe microVM failed to start', error);
      }

      // The first exec waits until the guest agent is up (or the launcher gave up).
      const booted = await this.probes.execProbeCommand(vm, 'true');

      if (booted.exitCode !== 0) {
        const logs = await this.probes.readProbeLogs(vm).catch(() => '');

        if (/E_KVM_UNAVAILABLE/.test(logs)) {
          return {
            ok: false,
            reasonCode: IsolationReasonCode.KVM_UNAVAILABLE,
            reason: 'The KVM device (/dev/kvm) is not available on this host',
          };
        }

        return {
          ok: false,
          reasonCode: IsolationReasonCode.MICROVM_BOOT_FAILED,
          reason: `The probe microVM did not boot: ${logs.trim().split('\n').slice(-3).join(' | ').slice(0, 500)}`,
        };
      }

      const contract = await this.probes.probeWorkerContract(vm);

      if (!contract.ok) {
        return contract;
      }

      // Files the guest writes are the files Docker's archive API (environment file, docker cp) sees.
      await this.probes.execProbeCommand(vm, 'printf agenstra-coherent > /probe/coherence.txt && sync');

      const archived = await vm
        .getArchive({ path: `${MICROVM_GUEST_ROOT}/probe/coherence.txt` })
        .then((stream) => readStreamWithLimit(stream, 64 * 1024))
        .then((archive) => extractFirstFileFromTar(archive).toString('utf-8'))
        .catch(() => '');

      if (archived !== 'agenstra-coherent') {
        return {
          ok: false,
          reasonCode: IsolationReasonCode.PROBE_FILESYSTEM_FAILED,
          reason: 'Guest writes are not visible to the Docker archive API',
        };
      }

      const fetchScript =
        'for i in 1 2 3 4 5 6 7 8 9 10; do ' +
        `python3 -c "import urllib.request,sys; sys.stdout.write(urllib.request.urlopen('http://127.0.0.1:${PROBE_LOOPBACK_PORT}/', timeout=3).read().decode())" ` +
        '2>/dev/null && exit 0; sleep 1; done; exit 1';
      const fetched = await this.probes.execProbeCommand(vm, fetchScript);
      const ownerRoutes = await this.probes.execProbeCommand(
        owner,
        'awk \'NR>1 && $1!="lo"\' /proc/net/route | grep -q .',
      );

      if (fetched.exitCode !== 0 || !fetched.output.includes('agenstra-netns-ok') || ownerRoutes.exitCode !== 0) {
        return {
          ok: false,
          reasonCode: IsolationReasonCode.SHARED_NETNS_FAILED,
          reason: 'MicroVM workers cannot use the egress guard network namespace (loopback proxy or interfaces)',
        };
      }

      if (ownerNetwork) {
        const resolved = await this.probes.execProbeCommand(
          vm,
          `python3 -c "import socket; socket.gethostbyname('${ownerName}')"`,
        );

        if (resolved.exitCode !== 0) {
          return {
            ok: false,
            reasonCode: IsolationReasonCode.SHARED_NETNS_FAILED,
            reason: `MicroVM workers cannot resolve names on the agent network '${ownerNetwork}'`,
          };
        }
      }

      await vm.stop({ t: 10 });
      await owner.stop({ t: 5 });

      return { ok: true };
    });
  }

  /** Whether Docker can hand `/dev/kvm` to a container (and the device answers), without pulling anything new. */
  private async probeKvmDevice(image: string): Promise<IsolationProbeResult> {
    let container: Docker.Container | undefined;

    try {
      await this.images.ensureImageExists(image);
      container = await this.docker.createContainer({
        Image: image,
        name: `${ISOLATION_PROBE_NAME_PREFIX}${uuidv4().slice(0, 12)}-kvm`,
        Labels: { [ISOLATION_PROBE_LABEL]: '1' },
        Entrypoint: ['/bin/sh', '-c'],
        Cmd: ['test -c /dev/kvm'],
        HostConfig: {
          AutoRemove: false,
          NetworkMode: 'none',
          CapDrop: ['ALL'],
          SecurityOpt: ['no-new-privileges'],
          Devices: [{ PathOnHost: MICROVM_KVM_DEVICE, PathInContainer: MICROVM_KVM_DEVICE, CgroupPermissions: 'rwm' }],
        },
      });
      await container.start();

      const result = (await container.wait()) as { StatusCode?: number };

      return result.StatusCode === 0
        ? { ok: true }
        : {
            ok: false,
            reasonCode: IsolationReasonCode.KVM_UNAVAILABLE,
            reason: 'The KVM device (/dev/kvm) is not available on this host',
          };
    } catch (error) {
      return this.probes.probeFailure(IsolationReasonCode.PROBE_START_FAILED, 'KVM device check failed', error);
    } finally {
      await container?.remove({ force: true }).catch(() => undefined);
    }
  }
}
