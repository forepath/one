import { toAgentConfigSyncFailedEvent, toAgentConfigUpdatedEvent, toSettingEvent } from './platform-events.utils';

describe('events of the configuration', () => {
  const update = {
    layer: 'global',
    clientId: null,
    changedRoots: ['model'],
    securityRootsChanged: [],
    locksChanged: false,
    secretKeysChanged: ['API_KEY'],
  } as const;

  it('belong to no workspace when they concern all', () => {
    expect(toAgentConfigUpdatedEvent(update as never)).toEqual({
      clientId: undefined,
      data: { ...update, changedFiles: [] },
    });
  });

  it('name the files that changed in a workspace', () => {
    const notice = { ...update, layer: 'workspace', clientId: 'client-1', changedFiles: ['AGENTS.md'] };

    expect(toAgentConfigUpdatedEvent(notice as never)).toMatchObject({
      clientId: 'client-1',
      data: { changedFiles: ['AGENTS.md'] },
    });
  });

  it('only have the code of a failure', () => {
    const failure = { clientId: 'client-1', agentId: 'agent-1', target: 'config', code: 'timeout', error: 'never' };

    expect(toAgentConfigSyncFailedEvent(failure as never)).toEqual({
      clientId: 'client-1',
      data: { clientId: 'client-1', agentId: 'agent-1', revision: null, target: 'config', code: 'timeout' },
    });
  });

  it.each([
    ['the installation', { layer: 'instance' }, undefined],
    ['a workspace', { layer: 'workspace', clientId: 'client-1' }, 'client-1'],
  ])('name a setting of %s without its value', (_label, place, clientId) => {
    const event = toSettingEvent({ key: 'SMTP_PASSWORD', isSecret: true, value: 'never', ...place } as never);

    expect(event.clientId).toBe(clientId);
    expect(event.data).toEqual({
      key: 'SMTP_PASSWORD',
      category: null,
      layer: place.layer,
      clientId: clientId ?? null,
      isSecret: true,
      updatedByUserId: null,
    });
  });
});
