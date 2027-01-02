import { of } from 'rxjs';

import { api, render, setup } from '../../testing/application-store-views.testing';
import { installation, SERVER_OVERVIEW } from '../../testing/application-store.testing';

import { AppStoreTabComponent } from './app-store-tab.component';

describe('AppStoreTabComponent', () => {
  beforeEach(() => setup());

  it('loads and lists the applications of the server', () => {
    const row = installation({ swarm: null, target: 'server', subscriptionId: 'sub-1', itemId: 'item-1' });

    api['overview'].mockReturnValue(of({ ...SERVER_OVERVIEW, installations: [row] }));
    const { fixture, page, el } = render(AppStoreTabComponent, { subscriptionId: 'sub-1', itemId: 'item-1' });

    fixture.detectChanges();
    expect(page.canInstall()).toBe(true);
    expect(el.textContent).toContain('docs');
    expect(el.querySelector('[data-testid="app-store-tab-install"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="app-store-web-entry"]')).toBeNull();
  });

  it('installs nothing more once the limit is reached', () => {
    const row = installation({ swarm: null, target: 'server', subscriptionId: 'sub-1', itemId: 'item-1' });

    api['overview'].mockReturnValue(of({ ...SERVER_OVERVIEW, installations: [row], limits: { maxInstallations: 1 } }));
    const { page, el } = render(AppStoreTabComponent, { subscriptionId: 'sub-1', itemId: 'item-1' });

    expect(page.canInstall()).toBe(false);
    expect(el.textContent).toContain(page.t.limitReached);
  });

  it('looks again while an application changes', () => {
    jest.useFakeTimers();

    try {
      api['overview'].mockReturnValueOnce(
        of({ ...SERVER_OVERVIEW, installations: [installation({ status: 'installing' })] }),
      );
      render(AppStoreTabComponent, { subscriptionId: 'sub-1', itemId: 'item-1' });
      jest.advanceTimersByTime(5000);
      expect(api['overview']).toHaveBeenCalledTimes(2);
      jest.advanceTimersByTime(60_000);
      expect(api['overview']).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
