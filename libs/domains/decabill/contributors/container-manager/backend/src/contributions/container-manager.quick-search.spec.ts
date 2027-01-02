import { CONTAINER_QUICK_SEARCH } from './container-manager.quick-search';

describe('quick search of Containers', () => {
  it('finds swarms on their pages, with the permission of their lists', () => {
    expect(new Set(CONTAINER_QUICK_SEARCH.map(({ type }) => type))).toEqual(new Set(['container-manager.swarm']));
    expect(new Set(CONTAINER_QUICK_SEARCH.map(({ page }) => page))).toEqual(new Set(['swarms']));
    expect(new Set(CONTAINER_QUICK_SEARCH.flatMap(({ scopes }) => scopes))).toEqual(
      new Set(['subscriptions:read', 'subscriptions:admin']),
    );
  });
});
