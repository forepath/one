/** Secrets for the network access of an environment. */
export const NETWORK_KEYS = ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS'] as const;
/** Time without typing until a catalog is searched. */
export const CATALOG_SEARCH_DELAY_MS = 300;
export const CATALOG_SEARCH_LIMIT = 20;
export const SHARE_OPTIONS = ['manual', 'auto', 'disabled'] as const;
export const UPDATE_OPTIONS = ['true', 'false', 'notify'] as const;
export const AGENT_MODES = ['primary', 'subagent', 'all'] as const;
export const MCP_TYPES = ['local', 'remote'] as const;
export const WEBSEARCH_PROVIDERS = ['exa', 'firecrawl', 'parallel', 'tavily', 'random'] as const;
export const PERMISSION_EFFECTS = ['ask', 'allow', 'deny'] as const;
export const POLICY_EFFECTS = ['allow', 'deny'] as const;
export const POLICY_ACTIONS = ['provider.use', 'permission'] as const;
