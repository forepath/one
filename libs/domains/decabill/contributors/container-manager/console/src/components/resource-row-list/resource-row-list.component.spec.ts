import { resourceRows } from '../../labels/container-resource-rows.labels';
import { RESOURCES } from '../../testing/container-manager.testing';
import { configureTab } from '../../testing/container-tab.testing';
import { render } from '../../testing/swarm-views.testing';

import { ResourceRowListComponent } from './resource-row-list.component';

describe('ResourceRowListComponent', () => {
  it('opens a resource and marks the open one', () => {
    const { call, set } = configureTab({}, true);
    const { el, fixture } = render(ResourceRowListComponent, { rows: resourceRows(RESOURCES).volume });
    const row = el.querySelector<HTMLElement>('[data-testid="container-manager-row-volume"]');

    expect(row?.textContent).toContain('shop_data');
    row?.click();
    expect(call('select')).toHaveBeenCalledWith({ type: 'volume', id: 'shop_data' });
    set('selected$', { type: 'volume', id: 'shop_data' });
    fixture.detectChanges();
    expect(el.innerHTML).toContain('active');
  });

  it('says when there is none', () => {
    configureTab({}, true);
    expect(render(ResourceRowListComponent, { rows: [] }).el.textContent?.trim()).toBe('None');
  });
});
