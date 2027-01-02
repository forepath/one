import { TestBed } from '@angular/core/testing';

import { configureTab, WORLD } from '../../testing/container-tab.testing';
import { byId, render } from '../../testing/swarm-views.testing';
import { ContainerActionsStore } from '../container-manager-tab/container-actions.store';

import { ComposeDetailsComponent } from './compose-details.component';

describe('ComposeDetailsComponent', () => {
  const show = (index: number) => render(ComposeDetailsComponent, { project: WORLD.composeProjects[index] });
  const button = (el: HTMLElement, id: string) => byId(el, `container-manager-compose-${id}`)?.querySelector('button');

  it('shows what belongs to the project', () => {
    configureTab({}, true);

    const { el } = show(0);

    for (const type of ['container', 'volume', 'network']) {
      expect(byId(el, `container-manager-row-${type}`)).not.toBeNull();
    }
  });

  it('opens the editor and the dialogs', () => {
    const { call } = configureTab({}, true);
    const actions = TestBed.inject(ContainerActionsStore);
    const { el } = show(0);

    button(el, 'edit')?.click();
    expect(call('openComposeEditor')).toHaveBeenCalledWith('shop');
    button(el, 'limits')?.click();
    expect(actions.limitsTarget()).toMatchObject({ kind: 'compose', name: 'shop' });
    button(el, 'redeploy')?.click();
    button(el, 'remove')?.click();
    expect([actions.redeployOpen(), actions.removeComposeOpen(), actions.project()?.name]).toEqual([
      true,
      true,
      'shop',
    ]);
  });

  it('says why something cannot be changed here', () => {
    configureTab({}, true);

    const titles = (index: number) => {
      const { el } = show(index);

      return ['edit', 'limits', 'redeploy', 'remove'].map((id) => button(el, id)?.title);
    };
    const owned = 'Managed by Applications. Change it there.';

    expect(titles(1)).toEqual([
      'Started from several compose files: edit them on the host',
      'Resource limits',
      'Redeploy',
      'Remove project',
    ]);
    expect(titles(2)).toEqual([owned, owned, owned, owned]);
    expect(titles(3)[3]).toBe('Remove project');
  });
});
