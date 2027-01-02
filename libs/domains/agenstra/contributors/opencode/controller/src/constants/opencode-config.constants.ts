/** Root keys whose changes are security relevant (policy, allow / deny lists, egress, message filters). */
export const AGENT_CONFIG_SECURITY_ROOT_KEYS = [
  'permissions',
  'experimental',
  'egress',
  'message_filters',
  'enabled_providers',
  'disabled_providers',
  'model_allow',
  'model_deny',
  'mcp_allow',
  'mcp_deny',
] as const;
