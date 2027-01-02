import { AgenstraEventsService } from './agenstra-events.service';

describe('AgenstraEventsService', () => {
  const delivery = { publish: jest.fn(), addListener: jest.fn() };
  const service = new AgenstraEventsService(delivery as never);

  it('sends events of a workspace and of the whole installation', () => {
    service.publish('ticket.created', { clientId: 'client-1', data: { id: 'ticket-1' } });
    service.publish('user.created', { data: { id: 'user-1' } });

    expect(delivery.publish.mock.calls).toEqual([
      [{ type: 'ticket.created', scopeKey: 'instance', clientId: 'client-1', data: { id: 'ticket-1' } }],
      [{ type: 'user.created', scopeKey: 'instance', clientId: undefined, data: { id: 'user-1' } }],
    ]);
  });

  it('tells listeners what happened where, until they stop', () => {
    const stop = jest.fn();
    const listener = jest.fn();

    delivery.addListener.mockReturnValue(stop);
    expect(service.addListener(listener)).toBe(stop);
    delivery.addListener.mock.calls[0][0]({ type: 'x.y', scopeKey: 'instance', clientId: 'client-1', data: { a: 1 } });
    expect(listener).toHaveBeenCalledWith('x.y', 'client-1', { a: 1 });
  });
});
