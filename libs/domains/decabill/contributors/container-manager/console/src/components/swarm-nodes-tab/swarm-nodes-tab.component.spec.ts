import { throwError } from 'rxjs';

import { SWARM_ID, swarmDetail, swarmNode } from '../../testing/container-swarms.testing';
import { api, configure, navigate, notify, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmNodesTabComponent } from './swarm-nodes-tab.component';

describe('SwarmNodesTabComponent', () => {
  useSwarmViews();

  it('runs actions at once or after a question', () => {
    configure();
    const { page } = render(SwarmNodesTabComponent, { swarm: swarmDetail() });
    const worker = page.nodes()[1];

    page.onRowAction(worker, 'promote');
    expect(api['nodeAction']).toHaveBeenCalledWith(SWARM_ID, 'node-2', 'promote', false, undefined);
    page.onRowAction(worker, 'leave');
    expect(page.questionOpen()).toBe(true);
    expect(api['nodeAction']).toHaveBeenCalledTimes(1);
    page.confirm();
    expect(api['nodeAction']).toHaveBeenLastCalledWith(SWARM_ID, 'node-2', 'leave', false, undefined);
    page.onRowAction(worker, 'open');
    expect(navigate).toHaveBeenCalledWith(['/subscriptions', 'sub-1', 'services', 'item-2', 'container-manager']);
  });

  it('shows a refused action', () => {
    api['nodeAction'].mockReturnValue(throwError(() => ({ error: { code: 'CONTAINER_SWARM_LAST_MANAGER' } })));
    configure();
    const { page } = render(SwarmNodesTabComponent, { swarm: swarmDetail() });

    page.onRowAction(page.nodes()[1], 'promote');
    expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('last manager'));
  });

  it('shows that a demotion is not done yet', () => {
    configure();
    const node = swarmNode({ role: 'worker', leader: false });

    expect(render(SwarmNodesTabComponent, { swarm: swarmDetail({ nodes: [node] }) }).el.textContent).toContain(
      'still a manager',
    );
  });

  it('lists services with local data and only goes on with the list that was confirmed', () => {
    const db = { id: 'vol-1', stack: 'shop', key: 'db', services: ['shop_db'], serverName: 'web-2' };
    const files = { ...db, id: 'vol-2', key: 'files', services: ['shop_web'] };
    const refuse = (confirm: string, volumes: unknown[]) =>
      api['nodeAction'].mockReturnValueOnce(
        throwError(() => ({ error: { code: 'CONTAINER_SWARM_LOCAL_DATA', message: 'x', volumes, confirm } })),
      );

    refuse('one', [db]);
    refuse('two', [db, files]);
    configure();
    const { page, fixture } = render(SwarmNodesTabComponent, { swarm: swarmDetail() });
    const changed = jest.fn();

    page.changed.subscribe(changed);
    page.onRowAction(page.nodes()[1], 'drain');
    page.confirm();
    fixture.detectChanges();
    expect(notify.error).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();

    const dialog = fixture.debugElement.query(({ name }) => name === 'decabill-swarm-local-data-dialog');

    expect(dialog.componentInstance.lines()).toEqual([{ id: 'vol-1', text: 'db: shop_db (web-2)' }]);
    expect(dialog.componentInstance.message()).not.toContain('meantime');
    dialog.componentInstance.confirm();
    expect(api['nodeAction']).toHaveBeenLastCalledWith(SWARM_ID, 'node-2', 'drain', false, 'one');
    // Another service is affected by now: it is shown before anything happens.
    expect(changed).not.toHaveBeenCalled();
    expect(dialog.componentInstance.lines()).toHaveLength(2);
    expect(dialog.componentInstance.message()).toContain('meantime');
    dialog.componentInstance.confirm();
    expect(api['nodeAction']).toHaveBeenLastCalledWith(SWARM_ID, 'node-2', 'drain', false, 'two');
    expect(changed).toHaveBeenCalled();
    expect(dialog.componentInstance.open()).toBe(false);
  });
});
