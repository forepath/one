import { CONTAINER_RUNTIME, IsolationReasonCode } from '@agenstra/containers-api';
import {
  MICROVM_BRIDGE_PROTOCOL_VERSION,
  MICROVM_PROTOCOL_LABEL,
} from '@forepath/agenstra/backend/util-microvm-bridge';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import type Docker = require('dockerode');

import { DockerPullProgressAggregator, type DockerPullProgressEvent } from '../utils/docker-pull-progress.utils';

@Injectable()
export class ContainerImagesService {
  private readonly logger = new Logger(ContainerImagesService.name);

  constructor(@Inject(CONTAINER_RUNTIME) private readonly docker: Docker) {}

  /**
   * Ensure a Docker image exists locally. Pulls only when the image is missing.
   * Does not refresh an existing tag from the registry (avoids clobbering local rebuilds).
   * @param onProgress - Optional callback receiving the overall pull fraction (0..1) derived from layer byte progress
   */
  async ensureImageExists(image: string, onProgress?: (fraction: number) => void): Promise<void> {
    try {
      await this.docker.getImage(image).inspect();

      return;
    } catch (error: unknown) {
      const err = error as { statusCode?: number };

      if (err.statusCode !== 404) {
        throw error;
      }
    }

    this.logger.log(`Pulling missing Docker image ${image}`);

    await new Promise<void>((resolve, reject) => {
      this.docker.pull(image, (pullErr: unknown, stream: NodeJS.ReadableStream) => {
        if (pullErr) {
          reject(pullErr);

          return;
        }

        type FollowProgress = (
          s: NodeJS.ReadableStream,
          cb: (err?: unknown) => void,
          onEvent?: (event: DockerPullProgressEvent) => void,
        ) => void;
        const modem: { followProgress: FollowProgress } = (
          this.docker as unknown as {
            modem: { followProgress: FollowProgress };
          }
        ).modem;
        const tracker = onProgress ? new DockerPullProgressAggregator() : null;

        modem.followProgress(
          stream,
          (followErr?: unknown) => (followErr ? reject(followErr) : resolve()),
          tracker && onProgress
            ? (event: DockerPullProgressEvent) => {
                const fraction = tracker.apply(event);

                if (fraction !== null) {
                  try {
                    onProgress(fraction);
                  } catch {
                    // Progress reporting must never break the pull
                  }
                }
              }
            : undefined,
        );
      });
    });
  }

  /** Image id of a local image (`null` when it does not exist locally). */
  async getImageId(image: string): Promise<string | null> {
    try {
      const info = await this.docker.getImage(image).inspect();

      return info.Id ?? null;
    } catch {
      return null;
    }
  }

  /** The image must speak the microVM bridge protocol of this manager (exec, ports and boot depend on it). */
  async assertMicrovmImage(image: string): Promise<void> {
    const labels = (await this.docker.getImage(image).inspect()).Config?.Labels;

    if (labels?.[MICROVM_PROTOCOL_LABEL] !== String(MICROVM_BRIDGE_PROTOCOL_VERSION)) {
      throw new BadRequestException(
        `Image ${image} is not a microVM worker image for bridge protocol ${MICROVM_BRIDGE_PROTOCOL_VERSION} (${IsolationReasonCode.MICROVM_IMAGE_UNSUPPORTED})`,
      );
    }
  }
}
