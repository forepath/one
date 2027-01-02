import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ContainerDraftsFacade } from '../../state/container-drafts/container-drafts.facade';
import { STACK, stackVolume, SWARM_ID, swarmDetail } from '../../testing/container-swarms.testing';
import { api, byId, configure, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmStacksTabComponent } from './swarm-stacks-tab.component';

describe('SwarmStacksTabComponent', () => {
  useSwarmViews();

  it('creates one and keeps its hints visible', () => {
    configure();
    const { page, fixture, el } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

    page.add();
    fixture.detectChanges();
    expect(page.saveable()).toBe(false);
    page.name.set('Shop');
    expect(page.saveable()).toBe(false);
    page.name.set('shop');
    expect(page.saveable()).toBe(true);
    page.save();
    fixture.detectChanges();
    expect(api['createStack'].mock.calls[0][1]).toMatchObject({ name: 'shop', env: '' });
    expect(page.editor()).toBeNull();
    expect(byId(el, 'container-swarm-stack-hint')).not.toBeNull();
  });

  it('loads the files for editing with a masked .env', () => {
    configure();
    const { page, fixture, el } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

    page.edit(STACK);
    fixture.detectChanges();
    expect(page.yaml()).toBe('services: {}');
    expect(byId(el, 'container-swarm-stack-env-masked')?.textContent).toContain('A=••••••••');
    page.save();
    expect(api['updateStack']).toHaveBeenCalledWith(
      SWARM_ID,
      'stack-1',
      { composeYaml: 'services: {}', env: 'A=b' },
      false,
    );
  });

  it('shows the files of a stack another add-on manages, read-only', () => {
    const owned = { ...STACK, owner: { module: 'application-store', label: 'Application Store' } };

    configure();
    const { page, fixture, el } = render(SwarmStacksTabComponent, { swarm: swarmDetail({ stacks: [owned] }) });

    expect(byId(el, 'container-swarm-stack-owned')?.textContent).toContain('Application Store');
    expect(page.rowMenu(owned).map(({ label }) => label)).toEqual(['Show files']);
    page.edit(owned);
    fixture.detectChanges();
    expect(byId(el, 'container-swarm-stack-owner')).not.toBeNull();
    expect(byId(el, 'container-swarm-stack-save')).toBeNull();
    page.save();
    expect(api['previewStack']).not.toHaveBeenCalled();
  });

  it('opens the editor with a draft of another add-on', () => {
    configure();
    TestBed.inject(ContainerDraftsFacade).offerStack({
      swarmId: SWARM_ID,
      name: 'wiki',
      composeYaml: 'services: {}',
      env: 'A=b',
      notes: ['Add the DNS record'],
    });
    const { page, el } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

    expect(page.name()).toBe('wiki');
    expect(page.saveable()).toBe(true);
    expect(byId(el, 'container-swarm-stack-hint')?.textContent).toContain('DNS record');
  });

  it('keeps the editor open after an error', () => {
    api['updateStack'].mockReturnValue(throwError(() => ({ error: { message: 'invalid compose file' } })));
    configure();
    const { page } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

    page.edit(STACK);
    page.save();
    expect(page.editorError()).toBe('invalid compose file');
    expect(page.editor()).not.toBeNull();
  });

  it('asks for the server of new local data before anything is saved', () => {
    api['previewStack'].mockReturnValue(of({ volumes: [stackVolume(), stackVolume({ key: 'old', isNew: false })] }));
    api['createStack'].mockReturnValueOnce(throwError(() => ({ error: { message: 'no server fits' } })));
    configure();
    const { page, fixture, el } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

    page.add();
    page.name.set('shop');
    page.save();
    fixture.detectChanges();
    expect(api['createStack']).not.toHaveBeenCalled();
    expect(page.volumesOpen()).toBe(true);
    expect(page.saving()).toBe(false);

    page.store([{ key: 'db', itemId: 'item-2' }]);
    fixture.detectChanges();
    expect(page.volumesOpen()).toBe(true);
    expect(page.editorError()).toBe('no server fits');
    // Shown in the dialog, not behind it.
    expect(byId(el, 'container-swarm-stack-error')).toBeNull();

    page.store([{ key: 'db', itemId: 'item-2' }]);
    expect(api['createStack'].mock.calls[1][1]).toMatchObject({ volumes: [{ key: 'db', itemId: 'item-2' }] });
    expect(page.volumesOpen()).toBe(false);
  });

  it('shows where and why services are pinned', () => {
    configure();
    const { page, fixture, el } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

    page.edit(STACK);
    fixture.detectChanges();
    expect(byId(el, 'container-swarm-stack-pin')?.textContent).toContain('shop_db only runs on web-1');
  });

  it('redeploys, removes and opens the limits', () => {
    configure();
    const { page } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

    page.onRowAction(STACK, 'redeploy');
    expect(api['redeployStack']).toHaveBeenCalled();
    page.onRowAction(STACK, 'remove');
    expect(api['removeStack']).not.toHaveBeenCalled();
    page.confirmRemove();
    expect(api['removeStack']).toHaveBeenCalledWith(SWARM_ID, 'stack-1', false);
    page.onRowAction(STACK, 'limits');
    expect(page.limitsTarget()).toEqual({ kind: 'stack', swarmId: SWARM_ID, stackId: 'stack-1', name: 'shop' });
  });
});
