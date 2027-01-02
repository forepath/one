export interface McpOAuthCallbackClaims {
  clientId: string;
  agentId: string;
  name: string;
  exp: number;
}

export interface McpOAuthExpectedFlow {
  /** The OAuth `state` the authorization server will echo to the callback. */
  state: string;
  /** Origin of the authorization endpoint; an RFC 9207 `iss` must be on this origin. */
  issuerOrigin: string;
}

/** Server of an environment that the user signs in to. */
export interface McpOAuthFlowTarget {
  clientId: string;
  agentId: string;
  serverName: string;
}

/** What the browser brings back. */
export interface McpOAuthCallbackAnswer {
  state?: string;
  /** Who answered, when the other side follows RFC 9207. */
  iss?: string;
}

export interface McpOAuthPendingFlow {
  issuerOrigin: string;
  expiresAt: Date | string;
}

/** What is needed of a request to find the address of the browser. */
export interface McpOAuthStartRequest {
  protocol: string;
  headers: Record<string, string | string[] | undefined> & { host?: string };
}

/** Query of the address to which the browser comes back. */
export interface McpOAuthCallbackQuery extends McpOAuthCallbackAnswer {
  code?: string;
  error?: string;
  errorDescription?: string;
  exp?: string;
  sig?: string;
}

/** Page for the browser. */
export interface McpOAuthCallbackResult {
  status: number;
  success: boolean;
  message: string;
}

/** Thrown when an MCP OAuth flow cannot be started or completed safely (message is safe to show to the user). */
export class McpOAuthFlowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'McpOAuthFlowError';
  }
}
