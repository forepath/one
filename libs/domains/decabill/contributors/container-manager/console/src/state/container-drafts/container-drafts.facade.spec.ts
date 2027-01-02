import { ContainerDraftsFacade } from './container-drafts.facade';

describe('ContainerDraftsFacade', () => {
  const files = { name: 'shop', composeYaml: 'services: {}', env: 'A=1' };
  let drafts: ContainerDraftsFacade;

  beforeEach(() => {
    jest.useFakeTimers();
    drafts = new ContainerDraftsFacade();
  });

  afterEach(() => jest.useRealTimers());

  it('gives a draft only to the service or the swarm it is for, once', () => {
    drafts.offerProject({ ...files, subscriptionId: 's1', itemId: 'i1' });
    drafts.offerStack({ ...files, swarmId: 'w1' });

    expect([drafts.takeProject('s1', 'i2'), drafts.takeProject('s2', 'i1'), drafts.takeStack('w2')]).toEqual([
      null,
      null,
      null,
    ]);
    expect([drafts.takeProject('s1', 'i1'), drafts.takeStack('w1')]).toEqual([
      expect.objectContaining(files),
      expect.objectContaining(files),
    ]);
    expect([drafts.takeProject('s1', 'i1'), drafts.takeStack('w1')]).toEqual([null, null]);
  });

  it('forgets drafts after a few minutes', () => {
    drafts.offerProject({ ...files, subscriptionId: 's1', itemId: 'i1' });
    drafts.offerStack({ ...files, swarmId: 'w1' });
    jest.advanceTimersByTime(5 * 60_000 + 1);

    expect([drafts.takeProject('s1', 'i1'), drafts.takeStack('w1')]).toEqual([null, null]);
  });
});
