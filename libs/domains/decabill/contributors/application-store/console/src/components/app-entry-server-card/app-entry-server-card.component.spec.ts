import { throwError } from 'rxjs';

import { api, render, setup } from '../../testing/application-store-views.testing';
import { swarmOverview, withEntry } from '../../testing/application-store.testing';

import { AppEntryServerCardComponent } from './app-entry-server-card.component';

describe('AppEntryServerCardComponent', () => {
  beforeEach(() => setup());

  it('chooses the entry server', () => {
    const { page } = render(AppEntryServerCardComponent, { overview: swarmOverview() });
    const chosen = jest.fn();

    page.chosen.subscribe(chosen);
    page.use();
    expect(api['setWebEntry']).not.toHaveBeenCalled();
    page.selected.set('item-1');
    page.use();
    expect(api['setWebEntry']).toHaveBeenCalledWith('swarm-1', ['item-1'], false);
    expect(chosen).toHaveBeenCalledWith(withEntry());
    expect(page.busy()).toBe(false);
  });

  it('shows the one that there is', () => {
    const { page } = render(AppEntryServerCardComponent, { overview: withEntry() });

    expect(page.serverText()).toContain('web-1 (192.0.2.1)');
    expect(page.problemText()).toBeNull();
  });

  it('says that no server is possible, and why choosing failed', () => {
    const overview = swarmOverview();

    overview.entryOptions = overview.entryOptions.map((option) => ({ ...option, problem: 'no_address' }));
    api['setWebEntry'].mockReturnValue(throwError(() => ({ error: { message: 'no' } })));
    const { page, el } = render(AppEntryServerCardComponent, { overview });

    expect(el.querySelector('[data-testid="app-entry-none"]')).not.toBeNull();
    page.selected.set('item-1');
    page.use();
    expect([page.error(), page.busy()]).toEqual(['no', false]);
  });
});
