import { CloudAccountsEventsService } from './cloud-accounts-events.service';

describe('CloudAccountsEventsService', () => {
  const events = { publish: jest.fn() };
  const service = new CloudAccountsEventsService(events as never);

  beforeEach(() => events.publish.mockClear());

  it('sends the event with its data and the customer', () => {
    service.publish('customer_cloud_account.locked', { id: 'record-1' }, 'user-1');

    expect(events.publish).toHaveBeenCalledWith('customer_cloud_account.locked', { id: 'record-1' }, 'user-1');
  });
});
