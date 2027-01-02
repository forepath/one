/**
 * Names from the time when OpenCode was the only assistant. They are stored in databases, or the console, API clients,
 * deployments and repositories of users know them. So they stay, whatever assistants there are.
 */

/** Socket message after the configuration of an environment was applied. */
export const ASSISTANT_CONFIG_SYNCED_MESSAGE = 'opencodeConfigSynced';

/** Part of the API: clients may compare the text. */
export const MODEL_REQUIRED_MESSAGE = 'model is required (OpenCode provider/model)';

/** Folders in which assistants keep their files in the repositories of users. */
export const ASSISTANT_RULE_FILE_PATTERN =
  /(^|\/)\.(cursor|agenstra|opencode|claude|windsurf|clinerules|github)\/rules?\//;
export const ASSISTANT_SKILL_FILE_PATTERN = /(^|\/)(\.opencode|\.claude|\.agenstra|\.cursor)\/skills?\//;
export const ASSISTANT_COMMAND_FILE_PATTERN = /(^|\/)(\.opencode|\.claude|\.agenstra)\/(commands?|agents?|prompts?)\//;
