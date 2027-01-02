/**
 * How messages reach an assistant. The console and API clients know these names, so they never change, even though one
 * of them contains the name of a product.
 */
export const AGENT_TRANSPORTS = ['opencode-http', 'http'] as const;
export type AgentTransport = (typeof AGENT_TRANSPORTS)[number];
