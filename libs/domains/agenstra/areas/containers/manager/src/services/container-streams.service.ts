import { PassThrough } from 'stream';

import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import type { ContainerOutputOptions } from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type Docker = require('dockerode');

import { describeCommandForLog, parseShellCommand } from '../utils/shell-command.utils';

import { ContainerEnvironmentService } from './container-environment.service';
import { WorkloadExecService } from './workload-exec.service';

@Injectable()
export class ContainerStreamsService {
  private readonly logger = new Logger(ContainerStreamsService.name);

  constructor(
    @Inject(CONTAINER_RUNTIME) private readonly docker: Docker,
    private readonly workloads: WorkloadExecService,
    private readonly environment: ContainerEnvironmentService,
  ) {}

  /**
   * Start a long-lived exec that streams demultiplexed stdout/stderr lines until stopped.
   * Used for inotifywait and similar watchers. Does not wait for process exit.
   */
  async startStreamingExec(
    containerId: string,
    command: string[],
    onLine: (line: string) => void,
  ): Promise<{ stop: () => Promise<void> }> {
    const container = this.docker.getContainer(containerId);

    try {
      await container.inspect();
    } catch (error: unknown) {
      const dockerError = error as { statusCode?: number };

      if (dockerError.statusCode === 404) {
        throw new NotFoundException(`Container with ID '${containerId}' not found`);
      }

      throw error;
    }

    const execInstance = await this.workloads.createExec(container, {
      ...(await this.environment.getExecEnvironmentOptions(containerId, 'agenstra')),
      Cmd: command,
      AttachStdin: false,
      AttachStdout: true,
      AttachStderr: true,
      Tty: false,
      User: 'agenstra',
    });
    const stream = (await execInstance.start({
      hijack: true,
      stdin: false,
    })) as NodeJS.ReadableStream;
    let frameBuffer = Buffer.alloc(0);
    let lineLeftover = '';
    let stopped = false;
    const onData = (chunk: Buffer): void => {
      if (stopped) {
        return;
      }

      frameBuffer = Buffer.concat([frameBuffer, chunk]);
      let offset = 0;
      let demuxed = '';

      while (offset + 5 <= frameBuffer.length) {
        const streamType = frameBuffer[offset];
        const dataLength = frameBuffer.readUInt32BE(offset + 1);
        const dataStart = offset + 5;
        const dataEnd = dataStart + dataLength;

        if (dataEnd > frameBuffer.length) {
          break;
        }

        if (streamType === 1 || streamType === 2) {
          demuxed += frameBuffer.subarray(dataStart, dataEnd).toString('utf-8');
        }

        offset = dataEnd;
      }

      frameBuffer = frameBuffer.subarray(offset);

      if (!demuxed) {
        return;
      }

      const combined = lineLeftover + demuxed;
      const parts = combined.split(/\r?\n/);

      lineLeftover = parts.pop() ?? '';

      for (const part of parts) {
        const line = part.trim();

        if (line) {
          onLine(line);
        }
      }
    };

    stream.on('data', onData);

    return {
      stop: async () => {
        stopped = true;

        try {
          (stream as { destroy?: () => void }).destroy?.();
        } catch {
          // ignore
        }
      },
    };
  }

  /**
   * Execute a command in a container and stream demuxed stdout/stderr chunks as they arrive.
   *
   * Intended for provider-level streaming (e.g. JSONL agent outputs). This uses dockerode's
   * `demuxStream` to avoid multiplexing artifacts.
   */
  async *execCommandStream(
    containerId: string,
    command: string,
    input?: string | string[],
  ): AsyncIterable<{ stream: 'stdout' | 'stderr'; chunk: string }> {
    this.logger.debug(`Streaming command from container ${containerId}: ${describeCommandForLog(command)}`);

    const container = this.docker.getContainer(containerId);

    // Check if container exists
    try {
      await container.inspect();
    } catch (error: unknown) {
      const dockerError = error as { statusCode?: number };

      if (dockerError.statusCode === 404) {
        throw new NotFoundException(`Container with ID '${containerId}' not found`);
      }

      throw error;
    }

    const commandParts = parseShellCommand(command.trim());
    const executable = commandParts[0];
    const args = commandParts.slice(1);
    const execInstance = await this.workloads.createExec(container, {
      ...(await this.environment.getExecEnvironmentOptions(containerId, 'agenstra')),
      Cmd: [executable, ...args],
      AttachStdin: true,
      AttachStdout: true,
      AttachStderr: true,
      Tty: false,
      User: 'agenstra',
    });
    const stream = (await execInstance.start({
      hijack: true,
      stdin: true,
    })) as NodeJS.ReadWriteStream;
    const stdoutStream = new PassThrough();
    const stderrStream = new PassThrough();

    container.modem.demuxStream(stream, stdoutStream, stderrStream);

    type QueueItem = { stream: 'stdout' | 'stderr'; chunk: string };
    const queue: QueueItem[] = [];
    let done = false;
    let error: unknown | null = null;
    const notify = ((): { wait: () => Promise<void>; signal: () => void } => {
      let resolve: (() => void) | null = null;
      const wait = (): Promise<void> =>
        new Promise<void>((r) => {
          resolve = r;
        });
      const signal = (): void => {
        resolve?.();
        resolve = null;
      };

      return { wait, signal };
    })();
    const onData =
      (which: 'stdout' | 'stderr') =>
      (chunk: Buffer): void => {
        queue.push({ stream: which, chunk: chunk.toString('utf-8') });
        notify.signal();
      };
    const onError = (err: unknown): void => {
      error = err;
      done = true;
      notify.signal();
    };
    const tryFinish = (): void => {
      if (stdoutStream.readableEnded && stderrStream.readableEnded) {
        done = true;
        notify.signal();
      }
    };

    stdoutStream.on('data', onData('stdout'));
    stderrStream.on('data', onData('stderr'));
    stdoutStream.on('error', onError);
    stderrStream.on('error', onError);
    stdoutStream.on('end', tryFinish);
    stderrStream.on('end', tryFinish);
    stream.on('error', onError);

    if (input !== undefined) {
      let inputArray: string[];

      if (Array.isArray(input)) {
        inputArray = input.flatMap((line) => line.replace(/\\n/g, '\n').split(/\r?\n/));
      } else {
        inputArray = input.replace(/\\n/g, '\n').split(/\r?\n/);
      }

      for (const inputLine of inputArray) {
        const lineToSend = inputLine.endsWith('\n') ? inputLine : `${inputLine}\n`;

        stream.write(lineToSend);
      }
    }

    stream.end();

    while (!done || queue.length > 0) {
      if (error) {
        throw error;
      }

      const item = queue.shift();

      if (item) {
        yield item;
        continue;
      }

      if (done) {
        break;
      }

      await notify.wait();
    }
  }

  /**
   * Run a read-only command in a container and collect its stdout (bounded), e.g. a `find` listing or a `tar` stream
   * of workspace files. Nothing is written into the container. Exit codes outside `acceptExitCodes` fail with stderr.
   * Output beyond `maxBytes` is cut off (`truncated: true`) instead of failing, so callers can work with a prefix.
   */
  async collectExecStdout(
    containerId: string,
    command: string[],
    options: ContainerOutputOptions,
  ): Promise<{ stdout: Buffer; truncated: boolean; exitCode: number | null }> {
    const container = this.docker.getContainer(containerId);

    try {
      await container.inspect();
    } catch (error: unknown) {
      if ((error as { statusCode?: number }).statusCode === 404) {
        throw new NotFoundException(`Container with ID '${containerId}' not found`);
      }

      throw error;
    }

    const exec = await this.workloads.createExec(container, {
      ...(await this.environment.getExecEnvironmentOptions(containerId, options.user)),
      Cmd: command,
      AttachStdin: false,
      AttachStdout: true,
      AttachStderr: true,
      Tty: false,
      User: options.user,
    });
    const stream = (await exec.start({ hijack: true, stdin: false })) as NodeJS.ReadWriteStream;
    const stdoutStream = new PassThrough();
    const stderrStream = new PassThrough();
    const stdoutChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrData = '';
    let truncated = false;
    const destroy = (): void => (stream as NodeJS.ReadWriteStream & { destroy?: () => void }).destroy?.();

    container.modem.demuxStream(stream, stdoutStream, stderrStream);

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let pendingStreams = 2;
      const settle = (error?: unknown): void => {
        if (settled) {
          return;
        }

        settled = true;
        clearTimeout(timeout);

        if (error) {
          reject(error);
        } else {
          resolve();
        }
      };
      const finishSource = (): void => {
        stdoutStream.end();
        stderrStream.end();
      };
      const onDemuxedEnd = (): void => {
        pendingStreams -= 1;

        if (pendingStreams === 0) {
          settle();
        }
      };
      const timeout = setTimeout(() => {
        destroy();
        settle(new Error(`Timed out running command in container ${containerId}`));
      }, options.timeoutMs);

      stdoutStream.on('data', (chunk: Buffer) => {
        if (settled || truncated) {
          return;
        }

        const room = options.maxBytes - stdoutBytes;

        if (chunk.length > room) {
          if (room > 0) {
            stdoutChunks.push(chunk.subarray(0, room));
            stdoutBytes += room;
          }

          truncated = true;
          destroy();
          finishSource();

          return;
        }

        stdoutBytes += chunk.length;
        stdoutChunks.push(chunk);
      });
      stderrStream.on('data', (chunk: Buffer) => {
        if (stderrData.length < 64 * 1024) {
          stderrData += chunk.toString('utf8');
        }
      });
      stdoutStream.on('end', onDemuxedEnd);
      stderrStream.on('end', onDemuxedEnd);
      stream.on('end', finishSource);
      stream.on('close', finishSource);
      stream.on('error', (error: unknown) => {
        const err = error as { code?: string };

        if (truncated || err.code === 'EPIPE' || err.code === 'ECONNRESET') {
          finishSource();
        } else {
          settle(error);
        }
      });
    });

    const stdout = Buffer.concat(stdoutChunks, stdoutBytes);

    if (truncated) {
      // The command was cut off on purpose; its exit code is meaningless.
      return { stdout, truncated, exitCode: null };
    }

    const { ExitCode: exitCode } = await this.workloads.inspectExecUntilExited(exec);
    const accepted = options.acceptExitCodes ?? [0];

    if (exitCode === null || exitCode === undefined || !accepted.includes(exitCode)) {
      throw new Error(stderrData.trim().slice(0, 500) || `Command failed with exit code ${exitCode}`);
    }

    return { stdout, truncated, exitCode };
  }
}
