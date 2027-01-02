import { CONTAINER_RUNTIME, IsolationReasonCode } from '@agenstra/containers-api';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Docker = require('dockerode');
import { v4 as uuidv4 } from 'uuid';

import {
  ISOLATION_PROBE_LABEL,
  ISOLATION_PROBE_NAME_PREFIX,
  KVM_DEVICE_ERROR_PATTERN,
} from '../constants/isolation-probe.constants';
import type { IsolationProbeOptions, IsolationProbeResult } from '../types/isolation-probes.types';

import { ContainerImagesService } from './container-images.service';
import { WorkloadExecService } from './workload-exec.service';

@Injectable()
export class ProbeContainersService {
  private readonly logger = new Logger(ProbeContainersService.name);

  constructor(
    @Inject(CONTAINER_RUNTIME) private readonly docker: Docker,
    private readonly images: ContainerImagesService,
    private readonly workloads: WorkloadExecService,
  ) {}

  /**
   * Shared probe lifecycle: pulls the images outside of the timeout, creates the labelled probe volume, races the
   * probe body against the timeout and always removes probe containers / volumes (also after a timed-out body
   * finally settles, so containers it created late are removed as well).
   */
  async runProbeScaffold(
    images: string[],
    timeoutMs: number,
    body: (context: {
      volumeName: string;
      track: (container: Docker.Container) => void;
    }) => Promise<IsolationProbeResult>,
  ): Promise<IsolationProbeResult> {
    const probeId = uuidv4().slice(0, 12);
    const created: string[] = [];
    const volumeName = `${ISOLATION_PROBE_NAME_PREFIX}${probeId}`;
    let volumeCreated = false;
    let finished = false;
    let timer: NodeJS.Timeout | undefined;
    const cleanup = async (): Promise<void> => {
      for (const id of created.splice(0).reverse()) {
        await this.docker
          .getContainer(id)
          .remove({ force: true, v: true })
          .catch(() => undefined);
      }

      if (volumeCreated) {
        await this.docker
          .getVolume(volumeName)
          .remove({ force: true })
          .then(() => (volumeCreated = false))
          .catch(() => undefined);
      }
    };
    const track = (container: Docker.Container): void => {
      created.push(container.id as unknown as string);

      if (finished) {
        throw new Error('Isolation probe aborted');
      }
    };

    try {
      // Pulling a large worker image must not count against the probe timeout.
      for (const image of images) {
        await this.images.ensureImageExists(image);
      }
    } catch (error) {
      return this.probeFailure(IsolationReasonCode.PROBE_IMAGE_UNAVAILABLE, 'Probe image is not available', error);
    }

    const running = (async () => {
      await this.docker.createVolume({ Name: volumeName, Labels: { [ISOLATION_PROBE_LABEL]: '1' } });
      volumeCreated = true;

      return body({ volumeName, track });
    })();

    // A timed-out run keeps going until its current Docker call returns: clean up again afterwards.
    void running.catch(() => undefined).finally(() => (finished ? cleanup() : undefined));

    try {
      return await Promise.race([
        running,
        new Promise<IsolationProbeResult>((resolve) => {
          timer = setTimeout(
            () =>
              resolve({
                ok: false,
                reasonCode: IsolationReasonCode.PROBE_TIMEOUT,
                reason: `Probe did not finish within ${timeoutMs} ms`,
              }),
            timeoutMs,
          );
          timer.unref?.();
        }),
      ]);
    } catch (error) {
      return this.probeFailure(IsolationReasonCode.PROBE_START_FAILED, 'Runtime probe failed', error);
    } finally {
      finished = true;

      if (timer) {
        clearTimeout(timer);
      }

      await cleanup();
    }
  }

  async createProbeContainer(
    options: IsolationProbeOptions,
    name: string,
    hostConfig: Docker.HostConfig,
    runtime: string | null | undefined = options.runtime,
    cmd: string[] = [
      'echo agenstra-probe-stdout; echo agenstra-probe-stderr 1>&2; trap "exit 0" TERM INT; while :; do sleep 1; done',
    ],
  ): Promise<Docker.Container> {
    return this.docker.createContainer({
      Image: options.image,
      name,
      Labels: { [ISOLATION_PROBE_LABEL]: '1' },
      Entrypoint: ['/bin/sh', '-c'],
      Cmd: cmd,
      Tty: false,
      HostConfig: {
        AutoRemove: false,
        CapDrop: ['ALL'],
        SecurityOpt: ['no-new-privileges'],
        PidsLimit: 128,
        Memory: 256 * 1024 * 1024,
        LogConfig: { Type: 'json-file', Config: { 'max-size': '1m', 'max-file': '1' } },
        ...hostConfig,
        ...(runtime ? { Runtime: runtime } : {}),
      },
    });
  }

  /** File operations on the probe volume, exec exit codes, non-root exec and stdout/stderr logs. */
  async probeWorkerContract(container: Docker.Container): Promise<IsolationProbeResult> {
    const fileCheck = await this.execProbeCommand(
      container,
      'set -e; printf agenstra > /probe/probe.tmp; sync; mv /probe/probe.tmp /probe/probe.txt; test "$(cat /probe/probe.txt)" = agenstra; rm /probe/probe.txt',
    );

    if (fileCheck.exitCode !== 0) {
      return {
        ok: false,
        reasonCode: IsolationReasonCode.PROBE_FILESYSTEM_FAILED,
        reason: 'Volume file operations failed',
      };
    }

    const exitCodeCheck = await this.execProbeCommand(container, 'exit 7');
    const nonRootCheck = await this.execProbeCommand(container, 'id -u', '65534');

    if (exitCodeCheck.exitCode !== 7 || nonRootCheck.exitCode !== 0 || nonRootCheck.output.trim() !== '65534') {
      return {
        ok: false,
        reasonCode: IsolationReasonCode.PROBE_EXEC_FAILED,
        reason: 'Exec exit codes or non-root exec failed',
      };
    }

    const logs = await this.readProbeLogs(container);

    if (!logs.includes('agenstra-probe-stdout') || !logs.includes('agenstra-probe-stderr')) {
      return {
        ok: false,
        reasonCode: IsolationReasonCode.PROBE_LOGS_FAILED,
        reason: 'Container logs were not captured',
      };
    }

    return { ok: true };
  }

  async execProbeCommand(
    container: Docker.Container,
    script: string,
    user?: string,
  ): Promise<{ exitCode: number | null; output: string }> {
    const execInstance = await this.workloads.createExec(container, {
      Cmd: ['/bin/sh', '-c', script],
      AttachStdout: true,
      AttachStderr: true,
      Tty: true,
      ...(user ? { User: user } : {}),
    });
    const stream = (await execInstance.start({ hijack: true, stdin: false, Tty: true })) as NodeJS.ReadableStream;
    const chunks: Buffer[] = [];

    await new Promise<void>((resolve) => {
      stream.on('data', (chunk: Buffer | string) => {
        if (chunks.reduce((total, c) => total + c.length, 0) < 64 * 1024) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
      });
      stream.on('end', () => resolve());
      stream.on('error', () => resolve());
    });

    const info = await this.workloads.inspectExecUntilExited(execInstance);

    return { exitCode: info.ExitCode ?? null, output: Buffer.concat(chunks).toString('utf-8') };
  }

  async readProbeLogs(container: Docker.Container): Promise<string> {
    const raw = (await container.logs({ stdout: true, stderr: true, follow: false })) as unknown as Buffer | string;

    return (Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), 'utf-8')).toString('utf-8');
  }

  probeFailure(reasonCode: IsolationReasonCode, reason: string, error: unknown): IsolationProbeResult {
    const message = (error as { message?: string })?.message;

    this.logger.warn(`${reason}: ${message ?? 'unknown error'}`);

    // gVisor's KVM platform fails at sandbox creation when /dev/kvm cannot be opened; report that
    // distinctly (host without hardware virtualization) instead of a generic start failure.
    if (message && KVM_DEVICE_ERROR_PATTERN.test(message)) {
      return {
        ok: false,
        reasonCode: IsolationReasonCode.KVM_UNAVAILABLE,
        reason: 'The KVM device (/dev/kvm) is not available on this host',
      };
    }

    return { ok: false, reasonCode, reason };
  }

  /** Remove probe containers / volumes left behind by an interrupted manager process. */
  async removeStaleIsolationProbes(): Promise<number> {
    let removed = 0;
    const containers = await this.docker.listContainers({ all: true, filters: { label: [ISOLATION_PROBE_LABEL] } });

    for (const summary of containers) {
      await this.docker
        .getContainer(summary.Id)
        .remove({ force: true, v: true })
        .then(() => (removed += 1))
        .catch(() => undefined);
    }

    const volumes = await this.docker.listVolumes({ filters: { label: [ISOLATION_PROBE_LABEL] } }).catch(() => null);

    for (const volume of volumes?.Volumes ?? []) {
      await this.docker
        .getVolume(volume.Name)
        .remove({ force: true })
        .catch(() => undefined);
    }

    return removed;
  }
}
