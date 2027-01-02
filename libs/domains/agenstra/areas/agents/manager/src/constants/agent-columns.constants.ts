/**
 * Columns of the table `agents` for what belongs to the assistant of an environment. The names are from the time when
 * there was only one assistant. They are stored, so they stay.
 */
export const ASSISTANT_COLUMNS = {
  serverPassword: 'opencode_server_password',
  userConfig: 'opencode_user_config',
  userOverrides: 'opencode_user_overrides',
  userSecrets: 'opencode_user_secrets',
  sessions: 'acp_sessions',
  sessionContainerId: 'acp_session_container_id',
} as const;
