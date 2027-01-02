import { NotFoundException } from '@nestjs/common';

import { isAgentGoneError, isAgentGoneMessage, toSyncSummary } from './opencode-sync-target.utils';

describe('sync targets', () => {
  const agentId = '5bd368c5-164f-48e4-99c7-f7faf8a1b3e2';

  it('matches only the manager wording for this exact agent', () => {
    expect(isAgentGoneMessage(`Agent with ID '${agentId}' not found`, agentId)).toBe(true);
    expect(isAgentGoneMessage(`Agent with ID ${agentId} not found`, agentId)).toBe(true);
    expect(isAgentGoneMessage("Agent with ID '00000000-0000-4000-8000-000000000000' not found", agentId)).toBe(false);
    expect(isAgentGoneMessage('Cannot GET /api/agents/x/opencode/config', agentId)).toBe(false);
    expect(isAgentGoneError(new Error(`Agent with ID '${agentId}' not found`), agentId)).toBe(false);
  });

  it('recognises the error for this environment', () => {
    expect(isAgentGoneError(new NotFoundException(`Agent with ID '${agentId}' not found`), agentId)).toBe(true);
  });

  it('waits while there is no target, and hides an empty list of models', () => {
    expect(toSyncSummary(null)).toEqual({
      syncStatus: 'pending',
      desiredRevision: undefined,
      appliedRevision: undefined,
      lastError: null,
      lastSyncedAt: null,
      unavailableModels: null,
    });
    expect(toSyncSummary({ syncStatus: 'synced', unavailableModels: [] } as never)).toMatchObject({
      syncStatus: 'synced',
      unavailableModels: null,
    });
  });
});
