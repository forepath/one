import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { ContainerSwarmScheduleService } from './container-swarm-schedule.service';

describe('ContainerSwarmScheduleService', () => {
  const work = jest.fn().mockResolvedValue(undefined);
  let schedule: ContainerSwarmScheduleService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    schedule = new ContainerSwarmScheduleService();
    schedule.callWhenDue(work);
  });

  afterEach(() => jest.useRealTimers());

  it('looks at a swarm once for several changes', () => {
    schedule.trigger('s1');
    jest.advanceTimersByTime(400);
    schedule.trigger('s1');
    jest.advanceTimersByTime(400);
    expect(work).not.toHaveBeenCalled();
    jest.advanceTimersByTime(100);
    expect(work.mock.calls).toEqual([['s1']]);
  });

  it('keeps tenants apart', () => {
    void runWithTenantId('a', async () => schedule.trigger('s1', 10));
    void runWithTenantId('b', async () => schedule.trigger('s1', 10));
    jest.advanceTimersByTime(10);
    expect(work).toHaveBeenCalledTimes(2);
  });

  it('does nothing any more after the end', () => {
    schedule.trigger('s1');
    schedule.onModuleDestroy();
    jest.advanceTimersByTime(60_000);
    expect(work).not.toHaveBeenCalled();
  });
});
