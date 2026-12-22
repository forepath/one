import {
  clearContributorNavigation,
  loadContributorNavigation,
  loadContributorNavigationFailure,
  loadContributorNavigationSuccess,
} from './contributor-navigation.actions';
import { contributorNavigationReducer, initialContributorNavigationState } from './contributor-navigation.reducer';

describe('contributorNavigationReducer', () => {
  const entry = {
    id: 'networks',
    label: 'Networks',
    icon: 'diagram-3',
    order: 10,
    moduleKey: 'interconnect',
    moduleName: 'interconnect',
  };

  it('stores the entries on success and marks the state loaded', () => {
    const loading = contributorNavigationReducer(initialContributorNavigationState, loadContributorNavigation());

    expect(loading.loading).toBe(true);

    const state = contributorNavigationReducer(
      loading,
      loadContributorNavigationSuccess({ navigation: { customer: [entry], admin: [] } }),
    );

    expect(state).toEqual({ customer: [entry], admin: [], loaded: true, loading: false, error: null });
  });

  it('tolerates malformed responses', () => {
    const state = contributorNavigationReducer(
      initialContributorNavigationState,
      loadContributorNavigationSuccess({ navigation: { customer: null, admin: undefined } as never }),
    );

    expect(state.customer).toEqual([]);
    expect(state.admin).toEqual([]);
  });

  it('keeps the last entries on failure and clears on sign-out', () => {
    const loaded = contributorNavigationReducer(
      initialContributorNavigationState,
      loadContributorNavigationSuccess({ navigation: { customer: [entry], admin: [entry] } }),
    );
    const failed = contributorNavigationReducer(loaded, loadContributorNavigationFailure({ error: 'boom' }));

    expect(failed.customer).toEqual([entry]);
    expect(failed.loaded).toBe(true);
    expect(failed.error).toBe('boom');
    expect(contributorNavigationReducer(failed, clearContributorNavigation())).toEqual(
      initialContributorNavigationState,
    );
  });
});
