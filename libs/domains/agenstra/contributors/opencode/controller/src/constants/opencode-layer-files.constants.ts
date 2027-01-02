/**
 * Absolute container roots a **workspace** layer may write to. Workspace layers are edited by workspace managers and
 * are installed as root inside every agent of the workspace, so they must not reach credentials (`~/.ssh`, `.netrc`),
 * shell profiles or platform files (`/opt/agenstra`). Relative paths (agent workspace) are always allowed; arbitrary
 * absolute paths remain reserved for the admin-only global layer.
 */
export const WORKSPACE_LAYER_ABSOLUTE_ROOTS = ['/app', '/home/agenstra/.config/opencode', '/opt/skills'] as const;
