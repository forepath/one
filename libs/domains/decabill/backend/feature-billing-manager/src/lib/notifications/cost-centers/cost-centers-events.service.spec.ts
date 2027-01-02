import { CostCentersEventsService } from './cost-centers-events.service';

describe('CostCentersEventsService', () => {
  const events = { publish: jest.fn() };
  const service = new CostCentersEventsService(events as never);

  beforeEach(() => events.publish.mockClear());

  it('sends the event with its data and the customer', () => {
    service.publish('cost_center.created', { id: 'record-1' }, 'user-1');

    expect(events.publish).toHaveBeenCalledWith('cost_center.created', { id: 'record-1' }, 'user-1');
  });
});
