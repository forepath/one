import { getMissingPatScopes, parsePatScope, patScopeSatisfied, assertPatScopes } from './pat-scopes.utils';
import { UserRole } from './user-role.types';

describe('parsePatScope', () => {
  it('parses resource and level', () => {
    expect(parsePatScope('agent_files:write')).toEqual({ resource: 'agent_files', level: 'write' });
  });

  it.each(['clients', 'clients:pay', 'Clients:read', ':read', 'clients:read:extra', 'clients:*'])(
    'rejects non-conformant scope %s',
    (scope) => {
      expect(parsePatScope(scope)).toBeUndefined();
    },
  );
});

describe('patScopeSatisfied', () => {
  it('matches exact scopes', () => {
    expect(patScopeSatisfied(['clients:read'], 'clients:read')).toBe(true);
  });

  it('lets write imply read', () => {
    expect(patScopeSatisfied(['clients:write'], 'clients:read')).toBe(true);
  });

  it('lets admin imply write and read', () => {
    expect(patScopeSatisfied(['clients:admin'], 'clients:write')).toBe(true);
    expect(patScopeSatisfied(['clients:admin'], 'clients:read')).toBe(true);
  });

  it('never lets a lower level imply a higher one', () => {
    expect(patScopeSatisfied(['clients:read'], 'clients:write')).toBe(false);
    expect(patScopeSatisfied(['clients:write'], 'clients:admin')).toBe(false);
  });

  it('never crosses resources', () => {
    expect(patScopeSatisfied(['clients:admin'], 'agents:read')).toBe(false);
    expect(patScopeSatisfied(['agents:admin'], 'agent_files:read')).toBe(false);
  });

  it('only matches non-conformant required scopes exactly', () => {
    expect(patScopeSatisfied(['invoices:admin'], 'invoices:pay')).toBe(false);
    expect(patScopeSatisfied(['invoices:pay'], 'invoices:pay')).toBe(true);
  });
});

describe('getMissingPatScopes', () => {
  it('returns unsatisfied required scopes', () => {
    expect(getMissingPatScopes(['tickets:write'], ['tickets:read', 'attachments:read'])).toEqual(['attachments:read']);
  });
});

describe('namespaced resources (`<namespace>:<name>:<level>`)', () => {
  it('parses one namespace segment as part of the resource', () => {
    expect(parsePatScope('websocket:clients:read')).toEqual({ resource: 'websocket:clients', level: 'read' });
    expect(parsePatScope('websocket:status:write')).toEqual({ resource: 'websocket:status', level: 'write' });
  });

  it('rejects malformed namespaced scopes', () => {
    expect(parsePatScope('websocket:a:b:read')).toBeUndefined();
    expect(parsePatScope('websocket::read')).toBeUndefined();
    expect(parsePatScope(':clients:read')).toBeUndefined();
    expect(parsePatScope('websocket:Clients:read')).toBeUndefined();
    expect(parsePatScope('websocket:clients:delete')).toBeUndefined();
  });

  it('applies the level hierarchy within the namespaced resource only', () => {
    expect(patScopeSatisfied(['websocket:clients:write'], 'websocket:clients:read')).toBe(true);
    expect(patScopeSatisfied(['websocket:clients:read'], 'websocket:clients:write')).toBe(false);
    expect(patScopeSatisfied(['websocket:status:write'], 'websocket:clients:read')).toBe(false);
    // A plain resource of the same name is a different resource.
    expect(patScopeSatisfied(['clients:admin'], 'websocket:clients:read')).toBe(false);
    expect(patScopeSatisfied(['websocket:clients:write'], 'clients:read')).toBe(false);
  });
});

describe('assertPatScopes', () => {
  it('no-ops for password and API-key sessions', () => {
    expect(() =>
      assertPatScopes({ userId: 'u1', userRole: UserRole.USER, isApiKeyAuth: false, amr: ['pwd'] }, 'usage:write'),
    ).not.toThrow();
    expect(() => assertPatScopes({ isApiKeyAuth: true }, 'usage:write')).not.toThrow();
  });

  it('treats admin ⊇ write ⊇ read per resource', () => {
    const pat = (scopes: string[]) => ({
      userId: 'u1',
      userRole: UserRole.USER,
      isApiKeyAuth: false,
      amr: ['pat'],
      scopes,
    });

    expect(() => assertPatScopes(pat(['tickets:write']), 'tickets:read')).not.toThrow();
    expect(() => assertPatScopes(pat(['webhooks:admin']), 'webhooks:read')).not.toThrow();
    expect(() => assertPatScopes(pat(['tickets:read']), 'tickets:write')).toThrow(/Missing: tickets:write/);
    expect(() => assertPatScopes(pat(['tickets:admin']), 'webhooks:admin')).toThrow(/Missing: webhooks:admin/);
  });

  it('allows PAT sessions that include required scopes', () => {
    expect(() =>
      assertPatScopes(
        {
          userId: 'u1',
          userRole: UserRole.USER,
          isApiKeyAuth: false,
          amr: ['pat'],
          scopes: ['usage:write', 'tickets:read'],
        },
        'usage:write',
      ),
    ).not.toThrow();
  });

  it('throws when PAT session is missing required scopes', () => {
    expect(() =>
      assertPatScopes(
        {
          userId: 'u1',
          userRole: UserRole.USER,
          isApiKeyAuth: false,
          amr: ['pat'],
          scopes: ['tickets:read'],
        },
        'usage:write',
        'webhooks:admin',
      ),
    ).toThrow(/Insufficient token scope\. Missing: usage:write, webhooks:admin/);
  });
});
