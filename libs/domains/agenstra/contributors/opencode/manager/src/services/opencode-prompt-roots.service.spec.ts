import type { OpencodeClient } from '../types/opencode-sdk.types';

import type { OpenCodeEventsService } from './opencode-events.service';
import { OpenCodePromptRootsService } from './opencode-prompt-roots.service';

describe('OpenCodePromptRootsService', () => {
  let toolCalls: { observe: jest.Mock; registerPromptRoot: jest.Mock; registerMessageLookup: jest.Mock };
  let addTap: jest.Mock;
  let service: OpenCodePromptRootsService;

  beforeEach(() => {
    toolCalls = { observe: jest.fn(), registerPromptRoot: jest.fn(), registerMessageLookup: jest.fn() };
    addTap = jest.fn();
    service = new OpenCodePromptRootsService(toolCalls, { addTap } as unknown as OpenCodeEventsService);
  });

  it('feeds every worker event to the tool-call tracking', () => {
    const info = { id: 'msg-1', sessionID: 'ses-1', role: 'user' };

    addTap.mock.calls[0][0]('agent-1', { type: 'message.updated', properties: { info } });
    addTap.mock.calls[0][0]('agent-1', { type: 'session.idle', properties: { sessionID: 'ses-1' } });

    expect(toolCalls.observe.mock.calls).toEqual([
      ['agent-1', { type: 'message', message: { id: 'msg-1', sessionId: 'ses-1', role: 'user' } }],
    ]);
  });

  it('registers its own prompt message (earliest exact match) as root for the tickets it carries', async () => {
    const prompt = 'Context ticket: ctx-AbCdEfGhIjKlMnOpQrStUvWx\nDo it';
    const client = {
      session: {
        messages: jest.fn().mockResolvedValue({
          data: [
            { info: { id: 'msg-old', sessionID: 's', role: 'user' }, parts: [{ type: 'text', text: 'earlier' }] },
            { info: { id: 'msg-own', sessionID: 's', role: 'user' }, parts: [{ type: 'text', text: prompt }] },
            { info: { id: 'msg-copy', sessionID: 's', role: 'user' }, parts: [{ type: 'text', text: prompt }] },
          ],
        }),
      },
    };

    await service.registerPromptRoot(client as unknown as OpencodeClient, 'agent-1', 's', prompt);

    expect(toolCalls.registerPromptRoot).toHaveBeenCalledWith('agent-1', 's', 'msg-own', prompt);

    await service.registerPromptRoot(client as unknown as OpencodeClient, 'agent-1', 's', 'no ticket here');
    expect(client.session.messages).toHaveBeenCalledTimes(1);

    const lookup = toolCalls.registerMessageLookup.mock.calls[0][1];

    await expect(lookup('s')).resolves.toEqual(
      ['msg-old', 'msg-own', 'msg-copy'].map((id) => ({ id, sessionId: 's', role: 'user' })),
    );
  });
});
