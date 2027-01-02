import { observedEventOf, observedMessageOf } from './observed-events.utils';

describe('observed events', () => {
  const part = (value: object) => observedEventOf({ type: 'message.part.updated', properties: { part: value } });

  it('reads messages', () => {
    expect(observedMessageOf({ id: 'm', sessionID: 's', role: 'assistant', parentID: 'p' })).toEqual({
      id: 'm',
      sessionId: 's',
      role: 'assistant',
      parentId: 'p',
    });
    expect(observedMessageOf({ id: 'm', role: 'user' })).toBeNull();
  });

  it('reads texts and tool calls with the session they have started', () => {
    expect(part({ type: 'text', messageID: 'm', text: 'hi' })).toEqual({ type: 'text', messageId: 'm', text: 'hi' });
    expect(
      part({
        type: 'tool',
        id: 'p1',
        messageID: 'm',
        sessionID: 's',
        tool: 'task',
        state: { status: 'running', input: { a: 1 }, metadata: { sessionId: 'child' } },
      }),
    ).toEqual({
      type: 'toolCall',
      call: {
        callId: 'p1',
        messageId: 'm',
        sessionId: 's',
        tool: 'task',
        running: true,
        input: { a: 1 },
        childSessionId: 'child',
      },
    });
  });

  it('ignores everything else', () => {
    expect(observedEventOf({ type: 'session.idle', properties: {} })).toBeNull();
    expect(part({ type: 'text', text: 'no message' })).toBeNull();
    expect(part({ type: 'reasoning', messageID: 'm' })).toBeNull();
    expect(observedEventOf(null)).toBeNull();
  });
});
