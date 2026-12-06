import type { RequestWithUser } from '@forepath/identity/backend';
import { ForbiddenException } from '@nestjs/common';

import { assertAgentGrantPatScopes, requiredScopesForAgentGrants } from './agent-grant-scopes.utils';

const patRequest = (scopes: string[]): RequestWithUser =>
  ({ user: { id: 'user-1', roles: ['user'], amr: ['pat'], scopes } }) as unknown as RequestWithUser;

describe('requiredScopesForAgentGrants', () => {
  it('maps every granted operation to the mirrored domain scope', () => {
    expect(
      requiredScopesForAgentGrants({
        allowedContentWrites: ['ticket.create', 'ticket.comment', 'page.update', 'plan.update'],
        allowedDeploymentOperations: ['deployment.trigger', 'deployment.cancel'],
        allowedHandoffAgentIds: ['agent-2'],
        vcsWrite: true,
      }),
    ).toEqual([
      'agent_chats:write',
      'agent_vcs:write',
      'agents:read',
      'deployments:write',
      'knowledge:write',
      'tickets:write',
    ]);
  });

  it('requires nothing for empty grants and ignores unknown entries', () => {
    expect(requiredScopesForAgentGrants({})).toEqual([]);
    expect(
      requiredScopesForAgentGrants({
        allowedContentWrites: [],
        allowedDeploymentOperations: [42, 'unknown.op'],
        allowedHandoffAgentIds: [],
        vcsWrite: false,
      }),
    ).toEqual([]);
  });
});

describe('assertAgentGrantPatScopes', () => {
  const grant = { allowedContentWrites: ['page.create'], allowedDeploymentOperations: ['deployment.trigger'] };

  it('rejects PAT callers missing a mirrored scope', () => {
    expect(() => assertAgentGrantPatScopes(patRequest(['knowledge:write']), grant)).toThrow(ForbiddenException);
    expect(() => assertAgentGrantPatScopes(patRequest(['knowledge:write']), grant)).toThrow(/deployments:write/);
  });

  it('accepts PAT callers holding every scope (higher levels included)', () => {
    expect(() => assertAgentGrantPatScopes(patRequest(['knowledge:write', 'deployments:admin']), grant)).not.toThrow();
  });

  it('leaves interactive sessions, the API key and missing requests alone', () => {
    const session = { user: { id: 'user-1', roles: ['user'], amr: ['pwd'] } } as unknown as RequestWithUser;
    const apiKey = { apiKeyAuthenticated: true } as unknown as RequestWithUser;

    expect(() => assertAgentGrantPatScopes(session, grant)).not.toThrow();
    expect(() => assertAgentGrantPatScopes(apiKey, grant)).not.toThrow();
    expect(() => assertAgentGrantPatScopes(undefined, grant)).not.toThrow();
  });

  it('does not require any scope when nothing is granted', () => {
    expect(() => assertAgentGrantPatScopes(patRequest([]), {})).not.toThrow();
  });
});
