/**
 * PAT scope access levels, lowest → highest. Scopes follow `<resource>:<level>`, where the resource may carry one
 * namespace segment (`<namespace>:<name>`, e.g. `websocket:clients:read`):
 *
 * - `read`  — read operations in non-admin scope
 * - `write` — all other non-admin operations (implies `read`)
 * - `admin` — operations reserved to admins and their UI / API (implies `write` and `read`)
 */
export const PAT_SCOPE_LEVELS = ['read', 'write', 'admin'] as const;
