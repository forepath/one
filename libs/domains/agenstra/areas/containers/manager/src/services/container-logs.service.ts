import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type Docker = require('dockerode');

@Injectable()
export class ContainerLogsService {
  private readonly logger = new Logger(ContainerLogsService.name);

  constructor(@Inject(CONTAINER_RUNTIME) private readonly docker: Docker) {}

  /**
   * Get container logs as a stream of lines.
   * First returns historical logs, then tails live logs.
   * @param containerId - The ID of the container
   * @returns An async iterable that yields log lines
   * @throws NotFoundException if container is not found
   */
  async *getContainerLogs(containerId: string): AsyncIterable<string> {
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

      // First, get historical logs
      const historicalLogs = await container.logs({
        stdout: true,
        stderr: true,
        tail: 100, // Get last 100 lines of historical logs
        timestamps: false,
      });
      // Parse historical logs and yield each line
      const historicalBuffer = Buffer.isBuffer(historicalLogs) ? historicalLogs : Buffer.from(historicalLogs);
      const historicalLines = historicalBuffer.toString('utf-8').split('\n');

      for (const line of historicalLines) {
        if (line.trim()) {
          yield line;
        }
      }

      // Then, tail live logs
      // When follow: true, dockerode returns a stream directly (not a promise)
      const logStream = (await container.logs({
        stdout: true,
        stderr: true,
        follow: true,
        tail: 0, // Start from now (no historical logs, we already got them)
        timestamps: false,
      })) as NodeJS.ReadableStream;
      // Process live log stream
      let buffer = '';

      try {
        for await (const chunk of logStream) {
          buffer += chunk.toString('utf-8');
          const lines = buffer.split('\n');

          // Keep the last incomplete line in buffer
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (line.trim()) {
              yield line;
            }
          }
        }

        // Yield any remaining buffer content
        if (buffer.trim()) {
          yield buffer;
        }
      } catch (streamError: unknown) {
        // Stream ended or error occurred
        const err = streamError as { code?: string; message?: string; stack?: string };

        if (err.code !== 'ECONNRESET' && err.code !== 'EPIPE') {
          this.logger.error(`Error reading log stream: ${err.message}`, err.stack);
          throw streamError;
        }
      }
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error getting container logs: ${err.message}`, err.stack);
      throw error;
    }
  }

  /**
   * Read a TTY container's logs since a UNIX timestamp (seconds), with Docker RFC 3339 nano timestamps.
   * Output is capped at `maxBytes` (newest content kept).
   */
  async getContainerLogsSince(containerId: string, sinceSeconds: number, maxBytes = 8 * 1024 * 1024): Promise<string> {
    const container = this.docker.getContainer(containerId);
    const raw = (await container.logs({
      stdout: true,
      stderr: true,
      timestamps: true,
      follow: false,
      since: Math.max(0, Math.floor(sinceSeconds)),
    })) as unknown as Buffer | string;
    const buffer = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), 'utf-8');

    if (buffer.length <= maxBytes) {
      return buffer.toString('utf-8');
    }

    // Keep the newest content and drop the partial first line of the truncated window.
    const tail = buffer.subarray(buffer.length - maxBytes).toString('utf-8');
    const firstNewline = tail.indexOf('\n');

    return firstNewline === -1 ? '' : tail.slice(firstNewline + 1);
  }
}
