import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

import {
  generateSigningKeyPair,
  NODE_AGENT_RUNTIME_DIR,
  publicKeyFromPrivatePem,
  type ListenerInfo,
} from '@forepath/decabill/shared/util-node-agent-protocol';
import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';

import { ActionJournal } from './actions/action-journal';
import { ActionRunner } from './actions/action-runner';
import { runScript } from './actions/script-exec';
import { AGENT_EXIT_NO_RESTART, AgentConnection } from './connection/agent-connection';
import {
  loadAgentConfig,
  removeEnrollmentToken,
  resolveAgentPaths,
  writePrivateJson,
  type AgentConfig,
} from './config/agent-config';
import { AgentStateStore, type AgentState } from './config/agent-state';
import { enrollNode, EnrollmentRefusedError } from './enrollment/enrollment';
import { AgentListener } from './listener/agent-listener';
import { HostMetricsSampler } from './metrics/host-metrics';
import { installAgentUpdate } from './update/agent-update';
import { agentVersion } from './version';

const ENROLL_RETRY_MS = 15_000;
const ENROLLMENT_IDENTITY_FILE = 'enrollment-identity.json';

/**
 * Agent lifecycle: load the installer config, enroll once (identity key created locally, one-time token redeemed and
 * removed), start the TLS listener and keep the outbound session to Decabill.
 */
@Injectable()
export class NodeAgentService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(NodeAgentService.name);
  private connection: AgentConnection | null = null;
  private listener: AgentListener | null = null;
  private state: AgentState | null = null;
  private stopped = false;

  async onApplicationBootstrap(): Promise<void> {
    void this.run().catch((error: unknown) => {
      this.logger.error(`Agent stopped: ${(error as Error).message}`);
      this.exit(error instanceof EnrollmentRefusedError ? AGENT_EXIT_NO_RESTART : 1);
    });
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    this.connection?.stop();
    await this.listener?.stop();
  }

  private async run(): Promise<void> {
    const paths = resolveAgentPaths();
    const config = await loadAgentConfig(paths);
    const store = new AgentStateStore(paths);

    this.state = (await store.load()) ?? (await this.enroll(config, paths, store));

    if (this.state.tenantId !== config.tenantId) {
      throw new EnrollmentRefusedError('Enrolled tenant does not match the configured tenant');
    }

    this.logger.log(`Node ${this.state.nodeId} (agent ${agentVersion()})`);

    if (config.listenEnabled) {
      this.listener = new AgentListener({ port: config.listenPort, certDir: join(paths.stateDir, 'listener') }, () =>
        this.state
          ? {
              tenantId: this.state.tenantId,
              nodeId: this.state.nodeId,
              serverPublicKey: this.state.serverPublicKey,
              identityPrivateKeyPem: this.state.identityPrivateKeyPem,
            }
          : null,
      );
    }

    const journal = new ActionJournal(join(paths.stateDir, 'actions'));

    this.connection = new AgentConnection({
      config,
      getState: () => this.state as AgentState,
      saveState: async (next) => {
        await store.save(next);
        this.state = next;
      },
      runner: new ActionRunner(
        NODE_AGENT_RUNTIME_DIR,
        (id, payload, timeoutMs) => runScript(id, payload, { runtimeDir: NODE_AGENT_RUNTIME_DIR, timeoutMs }),
        journal,
      ),
      journal,
      metrics: new HostMetricsSampler(),
      agentVersion: agentVersion(),
      renewListener: this.listener ? (force) => this.renewListener(force) : undefined,
      installUpdate: (payload) =>
        installAgentUpdate({
          apiBaseUrl: config.apiBaseUrl,
          tenantId: config.tenantId,
          expectedSha256: payload.sha256,
        }),
      exit: (code) => this.exit(code),
    });

    if (!this.stopped) this.connection.start();
  }

  private async renewListener(force: boolean): Promise<ListenerInfo | undefined> {
    if (!this.listener) return undefined;

    return force || !this.listener.current ? await this.listener.start(force) : this.listener.current;
  }

  private async enroll(config: AgentConfig, paths: ReturnType<typeof resolveAgentPaths>, store: AgentStateStore) {
    for (;;) {
      try {
        const identity = await this.loadOrCreateEnrollmentIdentity(paths.stateDir);
        const state = await enrollNode({ config, agentVersion: agentVersion(), identity });

        await store.save(state);
        await rm(join(paths.stateDir, ENROLLMENT_IDENTITY_FILE), { force: true });
        await removeEnrollmentToken(paths);
        this.logger.log(`Enrolled as node ${state.nodeId}`);

        return state;
      } catch (error) {
        if (error instanceof EnrollmentRefusedError || this.stopped) throw error;

        this.logger.warn(`Enrollment failed, retrying: ${(error as Error).message}`);
        await new Promise((resolve) => setTimeout(resolve, ENROLL_RETRY_MS));
      }
    }
  }

  /** The identity key is persisted before enrolling: a retry after a lost response redeems with the same key. */
  private async loadOrCreateEnrollmentIdentity(
    stateDir: string,
  ): Promise<{ publicKey: string; privateKeyPem: string }> {
    const file = join(stateDir, ENROLLMENT_IDENTITY_FILE);

    try {
      const stored = JSON.parse(await readFile(file, 'utf8')) as { privateKeyPem?: string };

      if (stored.privateKeyPem) {
        return { publicKey: publicKeyFromPrivatePem(stored.privateKeyPem), privateKeyPem: stored.privateKeyPem };
      }
    } catch {
      // none yet
    }

    const identity = generateSigningKeyPair();

    await writePrivateJson(file, { privateKeyPem: identity.privateKeyPem });

    return identity;
  }

  private exit(code: number): void {
    // Let systemd decide: code 78 is listed in RestartPreventExitStatus, everything else restarts.
    setTimeout(() => process.exit(code), 100).unref?.();
  }
}
