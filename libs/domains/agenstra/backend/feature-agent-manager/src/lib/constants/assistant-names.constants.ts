/**
 * Names from the time when OpenCode was the only assistant. They are stored in databases, or the console, API clients,
 * deployments and repositories of users know them. So they stay, whatever assistants there are.
 */

/** Type of environments that name none. Rows in the database have it. */
export const DEFAULT_ASSISTANT_TYPE = 'opencode';

/** Columns of the table `agents` for what belongs to the assistant of an environment. */
export const ASSISTANT_COLUMNS = {
  serverPassword: 'opencode_server_password',
  userConfig: 'opencode_user_config',
  userOverrides: 'opencode_user_overrides',
  userSecrets: 'opencode_user_secrets',
  sessions: 'acp_sessions',
  sessionContainerId: 'acp_session_container_id',
} as const;

/** Socket message after the configuration of an environment was applied. */
export const ASSISTANT_CONFIG_SYNCED_MESSAGE = 'opencodeConfigSynced';

/** Variable with the image of the environments. The check of the isolation levels starts the same image. */
export const ASSISTANT_IMAGE_VARIABLE = 'OPENCODE_AGENT_DOCKER_IMAGE';

/** Part of the API: clients may compare the text. */
export const MODEL_REQUIRED_MESSAGE = 'model is required (OpenCode provider/model)';

/** Folders in which assistants keep their files in the repositories of users. */
export const ASSISTANT_RULE_FILE_PATTERN =
  /(^|\/)\.(cursor|agenstra|opencode|claude|windsurf|clinerules|github)\/rules?\//;
export const ASSISTANT_SKILL_FILE_PATTERN = /(^|\/)(\.opencode|\.claude|\.agenstra|\.cursor)\/skills?\//;
export const ASSISTANT_COMMAND_FILE_PATTERN = /(^|\/)(\.opencode|\.claude|\.agenstra)\/(commands?|agents?|prompts?)\//;
