import { MeteringEventsService } from './metering-events.service';

describe('MeteringEventsService', () => {
  const events = { publish: jest.fn() };
  const service = new MeteringEventsService(events as never);

  beforeEach(() => events.publish.mockClear());

  it('sends the event with its data and the customer', () => {
    service.publish('usage.recorded', { id: 'record-1' }, 'user-1');

    expect(events.publish).toHaveBeenCalledWith('usage.recorded', { id: 'record-1' }, 'user-1');
  });
});
