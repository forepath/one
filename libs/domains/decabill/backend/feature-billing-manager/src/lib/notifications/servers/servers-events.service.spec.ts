import { ServersEventsService } from './servers-events.service';

describe('ServersEventsService', () => {
  const events = { publish: jest.fn() };
  const service = new ServersEventsService(events as never);

  beforeEach(() => events.publish.mockClear());

  it('sends the event with its data and the customer', () => {
    service.publish('node_agent.offline', { id: 'record-1' }, 'user-1');

    expect(events.publish).toHaveBeenCalledWith('node_agent.offline', { id: 'record-1' }, 'user-1');
  });
});
