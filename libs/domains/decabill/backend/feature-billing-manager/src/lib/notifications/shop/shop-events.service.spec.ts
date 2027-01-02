import { ShopEventsService } from './shop-events.service';

describe('ShopEventsService', () => {
  const events = { publish: jest.fn() };
  const service = new ShopEventsService(events as never);

  beforeEach(() => events.publish.mockClear());

  it('sends the event with its data and the customer', () => {
    service.publish('article_order.created', { id: 'record-1' }, 'user-1');

    expect(events.publish).toHaveBeenCalledWith('article_order.created', { id: 'record-1' }, 'user-1');
  });
});
