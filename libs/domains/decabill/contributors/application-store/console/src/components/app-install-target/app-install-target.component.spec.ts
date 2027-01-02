import { TestBed } from '@angular/core/testing';

import { render, setup } from '../../testing/application-store-views.testing';
import { app, SWARM_TARGET } from '../../testing/application-store.testing';
import { AppInstallChoiceStore } from '../app-install-modal/app-install-choice.store';

import { AppInstallTargetComponent } from './app-install-target.component';

describe('AppInstallTargetComponent', () => {
  beforeEach(() => setup([AppInstallChoiceStore]));

  it('offers every application as a card, and chooses one', () => {
    const choice = TestBed.inject(AppInstallChoiceStore);

    choice.reset(null, null, false);
    const { el, fixture } = render(AppInstallTargetComponent);

    expect(el.querySelectorAll('[role="radio"]')).toHaveLength(2);
    el.querySelector<HTMLElement>('[data-testid="app-install-app-wiki"]')?.click();
    fixture.detectChanges();
    expect(choice.chosenApp()?.name).toBe('wiki');
    expect(el.querySelector('[data-testid="app-install-app-wiki"]')?.getAttribute('aria-checked')).toBe('true');
    expect(el.querySelector('[data-testid="app-install-version"]')).not.toBeNull();
  });

  it('only shows the application it was opened with', () => {
    TestBed.inject(AppInstallChoiceStore).reset(app(), null, false);
    const { el } = render(AppInstallTargetComponent);

    expect(el.querySelector('[data-testid="app-install-app-search"]')).toBeNull();
    expect(el.querySelector('[data-testid="app-install-runs-on"]')?.textContent).toContain('Server, Swarm');
  });

  it('says why a swarm cannot be chosen, or that the installation waits', () => {
    TestBed.inject(AppInstallChoiceStore).reset(app(), null, false);
    const { page } = render(AppInstallTargetComponent);

    expect(page.swarmHint(SWARM_TARGET)).toBe(' (not started yet)');
    expect(page.swarmHint({ ...SWARM_TARGET, blocker: 'store_missing' })).toContain('no server with');
    expect(page.swarmHint({ ...SWARM_TARGET, compatible: false })).toBe(' (not supported)');
    expect(page.swarmHint({ ...SWARM_TARGET, state: 'active' })).toBe('');
  });
});
