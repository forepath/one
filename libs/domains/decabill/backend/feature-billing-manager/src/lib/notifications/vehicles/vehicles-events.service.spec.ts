import { VehiclesEventsService } from './vehicles-events.service';

describe('VehiclesEventsService', () => {
  const events = { publish: jest.fn() };
  const service = new VehiclesEventsService(events as never);

  beforeEach(() => events.publish.mockClear());

  it('sends the event with its data and the customer', () => {
    service.publish('vehicle.created', { id: 'record-1' }, 'user-1');

    expect(events.publish).toHaveBeenCalledWith('vehicle.created', { id: 'record-1' }, 'user-1');
  });
});
