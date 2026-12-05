import { assertPatScopes, getUserFromRequest, type RequestWithUser } from '@forepath/identity/backend';

/** What a scheduled task or ticket automation lets the agent do unattended. */
export interface AgentGrantScopeInput {
  /** Content operations (`ticket.*`, `page.*`, `plan.*`). */
  allowedContentWrites?: readonly unknown[] | null;
  /** Deployment operations (`deployment.*`). */
  allowedDeploymentOperations?: readonly unknown[] | null;
  /** Agents a task run may hand work to. */
  allowedHandoffAgentIds?: readonly unknown[] | null;
  /** The grant lets the agent commit and push (ticket automation). */
  vcsWrite?: boolean;
}

/** Operation prefix → PAT scope of the resource the operation writes. */
const OPERATION_PREFIX_SCOPES: ReadonlyArray<readonly [string, string]> = [
  ['ticket.', 'tickets:write'],
  ['page.', 'knowledge:write'],
  ['plan.', 'agent_chats:write'],
  ['deployment.', 'deployments:write'],
];

/**
 * PAT scopes mirroring everything a task / automation grant lets the agent do: a token may not hand the agent
 * more than it could do itself. Unknown operations map to no scope (they are rejected or dropped by validation).
 */
export function requiredScopesForAgentGrants(input: AgentGrantScopeInput): string[] {
  const scopes = new Set<string>();
  const operations = [...(input.allowedContentWrites ?? []), ...(input.allowedDeploymentOperations ?? [])];

  for (const operation of operations) {
    if (typeof operation !== 'string') {
      continue;
    }

    const match = OPERATION_PREFIX_SCOPES.find(([prefix]) => operation.startsWith(prefix));

    if (match) {
      scopes.add(match[1]);
    }
  }

  if ((input.allowedHandoffAgentIds ?? []).length > 0) {
    scopes.add('agents:read');
  }

  if (input.vcsWrite) {
    scopes.add('agent_vcs:write');
  }

  return [...scopes].sort();
}

/**
 * Personal access tokens must hold the mirrored scope of every operation they grant (403 otherwise). Interactive
 * sessions and the API key are unaffected.
 */
export function assertAgentGrantPatScopes(req: RequestWithUser | undefined, input: AgentGrantScopeInput): void {
  const scopes = requiredScopesForAgentGrants(input);

  if (scopes.length === 0) {
    return;
  }

  assertPatScopes(getUserFromRequest(req || ({} as RequestWithUser)), ...scopes);
}
