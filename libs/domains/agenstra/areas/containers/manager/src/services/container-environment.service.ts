import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Docker = require('dockerode');
import { v4 as uuidv4 } from 'uuid';

import {
  AGENT_ENVIRONMENT_FILE_MAX_BYTES,
  AGENT_ENVIRONMENT_FILE_NAME,
  AGENT_ENVIRONMENT_FILE_PATH,
  AGENT_ENVIRONMENT_MOUNT_TARGET,
  AGENT_ENVIRONMENT_VOLUME_LABEL,
  AGENT_ENVIRONMENT_VOLUME_PREFIX,
} from '../constants/agent-environment.constants';
import {
  assertValidEnvironmentVariableName,
  parseDockerEnvList,
  parseEnvironmentFile,
  serializeEnvironmentFile,
  toDockerEnvList,
} from '../utils/agent-environment-file.utils';
import { readStreamWithLimit } from '../utils/archive-stream.utils';
import {
  findEnvironmentMount,
  guestRootForLabels,
  labelsSupportEnvironmentMount,
} from '../utils/environment-mount.utils';
import { buildSingleFileTar, extractFirstFileFromTar } from '../utils/flat-tar.utils';

const ENVIRONMENT_OVERLAY_TTL_MS = 15_000;

@Injectable()
export class ContainerEnvironmentService {
  private readonly logger = new Logger(ContainerEnvironmentService.name);

  private readonly environmentOverlayCache = new Map<
    string,
    { env: Record<string, string> | null; expiresAt: number }
  >();

  constructor(@Inject(CONTAINER_RUNTIME) private readonly docker: Docker) {}

  /**
   * Effective environment of a container as seen by its processes: `Config.Env` overlaid with the
   * managed environment file (if mounted).
   */
  async getContainerEnvironmentMap(containerId: string): Promise<Record<string, string>> {
    const container = this.docker.getContainer(containerId);
    const inspectInfo = await container.inspect();
    const baseEnv = parseDockerEnvList(inspectInfo.Config?.Env);

    if (!findEnvironmentMount(inspectInfo)) {
      return baseEnv;
    }

    const overlay = await this.readEnvironmentOverlay(container, guestRootForLabels(inspectInfo.Config?.Labels));

    this.cacheEnvironmentOverlay(containerId, overlay);

    return { ...baseEnv, ...overlay };
  }

  /**
   * `docker exec` only inherits `Config.Env`, so processes spawned via exec receive the managed
   * environment explicitly (passed via exec `Env`, never via argv).
   */
  async getExecEnvironmentOptions(containerId: string, user?: string): Promise<{ Env?: string[] }> {
    if (!user || user === '0') {
      return {};
    }

    try {
      const cached = this.environmentOverlayCache.get(containerId);
      let overlay: Record<string, string> | null;

      if (cached && cached.expiresAt > Date.now()) {
        overlay = cached.env;
      } else {
        const container = this.docker.getContainer(containerId);
        const inspectInfo = await container.inspect();

        overlay = findEnvironmentMount(inspectInfo)
          ? await this.readEnvironmentOverlay(container, guestRootForLabels(inspectInfo.Config?.Labels))
          : null;
        this.cacheEnvironmentOverlay(containerId, overlay);
      }

      return overlay && Object.keys(overlay).length > 0 ? { Env: toDockerEnvList(overlay) } : {};
    } catch (error: unknown) {
      this.logger.debug(
        `Could not resolve managed environment for exec in ${containerId}: ${(error as Error).message}`,
      );

      return {};
    }
  }

  async imageSupportsEnvironmentMount(image: string): Promise<boolean> {
    try {
      const imageInfo = await this.docker.getImage(image).inspect();

      return labelsSupportEnvironmentMount(imageInfo.Config?.Labels);
    } catch (error: unknown) {
      this.logger.warn(`Failed to inspect image ${image} for environment mount support: ${(error as Error).message}`);

      return false;
    }
  }

  async createEnvironmentVolume(): Promise<string> {
    const name = `${AGENT_ENVIRONMENT_VOLUME_PREFIX}${uuidv4()}`;

    await this.docker.createVolume({ Name: name, Labels: { [AGENT_ENVIRONMENT_VOLUME_LABEL]: 'true' } });

    return name;
  }

  async removeEnvironmentVolumeQuietly(volumeName: string): Promise<void> {
    if (!volumeName.startsWith(AGENT_ENVIRONMENT_VOLUME_PREFIX)) {
      return;
    }

    try {
      await this.docker.getVolume(volumeName).remove();
    } catch (error: unknown) {
      const err = error as { statusCode?: number; message?: string };

      if (err.statusCode !== 404) {
        this.logger.warn(`Failed to remove environment volume ${volumeName}: ${err.message}`);
      }
    }
  }

  /**
   * Drop entries that cannot be represented safely (invalid names, NUL in values) instead of failing
   * the whole update; the worker entrypoint would ignore them anyway.
   */
  sanitizeEnvironment(env: Record<string, string>): Record<string, string> {
    const sanitized: Record<string, string> = {};

    for (const [key, value] of Object.entries(env)) {
      try {
        assertValidEnvironmentVariableName(key);
      } catch {
        this.logger.warn('Skipping environment variable with an invalid name');
        continue;
      }

      if (value.includes('\0')) {
        this.logger.warn(`Skipping environment variable ${key}: value contains a NUL character`);
        continue;
      }

      sanitized[key] = value;
    }

    return sanitized;
  }

  mergeEnvironment(
    current: Record<string, string>,
    changes: Record<string, string | undefined> | undefined,
  ): Record<string, string> {
    const merged: Record<string, string> = { ...current };

    for (const [key, value] of Object.entries(changes ?? {})) {
      if (value === undefined) {
        delete merged[key];
      } else {
        merged[key] = value == null ? '' : String(value);
      }
    }

    return this.sanitizeEnvironment(merged);
  }

  async readEnvironmentOverlay(container: Docker.Container, guestRoot = ''): Promise<Record<string, string>> {
    let archiveStream: NodeJS.ReadableStream;

    try {
      archiveStream = await container.getArchive({ path: `${guestRoot}${AGENT_ENVIRONMENT_FILE_PATH}` });
    } catch (error: unknown) {
      if ((error as { statusCode?: number }).statusCode === 404) {
        return {};
      }

      throw error;
    }

    const archive = await readStreamWithLimit(archiveStream, AGENT_ENVIRONMENT_FILE_MAX_BYTES + 64 * 1024);

    return parseEnvironmentFile(extractFirstFileFromTar(archive));
  }

  async writeEnvironmentOverlay(
    container: Docker.Container,
    env: Record<string, string>,
    guestRoot = '',
  ): Promise<void> {
    const content = serializeEnvironmentFile(env);

    if (content.length > AGENT_ENVIRONMENT_FILE_MAX_BYTES) {
      throw new Error(`Agent environment exceeds ${AGENT_ENVIRONMENT_FILE_MAX_BYTES} bytes`);
    }

    await container.putArchive(buildSingleFileTar(AGENT_ENVIRONMENT_FILE_NAME, content), {
      path: `${guestRoot}${AGENT_ENVIRONMENT_MOUNT_TARGET}`,
    });
  }

  cacheEnvironmentOverlay(containerId: string, env: Record<string, string> | null): void {
    this.environmentOverlayCache.set(containerId, {
      env,
      expiresAt: Date.now() + ENVIRONMENT_OVERLAY_TTL_MS,
    });
  }

  invalidateEnvironmentOverlayCache(containerId: string): void {
    for (const key of this.environmentOverlayCache.keys()) {
      if (key === containerId || key.startsWith(containerId) || containerId.startsWith(key)) {
        this.environmentOverlayCache.delete(key);
      }
    }
  }
}
