import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type Docker = require('dockerode');

import { findEnvironmentMount } from '../utils/environment-mount.utils';

import { ContainerEnvironmentService } from './container-environment.service';

@Injectable()
export class ContainerLifecycleService {
  private readonly logger = new Logger(ContainerLifecycleService.name);

  constructor(
    @Inject(CONTAINER_RUNTIME) private readonly docker: Docker,
    private readonly environment: ContainerEnvironmentService,
  ) {}

  /**
   * Start a Docker container by ID.
   * @param containerId - The ID of the container to start
   * @throws NotFoundException if container is not found
   */
  async startContainer(containerId: string): Promise<void> {
    try {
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

      try {
        await container.start();
        this.logger.log(`Started container ${containerId}`);
      } catch (error: unknown) {
        const startError = error as { statusCode?: number; message?: string };

        if (startError.statusCode === 304) {
          this.logger.debug(`Container ${containerId} is already running`);

          return;
        }

        const err = startError as { message?: string; stack?: string };

        this.logger.error(`Failed to start container ${containerId}: ${err.message}`, err.stack);
        throw error;
      }
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error starting container: ${err.message}`, err.stack);
      throw error;
    }
  }

  /**
   * Stop a Docker container by ID.
   * @param containerId - The ID of the container to stop
   * @throws NotFoundException if container is not found
   */
  async stopContainer(containerId: string): Promise<void> {
    try {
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

      try {
        await container.stop();
        this.logger.log(`Stopped container ${containerId}`);
      } catch (error: unknown) {
        const stopError = error as { statusCode?: number; message?: string };

        if (stopError.statusCode === 304) {
          this.logger.debug(`Container ${containerId} is already stopped`);

          return;
        }

        const err = stopError as { message?: string; stack?: string };

        this.logger.error(`Failed to stop container ${containerId}: ${err.message}`, err.stack);
        throw error;
      }
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error stopping container: ${err.message}`, err.stack);
      throw error;
    }
  }

  /**
   * Restart a Docker container by ID.
   * Stops the container if it's running, then starts it again.
   * @param containerId - The ID of the container to restart
   * @throws NotFoundException if container is not found
   */
  async restartContainer(containerId: string): Promise<void> {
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

      // Restart the container
      try {
        await container.restart();
        this.logger.log(`Restarted container ${containerId}`);
      } catch (error: unknown) {
        const restartError = error as { statusCode?: number; message?: string };

        // If container is not running (409 Conflict), try to start it
        if (restartError.statusCode === 409) {
          this.logger.debug(`Container ${containerId} is not running, attempting to start it`);

          try {
            await container.start();
            this.logger.log(`Started container ${containerId}`);
          } catch (startError: unknown) {
            const startErr = startError as { message?: string; stack?: string };

            this.logger.error(`Failed to start container ${containerId}: ${startErr.message}`, startErr.stack);
            throw startError;
          }
        } else {
          const err = restartError as { message?: string; stack?: string };

          this.logger.error(`Failed to restart container ${containerId}: ${err.message}`, err.stack);
          throw error;
        }
      }
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error restarting container: ${err.message}`, err.stack);
      throw error;
    }
  }

  /**
   * Delete a Docker container by ID.
   * Stops the container if it's running, then removes it.
   * @param containerId - The ID of the container to delete
   * @throws NotFoundException if container is not found
   */
  async deleteContainer(containerId: string): Promise<void> {
    try {
      const container = this.docker.getContainer(containerId);
      // Check if container exists and get its state
      let containerInfo;

      try {
        containerInfo = await container.inspect();
      } catch (error: unknown) {
        const dockerError = error as { statusCode?: number };

        if (dockerError.statusCode === 404) {
          throw new NotFoundException(`Container with ID '${containerId}' not found`);
        }

        throw error;
      }

      // Stop the container if it's running
      if (containerInfo.State?.Running) {
        try {
          await container.stop();
        } catch (error: unknown) {
          const stopError = error as { statusCode?: number; message?: string };

          // Ignore error if container is already stopped (409 Conflict)
          if (stopError.statusCode !== 409) {
            this.logger.warn(`Failed to stop container ${containerId}: ${stopError.message}`, stopError);
            // Continue with removal attempt even if stop failed
          }
        }
      }

      // Remove the container
      try {
        await container.remove();
      } catch (error: unknown) {
        const removeError = error as { statusCode?: number; message?: string };

        // If container doesn't exist (404), consider it already deleted
        if (removeError.statusCode === 404) {
          this.logger.debug(`Container ${containerId} was already removed`);
        } else if (removeError.statusCode === 409) {
          // If container is still running (409), try force removal
          this.logger.warn(`Container ${containerId} is still running, attempting force removal`);

          try {
            await container.remove({ force: true });
          } catch (forceError: unknown) {
            const forceErr = forceError as { message?: string; stack?: string };

            this.logger.error(`Failed to force remove container ${containerId}: ${forceErr.message}`, forceErr.stack);
            throw forceError;
          }
        } else {
          const err = removeError as { message?: string; stack?: string };

          this.logger.error(`Failed to remove container ${containerId}: ${err.message}`, err.stack);
          throw error;
        }
      }

      this.environment.invalidateEnvironmentOverlayCache(containerId);

      const environmentVolumeName = findEnvironmentMount(containerInfo)?.Name;

      if (environmentVolumeName) {
        await this.environment.removeEnvironmentVolumeQuietly(environmentVolumeName);
      }
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error deleting container: ${err.message}`, err.stack);
      throw error;
    }
  }

  /**
   * Stop and remove containers whose image name contains any of the given substrings.
   * Used to clean up legacy SSH/VNC sidecars after feature removal.
   * @returns Number of containers removed
   */
  async removeContainersByImageNameSubstring(imageSubstrings: string[]): Promise<number> {
    if (imageSubstrings.length === 0) {
      return 0;
    }

    const containers = await this.docker.listContainers({ all: true });
    let removed = 0;

    for (const summary of containers) {
      const image = summary.Image || '';
      const matches = imageSubstrings.some((substring) => image.includes(substring));

      if (!matches) {
        continue;
      }

      try {
        await this.deleteContainer(summary.Id);
        removed += 1;
        this.logger.log(`Removed legacy sidecar container ${summary.Id} (image: ${image})`);
      } catch (error: unknown) {
        const err = error as { message?: string };

        this.logger.warn(`Failed to remove legacy sidecar container ${summary.Id}: ${err.message}`);
      }
    }

    return removed;
  }

  /**
   * Rename a container unless it already has the name. Returns `conflict` when another container
   * holds the name and `missing` when the container does not exist (both leave everything unchanged).
   */
  async renameContainerIfNeeded(
    containerId: string,
    name: string,
  ): Promise<'renamed' | 'unchanged' | 'conflict' | 'missing'> {
    const container = this.docker.getContainer(containerId);
    let currentName: string;

    try {
      currentName = ((await container.inspect()).Name ?? '').replace(/^\//, '');
    } catch (error: unknown) {
      if ((error as { statusCode?: number }).statusCode === 404) {
        return 'missing';
      }

      throw error;
    }

    if (currentName === name) {
      return 'unchanged';
    }

    try {
      await container.rename({ name });

      return 'renamed';
    } catch (error: unknown) {
      if ((error as { statusCode?: number }).statusCode === 409) {
        return 'conflict';
      }

      throw error;
    }
  }
}
