import { IdentityEventsService } from './identity-events.service';

describe('IdentityEventsService', () => {
  const events = { publish: jest.fn(), addListener: jest.fn() };
  const service = new IdentityEventsService(events);
  const data = { id: 'user-1' };

  beforeEach(() => events.publish.mockReset());

  it('announces changes of accounts for the whole installation', () => {
    service.publishUserCreated(data);
    service.publishUserUpdated(data);
    service.publishUserDeleted(data);
    service.publishMcpSettingsUpdated(data);
    expect(events.publish.mock.calls).toEqual([
      ['user.created', { data }],
      ['user.updated', { data }],
      ['user.deleted', { data }],
      ['mcp.settings_updated', { data }],
    ]);
  });

  it('announces changes of members in their workspace', () => {
    service.publishClientUserCreated(data, 'client-1');
    service.publishClientUserDeleted(data, 'client-1');
    expect(events.publish.mock.calls).toEqual([
      ['client_user.created', { clientId: 'client-1', data }],
      ['client_user.deleted', { clientId: 'client-1', data }],
    ]);
  });
});
