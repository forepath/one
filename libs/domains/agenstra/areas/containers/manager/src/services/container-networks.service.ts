import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type Docker = require('dockerode');
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class ContainerNetworksService {
  private readonly logger = new Logger(ContainerNetworksService.name);

  constructor(@Inject(CONTAINER_RUNTIME) private readonly docker: Docker) {}

  /**
   * Ensure a Docker network exists by name (create if missing).
   * Idempotent: concurrent creates that race to 409 Conflict are treated as success.
   */
  async ensureNetworkExists(name: string, driver = 'bridge'): Promise<void> {
    try {
      await this.docker.getNetwork(name).inspect();

      return;
    } catch (error: unknown) {
      const dockerError = error as { statusCode?: number };

      if (dockerError.statusCode !== 404) {
        throw error;
      }
    }

    try {
      await this.createNetwork({ name, driver });
    } catch (error: unknown) {
      const dockerError = error as { statusCode?: number; message?: string };

      // Another process created the network between inspect and create.
      if (dockerError.statusCode === 409) {
        this.logger.debug(`Network ${name} already exists (create race)`);

        return;
      }

      throw error;
    }
  }

  /**
   * Create a Docker network and optionally attach containers to it.
   * @param options - Network creation options
   * @param options.name - The name of the network
   * @param options.driver - Network driver (default: 'bridge')
   * @param options.containerIds - Optional list of container IDs to attach to the network
   * @returns The network ID
   */
  async createNetwork(options: { name?: string; driver?: string; containerIds?: string[] }): Promise<string> {
    try {
      const { name = uuidv4(), driver = 'bridge', containerIds = [] } = options;
      // Create the network
      const network = await this.docker.createNetwork({
        Name: name,
        Driver: driver,
      });
      const networkId = network.id as unknown as string;

      // Attach containers if provided
      if (containerIds.length > 0) {
        for (const containerId of containerIds) {
          try {
            await network.connect({ Container: containerId });
            this.logger.debug(`Attached container ${containerId} to network ${name}`);
          } catch (error: unknown) {
            const connectError = error as { statusCode?: number; message?: string };

            // Log warning but continue attaching other containers
            this.logger.warn(`Failed to attach container ${containerId} to network ${name}: ${connectError.message}`);
          }
        }
      }

      this.logger.log(`Created network ${name} with ID ${networkId}`);

      return networkId;
    } catch (error: unknown) {
      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error creating network: ${err.message}`, err.stack);
      throw error;
    }
  }

  /**
   * Delete a Docker network by ID.
   * Automatically disconnects all containers from the network before deletion.
   * @param networkId - The ID of the network to delete
   * @throws NotFoundException if network is not found
   */
  async deleteNetwork(networkId: string): Promise<void> {
    try {
      const network = this.docker.getNetwork(networkId);
      // Check if network exists and get its info
      let networkInfo;

      try {
        networkInfo = await network.inspect();
      } catch (error: unknown) {
        const dockerError = error as { statusCode?: number };

        if (dockerError.statusCode === 404) {
          throw new NotFoundException(`Network with ID '${networkId}' not found`);
        }

        throw error;
      }

      // Disconnect all containers from the network
      const containers = networkInfo.Containers || {};
      const containerIds = Object.keys(containers);

      if (containerIds.length > 0) {
        this.logger.debug(`Disconnecting ${containerIds.length} containers from network ${networkId}`);

        for (const containerId of containerIds) {
          try {
            await network.disconnect({ Container: containerId });
            this.logger.debug(`Disconnected container ${containerId} from network ${networkId}`);
          } catch (error: unknown) {
            const disconnectError = error as { statusCode?: number; message?: string };

            // Log warning but continue disconnecting other containers
            // Ignore 404 errors (container already disconnected or doesn't exist)
            if (disconnectError.statusCode !== 404) {
              this.logger.warn(
                `Failed to disconnect container ${containerId} from network ${networkId}: ${disconnectError.message}`,
              );
            }
          }
        }
      }

      // Remove the network
      try {
        await network.remove();
        this.logger.log(`Deleted network ${networkId}`);
      } catch (error: unknown) {
        const removeError = error as { statusCode?: number; message?: string };

        // If network doesn't exist (404), consider it already deleted
        if (removeError.statusCode === 404) {
          this.logger.debug(`Network ${networkId} was already removed`);

          return;
        }

        const err = removeError as { message?: string; stack?: string };

        this.logger.error(`Failed to remove network ${networkId}: ${err.message}`, err.stack);
        throw error;
      }
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error deleting network: ${err.message}`, err.stack);
      throw error;
    }
  }
}
