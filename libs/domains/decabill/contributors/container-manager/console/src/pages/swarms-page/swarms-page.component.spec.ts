import { throwError } from 'rxjs';

import { SWARM_ID } from '../../testing/container-swarms.testing';
import { api, byId, configure, navigate, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmsPageComponent } from './swarms-page.component';

describe('SwarmsPageComponent', () => {
  useSwarmViews();

  it('lists swarms and opens the detail page', () => {
    configure();
    const { page, el } = render(SwarmsPageComponent);

    expect(api['list']).toHaveBeenCalledWith(false, '');
    expect(el.textContent).toContain('production');
    expect(el.textContent).toContain('backbone');
    expect(byId(el, 'container-swarms-back')).not.toBeNull();

    page.open(page.swarms()[0]);
    expect(navigate).toHaveBeenCalledWith(['/addons', 'swarms', SWARM_ID]);
  });

  it('shows administrators the customer and filters by one', () => {
    configure(true);
    const { page, fixture, el } = render(SwarmsPageComponent);

    fixture.detectChanges();
    expect(el.textContent).toContain('customer@example.com');
    expect(byId(el, 'container-swarms-back')).toBeNull();

    page.filterCustomer('user-1');
    expect(api['list']).toHaveBeenLastCalledWith(true, 'user-1');
  });

  it('shows a failed request', () => {
    api['list'].mockReturnValue(throwError(() => ({ error: { message: 'nope' } })));
    configure();

    expect(render(SwarmsPageComponent).page.error()).toBe('nope');
  });
});
