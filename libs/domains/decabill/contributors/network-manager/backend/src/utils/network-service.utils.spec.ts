import { serviceIds } from './network-service.utils';

it('names the service and its subscription', () => {
  expect(serviceIds({ item: { id: 'item-1', subscriptionId: 'sub-1' } } as never)).toEqual({
    subscriptionId: 'sub-1',
    itemId: 'item-1',
  });
});
