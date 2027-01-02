import {
  toAgentChatProblemEvent,
  toAttachmentEvent,
  toChatMessageEvent,
  toChatPlanEvent,
  toChatSessionEvent,
  toMessageFilterEvent,
} from './chat-events.utils';

const AT = new Date('2026-12-01T10:00:00.000Z');

describe('events of chats', () => {
  it('have the message as it was sent', () => {
    const message = { agentId: 'agent-1', direction: 'incoming', source: 'user', message: 'Hello' } as const;

    expect(toChatMessageEvent('client-1', message)).toEqual({ clientId: 'client-1', data: message });
  });

  it('say why an agent could not go on', () => {
    const problem = { agentId: 'agent-1', message: 'broken', code: 'ACP_SESSION_FAILED' };

    expect(toAgentChatProblemEvent('client-1', problem)).toEqual({ clientId: 'client-1', data: problem });
  });

  it('say which filter changed a message', () => {
    const result = {
      agentId: 'agent-1',
      direction: 'incoming',
      status: 'dropped',
      filterType: 'regex',
      filterDisplayName: 'Secrets',
      wordCount: 2,
      charCount: 9,
    } as const;

    expect(toMessageFilterEvent('client-1', result)).toEqual({ clientId: 'client-1', data: result });
  });

  it('describe a chat, also when only its ids are left', () => {
    expect(toChatSessionEvent('client-1', { id: 'chat-1', agentId: 'agent-1', title: 'Plan', createdAt: AT })).toEqual({
      clientId: 'client-1',
      data: {
        id: 'chat-1',
        agentId: 'agent-1',
        title: 'Plan',
        kind: null,
        lastMessageAt: null,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: null,
      },
    });
    expect(toChatSessionEvent('client-1', { id: 'chat-1', agentId: 'agent-1' }).data).toMatchObject({ title: null });
  });

  it('describe a plan without its texts', () => {
    const event = toChatPlanEvent({
      id: 'plan-1',
      clientId: 'client-1',
      agentId: 'agent-1',
      chatId: 'chat-1',
      status: 'failed',
      phase: 'execute',
      failureCode: 'agent_provider_error',
      prompt: 'never',
      planMarkdown: 'never',
      failureMessage: 'never',
      createdByUserId: 'user-1',
      startedAt: AT,
    } as never);

    expect(event).toEqual({
      clientId: 'client-1',
      data: {
        id: 'plan-1',
        clientId: 'client-1',
        agentId: 'agent-1',
        chatId: 'chat-1',
        status: 'failed',
        phase: 'execute',
        failureCode: 'agent_provider_error',
        createdByUserId: 'user-1',
        startedAt: '2026-12-01T10:00:00.000Z',
        finishedAt: null,
      },
    });
  });

  it('describe a file without where it is stored', () => {
    const event = toAttachmentEvent({
      id: 'attachment-1',
      clientId: 'client-1',
      fileName: 'report.pdf',
      storageKey: 'never',
      createdAt: AT,
    } as never);

    expect(event).toMatchObject({
      clientId: 'client-1',
      data: { fileName: 'report.pdf', createdByUserId: null, createdAt: '2026-12-01T10:00:00.000Z' },
    });
    expect(JSON.stringify(event)).not.toContain('never');
  });
});
