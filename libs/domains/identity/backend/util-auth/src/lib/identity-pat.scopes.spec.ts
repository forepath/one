import { parsePatScope } from '@forepath/shared/backend/util-access';

import { IDENTITY_PAT_SCOPES, isAdminPatScope, isAdminReadPatScope } from './identity-pat.scopes';

describe('IDENTITY_PAT_SCOPES', () => {
  it('has unique entries', () => {
    expect(new Set(IDENTITY_PAT_SCOPES).size).toBe(IDENTITY_PAT_SCOPES.length);
  });

  it('matches the expected shared catalog', () => {
    expect(IDENTITY_PAT_SCOPES).toEqual([
      'users:admin',
      'webhooks:admin',
      'updates:admin',
      'queues:read',
      'queues:admin',
      'mcp:write',
    ]);
  });

  it('only contains pattern-conformant scopes', () => {
    expect(IDENTITY_PAT_SCOPES.every((scope) => parsePatScope(scope) !== undefined)).toBe(true);
  });
});

describe('isAdminPatScope', () => {
  it('detects admin level scopes', () => {
    expect(isAdminPatScope('users:admin')).toBe(true);
    expect(isAdminPatScope('clients:write')).toBe(false);
    expect(isAdminPatScope('admin')).toBe(false);
  });

  it('counts reading the queues as one, because only administrators see them', () => {
    expect(isAdminPatScope('queues:read')).toBe(true);
    expect(isAdminReadPatScope('queues:read')).toBe(true);
    expect(isAdminReadPatScope('queues:admin')).toBe(false);
  });

  it('treats namespaced :admin scopes as admin scopes', () => {
    expect(isAdminPatScope('websocket:clients:admin')).toBe(true);
    expect(isAdminPatScope('websocket:clients:write')).toBe(false);
  });
});
