export const NODE_AGENTS_SCOPES = [
  // Node agents: read = agent status and action history of the caller's services (no script output), admin = every
  // agent, script output, install / update / probe / revoke
  'nodes:read',
  'nodes:admin',
] as const;
