/** A service whose server runs the command. */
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
   * bound with a quoted heredoc: pass only text that cannot contain the delimiter line, such as base64 lines.
   */
  input?: string;
  /**
   * SSH fallback: host to use (default: public IP of the server info snapshot) and how long to wait for sshd.
   * Omitted `waitForSshMs` means no reachability wait.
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

export interface SshExecResult {
  stdout: string;
  stderr: string;
  code: number | null;
}

export interface NodeExecResult extends SshExecResult {
  transport: NodeTransport;
  /** Agent only: output was capped (4 MiB per stream); SSH output is never capped. */
  truncated?: boolean;
}

/** Runs commands on servers: through the node agent when it is connected, otherwise over SSH. */
export interface NodeExecutionApi {
  exec(target: NodeExecutionTarget, command: string, options: NodeExecOptions): Promise<NodeExecResult>;
  /** Whether commands can run right now. */
  canExecute(target: NodeExecutionTarget, sshHost?: string): Promise<boolean>;
  /** Whether commands go through the node agent right now. */
  usesAgent(target: Pick<NodeExecutionTarget, 'id'>): Promise<boolean>;
  /** Port that the node agent listens on. Firewalls have to keep it open. */
  getAgentPort(): number;
}
