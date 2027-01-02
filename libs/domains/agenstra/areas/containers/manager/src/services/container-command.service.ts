import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import type { ContainerCommandOptions } from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type Docker = require('dockerode');

import { CONTAINERS_SETTINGS } from '../constants/containers.settings';
import type { ContainersSettings } from '../types/containers-settings.types';
import { ExecOutputLimitError } from '../utils/exec-output-limit-error.utils';
import { describeCommandForLog, parseShellCommand, truncateForLog } from '../utils/shell-command.utils';

import { ContainerEnvironmentService } from './container-environment.service';
import { WorkloadExecService } from './workload-exec.service';

@Injectable()
export class ContainerCommandService {
  private readonly logger = new Logger(ContainerCommandService.name);

  constructor(
    @Inject(CONTAINER_RUNTIME) private readonly docker: Docker,
    @Inject(CONTAINERS_SETTINGS.token) private readonly settings: ContainersSettings,
    private readonly environment: ContainerEnvironmentService,
    private readonly workloads: WorkloadExecService,
  ) {}

  /**
   * Send a command or keystrokes to a container.
   * Executes a command in the container and optionally sends input/keystrokes to stdin.
   * @param containerId - The ID of the container
   * @param command - Shell string (parsed) or argv array passed straight to Docker exec
   * @param input - Optional input/keystrokes to send to stdin (string or array of strings)
   * @param checkExitCode - If true, check exit code and throw error if non-zero (default: false)
   * @param options.user - Optional container user for the exec (e.g. `'0'` or `agenstra`)
   * @param options.env - Optional `NAME=value` entries appended to the exec environment (override earlier entries)
   * @param options.timeoutMs - Timeout for this exec (default `AGENT_EXEC_TIMEOUT_MS`, 15 minutes)
   * @param options.maxOutputBytes - Output cap for this exec (default `AGENT_EXEC_MAX_OUTPUT_BYTES`, 16 MiB);
   *   the exec stream is destroyed and the call fails once the output exceeds it
   * @returns The command output (stdout and stderr combined)
   * @throws NotFoundException if container is not found
   * @throws Error if checkExitCode is true and command exits with non-zero code
   */
  async sendCommandToContainer(
    containerId: string,
    command: string | string[],
    input?: string | string[],
    checkExitCode = false,
    options?: ContainerCommandOptions,
  ): Promise<string> {
    const finishOutput = (text: string): string => (options?.preserveLeadingWhitespace ? text.trimEnd() : text.trim());
    const timeoutMs = options?.timeoutMs ?? this.settings.execTimeoutMs;
    const maxOutputBytes = options?.maxOutputBytes ?? this.settings.execMaxOutputBytes;

    try {
      // Never log argv: scripts and arguments can carry file contents, tokens or keys.
      this.logger.debug(`Sending command to container ${containerId}: ${describeCommandForLog(command)}`);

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

      // Argv arrays skip parseShellCommand (needed for `sh -c` scripts with spaced paths).
      const commandParts = Array.isArray(command) ? command : parseShellCommand(command.trim());
      const executable = commandParts[0];
      const args = commandParts.slice(1);
      // Create exec instance with stdin enabled for keystrokes.
      // Optional User (e.g. '0') runs as that container UID — used for absolute paths outside /app.
      const environmentOptions = await this.environment.getExecEnvironmentOptions(containerId, options?.user);
      const execInstance = await this.workloads.createExec(container, {
        ...(options?.env?.length ? { Env: [...(environmentOptions.Env ?? []), ...options.env] } : environmentOptions),
        Cmd: [executable, ...args],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false, // Disable TTY to properly capture output
        ...(options?.user ? { User: options.user } : {}),
      });
      // Start the exec
      const stream = (await execInstance.start({
        hijack: true,
        stdin: true,
      })) as NodeJS.ReadWriteStream;
      // Collect output from stdout and stderr (bounded: see maxOutputBytes)
      const outputChunks: Buffer[] = [];
      let outputBytes = 0;
      let outputLimitExceeded = false;
      // Set once the result promise below exists: rejects the call and drops the exec stream.
      let onOutputLimitExceeded: (() => void) | undefined;
      const decodeOutput = (): string => {
        const buffer = Buffer.concat(outputChunks);
        const chunks: Buffer[] = [];
        let offset = 0;

        while (offset < buffer.length) {
          if (
            offset + 8 > buffer.length ||
            (buffer[offset] !== 1 && buffer[offset] !== 2) ||
            buffer[offset + 1] !== 0 ||
            buffer[offset + 2] !== 0 ||
            buffer[offset + 3] !== 0
          ) {
            chunks.push(buffer.subarray(offset));
            break;
          }

          const end = offset + 8 + buffer.readUInt32BE(offset + 4);

          if (end > buffer.length) {
            throw new Error('Incomplete Docker exec output frame');
          }

          chunks.push(buffer.subarray(offset + 8, end));
          offset = end;
        }

        return finishOutput(Buffer.concat(chunks).toString('utf-8'));
      };

      stream.on('data', (chunk: Buffer) => {
        if (outputLimitExceeded) {
          return;
        }

        outputBytes += chunk.length;

        if (outputBytes > maxOutputBytes) {
          outputLimitExceeded = true;
          outputChunks.length = 0;
          onOutputLimitExceeded?.();

          return;
        }

        outputChunks.push(chunk);
      });

      // Send input/keystrokes if provided
      if (input !== undefined) {
        // Normalize input: convert literal \n strings to actual newlines
        // This handles cases where \n is passed as literal "\\n" over websocket connections
        let inputArray: string[];

        if (Array.isArray(input)) {
          // For arrays: normalize each element, then split each element if it contains newlines
          inputArray = input.flatMap((line) => {
            const normalized = line.replace(/\\n/g, '\n');

            return normalized.split(/\r?\n/);
          });
        } else {
          // For strings: normalize, then split
          const normalized = input.replace(/\\n/g, '\n');

          inputArray = normalized.split(/\r?\n/);
        }

        // Send each line separately
        for (const inputLine of inputArray) {
          // Add newline if not present (simulates Enter key)
          const lineToSend = inputLine.endsWith('\n') ? inputLine : `${inputLine}\n`;

          stream.write(lineToSend);
        }
      }

      // Close stdin to signal end of input
      stream.end();

      // Wait for the stream to finish and collect output
      const output = await new Promise<string>((resolve, reject) => {
        let resolved = false;
        let extractedOutput = ''; // Declare outside event handlers for scope
        const resolveOnce = (result: string): void => {
          if (!resolved) {
            resolved = true;
            clearTimeout(commandTimeout);
            resolve(result);
          }
        };
        const rejectOnce = (error: unknown): void => {
          if (!resolved) {
            resolved = true;
            clearTimeout(commandTimeout);
            reject(error);
          }
        };
        const destroyStream = (): void => {
          outputChunks.length = 0;
          (stream as unknown as { destroy?: () => void }).destroy?.();
        };
        const commandTimeout = setTimeout(() => {
          if (!resolved) {
            rejectOnce(new Error(`Command timed out after ${timeoutMs} ms`));
            destroyStream();
          }
        }, timeoutMs);

        onOutputLimitExceeded = () => {
          rejectOnce(new ExecOutputLimitError(maxOutputBytes));
          destroyStream();
        };

        stream.on('end', () => {
          try {
            extractedOutput = decodeOutput();
          } catch (error) {
            rejectOnce(error);

            return;
          }

          // If exit code checking is disabled, resolve immediately (backward compatible)
          // Otherwise, wait for close event to check exit code
          if (!checkExitCode) {
            resolveOnce(finishOutput(extractedOutput));
          }
        });

        stream.on('close', () => {
          if (resolved) return;

          // Extract output if not already extracted
          let finalOutput: string;

          try {
            finalOutput = decodeOutput();
          } catch (error) {
            rejectOnce(error);

            return;
          }

          // If exit code checking is enabled, check the exit code
          if (checkExitCode) {
            this.workloads
              .inspectExecUntilExited(execInstance)
              .then((execInspect) => {
                const exitCode = execInspect.ExitCode;

                if (exitCode !== 0 && exitCode !== null) {
                  // Command failed - reject with error including output
                  const errorMessage = finalOutput || `Command failed with exit code ${exitCode}`;

                  this.logger.error(`Command failed with exit code ${exitCode}: ${truncateForLog(errorMessage)}`);
                  rejectOnce(new Error(errorMessage));
                } else {
                  // Command succeeded
                  resolveOnce(finalOutput);
                }
              })
              .catch((inspectError) => {
                // If we can't inspect, log warning but resolve with output
                const err = inspectError as { message?: string };

                this.logger.warn(`Failed to inspect exec exit code: ${err.message}`);
                resolveOnce(finalOutput);
              });
          } else {
            // No exit code checking - resolve with output (backward compatible behavior)
            resolveOnce(finalOutput);
          }
        });

        stream.on('error', (error: unknown) => {
          const err = error as { code?: string; message?: string };

          // Ignore EPIPE errors (stdin closed) - this is expected when stdin ends
          if (err.code !== 'EPIPE' && err.code !== 'ECONNRESET') {
            rejectOnce(error);
          } else {
            // For EPIPE/ECONNRESET, resolve with collected output
            try {
              resolveOnce(decodeOutput());
            } catch (decodeError) {
              rejectOnce(decodeError);
            }
          }
        });
      });

      return output;
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error sending command to container: ${truncateForLog(err.message)}`, err.stack);
      throw error;
    }
  }
}
