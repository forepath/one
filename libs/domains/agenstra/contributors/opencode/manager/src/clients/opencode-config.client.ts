import { isDeepStrictEqual } from 'node:util';

import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { OPENCODE_GLOBAL_CONFIG_PATH, OPENCODE_HTTP_REQUEST_TIMEOUT_MS } from '../constants/opencode.constants';
import { OPENCODE_SETTINGS } from '../constants/opencode.settings';
import type { GlobalConfigPatchResult } from '../types/opencode-config.types';
import { watchOpencodeGlobalDisposed } from '../utils/opencode-global-reload.utils';

import { OpenCodeServerClient } from './opencode-server.client';

/** Reads and changes the configuration of a running OpenCode, and waits until a change is in force. */
@Injectable()
export class OpenCodeConfigClient {
  private readonly logger = new Logger(OpenCodeConfigClient.name);

  constructor(private readonly server: OpenCodeServerClient) {}

  async fetchJson<T>(agentId: string, containerId: string, path: string, init: RequestInit): Promise<T> {
    const { baseUrl, authorization } = await this.server.resolveConnection(agentId, containerId);
    const headers = new Headers(init.headers);

    headers.set('Authorization', authorization);
    headers.set('Accept', 'application/json');

    const response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
      ...init,
      headers,
      signal: init.signal ?? AbortSignal.timeout(OPENCODE_HTTP_REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const detail = body || response.statusText;

      throw new BadRequestException(`OpenCode MCP request failed (${response.status}): ${detail}`);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text().catch(() => '');

    if (!text) {
      return undefined as T;
    }

    return JSON.parse(text) as T;
  }

  /**
   * `PATCH /global/config`, then, when the config really changed, wait until OpenCode disposed its instances: it
   * answers the PATCH first and disposes them in the background, and until then requests still reach the old
   * instance with the old config. The new instance is bootstrapped right away (not awaited).
   */
  async patchGlobalConfig(
    agentId: string,
    containerId: string,
    body: unknown,
    before: unknown,
  ): Promise<GlobalConfigPatchResult> {
    const { baseUrl, authorization } = await this.server.resolveConnection(agentId, containerId);
    const client = await this.server.getClient(agentId, containerId).catch(() => null);
    // Subscribe before the PATCH so the disposal event cannot be missed.
    const watch = client ? await watchOpencodeGlobalDisposed(client).catch(() => null) : null;

    try {
      const response = await fetch(`${baseUrl.replace(/\/$/, '')}${OPENCODE_GLOBAL_CONFIG_PATH}`, {
        method: 'PATCH',
        signal: AbortSignal.timeout(OPENCODE_HTTP_REQUEST_TIMEOUT_MS),
        headers: {
          Authorization: authorization,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');

        return { ok: false, status: response.status, statusText: response.statusText, bodyText };
      }

      await response.body?.cancel().catch(() => undefined);

      // OpenCode only reloads when the stored config changed (an identical PATCH keeps the instances).
      const after = await this.fetchJson<unknown>(agentId, containerId, OPENCODE_GLOBAL_CONFIG_PATH, {
        method: 'GET',
      }).catch(() => undefined);
      const applied: GlobalConfigPatchResult = { ok: true, status: response.status, statusText: '', bodyText: '' };

      if (after !== undefined && isDeepStrictEqual(after, before)) {
        return applied;
      }

      const timeoutMs = OPENCODE_SETTINGS.values.configReloadTimeoutMs;

      if (!watch) {
        this.logger.warn(`OpenCode event stream of agent ${agentId} unavailable; not waiting for the config reload`);
      } else if (!(await watch.waitForDisposed(timeoutMs))) {
        this.logger.warn(`OpenCode did not reload the instances of agent ${agentId} within ${timeoutMs} ms`);
      }

      this.server.reloadInstance(agentId, containerId);

      return applied;
    } finally {
      watch?.close();
    }
  }
}
