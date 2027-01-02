import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { api, inDocument, navigate, render, setup } from '../../testing/application-store-views.testing';
import { app, template } from '../../testing/application-store.testing';

import { AppStoreCatalogPageComponent } from './app-store-catalog-page.component';

describe('AppStoreCatalogPageComponent', () => {
  beforeEach(() => setup());

  it('filters by where applications run', () => {
    const { page } = render(AppStoreCatalogPageComponent);
    const names = (target: typeof page.targetDraft) => {
      page.targetDraft = target;
      page.applyFilters();

      return page.visibleApps().map(({ name }) => name);
    };

    expect(names('')).toEqual(['wiki', 'agent']);
    expect(names('server')).toEqual(['wiki', 'agent']);
    expect(names('swarm')).toEqual(['wiki']);
    expect(names('both')).toEqual(['wiki']);
  });

  it('opens the wizard for customers, and the list of applications afterwards', () => {
    const { page } = render(AppStoreCatalogPageComponent);
    const [wiki] = page.apps();

    expect(page.rowMenu(wiki).map(({ id }) => id)).toEqual(['install']);
    page.onActivate({ ...wiki, latestVersion: null });
    expect(page.installOpen()).toBe(false);
    page.onActivate(wiki);
    expect([page.installOpen(), page.installApp()]).toEqual([true, wiki]);
    page.installed();
    expect(navigate).toHaveBeenCalledWith(['/addons', 'applications']);
  });

  it('shows staff the policy check of every version', () => {
    TestBed.resetTestingModule();
    setup([], true);
    const { page, fixture } = render(AppStoreCatalogPageComponent);
    const finding = { rule: 'image-digest', severity: 'error' as const, message: 'not pinned', service: 'web' };

    api['template'].mockReturnValue(of(template({ lint: [finding] })));
    page.onActivate(page.apps()[0]);
    fixture.detectChanges();
    expect(api['catalog']).toHaveBeenCalledWith(true);
    expect(api['template']).toHaveBeenCalledWith('repo-1', 'wiki', '1.0.0', true);
    expect(inDocument('app-store-findings')?.textContent).toContain('web: not pinned');
  });

  it('opens the pages of an application without access to this one', () => {
    const open = jest.spyOn(window, 'open').mockReturnValue(null);
    const { page } = render(AppStoreCatalogPageComponent);
    const row = app({ homepage: 'https://example.com', source: 'https://git.example.com' });

    expect(page.rowMenu(row).map(({ id }) => id)).toEqual(['install', 'homepage', 'source']);
    page.onRowAction(row, 'homepage');
    page.onRowAction(row, 'source');
    expect(open.mock.calls).toEqual([
      ['https://example.com', '_blank', 'noopener,noreferrer'],
      ['https://git.example.com', '_blank', 'noopener,noreferrer'],
    ]);
    open.mockRestore();
  });
});
