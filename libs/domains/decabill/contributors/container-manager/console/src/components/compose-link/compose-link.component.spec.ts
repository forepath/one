import { configureTab } from '../../testing/container-tab.testing';
import { render } from '../../testing/swarm-views.testing';

import { ComposeLinkComponent } from './compose-link.component';

describe('ComposeLinkComponent', () => {
  it('opens a listed project', () => {
    const { call } = configureTab({}, true);

    render(ComposeLinkComponent, { name: 'shop' }).el.querySelector('a')?.click();
    expect(call('select')).toHaveBeenCalledWith({ type: 'compose', id: 'shop' });
  });

  it('only names others', () => {
    configureTab({}, true);

    const { el, fixture } = render(ComposeLinkComponent, { name: 'gone' });

    expect([el.querySelector('a'), el.textContent?.trim()]).toEqual([null, 'gone']);
    fixture.componentRef.setInput('name', null);
    fixture.detectChanges();
    expect(el.textContent?.trim()).toBe('-');
  });
});
