declare const DECABILL_NODE_AGENT_BUILD_VERSION: string | undefined;

/** Agent release (injected by the webpack build; `0.0.0` in tests and unbundled runs). */
export function agentVersion(): string {
  return typeof DECABILL_NODE_AGENT_BUILD_VERSION === 'string' && DECABILL_NODE_AGENT_BUILD_VERSION
    ? DECABILL_NODE_AGENT_BUILD_VERSION
    : '0.0.0';
}
