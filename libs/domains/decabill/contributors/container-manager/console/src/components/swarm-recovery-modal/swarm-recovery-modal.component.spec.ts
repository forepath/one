import { of, throwError } from 'rxjs';

import { SWARM_ID } from '../../testing/container-swarms.testing';
import { api, byId, configure, RECOVERY, render, useSwarmViews } from '../../testing/swarm-views.testing';
import type { SwarmRecovery } from '../../types/container-swarms.types';

import { SwarmRecoveryModalComponent } from './swarm-recovery-modal.component';

describe('SwarmRecoveryModalComponent', () => {
  useSwarmViews();

  const inputs = { open: true, swarmId: SWARM_ID };

  it('starts only with a manager and the confirmation', () => {
    configure(true);
    const { page } = render(SwarmRecoveryModalComponent, { ...inputs, adminMode: true });
    const saved = jest.fn();

    page.saved.subscribe(saved);
    expect(page.nodeId()).toBe('node-1');
    expect(page.silent()).toBe('web-2');
    page.recover();
    expect(api['recover']).not.toHaveBeenCalled();

    page.confirmed.set(true);
    page.recover();
    expect(api['recover']).toHaveBeenCalledWith(SWARM_ID, 'node-1', 'confirm-1', true);
    expect(page.open()).toBe(false);
    expect(saved).toHaveBeenCalled();
  });

  it('lets the user choose between several managers', () => {
    const managers = RECOVERY.managers.map((manager) => ({
      ...manager,
      candidate: true,
      confirm: `for ${manager.nodeId}`,
    }));

    api['recovery'].mockReturnValue(of({ ...RECOVERY, managers }));
    configure();

    const { page } = render(SwarmRecoveryModalComponent, inputs);

    expect(page.nodeId()).toBe('');
    page.nodeId.set('node-2');
    page.confirmed.set(true);
    page.recover();
    expect(api['recover']).toHaveBeenCalledWith(SWARM_ID, 'node-2', 'for node-2', false);
  });

  it('says why it is not possible and offers nothing', () => {
    api['recovery'].mockReturnValue(
      of({ ...RECOVERY, possible: false, reason: 'enough_managers' } satisfies SwarmRecovery),
    );
    configure();
    const { page } = render(SwarmRecoveryModalComponent, inputs);

    expect(page.refusal()).toContain('Enough managers answer');
    expect(byId(document.body, 'container-swarm-recovery-start')).toBeNull();
  });

  it('asks for a new confirmation after the managers have changed', () => {
    const recovery: SwarmRecovery = {
      ...RECOVERY,
      managers: [
        { ...RECOVERY.managers[0], confirm: 'confirm-2' },
        { ...RECOVERY.managers[1], name: 'web-9' },
      ],
    };

    api['recover'].mockReturnValue(
      throwError(() => ({ error: { code: 'CONTAINER_SWARM_RECOVERY_CONFIRM', recovery } })),
    );
    configure();
    const { page } = render(SwarmRecoveryModalComponent, inputs);

    page.confirmed.set(true);
    page.recover();
    expect(page.open()).toBe(true);
    expect(page.confirmed()).toBe(false);
    expect(page.silent()).toBe('web-9');
    expect(page.recovery()?.managers[0].confirm).toBe('confirm-2');
  });
});
