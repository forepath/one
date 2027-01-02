import { PassThrough } from 'stream';

import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import type { ContainerFile } from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type Docker = require('dockerode');

import { buildFlatTar } from '../utils/flat-tar.utils';

import { ContainerEnvironmentService } from './container-environment.service';
import { WorkloadExecService } from './workload-exec.service';

@Injectable()
export class ContainerFilesService {
  private readonly logger = new Logger(ContainerFilesService.name);

  constructor(
    @Inject(CONTAINER_RUNTIME) private readonly docker: Docker,
    private readonly workloads: WorkloadExecService,
    private readonly environment: ContainerEnvironmentService,
  ) {}

  /**
   * Read file content from container using demuxStream for proper stream handling.
   * This method uses Docker's built-in demuxStream to properly separate stdout/stderr,
   * which eliminates null byte artifacts that can occur with manual parsing.
   * @param containerId - The container ID
   * @param filePath - The absolute path to the file in the container
   * @returns The file content as a string
   * @throws NotFoundException if container is not found
   */
  async readFileFromContainer(containerId: string, filePath: string): Promise<string> {
    try {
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

      // Escape file path for shell usage
      const escapedPath = filePath.replace(/'/g, "'\\''");
      const safePath = `'${escapedPath}'`;
      // Create exec instance to read file
      const exec = await this.workloads.createExec(container, {
        ...(await this.environment.getExecEnvironmentOptions(containerId, 'agenstra')),
        Cmd: ['sh', '-c', `cat ${safePath}`],
        AttachStdin: false,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
        User: 'agenstra',
      });
      // Start the exec
      const stream = (await exec.start({
        hijack: true,
        stdin: false,
      })) as NodeJS.ReadWriteStream;
      // Use PassThrough streams and demuxStream to properly handle Docker's multiplexed format
      const stdoutStream = new PassThrough();
      const stderrStream = new PassThrough();
      let stdoutData = '';
      let stderrData = '';

      // Collect data from stdout
      stdoutStream.on('data', (chunk: Buffer) => {
        stdoutData += chunk.toString('utf8');
      });

      // Collect data from stderr (for error messages)
      stderrStream.on('data', (chunk: Buffer) => {
        stderrData += chunk.toString('utf8');
      });

      // Use Docker's built-in demuxStream to properly separate stdout and stderr
      container.modem.demuxStream(stream, stdoutStream, stderrStream);

      // Wait for the stream to finish
      const output = await new Promise<string>((resolve, reject) => {
        let resolved = false;
        const resolveOnce = (result: string): void => {
          if (!resolved) {
            resolved = true;
            clearTimeout(fallbackTimeout);
            resolve(result);
          }
        };
        const rejectOnce = (error: unknown): void => {
          if (!resolved) {
            resolved = true;
            clearTimeout(fallbackTimeout);
            reject(error);
          }
        };

        stream.on('end', () => {
          // End the PassThrough streams
          stdoutStream.end();
          stderrStream.end();

          // If there's stderr output, it might be an error
          if (stderrData.trim()) {
            // Check if it's a file not found error
            if (stderrData.includes('No such file') || stderrData.includes('not found')) {
              rejectOnce(new Error(`File not found: ${filePath}`));
            } else {
              // Log stderr but still return stdout (some commands write to stderr)
              this.logger.debug(`Stderr output from file read: ${stderrData}`);
              resolveOnce(stdoutData);
            }
          } else {
            resolveOnce(stdoutData);
          }
        });

        stream.on('close', () => {
          if (!resolved) {
            stdoutStream.end();
            stderrStream.end();
            resolveOnce(stdoutData);
          }
        });

        stream.on('error', (error: unknown) => {
          const err = error as { code?: string; message?: string };

          // Ignore EPIPE errors (stdin closed) - this is expected
          if (err.code !== 'EPIPE' && err.code !== 'ECONNRESET') {
            rejectOnce(error);
          } else {
            stdoutStream.end();
            stderrStream.end();
            resolveOnce(stdoutData);
          }
        });

        // Set a timeout to prevent hanging (fallback safety); cleared once the stream settles
        const fallbackTimeout = setTimeout(() => {
          if (!resolved) {
            stdoutStream.end();
            stderrStream.end();
            resolveOnce(stdoutData);
          }
        }, 60000);
      });

      return output.trim();
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error reading file from container: ${err.message}`, err.stack);
      throw error;
    }
  }

  /**
   * Read raw file bytes from a container via `cat` executed as the given (non-root) user.
   * Unlike `getArchive` (daemon privileges), path resolution and permission checks happen with
   * the exec user's rights, so symlinks cannot be used to read files that user cannot read.
   * @param containerId - The container ID
   * @param filePath - Absolute path inside the container
   * @param options.user - Container user for the exec (e.g. `agenstra`)
   * @param options.maxBytes - Abort and reject when the file exceeds this many bytes
   * @returns File content as a Buffer
   * @throws NotFoundException if the container or file is not found
   */
  async readFileBytesFromContainer(
    containerId: string,
    filePath: string,
    options: { user: string; maxBytes: number },
  ): Promise<Buffer> {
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
      // Regular files only: `cat` on a FIFO would block the exec until the timeout.
      Cmd: [
        'sh',
        '-c',
        'if [ ! -e "$1" ]; then echo "cat: $1: No such file or directory" >&2; exit 1; fi; ' +
          'if [ ! -f "$1" ]; then echo "cat: $1: Not a regular file" >&2; exit 1; fi; ' +
          'exec cat -- "$1"',
        'sh',
        filePath,
      ],
      AttachStdin: false,
      AttachStdout: true,
      AttachStderr: true,
      Tty: false,
      User: options.user,
    });
    const stream = (await exec.start({
      hijack: true,
      stdin: false,
    })) as NodeJS.ReadWriteStream;
    const stdoutStream = new PassThrough();
    const stderrStream = new PassThrough();
    const stdoutChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrData = '';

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
        // Flush demuxed output; resolve once both demux targets have drained.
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
        (stream as NodeJS.ReadWriteStream & { destroy?: () => void }).destroy?.();
        settle(new Error(`Timed out reading file: ${filePath}`));
      }, 300000);

      stdoutStream.on('data', (chunk: Buffer) => {
        if (settled) {
          return;
        }

        stdoutBytes += chunk.length;

        if (stdoutBytes > options.maxBytes) {
          (stream as NodeJS.ReadWriteStream & { destroy?: () => void }).destroy?.();
          settle(new BadRequestException(`File size exceeds maximum allowed size of ${options.maxBytes} bytes`));

          return;
        }

        stdoutChunks.push(chunk);
      });
      stderrStream.on('data', (chunk: Buffer) => {
        stderrData += chunk.toString('utf8');
      });
      stdoutStream.on('end', onDemuxedEnd);
      stderrStream.on('end', onDemuxedEnd);
      stream.on('end', finishSource);
      stream.on('close', finishSource);
      stream.on('error', (error: unknown) => {
        const err = error as { code?: string };

        if (err.code === 'EPIPE' || err.code === 'ECONNRESET') {
          finishSource();
        } else {
          settle(error);
        }
      });
    });

    // The stream can end before Docker records the exit code; never treat an unknown exit as success.
    const { ExitCode: exitCode } = await this.workloads.inspectExecUntilExited(exec);

    if (exitCode !== 0) {
      if (stderrData.includes('No such file') || stderrData.includes('not found')) {
        throw new NotFoundException(`File not found: ${filePath}`);
      }

      throw new Error(stderrData.trim() || `Reading ${filePath} failed with exit code ${exitCode}`);
    }

    return Buffer.concat(stdoutChunks, stdoutBytes);
  }

  /** Upload flat files into an existing directory of a container (root-owned; permissions fixed by the caller). */
  async putFilesIntoContainer(
    containerId: string,
    targetDirectory: string,
    files: readonly ContainerFile[],
  ): Promise<void> {
    const container = this.docker.getContainer(containerId);

    await container.putArchive(
      buildFlatTar(
        files.map((file) => ({
          name: file.name,
          content: Buffer.isBuffer(file.content) ? file.content : Buffer.from(file.content, 'utf-8'),
          mode: file.mode ?? 0o640,
        })),
      ),
      { path: targetDirectory },
    );
  }
}
