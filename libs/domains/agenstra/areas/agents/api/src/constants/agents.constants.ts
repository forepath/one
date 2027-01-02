/**
 * Type of environments that name none. Rows in the database have it. The name is from the time when there was only one
 * assistant, and stays.
 */
export const DEFAULT_ASSISTANT_TYPE = 'opencode';

/** How the repository of a new environment starts. */
export const GitRepositorySetupMode = { CLONE: 'clone', EMPTY: 'empty' } as const;
export type GitRepositorySetupMode = (typeof GitRepositorySetupMode)[keyof typeof GitRepositorySetupMode];
