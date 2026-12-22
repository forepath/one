import { Injectable, Logger } from '@nestjs/common';

import { SshExecutorService, type SshExecResult } from './ssh-executor.service';

const SSH_PORT = 22;
const SSH_USER = 'root';

/** Item fields the execution layer needs (any subscription item entity satisfies it). */
export interface NodeExecutionTarget {
  id: string;
  sshPrivateKey?: string | null;
  serverInfoSnapshot?: Record<string, unknown> | null;
}

export interface NodeExecOptions {
  /** What the command is for (node action history), e.g. `container-manager`, `addon-provision`. */
  purpose: string;
  /** Hard stop for the command (ms). */
  timeoutMs?: number;
  /**
   * `interactive` (default): a caller waits for diagnostics. `durable`: scripts that change the node (kept as history,
   * redelivered after reconnects).
   */
  mode?: 'interactive' | 'durable';
  /** Whole script with shebang (run from a private file) instead of a single command line. */
  script?: boolean;
  /**
   * Data for the command's stdin (not with `script`). SSH writes it to stdin; the agent protocol has no stdin, so it is
   * bound with a quoted heredoc ({@link withHeredocStdin}): pass only text that cannot contain the delimiter line, such
   * as base64 lines.
   */
  input?: string;
  /**
   * SSH fallback: host to use (default: public IP of the server info snapshot) and how long to wait for sshd.
   * Omitted `waitForSshMs` means no reachability wait (like a plain `SshExecutorService.exec`).
   */
  sshHost?: string;
  waitForSshMs?: number;
  /**
   * The command carries secrets (e.g. pre-shared keys relayed once): the node agent path runs it interactively (never
   * redelivered) and the stored action payload is purged as soon as the wait ends. SSH stores nothing.
   */
  sensitive?: boolean;
}

export type NodeTransport = 'agent' | 'ssh';

export interface NodeExecResult extends SshExecResult {
  transport: NodeTransport;
  /** Agent only: output was capped (4 MiB per stream); SSH output is never capped. */
  truncated?: boolean;
}

/** Node agent side of the execution layer, registered by the node agent module. */
export interface NodeAgentExecutionTransport {
  /** Whether the item's agent is enrolled and connected right now. */
  isOnline(subscriptionItemId: string): Promise<boolean>;
  exec(
    subscriptionItemId: string,
    command: string,
    options: NodeExecOptions,
  ): Promise<SshExecResult & { truncated?: boolean }>;
}

/** Thrown when neither the agent nor SSH can reach the node. */
export class NodeUnreachableError extends Error {
  constructor(subscriptionItemId: string) {
    super(`Service ${subscriptionItemId} is not reachable: no connected node agent and no SSH access`);
    this.name = 'NodeUnreachableError';
  }
}

/**
 * One way to run commands on a service's server: through the node agent when it is connected (no inbound SSH needed,
 * end-to-end encrypted), otherwise over SSH exactly as before. Global host singleton so contributor modules (Container
 * Manager, …) use it without importing the billing module.
 */
@Injectable()
export class NodeExecutionService {
  private readonly logger = new Logger(NodeExecutionService.name);
  private agentTransport: NodeAgentExecutionTransport | null = null;

  constructor(private readonly ssh: SshExecutorService) {}

  setAgentTransport(transport: NodeAgentExecutionTransport | null): void {
    this.agentTransport = transport;
  }

  /** Whether commands for this item go through its node agent right now (enrolled and connected). */
  async usesAgent(target: Pick<NodeExecutionTarget, 'id'>): Promise<boolean> {
    return await this.agentOnline(target.id);
  }

  /** Transport that would be used now; null when the node cannot be reached at all. */
  async transportFor(target: NodeExecutionTarget, sshHost?: string): Promise<NodeTransport | null> {
    if (await this.agentOnline(target.id)) return 'agent';

    return target.sshPrivateKey && (sshHost ?? snapshotPublicIp(target)) ? 'ssh' : null;
  }

  /** Whether commands can run on the node right now (agent connected, or SSH key and address known). */
  async canExecute(target: NodeExecutionTarget, sshHost?: string): Promise<boolean> {
    return (await this.transportFor(target, sshHost)) !== null;
  }

  async exec(target: NodeExecutionTarget, command: string, options: NodeExecOptions): Promise<NodeExecResult> {
    if (options.input !== undefined && options.script) {
      throw new Error('stdin input is only supported for command mode');
    }

    if (this.agentTransport && (await this.agentOnline(target.id))) {
      const { input, ...agentOptions } = options;
      const result = await this.agentTransport.exec(
        target.id,
        input !== undefined ? withHeredocStdin(command, input) : command,
        agentOptions,
      );

      return { ...result, transport: 'agent' };
    }

    const host = options.sshHost?.trim() || snapshotPublicIp(target);

    if (!target.sshPrivateKey || !host) {
      throw new NodeUnreachableError(target.id);
    }

    if (options.waitForSshMs !== undefined) {
      await this.ssh.waitUntilReachable(host, SSH_PORT, { timeoutMs: options.waitForSshMs });
    }

    const result = await this.ssh.exec(host, SSH_PORT, SSH_USER, target.sshPrivateKey, command, {
      commandTimeoutMs: options.timeoutMs,
      subscriptionItemId: target.id,
      ...(options.input !== undefined ? { input: options.input } : {}),
    });

    return { ...result, transport: 'ssh' };
  }

  private async agentOnline(subscriptionItemId: string): Promise<boolean> {
    if (!this.agentTransport) return false;

    try {
      return await this.agentTransport.isOnline(subscriptionItemId);
    } catch (error) {
      this.logger.warn(`Node agent status of ${subscriptionItemId} unavailable: ${(error as Error).message}`);

      return false;
    }
  }
}

/** Heredoc delimiter of {@link withHeredocStdin} (cannot appear in base64 text). */
export const HEREDOC_STDIN_DELIMITER = 'DECABILL_STDIN_EOF';

/**
 * `command` with `input` as its stdin through a quoted heredoc (no expansion inside), for transports without stdin.
 * Refuses input containing the delimiter line; a missing final newline is added (heredocs end lines with one).
 */
export function withHeredocStdin(command: string, input: string): string {
  const body = input.endsWith('\n') || input === '' ? input : `${input}\n`;

  if (body.split('\n').includes(HEREDOC_STDIN_DELIMITER)) {
    throw new Error('stdin input contains the heredoc delimiter');
  }

  return `exec 0<<'${HEREDOC_STDIN_DELIMITER}'\n${body}${HEREDOC_STDIN_DELIMITER}\n${command}`;
}

export function snapshotPublicIp(target: Pick<NodeExecutionTarget, 'serverInfoSnapshot'>): string | undefined {
  const ip = target.serverInfoSnapshot?.['publicIp'];

  return typeof ip === 'string' && ip.trim() ? ip.trim() : undefined;
}
