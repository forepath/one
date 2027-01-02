import { toImportConfigEvent } from './context-import-events.utils';

describe('toImportConfigEvent', () => {
  it('describes the import without its query and the text of the error', () => {
    const event = toImportConfigEvent({
      id: 'import-1',
      atlassianConnectionId: 'connection-1',
      provider: 'atlassian',
      importKind: 'jira',
      clientId: 'client-1',
      enabled: true,
      jql: 'never',
      lastError: 'never',
      lastRunAt: new Date('2026-12-01T10:00:00.000Z'),
    } as never);

    expect(event).toEqual({
      clientId: 'client-1',
      data: {
        id: 'import-1',
        connectionId: 'connection-1',
        provider: 'atlassian',
        importKind: 'jira',
        clientId: 'client-1',
        enabled: true,
        lastRunAt: '2026-12-01T10:00:00.000Z',
        hasError: true,
      },
    });
  });
});
