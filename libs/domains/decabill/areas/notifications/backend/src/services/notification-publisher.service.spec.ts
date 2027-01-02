import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { NotificationPublisherService } from './notification-publisher.service';

describe('NotificationPublisherService', () => {
  const events = { publish: jest.fn(), addListener: jest.fn() };
  const service = new NotificationPublisherService(events);

  beforeEach(() => jest.clearAllMocks());

  it('sends events in the current tenant', () => {
    runWithTenantId('t1', () => service.publish('offer.sent', { id: 'o' }, 'u1'));
    expect(events.publish).toHaveBeenCalledWith({
      type: 'offer.sent',
      scopeKey: 't1',
      clientId: 'u1',
      data: { id: 'o' },
    });
  });

  it('sends events in the tenant of the record and names it first', () => {
    service.publishInTenant('t2', 'offer.sent', { id: 'o' });
    expect(events.publish).toHaveBeenCalledWith({
      type: 'offer.sent',
      scopeKey: 't2',
      clientId: undefined,
      data: { tenantId: 't2', id: 'o' },
    });
    expect(Object.keys(events.publish.mock.calls[0][0].data)).toEqual(['tenantId', 'id']);
  });

  it('tells listeners the name, tenant, data and customer', () => {
    const listener = jest.fn();

    service.addListener(listener);
    events.addListener.mock.calls[0][0]({ type: 'offer.sent', scopeKey: 't1', clientId: 'u1', data: { id: 'o' } });
    expect(listener).toHaveBeenCalledWith('offer.sent', 't1', { id: 'o' }, 'u1');
  });
});
