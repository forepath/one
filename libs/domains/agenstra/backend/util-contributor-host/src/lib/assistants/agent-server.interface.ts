export interface AgentHealthOptions {
  /** Password of a container that was just created and is not stored yet. */
  password?: string;
  timeoutMs?: number;
}

/** Server of an assistant in a container. The screen of the container accepts the same sign-in. */
export interface AgentServer {
  /** Port in the container. */
  readonly port: number;

  /** What the container needs to start the server with this password. */
  getServerEnvironmentVariables(password: string): Record<string, string>;

  /** Resolves when the server answers, and throws when it takes too long. */
  waitForHealthy(agentId: string, containerId: string, options?: AgentHealthOptions): Promise<void>;

  /** Value of the `Authorization` header for servers in the container. */
  getAuthorization(agentId: string, containerId: string): Promise<string>;

  /** The container was restarted or replaced: drop what belongs to its old processes. */
  invalidateConnections(agentId: string): void;

  /** Whether the assistant is connected to this MCP server. */
  isToolServerConnected(agentId: string, containerId: string, name: string): Promise<boolean>;
}
