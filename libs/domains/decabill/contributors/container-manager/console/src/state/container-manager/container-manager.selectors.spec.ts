import { CONTAINER_MANAGER_FEATURE_KEY } from '../../constants/container-manager.constants';

import { initialContainerManagerState } from './container-manager.reducer';
import {
  selectContainerManagerPendingAction,
  selectContainerManagerSelected,
  selectContainerManagerSelectedContainerId,
} from './container-manager.selectors';

describe('container manager selectors', () => {
  const stateWith = (patch: object) => ({
    [CONTAINER_MANAGER_FEATURE_KEY]: { ...initialContainerManagerState, ...patch },
  });

  it('exposes the selected container id only for containers', () => {
    expect(selectContainerManagerSelectedContainerId(stateWith({ selected: { type: 'container', id: 'c1' } }))).toBe(
      'c1',
    );
    expect(selectContainerManagerSelectedContainerId(stateWith({ selected: { type: 'image', id: 'i1' } }))).toBeNull();
  });

  it('reads the selection and the pending action', () => {
    const state = stateWith({ selected: { type: 'volume', id: 'v1' }, pendingAction: 'volume:v1' });

    expect(selectContainerManagerSelected(state)).toEqual({ type: 'volume', id: 'v1' });
    expect(selectContainerManagerPendingAction(state)).toBe('volume:v1');
  });
});
