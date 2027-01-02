import { asServerClient, fakeServerClient } from '../testing/opencode.testing';

import { OpenCodeEventMapperService } from './opencode-event-mapper.service';
import type { OpenCodeEventsService } from './opencode-events.service';
import type { OpenCodeInteractionsService } from './opencode-interactions.service';
import { OpenCodeTurnStatusService } from './opencode-turn-status.service';

describe('OpenCodeTurnStatusService', () => {
  const key = { agentId: 'agent-1', containerId: 'container-1', resumeSessionSuffix: '-ticket-auto-loop' };
  const interactions = { trackPendingInteraction: jest.fn(), autoReplyAutomationInteraction: jest.fn() };

  function create(events: unknown[], promptAsync: jest.Mock): OpenCodeTurnStatusService {
    return new OpenCodeTurnStatusService(
      asServerClient(fakeServerClient({ session: { promptAsync } })),
      {
        subscribe: async function* () {
          yield* events;
        },
      } as unknown as OpenCodeEventsService,
      new OpenCodeEventMapperService({ publish: jest.fn().mockResolvedValue(undefined) }),
      interactions as unknown as OpenCodeInteractionsService,
    );
  }

  it('asks with a fixed format and answers requests itself', async () => {
    const promptAsync = jest.fn().mockResolvedValue({});
    const service = create(
      [
        { type: 'permission.asked', properties: { id: 'p1', sessionID: 's1', permission: 'bash' } },
        {
          type: 'message.part.updated',
          properties: {
            part: {
              id: 't1',
              sessionID: 's1',
              messageID: 'm1',
              type: 'tool',
              callID: 'c1',
              tool: 'StructuredOutput',
              state: { status: 'completed', input: { status: 'complete' }, output: '{"status":"complete"}' },
            },
          },
        },
        { type: 'session.idle', properties: { sessionID: 's1' } },
      ],
      promptAsync,
    );

    await expect(service.captureAutomationTurnStatus(key, 's1')).resolves.toBe('complete');
    expect(interactions.trackPendingInteraction).toHaveBeenCalledWith('agent-1', 'p1', 's1', 'permission');
    expect(interactions.autoReplyAutomationInteraction).toHaveBeenCalledWith(key, 'p1', 'permission');
    expect(promptAsync.mock.calls[0][0].body).toEqual(
      expect.objectContaining({
        agent: 'agenstra-automation',
        format: expect.objectContaining({ type: 'json_schema' }),
      }),
    );
  });

  it('never fails the turn', async () => {
    const refused = create([], jest.fn().mockResolvedValue({ error: { message: 'no' } }));
    const broken = create([], jest.fn().mockRejectedValue(new Error('gone')));

    await expect(refused.captureAutomationTurnStatus(key, 's1')).resolves.toBeUndefined();
    await expect(broken.captureAutomationTurnStatus(key, 's1')).resolves.toBeUndefined();
  });
});
