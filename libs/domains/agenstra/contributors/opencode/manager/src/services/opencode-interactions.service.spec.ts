import { asServerClient, fakeServerClient } from '../testing/opencode.testing';

import { OpenCodeInteractionsService } from './opencode-interactions.service';

describe('OpenCodeInteractionsService', () => {
  const key = { agentId: 'agent-1', containerId: 'container-1' };
  let reply: jest.Mock;
  let fetchMock: jest.SpyInstance;
  let service: OpenCodeInteractionsService;

  beforeEach(() => {
    reply = jest.fn().mockResolvedValue({});
    fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
    service = new OpenCodeInteractionsService(
      asServerClient(fakeServerClient({ postSessionIdPermissionsPermissionId: reply })),
    );
  });

  afterEach(() => fetchMock.mockRestore());

  const settle = () => new Promise((resolve) => setImmediate(resolve));

  it('answers permissions in their session; "always" also answers the other ones of the agent', async () => {
    service.trackPendingInteraction('agent-1', 'p1', 's1', 'permission');
    service.trackPendingInteraction('agent-1', 'p2', 's1', 'permission');
    service.trackPendingInteraction('agent-1', 'q1', 's1', 'question');
    service.trackPendingInteraction('agent-2', 'p3', 's1', 'permission');

    await expect(service.replyPermission('agent-1', 'container-1', 'p1', 'always')).resolves.toEqual(['p1', 'p2']);
    expect(reply).toHaveBeenCalledWith({
      path: { id: 's1', permissionID: 'p1' },
      body: { response: 'always' },
    });
  });

  it('accepts requests that OpenCode has already cleared, but no other error', async () => {
    reply.mockResolvedValueOnce({ error: { message: 'Permission request not found: p1' } });
    await expect(service.replyPermission('agent-1', 'container-1', 'p1', 'once', 's1')).resolves.toEqual(['p1']);

    reply.mockResolvedValueOnce({ error: { message: 'boom' } });
    await expect(service.replyPermission('agent-1', 'container-1', 'p1', 'once', 's1')).rejects.toThrow(
      'OpenCode permission reply failed: boom',
    );
  });

  it('refuses answers of the wrong kind or session', async () => {
    service.trackPendingInteraction('agent-1', 'p1', 's1', 'permission');
    service.trackPendingInteraction('agent-1', 'q1', 's1', 'question');

    await expect(service.replyPermission('agent-1', 'container-1', 'q1', 'once')).rejects.toThrow('as a question');
    await expect(service.replyQuestion('agent-1', 'container-1', 'p1', ['a'], false)).rejects.toThrow(
      'as a permission',
    );
    await expect(service.replyPermission('agent-1', 'container-1', 'p1', 'once', 's2')).rejects.toThrow('sessionId');
    await expect(service.replyQuestion('agent-1', 'container-1', 'q1', ['a'], false, 's2')).rejects.toThrow(
      'sessionId',
    );
    await expect(service.replyQuestion('agent-1', 'container-1', 'q1', [], false)).rejects.toThrow('at least one');
    expect(reply).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers and rejects questions', async () => {
    await expect(service.replyQuestion('agent-1', 'container-1', 'q/1', ['a'], false)).resolves.toEqual(['q/1']);
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://opencode/question/q%2F1/reply',
      expect.objectContaining({ body: JSON.stringify({ answers: [['a']] }) }),
    );
    await service.replyQuestion('agent-1', 'container-1', 'q1', undefined, true);
    expect(fetchMock).toHaveBeenLastCalledWith('http://opencode/question/q1/reject', expect.anything());
  });

  it('allows everything in automations and only reading in plans', async () => {
    const answers = () => reply.mock.calls.map(([{ path, body }]) => [path.permissionID, body.response]);

    for (const id of ['auto', 'read', 'edit', 'unknown']) {
      service.trackPendingInteraction('agent-1', id, `s-${id}`, 'permission');
    }

    service.autoReplyPlanInteraction(key, 'edit', 'permission', 'edit');
    service.autoReplyPlanInteraction(key, 'unknown', 'permission', undefined);
    service.autoReplyPlanInteraction(key, 'read', 'permission', 'read');
    await settle();
    expect(answers()).toEqual([
      ['edit', 'reject'],
      ['unknown', 'reject'],
      ['read', 'always'],
    ]);

    service.trackPendingInteraction('agent-1', 'auto', 's-auto', 'permission');
    service.autoReplyAutomationInteraction(key, 'auto', 'permission');
    service.autoReplyPlanInteraction(key, 'q1', 'question', undefined);
    await settle();
    expect(answers().at(-1)).toEqual(['auto', 'always']);
    expect(fetchMock).toHaveBeenCalledWith('http://opencode/question/q1/reject', expect.anything());
  });
});
