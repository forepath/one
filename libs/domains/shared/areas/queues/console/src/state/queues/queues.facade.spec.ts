import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import { createTestOverview } from '../../testing/queues.testing';

import { QueuesActions } from './queues.actions';
import { QueuesFacade } from './queues.facade';
import { INITIAL_QUEUES_STATE } from './queues.reducer';

describe('QueuesFacade', () => {
  const overview = createTestOverview();
  const query = { queue: 'billing', state: null, name: '', limit: 50, offset: 0 };
  let facade: QueuesFacade;
  let dispatch: jest.SpyInstance;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [QueuesFacade, provideMockStore({ initialState: { queues: { ...INITIAL_QUEUES_STATE, overview } } })],
    });
    facade = TestBed.inject(QueuesFacade);
    dispatch = jest.spyOn(TestBed.inject(MockStore), 'dispatch');
  });

  it('shows the state', () => {
    expect(facade.overview()).toBe(overview);
    expect(facade.jobs()).toBeNull();
    expect(facade.isStarting()).toBe(false);
  });

  it('turns every call into its action', () => {
    facade.loadOverview();
    facade.loadSchedules();
    facade.loadJobs(query);
    facade.openJob('billing', '1');
    facade.closeJob();
    facade.retryJob('billing', '1');
    facade.runSchedule('dunning');

    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
      QueuesActions.loadOverview(),
      QueuesActions.loadSchedules(),
      QueuesActions.loadJobs({ query }),
      QueuesActions.loadJob({ queue: 'billing', id: '1' }),
      QueuesActions.closeJob(),
      QueuesActions.retryJob({ queue: 'billing', id: '1' }),
      QueuesActions.runSchedule({ name: 'dunning' }),
    ]);
  });
});
