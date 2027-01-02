import { OPTIONS } from '../../testing/container-swarms.testing';
import { byId, render } from '../../testing/swarm-views.testing';

import { SwarmServersFieldsComponent } from './swarm-servers-fields.component';

describe('SwarmServersFieldsComponent', () => {
  const inputs = { options: { ...OPTIONS, canAddMembers: true }, networkId: 'net-1' };

  it('offers the servers, and asks for managers once there are some', () => {
    const { el, page, fixture } = render(SwarmServersFieldsComponent, inputs);

    expect(byId(el, 'swarm-servers')?.textContent).toContain('web-1');
    expect(byId(el, 'swarm-managers')).toBeNull();
    page.selectServers(['item-1']);
    fixture.detectChanges();
    expect(byId(el, 'swarm-managers')?.textContent).toContain('web-1');
    expect(byId(el, 'swarm-managers')?.textContent).not.toContain('db.example.com');
  });

  it('makes the first server the manager when one is needed', () => {
    const { page, fixture } = render(SwarmServersFieldsComponent, { ...inputs, needsManager: true });

    expect(page.managersHint()).toBe(page.t.managerMissing);
    page.selectServers(['item-2', 'item-1']);
    expect(page.managers()).toEqual(['item-2']);
    page.selectServers(['item-1']);
    expect(page.managers()).toEqual(['item-1']);
    fixture.componentRef.setInput('needsManager', false);
    page.selectServers([]);
    expect(page.managers()).toEqual([]);
  });
});
