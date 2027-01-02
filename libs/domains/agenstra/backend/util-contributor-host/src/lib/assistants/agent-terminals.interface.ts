export interface AgentTerminalOptions {
  shell?: string;
  cols?: number;
  rows?: number;
}

export interface AgentTerminalCallbacks {
  onOutput: (data: string) => void;
  onClosed: () => void;
}

/** Terminals in the container. The agent manager chooses the session ids. */
export interface AgentTerminals {
  open(
    agentId: string,
    containerId: string,
    sessionId: string,
    options: AgentTerminalOptions,
    callbacks: AgentTerminalCallbacks,
  ): Promise<void>;
  write(sessionId: string, data: string): Promise<void>;
  resize(sessionId: string, cols: number, rows: number): Promise<void>;
  close(sessionId: string): Promise<void>;
}
