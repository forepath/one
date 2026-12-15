import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Injectable, Logger } from '@nestjs/common';

export interface NodeAgentBundle {
  content: Buffer;
  sha256: string;
  /** Release of the bundle (same build as the API). */
  version: string;
}

/**
 * The agent bundle shipped inside the billing API image (`node-agent/agent.cjs`, built from
 * `decabill-backend-node-agent`). Served to installers and self-updates; its sha256 is pinned in every installer.
 */
@Injectable()
export class NodeAgentBundleService {
  private readonly logger = new Logger(NodeAgentBundleService.name);
  private cached: Promise<NodeAgentBundle | null> | null = null;

  /** Candidate paths: explicit setting, image layout, local development build. */
  static candidatePaths(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): string[] {
    const explicit = env['BILLING_NODE_AGENT_BUNDLE_PATH']?.trim();

    return [
      ...(explicit ? [explicit] : []),
      join(cwd, 'node-agent', 'agent.cjs'),
      join(cwd, 'dist', 'apps', 'decabill', 'backend-node-agent', 'main.js'),
    ];
  }

  /** Null when no bundle is available (agent delivery then falls back to cloud-init delivery). */
  async get(): Promise<NodeAgentBundle | null> {
    if (!this.cached) {
      this.cached = this.load().then((bundle) => {
        if (!bundle) this.cached = null;

        return bundle;
      });
    }

    return await this.cached;
  }

  private async load(): Promise<NodeAgentBundle | null> {
    for (const path of NodeAgentBundleService.candidatePaths()) {
      try {
        const content = await readFile(path);

        return {
          content,
          sha256: createHash('sha256').update(content).digest('hex'),
          version: process.env['VERSION']?.trim() || '0.0.0',
        };
      } catch {
        // try the next candidate
      }
    }

    this.logger.warn('Node agent bundle not found; agent delivery is unavailable');

    return null;
  }
}
