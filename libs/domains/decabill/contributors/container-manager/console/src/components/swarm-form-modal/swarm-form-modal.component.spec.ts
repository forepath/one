import { throwError } from 'rxjs';

import { SWARM_ID, swarmDetail } from '../../testing/container-swarms.testing';
import { api, configure, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmFormModalComponent } from './swarm-form-modal.component';

describe('SwarmFormModalComponent', () => {
  useSwarmViews();

  it('offers servers of the network and makes the first one the manager', () => {
    configure();
    const { page } = render(SwarmFormModalComponent, { open: true, server: 'item-1' });

    expect(page.networkId()).toBe('net-1');
    expect(page.selected()).toEqual(['item-1']);
    expect(page.managers()).toEqual(['item-1']);
    expect(page.valid()).toBe(false);

    page.name.set('production');
    page.save();
    expect(api['create']).toHaveBeenCalledWith(
      {
        name: 'production',
        description: '',
        networkId: 'net-1',
        nodes: [{ subscriptionId: 'sub-1', itemId: 'item-1', role: 'manager' }],
      },
      false,
    );
    expect(page.open()).toBe(false);
  });

  it('drops servers that are not in a newly chosen network', () => {
    configure();
    const { page } = render(SwarmFormModalComponent, { open: true, server: 'item-1' });

    page.chooseNetwork('net-2');
    expect(page.selected()).toEqual([]);
    expect(page.managers()).toEqual([]);
  });

  it('defines a swarm without any server', () => {
    configure();
    const { page } = render(SwarmFormModalComponent, { open: true });

    page.name.set('later');
    page.save();
    expect(api['create'].mock.calls[0][0].nodes).toEqual([]);
  });

  it('lets administrators choose the customer first', () => {
    configure(true);
    const { page } = render(SwarmFormModalComponent, { open: true, adminMode: true });

    expect(api['options']).not.toHaveBeenCalled();
    page.chooseCustomer('user-1');
    expect(api['options']).toHaveBeenCalledWith(true, 'user-1');
    page.name.set('production');
    page.save();
    expect(api['create'].mock.calls[0][0].userId).toBe('user-1');
  });

  it('edits the name only and keeps the dialog open after an error', () => {
    api['update'].mockReturnValue(throwError(() => ({ error: { message: 'taken' } })));
    configure();
    const { page } = render(SwarmFormModalComponent, { open: true, swarm: swarmDetail() });

    page.name.set('renamed');
    page.save();
    expect(api['update']).toHaveBeenCalledWith(SWARM_ID, { name: 'renamed', description: '' }, false);
    expect(page.error()).toBe('taken');
    expect(page.open()).toBe(true);
  });
});
