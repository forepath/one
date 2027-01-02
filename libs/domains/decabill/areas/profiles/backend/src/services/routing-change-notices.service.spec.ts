import { RoutingChangeNoticesService } from './routing-change-notices.service';

describe('RoutingChangeNoticesService', () => {
  const emails = { send: jest.fn() };
  const service = new RoutingChangeNoticesService(emails as never);
  const route = (email: string) => ({ email, cc: [] });

  beforeEach(() => jest.resetAllMocks());

  it('warns the earlier address about every group that goes elsewhere', async () => {
    await service.announceProfile(
      'u1',
      { sales: route('a@example.com') },
      { sales: route('b@example.com') },
      'old@x.de',
    );

    expect(emails.send).toHaveBeenCalledWith('u1', ['sales'], 'old@x.de', undefined);
  });

  it('is quiet when nothing changed', async () => {
    await service.announceProfile('u1', { sales: route('a@example.com') }, { sales: route('A@example.com') });
    await service.announceReference({ userId: 'u1', value: 'PO-1' }, null, null);

    expect(emails.send).not.toHaveBeenCalled();
  });

  it('names the reference, whose route also takes emails about payments', async () => {
    await service.announceReference({ userId: 'u1', value: 'PO-1' }, null, route('a@example.com'));

    expect(emails.send).toHaveBeenCalledWith('u1', ['invoicing', 'payments'], null, 'PO-1');
  });

  it('never fails because of the warning', async () => {
    emails.send.mockRejectedValue(new Error('queue down'));

    await expect(service.announceProfile('u1', null, { sales: route('a@example.com') })).resolves.toBeUndefined();
  });
});
