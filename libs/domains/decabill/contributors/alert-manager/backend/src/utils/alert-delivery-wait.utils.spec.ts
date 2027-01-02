import { alertDeliveryWaitMs } from './alert-delivery-wait.utils';

describe('waiting messages', () => {
  it('waits longer each time, spread between 5 and 30 seconds', () => {
    const random = jest.spyOn(Math, 'random');

    random.mockReturnValue(0);
    expect([0, 1, 2, 50].map(alertDeliveryWaitMs)).toEqual([5_000, 5_000, 5_000, 5_000]);
    random.mockReturnValue(1);
    expect([0, 1, 2, 50].map(alertDeliveryWaitMs)).toEqual([10_000, 20_000, 30_000, 30_000]);
    random.mockRestore();
  });
});
